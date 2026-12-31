#!/usr/bin/env python3
"""In-memory regression tests. No repository, credentials or sample archives needed."""
import importlib.util
import io
from pathlib import Path
import sys
import tarfile
import unittest
from unittest.mock import patch
import zipfile

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("checker", Path(__file__).with_name("check-privacy.py"))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

ADDRESS = b"fixture" + b"@" + b"mail.sample.dev"
TOKEN = b"github_pat_" + b"0" * 82
HOME = b"/" + b"Users/fixture/project"


class Privacy(unittest.TestCase):
    def setUp(self):
        self.log = []
        self.audit = checker.Audit(output=self.log.append)

    def tearDown(self):
        for secret in (ADDRESS, TOKEN, HOME):
            self.assertNotIn(secret.decode(), "\n".join(self.log))

    def labels(self):
        self.assertFalse(self.audit.incomplete)
        return {error[2] for error in self.audit.errors}

    def test_public_data(self):
        self.audit.text(b"\n".join([
            self.audit.identity, b"// Copyright 2020 <" + ADDRESS + b">",
            b"for ARMv8 by author <" + ADDRESS + b">", b"demo@example.com",
            b"test@domain.invalid", b"a@domain.test", b"/Users/<name>/project",
            b"/Volumes/$VOLUME/path", b"/home/$USER/src", b"password = 'label:Password'",
        ]), "source")
        self.assertEqual(self.log, [])

    def test_private_material(self):
        samples = [
            (HOME, "machine path"), (b"/" + b"Volumes/fixture/project", "machine path"),
            (b"C:" + rb"\Users\fixture\project", "machine path"),
            (ADDRESS, "email"), (TOKEN, "private key or token"),
            (b"-----BEGIN " + b"EC PRIVATE KEY-----", "private key or token"),
            (b"AKIA" + b"A" * 16, "private key or token"),
            (b"Bearer " + b"0" * 24, "embedded credential"),
            (b'{"api_key": "' + b"0" * 16 + b'"}', "embedded credential"),
        ]
        for index, (sample, label) in enumerate(samples):
            for encoding in ("ascii", "utf-16-be", "utf-16-le"):
                with self.subTest(index=index, encoding=encoding):
                    where = f"fixture-{index}-{encoding}"
                    data = sample.decode().encode(encoding)
                    self.audit.stream(io.BytesIO(data), where)
                    self.assertIn((where, 1, label), self.audit.errors)

    def test_boundaries_and_redaction(self):
        values = b"\n" + b" " * (checker.CHUNK - 5) + TOKEN + b"\n" + HOME
        self.audit.stream(io.BytesIO(values), ADDRESS.decode())
        self.assertEqual(self.audit.errors, {
            ("<redacted path>", 2, "private key or token"),
            ("<redacted path>", 3, "machine path"),
        })

    def test_nested_app(self):
        inner, outer = io.BytesIO(), io.BytesIO()
        with zipfile.ZipFile(inner, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("Test.app/Contents/MacOS/test", b"\0" + TOKEN)
            archive.comment = ADDRESS
        with tarfile.open(fileobj=outer, mode="w:gz") as archive:
            member = tarfile.TarInfo("nested.zip")
            member.size = inner.tell()
            member.uname = "fixture"
            inner.seek(0)
            archive.addfile(member, inner)
            link = tarfile.TarInfo("test-link")
            link.type, link.linkname = tarfile.SYMTYPE, HOME.decode()
            archive.addfile(link)
        outer.seek(0)
        self.audit.stream(outer, "<archive>")
        self.assertEqual(self.labels(), {
            "email", "private key or token", "machine path", "archive owner metadata",
        })

    def test_windows_installers(self):
        for suffix in ("exe", "msi"):
            path = Path.cwd().parent / ("iloader-native-0.1.1-windows-x64." + suffix)
            with patch.object(Path, "is_file", return_value=True), \
                    patch.object(Path, "open", return_value=io.BytesIO(b"MZ\0" + ADDRESS)):
                self.audit.artifact(path)
        self.assertEqual(self.labels(), {"email"})
        self.assertEqual(len(self.audit.errors), 2)
        self.audit.artifact(Path.cwd().parent / "other-setup.exe")
        self.assertTrue(self.audit.incomplete)

    def test_installer_binary_fragments_do_not_mask_identity_strings(self):
        dense = bytes(range(256)) * 28
        label = "iloader-native-0.1.1-windows-x64.exe"
        short = b"a" + b"@" + b"b.co"
        sample = dense + b"\x96" + short + b"\xfe" + dense
        self.audit.text(sample, label)
        self.assertEqual(self.log, [])
        self.audit.text(sample, "app.exe")
        self.assertEqual(self.labels(), {"email"})
        for value in (short + b"\0", b"<" + short + b">", ADDRESS, short.decode().encode("utf-16-le") + b"\0"):
            self.audit.errors.clear()
            self.audit.text(dense + b"\x96" + value + b"\xfe" + dense, label)
            self.assertEqual(self.labels(), {"email"})

    def test_local_files(self):
        with patch.object(Path, "is_dir", return_value=True), \
                patch.object(Path, "is_symlink", return_value=False), \
                patch.object(Path, "iterdir", return_value=[Path(checker.LOCAL)]):
            self.audit.path(Path("."), ".", source=True)
        self.assertEqual(self.log, [])
        for name in (checker.LOCAL, ".env.local", "sample.secret", "sample.p8", "sample.p12"):
            self.assertFalse(self.audit.name(name, name))

    def scan_git(self, history, records):
        names, batch = b"", b""
        for number, (kind, name, data) in enumerate(records, 1):
            oid = ("%040x" % number).encode()
            if history:
                names += oid + b"\n"
            else:
                names += b"100644 " + oid + b" 0\t" + name + b"\0"
            batch += b"%s %s %d\n%s\n" % (oid, kind, len(data), data)
        replies = [b"false\n", names] if history else [names]
        with patch.object(Path, "exists", return_value=True), \
                patch.object(checker, "git", side_effect=replies), \
                patch.object(checker.subprocess, "Popen") as popen:
            proc = popen.return_value.__enter__.return_value
            proc.stdin, proc.stdout = io.BytesIO(), io.BytesIO(batch)
            proc.wait.return_value = 0
            self.audit.git(history)

    def test_staged(self):
        self.scan_git(False, [
            (b"blob", b"src/main.rs", TOKEN),
            (b"blob", checker.LOCAL.encode(), HOME),
        ])
        self.assertEqual(self.labels(), {
            "local configuration, data or signing material", "private key or token",
        })

    def test_history(self):
        person = b"fixture <" + ADDRESS + b"> 123 +0000\n"
        commit = b"author " + person + b"committer " + person
        message = b"\nsubject\n\nCo-authored-by: " + person
        self.scan_git(True, [
            (b"commit", None, commit + message), (b"tag", None, b"tagger " + person + b"\n" + TOKEN),
            (b"tree", None, b"100644 " + checker.LOCAL.encode() + b"\0" * 21),
            (b"blob", None, HOME),
        ])
        self.assertEqual(self.labels(), {
            "unexpected Git author", "unexpected Git committer", "unexpected Git tagger",
            "email", "Git attribution", "private key or token", "machine path",
            "local configuration, data or signing material",
        })

    def test_public_history(self):
        person = self.audit.identity + b" 123 +0000\n"
        commit = b"author " + person + b"committer " + person + b"\nsubject\n"
        self.scan_git(True, [(b"commit", None, commit), (b"tag", None, b"tagger " + person + b"\nv1")])
        self.assertEqual(self.log, [])


if __name__ == "__main__":
    unittest.main()
