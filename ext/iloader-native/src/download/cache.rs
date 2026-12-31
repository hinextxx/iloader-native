use super::{Asset, Ipa, Operation};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, BufReader},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;
use tokio::io::AsyncReadExt;

pub(super) fn root() -> PathBuf {
    std::env::var_os("ILOADER_CACHE_DIR")
        .map(PathBuf::from)
        .or_else(|| {
            #[cfg(target_os = "macos")]
            {
                std::env::home_dir()
                    .map(|home| home.join("Library/Caches/app.iloader.native.community/downloads"))
            }
            #[cfg(windows)]
            {
                // Large downloads must not roam with the original account store.
                crate::windows_app_data("LOCALAPPDATA", "Local")
                    .map(|dir| dir.join("app.iloader.native.community").join("downloads"))
            }
            #[cfg(not(any(target_os = "macos", windows)))]
            {
                None
            }
        })
        .unwrap_or_else(|| crate::data_dir().join("cache/downloads"))
}

pub(super) fn strong_etag(value: &str) -> bool {
    value.len() > 2
        && value.starts_with('"')
        && value.ends_with('"')
        && value[1..value.len() - 1]
            .bytes()
            .all(|b| (0x21..=0x7e).contains(&b) && b != b'"')
}

pub(super) fn is_ipa(path: &Path) -> bool {
    let Ok(file) = File::open(path) else {
        return false;
    };
    let Ok(zip) = zip::ZipArchive::new(BufReader::new(file)) else {
        return false;
    };
    zip.file_names().flatten().any(|name| {
        let Some(app) = name
            .strip_prefix("Payload/")
            .and_then(|p| p.strip_suffix(".app/Info.plist"))
        else {
            return false;
        };
        !app.is_empty() && !app.contains('/')
    })
}

// Never store a signed redirect URL, session, device ID, or signed output.
#[derive(Serialize, Deserialize)]
pub(super) struct Entry {
    pub tag: Option<String>,
    id: Option<u64>,
    updated_at: Option<String>,
    pub size: u64,
    sha256: String,
    pub etag: Option<String>,
}

impl Entry {
    pub fn new(asset: Option<&Asset>, etag: Option<String>, size: u64, sha256: String) -> Self {
        Self {
            tag: asset.as_ref().map(|a| a.tag.clone()),
            id: asset.as_ref().map(|a| a.id),
            updated_at: asset.map(|a| a.updated_at.clone()),
            size,
            sha256,
            etag,
        }
    }

    fn matches(&self, asset: Option<&Asset>) -> bool {
        let Some(asset) = asset else {
            return self.etag.as_deref().is_some_and(strong_etag);
        };
        if self.size != asset.size {
            return false;
        }
        if let Some(digest) = asset.sha256() {
            return self.sha256 == digest;
        }
        self.id == Some(asset.id)
            && self.tag.as_ref() == Some(&asset.tag)
            && self.updated_at.as_ref() == Some(&asset.updated_at)
    }
}

pub(super) struct Cache {
    dir: PathBuf,
    pub ipa: PathBuf,
    manifest: PathBuf,
}

// Only the four fixed paths with our manifests are managed here. Never walk
// the cache tree or remove unrelated IPAs, partial files or imported apps.
pub(super) fn inventory(root: &Path, clear: bool) -> io::Result<serde_json::Value> {
    let mut rows = Vec::new();
    for live in [false, true] {
        for nightly in [false, true] {
            let slot = super::Source::new(nightly, live).slot;
            let cache = Cache::new(root.to_owned(), &slot);
            let Some(entry) = cache.read_manifest()? else {
                continue;
            };
            let size = match cache.ipa.symlink_metadata() {
                Ok(meta) if meta.is_file() => Some(meta.len()),
                Ok(_) => continue,
                Err(e) if e.kind() == io::ErrorKind::NotFound => None,
                Err(e) => return Err(e),
            };
            if clear {
                if size.is_some() {
                    fs::remove_file(&cache.ipa)?;
                }
                fs::remove_file(&cache.manifest)?;
            } else if let Some(bytes) = size {
                let version = if nightly {
                    entry.updated_at.or(entry.tag)
                } else {
                    entry.tag
                };
                rows.push(
                    json!({"nightly":nightly,"liveContainer":live,"version":version,"bytes":bytes}),
                );
            }
        }
    }
    Ok(serde_json::Value::Array(rows))
}

impl Cache {
    pub fn new(dir: PathBuf, slot: &str) -> Self {
        Self {
            ipa: dir.join(format!("{slot}.ipa")),
            manifest: dir.join(format!("{slot}.json")),
            dir,
        }
    }

    pub fn temp(&self) -> io::Result<NamedTempFile> {
        fs::create_dir_all(&self.dir)?;
        tempfile::Builder::new()
            .prefix(".download-")
            .suffix(".part")
            .tempfile_in(&self.dir)
    }

    fn read_manifest(&self) -> io::Result<Option<Entry>> {
        match self.manifest.symlink_metadata() {
            Ok(meta) if meta.is_file() && meta.len() <= 16384 => {
                Ok(serde_json::from_slice(&fs::read(&self.manifest)?).ok())
            }
            Ok(_) => Ok(None),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    pub async fn validated(&self, asset: Option<&Asset>, op: &Operation) -> Option<Entry> {
        let mut entry = self.read_manifest().ok()??;
        if !entry.matches(asset) {
            return None;
        }
        let meta = self.ipa.symlink_metadata().ok()?;
        if !meta.is_file() || meta.len() != entry.size {
            return None;
        }
        op.progress("download", json!({"phase":"verifying","version":entry.tag}));
        let mut file = tokio::fs::File::open(&self.ipa).await.ok()?;
        let mut buffer = vec![0u8; 256 * 1024];
        let mut hash = Sha256::new();
        loop {
            let n = file.read(&mut buffer).await.ok()?;
            if n == 0 {
                break;
            }
            hash.update(&buffer[..n]);
        }
        if hex::encode(hash.finalize()) != entry.sha256 || !is_ipa(&self.ipa) {
            return None;
        }
        if let Some(asset) = asset {
            entry.tag = Some(asset.tag.clone());
        }
        Some(entry)
    }

    fn stage_manifest(&self, entry: &Entry) -> io::Result<NamedTempFile> {
        let mut metadata = self.temp()?;
        serde_json::to_writer(&mut metadata, entry)?;
        metadata.as_file().sync_all()?;
        Ok(metadata)
    }

    pub fn commit(&self, ipa: NamedTempFile, entry: Entry) -> Ipa {
        // Caching is best effort. Keep ownership of a verified temporary file
        // until the installer has read it, even when the cache is read-only.
        if ipa.path().parent() != Some(&self.dir) {
            return Ipa::Temporary(ipa.into_temp_path());
        }
        let Ok(metadata) = ipa
            .as_file()
            .sync_all()
            .and_then(|_| self.stage_manifest(&entry))
        else {
            tracing::warn!("Using temporary IPA because the cache could not be written");
            return Ipa::Temporary(ipa.into_temp_path());
        };
        // Each rename is atomic on this volume. A crash between the two is
        // harmless: the old manifest cannot authenticate a different file.
        if let Err(error) = ipa.persist(&self.ipa) {
            tracing::warn!("Unable to persist IPA: {}", error.error);
            return Ipa::Temporary(error.file.into_temp_path());
        }
        if let Err(error) = metadata.persist(&self.manifest) {
            tracing::warn!("Unable to persist IPA metadata: {}", error.error);
        }
        Ipa::Cached(self.ipa.clone())
    }
}
