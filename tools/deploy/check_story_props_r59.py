"""Isolated Git/filesystem checks for r59 runtime overlay; no production access."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import unittest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
spec = importlib.util.spec_from_file_location("runtime_overlay", HERE / "publish_story_props_r59.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)
OUT = ROOT / "output/story-props-overlay-qa" / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
OUT.mkdir(parents=True)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data if isinstance(data, bytes) else data.encode())


def cli(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, stderr=subprocess.STDOUT).decode().strip()


def client(version, commit):
    routes = {"release": version, "assets": ["https://" + host + "/releases/" + version + "/" for host in
               ("47.100.217.181", "jp.czcit.online:9443", "czcit.online")], "realtime": [
               {"id": "domestic", "url": "wss://47.100.217.181/campus/ws"},
               {"id": "japan", "url": "wss://jp.czcit.online:9443/campus/ws"},
               {"id": "cdn", "url": "wss://czcit.online/campus/ws"}], "probePath": "route-probe.bin"}
    entry = {"module": "assets/client.js", "css": ["assets/client.css"]}
    html = "<!doctype html><script>window.__CAMPUS_ROUTES__=" + json.dumps(routes) + ";window.__CAMPUS_ENTRY__=" + json.dumps(entry) + ";</script>"
    files = {"index.html": html.encode(), "route-boot.js": b"boot", "route-probe.bin": b"probe",
             "assets/client.js": version.encode(), "assets/client.css": b"body{}"}
    manifest = {"format": "campus-route-release-v1", "release": version, "sourceCommit": commit,
                "entry": entry, "routes": routes, "files": tool.rows(files)}
    return files, json.dumps(manifest, indent=2).encode()


class Fixture:
    def __init__(self, name):
        self.root = OUT / name
        self.root.mkdir()
        self.repo = self.root / "repo"
        self.repo.mkdir()
        cli(self.repo, "init", "-b", "fixture")
        cli(self.repo, "config", "user.name", "Overlay Fixture")
        cli(self.repo, "config", "user.email", "fixture@example.invalid")
        self.files = {path: b"{}" for path in tool.PUBLIC_FILES}
        self.files.update({path: ("// old " + path + "\n").encode() for path in tool.APPROVED - tool.ADDED})
        self.files["packages/shared/src/farmEnchantments.ts"] = b"// retained r57 water-count\n"
        self.files["packages/shared/src/index.ts"] = b"// shared entry\n"
        for path, data in self.files.items():
            write(self.repo / path, data)
        write(self.repo / ".gitignore", "output/\n")
        cli(self.repo, "add", "--", *self.files, ".gitignore")
        cli(self.repo, "commit", "-m", "fixture baseline")
        self.base = cli(self.repo, "rev-parse", "HEAD")
        self.new_files = dict(self.files)
        for path in tool.APPROVED:
            self.new_files[path] = ("// reviewed new " + path + "\n").encode()
            write(self.repo / path, self.new_files[path])
        cli(self.repo, "add", "--", *tool.APPROVED)
        cli(self.repo, "commit", "-m", "fixture reviewed delta")
        self.commit = cli(self.repo, "rev-parse", "HEAD")
        self.old_client, self.old_manifest = client("r57", "6" * 40)  # Previous client source differs from the QA-only base.
        self.new_client, self.new_manifest = client("r59", self.commit)
        self.prior_manifest = self.repo / "output/client-r57.manifest.json"
        self.next_manifest = self.repo / "output/client-r59.manifest.json"
        write(self.prior_manifest, self.old_manifest)
        write(self.next_manifest, self.new_manifest)
        self.artifact = self.repo / "output/runtime-artifact"
        old_root = tool.ROOT
        try:
            tool.ROOT = self.repo
            self.pack = tool.package(self.artifact, self.base, self.commit, "routes-r57", "routes-r59",
                                     sorted(tool.APPROVED), self.prior_manifest, self.next_manifest)
        finally:
            tool.ROOT = old_root
        self.manifest = json.loads((self.artifact / "runtime-overlay.manifest.json").read_text())
        self.server = self.root / "source"
        self.releases = self.server / "releases"
        self.old, self.new = [self.releases / name for name in ("routes-r57", "routes-r59")]
        self.running = self.old
        for release in (self.old, self.new):
            for path, data in self.files.items():
                write(release / path, data)
            (release / "node_modules/@cziu").mkdir(parents=True)
            (release / "node_modules/@cziu/shared").symlink_to(Path("../../packages/shared"), target_is_directory=True)
            (release / "apps/server/data").symlink_to(self.server / "shared/data", target_is_directory=True)
            (release / "apps/server/.env").symlink_to(self.server / "shared/test.env")
        for release, data, m in ((self.old, self.old_client, self.old_manifest), (self.new, self.new_client, self.new_manifest)):
            for path, value in data.items():
                write(release / "apps/client/dist" / path, value)
            write(release / ".route-release-manifest.json", m)
        self.db = self.server / "shared/data/cziu.db"
        self.db.parent.mkdir(parents=True)
        with sqlite3.connect(self.db) as connection:
            connection.executescript("create table registration_gifts(acct integer primary key, items text); insert into registration_gifts values(1,'{}'); create table balances(coins integer); insert into balances values(30);")
        write(self.server / "shared/test.env", "isolated fixture, never read\n")
        (self.server / "current").symlink_to(self.old, target_is_directory=True)
        (self.server / "backups").mkdir()
        self.work = self.root / ("czcit-runtime-overlay-" + self.manifest["operation"])
        shutil.copytree(self.artifact, self.work)
        self.calls = []
        self.pid, self.cwd = 100, self.running / "apps/server"
        self.health_failure = False
        self.node_failure = False
        self.node_hook = None
        self.backup_failure = False
        self.backup_hook = None
        self.restart_failure = False
        self.migrate_on_restart = False
        self.ns = {"__name__": "overlay_fixture"}
        exec(compile(tool.REMOTE, "runtime-overlay-remote", "exec"), self.ns)
        self.ns.update(BASE=self.server, TMP_ROOT=self.root, NODE="fixture-node", READY_TIMEOUT=0,
                       run=self.run, process_cwd=lambda pid: self.cwd, health=self.health)
        if sys.platform == "win32":
            original_pointer = self.ns["pointer"]
            # os.readlink exposes Windows' extended path prefix for absolute symlinks.
            self.ns["pointer"] = lambda path: Path(str(original_pointer(path)).removeprefix("\\\\?\\"))
            # Windows cannot os.replace one directory symlink with another. Only this platform
            # operation is adapted; all path, source, tar, inode and database work is real.
            def windows_switch(destination, operation, label, expected):
                self.ns["need"](self.ns["pointer"](self.server / "current") == expected, "Current changed before replacement")
                (self.server / "current").unlink()
                (self.server / "current").symlink_to(destination, target_is_directory=True)
            self.ns["switch"] = windows_switch

    def rewrite_manifest(self):
        (self.work / "runtime-overlay.manifest.json").write_text(json.dumps(self.manifest))

    def run(self, *args, cwd=None, timeout=30):
        self.calls.append(list(args))
        if args[0] == "fixture-node":
            if self.node_failure:
                raise RuntimeError("fixture Node constant failure")
            if self.node_hook:
                self.node_hook()
            return "fixture constant assertions"
        if args[:3] == ("systemctl", "show", "czcit"):
            return str(self.pid) if args[4] == "MainPID" else str(self.server / "current/apps/server")
        if args[:3] == ("systemctl", "restart", "czcit"):
            if self.restart_failure and (self.server / "current").resolve() == self.new:
                raise RuntimeError("fixture restart failure")
            self.pid += 1
            self.cwd = (self.server / "current").resolve() / "apps/server"
            if self.migrate_on_restart and self.cwd == self.new / "apps/server":
                with sqlite3.connect(self.db) as connection:
                    connection.execute("alter table registration_gifts add column coins integer not null default 0")
                    connection.execute("update balances set coins=coins+200")
            return ""
        if args[0] == "python3":
            if self.backup_failure:
                raise RuntimeError("fixture database backup failure")
            result = subprocess.check_output([sys.executable, "-B", str(HERE / "backup_database.py"),
                                              "--database", str(self.db), "--directory", args[3]], text=True)
            if self.backup_hook:
                self.backup_hook()
            return result.strip()
        raise AssertionError("Unexpected subprocess")

    def health(self):
        if self.health_failure and (self.server / "current").resolve() == self.new:
            raise RuntimeError("fixture health failure")

    def stage(self):
        return self.ns["stage"](self.work)

    def activate(self):
        return self.ns["activate"](self.work)


class OverlayTests(unittest.TestCase):
    def setUp(self):
        self.f = Fixture(self._testMethodName)

    def test_git_payload_and_previous_client_source(self):
        self.assertEqual(set(self.f.pack["paths"]), tool.APPROVED)
        self.assertNotEqual(self.f.base, "6" * 40)
        self.assertEqual(self.f.stage()["runtimeFiles"], len(self.f.new_files))

    def test_unreviewed_runtime_git_delta_rejected(self):
        write(self.f.repo / "packages/shared/src/farmEnchantments.ts", "unreviewed runtime delta")
        cli(self.f.repo, "add", "--", "packages/shared/src/farmEnchantments.ts")
        cli(self.f.repo, "commit", "-m", "fixture extra delta")
        commit = cli(self.f.repo, "rev-parse", "HEAD")
        old_root = tool.ROOT
        try:
            tool.ROOT = self.f.repo
            with self.assertRaises(ValueError):
                tool.package(self.f.repo / "output/rejected", self.f.base, commit, "routes-r57", "routes-r59",
                             sorted(tool.APPROVED), self.f.prior_manifest, self.f.next_manifest)
        finally:
            tool.ROOT = old_root

    def test_explicit_source_commit_before_tool_only_head(self):
        write(self.f.repo / "validation.md", "tool-only later commit")
        cli(self.f.repo, "add", "--", "validation.md")
        cli(self.f.repo, "commit", "-m", "fixture later document")
        old_root = tool.ROOT
        try:
            tool.ROOT = self.f.repo
            result = tool.package(self.f.repo / "output/explicit-source", self.f.base, self.f.commit,
                                  "routes-r57", "routes-r59", sorted(tool.APPROVED),
                                  self.f.prior_manifest, self.f.next_manifest)
            self.assertEqual(result["sourceCommit"], self.f.commit)
            self.assertNotEqual(self.f.commit, cli(self.f.repo, "rev-parse", "HEAD"))
        finally:
            tool.ROOT = old_root

    def test_unreviewed_git_mode_delta_rejected(self):
        cli(self.f.repo, "update-index", "--chmod=+x", "packages/shared/src/farmEnchantments.ts")
        cli(self.f.repo, "commit", "-m", "fixture unreviewed file mode")
        commit = cli(self.f.repo, "rev-parse", "HEAD")
        old_root = tool.ROOT
        try:
            tool.ROOT = self.f.repo
            with self.assertRaises(ValueError):
                tool.package(self.f.repo / "output/rejected-mode", self.f.base, commit, "routes-r57", "routes-r59",
                             sorted(tool.APPROVED), self.f.prior_manifest, self.f.next_manifest)
        finally:
            tool.ROOT = old_root

    def test_archive_hard_link_rejected(self):
        path = self.f.work / "runtime-overlay.tar.gz"
        with tarfile.open(path, "w:gz") as archive:
            for name in self.f.manifest["paths"]:
                info = tarfile.TarInfo(name)
                info.type, info.linkname = tarfile.LNKTYPE, "packages/shared/src/index.ts"
                archive.addfile(info)
        self.f.manifest["archiveSha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.f.rewrite_manifest()
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_archive_duplicate_rejected(self):
        path = self.f.work / "runtime-overlay.tar.gz"
        with tarfile.open(path, "w:gz") as archive:
            for name in self.f.manifest["paths"] + [self.f.manifest["paths"][0]]:
                value = self.f.new_files[name]
                info = tarfile.TarInfo(name)
                info.size = len(value)
                archive.addfile(info, io.BytesIO(value))
        self.f.manifest["archiveSha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.f.rewrite_manifest()
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_private_manifest_path_rejected(self):
        self.f.manifest["afterRuntime"][0]["path"] = "apps/server/data/cziu.db"
        self.f.rewrite_manifest()
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_old_runtime_tamper_rejected(self):
        write(self.f.old / "packages/shared/src/farmEnchantments.ts", "tampered old water fix")
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_running_r57_runtime_tamper_rejected(self):
        write(self.f.running / "packages/shared/src/game.ts", "unexpected extra source")
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_staged_static_tamper_rejected(self):
        write(self.f.new / "apps/client/dist/assets/client.js", "tampered static")
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_shared_module_and_data_pointer_rejected(self):
        link = self.f.new / "node_modules/@cziu/shared"
        link.unlink()
        link.symlink_to(self.f.old / "packages/shared", target_is_directory=True)
        with self.assertRaises(ValueError):
            self.f.stage()
        link.unlink()
        link.symlink_to(Path("../../packages/shared"), target_is_directory=True)
        data = self.f.new / "apps/server/data"
        data.unlink()
        data.symlink_to(self.f.server / "shared/other-data", target_is_directory=True)
        with self.assertRaises(ValueError):
            self.f.stage()

    def test_copied_hard_links_are_broken_without_touching_old_source(self):
        name = "apps/server/src/wonders.ts"
        target = self.f.new / name
        target.unlink()
        target.hardlink_to(self.f.old / name)
        self.f.stage()
        self.assertEqual((self.f.old / name).read_bytes(), self.f.files[name])
        self.assertEqual(target.read_bytes(), self.f.new_files[name])
        self.assertEqual(target.stat().st_nlink, 1)

    def test_stage_does_not_restart_or_backup(self):
        before = self.f.pid
        self.f.stage()
        self.assertEqual(self.f.pid, before)
        self.assertEqual((self.f.server / "current").resolve(), self.f.old)
        self.assertFalse(any(call[0] == "python3" or call[:2] == ["systemctl", "restart"] for call in self.f.calls))

    def test_node_failure_keeps_source_current(self):
        self.f.node_failure = True
        with self.assertRaises(RuntimeError):
            self.f.stage()
        self.assertEqual((self.f.server / "current").resolve(), self.f.old)

    def test_current_change_during_node_check_is_preserved(self):
        other = self.f.releases / "routes-r60"
        other.mkdir()
        def advance():
            (self.f.server / "current").unlink()
            (self.f.server / "current").symlink_to(other, target_is_directory=True)
        self.f.node_hook = advance
        with self.assertRaises(ValueError):
            self.f.stage()
        self.assertEqual((self.f.server / "current").resolve(), other)
        self.assertFalse((self.f.new / ".story-props-staged.json").exists())

    def test_successful_backup_and_activation(self):
        self.f.stage()
        result = self.f.activate()
        self.assertNotEqual(result["before"]["pid"], result["after"]["pid"])
        self.assertEqual(result["after"]["cwd"], str(self.f.new / "apps/server"))
        snapshots = list(Path(result["databaseBackupDirectory"]).glob("*.db"))
        self.assertEqual(len(snapshots), 1)
        with sqlite3.connect(snapshots[0]) as connection:
            self.assertEqual(connection.execute("pragma integrity_check").fetchone(), ("ok",))

    def test_backup_failure_never_switches(self):
        self.f.stage()
        self.f.backup_failure = True
        with self.assertRaises(RuntimeError):
            self.f.activate()
        self.assertEqual((self.f.server / "current").resolve(), self.f.old)
        self.assertEqual(self.f.pid, 100)

    def test_restart_failure_restores_old_source(self):
        self.f.stage()
        self.f.restart_failure = True
        with self.assertRaises(RuntimeError):
            self.f.activate()
        self.assertEqual((self.f.server / "current").resolve(), self.f.old)
        self.assertEqual(self.f.cwd, self.f.old / "apps/server")

    def test_health_failure_preserves_additive_schema_and_new_coins(self):
        self.f.stage()
        self.f.health_failure = True
        self.f.migrate_on_restart = True
        with self.assertRaises(RuntimeError):
            self.f.activate()
        self.assertEqual((self.f.server / "current").resolve(), self.f.old)
        with sqlite3.connect(self.f.db) as connection:
            self.assertIn("coins", [row[1] for row in connection.execute("pragma table_info(registration_gifts)")])
            self.assertEqual(connection.execute("select coins from balances").fetchone(), (230,))

    def test_third_party_current_during_backup_is_preserved(self):
        self.f.stage()
        other = self.f.releases / "routes-r60"
        other.mkdir()
        def advance():
            (self.f.server / "current").unlink()
            (self.f.server / "current").symlink_to(other, target_is_directory=True)
        self.f.backup_hook = advance
        with self.assertRaises(ValueError):
            self.f.activate()
        self.assertEqual((self.f.server / "current").resolve(), other)
        self.assertEqual(self.f.pid, 100)

    def test_pid_change_and_candidate_tamper_after_stage_rejected(self):
        self.f.stage()
        self.f.pid += 1
        with self.assertRaises(ValueError):
            self.f.activate()
        self.f.pid -= 1
        write(self.f.new / "apps/server/src/wonders.ts", "tampered reviewed candidate")
        with self.assertRaises(ValueError):
            self.f.activate()


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(OverlayTests)
    with (OUT / "run.log").open("w", encoding="utf-8") as log:
        result = unittest.TextTestRunner(stream=log, verbosity=2).run(suite)
    report = {"passed": result.wasSuccessful(), "tests": result.testsRun, "failures": len(result.failures),
              "errors": len(result.errors), "evidence": str(OUT), "limits": [
              "Isolated real Git objects, tar validation, inode replacement and SQLite snapshot/integrity checks.",
              "Node constants, systemctl PID/cwd and HTTP readiness use explicit fixture stubs.",
              "Windows normalizes symlink targets and adapts directory symlink replacement; POSIX atomic replacement is not verified.",
              "No SSH, production configuration, accounts, database or online requests are accessed."]}
    (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))
    if not result.wasSuccessful():
        print((OUT / "run.log").read_text(encoding="utf-8"))
        raise SystemExit(1)
