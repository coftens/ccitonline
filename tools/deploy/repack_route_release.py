"""Reconstruct an exact public release archive from a verified baseline and a small byte patch."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import shutil
import tarfile
from deploy_route_release import load_manifest

def digest(data):
    return hashlib.sha256(data).hexdigest()

def manifest(path):
    return load_manifest(path, json.loads(path.read_text())['release'])

def content(archive, records, expected):
    assert digest(archive.read_bytes()) == expected, 'Archive hash mismatch'
    rows = {row['path']: row for row in records}
    with tarfile.open(archive) as tar:
        members = tar.getmembers()
        assert len(members) == len(rows) and {m.name for m in members} == set(rows)
        result = {}
        for member in members:
            row = rows[member.name]
            assert member.isfile() and member.size == row['bytes']
            data = tar.extractfile(member).read()
            assert digest(data) == row['sha256'], member.name
            result[member.name] = data
        return result

def add_files(tar, files):
    for name, data in sorted(files.items()):
        info = tarfile.TarInfo(name)
        info.size, info.mode, info.mtime = len(data), 0o644, 0
        tar.addfile(info, io.BytesIO(data))

def patch(old_manifest, old_archive, new_manifest, new_archive, work):
    assert not work.exists(), 'Use a new patch directory'
    old, new = manifest(old_manifest), manifest(new_manifest)
    before = content(old_archive, old['files'], old['archiveSha256'])
    after = content(new_archive, new['files'], new['archiveSha256'])
    assert set(before) == set(after), 'This reconstruction requires an unchanged file set'
    changed = {name: data for name, data in after.items() if before[name] != data}
    header = new_archive.read_bytes()
    assert header[:4] == b'\x1f\x8b\x08\x08', 'Unexpected gzip header'
    filename = header[10:header.index(b'\0', 10)].decode('ascii')
    assert filename == f"client-{new['release']}.tar"
    work.mkdir(parents=True)
    shutil.copy2(new_manifest, work / 'client.manifest.json')
    archive = work / 'patch.tar.gz'
    with tarfile.open(archive, 'w:gz') as tar:
        add_files(tar, changed)
    report = {'format': 'campus-client-repack-v1', 'baselineManifestSha256': digest(old_manifest.read_bytes()),
              'clientManifestSha256': digest(new_manifest.read_bytes()), 'archiveSha256': digest(archive.read_bytes()),
              'gzipFilename': filename, 'gzipMtime': int.from_bytes(header[4:8], 'little'),
              'files': [row for row in new['files'] if row['path'] in changed]}
    (work / 'patch.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'patchFiles': len(changed), 'patchBytes': archive.stat().st_size}))

def repack(old_manifest, old_archive, work, output):
    assert not output.exists() and not output.is_symlink(), 'Never overwrite an archive'
    old, new = manifest(old_manifest), manifest(work / 'client.manifest.json')
    plan = json.loads((work / 'patch.json').read_text())
    assert plan['format'] == 'campus-client-repack-v1'
    assert digest(old_manifest.read_bytes()) == plan['baselineManifestSha256']
    assert digest((work / 'client.manifest.json').read_bytes()) == plan['clientManifestSha256']
    before = content(old_archive, old['files'], old['archiveSha256'])
    old_rows, new_rows = ({row['path']: row for row in m['files']} for m in (old, new))
    assert set(old_rows) == set(new_rows)
    changed = [new_rows[name] for name in sorted(new_rows) if old_rows[name] != new_rows[name]]
    assert plan['files'] == changed, 'Patch must cover the exact file delta'
    before.update(content(work / 'patch.tar.gz', plan['files'], plan['archiveSha256']))
    for name, row in new_rows.items():
        assert len(before[name]) == row['bytes'] and digest(before[name]) == row['sha256']
    assert plan['gzipFilename'] == f"client-{new['release']}.tar"
    assert isinstance(plan['gzipMtime'], int) and 0 <= plan['gzipMtime'] < 2**32
    with output.open('xb') as file:
        with gzip.GzipFile(filename=plan['gzipFilename'], mode='wb', fileobj=file, mtime=plan['gzipMtime']) as compressed:
            with tarfile.open(fileobj=compressed, mode='w') as tar:
                add_files(tar, before)
    assert digest(output.read_bytes()) == new['archiveSha256'], 'Recompression differs; retain evidence and transfer the original archive'
    print(json.dumps({'passed': True, 'files': len(before), 'sha256': new['archiveSha256'], 'bytes': output.stat().st_size}))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('patch', 'repack'))
    parser.add_argument('--baseline-manifest', type=Path, required=True)
    parser.add_argument('--baseline-archive', type=Path, required=True)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.phase == 'patch':
        assert args.manifest and args.archive
        patch(args.baseline_manifest, args.baseline_archive, args.manifest, args.archive, args.work)
    else:
        assert args.output
        repack(args.baseline_manifest, args.baseline_archive, args.work, args.output)
