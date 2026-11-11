#!/bin/bash
# r50 -> r51: preserve old assets, dependencies and shared data; restart only source.
set -euo pipefail
role=${1:?source or static required}
phase=${2:?stage or activate required}
case "$role" in
source)
  base=/srv/czcit
  previous=$base/releases/campus-20261110-r50
  release=$base/releases/campus-20261111-r51
  ;;
static)
  base=/srv/czcit-accel
  previous=$base/releases/static-r50
  release=$base/releases/static-r51
  ;;
*) echo 'Usage: deploy_task12_r51.sh source|static stage|activate [archive manifest SHA256]' >&2; exit 2;;
esac
test "$(readlink -f "$base/current")" = "$previous"
test -d "$previous"
test ! -L "$previous"
test ! -e "$base/current.r51-next"
test ! -L "$base/current.r51-next"
test ! -e "$base/current.r51-rollback"
test ! -L "$base/current.r51-rollback"
if test "$role" = source; then
  test "$(readlink -f "$previous/apps/server/data")" = /srv/czcit/shared/data
fi

verify() {
  python3 - "$1" "$2" "$role" "$3" <<'PY'
import hashlib,json,pathlib,re,sys
root=pathlib.Path(sys.argv[1]).resolve(strict=True)
m=json.load(open(sys.argv[2])); role=sys.argv[3]; phase=sys.argv[4]
assert m['format']=='task12-r51-v1' and m['role']==role
assert re.fullmatch(r'[0-9a-f]{40}',m['sourceCommit'])
assert re.fullmatch(r'index-[A-Za-z0-9_-]+\.js',m['js'])
assert re.fullmatch(r'index-[A-Za-z0-9_-]+\.css',m['css'])
client={'apps/client/src/WorldScene.ts','apps/client/src/style.css','apps/client/src/ui/FarmHover.ts',
 'apps/client/src/ui/FarmMastery.css','apps/client/src/ui/FarmSharing.css','apps/client/src/ui/FarmSharing.ts',
 'apps/client/src/ui/FarmStarterGift.css','apps/client/src/world/FarmEntranceLayer.ts',
 'apps/client/src/world/FarmGardenLayer.ts','apps/client/src/world/FarmGiantsLayer.ts','apps/client/src/world/FarmingLayer.ts'}
static={'index.html','assets/'+m['js'],'assets/'+m['css']}
allowed=static if role=='static' else client|{'apps/server/src/farming.ts','packages/shared/src/farming.ts'}|{'apps/client/dist/'+p for p in static}
files={r['path']:r for r in m['files']}
assert len(files)==len(m['files']) and set(files)==allowed
def safe(p):
    relative=pathlib.PurePosixPath(p)
    assert not relative.is_absolute() and '..' not in relative.parts and '\\' not in p
    resolved=(root/p).resolve()
    assert resolved.is_relative_to(root)
    return resolved
previous={r['path']:r for r in m['previousFiles']}
assert len(previous)==len(m['previousFiles']) and previous
for p in previous:
    assert p!='apps/server/data' and not p.startswith('apps/server/data/')
    assert p in {'package.json','package-lock.json','apps/client/package.json','apps/server/package.json',
                 'apps/server/tsconfig.json','packages/shared/package.json','packages/shared/classes.json',
                 'apps/client/src/WorldScene.ts','apps/client/src/hud.ts','apps/client/src/ui/SeasonHud.css','apps/client/src/ui/SeasonHud.ts'} or (
        p.startswith(('apps/client/dist/','apps/client/public/campus/','apps/server/src/','packages/shared/src/')) if role=='source'
        else p=='index.html' or p.startswith(('assets/','campus/','credits/','music/')) or p in {'favicon.svg','robots.txt'})
    safe(p)
for p in files: safe(p)
checks=previous if phase=='before' else previous|files
for p,r in checks.items():
    file=safe(p)
    assert file.is_file() and file.stat().st_size==r['bytes'],p
    assert hashlib.sha256(file.read_bytes()).hexdigest()==r['sha256'],p
if phase!='before':
    dist=root/('apps/client/dist' if role=='source' else '.')
    index=(dist/'index.html').read_text()
    assert '/assets/'+m['js'] in index and '/assets/'+m['css'] in index
    if role=='static':
        assert '<meta name="campus-realtime" content="wss://czcit.online/campus/ws">' in index
    else:
        assert 'campus-realtime' not in index
        assert (root/'apps/server/data').resolve()==pathlib.Path('/srv/czcit/shared/data')
print('r51 '+role+' '+phase+' hashes and paths verified')
PY
}

case "$phase" in
stage)
  archive=${3:?archive required}
  manifest=${4:?manifest required}
  expected=${5:?archive SHA256 required}
  test ! -e "$release"
  test ! -L "$release"
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]]
  test "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected"
  verify "$previous" "$manifest" before
  python3 - "$archive" "$manifest" <<'PY'
import hashlib,json,sys,tarfile
from pathlib import PurePosixPath
m=json.load(open(sys.argv[2])); records={r['path']:r for r in m['files']}
with tarfile.open(sys.argv[1]) as archive:
    members=archive.getmembers()
    assert len(members)==len(records) and {p.name for p in members}==set(records)
    for p in members:
        assert p.isfile() and not PurePosixPath(p.name).is_absolute() and '..' not in PurePosixPath(p.name).parts
        assert p.size==records[p.name]['bytes']
        assert hashlib.sha256(archive.extractfile(p).read()).hexdigest()==records[p.name]['sha256']
print('r51 archive verified before extraction')
PY
  cp -a --reflink=auto "$previous" "$release"
  tar -xzf "$archive" -C "$release" --no-same-owner
  verify "$release" "$manifest" after
  cp "$manifest" "$release/.task12-r51.manifest.json"
  chmod 644 "$release/.task12-r51.manifest.json"
  echo "r51 $role staged; current and running service retained"
  ;;
activate)
  test -d "$release"
  test ! -L "$release"
  test -f "$release/.task12-r51.manifest.json"
  test ! -L "$release/.task12-r51.manifest.json"
  verify "$release" "$release/.task12-r51.manifest.json" after
  nginx -t
  js=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["js"])' "$release/.task12-r51.manifest.json")
  switched=0
  rollback() {
    trap - ERR
    set +e
    recovered=1
    if test "$switched" = 1; then
      if ! ln -s "$previous" "$base/current.r51-rollback" || ! mv -Tf "$base/current.r51-rollback" "$base/current"; then
        recovered=0
      fi
    fi
    test "$(readlink -f "$base/current")" = "$previous" || recovered=0
    if test "$role" = source; then
      if ! systemctl restart czcit || ! systemctl is-active --quiet czcit; then recovered=0; fi
      restored_health=0
      for attempt in {1..30}; do
        if curl -fsS --connect-timeout 3 --max-time 5 http://127.0.0.1:8787/campus/api/health; then restored_health=1; break; fi
        sleep 1
      done
      test "$restored_health" = 1 || recovered=0
    fi
    if test "$recovered" = 1; then
      echo "r51 $role activation failed; verified r50 code recovery and retained shared data" >&2
    else
      echo "r51 $role activation failed; rollback incomplete, current or service requires inspection; shared data retained" >&2
    fi
    exit 1
  }
  trap rollback ERR
  if test "$role" = source; then
    systemctl is-active --quiet czcit
    systemctl stop czcit
    python3 /usr/local/lib/czcit/backup_database.py
  fi
  ln -s "$release" "$base/current.r51-next"
  mv -Tf "$base/current.r51-next" "$base/current"
  switched=1
  if test "$role" = source; then
    systemctl start czcit
    healthy=0
    for attempt in {1..30}; do
      if curl -fsS --connect-timeout 3 --max-time 5 http://127.0.0.1:8787/campus/api/health; then healthy=1; break; fi
      sleep 1
    done
    test "$healthy" = 1
    systemctl is-active --quiet czcit
    curl -fsS --connect-timeout 3 --max-time 5 -H 'Host: czcit.online' http://127.0.0.1/ | grep -F "$js" >/dev/null
  else
    curl -fsS --connect-timeout 3 --max-time 5 https://47.100.217.181/ | grep -F "$js" >/dev/null
    curl -fsS --connect-timeout 3 --max-time 5 https://47.100.217.181/campus/api/health
  fi
  trap - ERR
  echo "r51 $role active; shared data and old hash assets retained"
  ;;
*) echo 'Expected stage or activate' >&2; exit 2;;
esac
