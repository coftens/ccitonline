"""Publish the reviewed r57-to-r59 story props delta behind an already staged r59 client."""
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
APPROVED = frozenset(('apps/client/package.json', 'apps/server/src/semester.ts', 'apps/server/src/wonders-props.ts', 'apps/server/src/wonders-script.ts', 'apps/server/src/wonders.ts', 'package-lock.json', 'packages/shared/src/closeup.ts', 'packages/shared/src/index.ts', 'packages/shared/src/mysteryProps.ts', 'packages/shared/src/protocol.ts'))
ADDED = frozenset(('apps/server/src/wonders-props.ts', 'packages/shared/src/closeup.ts', 'packages/shared/src/mysteryProps.ts'))
PUBLIC_FILES = ("package.json", "package-lock.json", "apps/client/package.json", "apps/server/package.json", "apps/server/tsconfig.json",
                "packages/shared/package.json", "packages/shared/classes.json")
PUBLIC_DIRS = ("apps/server/src", "packages/shared/src")


def need(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def committed_files(commit):
    files = {}
    for entry in git("ls-tree", "-r", "-z", commit, "--", *PUBLIC_FILES, *PUBLIC_DIRS).split(b"\0"):
        if not entry:
            continue
        header, name = entry.split(b"\t", 1)
        mode, kind, oid = header.split()
        need(kind == b"blob" and mode in (b"100644", b"100755"), "Runtime Git objects must be regular files")
        path = name.decode("utf-8")
        need(path in PUBLIC_FILES or path.startswith(tuple(p + "/" for p in PUBLIC_DIRS)), "Unexpected runtime scope")
        need(not any(p.startswith(".") for p in PurePosixPath(path).parts)
             and not path.endswith((".db", ".sqlite", ".pem", ".key")), "Private file in runtime scope")
        files[path] = git("cat-file", "blob", oid.decode())
    need(set(PUBLIC_FILES).issubset(files), "Incomplete runtime baseline")
    return files


def rows(files):
    return [{"path": path, "bytes": len(data), "sha256": sha(data)} for path, data in sorted(files.items())]


def package(output, base, source_commit, previous, directory, paths, previous_client_manifest, client_manifest):
    need(previous == "routes-r57" and directory == "routes-r59", "Only the reviewed r57-to-r59 overlay is supported")
    need(paths and len(paths) == len(set(paths)) and set(paths).issubset(APPROVED), "Supply the exact reviewed r59 paths")
    need(not git("status", "--porcelain").strip(), "Commit changes before packaging")
    output = Path(output)
    need(not output.is_symlink(), "Output must not be a link")
    output = output.resolve()
    need(output.is_relative_to(ROOT / "output") and not output.exists(), "Use a new directory beneath output")
    baseline = git("rev-parse", "--verify", base + "^{commit}").decode().strip()
    commit = git("rev-parse", "--verify", source_commit + "^{commit}").decode().strip()
    subprocess.run(["git", "merge-base", "--is-ancestor", baseline, commit], cwd=ROOT, check=True)
    before, after = committed_files(baseline), committed_files(commit)
    need(set(before).issubset(after) and set(after) - set(before) == ADDED, "Only the three reviewed story files may be added; removals are forbidden")
    changed = set(git("diff", "--name-only", "--no-renames", baseline, commit, "--", *PUBLIC_FILES, *PUBLIC_DIRS).decode().splitlines())
    need(changed == set(paths) and changed == {path for path in after if before.get(path) != after[path]},
         "Runtime Git delta differs from the reviewed path list")
    client_digests = []
    for manifest_path, release in ((previous_client_manifest, "r57"), (client_manifest, "r59")):
        path = Path(manifest_path)
        need(not path.is_symlink() and path.resolve(strict=True).is_relative_to(ROOT / "output"), "Client manifest must be a local public artifact")
        data = path.read_bytes()
        client = json.loads(data)
        need(client.get("format") == "campus-route-release-v1" and client.get("release") == release, "Unexpected client release")
        if release == "r59":
            need(client.get("sourceCommit") == commit, "Client and runtime must use the same new commit")
        client_digests.append(sha(data))
    operation = "runtime-r59-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ") + "-" + commit[:12]
    output.mkdir(parents=True)
    archive_path = output / "runtime-overlay.tar.gz"
    with tarfile.open(archive_path, "w:gz") as archive:
        for path in sorted(changed):
            data = after[path]
            entry = tarfile.TarInfo(path)
            entry.size, entry.mode, entry.mtime = len(data), 0o644, 0
            archive.addfile(entry, io.BytesIO(data))
    manifest = {"format": "campus-runtime-overlay-v1", "previousDirectory": previous, "directory": directory,
                "baselineCommit": baseline, "sourceCommit": commit, "operation": operation, "paths": sorted(changed),
                "beforeRuntime": rows(before), "afterRuntime": rows(after), "archiveSha256": sha(archive_path.read_bytes()),
                "previousClientManifestSha256": client_digests[0], "clientManifestSha256": client_digests[1]}
    (output / "runtime-overlay.manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {"artifact": str(output), "sourceCommit": commit, "baselineCommit": baseline,
            "paths": manifest["paths"], "archiveSha256": manifest["archiveSha256"], "operation": operation}


# Executes on the source only. Source/static staging is performed by deploy_route_release.py first.
REMOTE = r'''
import hashlib, json, os, re, subprocess, sys, tarfile, time, urllib.request
from pathlib import Path, PurePosixPath

BASE = Path('/srv/czcit')
TMP_ROOT = Path('/tmp')
NODE = '/opt/czcit-node/bin/node'
BACKUP_SCRIPT = '/usr/local/lib/czcit/backup_database.py'
READY_TIMEOUT = 40
APPROVED = {'apps/client/package.json', 'apps/server/src/semester.ts', 'packages/shared/src/protocol.ts', 'packages/shared/src/closeup.ts', 'packages/shared/src/index.ts', 'apps/server/src/wonders.ts', 'apps/server/src/wonders-props.ts', 'apps/server/src/wonders-script.ts', 'package-lock.json', 'packages/shared/src/mysteryProps.ts'}
ADDED = {'packages/shared/src/closeup.ts', 'apps/server/src/wonders-props.ts', 'packages/shared/src/mysteryProps.ts'}
PUBLIC_FILES = ('package.json', 'package-lock.json', 'apps/client/package.json', 'apps/server/package.json', 'apps/server/tsconfig.json',
                'packages/shared/package.json', 'packages/shared/classes.json')
PUBLIC_DIRS = ('apps/server/src', 'packages/shared/src')
NODE_CHECK = r"""
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WONDER_TICKET_REQUIREMENTS } from './packages/shared/src/progress.ts';
import { INVITATION_COIN_BONUS } from './packages/shared/src/invitations.ts';
import { farmToolWaterCost } from './packages/shared/src/farmEnchantments.ts';
assert.equal(realpathSync(fileURLToPath(import.meta.resolve('@cziu/shared'))), realpathSync('packages/shared/src/index.ts'));
assert.equal(WONDER_TICKET_REQUIREMENTS.price, 10000);
assert.equal(INVITATION_COIN_BONUS, 200);
assert.equal(farmToolWaterCost(1, 3, null), 3);
import { PRE, NODES, DECOR, DRESS } from './apps/server/src/wonders-script.ts';
import { PRE_PROPS, NODE_PROPS, DECOR_PROPS } from './apps/server/src/wonders-props.ts';
import { ITEM_PROPS } from './packages/shared/src/mysteryProps.ts';
for (const [props, items] of [[PRE_PROPS, PRE], [NODE_PROPS, NODES]]) {
  for (const id of Object.keys(props)) assert(items.some(item => item.id === id), 'Unknown story prop: ' + id);
}
for (const id of Object.keys(DECOR_PROPS))
  assert(DECOR.some(item => item.id === id) || JSON.stringify(DRESS).includes(JSON.stringify(id)), 'Unknown decor prop: ' + id);
assert(Object.keys(ITEM_PROPS).length > 0);
console.log('story props, retained economy/water constants and shared resolution passed');
"""

def need(value, message):
    if not value:
        raise ValueError(message)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def plain(root, relative):
    p = PurePosixPath(relative)
    need(relative and p.as_posix() == relative and not p.is_absolute() and '..' not in p.parts and '\\' not in relative, 'Invalid path')
    target = root
    for part in p.parts:
        target /= part
        need(not target.is_symlink(), 'Unexpected link in public source/artifact')
    need(target.resolve().is_relative_to(root.resolve(strict=True)), 'Path left its root')
    return target

def pointer(path):
    need(path.is_symlink(), 'Expected a directory/data/environment link')
    value = Path(os.readlink(path))
    return Path(os.path.normpath(str(value if value.is_absolute() else path.parent / value)))

def layout(release):
    need(release.is_dir() and not release.is_symlink(), 'Release must be a real directory')
    need(pointer(release / 'apps/server/data') == BASE / 'shared/data', 'Shared data pointer changed')
    namespace = plain(release, 'node_modules/@cziu')
    need(namespace.is_dir(), 'Missing workspace dependencies')
    link = namespace / 'shared'
    need(link.is_symlink() and link.resolve(strict=True) == plain(release, 'packages/shared'), 'Shared workspace resolves another release')
    for folder in (release, plain(release, 'apps/server')):
        for path in folder.glob('.env*'):
            need(path.is_symlink() and pointer(path).is_relative_to(BASE / 'shared'), 'Environment must remain an external link')

def records(values, runtime=False):
    need(isinstance(values, list) and values, 'Missing records')
    result = {}
    for row in values:
        path = row.get('path')
        need(isinstance(path, str) and path not in result, 'Duplicate or invalid record path')
        p = PurePosixPath(path)
        need(path and p.as_posix() == path and not p.is_absolute() and '..' not in p.parts and '\\' not in path
             and not any(s.startswith('.') for s in p.parts) and not path.endswith(('.db','.sqlite','.pem','.key','.map')), 'Private/invalid artifact path')
        if runtime:
            need(path in PUBLIC_FILES or path.startswith(tuple(name + '/' for name in PUBLIC_DIRS)), 'Unexpected runtime file')
        need(type(row.get('bytes')) is int and row['bytes'] >= 0 and re.fullmatch(r'[0-9a-f]{64}', row.get('sha256','')), 'Invalid record size/digest')
        result[path] = row
    return result

def verify_runtime(release, values):
    expected = records(values, True)
    actual = set(PUBLIC_FILES)
    for name in PUBLIC_DIRS:
        root = plain(release, name)
        need(root.is_dir(), 'Missing public runtime directory')
        for folder, dirs, files in os.walk(root, followlinks=False):
            for part in dirs:
                need(not (Path(folder) / part).is_symlink(), 'Linked public runtime directory')
            actual.update((Path(folder) / file).relative_to(release).as_posix() for file in files)
    need(actual == set(expected), 'Public runtime file set differs')
    for path, row in expected.items():
        target = plain(release, path)
        need(target.is_file() and target.stat().st_size == row['bytes'] and digest(target) == row['sha256'], 'Runtime hash differs: ' + path)

def verify_client(release, version, expected_digest, commit=None):
    path = plain(release, '.route-release-manifest.json')
    need(path.is_file() and digest(path) == expected_digest, 'Client manifest differs from the reviewed public artifact')
    m = json.loads(path.read_text())
    need(m.get('format') == 'campus-route-release-v1' and m.get('release') == version, 'Unexpected client version')
    need(re.fullmatch(r'[0-9a-f]{40}', m.get('sourceCommit','')), 'Invalid client source commit')
    if commit is not None:
        need(m['sourceCommit'] == commit, 'Client/runtime commit mismatch')
    routes = {'release': version, 'assets': ['https://' + host + '/releases/' + version + '/' for host in
              ('47.100.217.181','jp.czcit.online:9443','czcit.online')], 'realtime': [
              {'id':'domestic','url':'wss://47.100.217.181/campus/ws'}, {'id':'japan','url':'wss://jp.czcit.online:9443/campus/ws'},
              {'id':'cdn','url':'wss://czcit.online/campus/ws'}], 'probePath':'route-probe.bin'}
    need(m.get('routes') == routes, 'Client routes changed')
    files = records(m.get('files'))
    entry = m['entry']
    need({'index.html','route-boot.js','route-probe.bin',entry['module'],*entry['css']}.issubset(files), 'Missing client entry')
    root = plain(release, 'apps/client/dist')
    for name, row in files.items():
        target = plain(root, name)
        need(target.is_file() and target.stat().st_size == row['bytes'] and digest(target) == row['sha256'], 'Client hash differs: ' + name)
    text = plain(root, 'index.html').read_text()
    for name, expected in (('ROUTES',routes),('ENTRY',entry)):
        marker = 'window.__CAMPUS_' + name + '__='
        need(text.count(marker) == 1, 'Missing/duplicate bootstrap marker')
        tail = text.split(marker, 1)[1]
        value, end = json.JSONDecoder().raw_decode(tail)
        need(value == expected and tail[end:].startswith(';'), 'Client bootstrap differs')

def load(work):
    need(work.is_dir() and not work.is_symlink() and work.resolve().parent == TMP_ROOT
         and work.name.startswith('czcit-runtime-overlay-'), 'Unexpected upload directory')
    manifest_path = plain(work, 'runtime-overlay.manifest.json')
    m = json.loads(manifest_path.read_text())
    need((m.get('format'),m.get('previousDirectory'),m.get('directory')) ==
         ('campus-runtime-overlay-v1','routes-r57','routes-r59'), 'Unexpected runtime overlay')
    paths = m.get('paths')
    need(isinstance(paths,list) and paths and len(paths) == len(set(paths)) and set(paths).issubset(APPROVED), 'Unreviewed runtime paths')
    before, after = records(m.get('beforeRuntime'),True), records(m.get('afterRuntime'),True)
    need(set(before).issubset(after) and set(after) - set(before) == ADDED and set(PUBLIC_FILES).issubset(before) and APPROVED.issubset(after), 'Incomplete runtime scope')
    need({path for path in after if before.get(path) != after[path]} == set(paths), 'Manifest delta differs')
    for key in ('baselineCommit','sourceCommit'):
        need(re.fullmatch(r'[0-9a-f]{40}',m.get(key,'')), 'Invalid Git identity')
    for key in ('archiveSha256','previousClientManifestSha256','clientManifestSha256'):
        need(re.fullmatch(r'[0-9a-f]{64}',m.get(key,'')), 'Invalid artifact digest')
    need(re.fullmatch(r'runtime-r59-[0-9]{8}T[0-9]{12}Z-' + m['sourceCommit'][:12],m.get('operation','')), 'Invalid operation name')
    archive_path = plain(work,'runtime-overlay.tar.gz')
    need(digest(archive_path) == m['archiveSha256'], 'Archive digest differs')
    payload = {}
    with tarfile.open(archive_path) as archive:
        members = archive.getmembers()
        need(len(members) == len(paths) and {entry.name for entry in members} == set(paths), 'Archive paths differ')
        for entry in members:
            row = after[entry.name]
            need(entry.isfile() and entry.size == row['bytes'], 'Archive members must be regular files')
            data = archive.extractfile(entry).read()
            need(hashlib.sha256(data).hexdigest() == row['sha256'], 'Archive source digest differs')
            payload[entry.name] = data
    return m, payload

def run(*args, cwd=None, timeout=30):
    return subprocess.check_output(args,cwd=cwd,text=True,stderr=subprocess.STDOUT,timeout=timeout).strip()

def health():
    url = 'http://127.0.0.1/campus/api/health'
    request = urllib.request.Request(url,headers={'Host':'czcit.online'})
    with urllib.request.urlopen(request,timeout=3) as response:
        need(response.status == 200 and response.geturl() == url and json.load(response).get('ok') is True, 'Source health failed')

def process_cwd(pid):
    return Path(os.readlink('/proc/' + pid + '/cwd'))

def service_state():
    pid = run('systemctl','show','czcit','-p','MainPID','--value',timeout=5)
    need(pid.isdigit() and int(pid) > 0, 'Missing source PID')
    return {'pid':pid,'cwd':str(process_cwd(pid))}

def ready(release, previous_pid=None):
    until = time.monotonic() + READY_TIMEOUT
    while True:
        try:
            state = service_state()
            need(Path(state['cwd']) == release / 'apps/server', 'Source process uses another release')
            need(previous_pid is None or state['pid'] != previous_pid, 'Source PID did not change')
            health()
            return state
        except Exception:
            if time.monotonic() >= until:
                raise RuntimeError('Source startup did not pass cwd/PID/health checks')
            time.sleep(.25)

def save(path,value):
    need(not path.exists() and not path.is_symlink(), 'Keep existing publication evidence')
    with path.open('x',encoding='utf-8') as file:
        json.dump(value,file,indent=2)
        file.write('\n')

def source_paths():
    need(BASE.is_dir() and not BASE.is_symlink(), 'Unexpected source base')
    releases = plain(BASE,'releases')
    need(releases.is_dir(), 'Missing releases directory')
    old,new = plain(releases,'routes-r57'),plain(releases,'routes-r59')
    need(pointer(BASE / 'current') == old, 'Current must still be routes-r57')
    layout(old)
    layout(new)
    configured = run('systemctl','show','czcit','-p','WorkingDirectory','--value',timeout=5)
    need(Path(configured) == BASE / 'current/apps/server', 'Service WorkingDirectory must use current')
    return old,new

def inspect(m, old, new, after=False):
    verify_runtime(old,m['beforeRuntime'])
    verify_runtime(new,m['afterRuntime'] if after else m['beforeRuntime'])
    verify_client(old,'r57',m['previousClientManifestSha256'])
    verify_client(new,'r59',m['clientManifestSha256'],m['sourceCommit'])
    before = service_state()
    running = Path(before['cwd']).parent.parent
    need(running == old and Path(before['cwd']) == running / 'apps/server', 'Unexpected running source release')
    layout(running)
    verify_runtime(running,m['beforeRuntime'])
    health()
    return before

def stage(work):
    m,payload = load(work)
    old,new = source_paths()
    marker = plain(new,'.story-props-staged.json')
    need(not marker.exists(), 'Overlay has already been staged')
    before = inspect(m,old,new)
    for name,data in payload.items():
        target = plain(new,name)
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.parent / ('.runtime-overlay-' + m['operation'] + '-' + target.name)
        need(not temporary.exists() and not temporary.is_symlink(), 'Existing pending source file')
        try:
            with temporary.open('xb') as file:
                file.write(data)
                file.flush()
                os.fsync(file.fileno())
            temporary.chmod(0o644)
            os.replace(temporary,target)  # Replacing the inode also breaks any copied hard link.
        finally:
            if temporary.exists():
                temporary.unlink()
        original = plain(old,name)
        need(target.stat().st_nlink == 1, 'Copied source still shares an inode')
        if name not in ADDED:
            need((target.stat().st_dev,target.stat().st_ino) !=
                 (original.stat().st_dev,original.stat().st_ino), 'Copied source still shares an inode')
        else:
            need(not original.exists(), 'An added story path already exists in the old release')
    need(pointer(BASE / 'current') == old and service_state() == before, 'Source changed during staging')
    layout(new)
    inspect(m,old,new,True)
    run(NODE,'--import','tsx','--input-type=module','-e',NODE_CHECK,cwd=new)
    need(pointer(BASE / 'current') == old and service_state() == before, 'Source changed during constant checks')
    inspect(m,old,new,True)
    save(plain(new,'.story-props-manifest.json'),m)
    result = {'sourceCommit':m['sourceCommit'],'manifestSha256':digest(plain(work,'runtime-overlay.manifest.json')),
              'operation':m['operation'],'previous':str(old),'staged':str(new),'before':before,'runtimeFiles':len(m['afterRuntime']),
              'constantsChecked':True,'clientRelease':'r59','sharedDataPointer':str(BASE / 'shared/data')}
    save(marker,result)
    save(plain(work,'stage.json'),result)
    return result

def switch(destination, operation, label, expected):
    need(pointer(BASE / 'current') == expected, 'Current changed before replacement')
    pending = BASE / ('current.runtime-overlay-' + operation + '-' + label)
    need(not pending.exists() and not pending.is_symlink(), 'Existing pending current link')
    pending.symlink_to(destination,target_is_directory=True)
    try:
        need(pointer(BASE / 'current') == expected, 'Current changed while preparing replacement')
        os.replace(pending,BASE / 'current')
    finally:
        if pending.is_symlink():
            pending.unlink()

def activate(work):
    m,_ = load(work)
    old,new = source_paths()
    staged = json.loads(plain(new,'.story-props-staged.json').read_text())
    saved = json.loads(plain(new,'.story-props-manifest.json').read_text())
    need(saved == m and staged.get('manifestSha256') == digest(plain(work,'runtime-overlay.manifest.json'))
         and staged.get('sourceCommit') == m['sourceCommit'] and staged.get('constantsChecked') is True, 'Missing successful matching overlay stage')
    before = inspect(m,old,new,True)
    need(before == staged['before'], 'Source PID/cwd changed since staging')
    backups = plain(BASE,'backups')
    backups.mkdir(exist_ok=True)
    backup = backups / m['operation']
    need(not backup.exists() and not backup.is_symlink(), 'Do not overwrite activation evidence')
    backup.mkdir(mode=0o700)
    save(backup / 'manifest.json',m)
    save(backup / 'before.json',before)
    switched = False
    try:
        run('python3',BACKUP_SCRIPT,'--directory',str(backup / 'database'),timeout=90)
        need(pointer(BASE / 'current') == old and service_state() == before, 'Source changed during database backup')
        inspect(m,old,new,True)
        switch(new,m['operation'],'next',old)
        switched = True
        run('systemctl','restart','czcit')
        after = ready(new,before['pid'])
        need(pointer(BASE / 'current') == new, 'Current changed after restart')
        layout(new)
        verify_runtime(new,m['afterRuntime'])
        verify_runtime(old,m['beforeRuntime'])
        verify_client(new,'r59',m['clientManifestSha256'],m['sourceCommit'])
        verify_client(old,'r57',m['previousClientManifestSha256'])
        result = {'sourceCommit':m['sourceCommit'],'previous':str(old),'current':str(new),'before':before,'after':after,
                  'health':True,'runtimeFiles':len(m['afterRuntime']),'clientRelease':'r59','backup':str(backup),
                  'databaseBackupDirectory':str(backup / 'database'),'sharedDataPointer':str(BASE / 'shared/data')}
        save(backup / 'deployment.json',result)
        save(plain(work,'deployment.json'),result)
        return result
    except BaseException as original:
        recovery = []
        if switched:
            try:
                observed = pointer(BASE / 'current')
                need(observed in (old,new), 'Current was advanced by another publication; recovery skipped')
                if observed == new:
                    switch(old,m['operation'],'rollback',new)
                verify_runtime(old,m['beforeRuntime'])
                layout(old)
                run('systemctl','restart','czcit')
                ready(old)
            except BaseException as error:
                recovery.append(str(error))
        failure = {'errorClass':type(original).__name__,'activationSwitched':switched,'recoveryErrors':recovery,
                   'databaseRestored':False,'databaseBackupDirectory':str(backup / 'database')}
        for path in (backup / 'failure.json',plain(work,'failure-activate.json')):
            try:
                save(path,failure)
            except BaseException as error:
                recovery.append('Failure evidence: ' + str(error))
        if recovery:
            raise RuntimeError('Runtime activation failed; recovery/evidence needs inspection: ' + '; '.join(recovery)) from original
        raise

if __name__ == '__main__':
    phase,work = sys.argv[1],Path(sys.argv[2])
    need(phase in ('stage','activate'),'Use stage or activate')
    try:
        print(json.dumps(stage(work) if phase == 'stage' else activate(work)))
    except BaseException as error:
        if work.is_dir() and not work.is_symlink() and work.resolve().parent == TMP_ROOT and work.name.startswith('czcit-runtime-overlay-'):
            failure_path = work / ('failure-' + phase + '.json')
            if not failure_path.exists() and not failure_path.is_symlink():
                save(failure_path,{'errorClass':type(error).__name__,'phase':phase,'confirmation':'failed; inspect retained candidate/evidence'})
        raise
'''


def deploy(artifact, host, phase, known_hosts):
    import paramiko
    artifact = Path(artifact)
    need(not artifact.is_symlink() and artifact.resolve(strict=True).is_relative_to(ROOT / "output"), "Artifact must remain beneath output")
    artifact = artifact.resolve(strict=True)
    need(phase in ("stage", "activate") and re.fullmatch(r"[0-9A-Za-z.-]+", host), "Invalid deployment target/phase")
    known_hosts = Path(known_hosts)
    need(known_hosts.is_file() and not known_hosts.is_symlink() and known_hosts.resolve(strict=True) ==
         ROOT / "output/story-props-r59/known_hosts", "Use the already verified r57 public known-host file")
    m = json.loads((artifact / "runtime-overlay.manifest.json").read_text(encoding="utf-8"))
    need((m.get("format"),m.get("previousDirectory"),m.get("directory")) ==
         ("campus-runtime-overlay-v1","routes-r57","routes-r59"), "Unexpected runtime overlay")
    need(re.fullmatch(r"[0-9a-f]{40}",m.get("sourceCommit","")) and re.fullmatch(
         r"runtime-r59-[0-9]{8}T[0-9]{12}Z-" + m["sourceCommit"][:12],m.get("operation","")), "Invalid operation identity")
    need(sha((artifact / "runtime-overlay.tar.gz").read_bytes()) == m.get("archiveSha256"), "Overlay archive digest differs")
    remote = "/tmp/czcit-runtime-overlay-" + m["operation"]
    client = paramiko.SSHClient()
    client.load_host_keys(str(known_hosts))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    password = getpass.getpass("SSH password (not saved): ")
    try:
        client.connect(host, port=22, username="root", password=password, timeout=12, banner_timeout=12,
                       auth_timeout=12, look_for_keys=False, allow_agent=False)
        del password
        sftp = client.open_sftp()
        if phase == "stage":
            sftp.mkdir(remote)
            for name in ("runtime-overlay.tar.gz", "runtime-overlay.manifest.json"):
                sftp.put(str(artifact / name), remote + "/" + name)
            with sftp.file(remote + "/publish.py", "w") as file:
                file.write(REMOTE.encode("utf-8"))
        try:
            _, stdout, stderr = client.exec_command("nohup python3 -B " + shlex.quote(remote + "/publish.py") + " "
                                                  + phase + " " + shlex.quote(remote), timeout=240)
            result, diagnostic = stdout.read().decode(), stderr.read().decode()
            status = stdout.channel.recv_exit_status()
        except Exception as error:
            raise RuntimeError("Remote status is unconfirmed; inspect retained evidence in " + remote) from error
        if status != 0:
            for name in ("failure-" + phase + ".json", "stage.json", "deployment.json"):
                destination = artifact / ("remote-" + name)
                if not destination.exists():
                    try:
                        sftp.get(remote + "/" + name,str(destination))
                    except OSError:
                        pass
            raise RuntimeError(diagnostic)
        report = json.loads(result)
        (artifact / ("stage.json" if phase == "stage" else "deployment.json")).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        return report
    finally:
        client.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    pack = commands.add_parser("package")
    pack.add_argument("output", type=Path)
    pack.add_argument("--base", required=True)
    pack.add_argument("--source-commit", required=True)
    pack.add_argument("--previous", default="routes-r57")
    pack.add_argument("--directory", default="routes-r59")
    pack.add_argument("--path", action="append", required=True, dest="paths")
    pack.add_argument("--previous-client-manifest", type=Path, required=True)
    pack.add_argument("--client-manifest", type=Path, required=True)
    publish = commands.add_parser("deploy")
    publish.add_argument("phase", choices=("stage", "activate"))
    publish.add_argument("artifact", type=Path)
    publish.add_argument("--host", required=True)
    publish.add_argument("--known-hosts", type=Path, required=True)
    args = parser.parse_args()
    result = package(args.output, args.base, args.source_commit, args.previous, args.directory, args.paths,
                     args.previous_client_manifest, args.client_manifest) if args.command == "package" else \
        deploy(args.artifact, args.host, args.phase, args.known_hosts)
    print(json.dumps(result))
