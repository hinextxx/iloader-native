r"""Create a signed NSH desktop update in an empty directory, without publishing.

python3 -B scripts/release-manifest.py --app /work/arm64/iloader-native.app \
    --app /work/amd64/iloader-native.app \
    --app /work/windows/iloader-native \
    --out /work/v0.1.1 --key /private/update.secret --previous /work/v0.1.0

For the first release omit --previous. For CI supply NSH_UPDATE_SECRET instead
of --key. A previous directory must contain the signed manifest and a full
archive for each requested platform, except when adding Windows to a macOS
release. Use --archive-only --arch aarch64 or --arch x86_64 on build runners.
The Windows input directory contains iloader-native.exe beside nsh/.
"""
import argparse
import base64
import gzip
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tarfile
import tempfile
import zipfile


REPOSITORY = "hinextxx/iloader-native"
ARCHITECTURES = {0x0100000C: "aarch64", 0x01000007: "x86_64"}
WINDOWS = "windows-x86_64"
WIN_ROOT = "iloader-native"
WIN_EXE = f"{WIN_ROOT}/iloader-native.exe"
NOTES_LANGUAGES = ("es", "de", "fr", "zh-CN", "ja")
OPENSSL = next((path for path in (Path("/opt/homebrew/opt/openssl@3/bin/openssl"),
                                  Path("/usr/local/opt/openssl@3/bin/openssl"))
                if path.is_file()), "openssl")


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def version_tuple(version):
    require(re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version),
            "Expected a stable X.Y.Z version")
    return tuple(map(int, version.split(".")))


def archive_name(version, platform):
    extension = "zip" if platform == WINDOWS else "tar.gz"
    return f"iloader-native-{version}-{platform}.{extension}"


def release_url(version):
    return f"https://github.com/{REPOSITORY}/releases/download/v{version}"


def release_notes(entry, override, key):
    # An explicit --notes is self-contained. Never combine a custom build's
    # text with translations belonging to another release.
    if override:
        paths = {"": override}
    else:
        paths = {"": entry / "RELEASE_NOTES.md"}
        paths.update({tag: entry / f"RELEASE_NOTES.{tag}.md" for tag in NOTES_LANGUAGES})
        paths = {tag: p for tag, p in paths.items() if p.exists() or p.is_symlink()}
        require(not paths or "" in paths, "Missing default release notes")
    for path in paths.values():
        require(path.is_file() and not path.is_symlink() and path.suffix != ".secret",
                "Release notes must be a regular text file")
        require(not key or not path.samefile(key), "Release notes must not be the signing key")
        require(path.read_text(encoding="utf-8").strip(), "Empty release notes")
    return paths


def verify_notes(dist, paths, version):
    manifest = json.loads((dist / "latest.json").read_bytes())
    localized = manifest.get("localizedNotes", {})
    require(localized.keys() == paths.keys() - {""}, "Unexpected languages in signed update")
    files = set()
    for tag, path in paths.items():
        content = path.read_text(encoding="utf-8").strip()
        if not tag:
            require(manifest["notes"].strip() == content, "Wrong default release notes")
            continue
        name = f"notes.{tag}.md"
        asset = localized[tag]
        require(asset["url"] in (name, f"{release_url(version)}/{name}"), "Unexpected notes URL")
        output = dist / name
        require(output.is_file() and not output.is_symlink()
                and output.read_text(encoding="utf-8").strip() == content
                and hashlib.sha256(output.read_bytes()).hexdigest() == asset["sha256"],
                f"Wrong content or digest for {name}")
        files.add(name)
    return files


def verify_manifest(folder, config, work):
    # nsh-updater 0.12.0 signs the raw JSON bytes after a domain separator.
    # Wrap the public key in an Ed25519 SubjectPublicKeyInfo for OpenSSL 3.
    public = base64.b64decode(config["updater"]["publicKey"].strip(), validate=True)
    manifest = (folder / "latest.json").read_bytes()
    signature = base64.b64decode((folder / "latest.json.sig").read_bytes().strip(), validate=True)
    require(len(public) == 32 and len(signature) == 64, "Malformed update key or signature")
    key, message, sig = work / "public.der", work / "message", work / "signature"
    key.write_bytes(bytes.fromhex("302a300506032b6570032100") + public)
    message.write_bytes(b"nsh-updater-manifest\0" + manifest)
    sig.write_bytes(signature)
    result = subprocess.run([
        OPENSSL, "pkeyutl", "-verify", "-rawin",
        "-pubin", "-keyform", "DER", "-inkey", key, "-in", message, "-sigfile", sig,
    ], stdout=subprocess.DEVNULL)
    require(result.returncode == 0, "Invalid NSH manifest signature. Check updater.publicKey and OpenSSL 3.")
    data = json.loads(manifest)
    require(data["id"] == config["id"] and not data.get("channel"), "Wrong app ID or update channel")
    return data["version"], data["platforms"]


def verify_asset(path, asset, version):
    require(asset["url"] == f"{release_url(version)}/{path.name}", "Expected a tag-pinned asset URL")
    require(path.is_file() and not path.is_symlink() and path.stat().st_size == asset["size"],
            f"Missing or incomplete asset: {path.name}")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    require(digest.hexdigest() == asset["sha256"], f"Wrong SHA-256 for {path.name}")


def verify_resources(runtime, updater, config):
    require(runtime.get("id") == updater.get("id") == config["id"], "Bundle ID does not match nsh.json")
    require(runtime.get("version") == updater.get("version") == config["version"],
            "Bundle version does not match nsh.json")
    require(updater.get("github") == REPOSITORY and not updater.get("url") and not updater.get("source")
            and updater.get("publicKey") == config["updater"]["publicKey"],
            "Bundle updater source or public key does not match nsh.json")


def verify_pe(stream, size):
    # IMAGE_DOS_HEADER.e_lfanew locates the PE signature and COFF header.
    dos = stream.read(64)
    require(len(dos) == 64 and dos[:2] == b"MZ", "Expected an x86_64 PE executable")
    offset, = struct.unpack_from("<I", dos, 60)
    require(64 <= offset <= min(size - 26, 1024 * 1024), "Invalid PE header offset")
    stream.seek(offset)
    signature, machine, sections, optional, flags, magic = struct.unpack("<4sHH12xHHH", stream.read(26))
    require(signature == b"PE\0\0" and machine == 0x8664 and magic == 0x20B
            and flags & 0x0002 and not flags & 0x2000 and optional >= 112
            and 0 < sections <= 96 and offset + 24 + optional + 40 * sections <= size,
            "Expected an x86_64 PE32+ executable, not a DLL")


def verify_windows(archive, config):
    # NSH installs the single top-level directory. Check the paths as Windows
    # sees them even when signing on a case-sensitive Unix file system.
    resources = f"{WIN_ROOT}/nsh"
    runtime_path, updater_path = f"{resources}/app.json", f"{resources}/assets/nsh-updater.json"
    required = {WIN_EXE, runtime_path, updater_path, f"{resources}/bundle.nshc"}
    seen = set()
    with archive.open("rb") as stream:
        require(stream.read(4) == b"PK\x03\x04", "Expected a portable Windows ZIP")
    with zipfile.ZipFile(archive) as bundle:
        require(not bundle.comment, "Unexpected ZIP comment")
        for entry in bundle.infolist():
            name = entry.orig_filename
            parts = name.split("/")
            require(name == entry.filename and 2 <= len(parts) <= 64 and parts[0] == WIN_ROOT
                    and all(part and not part.endswith((" ", "."))
                            and not re.match(r"^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)", part, re.I)
                            for part in parts)
                    and not re.search(r'[\\:<>"|?*\x00-\x1f]', name)
                    and not name.lower().endswith((".secret", ".pdb"))
                    and name.casefold() not in seen, "Unsafe or duplicate Windows ZIP path")
            seen.add(name.casefold())
            require(not entry.extra and not entry.comment and not entry.flag_bits & 1
                    and stat.S_ISREG(entry.external_attr >> 16)
                    and entry.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                    "Unexpected metadata, encryption or link in Windows ZIP")
            if name in required:
                require(entry.file_size > 0, "Empty Windows executable or resource")
                required.remove(name)
            if name in (runtime_path, updater_path):
                require(entry.file_size <= 1024 * 1024, "Oversized Windows metadata")
            if name == WIN_EXE:
                with bundle.open(entry) as stream:
                    verify_pe(stream, entry.file_size)
        require(not any(str(parent) in seen for name in seen for parent in PurePosixPath(name).parents),
                "A file shadows a directory in the Windows ZIP")
        require(not required, "Missing Windows executable, app.json, bundle.nshc or nsh-updater.json")
        runtime, updater = json.loads(bundle.read(runtime_path)), json.loads(bundle.read(updater_path))
        verify_resources(runtime, updater, config)
        require(runtime.get("name") == updater.get("name") == config["name"],
                "Windows app name does not match nsh.json")
        build = runtime.get("build")
        require(type(build) is int and build == updater.get("build")
                and build == config.get("build", build), "Mismatched Windows build number")
        require(not {"dataDir", "logDir", "packages", "extensions"} & runtime.keys()
                and set(updater) == {"id", "name", "version", "build", "github", "publicKey"},
                "Unexpected Windows runtime or updater settings")
    # Scan the same bytes on the Windows builder and the signing host. This
    # also reads every member to completion, checking compressed data and CRCs.
    scanner = Path(__file__).with_name("check-privacy.py")
    result = subprocess.run([sys.executable, "-I", "-B", scanner, archive])
    require(result.returncode == 0, "Windows ZIP privacy check failed")
    return WINDOWS


def verify_bundle(archive, config):
    # Inspect the actual bytes to sign, whether supplied as an archive or
    # created from a .app. Do not extract or run files from a build artifact.
    if archive.suffix == ".zip":
        return verify_windows(archive, config)
    contents = PurePosixPath("iloader-native.app/Contents")
    executable = contents / "MacOS/iloader-native"
    arch = None
    resources = contents / "Resources/nsh"
    info_path = contents / "Info.plist"
    runtime_path = resources / "app.json"
    updater_path = resources / "assets/nsh-updater.json"
    required = {info_path, runtime_path, updater_path}
    metadata = {}
    with tarfile.open(archive, "r|gz") as bundle:
        seen = set()
        for member in bundle:
            path = PurePosixPath(member.name)
            require(path.parts and path.parts[0] == "iloader-native.app" and ".." not in path.parts
                    and path not in seen and (member.isdir() or member.isfile()) and path.suffix != ".secret",
                    "Unexpected path, link or duplicate in app archive")
            require(not (member.uname or member.gname or member.uid or member.gid),
                    "Archive contains an owner. Repack the app with --archive-only.")
            seen.add(path)
            if path == executable:
                require(member.isfile() and member.mode & 0o111 and member.size >= 32,
                        "Missing executable permissions or truncated Mach-O")
                magic, cpu, _, kind = struct.unpack("<4I", bundle.extractfile(member).read(16))
                # MH_MAGIC_64 and MH_EXECUTE. Reject fat files and libraries.
                arch = ARCHITECTURES.get(cpu)
                require(magic == 0xFEEDFACF and kind == 2 and arch,
                        "Expected a thin aarch64 or x86_64 Mach-O executable")
            if path in required:
                require(member.isfile() and member.size <= 1024 * 1024, f"Invalid metadata: {path}")
                metadata[path] = bundle.extractfile(member).read()
    require(required == metadata.keys(), "Missing Info.plist, app.json or nsh-updater.json")
    info = plistlib.loads(metadata[info_path])
    runtime = json.loads(metadata[runtime_path])
    updater = json.loads(metadata[updater_path])
    require(arch and info.get("CFBundleExecutable") == executable.name, "Missing or wrong app executable")
    verify_resources(runtime, updater, config)
    require(info["CFBundleIdentifier"] == config["id"], "Bundle ID does not match nsh.json")
    require(info["CFBundleShortVersionString"] == config["version"],
            "Bundle version does not match nsh.json")
    return f"macos-{arch}"


def archive_entry(entry):
    # Never embed the build machine's account, group or modification times.
    entry.uid = entry.gid = entry.mtime = 0
    entry.uname = entry.gname = ""
    return entry


def archive_bundle(app, archive):
    with archive.open("xb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w", format=tarfile.GNU_FORMAT) as bundle:
                bundle.add(app, arcname="iloader-native.app", filter=archive_entry)


def windows_files(parent):
    for path in sorted(parent.iterdir(), key=lambda p: p.name):
        info = path.lstat()
        require(not getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
                and (stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode)),
                "Unexpected link, junction or special file in Windows app")
        if stat.S_ISDIR(info.st_mode):
            yield from windows_files(path)
        else:
            yield path


def archive_windows(app, archive):
    # ZipInfo defaults to a fixed 1980 epoch. Supply portable permissions
    # explicitly, without copying NTFS timestamps, local paths or ACLs.
    with zipfile.ZipFile(archive, "x") as bundle:
        for path in windows_files(app):
            name = f"{WIN_ROOT}/{path.relative_to(app).as_posix()}"
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (0o100755 if name == WIN_EXE else 0o100644) << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            with path.open("rb") as src, bundle.open(entry, "w") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)


def publish(dist, out):
    # Windows cannot replace an existing directory, even when it is empty.
    if os.name == "nt" and out.is_dir():
        out.rmdir()
    dist.replace(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--entry", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--app", type=Path, required=True, action="append",
                        help="macOS .app, Windows app directory or existing .tar.gz/.zip, once per platform")
    parser.add_argument("--arch", choices=ARCHITECTURES.values(), help="Require this architecture for one input")
    parser.add_argument("--out", type=Path, required=True, help="New or empty release directory")
    parser.add_argument("--archive-only", action="store_true", help="Only archive app directories, without a key")
    parser.add_argument("--key", type=Path, help="Path to an NSH .secret file")
    parser.add_argument("--previous", type=Path, help="Directory of the previous signed release")
    parser.add_argument("--tag", help="Require this Git tag to match nsh.json")
    parser.add_argument("--notes", type=Path, help="Release notes (default: RELEASE_NOTES.md beside nsh.json)")
    args = parser.parse_args()
    require(not args.arch or len(args.app) == 1, "--arch requires exactly one --app")
    secret = os.environ.pop("NSH_UPDATE_SECRET", "").strip()
    if args.archive_only:
        require(not (args.key or secret or args.previous or args.notes),
                "--archive-only does not accept a key, previous release or notes")
    else:
        require(bool(args.key) != bool(secret), "Supply exactly one of --key or NSH_UPDATE_SECRET")
    entry = args.entry.resolve()
    config = json.loads((entry / "nsh.json").read_bytes())
    version = config["version"]
    current = version_tuple(version)
    require(args.tag is None or args.tag == f"v{version}", "Git tag does not match nsh.json")
    require(config["name"] == "iloader-native" and config["updater"]["github"] == REPOSITORY,
            "Unexpected app name or update repository")
    apps = [app.resolve(strict=True) for app in args.app]
    out = args.out.resolve()
    require(not out.exists() or (out.is_dir() and not any(out.iterdir())), "--out must be empty")
    for app in apps:
        require(app not in out.parents and out != app, "Keep release files outside the app")
        if args.key:
            require(app not in args.key.resolve().parents, "Keep the signing key outside the app")
    out.parent.mkdir(parents=True, exist_ok=True)
    # Publish only the finished directory. In particular the key, staging
    # files and previous version can never be part of the release glob.
    with tempfile.TemporaryDirectory(dir=out.parent) as temp:
        work = Path(temp)
        dist = work / "dist"
        dist.mkdir()
        archives = {}
        for app in apps:
            if app.is_dir() and app.name == "iloader-native.app":
                staged = work / "input.tar.gz"
                archive_bundle(app, staged)
            elif app.is_dir() and (app / "iloader-native.exe").is_file():
                staged = work / "input.zip"
                archive_windows(app, staged)
            else:
                require(not args.archive_only and app.is_file() and app.name.endswith((".tar.gz", ".zip")),
                        "Expected iloader-native.app, a Windows app directory or a release archive")
                staged = work / ("input.zip" if app.suffix == ".zip" else "input.tar.gz")
                shutil.copyfile(app, staged)
            platform = verify_bundle(staged, config)
            require(not args.arch or platform.endswith(f"-{args.arch}"), "Executable does not match --arch")
            require(platform not in archives, f"Duplicate platform: {platform}")
            archive = dist / archive_name(version, platform)
            require(app.is_dir() or app.name == archive.name, f"Expected archive name {archive.name}")
            staged.rename(archive)
            archives[platform] = archive
        if args.archive_only:
            publish(dist, out)
            for archive in archives.values():
                print(f"Archived {archive.name}")
            return

        command = ["nsh", "update-manifest", "--entry", entry, "--out", dist,
                   "--base-url", release_url(version)]
        notes = release_notes(entry, args.notes, args.key)
        for tag, path in notes.items():
            command.extend(["--notes", f"{tag}={path.resolve()}" if tag else path.resolve()])
        previous = None
        patch_platforms = set()
        if args.previous:
            previous, old_assets = verify_manifest(args.previous, config, work)
            require(version_tuple(previous) < current, "The previous release must be older")
            for platform in archives:
                # A first Windows release has no patch base. Once advertised
                # in the signed manifest its archive is mandatory as on macOS.
                if platform == WINDOWS and platform not in old_assets:
                    continue
                require(platform in old_assets, f"Missing previous {platform} archive")
                old = work / archive_name(previous, platform)
                source = args.previous / old.name
                require(source.is_file() and not source.is_symlink(), f"Missing previous {platform} archive")
                shutil.copyfile(source, old)
                verify_asset(old, old_assets[platform], previous)
                previous_config = {**config, "version": previous}
                previous_config.pop("build", None)
                require(verify_bundle(old, previous_config) == platform,
                        f"Previous archive does not match {platform}")
                command.extend(["--previous", old])
                patch_platforms.add(platform)
        key = args.key
        if secret:
            key = work / "update.secret"
            with key.open("x", encoding="ascii") as stream:
                stream.write(secret)
        try:
            subprocess.run([*command, "--key", key, *archives.values()], check=True,
                           env={**os.environ, "TMPDIR": temp})
        finally:
            if secret:
                key.unlink(missing_ok=True)

        signed, assets = verify_manifest(dist, config, work)
        require(signed == version, "Unexpected signed version")
        require(assets.keys() == archives.keys(), "Unexpected signed platforms")
        files = {"latest.json", "latest.json.sig"} | verify_notes(dist, notes, version)
        for platform, archive in archives.items():
            asset = assets[platform]
            verify_asset(archive, asset, version)
            files.add(archive.name)
            patches = asset.get("deltas", [])
            require(len(patches) == int(platform in patch_platforms), f"Unexpected patch count for {platform}")
            for patch in patches:
                filename = patch["url"].rsplit("/", 1)[-1]
                require(patch["from"] == previous and filename not in files
                        and filename == f"iloader-native-{version}-{platform}.from-{previous}.patch"
                        and all(re.fullmatch(r"[0-9a-f]{64}", patch[key]) for key in ("base", "result")),
                        f"Wrong source version, patch name or digest for {platform}")
                verify_asset(dist / filename, patch, version)
                files.add(filename)
        require({p.name for p in dist.iterdir()} == files, "Unexpected files in the release directory")
        publish(dist, out)
        print(f"Verified v{version}")


if __name__ == "__main__":
    os.umask(0o077)
    main()
