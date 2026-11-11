"""Rehearse an r48 snapshot upgrade locally on the source host; never open the live database.

Run as root: python3 verify_snapshot_migration.py RELEASE SNAPSHOT NEW_WORKSPACE
SNAPSHOT must resolve inside /srv/czcit/backups. NEW_WORKSPACE must not exist and
must be outside shared data, backups and the release. Output contains no row data,
credentials, hashes or server logs. The private rehearsal directory is retained.
"""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.request


ACCOUNT_COLUMNS = (
    "id", "user", "name", "gender", "title", "created", "stamps",
    "banned_until", "ban_reason", "muted_until", "mute_reason", "role", "rep",
    "credit", "rep_day", "rep_today", "login_day", "active_day", "active_sec",
    "credit_day", "coins", "hunger", "bag", "found", "quest_day", "quests",
    "exploration", "quest_total", "sem", "fishing",
)
PROTECTED_TABLES = (
    "follows", "relations", "clubs", "club_members", "club_standins", "account_looks",
    "wonder_pre", "wonder_saves", "wonder_ends", "wonder_enrollment", "wonder_tickets",
    "dorm_room_numbers", "dorm_room_number_history",
)
EMPTY_REQUIRED = ("farm_accounts", "farm_plots", "farm_orders", "registration_gifts",
                  "invitation_codes", "invitation_referrals", "story_flags")


class VerificationError(Exception):
    def __init__(self, table=""):
        self.table = table


def quoted(name):
    return '"' + name.replace('"', '""') + '"'


def tables(db):
    return {row[0] for row in db.execute("select name from sqlite_master where type='table'")}


def columns(db, table):
    return [row[1] for row in db.execute("pragma table_info(" + quoted(table) + ")")]


def fingerprint(db, table, selected):
    if table not in tables(db) or not set(selected).issubset(columns(db, table)):
        raise VerificationError(table)
    hashes = []
    for row in db.execute("select " + ",".join(map(quoted, selected)) + " from " + quoted(table)):
        # Preserve types, blobs and duplicate rows without logging their values.
        values = [(type(value).__name__, value.hex() if isinstance(value, bytes) else value) for value in row]
        encoded = json.dumps(values, ensure_ascii=True, separators=(",", ":")).encode("utf-8")
        hashes.append(hashlib.sha256(encoded).digest())
    return len(hashes), hashlib.sha256(b"".join(sorted(hashes))).digest()


def read_only(path):
    return sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=30)


def snapshot_fingerprints(path):
    with closing(read_only(path)) as db:
        available = tables(db)
        if not set(ACCOUNT_COLUMNS).issubset(columns(db, "accounts")):
            raise VerificationError("accounts")
        projections = {"accounts": ACCOUNT_COLUMNS}
        projections.update({name: tuple(columns(db, name)) for name in PROTECTED_TABLES if name in available})
        return projections, {name: fingerprint(db, name, fields) for name, fields in projections.items()}


def verify_empty(db):
    available = tables(db)
    if not set(EMPTY_REQUIRED).issubset(available):
        raise VerificationError(next(name for name in EMPTY_REQUIRED if name not in available))
    selected = sorted(name for name in available if name.startswith("farm_") or name in EMPTY_REQUIRED)
    for name in selected:
        if db.execute("select 1 from " + quoted(name) + " limit 1").fetchone():
            raise VerificationError(name)


def verify_database(path, projections, expected, lifetime_expected=None):
    with closing(read_only(path)) as db:
        if db.execute("pragma quick_check").fetchall() != [("ok",)]:
            raise VerificationError("sqlite")
        for name, fields in projections.items():
            if fingerprint(db, name, fields) != expected[name]:
                raise VerificationError(name)
        verify_empty(db)
        if "lifetime_online_sec" not in columns(db, "accounts"):
            raise VerificationError("accounts")
        if lifetime_expected is None:
            if db.execute("select 1 from accounts where lifetime_online_sec<>max(0,active_sec) limit 1").fetchone():
                raise VerificationError("accounts")
        lifetime = fingerprint(db, "accounts", ("id", "lifetime_online_sec"))
        if lifetime_expected is not None and lifetime != lifetime_expected:
            raise VerificationError("accounts")
        # All newly introduced tables are compared across the second startup. The
        # first startup may legitimately seed shared daily-completion receipts.
        new_state = {
            name: (tuple(columns(db, name)), fingerprint(db, name, columns(db, name)))
            for name in tables(db) if name not in projections and not name.startswith("sqlite_")
            and name not in ("sessions", "band_settings")
        }
        return lifetime, new_state


def start_and_stop(release, workspace, database, account, node):
    # Read-only verification can create SQLite shared-memory sidecars; keep the
    # isolated files writable by the unprivileged server on every restart.
    for artifact in (database, Path(str(database) + '-wal'), Path(str(database) + '-shm')):
        if artifact.exists():
            os.chown(artifact, account.pw_uid, account.pw_gid)
            os.chmod(artifact, 0o600)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = {
        "PATH": "/opt/czcit-node/bin:/usr/local/bin:/usr/bin:/bin", "HOME": str(workspace), "USER": "cziu", "LOGNAME": "cziu", "LANG": "C.UTF-8",
        "PORT": str(port), "BIND_HOST": "127.0.0.1", "DB_FILE": str(database),
        "ADMIN_TOKEN": os.urandom(32).hex(), "LOG_DIR": str(workspace / "logs"),
        "PHOTO_DIR": str(workspace / "photos"), "BAND_MUSIC_DIR": str(workspace / "music"),
        "STUDENT_ROSTER_FILE": str(workspace / "no-student-roster.json"),
    }
    process = subprocess.Popen(
        [node, "--import", "tsx", "apps/server/src/main.ts"], cwd=release, env=env,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        user=account.pw_uid, group=account.pw_gid, extra_groups=[], start_new_session=True,
    )
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise VerificationError("startup")
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/campus/api/health", timeout=1) as response:
                    health = json.loads(response.read(65536))
                    if response.status == 200 and health.get("ok") is True and health.get("online") == 0:
                        if process.poll() is not None:
                            raise VerificationError("startup")
                        return
            except (OSError, ValueError):
                pass
            time.sleep(0.1)
        raise VerificationError("health")
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait(timeout=5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("workspace", type=Path)
    args = parser.parse_args()
    stage = "setup"
    try:
        import pwd
        if os.geteuid() != 0:
            raise VerificationError("permissions")
        os.umask(0o077)
        release = args.release.resolve(strict=True)
        backup_root = Path("/srv/czcit/backups").resolve(strict=True)
        snapshot = args.snapshot.resolve(strict=True)
        workspace = args.workspace.parent.resolve(strict=True) / args.workspace.name
        base = Path("/srv/czcit").resolve(strict=True)
        if not release.is_dir() or not (release / "apps/server/src/main.ts").is_file():
            raise VerificationError("release")
        if not snapshot.is_file() or not snapshot.is_relative_to(backup_root):
            raise VerificationError("snapshot")
        if args.workspace.exists() or args.workspace.is_symlink() or not workspace.is_relative_to(base):
            raise VerificationError("workspace")
        if any(workspace.is_relative_to(path) or path.is_relative_to(workspace) for path in (base / "shared", backup_root, release)):
            raise VerificationError("workspace")
        account = pwd.getpwnam("cziu")
        preferred_node = Path("/opt/czcit-node/bin/node")
        node = str(preferred_node) if preferred_node.is_file() and os.access(preferred_node, os.X_OK) else shutil.which("node", path="/opt/czcit-node/bin:/usr/local/bin:/usr/bin:/bin")
        if not node:
            raise VerificationError("node")
        workspace.mkdir(mode=0o700)
        database = workspace / "rehearsal.db"
        stage = "copy_snapshot"
        # Read the already-consistent private backup only; never follow the live DB path.
        with closing(read_only(snapshot)) as source, closing(sqlite3.connect(database)) as target:
            source.backup(target)
        projections, expected = snapshot_fingerprints(database)
        with closing(read_only(database)) as db:
            if "lifetime_online_sec" in columns(db, "accounts"):
                raise VerificationError("snapshot_not_r48")
            for name in EMPTY_REQUIRED:
                if name in tables(db) and db.execute("select 1 from " + quoted(name) + " limit 1").fetchone():
                    raise VerificationError(name)
        os.chown(workspace, account.pw_uid, account.pw_gid)
        for artifact in (database, Path(str(database) + '-wal'), Path(str(database) + '-shm')):
            if artifact.exists():
                os.chown(artifact, account.pw_uid, account.pw_gid)
                os.chmod(artifact, 0o600)
        stage = "first_start"
        start_and_stop(release, workspace, database, account, node)
        stage = "first_compare"
        lifetime, first_new_state = verify_database(database, projections, expected)
        stage = "second_start"
        start_and_stop(release, workspace, database, account, node)
        stage = "second_compare"
        _, second_new_state = verify_database(database, projections, expected, lifetime)
        if first_new_state != second_new_state:
            changed = sorted(name for name in set(first_new_state) | set(second_new_state) if first_new_state.get(name) != second_new_state.get(name))
            raise VerificationError(changed[0])
        print(json.dumps({"ok": True, "starts": 2, "old_tables_unchanged": sorted(projections), "new_farm_gifts_story_empty": True, "invitation_time_preserved": True, "idempotent": True}))
        return 0
    except Exception as error:
        # Do not print exception text/tracebacks: SQLite and process errors can contain data.
        print(json.dumps({"ok": False, "stage": stage, "error": type(error).__name__, "table": getattr(error, "table", "")}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
