//! NSH 0.12 replaces the contents of the executable's directory on Windows.
//! Only update the portable and per-user layouts in place. Windows Installer
//! owns MSI installations. Never expose local paths or filenames to the UI.
use std::{collections::HashSet, fs, path::Path};

const REQUIRED: &[&str] = &[
    "iloader-native.exe",
    "nsh/app.json",
    "nsh/bundle.nshc",
    "nsh/assets/nsh-updater.json",
];
const OPTIONAL: &[&str] = &[
    "license",
    "license-branding",
    "license-shadcn",
    "nsh/icon.ico",
    "nsh/assets/src/iloader.svg",
];

pub(super) fn status(exe: &Path) -> &'static str {
    if exe
        .parent()
        .is_some_and(|dir| dir.join(".msi-owner").symlink_metadata().is_ok())
    {
        return "msi";
    }
    if safe(exe) { "ready" } else { "unsafe" }
}

fn safe(exe: &Path) -> bool {
    let Some(root) = exe.parent() else {
        return false;
    };
    let named = |path: &Path, expected: &str| {
        path.file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case(expected))
    };
    let mut entries = HashSet::new();
    named(exe, "iloader-native.exe")
        && named(root, "iloader-native")
        && regular(root).is_some_and(|m| m.is_dir())
        && inspect(root, "", false, &mut entries).is_some()
        && REQUIRED.iter().all(|path| entries.contains(*path))
}

fn regular(path: &Path) -> Option<fs::Metadata> {
    let meta = fs::symlink_metadata(path).ok()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // FILE_ATTRIBUTE_REPARSE_POINT includes junctions and mount points.
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    (!meta.is_symlink()).then_some(meta)
}

fn pid(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}

// NSH leaves these markers and keeps the Inno Setup uninstaller if present.
fn retained(name: &str, top: bool) -> bool {
    name.strip_prefix(".nsh-updater-evacuated-")
        .is_some_and(pid)
        || (top
            && (name == ".nsh-updater-leftovers"
                || name.split_once('.').is_some_and(|(stem, ext)| {
                    matches!(ext, "exe" | "dat" | "msg")
                        && stem.len() == 8
                        && stem.strip_prefix("unins").is_some_and(pid)
                })))
}

fn inspect(dir: &Path, prefix: &str, backup: bool, entries: &mut HashSet<String>) -> Option<()> {
    for entry in fs::read_dir(dir).ok()? {
        let entry = entry.ok()?;
        let meta = regular(&entry.path())?;
        let name = entry.file_name().to_str()?.to_ascii_lowercase();
        if meta.is_file() && retained(&name, prefix.is_empty()) {
            continue;
        }
        // A mapped executable or resource can survive the last swap. Inspect
        // even old directories, and never let a backup satisfy a required path.
        let old = name
            .strip_prefix(".nsh-updater-old-")
            .and_then(|rest| rest.split_once('-'))
            .filter(|(owner, _)| pid(owner));
        let path = format!("{prefix}{}", old.map_or(name.as_str(), |(_, tail)| tail));
        let backup = backup || old.is_some();
        if meta.is_dir() && matches!(path.as_str(), "nsh" | "nsh/assets" | "nsh/assets/src") {
            inspect(&entry.path(), &format!("{path}/"), backup, entries)?;
        } else if !meta.is_file()
            || !(REQUIRED.contains(&path.as_str()) || OPTIONAL.contains(&path.as_str()))
        {
            return None;
        }
        if !backup && !entries.insert(path) {
            return None;
        }
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn package(temp: &Path) -> PathBuf {
        let root = temp.join("iloader-native");
        for name in REQUIRED.iter().chain(OPTIONAL) {
            let path = root.join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"placeholder").unwrap();
        }
        root.join("iloader-native.exe")
    }

    #[test]
    fn windows_installer_keeps_ownership_of_its_installation() {
        let temp = tempfile::tempdir().unwrap();
        let exe = package(temp.path());
        let root = exe.parent().unwrap();
        fs::write(root.join("unins000.exe"), b"").unwrap();
        assert_eq!(status(&exe), "ready");
        fs::write(root.join("notes.txt"), b"personal").unwrap();
        assert_eq!(status(&exe), "unsafe");
        fs::write(root.join(".msi-owner"), b"app.iloader.native.community").unwrap();
        assert_eq!(status(&exe), "msi");
        fs::remove_file(root.join("notes.txt")).unwrap();
        assert_eq!(status(&exe), "msi");
    }

    #[test]
    fn portable_package_accepts_only_known_updater_files() {
        let temp = tempfile::tempdir().unwrap();
        let exe = package(temp.path());
        let root = exe.parent().unwrap();
        assert!(safe(&exe));
        for file in [
            "UNINS000.exe",
            "unins001.msg",
            ".nsh-updater-leftovers",
            ".nsh-updater-old-12-iloader-native.exe",
            "nsh/.nsh-updater-old-12-icon.ico",
            "nsh/assets/.nsh-updater-evacuated-12",
        ] {
            fs::write(root.join(file), b"").unwrap();
        }
        assert!(safe(&exe));
        fs::remove_file(&exe).unwrap();
        assert!(!safe(&exe));
    }

    #[test]
    fn rejects_personal_files_even_inside_resources_or_backup_folders() {
        let temp = tempfile::tempdir().unwrap();
        let exe = package(temp.path());
        let root = exe.parent().unwrap();
        for file in [
            "example.ipa",
            "nsh/assets/src/personal.svg",
            "nsh/.nsh-updater-old-12-private.txt",
            ".nsh-updater-custom",
            "unins000.ipa",
        ] {
            let path = root.join(file);
            fs::write(&path, b"keep").unwrap();
            assert!(!safe(&exe));
            assert_eq!(fs::read(&path).unwrap(), b"keep");
            fs::remove_file(path).unwrap();
        }
        let old = root.join(".nsh-updater-old-12-nsh");
        fs::create_dir(&old).unwrap();
        fs::write(old.join("private.ipa"), b"keep").unwrap();
        assert!(!safe(&exe));
    }

    #[cfg(unix)]
    #[test]
    fn refuses_links_even_under_known_resource_names() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let exe = package(temp.path());
        let resources = exe.parent().unwrap().join("nsh");
        let other = temp.path().join("other");
        fs::rename(&resources, &other).unwrap();
        symlink(other, resources).unwrap();
        assert!(!safe(&exe));
    }
}
