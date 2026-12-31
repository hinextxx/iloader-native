"""Create a compressed drag-install image on macOS, without launching Finder."""

from contextlib import contextmanager
from math import exp, hypot
import os
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zlib

from ds_store import DSStore
from mac_alias import Alias


VOLUME = "iloader-native"
APP = VOLUME + ".app"
BACKGROUND = ".background.png"
POSITIONS = {APP: (152, 152), "Applications": (488, 152)}
WIDTH, HEIGHT = 640, 360


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def background():
    """A soft green-to-blue wash with a rounded arrow between the two icons."""
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    pixels = bytearray()
    for y in range(HEIGHT):
        pixels.append(0)  # PNG scanline filter
        dy = abs(y - POSITIONS[APP][1])
        for x in range(WIDTH):
            green = exp(-((x - 72) ** 2 + (y - 40) ** 2) / 67000)
            blue = exp(-((x - 565) ** 2 + (y - 330) ** 2) / 72000)
            paper = (249 - 24*green - 23*blue, 251 - 9*blue, 250 - 13*green + 5*blue)
            # Distance to the closest point on the shaft or a diagonal.
            shaft = hypot(x - max(268, min(372, x)), dy)
            along = max(0, min(29, (372 - x + dy) / 2))
            tip = hypot(x - 372 + along, dy - along)
            ink = min(1, max(0, 5 - min(shaft, tip)))
            pixels.extend(round(c + (a - c)*ink) for c, a in zip(paper, (18, 139, 94)))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(pixels, 9)) + chunk(b"IEND", b""))


def write_layout(volume, png):
    artwork = volume / BACKGROUND
    artwork.write_bytes(png)
    # The image's own HFS catalog IDs stay valid after conversion. Discard
    # the temporary mount path that Alias.for_file would otherwise serialize.
    alias = Alias.for_file(str(artwork))
    alias.volume.posix_path = None
    alias.target.folder_name = VOLUME
    alias.target.posix_path = "/" + BACKGROUND
    with DSStore.open(str(volume / ".DS_Store"), "w+") as store:
        window = store["."]
        window["icvl"] = ("type", b"icnv")
        window["vSrn"] = ("long", 1)
        window["bwsp"] = {
            "WindowBounds": "{{180, 140}, {%d, %d}}" % (WIDTH, HEIGHT),
            "ShowToolbar": False, "ShowSidebar": False, "ContainerShowSidebar": False,
            "ShowStatusBar": False, "ShowPathbar": False, "ShowTabView": False,
            "PreviewPaneVisibility": False,
        }
        window["icvp"] = {
            "viewOptionsVersion": 1, "arrangeBy": "none", "iconSize": 112.0,
            "textSize": 13.0, "labelOnBottom": True, "showItemInfo": False,
            "showIconPreview": True, "gridSpacing": 120.0, "gridOffsetX": 0.0,
            "gridOffsetY": 0.0, "scrollPositionX": 0.0, "scrollPositionY": 0.0,
            "backgroundType": 2, "backgroundImageAlias": alias.to_bytes(),
        }
        for name, point in POSITIONS.items():
            store[name]["Iloc"] = point


def verify(volume, png):
    app = volume / APP
    require({p.name for p in volume.iterdir() if not p.name.startswith(".")} == set(POSITIONS),
            "Unexpected visible items in the installer")
    require(os.readlink(volume / "Applications") == "/Applications", "Unexpected Applications link")
    require((volume / BACKGROUND).read_bytes() == png, "Incorrect installer artwork")
    with DSStore.open(str(volume / ".DS_Store"), "r") as store:
        for name, point in POSITIONS.items():
            require(store[name]["Iloc"] == point, "Incorrect Finder icon position")
        alias = Alias.from_bytes(store["."]["icvp"]["backgroundImageAlias"])
        require(alias.volume.name == VOLUME and not alias.volume.posix_path
                and alias.target.folder_name == VOLUME and alias.target.posix_path == "/" + BACKGROUND
                and alias.target.cnid == (volume / BACKGROUND).stat().st_ino,
                "The installer background must reference the disk image only")
    paths = [app, volume / "Applications", volume / BACKGROUND, volume / ".DS_Store", *app.rglob("*")]
    require(not subprocess.check_output(["/usr/bin/xattr", "-s", *paths]).strip(),
            "Unexpected extended attributes in installer")
    binary = app / "Contents/MacOS/iloader-native"
    require(subprocess.check_output(["/usr/bin/lipo", "-archs", binary], text=True).strip()
            == os.uname().machine, "Unexpected installer architecture")
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
    subprocess.run([sys.executable, "-I", "-B", Path(__file__).with_name("check-privacy.py"), app], check=True)


def disk(*args):
    subprocess.run(["/usr/bin/hdiutil", *args], stdout=subprocess.DEVNULL, check=True)


@contextmanager
def mounted(image, *options):
    # macOS chooses a unique mount point, including when an older image is open.
    data = subprocess.check_output(["/usr/bin/hdiutil", "attach", image, "-plist",
                                    "-nobrowse", "-noautoopen", *options])
    entities = plistlib.loads(data)["system-entities"]
    device = entities[0]["dev-entry"]
    try:
        volume, = [Path(item["mount-point"]) for item in entities if "mount-point" in item]
        require(volume.is_mount(), "Expected a mounted disk image")
        yield volume
    finally:
        for attempt in range(4):
            try:
                disk("detach", device)
                break
            except subprocess.CalledProcessError:
                if attempt == 3:
                    raise
                time.sleep(1)


def populate(app, volume, png):
    # Recreate files from their data forks only. Do not preserve host ACLs,
    # xattrs, resource forks, Finder metadata or account information.
    dest = volume / APP
    dest.mkdir()
    for path in app.rglob("*"):
        require(not path.is_symlink(), "Unexpected link inside the app")
        target = dest / path.relative_to(app)
        if path.is_dir():
            target.mkdir(exist_ok=True)
        else:
            require(path.is_file(), "Unexpected special file inside the app")
            with path.open("rb") as src, target.open("xb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
            target.chmod(0o755 if path.stat().st_mode & 0o111 else 0o644)
    (volume / "Applications").symlink_to("/Applications")
    write_layout(volume, png)


def package(app, output):
    require(app.name == APP and app.is_dir() and not app.is_symlink(), "Expected iloader-native.app")
    require(output.suffix == ".dmg" and app.resolve() not in output.resolve().parents,
            "Choose a .dmg destination outside the app")
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
    size = sum(item.lstat().st_size for item in app.rglob("*")) // (1024 * 1024) + 48
    png = background()
    work = Path(tempfile.mkdtemp(prefix="iloader-dmg-", dir=os.environ.get("TMPDIR"))).resolve()
    image, final = work / "staging.dmg", work / "installer.dmg"
    try:
        disk("create", "-size", f"{size}m", "-fs", "HFS+", "-volname", VOLUME,
             "-uid", "99", "-gid", "99", "-nospotlight", image)
        with mounted(image) as volume:
            populate(app, volume, png)
        disk("convert", image, "-format", "UDZO", "-imagekey", "zlib-level=9", "-o", final)
        disk("verify", final)
        with mounted(final, "-readonly") as volume:
            verify(volume, png)
        output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as dest:
            staged = Path(dest.name)
            try:
                with final.open("rb") as src:
                    shutil.copyfileobj(src, dest, 1024 * 1024)
                dest.close()
                staged.chmod(0o644)
                staged.replace(output)
            finally:
                staged.unlink(missing_ok=True)
        print(f"Verified {output.name}")
    finally:
        shutil.rmtree(work)


if __name__ == "__main__":
    os.umask(0o022)
    package(Path(sys.argv[1]), Path(sys.argv[2]))
