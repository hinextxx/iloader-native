#!/usr/bin/env python3
"""Read-only pre-publication checks. Run from the repository root with Python 3."""
import argparse
import io
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import zipfile


AUTHOR = "hinextxx"
EMAIL = "208592861+hinextxx@users.noreply.github.com"
LOCAL = ".iloader-work-dir"
SKIP = {".git", ".nsh", "node_modules", "target", "__pycache__"}
ARCHIVES = (".zip", ".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tbz2", ".tar.xz", ".txz")
INSTALLER = re.compile(r"iloader-native-\d+\.\d+\.\d+-windows-x64\.(exe|msi)")
LIMIT = 512 * 1024 * 1024
CHUNK = 1024 * 1024
OVERLAP = 2048

PRIVATE_NAME = re.compile(
    r"^(?:\.env(?:\.(?!example$|sample$|template$).+)?|\.netrc|\.npmrc|\.DS_Store|"
    r"id_(?:rsa|dsa|ecdsa|ed25519)|data\.json|preferences\.json|"
    r"(?:rppairing[\d.]*_file_|host_label_).+|ani_state_\d+|"
    r".+\.(?:secret|pem|p8|p12|pfx|key|keystore|keychain(?:-db)?|"
    r"mobileprovision|mobiledevicepairing|log))$", re.I
)
MACHINE_PATH = re.compile(
    rb"(?:/(?:Users|Volumes)/|(?<![\w./-])/home/|/private/var/folders/|[a-z]:[\\/]+Users[\\/]+)"
    rb"(?![<$%*~{\[]|\.\.|(?:username|your[-_]?(?:user|name|volume)|user|volume)(?:[\\/\s]|$))"
    rb"[\w.\x80-\xff-]+", re.I
)
MAIL = re.compile(
    rb"(?<![\w.+-])[\w.+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,7}\.[a-z]{2,63}(?![\w-])", re.I
)
EXAMPLE_DOMAIN = re.compile(rb"(?:example\.(?:org|net|com)|(?:[\w-]+\.)+(?:test|invalid|example))$")
COPYRIGHT = re.compile(rb"^\s*(?://|/\*|[#*])?\s*(?:copyright\b|SPDX-FileCopyrightText:)", re.I)
CREDIT = re.compile(rb"(?:for (?:ARM|aarch64|x86)|CRYPTOGAMS)[^\x00\n]{0,96} by [^\x00<>\n]{0,64}<$", re.I)
KEY = re.compile(
    rb"-----BEGIN (?:[A-Z0-9 ]{0,32}PRIVATE KEY(?: BLOCK)?|PGP PRIVATE KEY BLOCK)-----"
    rb"|PuTTY-User-Key-File-[23]:"
    rb"|\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[\w]{50,}|(?:AKIA|ASIA)[A-Z0-9]{16}"
    rb"|AIza[\w-]{35}|sk-(?:proj-|svcacct-)?[\w-]{24,}|[rs]k_live_[\w]{16,}"
    rb"|xox[baprs]-[\w-]{12,}|eyJ[\w-]{10,}\.[\w-]{8,}\.[\w-]{8,})"
)
CREDENTIAL = re.compile(
    rb"(?i)\b(?:bearer\s+[a-z0-9._~+/-]{12,}|https?://[^\s/@:]{1,128}:[^\s/@]{1,512}@"
    rb"|hooks\.slack\.com/services/[a-z0-9/_-]{16,})"
    rb"|(?:\b|_)(?:pass(?:word|wd)|secret(?:_access_key)?|api[_-]?key|access[_-]?token|"
    rb"private[_-]?key|client[_-]?secret|auth[_-]?token|token|x-amz-signature)"
    rb"""["']?\s*[:=]\s*(?:["'](?!label:|example|placeholder|changeme|dummy)[\w!@#%+./=-]{8,}["']"""
    rb"|[a-z0-9._+/-]{16,}(?=[\s&;#]|$))"
)
WIDE = re.compile(rb"\x00(?:[\x20-\x7e]\x00){4,}[\x20-\x7e]")
MAIL_HINT = re.compile(rb"@[a-z0-9-]{1,63}\.[a-z0-9-]{2}")
BINARY_HINTS = (
    b"/users/", b"/home/", b"/volumes/", b"\\users\\", b"/private/var/folders/",
    b"-----begin ", b"putty-user-key-file-", b"ghp_", b"gho_", b"ghu_", b"ghs_", b"ghr_",
    b"github_pat_", b"akia", b"asia", b"aiza", b"sk-", b"_live_", b"xox", b"eyj",
    b"bearer", b"://", b"hooks.slack.com", b"passw", b"secret", b"token",
    b"apikey", b"api_key", b"api-key", b"privatekey", b"private_key", b"private-key",
    b"x-amz-signature",
)
RULES = (("machine path", MACHINE_PATH), ("private key or token", KEY),
         ("embedded credential", CREDENTIAL), ("email", MAIL))
GIT_ID = re.compile(rb"(author|committer|tagger) (.+) \d+ [+-]\d{4}")
TRAILER = re.compile(rb"(?im)^(?:co-authored|signed-off|reviewed|tested|acked)-by:\s*(.+?)\s*$")


def findings(data, email):
    """Return byte offsets and categories only. Never return the matched data."""
    for label, rule in RULES:
        for hit in rule.finditer(data):
            if rule is MAIL:
                address = hit.group().lower()
                if address == email.lower() or EXAMPLE_DOMAIN.fullmatch(address.split(b"@")[1]):
                    continue
                line = data.rfind(b"\n", 0, hit.start()) + 1
                if COPYRIGHT.match(data[line:hit.start()]):
                    continue
                if data[hit.end():hit.end() + 1] == b">" and CREDIT.search(data[max(0, hit.start()-180):hit.start()]):
                    continue
            yield hit.start(), label


def binary_findings(data, email):
    # Narrow expensive regular expressions to candidate regions in large Mach-O files.
    lowered = data.lower()
    offsets = [m.start() for m in MAIL_HINT.finditer(lowered)]
    for hint in BINARY_HINTS:
        pos = lowered.find(hint)
        while pos >= 0:
            offsets.append(pos)
            pos = lowered.find(hint, pos + len(hint))
    end = 0
    for pos in sorted(offsets):
        if pos < end - 512:
            continue
        start, end = max(0, pos - 320), pos + 1024
        for offset, label in findings(data[start:end], email):
            yield start + offset, label
    # UTF-16 strings occur in binary plists as well as native executable resources.
    for run in WIDE.finditer(data):
        start = run.start() - 1 if run.start() else 1
        for offset, label in findings(data[start:run.end():2], email):
            yield start + 2 * offset, label


def compressed_fragment(data, offset):
    # A few random bytes in a compressed CAB or Inno payload can match
    # an email pattern. Limit this exception to very short fragments in dense binary
    # data. Keep detecting terminated strings, UTF-16, and all addresses
    # in the unpacked app, whose contents are compared after installation.
    hit = MAIL.match(data, offset)
    if not hit or len(hit[0]) > 10 or not offset or hit.end() == len(data):
        return False
    left, right = data[offset - 1], data[hit.end()]
    if left in b"\0 \r\n\t<" or right in b"\0 \r\n\t>":
        return False
    if 32 <= left <= 126 and 32 <= right <= 126:
        return False
    sample = data[max(0, offset - 4096):offset + 4096]
    return (len(sample) >= 4096 and len(set(sample)) == 256
            and sum(32 <= byte <= 126 for byte in sample) < 0.42 * len(sample))


class Audit:
    def __init__(self, name=AUTHOR, email=EMAIL, output=print):
        self.email = email.encode()
        self.identity = f"{name} <{email}>".encode()
        self.output = output
        self.errors = set()
        self.incomplete = False
        self.files = self.commits = 0

    def issue(self, where, line, label, incomplete=False):
        # File names, exception messages and Git diagnostics can themselves contain secrets.
        self.incomplete |= incomplete
        if (len(where) > 256 or not re.fullmatch(r"[\w./ :+()<>{}-]+", where)
                or any(PRIVATE_NAME.fullmatch(part) for part in where.split("/"))
                or any(findings(os.fsencode(where), self.email))):
            where = "<redacted path>"
        key = (where, line, label)
        if key not in self.errors:
            self.errors.add(key)
            self.output(f"{where}:{line}: {label}")

    def text(self, data, where, first_line=1, stop=None):
        binary = b"\x00" in data
        check = binary_findings if binary else findings
        for offset, label in check(data, self.email):
            if stop is None or offset < stop:
                if (binary and label == "email" and INSTALLER.fullmatch(where)
                        and compressed_fragment(data, offset)):
                    continue
                self.issue(where, 1 if binary else first_line + data.count(b"\n", 0, offset), label)

    def name(self, where, path):
        self.text(os.fsencode(path), where)
        base = path.replace("\\", "/").rstrip("/").rsplit("/", 1)[-1]
        if base == LOCAL or PRIVATE_NAME.fullmatch(base):
            self.issue(where, 1, "local configuration, data or signing material")
            return False
        return True

    def stream(self, stream, where, depth=0):
        self.files += 1
        block = stream.read(CHUNK)
        if (where == "<archive>" or where.lower().endswith(ARCHIVES)
                or block.startswith((b"PK\x03\x04", b"PK\x05\x06", b"\x1f\x8b", b"BZh", b"\xfd7zXZ"))
                or block[257:262] == b"ustar"):
            if depth >= 3:
                self.issue(where, 1, "archive nesting limit", True)
                return
            raw = block + stream.read(LIMIT + 1 - len(block))
            if len(raw) > LIMIT:
                self.issue(where, 1, "archive size limit", True)
                return
            self.archive(io.BytesIO(raw), where, depth + 1)
            return
        line = 1
        while block:
            following = stream.read(CHUNK)
            stop = max(0, len(block) - OVERLAP) if following else len(block)
            self.text(block, where, line, stop)
            line += block.count(b"\n", 0, stop)
            block = block[stop:] + following

    def archive(self, stream, where, depth):
        # Never extract or follow links, even for a path that looks local.
        total = 0
        if zipfile.is_zipfile(stream):
            with zipfile.ZipFile(stream) as archive:
                self.text(archive.comment, where)
                for member in archive.infolist():
                    target = f"{where}/{member.filename}"
                    self.text(member.comment, target)
                    self.text(member.extra, target)
                    total += member.file_size
                    if total > 4 * LIMIT:
                        self.issue(where, 1, "archive expansion limit", True)
                        return
                    if self.name(target, member.filename) and not member.is_dir():
                        with archive.open(member) as contents:
                            self.stream(contents, target, depth)
        else:
            stream.seek(0)
            with tarfile.open(fileobj=stream, mode="r:*") as archive:
                for member in archive:
                    target = f"{where}/{member.name}"
                    if member.uid or member.gid or member.uname or member.gname:
                        self.issue(where, 1, "archive owner metadata")
                    for field, value in member.pax_headers.items():
                        self.text(os.fsencode(field + "=" + value), target)
                    total += member.size
                    if total > 4 * LIMIT:
                        self.issue(where, 1, "archive expansion limit", True)
                        return
                    if not self.name(target, member.name):
                        continue
                    if member.issym() or member.islnk():
                        self.text(os.fsencode(member.linkname), target)
                    elif member.isfile():
                        with archive.extractfile(member) as contents:
                            self.stream(contents, target, depth)

    def path(self, path, where, source=False):
        try:
            if not self.name(where, where):
                return
            if path.is_symlink():
                self.text(os.fsencode(os.readlink(path)), where)
            elif path.is_dir():
                for child in sorted(path.iterdir()):
                    if source and (child.name in SKIP or (where == "." and child.name == LOCAL)):
                        continue
                    self.path(child, str(Path(where) / child.name), source and child.suffix != ".app")
            elif path.is_file():
                with path.open("rb") as contents:
                    self.stream(contents, where)
            else:
                self.issue(where, 1, "missing or unsupported file", True)
        except (OSError, EOFError, ValueError, RuntimeError, zipfile.BadZipFile, tarfile.TarError):
            self.issue(where, 1, "unreadable file or archive", True)

    def artifact(self, path):
        root = Path.cwd()
        resolved = path.resolve()
        inside = resolved == root or root in resolved.parents
        bundle = path.suffix == ".app" and path.is_dir()
        archive = path.name.lower().endswith(ARCHIVES) and path.is_file()
        # Only scan our specifically named installer wrappers outside the tree.
        # The embedded payload is verified separately before and after installation.
        installer = INSTALLER.fullmatch(path.name) and path.is_file()
        if not inside and not (archive or bundle or installer):
            self.issue("<input>", 1, "outside repository", True)
        elif path.is_symlink() or path.name.lower().endswith((".dmg", ".pkg", ".7z", ".rar")):
            self.issue("<input>", 1, "unsupported input", True)
        else:
            label = str(resolved.relative_to(root)) if inside else ("<app>" if bundle else "<archive>")
            if installer:
                label = path.name
            self.path(resolved, label, not bundle and resolved.is_dir())

    def metadata(self, data, where, kind):
        headers, _, message = data.partition(b"\n\n")
        expected = {b"author", b"committer"} if kind == b"commit" else {b"tagger"}
        for line, header in enumerate(headers.splitlines(), 1):
            identity = GIT_ID.fullmatch(header)
            if identity:
                role, actual = identity.groups()
                expected.discard(role)
                if actual != self.identity:
                    self.issue(where, line, "unexpected Git " + role.decode())
            elif header.startswith((b"gpgsig ", b"gpgsig-sha256 ", b"mergetag ")):
                self.issue(where, line, "embedded signature or merge identity")
            else:
                self.text(header, where, line)
        if expected:
            self.issue(where, 1, "missing Git identity", True)
        first = headers.count(b"\n") + 3
        self.text(message, where, first)
        for trailer in TRAILER.finditer(message):
            if trailer.group(1) != self.identity:
                self.issue(where, first + message.count(b"\n", 0, trailer.start()), "Git attribution")
        if b"-----BEGIN PGP SIGNATURE-----" in message or b"-----BEGIN SSH SIGNATURE-----" in message:
            self.issue(where, first, "embedded signature")

    def git(self, history):
        # Read raw objects, ignoring mailmap, replacement refs and the working files.
        scope = "history" if history else "index"
        if not Path(".git").exists():
            self.issue(scope, 1, "no Git metadata at repository root", True)
            return
        if history:
            if git("rev-parse", "--is-shallow-repository").strip() != b"false":
                self.issue(scope, 1, "shallow history", True)
            ids = git("rev-list", "--all", "--objects", "--no-object-names").splitlines()
            objects = {oid: "history/" + oid[:12].decode("ascii") for oid in ids}
        else:
            objects = {}
            for item in git("ls-files", "--stage", "-z").split(b"\0"):
                if not item:
                    continue
                entry, filename = item.split(b"\t", 1)
                mode, oid, stage = entry.split()
                where = "index/" + os.fsdecode(filename)
                if stage != b"0":
                    self.issue(where, 1, "unmerged index", True)
                if self.name(where, os.fsdecode(filename)) and mode != b"160000":
                    objects.setdefault(oid, where)
        if not objects:
            return
        with subprocess.Popen(GIT + ["cat-file", "--batch"], env=GIT_ENV,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL) as proc:
            for oid, where in objects.items():
                proc.stdin.write(oid + b"\n")
                proc.stdin.flush()
                fields = proc.stdout.readline().split()
                if len(fields) != 3 or fields[0] != oid or int(fields[2]) > LIMIT:
                    proc.kill()
                    self.issue(where, 1, "unavailable or oversized Git object", True)
                    break
                kind, size = fields[1], int(fields[2])
                data = proc.stdout.read(size)
                if len(data) != size or proc.stdout.read(1) != b"\n":
                    raise ValueError("incomplete object")
                if kind in (b"commit", b"tag"):
                    self.commits += kind == b"commit"
                    self.metadata(data, where, kind)
                elif kind == b"tree":
                    offset = 0
                    while offset < len(data):
                        start = data.index(b" ", offset) + 1
                        end = data.index(b"\0", start)
                        self.name(where, os.fsdecode(data[start:end]))
                        offset = end + 1 + len(oid) // 2
                elif kind == b"blob":
                    self.stream(io.BytesIO(data), where)
                else:
                    self.issue(where, 1, "unsupported Git object", True)
            proc.stdin.close()
            if proc.wait():
                self.issue(scope, 1, "Git object scan incomplete", True)


GIT = ["git", "--git-dir=.git", "--no-pager", "-c", "core.fsmonitor=false",
       "-c", "protocol.allow=never"]
GIT_ENV = dict(PATH=os.environ.get("PATH", os.defpath), GIT_CONFIG_GLOBAL=os.devnull,
               GIT_CONFIG_NOSYSTEM="1", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0",
               GIT_NO_LAZY_FETCH="1", GIT_NO_REPLACE_OBJECTS="1")


def git(*args):
    return subprocess.run(GIT + list(args), env=GIT_ENV, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True).stdout


class Options(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, "Invalid arguments. See check-privacy.py --help.\n")


def main():
    parser = Options(prog="check-privacy.py", description=__doc__)
    parser.add_argument("--staged", action="store_true", help="scan the entire Git index")
    parser.add_argument("--history", action="store_true", help="scan all objects reachable from refs")
    parser.add_argument("--author-name", default=AUTHOR, help="expected public Git name")
    parser.add_argument("--author-email", default=EMAIL, help="expected public Git email")
    parser.add_argument("paths", nargs="*", type=Path, help="source, app bundle, ZIP or TAR")
    args = parser.parse_args()
    audit = Audit(args.author_name, args.author_email)
    for path in args.paths or ([] if args.staged or args.history else [Path(".")]):
        audit.artifact(path)
    if args.staged:
        audit.git(False)
    if args.history:
        audit.git(True)
    print(f"Checked {audit.files} files/blobs, {audit.commits} commits, {len(audit.errors)} findings.")
    return 2 if audit.incomplete else int(bool(audit.errors))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        print("Privacy scan incomplete. Check input formats and Git availability.", file=sys.stderr)
        sys.exit(2)
