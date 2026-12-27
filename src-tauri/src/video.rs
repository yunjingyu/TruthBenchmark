//! One-shot, dialog-authorized MP4 export. No shell or file access commands are exposed.
#[cfg(not(target_os = "macos"))]
use sha2::{Digest, Sha256};
#[cfg(not(target_os = "macos"))]
use std::{fs::File, io::Read};
use std::{
    path::PathBuf,
    process::Stdio,
    sync::Mutex,
};
use tauri::{ipc::{InvokeBody, Request}, AppHandle, Manager, State};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    process::{Child, Command},
    sync::Mutex as AsyncMutex,
};
use uuid::Uuid;

#[cfg(target_os="linux")]const FFMPEG_SHA256:&str="e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99";
#[cfg(windows)]
const FFMPEG_SHA256: &str = "3256173f3f8bffd7df12227c68adf68025edb1832273a9530688a7bb1ed8edec";
#[cfg(all(target_os = "macos", not(debug_assertions)))]
const FFMPEG_SHA256: &str = env!("TRUTH_MAC_FFMPEG_SHA256");
#[cfg(all(target_os = "macos", debug_assertions))]
const FFMPEG_SHA256: &str = match option_env!("TRUTH_MAC_FFMPEG_SHA256") {
    Some(hash) => hash,
    None => "",
};
const DEFAULT_FRAMES: usize = 1200;

#[derive(Default)]
pub struct VideoState {
    pub(crate) folder: Mutex<Option<PathBuf>>,
    pub(crate) completed: Mutex<Vec<PathBuf>>,
    approved: Mutex<Option<PathBuf>>,
    job: AsyncMutex<Option<Export>>,
}

impl VideoState {
    pub(crate) fn updating_busy(&self) -> bool {
        self.job.try_lock().map(|job| job.is_some()).unwrap_or(true) || INSTALLING.try_lock().is_err()
    }
}

struct Export {
    id: String,
    frames: usize,
    expected: usize,
    output: PathBuf,
    staging: PathBuf,
    child: Child,
    stderr: tauri::async_runtime::JoinHandle<String>,
}

// Only the native save dialog calls this. The webview cannot grant itself a path.
pub fn approve_path(app: &AppHandle, path: PathBuf) -> Result<(), String> {
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or_default();
    if !path.is_absolute() || !ext.eq_ignore_ascii_case("mp4")
        || path.file_name().and_then(|s| s.to_str()).is_none_or(|s| s.contains(':'))
        || !path.parent().is_some_and(|p| p.is_dir())
        || path.symlink_metadata().is_ok_and(|m| !m.is_file())
    {
        return Err("Choose a regular .mp4 destination in an existing directory.".into());
    }
    let state = app.state::<VideoState>();
    *state.approved.lock().map_err(|_| "Save dialog unavailable")? = Some(path);
    Ok(())
}

fn pinned_encoder(app: &AppHandle) -> Result<PathBuf, String> {
#[cfg(target_os="linux")]
    return Ok(app.app_local_data_dir()?.join("video/ffmpeg"));
#[cfg(target_os="macos")]
    return Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?
        .join("video").join(std::env::consts::ARCH).join("ffmpeg"));
#[cfg(windows)]
    if crate::bootstrap::public(app) {
        Ok(app.path().app_local_data_dir().map_err(|e|e.to_string())?
            .join("video").join("ffmpeg.exe"))
    } else {
        Ok(crate::resource(app, "video/ffmpeg.exe"))
    }
}

static INSTALLING: AsyncMutex<()> = AsyncMutex::const_new(());

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn encoder_status(app: AppHandle) -> Result<String, String> {
    let pinned = pinned_encoder(&app)?;
    let public = crate::bootstrap::public(&app);
    tauri::async_runtime::spawn_blocking(move || {
        match verify_encoder(pinned.clone()) {
            Ok(e) if e == pinned => Ok("verified".to_string()),
            Ok(_) if public => Ok("path".to_string()),
            Err(_) if public => Ok("missing".to_string()),
            Ok(_) => Ok("path-local".to_string()),
            Err(e) => Err(e),
        }
    }).await.map_err(|e|e.to_string())?
}

// An explicit user action. Paths, script and arguments belong to the app.
#[cfg(target_os="linux")]
pub async fn prepare_encoder(app:AppHandle)->Result<(),String>{
 let _guard=INSTALLING.try_lock().map_err(|_|"Installing FFmpeg")?;
 let dir=app.path().app_local_data_dir()?.join("video");
 let status=Command::new("python3").args(["-I","-B"]).arg(crate::resource(&app,"web/encoder.py")).arg(&dir).status().await.map_err(|e|e.to_string())?;
 if !status.success(){return Err("Install ffmpeg with libx264 or install uv and retry".into())}
 Ok(())
}
#[cfg(not(target_os="linux"))]
#[tauri::command]
pub async fn prepare_encoder(app: AppHandle) -> Result<(), String> {
    if !crate::bootstrap::public(&app) { return Err("Public build only".into()); }
    let _guard = INSTALLING.try_lock().map_err(|_| "Encoder setup already in progress")?;
    let path = pinned_encoder(&app)?;
    #[cfg(windows)]
    let (home, python) = (crate::resource(&app, "bootstrap"), crate::resource(&app, "bootstrap/python.exe"));
    #[cfg(target_os = "macos")]
    let (home, python) = (crate::resource(&app, "scripts"), crate::resource(&app, crate::bootstrap::MAC_PYTHON));
    let mut cmd = Command::new(python);
    #[cfg(target_os = "macos")]
    cmd.env("TRUTH_MAC_FFMPEG_SHA256", FFMPEG_SHA256);
    cmd.current_dir(&home).args(["-I","-B","-X","utf8","-u","prepare_video.py","--public"])
        .arg(path.parent().ok_or("Invalid encoder folder")?)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let result = cmd.output().await.map_err(|e| e.to_string())?;
    if !result.status.success() {
        let log = String::from_utf8_lossy(&result.stderr);
        return Err(log.lines().last().unwrap_or("Encoder setup failed").to_owned());
    }
    tauri::async_runtime::spawn_blocking(move || {
        if verify_encoder(path.clone())? != path { return Err("Encoder installation incomplete".to_owned()); }
        Ok(())
    }).await.map_err(|e|e.to_string())?
}

#[cfg(target_os = "macos")]
fn verify_encoder(path: PathBuf) -> Result<PathBuf, String> {
    crate::mac_tool(path, FFMPEG_SHA256)
}
#[cfg(not(target_os = "macos"))]
fn verify_encoder(path: PathBuf) -> Result<PathBuf, String> {
    // Private installs pin the bundled encoder. A corrupt bundle must never be
    // silently replaced by something from PATH. Public installs may omit it.
    match std::fs::symlink_metadata(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let path_env = std::env::var_os("PATH").unwrap_or_default();
            let exe = std::env::split_paths(&path_env)
                .filter(|dir| dir.is_absolute())
                .map(|dir| dir.join(if cfg!(target_os="linux"){"ffmpeg"}else{"ffmpeg.exe"}))
                .find(|exe| exe.is_file());
            return exe.ok_or_else(|| "FFMPEG_MISSING".to_owned());
        }
        Err(e) => return Err(format!("Cannot inspect bundled FFmpeg: {e}")),
        Ok(_) => {}
    }
    if !path.is_absolute() || !path.is_file() {
        return Err("Bundled FFmpeg is missing. Reinstall Truth Benchmark.".into());
    }
    let mut file = File::open(&path).map_err(|e| e.to_string())?;
    let mut sha = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 { break; }
        sha.update(&buf[..n]);
    }
    if format!("{:x}", sha.finalize()) != FFMPEG_SHA256 {
        return Err("Bundled FFmpeg failed SHA-256 verification.".into());
    }
    Ok(path)
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn video_start(
    app: AppHandle,
    state: State<'_, VideoState>,
    path: String,
    frame_count: Option<usize>,
) -> Result<String, String> {
    let expected = frame_count.unwrap_or(DEFAULT_FRAMES);
    if expected < 150 || expected % 30 != 0 {
        return Err("Expected at least five seconds at 30 fps.".into());
    }
    let mut slot = state.job.lock().await;
    if slot.is_some() { return Err("A video export is already running.".into()); }
    let output = state.approved.lock().map_err(|_| "Save dialog unavailable")?
        .take().filter(|p| p.as_os_str() == std::ffi::OsStr::new(&path))
        .ok_or("Please choose this destination in the save dialog.")?;
    let id = Uuid::new_v4().to_string();
    let staging = output.with_file_name(format!(".truth-{id}.mp4"));
    let encoder = pinned_encoder(&app)?;
    let exe = tauri::async_runtime::spawn_blocking(move || verify_encoder(encoder))
        .await.map_err(|e| e.to_string())??;
    let mut cmd = Command::new(&exe);
    cmd.current_dir(exe.parent().ok_or("Invalid encoder path")?)
        .env_remove("FFREPORT")
        .args(["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-n",
               "-protocol_whitelist", "pipe", "-f", "image2pipe", "-framerate", "30",
               "-vcodec", "mjpeg", "-i", "pipe:0", "-an", "-c:v", "libx264",
               "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
               "-threads", "8", "-bf", "0", "-g", "30", "-movflags", "+faststart",
               "-color_primaries", "bt709", "-colorspace", "bt709", "-color_trc", "bt709",
               "-vf", "scale=1920:1080:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709",
               "-f", "mp4"])
        .arg(&staging)
        .stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let mut child = cmd.spawn().map_err(|e| format!("Cannot start FFmpeg: {e}"))?;
    let mut pipe = child.stderr.take().ok_or("FFmpeg log pipe unavailable")?;
    // Drain stderr continuously so a failing encoder cannot block its own input pipe.
    let stderr = tauri::async_runtime::spawn(async move {
        let mut buf = [0u8; 4096];
        let mut tail = Vec::new();
        while let Ok(n) = pipe.read(&mut buf).await {
            if n == 0 { break; }
            tail.extend_from_slice(&buf[..n]);
            if tail.len() > 8192 { tail.drain(..tail.len() - 8192); }
        }
        String::from_utf8_lossy(&tail).trim().to_owned()
    });
    *slot = Some(Export { id: id.clone(), frames: 0, expected, output, staging, child, stderr });
    Ok(id)
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn video_frame(state: State<'_, VideoState>, request: Request<'_>) -> Result<(), String> {
    let headers = request.headers();
    let id = headers.get("x-export").and_then(|v| v.to_str().ok()).ok_or("Missing export ID")?;
    let index = headers.get("x-frame").and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<usize>().ok()).ok_or("Missing frame number")?;
    let InvokeBody::Raw(bytes) = request.body() else { return Err("Expected a JPEG frame".into()); };
    if bytes.len() > 8 * 1024 * 1024 || !bytes.starts_with(&[0xff, 0xd8, 0xff]) || !bytes.ends_with(&[0xff, 0xd9]) {
        return Err("Invalid JPEG video frame.".into());
    }
    let mut slot = state.job.lock().await;
    let job = slot.as_mut().filter(|j| j.id == id).ok_or("Unknown export")?;
    if index != job.frames || index >= job.expected { return Err("Out-of-order video frame.".into()); }
    let input = job.child.stdin.as_mut().ok_or("FFmpeg input closed")?;
    if let Err(e) = input.write_all(bytes).await {
        let _ = job.child.kill().await;
        let log = (&mut job.stderr).await.unwrap_or_default();
        return Err(format!("FFmpeg input failed: {e} {log}"));
    }
    job.frames += 1;
    Ok(())
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn video_finish(state: State<'_, VideoState>, id: String) -> Result<u64, String> {
    let mut slot = state.job.lock().await;
    let job = slot.as_mut().filter(|j| j.id == id).ok_or("Unknown export")?;
    if job.frames != job.expected {
        return Err(format!("Received {} of {} frames", job.frames, job.expected));
    }
    drop(job.child.stdin.take());
    let status = job.child.wait().await.map_err(|e| e.to_string())?;
    if !status.success() {
        let message = (&mut job.stderr).await.unwrap_or_default();
        return Err(format!("FFmpeg ({status}): {message}"));
    }
    // Only replace the selected destination after the full MP4 has been finalized.
    let bytes = std::fs::metadata(&job.staging).map_err(|e| e.to_string())?.len();
    if bytes == 0 { return Err("FFmpeg produced an empty file".into()); }
    std::fs::rename(&job.staging, &job.output).map_err(|e| format!("Cannot save video: {e}"))?;
    let mut completed = state.completed.lock().unwrap_or_else(|e|e.into_inner());
    completed.insert(0, job.output.clone());
    completed.truncate(2);
    *slot = None;
    Ok(bytes)
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn video_cancel(state: State<'_, VideoState>, id: String) -> Result<(), String> {
    let mut slot = state.job.lock().await;
    if slot.as_ref().is_some_and(|j| j.id == id) {
        if let Some(mut job) = slot.take() {
            let _ = job.child.kill().await;
            if let Err(e) = std::fs::remove_file(job.staging) {
                if e.kind() != std::io::ErrorKind::NotFound { return Err(e.to_string()); }
            }
        }
    }
    Ok(())
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn choose_video_folder(state: State<'_, VideoState>) -> Result<Option<String>, String> {
#[cfg(not(target_os="linux"))]
    let Some(file) = rfd::AsyncFileDialog::new().pick_folder().await else { return Ok(None) };
#[cfg(target_os="linux")]
    let Some(folder)=crate::linux_host::choose(true,true).await?.into_iter().next() else{return Ok(None)};
#[cfg(not(target_os="linux"))]
    let folder = file.path().to_path_buf();
    *state.folder.lock().map_err(|_| "Folder unavailable")? = Some(folder.clone());
    Ok(Some(folder.to_string_lossy().into_owned()))
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub fn open_video_folder(state: State<'_, VideoState>, path: String) -> Result<(), String> {
    let completed = state.completed.lock().map_err(|_| "Export unavailable")?;
    let folder = completed.iter().find(|p| p.to_string_lossy() == path)
        .and_then(|p| p.parent()).filter(|p| p.is_dir()).ok_or("Export folder unavailable")?;
#[cfg(target_os="linux")]
    let explorer = crate::linux_host::tool("xdg-open")?;
#[cfg(target_os = "macos")]
    let explorer = PathBuf::from("/usr/bin/open");
#[cfg(windows)]
    let explorer = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows unavailable")?).join("explorer.exe");
    std::process::Command::new(explorer).arg(folder).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os="linux")] use crate::platform as tauri;
