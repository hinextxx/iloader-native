//! Verify local NSH update fixtures. Windows only stages the two archives.
//! macOS also installs the patch in a disposable copy and checks its signature.
use nsh_updater::{Config, Download, delta, install::Installation, platform};
#[cfg(not(windows))]
use std::process::Command;
use std::{
    env, fs,
    io::{self, Read},
    path::{Path, PathBuf},
};

fn check_download(path: &Path, sha: &str, size: Option<u64>) {
    let mut download = Download::new(sha, size);
    let mut stream = fs::File::open(path).unwrap();
    let mut buf = vec![0; 256 * 1024];
    loop {
        let n = stream.read(&mut buf).unwrap();
        if n == 0 {
            break;
        }
        download.update(&buf[..n]).unwrap();
    }
    download.finish().unwrap();
}

fn read_config(app: &Path) -> Vec<u8> {
    let resources = if cfg!(windows) {
        app.to_owned()
    } else {
        app.join("Contents/Resources")
    };
    fs::read(resources.join("nsh/assets/nsh-updater.json")).unwrap()
}

#[cfg(not(windows))]
fn check_installed(app: &Path, target: &Path) {
    let expected = delta::base(target, io::sink()).unwrap();
    assert_eq!(delta::base(app, io::sink()).unwrap(), expected);
    assert!(
        Command::new("/usr/bin/codesign")
            .args(["--verify", "--strict", "--deep"])
            .arg(app)
            .status()
            .unwrap()
            .success()
    );
}

fn main() {
    let root = PathBuf::from(env::args_os().nth(1).expect("fixture root"));
    let latest = root.join("next/dist");
    let manifest = fs::read(latest.join("latest.json")).unwrap();
    let signature = fs::read(latest.join("latest.json.sig")).unwrap();
    let platform = platform();
    let scratch = tempfile::tempdir().unwrap();
    #[cfg(windows)]
    let (app, target, binary) = (
        root.join("base/iloader-native"),
        root.join("next/iloader-native"),
        "iloader-native.exe",
    );
    #[cfg(not(windows))]
    let (app, target, binary) = {
        let app = scratch.path().join("iloader-native.app");
        assert!(
            Command::new("/usr/bin/ditto")
                .arg(root.join("base/iloader-native.app"))
                .arg(&app)
                .status()
                .unwrap()
                .success()
        );
        (
            app,
            root.join("next/iloader-native.app"),
            "Contents/MacOS/iloader-native",
        )
    };
    let bytes = read_config(&app);
    let config = Config::parse(&bytes).unwrap();
    let exe = app.join(binary);
    let installation = Installation::of(&exe, &config.id, &bytes).unwrap();
    assert!(installation.can_install());
    assert!(config.public_key.is_some());
    assert!(config.check(&manifest, None, &platform).is_err());
    let mut changed = manifest.clone();
    changed.push(b' ');
    assert!(config.check(&changed, Some(&signature), &platform).is_err());
    let available = config
        .check(&manifest, Some(&signature), &platform)
        .unwrap()
        .unwrap();
    let patch = available.delta.unwrap();
    let file = |url: &str| latest.join(url.rsplit('/').next().unwrap());
    let archive = file(&available.url);
    let patch_file = file(&patch.url);
    check_download(&patch_file, &patch.sha256, Some(patch.size));
    check_download(&archive, available.sha256.as_ref().unwrap(), available.size);
    // With missing patch data the same signed release must still supply
    // an installable full bundle. Stage it without swapping the original.
    let mut incomplete = Download::new(&patch.sha256, Some(patch.size));
    incomplete.update(&[]).unwrap();
    assert!(incomplete.finish().is_err());
    drop(installation.stage(&archive).unwrap());
    let mut base = Vec::new();
    assert_eq!(installation.delta_base(&mut base).unwrap(), patch.base);
    let rebuilt = scratch.path().join("patched.tar");
    delta::apply(
        &base,
        fs::File::open(&patch_file).unwrap(),
        fs::File::create(&rebuilt).unwrap(),
        &patch.result,
    )
    .unwrap();
    drop(base);
    #[cfg(windows)]
    let current = {
        // A ZIP patch rebuilds NSH's canonical tar. apply() checked its
        // digest above. Compute it independently from the expected tree.
        assert_eq!(delta::tree(&target, io::sink()).unwrap(), patch.result);
        drop(installation.stage(&rebuilt).unwrap());
        assert_eq!(installation.delta_base(io::sink()).unwrap(), patch.base);
        Config::parse(&read_config(&target)).unwrap()
    };
    #[cfg(not(windows))]
    let current = {
        installation.install(&rebuilt).unwrap();
        check_installed(&app, &target);
        Config::parse(&read_config(&app)).unwrap()
    };
    assert_eq!(current.version, available.version);
    assert!(
        current
            .check(&manifest, Some(&signature), &platform)
            .unwrap()
            .is_none()
    );
    let old = root.join("base/dist");
    assert!(
        current
            .check(
                &fs::read(old.join("latest.json")).unwrap(),
                Some(&fs::read(old.join("latest.json.sig")).unwrap()),
                &platform
            )
            .unwrap()
            .is_none()
    );
    println!(
        "NSH verified {} -> {}. Patch {} bytes, archive {} bytes. Signed bundle matches target.",
        config.version,
        current.version,
        patch.size,
        archive.metadata().unwrap().len()
    );
}
