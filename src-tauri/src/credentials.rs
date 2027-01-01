//! The UI can use, replace or forget a profile's key, never retrieve its value.
use serde::Deserialize;
use sha2::{Digest, Sha256};

#[derive(Deserialize)]
#[serde(untagged)]
pub enum ApiKey {
    Input(String),
    Saved { #[serde(rename = "profileId")] profile_id: String },
}

impl Default for ApiKey {
    fn default() -> Self { Self::Input(String::new()) }
}

// Recompute the target from the actual request URL, including the proxy prefix.
// A changed server cannot acquire a key by keeping the old local profile ID.
fn target(url: &str, id: &str) -> Result<String, String> {
    let id = uuid::Uuid::parse_str(id).map_err(|_| "Invalid server profile ID")?;
    let url = crate::runner::endpoint(url, "models")?;
    Ok(format!("TruthBenchmark/API/{:x}", Sha256::digest(format!("{id}\n{url}"))))
}

enum Operation { Read, Write(String), Forget }

async fn access(url: &str, id: &str, op: Operation) -> Result<String, String> {
    let name = target(url, id)?;
    tokio::task::spawn_blocking(move || platform::access(&name, op)).await
        .map_err(|_| "Local key store operation failed")?
        .map_err(|_| platform::ERROR.to_string())
}

impl ApiKey {
    pub async fn resolve(&self, url: &str) -> Result<String, String> {
        match self {
            Self::Input(key) => Ok(key.clone()),
            Self::Saved { profile_id } => access(url, profile_id, Operation::Read).await,
        }
    }
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn save_api_key(url: String, profile_id: String, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() || key.chars().any(char::is_control) {
        return Err("Enter a valid API key".into());
    }
    access(&url, &profile_id, Operation::Write(key.to_owned())).await.map(drop)
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn forget_api_key(url: String, profile_id: String) -> Result<(), String> {
    access(&url, &profile_id, Operation::Forget).await.map(drop)
}

#[cfg(windows)]
mod platform {
    use super::Operation;
    use std::{ffi::c_void, ptr::null_mut};
    pub const ERROR: &str = "Check Windows Credential Manager or re-enter the key.";
    const GENERIC: u32 = 1;
    const LOCAL_MACHINE: u32 = 2; // Current user, this computer only.
    #[repr(C)]
    struct Credential {
        flags: u32, kind: u32, target: *mut u16, comment: *mut u16,
        last_written: [u32; 2], size: u32, blob: *mut u8, persist: u32,
        count: u32, attributes: *mut c_void, alias: *mut u16, user: *mut u16,
    }
    #[link(name = "advapi32")]
    extern "system" {
        fn CredWriteW(credential: *const Credential, flags: u32) -> i32;
        fn CredReadW(name: *const u16, kind: u32, flags: u32, out: *mut *mut Credential) -> i32;
        fn CredFree(value: *mut c_void);
        fn CredDeleteW(name: *const u16, kind: u32, flags: u32) -> i32;
    }
    pub fn access(name: &str, op: Operation) -> Result<String, ()> {
        let mut target: Vec<u16> = name.encode_utf16().chain([0]).collect();
        // The target and UTF-8 blob live through each synchronous WinCred call.
        unsafe {
            match op {
                Operation::Write(key) => {
                    let mut bytes = key.into_bytes();
                    let item = Credential {
                        kind: GENERIC, target: target.as_mut_ptr(), persist: LOCAL_MACHINE,
                        size: bytes.len().try_into().map_err(|_| ())?, blob: bytes.as_mut_ptr(),
                        ..std::mem::zeroed()
                    };
                    if CredWriteW(&item, 0) == 0 { return Err(()); }
                }
                Operation::Read => {
                    let mut item = null_mut();
                    if CredReadW(target.as_ptr(), GENERIC, 0, &mut item) == 0 { return Err(()); }
                    let result = if (*item).size == 0 || (*item).blob.is_null() { Err(()) } else {
                        String::from_utf8(std::slice::from_raw_parts((*item).blob, (*item).size as usize).to_vec()).map_err(|_| ())
                    };
                    CredFree(item.cast());
                    return result;
                }
                Operation::Forget => {
                    if CredDeleteW(target.as_ptr(), GENERIC, 0) == 0
                        && std::io::Error::last_os_error().raw_os_error() != Some(1168) { return Err(()); }
                }
            }
        }
        Ok(String::new())
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::Operation;
    use std::{ffi::c_void, ptr::{null, null_mut}};
    pub const ERROR: &str = "Check access to macOS Keychain or re-enter the key.";
    const SERVICE: &[u8] = b"io.bairedon.truthbench.public.api";
    type Ref = *mut c_void;
    #[link(name = "Security", kind = "framework")]
    extern "C" {
        fn SecKeychainFindGenericPassword(store: Ref, sl: u32, service: *const u8, al: u32, account: *const u8, len: *mut u32, data: *mut Ref, item: *mut Ref) -> i32;
        fn SecKeychainAddGenericPassword(store: Ref, sl: u32, service: *const u8, al: u32, account: *const u8, len: u32, data: *const u8, item: *mut Ref) -> i32;
        fn SecKeychainItemModifyAttributesAndData(item: Ref, attrs: *const c_void, len: u32, data: *const u8) -> i32;
        fn SecKeychainItemDelete(item: Ref) -> i32;
        fn SecKeychainItemFreeContent(attrs: Ref, data: Ref) -> i32;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" { fn CFRelease(value: Ref); }
    pub fn access(name: &str, op: Operation) -> Result<String, ()> {
        let (mut len, mut data, mut item) = (0, null_mut(), null_mut());
        let read = matches!(op, Operation::Read);
        // Only reading needs the plaintext. Release both Keychain-owned outputs.
        unsafe {
            let status = SecKeychainFindGenericPassword(null_mut(), SERVICE.len() as u32, SERVICE.as_ptr(),
                name.len() as u32, name.as_ptr(), if read { &mut len } else { null_mut() },
                if read { &mut data } else { null_mut() }, &mut item);
            if status == -25300 { // errSecItemNotFound
                return match op {
                    Operation::Forget => Ok(String::new()),
                    Operation::Write(k) if SecKeychainAddGenericPassword(null_mut(), SERVICE.len() as u32,
                        SERVICE.as_ptr(), name.len() as u32, name.as_ptr(), k.len() as u32, k.as_ptr(), null_mut()) == 0 => Ok(String::new()),
                    _ => Err(()),
                };
            }
            if status != 0 { return Err(()); }
            let result = match op {
                Operation::Read if !data.is_null() && len > 0 =>
                    String::from_utf8(std::slice::from_raw_parts(data.cast(), len as usize).to_vec()).map_err(|_| ()),
                Operation::Write(k) if SecKeychainItemModifyAttributesAndData(item, null(), k.len() as u32, k.as_ptr()) == 0 => Ok(String::new()),
                Operation::Forget if SecKeychainItemDelete(item) == 0 => Ok(String::new()),
                _ => Err(()),
            };
            if !data.is_null() { SecKeychainItemFreeContent(null_mut(), data); }
            if !item.is_null() { CFRelease(item); }
            result
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use super::Operation;
    use std::{io::Write, process::{Command, Stdio}};
    pub const ERROR: &str = "Check secret-tool (libsecret-tools) and your unlocked Secret Service keyring, or enter a key without saving.";
    pub fn access(name: &str, op: Operation) -> Result<String, ()> {
        // Never put a key into argv, the environment, or a temporary file.
        let mut cmd = Command::new("/usr/bin/secret-tool");
        match &op {
            Operation::Write(_) => cmd.args(["store", "--label=Truth Benchmark API"]),
            Operation::Read => cmd.arg("lookup"),
            Operation::Forget => cmd.arg("clear"),
        };
        let mut child = cmd.args(["application", "io.bairedon.truthbench.public", "profile", name])
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|_| ())?;
        let mut input = child.stdin.take().ok_or(())?;
        let wrote = if let Operation::Write(key) = &op { input.write_all(key.as_bytes()) } else { Ok(()) };
        drop(input);
        let out = child.wait_with_output().map_err(|_| ())?;
        wrote.map_err(|_| ())?;
        if !out.status.success() {
            if matches!(op, Operation::Forget) && out.status.code() == Some(1) && out.stderr.is_empty() { return Ok(String::new()); }
            return Err(());
        }
        if matches!(op, Operation::Read) {
            let key = String::from_utf8(out.stdout).map_err(|_| ())?;
            if key.trim().is_empty() { return Err(()); }
            return Ok(key);
        }
        Ok(String::new())
    }
}
