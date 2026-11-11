"""Stage the r53 authority behind its new static release; atomically switch code and the public word list."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tarfile
import time
import urllib.request


BASE = Path("/srv/czcit")
NODE = Path("/opt/czcit-node/bin/node")
PREVIOUS = "routes-r52"
RELEASE = "routes-r53"
WORDS = ".moderation-stage/badwords.txt"
CODE = {
    "apps/server/src/api-band.ts", "apps/server/src/api-play.ts", "apps/server/src/api.ts",
    "apps/server/src/band.ts", "apps/server/src/farming.ts", "apps/server/src/farmingProduction.ts",
    "apps/server/src/filter.ts", "apps/server/src/game.ts", "apps/server/src/inventory.ts",
    "apps/server/src/main.ts", "apps/server/src/playerText.ts", "apps/server/src/stalls.ts",
    "packages/shared/src/clubs.ts",
}
SUPPORT = {"apps/server/scripts/check-word-filter.ts", "apps/server/scripts/check-text-moderation-http-ws.ts",
           "docs/licenses/Sensitive-lexicon-MIT.txt"}
FIXED = {"package.json", "package-lock.json", "apps/client/package.json", "apps/server/package.json",
         "apps/server/tsconfig.json", "packages/shared/package.json", "packages/shared/classes.json"}
PREFIXES = ("apps/server/src/", "packages/shared/src/", "apps/client/public/campus/")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def safe_file(root, relative):
    p = PurePosixPath(relative)
    if p.is_absolute() or ".." in p.parts or "\\" in relative:
        raise ValueError("Invalid release path")
    target = root / relative
    cursor = target
    while cursor != root:
        if cursor.is_symlink():
            raise ValueError("Release write or verification crosses a symbolic link")
        cursor = cursor.parent
    if not target.resolve().is_relative_to(root.resolve(strict=True)):
        raise ValueError("Release path escaped its root")
    return target


def records(rows):
    values = {r["path"]: r for r in rows}
    if len(values) != len(rows):
        raise ValueError("Duplicate manifest paths")
    for path, row in values.items():
        p = PurePosixPath(path)
        if p.is_absolute() or ".." in p.parts or "\\" in path or not isinstance(row["bytes"], int) or row["bytes"] < 0:
            raise ValueError("Invalid manifest path or size")
        if not re.fullmatch(r"[0-9a-f]{64}", row["sha256"]):
            raise ValueError("Invalid manifest digest")
    return values


def manifest(path):
    m = json.loads(path.read_text(encoding="utf-8"))
    if m["format"] != "campus-text-moderation-v1" or m["release"] != "r53" or m["previous"] != PREVIOUS:
        raise ValueError("Unexpected moderation release")
    if not re.fullmatch(r"[0-9a-f]{40}", m["sourceCommit"]) or not re.fullmatch(r"[0-9a-f]{64}", m["archiveSha256"]):
        raise ValueError("Invalid source or archive identity")
    if set(records(m["files"])) != CODE | SUPPORT | {WORDS}:
        raise ValueError("Authority archive exceeds its exact reviewed file list")
    prior = records(m["previousFiles"])
    if not FIXED.issubset(prior) or not (CODE - {"apps/server/src/playerText.ts"}).issubset(prior):
        raise ValueError("Missing baseline runtime files")
    if any(p not in FIXED and not p.startswith(PREFIXES) for p in prior):
        raise ValueError("Baseline attempts to inspect non-runtime data")
    return m


def verify(root, rows):
    if root.is_symlink():
        raise ValueError("Verification root must not be a symbolic link")
    root = root.resolve(strict=True)
    for path, row in records(rows).items():
        file = safe_file(root, path)
        if not file.is_file() or file.stat().st_size != row["bytes"] or digest(file) != row["sha256"]:
            raise ValueError("Runtime hash mismatch: " + path)


def verify_static(release):
    path = safe_file(release, ".route-release-manifest.json")
    m = json.loads(path.read_text(encoding="utf-8"))
    if m["format"] != "campus-route-release-v1" or m["release"] != "r53":
        raise ValueError("The r53 immutable static release must be staged first")
    if not re.fullmatch(r"[0-9a-f]{40}", m["sourceCommit"]):
        raise ValueError("Invalid staged static source identity")
    rows = records(m["files"])
    if not {"index.html", "route-boot.js", "route-probe.bin", m["entry"]["module"], *m["entry"]["css"]}.issubset(rows):
        raise ValueError("Incomplete r53 static release")
    dist = safe_file(release, "apps/client/dist")
    verify(dist, m["files"])
    html = (dist / "index.html").read_text(encoding="utf-8")
    if "https://jp.czcit.online:9443/releases/r53/" not in html:
        raise ValueError("Static page does not use the fixed r53 assets")
    return m


def layout():
    base = BASE.resolve(strict=True)
    previous, release = base / "releases" / PREVIOUS, base / "releases" / RELEASE
    shared = base / "shared/data"
    if not (base / "current").is_symlink() or (base / "current").resolve(strict=True) != previous:
        raise ValueError("Current authority is not the reviewed r52 release")
    for path in (previous, release, shared):
        if path.is_symlink() or not path.is_dir() or path.resolve(strict=True) != path:
            raise ValueError("Unexpected release/shared directory")
    if not (previous / "apps/server/data").is_symlink() or (previous / "apps/server/data").resolve(strict=True) != shared:
        raise ValueError("Previous authority does not use the existing shared data directory")
    if (release / "node_modules").is_symlink() or (release / "node_modules/@cziu/shared").resolve(strict=True) != release / "packages/shared":
        raise ValueError("Dependencies do not resolve the new release's shared source")
    return base, previous, release, shared


def private_words(release, shared):
    data = release / "apps/server/data"
    if not data.is_symlink() or data.resolve(strict=True) != shared:
        raise ValueError("Staged data link changed unexpectedly")
    old_words = shared / "badwords.txt"
    if old_words.is_symlink() or not old_words.is_file():
        raise ValueError("Expected existing public word list")
    data.unlink()  # Only the verified new-release link, never the shared directory.
    data.mkdir(mode=0o755)
    shutil.copy2(release / WORDS, data / "badwords.txt")
    return old_words


def run_node(release, arguments):
    env = dict(os.environ)
    env["PATH"] = str(NODE.parent) + os.pathsep + env.get("PATH", "")
    subprocess.run([str(NODE), *arguments], cwd=release, env=env, check=True)


def stage(args):
    _, previous, release, shared = layout()
    static_manifest = verify_static(release)
    m = manifest(args.manifest)
    if static_manifest["sourceCommit"] != m["sourceCommit"]:
        raise ValueError("Static and authority releases must use the same reviewed commit")
    if not re.fullmatch(r"[0-9a-f]{64}", args.expected_sha256) or digest(args.archive) != args.expected_sha256 or args.expected_sha256 != m["archiveSha256"]:
        raise ValueError("Uploaded authority archive digest differs")
    verify(previous, m["previousFiles"])
    verify(release, m["previousFiles"])
    saved_manifest = safe_file(release, ".moderation-release-manifest.json")
    saved_state = safe_file(release, ".moderation-staged-ok.json")
    if saved_state.exists():
        raise ValueError("Refusing to restage an already validated authority")
    expected = records(m["files"])
    with tarfile.open(args.archive) as archive:
        members = archive.getmembers()
        if len(members) != len(expected) or {p.name for p in members} != set(expected):
            raise ValueError("Authority archive member list differs")
        for p in members:
            data = archive.extractfile(p).read() if p.isfile() else None
            if data is None or len(data) != expected[p.name]["bytes"] or hashlib.sha256(data).hexdigest() != expected[p.name]["sha256"]:
                raise ValueError("Invalid authority archive member")
        for p in members:
            target = safe_file(release, p.name)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(p).read())
            target.chmod(0o644)
    verify(release, m["files"])
    old_words = shared / "badwords.txt"
    if old_words.is_symlink() or not old_words.is_file():
        raise ValueError("Expected existing public word list")
    old_digest = digest(old_words)
    private_words(release, shared)
    run_node(release, ["node_modules/typescript/bin/tsc", "-p", "apps/server/tsconfig.json"])
    run_node(release, ["--import", "tsx", "apps/server/scripts/check-word-filter.ts"])
    run_node(release, ["--import", "tsx", "apps/server/scripts/check-text-moderation-http-ws.ts"])
    if digest(old_words) != old_digest:
        raise ValueError("The shared word list changed while staging")
    versions = json.loads(subprocess.check_output([str(NODE), "-p", "JSON.stringify({node:process.versions.node,icu:process.versions.icu,unicode:process.versions.unicode})"], text=True))
    shutil.copy2(args.manifest, saved_manifest)
    state = {"sourceCommit": m["sourceCommit"], "oldWordsSha256": old_digest,
             "wordsSha256": expected[WORDS]["sha256"], "runtime": versions, "wordGroups": 7, "httpWsGroups": 12}
    saved_state.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"staged": str(release), **state}))


def service(action):
    subprocess.run(["systemctl", action, "czcit"], check=True)


def healthy():
    last = None
    for _ in range(30):
        try:
            with urllib.request.urlopen("http://127.0.0.1:8787/campus/api/health", timeout=3) as response:
                if json.load(response).get("ok") is True:
                    service("is-active")
                    return
        except Exception as error:
            last = error
        time.sleep(1)
    raise RuntimeError("Authority health did not recover") from last


def switch(base, destination, label):
    pending = base / ("current.r53-moderation-" + label)
    if pending.exists() or pending.is_symlink():
        raise ValueError("Existing pending authority link")
    pending.symlink_to(destination, target_is_directory=True)
    os.replace(pending, base / "current")


def replace_words(shared, content, stat, label):
    pending = shared / ("badwords.r53-" + label)
    with pending.open("xb") as output:
        output.write(content)
        output.flush()
        os.fsync(output.fileno())
    pending.chmod(stat.st_mode & 0o777)
    os.chown(pending, stat.st_uid, stat.st_gid)
    os.replace(pending, shared / "badwords.txt")


def activate():
    base, previous, release, shared = layout()
    m = manifest(safe_file(release, ".moderation-release-manifest.json"))
    state = json.loads(safe_file(release, ".moderation-staged-ok.json").read_text(encoding="utf-8"))
    if state["sourceCommit"] != m["sourceCommit"] or state["wordGroups"] != 7 or state["httpWsGroups"] != 12:
        raise ValueError("Missing successful staged moderation validation")
    if state["wordsSha256"] != records(m["files"])[WORDS]["sha256"]:
        raise ValueError("Validated word list differs from the released candidate")
    verify(previous, m["previousFiles"])
    verify(release, m["files"])
    unchanged = [r for r in m["previousFiles"] if r["path"] not in CODE]
    verify(release, unchanged)
    if verify_static(release)["sourceCommit"] != m["sourceCommit"]:
        raise ValueError("Static and authority release identities differ")
    data = release / "apps/server/data"
    if data.is_symlink() or not data.is_dir() or {p.name for p in data.iterdir()} != {"badwords.txt"}:
        raise ValueError("Expected isolated candidate data directory")
    if (data / "badwords.txt").is_symlink() or not (data / "badwords.txt").is_file():
        raise ValueError("Isolated candidate word list must be a regular file")
    words = shared / "badwords.txt"
    if words.is_symlink() or not words.is_file():
        raise ValueError("Current public word list is not a regular file")
    if digest(data / "badwords.txt") != state["wordsSha256"] or digest(words) != state["oldWordsSha256"]:
        raise ValueError("Candidate or current public word list changed")
    backups = base / "backups"
    if backups.is_symlink() or not backups.is_dir() or not backups.resolve(strict=True).is_relative_to(base):
        raise ValueError("Unexpected backup directory")
    isolated = safe_file(release, ".moderation-stage/isolated-data")
    if isolated.exists():
        raise ValueError("Refusing to overwrite isolated validation data")
    saved_active = safe_file(release, ".moderation-active.json")
    if saved_active.exists():
        raise ValueError("Refusing to overwrite a prior activation record")
    subprocess.run(["nginx", "-t"], check=True)
    service("is-active")
    healthy()
    subprocess.run(["python3", "/usr/local/lib/czcit/backup_database.py"], check=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    old_stat, old_content = words.stat(), words.read_bytes()
    backup = backups / ("badwords-before-r53-" + stamp + ".txt")
    with backup.open("xb") as output:
        output.write(old_content)
    backup.chmod(0o600)
    if digest(backup) != state["oldWordsSha256"]:
        raise ValueError("Public word list backup mismatch")
    data.rename(isolated)
    data.symlink_to(shared, target_is_directory=True)
    touched = False
    try:
        touched = True
        service("stop")
        replace_words(shared, (release / WORDS).read_bytes(), old_stat, "next")
        switch(base, release, "next")
        service("start")
        healthy()
        result = {"active": str(release), "sourceCommit": m["sourceCommit"], "wordsSha256": digest(words),
                  "previous": str(previous), "wordsBackup": str(backup), "runtime": state["runtime"]}
        saved_active.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    except BaseException as original:
        try:
            if (base / "current").resolve(strict=True) != previous:
                switch(base, previous, "rollback")
            replace_words(shared, old_content, old_stat, "rollback")
            if touched:
                service("restart")
                healthy()
        except BaseException as recovery:
            raise RuntimeError("r53 activation failed and automatic authority/word-list recovery needs inspection") from recovery
        raise RuntimeError("r53 activation failed; r52 authority and original word list restored, shared player data retained") from original
    print(json.dumps(result))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("stage", "activate"))
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--expected-sha256")
    args = parser.parse_args()
    if args.phase == "stage":
        if not (args.archive and args.manifest and args.expected_sha256):
            parser.error("stage requires --archive, --manifest and --expected-sha256")
        stage(args)
    else:
        activate()
