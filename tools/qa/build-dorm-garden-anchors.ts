/** Author-time compiler: exact, reviewed desks become an explicit catalog; runtime never searches for replacements. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Interiors, isStudentDorm, floorRoute } from '@cziu/shared';

const interiors = new Interiors(JSON.parse(readFileSync('apps/client/public/campus/interiors.json', 'utf8')));
const rows: unknown[] = [], failures: unknown[] = [], families = new Map<string, number>();
let rooms = 0, maximumRoute = 0;
const same = (a: number, b: number) => Math.abs(a - b) < .00001;
for (const [b, building] of interiors.buildings) for (let f = 0; f < building.floors; f++) {
  if (!b.startsWith('dorm_')) continue;
  const layout = building.at(f), floor = building.floor(f);
  for (const room of layout.plan.rooms) {
    if (!isStudentDorm(b, f, room)) continue; rooms++;
    const desks = floor.items.filter(i => i.t === 'dorm_desk' && layout.roomAt(i.x, i.y)?.id === room.id);
    const pairs = desks.flatMap(left => desks.filter(right => right.x - left.x > 1 && same(left.y, right.y)).map(right => [left, right] as const));
    if (pairs.length !== 1) { failures.push({ b, f, room: room.id, reason: 'Expected one same-y west/east desk pair', pairs: pairs.length }); continue; }
    const pair = pairs[0], start = floor.nearestFree(room.x, room.y, .3, 3);
    if (!start || layout.roomAt(start.x, start.y)?.id !== room.id) { failures.push({ b, f, room: room.id, reason: 'No safe room center' }); continue; }
    const anchors = [];
    for (const [index, desk] of pair.entries()) {
      const side = { x: Number((desk.x + (index ? -.75 : .75)).toFixed(4)), y: desk.y };
      // Author-time only: some narrow end rooms need the operating point in front of the desk pair.
      // Bake the chosen exact point into the catalog; the runtime resolver never repeats this search.
      const candidates = [side];
      for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) if (Math.hypot(dx, dy) <= 8) candidates.push({ x: Number((desk.x + dx * .25).toFixed(4)), y: Number((desk.y + dy * .25).toFixed(4)) });
      const valid = candidates.filter(use => layout.roomAt(use.x, use.y)?.id === room.id && !floor.circleBlocked(use.x, use.y, .3)).sort((a, z) => Math.hypot(a.x - desk.x, a.y - desk.y) - Math.hypot(z.x - desk.x, z.y - desk.y));
      let use = side, route: ReturnType<typeof floorRoute> = null;
      for (const candidate of valid) { const path = floorRoute(floor, start, [candidate], .4); if (path) { use = candidate; route = path; break; } }
      const end = route?.at(-1);
      if (!same(desk.w, .6) || !same(desk.d, 1.2) || layout.roomAt(use.x, use.y)?.id !== room.id || floor.circleBlocked(use.x, use.y, .3) || !end || Math.hypot(end[0] - use.x, end[1] - use.y) > .4) {
        failures.push({ b, f, room: room.id, anchor: index ? 'desk-b' : 'desk-a', reason: 'Desk geometry or exact access is invalid' }); continue;
      }
      maximumRoute = Math.max(maximumRoute, route!.length);
      anchors.push({ anchor: index ? 'desk-b' : 'desk-a', deskKey: index ? 'room-end-east-desk' : 'room-end-west-desk',
        x: desk.x, y: Number((desk.y + desk.d / 2).toFixed(4)), plantLift: 15, surfaceLift: 8, renderScale: .3125,
        desk: { x: desk.x, y: desk.y, w: desk.w, d: desk.d, v: desk.v }, interactionPoint: use });
    }
    if (anchors.length !== 2) continue;
    const end = pair[0].y > room.y ? 'south' : 'north'; families.set(`${b}:${end}`, (families.get(`${b}:${end}`) ?? 0) + 1);
    // Two repeated end desks must be farther from the room center than its lone middle desk.
    const third = desks.find(d => !pair.includes(d)); assert(third && Math.abs(pair[0].y - room.y) > Math.abs(third.y - room.y));
    const enabled = !(['dorm_4', 'dorm_8'].includes(b) && end === 'south');
    rows.push({ b, f, room: room.id, enabled, ...(!enabled ? { unavailableReason: 'south-foreground-occlusion' } : {}), geometryVersion: 'dorm-end-desks-v1', roomCenter: { x: room.x, y: room.y }, anchors });
  }
}
const out = 'output/dorm-garden-anchors'; mkdirSync(out, { recursive: true });
writeFileSync(`${out}/geometry-compile.json`, JSON.stringify({ rooms, geometryValidRooms: rows.length, enabledRooms: rows.filter(row => (row as {enabled:boolean}).enabled).length, anchors: rows.length * 2, failures, maximumRoute, families: Object.fromEntries(families), limitations: ['Author-time geometry/path validation, not private inventory authorization or real actor traversal.', 'dorm_4 and dorm_8 south-end rooms are explicitly disabled because the existing foreground hides their desks.'] }, null, 2));
console.log(JSON.stringify({ rooms, geometryValidRooms: rows.length, enabledRooms: rows.filter(row => (row as {enabled:boolean}).enabled).length, anchors: rows.length * 2, failures: failures.slice(0, 6), failedAnchors: failures.length, maximumRoute }, null, 2));
assert.equal(failures.length, 0); assert.equal(rows.length, 2334);
// One room per line keeps each explicit persistent b/f/room/anchor address easy to review in diffs.
writeFileSync('packages/shared/src/dormGardenAnchorCatalog.json', '[\n' + rows.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n');
