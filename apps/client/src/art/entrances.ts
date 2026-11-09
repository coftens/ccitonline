/**
 * Building entrances (from the pipeline's door finder, campus.json structures):
 *
 *   entrance   granite landing + steps on the ground in front of a door (a = outward normal, w = door width,
 *              v = 1 for a building's main door: wider, one more step)
 *   plaque     门牌: navy board, gold rim, the building's name in white pixel type — on the wall above a south door
 *              (h = mounting height, m) or on two stone posts beside any other door (v = 1)
 *   lib_south  图书馆南门: wide straight steps, the curved slab with LIBRARY on its fascia two storeys up,
 *              图 书 馆 in big characters on the rotunda's stone, a glass door canopy on slim columns
 *   lib_north  图书馆北门 (实拍): a stone entrance box in front of the drum, its louvred canopy, a 20-step stair
 *              down to 图文广场; from the south camera the box shows only its roof, faded when it hides the player
 *   gym_east   体育馆东门 (实拍): a half-ring canopy at 10 m on radial beams and two banded steel columns,
 *              straight steps across the front
 *   canteen1_west  一食堂西门 (实拍): wide steps, 天润楼 · 第一食堂 · 1st Canteen on the drum's top band
 *   canteen1_stair 一食堂南侧 (实拍): open stair with red and yellow risers between white cheek walls, brown
 *              steel pergola over the top
 *   canteen2_east  二食堂东门 (实拍): glass canopy on steel ribs hung from tie rods, steps, two planters
 *
 * Plaques with k = 'teach' are the teaching buildings' maroon door heads (实拍 教学楼D幢门头): a box over the
 * door with a round white badge and 教学楼X座 in white.
 *
 * Ground decals are flat sprites at DECAL depth (above the ground chunks, under everything that stands).
 */
import type { CampusStructure } from '@cziu/shared';
import { hex, type RGB } from './noise';
import { Pix, S, drawText, part, textPixels, type StructureArt, type StructurePart } from './pix';
import { HEIGHT_SCALE } from './buildings';
import { stair } from './terrain';

const DECAL = -450;
const GR = hex('#d7d2c6'), GR_J = hex('#bcb5a8'), GR_DK = hex('#a39c8f'), GR_HI = hex('#ebe7de'), CHEEK = hex('#c3bcae');
const MAT = hex('#5a524c'), MAT_HI = hex('#6e655d');
const NAVY = hex('#24467d'), NAVY_DK = hex('#152d55'), GOLD = hex('#dcb65c'), PAPER = hex('#f6f2e6');
const POST = hex('#a29d94'), POST_DK = hex('#7b766e');
const STONE = hex('#dfe2e3'), STONE_DK = hex('#b7bdc1'), INK = hex('#3a3f46');
const SLAB = hex('#f3f4f3'), SLAB_RIM = hex('#fbfbfa');
const STEEL = hex('#7f8a93'), GLASS_TOP = hex('#b7cdd8'), GLASS_HI = hex('#e2eef4');
const MAROON = hex('#7a3355'), MAROON_HI = hex('#93496d'), MAROON_DK = hex('#4f1f37'), WHITE = hex('#fbfaf7');
const RING = hex('#f4f5f4'), RING_FACE = hex('#e3e6e7'), RING_IN = hex('#b9bec2');
const SILVER = hex('#c9ced2'), SILVER_DK = hex('#8e979e'), SILVER_HI = hex('#eef1f3');
const RISER_RED = hex('#c8483a'), RISER_YEL = hex('#e2b13e'), TREAD = hex('#c9c6bf');
const TREAD_RED = hex('#d98a7c'), TREAD_YEL = hex('#e8cf8a');
const CHEEK_W = hex('#f2f2ef'), CHEEK_WD = hex('#d5d6d2');
const RUST = hex('#7a4a2e'), RUST_DK = hex('#53321f'), RUST_HI = hex('#9a6442');
const SIGN_RED = hex('#c3302a');
const POT = hex('#e8e6e0'), POT_DK = hex('#b9b5ab'), LEAF = hex('#4f8a3c'), LEAF_DK = hex('#356628'), LEAF_HI = hex('#78b055');

/** height in world px of z metres (same projection as the buildings) */
const zpx = (z: number) => Math.round(z * HEIGHT_SCALE * S);

/** Flat ground sprite over a metre-space bbox; fn(u, v) gives the colour at a world point (null = transparent). */
function decal(x0: number, y0: number, x1: number, y1: number, fn: (wx: number, wy: number) => RGB | null): StructurePart {
  const X0 = Math.floor(x0 * S), Y0 = Math.floor(y0 * S);
  const p = new Pix(Math.ceil(x1 * S) - X0 + 1, Math.ceil(y1 * S) - Y0 + 1);
  for (let py = 0; py < p.h; py++) for (let px = 0; px < p.w; px++) {
    const c = fn((X0 + px + 0.5) / S, (Y0 + py + 0.5) / S);
    if (c) p.set(px, py, c);
  }
  return { canvas: p.canvas(), x: X0, y: Y0, depth: DECAL };
}

/**
 * Landing + steps in front of a wall point (x, y), outward normal (nx, ny): `landing` m of granite slabs (with a
 * ribbed mat in front of the door), then `steps` treads going down and away, cheek walls at both ends.
 * `back` extends the landing behind the wall line (hidden under the building, fills curved walls).
 */
function steps(x: number, y: number, nx: number, ny: number, W: number, landing: number, n: number, tread: number, doorW: number, back = 0.1): StructurePart {
  const tx = -ny, ty = nx, D = landing + n * tread;
  const cs = [[-W / 2, -back], [W / 2, -back], [-W / 2, D], [W / 2, D]].map(([u, v]) => [x + tx * u + nx * v, y + ty * u + ny * v]);
  const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
  return decal(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (wx, wy) => {
    const dx = wx - x, dy = wy - y;
    const u = dx * tx + dy * ty, v = dx * nx + dy * ny;
    if (Math.abs(u) > W / 2 || v < -back || v > D) return null;
    if (v < landing) {
      if (Math.abs(u) < doorW * 0.4 && v > 0.1 && v < 0.85) return (Math.floor((u + 50) * 8) & 1) ? MAT : MAT_HI;
      const ju = (u + 100) % 0.8, jv = (v + 100) % 0.8;
      if (landing - v < 1 / S) return GR_HI;                                   // first nosing
      return ju < 0.07 || jv < 0.07 ? GR_J : GR;
    }
    if (Math.abs(u) > W / 2 - 0.3) return CHEEK;
    const l = (v - landing) % tread;
    return l < 1.5 / S ? GR_DK : tread - l < 1 / S ? GR_HI : GR;              // shadow under each drop, light nosing
  });
}

function entrance(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI / 2, main = s.v === 1, w = s.w ?? 3;
  return { parts: [steps(s.x, s.y, Math.cos(a), Math.sin(a), w + (main ? 2.4 : 1.4), main ? 1.6 : 1.1, main ? 3 : 2, 0.38, w)], solids: [] };
}

/** The round white badge of the teaching buildings' door heads, centred at (cx, cy). */
function badge(p: Pix, cx: number, cy: number) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const r2 = dx * dx + dy * dy;
    if (r2 <= 18) p.set(cx + dx, cy + dy, r2 >= 13 ? WHITE : r2 <= 2 ? WHITE : MAROON_HI, r2 >= 13 && dy > 1 ? 0.9 : 1);
  }
}

/** The board: navy with a gold inner rim (k = 'teach': maroon, white rim, the badge), the name in white. */
function paintBoard(p: Pix, ox: number, oy: number, text: string, bw: number, bh: number, k?: string) {
  const teach = k === 'teach';
  const bg = teach ? MAROON : NAVY, dk = teach ? MAROON_DK : NAVY_DK, rim = teach ? WHITE : GOLD;
  p.rect(ox, oy, bw, bh, bg);
  p.rect(ox, oy + bh - 2, bw, 2, dk);
  p.rect(ox + 2, oy + 2, bw - 4, 1, rim);
  p.rect(ox + 2, oy + bh - 4, bw - 4, 1, rim);
  p.rect(ox + 2, oy + 2, 1, bh - 5, rim);
  p.rect(ox + bw - 3, oy + 2, 1, bh - 5, rim);
  const sh = teach ? 6 : 0;
  if (teach) badge(p, ox + 10, oy + Math.floor((bh - 2) / 2));
  const t = textPixels(text);
  const x0 = ox + sh + Math.round((bw - t.w) / 2), y0 = oy + Math.round((bh - 2 - t.h) / 2) + 1;
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.set(x0 + x + 1, y0 + y + 1, dk);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.set(x0 + x, y0 + y, PAPER);
}

/** Board size for a name. */
function boardSize(text: string, k?: string): [number, number] {
  return [Math.max(28, textPixels(text).w + 10 + (k === 'teach' ? 14 : 0)), 18];
}

/** A post sign: the board on two stone posts, standing on the ground at (x, y). */
export function postSign(text: string, x: number, y: number, k?: string): StructureArt {
  const [bw, bh] = boardSize(text, k);
  const PH = 16;
  const p = new Pix(bw + 2, bh + PH + 2);
  const px = [6, bw - 7];
  for (const cx of px) {
    p.rect(1 + cx - 1, 1 + bh, 3, PH, POST);
    p.rect(1 + cx + 1, 1 + bh, 1, PH, POST_DK);
    p.rect(1 + cx - 2, bh + PH - 1, 5, 2, POST_DK);
  }
  paintBoard(p, 1, 1, text, bw, bh, k);
  p.outline();
  const half = (bw / 2 - 6) / S;
  return {
    parts: [part(p, p.w / 2, bh + PH + 1, x, y, y)],
    solids: [[x - half - 0.15, y - 0.2, x - half + 0.15, y + 0.05], [x + half - 0.15, y - 0.2, x + half + 0.15, y + 0.05]],
  };
}

/**
 * 教学楼 door head (实拍 教学楼D幢门头): a maroon box over the door — top face, then the front with the round
 * white badge and the name in white — its underside a little below the top of the door storey.
 */
function teachHead(s: CampusStructure): StructureArt {
  const text = s.text ?? '';
  const bw = Math.max(textPixels(text).w + 30, Math.round((s.w ?? 3) * S) + 24);
  const TOP = 8, FH = 19;                       // top face (≈ 0.5 m deep) and front face (≈ 2 m tall), px
  const p = new Pix(bw + 2, TOP + FH + 2);
  const ox = 1, oy = 1;
  p.rect(ox, oy, bw, TOP, MAROON_HI);
  p.rect(ox, oy, bw, 1, MAROON_HI, 1.12);
  p.rect(ox, oy + TOP, bw, FH, MAROON);
  p.rect(ox, oy + TOP, bw, 1, MAROON_HI, 1.06);
  p.rect(ox, oy + TOP + FH - 2, bw, 2, MAROON_DK);
  badge(p, ox + 11, oy + TOP + 8);
  drawText(p, text, ox + bw / 2 + 7, oy + TOP + 9, WHITE, MAROON_DK);
  p.outline(hex('#3a1426'));
  const z0 = (s.h ?? 3.5) * 0.8;
  return { parts: [part(p, p.w / 2, oy + TOP + FH + zpx(z0), s.x, s.y + 0.5, s.y + 0.5)], solids: [] };
}

function plaque(s: CampusStructure): StructureArt {
  const text = s.text ?? '';
  if (s.v === 1) return postSign(text, s.x, s.y, s.k);
  if (s.k === 'teach') return teachHead(s);
  // on the wall: just above the door canopy, a hair in front of the wall so it sorts over the building
  const [bw, bh] = boardSize(text);
  const p = new Pix(bw + 2, bh + 2);
  paintBoard(p, 1, 1, text, bw, bh);
  p.outline();
  return { parts: [part(p, p.w / 2, bh + 1 + zpx(s.h ?? 3.5), s.x, s.y, s.y)], solids: [] };
}

/** Pixel text scaled k× (chunky big characters), centred at (cx, cy) in the buffer. */
export function bigText(p: Pix, text: string, cx: number, cy: number, k: number, c: RGB, shadow?: RGB) {
  const t = textPixels(text);
  const x0 = Math.round(cx - (t.w * k) / 2), y0 = Math.round(cy - (t.h * k) / 2);
  for (const [col, off] of shadow ? [[shadow, 1], [c, 0]] as const : [[c, 0]] as const) {
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
      if (t.on[y * t.w + x]) p.rect(x0 + x * k + off, y0 + y * k + off, k, k, col);
    }
  }
}

/**
 * 图书馆南门 under the rotunda (720 / photos: 图书馆南门). s = the wall point on the rotunda's south axis,
 * d = rotunda radius (m). Wide straight granite steps across the front; two storeys up a curved slab follows the
 * drum with LIBRARY on its fascia; above it 图 书 馆 spaced across the stone; a glass canopy on two slim
 * columns over the doors.
 */
function libSouth(s: CampusStructure): StructureArt {
  const R = s.d ?? 22.3, cx = s.x, cy = s.y - R;
  const parts: StructurePart[] = [];
  // steps: landing hugs the drum (extends back under it), then five treads, 30 m wide
  parts.push(steps(s.x, s.y, 0, 1, 30, 2.4, 5, 0.38, s.w ?? 8, 7));
  // slab + lettering, painted against the drum
  const Z = zpx(8.4), SL = 2.4, FAS = 11, A = 0.6;
  const xL = Math.floor((cx - (R + SL) * Math.sin(A)) * S), xR = Math.ceil((cx + (R + SL) * Math.sin(A)) * S);
  const Zc = zpx(13.4);
  const top = Math.floor((cy + R * Math.cos(A)) * S) - Zc - 30, bot = Math.ceil((cy + R + SL) * S) - Z + FAS + 2;
  const p = new Pix(xR - xL + 2, bot - top + 2);
  const at = (X: number, Y: number, c: RGB, k = 1) => p.set(X - xL + 1, Y - top + 1, c, k);
  for (let X = xL; X <= xR; X++) {
    const dx = (X + 0.5) / S - cx;
    if (Math.abs(dx) > (R + SL) * Math.sin(A)) continue;
    const yo = cy + Math.sqrt((R + SL) ** 2 - dx * dx);
    const yi = Math.abs(dx) < R ? cy + Math.sqrt(R * R - dx * dx) : yo - SL;
    // top face of the slab (seen from above), light at the rim
    for (let Y = Math.round(yi * S) - Z; Y <= Math.round(yo * S) - Z; Y++) at(X, Y, Y > Math.round(yo * S) - Z - 2 ? SLAB_RIM : SLAB);
    // fascia: white band with a shaded underside
    const f0 = Math.round(yo * S) - Z + 1;
    for (let k = 0; k < FAS; k++) at(X, f0 + k, k >= FAS - 2 ? STONE_DK : SLAB_RIM, k >= FAS - 2 ? 0.8 : 0.97);
  }
  // LIBRARY on the fascia, letters spaced, following the curve
  const lt = textPixels('L I B R A R Y');
  const lx0 = Math.round(cx * S - lt.w / 2);
  for (let x = 0; x < lt.w; x++) {
    const X = lx0 + x, dx = (X + 0.5) / S - cx;
    const f0 = Math.round((cy + Math.sqrt((R + SL) ** 2 - dx * dx)) * S) - Z + 1;
    for (let y = 0; y < lt.h; y++) if (lt.on[y * lt.w + x]) at(X, f0 - 2 + y, INK);
  }
  // 图 书 馆 on the drum above the slab, big and widely spaced
  const yc = Math.round(s.y * S) - Zc;
  ['图', '书', '馆'].forEach((ch, i) => bigText(p, ch, cx * S - xL + 1 + (i - 1) * 68, yc - top + 1, 2, INK, STONE_DK));
  p.outline(hex('#767c82'));
  // sorts in front of the door canopy below it (the slab reaches further out)
  parts.push({ canvas: p.canvas(), x: xL - 1, y: top - 1, depth: Math.round((s.y + SL) * S) });

  // glass door canopy on two slim columns, 1.8 m out
  const CW = 8, CD = 1.6, Zg = zpx(3.8);
  const q = new Pix(Math.round(CW * S) + 4, Math.round(CD * S) + Zg + 6);
  const gx0 = 2, gy0 = 2;
  q.rect(gx0, gy0, Math.round(CW * S), Math.round(CD * S), GLASS_TOP);
  for (let x = 0; x < Math.round(CW * S); x += 12) q.rect(gx0 + x, gy0, 1, Math.round(CD * S), STEEL);
  q.rect(gx0, gy0, Math.round(CW * S), 1, GLASS_HI);
  q.rect(gx0, gy0 + Math.round(CD * S), Math.round(CW * S), 3, STEEL);
  for (const cxp of [gx0 + 10, gx0 + Math.round(CW * S) - 12]) {
    q.rect(cxp, gy0 + Math.round(CD * S) + 3, 2, Zg - 3, STEEL);
    q.rect(cxp, gy0 + Math.round(CD * S) + 3, 1, Zg - 3, GLASS_HI, 0.9);
  }
  q.outline(hex('#4a525a'));
  parts.push(part(q, q.w / 2, gy0 + Math.round(CD * S) + Zg + 3, s.x, s.y + CD, s.y + CD));
  // name plaque on posts at the east end of the steps
  const sign = postSign(s.text ?? '图书馆', s.x + 11, s.y + 4.6);
  parts.push(...sign.parts);
  const colX = (CW / 2) - 10 / S;
  return {
    parts,
    solids: [[s.x - colX - 0.15, s.y + CD - 0.15, s.x - colX + 0.15, s.y + CD + 0.1], [s.x + colX - 0.15, s.y + CD - 0.15, s.x + colX + 0.15, s.y + CD + 0.1], ...sign.solids],
  };
}

export type Box = [number, number, number, number];

export const sh = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

function bounds(pts: [number, number][]): Box {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A pixel buffer addressed in world px (free origin), for parts that are drawn in projection. */
export class Canvas {
  readonly p: Pix;
  constructor(readonly X0: number, readonly Y0: number, X1: number, Y1: number) {
    this.p = new Pix(X1 - X0 + 1, Y1 - Y0 + 1);
  }
  set(X: number, Y: number, c: RGB, k = 1) {
    this.p.set(X - this.X0, Y - this.Y0, c, k);
  }
  /** vertical run at world (x, y) from height z0 to z1 (m) */
  vert(x: number, y: number, z0: number, z1: number, c: RGB, k = 1) {
    const X = Math.round(x * S), Yg = Math.round(y * S);
    for (let Y = Yg - zpx(z1); Y <= Yg - zpx(z0); Y++) this.set(X, Y, c, k);
  }
  /** horizontal surface at height z: fn(world x, world y) gives the colour (null = nothing there) */
  flat(z: number, fn: (wx: number, wy: number) => RGB | null) {
    const p = this.p;
    for (let py = 0; py < p.h; py++) for (let px = 0; px < p.w; px++) {
      const c = fn((this.X0 + px + 0.5) / S, (this.Y0 + py + 0.5 + zpx(z)) / S);
      if (c) p.set(px, py, c);
    }
  }
  done(depthM: number, outline?: RGB, fade = false): StructurePart {
    if (outline) this.p.outline(outline);
    return { canvas: this.p.canvas(), x: this.X0, y: this.Y0, depth: Math.round(depthM * S), ...(fade ? { fade } : {}) };
  }
}

/** World px rectangle that holds the projection of a world-metre box from height z0 up to z1. */
export function canvasFor(b: Box, z0: number, z1: number, pad = 2): Canvas {
  return new Canvas(Math.floor(b[0] * S) - pad, Math.floor(b[1] * S) - zpx(z1) - pad, Math.ceil(b[2] * S) + pad, Math.ceil(b[3] * S) - zpx(z0) + pad);
}

/** granite stair colours */
export const GRANITE = { tread: GR, nose: GR_HI, riser: GR_DK, joint: GR_J, cheekTop: GR_HI, cheekFace: CHEEK, mat: MAT, matHi: MAT_HI };

/**
 * 图书馆北门 (实拍 图书馆北侧 + 用户：门在二楼): the doors are a storey up. A 34 m wide stair of 28 risers climbs from
 * 图文广场 to an 8 m terrace at 4.2 m, cheek walls both sides; on the terrace a stone entrance box (24 × 6 m, 8 m tall)
 * with a louvred canopy along its top front. People walking up are drawn lifted (elevation zone). From the south
 * camera the box shows only its roof — behind the library, faded when it hides the player.
 */
function libNorth(s: CampusStructure): StructureArt {
  const LIFT = 4.2, TER = 8, N = 28, TR = 0.32, SW = 34, BW = 24, BD = 6, BH = 8, CAN = 1.4;
  const st = stair({ x: s.x, y: s.y, nx: 0, ny: -1, w: SW, land: TER, n: N, rise: LIFT / N, tread: TR, cheek: 0.6, cheekH: 1.0, door: 0, colors: GRANITE });
  const parts: StructurePart[] = [st.part];
  const fy = s.y - BD, BZ = LIFT + BH;                       // the box's front, where the doors are; its roof
  const x0 = s.x - BW / 2, x1 = s.x + BW / 2;
  const c = canvasFor([x0, fy - CAN, x1, s.y], BZ, BZ);
  c.flat(BZ, (wx, wy) => {
    if (wx < x0 || wx > x1 || wy > s.y || wy < fy - CAN) return null;
    if (wy < fy) {                                           // canopy: E–W fins
      if (wx < x0 + 1.5 || wx > x1 - 1.5) return null;
      const r = Math.floor((wy - (fy - CAN)) * S);
      return r === 0 ? GR_HI : r % 3 === 2 ? STONE_DK : STONE;
    }
    const e = Math.min(wx - x0, x1 - wx, wy - fy, s.y - wy);
    if (e < 0.6) return e < 1 / S ? GR_HI : GR;              // coping
    if (e < 0.6 + 1.5 / S) return GR_DK;                     // its shadow on the roof
    return (wx - x0) % 2 < 0.07 || (wy - fy) % 2 < 0.07 ? STONE_DK : sh(STONE_DK, 1.07);
  });
  parts.push(c.done(s.y, hex('#6f757b'), true));
  const solids: Box[] = [...st.solids, [x0, fy, x0 + 0.6, s.y], [x1 - 0.6, fy, x1, s.y]];
  // plaques on posts either side of the stair foot
  const foot = s.y - TER - N * TR - 1.2;
  for (const dx of [-SW / 2 + 1, SW / 2 - 1]) {
    const sign = postSign(s.text ?? '图书馆', s.x + dx, foot);
    parts.push(...sign.parts);
    solids.push(...sign.solids);
  }
  return { parts, solids, elev: [st.zone] };
}

/**
 * 行政楼东门 (实拍 行政楼东侧): a broad granite stair (12 risers, 1.8 m) up to the doors under the big roof, cheek
 * walls; its south cheek is the side the camera sees. Name plaque at the foot.
 */
function adminEast(s: CampusStructure): StructureArt {
  const a = s.a ?? 0, nx = Math.cos(a), ny = Math.sin(a), w = (s.w ?? 8) + 8, N = 12, TR = 0.34, LAND = 2.4;
  const st = stair({ x: s.x, y: s.y, nx, ny, w, land: LAND, n: N, rise: 0.15, tread: TR, cheek: 0.5, cheekH: 0.9, door: s.w ?? 8, colors: GRANITE });
  const [sx, sy] = sideward(nx, ny), L = LAND + N * TR;
  const sign = postSign(s.text ?? '行政楼', s.x + nx * (L + 1.2) + sx * (w / 2 + 1), s.y + ny * (L + 1.2) + sy * (w / 2 + 1));
  return { parts: [st.part, ...sign.parts], solids: [...st.solids, ...sign.solids], elev: [st.zone] };
}

/**
 * 体育馆东门 (实拍 体育馆东侧): a half ring (r = d, default 9 m) at 10 m on radial beams that run back into the hall,
 * a smaller inner arc, two banded steel columns; under it a granite landing and three straight steps across the front.
 */
function gymEast(s: CampusStructure): StructureArt {
  const a = s.a ?? 0, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
  const R = s.d ?? 9, Z = 10, FAS = 1.1, RW = 0.7, BEAM = 0.34, R2 = 0.45 * R;
  // The photo's ring is recessed into the curved facade beside the glass tower.
  // Its north end meets the wall 3 m behind the door's convex point; 1.2 m left
  // that end floating outside the wall and pushed the columns too far forward.
  const IN = 3.0, ox = s.x - nx * IN, oy = s.y - ny * IN;
  const W = (u: number, v: number): [number, number] => [ox + tx * u + nx * v, oy + ty * u + ny * v];
  const UV = (wx: number, wy: number): [number, number] => {
    const dx = wx - ox, dy = wy - oy;
    return [dx * tx + dy * ty, dx * nx + dy * ny];
  };
  const parts: StructurePart[] = [];
  // 实拍 体育馆东侧: a granite landing out to the columns, then straight steps right across the front
  const LAND = 0.8 * R * Math.cos(0.66) + 0.9, STEP = 0.5, NSTEP = 3, HW = R + 0.4;
  const gb = bounds([W(-HW, -0.5), W(HW, -0.5), W(-HW, LAND + NSTEP * STEP), W(HW, LAND + NSTEP * STEP)]);
  const mat = (s.w ?? 6) * 0.4;
  parts.push(decal(gb[0], gb[1], gb[2], gb[3], (wx, wy) => {
    const [u, v] = UV(wx, wy);
    if (v < -0.5 || Math.abs(u) > HW || v > LAND + NSTEP * STEP) return null;
    if (v > LAND) {
      const l = (v - LAND) % STEP;
      return l < 1.5 / S ? GR_DK : STEP - l < 1 / S ? GR_HI : GR;
    }
    if (Math.abs(u) < mat && v > IN + 0.1 && v < IN + 1) return (Math.floor((u + 50) * 8) & 1) ? MAT : MAT_HI;
    return ((u + 60) % 1.5) < 0.07 || (v % 1.5) < 0.07 ? GR_J : GR;
  }));

  // the ring, beams and inner arc, one sprite in front of everything under it
  const c = canvasFor(bounds([W(-R - 0.5, -0.5), W(R + 0.5, -0.5), W(-R - 0.5, R + 0.5), W(R + 0.5, R + 0.5)]), Z - FAS, Z);
  const dth = 0.4 / (R * S);
  const arc = (r: number, f: (u: number, v: number, nxw: number, nyw: number) => void) => {
    for (let th = -Math.PI / 2; th <= Math.PI / 2; th += dth) {
      const su = Math.sin(th), cv = Math.cos(th);
      f(r * su, r * cv, tx * su + nx * cv, ty * su + ny * cv);
    }
  };
  // 1. what lies behind the tops: the ring's inner face where it looks south, the inner arc's front, beam sides
  arc(R - RW, (u, v, _nxw, nyw) => { if (nyw < -0.02) c.vert(...W(u, v), Z - FAS, Z, RING_IN); });
  arc(R2, (u, v, nxw, nyw) => { if (nyw > 0.02) c.vert(...W(u, v), Z - 0.5, Z, RING_FACE, 0.92 - 0.1 * nxw); });
  const C0 = -0.5 * R;
  const beams = [-72, -48, -24, 0, 24, 48, 72].map((d) => {
    const th = (d * Math.PI) / 180, ex = R * Math.sin(th), ey = R * Math.cos(th) - C0, L = Math.hypot(ex, ey);
    return { ex: ex / L, ey: ey / L, L };
  });
  for (const b of beams) {
    let ou = b.ey, ov = -b.ex;                               // the side whose face looks south
    if (ty * ou + ny * ov < 0) { ou = -ou; ov = -ov; }
    if (ty * ou + ny * ov < 0.05) continue;
    for (let l = 0; l < b.L; l += 0.5 / S) {
      const u = b.ex * l + (ou * BEAM) / 2, v = C0 + b.ey * l + (ov * BEAM) / 2;
      if (v >= 0 && Math.hypot(u, v) < R - RW) c.vert(...W(u, v), Z - 0.55, Z, RING_IN, 1.05);
    }
  }
  // 2. the tops at Z
  c.flat(Z, (wx, wy) => {
    const [u, v] = UV(wx, wy);
    if (v < 0) return null;
    const r = Math.hypot(u, v);
    if (r <= R && r >= R - RW) return r > R - 1.2 / S ? sh(RING, 1.03) : RING;
    if (Math.abs(r - R2) < 0.2) return RING;
    if (r < R && beams.some((b) => {
      const along = u * b.ex + (v - C0) * b.ey;
      return along > 0 && Math.abs(u * b.ey - (v - C0) * b.ex) < BEAM / 2;
    })) return sh(RING, 0.96);
    return null;
  });
  // 3. the ring's outer face where it looks south, lit from the west, a shadow line along its underside
  let southmost = s.y;
  arc(R, (u, v, nxw, nyw) => {
    const [x, y] = W(u, v);
    southmost = Math.max(southmost, y);
    if (nyw <= 0.02) return;
    c.vert(x, y, Z - FAS, Z, RING_FACE, 0.94 - 0.1 * nxw);
    c.vert(x, y, Z - FAS, Z - FAS + 0.12, RING_IN);
  });
  parts.push(c.done(southmost + 0.2, hex('#727a80')));

  // two steel columns with bands, under the ring's front
  const solids: Box[] = [];
  for (const th of [-0.66, 0.66]) {
    const [gx, gy] = W(0.8 * R * Math.sin(th), 0.8 * R * Math.cos(th));
    const H = zpx(Z - FAS), q = new Pix(11, H + 3);
    for (let y = 0; y < H; y++) {
      const band = (H - y) % zpx(1.6) < 2;
      for (let x = 0; x < 9; x++) {
        const k = 0.78 + 0.32 * Math.sin((Math.PI * (x + 0.5)) / 9) - (x > 6 ? 0.08 : 0);
        q.set(1 + x, 1 + y, band ? SILVER_DK : x === 2 ? SILVER_HI : SILVER, k);
      }
    }
    q.rect(0, H, 11, 2, GR_DK);
    q.outline(hex('#5d656c'));
    parts.push(part(q, 5.5, H + 1, gx, gy, gy));
    solids.push([gx - 0.3, gy - 0.25, gx + 0.3, gy + 0.1]);
  }
  const [px, py] = W(HW + 0.9, LAND - 0.6);                 // on the landing, just south of the steps
  const sign = postSign(s.text ?? '体育馆', px, py);
  parts.push(...sign.parts);
  solids.push(...sign.solids);
  return { parts, solids };
}

/** Unit vector along the wall pointing the camera's way (south; east for a north/south wall). */
function sideward(nx: number, ny: number): [number, number] {
  const sx = -ny, sy = nx;
  return sy < -1e-6 || (Math.abs(sy) <= 1e-6 && sx < 0) ? [-sx, -sy] : [sx, sy];
}

/**
 * 一食堂西门 (实拍 一食堂西侧): wide steps up to the glass ground floor, and on the drum's deep top band
 * 天润楼 (red) · 第一食堂 · 1st Canteen — on the south arc (in reality on the west), where the camera can read it.
 * d = drum radius.
 */
function canteen1West(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI, nx = Math.cos(a), ny = Math.sin(a);
  const R = s.d ?? 25, cx = s.x - nx * R, cy = s.y - ny * R;
  const parts: StructurePart[] = [steps(s.x, s.y, nx, ny, 16, 2.4, 3, 0.38, s.w ?? 6, 4)];
  const Zc = 13.4, mid = cx + R * Math.cos(Math.PI * 0.53);       // just west of due south: the flattest arc
  const glyphs: { ch: string; k: number; c: RGB; w: number }[] = [];
  const items: [string, number, RGB][] = [['天润楼', 2, SIGN_RED], ['第一食堂', 1, INK], ['1st Canteen', 1, INK]];
  items.forEach(([t, k, col], i) => {
    for (const ch of t) glyphs.push({ ch, k, c: col, w: ch === ' ' ? 4 : (textPixels(ch).w - 2) * k });
    if (i < items.length - 1) glyphs.push({ ch: ' ', k: 1, c: INK, w: 12 });
  });
  const TW = glyphs.reduce((n, g) => n + g.w, 0);
  const X0 = Math.round(mid * S - TW / 2);
  const rowAt = (X: number) => {
    const dx = (X + 0.5) / S - cx;
    return Math.round((cy + Math.sqrt(Math.max(0, R * R - dx * dx))) * S) - zpx(Zc);
  };
  const rows = [rowAt(X0), rowAt(X0 + TW), rowAt(Math.round(mid * S))];
  const c = new Canvas(X0 - 4, Math.min(...rows) - 20, X0 + TW + 4, Math.max(...rows) + 20);
  let X = X0;
  for (const g of glyphs) {
    if (g.ch !== ' ') bigText(c.p, g.ch, X + g.w / 2 - c.X0, rowAt(Math.round(X + g.w / 2)) - c.Y0, g.k, g.c, CHEEK_WD);
    X += g.w;
  }
  parts.push(c.done(cy + R + 1.5));
  const [sx, sy] = sideward(nx, ny);
  const sign = postSign(s.text ?? '第一食堂', s.x + nx * 2.2 + sx * 9.4, s.y + ny * 2.2 + sy * 9.4);
  parts.push(...sign.parts);
  return { parts, solids: sign.solids };
}

/**
 * 一食堂南侧 (实拍 一食堂东南侧 + 卫星): an open stair against a south wall — 16 risers, red below and yellow above,
 * between white cheek walls, a landing at the top, a brown steel pergola over it on two posts.
 */
function canteen1Stair(s: CampusStructure): StructureArt {
  if (Math.sin(s.a ?? Math.PI / 2) < 0.6) return entrance(s);   // drawn for a south wall only
  const SW = 6.4, N = 16, RISE = 0.18, TR = 0.3, TOP = 1.4, CHK = 0.4, PAR = 1.0;
  const PZ = 7.6, PD = 4.6, PW = SW + 1.4;
  const top = s.y + TOP, foot = top + N * TR, x0 = s.x - SW / 2, x1 = s.x + SW / 2;
  const stepOf = (y: number) => Math.min(N - 1, Math.floor((foot - y) / TR));
  const c = canvasFor([s.x - PW / 2 - 0.5, s.y, s.x + PW / 2 + 0.5, foot], 0, PZ + 0.4);
  // stair and cheeks, swept north → south so nearer sections paint over farther ones (from 1 m behind the wall
  // point: on a curved wall the landing must still meet the building at the stair's ends)
  for (let y = s.y - 1; y < foot; y += 1 / S) {
    const onLanding = y <= top, k = onLanding ? N - 1 : stepOf(y);
    const z = onLanding ? N * RISE : (k + 1) * RISE;
    const zc = Math.min(N * RISE, ((foot - y) / TR) * RISE) + PAR;
    const Yg = Math.round(y * S);
    for (let Xp = Math.round(x0 * S); Xp < Math.round(x1 * S); Xp++) {
      const xm = (Xp + 0.5) / S, cheek = xm < x0 + CHK || xm > x1 - CHK;
      const zt = cheek ? zc : z, Yt = Yg - zpx(zt);
      const red = k < N / 2;
      for (let Y = Yt + 1; Y <= Yg; Y++) c.set(Xp, Y, cheek ? CHEEK_WD : red ? RISER_RED : RISER_YEL, cheek ? 1 : 0.92);
      const nose = !onLanding && (foot - y) % TR < 1 / S;
      // treads take a wash of their risers' colour (from the plaza the flight reads red below, yellow above)
      c.set(Xp, Yt, cheek ? CHEEK_W : nose ? GR_HI : onLanding ? ((xm - x0) % 0.8 < 0.07 ? GR_J : TREAD) : red ? TREAD_RED : TREAD_YEL);
    }
  }
  // pergola: two posts, a slatted frame at PZ, its front beam
  const pf = s.y + PD;
  for (const px of [s.x - PW / 2 + 0.15, s.x + PW / 2 - 0.15]) {
    for (let d = -2; d <= 2; d++) c.vert(px + d / S, pf, 0, PZ, d < 0 ? RUST_HI : RUST, d === 2 ? 0.85 : 1);
  }
  c.flat(PZ, (wx, wy) => {
    if (wy < s.y || wy > pf || Math.abs(wx - s.x) > PW / 2) return null;
    const e = Math.min(wx - (s.x - PW / 2), s.x + PW / 2 - wx, pf - wy);
    if (e < 0.28) return e < 1 / S ? RUST_HI : RUST;
    return (wx - s.x + 50) % 0.45 < 0.12 ? RUST : (wy - s.y) % 1.5 < 0.12 ? RUST_DK : null;
  });
  for (let Xp = Math.round((s.x - PW / 2) * S); Xp < Math.round((s.x + PW / 2) * S); Xp++) {
    c.vert((Xp + 0.5) / S, pf, PZ - 0.45, PZ - 0.07, RUST, 0.9);
  }
  const parts = [c.done(foot + 0.05, hex('#5a4a40'))];
  const solids: Box[] = [[x0 - 0.1, s.y, x1 + 0.1, foot - 0.15]];
  for (const px of [s.x - PW / 2 + 0.15, s.x + PW / 2 - 0.15]) solids.push([px - 0.2, pf - 0.2, px + 0.2, pf + 0.1]);
  const sign = postSign(s.text ?? '第一食堂', x1 + 2.2, foot - 0.3);
  parts.push(...sign.parts);
  solids.push(...sign.solids);
  return { parts, solids };
}

/** A white pot with a clipped shrub. */
export function planter(x: number, y: number): StructureArt {
  const q = new Pix(16, 22);
  for (let yy = 0; yy < 12; yy++) for (let xx = 0; xx < 14; xx++) {
    const dx = xx - 6.5, dy = yy - 6.5;
    if ((dx * dx) / 49 + (dy * dy) / 40 > 1) continue;
    q.set(1 + xx, yy, (xx * 7 + yy * 3) % 5 === 0 ? LEAF_HI : dy > 2 || dx > 3 ? LEAF_DK : LEAF);
  }
  for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 12; xx++) q.set(2 + xx, 12 + yy, POT, xx < 3 ? 1.04 : xx > 9 ? 0.86 : 1);
  q.rect(2, 12, 12, 1, POT_DK);
  q.outline();
  return { parts: [part(q, 8, 20, x, y, y)], solids: [[x - 0.4, y - 0.3, x + 0.4, y + 0.05]] };
}

/**
 * 二食堂东门 (实拍 二食堂东侧): a glass canopy on steel ribs, hung from tie rods anchored high on the wall, three
 * steps, a planter either side.
 */
function canteen2East(s: CampusStructure): StructureArt {
  const a = s.a ?? 0, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
  const w = s.w ?? 5, CW = w + 5, CD = 3.4, Z = 4.8, ROD = 7.4;
  const W = (u: number, v: number): [number, number] => [s.x + tx * u + nx * v, s.y + ty * u + ny * v];
  const parts: StructurePart[] = [steps(s.x, s.y, nx, ny, w + 7, 2.2, 3, 0.38, w)];
  const c = canvasFor(bounds([W(-CW / 2, 0), W(CW / 2, 0), W(-CW / 2, CD), W(CW / 2, CD)]), Z - 0.3, ROD);
  c.flat(Z, (wx, wy) => {
    const dx = wx - s.x, dy = wy - s.y, u = dx * tx + dy * ty, v = dx * nx + dy * ny;
    if (v < 0 || v > CD || Math.abs(u) > CW / 2) return null;
    if (v > CD - 0.2 || Math.abs(u) > CW / 2 - 0.15) return STEEL;
    if (Math.abs(((u + CW / 2) % 1.6) - 0.8) > 0.8 - 0.08) return STEEL;
    return (Math.floor(u * 3) + Math.floor(v * 3)) % 7 === 0 ? GLASS_HI : GLASS_TOP;
  });
  // the canopy edges that look south: a thin steel fascia
  for (let l = 0; l <= 1; l += 0.25 / (CW * S)) {
    for (const [u, v, ou, ov] of [[-CW / 2 + l * CW, CD, 0, 1], [-CW / 2, l * CD, -1, 0], [CW / 2, l * CD, 1, 0]] as const) {
      if (ty * ou + ny * ov > 0.05) c.vert(...W(u, v), Z - 0.25, Z - 1 / S, STEEL, 0.85);
    }
  }
  // tie rods from the wall down to the canopy's outer edge
  for (const u of [-CW / 2 + 0.4, 0, CW / 2 - 0.4]) {
    const [ax, ay] = W(u, 0), [bx, by] = W(u, CD - 0.1);
    c.p.line(Math.round(ax * S) - c.X0, Math.round(ay * S) - zpx(ROD) - c.Y0, Math.round(bx * S) - c.X0, Math.round(by * S) - zpx(Z) - c.Y0, STEEL, 0.75);
  }
  const [, y0] = W(0, 0);
  parts.push(c.done(Math.max(...[W(-CW / 2, CD), W(CW / 2, CD), W(CW / 2, 0), W(-CW / 2, 0)].map((p) => p[1]), y0) + 0.1, hex('#4a525a')));
  const solids: Box[] = [];
  for (const side of [-1, 1]) {
    const pl = planter(...W(side * (w / 2 + 4.2), 0.9));
    parts.push(...pl.parts);
    solids.push(...pl.solids);
  }
  const [sx, sy] = sideward(nx, ny);
  const along = sx * tx + sy * ty;                          // +1 when +u points the camera's way
  const sign = postSign(s.text ?? '第二食堂', ...W(along * (w / 2 + 5.2), 3.6));
  parts.push(...sign.parts);
  solids.push(...sign.solids);
  return { parts, solids };
}

/**
 * 教学楼 door head on a wall that is not a south wall (实拍 教学楼统一西侧门头): the maroon box sticking out over the
 * door, from the top of the door storey up ≈ 2.2 m. Drawn in projection: its top, and whichever of its sides face
 * the camera (south). The name stays on the post sign beside the door — the box's front faces away.
 */
function headBox(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
  const hw = (s.w ?? 3) / 2 + 1.2, D = 1.6, z0 = (s.h ?? 3.9) * 0.82, z1 = z0 + 2.2;
  const at = (u: number, v: number): [number, number] => [s.x + tx * u + nx * v, s.y + ty * u + ny * v];
  const cs = [at(-hw, 0), at(hw, 0), at(-hw, D), at(hw, D)];
  const b: Box = [Math.min(...cs.map((q) => q[0])), Math.min(...cs.map((q) => q[1])), Math.max(...cs.map((q) => q[0])), Math.max(...cs.map((q) => q[1]))];
  const c = canvasFor(b, z0, z1);
  // sides: the front (normal n) and the two ends (normals ±t), where they face south
  const faces: [number, number, number, number, number, number, RGB][] = [
    [-hw, D, hw, D, nx, ny, MAROON], [-hw, 0, -hw, D, -tx, -ty, MAROON_DK], [hw, 0, hw, D, tx, ty, MAROON_DK],
  ];
  for (const [u0, v0, u1, v1, fx, fy, col] of faces) {
    if (fy <= 0.05) continue;
    const L = Math.hypot(u1 - u0, v1 - v0), n = Math.ceil(L * S * 2);
    for (let i = 0; i <= n; i++) {
      const [wx, wy] = at(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n);
      c.vert(wx, wy, z0, z1, col, fx < 0 ? 1.05 : 0.92);
      c.vert(wx, wy, z0, z0 + 0.2, MAROON_DK);
    }
  }
  for (let v = 0; v <= D; v += 0.5 / S) for (let u = -hw; u <= hw; u += 0.5 / S) {
    const [wx, wy] = at(u, v);
    c.set(Math.floor(wx * S), Math.floor(wy * S) - zpx(z1), v > D - 1.2 / S || Math.abs(u) > hw - 1.2 / S ? MAROON_HI : sh(MAROON_HI, 0.94));
  }
  return { parts: [c.done(b[3] + 0.05, hex('#3a1426'))], solids: [] };
}

export const ENTRANCE_PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = {
  entrance, plaque, head_box: headBox, lib_south: libSouth, lib_north: libNorth, gym_east: gymEast, admin_east: adminEast,
  canteen1_west: canteen1West, canteen1_stair: canteen1Stair, canteen2_east: canteen2East,
};
