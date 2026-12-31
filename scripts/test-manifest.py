"""Exercise both platform entries with synthetic fixtures, without a cross build."""
from hashlib import shake_256
import json
import os
from pathlib import Path
import plistlib
import struct
import subprocess
import sys
import tempfile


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


def main(work):
    os.environ.pop("NSH_UPDATE_SECRET", None)
    subprocess.run(["nsh", "keygen", "--offline", work / "test"], check=True, capture_output=True)
    project = json.loads((SCRIPT.parent.parent / "nsh.json").read_text())
    project["updater"]["publicKey"] = (work / "test.pub").read_text().strip()
    previous = None
    for version in ["1.0.0", "1.0.1"]:
        root = work / version
        root.mkdir()
        (root / "App.tsx").touch()
        project["version"] = version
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
        dest = root / "signed"
        args = ["--entry", root, "--key", work / "test.secret", *inputs]
        run(*args, "--out", dest, *(["--previous", previous] if previous else []))
        if previous:
            for arch in ARCHES:
                file = dest / f"iloader-native-{version}-macos-{arch}.from-1.0.0.patch"
                if not file.stat().st_size:
                    raise RuntimeError("Missing platform delta")
            with (previous / "latest.json").open("ab") as manifest:
                manifest.write(b" ")
            run(*args, "--out", root / "rejected", "--previous", previous, reject="Invalid NSH manifest")
        previous = dest
    print("Verified two signed platform archives, two patches and rejection of wrong architectures and tampering.")


if __name__ == "__main__":
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=os.environ["TMPDIR"]) as temp:
        main(Path(temp))
