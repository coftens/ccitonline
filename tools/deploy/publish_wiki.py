"""Package the public Wiki and publish it independently of the game release and player data."""
from __future__ import annotations

import argparse
import getpass
import hashlib
import io
import json
from pathlib import Path
import re
import shlex
import subprocess
import tarfile
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def package(build: Path, output: Path) -> dict:
    build, output = build.resolve(strict=True), output.resolve()
    assert build.is_relative_to(ROOT / "output") and output.is_relative_to(ROOT / "output")
    assert not output.exists(), "Use a new artifact directory"
    assert not subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT).strip(), "Commit changes before packaging"
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    index, images = build / "index.html", build / "img"
    assert index.is_file() and not index.is_symlink() and index.resolve().is_relative_to(build)
    assert images.is_dir() and not images.is_symlink() and images.resolve().is_relative_to(build)
    html = index.read_bytes()
    assert html.lower().startswith(b"<!doctype html>")
    assert all(marker not in html for marker in (b"__FONT__", b"/*__DATA__*/", b"/*__PAGES__*/", b"/*__PEOPLE__*/", b"/*__ICONS__*/", b"/*__AVATARS__*/"))
    files = {"index.html": html}
    for path in sorted(images.iterdir()):
        if path.suffix.lower() not in (".png", ".jpg"):
            continue
        assert path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(build)
        assert re.fullmatch(r"[A-Za-z0-9_-]+\.(png|jpg)", path.name)
        files["img/" + path.name] = path.read_bytes()
    assert len(files) > 1
    release = "wiki-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + commit[:12]
    output.mkdir(parents=True)
    with tarfile.open(output / "wiki.tar.gz", "w:gz") as archive:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size, info.mode, info.mtime = len(data), 0o644, 0
            archive.addfile(info, io.BytesIO(data))
    manifest = {"format": "campus-wiki-release-v1", "release": release, "sourceCommit": commit,
                "files": [{"path": name, "bytes": len(data), "sha256": sha(data)} for name, data in files.items()],
                "archiveSha256": sha((output / "wiki.tar.gz").read_bytes()),
                "configSha256": sha((ROOT / "tools/deploy/czcit-wiki.conf").read_bytes())}
    (output / "wiki.manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"release": release, "sourceCommit": commit, "files": len(files),
            "bytes": sum(len(data) for data in files.values()), "archiveSha256": manifest["archiveSha256"], "artifact": str(output)}


# Runs on the source server. No game runtime, database or upload directory is opened or changed.
REMOTE = r'''
import hashlib, json, os, re, shutil, subprocess, sys, tarfile, time, urllib.request, urllib.error
from pathlib import Path, PurePosixPath

work = Path(sys.argv[1]).resolve(strict=True)
assert work.parent == Path('/tmp') and work.name.startswith('czcit-wiki-')
m = json.loads((work / 'wiki.manifest.json').read_text())
assert m['format'] == 'campus-wiki-release-v1'
name = m['release']
assert re.fullmatch(r'wiki-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}', name)
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert digest(work / 'wiki.tar.gz') == m['archiveSha256']
assert digest(work / 'czcit-wiki.conf') == m['configSha256']
records = {r['path']: r for r in m['files']}
assert len(records) == len(m['files']) and 'index.html' in records
for path, r in records.items():
    assert path == 'index.html' or re.fullmatch(r'img/[A-Za-z0-9_-]+\.(png|jpg)', path)
    assert PurePosixPath(path).as_posix() == path
    assert isinstance(r['bytes'], int) and r['bytes'] > 0 and re.fullmatch(r'[0-9a-f]{64}', r['sha256'])
with tarfile.open(work / 'wiki.tar.gz') as archive:
    entries = archive.getmembers()
    assert len(entries) == len(records) and {e.name for e in entries} == set(records)
    for e in entries:
        assert e.isfile() and e.size == records[e.name]['bytes']
        assert hashlib.sha256(archive.extractfile(e).read()).hexdigest() == records[e.name]['sha256']

base = Path('/srv/czcit-wiki')
assert not base.is_symlink()
base.mkdir(exist_ok=True)
releases = base / 'releases'
assert not releases.is_symlink()
releases.mkdir(exist_ok=True)
release = releases / name
assert not release.exists() and not release.is_symlink()
release.mkdir()
with tarfile.open(work / 'wiki.tar.gz') as archive:
    for e in archive.getmembers():
        target = release / e.name
        assert target.resolve().is_relative_to(release.resolve())
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(archive.extractfile(e).read())
        target.chmod(0o644)
assert all(digest(release / path) == r['sha256'] for path, r in records.items())
shutil.copy2(work / 'wiki.manifest.json', release / '.wiki-manifest.json')

def run(*args):
    return subprocess.check_output(args, text=True).strip()
def health():
    request = urllib.request.Request('http://127.0.0.1/campus/api/health', headers={'Host': 'czcit.online'})
    with urllib.request.urlopen(request, timeout=12) as response:
        assert json.load(response).get('ok') is True
def source_state():
    root = Path('/srv/czcit/current').resolve(strict=True)
    return {'gameCurrent': str(root), 'gameIndexSha256': digest(root / 'apps/client/dist/index.html'),
            'gamePID': run('systemctl', 'show', 'czcit', '-p', 'MainPID', '--value')}
def wiki_health():
    image = next(path for path in records if path.startswith('img/'))
    for path in ('index.html', image):
        uri = '/wiki/' if path == 'index.html' else '/wiki/' + path
        request = urllib.request.Request('http://127.0.0.1' + uri, headers={'Host': 'czcit.online'})
        with urllib.request.urlopen(request, timeout=3) as response:
            assert response.status == 200
            actual = hashlib.sha256(response.read()).hexdigest()
            assert actual == records[path]['sha256'], 'Wiki origin hash mismatch: ' + path + ' ' + actual
    try:
        request = urllib.request.Request('http://127.0.0.1/wiki/img/__wiki_missing__.png', headers={'Host': 'czcit.online'})
        urllib.request.urlopen(request, timeout=3).close()
        raise AssertionError('Missing Wiki image must return 404')
    except urllib.error.HTTPError as error:
        assert error.code == 404

health()
before = source_state()
assert before['gamePID'].isdigit() and before['gamePID'] != '0'
site = Path('/etc/nginx/sites-enabled/czcit.conf').resolve(strict=True)
site_mode = site.stat().st_mode & 0o777
previous = site.read_bytes()
text = previous.decode('utf-8')
root_marker = '    root /srv/czcit/current/apps/client/dist;'
include = '    include /etc/nginx/czcit-wiki.conf;'
assert text.count(root_marker) == 1
assert text.count(include) <= 1 and (include in text or not re.search(r'location\s+(?:\^~\s+|=\s+)?/wiki(?:/|\s)', text))
updated = text if include in text else text.replace(root_marker, root_marker + '\n' + include, 1)
fragment = Path('/etc/nginx/czcit-wiki.conf')
assert not fragment.is_symlink()
current = base / 'current'
assert not current.exists() or current.is_symlink()
old_target = current.resolve(strict=True) if current.is_symlink() else None
assert old_target is None or old_target.is_relative_to(releases.resolve())
backup = base / 'backups' / name
assert not backup.parent.is_symlink()
backup.mkdir(parents=True)
shutil.copy2(site, backup / 'site.conf')
(backup / 'site.conf').chmod(0o600)
had_fragment = fragment.exists()
fragment_mode = fragment.stat().st_mode & 0o777 if had_fragment else None
if had_fragment:
    shutil.copy2(fragment, backup / 'wiki.conf')
    (backup / 'wiki.conf').chmod(0o600)
(backup / 'state.json').write_text(json.dumps({'previousWiki': str(old_target) if old_target else None,
    'site': str(site), 'hadFragment': had_fragment, 'before': before}, indent=2) + '\n')

def switch(target):
    pending = base / ('current.next-' + name)
    assert not pending.exists() and not pending.is_symlink()
    pending.symlink_to(target, target_is_directory=True)
    os.replace(pending, current)

try:
    switch(release)
    shutil.copyfile(work / 'czcit-wiki.conf', fragment)
    fragment.chmod(0o644)
    site.write_text(updated, encoding='utf-8')
    subprocess.run(['nginx', '-t'], check=True)
    subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    health()
    # A successful reload signals the master; new workers may not be accepting requests yet.
    deadline, readiness_attempts = time.monotonic() + 10, 0
    while True:
        readiness_attempts += 1
        try:
            wiki_health()
            break
        except (AssertionError, urllib.error.URLError, TimeoutError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.25)
    after = source_state()
    assert before == after, 'The game changed during Wiki publication'
except BaseException as original:
    recovery_errors = []
    def recover(label, action):
        try:
            action()
        except BaseException as error:
            recovery_errors.append(label + ': ' + str(error))
    def restore_current():
        if old_target is not None:
            switch(old_target)
        elif current.is_symlink():
            current.unlink()
    def restore_site():
        shutil.copy2(backup / 'site.conf', site)
        site.chmod(site_mode)
    def restore_fragment():
        if had_fragment:
            shutil.copy2(backup / 'wiki.conf', fragment)
            fragment.chmod(fragment_mode)
        elif fragment.exists():
            fragment.unlink()
    recover('Wiki current', restore_current)
    recover('Nginx site', restore_site)
    recover('Nginx Wiki fragment', restore_fragment)
    recover('Nginx validation', lambda: subprocess.run(['nginx', '-t'], check=True))
    recover('Nginx reload', lambda: subprocess.run(['systemctl', 'reload', 'nginx'], check=True))
    if recovery_errors:
        raise RuntimeError('Wiki rollback needs attention: ' + '; '.join(recovery_errors)) from original
    raise
report = {'release': name, 'sourceCommit': m['sourceCommit'], 'files': len(records),
          'wikiCurrent': str(current.resolve()), 'backup': str(backup), 'health': True,
          'readinessAttempts': readiness_attempts, 'before': before, 'after': after}
(work / 'deployment.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report))
'''


def deploy(artifact: Path, host: str) -> dict:
    import paramiko
    artifact = artifact.resolve(strict=True)
    assert artifact.is_relative_to(ROOT / "output")
    manifest = json.loads((artifact / "wiki.manifest.json").read_text(encoding="utf-8"))
    assert manifest["archiveSha256"] == sha((artifact / "wiki.tar.gz").read_bytes())
    assert manifest["configSha256"] == sha((ROOT / "tools/deploy/czcit-wiki.conf").read_bytes())
    assert re.fullmatch(r"[0-9A-Za-z.-]+", host)
    password = getpass.getpass("SSH password (not saved): ")
    client = paramiko.SSHClient()
    client.load_system_host_keys()
    # Dedicated public host-key file; credentials never enter an artifact or a command line.
    known = ROOT / "output/wiki-known-hosts"
    if known.exists():
        client.load_host_keys(str(known))
    else:
        known.touch()
        client.load_host_keys(str(known))
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        client.connect(host, port=22, username="root", password=password, timeout=12,
                       banner_timeout=12, auth_timeout=12, look_for_keys=False, allow_agent=False)
        del password
        sftp = client.open_sftp()
        remote = "/tmp/czcit-wiki-" + manifest["release"]
        sftp.mkdir(remote)
        sftp.put(str(artifact / "wiki.tar.gz"), remote + "/wiki.tar.gz")
        sftp.put(str(artifact / "wiki.manifest.json"), remote + "/wiki.manifest.json")
        sftp.put(str(ROOT / "tools/deploy/czcit-wiki.conf"), remote + "/czcit-wiki.conf")
        with sftp.file(remote + "/publish.py", "w") as f:
            f.write(REMOTE.encode("utf-8"))
        _, stdout, stderr = client.exec_command("python3 -B " + shlex.quote(remote + "/publish.py") + " " + shlex.quote(remote), timeout=60)
        result, diagnostic = stdout.read().decode(), stderr.read().decode()
        assert stdout.channel.recv_exit_status() == 0, diagnostic
        report = json.loads(result)
        (artifact / "deployment.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return report
    finally:
        client.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    pack = commands.add_parser("package")
    pack.add_argument("build", type=Path)
    pack.add_argument("output", type=Path)
    publish = commands.add_parser("deploy")
    publish.add_argument("artifact", type=Path)
    publish.add_argument("--host", required=True)
    args = parser.parse_args()
    report = package(args.build, args.output) if args.command == "package" else deploy(args.artifact, args.host)
    print(json.dumps(report, ensure_ascii=False))
