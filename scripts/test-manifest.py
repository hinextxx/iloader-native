"""Exercise macOS and Windows updates using synthetic headers, without a cross build."""
from hashlib import shake_256
import json
import os
from pathlib import Path
import plistlib
import struct
import subprocess
import sys
import tempfile
import zipfile


SCRIPT = Path(__file__).resolve().with_name("release-manifest.py")
ARCHES = {"aarch64": 0x0100000C, "x86_64": 0x01000007}


def run(*args, reject=None):
    result = subprocess.run([sys.executable, "-I", "-B", SCRIPT, *args],
                            text=True, capture_output=True)
    if reject is not None:
        if not result.returncode or reject not in result.stderr:
            raise RuntimeError(f"Expected rejection: {reject}")
    elif result.returncode:
        raise RuntimeError(result.stderr)


def fixture(root, config, arch):
    # Only the header is parsed. No executable code or real device data.
    app = root / arch / "iloader-native.app"
    host = app / "Contents"
    resources = host / "Resources/nsh"
    (resources / "assets").mkdir(parents=True)
    (host / "MacOS").mkdir()
    exe = host / "MacOS/iloader-native"
    exe.write_bytes(struct.pack("<8I", 0xFEEDFACF, ARCHES[arch], 0, 2, 0, 0, 0, 0)
                    + shake_256(arch.encode()).digest(128 * 1024))
    exe.chmod(0o755)
    (host / "Info.plist").write_bytes(plistlib.dumps(dict(
        CFBundleExecutable=exe.name, CFBundleIdentifier=config["id"],
        CFBundleShortVersionString=config["version"])))
    (resources / "app.json").write_text(json.dumps(config))
    (resources / "assets/nsh-updater.json").write_text(json.dumps({**config, **config["updater"]}))
    return app


def windows_archive(root, project):
    app = root / "windows/iloader-native"
    resources = app / "nsh"
    (resources / "assets").mkdir(parents=True)
    (resources / "app.json").write_text(json.dumps(project))
    (resources / "bundle.nshc").write_bytes(b"synthetic bundle")
    feed = resources / "assets/nsh-updater.json"
    config = {key: project[key] for key in ("id", "name", "version", "build")}
    config.update(project["updater"])
    exe = app / "iloader-native.exe"
    # DOS header, PE signature, COFF and the PE32+ magic. No executable code.
    header = bytearray(512)
    header[:2] = b"MZ"
    struct.pack_into("<I", header, 60, 128)
    struct.pack_into("<4sHH12xHHH", header, 128, b"PE\0\0", 0x8664, 1, 240, 0x22, 0x20B)
    payload = shake_256(b"windows").digest(128 * 1024)
    out = root / "windows/archives"
    out.mkdir()
    args = ["--entry", root, "--archive-only", "--app", app, "--out", out]
    exe.write_bytes(header + payload)
    feed.write_text(json.dumps({**config, "publicKey": "wrong"}))
    run(*args, reject="public key does not match")
    feed.write_text(json.dumps({**config, "build": config["build"] + 1}))
    run(*args, reject="Mismatched Windows build")
    feed.write_text(json.dumps({**config, "channel": "other"}))
    run(*args, reject="Unexpected Windows runtime")
    feed.write_text(json.dumps(config))
    run(*args, "--arch", "aarch64", reject="does not match --arch")
    for field, value in [(132, 0xAA64), (150, 0x2022), (152, 0x10B)]:
        bad = header.copy()
        struct.pack_into("<H", bad, field, value)
        exe.write_bytes(bad + payload)
        run(*args, reject="x86_64 PE32+")
    exe.write_bytes(header + payload)
    local = resources / "local.txt"
    local.write_bytes(b"C:" + rb"\Users\fixture\source")
    run(*args, reject="privacy check failed")
    local.unlink()
    run(*args, "--arch", "x86_64")
    archive = out / f"iloader-native-{project['version']}-windows-x86_64.zip"
    with zipfile.ZipFile(archive) as bundle:
        if set(bundle.namelist()) != {
            "iloader-native/iloader-native.exe", "iloader-native/nsh/app.json",
            "iloader-native/nsh/bundle.nshc", "iloader-native/nsh/assets/nsh-updater.json",
        } or any(item.date_time != (1980, 1, 1, 0, 0, 0) or item.extra for item in bundle.infolist()):
            raise RuntimeError("Unexpected Windows ZIP layout or metadata")
    malformed = root / archive.name
    malformed.write_bytes(archive.read_bytes())
    with zipfile.ZipFile(malformed, "a") as bundle:
        bundle.writestr("iloader-native/NSH/APP.JSON", b"{}")
    run("--entry", root, "--app", malformed, "--out", root / "rejected",
        "--key", root.parent / "test.secret", reject="duplicate Windows ZIP path")
    return archive


def main(work):
    os.environ.pop("NSH_UPDATE_SECRET", None)
    subprocess.run(["nsh", "keygen", "--offline", work / "test"], check=True, capture_output=True)
    project = json.loads((SCRIPT.parent.parent / "nsh.json").read_text())
    project["updater"]["publicKey"] = (work / "test.pub").read_text().strip()
    previous = None
    # macOS only, first Windows release, then a Windows patch.
    for version in ["1.0.0", "1.0.1", "1.0.2"]:
        root = work / version
        root.mkdir()
        (root / "App.tsx").touch()
        project["version"] = version
        project["build"] += 1
        (root / "nsh.json").write_text(json.dumps(project))
        inputs = []
        for arch in ARCHES:
            app = fixture(root, project, arch)
            out = root / arch / "archive"
            args = ["--entry", root, "--archive-only", "--app", app, "--out", out]
            other = next(name for name in ARCHES if name != arch)
            run(*args, "--arch", other, reject="does not match --arch")
            run(*args, "--arch", arch)
            inputs.extend(["--app", out / f"iloader-native-{version}-macos-{arch}.tar.gz"])
        platforms = {f"macos-{arch}" for arch in ARCHES}
        if previous:
            archive = windows_archive(root, project)
            inputs.extend(["--app", archive])
            platforms.add("windows-x86_64")
        dest = root / "signed"
        args = ["--entry", root, "--key", work / "test.secret", *inputs]
        if previous:
            for tag in ["", ".es", ".de", ".fr", ".zh-CN", ".ja"]:
                source = SCRIPT.parent.parent / f"RELEASE_NOTES{tag}.md"
                (root / source.name).write_bytes(source.read_bytes())
            if version == "1.0.2":
                args.extend(["--notes", root / "RELEASE_NOTES.md"])
        run(*args, "--out", dest, *(["--previous", previous] if previous else []))
        manifest = json.loads((dest / "latest.json").read_bytes())
        expected_languages = {"es", "de", "fr", "zh-CN", "ja"} if version == "1.0.1" else set()
        if set(manifest.get("localizedNotes", {})) != expected_languages:
            raise RuntimeError("Incorrect release notes selection")
        actual = manifest["platforms"]
        if actual.keys() != platforms:
            raise RuntimeError("Wrong signed platforms")
        if previous is None:
            # A missing macOS entry must not get the Windows exception.
            run("--entry", root, "--key", work / "test.secret", *inputs[:2],
                "--out", work / "arm-only")
        if previous:
            prior = json.loads((previous / "latest.json").read_bytes())
            old = prior["version"]
            for platform in platforms:
                file = dest / f"iloader-native-{version}-{platform}.from-{old}.patch"
                expected = platform in prior["platforms"]
                if bool(actual[platform].get("deltas")) != expected or file.is_file() != expected:
                    raise RuntimeError(f"Wrong delta availability for {platform}")
                if expected and not file.stat().st_size:
                    raise RuntimeError("Empty platform delta")
            retry = [*args, "--out", root / "rejected", "--previous", previous]
            if "windows-x86_64" not in prior["platforms"]:
                run(*args, "--out", root / "rejected", "--previous", work / "arm-only",
                    reject="Missing previous macos-x86_64 archive")
            for platform in prior["platforms"]:
                old_file = previous / prior["platforms"][platform]["url"].rsplit("/", 1)[-1]
                parked = old_file.rename(previous / "held")
                run(*retry, reject=f"Missing previous {platform} archive")
                parked.rename(old_file)
            if "windows-x86_64" in prior["platforms"]:
                old_zip = previous / f"iloader-native-{old}-windows-x86_64.zip"
                data = old_zip.read_bytes()
                old_zip.write_bytes(b"X" + data[1:])
                run(*retry, reject="Wrong SHA-256")
                old_zip.write_bytes(data)
            with (previous / "latest.json").open("ab") as manifest:
                manifest.write(b" ")
            run(*retry, reject="Invalid NSH manifest")
        previous = dest
    print("Verified macOS-only, first Windows ZIP and three-platform patches, including invalid inputs.")


if __name__ == "__main__":
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=os.environ["TMPDIR"]) as temp:
        main(Path(temp))
