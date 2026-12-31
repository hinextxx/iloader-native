r"""Create a signed NSH desktop update in an empty directory, without publishing.

python3 -B scripts/release-manifest.py --app /work/arm64/iloader-native.app \
    --app /work/amd64/iloader-native.app \
    --out /work/v0.1.1 --key /private/update.secret --previous /work/v0.1.0

For the first release omit --previous. For CI supply NSH_UPDATE_SECRET instead
of --key. A previous directory must contain the signed manifest and a full
archive for each requested architecture. Use --archive-only --arch aarch64
or --archive-only --arch x86_64 on each build runner to create its .tar.gz.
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
import struct
import subprocess
import tarfile
import tempfile


REPOSITORY = "hinextxx/iloader-native"
ARCHITECTURES = {0x0100000C: "aarch64", 0x01000007: "x86_64"}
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
    return f"iloader-native-{version}-{platform}.tar.gz"


def release_url(version):
    return f"https://github.com/{REPOSITORY}/releases/download/v{version}"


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


def verify_bundle(archive, config):
    # Inspect the actual bytes to sign, whether supplied as an archive or
    # created from a .app. Do not extract or run files from a build artifact.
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
    require(info["CFBundleIdentifier"] == runtime["id"] == updater["id"] == config["id"],
            "Bundle ID does not match nsh.json")
    require(info["CFBundleShortVersionString"] == runtime["version"] == updater["version"] == config["version"],
            "Bundle version does not match nsh.json")
    require(updater.get("github") == REPOSITORY and not updater.get("url") and not updater.get("source")
            and updater.get("publicKey") == config["updater"]["publicKey"],
            "Bundle updater source or public key does not match nsh.json")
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


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--entry", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--app", type=Path, required=True, action="append",
                        help="Debug .app or existing .tar.gz, once per architecture")
    parser.add_argument("--arch", choices=ARCHITECTURES.values(), help="Require this architecture for one input")
    parser.add_argument("--out", type=Path, required=True, help="New or empty release directory")
    parser.add_argument("--archive-only", action="store_true", help="Only archive the .app, without a key")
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
            staged = work / "input.tar.gz"
            if app.is_dir() and app.name == "iloader-native.app":
                archive_bundle(app, staged)
            else:
                require(not args.archive_only and app.is_file() and app.name.endswith(".tar.gz"),
                        "Expected iloader-native.app or a release archive")
                shutil.copyfile(app, staged)
            platform = verify_bundle(staged, config)
            require(not args.arch or platform == f"macos-{args.arch}", "Executable does not match --arch")
            require(platform not in archives, f"Duplicate architecture: {platform}")
            archive = dist / archive_name(version, platform)
            require(app.is_dir() or app.name == archive.name, f"Expected archive name {archive.name}")
            staged.rename(archive)
            archives[platform] = archive
        if args.archive_only:
            dist.replace(out)
            for archive in archives.values():
                print(f"Archived {archive.name}")
            return

        command = ["nsh", "update-manifest", "--entry", entry, "--out", dist,
                   "--base-url", release_url(version)]
        notes = args.notes or entry / "RELEASE_NOTES.md"
        if args.notes or notes.exists():
            require(notes.is_file() and not notes.is_symlink() and notes.suffix != ".secret",
                    "Release notes must be a regular text file")
            require(not args.key or not notes.samefile(args.key), "Release notes must not be the signing key")
            command.extend(["--notes", notes.resolve()])
        previous = None
        if args.previous:
            previous, old_assets = verify_manifest(args.previous, config, work)
            require(version_tuple(previous) < current, "The previous release must be older")
            for platform in archives:
                require(platform in old_assets, f"Missing previous {platform} archive")
                old = work / archive_name(previous, platform)
                shutil.copyfile(args.previous / old.name, old)
                verify_asset(old, old_assets[platform], previous)
                require(verify_bundle(old, {**config, "version": previous}) == platform,
                        f"Previous archive does not match {platform}")
                command.extend(["--previous", old])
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
        files = {"latest.json", "latest.json.sig"}
        for platform, archive in archives.items():
            asset = assets[platform]
            verify_asset(archive, asset, version)
            files.add(archive.name)
            patches = asset.get("deltas", [])
            require(len(patches) == int(previous is not None), f"Unexpected patch count for {platform}")
            for patch in patches:
                filename = patch["url"].rsplit("/", 1)[-1]
                require(patch["from"] == previous and filename not in files
                        and filename == f"iloader-native-{version}-{platform}.from-{previous}.patch"
                        and all(re.fullmatch(r"[0-9a-f]{64}", patch[key]) for key in ("base", "result")),
                        f"Wrong source version, patch name or digest for {platform}")
                verify_asset(dist / filename, patch, version)
                files.add(filename)
        require({p.name for p in dist.iterdir()} == files, "Unexpected files in the release directory")
        dist.replace(out)
        print(f"Verified v{version}")


if __name__ == "__main__":
    os.umask(0o077)
    main()
