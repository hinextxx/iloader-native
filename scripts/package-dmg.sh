#!/bin/bash
# Keep the packaging dependencies out of the app and the system Python.
set -euo pipefail
if [[ $# -ne 2 ]]; then
  echo 'usage: bash scripts/package-dmg.sh iloader-native.app output.dmg' >&2
  exit 2
fi
scripts="$(cd "$(dirname "$0")" && pwd -P)"
exec "${ILOADER_DMG_PYTHON:-python3}" -I -B "$scripts/package-dmg.py" "$1" "$2"
