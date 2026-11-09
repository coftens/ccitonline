/**
 * 第八批 check: interactions pull an animal's roaming toward where they happen.
 * In-memory DB: pets log hits → hotspots() bins them (4 m, 7-day half-life, weight ≥ 1.5, top 4) → the move takes
 * effect from a later block (prev kept before it) → the shared sim spends more time near the hot spot.
 *
 *   node --import tsx scripts/check-hotspots.ts [photo-dir]
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { ANIMAL_BLOCK_S, ANIMAL_GROUND, AnimalSim, World, nextMoveBlock, type AnimalRec, type CampusMeta } from '@cziu/shared';
import { Game } from '../src/game';
import { Store } from '../src/store';

const HERE = dirname(fileURLToPath(import.meta.url));
const CAMPUS = join(HERE, '..', '..', 'client', 'public', 'campus');
const meta = JSON.parse(readFileSync(join(CAMPUS, 'campus.json'), 'utf8')) as CampusMeta;
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(join(CAMPUS, 'campus.bin')))));

let fails = 0;
const check = (ok: boolean, what: string, extra: unknown = '') => {
  if (!ok) fails++;
  console.log(ok ? 'PASS' : 'FAIL', what, extra === '' ? '' : JSON.stringify(extra));
};

const store = new Store(':memory:');
const game = new Game(store.db, meta, process.argv[2] ?? join(tmpdir(), 'cziu-check-photos'), true);
const db = store.db;
const ID = 1; // 大橘, greedy, home at the 第一食堂 door
const a0 = game.animal(ID)!;
check(a0.move.hot.length === 0, 'starts with no hot spots');

// a real pet logs a hit where the player stands
const reg = store.register('hotcheck', 'pass1234', '热点测试', '');
if (typeof reg === 'string') throw new Error(reg);
const sim = new AnimalSim((() => {
  const ok = new Uint8Array(256);
  for (const c of ANIMAL_GROUND) ok[c] = 1;
  return (x: number, y: number) => ok[world.classAt(x, y)] === 1;
})());
const here = sim.at(a0, Date.now() / 1000, false);
const r = game.pet(reg.account.id, ID, 'pet', undefined, { x: here.x + 1, y: here.y, b: '' });
const hits = () => (db.prepare('select count(*) n from animal_hits where animal = ?').get(ID) as { n: number }).n;
check(r.ok || r.text.length > 0, 'pet answered', r.text);
check(hits() === (r.ok ? 1 : 0), 'a pet that lands is logged as a hit', { ok: r.ok, hits: hits() });
db.prepare('delete from animal_hits').run();

// hits: two strong spots, a weak one (filtered), an old pile (decayed below the cut)
const now = Date.now();
const DAY = 86400_000;
const add = (x: number, y: number, n: number, ago = 0) => { for (let i = 0; i < n; i++) db.prepare('insert into animal_hits (animal, x, y, at) values (?, ?, ?, ?)').run(ID, x, y, now - ago); };
const A: [number, number] = [648.5, 516.3], B: [number, number] = [630.2, 505.1];
add(...A, 4);
add(...B, 2);
add(641, 499, 1);
add(652, 503, 6, 21 * DAY); // 6 × 0.5^3 = 0.75
const changed = game.hotspots();
const a1 = game.animal(ID)!;
check(changed.some((x) => x.id === ID), 'hotspots() reports the change');
check(a1.move.hot.length === 2, 'two hot spots kept (weak and old ones dropped)', a1.move.hot);
check(Math.abs(a1.move.hot[0][0] - A[0]) < 0.05 && Math.abs(a1.move.hot[0][1] - A[1]) < 0.05 && Math.abs(a1.move.hot[0][2] - 4) < 0.05, 'strongest first, at the hits, weight 4', a1.move.hot[0]);
check(Math.abs(a1.move.hot[1][2] - 2) < 0.05, 'second weight 2', a1.move.hot[1]);
const from = nextMoveBlock(now);
check(a1.move.from === from || a1.move.from === from + 1, 'applies from a later block', { from: a1.move.from, now: Math.floor(now / 1000 / ANIMAL_BLOCK_S) });
check(JSON.stringify(a1.prev?.hot) === '[]', 'the old move is kept for the blocks before', a1.prev);
check(game.hotspots().length === 0, 'no new hits: nothing changes');

// the sim before `from` is the same as with no hot spots at all; after it, the animal hangs around A and B
const plain: AnimalRec = { ...a1, move: { ...a1.move, hot: [], from: 0 }, prev: undefined };
const t0 = a1.move.from * ANIMAL_BLOCK_S;
let same = true;
for (let t = t0 - 20 * ANIMAL_BLOCK_S; t < t0; t += 7) {
  const p = sim.at(a1, t, false), q = sim.at(plain, t, false);
  if (Math.abs(p.x - q.x) > 1e-9 || Math.abs(p.y - q.y) > 1e-9) { same = false; break; }
}
check(same, 'before the switch block: unchanged (no jump for anyone watching)');
const near = (rec: AnimalRec) => {
  let n = 0, m = 0;
  // 4 daytime days (night sends it home), sampled every 30 s
  for (let d = 0; d < 4; d++) for (let t = t0 + d * 86400; t < t0 + d * 86400 + 12 * 3600; t += 30) {
    const p = sim.at(rec, t, false);
    if (p.pose === 'sleep') continue;
    m++;
    if (Math.hypot(p.x - A[0], p.y - A[1]) < 4 || Math.hypot(p.x - B[0], p.y - B[1]) < 4) n++;
  }
  return n / Math.max(1, m);
};
const with_ = near(a1), without = near(plain);
check(with_ > without * 2 && with_ > 0.2, 'after it: much more time near the hot spots', { with: +with_.toFixed(3), without: +without.toFixed(3) });

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
