use serde_json::{json, Value};
use sha2::{Digest, Sha256};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{
    fs,
    io::{Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::Manager;
type R = Result<Value, String>;
static ENABLED: AtomicBool = AtomicBool::new(false);
pub fn enabled() -> bool { ENABLED.load(Ordering::SeqCst) }
fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    cmd
}
fn stamp(p: &std::path::Path, m: &fs::Metadata) -> Result<String, String> {
    let ns = m
        .modified()
        .map_err(|_| "Modification time unavailable")?
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "Invalid timestamp")?
        .as_nanos();
    Ok(format!(
        "{:x}",
        Sha256::digest(format!("{:?}:{}:{}", p, m.len(), ns).as_bytes())
    ))
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_unchanged(app: tauri::AppHandle, sha: String) -> Result<bool, String> {
    if !hex(&sha, 64) {
        return Err("Invalid file ID".into());
    }
    let file = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "Storage")?
        .join("fingerprints")
        .join(format!("{sha}.json"));
    tauri::async_runtime::spawn_blocking(move || {
        let entries: Vec<(PathBuf, String)> =
            serde_json::from_slice(&fs::read(file).map_err(|_| "Re-select the model or engine")?)
                .map_err(|_| "Fingerprint cache")?;
        for (p, s) in entries {
            if stamp(&p, &fs::metadata(&p).map_err(|_| "File missing")?)? != s {
                return Ok(false);
            }
        }
        Ok(true)
    })
    .await
    .map_err(|_| "File check")?
}
fn gh(method: &str, path: &str, data: Value) -> R {
    let exe = crate::github_login::gh_path()?;
    let mut cmd = Command::new(exe);
    hidden(&mut cmd)
        .args(["api", "--hostname", "github.com", "-X", method, path])
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env_remove("GH_TOKEN")
        .env_remove("GITHUB_TOKEN");
    if !data.is_null() {
        cmd.args(["--input", "-"]);
    }
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Install GitHub CLI, then run gh auth login")?;
    if !data.is_null() {
        child
            .stdin
            .take()
            .unwrap()
            .write_all(data.to_string().as_bytes())
            .map_err(|_| "GitHub request interrupted")?
    }
    let output = child.wait_with_output().map_err(|_| "GitHub offline")?;
    if !output.status.success() {
        return Err(
            "GitHub request failed. Check network and gh auth status (gist, public_repo).".into(),
        );
    }
    serde_json::from_slice(&output.stdout).map_err(|_| "Invalid GitHub response".into())
}
fn answer_files(extra: &str) -> Result<serde_json::Map<String, Value>, String> {
    if extra.is_empty() || extra.len() > 9_000_000 || !extra.is_ascii() {
        return Err("Invalid answer attachment".into());
    }
    let mut files=serde_json::Map::new();
    for (i,chunk) in extra.as_bytes().chunks(750000).enumerate() {
        files.insert(format!("answers-{i:02}.txt"), json!({"content":std::str::from_utf8(chunk).map_err(|e| e.to_string())?}));
    }
    files.insert("answers.sha256".into(),json!({"content":format!("{:x}",Sha256::digest(extra.as_bytes()))}));
    Ok(files)
}

// Ranking visibility is independent of future automatic submissions.
// Never edit the issue body or the public Gist when changing visibility.
fn run_reference(issue: &Value, me: &Value, request: &Value) -> R {
    let uid = me["id"].as_u64().filter(|id| *id > 0).ok_or("Sign in to GitHub")?;
    if !me["login"].is_string() || me["login"] != request["login"]
        || issue["user"]["id"] != uid || !issue["pull_request"].is_null()
        || issue["number"] != request["issue"] {
        return Err("Check GitHub account and run owner".into());
    }
    let reference: Value = serde_json::from_str(issue["body"].as_str().ok_or("Missing reference")?)
        .map_err(|_| "Invalid run reference")?;
    let gist = reference["gist"].as_str().ok_or("Missing Gist")?;
    if !hex(gist,32) || issue["title"] != format!("Run {gist}")
        || !hex(reference["sha"].as_str().unwrap_or(""),64)
        || !hex(reference["rev"].as_str().unwrap_or(""),40)
        || !matches!(issue["state"].as_str(),Some("open"|"closed"))
        || ["gist","sha","rev"].iter().any(|&k| !request[k].is_null() && request[k]!=reference[k]) {
        return Err("Run reference changed".into());
    }
    let excluded = issue["labels"].as_array().is_some_and(|labels|labels.iter().any(|v|v["name"]=="excluded"));
    Ok(json!({"issue":issue["number"],"gist":gist,"sha":reference["sha"],"rev":reference["rev"],
        "closed":issue["state"]=="closed","canRestore":issue["closed_by"]["id"]==uid && !excluded && issue["locked"]!=true}))
}
fn manage_run(action:&str, request:&Value, api:impl Fn(&str,&str,Value)->R) -> R {
    let number=request["issue"].as_u64().filter(|n|*n>0).ok_or("Invalid issue")?;
    let path=format!("{RESULT_ISSUES}/{number}");
    let me=api("GET","user",Value::Null)?;
    let issue=api("GET",&path,Value::Null)?;
    let current=run_reference(&issue,&me,request)?;
    if action=="run_status" {return Ok(current)}
    if ["gist","sha","rev"].iter().any(|&k|request[k]!=current[k]) {return Err("Check the run again".into())}
    let target=match action {
        "withdraw_run" => "closed",
        "restore_run" if current["canRestore"]==true => "open",
        _ => return Err("Cannot change this ranking entry".into())
    };
    if issue["state"]==target {return Ok(current)}
    let changed=api("PATCH",&path,json!({"state":target}))?;
    if changed["state"]!=target {return Err("Ranking change not confirmed".into())}
    run_reference(&changed,&me,request)
}

#[cfg(test)]
mod visibility_tests {
    use super::*;
    #[test]
    fn only_owned_pinned_runs_can_change_visibility(){
        let me=json!({"id":12,"login":"owner"});
        let gist="a".repeat(32);
        let request=json!({"issue":17,"login":"owner","gist":gist,"sha":"b".repeat(64),"rev":"c".repeat(40)});
        let issue=json!({"number":17,"title":format!("Run {gist}"),"state":"open","user":me,
            "body":json!({"gist":gist,"sha":request["sha"],"rev":request["rev"]}).to_string()});
        let api=|method:&str,path:&str,data:Value| -> R {
            if path=="user" {return Ok(me.clone())}
            assert_eq!(path,"repos/yunjingyu/TruthBenchmark-Results/issues/17");
            if method=="GET" {return Ok(issue.clone())}
            assert_eq!(method,"PATCH");
            assert_eq!(data,json!({"state":"closed"}));
            let mut closed=issue.clone();
            closed["state"]=json!("closed");
            closed["closed_by"]=me.clone();
            Ok(closed)
        };
        assert_eq!(manage_run("withdraw_run",&request,api).unwrap()["closed"],true);
        for key in ["login","gist","rev","sha"] {
            let mut other=request.clone();
            other[key]=Value::Null;
            assert!(manage_run("withdraw_run",&other,api).is_err());
        }
        let mut other=issue.clone();
        other["user"]["id"]=json!(21);
        assert!(run_reference(&other,&me,&request).is_err());
        assert!(manage_run("restore_run",&request,api).is_err());
        assert!(manage_run("withdraw_run",&request,|_,_,_|Err("Offline".into())).is_err());
    }
}

fn hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|b| b.is_ascii_hexdigit())
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub fn community_enabled(enabled: bool) {
    ENABLED.store(enabled, Ordering::SeqCst)
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_github(action: String, payload: Value) -> R {
    tauri::async_runtime::spawn_blocking(move||{
 if matches!(action.as_str(),"run_status"|"withdraw_run"|"restore_run"){return manage_run(&action,&payload,gh)}
 if action=="account"{return Ok(gh("GET","user",Value::Null)?["login"].clone())}
 if !ENABLED.load(Ordering::SeqCst){return Err("Sharing disabled".into())}
 let id=payload["gist"].as_str().unwrap_or("");
 let sha=payload["sha"].as_str().unwrap_or("");
 let data=payload["data"].as_str().unwrap_or("");
 let extra=payload["extra"].as_str().unwrap_or("");
 match action.as_str(){
 "begin" if data.len()<8192=>{
 let header:Value=serde_json::from_str(data).map_err(|_|"Invalid header")?;
 if (header["pack"]!="12993ba9c675d81cc15a88d91929643b6ba5aabfd8d36a09722a7da14ba95c02" && header["pack"]!="7c343042df46c8a3bf79f0305a3ffd1ccaa75a530ea4440d971ec0310e177899")||header["schema"]!=1{return Err("Invalid pack".into())}
 let r=gh("POST","gists",json!({"public":true,"description":"Truth Benchmark · session","files":{"start.json":{"content":data}}}))?;
 Ok(json!({"gist":r["id"],"user":r["owner"]["login"]}))
 },
 "append_answers" if hex(id,32)&&hex(sha,64)=>{
    let n=payload["issue"].as_u64().ok_or("Missing issue")?;
    let path=format!("repos/yunjingyu/TruthBenchmark-Results/issues/{n}");
    let issue=gh("GET",&path,Value::Null)?;
    let reference:Value=serde_json::from_str(issue["body"].as_str().ok_or("Missing reference")?).map_err(|e| e.to_string())?;
    let me=gh("GET","user",Value::Null)?;
    if issue["state"]!="open" || issue["title"]!=format!("Run {id}") || me["id"].is_null() ||
        me["id"]!=issue["user"]["id"] || reference["gist"]!=id || reference["sha"]!=sha ||
        reference["rev"]!=payload["rev"] {return Err("Submission changed".into())}
    let gist=gh("GET",&format!("gists/{id}"),Value::Null)?;
    let header:Value=serde_json::from_str(gist["files"]["start.json"]["content"].as_str().ok_or("Missing header")?).map_err(|e| e.to_string())?;
    if gist["public"]!=true || gist["owner"]["id"]!=me["id"] || header["legacy"]!=true ||
        (header["pack"]!="12993ba9c675d81cc15a88d91929643b6ba5aabfd8d36a09722a7da14ba95c02" && header["pack"]!="7c343042df46c8a3bf79f0305a3ffd1ccaa75a530ea4440d971ec0310e177899") {return Err("Not an owned legacy submission".into())}
    let files=answer_files(extra)?;
    if !ENABLED.load(Ordering::SeqCst){return Err("Upload paused".into())}
    // A retry after a failed issue edit may reuse the identical attachment.
    let latest=if gist["history"][0]["version"]==reference["rev"] {
        gh("PATCH",&format!("gists/{id}"),json!({"files":files}))?
    }else if gist["files"]["answers.sha256"]["content"]==files["answers.sha256"]["content"] {
        gist
    }else{return Err("Gist changed".into())};
    let latest=if latest["history"][0]["version"].is_string(){latest}else{gh("GET",&format!("gists/{id}"),Value::Null)?};
    let rev=latest["history"][0]["version"].as_str().ok_or("Missing revision")?;
    if !hex(rev,40){return Err("Invalid revision".into())}
    gh("PATCH",&path,json!({"body":json!({"gist":id,"sha":sha,"rev":rev}).to_string()}))?;
    Ok(json!(n))
 },
 "finish" if hex(id,32)&&hex(sha,64)&&data.len()<=9_000_000&&format!("{:x}",Sha256::digest(data.as_bytes()))==sha=>{
 let mut files=if extra.is_empty(){serde_json::Map::new()}else{answer_files(extra)?};
 if !data.is_ascii(){return Err("Encoding error".into())}
 for (i,b) in data.as_bytes().chunks(750000).enumerate(){
 files.insert(format!("run-{i:02}.txt"),json!({"content":std::str::from_utf8(b).unwrap()}));
 }
 let r=gh("PATCH",&format!("gists/{id}"),json!({"files":files}))?;
 let r=if r["history"][0]["version"].is_string(){r}else{gh("GET",&format!("gists/{id}"),Value::Null)?};
 let rev=r["history"][0]["version"].as_str().ok_or("No revision")?;
 if !hex(rev,40)||!ENABLED.load(Ordering::SeqCst){return Err("Upload paused".into())}
 let issue=gh("POST","repos/yunjingyu/TruthBenchmark-Results/issues",json!({"title":format!("Run {}",id),"body":json!({"gist":id,"sha":sha,"rev":rev}).to_string()}))?;
 Ok(issue["number"].clone())
 },
 _=>Err("Invalid request".into())
 }
 }).await.map_err(|_|"GitHub client failed")?
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_read(resource: String) -> R {
    let patch = matches!(resource.as_str(), "patch_ko" | "patch_en");
    let url = if patch {
        let file = if resource == "patch_ko" { "README.ko.md" } else { "README.md" };
        format!("https://raw.githubusercontent.com/yunjingyu/TruthBenchmark/main/{file}")
    } else if resource == "performance_base" {
        "https://raw.githubusercontent.com/yunjingyu/TruthBenchmark-Results/main/site/performance.json".to_string()
    } else if resource == "rankings" {
        "https://yunjingyu.github.io/TruthBenchmark-Results/index.json".to_string()
    } else if resource == "performance" {
        "https://yunjingyu.github.io/TruthBenchmark-Results/performance.json".to_string()
    } else {
        let (id, rev) = resource.split_once('/').ok_or("Invalid reference")?;
        if !hex(id, 32) || !hex(rev, 40) {
            return Err("Invalid reference".into());
        }
        format!("https://api.github.com/gists/{id}/{rev}")
    };
    let mut r = reqwest::Client::builder()
        .user_agent("TruthBenchmark")
        .timeout(std::time::Duration::from_secs(if patch { 8 } else { 35 }))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Client")?
        .get(url)
        .send()
        .await
        .map_err(|_| "Offline")?;
    if r.status() != 200 {
        return Err(format!("GitHub HTTP {}", r.status()));
    }
    let mut bytes = Vec::new();
    let limit = if patch { 512_000 } else { 16_000_000 };
    while let Some(b) = r.chunk().await.map_err(|_| "Read failed")? {
        if bytes.len() + b.len() > limit {
            return Err("Data too large".into());
        }
        bytes.extend_from_slice(&b)
    }
    if patch {
        return String::from_utf8(bytes).map(Value::String).map_err(|_| "Invalid text".into());
    }
    serde_json::from_slice(&bytes).map_err(|_| "Invalid JSON".into())
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_file(app: tauri::AppHandle, engine: bool) -> R {
#[cfg(not(target_os="linux"))]
    let dialog = rfd::AsyncFileDialog::new();
#[cfg(not(target_os="linux"))]
    let paths = if engine {
        #[cfg(windows)]
        let dialog=dialog.add_filter("Engine", &["exe", "dll"]);
        dialog.pick_file()
            .await
            .map(|v| vec![v])
    } else {
        dialog
            .add_filter(
                "Model",
                &[
                    "gguf",
                    "basalt",
                    "safetensors",
                    "bin",
                    "ggml",
                    "onnx",
                    "pt",
                    "pth",
                    "mlx",
                ],
            )
            .pick_files()
            .await
    };
#[cfg(not(target_os="linux"))]
    let Some(list) = paths else {
        return Ok(Value::Null);
    };
    let root = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "Storage")?
        .join("fingerprints");
#[cfg(target_os="linux")]
    let paths=crate::linux_host::choose(engine,false).await?;
    #[cfg(target_os="linux")]
    if paths.is_empty(){return Ok(Value::Null);}
#[cfg(not(target_os="linux"))]
    let paths = list.iter().map(|h| h.path().to_owned()).collect();
    tauri::async_runtime::spawn_blocking(move || fingerprint(&root, paths))
        .await.map_err(|_|"Hash failed")?
}
pub fn fingerprint(root: &std::path::Path, paths: Vec<PathBuf>) -> R {
        if paths.is_empty(){return Err("No files".into())}
        fs::create_dir_all(root).map_err(|_| "Storage")?;
        let mut parts = Vec::new();
        let mut total = 0u64;
        let mut files = Vec::new();
        for path in &paths {
            let p = path.as_path();
            let mut f = fs::File::open(p).map_err(|_| "Cannot open file")?;
            let m = f.metadata().map_err(|_| "Metadata")?;
            if !m.is_file() || m.len() == 0 {
                return Err("Invalid model file".into());
            }
            let key = stamp(p, &m)?;
            files.push((p.to_path_buf(), key.clone()));
            let cache = root.join(key);
            let mut hash = fs::read_to_string(&cache).unwrap_or_default();
            if !hex(&hash, 64) {
                let mut hasher = Sha256::new();
                let mut buf = vec![0; 4 * 1024 * 1024];
                loop {
                    let n = f.read(&mut buf).map_err(|_| "File read")?;
                    if n == 0 {
                        break;
                    }
                    hasher.update(&buf[..n]);
                }
                let after = f.metadata().map_err(|_| "Metadata")?;
                if after.len() != m.len() || after.modified().ok() != m.modified().ok() {
                    return Err("File changed during hashing".into());
                }
                hash = format!("{:x}", hasher.finalize());
                let _ = fs::write(cache, &hash);
            }
            total += m.len();
            parts.push(hash);
        }
        parts.sort();
        let sha = if parts.len() == 1 {
            parts[0].clone()
        } else {
            format!("{:x}", Sha256::digest(parts.join("\n").as_bytes()))
        };
        fs::write(
            root.join(format!("{sha}.json")),
            serde_json::to_vec(&files).map_err(|_| "File index")?,
        )
        .map_err(|_| "File index")?;
        Ok(json!({"sha":sha,"bytes":total,"parts":parts.len()}))
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_hardware() -> R {
#[cfg(target_os="linux")]
 return crate::linux_host::info("hardware").await;
#[cfg(target_os="macos")]
 return Ok(crate::discovery::mac::hardware().await);
#[cfg(windows)]

    tauri::async_runtime::spawn_blocking(||{
 let root=PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows required")?).join("System32");
 let o=hidden(&mut Command::new(root.join("WindowsPowerShell/v1.0/powershell.exe"))).args(["-NoProfile","-NonInteractive","-Command",r#"[Console]::OutputEncoding=[Text.Encoding]::UTF8;@{cpu=(Get-CimInstance Win32_Processor|Select-Object -First 1).Name;ram=(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory;os=(Get-CimInstance Win32_OperatingSystem).Caption;gpu=@(Get-CimInstance Win32_VideoController|ForEach-Object {$_.Name})}|ConvertTo-Json -Compress"#]).output().map_err(|_|"Hardware query failed")?;
 let mut info:Value=serde_json::from_slice(&o.stdout).map_err(|_|"Hardware unavailable")?;
 if let Ok(out)=hidden(&mut Command::new(root.join("nvidia-smi.exe"))).args(["--query-gpu=name,memory.total,driver_version,pcie.link.gen.current,pcie.link.width.current","--format=csv,noheader,nounits"]).output(){
 if out.status.success(){info["gpu"]=json!(String::from_utf8_lossy(&out.stdout).lines().collect::<Vec<_>>())}
 }
 Ok(info)
 }).await.map_err(|_|"Hardware")?
}

// Performance shares are explicit per-result actions, independent of automatic Truth runs.
const RESULT_ISSUES:&str="repos/yunjingyu/TruthBenchmark-Results/issues";
fn performance_issues(login:&str)->R {
    let mut out=Vec::new();
    for page in 1.. {
        let data=gh("GET",&format!("{RESULT_ISSUES}?state=open&creator={login}&per_page=100&page={page}"),Value::Null)?;
        let rows=data.as_array().ok_or("GitHub issues unavailable")?;
        for issue in rows {
            if !issue["pull_request"].is_null() || issue["user"]["login"]!=login {continue}
            let title=issue["title"].as_str().unwrap_or("");
            let Some(id)=title.strip_prefix("Performance ") else {continue};
            if !hex(id,32){continue}
            let Ok(row)=serde_json::from_str::<Value>(issue["body"].as_str().unwrap_or("")) else {continue};
            out.push(json!({"id":id,"number":issue["number"],"created":issue["created_at"],"row":row}));
        }
        if rows.len()<100{break}
    }
    Ok(Value::Array(out))
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn performance_share(login:String,action:String,id:String,row:Value,number:u64)->R{
    tauri::async_runtime::spawn_blocking(move||{
        let me=gh("GET","user",Value::Null)?;
        if login.is_empty()||me["login"]!=login||!login.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return Err("GitHub account changed".into())}
        let issues=performance_issues(&login)?;
        if action=="list"{return Ok(issues)}
        if !hex(&id,32){return Err("Invalid performance ID".into())}
        let existing=issues.as_array().unwrap().iter().find(|x|x["id"]==id&&(number==0||x["number"]==number));
        if action=="remove"&&number>0 {
            let current=existing.ok_or("Record changed. Refresh the list.")?;
            if current["row"]!=row{return Err("Record changed. Refresh the list.".into())}
            let closed=gh("PATCH",&format!("{RESULT_ISSUES}/{number}"),json!({"state":"closed","body":"Withdrawn"}))?;
            if closed["state"]!="closed"{return Err("Unable to withdraw".into())}
            return Ok(Value::Null)
        }
        if existing.is_some()||number!=0{return Err("Record already submitted".into())}
        let allowed="suite date model quant bpw GB gpu cpu ram os driver engine draft kv context slots seed avg peak ttft tokens conv struct prose chat chars chatTokens p4 p8 p16 p32 p64 p128 c1 c2 c4 c8 c16 sampling acceptance capture thinking effort appliedEffort appliedThinking preset top_k min_p repeat_penalty repetition_penalty frequency_penalty presence_penalty reasoning_budget max_completion_tokens timeout_sec";
        if action=="hide"&&login=="yunjingyu"&&row==json!({"withdraw":true}) {
        } else if action=="publish"&&row["suite"]=="truth-performance-v1"&&row.to_string().len()<4096 {
            for (key,v) in row.as_object().ok_or("Invalid result")? {
                if !allowed.split_whitespace().any(|k|k==key){return Err("Unexpected field".into())}
                if key=="sampling"||key=="acceptance" {
                    for (k,x) in v.as_object().ok_or("Invalid metrics")?{
                        if !matches!(k.as_str(),"conv"|"struct"|"prose"|"chat"|"prefill"|"c1") ||
                            !(x.is_number()||x.as_array().is_some_and(|a|a.iter().all(Value::is_number))){return Err("Invalid metrics".into())}
                    }
                }else if !v.is_number()&&!v.is_null()&&!v.as_str().is_some_and(|s|s.len()<=160&&!s.contains(['/', '\\',':','@','<','>','\n','\r'])){return Err("Invalid metadata".into())}
            }
        } else {return Err("Invalid performance request".into())}
        let issue=gh("POST",RESULT_ISSUES,json!({"title":format!("Performance {id}"),"body":row.to_string()}))?;
        Ok(issue["number"].clone())
    }).await.map_err(|_|"Performance sharing failed")?
}

#[cfg(target_os="linux")] use crate::platform as tauri;
