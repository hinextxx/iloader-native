"""Use the packaged Windows app twice to verify a signed NSH patch offline."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import zipfile

import windows


def main():
    if sys.platform != "win32":
        raise SystemExit("Run after scripts/windows.py package on Windows x64")
    os.environ.pop("NSH_UPDATE_SECRET", None)
    work = Path(os.environ["ILOADER_WORK_DIR"]).resolve()
    _, target = windows.configure(work)
    mirror = target.parent / "app"
    if not (mirror / ".iloader-mirror").is_file():
        raise SystemExit("Missing Windows build. Run scripts/windows.py package first.")

    # The source mirror contains the Rust example and Cargo overrides, but
    # not scripts/. Reuse the ZIP helpers directly, without invoking OpenSSL.
    release = runpy.run_path(str(Path(__file__).with_name("release-manifest.py")))
    config = json.loads((windows.ROOT / "nsh.json").read_bytes())
    platform = release["WINDOWS"]
    source = work / "artifacts" / release["archive_name"](config["version"], platform)
    release["verify_windows"](source, config)

    with tempfile.TemporaryDirectory(prefix="delta-", dir=work / "tmp") as temp:
        root = Path(temp)
        key = root / "test"
        subprocess.run(["nsh", "keygen", "--offline", key], check=True, stdout=subprocess.DEVNULL)
        config["updater"]["publicKey"] = key.with_suffix(".pub").read_text().strip()
        previous = None
        for name in ("base", "next"):
            folder = root / name
            dist = folder / "dist"
            dist.mkdir(parents=True)
            if previous:
                prefix, patch = config["version"].rsplit(".", 1)
                config["version"] = f"{prefix}.{int(patch) + 1}"
                config["build"] += 1
            (folder / "App.tsx").touch()
            (folder / "nsh.json").write_text(json.dumps(config), encoding="utf-8")
            with zipfile.ZipFile(source) as package:
                package.extractall(folder)
            app = folder / windows.NAME
            for path in (app / "nsh/app.json", app / "nsh/assets/nsh-updater.json"):
                data = json.loads(path.read_bytes())
                data.update(version=config["version"], build=config["build"])
                if path.name == "nsh-updater.json":
                    data["publicKey"] = config["updater"]["publicKey"]
                path.write_text(json.dumps(data), encoding="utf-8")

            archive = dist / release["archive_name"](config["version"], platform)
            release["archive_windows"](app, archive)
            subprocess.run([
                "nsh", "update-manifest", "--offline", "--entry", folder, "--out", dist,
                "--base-url", release["release_url"](config["version"]),
                "--key", key.with_suffix(".secret"),
                *(["--previous", previous] if previous else []), archive,
            ], check=True)
            previous = archive

        # A per-user install has an uninstaller in addition to the portable
        # payload. It must match the same NSH delta base as the ZIP.
        for name in ("unins000.exe", "unins000.dat"):
            (root / "base" / windows.NAME / name).write_bytes(b"installer-owned test fixture")

        subprocess.run([
            "cargo", "run", "--locked", "--manifest-path", "ext/iloader-native/Cargo.toml",
            "--example", "verify_update", "--", root,
        ], cwd=mirror, check=True)


if __name__ == "__main__":
    main()
