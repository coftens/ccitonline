"""Check versioned route packaging/staging in isolated fixtures; POSIX also exercises atomic rollback."""
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

from check_route_release import module, rejected


ROOT = Path(__file__).resolve().parents[2]
INDEX = '<html><head><script type="module" crossorigin src="/assets/index-example.js"></script><link rel="stylesheet" crossorigin href="/assets/index-example.css"></head><body></body></html>'
BOOT = 'window.bootReady=true;'


def packaged_fixture(build, deploy, root, release):
    repository = root / 'repo'
    dist = repository / 'apps/client/dist'
    (dist / 'assets').mkdir(parents=True)
    (dist / 'index.html').write_text(INDEX, encoding='utf-8')
    (dist / 'route-boot.js').write_text(BOOT, encoding='utf-8')
    (dist / 'assets/index-example.js').write_bytes(b'export const ok=true;')
    (dist / 'assets/index-example.css').write_bytes(b'body{color:tan}')
    (repository / 'output').mkdir()
    subprocess.run(['git', 'init', '--quiet', '--initial-branch=fixture', str(repository)], check=True, capture_output=True)
    subprocess.run(['git', '-C', str(repository), '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
                    'commit', '--allow-empty', '--quiet', '-m', 'fixture'], check=True, capture_output=True)
    output = repository / 'output/release'
    with patch.object(build, 'ROOT', repository):
        summary = build.package(output) if release == 'r52' else build.package(output, release)
        rejected(lambda: build.package(output, release))
        rejected(lambda: build.package(root / 'outside', release))
    archive = Path(summary['archive'])
    manifest = Path(summary['manifest'])
    assert archive.name == f'client-{release}.tar.gz' and manifest.name == f'client-{release}.manifest.json'
    assert json.loads((output / 'release.json').read_text()) == summary
    data = deploy.load_manifest(manifest) if release == 'r52' else deploy.load_manifest(manifest, release)
    assert data['release'] == release and data['routes'] == build.release_routes(release)
    assert summary['sourceCommit'] == data['sourceCommit'] and summary['sha256'] == data['archiveSha256']
    with tarfile.open(archive) as package:
        assert len(package.getmembers()) == len(data['files'])
        html = package.extractfile('index.html').read().decode('utf-8')
        assert all(url in html for url in data['routes']['assets'])
        probe = package.extractfile('route-probe.bin').read()
        expected = b''.join(hashlib.sha256(f'campus-{release}-probe-{i}'.encode()).digest() for i in range(8192))
        assert probe == expected and len(probe) == 256 * 1024
    return archive, manifest, data


def manifest_checks(deploy, root, manifest_path, manifest, release, previous_release):
    rejected(lambda: deploy.load_manifest(manifest_path))
    rejected(lambda: deploy.load_manifest(manifest_path, previous_release))
    cases = []
    value = copy.deepcopy(manifest)
    value['routes']['assets'][1] = value['routes']['assets'][1].replace(f'/releases/{release}/', f'/releases/{previous_release}/')
    cases.append(value)
    value = copy.deepcopy(manifest)
    value['routes']['release'] = previous_release
    cases.append(value)
    value = copy.deepcopy(manifest)
    value['files'].append(copy.deepcopy(value['files'][0]))
    cases.append(value)
    for name in ('../outside', '/outside', 'campus/private.key', 'campus/private.pem', 'assets/../entry.js', 'assets//entry.js', 'assets\\entry.js', ''):
        value = copy.deepcopy(manifest)
        value['files'].append({'path': name, 'bytes': 1, 'sha256': '0' * 64})
        cases.append(value)
    for i, value in enumerate(cases):
        unsafe = root / f'unsafe-{i}.json'
        unsafe.write_text(json.dumps(value), encoding='utf-8')
        rejected(lambda: deploy.load_manifest(unsafe, release))


def stage_checks(deploy, root, archive, manifest_path, manifest, role, release_id, previous_release):
    base = root / role
    old_name = f'routes-{previous_release}' if role == 'source' else previous_release
    new_name = f'routes-{release_id}' if role == 'source' else release_id
    sub = 'apps/client/dist' if role == 'source' else ''
    previous = base / 'releases' / old_name
    old_static = previous / sub
    (old_static / 'assets').mkdir(parents=True)
    (old_static / 'index.html').write_text('old page')
    old_asset = f'assets/old-{previous_release}.js'
    (old_static / old_asset).write_text(f'retained {previous_release}')
    shared = base / 'shared/data'
    runtime = previous / 'apps/server/src/main.ts'
    if role == 'source':
        shared.mkdir(parents=True)
        (shared / 'sentinel.txt').write_text('isolated fixture data')
        runtime.parent.mkdir(parents=True)
        runtime.write_text('retained authoritative runtime')
        (previous / 'apps/server/data').symlink_to(shared, target_is_directory=True)
    (base / 'current').symlink_to(previous, target_is_directory=True)
    layout = {role: (base, old_name, new_name, sub)}
    args = SimpleNamespace(role=role, phase='stage', archive=archive, manifest=manifest_path,
                           release=release_id, previous=old_name)
    release = base / 'releases' / new_name
    with patch.object(deploy, 'LAYOUT', layout):
        for invalid in (f'../{previous_release}', f'{previous_release}/{release_id}', f'C:/{previous_release}', f'/{previous_release}', 'https://example.invalid', '', f' {previous_release}', f'{previous_release} ', 'x' * 65, 'foreign'):
            unsafe = copy.copy(args)
            unsafe.previous = invalid
            rejected(lambda: deploy.deploy(unsafe))
            assert not release.exists()
        for label in ('next', 'rollback'):
            pending = base / f'current.{release_id}-{label}'
            pending.write_text('existing sentinel')
            rejected(lambda: deploy.deploy(args))
            assert not release.exists()
            pending.unlink()
        wrong = base / 'releases' / 'wrong'
        wrong.mkdir()
        (base / 'current').unlink()
        (base / 'current').symlink_to(wrong, target_is_directory=True)
        rejected(lambda: deploy.deploy(args))
        assert not release.exists()
        (base / 'current').unlink()
        (base / 'current').symlink_to(previous, target_is_directory=True)
        release.mkdir()
        rejected(lambda: deploy.deploy(args))
        release.rmdir()
        outside = root / f'outside-{role}'
        outside.mkdir()
        release.symlink_to(outside, target_is_directory=True)
        rejected(lambda: deploy.deploy(args))
        release.unlink()
        if role == 'source':
            release.mkdir()
            (release / 'apps').symlink_to(outside, target_is_directory=True)
            rejected(lambda: deploy.client_root(release, sub))
            (release / 'apps').unlink()
            release.rmdir()
        link_name = 'routes-r51' if role == 'source' else 'r51'
        linked_previous = base / 'releases' / link_name
        linked_previous.symlink_to(outside, target_is_directory=True)
        unsafe = copy.copy(args)
        unsafe.previous = link_name
        rejected(lambda: deploy.deploy(unsafe))
        linked_previous.unlink()
        tampered = root / f'tampered-{role}.tar.gz'
        tampered.write_bytes(archive.read_bytes() + b'tampered')
        unsafe = copy.copy(args)
        unsafe.archive = tampered
        rejected(lambda: deploy.deploy(unsafe))
        assert not release.exists()
        if role == 'source' and os.name != 'posix':
            print(f'SKIP source {previous_release}->{release_id} cp -a and atomic symlink checks require POSIX; path preflight passed')
            return
        deploy.deploy(args)
        assert (base / 'current').resolve() == previous
        deploy.verify(release / sub, manifest)
        assert (previous / sub / 'index.html').read_text() == 'old page'
        if role in ('source', 'domestic'):
            assert (release / sub / old_asset).read_text() == f'retained {previous_release}'
        if role == 'source':
            assert runtime.read_text() == 'retained authoritative runtime'
            assert (release / 'apps/server/src/main.ts').read_text() == runtime.read_text()
            assert (release / 'apps/server/data').is_symlink()
            assert (release / 'apps/server/data').resolve() == shared
            assert (shared / 'sentinel.txt').read_text() == 'isolated fixture data'
        root_static = release / sub
        wrong_html = copy.deepcopy(manifest)
        html = (root_static / 'index.html').read_bytes()
        wrong_bytes = html.replace(f'/releases/{release_id}/'.encode(), f'/releases/{previous_release}/'.encode())
        (root_static / 'index.html').write_bytes(wrong_bytes)
        for record in wrong_html['files']:
            if record['path'] == 'index.html':
                record['bytes'], record['sha256'] = len(wrong_bytes), hashlib.sha256(wrong_bytes).hexdigest()
        rejected(lambda: deploy.verify(root_static, wrong_html))
        (root_static / 'index.html').write_bytes(html)
        module_path = root_static / manifest['entry']['module']
        original_module = module_path.read_bytes()
        module_path.write_bytes(b'tampered')
        rejected(lambda: deploy.verify(root_static, manifest))
        module_path.unlink()
        external_module = outside / 'external.js'
        external_module.write_bytes(original_module)
        module_path.symlink_to(external_module)
        rejected(lambda: deploy.verify(root_static, manifest))
        module_path.unlink()
        module_path.write_bytes(original_module)
        if os.name != 'posix':
            print(f'PASS {role} real {previous_release}->{release_id} stage/current retention/hash and embedded route checks')
            print(f'SKIP {role} {previous_release}->{release_id} atomic activation/rollback requires POSIX')
            return
        args.phase = 'activate'
        health_calls = []
        service_calls = []
        def failed_health(_):
            health_calls.append((base / 'current').resolve())
            if len(health_calls) == 2:
                raise RuntimeError('Injected post-switch outage')
        with patch.object(deploy, 'health', failed_health), patch.object(deploy.subprocess, 'run', side_effect=lambda argv, **kw: service_calls.append(argv)):
            try:
                deploy.deploy(args)
            except RuntimeError:
                pass
            else:
                raise AssertionError('Health failure did not reject activation')
        assert health_calls == [previous, release, previous]
        assert (base / 'current').resolve() == previous
        assert all(argv[:2] == ['systemctl', 'is-active'] for argv in service_calls)
        with patch.object(deploy, 'health', return_value=None), patch.object(deploy.subprocess, 'run', side_effect=lambda argv, **kw: service_calls.append(argv)):
            deploy.deploy(args)
        assert (base / 'current').resolve() == release
        assert all('restart' not in argv and 'reload' not in argv for argv in service_calls)
        print(f'PASS {role} real {previous_release}->{release_id} stage/atomic activation/rollback without runtime updates or restart')


def main():
    build = module('route_package', ROOT / 'tools/deploy/package_route_release.py')
    deploy = module('route_deploy', ROOT / 'tools/deploy/deploy_route_release.py')
    for invalid in ('', 'r0', 'r00', 'r053', 'R53', '53', '../r53', '/r53', 'r53/next', 'r53\\next', ' r53', 'r53 ', 'r53\n', 'https://example.invalid', 'r' + '1' * 64):
        rejected(lambda: build.validate_release(invalid))
        rejected(lambda: deploy.validate_release(invalid))
    for role, values in {'source': ('campus-20261111-r51', 'routes-r52'), 'domestic': ('static-r51', 'r52'), 'japan': ('bootstrap', 'r52')}.items():
        for value in values:
            assert deploy.validate_directory(value, role) == value
    rejected(lambda: deploy.validate_directory('r52', 'source'))
    rejected(lambda: deploy.validate_directory('routes-r52', 'domestic'))
    rejected(lambda: deploy.validate_directory('static-r52', 'japan'))
    print('PASS release and role-specific previous directory validation')
    with tempfile.TemporaryDirectory(prefix='czcit-route-versions-') as temporary:
        root = Path(temporary)
        archive, manifest_path, manifest = packaged_fixture(build, deploy, root / 'r52', 'r52')
        assert manifest['routes'] == build.ROUTES
        for release_id, previous_release in (('r53', 'r52'), ('r54', 'r53')):
            fixture_root = root / release_id
            archive, manifest_path, manifest = packaged_fixture(build, deploy, fixture_root, release_id)
            manifest_checks(deploy, fixture_root, manifest_path, manifest, release_id, previous_release)
            print(f'PASS actual {previous_release}/{release_id} packages, deterministic probes and manifest/version mismatch rejection')
            for role in ('domestic', 'japan', 'source'):
                stage_checks(deploy, fixture_root, archive, manifest_path, manifest, role, release_id, previous_release)
    print('Versioned fixture checks finished; health/systemctl are mocks, no production server or data accessed')


if __name__ == '__main__':
    main()
