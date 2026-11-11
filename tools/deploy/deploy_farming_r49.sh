#!/bin/bash
# Full r48 -> r49 deployment. Player data stays in shared; no automatic DB restore.
set -euo pipefail
release=/srv/czcit/releases/campus-20261110-r49
previous=/srv/czcit/releases/campus-20261108-r48
archive=$release.tar.gz
manifest=$release.manifest.json
expected=494c7e7bdbd2b4e81adf4400ecf57423e52f64d5e6d16ed9a27edca3cb5b9d37
export PATH=/opt/czcit-node/bin:$PATH
test "$(readlink -f /srv/czcit/current)" = "$previous"
case "${1:-}" in
stage)
  test ! -e "$release"
  test "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected"
  python3 - "$archive" "$manifest" <<'PY'
import json,sys,tarfile
from pathlib import PurePosixPath
records=json.load(open(sys.argv[2]))
with tarfile.open(sys.argv[1]) as archive:
    members=archive.getmembers()
    assert len(members)==len(records)==1110
    assert {m.name for m in members}=={r['path'] for r in records}
    assert all(m.isfile() and not PurePosixPath(m.name).is_absolute() and '..' not in PurePosixPath(m.name).parts for m in members)
print('Archive paths verified')
PY
  mkdir -m 755 "$release"
  tar -xzf "$archive" -C "$release" --no-same-owner
  python3 - "$release" "$manifest" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1])
records=json.load(open(sys.argv[2]))
for record in records:
    p=root/record['path']
    assert hashlib.sha256(p.read_bytes()).hexdigest()==record['sha256'],record['path']
print('All 1110 release files verified')
PY
  find "$release" -type d -exec chmod 755 {} +
  find "$release" -type f -exec chmod 644 {} +
  # Preserve immutable old hashed assets while CDN caches or open tabs expire.
  cp -an "$previous/apps/client/dist/assets/." "$release/apps/client/dist/assets/"
  cd "$release"
  npm ci --no-audit --no-fund
  cmp apps/server/data/badwords.txt /srv/czcit/shared/data/badwords.txt
  mv apps/server/data apps/server/data.release
  ln -s /srv/czcit/shared/data apps/server/data
  echo 'r49 staged; production service unchanged'
  ;;
activate)
  test -f "$release/.migration-verified.json"
  python3 - "$release/.migration-verified.json" "$release" <<'PY'
import json,sys
r=json.load(open(sys.argv[1])); assert r['passed'] is True and r['release']==sys.argv[2]
print('Snapshot migration gate passed')
PY
  test "$(readlink -f "$release/apps/server/data")" = /srv/czcit/shared/data
  test ! -e /srv/czcit/current.r49-next
  rollback() {
    trap - ERR
    ln -s "$previous" /srv/czcit/current.r49-rollback
    mv -Tf /srv/czcit/current.r49-rollback /srv/czcit/current
    systemctl restart czcit
    echo 'Activation failed; restored r48 code, retained current shared database and backup' >&2
    exit 1
  }
  trap rollback ERR
  systemctl stop czcit
  python3 /usr/local/lib/czcit/backup_database.py
  ln -s "$release" /srv/czcit/current.r49-next
  mv -Tf /srv/czcit/current.r49-next /srv/czcit/current
  systemctl start czcit
  healthy=0
  for attempt in {1..30}; do
    if curl --fail --silent http://127.0.0.1:8787/campus/api/health; then healthy=1; break; fi
    sleep 1
  done
  test "$healthy" = 1
  systemctl is-active --quiet czcit
  echo 'r49 active; source service healthy'
  ;;
*) echo 'Usage: deploy_farming_r49.sh stage|activate' >&2; exit 2;;
esac
