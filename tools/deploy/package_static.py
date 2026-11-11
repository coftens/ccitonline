"""Package the built client for the domestic static mirror, with its realtime origin."""
import argparse
import hashlib
import io
import json
import tarfile
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    dist = Path(__file__).resolve().parents[2] / 'apps/client/dist'
    output = args.output.resolve()
    if output.exists():
        raise SystemExit('Refusing to overwrite an existing archive')
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = []
    with tarfile.open(output, 'w:gz') as archive:
        for path in sorted(p for p in dist.rglob('*') if p.is_file()):
            relative = path.relative_to(dist).as_posix()
            data = path.read_bytes()
            if relative == 'index.html':
                assert b'campus-realtime' not in data and data.count(b'<head>') == 1
                data = data.replace(b'<head>', b'<head>\n<meta name="campus-realtime" content="wss://czcit.online/campus/ws">', 1)
            info = tarfile.TarInfo(relative)
            info.size, info.mode = len(data), 0o644
            archive.addfile(info, io.BytesIO(data))
            manifest.append({'path': relative, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    output.with_suffix('.manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(json.dumps({'archive': str(output), 'files': len(manifest), 'bytes': output.stat().st_size,
                      'sha256': hashlib.sha256(output.read_bytes()).hexdigest()}))


if __name__ == '__main__':
    main()
