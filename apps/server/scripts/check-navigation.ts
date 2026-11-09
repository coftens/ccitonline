/** Run with node --import tsx apps/server/scripts/check-navigation.ts. No database or map writes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { World, CLASS_BY_KEY, Navigator, PLAYER_RADIUS, type CampusMeta } from '@cziu/shared';

type Point = [number, number];
const campus = new URL('../../client/public/campus/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('campus.json', campus), 'utf8')) as CampusMeta;
const world = new World(meta, inflateSync(readFileSync(new URL('campus.bin', campus))));
let checked = 0;
function safe(world: World, pts: Point[] | null, label: string): asserts pts is Point[] {
  assert(pts && pts.length >= 2, `${label}: route missing`);
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02));
    for (let i = 0; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n;
      assert(!world.circleBlocked(x, y, PLAYER_RADIUS), `${label}: collision at ${x},${y}, segment ${k}`);
    }
  }
  checked++;
}
const started = performance.now();
const nav = new Navigator(world);
const reported = nav.route(220, 569, 150, 550);
safe(world, reported, 'reported location to stands');
console.log('Reported route:', JSON.stringify(reported));
let unreachable = 0;
for (let x = 140; x <= 300; x += 10) for (let y = 520; y <= 620; y += 10) {
  if (world.circleBlocked(x, y, PLAYER_RADIUS)) continue;
  const route = nav.route(220, 569, x, y);
  if (route) safe(world, route, `campus ${x},${y}`); else unreachable++;
}
function small(rects: number[][]) {
  const w = new World({ ...meta, grid: { ...meta.grid, width: 64, height: 64, cell: 0.5 } }, new Uint8Array(64 * 64).fill(CLASS_BY_KEY.sidewalk.id));
  for (const [x0, y0, x1, y1] of rects) w.blockRect(x0, y0, x1, y1);
  return w;
}
const obstacle = small([[10, 6, 12, 24]]), around = new Navigator(obstacle);
safe(obstacle, around.route(5, 15, 17, 15), 'detour around wall');
assert.equal(around.clearLine([5, 15], [17, 15]), false);
safe(obstacle, around.route(9.69, 12, 17, 15), 'start close to wall');
safe(obstacle, around.route(10, 5.69, 17, 15), 'start close to corner');
const blocked = around.route(5, 15, 11, 15);
safe(obstacle, blocked, 'blocked destination');
assert.notDeepEqual(blocked.at(-1), [11, 15]);
safe(obstacle, around.route(4.1, 4.1, 4.8, 4.8), 'same grid cell');
safe(obstacle, around.route(4.5, 4.5, 4.5, 4.5), 'identical endpoints');
for (const p of [[-0.1, 5], [32, 5], [5, -0.1], [NaN, 5], [Infinity, 5]] as Point[]) {
  assert.equal(around.route(5, 5, ...p), null, 'invalid destination');
  assert.equal(around.route(...p, 5, 5), null, 'invalid origin');
  assert.equal(around.clearLine([5, 5], p), false);
}
const divided = small([[10, 0, 11, 32]]);
assert.equal(new Navigator(divided).route(5, 10, 20, 10), null, 'unreachable room');
const s = around.snap(5, 15), t = around.snap(17, 15), { g, from } = around.search(s);
safe(obstacle, around.pull(around.cells(from, t), g, [5, 15], [17, 15]), 'offline NPC API');
console.log(JSON.stringify({ checked, unreachable, milliseconds: Math.round(performance.now() - started) }));
