/** Check generated entrances with the same 0.3 m player collision and furniture as the game.
 * npm run check-entrances -w @cziu/server
 * An optional directory argument checks another campus pack (e.g. a pre-change snapshot).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { Interiors, PLAYER_RADIUS, World, type CampusMeta, type InteriorsData } from '@cziu/shared';

const campus = process.argv[2] ? resolve(process.argv[2]) : join(dirname(fileURLToPath(import.meta.url)), '../../client/public/campus');
const meta = JSON.parse(readFileSync(join(campus, 'campus.json'), 'utf8')) as CampusMeta;
const interiors = new Interiors(JSON.parse(readFileSync(join(campus, 'interiors.json'), 'utf8')) as InteriorsData);
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(join(campus, 'campus.bin')))));
const errors: string[] = [];
let outsideCount = 0, insideCount = 0, floorCount = 0;

// A missing plan previously passed because this check only visited exported buildings.
if (!interiors.get('canteen2')) errors.push('canteen2: second canteen interior missing from the campus pack');
if (!interiors.get('gyhlw')) errors.push('gyhlw: Industrial Internet Building interior missing from the campus pack');

for (const b of meta.buildings) for (const d of b.doors ?? []) {
  outsideCount++;
  let clear = false;
  for (let out = 1; out <= 5; out += 0.5) for (let side = -d.w / 2; side <= d.w / 2; side += 0.5) {
    if (!world.circleBlocked(d.x + d.nx * out - d.ny * side, d.y + d.ny * out + d.nx * side, PLAYER_RADIUS)) clear = true;
  }
  if (!clear) errors.push(`${d.label} ${d.name}: no outdoor approach`);
}

for (const [id, b] of interiors.buildings) {
  insideCount += b.plan.doors.length;
  // A plan drawn inside another building's sprite (11号公寓 in 10号's) owns the doors labelled with its id.
  const host = b.plan.host;
  const exterior = (meta.buildings.find(x => x.id === (host ?? id))?.doors ?? []).filter(d => !host || d.label === id);
  if (exterior.length !== b.plan.doors.length) errors.push(`${id}: exterior/interior door count differs`);
  for (const d of b.plan.doors) {
    const candidates = exterior.filter(x => x.label === d.label && x.name === d.name);
    if (!candidates.some(x => Math.hypot(x.x - d.x, x.y - d.y) <= 9)) errors.push(`${id} ${d.label} ${d.name}: entrance detached from its sign`);
  }
  for (let f = 0; f < b.floors; f++) {
    floorCount++;
    const fl = b.floor(f), current = fl.b, p = current.plan, q = current.res, { W, H, reg } = current.cells;
    const components = new Int32Array(W * H), queue = new Int32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      components[j * W + i] = fl.circleBlocked(p.x0 + (i + 0.5) * q, p.y0 + (j + 0.5) * q, PLAYER_RADIUS) ? -1 : 0;
    }
    let count = 0;
    for (let n = 0; n < components.length; n++) {
      if (components[n] !== 0) continue;
      count++; components[n] = count;
      let head = 0, tail = 0;
      queue[tail++] = n;
      while (head < tail) {
        const k = queue[head++], i = k % W;
        for (const t of [i ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W]) {
          if (t < 0 || t >= components.length || components[t] !== 0) continue;
          components[t] = count; queue[tail++] = t;
        }
      }
    }
    const component = (x: number, y: number) => {
      const i = Math.floor((x - p.x0) / q), j = Math.floor((y - p.y0) / q);
      return i >= 0 && i < W && j >= 0 && j < H ? components[j * W + i] : -1;
    };
    const entrances = new Set<number>();
    for (const d of f === 0 ? p.doors : []) {
      if (fl.circleBlocked(d.ix, d.iy, PLAYER_RADIUS)) errors.push(`${id} ${f + 1}F ${d.label} ${d.name}: blocked arrival`);
      const c = component(d.ix, d.iy);
      if (c > 0) entrances.add(c);
    }
    // Upper floors are reached at their own stair/lift landing; their outline and door count can differ from 1F.
    const landings: { id: number; x: number; y: number }[] = [];
    for (const st of p.stairs) {
      for (const up of [true, false]) {
        if (!current.leads(st, f, !up)) continue;
        const a = current.arrival(st, up);
        landings.push({ id: st.id, x: a.x, y: a.y });
      }
      const lift = current.liftDoor(st);
      if (lift) landings.push({ id: st.id, ...lift });
    }
    for (const a of landings) {
      const c = component(a.x, a.y);
      if (c <= 0) errors.push(`${id} ${f + 1}F: blocked stair/lift landing ${a.id}`);
      if (f > 0 && c > 0) entrances.add(c);
    }
    // 行政楼 is intentionally split by an outdoor walk-through; each wing has an
    // entrance and stairs. Other enterable buildings must share one circulation.
    if (id !== 'admin' && entrances.size !== 1) errors.push(`${id} ${f + 1}F: entrance islands (${entrances.size})`);
    const accessible = new Set<number>();
    for (let n = 0; n < components.length; n++) if (entrances.has(components[n])) accessible.add(reg[n]);
    for (const r of p.rooms) if (!accessible.has(r.id)) errors.push(`${id} ${f + 1}F: unreachable room ${r.id} (${r.f[f]?.[1]})`);
    for (const a of landings) if (!entrances.has(component(a.x, a.y))) errors.push(`${id} ${f + 1}F: disconnected stair landing ${a.id}`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`FAIL: ${errors.length} entrance/circulation problems`);
  process.exitCode = 1;
} else console.log(`PASS: ${outsideCount} exterior doors, ${insideCount} interior entrances, ${floorCount} floors; arrivals, rooms and stair landings reachable.`);
