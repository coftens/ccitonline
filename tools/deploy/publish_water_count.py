"""Package and publish the single shared water-count fix; retain the r54 client and shared data links."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import getpass
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import shlex
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[2]
TARGET = "packages/shared/src/farmEnchantments.ts"
BASELINE = "release/r54-menu-back"
RUNTIME_PATHS = ("apps/server/src", "packages/shared/src", "apps/client/src", "apps/client/public/campus",
                 "package.json", "package-lock.json", "apps/server/package.json", "apps/server/tsconfig.json",
                 "apps/client/package.json", "packages/shared/package.json", "packages/shared/classes.json")


def need(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def plain(root: Path, relative: str) -> Path:
    parts = PurePosixPath(relative)
    need(parts.as_posix() == relative and not parts.is_absolute() and ".." not in parts.parts and "\\" not in relative,
         "Invalid relative artifact path")
    path = root
    for part in parts.parts:
        path /= part
        need(not path.is_symlink(), "Artifact/source links are not accepted")
    need(path.resolve(strict=True).is_relative_to(root.resolve(strict=True)), "Path left its root")
    return path


def validate_manifest(m: dict) -> None:
    need(m.get("format") == "campus-water-count-release-v1", "Unexpected manifest format")
    need((m.get("sourceRelease"), m.get("previousDirectory"), m.get("directory"), m.get("clientRelease"), m.get("path")) ==
         ("r55", "routes-r54", "routes-r55", "r54", TARGET), "Only the r54-to-r55 single-file fix is supported")
    need(m.get("baselineRef") == BASELINE, "Unexpected baseline")
    for key in ("sourceCommit", "baselineCommit"):
        need(isinstance(m.get(key), str) and re.fullmatch(r"[0-9a-f]{40}", m[key]), "Invalid commit")
    for key in ("oldSha256", "newSha256", "archiveSha256"):
        need(isinstance(m.get(key), str) and re.fullmatch(r"[0-9a-f]{64}", m[key]), "Invalid artifact digest")
    need(m["oldSha256"] != m["newSha256"], "The fix must change the source")
    need(type(m.get("bytes")) is int and m["bytes"] > 0, "Invalid source size")
    need(isinstance(m.get("operation"), str) and
         re.fullmatch(r"water-count-r55-[0-9]{8}T[0-9]{6}Z-" + m["sourceCommit"][:12], m["operation"]),
         "Invalid operation name")


def package(output: Path) -> dict:
    need(not output.is_symlink(), "Output must not be a link")
    output = output.resolve()
    need(output.is_relative_to(ROOT / "output") and not output.exists(), "Use a new directory beneath output")
    need(not subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT).strip(), "Commit changes before packaging")
    subprocess.run(["git", "ls-files", "--error-unmatch", "--", TARGET, "tools/deploy/publish_water_count.py"],
                   cwd=ROOT, check=True, capture_output=True)
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    baseline = subprocess.check_output(["git", "rev-parse", BASELINE + "^{commit}"], cwd=ROOT, text=True).strip()
    changes = subprocess.check_output(["git", "diff", "--name-only", BASELINE, "HEAD", "--", *RUNTIME_PATHS],
                                      cwd=ROOT, text=True).splitlines()
    need(changes == [TARGET], "The runtime delta must contain only farmEnchantments.ts")
    data = plain(ROOT, TARGET).read_bytes()
    need(data == subprocess.check_output(["git", "show", "HEAD:" + TARGET], cwd=ROOT), "Source differs from the committed file")
    old = subprocess.check_output(["git", "show", BASELINE + ":" + TARGET], cwd=ROOT)
    need(data != old, "No water-count source change")
    operation = "water-count-r55-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + commit[:12]
    output.mkdir(parents=True)
    with tarfile.open(output / "water-count.tar.gz", "w:gz") as archive:
        entry = tarfile.TarInfo(TARGET)
        entry.size, entry.mode, entry.mtime = len(data), 0o644, 0
        archive.addfile(entry, io.BytesIO(data))
    manifest = {"format": "campus-water-count-release-v1", "sourceRelease": "r55", "clientRelease": "r54",
                "previousDirectory": "routes-r54", "directory": "routes-r55", "baselineRef": BASELINE,
                "baselineCommit": baseline, "sourceCommit": commit, "operation": operation,
                "path": TARGET, "bytes": len(data), "oldSha256": sha(old), "newSha256": sha(data),
                "archiveSha256": sha((output / "water-count.tar.gz").read_bytes())}
    validate_manifest(manifest)
    (output / "water-count.manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {"sourceRelease": "r55", "clientRelease": "r54", "sourceCommit": commit, "path": TARGET,
            "oldSha256": manifest["oldSha256"], "newSha256": manifest["newSha256"], "artifact": str(output)}


REMOTE = r'''
import hashlib, json, os, re, subprocess, sys, tarfile, time, urllib.request
from pathlib import Path, PurePosixPath

BASE = Path('/srv/czcit')
TMP_ROOT = Path('/tmp')
TARGET = 'packages/shared/src/farmEnchantments.ts'
NODE = '/opt/czcit-node/bin/node'
READY_TIMEOUT = 40
PUBLIC_FILES = ('package.json', 'package-lock.json', 'apps/server/package.json', 'apps/server/tsconfig.json', 'packages/shared/package.json', 'packages/shared/classes.json')
PUBLIC_DIRS = ('apps/server/src', 'packages/shared/src', 'apps/client/public/campus')
NODE_CHECK = r"""
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { farmToolWaterCost as cost } from './packages/shared/src/farmEnchantments.ts';
assert.equal(realpathSync(fileURLToPath(import.meta.resolve('@cziu/shared'))), realpathSync('packages/shared/src/index.ts'));
for (const [grade, targets] of [[0,1],[1,3],[2,5],[3,9],[4,18]]) {
  assert.equal(cost(grade, targets, null), targets);
  assert.equal(cost(grade, targets, 'bottomless'), 0);
}
assert.equal(cost(1, 2, null), 2);
assert.equal(cost(4, 18, 'reaching'), 18);
assert.equal(cost(5, 25, 'reaching'), 6);
assert.equal(cost(5, 3, 'reaching'), 3);
assert.equal(cost(5, 0, 'reaching'), 0);
console.log('water-count assertions passed');
"""

def need(value, message):
    if not value:
        raise ValueError(message)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def plain(root, relative):
    p = PurePosixPath(relative)
    need(p.as_posix() == relative and not p.is_absolute() and '..' not in p.parts and '\\' not in relative, 'Invalid relative path')
    target = root
    for part in p.parts:
        target /= part
        need(not target.is_symlink(), 'Unexpected source/static symlink: ' + relative)
    need(target.resolve(strict=True).is_relative_to(root.resolve(strict=True)), 'Path left its release')
    return target

def link_target(path):
    need(path.is_symlink(), 'Expected a symlink: ' + str(path))
    target = Path(os.readlink(path))
    # Normalize the pointer only. Never open or resolve a shared data/environment target.
    return Path(os.path.normpath(str(target if target.is_absolute() else path.parent / target)))

def layout(release):
    need(not release.is_symlink() and release.is_dir(), 'Release must be a real directory')
    need(link_target(release / 'apps/server/data') == BASE / 'shared/data', 'Unexpected shared data pointer')
    modules = plain(release, 'node_modules')
    need(modules.is_dir(), 'Missing dependency directory')
    namespace = plain(modules, '@cziu')
    need(namespace.is_dir(), 'Missing workspace namespace')
    shared = namespace / 'shared'
    need(shared.is_symlink() and shared.resolve(strict=True) == plain(release, 'packages/shared'), 'Shared module must point into its release')
    for folder in (release, plain(release, 'apps/server')):
        for path in folder.glob('.env*'):
            need(path.is_symlink() and link_target(path).is_relative_to(BASE / 'shared'), 'An environment file must remain an external link')

def tree_records(root):
    records = []
    for directory, dirs, files in os.walk(root, followlinks=False):
        for name in dirs:
            need(not (Path(directory) / name).is_symlink(), 'Unexpected public directory link')
        for name in files:
            relative = (Path(directory) / name).relative_to(root).as_posix()
            p = plain(root, relative)
            need(not name.startswith('.env') and p.suffix.lower() not in ('.db', '.sqlite', '.pem', '.key'), 'Private file in a public scope')
            need(p.is_file(), 'Unexpected public file type')
            records.append((relative, p.stat().st_size, digest(p)))
    return sorted(records)

def runtime_snapshot(release):
    records = []
    for name in PUBLIC_FILES:
        p = plain(release, name)
        records.append((name, p.stat().st_size, digest(p)))
    for name in PUBLIC_DIRS:
        for relative, size, value in tree_records(plain(release, name)):
            full = name + '/' + relative
            if full != TARGET:
                records.append((full, size, value))
    return sorted(records)

def summary(records):
    return {'files': len(records), 'sha256': hashlib.sha256(json.dumps(records, separators=(',', ':')).encode()).hexdigest()}

def client_snapshot(release):
    manifest_file = plain(release, '.route-release-manifest.json')
    m = json.loads(manifest_file.read_text(encoding='utf-8'))
    need(m.get('format') == 'campus-route-release-v1' and m.get('release') == 'r54', 'The client must remain r54')
    need(isinstance(m.get('sourceCommit'), str) and re.fullmatch(r'[0-9a-f]{40}', m['sourceCommit']), 'Invalid client source commit')
    routes = m['routes']
    need(routes == {'release': 'r54', 'assets': ['https://' + host + '/releases/r54/' for host in ('47.100.217.181', 'jp.czcit.online:9443', 'czcit.online')],
        'realtime': [{'id': 'domestic', 'url': 'wss://47.100.217.181/campus/ws'}, {'id': 'japan', 'url': 'wss://jp.czcit.online:9443/campus/ws'}, {'id': 'cdn', 'url': 'wss://czcit.online/campus/ws'}], 'probePath': 'route-probe.bin'}, 'Client routes changed')
    root = plain(release, 'apps/client/dist')
    static = tree_records(root)
    actual_files = {path: (size, value) for path, size, value in static}
    need(isinstance(m.get('files'), list) and m['files'], 'Missing client records')
    seen = set()
    for record in m['files']:
        path = record['path']
        need(path not in seen, 'Repeated client record')
        seen.add(path)
        plain(root, path)
        need(type(record.get('bytes')) is int and isinstance(record.get('sha256'), str) and
             actual_files.get(path) == (record['bytes'], record['sha256']), 'Client digest differs: ' + path)
    need({'index.html', routes['probePath'], m['entry']['module'], *m['entry']['css']}.issubset(seen),
         'Client manifest is missing an entry or probe')
    html = plain(root, 'index.html').read_text(encoding='utf-8')
    for key, expected in (('ROUTES', routes), ('ENTRY', m['entry'])):
        marker = 'window.__CAMPUS_' + key + '__='
        need(html.count(marker) == 1, 'Missing embedded client config')
        text = html.split(marker, 1)[1]
        actual, end = json.JSONDecoder().raw_decode(text)
        need(actual == expected and text[end:].startswith(';'), 'Embedded client config changed')
    return {'release': 'r54', 'sourceCommit': m['sourceCommit'], 'manifestSha256': digest(manifest_file),
            'manifestFiles': len(seen), 'allStatic': summary(static)}

def load_payload(work):
    need(not work.is_symlink() and work.resolve(strict=True).parent == TMP_ROOT and work.name.startswith('czcit-water-count-'), 'Unexpected staging directory')
    m = json.loads(plain(work, 'water-count.manifest.json').read_text(encoding='utf-8'))
    need((m.get('format'), m.get('sourceRelease'), m.get('clientRelease'), m.get('previousDirectory'), m.get('directory'), m.get('path'), m.get('baselineRef')) ==
        ('campus-water-count-release-v1', 'r55', 'r54', 'routes-r54', 'routes-r55', TARGET, 'release/r54-menu-back'), 'Unexpected release delta')
    for key, length in (('sourceCommit',40), ('baselineCommit',40), ('oldSha256',64), ('newSha256',64), ('archiveSha256',64)):
        need(isinstance(m.get(key), str) and re.fullmatch('[0-9a-f]{' + str(length) + '}', m[key]), 'Invalid manifest digest')
    need(m['oldSha256'] != m['newSha256'] and type(m.get('bytes')) is int and m['bytes'] > 0, 'Invalid source delta')
    need(re.fullmatch(r'water-count-r55-[0-9]{8}T[0-9]{6}Z-' + m['sourceCommit'][:12], m.get('operation', '')), 'Invalid operation')
    archive_path = plain(work, 'water-count.tar.gz')
    need(digest(archive_path) == m['archiveSha256'], 'Archive digest differs')
    with tarfile.open(archive_path) as archive:
        entries = archive.getmembers()
        need(len(entries) == 1 and entries[0].name == TARGET and entries[0].isfile() and entries[0].size == m['bytes'], 'Archive must contain exactly the fixed source file')
        data = archive.extractfile(entries[0]).read()
        need(hashlib.sha256(data).hexdigest() == m['newSha256'], 'Source payload differs')
    return m, data

def run(*args, cwd=None, timeout=30):
    return subprocess.check_output(args, cwd=cwd, text=True, stderr=subprocess.STDOUT, timeout=timeout).strip()

def health():
    url = 'http://127.0.0.1/campus/api/health'
    request = urllib.request.Request(url, headers={'Host': 'czcit.online'})
    with urllib.request.urlopen(request, timeout=3) as response:
        need(response.status == 200 and response.geturl() == url and json.load(response).get('ok') is True, 'Source health failed')

def process_cwd(pid):
    return Path(os.readlink('/proc/' + pid + '/cwd'))

def service_state():
    pid = run('systemctl', 'show', 'czcit', '-p', 'MainPID', '--value', timeout=5)
    need(pid.isdigit() and int(pid) > 0, 'No active source process')
    return {'pid': pid, 'cwd': str(process_cwd(pid))}

def ready(release, cwd_relative, previous_pid=None):
    until = time.monotonic() + READY_TIMEOUT
    while True:
        try:
            state = service_state()
            need(Path(state['cwd']) == release / cwd_relative, 'Source process still uses another release')
            need(previous_pid is None or state['pid'] != previous_pid, 'Source process did not restart')
            health()
            return state
        except Exception:
            if time.monotonic() >= until:
                raise RuntimeError('Source did not become healthy in the expected working directory')
            time.sleep(.25)

def switch(destination, operation, label, expected):
    current = BASE / 'current'
    pending = BASE / ('current.r55-' + label + '-' + operation)
    need(not pending.exists() and not pending.is_symlink(), 'Existing pending link')
    need(link_target(current) == expected, 'Current changed before link replacement')
    pending.symlink_to(destination, target_is_directory=True)
    try:
        need(link_target(current) == expected, 'Current changed while preparing the link')
        os.replace(pending, current)
    finally:
        if pending.is_symlink():
            pending.unlink()

def publish(work):
    m, data = load_payload(work)
    need(BASE.is_dir() and not BASE.is_symlink(), 'Unexpected source base')
    releases = plain(BASE, 'releases')
    old = plain(releases, 'routes-r54')
    new = releases / 'routes-r55'
    need(not new.exists() and not new.is_symlink(), 'Do not overwrite an existing release')
    need(link_target(BASE / 'current') == old, 'Current must still point exactly to routes-r54')
    layout(old)
    old_source = plain(old, TARGET)
    need(digest(old_source) == m['oldSha256'], 'The live source is not the r54 baseline')
    runtime = runtime_snapshot(old)
    client = client_snapshot(old)
    before = service_state()
    configured = run('systemctl', 'show', 'czcit', '-p', 'WorkingDirectory', '--value', timeout=5)
    cwd_relative = Path('apps/server')
    need(Path(configured) == BASE / 'current' / cwd_relative, 'Unexpected configured service working directory')
    running = Path(before['cwd']).parent.parent
    need(running in (old, releases / 'routes-r53') and Path(before['cwd']) == running / cwd_relative,
         'Unexpected running source release')
    running = plain(releases, running.name)
    layout(running)
    need(digest(plain(running, TARGET)) == m['oldSha256'] and runtime_snapshot(running) == runtime,
         'Running source differs from the r54 runtime baseline')
    health()
    backup_root = BASE / 'backups'
    need(not backup_root.is_symlink(), 'Backup root must not be a link')
    backup = backup_root / m['operation']
    need(not backup.exists() and not backup.is_symlink(), 'Keep the existing publication evidence')
    backup.mkdir(parents=True)
    def save(name, value):
        destination = backup / name
        need(not destination.is_symlink(), 'Evidence file must not be a link')
        destination.write_text(json.dumps(value, indent=2) + '\n', encoding='utf-8')
    created = False
    activation_attempted = False
    try:
        save('manifest.json', m)
        save('before.json', {'service': before, 'configuredWorkingDirectory': configured, 'runningRelease': str(running),
                            'runtime': summary(runtime), 'client': client, 'oldCurrent': str(old)})
        need(link_target(BASE / 'current') == old, 'Current changed before staging')
        new.mkdir()
        created = True
        run('cp', '-a', '--reflink=auto', str(old) + '/.', str(new), timeout=120)
        need(not new.is_symlink() and new.is_dir(), 'Unexpected copied release')
        dependency = plain(new, 'node_modules/@cziu') / 'shared'
        need(dependency.is_symlink(), 'Missing copied workspace link')
        if dependency.resolve(strict=True) == old / 'packages/shared':
            dependency.unlink()
            dependency.symlink_to('../../packages/shared', target_is_directory=True)
        layout(new)
        target = plain(new, TARGET)
        need((target.stat().st_dev, target.stat().st_ino) != (old_source.stat().st_dev, old_source.stat().st_ino) and target.stat().st_nlink == 1, 'The copied source must not share an inode')
        need(digest(target) == m['oldSha256'], 'Copied source differs before the delta')
        target.write_bytes(data)
        target.chmod(0o644)
        need(digest(target) == m['newSha256'] and digest(old_source) == m['oldSha256'], 'Source digest differs after the delta')
        need(runtime_snapshot(new) == runtime and runtime_snapshot(old) == runtime, 'Unrelated runtime changed')
        need(client_snapshot(new) == client and client_snapshot(old) == client, 'Client r54 changed')
        run(NODE, '--import', 'tsx', '--input-type=module', '-e', NODE_CHECK, cwd=new)
        release_manifest = new / '.water-count-release-manifest.json'
        need(not release_manifest.exists() and not release_manifest.is_symlink(), 'Existing water-count release marker')
        release_manifest.write_text(json.dumps(m, indent=2) + '\n', encoding='utf-8')
        save('staged.json', {'newCurrent': str(new), 'runtime': summary(runtime), 'client': client, 'waterCostAssertions': True})
        need(link_target(BASE / 'current') == old, 'Current changed before activation')
        need(digest(target) == m['newSha256'] and digest(old_source) == m['oldSha256'], 'Source changed after staging')
        layout(new)
        need(runtime_snapshot(new) == runtime and client_snapshot(new) == client, 'Staged release changed before activation')
        activation_attempted = True
        switch(new, m['operation'], 'next', old)
        run('systemctl', 'restart', 'czcit')
        after = ready(new, cwd_relative, before['pid'])
        need(link_target(BASE / 'current') == new, 'Current changed after restart')
        need(digest(old_source) == m['oldSha256'] and runtime_snapshot(old) == runtime and client_snapshot(old) == client, 'Old release changed')
        report = {'sourceRelease': 'r55', 'clientRelease': 'r54', 'sourceCommit': m['sourceCommit'], 'path': TARGET,
                  'oldCurrent': str(old), 'current': str(new), 'backup': str(backup), 'before': before, 'after': after,
                  'configuredWorkingDirectory': configured, 'previousRunningRelease': str(running),
                  'oldSha256': m['oldSha256'], 'newSha256': m['newSha256'], 'runtimeUnchanged': True,
                  'client': client, 'health': True, 'sharedDataPointer': str(BASE / 'shared/data')}
        save('deployment.json', report)
        need(not (work / 'deployment.json').is_symlink(), 'Staging evidence must not be a link')
        (work / 'deployment.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        return report
    except BaseException as original:
        recovery_errors = []
        if activation_attempted:
            try:
                observed = link_target(BASE / 'current')
                need(observed in (old, new), 'Current was advanced by another publication; rollback skipped')
                if observed == new:
                    switch(old, m['operation'], 'rollback', new)
            except BaseException as error:
                recovery_errors.append('restore current: ' + str(error))
            try:
                need(link_target(BASE / 'current') == old, 'Old current was not restored; restart skipped')
                run('systemctl', 'restart', 'czcit')
                ready(old, cwd_relative)
            except BaseException as error:
                recovery_errors.append('restore source service: ' + str(error))
        observed = None
        try:
            observed = link_target(BASE / 'current')
        except BaseException as error:
            recovery_errors.append('inspect current: ' + str(error))
        retained = str(new) if new.exists() or new.is_symlink() else None
        if created and not recovery_errors and observed == old:
            try:
                failed = releases / ('routes-r55-failed-' + m['operation'])
                need(not failed.exists() and not failed.is_symlink() and new.parent == releases and not new.is_symlink(), 'Unsafe failed-release archive')
                os.replace(new, failed)
                retained = str(failed)
            except BaseException as error:
                recovery_errors.append('retain failed release: ' + str(error))
        failure = {'error': str(original), 'activationAttempted': activation_attempted,
                   'recoveryErrors': recovery_errors, 'oldCurrentRestored': observed == old,
                   'observedCurrent': str(observed) if observed is not None else None, 'retainedRelease': retained}
        evidence_errors = []
        saved = []
        for destination in (work / 'failure.json', backup / 'failure.json'):
            try:
                need(not destination.is_symlink(), 'Failure evidence must not be a link')
                destination.write_text(json.dumps(failure, indent=2) + '\n', encoding='utf-8')
                saved.append(destination)
            except BaseException as error:
                evidence_errors.append('save ' + str(destination) + ': ' + str(error))
        if evidence_errors:
            failure['evidenceErrors'] = evidence_errors
            for destination in saved:
                try:
                    destination.write_text(json.dumps(failure, indent=2) + '\n', encoding='utf-8')
                except BaseException as error:
                    evidence_errors.append('update ' + str(destination) + ': ' + str(error))
        if recovery_errors or evidence_errors:
            raise RuntimeError('Water-count publication failed: ' + str(original) + '; recovery/evidence needs attention: ' +
                               '; '.join(recovery_errors + evidence_errors)) from original
        raise

if __name__ == '__main__':
    print(json.dumps(publish(Path(sys.argv[1]))))
'''


def deploy(artifact: Path, host: str) -> dict:
    import paramiko
    need(not artifact.is_symlink(), "Artifact must not be a link")
    artifact = artifact.resolve(strict=True)
    need(artifact.is_relative_to(ROOT / "output"), "Artifact must remain beneath output")
    manifest = json.loads(plain(artifact, "water-count.manifest.json").read_text(encoding="utf-8"))
    validate_manifest(manifest)
    need(sha(plain(artifact, "water-count.tar.gz").read_bytes()) == manifest["archiveSha256"], "Archive digest differs")
    need(re.fullmatch(r"[0-9A-Za-z.-]+", host), "Invalid source host")
    client = paramiko.SSHClient()
    known = plain(ROOT, "output/wiki-known-hosts")
    need(known.is_file(), "Reuse the verified Wiki known-host file")
    client.load_host_keys(str(known))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    password = getpass.getpass("SSH password (not saved): ")
    try:
        client.connect(host, port=22, username="root", password=password, timeout=12,
                       banner_timeout=12, auth_timeout=12, look_for_keys=False, allow_agent=False)
        del password
        remote = "/tmp/czcit-water-count-" + manifest["operation"]
        sftp = client.open_sftp()
        sftp.mkdir(remote)
        for name in ("water-count.tar.gz", "water-count.manifest.json"):
            sftp.put(str(plain(artifact, name)), remote + "/" + name)
        with sftp.file(remote + "/publish.py", "w") as script:
            script.write(REMOTE.encode("utf-8"))
        try:
            _, stdout, stderr = client.exec_command("nohup python3 -B " + shlex.quote(remote + "/publish.py") + " " + shlex.quote(remote), timeout=420)
            result, diagnostic = stdout.read().decode(), stderr.read().decode()
            status = stdout.channel.recv_exit_status()
        except Exception as error:
            for name in ("failure.json", "deployment.json"):
                try:
                    sftp.get(remote + "/" + name, str(artifact / ("unconfirmed-" + name)))
                except Exception:
                    pass
            raise RuntimeError("Remote status was not confirmed; inspect retained evidence in " + remote) from error
        if status != 0:
            try:
                sftp.get(remote + "/failure.json", str(artifact / "failed-deployment.json"))
            except Exception:
                pass
            raise RuntimeError(diagnostic)
        report = json.loads(result)
        (artifact / "deployment.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        return report
    finally:
        client.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    pack = commands.add_parser("package")
    pack.add_argument("output", type=Path)
    publish = commands.add_parser("deploy")
    publish.add_argument("artifact", type=Path)
    publish.add_argument("--host", required=True)
    args = parser.parse_args()
    print(json.dumps(package(args.output) if args.command == "package" else deploy(args.artifact, args.host)))
