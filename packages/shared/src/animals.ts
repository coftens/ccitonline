/**
 * 校园小动物 (第八批): what a cat / dog can look like and be like, where they live, and where each one is at any
 * moment. The position comes from the animal's id + the time alone, through the same code on every client, so all
 * players see the same animal in the same spot without any network traffic; the server only stores the records and
 * checks that an interaction happens within the animal's range.
 *
 * The sim is deterministic across JS engines: integer hashing (Math.imul), and only + − × ÷ and sqrt (correctly
 * rounded everywhere) on the positions — no trig, no Math.hypot.
 */

export type Species = 'cat' | 'dog';
export type Persona = 'friendly' | 'aloof' | 'greedy' | 'sleepy' | 'active';

export interface Coat {
  id: string;
  name: string;
  species: Species;
}

export const COATS: Coat[] = [
  { id: 'orange', name: '橘猫', species: 'cat' },
  { id: 'tabby', name: '狸花', species: 'cat' },
  { id: 'tuxedo', name: '奶牛猫', species: 'cat' },
  { id: 'calico', name: '三花', species: 'cat' },
  { id: 'tortie', name: '玳瑁', species: 'cat' },
  { id: 'black', name: '黑猫', species: 'cat' },
  { id: 'white', name: '白猫', species: 'cat' },
  { id: 'blue', name: '蓝猫', species: 'cat' },
  { id: 'yellow', name: '黄色田园犬', species: 'dog' },
  { id: 'blackdog', name: '黑色田园犬', species: 'dog' },
  { id: 'whitedog', name: '白色田园犬', species: 'dog' },
  { id: 'foureye', name: '四眼', species: 'dog' },
  { id: 'corgi', name: '柯基', species: 'dog' },
];
export const COAT_BY_ID: Record<string, Coat> = Object.fromEntries(COATS.map((c) => [c.id, c]));

export const COLLARS: { id: string; name: string }[] = [
  { id: 'none', name: '无' },
  { id: 'red', name: '红项圈' },
  { id: 'blue', name: '蓝项圈' },
  { id: 'yellow', name: '黄项圈' },
  { id: 'bell', name: '铃铛' },
];

export const PERSONAS: { id: Persona; name: string; desc: string }[] = [
  { id: 'friendly', name: '亲人', desc: '看到人会凑过来蹭蹭' },
  { id: 'aloof', name: '高冷', desc: '不太让摸，人一靠近就走开' },
  { id: 'greedy', name: '贪吃', desc: '守着饭点，喂了才理你' },
  { id: 'sleepy', name: '爱睡觉', desc: '一天有大半天在睡' },
  { id: 'active', name: '好动', desc: '跑得快，地盘也大' },
];
export const PERSONA_NAME: Record<string, string> = Object.fromEntries(PERSONAS.map((p) => [p.id, p.name]));

/** Where an animal lives: its home (metres) is the middle of its range. */
export interface Zone {
  id: string;
  name: string;
  x: number;
  y: number;
}

export const STATION = { x: 599, y: 448, name: '小动物救助站', label: 'rescue_station' } as const;

export const ZONES: Zone[] = [
  { id: 'station', name: '救助站附近', x: 600, y: 450 },
  { id: 'canteen1', name: '第一食堂', x: 639, y: 511 },
  { id: 'canteen2', name: '第二食堂', x: 486, y: 511 },
  { id: 'library', name: '图文信息中心', x: 563, y: 393 },
  { id: 'dorm_e', name: '东宿舍区', x: 760, y: 566 },
  { id: 'dorm_w', name: '西宿舍区', x: 444, y: 584 },
  { id: 'sakura', name: '樱花园', x: 635, y: 442 },
  { id: 'lab', name: '实训楼', x: 383, y: 374 },
  { id: 'teach', name: '教学楼', x: 753, y: 326 },
  { id: 'south_gate', name: '南大门', x: 542, y: 612 },
  { id: 'stadium', name: '田径场', x: 212, y: 551 },
  { id: 'plaza_center', name: '中心广场', x: 493, y: 299 },
  { id: 'xiaoyoulin', name: '校友林', x: 669, y: 151 },
  { id: 'gyhlw', name: '工业互联网大楼', x: 203, y: 271 },
];
export const ZONE_BY_ID: Record<string, Zone> = Object.fromEntries(ZONES.map((z) => [z.id, z]));

/** How an animal moves: its persona and the interaction hot spots [x, y, weight], from time block `from` on. */
export interface Move {
  p: Persona;
  hot: [number, number, number][];
  from: number;
}

/** One campus animal as everyone sees it (names / persona / intro are the most-liked proposals). */
export interface AnimalRec {
  id: number;
  species: Species;
  coat: string;
  collar: string;
  name: string;
  persona: Persona;
  intro: string;
  zone: string;
  /** home, metres */
  x: number;
  y: number;
  /** who registered it (「救助站」 for the residents) and when (ms) */
  by: string;
  at: number;
  /** interactions school-wide */
  pets: number;
  /** cover photo id (the most-liked approved one), 0 = none */
  cover: number;
  move: Move;
  /** the move before the current one took effect */
  prev?: Move;
}

/** The residents (常驻动物) seeded on a fresh server: ids 1 … 8, registered by 救助站. */
export const RESIDENTS: Omit<AnimalRec, 'by' | 'at' | 'pets' | 'cover' | 'move' | 'x' | 'y'>[] = [
  { id: 1, species: 'cat', coat: 'orange', collar: 'none', name: '大橘', persona: 'greedy', intro: '一食堂的老住户，饭点准时出现在门口，体重是个秘密。', zone: 'canteen1' },
  { id: 2, species: 'cat', coat: 'tabby', collar: 'blue', name: '图图', persona: 'aloof', intro: '图书馆门口的狸花，喜欢趴在台阶上看人来人往，摸它要看心情。', zone: 'library' },
  { id: 3, species: 'cat', coat: 'tuxedo', collar: 'bell', name: '奶盖', persona: 'friendly', intro: '宿舍区的奶牛猫，听到铃铛声就知道它来了，见人就蹭。', zone: 'dorm_e' },
  { id: 4, species: 'cat', coat: 'calico', collar: 'red', name: '三花姐', persona: 'sleepy', intro: '樱花园的三花，春天在花下睡，秋天在落叶里睡。', zone: 'sakura' },
  { id: 5, species: 'cat', coat: 'black', collar: 'yellow', name: '煤球', persona: 'active', intro: '实训楼的黑猫，跑得比谁都快。听说学校里的黑猫都叫煤球，它是现在这一只。', zone: 'lab' },
  { id: 6, species: 'dog', coat: 'yellow', collar: 'red', name: '大黄', persona: 'friendly', intro: '南大门的「编外门卫」，每天迎来送往，摇尾巴从不停。', zone: 'south_gate' },
  { id: 7, species: 'dog', coat: 'blackdog', collar: 'none', name: '小黑', persona: 'active', intro: '操场上的黑狗，夜跑的同学都认识它，会陪你跑一圈。', zone: 'stadium' },
  { id: 8, species: 'dog', coat: 'whitedog', collar: 'blue', name: '豆豆', persona: 'sleepy', intro: '救助站的白狗，被救回来以后就住下了，最爱晒太阳。', zone: 'station' },
];

/** Range radius (m), walking speed (m/s), the chance a block starts a walk, by persona. */
const RANGE: Record<Persona, number> = { friendly: 20, aloof: 18, greedy: 15, sleepy: 12, active: 30 };
const SPEED: Record<Species, number> = { cat: 0.75, dog: 1.05 };
const SPEED_K: Record<Persona, number> = { friendly: 1, aloof: 1, greedy: 0.95, sleepy: 0.8, active: 1.35 };
const MOVE_P: Record<Persona, number> = { friendly: 0.6, aloof: 0.55, greedy: 0.45, sleepy: 0.3, active: 0.8 };

export const animalRange = (p: Persona): number => RANGE[p] ?? 18;

/** Seconds per time block: an animal rests at one spot, then (maybe) walks to the next spot within the block. */
export const ANIMAL_BLOCK_S = 90;

/** Ground classes an animal walks on (campus.bin ids): grass, sidewalk, plaza, tile, path, concrete, track, pitch. */
export const ANIMAL_GROUND = [1, 3, 4, 5, 6, 7, 11, 12];

export type AnimalPose = 'walk' | 'stand' | 'sit' | 'lie' | 'groom' | 'sleep' | 'stretch' | 'curl';

export interface AnimalAt {
  x: number;
  y: number;
  /** 0 down, 1 left, 2 right, 3 up (like the characters) */
  dir: number;
  pose: AnimalPose;
  /** metres walked in this stretch (drives the walk frames) */
  walked: number;
}

/** 32-bit integer hash of a few ints → [0, 1). */
function h01(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Beijing time of day, seconds. */
const tod = (tSec: number) => (((tSec + 8 * 3600) % 86400) + 86400) % 86400;
/** asleep at home 23:00 – 06:30 */
export const animalNight = (tSec: number) => { const s = tod(tSec); return s >= 23 * 3600 || s < 6.5 * 3600; };

interface Graph {
  /** node positions, metres */
  xs: number[];
  ys: number[];
  /** neighbours [node, length] */
  adj: [number, number][][];
  home: number;
  /** the node most sheltered (walls / trees around it): where it waits out the rain */
  shelter: number;
}

/** The waypoint graph and the path / position maths; one per client (and the server's tests). */
export class AnimalSim {
  private readonly graphs = new Map<string, Graph>();
  /** per animal: the block whose path is cached */
  private readonly paths = new Map<number, { k: number; key: string; pts: number[]; len: number }>();

  /** ok(x, y): can an animal stand on this spot (metres)? Must be the same on every client. */
  constructor(private readonly ok: (x: number, y: number) => boolean) {}

  /** Forget the graphs (the ground changed). */
  reset() {
    this.graphs.clear();
    this.paths.clear();
  }

  /** Lattice of walkable spots within R of home, 8-connected where the way between is clear. */
  graph(hx: number, hy: number, R: number): Graph {
    const key = `${hx},${hy},${R}`;
    const got = this.graphs.get(key);
    if (got) return got;
    const s = Math.max(2.5, R / 5);
    const n = Math.floor(R / s);
    const idx = new Map<number, number>();
    const xs: number[] = [], ys: number[] = [];
    const stand = (x: number, y: number) => this.ok(x, y) && this.ok(x - 0.6, y) && this.ok(x + 0.6, y) && this.ok(x, y - 0.6) && this.ok(x, y + 0.6);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      if (i * i + j * j > n * n) continue;
      const x = hx + i * s, y = hy + j * s;
      if (!stand(x, y)) continue;
      idx.set((j + 64) * 128 + (i + 64), xs.length);
      xs.push(x);
      ys.push(y);
    }
    const adj: [number, number][][] = xs.map(() => []);
    const clear = (ax: number, ay: number, bx: number, by: number) => {
      const L = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      const k = Math.ceil(L / 0.5);
      for (let q = 1; q < k; q++) if (!this.ok(ax + ((bx - ax) * q) / k, ay + ((by - ay) * q) / k)) return false;
      return true;
    };
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const a = idx.get((j + 64) * 128 + (i + 64));
      if (a === undefined) continue;
      for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        const b = idx.get((j + dj + 64) * 128 + (i + di + 64));
        if (b === undefined || !clear(xs[a], ys[a], xs[b], ys[b])) continue;
        const L = di && dj ? s * Math.SQRT2 : s;
        adj[a].push([b, L]);
        adj[b].push([a, L]);
      }
    }
    // home: the walkable node nearest the zone point; only what is reachable from it counts
    let home = -1, hd = Infinity;
    for (let k = 0; k < xs.length; k++) {
      const d = (xs[k] - hx) * (xs[k] - hx) + (ys[k] - hy) * (ys[k] - hy);
      if (d < hd) { hd = d; home = k; }
    }
    let g: Graph;
    if (home < 0) g = { xs: [hx], ys: [hy], adj: [[]], home: 0, shelter: 0 };
    else {
      const seen = new Int32Array(xs.length).fill(-1);
      const order: number[] = [home];
      seen[home] = 0;
      for (let q = 0; q < order.length; q++) for (const [b] of adj[order[q]]) if (seen[b] < 0) { seen[b] = order.length; order.push(b); }
      order.sort((a, b) => a - b);
      const map = new Map(order.map((o, k) => [o, k]));
      const nx = order.map((o) => xs[o]), ny = order.map((o) => ys[o]);
      const nadj = order.map((o) => adj[o].filter(([b]) => map.has(b)).map(([b, L]) => [map.get(b)!, L] as [number, number]));
      // shelter: most blocked spots 1.6 m around (a wall, a hedge, a trunk)
      let shelter = map.get(home)!, best = -1;
      for (let k = 0; k < nx.length; k++) {
        let c = 0;
        for (const [dx, dy] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) if (!this.ok(nx[k] + dx, ny[k] + dy)) c++;
        if (c > best) { best = c; shelter = k; }
      }
      g = { xs: nx, ys: ny, adj: nadj, home: map.get(home)!, shelter };
    }
    this.graphs.set(key, g);
    return g;
  }

  /** The move in force during block k. */
  private moveAt(a: AnimalRec, k: number): Move {
    return a.prev && k < a.move.from ? a.prev : a.move;
  }

  /** The spot (node) the animal settles on in block m (a new pick only in blocks that start a walk). */
  private anchor(a: AnimalRec, m: number, rain: boolean): { g: Graph; n: number; mv: Move } {
    const mv = this.moveAt(a, m);
    const g = this.graph(a.x, a.y, animalRange(mv.p));
    const tSec = m * ANIMAL_BLOCK_S;
    if (animalNight(tSec)) return { g, n: g.home, mv };
    if (rain) return { g, n: g.shelter, mv };
    // the last block at or before m that picked a new spot (at most 8 back)
    let b = m;
    for (let q = 0; q < 8 && h01(a.id, b, 1) >= MOVE_P[mv.p]; q++) b--;
    const N = g.xs.length;
    const W = mv.hot.reduce((s, h) => s + h[2], 0);
    const pHot = Math.min(0.75, W / (W + 6));
    const u = h01(a.id, b, 3);
    if (W > 0 && u < pHot) {
      // a hot spot, by weight: the node nearest it
      let v = h01(a.id, b, 4) * W, hs = mv.hot[0];
      for (const h of mv.hot) { if ((v -= h[2]) <= 0) { hs = h; break; } }
      let best = g.home, bd = Infinity;
      for (let k = 0; k < N; k++) {
        const d = (g.xs[k] - hs[0]) * (g.xs[k] - hs[0]) + (g.ys[k] - hs[1]) * (g.ys[k] - hs[1]);
        if (d < bd) { bd = d; best = k; }
      }
      return { g, n: best, mv };
    }
    // greedy ones stay near home (the canteen door) a lot
    if (mv.p === 'greedy' && h01(a.id, b, 6) < 0.4) return { g, n: g.home, mv };
    return { g, n: Math.min(N - 1, Math.floor(h01(a.id, b, 5) * N)), mv };
  }

  /** Shortest path between two nodes (Dijkstra on ≤ ~80 nodes; ties go to the lower index). */
  private route(g: Graph, from: number, to: number): number[] {
    if (from === to) return [from];
    const N = g.xs.length;
    const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    dist[from] = 0;
    for (;;) {
      let u = -1, ud = Infinity;
      for (let k = 0; k < N; k++) if (!done[k] && dist[k] < ud) { ud = dist[k]; u = k; }
      if (u < 0 || u === to) break;
      done[u] = 1;
      for (const [v, L] of g.adj[u]) if (ud + L < dist[v]) { dist[v] = ud + L; prev[v] = u; }
    }
    if (prev[to] < 0) return [from];
    const out = [to];
    while (out[out.length - 1] !== from) out.push(prev[out[out.length - 1]]);
    return out.reverse();
  }

  /** Where animal a is at campus time tSec (seconds since the epoch), and what it is doing. */
  at(a: AnimalRec, tSec: number, rain = false): AnimalAt {
    const D = ANIMAL_BLOCK_S;
    const k = Math.floor(tSec / D);
    const local = tSec - k * D;
    const A = this.anchor(a, k, rain), B = this.anchor(a, k + 1, rain);
    const g = A.g;
    const sp = SPEED[a.species] * SPEED_K[A.mv.p];
    // the path for this block (cached per animal)
    const key = `${A.n}>${B.n}|${rain ? 1 : 0}|${g === B.g ? 1 : 0}`;
    let p = this.paths.get(a.id);
    if (!p || p.k !== k || p.key !== key) {
      const nodes = g === B.g ? this.route(g, A.n, B.n) : [A.n];
      const pts: number[] = [];
      for (const n of nodes) pts.push(g.xs[n], g.ys[n]);
      if (g !== B.g) pts.push(B.g.xs[B.n], B.g.ys[B.n]);   // a new range from the next block: straight over
      let len = 0;
      for (let q = 2; q < pts.length; q += 2) {
        const dx = pts[q] - pts[q - 2], dy = pts[q + 1] - pts[q - 1];
        len += Math.sqrt(dx * dx + dy * dy);
      }
      p = { k, key, pts, len };
      this.paths.set(a.id, p);
    }
    const night = animalNight(k * D);
    const rest = (x: number, y: number, seg: number): AnimalAt => {
      const r = h01(a.id, k, 20 + seg);
      const dirR = h01(a.id, k, 30 + seg);
      const dir = dirR < 0.45 ? 0 : dirR < 0.725 ? 1 : 2;
      let pose: AnimalPose;
      if (night) pose = 'sleep';
      else if (rain) pose = 'curl';
      else if (A.mv.p === 'sleepy') pose = r < 0.55 ? 'sleep' : r < 0.8 ? 'lie' : 'sit';
      else if (A.mv.p === 'active') pose = r < 0.35 ? 'stand' : r < 0.7 ? 'sit' : r < 0.85 ? 'groom' : 'lie';
      else pose = r < 0.3 ? 'sit' : r < 0.55 ? 'lie' : r < 0.75 ? 'groom' : r < 0.88 ? 'stand' : 'sleep';
      return { x, y, dir, pose, walked: 0 };
    };
    if (p.len < 0.01) return rest(p.pts[0], p.pts[1], 0);
    // rest, walk (at most 80 % of the block; faster if the way is long), rest at the next spot
    const walkT = Math.min(D * 0.8, p.len / sp);
    const t0 = (D - walkT) * (0.25 + 0.6 * h01(a.id, k, 7));
    if (local < t0) {
      const r = rest(p.pts[0], p.pts[1], 0);
      if (local > t0 - 1.6 && r.pose !== 'sleep') r.pose = 'stretch';
      return r;
    }
    if (local >= t0 + walkT) {
      const n = p.pts.length;
      const r = rest(p.pts[n - 2], p.pts[n - 1], 1);
      if (local < t0 + walkT + 2) r.pose = 'stand';
      return r;
    }
    let d = ((local - t0) / walkT) * p.len;
    const walked = d;
    for (let q = 2; q < p.pts.length; q += 2) {
      const ax = p.pts[q - 2], ay = p.pts[q - 1], bx = p.pts[q], by = p.pts[q + 1];
      const L = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      if (d <= L || q === p.pts.length - 2) {
        const f = L > 0 ? Math.min(1, d / L) : 1;
        const dx = bx - ax, dy = by - ay;
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
        return { x: ax + dx * f, y: ay + dy * f, dir, pose: 'walk', walked };
      }
      d -= L;
    }
    const n = p.pts.length;
    return rest(p.pts[n - 2], p.pts[n - 1], 1);
  }

  /** Nodes of an animal's current range (debug / tests). */
  nodes(a: AnimalRec, tSec: number): [number, number][] {
    const g = this.graph(a.x, a.y, animalRange(this.moveAt(a, Math.floor(tSec / ANIMAL_BLOCK_S)).p));
    return g.xs.map((x, k) => [x, g.ys[k]]);
  }
}

/** The block index a new move takes effect from (two blocks ahead, so every client has it in time). */
export const nextMoveBlock = (nowMs: number) => Math.floor(nowMs / 1000 / ANIMAL_BLOCK_S) + 2;

/** The coat / collar / name as one line, e.g. 「橘猫 · 红项圈」. */
export function animalLooks(a: Pick<AnimalRec, 'coat' | 'collar'>): string {
  const c = COAT_BY_ID[a.coat]?.name ?? a.coat;
  const k = COLLARS.find((x) => x.id === a.collar);
  return k && k.id !== 'none' ? `${c} · ${k.name}` : c;
}
