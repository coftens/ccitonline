/**
 * V2 掀屋顶进楼 (策划案 §8; 第七批): the enterable buildings' floor plans (tools/mapgen/interiors.py →
 * campus/interiors.json), their classification (what is at a point: wall, corridor, which room, a stair flight …),
 * the furniture (laid out here from each room's type, deterministically, so client and server agree on every desk)
 * and the collision of one floor. Coordinates are world metres.
 *
 * A plan is geometry, not a raster: the footprint's outline, wings (oriented rectangles) tiled into rectangular
 * regions in their own frames, halls (circles / boxes), doorway rectangles and stair cores. Walls stand wherever two
 * regions meet, unless both are open floor or a doorway is cut there; the outer wall is a band along the outline.
 * Collision uses that classification on a 0.25 m grid; the client paints it per pixel (art/interior.ts).
 */

import { furnishWashroom, washroomKind, WASHROOM_SIZES } from './washrooms';

export const IC = {
  OUT: 0, WALL: 1, CORR: 2, LOBBY: 3, ROOM: 4, DOOR: 5, EXIT: 6, WINDOW: 7, HALL: 8, LANDING: 9, UP: 10, DOWN: 11, LIFT: 12, SOLID: 13,
} as const;

export type RoomType =
  | 'classroom' | 'lecture' | 'computer' | 'electronics' | 'machining' | 'office' | 'meeting' | 'reading' | 'stacks'
  | 'exhibit' | 'kitchen' | 'storage' | 'toilet' | 'stairs' | 'corridor' | 'lobby' | 'balcony' | 'dorm';
export type HallKind = 'atrium' | 'dining' | 'cafe' | 'service';
export type RegionKind = 'room' | 'corr' | 'lobby' | 'stairs' | 'toilet' | 'hall';
/** [u0, v0, u1, v1] in a wing's frame */
export type Rect = [number, number, number, number];

export interface InteriorRegion {
  id: number;
  k: RegionKind;
  /** wing index */
  w: number;
  r: Rect;
}

/** Names of a region per floor (rooms, toilets, corridors, lobbies, stairs). */
export interface InteriorRoom {
  id: number;
  x: number;
  y: number;
  area: number;
  f: [RoomType, string][];
}

export interface InteriorHall {
  id: number;
  kind: HallKind;
  shape: { c?: [number, number, number]; b?: [number, number, number, number]; p?: [number, number][] };
  /** Optional use by floor, e.g. dining below a student service centre. */
  kinds?: HallKind[];
  /** Counter positions following a CAD serving line rather than a north-facing row. */
  counters?: [number, number][];
  x: number;
  y: number;
  names: string[];
}

/** A stair core: landing on the corridor side, two flights running in direction d (wing frame) away from it. */
export interface InteriorStair {
  /** A staircase attached outside the building shell. */
  exterior?: boolean;
  id: number;
  w: number;
  d: [number, number];
  land: Rect;
  up: Rect;
  down: Rect;
  lift?: { r: Rect; /** Axis-aligned outward door normal in the wing frame; omitted follows the landing side. */ facing?: [number, number]; /** Number of cars grouped behind this landing's call button. */ cars?: number };
}

export interface InteriorDoor {
  /** on the outer wall */
  x: number;
  y: number;
  nx: number;
  ny: number;
  w: number;
  name: string;
  label: string;
  /** a step inside */
  ix: number;
  iy: number;
  /** metres out from the wall the way in starts (the foot of an outdoor staircase); default 0 */
  reach?: number;
}

export interface InteriorPlan {
  /** Original building shell, excluding the attached outdoor stair landings. */
  bodyOutline?: { pts: [number, number][]; hole: boolean }[];
  /** Authored furniture replaces automatic furnishing in selected rooms, or the whole floor when rooms is omitted. */
  furnishings?: { from: number; to: number; rooms?: number[]; items: { t: string; x: number; y: number; v?: number }[] }[];
  name: string;
  /** The outdoor sprite lifted off while inside, when it is not this plan's own id (11号公寓 is drawn in 10号's). */
  host?: string;
  floors: number;
  /** bbox (m) */
  x0: number;
  y0: number;
  w: number;
  h: number;
  outline: { pts: [number, number][]; hole: boolean }[];
  /** [ox, oy, angle, u0, v0, u1, v1] */
  wings: number[][];
  regions: InteriorRegion[];
  /** Explicit room rectangles; unclaimed floor is filled by halls and circulation. */
  regionsExact?: boolean;
  halls: InteriorHall[];
  /** doorways: [wing, u0, v0, u1, v1] */
  open: number[][];
  stairs: InteriorStair[];
  doors: InteriorDoor[];
  rooms: InteriorRoom[];
  /**
   * Floors laid out differently (工业互联网大楼: a podium below, a tower above): each level is a whole plan for floors
   * from…to (0-based) in this plan's bbox; the plan itself is the floors no level covers. Room and hall names stay
   * indexed by floor; a stair core keeps its id (and geometry) on every level it reaches, its flights lead only there.
   */
  levels?: InteriorLevel[];
}

export type InteriorLevel = Omit<InteriorPlan, 'name' | 'floors' | 'x0' | 'y0' | 'w' | 'h' | 'levels'> & { from: number; to: number };

export interface InteriorsData {
  version: number;
  res: number;
  buildings: Record<string, InteriorPlan>;
}

/** Furniture: t = sprite kind; x, y = centre of its footprint (m); w, d = footprint (m); solid unless flat. */
export interface Item {
  t: string;
  x: number;
  y: number;
  w: number;
  d: number;
  /** drawn standing (shelves, machines …): the client gives it its own depth-sorted sprite */
  tall?: boolean;
  /** variant / colour seed */
  v: number;
}

/** Footprints (m) of the furniture kinds; [w, d, tall, walk-through]. */
export const ITEM_SIZE: Record<string, [number, number, boolean?, boolean?]> = {
  ...WASHROOM_SIZES,
  desk2: [1.2, 0.5], lectern: [1.4, 0.6], table4: [1.5, 0.8], round: [0.9, 0.9], shelf: [2.0, 0.45, true],
  pc: [1.3, 0.6], workbench: [1.8, 0.75], lathe: [2.2, 1.0, true], office_desk: [1.4, 0.7], cabinet: [0.9, 0.45, true],
  meeting: [3.6, 1.3], sofa: [1.8, 0.75], counter: [2.4, 0.7], stove: [1.6, 0.8, true], sink: [1.2, 0.6], stall: [1.0, 1.3, true],
  vitrine: [1.4, 0.7, true], panel: [2.0, 0.3, true], plant: [0.5, 0.5, true], seats: [3.0, 0.55], washbasin: [1.6, 0.5],
  bar: [3.0, 0.7], service_desk: [3.2, 1.0], tray_line: [4.0, 0.8], rack: [1.8, 0.5, true], lockers: [1.6, 0.45, true],
  // 第七批: corridor and room details
  dispenser: [0.45, 0.4, true], bin: [0.5, 0.35], bench: [1.6, 0.45], firebox: [0.75, 0.22, true], noticeboard: [1.8, 0.2, true],
  radiator: [1.1, 0.18], urinal: [0.45, 0.32, true], cubicle: [1.6, 1.3], printer: [0.6, 0.5, true], read_desk: [1.8, 0.9],
  condiments: [1.2, 0.5], tray_rack: [1.2, 0.5, true], whiteboard: [1.6, 0.35, true], sofa_l: [2.2, 0.8], coffee_table: [1.0, 0.6],
  mat: [1.6, 1.0, false, true],
  dining_sofa_s: [2.6, 0.9], dining_sofa_n: [2.6, 0.9], dining_table: [2.0, 0.8],
  serving_s: [4.0, 1.5, true], serving_e: [1.5, 4.0, true],
  office_long_table: [1.15, 2.5], stool: [0.45, 0.45],
  // Industrial Internet Building: chairs on the west, looking east across the desk.
  office_desk_e: [0.7, 1.4], pc_e: [0.6, 1.3], office_long_table_e: [1.15, 2.0], stool_e: [0.45, 0.45],
  // 宿舍 (宿舍内部草图): 上下床 along the side walls, desks, the 1F service rooms
  bunk: [0.9, 2.0, true], dorm_desk: [0.6, 1.2], washer: [0.7, 0.7, true], boiler: [1.0, 0.7, true], tv: [1.4, 0.4, true],
  shower: [1.2, 1.2, true],
  dorm_squat: [1.1, 1.6, true], dorm_basin: [1.6, 0.65, true],
};

const T_EXT = 0.3;
const hash = (a: number, b: number, c = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 7, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};

/** A wing's frame: u along it, v across, origin at its rectangle's centre. */
export class Wing {
  readonly c: number;
  readonly s: number;
  constructor(readonly ox: number, readonly oy: number, readonly a: number, readonly r: Rect) {
    this.c = Math.cos(a);
    this.s = Math.sin(a);
  }
  u(x: number, y: number) {
    return (x - this.ox) * this.c + (y - this.oy) * this.s;
  }
  v(x: number, y: number) {
    return -(x - this.ox) * this.s + (y - this.oy) * this.c;
  }
  x(u: number, v: number) {
    return this.ox + u * this.c - v * this.s;
  }
  y(u: number, v: number) {
    return this.oy + u * this.s + v * this.c;
  }
  /** a local direction in world terms */
  dir(du: number, dv: number): [number, number] {
    return [du * this.c - dv * this.s, du * this.s + dv * this.c];
  }
  /** world bbox of a local rectangle, grown by g */
  bbox(r: Rect, g = 0): [number, number, number, number] {
    const xs = [this.x(r[0], r[1]), this.x(r[2], r[1]), this.x(r[2], r[3]), this.x(r[0], r[3])];
    const ys = [this.y(r[0], r[1]), this.y(r[2], r[1]), this.y(r[2], r[3]), this.y(r[0], r[3])];
    return [Math.min(...xs) - g, Math.min(...ys) - g, Math.max(...xs) + g, Math.max(...ys) + g];
  }
}

const inRect = (r: Rect, u: number, v: number, e = 1e-6) => u >= r[0] - e && u <= r[2] + e && v >= r[1] - e && v <= r[3] + e;
const OPEN_KIND = (k: RegionKind | undefined) => k === 'corr' || k === 'lobby' || k === 'hall';
const BUCKET = 4;

/** Where a point is on a stair flight. */
export interface StairSpot {
  st: InteriorStair;
  lane: 'up' | 'down';
  /** metres along the flight from the landing, and the flight's length */
  t: number;
  len: number;
}

/** One building's plan: classification, the 0.25 m grid (built on first use) and floors built on demand. */
export class InteriorBuilding {
  readonly res = 0.25;
  readonly wings: Wing[];
  readonly regionById = new Map<number, InteriorRegion>();
  readonly kindOf = new Map<number, RegionKind>();
  readonly roomById = new Map<number, InteriorRoom>();
  readonly hallById = new Map<number, InteriorHall>();
  readonly stairById = new Map<number, InteriorStair>();
  private readonly byWing: InteriorRegion[][];
  private readonly openings: { w: Wing; r: Rect }[];
  private readonly openBucket = new Map<number, number[]>();
  private readonly wingBucket = new Map<number, number[]>();
  /** outline edges [x0, y0, x1, y1] and those within T_EXT of each bucket */
  private readonly edges: number[][] = [];
  private readonly edgeBucket = new Map<number, number[]>();
  private readonly floorCache = new Map<number, InteriorFloor>();
  /** 0.25 m grid: kind and region id per cell (lazily built) */
  private grid: { kind: Uint8Array; reg: Int32Array; W: number; H: number } | null = null;
  /** floors with a plan of their own (plan.levels) */
  private readonly levels: { from: number; to: number; b: InteriorBuilding }[];

  /** `base`: the building a level belongs to */
  constructor(readonly id: string, readonly plan: InteriorPlan, readonly base: InteriorBuilding | null = null) {
    this.wings = plan.wings.map((w) => new Wing(w[0], w[1], w[2], [w[3], w[4], w[5], w[6]]));
    this.byWing = this.wings.map(() => []);
    for (const rg of plan.regions) {
      this.regionById.set(rg.id, rg);
      this.kindOf.set(rg.id, rg.k);
      this.byWing[rg.w]?.push(rg);
    }
    for (const h of plan.halls) {
      this.hallById.set(h.id, h);
      this.kindOf.set(h.id, 'hall');
    }
    for (const r of plan.rooms) this.roomById.set(r.id, r);
    for (const s of plan.stairs) this.stairById.set(s.id, s);
    const key = (i: number, j: number) => j * 4096 + i;
    this.wings.forEach((w, k) => {
      const [x0, y0, x1, y1] = w.bbox(w.r, 8);
      for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
        (this.wingBucket.get(key(i, j)) ?? this.wingBucket.set(key(i, j), []).get(key(i, j))!).push(k);
      }
    });
    this.openings = plan.open.map((o) => ({ w: this.wings[o[0]], r: [o[1], o[2], o[3], o[4]] as Rect }));
    this.openings.forEach((o, k) => {
      const [x0, y0, x1, y1] = o.w.bbox(o.r, 0.1);
      for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
        (this.openBucket.get(key(i, j)) ?? this.openBucket.set(key(i, j), []).get(key(i, j))!).push(k);
      }
    });
    for (const ring of plan.outline) {
      const p = ring.pts;
      for (let k = 0; k < p.length; k++) {
        const a = p[k], b = p[(k + 1) % p.length];
        const e = this.edges.push([a[0], a[1], b[0], b[1]]) - 1;
        const x0 = Math.min(a[0], b[0]) - T_EXT - 0.2, x1 = Math.max(a[0], b[0]) + T_EXT + 0.2;
        const y0 = Math.min(a[1], b[1]) - T_EXT - 0.2, y1 = Math.max(a[1], b[1]) + T_EXT + 0.2;
        for (let j = Math.floor(y0 / 2); j <= Math.floor(y1 / 2); j++) for (let i = Math.floor(x0 / 2); i <= Math.floor(x1 / 2); i++) {
          (this.edgeBucket.get(key(i, j)) ?? this.edgeBucket.set(key(i, j), []).get(key(i, j))!).push(e);
        }
      }
    }
    const { name, floors, x0: bx, y0: by, w: bw, h: bh } = plan;
    this.levels = (plan.levels ?? []).map(({ from, to, ...l }) => ({ from, to, b: new InteriorBuilding(id, { ...l, name, floors, x0: bx, y0: by, w: bw, h: bh }, this) }));
  }

  get floors(): number {
    return this.plan.floors;
  }

  /** The plan floor f is laid out by: its level's, or this one. */
  at(f: number): InteriorBuilding {
    for (const l of this.levels) if (f >= l.from && f <= l.to) return l.b;
    return this;
  }

  /** Does core st's up (down) flight on floor f lead to a floor that has the core too? */
  leads(st: InteriorStair, f: number, up: boolean): boolean {
    const g = up ? f + 1 : f - 1;
    return g >= 0 && g < this.plan.floors && (this.base ?? this).at(g).stairById.has(st.id);
  }

  floor(f: number): InteriorFloor {
    f = Math.max(0, Math.min(this.plan.floors - 1, f));
    const lv = this.at(f);
    if (lv !== this) return lv.floor(f);
    let fl = this.floorCache.get(f);
    if (!fl) {
      fl = new InteriorFloor(this, f);
      this.floorCache.set(f, fl);
    }
    return fl;
  }

  // ---------------------------------------------------------------------------------------------- exact geometry

  /** Inside the footprint (even-odd over all rings). */
  inside(x: number, y: number): boolean {
    let c = false;
    for (const [x0, y0, x1, y1] of this.edges) {
      if ((y0 <= y) !== (y1 <= y) && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)) c = !c;
    }
    return c;
  }

  /** Crossings of the outline with the horizontal line at y, sorted: inside spans are [x0, x1], [x2, x3] … */
  spans(y: number): number[] {
    const xs: number[] = [];
    for (const [x0, y0, x1, y1] of this.edges) if ((y0 <= y) !== (y1 <= y)) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
    return xs.sort((a, b) => a - b);
  }

  /** Distance to the outline (only exact within ~0.5 m; further away returns ≥ T_EXT). */
  edgeDist(x: number, y: number): number {
    const list = this.edgeBucket.get(Math.floor(y / 2) * 4096 + Math.floor(x / 2));
    let best = 9;
    if (!list) return best;
    for (const e of list) {
      const [x0, y0, x1, y1] = this.edges[e];
      const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)) : 0;
      const d = Math.hypot(x - x0 - t * dx, y - y0 - t * dy);
      if (d < best) best = d;
    }
    return best;
  }

  /** Index of the edge nearest to (x, y) and how far along it (m), for windows. */
  edgeAt(x: number, y: number): [number, number] {
    const list = this.edgeBucket.get(Math.floor(y / 2) * 4096 + Math.floor(x / 2)) ?? [];
    let best = 9, be = -1, bt = 0;
    for (const e of list) {
      const [x0, y0, x1, y1] = this.edges[e];
      const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)) : 0;
      const d = Math.hypot(x - x0 - t * dx, y - y0 - t * dy);
      if (d < best) { best = d; be = e; bt = t * Math.sqrt(L2); }
    }
    return [be, bt];
  }

  wingAt(x: number, y: number): number {
    const cand = this.wingBucket.get(Math.floor(y / BUCKET) * 4096 + Math.floor(x / BUCKET));
    let best = -1, bd = Infinity;
    const test = (k: number) => {
      const w = this.wings[k], u = w.u(x, y), v = w.v(x, y), r = w.r;
      const du = Math.max(r[0] - u, u - r[2], 0), dv = Math.max(r[1] - v, v - r[3], 0);
      const d = Math.hypot(du, dv);
      if (d < bd - 1e-9) { bd = d; best = k; }
    };
    if (cand) for (const k of cand) test(k);
    if (best < 0 || bd > 6) for (let k = 0; k < this.wings.length; k++) test(k);
    return best;
  }

  inHall(h: InteriorHall, x: number, y: number): boolean {
    if (h.shape.p) {
      const p = h.shape.p;
      let inside = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > y) !== (p[j][1] > y) && x < p[i][0] + (y - p[i][1]) * (p[j][0] - p[i][0]) / (p[j][1] - p[i][1])) inside = !inside;
      }
      return inside;
    }
    if (h.shape.c) {
      const [cx, cy, r] = h.shape.c;
      return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    }
    const [x0, y0, x1, y1] = h.shape.b!;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }

  /** Region id at a point inside the footprint (halls first, then the wing's rectangles, clamped). */
  regionAt(x: number, y: number): number {
    if (this.plan.regionsExact) {
      for (const rg of this.plan.regions) {
        const w = this.wings[rg.w];
        if (rg.k !== 'corr' && inRect(rg.r, w.u(x, y), w.v(x, y))) return rg.id;
      }
    }
    for (const h of this.plan.halls) if (this.inHall(h, x, y)) return h.id;
    if (this.plan.regionsExact) return this.plan.regions.find(r => r.k === 'corr')?.id ?? 0;
    const k = this.wingAt(x, y);
    if (k < 0) return 0;
    const w = this.wings[k], r = w.r;
    const u = Math.max(r[0], Math.min(r[2], w.u(x, y))), v = Math.max(r[1], Math.min(r[3], w.v(x, y)));
    for (const rg of this.byWing[k]) if (inRect(rg.r, u, v)) return rg.id;
    return 0;
  }

  /** In a doorway rectangle. */
  opened(x: number, y: number): boolean {
    const list = this.openBucket.get(Math.floor(y / BUCKET) * 4096 + Math.floor(x / BUCKET));
    if (!list) return false;
    for (const k of list) {
      const o = this.openings[k];
      if (inRect(o.r, o.w.u(x, y), o.w.v(x, y), 0)) return true;
    }
    return false;
  }

  exitAt(x: number, y: number): boolean {
    for (const d of this.plan.doors) {
      const hw = Math.max(0.8, Math.min(d.w, 6)) / 2;
      const dx = x - d.x, dy = y - d.y;
      const a = -dx * d.ny + dy * d.nx, b = dx * d.nx + dy * d.ny;
      if (Math.abs(a) <= hw && b >= -0.5 && b <= 0.5) return true;
    }
    return false;
  }

  /** Kind of a point of region `reg` before walls: open floor, a room, or a stair core's part. */
  baseKind(reg: number, x: number, y: number): number {
    const k = this.kindOf.get(reg);
    if (k === 'corr') return IC.CORR;
    if (k === 'lobby') return IC.LOBBY;
    if (k === 'hall') return IC.HALL;
    if (k === 'stairs') {
      const st = this.stairById.get(reg)!;
      const w = this.wings[st.w], u = w.u(x, y), v = w.v(x, y);
      if (st.lift && inRect(st.lift.r, u, v, 0)) return IC.LIFT;
      if (inRect(st.land, u, v, 0)) return IC.LANDING;
      if (inRect(st.up, u, v, 0)) return IC.UP;
      if (inRect(st.down, u, v, 0)) return IC.DOWN;
      return IC.SOLID;
    }
    return reg ? IC.ROOM : IC.OUT;
  }

  /** Does a wall stand between regions a and b? */
  wallBetween(a: number, b: number): boolean {
    return a !== b && a > 0 && b > 0 && !(OPEN_KIND(this.kindOf.get(a)) && OPEN_KIND(this.kindOf.get(b)));
  }

  // ---------------------------------------------------------------------------------------------- the 0.25 m grid

  private build() {
    const P = this.plan, Q = this.res;
    const W = Math.round(P.w / Q), H = Math.round(P.h / Q);
    const kind = new Uint8Array(W * H), reg = new Int32Array(W * H);
    const door = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
      const y = P.y0 + (j + 0.5) * Q;
      const sp = this.spans(y);
      for (let s = 0; s + 1 < sp.length; s += 2) {
        const i0 = Math.max(0, Math.ceil((sp[s] - P.x0) / Q - 0.5)), i1 = Math.min(W - 1, Math.floor((sp[s + 1] - P.x0) / Q - 0.5));
        for (let i = i0; i <= i1; i++) {
          const x = P.x0 + (i + 0.5) * Q, c = j * W + i;
          const r = this.regionAt(x, y);
          reg[c] = r;
          kind[c] = this.baseKind(r, x, y);
          if (this.opened(x, y)) door[c] = 1;
        }
      }
    }
    // walls between regions, on the higher id's side
    const wall = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = j * W + i, a = reg[c];
      if (!a) continue;
      if (i + 1 < W) { const b = reg[c + 1]; if (this.wallBetween(a, b)) wall[a > b ? c : c + 1] = 1; }
      if (j + 1 < H) { const b = reg[c + W]; if (this.wallBetween(a, b)) wall[a > b ? c : c + W] = 1; }
    }
    for (let c = 0; c < W * H; c++) {
      if (!reg[c]) continue;
      const k = kind[c];
      if (door[c]) { if (k !== IC.SOLID && k !== IC.LIFT) kind[c] = IC.DOOR; } else if (wall[c]) kind[c] = IC.WALL;
    }
    // the outer wall band, the exits through it
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = j * W + i;
      if (!reg[c]) continue;
      const x = P.x0 + (i + 0.5) * Q, y = P.y0 + (j + 0.5) * Q;
      if (this.edgeDist(x, y) < T_EXT) kind[c] = this.exitAt(x, y) ? IC.EXIT : IC.WINDOW;
      else if (this.exitAt(x, y)) kind[c] = IC.EXIT;
    }
    this.grid = { kind, reg, W, H };
  }

  private cell(x: number, y: number): number {
    const g = this.grid ?? (this.build(), this.grid!);
    const i = Math.floor((x - this.plan.x0) / this.res), j = Math.floor((y - this.plan.y0) / this.res);
    return i < 0 || j < 0 || i >= g.W || j >= g.H ? -1 : j * g.W + i;
  }

  /** The grid (for painting and collision). */
  get cells(): { kind: Uint8Array; reg: Int32Array; W: number; H: number } {
    if (!this.grid) this.build();
    return this.grid!;
  }

  /** Kind at (x, y) (0.25 m grid). */
  cellAt(x: number, y: number): number {
    const c = this.cell(x, y);
    return c < 0 ? IC.OUT : this.grid!.kind[c];
  }

  regionIdAt(x: number, y: number): number {
    const c = this.cell(x, y);
    return c < 0 ? 0 : this.grid!.reg[c];
  }

  /** The room / corridor / lobby / stairs named at (x, y). */
  roomAt(x: number, y: number): InteriorRoom | null {
    return this.roomById.get(this.regionIdAt(x, y)) ?? null;
  }

  hallAt(x: number, y: number): InteriorHall | null {
    return this.hallById.get(this.regionIdAt(x, y)) ?? null;
  }

  /** The exit whose inside point is within r metres. */
  doorNear(x: number, y: number, r: number): InteriorDoor | null {
    let best: InteriorDoor | null = null, bd = r;
    for (const d of this.plan.doors) {
      const dist = Math.hypot(d.ix - x, d.iy - y);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------- stairs and lifts

  /** Where (x, y) is on a flight, if it is. */
  stairAt(x: number, y: number): StairSpot | null {
    for (const st of this.plan.stairs) {
      const w = this.wings[st.w], u = w.u(x, y), v = w.v(x, y);
      for (const lane of ['up', 'down'] as const) {
        const r = st[lane];
        if (!inRect(r, u, v, 0.05)) continue;
        const [du, dv] = st.d;
        const len = du ? r[2] - r[0] : r[3] - r[1];
        const t = du > 0 ? u - r[0] : du < 0 ? r[2] - u : dv > 0 ? v - r[1] : r[3] - v;
        return { st, lane, t, len };
      }
    }
    return null;
  }

  /**
   * Where a climb arrives: going up, on the landing of the floor above beside the foot of its down flight (the
   * second half of the climb ends there); going down, beside the foot of the up flight below. Facing back out.
   */
  arrival(st: InteriorStair, up: boolean): { x: number; y: number; dx: number; dy: number } {
    const w = this.wings[st.w];
    const lane = up ? st.down : st.up, land = st.land;
    const [du, dv] = st.d;
    // across: the lane's middle; along: the landing's middle
    const u = du ? (land[0] + land[2]) / 2 : (lane[0] + lane[2]) / 2;
    const v = du ? (lane[1] + lane[3]) / 2 : (land[1] + land[3]) / 2;
    const [dx, dy] = w.dir(-du, -dv);
    return { x: w.x(u, v), y: w.y(u, v), dx, dy };
  }

  /** The top end of a flight (the middle of its far end), world metres. */
  laneEnd(st: InteriorStair, lane: 'up' | 'down'): { x: number; y: number } {
    const w = this.wings[st.w], r = st[lane], [du, dv] = st.d;
    const u = du > 0 ? r[2] - 0.4 : du < 0 ? r[0] + 0.4 : (r[0] + r[2]) / 2;
    const v = dv > 0 ? r[3] - 0.4 : dv < 0 ? r[1] + 0.4 : (r[1] + r[3]) / 2;
    return { x: w.x(u, v), y: w.y(u, v) };
  }

  /** The lift door (a step in front of the doors, on the landing) of a stair core with a lift. */
  liftDoor(st: InteriorStair): { x: number; y: number } | null {
    if (!st.lift) return null;
    const w = this.wings[st.w], r = st.lift.r, [du, dv] = st.d;
    if (st.lift.facing) {
      const [nx, ny] = st.lift.facing;
      const u = (r[0] + r[2]) / 2 + nx * ((r[2] - r[0]) / 2 + 0.7);
      const v = (r[1] + r[3]) / 2 + ny * ((r[3] - r[1]) / 2 + 0.7);
      return { x: w.x(u, v), y: w.y(u, v) };
    }
    const u = du > 0 ? r[0] - 0.7 : du < 0 ? r[2] + 0.7 : (r[0] + r[2]) / 2;
    const v = dv > 0 ? r[1] - 0.7 : dv < 0 ? r[3] + 0.7 : (r[1] + r[3]) / 2;
    return { x: w.x(u, v), y: w.y(u, v) };
  }

  /** The lift whose door (x, y) stands at. */
  liftNear(x: number, y: number, r: number): { st: InteriorStair; x: number; y: number } | null {
    for (const st of this.plan.stairs) {
      const d = this.liftDoor(st);
      if (d && Math.hypot(d.x - x, d.y - y) <= r) return { st, ...d };
    }
    return null;
  }

  /** Every lift door (for drawing their call buttons). */
  get lifts(): { st: InteriorStair; x: number; y: number }[] {
    return this.plan.stairs.filter((s) => s.lift).map((st) => ({ st, ...this.liftDoor(st)! }));
  }
}

/** A floor's walkability: what blocks here (exits only on the ground floor; flights only where they lead). */
export function blocks(kind: number, f: number, top: number): boolean {
  switch (kind) {
    case IC.CORR: case IC.LOBBY: case IC.ROOM: case IC.DOOR: case IC.HALL: case IC.LANDING:
      return false;
    case IC.EXIT:
      return f !== 0;
    case IC.UP:
      return f >= top;
    case IC.DOWN:
      return f <= 0;
    default:
      return true;
  }
}

/** One floor: walls from the plan plus its furniture, as a collision blocker. */
export class InteriorFloor {
  readonly items: Item[] = [];
  /** items by 4 m bucket, for collision */
  private readonly buckets = new Map<number, Item[]>();
  readonly top: number;
  /** stair cores (region ids) whose up / down flight leads nowhere from this floor */
  private readonly deadUp = new Set<number>();
  private readonly deadDown = new Set<number>();

  constructor(readonly b: InteriorBuilding, readonly f: number) {
    this.top = b.floors - 1;
    for (const st of b.plan.stairs) {
      if (!b.leads(st, f, true)) this.deadUp.add(st.id);
      if (!b.leads(st, f, false)) this.deadDown.add(st.id);
    }
    furnish(this);
    for (const it of this.items) {
      if (ITEM_SIZE[it.t]?.[3]) continue;
      const k0 = Math.floor((it.x - it.w / 2) / 4), k1 = Math.floor((it.x + it.w / 2) / 4);
      const l0 = Math.floor((it.y - it.d / 2) / 4), l1 = Math.floor((it.y + it.d / 2) / 4);
      for (let l = l0; l <= l1; l++) for (let k = k0; k <= k1; k++) {
        const key = l * 4096 + k;
        (this.buckets.get(key) ?? this.buckets.set(key, []).get(key)!).push(it);
      }
    }
  }

  cellAt(x: number, y: number): number {
    return this.b.cellAt(x, y);
  }

  /** Does stair core `id`'s up (down) flight lead anywhere from this floor? */
  leads(id: number, up: boolean): boolean {
    return !(up ? this.deadUp : this.deadDown).has(id);
  }

  /** What blocks on this floor: cell kind k of region reg. */
  private blocked(k: number, reg: number): boolean {
    if (k === IC.EXIT && this.b.plan.stairs.some(s => s.exterior)) return false;
    return k === IC.UP ? this.deadUp.has(reg) : k === IC.DOWN ? this.deadDown.has(reg) : blocks(k, this.f, this.top);
  }

  /** Walkable on this floor (no furniture check). */
  open(x: number, y: number): boolean {
    return !this.blocked(this.b.cellAt(x, y), this.b.regionIdAt(x, y));
  }

  /** Same contract as World.circleBlocked: walls (0.25 m cells) and furniture (exact rectangles). */
  circleBlocked(x: number, y: number, r: number): boolean {
    const { kind, reg, W, H } = this.b.cells;
    const res = this.b.res, x0 = this.b.plan.x0, y0 = this.b.plan.y0;
    const i0 = Math.floor((x - r - x0) / res), i1 = Math.floor((x + r - x0) / res);
    const j0 = Math.floor((y - r - y0) / res), j1 = Math.floor((y + r - y0) / res);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const bl = i < 0 || j < 0 || i >= W || j >= H ? true : this.blocked(kind[j * W + i], reg[j * W + i]);
      if (!bl) continue;
      const px = Math.max(x0 + i * res, Math.min(x, x0 + (i + 1) * res));
      const py = Math.max(y0 + j * res, Math.min(y, y0 + (j + 1) * res));
      if ((px - x) ** 2 + (py - y) ** 2 < r * r) return true;
    }
    const k0 = Math.floor((x - r) / 4), k1 = Math.floor((x + r) / 4), l0 = Math.floor((y - r) / 4), l1 = Math.floor((y + r) / 4);
    for (let l = l0; l <= l1; l++) for (let k = k0; k <= k1; k++) {
      for (const it of this.buckets.get(l * 4096 + k) ?? []) {
        const px = Math.max(it.x - it.w / 2, Math.min(x, it.x + it.w / 2));
        const py = Math.max(it.y - it.d / 2, Math.min(y, it.y + it.d / 2));
        if ((px - x) ** 2 + (py - y) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** The nearest spot (within maxM) where a circle of radius r fits. */
  nearestFree(x: number, y: number, r: number, maxM = 6): { x: number; y: number } | null {
    if (!this.circleBlocked(x, y, r)) return { x, y };
    for (let ring = 1; ring * 0.25 <= maxM; ring++) {
      let best: { x: number; y: number; d: number } | null = null;
      for (let i = -ring; i <= ring; i++) {
        for (const [dx, dy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
          const px = x + dx * 0.25, py = y + dy * 0.25;
          if (this.circleBlocked(px, py, r)) continue;
          const d = dx * dx + dy * dy;
          if (!best || d < best.d) best = { x: px, y: py, d };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }
    return null;
  }

  /** What a hall is on this floor. */
  hallName(h: InteriorHall): string {
    return h.names[Math.min(this.f, h.names.length - 1)] ?? '';
  }

  hallKind(h: InteriorHall): HallKind {
    return h.kinds?.[Math.min(this.f, h.kinds.length - 1)] ?? h.kind;
  }

  /** What a room is on this floor. */
  roomType(id: number): RoomType | null {
    const r = this.b.roomById.get(id);
    return r ? r.f[Math.min(this.f, r.f.length - 1)][0] : null;
  }
}

// ------------------------------------------------------------------------------------------------ furniture

/**
 * The frame a room is furnished in: p across the room, q from its "front" wall (the one whose outside faces north,
 * where the board / counter / shelves go — the only wall face the camera sees) into the room.
 */
export interface RoomFrame {
  w: Wing;
  r: Rect;
  /** the front edge: 'v0' | 'v1' | 'u0' | 'u1' */
  front: string;
  /** width across, depth from the front */
  W: number;
  D: number;
  /** world point of (p, q) */
  at(p: number, q: number): [number, number];
}

export function roomFrame(b: InteriorBuilding, rg: InteriorRegion): RoomFrame {
  const w = b.wings[rg.w], r = rg.r;
  // outward normals' world y: v0 → -c, v1 → c, u0 → -s, u1 → s (the most negative faces north)
  const cand: [string, number][] = [['v0', -w.c], ['v1', w.c], ['u0', -w.s], ['u1', w.s]];
  cand.sort((a, b) => a[1] - b[1]);
  const front = cand[0][0];
  const alongU = front[0] === 'v';
  const W = alongU ? r[2] - r[0] : r[3] - r[1], D = alongU ? r[3] - r[1] : r[2] - r[0];
  const at = (p: number, q: number): [number, number] => {
    let u: number, v: number;
    if (front === 'v0') { u = r[0] + p; v = r[1] + q; }
    else if (front === 'v1') { u = r[2] - p; v = r[3] - q; }
    else if (front === 'u0') { u = r[0] + q; v = r[3] - p; }
    else { u = r[2] - q; v = r[1] + p; }
    return [w.x(u, v), w.y(u, v)];
  };
  return { w, r, front, W, D, at };
}

/**
 * Lay out a floor's furniture room by room. Every piece must sit on the room's own floor, clear of the walls and well
 * clear of the doorways, and not touch another piece.
 */
function furnish(fl: InteriorFloor) {
  const authored = fl.b.plan.furnishings?.filter(p => fl.f >= p.from && fl.f <= p.to) ?? [];
  for (const group of authored) {
    for (const item of group.items) {
      const size = ITEM_SIZE[item.t];
      if (!size) throw new Error(`Unknown authored furniture ${item.t}`);
      fl.items.push({ ...item, w: size[0], d: size[1], tall: size[2], v: item.v ?? 0 });
    }
  }
  if (authored.some(p => p.rooms === undefined)) return;
  const replaced = new Set(authored.flatMap(p => p.rooms ?? []));
  const b = fl.b, P = b.plan;
  const { kind, reg, W, H } = b.cells;
  const res = b.res;
  const cellOf = (x: number, y: number) => {
    const i = Math.floor((x - P.x0) / res), j = Math.floor((y - P.y0) / res);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  // doorway cells, to keep their approach clear
  const doorPts: [number, number][] = [];
  // Reserve the whole entrance landing, including its exact spawn point. Sampling
  // only EXIT cells allowed benches/counters 1.6 m inside to cover an arrival.
  for (const d of P.doors) {
    doorPts.push([d.ix, d.iy]);
    for (let back = 0.5; back <= 3; back += 0.5) doorPts.push([d.x - d.nx * back, d.y - d.ny * back]);
  }
  for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) {
    const k = kind[j * W + i];
    if (k === IC.DOOR || k === IC.EXIT) doorPts.push([P.x0 + (i + 0.5) * res, P.y0 + (j + 0.5) * res]);
  }
  const doorBuckets = new Map<number, [number, number][]>();
  for (const p of doorPts) {
    const key = Math.floor(p[1] / 4) * 4096 + Math.floor(p[0] / 4);
    (doorBuckets.get(key) ?? doorBuckets.set(key, []).get(key)!).push(p);
  }
  const nearDoor = (x: number, y: number, w: number, d: number, clear: number) => {
    for (let l = Math.floor((y - d / 2 - clear) / 4); l <= Math.floor((y + d / 2 + clear) / 4); l++) {
      for (let k = Math.floor((x - w / 2 - clear) / 4); k <= Math.floor((x + w / 2 + clear) / 4); k++) {
        for (const [dx, dy] of doorBuckets.get(l * 4096 + k) ?? []) if (Math.abs(dx - x) < w / 2 + clear && Math.abs(dy - y) < d / 2 + clear) return true;
      }
    }
    return false;
  };
  const placed = fl.items;
  const placedB = new Map<number, Item[]>();
  for (const it of placed) {
    const key = Math.floor(it.y / 4) * 4096 + Math.floor(it.x / 4);
    (placedB.get(key) ?? placedB.set(key, []).get(key)!).push(it);
  }
  type Ok = (x: number, y: number) => boolean;
  const fits = (x: number, y: number, w: number, d: number, ok: Ok, gap = 0.15, clear = 1.2) => {
    // every 0.25 m sample of the footprint (grown by 0.2 m for the walls) on this room's floor
    for (let yy = y - d / 2 - 0.2; yy <= y + d / 2 + 0.2 + 1e-6; yy += 0.25) {
      for (let xx = x - w / 2 - 0.2; xx <= x + w / 2 + 0.2 + 1e-6; xx += 0.25) if (!ok(xx, yy)) return false;
    }
    if (nearDoor(x, y, w, d, clear)) return false;
    for (let l = Math.floor((y - d / 2 - 2) / 4); l <= Math.floor((y + d / 2 + 2) / 4); l++) {
      for (let k = Math.floor((x - w / 2 - 2) / 4); k <= Math.floor((x + w / 2 + 2) / 4); k++) {
        for (const it of placedB.get(l * 4096 + k) ?? []) {
          if (Math.abs(it.x - x) < (it.w + w) / 2 + gap && Math.abs(it.y - y) < (it.d + d) / 2 + gap) return false;
        }
      }
    }
    return true;
  };
  const put = (t: string, x: number, y: number, v: number, ok: Ok, gap?: number, clear?: number) => {
    if (b.id === 'gyhlw' && t === 'pc') t = 'pc_e';
    const [w, d, tall] = ITEM_SIZE[t];
    x = Math.round(x * 16) / 16;
    y = Math.round(y * 16) / 16;
    if (!fits(x, y, w, d, ok, gap, clear)) return false;
    // Check the west-side chair against walls, doors and furniture already placed.
    if (t === 'pc_e' && !fits(x - w / 2 - .45, y, .5, .6, ok, .15, .65)) return false;
    const it: Item = { t, x, y, w, d, v, ...(tall ? { tall: true } : {}) };
    placed.push(it);
    const key = Math.floor(y / 4) * 4096 + Math.floor(x / 4);
    (placedB.get(key) ?? placedB.set(key, []).get(key)!).push(it);
    return true;
  };
  const okIn = (id: number, kinds: number[]): Ok => (x, y) => {
    const c = cellOf(x, y);
    return c >= 0 && reg[c] === id && kinds.includes(kind[c]);
  };

  for (const rg of P.regions) {
    if (replaced.has(rg.id)) continue;
    const name = b.roomById.get(rg.id);
    const type = (name ? name.f[Math.min(fl.f, name.f.length - 1)][0] : rg.k === 'corr' ? 'corridor' : 'storage') as RoomType;
    const seed = rg.id * 31 + fl.f;
    if (rg.k === 'stairs') continue;
    const F = roomFrame(b, rg);
    const ok = okIn(rg.id, rg.k === 'corr' ? [IC.CORR] : rg.k === 'lobby' ? [IC.LOBBY] : [IC.ROOM]);
    const at = F.at;
    // Sprites keep axis-aligned collision boxes even in a diagonal CAD room.
    // Reserve their projected depth at the wall so stoves/racks are not rejected.
    const wallDepth = (t: string) => {
      const [w, d] = ITEM_SIZE[t];
      if (!P.regionsExact) return d / 2;
      const a = at(0, 0), b = at(0, 1);
      return (Math.abs(b[0] - a[0]) * w + Math.abs(b[1] - a[1]) * d) / 2 + 0.5;
    };
    /** a row across the room at depth q, pitch dp, centred */
    const row = (t: string, q: number, dp: number, vseed: number, margin = 0.7) => {
      const [w] = ITEM_SIZE[t];
      const n = Math.max(1, Math.floor((F.W - 2 * margin - w) / dp) + 1);
      const p0 = F.W / 2 - ((n - 1) * dp) / 2;
      let c = 0;
      for (let k = 0; k < n; k++) {
        const [x, y] = at(p0 + k * dp, q);
        if (put(t, x, y, Math.floor(hash(vseed, k, q * 10) * 8), ok)) c++;
      }
      return c;
    };
    /** rows from q0 to the back, pitch (dp, dq) */
    const rows = (t: string, q0: number, dp: number, dq: number, back = 0.8, margin = 0.7) => {
      const [, d] = ITEM_SIZE[t];
      for (let q = q0; q <= F.D - back - d / 2; q += dq) row(t, q, dp, seed + Math.round(q * 10), margin);
    };
    /** pieces against a side wall (p = 0 or W) */
    const sideWall = (t: string, left: boolean, q0: number, q1: number, step: number) => {
      const [w, d] = ITEM_SIZE[t];
      for (let q = q0; q <= q1; q += step) {
        const [x, y] = at(left ? 0.25 + d / 2 : F.W - 0.25 - d / 2, q);
        put(t, x, y, Math.floor(hash(seed, q * 10) * 8), ok, 0.05);
      }
      void w;
    };
    const front = (t: string, step: number, q = 0.3, margin = 0.6) => {
      const [w] = ITEM_SIZE[t];
      for (let p = margin + w / 2; p <= F.W - margin - w / 2 + 1e-6; p += step) {
        const [x, y] = at(p, q + wallDepth(t));
        put(t, x, y, Math.floor(hash(seed, p * 10) * 8), ok, 0.05);
      }
    };
    const back = (t: string, step: number, margin = 0.6) => {
      const [w] = ITEM_SIZE[t];
      for (let p = margin + w / 2; p <= F.W - margin - w / 2 + 1e-6; p += step) {
        const [x, y] = at(p, F.D - 0.3 - wallDepth(t));
        put(t, x, y, Math.floor(hash(seed + 5, p * 10) * 8), ok, 0.05);
      }
    };
    switch (type) {
      case 'classroom': {
        const [lx, ly] = at(F.W / 2, 1.3);
        put('lectern', lx, ly, 0, ok, 0.15, 0.8);
        rows('desk2', 2.6, 1.85, 1.35);
        back('noticeboard', 3.5, 1.2);
        sideWall('radiator', F.W > F.D, 2.5, F.D - 1.5, 3.2);
        const [bx, by] = at(F.W - 0.5, F.D - 0.5);
        put('bin', bx, by, 0, ok, 0.05, 0.6);
        break;
      }
      case 'lecture': {
        const [lx, ly] = at(F.W / 2, 1.4);
        put('lectern', lx, ly, 1, ok, 0.15, 0.8);
        rows('seats', 3.0, 3.4, 1.2);
        break;
      }
      case 'computer':
        front('whiteboard', 9, 0.25, 1.5);
        rows('pc', 1.6, b.id === 'gyhlw' ? 1.9 : 1.55, b.id === 'gyhlw' ? 2.15 : 1.6);
        break;
      case 'electronics':
        front('cabinet', 1.1);
        rows('workbench', 2.2, 2.3, 2.0, 0.9);
        break;
      case 'machining':
        front('rack', 2.1);
        rows('lathe', 2.6, 3.3, 2.6, 1.0, 1.0);
        break;
      case 'office': {
        front('cabinet', 1.0, 0.3, 0.5);
        if (F.W * F.D > 45) rows('cubicle', 1.9, 1.9, 1.75, 0.9, 0.8);
        else rows('office_desk', 1.6, 2.3, 2.1, 1.0, 0.9);
        const [px, py] = at(F.W - 0.55, F.D - 0.55);
        put('plant', px, py, seed, ok, 0.05, 0.6) || put('plant', ...at(0.55, F.D - 0.55), seed, ok, 0.05, 0.6);
        const [dx, dy] = at(0.5, F.D - 0.5);
        put('printer', dx, dy, 0, ok, 0.05, 0.6);
        break;
      }
      case 'meeting': {
        front('whiteboard', 6, 0.25, F.W / 2 - 0.8);
        const [mx, my] = at(F.W / 2, F.D / 2 + 0.3);
        if (!put('meeting', mx, my, 0, ok)) rows('table4', 1.8, 2.6, 2.4);
        put('plant', ...at(0.55, 0.6), 1, ok, 0.05, 0.6);
        put('dispenser', ...at(F.W - 0.5, 0.55), 0, ok, 0.05, 0.6);
        break;
      }
      case 'reading':
        front('shelf', 2.15);
        rows('read_desk', 1.9, 2.5, 2.3, 0.9, 0.9);
        break;
      case 'stacks':
        rows('shelf', 0.6, 2.4, 1.6, 0.6, 0.6);
        break;
      case 'exhibit':
        front('panel', 2.3);
        rows('vitrine', 1.9, 2.8, 2.5, 1.0, 1.2);
        break;
      case 'kitchen':
        front('stove', 1.8, b.id === 'canteen1' && !P.regionsExact ? 0.8 : 0.3);
        if (P.regionsExact) back('rack', 2.2);
        rows('sink', 2.0, 2.3, 2.0, 1.0, 1.0);
        if (b.id === 'canteen2' && name?.f[fl.f]?.[1].includes('洗消')) {
          for (const q of [F.D / 2, F.D - 1.5]) for (const p of [F.W / 2, F.W / 2 - 1, F.W / 2 + 1]) put('sink', ...at(p, q), 0, ok, 0.2, 0.7);
        }
        if (!P.regionsExact) back('rack', 2.2);
        break;
      case 'toilet': {
        if (/^dorm_(?:[1-6]|[89]|1[0-2])$/.test(b.id) && name?.f[Math.min(fl.f, name.f.length - 1)][1] === '卫生间') {
          // Numbered dorms have shared WCs. Use the actual room cells (some end rooms have recessed corners),
          // keep the corridor door clear, and face the cubicles toward that door. No male/female fixtures.
          const [x0, y0, x1, y1] = F.w.bbox(rg.r);
          const doorway = P.open.find(o => o[0] === rg.w && (o[1] + o[3]) / 2 > rg.r[0] && (o[1] + o[3]) / 2 < rg.r[2]
            && (o[2] < rg.r[1] && o[4] > rg.r[1] || o[2] < rg.r[3] && o[4] > rg.r[3]));
          const doorNorth = !!doorway && Math.abs((doorway[2] + doorway[4]) / 2 - rg.r[1]) < Math.abs((doorway[2] + doorway[4]) / 2 - rg.r[3]);
          const variant = doorNorth ? 1 : 0;
          const candidates: { x: number; y: number }[][] = [];
          for (let inset = 0; inset <= 2; inset += .25) {
            const y = doorNorth ? y1 - 1.35 - inset : y0 + 2.15 + inset;
            const row: { x: number; y: number }[] = [];
            for (let x = x0 + 1.1; x <= x1 - 1.1 + 1e-6; x += 1.25) {
              // Reserve the northward height projection too, so the top rail stays out of the corridor.
              if (fits(x, y, 1.1, 1.6, ok, .08, .9) && ok(x - .55, y - 2) && ok(x + .55, y - 2)) row.push({ x, y });
            }
            candidates.push(row);
          }
          const row = candidates.sort((a, z) => z.length - a.length)[0];
          for (const point of row) put('dorm_squat', point.x, point.y, variant, ok, .08, .9);
          // Double basins on the entrance side, flanking its clear approach. A compact WC needs one pair.
          const wanted = x1 - x0 >= 7 ? 2 : 1;
          const basinRows = [1.5, 2, 2.5, 3].map(inset => {
            const y = doorNorth ? y0 + inset : y1 - inset;
            return [x0 + 1.25, x1 - 1.25].filter(x => fits(x, y, 1.6, .65, ok, .35, .55)
              && ok(x - .8, y - 1.4) && ok(x + .8, y - 1.4)).map(x => ({ x, y }));
          });
          // Keep sinks side by side: a second row would obstruct the front of the first washstand.
          for (const point of basinRows.sort((a, z) => z.length - a.length)[0].slice(0, wanted)) {
            put('dorm_basin', point.x, point.y, variant, ok, .35, .55);
          }
          break;
        }
        if (!b.id.startsWith('dorm_')) {
          const currentName=name?.f[Math.min(fl.f,name.f.length-1)][1]??'';
          placed.push(...furnishWashroom(fl,rg,washroomKind(b.id,rg.id,currentName)));
        }

        break;
      }
      case 'storage':
        front('rack', 2.0, 0.3, 0.4);
        if (F.D > 3.5) back('rack', 2.0, 0.4);
        break;
      case 'lobby': {
        const [cx, cy] = at(F.W / 2, F.D / 2);
        if (fl.f === 0) {
          put('service_desk', ...at(F.W / 2, Math.min(1.6, F.D / 3)), 0, ok, 0.2, 1.4);
          put('mat', cx, cy, 0, ok, 0, 0);
        } else {
          put('sofa_l', ...at(F.W / 2, 1.0), seed, ok, 0.2, 1.0);
          put('coffee_table', ...at(F.W / 2, 2.2), 0, ok, 0.2, 1.0);
        }
        put('plant', ...at(0.5, 0.5), 0, ok, 0.05, 0.6);
        put('plant', ...at(F.W - 0.5, 0.5), 1, ok, 0.05, 0.6);
        put('noticeboard', ...at(F.W / 2, 0.15), 1, ok, 0.05, 0.6);
        break;
      }
      case 'corridor': {
        // along the long walls: water dispensers, bins, a fire hose cabinet, benches, notice boards, now and then
        const w = F.w, r = F.r;
        const L = r[2] - r[0], Dv = r[3] - r[1];
        const longU = L >= Dv;
        const len = longU ? L : Dv;
        const KINDS = ['dispenser', 'bin', 'firebox', 'bench', 'noticeboard', 'bin', 'bench', 'plant'];
        for (const side of [0, 1]) {
          for (let s = 4 + side * 5, k = side; s < len - 3; s += 9 + Math.floor(hash(seed, s) * 6), k++) {
            const t = KINDS[(k + rg.id) % KINDS.length];
            const [iw, id] = ITEM_SIZE[t];
            const across = (longU ? Dv : L) / 2 - 0.25 - id / 2;
            const along = (longU ? r[0] : r[1]) + s;
            const off = side ? across : -across;
            const u = longU ? along : (r[0] + r[2]) / 2 + off;
            const v = longU ? (r[1] + r[3]) / 2 + off : along;
            put(t, w.x(u, v), w.y(u, v), Math.floor(hash(seed, s, side) * 8), ok, 0.1, 1.0);
            void iw;
          }
        }
        break;
      }
    }
  }
  // halls: the canteen's tables and serving line, the library rotunda's desk and reading tables, a café
  for (const hl of P.halls) {
    if (replaced.has(hl.id)) continue;
    const ok = okIn(hl.id, [IC.HALL]);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) {
      if (reg[j * W + i] !== hl.id) continue;
      const x = P.x0 + (i + 0.5) * res, y = P.y0 + (j + 0.5) * res;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x0 > x1) continue;
    const seed = hl.id * 131 + fl.f;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const grid = (t: string, gx0: number, gy0: number, gx1: number, gy1: number, px: number, py: number, inset: number) => {
      const [w, d] = ITEM_SIZE[t];
      const cols = Math.max(1, Math.floor((gx1 - gx0 - 2 * inset - w) / px) + 1);
      const rws = Math.max(1, Math.floor((gy1 - gy0 - 2 * inset - d) / py) + 1);
      const sx = (gx0 + gx1) / 2 - ((cols - 1) * px) / 2, sy = (gy0 + gy1) / 2 - ((rws - 1) * py) / 2;
      for (let r = 0; r < rws; r++) for (let c = 0; c < cols; c++) put(t, sx + c * px, sy + r * py, Math.floor(hash(seed, r, c) * 8), ok);
    };
    const hallKind = fl.hallKind(hl);
    if (hallKind === 'dining') {
      // serving windows along the kitchen (north) side, a walkway, then tables in rows; condiments and tray racks
      let lines = 0;
      if (hl.counters) hl.counters.forEach(([x, y], k) => { if (put('tray_line', x, y, k, ok, 0.6)) lines++; });
      else for (let x = x0 + 3, k = 0; x <= x1 - 3; x += 6.5, k++) if (put('tray_line', x, y0 + 1.3, k, ok, 0.6)) lines++;
      put('condiments', cx - 6, y0 + 3.2, 0, ok, 0.4) ;
      put('tray_rack', cx + 6, y0 + 3.2, 0, ok, 0.4);
      grid('table4', x0, y0 + (lines ? 4.2 : 0), x1, y1, 2.7, 2.5, 1.2);
    } else if (hallKind === 'service') {
      for (const [x, y] of hl.counters ?? [[cx, y0 + 2]]) put('service_desk', x, y, 0, ok, 0.3);
      grid('seats', cx - 10, cy - 5, cx + 10, cy + 5, 4.5, 3.8, 1.5);
      grid('pc', cx - 12, cy + 8, cx - 3, cy + 13, 2.6, 2.8, 1);
      put('printer', cx - 1, cy + 10, 0, ok);
      put('noticeboard', cx - 8, cy - 8, 0, ok);
      put('dispenser', cx + 10, cy + 6, 0, ok);
    } else if (hallKind === 'cafe') {
      const tries: [number, number][] = [[cx, y0 + 1.2], [cx, y1 - 1.2], [cx - 3, y0 + 1.2], [cx + 3, y0 + 1.2], [cx - 3, y1 - 1.2], [cx + 3, y1 - 1.2]];
      const top = tries.find(([x, y]) => put('bar', x, y, fl.f, ok));
      grid('round', x0, y0 + (top && top[1] < cy ? 2.6 : 0), x1, y1 - (top && top[1] > cy ? 2.6 : 0), 2.2, 2.2, 0.9);
    } else {
      if (fl.f === 0) put('service_desk', cx, cy - 2, 0, ok);
      const rr = Math.min(x1 - x0, y1 - y0) / 2 - 2.6;
      for (let a = 0; a < 8; a++) put(fl.f === 0 ? 'plant' : 'read_desk', cx + Math.cos((a * Math.PI) / 4) * rr, cy + Math.sin((a * Math.PI) / 4) * rr, a, ok);
      if (fl.f > 0) grid('sofa', cx - 4, cy - 3, cx + 4, cy + 3, 4.2, 3.2, 0.5);
    }
  }
}

/** All enterable buildings. */
export class Interiors {
  readonly buildings = new Map<string, InteriorBuilding>();

  constructor(data: InteriorsData) {
    for (const [id, plan] of Object.entries(data.buildings)) this.buildings.set(id, new InteriorBuilding(id, plan));
  }

  get(id: string | null | undefined): InteriorBuilding | null {
    return id ? this.buildings.get(id) ?? null : null;
  }

  floor(id: string, f: number): InteriorFloor | null {
    return this.get(id)?.floor(f) ?? null;
  }
}

/** Where a player is: outdoors (null) or on floor f of building b. Encoded "b:f" on the server. */
/**
 * 第九批 #20: a walking route on one floor (grid search over what is open, 0.4 m cells). Goals are tried together: the
 * route ends at the nearest. Null when none can be reached.
 */
export function floorRoute(fl: Pick<InteriorFloor, 'nearestFree' | 'circleBlocked'>, from: { x: number; y: number }, goals: { x: number; y: number }[], reach = 0): [number, number][] | null {
  const C = 0.4, MAX = 120000;
  const start = fl.nearestFree(from.x, from.y, 0.3, 3) ?? from;
  const key = (i: number, j: number) => i * 100003 + j;
  const cell = (x: number, y: number): [number, number] => [Math.round(x / C), Math.round(y / C)];
  // arriving within a cell or two counts: the exact cell of a spot beside furniture may be too tight to stand on
  const want: { x: number; y: number }[] = [];
  for (const g of goals) {
    // reach > 0: standing that close to the goal itself is arriving (a shelf among shelves)
    const a = reach ? g : fl.nearestFree(g.x, g.y, 0.3, 3);
    if (a) want.push(a);
  }
  if (!want.length) return null;
  const [si, sj] = cell(start.x, start.y);
  const prev = new Map<number, [number, number] | null>([[key(si, sj), null]]);
  const q: [number, number][] = [[si, sj]];
  for (let h = 0; h < q.length && h < MAX; h++) {
    const [i, j] = q[h];
    if (want.some((g) => (reach ? Math.hypot(g.x - i * C, g.y - j * C) <= reach : Math.abs(g.x - i * C) < 0.65 && Math.abs(g.y - j * C) < 0.65))) {
      const out: [number, number][] = [];
      for (let c: [number, number] | null = [i, j]; c; c = prev.get(key(c[0], c[1])) ?? null) out.push([c[0] * C, c[1] * C]);
      out.reverse();
      out[0] = [start.x, start.y];
      return out;
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj, nk = key(ni, nj);
      if (prev.has(nk) || fl.circleBlocked(ni * C, nj * C, 0.3)) continue;
      prev.set(nk, [i, j]);
      q.push([ni, nj]);
    }
  }
  return null;
}

/**
 * 七不思议: what a player collides with during a run: the floor, plus the rooms the story has sealed (a sealed room has
 * no way in, and is painted out: a hidden room) and any solid props. Same class on client and server.
 */
export class WonderBlocker {
  constructor(
    private readonly base: { circleBlocked(x: number, y: number, r: number): boolean; nearestFree?: (x: number, y: number, r: number, m?: number) => { x: number; y: number } | null },
    private readonly ib: InteriorBuilding,
    private readonly seals: Set<number>,
    private readonly solids: [number, number, number, number][] = [],
  ) {}

  circleBlocked(x: number, y: number, r: number): boolean {
    if (this.base.circleBlocked(x, y, r)) return true;
    for (const [a, b, c, d] of this.solids) if (x + r > a && x - r < c && y + r > b && y - r < d) return true;
    if (this.seals.size) {
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.seals.has(this.ib.regionIdAt(x + dx, y + dy))) return true;
    }
    return false;
  }

  nearestFree(x: number, y: number, r: number, maxM = 6): { x: number; y: number } | null {
    for (let d = 0; d <= maxM; d += 0.4) {
      for (let a = 0; a < 12; a++) {
        const px = x + Math.cos((a / 12) * 6.283) * d, py = y + Math.sin((a / 12) * 6.283) * d;
        if (!this.circleBlocked(px, py, r)) return { x: px, y: py };
        if (d === 0) break;
      }
    }
    return null;
  }
}

export interface Level {
  b: string;
  f: number;
}
export const levelKey = (l: Level | null) => (l ? `${l.b}:${l.f}` : '');
