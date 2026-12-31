"""Build two local app versions and install a signed NSH patch in a sandbox."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def main():
    # Only dev.sh's disposable source mirror may be edited by this test.
    target = Path(os.environ["CARGO_TARGET_DIR"]).resolve()
    if Path.cwd().resolve() != target.parent / "app" or os.environ.get("ILOADER_ISOLATED") != "1":
        raise SystemExit("Use ./scripts/dev.sh update-smoke")
    os.environ.pop("NSH_UPDATE_SECRET", None)
    manifest = Path("nsh.json")
    original = manifest.read_bytes()
    config = json.loads(original)
    with tempfile.TemporaryDirectory(prefix="update-", dir=os.environ["TMPDIR"]) as temp:
        root = Path(temp)
        key = root / "test"
        run("nsh", "keygen", "--offline", key)
        config["updater"]["publicKey"] = key.with_suffix(".pub").read_text().strip()
        previous = None
        try:
            for name in ("base", "next"):
                out = root / name
                out.mkdir()
                if previous:
                    prefix, patch = config["version"].rsplit(".", 1)
                    config["version"] = f"{prefix}.{int(patch) + 1}"
                    config["build"] += 1
                manifest.write_text(json.dumps(config))
                run("bash", "scripts/debug-app.sh", *sys.argv[1:],
                    env={**os.environ, "ILOADER_FIXTURE_DIR": str(out)})
                run(sys.executable, "-B", "scripts/release-manifest.py",
                    "--app", out / "iloader-native.app", "--key", key.with_suffix(".secret"),
                    "--out", out / "dist", *(["--previous", previous] if previous else []))
                previous = out / "dist"
        finally:
            manifest.write_bytes(original)
        run("cargo", "run", "--manifest-path", "ext/iloader-native/Cargo.toml",
            "--example", "verify_update", "--", root)


if __name__ == "__main__":
    os.umask(0o077)
    main()
