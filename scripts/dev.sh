#!/bin/bash
# Build a source mirror so NSH's relative .nsh directory also lives on the work disk.
set -euo pipefail
source_dir="$(cd "$(dirname "$0")/.." && pwd)"
work="${ILOADER_WORK_DIR:-}"
if [[ -z "$work" && -f "$source_dir/.iloader-work-dir" ]]; then
  work="$(cat "$source_dir/.iloader-work-dir")"
  [[ -d "$work" ]] || { echo 'Configured work directory is not mounted.' >&2; exit 1; }
fi
work="${work:-$HOME/Library/Caches/iloader-native-dev}"
[[ "$work" = /* && "$work" != / && "$work" != "$HOME" ]] || { echo 'Use a dedicated absolute work directory.' >&2; exit 1; }
mkdir -p "$work"
work="$(cd "$work" && pwd -P)"
case "$work/" in "$source_dir/"*) echo 'Work directory must be outside the checkout.' >&2; exit 1;; esac
case "$source_dir/" in "$work/"*) echo 'Work directory cannot contain the checkout.' >&2; exit 1;; esac
user_home="$HOME"
export RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}"
export HOME="$work/home" CARGO_HOME="$work/cargo" CARGO_TARGET_DIR="$work/build/target"
export TMPDIR="$work/tmp/" XDG_CACHE_HOME="$work/cache" XDG_DATA_HOME="$work/home/data"
export ILOADER_DATA_DIR="$work/home/app-data" ILOADER_ISOLATED=1 CARGO_INCREMENTAL=1
export ILOADER_LOG_DIR="$work/logs" ILOADER_CACHE_DIR="$work/cache/downloads"
for tsc in "$work"/cache/nsh/typescript-*-darwin-"$(uname -m)"/package/lib/tsc; do
  if [[ -x "$tsc" ]]; then export NSH_TSC="$tsc"; fi
done
# Remap source locations in panic messages as well as debug information.
# Encoded flags keep whitespace in paths intact.
flags=("--remap-path-prefix=$user_home=/builder" "--remap-path-prefix=$RUSTUP_HOME=/toolchain"
       "--remap-path-prefix=$work=/workspace" "--remap-path-prefix=$source_dir=/source")
export CARGO_ENCODED_RUSTFLAGS="$(IFS=$'\037'; echo "${flags[*]}")"
# C dependencies can embed their build paths through __FILE__ even after strip.
export CC_SHELL_ESCAPED_FLAGS=1
map_flags="$(printf ' %q' "-ffile-prefix-map=$work=/workspace" "-ffile-prefix-map=$user_home=/builder")"
export CFLAGS="${CFLAGS:-}$map_flags" CXXFLAGS="${CXXFLAGS:-}$map_flags"
export CLANG_MODULE_CACHE_PATH="$work/cache/clang" CARGO_PROFILE_DEV_DEBUG=0
# NSH uses this deployment target for its AppKit host and tests. Cargo's C
# build scripts fingerprint it, so use the same value for the standalone app.
export MACOSX_DEPLOYMENT_TARGET=14.0
export CARGO_NET_RETRY=5 CARGO_HTTP_TIMEOUT=120
mkdir -p "$TMPDIR" "$HOME" "$work/logs" "$work/build/app" "$CARGO_HOME" "$XDG_CACHE_HOME"
cd "$source_dir"
mode="${1:-check}"
shift || true
for flag in "$@"; do
  case "$flag" in
    --offline) export CARGO_NET_OFFLINE=true ;;
    -r|--release|--profile*|--target-dir*) echo "Only incremental Debug builds are supported here." >&2; exit 2 ;;
  esac
done
if [[ "$mode" == launch ]]; then
  export HOME="$user_home"
  unset ILOADER_DATA_DIR ILOADER_ISOLATED
  exec "$work/build/iloader-native.app/Contents/MacOS/iloader-native" "$@"
fi
# Only mirror app inputs. No build or editor state is written back to the checkout.
rsync -a --delete --exclude=.nsh --exclude=.cargo --exclude=target --exclude=.git --exclude=.DS_Store \
  --exclude=.iloader-work-dir --exclude='*.secret' --exclude=.env --exclude='.env.*' --exclude=signing --exclude=keys \
  --exclude=Cargo.lock --exclude=nsh.lock ./ "$work/build/app/"
for file in ext/iloader-native/Cargo.lock nsh.lock; do
  if [[ -f "$file" ]] && ! cmp -s "$file" "$work/build/app/$file"; then cp -p "$file" "$work/build/app/$file"; fi
done
cd "$work/build/app"
bash scripts/prepare-srp.sh
# Reuse the pinned component sources across runs, including in offline mode.
if [[ "$mode" != cargo ]]; then
  revision="$(/usr/bin/plutil -extract dependencies.shadcn-nsh.rev raw nsh.json)"
  components="$work/cache/shadcn-nsh-$revision"
  if [[ ! -f "$components/nsh.json" ]]; then
    archive="$work/tmp/shadcn.tar.gz"
    if [[ ! -f "$archive" ]] || [[ "$(gzip -dc "$archive" | git get-tar-commit-id || true)" != "$revision" ]]; then
      [[ "${CARGO_NET_OFFLINE:-}" != true ]] || { echo "Missing offline shadcn-nsh cache" >&2; exit 1; }
      curl -fsSL --retry 3 "https://codeload.github.com/aningdev/shadcn-nsh/tar.gz/$revision" -o "$archive"
      [[ "$(gzip -dc "$archive" | git get-tar-commit-id || true)" == "$revision" ]] || { echo "Unexpected shadcn-nsh revision" >&2; exit 1; }
    fi
    mkdir -p "$components"
    tar -xzf "$archive" -C "$components" --strip-components=1
  fi
  /usr/bin/plutil -replace dependencies.shadcn-nsh -json '{}' nsh.json
  /usr/bin/plutil -insert dependencies.shadcn-nsh.path -string "$components" nsh.json
  /usr/bin/plutil -convert json nsh.json
fi
if [[ "$mode" == run && " $* " != *" --headless "* ]]; then
  # An interactive launch shares the original app's saved accounts and preferences.
  export ILOADER_DATA_DIR="$user_home/Library/Application Support/me.nabdev.iloader"
  unset ILOADER_ISOLATED
fi
case "$mode" in
  gallery) exec python3 -B scripts/gallery.py "$@" ;;
  smoke) exec bash scripts/test-compat.sh "$@" ;;
  update-smoke) exec python3 -B scripts/test-update.py "$@" ;;
  app) exec bash scripts/debug-app.sh "$@" ;;
  cargo) cd ext/iloader-native; exec cargo "$@" ;;
  check|build|run|test|vendor) exec nsh "$mode" "$@" ;;
  *) echo 'usage: scripts/dev.sh check|build|app|launch|test|gallery|smoke|update-smoke|run|vendor|cargo [args...]' >&2; exit 2 ;;
esac
