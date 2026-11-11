"""Read-only r51 package QA using local files, fake shared data and Bash mocks.

Usage: python tools/deploy/check_task12_r51.py --root C:/www/online
Fixtures and reports stay in this worktree's ignored output directory. This does
not connect to SSH, read a running server's data, or activate/restart a service.
"""
import argparse
import ast
from collections import Counter
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import shutil
import subprocess
import sys
import tarfile


WORKTREE = Path(__file__).resolve().parents[2]
CLIENT_SOURCE = {
    "apps/client/src/WorldScene.ts", "apps/client/src/style.css",
    "apps/client/src/ui/FarmHover.ts", "apps/client/src/ui/FarmMastery.css",
    "apps/client/src/ui/FarmSharing.css", "apps/client/src/ui/FarmSharing.ts",
    "apps/client/src/ui/FarmStarterGift.css",
    "apps/client/src/world/FarmEntranceLayer.ts",
    "apps/client/src/world/FarmGardenLayer.ts",
    "apps/client/src/world/FarmGiantsLayer.ts", "apps/client/src/world/FarmingLayer.ts",
}
RUNTIME_SOURCE = {"apps/server/src/farming.ts", "packages/shared/src/farming.ts"}
BASELINE_NAMES = {
    "source": (
        "output/deploy-farming-20261110/release-055d68a.tar.gz",
        "output/deploy-hunger-r50/source-r50-final.tar.gz",
    ),
    "static": (
        "output/deploy-farming-20261110/static-r49.tar.gz",
        "output/deploy-hunger-r50/static-r50-realtime.tar.gz",
    ),
}
MOCK_HELPERS = r"""
set -euo pipefail
emit_event() { printf '%s\t%s\n' "$1" "$2" >> "$QA_EVENTS"; }
printf '%s' "$current_target" > "$QA_CURRENT"
ln() {
  emit_event ln "$*"
  test "$#" = 3 && test "$1" = -s &&
    test "$2" = "$previous" && test "$3" = "$base/current.r51-rollback" || return 97
  test "$MOCK_FAILURE" != ln || return 9
  link_target=$2
}
mv() {
  emit_event mv "$*"
  test "$#" = 3 && test "$1" = -Tf &&
    test "$2" = "$base/current.r51-rollback" && test "$3" = "$base/current" || return 97
  test "$MOCK_FAILURE" != mv || return 9
  current_target=$link_target
  printf '%s' "$current_target" > "$QA_CURRENT"
}
readlink() {
  emit_event readlink "$*"
  test "$#" = 2 && test "$1" = -f && test "$2" = "$base/current" || return 97
  if test "$MOCK_FAILURE" = readlink; then
    printf '%s\n' "$release"
  else
    printf '%s\n' "$current_target"
  fi
}
systemctl() {
  emit_event systemctl "$*"
  case "$*" in
    'restart czcit') test "$MOCK_FAILURE" != restart || return 9 ;;
    'is-active --quiet czcit') test "$MOCK_FAILURE" != inactive || return 9 ;;
    *) return 97 ;;
  esac
}
curl() {
  emit_event curl "$*"
  test "$*" = '-fsS --connect-timeout 3 --max-time 5 http://127.0.0.1:8787/campus/api/health' || return 97
  test "$MOCK_FAILURE" != health || return 22
  printf '%s\n' '{"fixtureHealth":true}'
}
sleep() {
  emit_event sleep "$*"
  test "$#" = 1 && test "$1" = 1
}
"""


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for part in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(part)
    return digest.hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8")


def safe_relative(name):
    require(isinstance(name, str) and bool(name), "Empty archive/manifest path")
    relative = PurePosixPath(name)
    require(not relative.is_absolute() and ".." not in relative.parts and
            "\\" not in name and relative.as_posix() == name and name != ".",
            "Unsafe archive/manifest path")
    return relative


def file_record(name, data):
    return {"path": name, "bytes": len(data), "sha256": sha(data)}


def record_map(records):
    require(isinstance(records, list), "Manifest file records must be a list")
    result = {}
    for record in records:
        name = record["path"]
        safe_relative(name)
        require(name not in result, "Duplicate manifest file")
        require(re.fullmatch(r"[0-9a-f]{64}", record["sha256"]) is not None,
                "Invalid manifest SHA256")
        result[name] = record
    return result


def inspect_archive(archive_path, listed, destination=None, exclude_data=False):
    """Hash every permitted regular member; never use tarfile.extract/extractall."""
    records = record_map(listed)
    normalized = {}
    with tarfile.open(archive_path, "r:gz") as archive:
        members = archive.getmembers()
        require(len(members) == len(records) and
                {member.name for member in members} == set(records),
                "Archive and manifest members differ")
        for member in members:
            safe_relative(member.name)
            require(member.isfile(), "Archive contains a non-regular file")
            listed_record = records[member.name]
            size = listed_record.get("bytes", listed_record.get("size", member.size))
            require(member.size == size, "Archive member size differs")
            if exclude_data and member.name.startswith("apps/server/data/"):
                # The r49 archive's public dictionary is excluded from remote
                # previousFiles checks. Do not open even this archived data member.
                continue
            stream = archive.extractfile(member)
            require(stream is not None, "Unreadable archive member")
            data = stream.read()
            require(sha(data) == listed_record["sha256"], "Archive member hash differs")
            normalized[member.name] = file_record(member.name, data)
            if destination is not None:
                target = destination.joinpath(*PurePosixPath(member.name).parts)
                require(target.resolve().is_relative_to(destination.resolve()),
                        "Archive destination escapes fixture")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
    return normalized


def package_constants(source):
    constants = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in {
                    "BASELINES", "CLIENT_SOURCE", "RUNTIME_SOURCE"
                }:
                    constants[target.id] = ast.literal_eval(node.value)
    require(set(constants) == {"BASELINES", "CLIENT_SOURCE", "RUNTIME_SOURCE"},
            "Package script constants could not be read without executing it")
    require(set(constants["CLIENT_SOURCE"]) == CLIENT_SOURCE and
            set(constants["RUNTIME_SOURCE"]) == RUNTIME_SOURCE,
            "Package source allowlist changed beyond reviewed scope")
    for role, expected_names in BASELINE_NAMES.items():
        require(tuple(row[0] for row in constants["BASELINES"][role]) == expected_names,
                "Package does not use the reviewed r49+r50 baselines")
    return constants


def extract_production_checks(source, output):
    python_blocks = re.findall(r"<<'PY'\n(.*?)\nPY(?:\n|$)", source, re.S)
    require(len(python_blocks) == 2, "Expected the actual verify and archive Python blocks")
    match = re.search(r"(?m)^  rollback\(\) \{\n", source)
    require(match is not None, "Actual rollback function is missing")
    end = source.find("\n  }\n  trap rollback ERR", match.start())
    require(end >= 0, "Actual rollback/trap boundary changed")
    rollback = source[match.start():end + len("\n  }")]
    require("trap - ERR" in rollback and "exit 1" in rollback,
            "Rollback no longer disables its trap and exits with failure")
    require("cp -a --reflink=auto" in source and 'mv -Tf "$base/current.r51-next"' in source,
            "Reviewed copy/switch code missing")
    output.joinpath("verify-production.py").write_text(python_blocks[0] + "\n",
                                                       encoding="utf-8")
    output.joinpath("archive-production.py").write_text(python_blocks[1] + "\n",
                                                        encoding="utf-8")
    output.joinpath("rollback-production.bash").write_text(rollback + "\n",
                                                          encoding="utf-8")
    return python_blocks[0], output / "archive-production.py", rollback


def fake_data_link(link, target):
    require(not link.exists() and not link.is_symlink(), "Fixture link already exists")
    link.parent.mkdir(parents=True, exist_ok=True)
    try:
        link.symlink_to(target, target_is_directory=True)
        kind = "directory symlink"
    except OSError:
        require(os.name == "nt", "Cannot create fixture data symlink")
        # Windows junction fallback needs no privileged symlink capability.
        # Both paths are fresh local output fixtures; no /srv path is accessed.
        command = subprocess.list2cmdline(["mklink", "/J", str(link), str(target)])
        process = subprocess.run(["cmd.exe", "/d", "/c", command], text=True,
                                 encoding="utf-8", errors="replace",
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                 timeout=15, check=False)
        require(process.returncode == 0, "Cannot create local fake-data junction")
        kind = "Windows directory junction"
    require(link.resolve() == target.resolve(), "Fixture data link resolves incorrectly")
    return kind


def run_check(command, output, name, expected_success=True):
    # Linux deployment reads UTF-8; Windows Python otherwise defaults to GBK.
    # Set the same text runtime mode without altering the extracted validator.
    environment = os.environ.copy()
    environment["PYTHONUTF8"] = "1"
    environment.pop("PYTHONOPTIMIZE", None)  # Production guards use assert.
    process = subprocess.run(command, env=environment,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             text=True, encoding="utf-8", errors="replace",
                             timeout=60, check=False)
    output.joinpath(name + ".stdout.log").write_text(process.stdout, encoding="utf-8")
    output.joinpath(name + ".stderr.log").write_text(process.stderr, encoding="utf-8")
    require((process.returncode == 0) == expected_success,
            name + " did not produce the expected acceptance/rejection")
    if not expected_success:
        require(process.returncode == 1 and "AssertionError" in process.stderr,
                name + " rejection must come from the actual validator guard")
        require("verified" not in process.stdout,
                name + " falsely printed verification success")
    return {"check": name, "returnCode": process.returncode,
            "expected": "accept" if expected_success else "reject"}


def bash_path(bash, path):
    if os.name != "nt":
        return str(path)
    process = subprocess.run(
        [str(bash), "--noprofile", "--norc", "-c", 'cygpath -u "$1"', "qa", str(path)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        encoding="utf-8", errors="replace", timeout=10, check=False)
    require(process.returncode == 0 and bool(process.stdout.strip()),
            "Git Bash could not translate local fixture path")
    return process.stdout.strip()


def rollback_checks(bash, rollback, output):
    scenarios = [
        ("source-restored", "source", 1, "", True),
        ("source-unswitched", "source", 0, "", False),
        ("source-ln-fails", "source", 1, "ln", False),
        ("source-mv-fails", "source", 1, "mv", False),
        ("source-readlink-mismatch", "source", 1, "readlink", False),
        ("source-restart-fails", "source", 1, "restart", False),
        ("source-inactive", "source", 1, "inactive", False),
        ("source-health-fails", "source", 1, "health", False),
        ("static-restored", "static", 1, "", False),
        ("static-mv-fails", "static", 1, "mv", False),
    ]
    result = []
    for name, role, switched, failure, trap in scenarios:
        case = output / name
        case.mkdir()
        events, current = case / "events.tsv", case / "current.txt"
        base = "/qa/" + role
        previous, release = base + "/r50", base + "/r51"
        initial = release if switched else previous
        settings = {
            "role": role, "base": base, "previous": previous, "release": release,
            "switched": str(switched), "current_target": initial, "link_target": "",
            "MOCK_FAILURE": failure,
            "QA_EVENTS": bash_path(bash, events),
            "QA_CURRENT": bash_path(bash, current),
        }
        harness = "\n".join(key + "=" + shlex.quote(value)
                            for key, value in settings.items()) + "\n"
        harness += MOCK_HELPERS + "\n" + rollback + "\n"
        harness += "trap rollback ERR\nfalse\n" if trap else "rollback\n"
        case.joinpath("harness.bash").write_text(harness, encoding="utf-8")
        process = subprocess.run(
            [str(bash), "--noprofile", "--norc"], input=harness,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False)
        case.joinpath("stdout.log").write_text(process.stdout, encoding="utf-8")
        case.joinpath("stderr.log").write_text(process.stderr, encoding="utf-8")
        require(process.returncode == 1, name + " must exit 1 for activation failure")
        success = failure == ""
        expected = (
            f"r51 {role} activation failed; verified r50 code recovery and retained shared data"
            if success else
            f"r51 {role} activation failed; rollback incomplete, current or service requires inspection; shared data retained"
        )
        require(process.stderr.strip() == expected, name + " rollback wording differs")
        lines = [line.split("\t", 1) for line in events.read_text().splitlines()]
        calls = Counter(command for command, _ in lines)
        require(calls["ln"] == switched, name + " unexpected rollback link calls")
        require(calls["mv"] == (switched and failure != "ln"),
                name + " mv should short-circuit after failed ln")
        require(calls["readlink"] == 1, name + " must inspect the final current target")
        linked = current.read_text()
        expected_link = release if switched and failure in {"ln", "mv"} else previous
        require(linked == expected_link, name + " mock current target falsely restored")
        if role == "source":
            commands = [arguments for command, arguments in lines if command == "systemctl"]
            require(commands == ["restart czcit"] +
                    ([] if failure == "restart" else ["is-active --quiet czcit"]),
                    name + " service checks differ")
            require(calls["curl"] == (30 if failure == "health" else 1),
                    name + " health retry count differs")
            require(calls["sleep"] == (30 if failure == "health" else 0),
                    name + " sleep retry count differs")
        else:
            require(not any(calls[command] for command in ("systemctl", "curl", "sleep")),
                    name + " static rollback must not touch source service")
        result.append({
            "case": name, "role": role, "switched": switched, "failure": failure or None,
            "triggeredActualErrTrap": trap, "returnCode": process.returncode,
            "stderr": process.stderr.strip(), "mockCurrent": linked,
            "calls": dict(calls),
        })
        print("PASS local rollback control flow: " + name, flush=True)
    return result


def main(args, output, report):
    root = args.root.resolve(strict=True)
    require(root.is_dir(), "--root must identify the input checkout")
    release_dir = root / "output/deploy-task12-r51"
    package_path = root / "tools/deploy/package_task12_r51.py"
    deploy_path = root / "tools/deploy/deploy_task12_r51.sh"
    package_source = package_path.read_text(encoding="utf-8")
    deploy_source = deploy_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    constants = package_constants(package_source)
    summary = read_json(release_dir / "release.json")
    require(re.fullmatch(r"[0-9a-f]{40}", summary["sourceCommit"]) is not None,
            "Invalid packaged source commit")
    require(re.fullmatch(r"index-[A-Za-z0-9_-]+\.js", summary["js"]) is not None and
            re.fullmatch(r"index-[A-Za-z0-9_-]+\.css", summary["css"]) is not None,
            "Invalid packaged index assets")
    report["inputRoot"] = str(root)
    report["sourceCommit"] = summary["sourceCommit"]
    report["productionScripts"] = {
        "package": {"path": str(package_path), "sha256": file_sha(package_path)},
        "deploy": {"path": str(deploy_path), "sha256": file_sha(deploy_path)},
    }
    verify_original, archive_checker, rollback = extract_production_checks(deploy_source, output)
    shared = output / "fixture-shared/data"
    shared.mkdir(parents=True)
    sentinel = shared / "qa-only.txt"
    sentinel.write_text("new local fixture; no production data\n", encoding="utf-8")
    sentinel_hash = file_sha(sentinel)
    expected_literal = "pathlib.Path('/srv/czcit/shared/data')"
    require(verify_original.count(expected_literal) == 1,
            "Expected exactly one hardcoded source data assertion")
    verify_fixture = verify_original.replace(
        expected_literal, "pathlib.Path(" + repr(str(shared.resolve())) + ")")
    verifier = output / "verify-local-fixture.py"
    verifier.write_text(verify_fixture + "\n", encoding="utf-8")
    report["dataLinkFixture"] = {
        "target": str(shared), "replacedAssertionLiteral": "/srv/czcit/shared/data",
        "replacementCount": 1, "sentinelBefore": sentinel_hash, "links": {},
    }
    report["roles"], report["checks"] = {}, []
    for role in ("source", "static"):
        before, after = output / "before" / role, output / "after" / role
        before.mkdir(parents=True)
        combined, baseline_report = {}, []
        for relative, expected_hash in constants["BASELINES"][role]:
            archive = root / relative
            require(file_sha(archive) == expected_hash, "Actual published baseline archive hash differs")
            candidates = [
                archive.with_suffix(".manifest.json"),
                archive.with_name(archive.name.removesuffix(".tar.gz") + ".manifest.json"),
            ]
            manifest_path = next((path for path in candidates if path.is_file()), None)
            require(manifest_path is not None, "Baseline manifest missing")
            records = inspect_archive(archive, read_json(manifest_path), before, exclude_data=True)
            combined.update(records)
            baseline_report.append({
                "archive": str(archive), "sha256": expected_hash,
                "manifest": str(manifest_path), "verifiedNonDataMembers": len(records),
            })
        shutil.copytree(before, after)
        if role == "source":
            for phase, directory in (("before", before), ("after", after)):
                link_kind = fake_data_link(directory / "apps/server/data", shared)
                report["dataLinkFixture"]["links"][phase] = link_kind
        manifest_path = release_dir / (role + "-r51.manifest.json")
        manifest = read_json(manifest_path)
        require(manifest["format"] == "task12-r51-v1" and manifest["role"] == role,
                "Delta manifest format/role differs")
        require(all(manifest[key] == summary[key] for key in ("sourceCommit", "js", "css")),
                "Delta manifest metadata differs from release summary")
        previous = record_map(manifest["previousFiles"])
        require(previous == combined, "previousFiles is not the actual r49+r50 non-data union")
        assets = {"index.html", "assets/" + summary["js"], "assets/" + summary["css"]}
        allowed = assets if role == "static" else (
            CLIENT_SOURCE | RUNTIME_SOURCE | {"apps/client/dist/" + name for name in assets}
        )
        delta = record_map(manifest["files"])
        require(set(delta) == allowed and len(delta) == (16 if role == "source" else 3),
                "Delta files exceed the reviewed 16/3 allowlist")
        archive = release_dir / (role + "-r51.tar.gz")
        bundle = summary["bundles"][role]
        require(bundle["files"] == len(delta) and bundle["bytes"] == archive.stat().st_size and
                bundle["sha256"] == file_sha(archive),
                "Delta archive summary hash/size/file count differs")
        report["checks"].append(run_check(
            [sys.executable, str(archive_checker), str(archive), str(manifest_path)],
            output, role + "-archive-before-extraction"))
        inspected = inspect_archive(archive, manifest["files"])
        require(inspected == delta, "Delta member bytes differ from manifest")
        report["checks"].append(run_check(
            [sys.executable, str(verifier), str(before), str(manifest_path), role, "before"],
            output, role + "-before"))
        inspect_archive(archive, manifest["files"], after)
        report["checks"].append(run_check(
            [sys.executable, str(verifier), str(after), str(manifest_path), role, "after"],
            output, role + "-after"))
        unchanged = set(previous) - set(delta)
        for name in unchanged:
            path = after.joinpath(*PurePosixPath(name).parts)
            require(file_sha(path) == previous[name]["sha256"], "Old file changed after overlay")
        prefix = "apps/client/dist/" if role == "source" else ""
        old_hashes = [name for name in previous
                      if re.fullmatch(re.escape(prefix) + r"assets/index-[^/]+\.(?:js|css)", name)]
        require(len(old_hashes) == 4, "Expected both r49 and r50 old JS/CSS pairs")
        require(all(name not in delta for name in old_hashes), "Delta overwrites old hash assets")
        report["roles"][role] = {
            "baselines": baseline_report, "beforeFiles": len(previous),
            "deltaFiles": len(delta), "afterFiles": len(set(previous) | set(delta)),
            "unchangedPreviousFiles": len(unchanged), "retainedOldHashAssets": sorted(old_hashes),
            "archiveSha256": bundle["sha256"],
        }
        print(f"PASS {role}: real r49+r50 before, {len(delta)} delta files and old hashes retained",
              flush=True)
    source_dist, static_dist = output / "after/source/apps/client/dist", output / "after/static"
    report["dualEntryAssets"] = {}
    for name in (summary["js"], summary["css"]):
        left, right = source_dist / "assets" / name, static_dist / "assets" / name
        require(left.read_bytes() == right.read_bytes(), "Dual-entry JS/CSS bytes differ")
        report["dualEntryAssets"][name] = file_sha(left)
    meta = b'<meta name="campus-realtime" content="wss://czcit.online/campus/ws">'
    left_index, right_index = (source_dist / "index.html").read_bytes(), (static_dist / "index.html").read_bytes()
    require(right_index == left_index.replace(b"<head>", b"<head>\n" + meta, 1),
            "Dual-entry HTML differs beyond the reviewed realtime meta")
    print("PASS dual-entry active JS/CSS identical; HTML differs only by realtime meta", flush=True)

    manifest_path = release_dir / "source-r51.manifest.json"
    corrupt = source_dist / "assets" / summary["js"]
    original = corrupt.read_bytes()
    require(bool(original), "Cannot corrupt an empty bundle")
    corrupt.write_bytes(bytes([original[0] ^ 1]) + original[1:])
    try:
        report["checks"].append(run_check(
            [sys.executable, str(verifier), str(output / "after/source"),
             str(manifest_path), "source", "after"], output, "corrupt-file", False))
    finally:
        corrupt.write_bytes(original)
    require(file_sha(corrupt) == sha(original), "Local corruption fixture was not restored")

    manifest = read_json(manifest_path)
    traversal = "apps/server/src/../../../escape-probe.txt"
    manifest["previousFiles"].append(file_record(traversal, b"local probe only\n"))
    bad_manifest = output / "traversal-previous.manifest.json"
    write_json(bad_manifest, manifest)
    report["checks"].append(run_check(
        [sys.executable, str(verifier), str(output / "after/source"),
         str(bad_manifest), "source", "after"], output, "traversal-previous", False))
    static_manifest = read_json(release_dir / "static-r51.manifest.json")
    bad_name, bad_data = "../escape-probe.txt", b"local archive probe; never extracted\n"
    static_manifest["files"].append(file_record(bad_name, bad_data))
    bad_manifest = output / "traversal-archive.manifest.json"
    bad_archive = output / "traversal-archive.tar.gz"
    write_json(bad_manifest, static_manifest)
    with tarfile.open(release_dir / "static-r51.tar.gz", "r:gz") as original_archive:
        with tarfile.open(bad_archive, "w:gz") as archive:
            for member in original_archive.getmembers():
                stream = original_archive.extractfile(member)
                require(stream is not None and member.isfile(), "Invalid original static member")
                archive.addfile(member, io.BytesIO(stream.read()))
            member = tarfile.TarInfo(bad_name)
            member.size, member.mode = len(bad_data), 0o644
            archive.addfile(member, io.BytesIO(bad_data))
    report["checks"].append(run_check(
        [sys.executable, str(archive_checker), str(bad_archive), str(bad_manifest)],
        output, "traversal-archive", False))
    require(not output.parent.joinpath("escape-probe.txt").exists() and
            not output.joinpath("escape-probe.txt").exists(),
            "Traversal fixture must never create an escaped file")
    print("PASS actual validators rejected corruption and manifest/archive path traversal", flush=True)
    report["rollback"] = rollback_checks(args.bash, rollback, output)
    require(file_sha(sentinel) == sentinel_hash, "Fake shared data changed")
    report["dataLinkFixture"]["sentinelAfter"] = file_sha(sentinel)
    require(file_sha(package_path) == report["productionScripts"]["package"]["sha256"] and
            file_sha(deploy_path) == report["productionScripts"]["deploy"]["sha256"],
            "Production input script changed during QA; rerun against final bytes")
    report["passed"] = True


def cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True,
                        help="Read-only input checkout containing the r49/r50/r51 packages")
    parser.add_argument("--output", type=Path,
                        help="New report directory under this worktree's ignored output")
    default_bash = Path("C:/Program Files/Git/bin/bash.exe") if os.name == "nt" else shutil.which("bash")
    parser.add_argument("--bash", type=Path, default=default_bash,
                        help="Git Bash on Windows, ordinary Bash elsewhere")
    args = parser.parse_args()
    require(args.bash is not None and args.bash.is_file(), "An explicit usable Bash is required")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    output = (args.output or WORKTREE / "output/task12-r51-package-qa" / stamp).resolve()
    require(output.is_relative_to((WORKTREE / "output").resolve()),
            "QA output must stay in this worktree's ignored output directory")
    require(not output.exists(), "Refusing to overwrite existing QA evidence")
    output.mkdir(parents=True)
    report = {
        "passed": False, "output": str(output), "python": sys.version.split()[0],
        "bash": str(args.bash),
        "limitations": [
            "Local package files only; no SSH, running server data, network requests or service actions.",
            "Source data uses newly created local fake data and symlink/junction fixtures; the one /srv assertion is explicitly replaced for QA.",
            "Bash mocks exercise the extracted production rollback function and one real ERR trap; they do not prove Linux atomic rename, cp -a behavior or a real service/health recovery.",
            "File corruption and traversal are rejected by the actual extracted validators; fake unsafe tar members are never extracted.",
            "No game tests, physical device, online deployment, live migration or retention claim.",
        ],
    }
    try:
        main(args, output, report)
    except Exception as error:
        report["error"] = type(error).__name__ + ": " + str(error)
        write_json(output / "report.json", report)
        print("FAIL local r51 QA: " + report["error"], file=sys.stderr)
        print("Evidence: " + str(output), file=sys.stderr)
        return 1
    write_json(output / "report.json", report)
    print("PASS local r51 package and rollback QA. Evidence: " + str(output), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(cli())
