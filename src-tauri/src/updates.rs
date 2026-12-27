//! Platform-specific feeds share the same publisher key and verification code.
#[cfg(windows)]
use std::process::{Command, Stdio};
#[path = "update_feed.rs"]
mod feed;
use feed::Feed;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::PathBuf,
    time::Duration,
};
use tauri::{AppHandle, Manager};
use tokio::sync::Mutex;

type Res<T> = Result<T, String>;
static LOCK: Mutex<()> = Mutex::const_new(());
const CURRENT: &str = env!("CARGO_PKG_VERSION");
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

struct Installation {
    target: PathBuf,
    cache: PathBuf,
    portable: bool,
}
impl Installation {
    fn of(app: &AppHandle) -> Res<Self> {
        if !cfg!(any(target_os="windows",target_os="linux",target_os="macos")) {
            return Err("Unsupported update platform".into());
        }
        let exe = std::env::current_exe().map_err(err)?;
        if cfg!(windows) && exe.file_name().and_then(|x| x.to_str()) != Some("truth-benchmark.exe") {
            return Err("Unexpected installed executable name".into());
        }
        let target = exe.parent().ok_or("App folder not found")?.to_path_buf();
        let portable = cfg!(target_os="linux") || !crate::bootstrap::public(app) || !target.join("uninstall.exe").is_file();
        let slot = format!("{:x}", Sha256::digest(target.to_string_lossy().as_bytes()));
        let cache = app
            .path()
            .app_local_data_dir()
            .map_err(err)?
            .join("Updates")
            .join(&slot[..24]);
        Ok(Self {
            target,
            cache,
            portable,
        })
    }
    fn info(&self, f: &Feed) -> Value {
        json!({"version":f.version,"bytes":f.asset(self.portable).bytes})
    }
    fn available(&self, raw: &[u8]) -> Res<Option<Feed>> {
        let f = Feed::parse(raw)?;
        if f.newer(CURRENT)? {
            Ok(Some(f))
        } else {
            Ok(None)
        }
    }
    fn download_name(&self) -> &'static str {
        if cfg!(target_os="macos") { "Truth-Benchmark.dmg" }
        else if self.portable { "portable.zip" }
        else { "setup.exe" }
    }
    fn file(&self) -> PathBuf {
        self.cache.join(self.download_name())
    }
    fn verified(&self) -> Res<Option<Feed>> {
        let marker = self.cache.join("ready.json");
        if !marker.is_file() {
            return Ok(None);
        }
        let Some(f) = self.available(&fs::read(marker).map_err(err)?)? else {
            return Ok(None);
        };
        let bytes = fs::read(self.file()).map_err(err)?;
        f.asset(self.portable).verify(&bytes)?;
        Ok(Some(f))
    }
    fn write(&self, name: &str, bytes: &[u8]) -> Res<()> {
        fs::create_dir_all(&self.cache).map_err(err)?;
        let tmp = self.cache.join(uuid::Uuid::new_v4().to_string());
        fs::write(&tmp, bytes).map_err(err)?;
        fs::rename(tmp, self.cache.join(name)).map_err(err)
    }
}
async fn fetch(url: String, limit: u64) -> Res<Vec<u8>> {
    let mut response = reqwest::Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(if limit <= 16384 { 25 } else { 240 }))
        .user_agent(concat!("TruthBenchmark/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(err)?
        .get(url)
        .send()
        .await
        .map_err(|_| "Cannot reach GitHub Releases")?;
    if !response.status().is_success() {
        return Err(format!("GitHub Releases HTTP {}", response.status()));
    }
    if response.content_length().is_some_and(|n| n > limit) {
        return Err("Unexpected release size".into());
    }
    let mut out = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Download interrupted")? {
        if out.len() as u64 + chunk.len() as u64 > limit {
            return Err("Unexpected release size".into());
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}
fn ready_to_install(app: &AppHandle) -> Res<()> {
    if crate::runner::updating_busy() || app.state::<crate::video::VideoState>().updating_busy() {
        return Err("Finish the benchmark or export first".into());
    }
    Ok(())
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn check_update(app: AppHandle) -> Res<Option<Value>> {
    let _lock = LOCK.lock().await;
    let ins = Installation::of(&app)?;
    ready_to_install(&app)?;
    let raw = fetch(
        format!("{}/releases/latest/download/{}", feed::repo()?,feed::manifest()),
        16384,
    )
    .await?;
    let Some(f) = ins.available(&raw)? else {
        return Ok(None);
    };
    ins.write("candidate.json", &raw)?;
    Ok(Some(ins.info(&f)))
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn download_update(app: AppHandle, version: String) -> Res<()> {
    let _lock = LOCK.lock().await;
    let ins = Installation::of(&app)?;
    ready_to_install(&app)?;
    let raw = fs::read(ins.cache.join("candidate.json")).map_err(err)?;
    let f = ins
        .available(&raw)?
        .filter(|f| f.version == version)
        .ok_or("Check for updates again")?;
    let asset = f.asset(ins.portable);
    let bytes = fetch(f.url(ins.portable)?, asset.bytes).await?;
    asset.verify(&bytes)?;
    ins.write(ins.download_name(), &bytes)?;
    ins.write("ready.json", &raw)
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn staged_update(app: AppHandle) -> Res<Option<Value>> {
    let _lock = LOCK.lock().await;
    let ins = Installation::of(&app)?;
    Ok(ins.verified()?.map(|f| ins.info(&f)))
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn update_result(app: AppHandle) -> Res<Option<Value>> {
    let _lock = LOCK.lock().await;
    let ins = Installation::of(&app)?;
    let p = ins.cache.join("update-result.json");
    if !p.is_file() {
        return Ok(None);
    }
    let result: Value = serde_json::from_slice(&fs::read(&p).map_err(err)?).map_err(err)?;
    if result["ok"] == true && result["version"] == CURRENT {
        for name in [
            "candidate.json",
            "ready.json",
            "apply-update.ps1",
            ins.download_name(),
        ] {
            let _ = fs::remove_file(ins.cache.join(name));
        }
        let _ = fs::remove_file(p);
    }
    Ok(Some(result))
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn install_update(app: AppHandle, version: String, on_exit: Option<bool>) -> Res<()> {
    let _lock = LOCK.lock().await;
    let ins = Installation::of(&app)?;
    let f = ins
        .verified()?
        .filter(|f| f.version == version)
        .ok_or("No matching verified update")?;
#[cfg(target_os="linux")]
    {
        use std::os::unix::fs::OpenOptionsExt;
        use std::io::Write;
        ready_to_install(&app)?;
        let exe=std::env::current_exe().map_err(err)?;
        let part=ins.target.join(format!(".truth-{}",uuid::Uuid::new_v4()));
        let data=fs::read(ins.file()).map_err(err)?;
        f.portable.verify(&data)?;
        let mut file=fs::OpenOptions::new().create_new(true).write(true).mode(0o755).open(&part).map_err(err)?;
        file.write_all(&data).map_err(err)?;file.sync_all().map_err(err)?;drop(file);
        fs::rename(part,&exe).map_err(err)?;
        ins.write("update-result.json",json!({"version":version,"ok":true}).to_string().as_bytes())?;
        crate::linux_host::restart(exe,on_exit.unwrap_or(false));
        Ok(())
    }
#[cfg(target_os="macos")]
    {
        if on_exit.unwrap_or(false) { return Err("Open the disk image from Updates".into()); }
        ready_to_install(&app)?;
        // LaunchServices mounts the verified DMG. Finder handles Applications permissions.
        let status = tokio::process::Command::new("/usr/bin/open").arg(ins.file()).status().await.map_err(err)?;
        if !status.success() { return Err("Could not open the macOS disk image".into()); }
        app.exit(0);
        Ok(())
    }
#[cfg(windows)]
    {let personal = !crate::bootstrap::public(&app);
    if personal {
        for rel in ["pack/truth200.json.gz", "pack/truth200.sha256", "grader/python.exe",
                    "grader/worker.py", "video/ffmpeg.exe"] {
            if !ins.target.join("resources").join(rel).is_file() {
                return Err(format!("Personal resources missing: {rel}"));
            }
        }
        let marker=ins.target.join(".truth-personal-v1");
        if !marker.try_exists().map_err(err)? {
            use std::io::Write;
            let mut f=fs::File::create_new(&marker).map_err(err)?;
            f.write_all(b"io.bairedon.truthbench").map_err(err)?;
            f.sync_all().map_err(err)?;
        }
        if fs::read(&marker).map_err(err)? != b"io.bairedon.truthbench" {
            return Err("Invalid personal profile marker".into());
        }
    } else if !ins.target.join("resources/bootstrap/bootstrap.py").is_file() {
        return Err("Public installation missing".into());
    }
    // The helper is compiled into the app. No script or executable path comes from IPC.
    ins.write(
        "apply-update.ps1",
        include_bytes!("../../scripts/apply-update.ps1"),
    )?;
    let shell = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows directory not found")?)
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let mut cmd = Command::new(shell);
    cmd.current_dir(&ins.cache)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(ins.cache.join("apply-update.ps1"))
        .arg("-ParentId")
        .arg(std::process::id().to_string())
        .arg("-Target")
        .arg(&ins.target)
        .arg("-Asset")
        .arg(ins.file())
        .arg("-Sha256")
        .arg(&f.asset(ins.portable).sha256)
        .arg("-Version")
        .arg(&f.version)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if personal { cmd.arg("-Personal"); }
    if on_exit.unwrap_or(false) {
        cmd.arg("-NoLaunch");
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    ready_to_install(&app)?;
    cmd.spawn().map_err(err)?;
    app.exit(0);
    Ok(())}
}

#[cfg(target_os="linux")] use crate::platform as tauri;
