#!/bin/bash
# Called in the source mirror by dev.sh, with the same Cargo cache as the AppKit tests.
set -euo pipefail
if [[ "${1:-}" == --offline ]]; then export CARGO_NET_OFFLINE=true; fi
nsh build "$@"
# NSH's packaging command always optimizes the runner. Link the generated
# macOS entry with Cargo's dev profile to keep this a Debug-only workspace.
workspace=.nsh/rust-describe
[[ -f "$workspace/macos-app/Cargo.toml" ]] || workspace=.nsh/rust
runner=nsh-app-iloader-native-macos-app
build="${ILOADER_FIXTURE_DIR:-$(dirname "$CARGO_TARGET_DIR")}"
# Each macOS runner builds its own architecture, sharing its existing Debug cache.
cargo build --manifest-path "$workspace/Cargo.toml" -p "$runner" \
  --no-default-features --features js,svg,updater
binary="$CARGO_TARGET_DIR/debug/$runner"
[[ "$(lipo -archs "$binary")" == "$(uname -m)" ]] || { echo 'Unexpected binary architecture.' >&2; exit 1; }
# Never truncate a running macOS executable. Assemble, strip and sign a new
# bundle on the same volume before swapping it into the stable launch path.
stage="$(mktemp -d "$build/.iloader.XXXXXX")"
output="$stage/iloader-native.app"
contents="$output/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources/nsh"
cp "$binary" "$contents/MacOS/iloader-native"
# The target/debug copy remains untouched for LLDB and incremental builds.
/usr/bin/strip -S -x "$contents/MacOS/iloader-native"
cp assets/iloader.icns LICENSE LICENSE-BRANDING LICENSE-SHADCN "$contents/Resources/"
cp .nsh/out/{bundle.nshc,app.json} "$contents/Resources/nsh/"
rsync -a --delete .nsh/out/assets/ "$contents/Resources/nsh/assets/"
python3 -B - "$contents/Info.plist" <<'PY'
import json, os, plistlib, sys
from pathlib import Path
app = json.loads(Path('nsh.json').read_text())
manifest = Path(sys.argv[1]).parent / "Resources/nsh/app.json"
runtime = json.loads(manifest.read_text())
runtime.update({k: app[k] for k in ("id", "name", "version", "build", "appearance")})
for key in ("dataDir", "logDir"):
    runtime.pop(key, None)
manifest.write_text(json.dumps(runtime))
# The standalone NSH host only enables updates if this asset is present and
# matches the app identity. "nsh build" alone doesn't package the updater.
updater = {k: app[k] for k in ("id", "name", "version", "build")}
updater.update(github=app["updater"]["github"], publicKey=app["updater"]["publicKey"])
(manifest.parent / "assets/nsh-updater.json").write_text(json.dumps(updater))
info = dict(
    CFBundleName=app["name"], CFBundleDisplayName=app["name"], CFBundlePackageType="APPL",
    CFBundleIdentifier=app["id"], CFBundleExecutable="iloader-native", CFBundleIconFile="iloader.icns",
    CFBundleVersion=str(app["build"]), CFBundleShortVersionString=app["version"],
    LSApplicationCategoryType="public.app-category.utilities",
    LSMinimumSystemVersion=os.environ["MACOSX_DEPLOYMENT_TARGET"],
    NSHighResolutionCapable=True, NSPrincipalClass="NSApplication",
    NSLocalNetworkUsageDescription="iloader connects to your selected device for pairing and installation.",
    NSHumanReadableCopyright="Unofficial native port of https://github.com/nab138/iloader",
)
Path(sys.argv[1]).write_bytes(plistlib.dumps(info))
PY
plutil -lint "$contents/Info.plist"
codesign --force --sign - --timestamp=none "$output"
codesign --verify --strict "$output"
python3 -B scripts/check-privacy.py "$output"
python3 -B - "$output" "$build/iloader-native.app" <<'PY'
import ctypes, os, plistlib, shutil, sys
from pathlib import Path
new, dest = map(Path, sys.argv[1:])
if dest.exists():
    with (dest / "Contents/Info.plist").open("rb") as f:
        if dest.is_symlink() or plistlib.load(f)["CFBundleIdentifier"] != "app.iloader.native.community":
            raise RuntimeError("Unexpected bundle at the Debug output path")
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renamex_np(os.fsencode(new), os.fsencode(dest), 2):  # RENAME_SWAP
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))
    shutil.rmtree(new)
else:
    new.rename(dest)
new.parent.rmdir()
print(dest)
PY
