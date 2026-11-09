/**
 * Builds apps/client/public/campus/npc.json: the places NPCs go (building doors, squares, gates, courts,
 * the track) and a walking route between every pair, from the same collision grid the game uses.
 *
 *   npm run npc-routes -w @cziu/server        (≈ 1 min; rerun after build_world.py)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { CLASSES, Navigator, World, type CampusMeta, type NpcData, type NpcNode } from '@cziu/shared';

const HERE = dirname(fileURLToPath(import.meta.url));
const CAMPUS = join(HERE, '..', '..', 'client', 'public', 'campus');
const meta = JSON.parse(readFileSync(join(CAMPUS, 'campus.json'), 'utf8')) as CampusMeta;
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(join(CAMPUS, 'campus.bin')))));
const t0 = Date.now();
const nav = new Navigator(world);
console.log(`nav grid ${nav.w}×${nav.h} in ${Date.now() - t0} ms`);

const SOFT = new Set(['grass', 'pitch'].map((k) => CLASSES.find((c) => c.key === k)!.id));
const INDOOR: Record<string, string> = {
  dorm: 'dorm', teach: 'teach', lab: 'lab', dining: 'dining', library: 'library', admin: 'admin', shop: 'shop', service: 'service',
};
const OUTDOOR_ID: Record<string, string> = { stadium: 'stadium', basketball: 'court', tennis: 'court', swan_lake: 'lake' };
const SKIP = new Set(['stand', 'south_shops', 'takeout_locker']);

const openAt = (x: number, y: number) => x >= 0 && y >= 0 && x < nav.w && y < nav.h && nav.open[Math.floor(y) * nav.w + Math.floor(x)] === 1;

function inRing(x: number, y: number, pts: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// reachability from the south gate decides which door candidates count
const south = meta.spawns.find((s) => s.id === 'south_gate')!;
const reach = nav.search(nav.snap(south.x, south.y)).g;
const reachable = (x: number, y: number) => openAt(x, y) && Number.isFinite(reach[Math.floor(y) * nav.w + Math.floor(x)]);

/** Door of the building around label (lx, ly): a reachable paved spot just outside its wall, south side preferred. */
function door(lx: number, ly: number): { x: number; y: number; nx: number; ny: number } | null {
  let best: { x: number; y: number; nx: number; ny: number } | null = null, bs = Infinity;
  for (const b of meta.buildings) {
    if (Math.hypot(b.c[0] - lx, b.c[1] - ly) > 250) continue;
    for (const ring of b.rings) {
      if (ring.hole) continue;
      const pts = ring.pts;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 0.5) continue;
        let nx = (by - ay) / L, ny = -(bx - ax) / L;
        for (let s = 0.5; s < L; s += 1) {
          const sx = ax + ((bx - ax) * s) / L, sy = ay + ((by - ay) * s) / L;
          if (Math.hypot(sx - lx, sy - ly) > 45) continue;
          if (inRing(sx + nx * 0.8, sy + ny * 0.8, pts)) { nx = -nx; ny = -ny; }
          const x = sx + nx * 1.6, y = sy + ny * 1.6;
          if (!reachable(x, y)) continue;
          const soft = SOFT.has(world.classAt(x, y));
          const score = (soft ? 8 : 0) + (ny > 0.7 ? 0 : ny > -0.3 ? 4 : 7) + Math.hypot(x - lx, y - ly) * 0.08;
          if (score < bs) { bs = score; best = { x, y, nx, ny }; }
        }
      }
    }
  }
  return best;
}

const nodes: NpcNode[] = [];
const round = (v: number) => Math.round(v * 10) / 10;
const addNode = (n: NpcNode) => {
  const o: NpcNode = { ...n, x: round(n.x), y: round(n.y), nx: round(n.nx), ny: round(n.ny) };
  if (!o.posts?.length) delete o.posts;
  nodes.push(o);
};

for (const s of meta.spawns) {
  // gates face out of campus: the north gate north, the south gate south; guards stand beside the gate houses
  const posts: number[] = [];
  for (const st of meta.structures ?? []) {
    if ((st.t !== 'guard_booth' && st.t !== 'round_booth') || Math.hypot(st.x - s.x, st.y - s.y) > 50) continue;
    // on the road side of the booth, just in front of it
    const side = st.x < s.x ? 1 : -1;
    const x = st.x + side * ((st.w ?? 4) / 2 + 1.2), y = st.y - 0.6;
    const p = world.circleBlocked(x, y, 0.35) ? world.nearestFree(x, y, 0.35, 4) : { x, y };
    if (p) posts.push(round(p.x), round(p.y));
  }
  addNode({ id: s.id, name: s.name, kind: 'gate', x: s.x, y: s.y, inside: false, nx: 0, ny: s.id === 'north_gate' ? -1 : 1, posts });
}
for (const l of meta.labels) {
  if (SKIP.has(l.id) || l.kind === 'gate') continue;
  const outdoorKind = OUTDOOR_ID[l.id] ?? (l.category === 'landscape' ? 'square' : null);
  if (outdoorKind) {
    const p = world.nearestFree(l.x, l.y, 0.6);
    if (!p || !reachable(p.x, p.y)) { console.warn('unreachable', l.id); continue; }
    addNode({ id: l.id, name: l.name, kind: outdoorKind, x: p.x, y: p.y, inside: false, nx: 0, ny: 1 });
    continue;
  }
  const kind = l.id === 'gym' ? 'gym' : INDOOR[l.category];
  if (!kind || l.kind !== 'building') continue;
  // the pipeline's main door of this building when its landing is reachable, else a guessed one
  const md = meta.buildings.flatMap((b) => b.doors ?? []).find((dd) => dd.label === l.id && dd.main);
  const mp = md && { x: md.x + md.nx * 1.6, y: md.y + md.ny * 1.6, nx: md.nx, ny: md.ny };
  const d = mp && reachable(mp.x, mp.y) ? mp : door(l.x, l.y);
  if (!d) { console.warn('no door', l.id); continue; }
  addNode({ id: l.id, name: l.name, kind, x: d.x, y: d.y, inside: true, nx: d.nx, ny: d.ny });
}
console.log(`${nodes.length} places:`, Object.entries(nodes.reduce<Record<string, number>>((a, n) => ((a[n.kind] = (a[n.kind] ?? 0) + 1), a), {})).map(([k, v]) => `${k} ${v}`).join(', '));

// routes: one full Dijkstra per place, then every later place is a lookup
const routes: Record<string, number[]> = {};
let total = 0, missing = 0;
const t1 = Date.now();
nodes.forEach((a, i) => {
  const s = nav.snap(a.x, a.y);
  const { g, from } = nav.search(s);
  for (let j = i + 1; j < nodes.length; j++) {
    const b = nodes[j];
    const t = nav.snap(b.x, b.y);
    if (t < 0 || !Number.isFinite(g[t])) { missing++; continue; }
    const pts = nav.pull(nav.cells(from, t), g, [a.x, a.y], [b.x, b.y]);
    routes[`${i}-${j}`] = pts.flatMap(([x, y]) => [round(x), round(y)]);
    total += pts.length;
  }
  process.stdout.write(`\r${i + 1}/${nodes.length} places routed`);
});
console.log(`\n${Object.keys(routes).length} routes, ${total} points, ${missing} missing, ${((Date.now() - t1) / 1000).toFixed(1)} s`);

// running loop: the innermost lane line of the stadium track, moved 0.6 m out into lane 1
const st = meta.labels.find((l) => l.id === 'stadium');
let track: number[] = [];
if (st) {
  const rings = meta.trackLines
    .map((r) => {
      const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cy = r.reduce((s, p) => s + p[1], 0) / r.length;
      const per = r.reduce((s, p, i) => s + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0);
      return { r, cx, cy, per };
    })
    .filter((o) => Math.hypot(o.cx - st.x, o.cy - st.y) < 60)
    .sort((a, b) => a.per - b.per);
  if (rings.length) {
    const { r, cx, cy, per } = rings[0];
    const k = (per + 2 * Math.PI * 0.6) / per;
    let ring = [...r, r[0]];
    // runners spread to the left of their direction (−dy, dx): make that point away from the infield
    const [x0, y0] = ring[0], [x1, y1] = ring[1];
    if (-(y1 - y0) * (x0 - cx) + (x1 - x0) * (y0 - cy) < 0) ring = ring.reverse();
    track = ring.flatMap(([x, y]) => [round(cx + (x - cx) * k), round(cy + (y - cy) * k)]);
    console.log(`track loop ${per.toFixed(0)} m → ${(per * k).toFixed(0)} m`);
  }
}

// night patrol: a ring of landmarks around the campus, in angular order
const want = ['south_gate', 'plaza_center', 'canteen1', 'dorm_5', 'dorm_9', 'stadium', 'gym', 'library', 'admin', 'north_gate', 'canteen2', 'swan_lake'];
const have = want.filter((id) => nodes.some((n) => n.id === id));
const cx = have.reduce((s, id) => s + nodes.find((n) => n.id === id)!.x, 0) / have.length;
const cy = have.reduce((s, id) => s + nodes.find((n) => n.id === id)!.y, 0) / have.length;
const patrol = have.sort((a, b) => {
  const A = nodes.find((n) => n.id === a)!, B = nodes.find((n) => n.id === b)!;
  return Math.atan2(A.y - cy, A.x - cx) - Math.atan2(B.y - cy, B.x - cx);
});

const data: NpcData = { nodes, routes, track, patrol };
const out = join(CAMPUS, 'npc.json');
writeFileSync(out, JSON.stringify(data));
console.log(`wrote ${out} (${(JSON.stringify(data).length / 1024).toFixed(0)} KB)`);
