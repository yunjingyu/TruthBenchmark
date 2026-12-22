use crate::{err, resource, AppHandle, Value};
use std::{fs, path::PathBuf};
use tokio::process::Command;
pub fn tool(name: &str) -> Result<PathBuf, String> {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
        .ok_or_else(|| format!("Install {name} on the Linux host"))
}
pub fn resources(app: &AppHandle) -> Result<(), String> {
    macro_rules! unpack { ($($path:literal),*)=>{$({
  let file=resource(app,$path);
  fs::create_dir_all(file.parent().unwrap()).map_err(err)?;
  let bytes=include_bytes!(concat!("../",$path));
  if fs::read(&file).ok().as_deref()!=Some(bytes.as_slice()){fs::write(file,bytes).map_err(err)?;}
 })*};}
    unpack!(
        "NOTICE.txt",
        "grader/fetch_lcb.py",
        "grader/fetch_gpqa.py",
        "grader/worker.py",
        "grader/wasi_runner.py",
        "scripts/topics.json",
        "scripts/lcb-index.json",
        "web/setup_linux.py",
        "web/isolate.py",
        "web/encoder.py"
    );
    Ok(())
}
pub async fn choose(single: bool, folder: bool) -> Result<Vec<PathBuf>, String> {
    let mut cmd = Command::new(tool("zenity")?);
    cmd.arg("--file-selection");
    if folder {
        cmd.arg("--directory");
    }
    if !single {
        cmd.args(["--multiple", "--separator=\n"]);
    }
    let result = cmd.output().await.map_err(err)?;
    if !result.status.success() && !result.stderr.is_empty() {
        return Err(String::from_utf8_lossy(&result.stderr).into_owned());
    }
    Ok(String::from_utf8_lossy(&result.stdout)
        .lines()
        .map(PathBuf::from)
        .collect())
}
pub async fn info(arg: &str) -> Result<Value, String> {
    let out = Command::new("python3")
        .args(["-I", "-c", include_str!("../web/host.py"), arg])
        .kill_on_drop(true)
        .output()
        .await
        .map_err(err)?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    serde_json::from_slice(&out.stdout).map_err(err)
}
pub static RESTART_KEY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
pub fn restart(exe: PathBuf, on_exit: bool) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        if !on_exit {
            use std::os::unix::process::CommandExt;
            eprintln!(
                "{}",
                std::process::Command::new(exe)
                    .env("TRUTH_RESTART", RESTART_KEY.get().unwrap())
                    .exec()
            );
        }
        std::process::exit(0)
    });
}
