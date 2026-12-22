// Compile the same allowlisted commands as the desktop frontend.
use quote::ToTokens;
use std::{env, fs, path::PathBuf};
fn main() {
    println!("cargo:rerun-if-changed=../dist-linux");
    let root = PathBuf::from("../src-tauri/src");
    println!("cargo:rerun-if-changed=../src-tauri/src");
    let main = fs::read_to_string(root.join("main.rs")).unwrap();
    let exposed = main
        .split("generate_handler![")
        .nth(1)
        .unwrap()
        .split(']')
        .next()
        .unwrap();
    let mut out = String::from("match name {\n");
    for entry in exposed.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        let (module, cmd) = entry.split_once("::").unwrap_or(("", entry));
        let mut file = root.join(format!("{module}.rs"));
        if module.is_empty() {
            file = PathBuf::from("main.rs");
        }
        let syntax = syn::parse_file(&fs::read_to_string(file).unwrap()).unwrap();
        let f = syntax
            .items
            .into_iter()
            .find_map(|it| {
                if let syn::Item::Fn(f) = it {
                    (f.sig.ident == cmd).then_some(f)
                } else {
                    None
                }
            })
            .unwrap();
        let mut args = Vec::new();
        for arg in &f.sig.inputs {
            let syn::FnArg::Typed(a) = arg else { panic!() };
            let var = a.pat.to_token_stream().to_string();
            let typ = a.ty.to_token_stream().to_string();
            let key = var
                .split('_')
                .enumerate()
                .map(|(i, v)| {
                    if i == 0 {
                        v.to_string()
                    } else {
                        v[..1].to_uppercase() + &v[1..]
                    }
                })
                .collect::<String>();
            args.push(if typ.contains("AppHandle"){"app.clone()".into()}
   else if typ.starts_with("State <"){"app.state()".into()}
   else if typ.contains("Channel <"){format!("app.channel(&args[\"{key}\"])?")}
   else if typ.contains("Request <"){"request".into()}
   else {format!("serde_json::from_value(args[\"{key}\"].clone()).map_err(|e|format!(\"{key}: {{e}}\"))?")});
        }
        let wait = if f.sig.asyncness.is_some() {
            ".await"
        } else {
            ""
        };
        let unwrap = if matches!(
            cmd,
            "public_build"
                | "startup_options"
                | "cancel_request"
                | "community_enabled"
                | "performance_tokens"
        ) {
            ""
        } else {
            "?"
        };
        out += &format!(
            "\"{cmd}\"=>serde_json::to_value({entry}({}){wait}{unwrap}).map_err(err),\n",
            args.join(",")
        );
    }
    out += "_=>Err(format!(\"Unknown command {name}\"))}";
    fs::write(
        PathBuf::from(env::var("OUT_DIR").unwrap()).join("dispatch.rs"),
        out,
    )
    .unwrap();
}
