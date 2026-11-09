import classesJson from '../classes.json';

/** One ground class of the campus grid; ids are the byte values in campus.bin. */
export interface GroundClass {
  id: number;
  key: string;
  name: string;
  color: string;
  blocked: boolean;
}

export const CLASSES: GroundClass[] = classesJson.classes;
export const CLASS_BY_KEY: Record<string, GroundClass> = Object.fromEntries(CLASSES.map((c) => [c.key, c]));

export interface CampusLabel {
  id: string;
  name: string;
  /** buildings.yaml category: teach / dorm / dining / landscape / gate / bridge … */
  category: string;
  /** buildings.yaml section, singular: gate / building / landmark / bridge / utility */
  kind: string;
  /** metres from the world's NW corner, x east, y south */
  x: number;
  y: number;
  snapped: boolean;
  aliases?: string[];
  /** facilities inside (buildings.yaml `contains`) */
  contains?: string[];
  /** departments / schools housed here */
  occupants?: string[];
}

export interface CampusSpawn {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** Footprint ring in metres; holes are courtyards. */
export interface BuildingRing {
  hole: boolean;
  pts: [number, number][];
}

/**
 * Roof shape. flat: parapet + rooftop plant; hip: four slopes rising to a ridge (metal seams);
 * shed_e / shed_w: one slope falling towards the east / west (stands); garden: flat roof planted green.
 */
export type RoofKind = 'flat' | 'hip' | 'shed_e' | 'shed_w' | 'garden';

/** Zone of a footprint drawn at a different height (glass rotunda, tower slab, low hall). */
export interface BuildingPart {
  circle?: [number, number, number];
  rect?: [number, number, number, number];
  floors: number;
  style?: string | null;
  roof?: RoofKind;
}

/** A free-standing roof slab over a building and the walkway around it (行政楼's big white canopy). */
export interface BuildingCanopy {
  rings: BuildingRing[];
  /** underside height, metres */
  h: number;
  /** column positions (ground, metres) under the rim */
  cols: [number, number][];
  /** the building's own roof running out over the columns (教学楼): drawn as roof, `h` = the wall top */
  roof?: boolean;
  /** granite columns (教学楼) instead of white ones */
  granite?: boolean;
}

export interface CampusBuilding {
  id: string;
  names: string[];
  /** buildings.yaml category, or 'outer' for off-campus context */
  cat: string;
  /** facade painter, see apps/client/src/art/buildings.ts */
  style: string;
  floors: number;
  floorH: number;
  rings: BuildingRing[];
  parts: BuildingPart[];
  roof?: RoofKind;
  /** roof rise per metre of run for hip / shed roofs */
  pitch?: number;
  canopy?: BuildingCanopy;
  /** footprint centroid, metres */
  c: [number, number];
  /** entrances (pipeline door finder); main door first per named building */
  doors?: CampusDoor[];
}

/** A building entrance: point on the outer wall (m), outward unit normal, width (m), names for the plaque/prompt. */
export interface CampusDoor {
  x: number;
  y: number;
  nx: number;
  ny: number;
  w: number;
  /** 南门 / 北侧门 … */
  name: string;
  /** label id + name of the building this door belongs to (one footprint can hold several) */
  label: string;
  text: string;
  main?: boolean;
  /** structure type that draws this entrance specially (e.g. lib_south) */
  grand?: string;
}

/** Carriageway centre line (from the road skeleton); ends[i] = 1 when that end is a junction. */
export interface CampusRoad {
  pts: [number, number][];
  w: number;
  campus: boolean;
  /** per end: metres of lane markings to leave out before a junction (0 = a dead end) */
  ends: [number, number];
}

/** Zebra crossing: centre, road direction (radians), road width. */
export interface CampusCrossing {
  x: number;
  y: number;
  a: number;
  w: number;
}

export interface CampusMeta {
  version: number;
  generated: string;
  grid: { width: number; height: number; cell: number; encoding: 'zlib-uint8' };
  projection: { type: 'equirect'; bbox: [number, number, number, number]; mPerDegLon: number; mPerDegLat: number };
  attribution: string;
  labels: CampusLabel[];
  spawns: CampusSpawn[];
  buildings: CampusBuilding[];
  roads: CampusRoad[];
  crossings: CampusCrossing[];
  pitches: { sport: string; poly: [number, number][] }[];
  tracks: [number, number][][];
  parking: [number, number][][];
  /** running-track lane lines (closed rings), metres */
  trackLines: [number, number][][];
  props: CampusProp[];
  structures?: CampusStructure[];
  /** lawn decor painted into the grass (第七批 #7): rock | stones | clover | drift, v = variant */
  decor?: { t: string; x: number; y: number; v: number }[];
  /** painted parking stalls: 4 corners (m) and the index of the edge left open (aisle side), −1 = a closed box */
  stalls?: { poly: [number, number][]; open: number }[];
  /** brick bands on the granite plazas: outlines (closed rings) and grid runs [x0, y0, x1, y1], metres */
  paving?: { frames: [number, number][][]; lines: [number, number, number, number][] };
}

/**
 * Hand-placed or derived landmark objects painted by apps/client/src/art/structures.ts:
 * name_wall, guard_booth, round_booth, gate_slider, barrier, statue, stone, plinth_stone, flagpoles, hoop, goal,
 * net_posts, signpost, globe … x/y = ground anchor (south edge centre), metres; a = facing/axis angle (radians).
 */
export interface CampusStructure {
  t: string;
  x: number;
  y: number;
  w?: number;
  d?: number;
  h?: number;
  a?: number;
  text?: string;
  v?: number;
  /** look variant (e.g. plaque k = 'teach': the maroon door head of the teaching buildings) */
  k?: string;
}

/**
 * Street furniture placed by the pipeline. t: lamp | bin | bench | bike | hydrant | signpost | car.
 * lamp.s = which side its arm reaches (−1/1, 0 = road runs east–west); bench/car.o = 'h' | 'v'; bike/car/signpost.v = variant.
 */
export interface CampusProp {
  t: string;
  x: number;
  y: number;
  s?: number;
  o?: 'h' | 'v';
  v?: number;
}

/** Collision footprint (metres, centred on the prop) for each prop type. */
export const PROP_SOLID: Record<string, { w: number; h: number }> = {
  lamp: { w: 0.4, h: 0.4 },
  bin: { w: 0.6, h: 0.5 },
  bench: { w: 1.8, h: 0.6 },
  bike: { w: 0.5, h: 1.6 },
  hydrant: { w: 0.4, h: 0.4 },
  signpost: { w: 0.3, h: 0.3 },
  /** horizontal (o: 'h'); swapped for cars pointing north–south */
  car: { w: 4.2, h: 1.7 },
};

/** The campus ground grid plus lookups. All public coordinates are metres (x east, y south from the NW corner). */
export class World {
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  readonly widthM: number;
  readonly heightM: number;
  private readonly blocked: Uint8Array;

  constructor(
    readonly meta: CampusMeta,
    readonly grid: Uint8Array,
  ) {
    this.cols = meta.grid.width;
    this.rows = meta.grid.height;
    this.cell = meta.grid.cell;
    this.widthM = this.cols * this.cell;
    this.heightM = this.rows * this.cell;
    if (grid.length !== this.cols * this.rows) {
      throw new Error(`campus grid size ${grid.length} != ${this.cols}x${this.rows}`);
    }
    this.blocked = new Uint8Array(grid.length);
    this.rebuildBlocked();
  }

  /** Reset collision to what the ground grid alone says (callers then re-apply props / plants). */
  rebuildBlocked() {
    const blockedById = new Uint8Array(256).fill(1);
    for (const c of CLASSES) blockedById[c.id] = c.blocked ? 1 : 0;
    for (let i = 0; i < this.grid.length; i++) this.blocked[i] = blockedById[this.grid[i]];
  }

  /** Mark the cells under an axis-aligned rectangle (metres) as blocked — props, later furniture. */
  blockRect(x0: number, y0: number, x1: number, y1: number) {
    const c = this.cell;
    for (let cy = Math.floor(y0 / c); cy <= Math.floor((y1 - 1e-6) / c); cy++)
      for (let cx = Math.floor(x0 / c); cx <= Math.floor((x1 - 1e-6) / c); cx++)
        if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) this.blocked[cy * this.cols + cx] = 1;
  }

  /** The collision grid as it is now (cell order), e.g. with only the things that never move blocked. */
  blockedCopy(): Uint8Array {
    return this.blocked.slice();
  }

  classAt(x: number, y: number): number {
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return 0;
    return this.grid[cy * this.cols + cx];
  }

  cellBlocked(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return true;
    return this.blocked[cy * this.cols + cx] === 1;
  }

  isBlockedAt(x: number, y: number): boolean {
    return this.cellBlocked(Math.floor(x / this.cell), Math.floor(y / this.cell));
  }

  /** True if a circle of radius r (metres) at (x, y) overlaps any blocked cell. */
  circleBlocked(x: number, y: number, r: number): boolean {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c);
    const y1 = Math.floor((y + r) / c);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.cellBlocked(cx, cy)) continue;
        // closest point of the cell to the circle centre
        const px = Math.max(cx * c, Math.min(x, (cx + 1) * c));
        const py = Math.max(cy * c, Math.min(y, (cy + 1) * c));
        if ((px - x) ** 2 + (py - y) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** Nearest spot (metres) where a circle of radius r fits, searching outward up to maxM. */
  nearestFree(x: number, y: number, r: number, maxM = 60): { x: number; y: number } | null {
    if (!this.circleBlocked(x, y, r)) return { x, y };
    const step = this.cell;
    for (let ring = 1; ring * step <= maxM; ring++) {
      let best: { x: number; y: number; d: number } | null = null;
      for (let i = -ring; i <= ring; i++) {
        for (const [dx, dy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
          const px = x + dx * step;
          const py = y + dy * step;
          if (this.circleBlocked(px, py, r)) continue;
          const d = dx * dx + dy * dy;
          if (!best || d < best.d) best = { x: px, y: py, d };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }
    return null;
  }

  toLonLat(x: number, y: number): [number, number] {
    const [w, , , n] = this.meta.projection.bbox;
    return [w + x / this.meta.projection.mPerDegLon, n - y / this.meta.projection.mPerDegLat];
  }

  fromLonLat(lon: number, lat: number): { x: number; y: number } {
    const [w, , , n] = this.meta.projection.bbox;
    return { x: (lon - w) * this.meta.projection.mPerDegLon, y: (n - lat) * this.meta.projection.mPerDegLat };
  }
}

/** Inflate campus.bin (zlib) in browsers via DecompressionStream; Node callers can pass zlib.inflateSync output. */
export async function inflateGrid(data: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
