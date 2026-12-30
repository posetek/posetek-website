from pathlib import Path
import plistlib
import tempfile
import unittest

from prepare_mac import prepare


class MacHosting(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.private = Path(folder.name) / "Shorts desk"
        self.private.mkdir(mode=0o700)
        (self.private / "bin").mkdir(mode=0o700)
        self.launch = self.private / "Start PoseTek Shorts.command"
        self.binary = self.private / "bin" / "cloudflared"
        for p in (self.launch, self.binary):
            p.write_text("#!/bin/sh\nexit 1\n")
            p.chmod(0o700)

    def test_no_secrets_or_second_desk_and_no_pilot_url(self):
        token = self.private / "cloudflared.token"
        token.write_text("fake-connector-credential")
        token.chmod(0o600)
        out = prepare(self.private)
        self.assertEqual(out.stat().st_mode & 0o777, 0o700)
        jobs = {}
        for path in out.iterdir():
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            job = plistlib.loads(path.read_bytes())
            self.assertNotIn(token.read_text(), str(job))
            self.assertEqual(job["Label"] + ".plist", path.name)
            self.assertTrue(job["KeepAlive"])
            self.assertEqual(job["WorkingDirectory"], str(self.private.resolve()))
            self.assertEqual(job["Umask"], 0o077)
            jobs[job["Label"]] = job["ProgramArguments"]
        self.assertEqual(jobs, {
            "net.posetek.shorts.desk": [str(self.launch.resolve())],
            "net.posetek.shorts.tunnel": [str(self.binary.resolve()), "tunnel", "--no-autoupdate",
                                         "run", "--token-file", str(token.resolve())],
        })
        self.assertNotEqual(out, prepare(self.private))

    def test_can_stage_without_a_token_but_rejects_unsafe_existing_paths(self):
        self.assertTrue(prepare(self.private).is_dir())
        token = self.private / "cloudflared.token"
        token.symlink_to(self.launch)
        with self.assertRaises(ValueError):
            prepare(self.private)
        token.unlink()
        token.write_text("fake")
        token.chmod(0o644)
        with self.assertRaises(ValueError):
            prepare(self.private)
        token.unlink()
        self.private.chmod(0o755)
        with self.assertRaises(ValueError):
            prepare(self.private)

    def test_requires_existing_private_executables(self):
        self.launch.chmod(0o600)
        with self.assertRaises(ValueError):
            prepare(self.private)
        self.launch.chmod(0o700)
        self.binary.unlink()
        self.binary.symlink_to(self.launch)
        with self.assertRaises(ValueError):
            prepare(self.private)
