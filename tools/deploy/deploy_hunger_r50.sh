#!/bin/bash
# Client-only r49 -> r50; preserve shared data and the running game service.
set -euo pipefail
case "${1:-}" in
source)
  base=/srv/czcit
  previous=$base/releases/campus-20261110-r49
  release=$base/releases/campus-20261110-r50
  dist=apps/client/dist
  files=7
  ;;
static)
  base=/srv/czcit-accel
  previous=$base/releases/static-r49
  release=$base/releases/static-r50
  dist=.
  files=3
  ;;
*) echo 'Usage: deploy_hunger_r50.sh source|static' >&2; exit 2;;
esac
archive=${2:?archive required}
manifest=${3:?manifest required}
expected=${4:?archive SHA256 required}
test "$(readlink -f "$base/current")" = "$previous"
test ! -e "$release"
test ! -e "$base/current.r50-next"
test "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected"
python3 - "$archive" "$manifest" "$files" <<'PY'
import json,sys,tarfile
from pathlib import PurePosixPath
records=json.load(open(sys.argv[2]))
with tarfile.open(sys.argv[1]) as archive:
    members=archive.getmembers()
    assert len(members)==len(records)==int(sys.argv[3])
    assert {m.name for m in members}=={r['path'] for r in records}
    assert all(m.isfile() and not PurePosixPath(m.name).is_absolute() and '..' not in PurePosixPath(m.name).parts for m in members)
PY
cp -a --reflink=auto "$previous" "$release"
tar -xzf "$archive" -C "$release" --no-same-owner
python3 - "$release" "$manifest" "$dist" "${1}" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1])
for r in json.load(open(sys.argv[2])):
    assert hashlib.sha256((root/r['path']).read_bytes()).hexdigest()==r['sha256'],r['path']
    (root/r['path']).chmod(0o644)
index=(root/sys.argv[3]/'index.html').read_text()
assert 'index-BaMryqG8.js' in index and 'index-DN2Dt55J.css' in index
if sys.argv[4]=='source':
    assert (root/'apps/server/data').resolve()==pathlib.Path('/srv/czcit/shared/data')
else:
    assert '<meta name="campus-realtime" content="wss://czcit.online/campus/ws">' in index
print('r50 delta files verified')
PY
rollback() {
  trap - ERR
  ln -s "$previous" "$base/current.r50-rollback"
  mv -Tf "$base/current.r50-rollback" "$base/current"
  echo 'Restored r49 client; game service and shared data retained' >&2
  exit 1
}
trap rollback ERR
ln -s "$release" "$base/current.r50-next"
mv -Tf "$base/current.r50-next" "$base/current"
if test "$1" = source; then
  systemctl is-active --quiet czcit
  curl -fsS http://127.0.0.1:8787/campus/api/health
  curl -fsS -H 'Host: czcit.online' http://127.0.0.1/ | grep -F 'index-BaMryqG8.js' >/dev/null
else
  curl -fsS https://47.100.217.181/ | grep -F 'index-BaMryqG8.js' >/dev/null
  curl -fsS https://47.100.217.181/campus/api/health
fi
echo "r50 $1 client active; no server restart"
