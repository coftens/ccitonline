/**
 * Building painter: footprint polygons + heights → oblique 3/4 pixel-art sprites (Stardew-style front view).
 *
 * Projection: a point at height z (m) over ground (x, y) is drawn at (x, y − z·HEIGHT_SCALE) in world pixels.
 * Each footprint pixel paints its roof at its own height; where the footprint ends (or steps down) towards the
 * south, a wall column is painted down to the lower level. Rows go north → south, so nearer walls overwrite
 * farther roofs, which gives correct self-occlusion for any shape (curves, courtyards, towers on podiums).
 * Sloped roofs add a per-pixel rise (Chebyshev distance to the eaves → hips and ridges fall out by themselves).
 *
 * The sprite is cut into "pieces" (runs of footprint per column, merged across columns) whose depth is the
 * ground y of their south edge, so the player can walk into courtyards and behind wings with correct overlap.
 * A free-standing canopy (行政楼) is its own layer with its own pieces, and each canopy column is a tiny layer,
 * so the player can walk under the canopy between the columns and the glass core.
 */
import type { BuildingRing, CampusBuilding, RoofKind } from '@cziu/shared';
import { hash2, hashInt, hex, pack, vnoise, type RGB } from './noise';
import { PX_PER_M } from './ground';

export const HEIGHT_SCALE = 0.6;
const PARAPET_PX = 5;
const UNIT_ROOM = 40; // px above the highest roof for stair housings / tanks
const FASCIA_PX = 12; // canopy slab edge
const COLUMN_W = 9;
/** occlusion grid cell (px): the see-through test doesn't need full resolution */
const OCC = 4;

interface Facade {
  wall: RGB; wallDk: RGB; trim: RGB;
  glass: RGB; glassHi: RGB; frame: RGB;
  roof: RGB; roofEdge: RGB;
  winW: number; winGap: number; winLo: number; winHi: number;
  balcony?: boolean; ribbon?: boolean; curtain?: boolean; fins?: number;
  groundGlass?: boolean; awnings?: boolean; accent?: RGB; accentEvery?: number;
  columns?: number; pergola?: boolean; highBand?: boolean; seats?: boolean; bands?: number; ridged?: boolean;
  drum?: boolean;
  /** 教学楼 (实拍): round granite columns through every storey, open arcade below, timber soffits, red banners */
  arcade?: boolean;
  /** 一食堂 drum (实拍): white ring bands with dark glass between */
  rings?: boolean;
  /** dark glass with branching steel mullions (实拍「无名楼」) */
  branches?: boolean;
  /** 实拍 统一宿舍楼门口: blue-framed glass entrance under a dark glass canopy */
  doorFrame?: RGB; doorCanopy?: RGB;
  /** white slab with paired windows; world-x bands (m) of dark glass / orange-banded bays (实拍 工业互联网大楼东南侧) */
  slab?: [number, number, 'glass' | 'orange'][];
  /** air-conditioner outdoor units on brackets beside some windows (share of windows) */
  ac?: number;
  /** security grilles (防盗窗) over the windows of the lowest `bars` storeys */
  bars?: number;
}

/** dorm south faces: a 14 px stair-core strip, then five rooms of ~56 px, each with its own balcony */
const DORM_CYCLE = 296;
const GRANITE_COL = hex('#c9c7c0');
const LIGHTNING = hex('#d9dcdc'), LIGHTNING_DK = hex('#8d9294');
const TIMBER = hex('#8a5a3c');
const BANNER = hex('#c63b2f'), BANNER_TXT = hex('#f6dcae');
const SLAB_ORANGE = hex('#d9893f');

const F: Record<string, Facade> = {
  dorm: { wall: hex('#eeebe3'), wallDk: hex('#c9c3b8'), trim: hex('#fbf9f3'), glass: hex('#5f86a3'), glassHi: hex('#a9cbe0'), frame: hex('#e0dbd0'),
    roof: hex('#a99f92'), roofEdge: hex('#ece6db'), winW: 12, winGap: 10, winLo: 0.42, winHi: 0.86, balcony: true, accent: hex('#e0a96b'), accentEvery: DORM_CYCLE,
    doorFrame: hex('#2f5fa8'), doorCanopy: hex('#56636f') },
  teach: { wall: hex('#f2f1ec'), wallDk: hex('#cfd0cc'), trim: hex('#ffffff'), glass: hex('#4f7a9a'), glassHi: hex('#9cc4de'), frame: hex('#dadcd8'),
    roof: hex('#a7aeb0'), roofEdge: hex('#f2f3f0'), winW: 18, winGap: 6, winLo: 0.38, winHi: 0.86, balcony: true, arcade: true },
  library: { wall: hex('#cdd1d4'), wallDk: hex('#a9aeb2'), trim: hex('#e6e8ea'), glass: hex('#466580'), glassHi: hex('#8fb2cc'), frame: hex('#b8bdc1'),
    roof: hex('#a7aeb4'), roofEdge: hex('#d8dcdf'), winW: 6, winGap: 2, winLo: 0.3, winHi: 0.82, ribbon: true, fins: 8 },
  // 图书馆 drum (photos: 图书馆南门): pale stone cladding, window strips, louvres, glass base, white overhanging cap
  rotunda: { wall: hex('#d6dadc'), wallDk: hex('#aab1b6'), trim: hex('#f0f1f1'), glass: hex('#4a6f8c'), glassHi: hex('#a9c7dc'), frame: hex('#c4cacf'),
    roof: hex('#8f989f'), roofEdge: hex('#eef0f1'), winW: 4, winGap: 1, winLo: 0, winHi: 1, drum: true },
  // 文枢楼 core under the canopy: glass storeys with grey stone bands (720: 行政楼)
  admin: { wall: hex('#b9bcbc'), wallDk: hex('#8f9393'), trim: hex('#d4d6d4'), glass: hex('#6f8ea6'), glassHi: hex('#b3cadb'), frame: hex('#a3a8aa'),
    roof: hex('#b8bcb6'), roofEdge: hex('#e3e4e0'), winW: 30, winGap: 2, winLo: 0, winHi: 1, curtain: true, bands: 0.2, accent: hex('#c8392e'), accentEvery: 400 },
  glass: { wall: hex('#e4e6e6'), wallDk: hex('#bfc3c4'), trim: hex('#f6f7f7'), glass: hex('#5b7f9b'), glassHi: hex('#a5c4da'), frame: hex('#94a2ad'),
    roof: hex('#c9cbcb'), roofEdge: hex('#eef0f0'), winW: 9, winGap: 1, winLo: 0, winHi: 1, curtain: true },
  lab: { wall: hex('#d9dad5'), wallDk: hex('#b2b3ad'), trim: hex('#eeeeea'), glass: hex('#557b96'), glassHi: hex('#9fc1d8'), frame: hex('#c4c5c0'),
    roof: hex('#a8aca6'), roofEdge: hex('#eceee9'), winW: 10, winGap: 6, winLo: 0.25, winHi: 0.9, fins: 32, pergola: true },
  dining: { wall: hex('#f1e5cc'), wallDk: hex('#d2c3a3'), trim: hex('#fff8ea'), glass: hex('#678fab'), glassHi: hex('#b2d0e3'), frame: hex('#d8cbb0'),
    roof: hex('#b2a58e'), roofEdge: hex('#f3eadb'), winW: 14, winGap: 8, winLo: 0.35, winHi: 0.82, groundGlass: true },
  shop: { wall: hex('#efe6d6'), wallDk: hex('#cfc3ad'), trim: hex('#fffaf0'), glass: hex('#6f93ad'), glassHi: hex('#b9d4e6'), frame: hex('#ddd2bf'),
    roof: hex('#b98a78'), roofEdge: hex('#d9ab95'), winW: 12, winGap: 10, winLo: 0.4, winHi: 0.8, groundGlass: true, awnings: true, ac: 0.5 },
  service: { wall: hex('#e3dfd6'), wallDk: hex('#c0bbb0'), trim: hex('#f3f0ea'), glass: hex('#62869f'), glassHi: hex('#aecbdc'), frame: hex('#d0cbc0'),
    roof: hex('#a5a49e'), roofEdge: hex('#e2e1dc'), winW: 10, winGap: 14, winLo: 0.45, winHi: 0.8, ac: 0.3 },
  // 体育馆: white box, high window band, pale blue metal hip roof (720 + satellite)
  sport: { wall: hex('#eef0f0'), wallDk: hex('#c9cdcf'), trim: hex('#ffffff'), glass: hex('#4f7591'), glassHi: hex('#a6c6dc'), frame: hex('#d5d9db'),
    roof: hex('#93a9c0'), roofEdge: hex('#d3dee8'), winW: 20, winGap: 4, winLo: 0.55, winHi: 0.9, highBand: true },
  // 体育馆 east podium: curved glass ring under a white ring canopy
  podium: { wall: hex('#e9ebeb'), wallDk: hex('#c4c8ca'), trim: hex('#fbfbfb'), glass: hex('#4d8a8a'), glassHi: hex('#9fd0cc'), frame: hex('#d0d4d6'),
    roof: hex('#c9cccc'), roofEdge: hex('#f4f5f5'), winW: 26, winGap: 3, winLo: 0.12, winHi: 0.86, groundGlass: true },
  industry: { wall: hex('#e8ebee'), wallDk: hex('#c1c7cd'), trim: hex('#f9fafb'), glass: hex('#3f6f9e'), glassHi: hex('#8db8dd'), frame: hex('#cfd5da'),
    roof: hex('#d3d6d7'), roofEdge: hex('#f1f2f2'), winW: 8, winGap: 1, winLo: 0.3, winHi: 0.82, ribbon: true },
  // 实拍 一食堂西侧: three white ring bands, dark glass between, glass ground floor with white piers
  canteen_round: { wall: hex('#f4f4f0'), wallDk: hex('#cfd0cb'), trim: hex('#ffffff'), glass: hex('#4c6b80'), glassHi: hex('#a4c2d6'), frame: hex('#e3e4df'),
    roof: hex('#b4b2aa'), roofEdge: hex('#ffffff'), winW: 14, winGap: 2, winLo: 0.45, winHi: 0.92, groundGlass: true, rings: true },
  // 一食堂 east block / white stair towers: plain white, narrow windows
  tower_white: { wall: hex('#f4f4f1'), wallDk: hex('#d3d4d0'), trim: hex('#ffffff'), glass: hex('#5b7a90'), glassHi: hex('#a9c4d6'), frame: hex('#e4e5e1'),
    roof: hex('#a9aaa4'), roofEdge: hex('#f6f6f4'), winW: 7, winGap: 25, winLo: 0.25, winHi: 0.82 },
  // 体育馆 stair tower: green glass curtain (实拍 体育馆东侧)
  tower_green: { wall: hex('#f1f2f0'), wallDk: hex('#cfd3d2'), trim: hex('#ffffff'), glass: hex('#3e8c7c'), glassHi: hex('#9ad4c4'), frame: hex('#d8dddc'),
    roof: hex('#c4c7c5'), roofEdge: hex('#f4f5f4'), winW: 12, winGap: 1, winLo: 0, winHi: 1, curtain: true },
  // 工业互联网大楼 SE (实拍「无名楼」): dark grey fascia, glass with branching dark steel mullions
  dark_glass: { wall: hex('#4b5157'), wallDk: hex('#363b40'), trim: hex('#5f656b'), glass: hex('#33495a'), glassHi: hex('#86a3b8'), frame: hex('#2c3237'),
    roof: hex('#6a7076'), roofEdge: hex('#8b9196'), winW: 22, winGap: 2, winLo: 0, winHi: 1, curtain: true, bands: 0.16, branches: true },
  // 无名楼 10F slab on 文津路 (实拍 工业互联网大楼东南侧): white, paired windows, a dark glass strip, orange bays, glass stair tower east
  slab_white: { wall: hex('#f3f3f0'), wallDk: hex('#d0d1cd'), trim: hex('#ffffff'), glass: hex('#4d6a80'), glassHi: hex('#a3bdd0'), frame: hex('#d9dad6'),
    roof: hex('#b3b4af'), roofEdge: hex('#f6f6f4'), winW: 9, winGap: 3, winLo: 0.3, winHi: 0.82,
    slab: [[236.5, 241, 'glass'], [262, 280, 'orange'], [285, 291, 'glass']] },
  hall: { wall: hex('#dfe3e6'), wallDk: hex('#b8bec3'), trim: hex('#eef0f2'), glass: hex('#4a7099'), glassHi: hex('#97bbdb'), frame: hex('#c8cdd2'),
    roof: hex('#4f78b8'), roofEdge: hex('#86a8d8'), winW: 24, winGap: 24, winLo: 0.6, winHi: 0.85, ridged: true },
  // 主席台: concrete stand, white membrane roof, coloured seat rows on the end walls
  stand: { wall: hex('#cfccc4'), wallDk: hex('#a6a39b'), trim: hex('#ecebe6'), glass: hex('#5d6f80'), glassHi: hex('#9fb2c2'), frame: hex('#c2bfb7'),
    roof: hex('#e9e8e3'), roofEdge: hex('#ffffff'), winW: 10, winGap: 22, winLo: 0.3, winHi: 0.7, seats: true },
  stand_roof: { wall: hex('#c9c6be'), wallDk: hex('#a19e96'), trim: hex('#e4e2dc'), glass: hex('#5d6f80'), glassHi: hex('#9fb2c2'), frame: hex('#b9b6ae'),
    roof: hex('#f1f0ec'), roofEdge: hex('#ffffff'), winW: 8, winGap: 40, winLo: 0.35, winHi: 0.65 },
  fence: { wall: hex('#cfc8bb'), wallDk: hex('#a39b8d'), trim: hex('#5a606b'), glass: hex('#3a3f48'), glassHi: hex('#6c7480'), frame: hex('#3a3f48'),
    roof: hex('#4a505a'), roofEdge: hex('#6c7480'), winW: 0, winGap: 0, winLo: 0, winHi: 0 },
  outer: { wall: hex('#e4d6c2'), wallDk: hex('#c4b39c'), trim: hex('#f2e8d9'), glass: hex('#6a8296'), glassHi: hex('#b0c4d2'), frame: hex('#d7c9b4'),
    roof: hex('#b6aa9a'), roofEdge: hex('#d9cfc1'), winW: 10, winGap: 14, winLo: 0.4, winHi: 0.82, ac: 0.55, bars: 2 },
};

const AWNINGS: [RGB, RGB][] = [
  [hex('#d9534a'), hex('#f6efe4')], [hex('#3f9b6a'), hex('#f6efe4')], [hex('#3d7cc4'), hex('#f6efe4')], [hex('#e7a33c'), hex('#fff6e4')],
];
const SEATS: RGB[] = [hex('#c8463c'), hex('#e3b23c'), hex('#3f78c0'), hex('#3c9a64')];

// canopy slab: dark metal top, crisp white rim and fascia (satellite: dark roof; 720: white edge and soffit)
const CANOPY_TOP = hex('#646d76');
const CANOPY_SEAM = hex('#7d8790');
const CANOPY_RIM = hex('#f4f4f0');
const CANOPY_RIM_DK = hex('#c9cbc8');
const GARDEN = [hex('#5f9a45'), hex('#6fae4f'), hex('#4f8a3c')];
const GARDEN_PATH = hex('#d9d2c0');

export interface BuildingPiece {
  x: number; y: number; w: number; h: number;
  /** world px y of the ground under this piece's south edge (sorting key) */
  depth: number;
}

/** Max texture tile: well under the 4096 px limit of older phones; tiles are trimmed to their pieces. */
const TILE_W = 2048, TILE_H = 1024;

/** One canvas of a building sprite, placed at world px (ox, oy), drawn as depth-sorted crops. */
export interface SpriteLayer {
  canvas: HTMLCanvasElement;
  ox: number;
  oy: number;
  pieces: BuildingPiece[];
}

/** Same as SpriteLayer but still raw pixels (what the paint worker sends back). */
export interface LayerData {
  img: ImageData;
  ox: number;
  oy: number;
  pieces: BuildingPiece[];
}

/** Painted building before its pixels become canvases. */
export interface SpriteData extends Omit<BuildingSprite, 'layers'> {
  layers: LayerData[];
}

export interface BuildingSprite {
  id: string;
  layers: SpriteLayer[];
  /** roof-top anchor for the name label, world px */
  labelX: number;
  labelY: number;
  /**
   * Footprint (∪ canopy) on an OCC-px grid with the drawn height span per cell (px), for occlusion tests;
   * cell (0,0) starts at world px (fx0, fy0), the grid is fw×fh cells.
   */
  mask: Uint8Array;
  heights: Uint16Array;
  lows: Uint16Array;
  fx0: number;
  fy0: number;
  fw: number;
  fh: number;
}

/** True if the building hides a sprite standing at world px (x, y) that is `tall` px high. */
export function hides(s: BuildingSprite, x: number, y: number, tall: number): boolean {
  for (const dx of [-4, 0, 4]) {
    const cx = Math.floor((x + dx - s.fx0) / OCC);
    if (cx < 0 || cx >= s.fw) continue;
    // any footprint cell south of the feet whose drawn span covers the middle of the sprite
    for (let gy = Math.max(0, Math.floor((y - s.fy0) / OCC) + 1); gy < s.fh; gy++) {
      const i = gy * s.fw + cx;
      if (!s.mask[i]) continue;
      const above = gy * OCC + OCC / 2 + s.fy0 - y; // how far south of the feet this cell is
      if (s.heights[i] > above + tall * 0.35 && s.lows[i] < above + tall * 0.65) return true;
      if (above > 520) break;
    }
  }
  return false;
}

/** Highest drawn point of a building, metres above ground (eaves, ridge or canopy). */
export function buildingTopM(b: CampusBuilding): number {
  let h = b.floors * b.floorH;
  for (const p of b.parts) h = Math.max(h, p.floors * b.floorH);
  if (b.roof === 'hip' || b.roof?.startsWith('shed') || b.parts.some((p) => p.roof === 'hip' || p.roof?.startsWith('shed'))) {
    h += (b.pitch ?? 0.3) * 30;
  }
  if (b.canopy) h = Math.max(h, b.canopy.h + FASCIA_PX / (HEIGHT_SCALE * PX_PER_M));
  return h;
}

/**
 * Roof height (m) of whatever building stands at (x, y) metres: the part there, else the footprint's own walls
 * (and its canopy), or null if no building is there. Names float over this, not over the footprint's centroid:
 * one footprint can hold several named buildings (教学楼 A–E, 10–12 号公寓 + 西辅楼).
 */
export function roofAtM(buildings: CampusBuilding[], x: number, y: number): number | null {
  const inside = (pts: [number, number][]) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  for (const b of buildings) {
    const rings = [...b.rings, ...(b.canopy?.rings ?? [])];
    if (!rings.some((r) => !r.hole && inside(r.pts))) continue;
    let h = b.floors * b.floorH;
    for (const p of b.parts) {
      const inPart = p.rect
        ? x >= p.rect[0] && x <= p.rect[2] && y >= p.rect[1] && y <= p.rect[3]
        : p.circle ? Math.hypot(x - p.circle[0], y - p.circle[1]) <= p.circle[2] : false;
      if (inPart) h = p.floors * b.floorH;
    }
    if (b.canopy) h = Math.max(h, b.canopy.h);
    return h;
  }
  return null;
}

/** World-pixel bounds of the finished sprite, without painting it (for streaming decisions). */
export function spriteBounds(b: CampusBuilding): { x0: number; y0: number; x1: number; y1: number } {
  const S = PX_PER_M;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of [...b.rings, ...(b.canopy?.rings ?? [])]) for (const [x, y] of r.pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0: x0 * S, y0: (y0 - buildingTopM(b) * HEIGHT_SCALE) * S - UNIT_ROOM, x1: x1 * S, y1: y1 * S };
}

// ------------------------------------------------------------------------------------------------ night

/** day = normal; eve = night with most windows lit; late = after lights-out (熄灯), a few windows lit */
export type PaintMode = 'day' | 'eve' | 'late';
/** Full-night multiply tint; DayNight uses the same value so baked night sprites match tinted objects. */
export const NIGHT_TINT: RGB = [92, 104, 168];
/** Share of windows lit by building category. */
const LIT: Record<'eve' | 'late', Record<string, number>> = {
  eve: { dorm: 0.72, teach: 0.55, lab: 0.42, library: 0.85, admin: 0.25, dining: 0.9, shop: 0.85, service: 0.6, sport: 0.55, outer: 0.45 },
  late: { dorm: 0.07, teach: 0.03, lab: 0.05, library: 0, admin: 0.05, dining: 0.04, shop: 0.3, service: 0.15, sport: 0, outer: 0.15 },
};
let MODE: PaintMode = 'day';
let LIT_P = 0;
let LIT_SEED = 0;
/** set by wallTexel when the pixel it returned is a lit window (kept bright in the night tint) */
let EMIT = false;
const WARM: RGB = [255, 214, 138];
const COOL: RGB = [222, 236, 255];

/** Window pane: lit at night for a share of windows (by window id), otherwise the normal glass. */
function pane(f: Facade, k: number, light: number, wx: number, wy: number, zz: number): number {
  if (MODE !== 'day' && hash2(wx, wy, LIT_SEED) < LIT_P) {
    EMIT = true;
    const c = hash2(wx, wy, LIT_SEED + 1) < 0.3 ? COOL : WARM;
    // brighter at the top of the pane (ceiling light), a little variation per window
    const v = 0.86 + 0.1 * hash2(wx, wy, LIT_SEED + 2) + ((zz & 7) > 4 ? 0.06 : 0);
    return pack(Math.min(255, c[0] * v), Math.min(255, c[1] * v), Math.min(255, c[2] * v));
  }
  return pack(f.glass[0] * k * light, f.glass[1] * k * light, f.glass[2] * k * light);
}

/**
 * Multiply every opaque pixel except lit windows by the night tint. `emis` holds the colour each lit window pixel
 * was painted with: a pixel counts only while it still has that colour (a nearer roof painted over a lit window
 * is roof, not light).
 */
function bakeNight(img: ImageData, emis: Uint32Array | null) {
  const d = img.data;
  const px = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2);
  const [r, g, b] = NIGHT_TINT.map((c) => c / 255);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    if (!d[i + 3] || (emis && emis[p] !== 0 && emis[p] === px[p])) continue;
    d[i] *= r; d[i + 1] *= g; d[i + 2] *= b;
  }
}

const sloped = (r: RoofKind) => r === 'hip' || r === 'shed_e' || r === 'shed_w';

/** Paint on the main thread (tests / fallback). */
export function paintBuilding(b: CampusBuilding, mode: PaintMode = 'day'): BuildingSprite {
  return materialize(paintBuildingData(b, mode));
}

/** Turn worker output into canvases (main thread). */
export function materialize(d: SpriteData): BuildingSprite {
  return {
    ...d,
    layers: d.layers.map((l) => {
      const canvas = document.createElement('canvas');
      canvas.width = l.img.width;
      canvas.height = l.img.height;
      canvas.getContext('2d')!.putImageData(l.img, 0, 0);
      return { canvas, ox: l.ox, oy: l.oy, pieces: l.pieces };
    }),
  };
}

/** Buffers to transfer (not copy) when posting SpriteData between threads. */
export function spriteTransfer(d: SpriteData): ArrayBuffer[] {
  return [...d.layers.map((l) => l.img.data.buffer as ArrayBuffer), d.mask.buffer as ArrayBuffer, d.heights.buffer as ArrayBuffer, d.lows.buffer as ArrayBuffer];
}

/** Paint a building to raw pixel layers (no DOM: runs in the paint worker). */
export function paintBuildingData(b: CampusBuilding, mode: PaintMode = 'day'): SpriteData {
  const S = PX_PER_M;
  MODE = mode;
  LIT_P = mode === 'day' ? 0 : (LIT[mode][b.style === 'outer' ? 'outer' : b.cat] ?? 0.4);
  LIT_SEED = hashInt(Math.round(b.c[0]), Math.round(b.c[1]), 41) % 1000;
  let mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity;
  for (const r of [...b.rings, ...(b.canopy?.rings ?? [])]) for (const [x, y] of r.pts) {
    mx0 = Math.min(mx0, x); my0 = Math.min(my0, y); mx1 = Math.max(mx1, x); my1 = Math.max(my1, y);
  }
  const fx0 = Math.floor(mx0 * S) - 1, fy0 = Math.floor(my0 * S) - 1;
  const fw = Math.ceil(mx1 * S) - fx0 + 2, fh = Math.ceil(my1 * S) - fy0 + 2;
  const N = fw * fh;
  const mask = rasterRings(b.rings, fx0, fy0, fw, fh);

  // per-pixel part → facade, eave height H (px), roof kind
  const baseFacade = F[b.style] ?? F.service;
  const facades: Facade[] = [baseFacade];
  const eaves: number[] = [Math.round(b.floors * b.floorH * HEIGHT_SCALE * S)];
  const roofs: RoofKind[] = [b.roof ?? 'flat'];
  b.parts.forEach((p) => {
    facades.push(F[p.style ?? ''] ?? baseFacade);
    eaves.push(Math.round(p.floors * b.floorH * HEIGHT_SCALE * S));
    roofs.push(p.roof ?? 'flat');
  });
  const H = new Uint16Array(N);
  const part = new Uint8Array(N); // 0 = base, i+1 = parts[i]
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!mask[i]) continue;
    const wx = (fx0 + x + 0.5) / S, wy = (fy0 + y + 0.5) / S;
    let k = 0;
    b.parts.forEach((p, n) => {
      // The outline is scan-converted to pixels; let its rounded rim belong to
      // the same drum, rather than painting a one-pixel strip as the lower wing.
      if (p.circle && Math.hypot(wx - p.circle[0], wy - p.circle[1]) <= p.circle[2] + 0.5 / S) k = n + 1;
      if (p.rect && wx >= p.rect[0] && wx <= p.rect[2] && wy >= p.rect[1] && wy <= p.rect[3]) k = n + 1;
    });
    part[i] = k;
    H[i] = eaves[k];
  }

  // roof rise R (px) on sloped parts, and distance to the part's eaves (px) for rims on every roof
  const dist = partDistance(mask, part, fw, fh);
  const Rf = new Float32Array(N); // unrounded rise, so slope directions stay clean on gentle pitches
  const slope = (b.pitch ?? 0.3) * HEIGHT_SCALE;
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!mask[i]) continue;
    const roof = roofs[part[i]];
    const pr = part[i] ? b.parts[part[i] - 1].rect : undefined;
    if (roof === 'hip' && pr) {
      // rectangular part: hip from its rectangle, so notches in the traced outline don't add stray valleys
      const wx = (fx0 + x + 0.5) / S, wy = (fy0 + y + 0.5) / S;
      const d = Math.min(wx - pr[0], pr[2] - wx, wy - pr[1], pr[3] - wy) * S;
      Rf[i] = Math.max(0, (d - 1) * slope);
    } else if (roof === 'hip') Rf[i] = (dist[i] - 1) * slope;
    else if (roof === 'shed_e' || roof === 'shed_w') {
      // run length to the low edge along the row
      let d = 0;
      const step = roof === 'shed_e' ? 1 : -1;
      for (let xx = x; xx >= 0 && xx < fw && mask[y * fw + xx] && part[y * fw + xx] === part[i]; xx += step) d++;
      Rf[i] = (d - 1) * slope;
    }
  }
  const T = new Uint16Array(N);
  for (let i = 0; i < N; i++) T[i] = H[i] + Math.round(Rf[i]);

  // canopy
  const cv = b.canopy;
  const cmask = cv ? rasterRings(cv.rings, fx0, fy0, fw, fh) : null;
  // a roof canopy (教学楼) tops out level with the roof: its fascia hangs below the wall top
  const Hc = cv ? Math.round(cv.h * HEIGHT_SCALE * S) - (cv.roof ? FASCIA_PX : 0) : 0;

  let hMax = 0;
  for (let i = 0; i < N; i++) if (T[i] > hMax) hMax = T[i];
  hMax = Math.max(hMax, cv ? Hc + FASCIA_PX : 0);
  const top = hMax + PARAPET_PX + UNIT_ROOM;
  const cw = fw, ch = fh + top;
  const img = new ImageData(cw, ch);
  const buf = new Uint32Array(img.data.buffer);
  const emis = mode === 'day' ? null : new Uint32Array(cw * ch);
  const floorPx = b.floorH * HEIGHT_SCALE * S;

  // entrances on the visible (south-facing) walls, from the pipeline's door finder; buildings without door data
  // (off-campus) get one in the middle of the south face, plus one every ~60 m on long ones
  const doors: WallDoor[] = [];
  if (b.doors) {
    for (const d of b.doors) {
      if (d.ny > 0.6) doors.push({ x: Math.round(d.x * S), y: Math.round(d.y * S), hw: Math.max(10, Math.round((d.w * S) / 2)), grand: !!d.grand });
    }
  } else {
    const spanM = mx1 - mx0;
    const nDoors = Math.max(1, Math.round(spanM / 60));
    for (let i = 0; i < nDoors; i++) doors.push({ x: Math.round((mx0 + ((i + 0.5) * spanM) / nDoors) * S), y: -1, hw: 14, grand: false });
  }
  DRUM_X = (b.parts.find((p) => p.style === 'rotunda' && p.circle)?.circle?.[0] ?? 0) * S;

  const inMask = (x: number, y: number) => x >= 0 && y >= 0 && x < fw && y < fh && mask[y * fw + x] === 1;
  // under a roof canopy: pixels a penthouse paints (it stands on the roof, so the roof layer must not cover it)
  const zRoof = cv?.roof ? Hc + FASCIA_PX : Infinity;
  const occl = cv?.roof ? new Uint8Array(cw * ch) : null;
  const totalAt = (x: number, y: number) => (inMask(x, y) ? T[y * fw + x] : 0);
  const face = roofFaces(mask, part, Rf, roofs, fw, fh);

  for (let x = 0; x < fw; x++) {
    const wx = fx0 + x;
    for (let y = 0; y < fh; y++) {
      const i = y * fw + x;
      if (!mask[i]) continue;
      const k = part[i];
      const fac = facades[k];
      const roof = roofs[k];
      const t = T[i];
      const ry = y + top - t;
      if (sloped(roof)) {
        // fill down to where the next row's roof starts, so south-facing slopes have no gaps
        const south = y + 1 < fh && mask[i + fw] && part[i + fw] === k ? y + 1 + top - T[i + fw] : ry + 1;
        const c = slopeTexel(fac, wx, fy0 + y, face[i], dist[i], hash2(wx, fy0 + y, 5));
        for (let yy = ry; yy < Math.max(ry + 1, Math.min(south, ry + 24)); yy++) buf[yy * cw + x] = c;
      } else {
        // flat roof (+ parapet on the rim or at a height step)
        let edge = 0;
        for (let r = 1; r <= 4 && edge === 0; r++) {
          if (totalAt(x - r, y) < t || totalAt(x + r, y) < t || totalAt(x, y - r) < t || totalAt(x, y + r) < t) edge = r;
        }
        buf[ry * cw + x] = roof === 'garden' && edge === 0 ? gardenTexel(wx, fy0 + y) : roofTexel(fac, wx, fy0 + y, edge);
        if (occl && t > zRoof) occl[ry * cw + x] = 1;
        if (edge === 1 && fac !== F.fence) {
          for (let kk = 1; kk <= PARAPET_PX && ry - kk >= 0; kk++) {
            buf[(ry - kk) * cw + x] = pack(...fac.roofEdge);
            if (occl && t > zRoof) occl[(ry - kk) * cw + x] = 1;
          }
        }
      }
      // wall below a south-facing step of the footprint or between parts
      const southIn = inMask(x, y + 1);
      if (southIn && part[i + fw] === k && H[i + fw] === H[i]) continue;
      const h2 = southIn ? T[i + fw] : 0;
      if (h2 >= t) continue;
      const lightK = 1 + Math.max(-0.16, Math.min(0.16, -southSlope(inMask, x, y) * 0.16));
      const extra = sloped(roof) || fac === F.fence ? 0 : PARAPET_PX;
      // a wall standing back under a roof canopy: the inner wall of the open corridors
      EAVE = !!(cv?.roof && cmask && !southIn && y + 1 < fh && cmask[i + fw]);
      for (let z = h2; z < t + extra; z++) {
        const sy = y + top - z;
        if (sy < 0) break;
        EMIT = false;
        buf[sy * cw + x] = z >= H[i] && sloped(roof)
          ? gableTexel(fac, z, t, lightK)
          : wallTexel(fac, wx, z, H[i], floorPx, lightK, doors, h2 === 0, fy0 + y);
        if (EMIT && emis) emis[sy * cw + x] = buf[sy * cw + x];
        if (occl && t > zRoof && z >= zRoof) occl[sy * cw + x] = 1;
      }
    }
  }
  EAVE = false;
  // under a roof canopy the main roof is redrawn on the canopy layer: its plant goes there, a penthouse's stays here
  const zTop = Hc + FASCIA_PX;
  const roofCells = (above: boolean) => mask.map((m, i) => (m && T[i] > zTop === above ? 1 : 0));
  if (b.style !== 'fence' && !cv) rooftop(buf, cw, mask, H, part, roofs, fw, fh, top, b, facades);
  else if (cv?.roof) rooftop(buf, cw, roofCells(true), H, part, roofs, fw, fh, top, b, facades);
  if (mode !== 'day') bakeNight(img, emis);

  const layers: LayerData[] = [{ img, ox: fx0, oy: fy0 - top, pieces: cutPieces(mask, T, fw, fh, top, fy0) }];

  // occlusion data: union of footprint and canopy, with the drawn height span per pixel
  const occ = new Uint8Array(N);
  const hi = new Uint16Array(N);
  const lo = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    if (mask[i]) { occ[i] = 1; hi[i] = T[i]; }
  }

  if (cv && cmask) {
    const cimg = new ImageData(cw, ch);
    const cbuf = new Uint32Array(cimg.data.buffer);
    const cemis = mode === 'day' ? null : new Uint32Array(cw * ch);
    const cd = partDistance(cmask, new Uint8Array(N), fw, fh);
    const zt = Hc + FASCIA_PX;
    const fac0 = facades[0];
    for (let x = 0; x < fw; x++) {
      const wx = fx0 + x;
      for (let y = 0; y < fh; y++) {
        const i = y * fw + x;
        if (!cmask[i]) continue;
        if (cv.roof) {
          if (mask[i] && T[i] > zt) continue;                  // a penthouse stands on the roof: its own layer draws it
          const edge = cd[i] <= 3 ? cd[i] : 0;
          cbuf[(y + top - zt) * cw + x] = roofTexel(fac0, wx, fy0 + y, edge);
          if (edge === 1) for (let kk = 1; kk <= PARAPET_PX; kk++) cbuf[(y + top - zt - kk) * cw + x] = pack(...fac0.roofEdge);
        } else cbuf[(y + top - zt) * cw + x] = canopyTexel(wx, fy0 + y, cd[i]);
        if (y + 1 < fh && cmask[i + fw]) continue;
        // fascia: the slab's south edge, white with a shaded underside
        for (let z = Hc; z < zt; z++) {
          const k = z - Hc;
          const c = cv.roof ? (k < 2 ? fac0.wallDk : fac0.roofEdge) : k < 2 ? CANOPY_RIM_DK : CANOPY_RIM;
          const shade = k < 2 ? 0.86 : 0.97 + (k / FASCIA_PX) * 0.05;
          cbuf[(y + top - z) * cw + x] = pack(c[0] * shade, c[1] * shade, c[2] * shade);
        }
        // 实拍 教学楼D幢门头 + 用户 11-03 第六批: from the 2nd floor up the column line is the corridor that runs
        // through A–E and 阶梯教室 — slab edges, railings, the corridor wall behind — so it is drawn as the facade;
        // only the ground floor is open (the arcade)
        if (cv.roof && !mask[i]) {
          FREE_COLS = true;
          for (let z = Math.round(floorPx); z < Hc; z++) {
            EMIT = false;
            const c = wallTexel(fac0, wx, z, Hc, floorPx, 1, [], false, fy0 + y);
            cbuf[(y + top - z) * cw + x] = c;
            if (EMIT && cemis) cemis[(y + top - z) * cw + x] = c;
          }
          FREE_COLS = false;
        }
      }
    }
    if (cv.roof) rooftop(cbuf, cw, roofCells(false), H, part, roofs, fw, fh, top, b, facades);
    if (occl) for (let k = 0; k < occl.length; k++) if (occl[k]) { cbuf[k] = 0; if (cemis) cemis[k] = 0; }
    if (mode !== 'day') bakeNight(cimg, cemis);
    const ch2 = new Uint16Array(N).fill(zt);
    // the slab always goes over the walls it shelters: pieces are merged within 6 px of depth, so the two layers'
    // pieces can disagree by that much — bias well past it (nothing of the canopy is drawn lower than 2F, so people
    // in front of the building still sort in front)
    layers.push({ img: cimg, ox: fx0, oy: fy0 - top, pieces: cutPieces(cmask, ch2, fw, fh, top, fy0).map((p) => ({ ...p, depth: p.depth + 24 })) });
    for (let i = 0; i < N; i++) {
      if (!cmask[i]) continue;
      if (!occ[i]) lo[i] = Hc;
      occ[i] = 1;
      hi[i] = Math.max(hi[i], zt);
    }
    for (const [cx, cy] of cv.cols ?? []) {
      // a column on a south-facing rim stands in front of the corridor face it carries
      const sx = Math.round(cx * S) - fx0, sy = Math.round((cy + 1) * S) - fy0;
      const front = !!cv.roof && !(sx >= 0 && sy >= 0 && sx < fw && sy < fh && cmask[sy * fw + sx]);
      const col = columnLayer(cx * S, cy * S, Hc, !!cv.granite, front ? 32 : 0);
      if (mode !== 'day') bakeNight(col.img, null);
      layers.push(col);
    }
  }

  // coarse occlusion grid: a cell is set if any pixel is; tallest top, lowest bottom
  const ow = Math.ceil(fw / OCC), oh = Math.ceil(fh / OCC);
  const cm = new Uint8Array(ow * oh), chi = new Uint16Array(ow * oh), clo = new Uint16Array(ow * oh).fill(65535);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!occ[i]) continue;
    const c = ((y / OCC) | 0) * ow + ((x / OCC) | 0);
    cm[c] = 1;
    if (hi[i] > chi[c]) chi[c] = hi[i];
    if (lo[i] < clo[c]) clo[c] = lo[i];
  }
  return {
    id: b.id,
    layers: layers.flatMap(tiles),
    labelX: b.c[0] * S,
    labelY: b.c[1] * S - hMax - 24,
    mask: cm,
    heights: chi,
    lows: clo,
    fx0,
    fy0,
    fw: ow,
    fh: oh,
  };
}

/**
 * Split a layer into tiles no bigger than TILE_W×TILE_H, each trimmed to the pieces it holds; pieces crossing a
 * tile edge are split too (same depth). Keeps every texture phone-sized and drops the empty room above roofs.
 */
function tiles(layer: LayerData): LayerData[] {
  const { img } = layer;
  const all = img.width <= TILE_W && img.height <= TILE_H;
  const src = new Uint32Array(img.data.buffer);
  const out: LayerData[] = [];
  for (let ty = 0; ty < img.height; ty += TILE_H) {
    for (let tx = 0; tx < img.width; tx += TILE_W) {
      const tw = Math.min(TILE_W, img.width - tx), th = Math.min(TILE_H, img.height - ty);
      const parts: BuildingPiece[] = [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of layer.pieces) {
        const a = Math.max(p.x, tx), b = Math.max(p.y, ty), c = Math.min(p.x + p.w, tx + tw), d = Math.min(p.y + p.h, ty + th);
        if (c <= a || d <= b) continue;
        parts.push({ x: a, y: b, w: c - a, h: d - b, depth: p.depth });
        x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d);
      }
      if (!parts.length) continue;
      if (all && x0 === 0 && y0 === 0 && x1 === img.width && y1 === img.height) return [layer];
      const w = x1 - x0, h = y1 - y0;
      const t = new ImageData(w, h);
      const dst = new Uint32Array(t.data.buffer);
      for (let y = 0; y < h; y++) dst.set(src.subarray((y0 + y) * img.width + x0, (y0 + y) * img.width + x1), y * w);
      out.push({ img: t, ox: layer.ox + x0, oy: layer.oy + y0, pieces: parts.map((p) => ({ ...p, x: p.x - x0, y: p.y - y0 })) });
    }
  }
  return out;
}

/** Even-odd scanline fill of rings into a fw×fh mask whose (0,0) is world px (fx0, fy0). */
function rasterRings(rings: BuildingRing[], fx0: number, fy0: number, fw: number, fh: number): Uint8Array {
  const S = PX_PER_M;
  const mask = new Uint8Array(fw * fh);
  const xs: number[] = [];
  for (let y = 0; y < fh; y++) {
    const wy = (fy0 + y + 0.5) / S;
    xs.length = 0;
    for (const r of rings) {
      const p = r.pts;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [xi, yi] = p[i], [xj, yj] = p[j];
        if ((yi > wy) !== (yj > wy)) xs.push(xi + ((wy - yi) / (yj - yi)) * (xj - xi));
      }
    }
    xs.sort((a, c) => a - c);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.round(xs[k] * S) - fx0), c = Math.min(fw, Math.round(xs[k + 1] * S) - fx0);
      for (let x = a; x < c; x++) mask[y * fw + x] = 1;
    }
  }
  return mask;
}

/** Chessboard distance (px, 1 = rim) from each footprint pixel to the edge of its own part. */
function partDistance(mask: Uint8Array, part: Uint8Array, fw: number, fh: number): Uint16Array {
  const d = new Uint16Array(fw * fh);
  const BIG = 65000;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? BIG : 0;
  const same = (i: number, j: number) => mask[j] && part[j] === part[i];
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!mask[i]) continue;
    let m = d[i];
    const nb = (xx: number, yy: number) => {
      if (xx < 0 || yy < 0 || xx >= fw || yy >= fh) return 0;
      const j = yy * fw + xx;
      return same(i, j) ? d[j] : 0;
    };
    m = Math.min(m, nb(x - 1, y) + 1, nb(x - 1, y - 1) + 1, nb(x, y - 1) + 1, nb(x + 1, y - 1) + 1);
    d[i] = m;
  }
  for (let y = fh - 1; y >= 0; y--) for (let x = fw - 1; x >= 0; x--) {
    const i = y * fw + x;
    if (!mask[i]) continue;
    const nb = (xx: number, yy: number) => {
      if (xx < 0 || yy < 0 || xx >= fw || yy >= fh) return 0;
      const j = yy * fw + xx;
      return same(i, j) ? d[j] : 0;
    };
    d[i] = Math.min(d[i], nb(x + 1, y) + 1, nb(x + 1, y + 1) + 1, nb(x, y + 1) + 1, nb(x - 1, y + 1) + 1);
  }
  return d;
}

/**
 * Which way each sloped roof pixel faces: 0 south, 1 east, 2 north, 3 west, 4 ridge/hip line; 255 = flat.
 */
function roofFaces(mask: Uint8Array, part: Uint8Array, R: Float32Array, roofs: RoofKind[], fw: number, fh: number): Uint8Array {
  const f = new Uint8Array(fw * fh).fill(255);
  const at = (i: number, x: number, y: number) => {
    if (x < 0 || y < 0 || x >= fw || y >= fh) return -1;
    const j = y * fw + x;
    return mask[j] && part[j] === part[i] ? R[j] : -1;
  };
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!mask[i] || !sloped(roofs[part[i]])) continue;
    const r = roofs[part[i]];
    if (r === 'shed_e') { f[i] = 1; continue; }
    if (r === 'shed_w') { f[i] = 3; continue; }
    // drop towards each side over 3 px (rim pixels count the outside as a drop)
    const drop = (dx: number, dy: number) => {
      const v = at(i, x + dx * 3, y + dy * 3);
      return v < 0 ? 1e3 : R[i] - v;
    };
    const ds = drop(0, 1), de = drop(1, 0), dn = drop(0, -1), dw = drop(-1, 0);
    const best = Math.max(ds, de, dn, dw);
    f[i] = best === ds ? 0 : best === dn ? 2 : best === de ? 1 : 3;
    if (best <= 1e-3) f[i] = 4; // flat top of a hip = ridge
  }
  // hips and ridge: where neighbouring pixels face different ways
  const g = f.slice();
  for (let y = 1; y < fh; y++) for (let x = 1; x < fw; x++) {
    const i = y * fw + x;
    if (f[i] === 255 || f[i] > 3) continue;
    const l = f[i - 1], u = f[i - fw];
    if ((l !== 255 && l !== f[i] && part[i - 1] === part[i]) || (u !== 255 && u !== f[i] && part[i - fw] === part[i])) g[i] = 4;
  }
  return g;
}

/** Slope of the footprint's south edge around column x (dy/dx in px): >0 = edge runs down to the right. */
function southSlope(inMask: (x: number, y: number) => boolean, x: number, y: number): number {
  const edgeY = (cx: number) => {
    if (inMask(cx, y)) {
      let yy = y;
      while (yy - y < 10 && inMask(cx, yy + 1)) yy++;
      return yy;
    }
    let yy = y;
    while (y - yy < 10 && !inMask(cx, yy)) yy--;
    return yy;
  };
  return (edgeY(x + 3) - edgeY(x - 3)) / 6;
}

function roofTexel(f: Facade, X: number, Y: number, edge: number): number {
  const n = hash2(X, Y, 91);
  if (f === F.fence) return pack(...f.roof);
  const R = (k: number) => pack(f.roof[0] * k, f.roof[1] * k, f.roof[2] * k);
  if (edge === 1) return pack(...f.roofEdge);
  if (edge === 2) return R(0.72);                                   // shadow inside the parapet
  if (edge === 3) return R(0.84);                                   // gutter strip
  if (edge === 4 && f !== F.hall) {
    // lightning-protection strip on little posts, a pixel inside the gutter
    return ((X + Y) % 12 === 0) ? pack(...LIGHTNING_DK) : pack(...LIGHTNING);
  }
  if (f.ridged) {
    const r = ((X % 6) + 6) % 6;
    const k = r === 0 ? 0.82 : r === 1 ? 1.08 : 1;
    return pack(f.roof[0] * k, f.roof[1] * k, f.roof[2] * k);
  }
  if (f.pergola && (X % 24 === 0 || Y % 24 === 0)) return pack(f.roofEdge[0] * 0.95, f.roofEdge[1] * 0.95, f.roofEdge[2] * 0.95);
  if ((f.balcony && !f.arcade) || f === F.outer) {
    // 0.5 m concrete pavers laid loose on the insulation: joints, a tone per paver, weathered patches
    if ((X & 7) === 0 || (Y & 7) === 0) return R(0.86);
    const t = hash2(X >> 3, Y >> 3, 93);
    return R(0.94 + (t - 0.5) * 0.08 + (vnoise(X, Y, 160, 29) - 0.5) * 0.08 + (n < 0.04 ? -0.04 : 0));
  }
  // membrane roof: 4 × 3 m bays with raised seams (shadow line + highlight), soft water stains, a drain per bay
  const sx = ((X % 96) + 96) % 96, sy = ((Y % 64) + 64) % 64;
  if (sx === 0 || sy === 0) return R(0.95);
  if (sx >= 46 && sx <= 48 && sy >= 30 && sy <= 32) return R(sx === 47 && sy === 31 ? 0.62 : 0.84);
  return R(0.93 + vnoise(X, Y, 140, 17) * 0.1 + (n - 0.5) * 0.025);
}

/** Standing-seam metal on a sloped roof; light from the south-west. */
function slopeTexel(f: Facade, X: number, Y: number, face: number, d: number, n: number): number {
  if (f.seats) {
    // grandstand tiers: rows run along the slope's contour, aisles every 10 m
    const r = ((X % 6) + 6) % 6;
    if (((Y % 160) + 160) % 160 < 10) return pack(...(r === 0 ? f.wallDk : f.trim));
    if (r === 0) return pack(...f.wallDk);
    if (r >= 4) return pack(...f.trim);
    const c = SEATS[Math.floor(Y / 128) & 3];
    return pack(c[0] * (r === 1 ? 0.82 : 1), c[1] * (r === 1 ? 0.82 : 1), c[2] * (r === 1 ? 0.82 : 1));
  }
  if (face === 4) return pack(...f.roofEdge);                       // ridge / hip caps
  if (d <= 2) return d === 1 ? pack(f.roofEdge[0] * 0.92, f.roofEdge[1] * 0.92, f.roofEdge[2] * 0.92) : pack(f.roof[0] * 0.8, f.roof[1] * 0.8, f.roof[2] * 0.8);
  const k = face === 0 ? 1.06 : face === 3 ? 0.98 : face === 1 ? 0.86 : 0.78;
  const seam = face === 0 || face === 2 ? ((X % 7) + 7) % 7 === 0 : ((Y % 7) + 7) % 7 === 0;
  const kk = k * (seam ? 0.9 : 1) * (1 + (n - 0.5) * 0.03);
  return pack(f.roof[0] * kk, f.roof[1] * kk, f.roof[2] * kk);
}

function gardenTexel(X: number, Y: number): number {
  if (((X % 64) + 64) % 64 < 5 || ((Y % 80) + 80) % 80 < 5) return pack(...GARDEN_PATH);
  const c = GARDEN[hashInt(X >> 2, Y >> 2, 31) % 3];
  return pack(...c);
}

function canopyTexel(X: number, Y: number, d: number): number {
  if (d <= 7) return pack(...(d === 7 ? CANOPY_RIM_DK : CANOPY_RIM));
  const seam = ((X % 40) + 40) % 40 === 0 || ((Y % 40) + 40) % 40 === 0;
  if (seam) return pack(...CANOPY_SEAM);
  const k = 1 + (hash2(X >> 3, Y >> 3, 13) - 0.5) * 0.05;
  return pack(CANOPY_TOP[0] * k, CANOPY_TOP[1] * k, CANOPY_TOP[2] * k);
}

/** Gable end above the eaves of a sloped roof: plain wall with a trim line under the roof edge. */
function gableTexel(f: Facade, z: number, t: number, light: number): number {
  const c = z >= t - 2 ? f.roofEdge : f.wall;
  return pack(c[0] * light, c[1] * light, c[2] * light);
}

/** A round column standing on the ground at world px (x, y), up to the canopy underside (white, or granite). */
function columnLayer(x: number, y: number, h: number, granite = false, bias = 0): LayerData {
  const w = granite ? COLUMN_W + 2 : COLUMN_W;
  const base = granite ? GRANITE_COL : ([232, 233, 230] as RGB);
  const img = new ImageData(w, h + 2);
  const buf = new Uint32Array(img.data.buffer);
  const shades = [0.78, 0.92, 1.0, 1.0, 0.97, 0.9, 0.84, 0.76, 0.68];
  for (let yy = 0; yy < h + 2; yy++) for (let xx = 0; xx < w; xx++) {
    const z = h + 2 - yy;
    const foot = z < 6;
    const capital = yy < 4;
    const k = shades[Math.min(shades.length - 1, Math.round((xx * (shades.length - 1)) / (w - 1)))] * (foot ? 0.88 : capital ? 0.92 : 1);
    buf[yy * w + xx] = pack(base[0] * k, base[1] * k, base[2] * k);
  }
  return { img, ox: Math.round(x - w / 2), oy: Math.round(y - h - 2), pieces: [{ x: 0, y: 0, w, h: h + 2, depth: Math.round(y) + bias }] };
}

/**
 * One facade pixel. X = world px column, z = px above ground, h = wall top (px), floorPx = storey height (px).
 * `light` brightens west-facing and darkens east-facing walls.
 */
/** A door on a south wall: world px centre x, wall row y (−1 = any wall), half width; grand ones are glass only. */
interface WallDoor { x: number; y: number; hw: number; grand: boolean }
/** world px x of the rotunda's axis (drum facades pattern around it) */
let DRUM_X = 0;
/** the wall being painted stands back under a roof canopy (教学楼 corridors): no columns or railing of its own */
let EAVE = false;
/** the facade has free-standing columns in front of it: don't paint its own */
let FREE_COLS = false;

const CURTAINS: RGB[] = [hex('#efe3cc'), hex('#e6cdb8'), hex('#c5d6e6'), hex('#e8c3cc'), hex('#d4e0bf'), hex('#f4f1ea'), hex('#d9c9e6')];
const CLOTHES: RGB[] = [hex('#f3f2ee'), hex('#d0514a'), hex('#4c7fc0'), hex('#e8c34a'), hex('#e79ab4'), hex('#5ea86a'), hex('#3a3d44'),
  hex('#9aa0a8'), hex('#2f4a7a'), hex('#e48a3c'), hex('#f3f2ee'), hex('#8fc3e6')];
const AC_BODY = hex('#dfe2e1'), AC_TOP = hex('#f2f3f2'), AC_DK = hex('#9ba1a3'), AC_FAN = hex('#5d646a'), BRACKET = hex('#6f757a');
const GRILLE = hex('#59606a'), ROD = hex('#b9bec2'), HANGER = hex('#c9ccd0'), POT_LEAF = hex('#5c9a45'), POT_LEAF_HI = hex('#7db75a');

/**
 * One pixel of a window opening, (u, v) px from its top-left corner, w×h px: a frame lit from the top-left, a mullion
 * and a transom on bigger windows, a recess shadow inside the frame along the top and left, glass that darkens
 * upwards with a diagonal sky sheen, and curtains drawn back in some rooms (they glow when the room is lit at night).
 * (idx, idy) identify the window for variation and night lighting, like pane().
 */
function winPx(f: Facade, u: number, v: number, w: number, h: number, light: number, idx: number, idy: number, zz: number, kGlass = 1): number {
  const L = (c: RGB, k = 1) => pack(c[0] * k * light, c[1] * k * light, c[2] * k * light);
  if (v === 0 || u === 0) return L(f.frame, 1.06);
  if (v === h - 1 || u === w - 1) return L(f.frame, 0.78);
  if (w >= 10 && u === w >> 1) return L(f.frame, 0.94);
  const tr = h >= 12 ? Math.round(h * 0.3) : -1;
  if (v === tr) return L(f.frame, 0.94);
  const hv = hashInt(idx, idy, 57);
  if ((hv & 7) < 3 && v > tr) {
    const cw = Math.max(1, Math.round((w - 2) * (0.16 + ((hv >> 3) & 3) * 0.06)));
    if (u <= cw || u >= w - 1 - cw) {
      const c = CURTAINS[(hv >> 5) % CURTAINS.length];
      if (MODE !== 'day' && hash2(idx, idy, LIT_SEED) < LIT_P) {
        EMIT = true;
        return pack(Math.min(255, c[0] * 1.02 + 10), Math.min(255, c[1] * 0.92), Math.min(255, c[2] * 0.7));
      }
      return L(c, (u & 1 ? 0.88 : 0.96) * (v === tr + 1 ? 0.85 : 1));
    }
  }
  const recess = u === 1 || v === 1 ? 0.7 : 1;
  const grad = 0.68 + 0.34 * (v / h);
  const sheen = (u + v + ((hv >> 9) % 7)) % 11 < 2 && u + v < (w + h) * 0.62 ? 1.3 : 1;
  return pane(f, kGlass * recess * grad * sheen, light, idx, idy, zz);
}

/** An air-conditioner outdoor unit, (u, v) px from its top-left, 9×7 px: lid, louvred body, round fan, bracket below. */
function acPx(u: number, v: number, light: number): number | null {
  const L = (c: RGB, k = 1) => pack(c[0] * k * light, c[1] * k * light, c[2] * k * light);
  if (u < 0 || u > 8 || v < 0 || v > 7) return null;
  if (v === 7) return u === 1 || u === 7 ? L(BRACKET) : null;           // bracket arms
  if (v === 0) return L(AC_TOP);
  if (v === 6) return L(AC_DK);
  const r = Math.hypot(u - 5.5, v - 3.2);
  if (r < 2.4) return r < 0.8 ? L(AC_BODY, 0.9) : L(AC_FAN, (u + v) & 1 ? 1 : 1.2);
  if (u === 0) return L(AC_BODY, 0.86);
  if (u < 3 && v % 2 === 0) return L(AC_DK, 1.05);                         // louvres
  return L(AC_BODY, u === 8 ? 0.84 : 1);
}

/** Washing on a rod: (c, dv) = px along the balcony, px below the rod; null where there is none. */
function laundryPx(c: number, dv: number, hv: number, span: number): RGB | null {
  if (dv < 0 || c < 5 || c >= span) return null;
  if (dv === 0) return ROD;
  let x = 6 + ((hv >> 9) % 4);
  for (let k = 0; k < 6 && x < span; k++) {
    const hk = hashInt(hv, k, 79);
    const w = 4 + (hk % 3), len = 5 + ((hk >> 3) % 6), kind = (hk >> 6) % 4, col = CLOTHES[(hk >> 8) % CLOTHES.length];
    const u = c - x;
    const sleeve = kind === 0 && dv >= 1 && dv <= 2 && (u === -1 || u === w);
    if (sleeve || (u >= 0 && u < w && dv >= 1 && dv <= len)) {
      if (kind === 1 && dv > len / 2 && u === w >> 1) return null;            // trouser legs
      if (kind === 3 && dv === 1 && u > 0 && u < w - 1) return HANGER;
      const k2 = u === w - 1 || sleeve ? 0.84 : dv === 1 ? 1.05 : 1;
      const stripe = kind === 2 && dv === len - 1 ? 0.8 : 1;
      return [col[0] * k2 * stripe, col[1] * k2 * stripe, col[2] * k2 * stripe];
    }
    x += w + 2 + ((hk >> 11) % 3);
  }
  return null;
}

/**
 * Dorm south face (用户 11-03 学吉大宿舍: 阳台、晾的衣服、空调外机): every room has its own balcony between short
 * partition walls — slab edge, balustrade, an AC unit standing at one end, washing on a rod under the slab above,
 * and behind it a glazed balcony door and a window. The ground floor has barred windows.
 */
function dormTexel(f: Facade, X: number, Y: number, zz: number, lz: number, fl: number, floorPx: number, light: number, ground: boolean): number {
  const L = (c: RGB, k = 1) => pack(c[0] * k * light, c[1] * k * light, c[2] * k * light);
  const cyc = ((X % DORM_CYCLE) + DORM_CYCLE) % DORM_CYCLE;
  const off = cyc - 14, bay = Math.min(4, Math.floor(off / 56)), c = off - bay * 56, bw = bay === 4 ? DORM_CYCLE - 14 - 224 : 56;
  const idx = Math.floor(X / DORM_CYCLE) * 5 + bay, idy = (Y >> 6) * 64 + fl;
  const fpx = Math.floor(floorPx);
  if (fl === 0 && ground) {
    // ground floor: a plain wall with barred windows
    const lzB = Math.round(0.32 * floorPx), lzT = Math.round(0.8 * floorPx);
    if (c >= 12 && c < bw - 12 && lz >= lzB && lz < lzT) {
      const u = c - 12, v = lzT - 1 - lz;
      if (u > 0 && u < bw - 25 && v > 0 && v < lzT - lzB - 1 && (u % 3 === 0 || v === ((lzT - lzB) >> 1))) return L(GRILLE);
      return winPx(f, u, v, bw - 24, lzT - lzB, light, idx, idy, zz);
    }
    if (lz === lzB - 1 && c >= 11 && c <= bw - 12) return L(f.trim);
    if (lz === lzB - 2 && c >= 12 && c < bw - 12) return L(f.wallDk, 0.86);
    return L(f.wall, lz < 3 ? 0.8 : 1);
  }
  if (c < 3 || c >= bw - 3) return L(f.wall, c === 0 ? 0.88 : c === bw - 1 ? 0.84 : lz < 2 ? 1.04 : 1);   // partition walls
  if (lz < 2) return L(f.trim, lz === 0 ? 0.84 : 1.02);                                              // balcony slab
  const hv = hashInt(idx, idy, 77);
  const RAIL = 11;
  if ((hv & 3) !== 0) {
    const a = acPx(c - (bw - 13), RAIL - 3 - lz, light);                                              // AC unit at the end
    if (a !== null) return a;
  }
  if (lz < RAIL) {
    if (lz === RAIL - 1) return L(f.trim, 1.06);                                                      // hand rail
    if (lz === RAIL - 2) return L(f.wallDk, 0.86);
    if (c % 3 === 0) return L(f.trim, 0.94);                                                          // balusters
  }
  if (((hv >> 2) & 7) < 5) {
    const lc = laundryPx(c, fpx - 4 - lz, hv, bw - 14);
    if (lc) return L(lc);
  }
  if ((hv >> 5) % 5 === 0 && lz === RAIL && c > 6 && c < 20) return L(c % 4 < 2 ? POT_LEAF : POT_LEAF_HI);   // pots on the rail
  if (lz < RAIL) return L(f.wallDk, 0.6);                                                             // balcony floor in shade
  if (lz >= fpx - 2) return L(f.wallDk, 0.68);                                                        // soffit shadow
  const top = Math.round(0.84 * floorPx);
  if (c >= 6 && c < 20 && lz < top) return winPx(f, c - 6, top - 1 - lz, 14, top - 2, light, idx * 2, idy, zz, 0.9);   // balcony door
  const wB = Math.round(0.38 * floorPx);
  if (c >= 23 && c < bw - 6 && lz >= wB && lz < top) return winPx(f, c - 23, top - 1 - lz, bw - 29, top - wB, light, idx * 2 + 1, idy, zz);
  return L(f.wallDk, lz === top ? 0.8 : 0.92);                                                        // back wall
}

function wallTexel(f: Facade, X: number, z: number, h: number, floorPx: number, light: number, doors: WallDoor[], ground: boolean, Y: number): number {
  if (EAVE) light *= 0.86;                                       // in the corridor's shade
  const L = (c: RGB, k = 1) => pack(c[0] * k * light, c[1] * k * light, c[2] * k * light);
  if (f === F.fence) {
    if (z < 5) return z === 4 ? L(f.wall, 1.1) : L(f.wall, z < 1 ? 0.75 : 1);         // stone plinth
    if (z >= h - 2 || z === 8) return L(f.trim, z >= h - 1 ? 1.25 : 1);               // rails
    if (((X % 5) + 5) % 5 === 0) return L(f.glass, z > h - 4 ? 1.3 : 1);               // bars (spear tips on top)
    return 0;                                                                         // see-through
  }
  const zz = z;
  // parapet / cornice above the roof line
  if (z >= h) return z === h ? L(f.trim, 0.9) : L(f.trim);
  if (h - z <= 2) return L(f.wallDk, 0.85);                     // shadow under the cornice
  if (ground && zz < 3) return L(f.wallDk, 0.7);                 // plinth
  const fl = Math.floor(zz / floorPx);
  const lz = zz - fl * floorPx;                                  // height inside this storey
  const t = lz / floorPx;
  // stand: stepped seat rows
  if (f.seats) {
    if (zz > h * 0.82) return L(f.wallDk, 0.9);
    const row = Math.floor(zz / 5), r = zz % 5;
    if (r === 0) return L(f.wallDk, 0.8);
    if (r >= 3) return L(f.trim, 0.96);
    const c = SEATS[(Math.floor(X / 40) + row) % SEATS.length];
    return L(c, r === 1 ? 0.85 : 1);
  }
  // entrance door + canopy on the ground floor
  if (fl === 0 && ground) {
    for (const d of doors) {
      if (d.y >= 0 && Math.abs(Y - d.y) > 24) continue;
      const dx = X - d.x, adx = Math.abs(dx), hw = d.hw;
      if (d.grand) {
        // glass doors only: the entrance structure draws its own canopy
        if (adx <= hw && lz >= 3 && t < 0.62) return adx === hw || dx === 0 || t > 0.58 ? L(f.frame, 0.75) : pane(f, 0.6, light, d.x, -7, zz);
        continue;
      }
      if (f.doorCanopy && adx <= hw + 6 && t >= 0.8) {                             // dark glass canopy on steel brackets
        if (t < 0.84) return L(f.doorCanopy, adx > hw + 4 ? 0.85 : 1.25);
        if (((adx + 2) % 14) < 2) return L(hex('#3c4248'));
        if (t < 0.9) return L(f.doorCanopy, 0.95 + ((X + zz) % 7 < 2 ? 0.25 : 0));
      }
      if (!f.doorCanopy && adx <= hw + 4 && t >= 0.82 && t < 0.92) return L(f.trim, 0.95);   // canopy slab
      if (!f.doorCanopy && adx <= hw + 4 && t >= 0.92) return L(f.wallDk, 0.8);              // canopy shadow
      if (f.doorFrame && adx <= hw && lz >= 3 && t < 0.8) {
        if (adx === hw || t > 0.74 || (t > 0.44 && t < 0.47) || adx % 12 === 0) return L(f.doorFrame, adx === hw ? 0.85 : 1);
        if (t > 0.66 && adx < 6) return L(f.doorFrame, 1.15);                       // the number plate over the door
        return pane(f, 0.62 + ((X + zz) % 11 < 2 ? 0.35 : 0), light, d.x, -7, zz);
      }
      if (adx <= hw && lz >= 3 && t < 0.8) {
        if (adx === hw || dx === 0 || t > 0.76) return L(f.frame, 0.8);
        if (adx === hw - 1) return L(f.frame, 0.95);
        return pane(f, 0.62 + ((X + zz) % 11 < 2 ? 0.35 : 0), light, d.x, -7, zz); // entrance
      }
    }
  }
  // 图书馆 drum: two storeys of glass, then stone with window strips by the axis, louvre bands, glass at the flanks
  if (f.drum) {
    const dx = Math.abs(X - DRUM_X);
    if (zz < 2 * floorPx) {
      if (X % 14 === 0 || Math.abs(zz - floorPx) < 1.5) return L(f.frame, 0.9);
      return pane(f, 0.78 + ((X + zz) % 19 < 2 ? 0.3 : 0), light, Math.floor(X / 14), (Y >> 6) * 64 + fl, zz);
    }
    if (h - zz <= 7) return L(f.trim, h - zz <= 2 ? 0.86 : 1.06);                      // overhanging cap
    if (dx >= 10 && dx < 30) {
      const c = (dx - 10) % 10;
      if (c < 8 && t > 0.14 && t < 0.86) return pane(f, 0.8, light, Math.floor(X / 10), (Y >> 6) * 64 + fl, zz);
      return L(f.wall, 0.94);
    }
    if (dx >= 104 && dx < 180) {
      if (dx < 106 || dx >= 178) return L(f.wallDk, 0.9);
      return zz % 5 < 2 ? L(f.trim, 1.04) : L(f.glass, 0.55);                          // louvre slats
    }
    if (dx >= 250) {
      if (t > 0.16 && t < 0.84) return X % 9 === 0 ? L(f.frame) : pane(f, 0.85, light, Math.floor(X / 27), (Y >> 6) * 64 + fl, zz);
      return L(f.wall, lz < 2 ? 0.9 : 1);
    }
    const joint = X % 24 === 0 || zz % Math.max(4, Math.round(floorPx / 2)) === 0;
    return L(f.wall, joint ? 0.9 : ((X >> 3) & 1) ? 1 : 0.985);
  }
  if (f.arcade) {
    // round granite columns through every storey, 8 m apart, lit from the left (free-standing under an eave)
    const c = (((X + 40) % 128) + 128) % 128;
    if (c < 12 && !EAVE && !FREE_COLS) return L(GRANITE_COL, (0.8 + 0.3 * Math.sin((Math.PI * (c + 0.5)) / 12) - (c > 8 ? 0.05 : 0)) * (zz < 4 ? 0.82 : 1));
    if (fl === 0 && ground) {
      // open arcade: shaded back wall with notice boards, timber-slat soffit
      if (t > 0.86) return L(TIMBER, ((X >> 1) & 1) ? 1 : 0.84);
      if (lz < 3) return L(f.wallDk, 0.72);
      const nb = ((X % 96) + 96) % 96;
      if (t > 0.36 && t < 0.6 && nb > 30 && nb < 58) return nb === 31 || nb === 57 || t < 0.38 || t > 0.58 ? L(hex('#6d6a64')) : L(hex('#ebe6d8'));
      return L(f.wall, 0.8);
    }
  }
  // columns (portico)
  if (f.columns && ((X % f.columns) + f.columns) % f.columns < 6) {
    const c = ((X % f.columns) + f.columns) % f.columns;
    return L(f.trim, c === 0 ? 0.85 : c === 5 ? 0.8 : 1);
  }
  // vertical accent strips (dorm stair cores; red banners on 文枢楼)
  if (f.accent && f.accentEvery && ((X % f.accentEvery) + f.accentEvery) % f.accentEvery < 14) {
    const c = ((X % f.accentEvery) + f.accentEvery) % f.accentEvery;
    if (f.bands) {
      if (zz < floorPx * 0.4 || zz > h - floorPx * 0.3) return L(f.glass, 0.8);
      return L(f.accent, c === 0 || c === 13 ? 0.8 : ((zz >> 3) & 1) && c > 4 && c < 9 ? 1.25 : 1);
    }
    if (t > 0.2 && t < 0.8 && c > 3 && c < 10) return pane(f, 0.75, light, Math.floor(X / f.accentEvery), (Y >> 6) * 64 + fl, zz); // stair-core window slot
    return L(f.accent, c === 0 || c === 13 ? 0.88 : 1);
  }
  if (f.fins && ((X % f.fins) + f.fins) % f.fins === 0) return L(f.trim);
  // shops / canteen: tall glass ground floor (+ striped awning for shops)
  if (fl === 0 && (f.groundGlass || f.awnings)) {
    if (f.awnings && t >= 0.72) {
      const seg = Math.floor(X / 96);
      const [a, c] = AWNINGS[hashInt(seg, 3, 5) % AWNINGS.length];
      if (t > 0.97) return L(a, 0.75);
      return L((Math.floor(X / 4) & 1) ? a : c);
    }
    if (t >= 0.05 && t < 0.72) {
      if (X % 24 === 0) return L(f.frame);
      return pane(f, 0.75 + ((X + zz) % 13 < 2 ? 0.3 : 0) + (t > 0.6 ? 0.1 : 0), light, Math.floor(X / 96), (Y >> 6) * 64 - 1, zz);
    }
    return L(f.wall);
  }
  // white ring bands round the drum, dark glass between; the top band is deep (it carries the name)
  if (f.rings && fl > 0) {
    const b0 = zz >= h - floorPx ? 0.35 : 0.55;
    if (t >= b0) return L(f.wall, t < b0 + 0.05 ? 0.84 : t > 0.95 ? 0.93 : 1);
    const c = ((X % 16) + 16) % 16;
    if (c === 0) return L(f.frame, 0.8);
    return pane(f, 0.6 + ((X + zz) % 13 < 2 ? 0.25 : 0), light, Math.floor(X / 16), (Y >> 6) * 64 + fl, zz);
  }
  if (f.slab) {
    const m = (X + 0.5) / PX_PER_M;
    for (const [a, b, k] of f.slab) {
      if (m < a || m >= b) continue;
      if (k === 'glass') {
        if (X % 12 === 0 || lz < 2) return L(f.frame, 0.62);
        return pane(f, 0.5 + 0.25 * (zz / h) + (((X >> 1) + zz) % 23 < 3 ? 0.4 : 0), light, Math.floor(X / 12), (Y >> 6) * 64 + fl, zz);
      }
      if (t < 0.2) return L(SLAB_ORANGE, t < 0.04 ? 0.84 : 1);                // orange spandrel band
      if (t > 0.86) return L(f.wall);
      const c = ((X % 24) + 24) % 24;
      return c < 2 ? L(f.wall, 0.95) : pane(f, 0.72 + ((X + zz) % 11 < 2 ? 0.3 : 0), light, Math.floor(X / 24), (Y >> 6) * 64 + fl, zz);
    }
    const c = ((X % 32) + 32) % 32;
    if (fl === 0 && t >= 0.06 && t < 0.86) return c < 2 ? L(f.frame, 0.6) : pane(f, 0.55, light, Math.floor(X / 32), (Y >> 6) * 64 - 1, zz);
    if (t >= f.winLo && t < f.winHi && ((c >= 4 && c < 13) || (c >= 15 && c < 24))) {
      if (t < f.winLo + 0.05) return L(f.trim);
      if (c === 4 || c === 23) return L(f.frame);
      return pane(f, 0.8 + (((X + zz) % 9) < 2 ? 0.3 : 0), light, Math.floor(X / 32), (Y >> 6) * 64 + fl, zz);
    }
    return L(f.wall, lz < 2 ? 0.94 : 1);
  }
  // full-height curtain wall (optionally with stone spandrel bands at each floor)
  if (f.curtain) {
    if (f.bands && t > 1 - f.bands) return L(f.wall, t > 0.97 ? 1.12 : ((X >> 4) & 1) ? 1 : 0.96);
    const per = f.winW + f.winGap;
    const c = ((X % per) + per) % per;
    if (c >= f.winW || lz < 2) return L(f.frame);
    if (f.branches && zz < h * 0.82) {
      // tree-like mullions: two diagonals rising from a foot every 7 m
      const u = ((X % 112) + 112) % 112, v = (zz % 112) * 0.55;
      if (Math.abs(u - 56 - v) < 1.6 || Math.abs(56 - u - v) < 1.6) return L(f.frame, 1.1);
    }
    const refl = ((X >> 1) + zz) % 23 < 3 ? 1.35 : 1;
    return pane(f, (0.82 + 0.25 * (zz / h)) * refl, light, Math.floor(X / per), (Y >> 6) * 64 + fl, zz);
  }
  if (f.balcony && !f.arcade) return dormTexel(f, X, Y, zz, lz, fl, floorPx, light, ground);
  // exposed balcony corridor: railing band + recessed shadowed wall with windows
  if (f.balcony) {
    if (lz < 2) return L(f.trim);                                        // slab edge
    if (f.arcade && t > 0.08 && t < 0.28 && hash2(Math.floor((X + 40) / 128), fl * 7 + (Y >> 7), 23) < 0.2) {
      // red slogan banner tied to the railing
      const bx = (((X + 40) % 128) + 128) % 128;
      if (bx > 18 && bx < 122) return (t > 0.13 && t < 0.23 && (X >> 1) % 4 !== 0 && ((X >> 3) & 1)) ? L(BANNER_TXT) : L(BANNER, t < 0.1 ? 0.85 : 1);
    }
    if (t < 0.3 && !EAVE) return (X % 3 === 0 && t > 0.08) ? L(f.wallDk, 0.95) : L(f.trim, t < 0.08 ? 0.92 : 1); // railing
    if (f.arcade && t > 0.88) return L(TIMBER, ((X >> 1) & 1) ? 1 : 0.84);                    // timber soffit
    const per = f.winW + f.winGap;
    const c = ((X % per) + per) % per;
    const lzB = Math.round(f.winLo * floorPx), lzT = Math.round(f.winHi * floorPx);
    if (c < f.winW && lz >= lzB && lz < lzT) return winPx(f, c, lzT - 1 - lz, f.winW, lzT - lzB, light, Math.floor(X / per), (Y >> 6) * 64 + fl, zz, 0.85);
    if (lz === lzB - 1 && c < f.winW) return L(f.trim, 0.9);                                     // sill
    return L(f.wallDk, t > 0.9 ? 0.8 : lz === lzT ? 0.84 : 0.92);          // recessed corridor wall
  }
  // horizontal ribbon windows
  if (f.ribbon) {
    if (t >= f.winLo && t < f.winHi) {
      const per = f.winW + f.winGap;
      if (((X % per) + per) % per >= f.winW) return L(f.frame);
      return pane(f, 0.85 + ((X + zz) % 17 < 2 ? 0.35 : 0), light, Math.floor(X / per / 3), (Y >> 6) * 64 + fl, zz);
    }
    return L(f.wall, lz < 2 ? 0.92 : 1);
  }
  // high window band (gym)
  if (f.highBand) {
    if (z > h * 0.62 && z < h * 0.86) {
      const per = f.winW + f.winGap;
      if (((X % per) + per) % per >= f.winW) return L(f.frame);
      return pane(f, 0.9 + (((X >> 1) + zz) % 19 < 2 ? 0.3 : 0), light, Math.floor(X / per / 4), (Y >> 6) * 64 - 2, zz);
    }
    return L(f.wall, ((X >> 3) & 1) ? 1 : 0.97);
  }
  // punched windows: framed openings with a sill and its drop shadow, a lintel shade, AC units and grilles where the
  // building has them
  const per = f.winW + f.winGap;
  const c = ((X % per) + per) % per;
  const idx = Math.floor(X / per), idy = (Y >> 6) * 64 + fl;
  const lzB = Math.round(f.winLo * floorPx), lzT = Math.round(f.winHi * floorPx);
  if (c < f.winW && lz >= lzB && lz < lzT) {
    const u = c, v = lzT - 1 - lz, wh = lzT - lzB;
    if (f.bars && fl < f.bars && u > 0 && u < f.winW - 1 && v > 0 && v < wh - 1 && (u % 3 === 1 || v % 6 === 3)) return L(GRILLE);
    return winPx(f, u, v, f.winW, wh, light, idx, idy, zz, hash2(idx, fl, 17) > 0.8 ? 1.15 : 1);
  }
  if (f.ac && f.winGap >= 11 && hash2(idx, idy, 61) < f.ac) {
    const a = acPx(c - f.winW - 2, lzB + 5 - lz, light);
    if (a !== null) return a;
  }
  if (c < f.winW || c === per - 1) {
    if (lz === lzB - 1) return L(f.trim, 1.02);                          // sill, a pixel wider than the opening
    if (lz === lzB - 2 && c < f.winW) return L(f.wallDk, 0.82);          // its shadow
    if (lz === lzT && c < f.winW) return L(f.wall, 0.86);                // lintel shade
  }
  return L(f.wall, lz < 2 ? 0.94 : 1);
}

// ------------------------------------------------------------------------------------------------ rooftops

interface RoofCtx {
  buf: Uint32Array; cw: number; top: number;
  mask: Uint8Array; H: Uint16Array; part: Uint8Array; fw: number; fh: number;
}

/** True if the w×d px box at (ox, oy) (+clear) lies on one flat roof level of one part. */
function fits(c: RoofCtx, ox: number, oy: number, w: number, d: number, clear: number): boolean {
  if (ox - clear < 0 || oy - clear < 0 || ox + w + clear >= c.fw || oy + d + clear >= c.fh) return false;
  const i0 = oy * c.fw + ox;
  if (!c.mask[i0]) return false;
  const h0 = c.H[i0], p0 = c.part[i0];
  for (let y = oy - clear; y <= oy + d + clear; y += 2) for (let x = ox - clear; x <= ox + w + clear; x += 2) {
    const i = y * c.fw + x;
    if (!c.mask[i] || c.H[i] !== h0 || c.part[i] !== p0) return false;
  }
  return true;
}

/** Darken roof pixels (a cast shadow). */
function shadowRect(c: RoofCtx, h0: number, x0: number, y0: number, w: number, d: number, k = 0.78) {
  for (let y = y0; y <= y0 + d; y++) for (let x = x0; x <= x0 + w; x++) {
    if (x < 0 || y < 0 || x >= c.fw || y >= c.fh || !c.mask[y * c.fw + x]) continue;
    const i = (y + c.top - h0) * c.cw + x;
    const v = c.buf[i];
    c.buf[i] = pack((v & 255) * k, ((v >> 8) & 255) * k, ((v >> 16) & 255) * k);
  }
}

/** A box standing on the roof: top face + south face (+ a door), with its shadow to the south-east. */
function roofBox(c: RoofCtx, h0: number, ox: number, oy: number, w: number, d: number, hh: number,
  topC: RGB, wallC: RGB, rim: RGB | null, door: RGB | null) {
  shadowRect(c, h0, ox + 3, oy + 3, w, d);
  for (let x = ox; x <= ox + w; x++) {
    for (let y = oy; y <= oy + d; y++) {
      const isRim = rim && (x === ox || x === ox + w || y === oy || y === oy + d);
      c.buf[(y + c.top - h0 - hh) * c.cw + x] = isRim ? pack(...rim!) : pack(...topC);
    }
    for (let k = 0; k < hh; k++) {
      const sy = oy + d + c.top - h0 - k;
      const dx = x - ox - w / 2;
      const isDoor = door && Math.abs(dx) <= 4 && k < Math.min(18, hh - 4);
      const shade = k === 0 ? 0.8 : k > hh - 3 ? 1.05 : 1;
      const col = isDoor ? door! : wallC;
      c.buf[sy * c.cw + x] = pack(col[0] * shade, col[1] * shade, col[2] * shade);
    }
  }
}

/** A low glazed skylight: frame, glass with a diagonal sheen, a 4 px upstand facing south, shadow to the south-east. */
function skylight(c: RoofCtx, h0: number, ox: number, oy: number, w: number, d: number) {
  shadowRect(c, h0, ox + 2, oy + 2, w, d, 0.85);
  const UP = 4;
  for (let x = ox; x <= ox + w; x++) {
    for (let y = oy; y <= oy + d; y++) {
      const rim = x === ox || x === ox + w || y === oy || y === oy + d;
      const bar = (x - ox) % 10 === 0;
      const sheen = ((x - ox) + (y - oy)) % 17 < 3;
      const col = rim ? hex('#e4e7e8') : bar ? hex('#9aa6ae') : sheen ? hex('#a8c6da') : hex('#5d7d96');
      c.buf[(y + c.top - h0 - UP) * c.cw + x] = pack(...col);
    }
    for (let k = 0; k < UP; k++) c.buf[(oy + d + c.top - h0 - k) * c.cw + x] = pack(...(k === 0 ? hex('#a3a9ad') : hex('#cfd3d5')));
  }
}

const LADDER = hex('#7d858c'), PIPE = hex('#c9ccce'), PIPE_DK = hex('#8f9597');
const VENT = hex('#c3c8cc'), VENT_DK = hex('#8a9196'), VENT_HI = hex('#eef1f3');

/** A turbine ventilator: short duct, then a dome of curved vanes catching the light from the top-left. */
function turbine(c: RoofCtx, h0: number, ox: number, oy: number) {
  shadowRect(c, h0, ox + 3, oy + 3, 7, 6, 0.8);
  const cx = ox + 4, cy = oy + 4;
  for (let z = 0; z < 4; z++) for (let xx = 1; xx < 8; xx++) c.buf[(cy + 3 + c.top - h0 - z) * c.cw + ox + xx] = pack(...(xx < 3 ? VENT_HI : xx > 5 ? VENT_DK : VENT));
  for (let yy = -4; yy <= 4; yy++) for (let xx = -4; xx <= 4; xx++) {
    const r = Math.hypot(xx, yy * 1.15);
    if (r > 4.2) continue;
    const vane = (Math.round(Math.atan2(yy, xx) * 3 + r) & 1) === 0;
    const col = xx + yy < -3 ? VENT_HI : vane ? VENT_DK : VENT;
    c.buf[(cy + yy + c.top - h0 - 7) * c.cw + cx + xx] = pack(...col);
  }
}

/** Stair housings, water tanks, solar heaters and AC units on flat roofs (deterministic per building). */
function rooftop(buf: Uint32Array, cw: number, mask: Uint8Array, H: Uint16Array, part: Uint8Array, roofs: RoofKind[],
  fw: number, fh: number, top: number, b: CampusBuilding, facades: Facade[]) {
  const c: RoofCtx = { buf, cw, top, mask, H, part, fw, fh };
  const seed = hashInt(Math.round(b.c[0]), Math.round(b.c[1]), 3);
  // bounding box per flat part
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; n: number }>();
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x;
    if (!mask[i] || roofs[part[i]] !== 'flat') continue;
    const bx = boxes.get(part[i]) ?? { x0: x, y0: y, x1: x, y1: y, n: 0 };
    bx.x0 = Math.min(bx.x0, x); bx.y0 = Math.min(bx.y0, y); bx.x1 = Math.max(bx.x1, x); bx.y1 = Math.max(bx.y1, y); bx.n++;
    boxes.set(part[i], bx);
  }
  for (const [k, bx] of boxes) {
    const areaM2 = bx.n / (PX_PER_M * PX_PER_M);
    if (areaM2 < 150) continue;
    const f = facades[k];
    const wide = bx.x1 - bx.x0 >= bx.y1 - bx.y0;
    const place = (fx: number, fy: number, w: number, d: number, clear: number): [number, number] | null => {
      const cx = Math.round(bx.x0 + (bx.x1 - bx.x0) * fx - w / 2), cy = Math.round(bx.y0 + (bx.y1 - bx.y0) * fy - d / 2);
      for (let r = 0; r <= 64; r += 8) for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        if (fits(c, cx + dx, cy + dy, w, d, clear)) return [cx + dx, cy + dy];
      }
      return null;
    };
    const h0 = (x: number, y: number) => H[y * fw + x];
    // 1) stair housings, spread along the long axis
    const nStairs = Math.max(1, Math.min(5, Math.round(areaM2 / (b.style === 'dorm' ? 600 : 900))));
    for (let s = 0; s < nStairs; s++) {
      const along = (s + 0.5) / nStairs;
      const at = place(wide ? along : 0.5, wide ? 0.45 : along, 64, 44, 6);
      if (!at) continue;
      const hh = h0(at[0], at[1]);
      roofBox(c, hh, at[0], at[1], 64, 44, 26, f.roofEdge, f.wall, f.trim, f.frame);
      // a louvre vent beside the door and a steel ladder up the east end to the housing's roof (water tank / antenna)
      const sy = at[1] + 44 + top - hh;
      for (let k = 12; k < 20; k++) for (let xx = at[0] + 8; xx < at[0] + 18; xx++) buf[(sy - k) * cw + xx] = k % 2 ? pack(...f.wallDk) : pack(...f.frame);
      for (let k = 1; k < 30; k++) {
        const y2 = sy - k;
        for (const xx of [at[0] + 54, at[0] + 58]) buf[y2 * cw + xx] = pack(...LADDER);
        if (k % 4 === 0) for (let xx = at[0] + 55; xx < at[0] + 58; xx++) buf[y2 * cw + xx] = pack(...LADDER);
      }
      if (hash2(seed, s, 31) < 0.6) {
        // a small cylindrical tank on the housing roof
        const tx = at[0] + 12, ty = at[1] + 10, base = at[1] + top - hh - 26;
        for (let yy = 0; yy < 14; yy++) for (let xx = 0; xx < 22; xx++) {
          const lit = 1.08 - xx / 40 - (yy === 0 || yy === 13 ? 0.08 : 0);
          buf[(base + ty - at[1] + yy - 10) * cw + tx + xx] = pack(192 * lit, 198 * lit, 202 * lit);
        }
        for (let xx = 0; xx < 22; xx++) for (let z = 0; z < 8; z++) {
          const lit = (1.02 - Math.abs(xx - 7) / 34) * (z === 0 ? 0.82 : 1);
          buf[(base + ty - at[1] + 4 - z) * cw + tx + xx] = pack(170 * lit, 176 * lit, 182 * lit);
        }
      }
    }
    // 2) dorm roofs: a row of solar water heaters along the north side
    if (b.style === 'dorm' || (b.style === 'outer' && hash2(seed, k, 21) < 0.7)) {
      const y = bx.y0 + 14;
      for (let x = bx.x0 + 20; x + 18 < bx.x1 - 20; x += 22) {
        if (!fits(c, x, y, 18, 26, 3)) continue;
        const hh = h0(x, y);
        shadowRect(c, hh, x + 2, y + 2, 18, 26, 0.82);
        for (let yy = 0; yy <= 26; yy++) for (let xx = 0; xx <= 18; xx++) {
          const tank = yy < 6;
          const lift = tank ? 12 : Math.round(10 - yy * 0.3);
          const col = tank ? (yy === 0 || yy === 5 ? hex('#c9ccd0') : hex('#eef0f2'))
            : (xx % 3 === 0 ? hex('#8fa7c4') : hex('#2f4a6e'));
          buf[(y + yy + top - hh - lift) * cw + x + xx] = pack(...col);
        }
      }
    }
    // 2b) rows of glazed skylights down the middle of teaching / lab / library / canteen roofs
    if (['teach', 'lab', 'library', 'dining'].includes(b.style) && areaM2 > 400) {
      const L = wide ? bx.x1 - bx.x0 : bx.y1 - bx.y0;
      const n = Math.min(14, Math.floor((L - 80) / 96));
      for (let s = 0; s < n; s++) {
        const along = (s + 0.5) / n;
        const w = wide ? 40 : 24, d = wide ? 24 : 40;
        const ox = Math.round(wide ? bx.x0 + 40 + (L - 80) * along - w / 2 : (bx.x0 + bx.x1) / 2 - w / 2);
        const oy = Math.round(wide ? (bx.y0 + bx.y1) / 2 - d / 2 : bx.y0 + 40 + (L - 80) * along - d / 2);
        if (!fits(c, ox, oy, w, d, 3)) continue;
        skylight(c, h0(ox, oy), ox, oy, w, d);
      }
    }
    // 3) a stainless water tank on teaching / lab roofs
    if ((b.style === 'teach' || b.style === 'lab' || b.style === 'library') && hash2(seed, k, 9) < 0.8) {
      const at = place(wide ? 0.82 : 0.5, wide ? 0.5 : 0.82, 22, 22, 4);
      if (at) {
        const hh = h0(at[0], at[1]);
        shadowRect(c, hh, at[0] + 4, at[1] + 4, 22, 22, 0.75);
        for (let yy = 0; yy <= 22; yy++) for (let xx = 0; xx <= 22; xx++) {
          const r = Math.hypot(xx - 11, yy - 11);
          if (r > 11) continue;
          const lit = 1.1 - (xx + yy) / 60;
          buf[(at[1] + yy + top - hh - 22) * cw + at[0] + xx] = pack(196 * lit, 202 * lit, 206 * lit);
        }
        for (let xx = 0; xx <= 22; xx++) for (let z = 0; z < 22; z++) {
          const r = Math.abs(xx - 11);
          if (r > 11) continue;
          const yy = Math.round(11 + Math.sqrt(121 - r * r));
          const lit = (1.05 - Math.abs(xx - 8) / 30) * (z % 6 === 0 ? 0.9 : 1);
          buf[(at[1] + yy + top - hh - z) * cw + at[0] + xx] = pack(176 * lit, 182 * lit, 188 * lit);
        }
      }
    }
    // 4) AC condenser arrays: big public buildings get rows of them on a steel frame, the rest a small cluster
    const big = ['teach', 'lab', 'library', 'dining', 'admin', 'sport', 'industry', 'glass', 'slab_white'].includes(b.style) ||
      ['canteen_round', 'podium', 'tower_white'].includes(f === F.canteen_round ? 'canteen_round' : f === F.podium ? 'podium' : '');
    const nAc = big ? 2 + (hashInt(seed, k, 11) % 3) : 1 + (hashInt(seed, k, 11) % 2);
    const per = big && areaM2 > 600 ? 6 : 3;
    for (let a = 0; a < nAc; a++) {
      const wA = per * 14 - 4;
      const at = place(0.15 + hash2(seed, k + a, 12) * 0.7, 0.2 + hash2(seed, k + a, 13) * 0.6, wA, 10, 4);
      if (!at) continue;
      const hh = h0(at[0], at[1]);
      if (per > 3) for (let xx = at[0] - 2; xx <= at[0] + wA + 2; xx++) for (const yy of [at[1] - 1, at[1] + 9]) {
        if (xx >= 0 && xx < fw && yy >= 0 && yy < fh && mask[yy * fw + xx]) buf[(yy + top - hh - 1) * cw + xx] = pack(...LADDER);   // frame rails
      }
      for (let u = 0; u < per; u++) {
        const ux = at[0] + u * 14;
        roofBox(c, hh, ux, at[1], 10, 7, 7, hex('#d6d8d6'), hex('#b4b8b8'), null, null);
        // fan grille
        for (let yy = 1; yy < 6; yy++) for (let xx = 2; xx < 8; xx++) {
          if (Math.hypot(xx - 5, yy - 3.5) < 2.6) buf[(at[1] + yy + top - hh - 7) * cw + ux + xx] = pack(80, 86, 92);
        }
      }
      // refrigerant pipes running off to the north
      for (let yy = at[1] - 14; yy < at[1]; yy++) {
        if (yy < 0 || !mask[yy * fw + at[0] + 4]) break;
        buf[(yy + top - hh - 1) * cw + at[0] + 4] = pack(...PIPE);
        buf[(yy + top - hh - 1) * cw + at[0] + 5] = pack(...PIPE_DK);
      }
    }
    // 5) turbine roof ventilators (排风帽) in a row: canteens, labs, halls, shops, off-campus blocks
    if ((['dining', 'lab', 'service', 'sport', 'industry', 'shop', 'outer', 'dorm', 'teach', 'library'].includes(b.style) ||
      f === F.canteen_round || f === F.tower_white) && areaM2 > 200) {
      const n = Math.min(8, 2 + Math.floor(areaM2 / 500));
      const row = 0.25 + hash2(seed, k, 41) * 0.5;
      for (let v = 0; v < n; v++) {
        const along = 0.15 + (0.7 * v) / Math.max(1, n - 1);
        const at = place(wide ? along : row, wide ? row : along, 8, 8, 3);
        if (!at) continue;
        turbine(c, h0(at[0], at[1]), at[0], at[1]);
      }
    }
  }
}

/**
 * Cut the sprite into depth-sorted pieces: one per footprint run per column, merged across columns while the
 * piece's depth stays within 6 px (else a slanted wall creeps the depth of a whole wing forward, and the plaques and
 * canopies on a recessed wall next to it sort behind the building).
 */
function cutPieces(mask: Uint8Array, H: Uint16Array, fw: number, fh: number, top: number, fy0: number): BuildingPiece[] {
  const done: BuildingPiece[] = [];
  let active: (BuildingPiece & { x1: number; lo: number })[] = [];
  for (let x = 0; x < fw; x++) {
    const runs: { t: number; b: number; depth: number }[] = [];
    let y = 0;
    while (y < fh) {
      if (!mask[y * fw + x]) { y++; continue; }
      let t = Infinity;
      while (y < fh && mask[y * fw + x]) { t = Math.min(t, y + top - H[y * fw + x]); y++; }
      runs.push({ t: Math.max(0, t - PARAPET_PX - UNIT_ROOM), b: y - 1 + top, depth: fy0 + y - 1 });
    }
    const next: (BuildingPiece & { x1: number; lo: number })[] = [];
    for (const r of runs) {
      const k = active.findIndex((p) => Math.max(p.depth, r.depth) - Math.min(p.lo, r.depth) <= 6 && r.t <= p.y + p.h && r.b >= p.y);
      if (k >= 0) {
        const p = active.splice(k, 1)[0];
        const y0 = Math.min(p.y, r.t), y1 = Math.max(p.y + p.h, r.b + 1);
        p.y = y0; p.h = y1 - y0; p.x1 = x; p.depth = Math.max(p.depth, r.depth); p.lo = Math.min(p.lo, r.depth);
        next.push(p);
      } else {
        next.push({ x: x, y: r.t, w: 1, h: r.b + 1 - r.t, depth: r.depth, x1: x, lo: r.depth });
      }
    }
    for (const p of active) done.push({ x: p.x, y: p.y, w: p.x1 - p.x + 1, h: p.h, depth: p.depth });
    active = next;
  }
  for (const p of active) done.push({ x: p.x, y: p.y, w: p.x1 - p.x + 1, h: p.h, depth: p.depth });
  return done;
}
