use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
};

// used https://github.com/jkcoxson/idevice_pair/ as a guide
use idevice::{
    IdeviceError, IdeviceService,
    afc::AfcClient,
    house_arrest::HouseArrestClient,
    installation_proxy::InstallationProxyClient,
    lockdown::LockdownClient,
    provider::IdeviceProvider,
    remote_pairing::{RemotePairingLockdownService, RpPairingFile},
    usbmuxd::UsbmuxdConnection,
};
use isideload::util::storage::{InMemoryStorage, SideloadingStorage};
use plist_macro::{plist, plist_to_xml_bytes};
use serde::Serialize;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

use crate::{
    device::{DeviceInfo, get_provider, selected_device_for},
    error::AppError,
    secure_storage::{create_sideloading_storage, keyring_available},
};

struct PairingStorageEntry {
    keyring_enabled: bool,
    storage: Box<dyn SideloadingStorage>,
}

static PAIRING_STORAGE: OnceLock<Mutex<PairingStorageEntry>> = OnceLock::new();

const PAIRING_APPS: &[(&str, &str)] = &[
    (
        "SideStore",
        "ALTPairingFile.mobiledevicepairing;PairingFile_RemoteRP.plist;PairingFile_Lockdown.plist",
    ),
    (
        "LiveContainer",
        "SideStore/Documents/ALTPairingFile.mobiledevicepairing",
    ),
    ("Feather", "pairingFile.plist"),
    ("StikDebug", "pairingFile.plist"),
    ("StikDebug (Sideloaded)", "pairingFile.plist"),
    ("StikTest", "stiktest_pairing.plist"),
    ("Protokolle", "pairingFile.plist"),
    ("Antrag", "pairingFile.plist"),
    ("SparseBox", "pairingFile.plist"),
    ("StikStore", "pairingFile.plist"),
    ("ByeTunes", "pairing file/pairingFile.plist"),
    ("Reynard", "pairingFile.plist"),
    ("PanicAnalyzer", "pairingFile.plist"),
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingAppInfo {
    pub name: String,
    pub bundle_id: String,
    pub path: String,
}

async fn generate_lockdown_plist(
    device: &DeviceInfo,
    provider: &dyn IdeviceProvider,
    usbmuxd: &mut UsbmuxdConnection,
) -> Result<plist::Value, AppError> {
    let mut pairing_file = usbmuxd.get_pair_record(&device.udid).await.map_err(|e| {
        AppError::LockdownPairing(
            "Failed to get pairing record for device".into(),
            e.to_string(),
        )
    })?;

    pairing_file.udid = Some(device.udid.clone());

    let mut lc = LockdownClient::connect(provider).await.map_err(|e| {
        AppError::DeviceComsWithMessage("Failed to connect to lockdown".into(), e.to_string())
    })?;

    lc.start_session(&pairing_file).await.map_err(|e| {
        AppError::DeviceComsWithMessage("Failed to start lockdown session".into(), e.to_string())
    })?;

    let is_apple_tv = lc
        .get_value(Some("ProductType"), None)
        .await
        .ok()
        .and_then(|v| v.as_string().map(str::to_string))
        .is_some_and(|product_type| product_type.starts_with("AppleTV"));

    if !is_apple_tv {
        lc.set_value(
            "EnableWifiDebugging",
            true.into(),
            Some("com.apple.mobile.wireless_lockdown"),
        )
        .await
        .map_err(|e| {
            AppError::LockdownPairing("Failed to enable Wi-Fi debugging".into(), e.to_string())
        })?;
    }

    plist::Value::from_reader_xml(std::io::Cursor::new(pairing_file.serialize().map_err(
        |e| AppError::LockdownPairing("Failed to serialize pairing file".into(), e.to_string()),
    )?))
    .map_err(|e| {
        AppError::LockdownPairing(
            "Failed to parse pairing file as plist".into(),
            e.to_string(),
        )
    })
}

async fn generate_rppairing_plist(
    udid: &str,
    provider: &dyn IdeviceProvider,
) -> Result<(plist::Value, Vec<u8>), IdeviceError> {
    let hostname = with_pairing_storage(|storage| host_label(storage, udid))
        .map_err(|e| IdeviceError::InternalError(e.to_string()))?;
    let bytes = generate_rppairing(provider, &hostname).await?.to_bytes();
    let plist = plist::Value::from_reader_xml(std::io::Cursor::new(&bytes))
        .map_err(|e| IdeviceError::InternalError(format!("Invalid RPPairing plist: {}", e)))?;
    Ok((plist, bytes))
}

fn new_host_label() -> String {
    let id = uuid::Uuid::new_v4().simple().to_string();
    format!("iloader-{}", &id[..6])
}

// FsStorage uses the key as a filename. Keep the original credential names,
// but never interpret a device ID as a directory or an NTFS stream.
fn pairing_key(prefix: &str, udid: &str) -> Result<String, AppError> {
    if udid.is_empty()
        || !udid
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return Err(AppError::DeviceComs("Invalid device identifier".into()));
    }
    Ok(format!("{prefix}{udid}"))
}

fn remote_pairing_key(udid: &str) -> Result<String, AppError> {
    pairing_key("rppairing1.1_file_", udid)
}

fn host_label_key(udid: &str) -> Result<String, AppError> {
    pairing_key("host_label_", udid)
}

fn host_label(storage: &dyn SideloadingStorage, udid: &str) -> Result<String, AppError> {
    let key = host_label_key(udid)?;
    if let Some(value) = storage.retrieve_data(&key).map_err(|e| {
        AppError::Storage(
            "Failed to get pairing hostname from storage".into(),
            e.to_string(),
        )
    })? {
        return String::from_utf8(value).map_err(|e| {
            AppError::Storage("Stored pairing hostname is invalid".into(), e.to_string())
        });
    }

    let hostname = new_host_label();
    storage
        .store_data(&key, hostname.as_bytes())
        .map_err(|e| AppError::Storage("Failed to store pairing hostname".into(), e.to_string()))?;
    Ok(hostname)
}

fn cached_pairing(
    storage: &dyn SideloadingStorage,
    udid: &str,
) -> Result<Option<Vec<u8>>, AppError> {
    storage
        .retrieve_data(&remote_pairing_key(udid)?)
        .map_err(|e| AppError::Storage("Failed to retrieve stored RPPairing".into(), e.to_string()))
}

async fn generate_rppairing(
    provider: &dyn IdeviceProvider,
    hostname: &str,
) -> Result<RpPairingFile, IdeviceError> {
    let service = RemotePairingLockdownService::connect(provider).await?;
    let mut client = service.into_client(hostname)?;

    let mut pairing_file = RpPairingFile::generate(hostname);
    client
        .connect(&mut pairing_file, async || "000000".to_string())
        .await?;

    Ok(pairing_file)
}

pub async fn place_file(
    pairing: Vec<u8>,
    provider: &dyn IdeviceProvider,
    bundle_id: String,
    path: String,
) -> Result<(), AppError> {
    let house_arrest_client = HouseArrestClient::connect(provider).await.map_err(|e| {
        AppError::HouseArrest("Failed to connect to house arrest".into(), e.to_string())
    })?;

    let mut afc_client = house_arrest_client
        .vend_documents(bundle_id)
        .await
        .map_err(|e| AppError::HouseArrest("Failed to vend documents".into(), e.to_string()))?;

    for file in path.split(';').map(str::trim).filter(|s| !s.is_empty()) {
        place_individual_file(&mut afc_client, &pairing, file).await?;
    }

    Ok(())
}

async fn place_individual_file(
    afc_client: &mut AfcClient,
    pairing: &[u8],
    path: &str,
) -> Result<(), AppError> {
    afc_client
        .mk_dir(format!(
            "/Documents/{}",
            path.rsplit_once('/').map(|x| x.0).unwrap_or("")
        ))
        .await
        .map_err(|e| {
            AppError::HouseArrest("Failed to create Documents directory".into(), e.to_string())
        })?;

    let mut file = afc_client
        .open(
            format!("/Documents/{}", path),
            idevice::afc::opcode::AfcFopenMode::Wr,
        )
        .await
        .map_err(|e| {
            AppError::HouseArrest("Failed to open file on device".into(), e.to_string())
        })?;

    file.write_entire(pairing)
        .await
        .map_err(|e| AppError::HouseArrest("Failed to write pairing file".into(), e.to_string()))?;
    file.close()
        .await
        .map_err(|e| AppError::HouseArrest("Failed to close file".into(), e.to_string()))?;

    Ok(())
}

pub async fn place_pairing_cmd(
    bundle_id: String,
    path: String,
    expected_udid: Option<String>,
) -> Result<(), AppError> {
    let device = selected_device_for(expected_udid.as_deref())?;

    let provider = get_provider(&device.info).await?;

    place_file(device.pairing, &provider, bundle_id, path).await
}

pub fn export_pairing_cmd(
    path: std::path::PathBuf,
    expected_udid: Option<String>,
) -> Result<(), AppError> {
    let device = selected_device_for(expected_udid.as_deref())?;
    crate::write_private(&path, &device.pairing)
        .map_err(|e| AppError::Filesystem("Failed to save pairing file".into(), e.to_string()))
}

fn build_pairing_storage_entry(keyring_enabled: bool) -> PairingStorageEntry {
    let storage = create_sideloading_storage().unwrap_or_else(|e| {
        error!(
            "Failed to create sideloading storage, storing pairing file in memory: {}",
            e
        );
        Box::new(InMemoryStorage::new())
    });

    PairingStorageEntry {
        keyring_enabled,
        storage,
    }
}

fn with_pairing_storage<T>(
    f: impl FnOnce(&dyn SideloadingStorage) -> Result<T, AppError>,
) -> Result<T, AppError> {
    let current_keyring_enabled = keyring_available();
    let storage = PAIRING_STORAGE
        .get_or_init(|| Mutex::new(build_pairing_storage_entry(current_keyring_enabled)));

    let mut guard = storage
        .lock()
        .map_err(|_| AppError::Misc("Failed to lock pairing storage".to_string()))?;

    if guard.keyring_enabled != current_keyring_enabled {
        info!(
            "Pairing storage backend changed at runtime (keyring_enabled: {} -> {}), recreating storage",
            guard.keyring_enabled, current_keyring_enabled
        );
        *guard = build_pairing_storage_entry(current_keyring_enabled);
    }

    f(guard.storage.as_ref())
}

pub async fn pairing_file(
    device: &DeviceInfo,
    usbmuxd: &mut UsbmuxdConnection,
    cancel: CancellationToken,
) -> Result<Vec<u8>, AppError> {
    let provider = get_provider(device).await?;

    let lockdown_plist = generate_lockdown_plist(device, &provider, usbmuxd).await?;
    // The outer select in set_selected_device cancels all device requests.
    if is_ios_version_below(&device.version, 17, 4) {
        return pairing_xml(lockdown_plist, None);
    }

    let cached_rppairing = with_pairing_storage(|storage| cached_pairing(storage, &device.udid))?;
    let cached = cached_rppairing.and_then(|bytes| {
        let plist = plist::Value::from_reader_xml(std::io::Cursor::new(bytes)).ok();
        let plist = plist.filter(|value| value.as_dictionary().is_some());
        if plist.is_none() {
            warn!("Cached RPPairing is invalid, regenerating");
        }
        plist
    });
    let remote = if let Some(plist) = cached {
        plist
    } else {
        info!("Generating new RPPairing");
        let (generated, bytes) = generate_rppairing_plist(&device.udid, &provider)
            .await
            .map_err(|e| AppError::RemotePairing(e.to_string()))?;
        if cancel.is_cancelled() {
            return Err(AppError::Canceled("Pairing".into()));
        }
        with_pairing_storage(|storage| {
            storage
                .store_data(&remote_pairing_key(&device.udid)?, &bytes)
                .map_err(|e| AppError::Storage("Failed to store RPPairing".into(), e.to_string()))
        })?;
        generated
    };
    pairing_xml(lockdown_plist, Some(remote))
}

fn pairing_xml(lockdown: plist::Value, remote: Option<plist::Value>) -> Result<Vec<u8>, AppError> {
    let dict = lockdown.as_dictionary().ok_or_else(|| {
        AppError::LockdownPairing(
            "Lockdown plist was not a dictionary".into(),
            "Invalid lockdown plist".into(),
        )
    })?;
    let Some(remote) = remote else {
        return Ok(plist_to_xml_bytes(dict));
    };
    if remote.as_dictionary().is_none() {
        return Err(AppError::RemotePairing(
            "Invalid remote pairing plist".into(),
        ));
    }
    let combined = plist!(dict {
        :< lockdown,
        :< remote,
    });
    Ok(plist_to_xml_bytes(&combined))
}

pub async fn delete_stored_rppairing(expected_udid: Option<String>) -> Result<(), AppError> {
    let device = selected_device_for(expected_udid.as_deref())?;

    let cache_key = remote_pairing_key(&device.info.udid)?;
    let host_label_key = host_label_key(&device.info.udid)?;

    with_pairing_storage(|storage| {
        storage.delete(&cache_key).map_err(|e| {
            AppError::Storage("Failed to delete stored RPPairing".into(), e.to_string())
        })?;
        let hostname = new_host_label();
        storage
            .store_data(&host_label_key, hostname.as_bytes())
            .map_err(|e| {
                AppError::Storage("Failed to rotate pairing hostname".into(), e.to_string())
            })
    })?;

    Ok(())
}

pub async fn has_stored_rppairing(device: DeviceInfo) -> Result<bool, AppError> {
    // rppairing not supported <17.4, returning true so the frontend can still automatically select it
    if is_ios_version_below(&device.version, 17, 4) {
        return Ok(true);
    }
    with_pairing_storage(|storage| cached_pairing(storage, &device.udid)).map(|opt| opt.is_some())
}

pub async fn installed_pairing_apps(
    expected_udid: Option<String>,
) -> Result<Vec<PairingAppInfo>, AppError> {
    pairing_apps_for(&selected_device_for(expected_udid.as_deref())?.info).await
}

async fn pairing_apps_for(device: &DeviceInfo) -> Result<Vec<PairingAppInfo>, AppError> {
    let provider = get_provider(device).await?;
    let mut installation_proxy =
        InstallationProxyClient::connect(&provider)
            .await
            .map_err(|e| {
                AppError::DeviceComsWithMessage(
                    "Failed to connect to installation proxy".into(),
                    e.to_string(),
                )
            })?;

    let installed_apps = installation_proxy
        .get_apps(Some("User"), None)
        .await
        .map_err(|e| {
            AppError::DeviceComsWithMessage("Failed to get installed apps".into(), e.to_string())
        })?;

    Ok(recognized_apps(installed_apps))
}

fn recognized_apps(installed: HashMap<String, plist::Value>) -> Vec<PairingAppInfo> {
    // Different Apple accounts can install the same display name. Preserve
    // every bundle and the upstream menu order so users can tell them apart.
    let mut found = Vec::new();
    for (bundle_id, app) in installed {
        let Some(display_name) = app
            .as_dictionary()
            .and_then(|x| x.get("CFBundleDisplayName"))
            .and_then(|v| v.as_string())
        else {
            continue;
        };
        let name = if display_name == "StikDebug" && bundle_id.contains("com.stik.stikdebug") {
            "StikDebug (Sideloaded)"
        } else {
            display_name
        };
        if let Some(index) = PAIRING_APPS
            .iter()
            .position(|(candidate, _)| *candidate == name)
        {
            found.push((index, bundle_id));
        }
    }
    found.sort_unstable();
    found
        .into_iter()
        .map(|(index, bundle_id)| {
            let (name, path) = PAIRING_APPS[index];
            PairingAppInfo {
                name: name.into(),
                bundle_id,
                path: path.into(),
            }
        })
        .collect()
}

pub async fn get_sidestore_info(
    device: &DeviceInfo,
    live_container: bool,
    team_id: &str,
) -> Result<Option<PairingAppInfo>, AppError> {
    Ok(installed_target(
        pairing_apps_for(device).await?,
        live_container,
        team_id,
    ))
}

fn installed_target(
    apps: Vec<PairingAppInfo>,
    live_container: bool,
    team_id: &str,
) -> Option<PairingAppInfo> {
    // isideload appends ".<team_id>" to the signed main bundle identifier.
    // Never send the selected device's pairing file to another team's copy.
    apps.into_iter()
        .filter(|app| {
            app.bundle_id
                .rsplit_once('.')
                .is_some_and(|(_, owner)| owner == team_id)
        })
        .filter(|app| app.name == "SideStore" || (live_container && app.name == "LiveContainer"))
        .max_by_key(|app| app.name == "LiveContainer")
}

fn parse_version_component(segment: Option<&str>) -> u32 {
    segment
        .and_then(|s| {
            let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
            if digits.is_empty() {
                None
            } else {
                digits.parse().ok()
            }
        })
        .unwrap_or(0)
}

fn is_ios_version_below(version: &str, target_major: u32, target_minor: u32) -> bool {
    let mut parts = version.split('.');
    let major = parse_version_component(parts.next());
    let minor = parse_version_component(parts.next());
    (major, minor) < (target_major, target_minor)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_pairing_starts_at_ios_17_4() {
        for version in ["16.7.12", "17", "17.3.9", "17.3beta"] {
            assert!(is_ios_version_below(version, 17, 4));
        }
        for version in ["17.4", "17.4.1", "17.4beta", "18.0", "26.1"] {
            assert!(!is_ios_version_below(version, 17, 4));
        }
    }

    #[test]
    fn pairing_file_keeps_lockdown_keys_and_appends_remote_keys_when_present() {
        let mut lockdown = plist::Dictionary::new();
        lockdown.insert("HostID".into(), "local".into());
        let mut remote = plist::Dictionary::new();
        remote.insert("RemoteIdentifier".into(), "remote".into());
        let legacy = pairing_xml(lockdown.clone().into(), None).unwrap();
        let merged = pairing_xml(lockdown.clone().into(), Some(remote.into())).unwrap();
        let read = |xml| plist::Value::from_reader_xml(std::io::Cursor::new(xml)).unwrap();
        assert_eq!(read(legacy), plist::Value::Dictionary(lockdown.clone()));
        lockdown.insert("RemoteIdentifier".into(), "remote".into());
        assert_eq!(read(merged), plist::Value::Dictionary(lockdown));
        assert!(pairing_xml(plist::Value::Boolean(true), None).is_err());
    }

    #[test]
    fn reads_original_pairing_files_without_replacing_the_host_identity() {
        use isideload::{anisette::remote_v3::ANISETTE_STATE_KEY, util::fs_storage::FsStorage};
        use std::fs;
        let dir = std::env::temp_dir().join(format!("iloader-storage-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&dir).unwrap();
        let host = dir.join("host_label_test-udid");
        let remote = dir.join("rppairing1.1_file_test-udid");
        let anisette = dir.join("ani_state_3");
        fs::write(&host, b"iloader-abcdef").unwrap();
        fs::write(&remote, b"original-pairing").unwrap();
        fs::write(&anisette, b"original-anisette").unwrap();
        let storage = FsStorage::new(dir.clone());
        assert_eq!(host_label(&storage, "test-udid").unwrap(), "iloader-abcdef");
        assert_eq!(
            cached_pairing(&storage, "test-udid").unwrap().unwrap(),
            b"original-pairing"
        );
        assert!(cached_pairing(&storage, "other-device").unwrap().is_none());
        assert_eq!(
            storage.retrieve_data(ANISETTE_STATE_KEY).unwrap().unwrap(),
            b"original-anisette"
        );
        assert_eq!(fs::read(&host).unwrap(), b"iloader-abcdef");
        for file in [host, remote, anisette] {
            fs::remove_file(file).unwrap();
        }
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn pairing_names_cannot_select_other_paths_or_ntfs_streams() {
        for id in ["", r"test\..\name", "test/../name", "test:data", "test."] {
            assert!(host_label_key(id).is_err());
            assert!(remote_pairing_key(id).is_err());
        }
        assert_eq!(host_label_key("A-01").unwrap(), "host_label_A-01");
        assert_eq!(
            remote_pairing_key("A-01").unwrap(),
            "rppairing1.1_file_A-01"
        );
    }

    #[test]
    fn accepts_the_original_base64_pairing_entries() {
        // The in-memory store uses the same base64 codec as non-Windows keyrings.
        let storage = InMemoryStorage::new();
        storage
            .store("host_label_test-udid", "aWxvYWRlci1hYmNkZWY=")
            .unwrap();
        storage
            .store("rppairing1.1_file_test-udid", "cGFpcmluZw==")
            .unwrap();
        assert_eq!(host_label(&storage, "test-udid").unwrap(), "iloader-abcdef");
        assert_eq!(
            cached_pairing(&storage, "test-udid").unwrap().unwrap(),
            b"pairing"
        );
    }

    #[test]
    fn installation_pairs_only_with_the_current_teams_copy() {
        let installed = || {
            let mut apps = HashMap::new();
            for (name, id) in [
                ("SideStore", "com.SideStore.SideStore.OTHER"),
                ("SideStore", "com.SideStore.SideStore.CURRENT"),
                ("LiveContainer", "com.example.live.CURRENT"),
                ("StikDebug", "com.stik.stikdebug.CURRENT"),
            ] {
                let mut metadata = plist::Dictionary::new();
                metadata.insert("CFBundleDisplayName".into(), name.into());
                apps.insert(id.to_owned(), metadata.into());
            }
            recognized_apps(apps)
        };
        assert_eq!(installed().len(), 4);
        assert_eq!(installed()[3].name, "StikDebug (Sideloaded)");
        let standalone = installed_target(installed(), false, "CURRENT").unwrap();
        assert_eq!(standalone.bundle_id, "com.SideStore.SideStore.CURRENT");
        assert_eq!(standalone.path.split(';').count(), 3);
        let combined = installed_target(installed(), true, "CURRENT").unwrap();
        assert_eq!(combined.bundle_id, "com.example.live.CURRENT");
        assert!(combined.path.starts_with("SideStore/Documents/"));
        assert!(installed_target(installed(), false, "MISSING").is_none());
    }
}
