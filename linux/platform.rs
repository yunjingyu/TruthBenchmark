use crate::{err, json, Value};
use std::{
    any::{Any, TypeId},
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, OnceLock},
};
pub use tokio::task as async_runtime;
pub type State<'a, T> = &'a T;
pub type Sender =
    tokio::sync::mpsc::UnboundedSender<Result<axum::body::Bytes, std::convert::Infallible>>;
static STATES: OnceLock<HashMap<TypeId, Box<dyn Any + Send + Sync>>> = OnceLock::new();
pub fn init(app: &AppHandle) -> Result<(), String> {
    let mut states = HashMap::<TypeId, Box<dyn Any + Send + Sync>>::new();
    fn insert<T: Send + Sync + 'static>(
        map: &mut HashMap<TypeId, Box<dyn Any + Send + Sync>>,
        v: T,
    ) {
        map.insert(TypeId::of::<T>(), Box::new(v));
    }
    insert(&mut states, crate::video::VideoState::default());
    insert(&mut states, crate::grade::Grader::default());
    insert(&mut states, crate::store::Db::open(app)?);
    STATES.set(states).map_err(|_| "Already initialized".into())
}
#[derive(Clone)]
pub struct AppHandle {
    pub dir: Arc<PathBuf>,
    pub output: Sender,
    pub upload: Option<PathBuf>,
    pub export_id: uuid::Uuid,
}
pub trait Manager {
    fn state<T: 'static>(&self) -> &'static T {
        STATES.get().unwrap()[&TypeId::of::<T>()]
            .downcast_ref()
            .unwrap()
    }
    fn path(&self) -> &AppHandle;
}
impl Manager for AppHandle {
    fn path(&self) -> &AppHandle {
        self
    }
}
pub fn send(out: &Sender, value: Value) -> Result<(), String> {
    out.send(Ok((value.to_string() + "\n").into()))
        .map_err(|_| "Browser disconnected".into())
}
impl AppHandle {
    pub fn app_local_data_dir(&self) -> Result<PathBuf, String> {
        Ok((*self.dir).clone())
    }
    pub fn channel<T>(&self, v: &Value) -> Result<ipc::Channel<T>, String> {
        let id = v["__channel"]
            .as_str()
            .ok_or("Channel required")?
            .to_owned();
        Ok(ipc::Channel(
            self.output.clone(),
            id,
            std::marker::PhantomData,
        ))
    }
    pub fn export(&self, ext: &str) -> Result<PathBuf, String> {
        let folder = self.dir.join("Exports");
        std::fs::create_dir_all(&folder).map_err(err)?;
        Ok(folder.join(format!("Truth-{}.{}", self.export_id, ext)))
    }
}
pub trait Emitter {
    fn emit_to(
        &self,
        label: &str,
        event: &str,
        payload: impl serde::Serialize,
    ) -> Result<(), String>;
}
impl Emitter for AppHandle {
    fn emit_to(&self, _: &str, event: &str, payload: impl serde::Serialize) -> Result<(), String> {
        send(&self.output, json!({"event":event,"payload":payload}))
    }
}
pub mod ipc {
    use super::*;
    pub struct Channel<T>(pub Sender, pub String, pub std::marker::PhantomData<T>);
    impl<T: serde::Serialize> Channel<T> {
        pub fn send(&self, v: T) -> Result<(), String> {
            send(&self.0, json!({"channel":self.1,"payload":v}))
        }
    }
    pub enum InvokeBody<'a> {
        Raw(&'a [u8]),
        Json,
    }
    pub struct Request<'a>(pub &'a axum::http::HeaderMap, pub InvokeBody<'a>);
    impl<'a> Request<'a> {
        pub fn headers(&self) -> &axum::http::HeaderMap {
            self.0
        }
        pub fn body(&self) -> &InvokeBody<'a> {
            &self.1
        }
    }
}
