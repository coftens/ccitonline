import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { IC, Interiors, PLAYER_RADIUS } from '@cziu/shared';

const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
const summary: { b: string; f: number; room: number; stalls: number; basins: number; x: number; y: number; approaches: { x: number; y: number }[] }[] = [];
let collisions = 0;
for (const [bid, building] of ints.buildings) {
  if (!/^dorm_(?:[1-6]|[89]|1[0-2])$/.test(bid)) continue;
  for (let f = 0; f < building.floors; f++) {
    const fl = building.floor(f), ib = fl.b;
    const { W, H, reg, kind } = ib.cells, p = ib.plan, q = ib.res;
    // Flood from the shared corridor using the actual player's collision radius.
    const open = new Uint8Array(W * H), reached = new Uint8Array(W * H), queue = new Int32Array(W * H);
    let head = 0, tail = 0;
    for (let i = 0; i < open.length; i++) {
      const x = p.x0 + (i % W + .5) * q, y = p.y0 + (Math.floor(i / W) + .5) * q;
      open[i] = Number(!fl.circleBlocked(x, y, PLAYER_RADIUS));
      if (open[i] && kind[i] === IC.CORR) { reached[i] = 1; queue[tail++] = i; }
    }
    while (head < tail) {
      const i = queue[head++], x = i % W;
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= open.length || !open[j] || reached[j]) continue;
        reached[j] = 1; queue[tail++] = j;
      }
    }
    const reachable = (x: number, y: number) => {
      const i = Math.floor((x - p.x0) / q), j = Math.floor((y - p.y0) / q);
      return i >= 0 && j >= 0 && i < W && j < H && !!reached[j * W + i] && !fl.circleBlocked(x, y, PLAYER_RADIUS);
    };
    for (const room of p.rooms) {
      const [type, name] = room.f[Math.min(f, room.f.length - 1)];
      if (type !== 'toilet' || name !== '卫生间') continue;
      const where = `${bid} ${f + 1}F room ${room.id}`;
      const items = fl.items.filter(it => ib.regionIdAt(it.x, it.y) === room.id);
      assert(items.every(it => it.t === 'dorm_squat' || it.t === 'dorm_basin'), `${where}: non-shared fixture`);
      const stalls = items.filter(it => it.t === 'dorm_squat'), basins = items.filter(it => it.t === 'dorm_basin');
      assert(stalls.length >= 2 && basins.length >= 1, `${where}: missing fixtures`);
      const approaches: { x: number; y: number }[] = [];
      for (const it of items) {
        for (let y = it.y - it.d / 2; y <= it.y + it.d / 2; y += .125) for (let x = it.x - it.w / 2; x <= it.x + it.w / 2; x += .125) {
          assert(ib.regionIdAt(x, y) === room.id && fl.open(x, y), `${where}: fixture intersects wall`);
        }
        const direction = it.t === 'dorm_squat' ? (it.v % 2 ? -1 : 1) : (it.v % 2 ? 1 : -1);
        const approach = { x: it.x, y: it.y + direction * (it.d / 2 + .55) };
        assert(reachable(approach.x, approach.y), `${where}: cannot reach ${it.t} at ${JSON.stringify(approach)}`);
        approaches.push(approach);
        for (const other of fl.items) {
          if (other === it) continue;
          if (Math.abs(other.x-it.x) < (other.w+it.w)/2-.001 && Math.abs(other.y-it.y) < (other.d+it.d)/2-.001) collisions++;
        }
      }
      const i = [...reached].findIndex((v, i) => v && reg[i] === room.id);
      assert(i >= 0, `${where}: no entrance`);
      summary.push({ b: bid, f, room: room.id, stalls: stalls.length, basins: basins.length, x: room.x, y: room.y, approaches });
    }
  }
}
assert.equal(summary.length, 154); assert.equal(collisions, 0);
console.log(JSON.stringify({ rooms: summary.length, stalls: summary.reduce((n,r)=>n+r.stalls,0), doubleBasins: summary.reduce((n,r)=>n+r.basins,0), overlaps: collisions, entrancesAndAllFixtureApproachesReachable: true }));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(summary), 'utf8');
