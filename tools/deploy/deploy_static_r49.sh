#!/bin/bash
set -euo pipefail
previous=/srv/czcit-accel/releases/static-r48
release=/srv/czcit-accel/releases/static-r49
archive=$release.tar.gz
manifest=$release.manifest.json
test "$(readlink -f /srv/czcit-accel/current)" = "$previous"
test ! -e "$release"
test "$(sha256sum "$archive" | cut -d' ' -f1)" = bf7e4b5d942ce595a6c41915137bb23f68f3d27bd006485e5a2a8c59c0d28146
python3 - "$archive" "$manifest" <<'PY'
import json,sys,tarfile
from pathlib import PurePosixPath
records=json.load(open(sys.argv[2]))
with tarfile.open(sys.argv[1]) as archive:
    members=archive.getmembers()
    assert len(members)==len(records)==497
    assert {m.name for m in members}=={r['path'] for r in records}
    assert all(m.isfile() and not PurePosixPath(m.name).is_absolute() and '..' not in PurePosixPath(m.name).parts for m in members)
PY
mkdir -m 755 "$release"
tar -xzf "$archive" -C "$release" --no-same-owner
python3 - "$release" "$manifest" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1])
for r in json.load(open(sys.argv[2])):
    assert hashlib.sha256((root/r['path']).read_bytes()).hexdigest()==r['sha256'],r['path']
assert '<meta name="campus-realtime" content="wss://czcit.online/campus/ws">' in (root/'index.html').read_text()
print('All 497 static files and realtime origin verified')
PY
find "$release" -type d -exec chmod 755 {} +
find "$release" -type f -exec chmod 644 {} +
cp -an "$previous/assets/." "$release/assets/"
test ! -e /srv/czcit-accel/current.r49-next
rollback() {
  trap - ERR
  ln -s "$previous" /srv/czcit-accel/current.r49-rollback
  mv -Tf /srv/czcit-accel/current.r49-rollback /srv/czcit-accel/current
  echo 'Static activation failed; restored r48 static files' >&2
  exit 1
}
trap rollback ERR
ln -s "$release" /srv/czcit-accel/current.r49-next
mv -Tf /srv/czcit-accel/current.r49-next /srv/czcit-accel/current
curl -fsS https://47.100.217.181/ | grep -F 'index-BOUv-722.js' >/dev/null
curl -fsS https://47.100.217.181/campus/api/health
echo 'r49 domestic static release active'
