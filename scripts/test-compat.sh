#!/bin/bash
# Launch the real AppKit entry and Rust services with an original-format store.
set -euo pipefail
[[ "${ILOADER_ISOLATED:-}" == 1 && -n "${ILOADER_LOG_DIR:-}" ]]
export ILOADER_DATA_DIR
ILOADER_DATA_DIR="$(mktemp -d "${TMPDIR%/}/legacy-store.XXXXXX")"
cd "$ILOADER_DATA_DIR"
printf '%s\n' '{"ids":["demo@example.test"],"other":true}' > data.json
printf '%s\n' '{"lang":"zh_cn","overrideKeyring":true,"anisetteServer3-1":"ani.iloader.app","other":42}' > preferences.json
shasum -a 256 data.json preferences.json > before.sha256
cd - >/dev/null
nsh test --target macos --headless "$@" App.tsx <<'STEPS'
await app.waitFor("demo@example.test");
await app.waitFor("未找到设备。");
await app.waitFor("使用自定义 Anisette 服务器");
await app.wait(4200);
await app.setColorScheme("light");
await app.wait(320);
await app.screenshot("../../logs/compat-light.png");
await app.setColorScheme("dark");
await app.wait(320);
await app.screenshot("../../logs/compat-dark.png");
await app.setViewport(800, 1200);
await app.press("下载缓存");
await app.waitFor("iloader 会复用已校验的安装包，每次安装时都会重新签名。");
await app.setViewport(800, 600);
await app.wait(500);
await app.screenshot("../../logs/compat-cache.png");
STEPS
cd "$ILOADER_DATA_DIR"
shasum -a 256 -c before.sha256
