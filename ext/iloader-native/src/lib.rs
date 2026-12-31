//! The NSH entry point. Only presentation data crosses into QuickJS.
mod account;
mod core;
mod device;
mod download;
mod error;
mod install;
mod locales;
mod logging;
mod operation;
mod pairing;
mod secure_storage;
mod sideload;
#[cfg(any(windows, test))]
mod windows_update;

use error::AppError;
use nsh_core::prelude::{Registry, blocking, module, native_module};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use tokio::sync::Notify;

#[native_module("iloader-native")]
fn native(registry: &mut Registry) {
    registry.module::<Loader>();
}

static ROOT: OnceLock<PathBuf> = OnceLock::new();
static INIT: OnceLock<Result<(), String>> = OnceLock::new();
static FILES: Mutex<()> = Mutex::new(());
static EVENTS: Mutex<VecDeque<Value>> = Mutex::new(VecDeque::new());
static WAKE: Notify = Notify::const_new();

fn data_dir() -> PathBuf {
    ROOT.get()
        .expect("Loader is initialized before dispatch")
        .clone()
}

fn keyring_service() -> &'static str {
    if isolated() {
        "iloader-native-test"
    } else {
        "iloader"
    }
}

fn isolated() -> bool {
    cfg!(test) || std::env::var_os("ILOADER_ISOLATED").is_some()
}

#[cfg(windows)]
fn windows_app_data(variable: &str, fallback: &str) -> Option<PathBuf> {
    // Respect redirected profile folders. An empty or drive-relative value
    // must never put account data beside the executable or in the CWD.
    std::env::var_os(variable)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| {
            std::env::home_dir()
                .filter(|path| path.is_absolute())
                .map(|home| home.join("AppData").join(fallback))
        })
}

// Match Tauri BaseDirectory::AppData, independent of the fork's package identity.
fn app_data() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    let base = std::env::home_dir()?.join("Library/Application Support");
    #[cfg(windows)]
    let base = windows_app_data("APPDATA", "Roaming")?;
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|d| d.is_absolute())
        .or_else(|| std::env::home_dir().map(|p| p.join(".local/share")))?;
    Some(base.join("me.nabdev.iloader"))
}

fn start() -> Result<(), String> {
    INIT.get_or_init(|| {
        let path = std::env::var_os("ILOADER_DATA_DIR")
            .map(PathBuf::from)
            .or_else(app_data)
            .ok_or("Application data directory unavailable")?;
        fs::create_dir_all(&path).map_err(|e| e.to_string())?;
        ROOT.set(path).map_err(|_| "App directory already set")?;
        let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
        isideload::init().map_err(|e| e.to_string())?;
        logging::init();
        Ok(())
    })
    .clone()
}

// A long-running install can require user input while its initial call is still
// pending. Preserve order so log export includes each step and its result.
fn emit(name: &str, payload: Value) {
    let mut queue = EVENTS.lock().unwrap_or_else(|e| e.into_inner());
    let mut event = json!({"name": name});
    event["payload"] = payload;
    queue.push_back(event);
    drop(queue);
    WAKE.notify_one();
}

fn read_json(path: &Path) -> Result<Value, AppError> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice::<Value>(&bytes)
            .ok()
            .filter(Value::is_object)
            .ok_or_else(|| AppError::Misc(format!("Invalid settings file: {}", path.display()))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(e) => Err(AppError::Filesystem(
            "Unable to read settings".into(),
            e.to_string(),
        )),
    }
}

fn update(path: &Path, key: &str, value: Value) -> Result<(), AppError> {
    let _guard = FILES.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_json(path)?;
    store[key] = value;
    write_private(path, store.to_string().as_bytes())
        .map_err(|e| AppError::Filesystem("Unable to save settings".into(), e.to_string()))
}

// Keep the old file intact on a failed write or Windows sharing violation.
// Close the temporary handle before replacing the destination on its volume.
fn write_private(path: &Path, contents: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let tmp = path.with_file_name(format!(".iloader-{}.tmp", uuid::Uuid::new_v4()));
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp)?;
    let result = file.write_all(contents).and_then(|_| file.sync_all());
    drop(file);
    result
        .and_then(|_| fs::rename(&tmp, path))
        .inspect_err(|_| {
            let _ = fs::remove_file(&tmp);
        })
}

fn store_get(key: &str) -> Result<Option<Value>, AppError> {
    Ok(read_json(&data_dir().join("data.json"))?.get(key).cloned())
}

fn store_set(key: &str, value: Value) -> Result<(), AppError> {
    update(&data_dir().join("data.json"), key, value)
}

async fn request(command: &str, args: Value) -> Result<Value, AppError> {
    match command {
        #[cfg(windows)]
        "windows_update_status" => Ok(json!(
            std::env::current_exe().map_or("unsafe", |exe| windows_update::status(&exe))
        )),
        // Never let an isolated startup auto-select or pair a real device.
        "list_devices" if isolated() => Ok(json!([])),
        // One trip to the worker before mounting the workspace. Never apply a
        // default storage policy if an existing preferences file is malformed.
        "initialize" => {
            let values = read_json(&data_dir().join("preferences.json"))?;
            let force = values["overrideKeyring"].as_bool().unwrap_or(false);
            secure_storage::force_disable_keyring(force);
            Ok(
                json!({"preferences": values, "keyringAvailable": secure_storage::keyring_available()}),
            )
        }
        "stored_ids" => Ok(json!(account::stored_ids()?)),
        "preferences" => read_json(&data_dir().join("preferences.json")),
        "set_preference" => {
            let key = args["key"]
                .as_str()
                .ok_or_else(|| AppError::Misc("Missing key".into()))?;
            update(
                &data_dir().join("preferences.json"),
                key,
                args["value"].clone(),
            )?;
            Ok(Value::Null)
        }
        _ => core::dispatch(command, args).await,
    }
}

/// Native device, account and installation services.
#[module]
pub struct Loader;

#[module]
impl Loader {
    /// Returns one bundled translation without reading the filesystem.
    pub fn translation(language: String) -> String {
        locales::catalog(&language).to_owned()
    }

    /// Executes a command on the Tokio pool and returns its value or structured error.
    pub async fn invoke(command: String, args: String) -> Result<String, String> {
        start()?;
        let params = serde_json::from_str(&args).map_err(|_| "Malformed arguments".to_owned())?;
        // Pairing borrows a non-Send device provider across awaits. Construct
        // and poll the entire future on one worker, never on the UI thread.
        let reply = blocking(move || {
            tokio::runtime::Handle::current().block_on(async move {
                match request(&command, params).await {
                    Ok(value) => json!({"value":value}),
                    Err(error) => json!({"error":error}),
                }
            })
        })
        .await
        .map_err(|e| e.to_string())?;
        Ok(reply.to_string())
    }

    /// Suspends without polling until a native prompt, progress update or log arrives.
    pub async fn wait_for_events() {
        WAKE.notified().await;
    }

    /// Delivers completed steps before the caller resolves the operation's promise.
    pub fn take_events() -> String {
        let batch = std::mem::take(&mut *EVENTS.lock().unwrap_or_else(|e| e.into_inner()));
        serde_json::to_string(&batch).expect("native events contain JSON values")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // These tests share the process-wide session. One deliberately holds it
    // while a verification callback runs, the other expects a fresh login.
    pub(crate) static ACCOUNT_TEST: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    #[test]
    fn replacing_private_files_preserves_unicode_paths_and_cleans_up_after_failure() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("配对 文件.mobiledevicepairing");
        write_private(&file, b"old pairing").unwrap();
        write_private(&file, b"new").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"new");
        let occupied = folder.path().join("existing");
        fs::create_dir(&occupied).unwrap();
        assert!(write_private(&occupied, b"uncommitted").is_err());
        assert!(occupied.is_dir());
        assert_eq!(fs::read_dir(folder.path()).unwrap().count(), 2);
    }

    #[test]
    fn preferences_update_individual_keys_and_preserve_malformed_files() {
        let path = std::env::temp_dir().join(format!("iloader-{}.json", uuid::Uuid::new_v4()));
        update(&path, "lang", json!("en")).unwrap();
        update(&path, "overrideKeyring", json!(true)).unwrap();
        assert_eq!(
            read_json(&path).unwrap(),
            json!({"lang":"en", "overrideKeyring":true})
        );
        fs::write(&path, b"invalid").unwrap();
        assert!(update(&path, "lang", json!("de")).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"invalid");
        fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn original_store_files_require_no_conversion_or_new_login_session() {
        let _test = ACCOUNT_TEST.lock().await;
        let root = std::env::temp_dir().join(format!("iloader-store-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        ROOT.set(root.clone()).unwrap();
        let data = root.join("data.json");
        let prefs = root.join("preferences.json");
        let original = br#"{"ids":["A@example.test","B@example.test"],"other":true}"#;
        fs::write(&data, original).unwrap();
        fs::write(&prefs, br#"{"lang":"zh_cn","overrideKeyring":true,"anisetteServer3-1":"test.example","unknown":42}"#).unwrap();
        let ids = request("stored_ids", json!({})).await.unwrap();
        assert_eq!(ids, json!(["A@example.test", "B@example.test"]));
        assert!(request("logged_in_as", json!({})).await.unwrap().is_null());
        assert_eq!(
            request("preferences", json!({})).await.unwrap()["lang"],
            "zh_cn"
        );
        request("set_preference", json!({"key":"lang","value":"en"}))
            .await
            .unwrap();
        assert_eq!(fs::read(&data).unwrap(), original);
        assert_eq!(
            read_json(&prefs).unwrap(),
            json!({"lang":"en","overrideKeyring":true,"anisetteServer3-1":"test.example","unknown":42})
        );
        fs::remove_file(data).unwrap();
        fs::remove_file(prefs).unwrap();
        fs::remove_dir(root).unwrap();
    }
}
