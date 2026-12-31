"""Render the README gallery in the external source mirror using simulated services."""
from pathlib import Path
import json
import os
import subprocess
import sys

base = Path(os.environ["CARGO_TARGET_DIR"]).resolve().parent
assert Path.cwd().resolve() == base / "app" and os.environ["ILOADER_ISOLATED"] == "1"
source = Path("tests/visual/showcaseServices.ts")
original = source.read_text()
try:
    for folder, locale in [("en", "en"), ("es", "es"), ("de", "de"), ("fr", "fr"), ("zh", "zh_cn"), ("ja", "ja")]:
        out = Path(os.environ["ILOADER_LOG_DIR"]) / "gallery" / folder
        out.mkdir(parents=True, exist_ok=True)
        source.write_text(original.replace('const language = "zh_cn"', f'const language = "{locale}"'))
        tr = json.loads(Path("src/locales", locale + ".json").read_text())
        steps = []
        def call(method, *args):
            steps.append(f'await app.{method}({", ".join(json.dumps(arg) for arg in args)});')
        def frame(name, mode):
            call("setColorScheme", mode)
            call("wait", 400)
            call("screenshot", f"../../logs/gallery/{folder}/{name}-{mode}.png")
        call("setViewport", 860, 650)
        call("waitFor", "iPhone · USB · " + tr["device"]["selected"])
        call("wait", 4200)
        frame("home", "light")
        frame("home", "dark")
        for key, panel, mode in [("mod+p","pairing","light"), ("mod+shift+a","app_ids","dark")]:
            call("keyboard.press", key)
            call("waitFor", "role:dialog[" + tr[panel]["manage"] + "]")
            frame(panel,mode)
            call("keyboard.press","escape")
            call("wait", 400)
        call("setViewport",860,1280)
        call("press",tr["settings"]["download_cache"])
        call("waitFor","35.4 MB")
        call("setViewport",860,650)
        frame("cache","light")
        call("keyboard.press","escape")
        call("wait",400)
        call("press",tr["app"]["livecontainer_sidestore_stable"])
        call("waitFor","21.8 MB / 35.4 MB")
        frame("progress","dark")
        subprocess.run(["nsh","test","--target","macos","--headless",*sys.argv[1:],"tests/visual/Showcase.tsx"],
                       input="\n".join(steps), text=True,check=True)
finally:
    source.write_text(original)
