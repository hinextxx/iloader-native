//! The desktop installation flow follows isideload 1.0.2's Sideloader::install_app.
//! Calling its public signing and device-install helpers separately exposes both
//! progress callbacks without duplicating any bundle, signing or AFC logic.
use std::{
    fs,
    future::ready,
    io,
    path::{Path, PathBuf},
    sync::Mutex,
};

use isideload::{
    dev::devices::DevicesApi, sideload::install::install_app, util::device::IdeviceInfo,
};
use rootcause::prelude::ResultExt;
use serde::Serialize;
use serde_json::json;
use tempfile::TempDir;

use crate::{
    account::Session,
    device::{DeviceInfoWithPairing, get_provider},
    error::AppError,
    operation::Operation,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
enum Phase {
    Preparing,
    Signing,
    Transferring,
    Installing,
}

#[derive(Default)]
struct Progress {
    last: Option<(Phase, Option<u8>)>,
    logged: u64,
}

impl Progress {
    // The callback can repeat a percentage for every chunk of a large bundle.
    // Once a new phase begins, a late callback must not move the display back.
    fn advance(&mut self, phase: Phase, percent: Option<u8>) -> bool {
        let next = (phase, percent);
        if self.last.is_some_and(|last| next <= last) {
            return false;
        }
        self.last = Some(next);
        true
    }

    fn report(&mut self, op: &Operation, phase: Phase, percent: Option<u8>) {
        if self.advance(phase, percent) {
            op.progress("install", json!({ "phase": phase, "percent": percent }));
        }
    }
}

// sign_app reports fractions for completed milestones. Its last callback is
// 0.5 just before the actual signing, so only success can complete the phase.
fn signing_percent(fraction: f32) -> Option<u8> {
    (0.0..=1.0)
        .contains(&fraction)
        .then(|| (fraction * 100.0).round() as u8)
}

// isideload combines AFC byte progress and installation_proxy's PercentComplete
// into one integer. Recover the local percentage at the callback's resolution.
fn device_progress(raw: u64) -> Option<(Phase, u8)> {
    match raw {
        0..=70 => Some((Phase::Transferring, ((raw * 100 + 35) / 70) as u8)),
        71..=100 => Some((Phase::Installing, (((raw - 70) * 100 + 15) / 30) as u8)),
        _ => None,
    }
}

// Application::new deletes and recreates TMPDIR/<archive name>_extracted.
// Reserve a unique name there, then stage the matching IPA in a separate
// directory. Both guards outlive signing and transfer, including early returns.
struct StagedArchive {
    path: PathBuf,
    _input: TempDir,
    extraction: TempDir,
}

impl StagedArchive {
    fn new(source: &Path) -> Result<Self, AppError> {
        // Passing a directory to isideload would sign it in place.
        if !source.is_file() {
            return Err(AppError::Misc("Select an existing IPA file".into()));
        }
        Self::stage(source, |from, to| {
            // NTFS shares the read-only attribute across hard links. A
            // read-only staging link cannot be deleted independently.
            #[cfg(windows)]
            if from.metadata()?.permissions().readonly() {
                return Err(io::ErrorKind::Unsupported.into());
            }
            fs::hard_link(from, to)
        })
        .map_err(|e| AppError::Filesystem("Failed to prepare temporary IPA".into(), e.to_string()))
    }

    fn stage(source: &Path, link: impl FnOnce(&Path, &Path) -> io::Result<()>) -> io::Result<Self> {
        let source = source.canonicalize()?;
        let root = std::env::temp_dir();
        let mut builder = tempfile::Builder::new();
        builder.prefix("iloader-").rand_bytes(20);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            builder.permissions(fs::Permissions::from_mode(0o700));
        }
        let input = builder.tempdir_in(&root)?;
        let extraction = builder.suffix(".ipa_extracted").tempdir_in(&root)?;
        let name = extraction
            .path()
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| name.strip_suffix("_extracted"))
            .ok_or_else(|| io::Error::other("Invalid temporary IPA name"))?;
        let path = input.path().join(name);

        // The library only reads this file. Across volumes or on filesystems
        // without hard links, copy into the same private input directory.
        if let Err(error) = link(&source, &path) {
            if error.kind() == io::ErrorKind::AlreadyExists {
                return Err(error);
            }
            #[cfg(not(windows))]
            fs::copy(&source, &path)?;
            // fs::copy would copy the read-only attribute as well.
            #[cfg(windows)]
            io::copy(
                &mut fs::File::open(&source)?,
                &mut fs::File::create_new(&path)?,
            )?;
        }
        if !path.symlink_metadata()?.is_file() {
            return Err(io::Error::other("Invalid temporary IPA file"));
        }
        Ok(Self {
            path,
            _input: input,
            extraction,
        })
    }

    fn contains_bundle(&self, signed: &Path) -> bool {
        signed.parent() == Some(self.extraction.path().join("Payload").as_path())
            && signed.extension().is_some_and(|ext| ext == "app")
    }
}

pub async fn sideload(
    op: &Operation,
    sideloader: &mut Session,
    device: &DeviceInfoWithPairing,
    app_path: PathBuf,
) -> Result<(), AppError> {
    let state = Mutex::new(Progress::default());
    let progress = || {
        state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    };
    progress().report(op, Phase::Preparing, None);
    let archive = StagedArchive::new(&app_path)?;
    let provider = get_provider(&device.info).await?;
    let connected = IdeviceInfo::from_device(&provider).await?;
    let team = sideloader.get_team().await?;
    sideloader
        .get_dev_session()
        .ensure_device_registered(&team, &connected.name, &connected.udid, None)
        .await?;

    progress().report(op, Phase::Signing, None);
    let (signed, _) = sideloader
        .sign_app(
            archive.path.clone(),
            Some(team),
            Some(|fraction| {
                if let Some(percent) = signing_percent(fraction) {
                    progress().report(op, Phase::Signing, Some(percent));
                }
                ready(())
            }),
            Some(&device.pairing),
            Some(&connected.udid),
        )
        .await?;
    if !archive.contains_bundle(&signed) {
        return Err(AppError::Misc("Unexpected signed bundle location".into()));
    }
    progress().report(op, Phase::Signing, Some(100));

    tracing::info!("Transferring App...");
    progress().report(op, Phase::Transferring, None);
    install_app(&provider, &signed, |raw| {
        if let Some((phase, percent)) = device_progress(raw) {
            let mut current = progress();
            current.report(op, phase, Some(percent));
            if raw == 70 {
                // All bytes have been sent. The proxy may report no percentages
                // before the final Complete response.
                current.report(op, Phase::Installing, None);
            }
            if raw >= current.logged + 10 {
                current.logged = raw;
                tracing::info!("Installing: {raw}%");
            }
        }
    })
    .await
    .context("Failed to install app on device")
    .map_err(|report| -> rootcause::Report { report.into() })?;
    progress().report(op, Phase::Installing, Some(100));

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use isideload::sideload::application::Application;
    use std::io::Write;

    #[test]
    fn signing_callbacks_keep_their_actual_fraction() {
        for (fraction, percent) in [
            (0.10, 10),
            (0.15, 15),
            (0.20, 20),
            (0.30, 30),
            (0.40, 40),
            (0.50, 50),
        ] {
            assert_eq!(signing_percent(fraction), Some(percent));
        }
        assert_eq!(signing_percent(f32::NAN), None);
        assert_eq!(signing_percent(-0.01), None);
        assert_eq!(signing_percent(1.1), None);
    }

    #[test]
    fn upload_and_install_are_separate_ranges() {
        assert_eq!(device_progress(0), Some((Phase::Transferring, 0)));
        assert_eq!(device_progress(35), Some((Phase::Transferring, 50)));
        assert_eq!(device_progress(70), Some((Phase::Transferring, 100)));
        assert_eq!(device_progress(71), Some((Phase::Installing, 3)));
        assert_eq!(device_progress(85), Some((Phase::Installing, 50)));
        assert_eq!(device_progress(100), Some((Phase::Installing, 100)));
        assert_eq!(device_progress(u64::MAX), None);
    }

    #[test]
    fn repeated_callbacks_and_late_transfer_events_are_suppressed() {
        let mut progress = Progress::default();
        assert!(progress.advance(Phase::Preparing, None));
        assert!(progress.advance(Phase::Signing, Some(50)));
        assert!(!progress.advance(Phase::Signing, Some(50)));
        assert!(progress.advance(Phase::Transferring, None));
        assert!(progress.advance(Phase::Transferring, Some(100)));
        assert!(progress.advance(Phase::Installing, None));
        assert!(!progress.advance(Phase::Transferring, Some(100)));
        assert!(progress.advance(Phase::Installing, Some(50)));
        assert!(!progress.advance(Phase::Installing, Some(30)));
        assert!(progress.advance(Phase::Installing, Some(100)));
        assert!(!progress.advance(Phase::Installing, Some(100)));
    }

    #[test]
    fn a_directory_cannot_be_signed_or_removed_as_an_ipa() {
        let dir = tempfile::tempdir().unwrap();
        assert!(StagedArchive::new(dir.path()).is_err());
        assert!(dir.path().is_dir());
    }

    #[test]
    fn failed_extraction_preserves_the_original_and_its_same_named_directory() {
        let existing = tempfile::Builder::new()
            .prefix("iloader-test-")
            .suffix(".ipa_extracted")
            .tempdir_in(std::env::temp_dir())
            .unwrap();
        let name = existing.path().file_name().unwrap().to_str().unwrap();
        let source = existing
            .path()
            .join(name.strip_suffix("_extracted").unwrap());
        let sibling = existing.path().join("unrelated");
        fs::write(&source, b"invalid IPA").unwrap();
        fs::write(&sibling, b"keep").unwrap();

        let staged = StagedArchive::new(&source).unwrap();
        let input = staged.path.parent().unwrap().to_owned();
        let extraction = staged.extraction.path().to_owned();
        assert_ne!(extraction, existing.path());
        assert!(Application::new(staged.path.clone()).is_err());
        drop(staged);
        assert!(!input.exists());
        assert!(!extraction.exists());
        assert_eq!(fs::read(&source).unwrap(), b"invalid IPA");
        assert_eq!(fs::read(&sibling).unwrap(), b"keep");
    }

    #[test]
    fn copy_fallback_and_real_bundle_extraction_clean_only_the_current_install() {
        let files = tempfile::tempdir().unwrap();
        let source = files.path().join("Example app.ipa");
        let mut zip = zip::ZipWriter::new(fs::File::create(&source).unwrap());
        zip.start_file(
            "Payload/Test.app/Info.plist",
            zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored),
        )
        .unwrap();
        zip.write_all(br#"<?xml version="1.0"?><plist version="1.0"><dict/></plist>"#)
            .unwrap();
        zip.finish().unwrap();
        let original = fs::read(&source).unwrap();

        let other = StagedArchive::new(&source).unwrap();
        let staged =
            StagedArchive::stage(&source, |_, _| Err(io::ErrorKind::CrossesDevices.into()))
                .unwrap();
        assert_ne!(staged.extraction.path(), other.extraction.path());
        let app = Application::new(staged.path.clone()).unwrap();
        assert!(staged.contains_bundle(&app.bundle.bundle_dir));
        assert!(!other.contains_bundle(&app.bundle.bundle_dir));
        fs::write(app.bundle.bundle_dir.join("temporary"), b"signed").unwrap();
        let extraction = staged.extraction.path().to_owned();
        let path = staged.path.clone();
        drop(staged);
        assert!(!extraction.exists());
        assert!(!path.exists());
        assert!(other.extraction.path().is_dir());
        assert_eq!(fs::read(&other.path).unwrap(), original);
        drop(other);
        assert_eq!(fs::read(source).unwrap(), original);
    }

    #[cfg(windows)]
    #[test]
    fn read_only_original_keeps_its_attributes_and_the_stage_is_removable() {
        let files = tempfile::tempdir().unwrap();
        let source = files.path().join("测试 app.ipa");
        fs::write(&source, b"original").unwrap();
        let original = source.metadata().unwrap().permissions();
        let mut read_only = original.clone();
        read_only.set_readonly(true);
        fs::set_permissions(&source, read_only).unwrap();
        let staged = StagedArchive::new(&source).unwrap();
        let input = staged.path.parent().unwrap().to_owned();
        assert_eq!(fs::read(&staged.path).unwrap(), b"original");
        drop(staged);
        assert!(!input.exists());
        assert!(source.metadata().unwrap().permissions().readonly());
        assert_eq!(fs::read(&source).unwrap(), b"original");
        fs::set_permissions(source, original).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn symlink_input_stages_a_regular_file_and_uses_hard_links_where_supported() {
        use std::os::unix::fs::{MetadataExt, symlink};
        let files = tempfile::tempdir().unwrap();
        let source = files.path().join("original.ipa");
        let alias = files.path().join("alias.ipa");
        fs::write(&source, b"original").unwrap();
        symlink(&source, &alias).unwrap();
        let staged = StagedArchive::new(&alias).unwrap();
        let meta = staged.path.symlink_metadata().unwrap();
        assert!(meta.is_file());
        if fs::hard_link(&source, files.path().join("probe")).is_ok() {
            assert_eq!(meta.ino(), source.metadata().unwrap().ino());
        }
        drop(staged);
        assert!(alias.is_symlink());
        assert_eq!(fs::read(alias).unwrap(), b"original");
    }
}
