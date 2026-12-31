use std::sync::atomic::{AtomicBool, Ordering};

use isideload::util::{
    fs_storage::FsStorage, keyring_storage::KeyringStorage, storage::SideloadingStorage,
};
use tracing::warn;

use crate::error::AppError;

static FORCE_DISABLE_KEYRING: AtomicBool = AtomicBool::new(false);

pub fn force_disable_keyring(force: bool) {
    FORCE_DISABLE_KEYRING.store(force, Ordering::Relaxed);

    if force {
        warn!("Keyring has been forcefully disabled by the user.");
    } else {
        let available = check_keyring_available();
        if !available {
            warn!("Keyring is not available and cannot be enabled.");
        }
    }
}

pub fn keyring_available() -> bool {
    !FORCE_DISABLE_KEYRING.load(Ordering::Relaxed) && check_keyring_available()
}

// Probe once per launch, and only write the test item if it doesn't exist yet.
// Rewriting it on every call can show a macOS keychain prompt each time.
fn check_keyring_available() -> bool {
    if crate::isolated() {
        return false;
    }
    static AVAILABLE: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        let Ok(entry) = keyring::Entry::new(crate::keyring_service(), "test") else {
            return false;
        };
        match entry.get_password() {
            Ok(_) => true,
            Err(keyring::Error::NoEntry) => {
                entry.set_password("test").is_ok() && entry.get_password().is_ok()
            }
            Err(_) => false,
        }
    })
}

pub fn create_sideloading_storage() -> Result<Box<dyn SideloadingStorage>, AppError> {
    if keyring_available() {
        Ok(Box::new(KeyringStorage::new(
            crate::keyring_service().to_owned(),
        )))
    } else {
        warn!(
            "Keyring is not available, falling back to filesystem storage for sideloading data. This is insecure!"
        );
        let dir = crate::data_dir();
        std::fs::create_dir_all(&dir).map_err(|e| {
            AppError::Filesystem("Failed to create storage directory".into(), e.to_string())
        })?;
        Ok(Box::new(FsStorage::new(dir)))
    }
}
