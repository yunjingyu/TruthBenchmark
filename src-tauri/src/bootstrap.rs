//! Public installers contain the recipe only. Keep prepared files out of the application directory.
use serde_json::Value;
use std::{path::PathBuf, process::Stdio};
use tauri::{ipc::Channel, AppHandle, Manager};
use tokio::{io::{AsyncBufReadExt, BufReader}, process::Command, sync::Mutex};

type Res<T> = Result<T, String>;
static PREPARING: Mutex<()> = Mutex::const_new(());
pub(crate) const DATA_SHA: &str = "56a51aeed719710b329fe33ea38bea24123b96c787acb05517b3041f27077aa3";
fn err(e: impl std::fmt::Display) -> String { e.to_string() }

pub(crate) fn public(app: &AppHandle) -> bool {
#[cfg(target_os="linux")]
    { let _ = app; true }
#[cfg(not(target_os="linux"))]
    { app.config().identifier == "io.bairedon.truthbench.public" }
}
pub(crate) fn root(app: &AppHandle) -> Res<PathBuf> {
    Ok(app.path().app_local_data_dir().map_err(err)?.join("Truth200-v1"))
}
pub(crate) fn grader(app: &AppHandle) -> Res<PathBuf> {
    if public(app) && !cfg!(target_os="macos") { Ok(root(app)?.join("grader")) } else { Ok(crate::resource(app, "grader")) }
}

#[cfg(target_os="macos")]
pub(crate) const MAC_PYTHON: &str = "python/bin/python3.13";

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub fn public_build(app: AppHandle) -> bool { public(&app) }

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn public_setup(app: AppHandle) -> Res<bool> {
    if !public(&app) { return Ok(false); }
    let dir = root(&app)?;
    #[cfg(any(windows, target_os="linux"))]
    if dir.join("grader/runtime.sha256").is_file() {
        // Existing installations otherwise keep the old runner until a full reinstall.
        for (name, bundled) in [
            #[cfg(windows)]
            ("isolate.py", include_bytes!("../../grader/isolate.py").as_slice()),
            #[cfg(target_os="linux")]
            ("isolate.py", include_bytes!("../../web/isolate.py").as_slice()),
            ("wasi_runner.py", include_bytes!("../../grader/wasi_runner.py").as_slice()),
        ] {
            let path = dir.join("grader").join(name);
            if std::fs::read(&path).ok().as_deref() != Some(bundled) {
                let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
                std::fs::write(&tmp, bundled).map_err(err)?;
                std::fs::rename(tmp, path).map_err(err)?;
            }
        }
    }
#[cfg(target_os="linux")]
    return Ok(!["truth200.json.gz","grader/runtime.sha256","grader/venv/bin/python","grader/worker.py","grader/isolate.py","grader/wasi_runner.py","grader/wasi/python.wasm","grader/wasi/lib/python313.zip","grader/venv/lib/python3.13/site-packages/lm_eval/tasks/ifeval/utils.py","grader/nltk_data/tokenizers/punkt_tab/english/ortho_context.tab"].iter().all(|name|dir.join(name).is_file()));
    #[cfg(target_os="macos")]
    {
        // The interpreter and native modules belong to this app's architecture.
        // Only the verified question pack is installed in the user's data folder.
        for name in [MAC_PYTHON, "web/setup_linux.py", "scripts/setup_ca.py", "scripts/cacert.pem",
            "scripts/lcb-index.json", "scripts/topics.json", "grader/fetch_lcb.py", "grader/fetch_gpqa.py",
            "grader/worker.py", "grader/isolate.py", "grader/wasi_runner.py", "grader/wasi/python.wasm",
            "grader/wasi/lib/python313.zip", "grader/nltk_data/tokenizers/punkt_tab/english/ortho_context.tab",
            "python/lib/python3.13/site-packages/lm_eval/tasks/ifeval/utils.py"] {
            if !crate::resource(&app,name).is_file() {
                return Err(format!("Missing macOS grading resource: {name}. Reinstall Truth Benchmark."));
            }
        }
        return Ok(!dir.join("truth200.json.gz").is_file());
    }
#[cfg(not(any(target_os="linux", target_os="macos")))]
    Ok(!["truth200.json.gz","grader/runtime.sha256","grader/python.exe","grader/worker.py",
        "grader/wasi/python.wasm","grader/wasi/lib/python313.zip","grader/wasmtime/win32-x86_64/_wasmtime.dll",
        "grader/lm_eval/tasks/ifeval/utils.py","grader/nltk_data/tokenizers/punkt_tab/english/ortho_context.tab"]
        .iter().all(|name|dir.join(name).is_file()))
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn prepare_truth(app: AppHandle, from_file: bool, events: Channel<Value>) -> Res<bool> {
    if !public(&app) { return Err("Only available in the public installer".into()); }
    let _exclusive = PREPARING.try_lock().map_err(|_| "Setup already in progress")?;
#[cfg(not(any(target_os="linux", target_os="macos")))]
    let home = crate::resource(&app, "bootstrap");
#[cfg(target_os="linux")]
    let mut cmd=Command::new("python3");
    #[cfg(target_os="macos")]
    let mut cmd = Command::new(crate::resource(&app, MAC_PYTHON));
    #[cfg(any(target_os="linux",target_os="macos"))]
    cmd.args(["-I","-B","-u"]).arg(crate::resource(&app,"web/setup_linux.py")).arg(root(&app)?)
     .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::inherit()).kill_on_drop(true);
#[cfg(not(any(target_os="linux", target_os="macos")))]
    let mut cmd = Command::new(home.join("python.exe"));
#[cfg(not(any(target_os="linux", target_os="macos")))]
    cmd.current_dir(&home).args(["-I","-B","-X","utf8","-u","bootstrap.py"]).arg(root(&app)?)
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
#[cfg(target_os="linux")]
    if from_file {cmd.arg(app.upload.as_ref().ok_or("Select a pack")?);}
#[cfg(not(target_os="linux"))]
    if from_file {
        let Some(picked) = rfd::AsyncFileDialog::new()
            .add_filter("Truth 200", &["json", "gz"]).pick_file().await else {return Ok(false)};
        cmd.arg(picked.path());
    }
    let mut child = cmd.spawn().map_err(err)?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("No setup output")?).lines();
    let mut failed = None;
    while let Some(line) = lines.next_line().await.map_err(err)? {
        let ev: Value = serde_json::from_str(&line).map_err(err)?;
        if ev["step"].as_i64() == Some(-1) {
            failed = ev["detail"].as_str().map(str::to_owned);
        } else {
            events.send(ev).map_err(err)?;
        }
    }
    let result = child.wait().await.map_err(err)?;
    if let Some(reason) = failed { return Err(reason); }
    if !result.success() || public_setup(app).await? {
        return Err("Truth 200 setup did not finish".into());
    }
    Ok(true)
}
#[cfg(target_os="linux")] use crate::platform as tauri;
