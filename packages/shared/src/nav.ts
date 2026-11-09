import { CLASSES } from './world';
import type { World } from './world';
import { PLAYER_RADIUS } from './movement';

/**
 * How much walking one metre of each ground costs: people keep to paving and paths, cut across a lawn only
 * when it saves a real detour, and do not stroll over pitches or the running track.
 */
const SURFACE_COST: Record<string, number> = {
  grass: 4, asphalt: 1.15, sidewalk: 1, plaza: 1, tile: 1, path: 1, concrete: 1.1, parking: 1.4, bridge: 1,
  track: 2.5, pitch: 5, court: 3, court_green: 3,
};

/**
 * Walking routes over a 1 m grid (a cell is open when a 0.45 m circle at its centre is free), 8-connected,
 * weighted by surface, then string-pulled only where the straight line is no more costly than the steps it
 * replaces, so a route follows the paths instead of cutting corners across lawns.
 * Used for the player's navigation and, offline, to build the NPC route table.
 */
export class Navigator {
  readonly w: number;
  readonly h: number;
  readonly open: Uint8Array;
  /** cost per metre of each cell (0 where blocked) */
  readonly cost: Float32Array;

  constructor(private readonly world: World) {
    this.w = Math.floor(world.widthM);
    this.h = Math.floor(world.heightM);
    this.open = new Uint8Array(this.w * this.h);
    this.cost = new Float32Array(this.w * this.h);
    const byId = new Float32Array(256).fill(1);
    for (const c of CLASSES) byId[c.id] = SURFACE_COST[c.key] ?? 1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (world.circleBlocked(x + 0.5, y + 0.5, 0.45)) continue;
        const i = y * this.w + x;
        this.open[i] = 1;
        // mean of the four 0.5 m cells under this 1 m cell
        this.cost[i] = (byId[world.classAt(x + 0.25, y + 0.25)] + byId[world.classAt(x + 0.75, y + 0.25)] +
          byId[world.classAt(x + 0.25, y + 0.75)] + byId[world.classAt(x + 0.75, y + 0.75)]) / 4;
      }
  }

  /** Nearest open cell within 12 m; optionally require a safe connection / reachable search cost. */
  snap(x: number, y: number, connect = false, reachable?: Float32Array): number {
    const { w, h, open } = this;
    if (!this.inBounds(x, y)) return -1;
    let best = -1, bd = Infinity;
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let r = 0; r <= 12 && r - 1 <= Math.sqrt(bd); r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const X = cx + i, Y = cy + j;
          if (X < 0 || Y < 0 || X >= w || Y >= h || !open[Y * w + X]) continue;
          const d = (X + 0.5 - x) ** 2 + (Y + 0.5 - y) ** 2;
          if (d > 144 || d >= bd || (reachable && !Number.isFinite(reachable[Y * w + X]))) continue;
          if (connect && !this.clearLine([x, y], [X + 0.5, Y + 0.5])) continue;
          bd = d; best = Y * w + X;
        }
    return best;
  }

  /**
   * Weighted search from cell s. With t ≥ 0 it is A* and stops at t; with t = −1 it is a full Dijkstra
   * (one field serves routes to every destination). Returns the cost and parent arrays.
   */
  search(s: number, t = -1): { g: Float32Array; from: Int32Array } {
    const { w, h, open, cost } = this;
    const tx = t >= 0 ? t % w : 0, ty = t >= 0 ? Math.floor(t / w) : 0;
    const g = new Float32Array(w * h).fill(Infinity);
    const from = new Int32Array(w * h).fill(-1);
    if (s < 0 || s >= open.length || !open[s]) return { g, from };
    const closed = new Uint8Array(w * h);
    const heap = new MinHeap();
    g[s] = 0;
    heap.push(s, 0);
    while (heap.size) {
      const cur = heap.pop();
      if (cur === t) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % w, cy = (cur - cx) / w;
      for (const [dx, dy, len] of STEPS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (!open[n] || closed[n]) continue;
        if (dx && dy && (!open[cy * w + nx] || !open[ny * w + cx])) continue; // no corner cutting
        const ng = g[cur] + len * (cost[cur] + cost[n]) / 2;
        if (ng < g[n]) {
          g[n] = ng;
          from[n] = cur;
          let key = ng;
          if (t >= 0) {
            const hx = Math.abs(nx - tx), hy = Math.abs(ny - ty);
            key += Math.max(hx, hy) + (Math.SQRT2 - 1) * Math.min(hx, hy);
          }
          heap.push(n, key);
        }
      }
    }
    return { g, from };
  }

  /** Route from a to b in metres, or null if b is unreachable. */
  route(ax: number, ay: number, bx: number, by: number): [number, number][] | null {
    if (!this.inBounds(ax, ay) || !this.inBounds(bx, by)) return null;
    const blockedGoal = this.world.circleBlocked(bx, by, PLAYER_RADIUS);
    const s = this.snap(ax, ay, true);
    let t = this.snap(bx, by, !blockedGoal);
    if (s < 0 || t < 0) return null;
    if (s === t && this.clearLine([ax, ay], [bx, by])) return [[ax, ay], [bx, by]];
    // A pin inside an obstacle ends on reachable ground, never across a wall or in a closed courtyard.
    const { g, from } = this.search(s, blockedGoal ? -1 : t);
    if (blockedGoal) t = this.snap(bx, by, false, g);
    if (t < 0) return null;
    if (!Number.isFinite(g[t])) return null;
    const pts = this.pull(this.cells(from, t), g, [ax, ay], [bx, by]);
    return pts.length > 1 ? pts : null;
  }

  /** Cell chain from the search origin to t. */
  cells(from: Int32Array, t: number): number[] {
    const cells: number[] = [];
    for (let c = t; c >= 0; c = from[c]) cells.push(c);
    return cells.reverse();
  }

  /**
   * String pulling: from each anchor, jump to the farthest cell that a straight line reaches through open
   * cells at no more than the cost of the cells it skips (+2 %), so lawns are not cut through.
   */
  pull(cells: number[], g: Float32Array, a: [number, number], b: [number, number]): [number, number][] {
    const { w } = this;
    const at = (c: number): [number, number] => [(c % w) + 0.5, Math.floor(c / w) + 0.5];
    if (!cells.length || !this.clearLine(a, at(cells[0]))) return [];
    const pts: [number, number][] = [a];
    if (Math.hypot(a[0] - at(cells[0])[0], a[1] - at(cells[0])[1]) > 1e-6) pts.push(at(cells[0]));
    let k = 0;
    while (k < cells.length - 1) {
      const p = pts[pts.length - 1];
      // scan forward; give up after a run of failures (the line has clearly left the path)
      let next = k + 1;
      if (!this.clearLine(p, at(cells[next]))) return [];
      for (let j = k + 2, miss = 0; j < cells.length && miss < 8; j++) {
        const budget = (g[cells[j]] - g[cells[k]]) * 1.02 + 0.3;
        if (this.lineCost(p, at(cells[j])) <= budget) { next = j; miss = 0; } else miss++;
      }
      k = next;
      pts.push(at(cells[k]));
    }
    // Keep the snapped endpoint unless the final connection is safe for the player's whole body.
    if (this.clearLine(pts[pts.length - 1], b)) {
      const previous = pts[pts.length - 2];
      const direct = previous ? this.lineCost(previous, b) : Infinity;
      if (previous && Number.isFinite(direct) && direct <= this.lineCost(previous, pts[pts.length - 1]) + this.lineCost(pts[pts.length - 1], b) + 0.3) pts[pts.length - 1] = b;
      else pts.push(b);
    }
    return pts;
  }

  private inBounds(x: number, y: number): boolean {
    return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  /** Sweep the player's circle, refining near walls so gaps between samples cannot hide a corner. */
  clearLine(p: [number, number], q: [number, number]): boolean {
    if (!this.inBounds(...p) || !this.inBounds(...q)) return false;
    if (this.world.circleBlocked(...p, PLAYER_RADIUS) || this.world.circleBlocked(...q, PLAYER_RADIUS)) return false;
    const dx = q[0] - p[0], dy = q[1] - p[1], length = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(length / 0.2));
    for (let i = 0; i < n; i++) {
      if (!this.clearSpan(p[0] + dx * (i + 0.5) / n, p[1] + dy * (i + 0.5) / n, dx / n / 2, dy / n / 2)) return false;
    }
    return true;
  }

  private clearSpan(x: number, y: number, dx: number, dy: number): boolean {
    const half = Math.hypot(dx, dy);
    if (!this.world.circleBlocked(x, y, PLAYER_RADIUS + half)) return true;
    if (half < 0.0001 || this.world.circleBlocked(x, y, PLAYER_RADIUS)) return false;
    return this.clearSpan(x - dx / 2, y - dy / 2, dx / 2, dy / 2) &&
      this.clearSpan(x + dx / 2, y + dy / 2, dx / 2, dy / 2);
  }

  /** Cost of walking straight from p to q (Infinity through a blocked cell). */
  lineCost(p: [number, number], q: [number, number]): number {
    if (!this.clearLine(p, q)) return Infinity;
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.ceil(L * 2));
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const x = p[0] + ((q[0] - p[0]) * i) / n, y = p[1] + ((q[1] - p[1]) * i) / n;
      if (!this.inBounds(x, y)) return Infinity;
      const c = Math.floor(y) * this.w + Math.floor(x);
      if (!this.open[c]) return Infinity;
      sum += this.cost[c] * (i === 0 || i === n ? 0.5 : 1);
    }
    return (sum * L) / n;
  }
}

const STEPS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(id: number, key: number) {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      ids[i] = ids[p]; keys[i] = keys[p];
      i = p;
    }
    ids[i] = id; keys[i] = key;
  }
  pop(): number {
    const { ids, keys } = this;
    const top = ids[0];
    const id = ids.pop()!, key = keys.pop()!;
    if (ids.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= ids.length) break;
        if (c + 1 < ids.length && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        ids[i] = ids[c]; keys[i] = keys[c];
        i = c;
      }
      ids[i] = id; keys[i] = key;
    }
    return top;
  }
}
