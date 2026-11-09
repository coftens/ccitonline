/** 七不思议: can every spot of the script be walked to from a lift / stairs / door on its floor? */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interiors, floorRoute, type InteriorsData } from '@cziu/shared';
import { findRoom, DECOR, NODES, PRE, type Spot } from '../src/wonders-script';

const HERE = dirname(fileURLToPath(import.meta.url));
const ints = new Interiors(JSON.parse(readFileSync(join(HERE, '../../client/public/campus/interiors.json'), 'utf8')) as InteriorsData);
let bad = 0;
const test = (who: string, s: Spot) => {
  const ib = ints.get(s.b)!, fl = ib.floor(s.f);
  let x = s.x, y = s.y;
  if (s.room !== undefined) { const r = findRoom(ib.plan.rooms, s.f, s.room); if (!r) { bad++; console.log('NO ROOM', who, s.room); return; } x = r.x; y = r.y; if (s.item) { const it = fl.items.filter((i) => i.t === s.item && ib.regionIdAt(i.x, i.y) === r.id)[s.n ?? 0]; if (!it) { bad++; console.log('NO FURNITURE', who, s.room, s.item); return; } x = it.x; y = it.y; } }
  x = (x ?? 0) + (s.offset?.[0] ?? 0); y = (y ?? 0) + (s.offset?.[1] ?? 0);
  const starts = [...ib.lifts.map((l) => ({ x: l.x, y: l.y })), ...ib.plan.stairs.map((st) => ib.laneEnd(st, 'down')), ...(s.f === 0 ? ib.plan.doors.map((d) => ({ x: d.ix, y: d.iy })) : [])];
  const ok = starts.filter((a) => {
    const r = floorRoute(fl, a, [{ x: x!, y: y! }]);
    if (!r) return false;
    const e = r[r.length - 1], d = Math.hypot(e[0] - x!, e[1] - y!);
    return d <= (s.r ?? 2) + 0.5;
  });
  if (ok.length < starts.length * 0.5) { bad++; console.log(`${ok.length}/${starts.length} ${who} ${s.b} ${s.f + 1}F room ${s.room} ${s.item ?? ''} (${x},${y})`); }
};
for (const n of NODES) for (const s of [n.at, n.center, n.fx?.tp, n.fx?.check, n.fx?.chaser?.at, n.wrong?.chaser?.at, ...(n.spots ?? []), ...(n.gates ?? [])]) if (s) test(n.id, s);
for (const d of DECOR) if (d.say) test(d.id, d.at);
for (const p of PRE) if (p.at) test(p.id, p.at);
console.log('unreachable', bad);
process.exitCode = bad ? 1 : 0;
