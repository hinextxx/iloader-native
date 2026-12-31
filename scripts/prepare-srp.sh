#!/bin/bash
# isideload uses srp 0.7.0-rc.3. NSH also enables hybrid-array/subtle, so
# method resolution picks Array::ct_eq(&Array) instead of the slice method
# that srp calls in the original app. Make that existing coercion explicit.
# Keep the registry, lockfile, comparison implementation and inputs intact.
set -euo pipefail
cache="${XDG_CACHE_HOME:?}"
version=0.7.0-rc.3
crate="srp-$version"
fixed="$cache/$crate-slice"
if [[ ! -f "$fixed/.ready" ]]; then
  archives=("$CARGO_HOME"/registry/cache/index.crates.io-*/"$crate.crate")
  archive="${archives[0]}"
  if [[ ! -f "$archive" ]]; then
    archive="$cache/$crate.crate"
    [[ "${CARGO_NET_OFFLINE:-}" != true ]] || { echo "Missing offline srp cache" >&2; exit 1; }
    curl -fsSL --retry 3 "https://static.crates.io/crates/srp/$crate.crate" -o "$archive"
  fi
  printf '%s  %s\n' 4b5f622c2d21b826b3501f4c620ccc4696e4a09a6b51727fcb21036dec87c101 "$archive" | shasum -a 256 -c -
  mkdir -p "$fixed"
  tar -xzf "$archive" -C "$fixed" --strip-components=1
  sed -i '' -E 's/self\.(m[12])\.ct_eq\(reply\)/self.\1.as_slice().ct_eq(reply)/g' "$fixed/src/client.rs" "$fixed/src/server.rs"
  [[ $(grep -h -c 'as_slice().ct_eq(reply)' "$fixed/src/client.rs" "$fixed/src/server.rs" | paste -sd+ -) == "2+2" ]]
  touch "$fixed/.ready"
fi
mkdir -p .cargo
printf 'paths = ["%s"]\n' "$fixed" > .cargo/config.toml
