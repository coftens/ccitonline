"""Test actual r53 release functions in temporary fixtures, never against a live service."""
import argparse
from contextlib import ExitStack, redirect_stdout
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


DIRECTORY = Path(__file__).resolve().parent
REAL_REPLACE = os.replace
REAL_WRITE_TEXT = Path.write_text
COMMIT = "a" * 40
OLD_WORDS = b"fixture-original-word\n"
NEW_WORDS = b"fixture-reviewed-word\n"
NATIVE_POSIX = os.name == "posix" and hasattr(os, "chown")
BUILD = None
DEPLOY = None


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def json_file(path, value):
    write(path, (json.dumps(value, indent=2) + "\n").encode("utf-8"))


def rejected(operation, phrase=None, exceptions=(ValueError,)):
    try:
        operation()
    except exceptions as error:
        if phrase is not None:
            assert phrase in str(error), (phrase, str(error))
        return
    raise AssertionError("Unsafe fixture was unexpectedly accepted")


def no_external(*_args, **_kwargs):
    raise AssertionError("Unexpected external command or network request")


def baseline_files():
    paths = DEPLOY.FIXED | (DEPLOY.CODE - {"apps/server/src/playerText.ts"}) | {
        "apps/server/src/retained.ts", "packages/shared/src/index.ts",
        "apps/client/public/campus/fixture.json",
    }
    return {name: ("fixture baseline " + name + "\n").encode() for name in paths}


class Fixture:
    def __init__(self, root):
        self.root = root.resolve()
        self.base = self.root / "instance"
        self.previous = self.base / "releases" / DEPLOY.PREVIOUS
        self.release = self.base / "releases" / DEPLOY.RELEASE
        self.shared = self.base / "shared/data"
        self.backups = self.base / "backups"
        self.before = baseline_files()
        for directory in (self.previous, self.release, self.shared, self.backups):
            directory.mkdir(parents=True)
        for name, data in self.before.items():
            write(self.previous / name, data)
            write(self.release / name, data)
        self.older = {}
        for version in ("routes-r50", "routes-r51"):
            marker = self.base / "releases" / version / "retained-marker.txt"
            self.older[marker] = ("fixture retained " + version).encode()
            write(marker, self.older[marker])
        self.player_files = {
            "cziu.db": b"fixture player state before activation\n",
            "cziu.db-wal": b"fixture wal retained\n", "cziu.db-shm": b"fixture shm retained\n",
            "photos/fixture.png": b"fixture photo retained\n",
            "music/fixture.mp3": b"fixture upload retained\n",
        }
        for name, content in self.player_files.items():
            write(self.shared / name, content)
        write(self.shared / "badwords.txt", OLD_WORDS)
        (self.shared / "badwords.txt").chmod(0o640)
        write(self.backups / "retained-snapshot.db", b"fixture retained backup\n")
        for release in (self.previous, self.release):
            (release / "apps/server/data").symlink_to(self.shared, target_is_directory=True)
        (self.base / "current").symlink_to(self.previous, target_is_directory=True)
        (self.release / "node_modules/@cziu").mkdir(parents=True)
        (self.release / "node_modules/@cziu/shared").symlink_to(
            self.release / "packages/shared", target_is_directory=True)
        self.files = {name: ("fixture r53 " + name + "\n").encode()
                      for name in DEPLOY.CODE | DEPLOY.SUPPORT}
        self.files[DEPLOY.WORDS] = NEW_WORDS
        self.archive = self.root / "authority-r53.tar.gz"
        self.manifest_path = self.root / "authority-r53.manifest.json"
        self.manifest = {
            "format": "campus-text-moderation-v1", "release": "r53", "previous": DEPLOY.PREVIOUS,
            "sourceCommit": COMMIT, "baselineCommit": "b" * 40,
            "files": [BUILD.record(name, data) for name, data in sorted(self.files.items())],
            "previousFiles": [BUILD.record(name, data) for name, data in sorted(self.before.items())],
        }
        self.rearchive()
        self.static_files = {
            "index.html": b'<html>https://jp.czcit.online:9443/releases/r53/</html>',
            "route-boot.js": b"window.fixture=true;", "route-probe.bin": b"fixture probe",
            "assets/fixture.js": b"export const fixture=true;",
            "assets/fixture.css": b"body{color:tan}",
        }
        for name, content in self.static_files.items():
            write(self.release / "apps/client/dist" / name, content)
        self.static = {
            "format": "campus-route-release-v1", "release": "r53", "sourceCommit": COMMIT,
            "entry": {"module": "assets/fixture.js", "css": ["assets/fixture.css"]},
            "files": [BUILD.record(name, data) for name, data in self.static_files.items()],
        }
        json_file(self.release / ".route-release-manifest.json", self.static)
        self.node_calls = []
        self.events = []
        self.replacements = []

    def rearchive(self, link=None, tamper=None, traversal=False):
        with tarfile.open(self.archive, "w:gz") as archive:
            for name, data in sorted(self.files.items()):
                member = tarfile.TarInfo("../outside" if traversal and name == DEPLOY.WORDS else name)
                content = data + b"tampered" if tamper == name else data
                member.size, member.mode = len(content), 0o644
                if link and name == DEPLOY.WORDS:
                    member.type, member.linkname, member.size = link, "../outside", 0
                    archive.addfile(member)
                else:
                    archive.addfile(member, io.BytesIO(content))
        self.manifest["archiveSha256"] = BUILD.digest(self.archive.read_bytes())
        json_file(self.manifest_path, self.manifest)
        self.args = SimpleNamespace(archive=self.archive, manifest=self.manifest_path,
                                    expected_sha256=self.manifest["archiveSha256"])

    def retained(self, words=OLD_WORDS, player=None):
        assert (self.shared / "badwords.txt").read_bytes() == words
        for name, content in self.before.items():
            assert (self.previous / name).read_bytes() == content, name
        for path, content in self.older.items():
            assert path.read_bytes() == content
        for name, content in (player or self.player_files).items():
            assert (self.shared / name).read_bytes() == content, name
        assert (self.backups / "retained-snapshot.db").read_bytes() == b"fixture retained backup\n"
        assert (self.previous / "apps/server/data").is_symlink()
        assert (self.previous / "apps/server/data").resolve() == self.shared
        assert self.previous.is_dir() and self.release.is_dir()

    def stage(self, failed_check=None):
        def run_node(release, arguments):
            assert release == self.release
            data = release / "apps/server/data"
            assert data.is_dir() and not data.is_symlink()
            assert (data / "badwords.txt").read_bytes() == NEW_WORDS
            assert (self.shared / "badwords.txt").read_bytes() == OLD_WORDS
            assert (self.base / "current").resolve() == self.previous
            self.node_calls.append(arguments)
            if failed_check == len(self.node_calls):
                raise subprocess.CalledProcessError(1, ["fixture-node", *arguments])

        def version(command, **kwargs):
            assert command[:2] == [str(self.root / "fixture-node"), "-p"] and kwargs == {"text": True}
            return json.dumps({"node": "fixture-mocked", "icu": "fixture-mocked", "unicode": "fixture-mocked"})

        with ExitStack() as stack:
            stack.enter_context(patch.object(DEPLOY, "BASE", self.base))
            stack.enter_context(patch.object(DEPLOY, "NODE", self.root / "fixture-node"))
            stack.enter_context(patch.object(DEPLOY, "run_node", run_node))
            stack.enter_context(patch.object(DEPLOY.subprocess, "run", no_external))
            stack.enter_context(patch.object(DEPLOY.subprocess, "check_output", version))
            stack.enter_context(patch.object(DEPLOY.urllib.request, "urlopen", no_external))
            stack.enter_context(redirect_stdout(io.StringIO()))
            DEPLOY.stage(self.args)

    def activate(self, failure=None, player_write=False):
        health_count = 0

        def run(command, **kwargs):
            assert kwargs == {"check": True}
            allowed = (["nginx", "-t"], ["python3", "/usr/local/lib/czcit/backup_database.py"])
            assert command in allowed, "Unexpected release subprocess"
            self.events.append(("command", tuple(command)))
            if command == allowed[1]:
                write(self.backups / "fixture-online-snapshot.db", self.player_files["cziu.db"])

        def service(action):
            assert action in {"is-active", "stop", "start", "restart"}
            self.events.append(("service", action))
            if failure == "stop" and action == "stop":
                raise RuntimeError("Injected service stop failure")

        def healthy():
            nonlocal health_count
            health_count += 1
            current = (self.base / "current").resolve()
            words = (self.shared / "badwords.txt").read_bytes()
            self.events.append(("healthy", current, words))
            if health_count == 2 and player_write:
                write(self.shared / "cziu.db", b"fixture player state changed during activation\n")
                write(self.shared / "photos/new.png", b"fixture new player upload\n")
            if health_count == 2 and failure in {"health", "recovery"}:
                raise RuntimeError("Injected new-release health failure")
            if health_count == 3 and failure == "recovery":
                raise RuntimeError("Injected recovery health failure")

        def replace(source, destination):
            for path in (source, destination):
                assert Path(path).parent.resolve().is_relative_to(self.root)
            self.replacements.append((Path(source), Path(destination)))
            REAL_REPLACE(source, destination)

        def chown(path, _uid, _gid):
            assert Path(path).parent.resolve().is_relative_to(self.root)

        def write_text(path, content, *args, **kwargs):
            if failure == "record" and path == self.release / ".moderation-active.json":
                raise OSError("Injected activation-record I/O failure")
            return REAL_WRITE_TEXT(path, content, *args, **kwargs)

        with ExitStack() as stack:
            stack.enter_context(patch.object(DEPLOY, "BASE", self.base))
            stack.enter_context(patch.object(DEPLOY, "service", service))
            stack.enter_context(patch.object(DEPLOY, "healthy", healthy))
            stack.enter_context(patch.object(DEPLOY.subprocess, "run", run))
            stack.enter_context(patch.object(DEPLOY.subprocess, "check_output", no_external))
            stack.enter_context(patch.object(DEPLOY.urllib.request, "urlopen", no_external))
            stack.enter_context(patch.object(DEPLOY.os, "replace", replace))
            if not hasattr(os, "chown"):
                stack.enter_context(patch.object(DEPLOY.os, "chown", chown, create=True))
            stack.enter_context(patch.object(Path, "write_text", write_text))
            stack.enter_context(redirect_stdout(io.StringIO()))
            DEPLOY.activate()


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="czcit-text-release-fixture-")
        self.root = Path(self.temporary.name).resolve()
        assert self.root.is_relative_to(Path(tempfile.gettempdir()).resolve())

    def tearDown(self):
        self.temporary.cleanup()

    def fixture(self, name):
        return Fixture(self.root / name)

    def test_real_package_uses_git_baseline_and_exact_public_delta(self):
        root = self.root / "package-repository"
        root.mkdir()
        env = dict(os.environ, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)

        def git(*arguments):
            return subprocess.check_output([
                "git", "-c", "core.hooksPath=" + str(root / "disabled-fixture-hooks"),
                "-c", "commit.gpgSign=false", "-c", "user.name=Release fixture",
                "-c", "user.email=fixture@example.invalid", *arguments,
            ], cwd=root, env=env, text=True).strip()

        git("init", "--quiet", "-b", "fixture-baseline")
        git("config", "core.autocrlf", "false")
        git("config", "core.eol", "lf")
        before = baseline_files()
        for name, content in before.items():
            write(root / name, content)
        localized = "docs/中文夹具说明.md"
        write(root / localized, "非运行资料夹具\n".encode("utf-8"))
        git("add", "--", *sorted(before), localized)
        git("commit", "--quiet", "-m", "test(fixture): baseline")
        baseline = git("rev-parse", "HEAD")
        files = {name: ("fixture reviewed " + name).encode() for name in BUILD.CODE | BUILD.SUPPORT}
        files["apps/server/data/badwords.txt"] = NEW_WORDS
        for name, content in files.items():
            write(root / name, content)
        git("add", "--", *sorted(files))
        git("commit", "--quiet", "-m", "test(fixture): moderation delta")
        with patch.object(BUILD, "ROOT", root), patch.object(BUILD, "BASELINE", baseline):
            output = root / "output/release"
            result = BUILD.package(output)
            self.assertEqual(result["files"], 17)
            manifest = DEPLOY.manifest(Path(result["manifest"]))
            self.assertEqual(manifest["baselineCommit"], baseline)
            self.assertEqual(manifest["sourceCommit"], git("rev-parse", "HEAD"))
            with tarfile.open(result["archive"]) as archive:
                members = archive.getmembers()
                self.assertEqual({m.name for m in members}, DEPLOY.CODE | DEPLOY.SUPPORT | {DEPLOY.WORDS})
                self.assertTrue(all(m.isfile() and not m.name.startswith("apps/server/data/") for m in members))
                for member in members:
                    row = DEPLOY.records(manifest["files"])[member.name]
                    self.assertEqual(BUILD.digest(archive.extractfile(member).read()), row["sha256"])
            rejected(lambda: BUILD.package(output), "new directory")
            rejected(lambda: BUILD.package(self.root / "outside-output"), "output folder")
            changed = root / "apps/server/src/filter.ts"
            original = changed.read_bytes()
            changed.write_bytes(original + b"dirty")
            rejected(lambda: BUILD.package(root / "output/dirty"), "Commit tracked changes")
            changed.write_bytes(original)
            write(root / "packages/shared/src/index.ts", b"unreviewed runtime change")
            git("add", "--", "packages/shared/src/index.ts")
            git("commit", "--quiet", "-m", "test(fixture): unreviewed delta")
            rejected(lambda: BUILD.package(root / "output/unreviewed"), "thirteen reviewed")
            self.assertFalse((root / "output/dirty").exists())
            self.assertFalse((root / "output/unreviewed").exists())

    def test_manifest_rejects_traversal_duplicates_and_shared_data(self):
        fixture = self.fixture("manifest")
        DEPLOY.manifest(fixture.manifest_path)
        for unsafe in ("../outside", "/outside", "apps\\server\\src\\filter.ts"):
            with self.subTest(path=unsafe):
                rejected(lambda: DEPLOY.records([BUILD.record(unsafe, b"x")]), "Invalid manifest")
        rejected(lambda: DEPLOY.records([BUILD.record("safe", b"x")] * 2), "Duplicate")
        m = json.loads(json.dumps(fixture.manifest))
        m["previousFiles"].append(BUILD.record("apps/server/data/cziu.db", b"private fixture"))
        json_file(fixture.manifest_path, m)
        rejected(lambda: DEPLOY.manifest(fixture.manifest_path), "non-runtime data")
        m = json.loads(json.dumps(fixture.manifest))
        m["files"].append(BUILD.record("apps/server/data/badwords.txt", NEW_WORDS))
        json_file(fixture.manifest_path, m)
        rejected(lambda: DEPLOY.manifest(fixture.manifest_path), "exact reviewed")

    def test_stage_isolates_words_and_retains_every_old_release(self):
        fixture = self.fixture("stage")
        fixture.stage()
        self.assertEqual(fixture.node_calls, [
            ["node_modules/typescript/bin/tsc", "-p", "apps/server/tsconfig.json"],
            ["--import", "tsx", "apps/server/scripts/check-word-filter.ts"],
            ["--import", "tsx", "apps/server/scripts/check-text-moderation-http-ws.ts"],
        ])
        fixture.retained()
        self.assertEqual((fixture.base / "current").resolve(), fixture.previous)
        self.assertFalse((fixture.release / "apps/server/data").is_symlink())
        self.assertEqual((fixture.release / "apps/server/data/badwords.txt").read_bytes(), NEW_WORDS)
        state = json.loads((fixture.release / ".moderation-staged-ok.json").read_text())
        self.assertEqual(state["wordsSha256"], hashlib.sha256(NEW_WORDS).hexdigest())
        self.assertEqual(state["oldWordsSha256"], hashlib.sha256(OLD_WORDS).hexdigest())
        DEPLOY.verify(fixture.release, fixture.manifest["files"])
        rejected(fixture.stage)
        fixture.retained()

    def test_stage_rejects_archive_tampering_and_mismatched_static_commit(self):
        for case in ("digest", "content", "symbolic-member", "hard-member", "traversal", "static-commit", "baseline"):
            with self.subTest(case=case):
                fixture = self.fixture(case)
                if case == "digest":
                    fixture.args.expected_sha256 = "0" * 64
                elif case == "content":
                    fixture.rearchive(tamper=DEPLOY.WORDS)
                elif case in {"symbolic-member", "hard-member"}:
                    fixture.rearchive(link=tarfile.SYMTYPE if case == "symbolic-member" else tarfile.LNKTYPE)
                elif case == "traversal":
                    fixture.rearchive(traversal=True)
                elif case == "static-commit":
                    fixture.static["sourceCommit"] = "c" * 40
                    json_file(fixture.release / ".route-release-manifest.json", fixture.static)
                else:
                    write(fixture.release / "package.json", b"tampered baseline")
                rejected(fixture.stage)
                fixture.retained()
                self.assertFalse(fixture.node_calls)
                self.assertFalse((fixture.release / ".moderation-staged-ok.json").exists())
                self.assertEqual((fixture.base / "current").resolve(), fixture.previous)

    def test_failed_node_validation_cannot_create_staged_evidence_or_change_shared_words(self):
        for check in (1, 2, 3):
            with self.subTest(check=check):
                fixture = self.fixture("failed-check-" + str(check))
                with self.assertRaises(subprocess.CalledProcessError):
                    fixture.stage(failed_check=check)
                fixture.retained()
                self.assertEqual(len(fixture.node_calls), check)
                self.assertFalse((fixture.release / ".moderation-staged-ok.json").exists())
                self.assertFalse((fixture.release / ".moderation-release-manifest.json").exists())
                self.assertFalse((fixture.release / "apps/server/data").is_symlink())
                self.assertEqual((fixture.release / "apps/server/data/badwords.txt").read_bytes(), NEW_WORDS)
                self.assertEqual((fixture.base / "current").resolve(), fixture.previous)

    def test_stage_rejects_parent_root_dependency_and_dangling_evidence_links(self):
        fixture = self.fixture("safe-path")
        outside = self.root / "outside"
        write(outside / "equal.txt", b"same bytes")
        (fixture.release / "parent-link").symlink_to(outside, target_is_directory=True)
        rejected(lambda: DEPLOY.safe_file(fixture.release, "parent-link/equal.txt"), "symbolic link")
        linked_root = self.root / "root-link"
        linked_root.symlink_to(fixture.release, target_is_directory=True)
        rejected(lambda: DEPLOY.verify(linked_root, fixture.manifest["previousFiles"]), "root")
        for case in ("manifest", "state", "words-parent", "static-parent", "dependency"):
            with self.subTest(case=case):
                fixture = self.fixture("links-" + case)
                if case in {"manifest", "state"}:
                    name = ".moderation-release-manifest.json" if case == "manifest" else ".moderation-staged-ok.json"
                    (fixture.release / name).symlink_to(outside / (case + "-dangling.json"))
                elif case == "words-parent":
                    (fixture.release / ".moderation-stage").symlink_to(outside, target_is_directory=True)
                elif case == "static-parent":
                    client = fixture.release / "apps/client"
                    target = fixture.root / "client-outside"
                    client.rename(target)
                    client.symlink_to(target, target_is_directory=True)
                else:
                    dependency = fixture.release / "node_modules/@cziu/shared"
                    dependency.unlink()
                    dependency.symlink_to(fixture.previous / "packages/shared", target_is_directory=True)
                rejected(fixture.stage)
                fixture.retained()
                self.assertFalse(fixture.node_calls)
        self.assertEqual((outside / "equal.txt").read_bytes(), b"same bytes")
        self.assertFalse((outside / "manifest-dangling.json").exists())
        self.assertFalse((outside / "state-dangling.json").exists())

    def test_activate_rejects_changed_words_state_runtime_and_paths_before_backup(self):
        cases = ("candidate-link", "shared-link", "candidate-content", "staged-content", "state-hash",
                 "runtime", "static-commit", "isolated-exists", "isolated-link", "active-exists",
                 "active-link", "backups-link")
        for case in cases:
            with self.subTest(case=case):
                fixture = self.fixture("activate-reject-" + case)
                fixture.stage()
                if case in {"candidate-link", "shared-link"}:
                    target = fixture.root / "outside-equal.txt"
                    content = NEW_WORDS if case == "candidate-link" else OLD_WORDS
                    write(target, content)
                    words = fixture.release / "apps/server/data/badwords.txt" if case == "candidate-link" else fixture.shared / "badwords.txt"
                    words.unlink()
                    words.symlink_to(target)
                elif case in {"candidate-content", "staged-content"}:
                    path = "apps/server/data/badwords.txt" if case == "candidate-content" else DEPLOY.WORDS
                    write(fixture.release / path, b"tampered candidate words")
                elif case == "state-hash":
                    path = fixture.release / ".moderation-staged-ok.json"
                    state = json.loads(path.read_text())
                    state["wordsSha256"] = "0" * 64
                    json_file(path, state)
                elif case == "runtime":
                    write(fixture.release / "package.json", b"tampered unchanged runtime")
                elif case == "static-commit":
                    fixture.static["sourceCommit"] = "c" * 40
                    json_file(fixture.release / ".route-release-manifest.json", fixture.static)
                elif case in {"isolated-exists", "isolated-link"}:
                    path = fixture.release / ".moderation-stage/isolated-data"
                    if case == "isolated-exists":
                        path.mkdir()
                        write(path / "retained.txt", b"do not overwrite")
                    else:
                        path.symlink_to(fixture.root / "dangling-isolated", target_is_directory=True)
                elif case in {"active-exists", "active-link"}:
                    path = fixture.release / ".moderation-active.json"
                    if case == "active-exists":
                        write(path, b"retained activation evidence")
                    else:
                        path.symlink_to(fixture.root / "dangling-active.json")
                else:
                    target = fixture.root / "outside-backups"
                    fixture.backups.rename(target)
                    fixture.backups.symlink_to(target, target_is_directory=True)
                rejected(fixture.activate)
                self.assertEqual((fixture.base / "current").resolve(), fixture.previous)
                self.assertFalse(fixture.events, "Rejected activation performed an external preflight or backup")
                self.assertFalse(fixture.replacements)
                self.assertEqual((fixture.shared / "cziu.db").read_bytes(), fixture.player_files["cziu.db"])

    def test_actual_word_replace_retains_metadata_and_refuses_pending_links(self):
        fixture = self.fixture("atomic")
        stat = (fixture.shared / "badwords.txt").stat()
        chown = patch.object(DEPLOY.os, "chown", lambda *_args: None, create=True) if not hasattr(os, "chown") else ExitStack()
        with chown:
            DEPLOY.replace_words(fixture.shared, NEW_WORDS, stat, "fixture-next")
            changed_stat = (fixture.shared / "badwords.txt").stat()
            if os.name == "posix":
                self.assertEqual((changed_stat.st_mode & 0o777, changed_stat.st_uid, changed_stat.st_gid),
                                 (stat.st_mode & 0o777, stat.st_uid, stat.st_gid))
            DEPLOY.replace_words(fixture.shared, OLD_WORDS, stat, "fixture-restore")
            pending = fixture.shared / "badwords.r53-blocked"
            outside = fixture.root / "pending-outside.txt"
            write(outside, b"retained outside fixture word target")
            pending.symlink_to(outside)
            rejected(lambda: DEPLOY.replace_words(fixture.shared, NEW_WORDS, stat, "blocked"), exceptions=(FileExistsError,))
            self.assertEqual(outside.read_bytes(), b"retained outside fixture word target")
        fixture.retained()

    @unittest.skipUnless(NATIVE_POSIX, "POSIX directory-symlink os.replace must be tested natively on Linux")
    def test_actual_atomic_switch_refuses_pending_links(self):
        fixture = self.fixture("atomic-switch")
        DEPLOY.switch(fixture.base, fixture.release, "fixture-next")
        self.assertEqual((fixture.base / "current").resolve(), fixture.release)
        DEPLOY.switch(fixture.base, fixture.previous, "fixture-restore")
        pending = fixture.base / "current.r53-moderation-blocked"
        pending.symlink_to(fixture.root / "dangling-current", target_is_directory=True)
        rejected(lambda: DEPLOY.switch(fixture.base, fixture.release, "blocked"), "pending authority")
        self.assertEqual((fixture.base / "current").resolve(), fixture.previous)
        fixture.retained()

    @unittest.skipUnless(NATIVE_POSIX, "Successful release activation requires native POSIX symlink replacement and chown")
    def test_activate_success_preserves_old_code_backups_and_player_data(self):
        fixture = self.fixture("success")
        fixture.stage()
        fixture.activate()
        fixture.retained(words=NEW_WORDS)
        self.assertEqual((fixture.base / "current").resolve(), fixture.release)
        self.assertEqual((fixture.release / "apps/server/data").resolve(), fixture.shared)
        self.assertEqual((fixture.release / ".moderation-stage/isolated-data/badwords.txt").read_bytes(), NEW_WORDS)
        result = json.loads((fixture.release / ".moderation-active.json").read_text())
        self.assertEqual(result["sourceCommit"], COMMIT)
        backup = Path(result["wordsBackup"])
        self.assertEqual(backup.read_bytes(), OLD_WORDS)
        if os.name == "posix":
            self.assertEqual(backup.stat().st_mode & 0o777, 0o600)
        self.assertEqual([e[1] for e in fixture.events if e[0] == "service"], ["is-active", "stop", "start"])
        self.assertEqual([e[1:] for e in fixture.events if e[0] == "healthy"],
                         [(fixture.previous, OLD_WORDS), (fixture.release, NEW_WORDS)])
        self.assertEqual([destination for _, destination in fixture.replacements],
                         [fixture.shared / "badwords.txt", fixture.base / "current"])

    @unittest.skipUnless(NATIVE_POSIX, "Rollback requires native POSIX symlink replacement and chown")
    def test_health_record_stop_and_recovery_failures_restore_code_and_words_without_restoring_players(self):
        for failure in ("health", "record", "stop", "recovery"):
            with self.subTest(failure=failure):
                fixture = self.fixture("rollback-" + failure)
                fixture.stage()
                with self.assertRaisesRegex(RuntimeError, "needs inspection" if failure == "recovery" else "r52 authority and original word list restored"):
                    fixture.activate(failure=failure, player_write=failure != "stop")
                self.assertEqual((fixture.base / "current").resolve(), fixture.previous)
                player = dict(fixture.player_files)
                if failure != "stop":
                    player["cziu.db"] = b"fixture player state changed during activation\n"
                    player["photos/new.png"] = b"fixture new player upload\n"
                fixture.retained(player=player)
                self.assertEqual((fixture.release / ".moderation-stage/isolated-data/badwords.txt").read_bytes(), NEW_WORDS)
                self.assertFalse((fixture.release / ".moderation-active.json").exists())
                backups = list(fixture.backups.glob("badwords-before-r53-*.txt"))
                self.assertEqual(len(backups), 1)
                self.assertEqual(backups[0].read_bytes(), OLD_WORDS)
                commands = [e[1] for e in fixture.events if e[0] == "command"]
                self.assertEqual(commands, [("nginx", "-t"), ("python3", "/usr/local/lib/czcit/backup_database.py")])
                services = [e[1] for e in fixture.events if e[0] == "service"]
                self.assertEqual(services, ["is-active", "stop", "restart"] if failure == "stop" else ["is-active", "stop", "start", "restart"])
                observations = [e[1:] for e in fixture.events if e[0] == "healthy"]
                self.assertEqual(observations, [(fixture.previous, OLD_WORDS), (fixture.previous, OLD_WORDS)] if failure == "stop" else
                                 [(fixture.previous, OLD_WORDS), (fixture.release, NEW_WORDS), (fixture.previous, OLD_WORDS)])
                self.assertEqual((fixture.backups / "fixture-online-snapshot.db").read_bytes(), fixture.player_files["cziu.db"])


def main():
    global BUILD, DEPLOY
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-posix", action="store_true", help="Fail unless symlinks, os.replace and chown are native POSIX operations")
    args = parser.parse_args()
    if args.require_posix and (os.name != "posix" or not hasattr(os, "chown")):
        parser.error("--require-posix needs a POSIX runtime with native os.chown")
    sys.dont_write_bytecode = True
    BUILD = load("text_moderation_package_fixture", DIRECTORY / "package_text_moderation.py")
    DEPLOY = load("text_moderation_deploy_fixture", DIRECTORY / "deploy_text_moderation.py")
    with tempfile.TemporaryDirectory(prefix="czcit-text-release-capability-") as temporary:
        root = Path(temporary).resolve()
        assert root.is_relative_to(Path(tempfile.gettempdir()).resolve())
        target = root / "target"
        target.mkdir()
        try:
            (root / "link").symlink_to(target, target_is_directory=True)
        except OSError as error:
            raise RuntimeError("Release fixtures require native directory symlink permission") from error
    print("Temporary fixtures only; Node, nginx, systemctl, health and database-backup commands are mocked.")
    print("Native filesystem symlinks, rename, fsync and file os.replace; " +
          ("native directory-link replacement, chown and POSIX permissions." if NATIVE_POSIX else
           "chown stubbed; POSIX directory-link activation and rollback groups skipped."))
    result = unittest.TextTestRunner(verbosity=2, stream=sys.stdout).run(unittest.defaultTestLoader.loadTestsFromTestCase(ReleaseTests))
    summary = {"groups": result.testsRun, "failures": len(result.failures), "errors": len(result.errors),
               "skipped": len(result.skipped), "platform": os.name, "nativeSymlinkAndFileReplace": True,
               "nativePosixActivationAndRollback": NATIVE_POSIX, "nativeChown": NATIVE_POSIX,
               "externalServicesMocked": True}
    print(json.dumps(summary, sort_keys=True))
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
