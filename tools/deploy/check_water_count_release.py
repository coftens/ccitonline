"""Exercise the r55 publisher in private fixtures; no SSH, HTTP or service commands."""
from __future__ import annotations

import argparse
from contextlib import ExitStack
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from types import ModuleType
import unittest
from unittest.mock import patch


DIRECTORY = Path(__file__).resolve().parent
ROOT = DIRECTORY.parents[1]
spec = importlib.util.spec_from_file_location("water_count_publisher", DIRECTORY / "publish_water_count.py")
BUILD = importlib.util.module_from_spec(spec)
spec.loader.exec_module(BUILD)
REMOTE = ModuleType("water_count_remote_fixture")
exec(compile(BUILD.REMOTE, "water_count_remote_fixture", "exec"), REMOTE.__dict__)
REPLACE = os.replace
READ_BYTES = Path.read_bytes
READ_TEXT = Path.read_text
WRITE_TEXT = Path.write_text
SYMLINK = Path.symlink_to
MKDIR = Path.mkdir
OLD_SOURCE = NEW_SOURCE = b""
SOURCE_COMMIT = ""
BASELINE_COMMIT = ""


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def json_file(path, value):
    write(path, (json.dumps(value, indent=2) + "\n").encode("utf-8"))


def fixture_link(path, target, target_is_directory=False):
    # Windows stores relative targets with native separators. The link and replacement remain real.
    target = Path(target)
    if os.name == 'nt' and target.as_posix().startswith('//?/'):
        target = Path(target.as_posix()[4:])
    if target.is_absolute():
        target = Path(os.path.relpath(target, path.parent))
    SYMLINK(path, target, target_is_directory=target_is_directory)


def fixture_copy(source, destination):
    # The cp stub preserves real directory links; shutil.copytree creates file links on Windows.
    destination.mkdir(parents=True, exist_ok=True)
    for path in source.iterdir():
        target = destination / path.name
        if path.is_symlink():
            directory_link = bool(getattr(path.lstat(), 'st_file_attributes', 0) & 0x10) if os.name == 'nt' else path.is_dir()
            fixture_link(target, os.readlink(path), target_is_directory=directory_link)
        elif path.is_dir():
            fixture_copy(path, target)
        else:
            shutil.copy2(path, target)


def fixture_replace(source, destination):
    source, destination = Path(source), Path(destination)
    if os.name == 'nt' and source.is_symlink() and destination.is_symlink():
        # Win32 cannot replace directory symlinks. This models pointer state, not POSIX atomicity.
        assert source.parent == destination.parent and destination.name == 'current'
        assert destination.parent.is_relative_to(Path(tempfile.gettempdir()).resolve())
        destination.unlink()
    REPLACE(source, destination)


def no_external(*_args, **_kwargs):
    raise AssertionError("Unexpected command or network request")


class Fixture:
    def __init__(self, root, running="routes-r54"):
        self.root = root
        self.base = root / "instance"
        self.old = self.base / "releases/routes-r54"
        self.new = self.base / "releases/routes-r55"
        self.work = root / "tmp/czcit-water-count-fixture"
        self.shared = self.base / "shared/data"
        self.shared.mkdir(parents=True)
        write(self.shared / "guard.txt", b"private fixture sentinel")
        self.before = {name: ("public baseline " + name).encode() for name in REMOTE.PUBLIC_FILES}
        self.before.update({"apps/server/src/retained.ts": b"export const retained = true;",
                            "packages/shared/src/index.ts": b"export {};",
                            "apps/client/public/campus/fixture.json": b"{}", BUILD.TARGET: OLD_SOURCE})
        self.before["packages/shared/package.json"] = b'{"name":"@cziu/shared","type":"module","main":"src/index.ts"}'
        for name, data in self.before.items():
            write(self.old / name, data)
        (self.old / "node_modules/@cziu").mkdir(parents=True)
        SYMLINK(self.old / "node_modules/@cziu/shared", self.old / "packages/shared", target_is_directory=True)
        fixture_link(self.old / "apps/server/data", self.shared, target_is_directory=True)
        # Dangling private links prove that the publisher does not open their targets.
        for folder in (self.old, self.old / "apps/server"):
            fixture_link(folder / ".env", self.base / "shared/environment-placeholder")
        self.routes = {"release": "r54", "assets": ["https://" + host + "/releases/r54/" for host in
                      ("47.100.217.181", "jp.czcit.online:9443", "czcit.online")],
                       "realtime": [{"id": "domestic", "url": "wss://47.100.217.181/campus/ws"},
                                    {"id": "japan", "url": "wss://jp.czcit.online:9443/campus/ws"},
                                    {"id": "cdn", "url": "wss://czcit.online/campus/ws"}], "probePath": "route-probe.bin"}
        self.entry = {"module": "assets/fixture.js", "css": ["assets/fixture.css"]}
        html = ("<html><script>window.__CAMPUS_ROUTES__=" + json.dumps(self.routes) +
                ";window.__CAMPUS_ENTRY__=" + json.dumps(self.entry) + ";</script></html>").encode()
        self.static = {"index.html": html, "route-probe.bin": b"probe", "assets/fixture.js": b"export {};",
                       "assets/fixture.css": b"body {}"}
        for name, data in self.static.items():
            write(self.old / "apps/client/dist" / name, data)
        self.client = {"format": "campus-route-release-v1", "release": "r54", "sourceCommit": "c" * 40,
                       "routes": self.routes, "entry": self.entry,
                       "files": [{"path": name, "bytes": len(data), "sha256": BUILD.sha(data)}
                                 for name, data in self.static.items()]}
        json_file(self.old / ".route-release-manifest.json", self.client)
        self.current = self.base / "current"
        fixture_link(self.current, self.old, target_is_directory=True)
        self.running = self.base / "releases" / running
        if self.running != self.old:
            fixture_copy(self.old, self.running)
            dependency = self.running / "node_modules/@cziu/shared"
            dependency.unlink()
            fixture_link(dependency, "../../packages/shared", target_is_directory=True)
        self.cwd = self.running / "apps/server"
        self.pid = "100"
        self.configured = self.base / "current/apps/server"
        self.events = []
        self.restarts = 0
        self.manifest = {"format": "campus-water-count-release-v1", "sourceRelease": "r55", "clientRelease": "r54",
                         "previousDirectory": "routes-r54", "directory": "routes-r55", "baselineRef": BUILD.BASELINE,
                         "baselineCommit": BASELINE_COMMIT, "sourceCommit": SOURCE_COMMIT,
                         "operation": "water-count-r55-20261112T120000Z-" + SOURCE_COMMIT[:12],
                         "path": BUILD.TARGET, "bytes": len(NEW_SOURCE), "oldSha256": BUILD.sha(OLD_SOURCE),
                         "newSha256": BUILD.sha(NEW_SOURCE)}
        self.rearchive()

    def rearchive(self, names=None, kind=None, content=None):
        self.work.mkdir(parents=True, exist_ok=True)
        with tarfile.open(self.work / "water-count.tar.gz", "w:gz") as archive:
            for name in names or [BUILD.TARGET]:
                entry = tarfile.TarInfo(name)
                data = NEW_SOURCE if content is None else content
                entry.size, entry.mode = len(data), 0o644
                if kind:
                    entry.type, entry.size, entry.linkname = kind, 0, "../outside"
                    archive.addfile(entry)
                else:
                    archive.addfile(entry, io.BytesIO(data))
        self.manifest["archiveSha256"] = BUILD.sha(READ_BYTES(self.work / "water-count.tar.gz"))
        json_file(self.work / "water-count.manifest.json", self.manifest)

    def pointer(self, destination):
        pending = self.base / "fixture-pointer"
        fixture_link(pending, destination, target_is_directory=True)
        fixture_replace(pending, self.current)

    def retained(self):
        for name, data in self.before.items():
            assert READ_BYTES(self.old / name) == data, name
        for name, data in self.static.items():
            assert READ_BYTES(self.old / "apps/client/dist" / name) == data, name
        assert READ_BYTES(self.shared / "guard.txt") == b"private fixture sentinel"
        assert REMOTE.link_target(self.old / "apps/server/data") == self.shared
        assert (self.old / ".env").is_symlink()

    def failure(self):
        return json.loads(READ_TEXT(self.work / "failure.json", encoding="utf-8"))

    def publish(self, failure=None):
        def run(*args, cwd=None, timeout=30):
            self.events.append((args, cwd, timeout))
            assert timeout > 0
            if args[0] == "cp":
                assert args == ("cp", "-a", "--reflink=auto", str(self.old) + "/.", str(self.new))
                assert self.new.is_dir() and REMOTE.link_target(self.current) == self.old
                if failure == "partial-copy":
                    write(self.new / "partial-copy-marker.txt", b"retained partial copy")
                    raise subprocess.TimeoutExpired(args, timeout)
                fixture_copy(self.old, self.new)
                if failure == "hardlink":
                    (self.new / BUILD.TARGET).unlink()
                    os.link(self.old / BUILD.TARGET, self.new / BUILD.TARGET)
                if failure == "copied-static":
                    write(self.new / "apps/client/dist/assets/fixture.js", b"corrupt")
                if failure == "copied-classes":
                    write(self.new / "packages/shared/classes.json", b"changed public configuration")
                return ""
            if args[0] == REMOTE.NODE:
                assert cwd == self.new and REMOTE.link_target(self.current) == self.old
                assert READ_BYTES(self.new / BUILD.TARGET) == NEW_SOURCE
                assert (self.new / "node_modules/@cziu/shared").resolve() == self.new / "packages/shared"
                if failure in {"node", "failure-evidence", "all-failure-evidence"}:
                    raise RuntimeError("Injected water-cost assertion failure")
                if failure == "staged-source":
                    write(self.new / BUILD.TARGET, NEW_SOURCE + b"changed after staging")
                if failure == "staged-static":
                    write(self.new / "apps/client/dist/assets/fixture.js", b"changed after staging")
                if failure == "advance-before-activation":
                    self.pointer(self.base / "releases/routes-other")
                return "water-count assertions passed"
            if args[:3] == ("systemctl", "show", "czcit"):
                assert args[3:] in (("-p", "MainPID", "--value"), ("-p", "WorkingDirectory", "--value"))
                return self.pid if args[4] == "MainPID" else str(self.configured)
            assert args == ("systemctl", "restart", "czcit"), args
            self.restarts += 1
            destination = REMOTE.link_target(self.current)
            if destination == self.new and failure == "restart":
                raise subprocess.TimeoutExpired(args, timeout)
            if destination == self.old and failure == "rollback-restart":
                raise RuntimeError("Injected rollback restart failure")
            self.pid = str(int(self.pid) + 1)
            self.cwd = destination / "apps/server"
            if destination == self.new and failure == "wrong-cwd":
                self.cwd = self.old / "apps/server"
            if destination == self.new and failure == "advance-after-activation":
                self.pointer(self.base / "releases/routes-other")
            return ""

        def health():
            if self.cwd == self.new / "apps/server" and failure in {
                    "health", "rollback-switch", "rollback-restart", "rollback-health", "malformed-current"}:
                if failure == "malformed-current":
                    self.current.unlink()
                    self.current.mkdir()
                raise RuntimeError("Injected new health failure")
            if self.restarts and self.cwd == self.old / "apps/server" and failure == "rollback-health":
                raise RuntimeError("Injected old health failure")

        def replace(source, destination):
            assert Path(source).parent == self.base or Path(source).parent == self.base / "releases"
            if Path(source).name.startswith("current.r55-next-") and failure == "switch":
                raise OSError("Injected activation switch failure")
            if Path(source).name.startswith("current.r55-rollback-") and failure == "rollback-switch":
                raise OSError("Injected rollback switch failure")
            fixture_replace(source, destination)

        def symlink(path, target, target_is_directory=False):
            fixture_link(path, target, target_is_directory=target_is_directory)
            if path.name.startswith("current.r55-next-") and failure == "advance-in-switch":
                self.pointer(self.base / "releases/routes-other")

        def mkdir(path, *args, **kwargs):
            if path == self.new and failure == "other-created-r55" and not path.exists():
                MKDIR(path, *args, **kwargs)
                write(path / "other-owner.txt", b"preserved other release")
                raise FileExistsError("Injected competing directory creation")
            return MKDIR(path, *args, **kwargs)

        def private(path):
            assert not path.is_relative_to(self.base / "shared"), "Publisher opened shared data"
            assert not path.name.startswith(".env"), "Publisher opened environment content"
            assert "apps/server/data/" not in path.as_posix(), "Publisher followed the shared data link"

        def read_bytes(path):
            private(path)
            return READ_BYTES(path)

        def read_text(path, *args, **kwargs):
            private(path)
            return READ_TEXT(path, *args, **kwargs)

        def write_text(path, *args, **kwargs):
            private(path)
            if failure == "publication-evidence" and path == self.work / "deployment.json":
                raise OSError("Injected publication-record failure")
            if path.name == "failure.json" and (failure == "all-failure-evidence" or
                    failure == "failure-evidence" and path.parent != self.work):
                raise OSError("Injected failure-record failure")
            return WRITE_TEXT(path, *args, **kwargs)

        with ExitStack() as stack:
            for name, value in (("BASE", self.base), ("TMP_ROOT", self.work.parent), ("READY_TIMEOUT", 0),
                                ("run", run), ("health", health), ("process_cwd", lambda _pid: self.cwd)):
                stack.enter_context(patch.object(REMOTE, name, value))
            stack.enter_context(patch.object(REMOTE.subprocess, "check_output", no_external))
            stack.enter_context(patch.object(REMOTE.urllib.request, "urlopen", no_external))
            stack.enter_context(patch.object(os, "replace", replace))
            stack.enter_context(patch.object(Path, "symlink_to", symlink))
            stack.enter_context(patch.object(Path, "mkdir", mkdir))
            stack.enter_context(patch.object(Path, "read_bytes", read_bytes))
            stack.enter_context(patch.object(Path, "read_text", read_text))
            stack.enter_context(patch.object(Path, "write_text", write_text))
            return REMOTE.publish(self.work)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="czcit-water-count-fixture-")
        self.root = Path(self.temporary.name).resolve()
        assert self.root.parent == Path(tempfile.gettempdir()).resolve()

    def tearDown(self):
        assert self.root == Path(self.temporary.name).resolve()
        assert self.root.parent == Path(tempfile.gettempdir()).resolve()
        self.temporary.cleanup()

    def fixture(self, name, running="routes-r54"):
        return Fixture(self.root / name, running)

    def test_real_package_uses_only_committed_single_runtime_delta(self):
        root = self.root / "repository"
        root.mkdir()
        env = dict(os.environ, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)

        def git(*args):
            return subprocess.check_output(["git", "-c", "core.hooksPath=" + str(root / "fixture-disabled-hooks"),
                    "-c", "commit.gpgSign=false", "-c", "user.name=Release fixture", "-c",
                    "user.email=fixture@example.invalid", *args], cwd=root, env=env, text=True).strip()

        git("init", "--quiet", "-b", "fixture-baseline")
        git("config", "core.autocrlf", "false")
        write(root / ".gitignore", b"output/\n")
        write(root / BUILD.TARGET, OLD_SOURCE)
        write(root / "packages/shared/classes.json", b"{}")
        write(root / "tools/deploy/publish_water_count.py", b"# tracked fixture publisher\n")
        git("add", "--", ".gitignore", BUILD.TARGET, "packages/shared/classes.json", "tools/deploy/publish_water_count.py")
        git("commit", "--quiet", "-m", "test(fixture): baseline")
        git("tag", BUILD.BASELINE)
        write(root / BUILD.TARGET, NEW_SOURCE)
        git("add", "--", BUILD.TARGET)
        git("commit", "--quiet", "-m", "test(fixture): water count")
        with patch.object(BUILD, "ROOT", root):
            output = root / "output/package"
            BUILD.package(output)
            manifest = json.loads((output / "water-count.manifest.json").read_text())
            self.assertEqual(manifest["sourceCommit"], git("rev-parse", "HEAD"))
            with tarfile.open(output / "water-count.tar.gz") as archive:
                self.assertEqual([member.name for member in archive.getmembers()], [BUILD.TARGET])
                self.assertEqual(archive.extractfile(archive.getmembers()[0]).read(), NEW_SOURCE)
            for invalid in (output, self.root / "outside"):
                with self.assertRaises(ValueError):
                    BUILD.package(invalid)
            write(root / BUILD.TARGET, NEW_SOURCE + b"dirty")
            with self.assertRaisesRegex(ValueError, "Commit changes"):
                BUILD.package(root / "output/dirty")
            write(root / BUILD.TARGET, NEW_SOURCE)
            write(root / "packages/shared/classes.json", b"{\"unexpected\":true}")
            git("add", "--", "packages/shared/classes.json")
            git("commit", "--quiet", "-m", "test(fixture): extra runtime delta")
            with self.assertRaisesRegex(ValueError, "runtime delta"):
                BUILD.package(root / "output/extra")
            self.assertFalse((root / "output/dirty").exists())
            self.assertFalse((root / "output/extra").exists())

    def test_archive_and_manifest_reject_extra_traversal_links_and_tampering(self):
        for case in ("extra", "duplicate", "traversal", "symlink", "hardlink", "digest", "content", "path", "client"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                if case in {"extra", "duplicate", "traversal"}:
                    fixture.rearchive(names=[BUILD.TARGET, "extra.ts"] if case == "extra" else
                                      [BUILD.TARGET] * 2 if case == "duplicate" else ["../outside"])
                elif case in {"symlink", "hardlink"}:
                    fixture.rearchive(kind=tarfile.SYMTYPE if case == "symlink" else tarfile.LNKTYPE)
                elif case == "content":
                    fixture.rearchive(content=NEW_SOURCE[:-1] + b"x")
                else:
                    fixture.manifest[{"digest": "archiveSha256", "path": "path", "client": "clientRelease"}[case]] = {
                        "digest": "0" * 64, "path": "apps/server/data/guard.txt", "client": "r55"}[case]
                    fixture.rearchive()
                    if case == "digest":
                        fixture.manifest["archiveSha256"] = "0" * 64
                        json_file(fixture.work / "water-count.manifest.json", fixture.manifest)
                with self.assertRaises(ValueError):
                    fixture.publish()
                fixture.retained()
                self.assertFalse(fixture.new.exists())

    def test_success_retains_r54_client_and_uses_new_shared_module(self):
        fixture = self.fixture("success")
        report = fixture.publish()
        fixture.retained()
        self.assertEqual(REMOTE.link_target(fixture.current), fixture.new)
        self.assertEqual(READ_BYTES(fixture.new / BUILD.TARGET), NEW_SOURCE)
        self.assertEqual(report["client"]["sourceCommit"], "c" * 40)
        self.assertNotEqual(report["client"]["sourceCommit"], report["sourceCommit"])
        self.assertEqual(report["clientRelease"], "r54")
        self.assertEqual(report["after"]["cwd"], str(fixture.new / "apps/server"))
        self.assertNotEqual(report["before"]["pid"], report["after"]["pid"])
        self.assertEqual(fixture.restarts, 1)
        self.assertEqual(json.loads(READ_TEXT(fixture.work / "deployment.json")), report)
        self.assertFalse(list(fixture.base.glob("current.r55-*")))

    def test_retained_r53_process_upgrades_to_r55_and_r54_rollback(self):
        fixture = self.fixture("r53-process", "routes-r53")
        report = fixture.publish()
        self.assertEqual(report["previousRunningRelease"], str(fixture.running))
        fixture.retained()
        rollback = self.fixture("r53-rollback", "routes-r53")
        with self.assertRaises(RuntimeError):
            rollback.publish("health")
        self.assertEqual(rollback.cwd, rollback.old / "apps/server")
        self.assertTrue(rollback.failure()["oldCurrentRestored"])

    def test_configuration_and_running_source_mismatch_are_rejected(self):
        for case in ("configuration", "outside", "running-source", "running-runtime"):
            with self.subTest(case=case):
                fixture = self.fixture(case, "routes-r53")
                if case == "configuration":
                    fixture.configured = fixture.old / "apps/server"
                elif case == "outside":
                    fixture.cwd = self.root / "outside/apps/server"
                else:
                    write(fixture.running / (BUILD.TARGET if case == "running-source" else "apps/server/src/retained.ts"), b"unexpected")
                with self.assertRaises(ValueError):
                    fixture.publish()
                self.assertFalse(fixture.new.exists())
                fixture.retained()

    def test_preflight_rejects_links_static_damage_and_existing_release(self):
        for case in ("data-link", "source-link", "namespace-link", "module-link", "static", "html", "existing"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                if case == "existing":
                    fixture.new.mkdir()
                    write(fixture.new / "owner.txt", b"preserve")
                elif case in {"data-link", "source-link", "namespace-link", "module-link"}:
                    relative = {"data-link": "apps/server/data", "source-link": BUILD.TARGET,
                                "namespace-link": "node_modules/@cziu", "module-link": "node_modules/@cziu/shared"}[case]
                    target = fixture.old / relative
                    if case == "namespace-link":
                        REPLACE(target, fixture.root / "outside-namespace")
                    else:
                        target.unlink()
                    target.symlink_to(fixture.root / "outside", target_is_directory=case != "source-link")
                elif case == "static":
                    write(fixture.old / "apps/client/dist/assets/fixture.js", b"corrupt")
                else:
                    html = fixture.static["index.html"].replace(b"/releases/r54/", b"/releases/r55/")
                    write(fixture.old / "apps/client/dist/index.html", html)
                    fixture.client["files"][0].update(bytes=len(html), sha256=BUILD.sha(html))
                    json_file(fixture.old / ".route-release-manifest.json", fixture.client)
                with self.assertRaises((ValueError, FileNotFoundError)):
                    fixture.publish()
                self.assertEqual(REMOTE.link_target(fixture.current), fixture.old)
                self.assertEqual(READ_BYTES(fixture.shared / "guard.txt"), b"private fixture sentinel")
                if case == "existing":
                    self.assertEqual(READ_BYTES(fixture.new / "owner.txt"), b"preserve")

    def test_partial_copy_hardlinks_and_staged_mutations_are_retained(self):
        for case in ("partial-copy", "hardlink", "copied-static", "copied-classes", "node", "staged-source", "staged-static"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                with self.assertRaises((ValueError, RuntimeError, subprocess.TimeoutExpired)):
                    fixture.publish(case)
                fixture.retained()
                failure = fixture.failure()
                self.assertFalse(failure["activationAttempted"])
                self.assertTrue(failure["oldCurrentRestored"])
                self.assertEqual(failure["recoveryErrors"], [])
                self.assertTrue(Path(failure["retainedRelease"]).is_dir())
                self.assertIn("routes-r55-failed-", failure["retainedRelease"])
                self.assertFalse(fixture.new.exists())
                self.assertEqual(fixture.restarts, 0)

    def test_current_advance_and_directory_competition_preserve_other_owner(self):
        for case in ("advance-before-activation", "advance-in-switch", "advance-after-activation", "other-created-r55"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                with self.assertRaises((ValueError, RuntimeError, FileExistsError)):
                    fixture.publish(case)
                fixture.retained()
                if case == "other-created-r55":
                    self.assertEqual(READ_BYTES(fixture.new / "other-owner.txt"), b"preserved other release")
                    self.assertEqual(REMOTE.link_target(fixture.current), fixture.old)
                else:
                    self.assertEqual(REMOTE.link_target(fixture.current), fixture.base / "releases/routes-other")
                    self.assertFalse(fixture.failure()["oldCurrentRestored"])
                self.assertLessEqual(fixture.restarts, 1)

    def test_switch_restart_health_and_record_failure_restore_old_release(self):
        for case in ("switch", "restart", "health", "wrong-cwd", "publication-evidence"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                with self.assertRaises((OSError, RuntimeError, subprocess.TimeoutExpired)):
                    fixture.publish(case)
                fixture.retained()
                self.assertEqual(REMOTE.link_target(fixture.current), fixture.old)
                self.assertEqual(fixture.cwd, fixture.old / "apps/server")
                self.assertTrue(fixture.failure()["activationAttempted"])
                self.assertTrue(fixture.failure()["oldCurrentRestored"])
                self.assertEqual(fixture.failure()["recoveryErrors"], [])
                self.assertFalse(fixture.new.exists())
                self.assertEqual(fixture.restarts, 1 if case == 'switch' else 2)

    def test_rollback_failures_and_unreadable_current_report_actual_state(self):
        for case in ("rollback-switch", "rollback-restart", "rollback-health", "malformed-current"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                with self.assertRaisesRegex(RuntimeError, "recovery/evidence needs attention"):
                    fixture.publish(case)
                fixture.retained()
                failure = fixture.failure()
                self.assertTrue(failure["recoveryErrors"])
                self.assertEqual(failure["oldCurrentRestored"], case in {"rollback-restart", "rollback-health"})
                self.assertTrue(fixture.new.is_dir())
                self.assertEqual(failure["retainedRelease"], str(fixture.new))

    def test_failure_evidence_errors_keep_original_error(self):
        for case in ("failure-evidence", "all-failure-evidence"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                with self.assertRaisesRegex(RuntimeError, "Injected water-cost assertion failure"):
                    fixture.publish(case)
                fixture.retained()
                if case == "failure-evidence":
                    self.assertIn("Injected water-cost assertion failure", fixture.failure()["error"])
                    self.assertTrue(fixture.failure()["evidenceErrors"])

    def test_real_node_assertions_accept_fix_and_reject_old_formula(self):
        root = self.root / "actual-node"
        raw = subprocess.check_output(["git", "archive", SOURCE_COMMIT, "packages/shared/src", "packages/shared/package.json",
                                       "packages/shared/classes.json"], cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
            for member in archive.getmembers():
                if member.isfile():
                    assert member.name.startswith("packages/shared/") and ".." not in Path(member.name).parts
                    write(root / member.name, archive.extractfile(member).read())
        (root / "node_modules/@cziu").mkdir(parents=True)
        fixture_link(root / "node_modules/@cziu/shared", "../../packages/shared", target_is_directory=True)
        fixture_link(root / "node_modules/tsx", ROOT / "node_modules/tsx", target_is_directory=True)
        command = ["node", "--import", "tsx", "--input-type=module", "-e", REMOTE.NODE_CHECK]
        result = subprocess.run(command, cwd=root, text=True, capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("water-count assertions passed", result.stdout)
        write(root / BUILD.TARGET, OLD_SOURCE)
        old = subprocess.run(command, cwd=root, text=True, capture_output=True, timeout=30)
        self.assertNotEqual(old.returncode, 0)
        self.assertIn("AssertionError", old.stderr)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-commit", default="HEAD", help="Committed fix used only as a fixture; no checkout changes")
    args = parser.parse_args()
    SOURCE_COMMIT = subprocess.check_output(["git", "rev-parse", "--verify", args.source_commit + "^{commit}"], cwd=ROOT, text=True).strip()
    BASELINE_COMMIT = subprocess.check_output(["git", "rev-parse", BUILD.BASELINE + "^{commit}"], cwd=ROOT, text=True).strip()
    OLD_SOURCE = subprocess.check_output(["git", "show", BUILD.BASELINE + ":" + BUILD.TARGET], cwd=ROOT)
    NEW_SOURCE = subprocess.check_output(["git", "show", SOURCE_COMMIT + ":" + BUILD.TARGET], cwd=ROOT)
    BUILD.need(NEW_SOURCE != OLD_SOURCE, "Select a committed water-count fix for the fixture")
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ReleaseTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests": result.testsRun, "failures": len(result.failures), "errors": len(result.errors),
                      "sourceCommit": SOURCE_COMMIT, "nativeSymlinks": True,
                      "currentReplace": "native POSIX" if os.name == 'posix' else "Windows state adapter; POSIX atomicity unverified",
                      "cpSystemctlHttp": "fixture stubs", "production": False}))
    raise SystemExit(0 if result.wasSuccessful() else 1)
