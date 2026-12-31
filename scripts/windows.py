"""Build and test the native NSH Windows x64 runner in a dedicated work directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
NAME = "iloader-native"
RUNNER = "nsh-app-iloader-native-windows-app"
SRP = "srp-0.7.0-rc.3"


def run(*args, **kwargs):
    print("+", " ".join(map(str, args)), flush=True)
    subprocess.run(args, check=True, **kwargs)


def fetch_tree(cache, name, url, *, sha256=None, revision=None):
    dest = cache / name
    if dest.is_dir():
        return dest
    if os.environ.get("CARGO_NET_OFFLINE") == "true":
        raise SystemExit(f"Missing offline cache for {name}")
    with tempfile.TemporaryDirectory(dir=cache) as scratch:
        archive = Path(scratch) / "download.tar.gz"
        run("curl.exe", "--proto", "=https", "-fsSL", "--retry", "3", "--max-time", "240", url, "-o", archive)
        if sha256 and hashlib.sha256(archive.read_bytes()).hexdigest() != sha256:
            raise SystemExit("Unexpected crate hash")
        with tarfile.open(archive) as bundle:
            if revision and bundle.pax_headers.get("comment") != revision:
                raise SystemExit("Unexpected shadcn-nsh revision")
            bundle.extractall(Path(scratch) / "source", filter="data")
        tree, = (Path(scratch) / "source").iterdir()
        if sha256:
            # Same compatibility patch as prepare-srp.sh. Leave the registry untouched.
            for module in ("client", "server"):
                path = tree / "src" / (module + ".rs")
                source = path.read_text(encoding="utf-8")
                if source.count(".ct_eq(reply)") != 2:
                    raise SystemExit("Unexpected srp source")
                path.write_text(source.replace(".ct_eq(reply)", ".as_slice().ct_eq(reply)"), encoding="utf-8")
        tree.rename(dest)
    return dest


def mirror(work, cache):
    base = work / "build/app"
    base.mkdir(parents=True, exist_ok=True)
    marker = base / ".iloader-mirror"
    if base.resolve() != base or (not marker.is_file() and any(base.iterdir())):
        raise SystemExit("Choose an empty, dedicated work directory")
    marker.touch()
    # Keep the generated workspace and target between runs, but synchronize all app inputs.
    for name in ("App.tsx", "tsconfig.json", "LICENSE", "LICENSE-BRANDING", "LICENSE-SHADCN"):
        shutil.copy2(ROOT / name, base / name)
    for name in ("src", "ext", "assets", "tests", "locales"):
        dest = base / name
        if dest.exists():
            shutil.rmtree(dest)
        shutil.copytree(ROOT / name, dest, ignore=shutil.ignore_patterns(
            "target", ".nsh", "*.secret", "*.local", ".env*", ".DS_Store", "signing", "keys"))
    config = json.loads((ROOT / "nsh.json").read_bytes())
    dep = config["dependencies"]["shadcn-nsh"]
    revision = dep["rev"]
    modules = fetch_tree(cache, "shadcn-nsh-" + revision,
                         "https://codeload.github.com/aningdev/shadcn-nsh/tar.gz/" + revision,
                         revision=revision)
    config["dependencies"]["shadcn-nsh"] = {"path": modules.as_posix()}
    (base / "nsh.json").write_text(json.dumps(config), encoding="utf-8")
    fixed = fetch_tree(cache, SRP + "-slice", f"https://static.crates.io/crates/srp/{SRP}.crate",
                       sha256="4b5f622c2d21b826b3501f4c620ccc4696e4a09a6b51727fcb21036dec87c101")
    (base / ".cargo").mkdir(exist_ok=True)
    (base / ".cargo/config.toml").write_text("paths = " + json.dumps([fixed.as_posix()]), encoding="utf-8")
    return base, config


def configure(work):
    if work == ROOT or work in ROOT.parents or ROOT in work.parents or work == Path.home():
        raise SystemExit("Use a dedicated directory outside the checkout")
    cache = work / "cache"
    target = work / "build/target"
    for folder in (work / "tmp", cache, target, work / "cargo", work / "logs", work / "data"):
        folder.mkdir(parents=True, exist_ok=True)
    remap = [(Path.home(), "/builder"), (work, "/workspace"), (ROOT, "/source")]
    flags = [f"--remap-path-prefix={path}={to}" for p, to in remap for path in (str(p), p.as_posix())]
    os.environ.update(CARGO_HOME=str(work / "cargo"), CARGO_TARGET_DIR=str(target),
                      CARGO_PROFILE_DEV_DEBUG="0", CARGO_ENCODED_RUSTFLAGS="\x1f".join(flags),
                      CARGO_INCREMENTAL="0" if os.getenv("CI") else "1", RUST_MIN_STACK="268435456",
                      CARGO_NET_RETRY="5", CARGO_HTTP_TIMEOUT="120",
                      NSH_CACHE=str(cache / "nsh"), XDG_CACHE_HOME=str(cache),
                      TMP=str(work / "tmp"), TEMP=str(work / "tmp"), TMPDIR=str(work / "tmp"),
                      ILOADER_ISOLATED="1", ILOADER_DATA_DIR=str(work / "data"),
                      ILOADER_CACHE_DIR=str(cache / "downloads"), ILOADER_LOG_DIR=str(work / "logs"))
    if not os.getenv("RUSTC") and shutil.which("rustup"):
        os.environ["RUSTC"] = subprocess.check_output(["rustup", "which", "rustc"], text=True).strip()
    return cache, target


def resource(base, config):
    # Use the SDK directly so the exe has an Explorer icon even outside its directory.
    compiler = shutil.which("rc.exe")
    if not compiler:
        sdk = Path(os.environ["ProgramFiles(x86)"]) / "Windows Kits/10/bin"
        candidates = sorted(sdk.glob("10.*/x64/rc.exe"))
        if not candidates:
            raise SystemExit("Install the Windows SDK with Visual Studio C++ Build Tools")
        compiler = candidates[-1]
    numbers = config["version"].split(".") + [str(config["build"])]
    version = ",".join(str(int(x)) for x in numbers)
    metadata = f'''1 ICON "assets/iloader.ico"
1 VERSIONINFO
FILEVERSION {version}
PRODUCTVERSION {version}
FILEOS 0x40004
FILETYPE 1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904b0"
    BEGIN
      VALUE "FileDescription", "iloader-native"
      VALUE "ProductName", "iloader-native"
      VALUE "ProductVersion", "{config['version']}"
      VALUE "FileVersion", "{config['version']}"
      VALUE "OriginalFilename", "iloader-native.exe"
      VALUE "Comments", "Unofficial port of https://github.com/nab138/iloader"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
'''
    (base / "app.rc").write_text(metadata, encoding="ascii")
    run(compiler, "/nologo", "/fo", "app.res", "app.rc", cwd=base)
    return base / "app.res"


def package(base, target, config, out):
    offline = os.getenv("CARGO_NET_OFFLINE") == "true"
    run("nsh", "build", *(["--offline"] if offline else []), cwd=base)
    manifest = next((p for p in (base / ".nsh/rust-describe", base / ".nsh/rust")
                     if (p / "windows-app/Cargo.toml").is_file()), None)
    if not manifest:
        raise SystemExit("NSH did not generate the Windows Rust workspace")
    res = resource(base, config)
    # Windows wires the NSH updater to the network backend provided by net.
    run("cargo", "rustc", "--manifest-path", manifest / "Cargo.toml", "-p", RUNNER,
        "--bin", RUNNER, "--no-default-features", "--features", "js,svg,updater,net", "--",
        "-C", f"link-arg={res}", "-C", "link-arg=/INCREMENTAL:NO", "-C", "link-arg=/DEBUG:NONE",
        "-C", "link-arg=/OPT:REF", cwd=base)
    generated = base / ".nsh/out"
    with tempfile.TemporaryDirectory(dir=target.parent) as scratch:
        app = Path(scratch) / NAME
        resources = app / "nsh"
        shutil.copytree(generated / "assets", resources / "assets")
        shutil.copy2(target / "debug" / (RUNNER + ".exe"), app / (NAME + ".exe"))
        shutil.copy2(generated / "bundle.nshc", resources)
        shutil.copy2(base / "assets/iloader.ico", resources / "icon.ico")
        for license_file in base.glob("LICENSE*"):
            shutil.copy2(license_file, app)
        runtime = json.loads((generated / "app.json").read_bytes())
        identity = {key: config[key] for key in ("id", "name", "version", "build")}
        runtime.update(identity, appearance=config["appearance"])
        for key in ("dataDir", "logDir"):
            runtime.pop(key, None)
        (resources / "app.json").write_text(json.dumps(runtime), encoding="utf-8")
        (resources / "assets/nsh-updater.json").write_text(
            json.dumps({**identity, **config["updater"]}), encoding="utf-8")
        dist = Path(scratch) / "archives"
        # The archive verifier also runs the privacy scanner on the completed ZIP.
        run(sys.executable, "-I", "-B", ROOT / "scripts/release-manifest.py", "--archive-only",
            "--arch", "x86_64", "--app", app, "--out", dist, "--tag", "v" + config["version"])
        archive, = dist.glob("*.zip")
        out.mkdir(parents=True, exist_ok=True)
        archive.replace(out / archive.name)
        print(out / archive.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["check", "test", "package", "ci"], default="package", nargs="?")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    if sys.platform != "win32" or sys.version_info < (3, 12):
        raise SystemExit("Run on Windows x64 with Python 3.12+")
    if args.offline:
        os.environ["CARGO_NET_OFFLINE"] = "true"
    work = Path(os.getenv("ILOADER_WORK_DIR", Path(os.environ["LOCALAPPDATA"]) / "iloader-native-dev")).resolve()
    cache, target = configure(work)
    base, config = mirror(work, cache)
    steps = ["check", "test", "package"] if args.task == "ci" else [args.task]
    for step in steps:
        if step == "package":
            package(base, target, config, work / "artifacts")
        else:
            run("nsh", step, *(["--offline"] if args.offline else []), cwd=base)


if __name__ == "__main__":
    main()
