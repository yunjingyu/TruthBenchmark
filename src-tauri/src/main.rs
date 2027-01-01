#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod community;
mod discovery;
mod modelmeta;
mod github_login;
mod runner;
mod credentials;
mod video;
mod store;
mod grade;
mod pack;
mod bootstrap;
mod updates;
use std::path::PathBuf;
use tauri::Manager;
fn resource(app:&tauri::AppHandle,rel:&str)->PathBuf{
 app.path().resource_dir().expect("app directory").join("resources").join(rel)
}
#[tauri::command]
async fn component_notices(app:tauri::AppHandle)->Result<String,String>{
 let name=if bootstrap::public(&app){"THIRD-PARTY-NOTICES.txt"}else{"video/NOTICE.txt"};
 let path=resource(&app,name);
 tauri::async_runtime::spawn_blocking(move||std::fs::read_to_string(path).map_err(|e|e.to_string()))
 .await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn app_arch() -> &'static str { std::env::consts::ARCH }
#[tauri::command]
fn startup_options()->Vec<String>{
 let args=std::env::args().skip(1).collect::<Vec<_>>();
 if matches!(args.first().map(String::as_str), Some("--view"|"--video")){args}else{vec![]}
}
#[tauri::command]
async fn save_video(app:tauri::AppHandle,name:String,automatic:bool,selected:Option<bool>)->Result<Option<String>,String>{
 if automatic {
   let stem = name.strip_suffix(".mp4").ok_or("Unsupported filename")?;
   let bits: Vec<_> = stem.split('-').collect();
   if !matches!(bits.len(),3|5) || bits[0]!="Truth" || !matches!(bits[bits.len()-1],"KO"|"EN") ||
      bits[1..bits.len()-1].iter().any(|s|s.is_empty()||s.len()>10||!s.bytes().all(|c|c.is_ascii_digit())) {
     return Err("Unsupported filename".into())
   }
   let folder=if selected.unwrap_or(false) {
     app.state::<video::VideoState>().folder.lock().map_err(|_|"Folder unavailable")?.clone().ok_or("Choose a folder")?
   } else { app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("Exports") };
   std::fs::create_dir_all(&folder).map_err(|e|format!("{} {e}",folder.display()))?;
   let path=folder.join(format!("{stem}-{}.mp4",uuid::Uuid::new_v4().simple()));
   video::approve_path(&app,path.clone())?;
   return Ok(Some(path.to_string_lossy().into_owned()));
 }
 let default:String=name.chars().filter(|x|x.is_ascii_alphanumeric()||"-_.".contains(*x)).collect();
 let Some(file)=rfd::AsyncFileDialog::new().add_filter("MPEG-4", &["mp4"]).set_file_name(&default).save_file().await else{return Ok(None)};
 let path=file.path().to_path_buf();video::approve_path(&app,path.clone())?;
 Ok(Some(path.to_string_lossy().to_string()))
}
fn main(){
 let mut context=tauri::generate_context!();
 // A personal installation opts into this identity before its first binary-only
 // upgrade. Ordinary public installs never use the private app data directory.
 if std::env::current_exe().ok().and_then(|exe| exe.parent().map(|d|d.join(".truth-personal-v1")))
    .and_then(|p|std::fs::read_to_string(p).ok()).as_deref()==Some("io.bairedon.truthbench"){
   context.config_mut().identifier="io.bairedon.truthbench".into();
   context.config_mut().product_name=Some("Truth Benchmark".into());
 }
 tauri::Builder::default()
 .manage(video::VideoState::default()).manage(grade::Grader::default())
 .setup(|app|{app.manage(store::Db::open(app.handle()).map_err(std::io::Error::other)?);Ok(())})
 .invoke_handler(tauri::generate_handler![
    credentials::save_api_key,credentials::forget_api_key,performance_image,runner::performance_tokens,discovery::performance_discover,discovery::community_discover,github_login::community_login,community::community_enabled,community::community_github,community::performance_share,community::community_read,community::community_file,community::community_unchanged,community::community_hardware,bootstrap::public_setup,bootstrap::public_build,bootstrap::prepare_truth,pack::list_packs,pack::section_pack,pack::import_pack,pack::select_pack,grade::get_pack,grade::grade_answer,discovery::local_openai_models,runner::models,runner::generate,runner::cancel_request,
    store::list_projects,store::delete_project,store::save_project,store::project_counts,store::list_runs,store::load_attempts,store::load_detail,store::save_environment,store::save_run,store::rename_run,store::save_attempt,store::export_record,store::import_record,
    updates::check_update,updates::download_update,updates::install_update,updates::staged_update,updates::update_result,
    component_notices,app_arch,startup_options,save_video,video::choose_video_folder,video::open_video_folder,video::encoder_status,video::prepare_encoder,video::video_start,video::video_frame,video::video_finish,video::video_cancel])
 .run(context).expect("Truth Benchmark failed to start");
}

#[tauri::command]
async fn performance_image(request:tauri::ipc::Request<'_>)->Result<bool,String>{
 let tauri::ipc::InvokeBody::Raw(bytes)=request.body() else {return Err("Expected PNG".into())};
 if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.len()>32*1024*1024 {return Err("Invalid PNG".into())}
 let Some(file)=rfd::AsyncFileDialog::new().add_filter("PNG",&["png"]).set_file_name("Truth-Performance.png").save_file().await else{return Ok(false)};
 if !file.path().extension().is_some_and(|x|x.eq_ignore_ascii_case("png")) {return Err("PNG only".into())}
 std::fs::write(file.path(),bytes).map_err(|e|e.to_string())?;
 Ok(true)
}

// Both the bundled CLI and the optional encoder are architecture-specific.
// Check the expected binary directly, without searching the caller's PATH.
#[cfg(target_os = "macos")]
fn mac_tool(path: PathBuf, expected: &str) -> Result<PathBuf, String> {
    use sha2::{Digest, Sha256};
    use std::{io::Read, os::unix::fs::PermissionsExt};

    let name = path.file_name().ok_or("Invalid tool path")?.to_string_lossy();
    let missing = || format!("{name} is missing or not executable.");
    let meta = path.symlink_metadata().map_err(|_| missing())?;
    if !path.is_absolute() || !meta.is_file() || meta.permissions().mode() & 0o111 == 0 {
        return Err(missing());
    }
    let mut file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut sha = Sha256::new();
    let mut buf = vec![0; 256 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 { break; }
        sha.update(&buf[..n]);
    }
    if format!("{:x}", sha.finalize()) != expected {
        return Err(format!("{name} failed SHA-256 verification."));
    }
    Ok(path)
}
