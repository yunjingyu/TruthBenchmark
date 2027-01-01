//! Loopback web host. The frontend and Rust command implementations are shared with Windows.
use axum::{
    body::{Body, Bytes},
    extract::{DefaultBodyLimit, Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Router,
};
use platform::{
    ipc::{InvokeBody, Request},
    AppHandle, Manager,
};
use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Arc};
#[path = "../src-tauri/src/bootstrap.rs"]
mod bootstrap;
#[path = "../src-tauri/src/community.rs"]
mod community;
#[path = "../src-tauri/src/discovery.rs"]
mod discovery;
#[path = "../src-tauri/src/github_login.rs"]
mod github_login;
#[path = "../src-tauri/src/grade.rs"]
mod grade;
mod linux_host;
#[path = "../src-tauri/src/modelmeta.rs"]
mod modelmeta;
#[path = "../src-tauri/src/pack.rs"]
mod pack;
mod platform;
#[path = "../src-tauri/src/credentials.rs"]
mod credentials;
#[path = "../src-tauri/src/runner.rs"]
mod runner;
#[path = "../src-tauri/src/store.rs"]
mod store;
#[path = "../src-tauri/src/updates.rs"]
mod updates;
#[path = "../src-tauri/src/video.rs"]
mod video;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn resource(app: &AppHandle, rel: &str) -> PathBuf {
    app.dir
        .join(concat!("runtime-", env!("CARGO_PKG_VERSION")))
        .join(rel)
}
fn app_arch() -> Result<&'static str, String> { Ok(std::env::consts::ARCH) }
fn startup_options() -> Vec<String> {
    std::env::args().skip(1).collect()
}
fn component_notices(app: AppHandle) -> Result<String, String> {
    let _ = app;
    Ok(include_str!("../dist-linux/THIRD-PARTY-NOTICES.txt").to_owned())
}
fn save_video(
    app: AppHandle,
    name: String,
    automatic: bool,
    selected: Option<bool>,
) -> Result<Option<String>, String> {
    let folder = if selected.unwrap_or(false) {
        app.state::<video::VideoState>()
            .folder
            .lock()
            .map_err(err)?
            .clone()
            .ok_or("Choose a folder")?
    } else {
        app.dir.join("Exports")
    };
    fs::create_dir_all(&folder).map_err(err)?;
    let stem: String = name
        .trim_end_matches(".mp4")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(100)
        .collect();
    let path = folder.join(format!("{}-{}.mp4", stem, uuid::Uuid::new_v4()));
    video::approve_path(&app, path.clone())?;
    let _ = automatic;
    Ok(Some(path.to_string_lossy().into_owned()))
}
fn performance_image(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected PNG".into());
    };
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.len() > 32 * 1024 * 1024 {
        return Err("Invalid PNG".into());
    }
    fs::write(app.export("png")?, bytes).map_err(err)?;
    Ok(true)
}
async fn dispatch(
    name: &str,
    app: AppHandle,
    args: Value,
    request: Request<'_>,
) -> Result<Value, String> {
    include!(concat!(env!("OUT_DIR"), "/dispatch.rs"))
}
#[derive(rust_embed::RustEmbed)]
#[folder = "../dist-linux/"]
struct Assets;
#[derive(Clone)]
struct Server {
    dir: Arc<PathBuf>,
    host: String,
    key: Option<String>,
}
async fn asset(uri: axum::http::Uri) -> Response {
    let key = uri.path().trim_start_matches('/');
    let key = if key.is_empty() { "index.html" } else { key };
    if key == "favicon.ico" {
        return StatusCode::NO_CONTENT.into_response();
    }
    match Assets::get(key){
  Some(v)=>([(header::CONTENT_TYPE,mime_guess::from_path(key).first_or_octet_stream().to_string()),(header::CACHE_CONTROL,"no-cache".into()),(header::X_FRAME_OPTIONS,"DENY".into()),(header::CONTENT_SECURITY_POLICY,"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'".into())],v.data.into_owned()).into_response(),
  None=>StatusCode::NOT_FOUND.into_response()
 }
}
async fn invoke(
    State(server): State<Server>,
    Path(name): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let h = |k: &str| headers.get(k).and_then(|v| v.to_str().ok()).unwrap_or("");
    if h("host") != server.host
        || h("origin") != format!("http://{}", server.host)
        || server.key.as_deref().is_some_and(|key| h("x-truth-local") != key)
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let (output, rx) = tokio::sync::mpsc::unbounded_channel();
    let mut app = AppHandle {
        dir: server.dir,
        output: output.clone(),
        upload: None,
        export_id: uuid::Uuid::new_v4(),
    };
    if name == "download_video" {
        let Ok(path) = serde_json::from_slice::<PathBuf>(&body) else {
            return StatusCode::BAD_REQUEST.into_response();
        };
        if !app
            .state::<video::VideoState>()
            .completed
            .lock()
            .is_ok_and(|v| v.contains(&path))
        {
            return StatusCode::NOT_FOUND.into_response();
        }
        let Ok(file) = tokio::fs::File::open(path).await else {
            return StatusCode::NOT_FOUND.into_response();
        };
        let stream = futures_util::stream::try_unfold(file, |mut file| async move {
            use tokio::io::AsyncReadExt;
            let mut buf = vec![0u8; 131072];
            let n = file.read(&mut buf).await?;
            buf.truncate(n);
            Ok::<_, std::io::Error>((n != 0).then_some((buf, file)))
        });
        return (
            [
                (header::CONTENT_TYPE, "video/mp4"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            Body::from_stream(stream),
        )
            .into_response();
    }
    if let Some(ext) = headers.get("x-truth-upload").and_then(|v| v.to_str().ok()) {
        if !matches!(ext, "truth" | "json" | "jsonl" | "gz")
            || !matches!(
                name.as_str(),
                "import_pack" | "import_record" | "prepare_truth"
            )
        {
            return StatusCode::BAD_REQUEST.into_response();
        }
        app.upload = Some(
            app.dir
                .join(format!("upload-{}.{}", uuid::Uuid::new_v4(), ext)),
        );
    }
    tokio::spawn(async move {
        let upload = app.upload.clone();
        let result=async{
   let raw=matches!(name.as_str(),"video_frame"|"performance_image");
   let args=if let Some(file)=&upload{
    tokio::fs::write(file,&body).await.map_err(err)?;
    json!({"fromFile":true,"pack":headers.get("x-truth-pack").and_then(|s|s.to_str().ok()),"events":{"__channel":"events"}})
   }else if raw{Value::Null}else{serde_json::from_slice(&body).map_err(err)?};
   let req=Request(&headers,if raw{InvokeBody::Raw(&body)}else{InvokeBody::Json});
   if name=="quit" {
    if runner::updating_busy() || app.state::<video::VideoState>().updating_busy(){return Err("Finish the benchmark or export first".into())}
    linux_host::restart(PathBuf::new(),true);
    return Ok(Value::Null)
   }
   let value=dispatch(&name,app.clone(),args,req).await?;
   if matches!(name.as_str(),"export_record"|"performance_image")&&value==true{
    let path=app.export(if name=="export_record"{"truth"}else{"png"})?;
    use base64::Engine;
    let bytes=tokio::fs::read(&path).await.map_err(err)?;
    platform::send(&output,json!({"download":path.file_name().unwrap().to_string_lossy(),"data":base64::engine::general_purpose::STANDARD.encode(bytes)}))?;
   }
   Ok::<_,String>(value)
  }.await;
        if let Some(p) = upload {
            let _ = tokio::fs::remove_file(p).await;
        }
        let _ = platform::send(
            &output,
            match result {
                Ok(data) => json!({"ok":true,"data":data}),
                Err(error) => json!({"ok":false,"error":error}),
            },
        );
    });
    let stream =
        futures_util::stream::unfold(rx, |mut rx| async move { rx.recv().await.map(|x| (x, rx)) });
    (
        [
            (header::CONTENT_TYPE, "application/x-ndjson"),
            (header::CACHE_CONTROL, "no-store"),
        ],
        Body::from_stream(stream),
    )
        .into_response()
}
#[tokio::main]
async fn main() -> Result<(), String> {
    unsafe {
        libc::umask(0o077);
    }
    let dir = Arc::new(
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                PathBuf::from(std::env::var_os("HOME").expect("HOME")).join(".local/share")
            })
            .join("io.bairedon.truthbench.public"),
    );
    fs::create_dir_all(&*dir).map_err(err)?;
    let port = std::env::var("TRUTH_PORT")
        .unwrap_or_else(|_| "18770".into())
        .parse::<u16>()
        .map_err(err)?;
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(err)?;
    let host = listener.local_addr().map_err(err)?.to_string();
    let app = AppHandle {
        dir: dir.clone(),
        output: tokio::sync::mpsc::unbounded_channel().0,
        upload: None,
        export_id: uuid::Uuid::new_v4(),
    };
    linux_host::resources(&app)?;
    platform::init(&app)?;
    let restart = std::env::var("TRUTH_RESTART")
        .ok()
        .and_then(|s| uuid::Uuid::parse_str(&s).ok());
    let key = restart.unwrap_or_else(uuid::Uuid::new_v4).to_string();
    linux_host::RESTART_KEY.set(key.clone()).unwrap();
    let key = (std::env::var("TRUTH_NO_LOCAL_TOKEN").as_deref() != Ok("1")).then_some(key);
    let url = match &key {
        Some(token) => format!("http://{host}/#local={token}"),
        None => format!("http://{host}/"),
    };
    println!("Truth Benchmark {}\n{url}", env!("CARGO_PKG_VERSION"));
    if restart.is_none() && std::env::var_os("TRUTH_NO_BROWSER").is_none() {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
    let router = Router::new()
        .route("/api/{name}", post(invoke))
        .fallback(get(asset))
        .layer(DefaultBodyLimit::max(128 * 1024 * 1024))
        .with_state(Server { dir, host, key });
    axum::serve(listener, router).await.map_err(err)
}
