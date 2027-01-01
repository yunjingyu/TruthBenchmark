//! User-authorized discovery only. Model files come from a local serving process,
//! never from /models or /props. Do not return paths, argv, device IDs or keys.
use crate::{community, runner};
use reqwest::Url;
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::Manager;

pub(crate) fn local(url: &Url) -> bool {
    matches!(url.host_str(), Some("localhost" | "[::1]"))
        || url
            .host_str()
            .and_then(|s| s.parse::<std::net::Ipv4Addr>().ok())
            .is_some_and(|a| a.is_loopback())
}

fn public_name(id: &str) -> String {
    let s = id.trim();
    let id = s.rsplit('/').next().unwrap_or_default();
    let lc = s.to_ascii_lowercase();
    if s.starts_with('/')
        || s.contains('\\')
        || s.contains(":/")
        || s.matches('/').count() > 1
        || s.contains("..")
        || [
            "sk-",
            "ghp_",
            "gho_",
            "ghu_",
            "ghs_",
            "ghr_",
            "github_pat_",
            "bearer ",
        ]
        .iter()
        .any(|x| lc.contains(x))
        || id.is_empty()
        || id.len() > 120
        || id
            .chars()
            .any(|c| !c.is_alphanumeric() && !" .+:-_()".contains(c))
        || [".gguf", ".basalt", ".safetensors", ".bin"]
            .iter()
            .any(|s| lc.ends_with(s))
    {
        return "Unnamed model".to_owned();
    }
    id.to_owned()
}

// Only accept a bare Basalt API ID. Never derive a public name from a local path.
fn model_label(model: &str) -> String {
    let id = model.trim();
    if !id.contains(['/', '\\', ':']) && !id.contains("..")
        && id.to_ascii_lowercase().ends_with(".basalt")
    {
        return public_name(&id[..id.len() - ".basalt".len()]);
    }
    public_name(model)
}

fn first<'a>(o: &'a Value, names: &[&str]) -> Option<&'a str> {
    names
        .iter()
        .find_map(|k| o.pointer(k).and_then(Value::as_str))
        .filter(|v| !v.is_empty())
}

fn uint(v: &Value) -> Option<u64> {
    v.as_u64()
        .or_else(|| v.as_str()?.parse().ok())
        .filter(|n| *n > 0 && *n <= 9_007_199_254_740_991)
}
fn context(p: &mut Value, n: &Value) {
    if let Some(len) = uint(n).filter(|n| *n <= u32::MAX as u64) {
        p["context"] = json!(len.to_string())
    }
}
fn ogre_version(s: &str) -> bool {
    s.len() <= 40 && s.strip_prefix('K').is_some_and(|v|
        v.split('.').all(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())))
}
fn version(p: &mut Value, s: &str) {
    let s = s.trim();
    if ogre_version(s) || s.len() <= 40
        && s.bytes().any(|b| b.is_ascii_digit())
        && s.bytes()
            .all(|b| b.is_ascii_digit() || b"b.BvV-+".contains(&b))
    {
        p["version"] = json!(s);
    }
}
fn kv(v: &str) -> Option<String> {
    let s = v.to_ascii_lowercase();
    [
        "fp16", "f16", "f32", "fp32", "bf16", "int8", "i8", "fp8", "fp8_e4m3", "fp8_e5m2",
        "fp8+fp4", "nvfp4", "q4_0", "q4_1", "q8_0", "q5_0", "q5_1", "iq4_nl", "k8v4", "k8v5",
        "auto",
    ]
    .contains(&s.as_str())
    .then(|| s.to_ascii_uppercase())
}
fn set_kv(p: &mut Value, k: Option<&str>, v: Option<&str>) {
    let k = k.and_then(kv);
    let v = v.and_then(kv);
    match (k, v) {
        (Some(k), Some(v)) if k == v => p["kv"] = json!(k),
        (Some(k), Some(v)) => p["kv"] = json!(format!("K {k} / V {v}")),
        (Some(k), None) => p["kv"] = json!(format!("K {k}")),
        (None, Some(v)) => p["kv"] = json!(format!("V {v}")),
        _ => {}
    }
}

async fn read_endpoint(url: Url, key: &str) -> Option<(Value,Option<std::net::SocketAddr>)> {
    let r = runner::auth(runner::client(&url).ok()?.get(url), key)
        .timeout(Duration::from_secs(4))
        .send()
        .await
        .ok()?;
    let peer = r.remote_addr();
    Some((read_json(r).await?,peer))
}
async fn read_json(mut r: reqwest::Response) -> Option<Value> {
    if !r.status().is_success() {
        return None;
    }
    let mut data = Vec::new();
    while let Some(chunk) = r.chunk().await.ok()? {
        if data.len() + chunk.len() > 2 * 1024 * 1024 {
            return None;
        }
        data.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&data).ok()
}
fn matching<'a>(data: &'a Value, model: &str) -> (Option<&'a Value>, usize) {
    let Some(rows) = data["data"]
        .as_array()
        .or_else(|| data["models"].as_array())
        .or_else(|| data.as_array())
    else {
        return (None, 0);
    };
    let mut hits = rows
        .iter()
        .filter(|x| first(x, &["/id", "/model", "/name"]).or_else(|| x.as_str()) == Some(model));
    let one = hits.next();
    (if hits.next().is_none() { one } else { None }, rows.len())
}
pub(crate) fn model_context(entry: &Value) -> Option<u64> {
    // Prefer the running server's window to architectural maxima.
    ["/inference/context_length", "/default_generation_settings/n_ctx", "/loaded_context_length", "/n_ctx", "/max_model_len", "/context_length",
     "/context_window", "/meta/n_ctx", "/meta/context_length", "/max_context_length",
     "/max_context", "/max_position_embeddings"].iter()
        .filter_map(|key| entry.pointer(key))
        .filter_map(|v| v.as_u64().or_else(|| v.as_str()?.trim().parse().ok()))
        .find(|n| (1..=u32::MAX as u64).contains(n))
}

fn api_profile(model: &str, entry: &Value) -> Value {
    let mut p = json!({"name":model_label(model),"engine":"Unknown"});
    let owner = entry["owned_by"]
        .as_str()
        .unwrap_or("")
        .to_ascii_lowercase();
    let reported = first(entry, &["/engine/name", "/engine", "/meta/engine", "/backend"])
        .unwrap_or("").trim().to_ascii_lowercase();
    let identify = |name: &str| match name {
        "basalt" => "Basalt",
        "qalt" => "QALT",
        "strata" => "Strata",
        "llama-server" => "llama.cpp",
        "koboldcpp" => "KoboldCpp",
        "llama-box" => "llama-box",
        "basalt ogre" => "Basalt Ogre",
        "ogre" | "basalt-ogre" => "Basalt Ogre",
        "llamacpp" | "llama.cpp" => "llama.cpp",
        "ollama" => "Ollama",
        "vllm" => "vLLM",
        "lmstudio" | "lm studio" | "lm-studio" => "LM Studio",
        "mlx" | "mlx-lm" | "mlx_lm" | "mlx_lm.server" => "MLX LM",
        "sglang" => "SGLang",
        _ => "Unknown",
    };
    let engine = identify(&reported);
    p["engine"] = json!(if engine == "Unknown" { identify(&owner) } else { engine });
    if let Some(v)=first(entry,&["/engine_version","/engine/version","/meta/engine_version","/basalt/version"]){version(&mut p,v)}
    if let Some(n)=uint(&entry["total_slots"]).filter(|n|*n>0&&*n<=65536){p["slots"]=json!(n)}
    set_kv(&mut p,entry["cache_type_k"].as_str(),entry["cache_type_v"].as_str());
    if let Some(n) = model_context(entry) {
        context(&mut p, &json!(n));
    }
    if let Some(size) = uint(&entry["meta"]["size"]) {
        p["sizeBytes"] = json!(size)
    }
    if let Some(q) = uint(&entry["meta"]["n_params"]) {
        p["params"] = json!(q);
        if let Some(bytes) = uint(&p["sizeBytes"]) {
            p["bpw"] = json!(((bytes as f64 * 800000.) / q as f64).round() / 100000.)
        }
    }
    if let Some(v) = first(
        entry,
        &[
            "/kv_cache_dtype",
            "/kv",
            "/kv/active",
            "/basalt/kv",
            "/meta/kv_cache_dtype",
        ],
    ) {
        if let Some(q) = kv(v) {
            p["kv"] = json!(q)
        }
    }
    p
}

// Query the bound listener and immediate serving children only. Keep only recognized
// command options. User text, process arguments and server URLs are never executed.
#[cfg(windows)]
const LOCAL_INFO: &str = r#"
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$port=[int]$env:TRUTH_PORT
$ids=@(Get-NetTCPConnection -State Listen -LocalPort $port | Select-Object -ExpandProperty OwningProcess -Unique)
if($ids.Count -ne 1){return}
$id0=$ids[0]
$procs=@(Get-CimInstance Win32_Process -Filter "ProcessId=$id0 OR ParentProcessId=$id0")
$apps=@()
foreach($proc in $procs){
 $exe=[IO.Path]::GetFileNameWithoutExtension($proc.Name).ToLowerInvariant()
 $native=$exe -match '^(ogre|basalt|llama-server|llamafile|koboldcpp|ollama|lms|lm studio|llama-box|vllm|sglang)([-_.][\w.-]+)?$'
 if(!$native -and $exe -notmatch '^python(w|3|3\.\d+)?$'){continue}
 $line=$proc.CommandLine
 if(!$native -and $line -notmatch '(?i)(vllm|sglang|basalt|llama_cpp|ogre)'){continue}
 $flags=@{}
 $pattern='(?i)(?:^|\s)(--(?:model|model-path|model-dir|alias|served-model-name|gpu|device|main-gpu|ctx-size|max-context|max-model-len|context-length|kv|kv-cache-dtype|cache-type-k|cache-type-v|spec|spec-type|draft|drafter|draft-model|model-draft|mtp|draft-max|spec-draft-n-max|spec-draft-model)|-m|-a|-c|-ctk|-ctv|-dev|-mg|-md)(?:=|\s+)(?:"([^"]+)"|(\S+))'
 foreach($m in [regex]::Matches($line,$pattern)){
   $val=($m.Groups[2].Value+$m.Groups[3].Value)
   if(!$val.StartsWith('-')){$flags[$m.Groups[1].Value.ToLowerInvariant()]=$val}
 }
 if($line -match '(?i)(?:^|\s)--mtp(?:\s|$)'){$flags['--mtp']='on'}
 if(!$native){
    if($line -match '(?i)vllm'){$exe='vllm'}elseif($line -match '(?i)sglang'){$exe='sglang'}elseif($line -match '(?i)llama_cpp'){$exe='llama-server'}elseif($line -match '(?i)ogre'){$exe='ogre'}else{$exe='basalt'}
 }
 $bin='';$version=''
 if($native){$bin=$proc.ExecutablePath;$version=[Diagnostics.FileVersionInfo]::GetVersionInfo($bin).ProductVersion}
 $apps+=@{pid=[int]$proc.ProcessId;name=$exe;flags=$flags;bin=$bin;version=$version;listener=($proc.ProcessId -eq $id0)}
}
if(!$apps.Count){return}
$smi=Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
$gpu=@();$busy=@()
if(Test-Path -LiteralPath $smi){
 $gpu=@(& $smi --query-gpu=index,uuid,name,memory.total,driver_version '--format=csv,noheader,nounits' 2>$null)
 $busy=@(& $smi --query-compute-apps=pid,gpu_uuid '--format=csv,noheader,nounits' 2>$null)
}
$speed=Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1 -ExpandProperty ConfiguredClockSpeed
$perf=@{}
if($env:TRUTH_PERF -eq '1'){
 $perf.memory=@(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{speed=$_.ConfiguredClockSpeed;type=$_.SMBIOSMemoryType} })
 $perf.osBuild=(Get-CimInstance Win32_OperatingSystem).BuildNumber
 $cpu=Get-CimInstance Win32_Processor|Select-Object -First 1
 $perf.cores=$cpu.NumberOfCores
 $perf.threads=$cpu.NumberOfLogicalProcessors
 if(Test-Path -LiteralPath $smi){$perf.links=@(& $smi --query-gpu=index,pcie.link.gen.current,pcie.link.width.current '--format=csv,noheader,nounits' 2>$null)}
}
@{speed=$speed;perf=$perf;apps=$apps;cards=$gpu;busy=$busy;cpu=(Get-CimInstance Win32_Processor|Select-Object -First 1).Name;ram=(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory;os=(Get-CimInstance Win32_OperatingSystem).Caption}|ConvertTo-Json -Compress -Depth 5
"#;
#[cfg(windows)]
async fn machine(port: u16, perf: bool) -> Option<Value> {
    let root = PathBuf::from(std::env::var_os("SystemRoot")?).join("System32");
    let mut cmd = tokio::process::Command::new(root.join("WindowsPowerShell/v1.0/powershell.exe"));
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", LOCAL_INFO])
        .env("TRUTH_PORT", port.to_string()).env("TRUTH_PERF", if perf {"1"} else {"0"})
        .creation_flags(0x08000000)
        .kill_on_drop(true);
    let o = tokio::time::timeout(Duration::from_secs(12), cmd.output())
        .await
        .ok()?
        .ok()?;
    serde_json::from_slice(&o.stdout).ok()
}
#[cfg(target_os="linux")]
async fn machine(port: u16, _: bool) -> Option<Value> {
    crate::linux_host::info(&port.to_string()).await.ok()
}

#[cfg(target_os="macos")]
pub(crate) mod mac {
    use super::*;
    use futures_util::{stream, StreamExt};
    use std::{net::{IpAddr, SocketAddr},process::Stdio};

    // Absolute system tools only. Never forward their raw output to the webview.
    async fn query(tool:&str,args:&[&str],seconds:u64)->Option<String>{
        let mut cmd=tokio::process::Command::new(tool);
        cmd.args(args).env("LC_ALL","C").stdin(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true);
        let out=tokio::time::timeout(Duration::from_secs(seconds),cmd.output()).await.ok()?.ok()?;
        if !out.status.success()||out.stdout.len()>4*1024*1024{return None}
        Some(String::from_utf8_lossy(&out.stdout).trim().to_owned())
    }
    async fn sysctl(name:&str)->Option<String>{
        query("/usr/sbin/sysctl",&["-n",name],2).await
    }
    fn label(text:&str)->bool{
        !text.is_empty()&&text.len()<=90&&text.chars().all(|c|c.is_alphanumeric()||" .-+()®™".contains(c))
    }
    pub(crate) async fn hardware()->Value{
        let (cpu,ram,arm,os,display)=tokio::join!(
            sysctl("machdep.cpu.brand_string"),sysctl("hw.memsize"),sysctl("hw.optional.arm64"),
            query("/usr/bin/sw_vers",&["-productVersion"],2),
            query("/usr/sbin/system_profiler",&["SPDisplaysDataType","-json"],8)
        );
        let silicon=cfg!(target_arch="aarch64")||arm.as_deref()==Some("1");
        let mut hw=json!({"os":"macOS","gpu":[]});
        if let Some(v)=os.filter(|v|v.len()<=20&&v.bytes().all(|c|c.is_ascii_digit()||c==b'.')){
            hw["os"]=json!(format!("macOS {v} {}",if silicon{"arm64"}else{"x86_64"}));
        }
        // Intel brand strings include a clock suffix such as " @ 2.60GHz".
        if let Some(c)=cpu.as_deref().map(|v|v.split(" @ ").next().unwrap_or("").trim()).filter(|v|label(v)){
            hw["cpu"]=json!(c)
        }
        if let Some(n)=ram.and_then(|v|v.parse::<u64>().ok()).filter(|v|*v>0){hw["ram"]=json!(n)}
        // Select only GPU model and memory type/size. No display or system identifiers.
        let data=display.and_then(|s|serde_json::from_str::<Value>(&s).ok()).unwrap_or(Value::Null);
        let mut cards=Vec::new();
        for row in data["SPDisplaysDataType"].as_array().into_iter().flatten(){
            let Some(name)=first(row,&["/sppci_model","/_name"]).filter(|v|label(v)) else {continue};
            let memory=if silicon&&name.starts_with("Apple "){"Unified memory"}
                else if row.get("spdisplays_vram_shared").is_some(){"Shared memory"}
                else {row["spdisplays_vram"].as_str().filter(|v|v.len()<16&&label(v)).unwrap_or("")};
            cards.push(if memory.is_empty(){name.to_owned()}else{format!("{name} · {memory}")});
        }
        hw["gpu"]=json!(cards);
        hw
    }

    struct Listener { pid:u32, name:String, address:SocketAddr }
    async fn listeners(peer:Option<SocketAddr>)->Option<Vec<Listener>>{
        let uid=query("/usr/bin/id",&["-u"],2).await?.parse::<u32>().ok()?.to_string();
        let tcp=peer.map(|v|format!("-iTCP:{}",v.port())).unwrap_or_else(||"-iTCP".to_owned());
        let list=query("/usr/sbin/lsof",&["-nP","+c","0","-a","-u",&uid,&tcp,"-sTCP:LISTEN","-Fpcn"],4).await?;
        let (mut pid,mut name)=(0u32,String::new());
        let mut rows=Vec::new();
        for line in list.lines(){
            if let Some(v)=line.strip_prefix('p'){pid=v.parse().ok()?;name.clear();continue}
            if let Some(v)=line.strip_prefix('c'){name=v.to_ascii_lowercase();continue}
            let Some((host,port))=line.strip_prefix('n').and_then(|v|v.rsplit_once(':')) else {continue};
            let Ok(port)=port.parse::<u16>() else {continue};
            let ip=match host.trim_matches(['[',']']){
                "*"|"0.0.0.0"|"::"=>peer.map(|p|p.ip()).unwrap_or(IpAddr::V4(std::net::Ipv4Addr::LOCALHOST)),
                host=>match host.parse::<IpAddr>(){Ok(ip) if ip.is_loopback()=>ip,_=>continue}
            };
            let address=SocketAddr::new(ip,port);
            if pid!=0&&!name.is_empty()&&peer.is_none_or(|v|v==address){
                rows.push(Listener{pid,name:name.clone(),address});
            }
        }
        rows.sort_by_key(|l|(l.address,l.pid));
        rows.dedup_by_key(|l|(l.address,l.pid));
        Some(rows)
    }

    // Read launch settings only for a known server or a Python process owning the listener.
    // Only the allowlisted values below are used by cli_profile and local file matching.
    async fn server(l:&Listener,details:bool)->Option<Value>{
        let python=l.name.starts_with("python");
        let mut name=match l.name.as_str(){
            "llama-server"|"llama-box"|"llamafile"|"ollama"|"lms"|"lm studio"|"koboldcpp"|
            "localai"|"vllm"|"sglang"|"ogre"|"basalt"|"mlx_lm.server"=>l.name.as_str(),
            "lm studio helper"|"lm studio helper (renderer)"|"lm studio helper (gpu)"=>"lm studio",
            _ if python=>"python",
            _=>return None,
        };
        let pid=l.pid.to_string();
        let args=if python||details{
            query("/bin/ps",&["-ww","-p",&pid,"-o","command="],2).await.unwrap_or_default()
        }else{String::new()};
        let words:Vec<_>=args.split_whitespace().collect();
        if python{
            name=words.iter().find_map(|v|match v.rsplit('/').next()?{
                "mlx_lm.server"|"mlx_lm.server.py"=>Some("mlx_lm.server"),
                "llama_cpp.server"=>Some("llama-server"),
                "vllm.entrypoints.openai.api_server"|"vllm"=>Some("vllm"),
                "sglang.launch_server"=>Some("sglang"),
                _=>None
            })?;
        }
        let mut flags=json!({});
        let mut bin=None;
        if details{
            if !python{
                bin=query("/bin/ps",&["-ww","-p",&pid,"-o","comm="],2).await
                    .filter(|v|Path::new(v).is_absolute()&&Path::new(v).file_name()
                        .and_then(|p|p.to_str()).is_some_and(|n|n.eq_ignore_ascii_case(&l.name)));
            }
            for (i,word) in words.iter().enumerate(){
                let (key,value)=word.split_once('=').unwrap_or((*word,words.get(i+1).copied().unwrap_or("")));
                if value.is_empty()||value.starts_with('-'){continue}
                match key{
                    "--model"|"-m"|"--model-path"|"--model-dir" if Path::new(value).is_absolute()=>{
                        // ps joins arguments. Don't infer a path when another word may belong to it.
                        let next=i+if word.contains('='){1}else{2};
                        if words.get(next).is_none_or(|s|s.starts_with('-')){flags[key]=json!(value)}
                    }
                    "--ctx-size"|"-c"|"--max-context"|"--max-model-len"|"--context-length"|
                    "--cache-type-k"|"--cache-type-v"|"-ctk"|"-ctv"|"--kv-cache-dtype"|
                    "--spec"|"--spec-type"|"--draft-max"|"--spec-draft-n-max"|
                    "--gpu-layers"|"-ngl"|"--n-gpu-layers"|"--device"=>flags[key]=json!(value),
                    _=>{}
                }
            }
        }
        Some(json!({"name":name,"pid":l.pid,"flags":flags,"bin":bin}))
    }

    pub(super) async fn machine(peer:SocketAddr,perf:bool,count:usize)->Option<Value>{
        if !peer.ip().is_loopback(){return None}
        let listeners=listeners(Some(peer)).await?;
        // A proxy, tunnel or ambiguous port must not acquire this Mac's hardware.
        if listeners.len()!=1{return None}
        let mut app=server(&listeners[0],true).await?;
        // A single server can advertise many models. Its launch path and defaults
        // cannot be assigned to a specific model without a matching alias.
        if count>1{
            app["flags"]=json!({});
        }
        let mut host=hardware().await;
        host["apps"]=json!([app]);
        host["matched_listener"]=json!(true);
        if perf{
            let (cores,threads)=tokio::join!(sysctl("hw.physicalcpu"),sysctl("hw.logicalcpu"));
            host["perf"]=json!({"cores":cores.and_then(|s|s.parse::<u32>().ok()),"threads":threads.and_then(|s|s.parse::<u32>().ok())});
        }
        Some(host)
    }

    async fn entries(l:Listener)->Option<Vec<Value>>{
        let app=server(&l,false).await?;
        let url=format!("http://{}/v1",l.address);
        let route=runner::endpoint(&url,"models").ok()?;
        let res=runner::client(&route).ok()?.get(route).timeout(Duration::from_secs(2)).send().await.ok()?;
        let row=|model:&str,auth:bool|json!({"app":app["name"],"url":url,"model":model,"auth":auth});
        if matches!(res.status().as_u16(),401|403){return Some(vec![row("",true)])}
        let data=read_json(res).await?;
        let items=data["data"].as_array().or_else(||data["models"].as_array()).or_else(||data.as_array())?;
        let mut rows:Vec<_>=items.iter().filter_map(|item|first(item,&["/id","/model","/name"]).or_else(||item.as_str()))
            .filter(|s|!s.is_empty()&&s.len()<=1024&&!s.chars().any(char::is_control))
            .map(|s|row(s,false)).collect();
        if items.is_empty(){rows.push(row("",false))}
        Some(rows)
    }
    pub(super) async fn models()->Result<Value,String>{
        let list=listeners(None).await.ok_or("macOS local model discovery unavailable")?;
        let rows:Vec<_>=stream::iter(list).map(entries).buffered(4).collect().await;
        Ok(Value::Array(rows.into_iter().flatten().flatten().collect()))
    }
}

fn flag<'a>(app: &'a Value, names: &[&str]) -> Option<&'a str> {
    names.iter().find_map(|k| app["flags"][*k].as_str())
}
fn source(app: &Value) -> Option<&str> {
    flag(app, &["--model", "-m", "--model-path", "--model-dir"])
}
fn select_app<'a>(host: &'a Value, model: &str, count: usize, props: &Value) -> Option<&'a Value> {
    let path = props["model_path"]
        .as_str()
        .filter(|_| props["model_alias"].as_str() == Some(model));
    let mut best = 0;
    let mut choice = None;
    for a in host["apps"].as_array()? {
        let f = source(a);
        let alias = flag(a, &["--alias", "--served-model-name", "-a"]);
        if alias.is_some_and(|s| s != model) {
            continue;
        }
        let same = path.zip(f).map(|(x, y)| {
            #[cfg(unix)]
            if x.starts_with('/') || y.starts_with('/') { return Path::new(x)==Path::new(y); }
            x.replace('/', "\\")
                .eq_ignore_ascii_case(&y.replace('/', "\\"))
        });
        if same == Some(false) {
            continue;
        }
        let named = alias == Some(model)
            || f.is_some_and(|n| {
                n == model || Path::new(n).file_stem().and_then(|s| s.to_str()) == Some(model)
            });
        if count != 1 && !named && same != Some(true) && host["matched_listener"]!=true {
            continue;
        }
        let native = a["bin"].as_str().is_some_and(|v| !v.is_empty());
        let score = 1
            + 6 * u8::from(native && f.is_some())
            + u8::from(native)
            + 2 * u8::from(f.is_some())
            + 4 * u8::from(named)
            + 16 * u8::from(same == Some(true));
        if score > best {
            best = score;
            choice = Some(a)
        } else if score == best {
            choice = None
        }
    }
    choice
}
fn cli_profile(p: &mut Value, a: &Value) {
    let engine = a["name"].as_str().unwrap_or("");
    for (prefix, label) in [
        ("ogre", "Basalt Ogre"),
        ("basalt", "Basalt"),
        ("llama-server", "llama.cpp"),
        ("llama-box", "llama-box"),
        ("llamafile", "llamafile"),
        ("koboldcpp", "KoboldCpp"),
        ("ollama", "Ollama"),
        ("vllm", "vLLM"),
        ("sglang", "SGLang"),
        ("lms", "LM Studio"),
        ("lm studio", "LM Studio"),
        ("mlx_lm", "MLX LM"),
        ("localai", "LocalAI"),
    ] {
        if engine.starts_with(prefix) {
            p["engine"] = json!(label);
            break;
        }
    }
    if let Some(v) = a["version"].as_str() {
        version(p, v)
    }
    if let Some(ctx) = flag(
        a,
        &[
            "--max-context",
            "--ctx-size",
            "--max-model-len",
            "--context-length",
            "-c",
        ],
    ) {
        context(p, &json!(ctx))
    }
    if let Some(v) = flag(a, &["--kv", "--kv-cache-dtype"]).and_then(kv) {
        p["kv"] = json!(v)
    }
    set_kv(
        p,
        flag(a, &["--cache-type-k", "-ctk"]),
        flag(a, &["--cache-type-v", "-ctv"]),
    );
    let spec = flag(
        a,
        &["--spec", "--draft-max", "--spec-draft-n-max", "--draft"],
    )
    .and_then(|s| s.parse::<u32>().ok())
    .filter(|n| *n <= 65536);
    let method = flag(a, &["--drafter", "--spec-type", "--draft"]).map(str::to_ascii_lowercase);
    let draft = flag(
        a,
        &[
            "--model-draft",
            "--spec-draft-model",
            "--draft-model",
            "-md",
        ],
    );
    let fallback = if flag(a, &["--mtp"]).is_some_and(|v| matches!(v, "1" | "on" | "true")) {
        "MTP"
    } else if draft.is_some() {
        "Draft model"
    } else if (engine.starts_with("ogre") || engine.starts_with("basalt")) && spec.is_some() {
        "Spec"
    } else { "" };
    draft_profile(p, method.as_deref(), spec, fallback);
}
fn draft_profile(p:&mut Value, method:Option<&str>, spec:Option<u32>, fallback:&str) {
    let t = match method {
        _ if spec == Some(0) => "Off",
        Some("dmtp") => "DMTP",
        Some("mtp" | "draft-mtp") => "MTP",
        Some("dflash") => "DFlash",
        Some("dflash2" | "df2" | "dflash-2") => "DFlash 2",
        Some("rit-mtp" | "rit_mtp") => "RiT-MTP",
        Some("none") => "Off",
        Some("ngram" | "ngram-map-k" | "ngram-mod") => "N-gram",
        _ => fallback,
    };
    if !t.is_empty() {
        p["draft"] = json!(match spec {
            Some(n) if t != "Off" => format!("{t} {n}"),
            _ => t.to_string(),
        })
    }
}
// Only model-scoped fields may override listener/process metadata. Never
// forward the server's JSON, device ids, launch flags or claimed file hashes.
fn equipment_name(v:&Value)->Option<&str>{
    let s=v.as_str()?.trim();
    let lower=s.to_ascii_lowercase();
    (!s.is_empty() && s.len()<=110 &&
        s.chars().all(|c|c.is_alphanumeric()||" ().,_+-®™".contains(c)) &&
        !["bearer ","sk-","ghp_","gho_","ghu_","ghs_","ghr_","github_pat_","hf_","api_key"]
            .iter().any(|k|lower.contains(k))).then_some(s)
}
fn assigned_gpus(hw:&Value, inference:&Value)->Option<String>{
    let ids=inference["gpu_ids"].as_array()?;
    let cards=hw["gpus"].as_array()?;
    let driver=hw["driver"].as_str().filter(|v|!v.is_empty()&&v.len()<=32&&
        v.bytes().all(|b|b.is_ascii_digit()||b==b'.'));
    let mut names=Vec::new();
    for (i,id) in ids.iter().enumerate(){
        if !id.is_u64()||ids[..i].contains(id){return None}
        let mut matches=cards.iter().filter(|g|g["index"]==*id);
        let card=matches.next()?;
        if matches.next().is_some(){return None}
        let mut name=equipment_name(&card["name"])?.to_owned();
        if let Some(bytes)=uint(&card["vram_bytes"]).filter(|v|*v>=1048576){
            name.push_str(&format!(" · {} MiB",bytes/1048576));
        }else if driver.is_some(){name.push_str(" · —")}
        if let Some(d)=driver{name.push_str(&format!(" · {d}"))}
        names.push(name);
    }
    if names.is_empty(){return None}
    let joined=names.join(" + ");
    Some(if joined.len()>160{format!("{} GPUs",names.len())}else{joined})
}
fn server_profile(p:&mut Value, entry:&Value, model:&str){
    let build=&entry["build"];
    if build["name"]!="Basalt Ogre" && entry["engine"]!="Basalt Ogre" {return}
    let inf=&entry["inference"];
    if inf["model"].as_str().is_some_and(|id|id!=model){return}
    p["engine"]=json!("Basalt Ogre");
    let product=first(entry,&["/engine_version","/build/version"]).filter(|s|ogre_version(s));
    if let Some(v)=product{p["version"]=json!(v)}
    else if build["name"]=="Basalt Ogre"{p.as_object_mut().unwrap().remove("version");}
    if let Some(v)=build["upstream_version"].as_str().filter(|s|s.len()<=40&&
        s.split('.').all(|n|!n.is_empty()&&n.bytes().all(|x|x.is_ascii_digit()))){
        p["upstreamVersion"]=json!(v);
    }
    if let Some(id)=build["release"].as_str().filter(|s|s.len()==16&&s.bytes().all(|b|b.is_ascii_hexdigit())){
        p["releaseId"]=json!(id);
    }
    if inf["model"]!=model{return}
    let hw=&entry["hardware"];
    for k in ["cpu","os"]{
        if p["hardware"][k].is_null(){
            if let Some(v)=equipment_name(&hw[k]){p["hardware"][k]=json!(v)}
        }
    }
    if p["hardware"]["ram"].is_null(){
        if let Some(n)=uint(&hw["ram_bytes"]){p["hardware"]["ram"]=json!(n)}
    }
    if let Some(gpu)=assigned_gpus(hw,inf){p["hardware"]["gpu"]=json!(gpu)}
    if let Some(n)=uint(&inf["slots"]).filter(|n|*n<=65536){p["slots"]=json!(n)}
    context(p,&inf["context_length"]);
    if let Some(v)=inf["kv"].as_str().and_then(kv){p["kv"]=json!(v)}
    if p["quant"].is_null(){
        if let Some(v)=equipment_name(&inf["quantization"]).filter(|v|v.len()<=32){p["quant"]=json!(v)}
    }
    let method=inf["drafter"].as_str().map(str::to_ascii_lowercase);
    let spec=inf["spec"].as_u64().filter(|n|*n<=65536).map(|n|n as u32);
    draft_profile(p,method.as_deref(),spec,if spec.is_some(){"Spec"}else{""});
}
fn hardware(host: &Value, app: &Value, entry: &Value) -> Option<Value> {
    let pid = app["pid"].as_u64()?.to_string();
    let uuids: Vec<_> = host["busy"]
        .as_array()?
        .iter()
        .filter_map(|r| {
            let (id, uuid) = r.as_str()?.split_once(',')?;
            (id.trim() == pid).then_some(uuid.trim())
        })
        .collect();
    // Basalt publishes physical nvidia-smi indices in the exact model entry.
    // A CUDA ordinal on the command line can be remapped and is NOT a host index.
    let ids: Vec<u64> = if matches!(app["name"].as_str(), Some("basalt" | "ogre"))
        && entry["status"]["value"] == "loaded"
    {
        entry["basalt"]["gpu_ids"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .collect()
    } else {
        vec![]
    };
    let mut gpus = vec![];
    for row in host["cards"].as_array()? {
        let cols: Vec<_> = row.as_str()?.split(',').map(str::trim).collect();
        if cols.len() != 5
            || !(if uuids.is_empty() {
                ids.contains(&cols[0].parse::<u64>().ok()?)
            } else {
                uuids.contains(&cols[1])
            })
        {
            continue;
        }
        let mem = cols[3].parse::<u64>().ok()?;
        gpus.push(format!("{} · {} MiB · {}", cols[2], mem, cols[4]));
    }
    if gpus.is_empty() || (uuids.is_empty() && gpus.len() != ids.len()) {
        return None;
    }
    let mut gpu = gpus.join(" + ");
    if gpu.len() > 160 {
        gpu = format!("{} GPUs", gpus.len())
    }
    if [gpu.as_str()].iter().any(|s| {
        s.len() > 160 || s.is_empty() || s.chars().any(|c| c.is_control() || "<>\\/".contains(c))
    }) {
        return None;
    }
    Some(json!({"gpu":gpu}))
}
// A missing GPU mapping does not invalidate the matched server's other fields.
fn host_details(host:&Value, proc:&Value, entry:&Value)->Value {
    let mut hw=hardware(host,proc,entry).unwrap_or_else(||json!({}));
    #[cfg(target_os="macos")]
    if let Some(cards)=host["gpu"].as_array(){
        let cpu_only=flag(proc,&["--gpu-layers","-ngl","--n-gpu-layers"])==Some("0")
            ||matches!(flag(proc,&["--device"]),Some("cpu"|"none"));
        // The host inventory cannot identify which GPU ran a multi-GPU workload.
        if !cpu_only&&cards.len()==1{hw["gpu"]=cards[0].clone()}
    }
    for k in ["cpu","os"] {
        if let Some(v)=host[k].as_str().map(str::trim).filter(|v|!v.is_empty()&&v.len()<=160&&!v.chars().any(|c|c.is_control()||"<>/\\".contains(c))) {
            hw[k]=json!(v);
        }
    }
    for k in ["ram","speed"] {
        if let Some(v)=uint(&host[k]).filter(|v|*v>0 && (k!="speed"||*v<=100000)) {hw[k]=json!(v)}
    }
    hw
}
pub fn effort_code(s:&str)->Option<usize>{
    ["none","minimal","low","medium","high","xhigh","max"].iter().position(|x| *x==s)
}
fn defaults(p:&mut Value,entry:&Value,props:&Value){
    let params=&props["default_generation_settings"]["params"];
    if entry.pointer("/capabilities/reasoning")==Some(&Value::Bool(false)) || entry["supports_reasoning"]==false {
        p["effortDefault"]=json!("unsupported");
    } else if let Some(v)=first(entry,&["/reasoning/default_effort","/default_reasoning_effort","/capabilities/reasoning/default_effort"])
        .or_else(||params["reasoning_effort"].as_str()).filter(|s|effort_code(s).is_some()){
        p["effortDefault"]=json!(v);
    }
    if entry["supports_thinking"]==false || entry.pointer("/capabilities/thinking")==Some(&Value::Bool(false)){
        p["thinkingDefault"]=json!("unsupported");
    }else if let Some(v)=entry["default_enable_thinking"].as_bool()
        .or_else(||params.pointer("/chat_template_kwargs/enable_thinking").and_then(Value::as_bool)){
        p["thinkingDefault"]=json!(if v {"on"}else{"off"});
    }
}
fn disk_file(value: &str) -> Option<PathBuf> {
    let path = PathBuf::from(value);
    #[cfg(unix)]
    {
        if !path.is_absolute() || path.starts_with("/dev") || path.starts_with("/proc")
            || path.starts_with("/sys") || !path.metadata().is_ok_and(|m| m.is_file() || m.is_dir()) {
            return None;
        }
    }
    #[cfg(windows)]
    if !path.is_absolute()
        || !value.as_bytes().first()?.is_ascii_alphabetic()
        || !value[1..].starts_with(':')
        || value[2..].contains(':')
    {
        return None;
    }
    Some(path)
}
fn add_files(p: &mut Value, a: &Value, root: &Path, perf:bool) {
    if !perf && !community::enabled() {
        return;
    }
    if let Some(path) = source(a).and_then(disk_file) {
        if let Ok((files, meta)) = crate::modelmeta::inspect(&path) {
            for key in ["params", "quant", "block", "bpw", "sizeBytes"] {
                if !meta[key].is_null() {
                    p[key] = meta[key].clone()
                }
            }
            if !perf && !files.is_empty() && community::enabled() {
                if let Ok(fp) = community::fingerprint(root, files) {
                    p.as_object_mut().unwrap().remove("sizeBytes");
                    p["file"] = fp;
                }
            }
        }
    }
    if let Some(bin) = a["bin"].as_str().and_then(disk_file) {
        if !perf && community::enabled()
            && (cfg!(unix) || bin.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")))
        {
            if let Ok(fp) = community::fingerprint(root, vec![bin]) {
                p["binary"] = fp
            }
        }
    }
}
#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn community_discover(
    app: tauri::AppHandle,
    url: String,
    key: crate::credentials::ApiKey,
    model: String,
    fingerprint: bool,
) -> Result<Value, String> {
    if fingerprint && !community::enabled() {
        return Err("Sharing disabled".into());
    }
    discover(app,url,key,model,false,fingerprint).await
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn performance_discover(app:tauri::AppHandle,url:String,key:crate::credentials::ApiKey,model:String)->Result<Value,String>{
    discover(app,url,key,model,true,false).await
}

async fn discover(app:tauri::AppHandle,url:String,key:crate::credentials::ApiKey,model:String,perf:bool,fingerprint:bool)->Result<Value,String>{
    let endpoint = runner::endpoint(&url, "models")?;
    let key = key.resolve(&url).await?;
    let local = local(&endpoint);
    #[cfg(not(target_os="macos"))]
    let (api, host) = tokio::join!(read_endpoint(endpoint.clone(), &key), async {
        if local {
            machine(endpoint.port_or_known_default()?,perf).await
        } else {
            None
        }
    });
    #[cfg(target_os="macos")]
    let api=read_endpoint(endpoint.clone(),&key).await;
    let (data,_peer) = api.unwrap_or_default();
    let (hit, count) = matching(&data, &model);
    #[cfg(target_os="macos")]
    let host=match _peer{
        Some(addr) if local&&endpoint.path()=="/v1/models"&&hit.is_some()
            &&Some(addr.port())==endpoint.port_or_known_default()=>mac::machine(addr,perf,count).await,
        _=>None,
    };
    let mut p = api_profile(&model, hit.unwrap_or(&Value::Null));
    p["capture"]=json!(if hit.is_some() {"server"}else{"missing"});
    defaults(&mut p, hit.unwrap_or(&Value::Null), &Value::Null);
    let mut props = Value::Null;
    if let Some(host) = host.filter(|_| hit.is_some() || count == 0) {
        if endpoint.path() == "/v1/models"
            && host["apps"].as_array().is_some_and(|apps| {
                apps.iter().any(|a| {
                    a["name"].as_str().is_some_and(|s| {
                        ["ogre", "basalt", "llama-server"]
                            .iter()
                            .any(|prefix| s.starts_with(prefix))
                    })
                })
            })
        {
            let mut route = endpoint.clone();
            route.set_path("/props");
            if count > 1 {
                route.query_pairs_mut().append_pair("model", &model);
            }
            if let Some((info,_)) = read_endpoint(route, &key).await {
                if info["model_alias"].as_str().is_none_or(|s| s == model) {
                    if let Some(b) = first(&info, &["/basalt/version", "/build_info"]) {
                        version(&mut p, b.trim_start_matches("basalt "));
                    }
                    context(&mut p, &info["default_generation_settings"]["n_ctx"]);
                    props = info;
                }
            }
        }
        if let Some(proc) = select_app(&host, &model, count, &props) {
            cli_profile(&mut p, proc);
            p["capture"]=json!("local");
            let entry=hit.unwrap_or(&Value::Null);
            defaults(&mut p,entry,&props);
            let hw=host_details(&host,proc,entry);
            if hw.as_object().is_some_and(|o|!o.is_empty()){p["hardware"]=hw}
            if let Some(v)=first(&props,&["/kv_cache_dtype","/basalt/kv","/kv/active"]).and_then(kv){p["kv"]=json!(v)}
            if let Some(n)=uint(&props["total_slots"]).filter(|n|*n>0&&*n<=65536){p["slots"]=json!(n)}
            if perf {
                let mut info=host["perf"].clone();
                if info.is_object() {
                    let mut links=Vec::new();
                    for row in host["cards"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                        let c:Vec<_>=row.split(',').map(str::trim).collect();
                        if c.len()!=5 { continue }
                        let pid=proc["pid"].to_string();
                        let owned=host["busy"].as_array().into_iter().flatten().filter_map(Value::as_str)
                            .any(|r|r.split_once(',').is_some_and(|(id,gpu)|id.trim()==pid && gpu.trim()==c[1]));
                        if owned {
                            for link in info["links"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                                let v:Vec<_>=link.split(',').map(str::trim).collect();
                                if v.len()==3 && v[0]==c[0] { links.push(format!("PCIe {} ×{}",v[1],v[2])); }
                            }
                        }
                    }
                    info["links"]=json!(links);
                    p["system"]=info;
                    p["cpu"]=host["cpu"].clone();p["os"]=host["os"].clone();p["ram"]=host["ram"].clone();
                }
                p["defaults"]=json!({});
                for name in ["temperature","top_p","top_k","min_p","seed","repeat_penalty","frequency_penalty","presence_penalty","n_ctx","n_predict"] {
                    let v=&props["default_generation_settings"]["params"][name];
                    if v.is_number(){p["defaults"][name]=v.clone();}
                }
            }
            if let Ok(dir) = app.path().app_local_data_dir() {
                let a = proc.clone();
                let mut out = p.clone();
                if let Ok(profile) = tauri::async_runtime::spawn_blocking(move || {
                    add_files(&mut out, &a, &dir.join("fingerprints"),!fingerprint);
                    out
                })
                .await
                {
                    p = profile
                }
            }
        }
    }
    // The named props response can be fresher than the model list during load.
    if props["model_alias"]==model && props["inference"]["model"]==model && props["engine"]=="Basalt Ogre" {
        if p["capture"]=="missing"{p["capture"]=json!("server")}
        server_profile(&mut p,&props,&model)
    }else if let Some(entry)=hit {
        server_profile(&mut p,entry,&model)
    }
    if fingerprint && !community::enabled() {
        return Err("Sharing disabled".into());
    }
    Ok(json!({"profile":p,"local":local}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ogre_model_label() {
        for (id, label) in [
            ("QB2-R8.basalt", "QB2-R8"),
            ("Qwen4-35B-A3B-QB2-R8.BASALT", "Qwen4-35B-A3B-QB2-R8"),
            ("org/Model-35B", "Model-35B"),
            ("D:/models/QB2-R8.basalt", "Unnamed model"),
            (r"D:\models\QB2-R8.basalt", "Unnamed model"),
            ("private/x.basalt", "Unnamed model"),
            ("sk-test.basalt", "Unnamed model"),
            (".basalt", "Unnamed model"),
        ] {
            assert_eq!(api_profile(id, &json!({"owned_by":"ogre"}))["name"], label);
        }
    }
    #[test]
    fn discovery_public_fields_only() {
        for id in [
            r"C:\x\name.gguf",
            "/home/foo/weights",
            "sk-user123",
            "a/ghp_sample",
            "a/b/secret",
            "https://example.org",
            "model\nhidden",
            "name.basalt",
        ] {
            assert_eq!(public_name(id), "Unnamed model")
        }
        assert_eq!(public_name("org/Model-35B"), "Model-35B");
        assert!(!local(&Url::parse("https://localhost.example/v1").unwrap()));
        assert!(local(&Url::parse("http://[::1]:8000/v1").unwrap()));
        let data = json!({"data":[{"id":"a"},{"id":"b","owned_by":"basalt","meta":{"n_ctx":8192},"kv":{"default":"fp16"},"model_path":"PRIVATE"}]});
        let (entry, n) = matching(&data, "b");
        assert_eq!(n, 2);
        let mut p = api_profile("b", entry.unwrap());
        assert_eq!(p, json!({"name":"b","engine":"Basalt","context":"8192"}));
        cli_profile(
            &mut p,
            &json!({"name":"ogre","flags":{"--model":"PRIVATE","--max-context":"131072","--kv":"int8","--spec":"8","--mtp":"on"}}),
        );
        assert_eq!(
            p,
            json!({"name":"b","engine":"Basalt Ogre","context":"131072","kv":"INT8","draft":"MTP 8"})
        );
    }
    #[test]
    fn capture_partial_hardware_and_defaults_independently() {
        let host=json!({"cpu":"CPU","os":"Linux","speed":5400,"busy":[],"cards":[],"uuid":"omit"});
        assert_eq!(host_details(&host,&json!({"pid":1}),&Value::Null),json!({"cpu":"CPU","os":"Linux","speed":5400}));
        let mut p=json!({});
        defaults(&mut p,&json!({"default_reasoning_effort":"high","default_enable_thinking":false}),&Value::Null);
        assert_eq!(p,json!({"effortDefault":"high","thinkingDefault":"off"}));
        defaults(&mut p,&json!({"supports_reasoning":false}),&Value::Null);
        assert_eq!(p["effortDefault"],"unsupported");
    }
    #[test]
    fn choose_matching_process_gpu() {
        let h = json!({"apps":[{"pid":12,"flags":{"--model":"x","--alias":"a"}},{"pid":13,"flags":{"--model":"y","--alias":"b"}}],"cpu":"chip","ram":1024,"os":"Windows","busy":["12, GPU-1","13, GPU-2"],"cards":["0, GPU-1, RTX A, 10240, 111","1, GPU-2, RTX B, 20480, 111"]});
        assert!(select_app(&h, "c", 1, &Value::Null).is_none());
        let entry = json!({"status":{"value":"loaded"},"basalt":{"gpu_ids":[1],"kv":"int8"}});
        assert_eq!(api_profile("nano", &entry)["kv"], "INT8");
        assert_eq!(
            hardware(&h, &json!({"pid":34,"name":"ogre"}), &entry).unwrap()["gpu"],
            "RTX B · 20480 MiB · 111"
        );
        let b = select_app(&h, "b", 2, &Value::Null).unwrap();
        assert_eq!(
            hardware(&h, b, &Value::Null).unwrap()["gpu"],
            "RTX B · 20480 MiB · 111"
        );
        assert!(hardware(&h, &json!({"pid":34}), &Value::Null).is_none());
        assert!(select_app(&h, "b", 2, &json!({"model_alias":"b","model_path":"x"})).is_none());
    }
}

#[cfg_attr(not(target_os="linux"),tauri::command)]
pub async fn local_openai_models() -> Result<Value,String> {
    #[cfg(windows)]
    {
        let root=PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows directory unavailable")?);
        let mut cmd=tokio::process::Command::new(root.join("System32/WindowsPowerShell/v1.0/powershell.exe"));
        cmd.args(["-NoProfile","-NonInteractive","-Command",include_str!("local_openai.ps1")])
            .creation_flags(0x08000000).kill_on_drop(true);
        let out=tokio::time::timeout(Duration::from_secs(25),cmd.output()).await
            .map_err(|_|"Local API discovery timed out")?.map_err(|e|e.to_string())?;
        if !out.status.success(){return Err("Local API discovery failed".into())}
        serde_json::from_slice(&out.stdout).map_err(|e|e.to_string())
    }
    #[cfg(target_os="macos")]
    return mac::models().await;
    #[cfg(target_os="linux")]
    crate::linux_host::info("models").await
}

#[cfg(target_os="linux")] use crate::platform as tauri;
