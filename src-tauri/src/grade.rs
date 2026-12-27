use serde_json::{json, Value};
use std::{process::Stdio, time::Duration};
use tauri::State;
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::Mutex,
};
type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
struct Process {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
}
impl Process {
    fn new(app: &tauri::AppHandle) -> Result<Self> {
        let dir = crate::bootstrap::grader(app)?;
        #[cfg(target_os="macos")]
        let mut cmd = Command::new(crate::resource(app, crate::bootstrap::MAC_PYTHON));
        #[cfg(target_os="macos")]
        cmd.arg("-B");
        #[cfg(not(target_os="macos"))]
        let mut cmd = Command::new(dir.join(if cfg!(target_os="linux"){"venv/bin/python"}else{"python.exe"}));
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let mut child = cmd
            .current_dir(dir)
            .args(["-I","-u","-c","import sys,os;sys.path.insert(0,os.getcwd());__file__=os.path.abspath('worker.py');exec(compile(sys.argv[1],__file__,'exec'))",include_str!("../../grader/worker.py")])
            .kill_on_drop(true)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;
        let input = child.stdin.take().ok_or("No grader input")?;
        let output = BufReader::new(child.stdout.take().ok_or("No grader output")?);
        Ok(Self {
            child,
            input,
            output,
        })
    }
    async fn send(&mut self, msg: &[u8]) -> Result<Value> {
        self.input.write_all(msg).await.map_err(err)?;
        self.input.write_all(b"\n").await.map_err(err)?;
        self.input.flush().await.map_err(err)?;
        let mut line = String::new();
        if self.output.read_line(&mut line).await.map_err(err)? == 0 {
            return Err("Scoring worker exited".into());
        }
        let v: Value = serde_json::from_str(&line).map_err(err)?;
        if let Some(error) = v["error"].as_str() {
            return Err(error.into());
        }
        if !v["correct"].is_boolean() {
            return Err("Invalid grading response".into());
        }
        Ok(v)
    }
}
#[derive(Default)]
pub struct Grader {
    child: Mutex<Option<Process>>,
    pub(crate) packs: crate::pack::Library,
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn get_pack(
    app: tauri::AppHandle,
    _state: State<'_, Grader>,
    hash: Option<String>,
) -> Result<Value> {
    tauri::async_runtime::spawn_blocking(move || crate::pack::get(&app, hash.as_deref()))
        .await
        .map_err(err)?
}

enum Grade {
    Native(Value),
    Worker(Vec<u8>),
}

// Only inspect the last non-empty line; option letters in the explanation do not count.
fn final_choice(text:&str)->Option<&str>{
    let line=text.trim().lines().last()?.trim();
    let clean=line.trim_end_matches(|c:char|c.is_whitespace()||".!*$)}]".contains(c));
    let start=clean.len().checked_sub(1)?;
    let letter=clean.get(start..)?;
    if !matches!(letter.as_bytes(),[b'A'..=b'J']) {return None}
    let before=&clean[..start];
    if !before.is_empty() && !before.ends_with(|c:char| c.is_whitespace()||":([{*$".contains(c)){return None}
    let prefix=before.trim_end_matches(|c:char| c.is_whitespace()||":([{*$".contains(c));
    let prefix=prefix.strip_suffix("\\boxed").unwrap_or(prefix).trim_end_matches(|c:char|c.is_whitespace()||":*$".contains(c));
    let lower=prefix.to_ascii_lowercase();
    if lower.is_empty() || ["answer","answer is","option","option is","정답"].iter().any(|key| lower==*key||lower.ends_with(&format!(" {key}"))){
        Some(letter)
    }else{None}
}

pub(crate) fn score_choice(q:&Value,answer:&str)->Result<Value>{
    let choice=final_choice(answer).unwrap_or("");
    let mut grade=crate::pack::score(q,choice)?;
    grade["note"]=json!(format!("최종 선택지 · {}",if choice.is_empty(){"판독 불가"}else{choice}));
    grade["note_en"]=json!(format!("Final option · {}",if choice.is_empty(){"unrecognized"}else{choice}));
    Ok(grade)
}

#[test]
fn pack_choice_formats(){
    for text in ["A","Solution B.\nAnswer: A","(A)","The answer is **A**.",r"$\boxed{A}$","Answer: (A)"]{
        assert_eq!(final_choice(text),Some("A"));
    }
    for text in ["A or B","Answer: A and B","CAT",""]{assert!(final_choice(text).is_none());}
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn grade_answer(
    app: tauri::AppHandle,
    state: State<'_, Grader>,
    idx: usize,
    answer: String,
    pack: Option<String>,
) -> Result<Value> {
    let context = app.clone();
    let task = tauri::async_runtime::spawn_blocking(move || -> Result<Grade> {
        let p = crate::pack::resolve(&context, pack.as_deref())?;
        let q = p["items"].get(idx).ok_or("Unknown question")?;
        if p["kind"] == "truth200" || matches!(q["grader"].as_str(),Some("boxed-integer"|"gpqa-letter"|"lcb-functional"|"lcb-stdin")) || matches!(q["grader"].as_str(),Some("ifeval-strict+loose"|"tool-calls")) {
            let msg = serde_json::to_vec(&json!({"item":q,"answer":answer})).map_err(err)?;
            Ok(Grade::Worker(msg))
        } else {
            if q["grader"]=="final-choice" || p["items"][0]["pack_policy"]["final_letter"]==true {
                let grade=score_choice(q,&answer)?;
                Ok(Grade::Native(grade))
            }else{crate::pack::score(q, &answer).map(Grade::Native)}
        }
    })
    .await
    .map_err(err)??;
    let msg = match task {
        Grade::Native(grade) => return Ok(grade),
        Grade::Worker(msg) => msg,
    };
    let mut slot = state.child.lock().await;
    if slot.is_none() {
        *slot = Some(Process::new(&app)?);
    }
    let worker = slot.as_mut().ok_or("Grading worker unavailable")?;
    let res = tokio::time::timeout(Duration::from_secs(650), worker.send(&msg))
        .await
        .unwrap_or_else(|_| Err("Grader timed out".into()));
    if res.is_err() {
        let _ = worker.child.kill().await;
        *slot = None;
    }
    res
}
#[cfg(target_os="linux")] use crate::platform as tauri;
