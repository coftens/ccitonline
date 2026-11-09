/**
 * Trees, shrubs and flowers (第六批 用户: 先设计几种树木，高的矮的粗的细的，还有灌木……所有的绿化植物必须精细打磨),
 * painted procedurally in the Stardew manner and in all four seasons. Origin = base centre (the trunk's foot).
 *
 * Trees: a crown made of overlapping leaf clusters laid out per species shape (round, oval, spreading, conical,
 * tiered, weeping, columnar, fan palm, bamboo), each cluster dome-lit from the upper left with a darker rim where it
 * overlaps the one behind, banded into five tones with ordered dither, leaf flecks, blossom where in season; under
 * it a tapering trunk with species bark (法桐's camouflage patches, cherry's banded bark …) and limbs that show in
 * the gaps. Deciduous species go bare in winter — a recursive branch skeleton — and evergreens carry snow.
 * Heights follow the buildings' projection (16 px/m across, 9.6 px/m up).
 */
import type { Season } from '@cziu/shared';
import { hash2, hex, type RGB } from './noise';
import { bloomColor, fallenLeaf, flower, sprig, type Bloom, type PixelPen } from './garden';

export type { Season };

export interface PlantKind {
  id: string;
  name: string;
  /** collision box (metres) centred on the base */
  solid: { w: number; h: number };
  /** a tree (fades when the player walks behind it) rather than a low plant */
  tree: boolean;
  paint: (season: Season, variant?: number) => HTMLCanvasElement;
  /** Deterministic texture variants for small planted flower groups. */
  variants?: number;
  /** what its sun shadow is cast from (metres: crown footprint half-axes, crown bottom / height, trunk width) */
  cast?: { rx: number; ry: number; cb: number; ch: number; tw: number };
  /** px up from the sprite's bottom where the crown starts; above it the sprite sways in the wind (trees only) */
  swayFrom?: number;
  /** what falls from it in a season: leaf / petal colours and how much (0 … 1) */
  fall?: (season: Season) => Fall | null;
}

export interface Fall { cols: RGB[]; rate: number; petals?: boolean }

/** The contact shadow right under a trunk (the sun shadow proper is drawn live, see world/ShadowLayer). */
function footShadow(b: Buf, fx: number, fy: number, hw: number) {
  for (let y = -2; y <= 1; y++) for (let x = -Math.ceil(hw); x <= hw; x++) if ((x / hw) ** 2 + (y / 2) ** 2 <= 1) b.under(fx + x, fy + y - 1, [24, 40, 22], 70);
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
const S = 16, Z = 9.6;   // px per metre across / up

class Buf {
  readonly d: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint8ClampedArray(w * h * 4); }
  set(x: number, y: number, c: RGB, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a;
  }
  /** blend a translucent pixel under whatever is there (shadows) */
  under(x: number, y: number, c: RGB, a: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (this.d[i + 3] > 0) return;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a;
  }
  solid(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] === 255; }
  /** dark outline round opaque pixels (the shadow, being translucent, doesn't get one) */
  outline(c: RGB) {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.solid(x, y)) continue;
      if (this.solid(x - 1, y) || this.solid(x + 1, y) || this.solid(x, y - 1) || this.solid(x, y + 1)) add.push(y * this.w + x);
    }
    for (const i of add) { this.d[i * 4] = c[0]; this.d[i * 4 + 1] = c[1]; this.d[i * 4 + 2] = c[2]; this.d[i * 4 + 3] = 255; }
  }
  canvas(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w; cv.height = this.h;
    const img = new ImageData(this.w, this.h);
    img.data.set(this.d);
    cv.getContext('2d')!.putImageData(img, 0, 0);
    return cv;
  }
}

const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const P5 = (a: string, b: string, c: string, d: string, e: string): RGB[] => [hex(a), hex(b), hex(c), hex(d), hex(e)];

/** one season's foliage: five tones deep → highlight, optional blossom colours and how much of the crown they cover */
interface Foliage { tones: RGB[]; blossom?: RGB[]; bloom?: number; big?: boolean; snow?: boolean; sparse?: number }

type Bark = 'plane' | 'brown' | 'grey' | 'cherry' | 'red' | 'dark' | 'palm';
const BARK: Record<Bark, RGB[]> = {
  plane: [hex('#d9d2b8'), hex('#a9a88a'), hex('#7f8466'), hex('#c4bea0')],
  brown: [hex('#8a6244'), hex('#6e4b33'), hex('#553826'), hex('#9c7556')],
  grey: [hex('#8f877c'), hex('#736b61'), hex('#5a534b'), hex('#a39b90')],
  cherry: [hex('#7a4a3e'), hex('#5f362d'), hex('#4a2a23'), hex('#946055')],
  red: [hex('#9a5a3e'), hex('#7d4530'), hex('#5f3322'), hex('#b0704f')],
  dark: [hex('#5e5046'), hex('#4a3f37'), hex('#372f29'), hex('#706257')],
  palm: [hex('#6b5440'), hex('#54412f'), hex('#3f3022'), hex('#80684f')],
};

type Shape = 'round' | 'oval' | 'spread' | 'cone' | 'tier' | 'weep' | 'column';

interface TreeSpec {
  /** crown width / height and crown-bottom height above the ground, metres */
  cw: number; ch: number; cb: number;
  shape: Shape;
  /** trunk width at the foot (px), bark */
  tw: number; bark: Bark;
  /** main limbs */
  limbs: number;
  /** foliage per season; null = bare that season */
  seasons: Record<Season, Foliage | null>;
  /** number of leaf clusters, cluster radius range (fraction of the smaller crown radius) */
  n?: number; rmin?: number; rmax?: number;
  outline: RGB;
  seed: number;
}

interface Cluster { x: number; y: number; r: number; ry: number }

function clustersFor(sp: TreeSpec, cx: number, cy: number, rx: number, ry: number): Cluster[] {
  const out: Cluster[] = [];
  const n = sp.n ?? 30, rmin = sp.rmin ?? 0.28, rmax = sp.rmax ?? 0.5;
  const R = Math.min(rx, ry);
  const h = (i: number, k: number) => hash2(i, k, sp.seed);
  if (sp.shape === 'tier') {
    // 雪松: flat tiers stepping in towards the top, each a row of drooping clumps
    const tiers = 7;
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1);                                   // 0 bottom … 1 top
      const ty = cy + ry * 0.92 - f * 2 * ry * 0.86;
      const tw = rx * (1 - f * 0.85);
      const k = Math.max(3, Math.round(tw / 3.5));
      for (let j = 0; j < k; j++) {
        const u = (j / (k - 1)) * 2 - 1;
        const r = 3.5 + (1 - f) * 3 + h(t * 13 + j, 2) * 2;
        // the clumps droop towards the tier's tips, the middle of each tier stacks up into the one above
        out.push({ x: cx + u * tw * 0.86 + (h(t * 13 + j, 1) - 0.5) * 3, y: ty + u * u * 4 - (1 - Math.abs(u)) * 3, r, ry: r * 0.7 });
      }
      out.push({ x: cx, y: ty - 4, r: tw * 0.35 + 2, ry: 5 });
    }
    out.push({ x: cx, y: cy - ry + 4, r: 3, ry: 6 });
    return out;
  }
  for (let i = 0; i < n; i++) {
    const a = h(i, 1) * Math.PI * 2;
    let rr = Math.sqrt(h(i, 2));
    if (sp.shape === 'spread') rr = 0.15 + rr * 0.85;               // lobes reaching out to the rim
    let x = cx + Math.cos(a) * rx * rr * 0.78, y = cy + Math.sin(a) * ry * rr * 0.72;
    let r = (rmin + h(i, 3) * (rmax - rmin)) * R;
    if (sp.shape === 'cone' || sp.shape === 'column') {
      const t = (y - (cy - ry)) / (2 * ry);                          // 0 top … 1 bottom
      const narrow = sp.shape === 'cone' ? Math.max(0.12, t * 1.05) : 0.55 + 0.3 * Math.sin(Math.PI * t);
      x = cx + (x - cx) * narrow;
      r *= sp.shape === 'cone' ? 0.45 + t * 0.6 : 0.8;
    }
    if (sp.shape === 'spread') y -= Math.abs(Math.cos(a)) * ry * 0.18;   // the rim lifts at the sides
    out.push({ x, y, r, ry: r * (sp.shape === 'spread' ? 0.82 : 0.92) });
  }
  // a core so the crown is never hollow
  if (sp.shape !== 'spread') out.push({ x: cx, y: cy, r: R * (sp.shape === 'cone' || sp.shape === 'column' ? 0.4 : 0.6), ry: R * (sp.shape === 'column' ? 0.9 : 0.55) });
  else out.push({ x: cx, y: cy + ry * 0.1, r: R * 0.55, ry: R * 0.4 });
  return out;
}

/** Thick line (limb) from a to b, tapering from w0 to w1 px, bark-coloured with the lit side to the left. */
function limb(b: Buf, ax: number, ay: number, bx: number, by: number, w0: number, w1: number, bark: RGB[]) {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, w = w0 + (w1 - w0) * t;
    const hw = Math.max(0.5, w / 2);
    for (let dx = -Math.ceil(hw); dx <= Math.ceil(hw); dx++) {
      if (Math.abs(dx) > hw + 0.25) continue;
      const k = dx / Math.max(1, hw);
      b.set(x + dx, y, k < -0.3 ? bark[3] : k > 0.35 ? bark[2] : bark[0]);
    }
  }
}

/** Recursive bare-branch skeleton: steps are scaled by the crown's radii, so a wide crown branches out sideways. */
function branches(b: Buf, x: number, y: number, ang: number, len: number, w: number, depth: number, sp: TreeSpec, bark: RGB[],
  cx: number, cy: number, rx: number, ry: number, key: number) {
  const R = Math.min(rx, ry);
  let ex = x + Math.cos(ang) * len * (rx / R), ey = y + Math.sin(ang) * len * (ry / R);
  // tips that would leave the crown are pulled back in (shortened, not pinned to the outline)
  const q = ((ex - cx) / rx) ** 2 + ((ey - cy) / ry) ** 2;
  if (q > 1.05) { const k = 0.75 / Math.sqrt(q); ex = x + (ex - x) * k + (cx - x) * (1 - k) * 0.15; ey = y + (ey - y) * k; }
  limb(b, x, y, ex, ey, w, Math.max(1, w * 0.7), bark);
  if (depth <= 0 || len < 4) {
    // twig spray
    for (let k = 0; k < 3; k++) {
      const a = ang + (hash2(key, k, sp.seed) - 0.5) * 1.6, l = 2 + hash2(k, key, sp.seed) * 4;
      limb(b, ex, ey, ex + Math.cos(a) * l, ey + Math.sin(a) * l, 1, 1, [bark[3], bark[3], bark[0], bark[3]]);
    }
    return;
  }
  const kids = 2 + (hash2(key, depth, sp.seed) < 0.4 ? 1 : 0);
  for (let k = 0; k < kids; k++) {
    const spread = sp.shape === 'cone' || sp.shape === 'column' ? 0.45 : sp.shape === 'weep' ? 0.9 : 0.75;
    const a = ang + ((k + 0.5) / kids - 0.5) * 2 * spread + (hash2(key * 3 + k, depth, sp.seed) - 0.5) * 0.4;
    branches(b, ex, ey, a, len * (0.66 + hash2(k, key, sp.seed) * 0.12), Math.max(1, w * 0.62), depth - 1, sp, bark, cx, cy, rx, ry, key * 4 + k + 1);
  }
}

/** Trunk from the foot up to the crown, tapering, with species bark and a root flare. */
function trunk(b: Buf, x0: number, yFoot: number, yTop: number, w: number, kind: Bark, seed: number) {
  const bark = BARK[kind];
  for (let y = yTop; y <= yFoot; y++) {
    const t = (yFoot - y) / Math.max(1, yFoot - yTop);              // 0 foot … 1 top
    const flare = y > yFoot - 3 ? (3 - (yFoot - y)) * 0.8 : 0;
    const hw = Math.max(1, (w * (1 - t * 0.35)) / 2 + flare);
    for (let dx = -Math.ceil(hw); dx <= Math.ceil(hw); dx++) {
      if (Math.abs(dx) > hw) continue;
      const k = dx / hw;
      let c = k < -0.4 ? bark[3] : k > 0.35 ? bark[2] : bark[0];
      if (kind === 'plane') {
        // 法桐: peeling camouflage patches, cream / olive / grey
        const p = hash2(Math.floor((x0 + dx) / 3), Math.floor(y / 4), seed);
        c = p < 0.33 ? bark[0] : p < 0.6 ? bark[3] : p < 0.85 ? bark[1] : bark[2];
        if (k > 0.45) c = shade(c, 0.8);
      } else if (kind === 'cherry') {
        if (y % 5 === 0 && Math.abs(k) < 0.8) c = bark[3];             // lenticel bands
      } else if (kind === 'grey' || kind === 'dark' || kind === 'red') {
        if ((x0 + dx + Math.floor(hash2(dx, Math.floor(y / 6), seed) * 2)) % 3 === 0 && Math.abs(k) < 0.85) c = bark[2];   // furrows
      } else if (kind === 'palm') {
        if (y % 4 === 0) c = bark[2];                                   // old leaf bases
        if (y % 4 === 1 && Math.abs(k) > 0.6) c = bark[3];
      }
      b.set(x0 + dx, y, c);
    }
  }
}

/** One painted tree. */
/** Cast-iron tree grate in a granite frame round the foot of a tree standing on paving (1.4 × 0.8 m). */
function treePit(b: Buf, fx: number, fy: number) {
  const w = 22, d = 12, x0 = fx - w / 2, y0 = fy - d + 2;
  const FRAME = hex('#bdb6a8'), FRAME_DK = hex('#958e81'), IRON = hex('#3e4247'), IRON_HI = hex('#5e646a'), SOIL = hex('#4a3a2c');
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const edge = x === 0 || y === 0 || x === w - 1 || y === d - 1;
    const c = edge ? (y === d - 1 || x === w - 1 ? FRAME_DK : FRAME)
      : Math.abs(x - w / 2) < 3 && Math.abs(y - d / 2) < 2.5 ? SOIL
        : (x + y) % 3 === 0 ? IRON_HI : IRON;
    b.set(x0 + x, y0 + y, c);
  }
}

function tree(sp: TreeSpec, season: Season, pit = false): HTMLCanvasElement {
  const rx = (sp.cw * S) / 2, ry = (sp.ch * Z) / 2;
  const W = Math.ceil(rx * 2 + 12), Hh = Math.ceil(sp.cb * Z + ry * 2 + 10);
  const b = new Buf(W, Hh);
  const fx = Math.round(W / 2), fy = Hh - 4;                         // foot
  const cx = fx, cy = fy - sp.cb * Z - ry;
  const fol = sp.seasons[season];
  const bark = BARK[sp.bark];
  const trunkTop = sp.shape === 'tier' || sp.shape === 'column' ? Math.round(cy - ry * 0.4) : Math.round(cy + ry * 0.25);
  if (pit) treePit(b, fx, fy);
  trunk(b, fx, fy, trunkTop, sp.tw, sp.bark, sp.seed);
  // limbs: short ones under a leafy crown (they show through its gaps), the whole skeleton when the tree is bare
  const R = Math.min(rx, ry);
  for (let k = 0; k < sp.limbs; k++) {
    const a = -Math.PI / 2 + ((k + 0.5) / sp.limbs - 0.5) * (sp.shape === 'cone' || sp.shape === 'column' ? 0.9 : 1.7);
    if (fol) branches(b, fx, trunkTop + 2, a, R * 0.32, Math.max(1.5, sp.tw * 0.5), 0, sp, bark, cx, cy, rx * 0.6, ry * 0.6, k + 1);
    else branches(b, fx, trunkTop + 2, a, R * 0.42, Math.max(1.5, sp.tw * 0.55), 4, sp, bark, cx, cy, rx, ry, k + 1);
  }
  if (!fol) {
    // fine twigs: a sparse haze of bark-coloured dots filling the crown's outline, and 法桐's hanging seed balls
    for (let y = Math.floor(cy - ry); y <= cy + ry * 0.6; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (q > 0.92) continue;
      const hq = hash2(x, y, sp.seed + 11);
      if (hq < 0.07 * (1 - q)) b.set(x, y, shade(bark[3], 0.95));
      if (sp.bark === 'plane' && hq > 0.997) { b.set(x, y, hex('#5a4630')); b.set(x + 1, y, hex('#6e5838')); b.set(x, y + 1, hex('#4a3826')); }
    }
  }
  if (fol) crown(b, sp, fol, cx, cy, rx, ry);
  b.outline(sp.outline);
  if (!pit) footShadow(b, fx, fy, Math.max(4, sp.tw * 1.3));
  return b.canvas();
}

function crown(b: Buf, sp: TreeSpec, fol: Foliage, cx: number, cy: number, rx: number, ry: number) {
  const cl = clustersFor(sp, cx, cy, rx, ry);
  const T = fol.tones;
  const x0 = Math.floor(cx - rx - 6), x1 = Math.ceil(cx + rx + 6), y0 = Math.floor(cy - ry - 8), y1 = Math.ceil(cy + ry + 8);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    // front-most cluster covering the pixel (the lowest centre is nearest the camera)
    let f: Cluster | null = null, fd = 0;
    let behind = false;
    for (const c of cl) {
      const dx = (x + 0.5 - c.x) / c.r, dy = (y + 0.5 - c.y) / c.ry, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      if (!f || c.y > f.y) { if (f) behind = true; f = c; fd = d2; } else behind = true;
    }
    if (!f) continue;
    const dx = (x + 0.5 - f.x) / f.r, dy = (y + 0.5 - f.y) / f.ry;
    const nz = Math.sqrt(Math.max(0, 1 - fd));
    let lit = -dx * 0.42 - dy * 0.62 + nz * 0.55;                    // dome lit from the upper left, front
    lit += -(x - cx) / rx * 0.18 - (y - cy) / ry * 0.22;              // the whole crown, too
    if (behind && fd > 0.7 && dy > -0.2) lit -= 0.45;                 // rim where this clump sits on the one behind
    lit += BAYER[(y & 3) * 4 + (x & 3)] * 0.22;
    let i = lit > 0.78 ? 4 : lit > 0.42 ? 3 : lit > 0.02 ? 2 : lit > -0.42 ? 1 : 0;
    // leaf flecks
    const hq = hash2(x >> 1, y, sp.seed + 7);
    if (i >= 2 && hq < 0.1) i = Math.min(4, i + 1);
    else if (i <= 2 && hq > 0.93) i = Math.max(0, i - 1);
    let c = T[i];
    if (fol.blossom && fol.bloom) {
      const bq = fol.big ? hash2(Math.floor(x / 3), Math.floor(y / 3), sp.seed + 5) : hash2(x >> 1, y >> 1, sp.seed + 5);
      if (bq < fol.bloom && lit > -0.35) {
        const pick = fol.blossom[Math.floor(hash2(x, y, sp.seed + 6) * fol.blossom.length)];
        c = lit > 0.5 ? mixc(pick, [255, 255, 255], 0.25) : lit < 0 ? shade(pick, 0.85) : pick;
      }
    }
    if (fol.sparse && hash2(x >> 1, y >> 1, sp.seed + 3) < fol.sparse) c = mixc(c, [120, 82, 46], 0.45);   // dry leaves
    if (fol.snow && dy < -0.25 && lit > 0.15) c = lit > 0.5 ? [246, 249, 252] : [214, 224, 236];
    b.set(x, y, c);
  }
}

/** Weeping willow: a small dome plus curtains of hanging strands. */
function willow(season: Season): HTMLCanvasElement {
  const sp = WILLOW;
  const rx = (sp.cw * S) / 2, ry = (sp.ch * Z) / 2;
  const W = Math.ceil(rx * 2 + 12), Hh = Math.ceil(sp.cb * Z + ry * 2 + 10);
  const b = new Buf(W, Hh);
  const fx = Math.round(W / 2), fy = Hh - 4, cy = fy - sp.cb * Z - ry;
  const fol = sp.seasons[season]!;
  trunk(b, fx, fy, Math.round(cy - ry * 0.3), sp.tw, sp.bark, sp.seed);
  for (let k = 0; k < 4; k++) {
    const a = -Math.PI / 2 + ((k + 0.5) / 4 - 0.5) * 1.6;
    branches(b, fx, Math.round(cy), a, ry * 0.7, sp.tw * 0.55, season === 'winter' ? 3 : 1, sp, BARK[sp.bark], fx, cy - ry * 0.3, rx * 0.8, ry * 0.8, k + 1);
  }
  const T = fol.tones;
  if (season !== 'winter') crown(b, { ...sp, shape: 'spread', n: 22, rmin: 0.3, rmax: 0.5 }, fol, fx, cy - ry * 0.45, rx * 0.85, ry * 0.5);
  // strands: from the crown's upper arc straight down with a slight sway, lit on the left of the tree
  const strands = Math.round(rx * 1.6);
  for (let s = 0; s < strands; s++) {
    const u = (s + hash2(s, 1, sp.seed)) / strands * 2 - 1;           // −1 … 1 across
    const sx = fx + u * rx * 0.95;
    const top = cy - ry * Math.sqrt(Math.max(0, 1 - u * u)) * 0.9;
    const len = (fy - 10 - top) * (0.55 + 0.35 * hash2(s, 2, sp.seed)) * (season === 'winter' ? 0.8 : 1);
    for (let k = 0; k < len; k++) {
      const x = sx + Math.sin((k + s * 7) / 9) * 1.2 + u * k * 0.08;
      const y = top + k;
      const lit = -u * 0.5 + (1 - k / len) * 0.3 + (hash2(s, k, sp.seed) - 0.5) * 0.4;
      const i = lit > 0.5 ? 4 : lit > 0.2 ? 3 : lit > -0.15 ? 2 : lit > -0.45 ? 1 : 0;
      b.set(x, y, T[i]);
      if (k % 3 === 0 && season !== 'winter') b.set(x + (u < 0 ? -1 : 1), y + 1, T[Math.max(0, i - 1)]);   // leaves either side
    }
  }
  b.outline(sp.outline);
  footShadow(b, fx, fy, sp.tw * 1.3);
  return b.canvas();
}

/** 棕榈: a fibrous trunk under a head of fan leaves. */
function palm(season: Season): HTMLCanvasElement {
  const W = 60, Hh = 70;
  const b = new Buf(W, Hh);
  const fx = 30, fy = Hh - 4, top = 22;
  trunk(b, fx, fy, top, 5, 'palm', 5);
  const T = season === 'winter' ? P5('#2c4a2c', '#3c6038', '#4f7a45', '#6b9455', '#86ad66') : P5('#24472a', '#32603a', '#45804a', '#62a05a', '#86c070');
  const fans = 11;
  for (let k = 0; k < fans; k++) {
    const a = -Math.PI / 2 + ((k + 0.5) / fans - 0.5) * Math.PI * 1.55;
    const L = 18 + hash2(k, 1, 9) * 6;
    // petiole
    for (let t = 0; t < L * 0.45; t++) b.set(fx + Math.cos(a) * t, top + Math.sin(a) * t * 0.75, T[1]);
    // the fan: a wedge of leaflets drooping at the tips
    for (let t = L * 0.4; t < L; t++) {
      const spread = (t - L * 0.4) / (L * 0.6) * 0.42;
      for (let s = -spread; s <= spread; s += 0.06) {
        const aa = a + s, droop = ((t - L * 0.4) ** 2) * 0.02;
        const x = fx + Math.cos(aa) * t, y = top + Math.sin(aa) * t * 0.75 + droop;
        const lit = -Math.cos(aa) * 0.4 - Math.sin(aa) * 0.6 + (Math.abs(s) < 0.03 ? 0.4 : 0);
        b.set(x, y, T[lit > 0.55 ? 4 : lit > 0.2 ? 3 : lit > -0.2 ? 2 : 1]);
      }
    }
  }
  b.outline(hex('#1c2c1a'));
  footShadow(b, fx, fy, 5);
  return b.canvas();
}

/** 竹: a clump of thin culms with leaf sprays, a little apart at the top. */
function bamboo(season: Season): HTMLCanvasElement {
  const W = 56, Hh = 78;
  const b = new Buf(W, Hh);
  const fy = Hh - 4;
  const T = season === 'winter' ? P5('#33502e', '#45663a', '#5a7f45', '#749a55', '#90b46a') : P5('#2a4f2a', '#3b6b36', '#4f8a42', '#6ea852', '#96c86c');
  const culm = [hex('#6f9a3c'), hex('#8cb64e'), hex('#4f7a2e')];
  const n = 14;
  const tops: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const x0 = 28 + (hash2(k, 1, 13) - 0.5) * 14, lean = (x0 - 28) * 0.06 + (hash2(k, 2, 13) - 0.5) * 0.3;
    const len = 56 + hash2(k, 3, 13) * 16;
    for (let t = 0; t < len; t++) {
      const x = x0 + lean * t, y = fy - t;
      const node = t % 9 === 0;
      b.set(x, y, node ? culm[2] : culm[0]);
      b.set(x + 1, y, node ? culm[2] : culm[1]);
    }
    tops.push([x0 + lean * len, fy - len]);
  }
  // leaf sprays: little dashes angled down from the upper culms
  for (let k = 0; k < 260; k++) {
    const [tx, ty] = tops[k % n];
    const t = hash2(k, 4, 13);
    const x = tx + (hash2(k, 5, 13) - 0.5) * 22, y = ty + t * 40;
    const dir = hash2(k, 6, 13) < 0.5 ? -1 : 1;
    const lit = -dir * 0.3 - (y - ty) / 40 * 0.5 + 0.4 + (hash2(k, 7, 13) - 0.5) * 0.4;
    const c = T[lit > 0.55 ? 4 : lit > 0.25 ? 3 : lit > -0.05 ? 2 : 1];
    for (let i = 0; i < 4; i++) b.set(x + dir * i, y + i * 0.5, c);
  }
  b.outline(hex('#1c2c1a'));
  footShadow(b, 28, fy, 12);
  return b.canvas();
}

// ---- shrubs and flowers -----------------------------------------------------------------------------------

/** A clipped shrub ball (黄杨球, 金叶女贞, 红叶石楠) or a flowering bush (杜鹃, 月季). */
function shrub(wm: number, hm: number, fol: Foliage, seed: number, clipped = true, bloomKind: Bloom = 'rose', bloomColors = [4, 0]): HTMLCanvasElement {
  const rx = (wm * S) / 2, ry = (hm * Z) / 2 + 2;
  const W = Math.ceil(rx * 2 + 8), Hh = Math.ceil(ry * 2 + 8);
  const b = new Buf(W, Hh);
  const cx = W / 2, cy = Hh - 4 - ry;
  const T = fol.tones;
  const cl: Cluster[] = [];
  const n = clipped ? 6 : 12;
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 1, seed) * Math.PI * 2, rr = Math.sqrt(hash2(i, 2, seed)) * 0.55;
    const r = Math.min(rx, ry) * (clipped ? 0.62 : 0.45 + hash2(i, 3, seed) * 0.2);
    cl.push({ x: cx + Math.cos(a) * rx * rr, y: cy + Math.sin(a) * ry * rr * 0.7, r, ry: r * 0.86 });
  }
  cl.push({ x: cx, y: cy, r: rx * (clipped ? 0.95 : 0.75), ry: ry * (clipped ? 0.92 : 0.7) });
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    let f: Cluster | null = null, fd = 0, behind = false;
    for (const c of cl) {
      const dx = (x + 0.5 - c.x) / c.r, dy = (y + 0.5 - c.y) / c.ry, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      if (!f || c.y > f.y) { if (f) behind = true; f = c; fd = d2; } else behind = true;
    }
    if (!f) continue;
    const dx = (x + 0.5 - f.x) / f.r, dy = (y + 0.5 - f.y) / f.ry;
    let lit = -dx * 0.4 - dy * 0.65 + Math.sqrt(Math.max(0, 1 - fd)) * 0.5 - (y - cy) / ry * 0.2;
    if (!clipped && behind && fd > 0.7 && dy > -0.2) lit -= 0.4;
    lit += BAYER[(y & 3) * 4 + (x & 3)] * 0.2;
    let i = lit > 0.75 ? 4 : lit > 0.4 ? 3 : lit > 0 ? 2 : lit > -0.4 ? 1 : 0;
    const hq = hash2(x, y, seed + 7);
    if (hq < 0.12) i = Math.min(4, i + 1); else if (hq > 0.9) i = Math.max(0, i - 1);
    let c = T[i];
    if (fol.snow && dy < -0.2 && lit > 0.1) c = lit > 0.45 ? [246, 249, 252] : [214, 224, 236];
    b.set(x, y, c);
  }
  if (fol.blossom && fol.bloom) {
    const bloomN = Math.max(2, Math.round(fol.bloom * 10));
    const pen: PixelPen = (x, y, color) => b.set(x, y, color);
    for (let i = 0; i < bloomN; i++) {
      const x = Math.round(cx - rx * .55 + (i % 3) * rx * .55), y = Math.round(cy + (i >= 3 ? 3 : 0) + 3);
      flower(pen, x, y, bloomKind, bloomColors[i % bloomColors.length], i === bloomN - 1);
    }
  }
  b.outline(hex('#1f2c19'));
  for (let y = -2; y <= 2; y++) for (let x = -Math.ceil(rx); x <= rx; x++) if ((x / rx) ** 2 + (y / 2.5) ** 2 <= 1) b.under(Math.round(cx) + x + 2, Hh - 4 + y, [24, 40, 22], 60);
  return b.canvas();
}

/** A clipped hedge, len m long: lit flat top, darker front face, leaf texture. */
function hedge(len: number, fol: Foliage, seed: number): HTMLCanvasElement {
  const W = Math.round(len * S) + 4, D = 10, Hf = Math.round(0.9 * Z);
  const b = new Buf(W, D + Hf + 6);
  const T = fol.tones;
  for (let x = 2; x < W - 2; x++) {
    for (let y = 1; y < 1 + D; y++) {
      const hq = hash2(x, y, seed);
      let i = 3 + (hq < 0.15 ? 1 : 0) - (hq > 0.88 ? 1 : 0) - (y > D - 2 ? 1 : 0);
      if (x < 4) i = Math.min(4, i + 1);
      let c = T[i];
      if (fol.blossom && fol.bloom && hash2(x >> 1, y >> 1, seed + 5) < fol.bloom) c = fol.blossom[Math.floor(hash2(x, y, seed + 6) * fol.blossom.length)];
      if (fol.snow && hq < 0.75) c = hq < 0.5 ? [246, 249, 252] : [214, 224, 236];
      b.set(x, y, c);
    }
    for (let z = 0; z < Hf; z++) {
      const y = 1 + D + z;
      const hq = hash2(x, y, seed + 1);
      let i = z < 2 ? 2 : 1;
      if (hq < 0.14) i += 1; else if (hq > 0.86) i -= 1;
      if (z > Hf - 3) i = 0;
      b.set(x, y, T[Math.max(0, Math.min(4, i))]);
    }
  }
  b.outline(hex('#1f2c19'));
  for (let x = 4; x < W; x++) for (let y = 0; y < 3; y++) b.under(x, D + Hf + 2 + y, [24, 40, 22], 56);
  return b.canvas();
}

/** Seasonal planting with visible stems, separated flower heads, buds and a low dressed stone edge. */
function flowerBed(wm: number, dm: number, season: Season, seed: number, kerb = true, field = false): HTMLCanvasElement {
  const W = Math.round(wm * S) + 4, D = Math.round(dm * S), KZ = kerb ? 4 : 0;
  const b = new Buf(W, D + KZ + 14), top = 12;
  const pen: PixelPen = (x, y, color) => b.set(x, y, color);
  const soil = [hex('#76533c'), hex('#684832'), hex('#583e2d'), hex('#89654a')];
  for (let y = top; y < top + D; y++) for (let x = 2; x < W - 2; x++) {
    if (!kerb && !field && ((x < 5 || x > W - 6) && (y < top + 3 || y > top + D - 4))) continue;
    const h = hash2(x, y, seed);
    b.set(x, y, h < .08 ? soil[2] : h > .91 ? soil[3] : soil[((y - top) % 7) < 2 ? 1 : 0]);
    if (season === 'winter' && (hash2(x >> 2, y >> 1, seed + 1) > .4 || y === top)) b.set(x, y, y % 4 ? hex('#e2e9e7') : hex('#bdcfcf'));
  }
  if (kerb) {
    const stone = [hex('#ded5be'), hex('#b4a48b'), hex('#8c7b65'), hex('#f2e7ce')];
    for (let x = 1; x < W - 1; x++) {
      b.set(x, top - 1, stone[3]); b.set(x, top, x % 9 === 0 ? stone[2] : stone[0]);
      for (let z = 0; z <= KZ; z++) b.set(x, top + D + z, z === 0 ? stone[0] : z === KZ || x % 9 === 0 ? stone[2] : stone[1]);
      b.under(x + 1, top + D + KZ + 1, [46, 54, 34], 60);
    }
    for (let y = top - 1; y <= top + D; y++) {
      b.set(1, y, y % 7 ? stone[0] : stone[2]); b.set(2, y, stone[3]);
      b.set(W - 2, y, stone[2]); b.set(W - 3, y, y % 7 ? stone[1] : stone[2]);
    }
    for (let i = 0; i < 3; i++) b.set(4 + i * 15, top + D + 2, hex('#728150'));
  }
  const stepX = field ? 9 : 10, stepY = field ? 8 : 7;
  for (let row = 0, y = top + 5; y < top + D - 1; y += stepY, row++) {
    for (let col = 0, x = 6 + (row % 2) * 4; x < W - 4; x += stepX, col++) {
      const cx = x + Math.floor(hash2(col, row, seed) * 3) - 1;
      const cy = y + Math.floor(hash2(col, row, seed + 2) * 2);
      const color = field ? bloomColor('spring', seed) : bloomColor(season, seed + Math.floor(col / 3));
      if (field && season !== 'spring') {
        if (season === 'winter') { if ((col + row) % 3 === 0) sprig(pen, cx, cy, seed + col, true); }
        else if (season === 'summer') sprig(pen, cx, cy, seed + col);
        else { sprig(pen, cx, cy, seed + col, true); if ((row + col) % 2 === 0) fallenLeaf(pen, cx - 2, cy, seed + row); }
      } else {
        const kind: Bloom = season === 'spring' ? 'tulip' : season === 'summer' ? ((row + col) % 3 ? 'daisy' : 'violet') : season === 'autumn' ? 'mum' : 'cabbage';
        flower(pen, cx, cy, kind, color, season !== 'winter' && hash2(col, row, seed + 4) < .18);
      }
    }
  }
  return b.canvas();
}

/** 观赏草 (狼尾草): a fountain of thin blades arching out from the foot; plumes in summer and autumn, straw in winter. */
function grassClump(season: Season, seed: number): HTMLCanvasElement {
  const W = 22, Hh = 18;
  const b = new Buf(W, Hh);
  const fx = 11, fy = Hh - 3;
  const T = season === 'winter' ? P5('#7a6a44', '#94845a', '#ae9c6c', '#c4b282', '#d8c89a')
    : season === 'autumn' ? P5('#5e6a34', '#7c883e', '#9ca44e', '#bcbc68', '#d6d28a')
      : P5('#2f5a2a', '#3f7834', '#55963e', '#74b04e', '#98c866');
  const PLUME = season === 'autumn' ? [hex('#e8d6b0'), hex('#d8c098')] : [hex('#efe2c8'), hex('#e2c6c0')];
  for (let k = 0; k < 14; k++) {
    const a = -Math.PI / 2 + (hash2(k, 1, seed) - 0.5) * 2.5;            // fanning out from the foot
    const L = 7 + hash2(k, 2, seed) * 7;
    let x = fx + (hash2(k, 4, seed) - 0.5) * 3, y = fy;
    for (let t = 0; t < L; t++) {
      const droop = (t / L) ** 2 * 0.9;                                    // the tips arch over and down
      x += Math.cos(a) * 0.9;
      y += Math.sin(a) * 0.85 + droop;
      const lit = -Math.cos(a) * 0.3 + (t / L) * 0.6 + (hash2(k, t, seed) - 0.5) * 0.3;
      b.set(x, y, T[lit > 0.55 ? 4 : lit > 0.3 ? 3 : lit > 0.05 ? 2 : 1]);
    }
    if (season !== 'winter' && season !== 'spring' && k % 3 === 0) {
      b.set(x, y - 1, PLUME[0]); b.set(x + 1, y, PLUME[1]); b.set(x, y, PLUME[0]);
    }
  }
  b.outline(hex('#1f2c19'));
  footShadow(b, fx, fy + 1, 5);
  return b.canvas();
}

// ---- species ------------------------------------------------------------------------------------------------

const OUT_G = hex('#1f2e1b');
const BARE = null;
const WILLOW: TreeSpec = {
  cw: 6.5, ch: 6, cb: 2.6, shape: 'weep', tw: 6, bark: 'dark', limbs: 4, outline: OUT_G, seed: 81,
  seasons: {
    spring: { tones: P5('#4f7a2a', '#6a9a34', '#8cba48', '#acd25e', '#cce67e') },
    summer: { tones: P5('#3a6a28', '#4f8432', '#6aa040', '#88ba52', '#a8d06a') },
    autumn: { tones: P5('#7a7a2a', '#98943a', '#b8b04a', '#d2c85e', '#e6dc7a') },
    winter: { tones: P5('#7a6a3a', '#94824a', '#ab9a5c', '#c2b06e', '#d6c486') },
  },
};

const SPECIES: Record<string, TreeSpec> = {
  // 法桐（悬铃木，俗称梧桐）: tall, broad, a mottled pale trunk forking low into big limbs
  wutong: {
    cw: 7.5, ch: 8.5, cb: 3.6, shape: 'round', tw: 9, bark: 'plane', limbs: 4, n: 34, rmin: 0.24, rmax: 0.42, outline: OUT_G, seed: 101,
    seasons: {
      spring: { tones: P5('#3f6a26', '#558a30', '#72a83e', '#94c452', '#b6dc6c') },
      summer: { tones: P5('#2f5a24', '#3f742c', '#57923a', '#76b04a', '#98c862') },
      autumn: { tones: P5('#7a5a24', '#9a742c', '#ba923a', '#d4b04e', '#e8ca6a'), sparse: 0.08 },
      winter: BARE,
    },
  },
  // 香樟: evergreen dome of glossy leaves; reddish new growth in spring
  camphor: {
    cw: 6.5, ch: 6.5, cb: 2.4, shape: 'round', tw: 7, bark: 'brown', limbs: 3, n: 34, outline: OUT_G, seed: 11,
    seasons: {
      spring: { tones: P5('#2e5a2a', '#3f7a35', '#579a42', '#7cbc55', '#a4d26c'), blossom: [hex('#a8784a'), hex('#c89a5a')], bloom: 0.05 },
      summer: { tones: P5('#2a5228', '#3a7032', '#4f8e3e', '#6eae50', '#92c868') },
      autumn: { tones: P5('#2c5428', '#3c7232', '#52903e', '#72ae50', '#96c668'), blossom: [hex('#8a5a3a')], bloom: 0.02 },
      winter: { tones: P5('#284a28', '#365f30', '#487a3a', '#62964a', '#80ae5e'), snow: true },
    },
  },
  // 银杏: tall upright oval, fan leaves; brilliant yellow in autumn, bare in winter
  ginkgo: {
    cw: 4.2, ch: 8.5, cb: 2.6, shape: 'cone', tw: 6, bark: 'grey', limbs: 3, n: 30, outline: OUT_G, seed: 23,
    seasons: {
      spring: { tones: P5('#4a7a24', '#629a2c', '#80b83a', '#a2d04e', '#c4e46a') },
      summer: { tones: P5('#3a6a24', '#4e8a2c', '#68a63a', '#88c04c', '#aad466') },
      autumn: { tones: P5('#a8781a', '#c89a1e', '#e2bc2a', '#f2d64a', '#fbea7a') },
      winter: BARE,
    },
  },
  // 樱花: low and spreading; a cloud of pink in spring, orange-red in autumn
  cherry: {
    cw: 6, ch: 4.2, cb: 1.8, shape: 'spread', tw: 5, bark: 'cherry', limbs: 4, n: 30, rmin: 0.3, rmax: 0.5, outline: hex('#3a2a2c'), seed: 37,
    seasons: {
      spring: { tones: P5('#b56b86', '#d48aa5', '#eaa9c0', '#f8c9d8', '#ffe6ee'), blossom: [hex('#ffffff'), hex('#fff0f5')], bloom: 0.14 },
      summer: { tones: P5('#2f5a2a', '#417a34', '#5a9a42', '#7aba54', '#9cd06a') },
      autumn: { tones: P5('#8a3a26', '#b0502c', '#cc6e36', '#e0904a', '#eeb066'), sparse: 0.1 },
      winter: BARE,
    },
  },
  // 水杉: a narrow, very tall cone of feathery needles; rust in autumn, bare in winter
  metasequoia: {
    cw: 3.2, ch: 12, cb: 2.2, shape: 'cone', tw: 6, bark: 'red', limbs: 3, n: 40, rmin: 0.3, rmax: 0.5, outline: OUT_G, seed: 47,
    seasons: {
      spring: { tones: P5('#3e6e2c', '#548c34', '#70aa42', '#90c454', '#b2da70') },
      summer: { tones: P5('#2e5e2a', '#407a32', '#58963e', '#76b04e', '#96c864') },
      autumn: { tones: P5('#7a3a1e', '#9a4e24', '#b8662e', '#d2843e', '#e4a256') },
      winter: BARE,
    },
  },
  // 桂花: small dense evergreen; golden flowers in autumn (the campus smells of it in October)
  osmanthus: {
    cw: 3.6, ch: 3.4, cb: 1.0, shape: 'round', tw: 4, bark: 'grey', limbs: 3, n: 24, outline: OUT_G, seed: 59,
    seasons: {
      spring: { tones: P5('#244a26', '#33622f', '#467e3a', '#5e9a48', '#7ab45c') },
      summer: { tones: P5('#244a26', '#33622f', '#467e3a', '#5e9a48', '#7ab45c') },
      autumn: { tones: P5('#244a26', '#33622f', '#467e3a', '#5e9a48', '#7ab45c'), blossom: [hex('#f2c230'), hex('#e8a628')], bloom: 0.16 },
      winter: { tones: P5('#22442a', '#305a32', '#42743c', '#58904a', '#72a85c'), snow: true },
    },
  },
  // 雪松: tiers of dark blue-green needles to a point; snow on every tier in winter
  cedar: {
    cw: 6.5, ch: 10, cb: 0.8, shape: 'tier', tw: 6, bark: 'dark', limbs: 0, outline: hex('#1a2a22'), seed: 67,
    seasons: {
      spring: { tones: P5('#1e3e34', '#2a5444', '#3a6c54', '#528a68', '#70a882') },
      summer: { tones: P5('#1e3e34', '#2a5444', '#3a6c54', '#528a68', '#70a882') },
      autumn: { tones: P5('#1e3e34', '#2a5444', '#3a6c54', '#528a68', '#70a882') },
      winter: { tones: P5('#1c3a32', '#284e40', '#36644e', '#4c8062', '#689c7a'), snow: true },
    },
  },
  // 广玉兰: dense dark oval of big glossy leaves; large white flowers in early summer
  magnolia: {
    cw: 5, ch: 7.5, cb: 2.0, shape: 'oval', tw: 6, bark: 'grey', limbs: 3, n: 26, rmin: 0.32, rmax: 0.5, outline: OUT_G, seed: 73,
    seasons: {
      spring: { tones: P5('#1f4426', '#2c5c30', '#3e783a', '#56944a', '#74b060') },
      summer: { tones: P5('#1f4426', '#2c5c30', '#3e783a', '#56944a', '#74b060'), blossom: [hex('#fbf8ee'), hex('#efe8d2')], bloom: 0.07, big: true },
      autumn: { tones: P5('#1f4426', '#2c5c30', '#3e783a', '#56944a', '#74b060') },
      winter: { tones: P5('#1d4026', '#2a562e', '#3a7038', '#508c48', '#6aa65c'), snow: true },
    },
  },
  // 紫薇: a small multi-stem tree, clusters of pink in summer, red leaves in autumn
  crape: {
    cw: 3.6, ch: 3.2, cb: 1.2, shape: 'round', tw: 3, bark: 'grey', limbs: 4, n: 22, outline: OUT_G, seed: 89,
    seasons: {
      spring: { tones: P5('#3a6228', '#4e7e32', '#689c40', '#86b852', '#a6d06a') },
      summer: { tones: P5('#3a6228', '#4e7e32', '#689c40', '#86b852', '#a6d06a'), blossom: [hex('#d85a9a'), hex('#e88abc'), hex('#b45ac8')], bloom: 0.3 },
      autumn: { tones: P5('#7a2a26', '#9c3a2c', '#bc5436', '#d4744a', '#e49862'), sparse: 0.08 },
      winter: BARE,
    },
  },
  // 红枫: small maple, red from spring to autumn
  maple: {
    cw: 4.2, ch: 3.8, cb: 1.4, shape: 'round', tw: 4, bark: 'grey', limbs: 3, n: 26, outline: hex('#2e1c1a'), seed: 97,
    seasons: {
      spring: { tones: P5('#6a2226', '#8c2c2e', '#ae3c36', '#cc5a44', '#e2805a') },
      summer: { tones: P5('#5a2226', '#7a2c2c', '#9a3a34', '#b85242', '#d07254') },
      autumn: { tones: P5('#8a1e1a', '#b02a20', '#d2402a', '#e8643a', '#f48c4e') },
      winter: BARE,
    },
  },
  // 龙柏: narrow twisting evergreen column
  cypress: {
    cw: 2.2, ch: 6.5, cb: 0.6, shape: 'column', tw: 3, bark: 'dark', limbs: 0, n: 22, rmin: 0.5, rmax: 0.8, outline: hex('#18281c'), seed: 51,
    seasons: {
      spring: { tones: P5('#1c3a24', '#28502e', '#38683a', '#4e844a', '#6aa05e') },
      summer: { tones: P5('#1c3a24', '#28502e', '#38683a', '#4e844a', '#6aa05e') },
      autumn: { tones: P5('#1c3a24', '#28502e', '#38683a', '#4e844a', '#6aa05e') },
      winter: { tones: P5('#1a3624', '#264a2e', '#34603a', '#487a48', '#62965c'), snow: true },
    },
  },
};

/** Shadow, sway and shedding of a tree species: the crown from cb to cb + ch, as wide as it is deep. */
function treeExtras(id: string, sp: TreeSpec): Pick<PlantKind, 'cast' | 'swayFrom' | 'fall'> {
  return {
    cast: { rx: sp.cw / 2, ry: (sp.cw / 2) * 0.9, cb: sp.cb, ch: sp.ch, tw: sp.tw / 16 },
    swayFrom: Math.round(4 + sp.cb * Z),
    fall: fallFor(id, sp),
  };
}

const NAMES: Record<string, string> = {
  wutong: '梧桐（法桐）', camphor: '香樟', ginkgo: '银杏', cherry: '樱花', metasequoia: '水杉', osmanthus: '桂花', cedar: '雪松',
  magnolia: '广玉兰', crape: '紫薇', maple: '红枫', cypress: '龙柏',
};

const SHRUB_FOL = {
  boxwood: { tones: P5('#244a22', '#336a2c', '#4a8a3a', '#68aa4c', '#8cc464') },
  privet: { tones: P5('#6a7a1e', '#8a9a26', '#aab836', '#c8d24c', '#e0e46c') },
  photinia: { tones: P5('#3a4a24', '#5a3a26', '#8a3a2c', '#bc5038', '#e47a50') },
  azalea: { tones: P5('#2a4a26', '#3a6430', '#4e803c', '#6a9c4c', '#88b660') },
  rose: { tones: P5('#2a4a26', '#3a6430', '#4e803c', '#6a9c4c', '#88b660') },
};
/** What a species sheds each season (第七批 #5). */
function fallFor(id: string, sp: TreeSpec): (s: Season) => Fall | null {
  const deciduous = sp.seasons.winter === null || id === 'willow';
  return (s) => {
    const f = sp.seasons[s];
    if (!f || s === 'winter') return null;
    const leaves = (rate: number): Fall => ({ cols: [f.tones[2], f.tones[3], f.tones[4]], rate });
    if (s === 'spring' && f.blossom && (f.bloom ?? 0) > 0.1) return { cols: [...f.blossom, f.tones[3], f.tones[4]], rate: 1, petals: true };   // 樱花
    if (s === 'spring' && id === 'camphor') return { cols: [hex('#b0603a'), hex('#c98a48'), hex('#d8b25a')], rate: 0.45 };          // 香樟 drops its old leaves in spring
    if (s === 'summer' && f.blossom && id === 'crape') return { cols: f.blossom, rate: 0.35, petals: true };                         // 紫薇
    if (s === 'autumn') {
      if (f.blossom && id === 'osmanthus') return { cols: f.blossom, rate: 0.5, petals: true };                                       // 桂花
      return deciduous ? leaves(id === 'metasequoia' ? 0.6 : 1) : leaves(0.06);
    }
    return leaves(deciduous ? 0.08 : 0.03);
  };
}

const winterize = (f: Foliage): Foliage => ({ tones: f.tones.map((c) => mixc(c, [120, 130, 120], 0.18)), snow: true });

export const PLANTS: PlantKind[] = [
  ...Object.entries(SPECIES).map(([id, sp]): PlantKind => ({
    id, name: NAMES[id], tree: true, solid: { w: Math.max(0.4, sp.tw / 16 + 0.1), h: 0.4 }, paint: (s) => tree(sp, s), ...treeExtras(id, sp),
  })),
  {
    id: 'willow', name: '垂柳', tree: true, solid: { w: 0.5, h: 0.4 }, paint: willow, ...treeExtras('willow', WILLOW),
  },
  {
    id: 'palm', name: '棕榈', tree: true, solid: { w: 0.4, h: 0.3 }, paint: palm,
    cast: { rx: 1.5, ry: 1.3, cb: 3.4, ch: 1.6, tw: 0.3 }, swayFrom: 36,
  },
  {
    id: 'bamboo', name: '竹丛', tree: true, solid: { w: 2.0, h: 1.0 }, paint: bamboo,
    cast: { rx: 1.4, ry: 1.0, cb: 1.2, ch: 5.8, tw: 0.8 }, swayFrom: 26, fall: (s) => (s === 'winter' ? null : { cols: [hex('#4f8a42'), hex('#6ea852'), hex('#96c86c')], rate: 0.05 }),
  },
  { id: 'boxwood', name: '黄杨球', tree: false, solid: { w: 1.0, h: 0.7 }, paint: (s) => shrub(1.3, 1.0, s === 'winter' ? winterize(SHRUB_FOL.boxwood) : SHRUB_FOL.boxwood, 71) },
  { id: 'privet', name: '金叶女贞球', tree: false, solid: { w: 1.0, h: 0.7 }, paint: (s) => shrub(1.2, 0.9, s === 'winter' ? winterize(SHRUB_FOL.privet) : SHRUB_FOL.privet, 73) },
  { id: 'photinia', name: '红叶石楠', tree: false, solid: { w: 1.4, h: 0.8 }, paint: (s) => shrub(1.6, 1.3, s === 'spring' ? { tones: P5('#5a2a22', '#8a3326', '#b8452e', '#de6a44', '#f4986a') } : s === 'winter' ? winterize(SHRUB_FOL.photinia) : SHRUB_FOL.photinia, 61) },
  { id: 'azalea', name: '杜鹃', tree: false, solid: { w: 1.2, h: 0.6 }, paint: (s) => shrub(1.5, 0.8, s === 'spring' ? { ...SHRUB_FOL.azalea, blossom: [hex('#e8508a'), hex('#f27aa8'), hex('#ffffff')], bloom: 0.42 } : s === 'winter' ? winterize(SHRUB_FOL.azalea) : SHRUB_FOL.azalea, 79, false, 'daisy', [0, 3, 2]) },
  { id: 'rose', name: '月季', tree: false, solid: { w: 1.0, h: 0.6 }, paint: (s) => shrub(1.1, 0.9, s === 'winter' ? winterize(SHRUB_FOL.rose) : { ...SHRUB_FOL.rose, blossom: [hex('#d8303a'), hex('#f07aa0'), hex('#f6d040')], bloom: s === 'autumn' ? 0.12 : 0.22 }, 83, false) },
  { id: 'hedge', name: '绿篱', tree: false, solid: { w: 3.0, h: 0.8 }, paint: (s) => hedge(3, s === 'winter' ? winterize(SHRUB_FOL.boxwood) : SHRUB_FOL.boxwood, 7) },
  { id: 'hedge_red', name: '红叶石楠绿篱', tree: false, solid: { w: 3.0, h: 0.8 }, paint: (s) => hedge(3, s === 'winter' ? winterize(SHRUB_FOL.photinia) : SHRUB_FOL.photinia, 9) },
  { id: 'flowerbed', name: '花坛', tree: false, solid: { w: 3.0, h: 1.4 }, variants: 4, paint: (s, v = 0) => flowerBed(3, 1.4, s, 3 + v * 7) },
  { id: 'tulips', name: '郁金香', tree: false, solid: { w: 0, h: 0 }, variants: 4, paint: (s, v = 0) => flowerBed(4, 2.5, s, 17 + v * 7, false, true) },
  // 第七批 #7: lawn edges
  { id: 'grass_clump', name: '观赏草', tree: false, solid: { w: 0, h: 0 }, paint: (s) => grassClump(s, 31), swayFrom: 3, cast: { rx: 0.45, ry: 0.35, cb: 0, ch: 0.8, tw: 0 } },
  { id: 'border', name: '花境', tree: false, solid: { w: 0, h: 0 }, variants: 4, paint: (s, v = 0) => flowerBed(3, 1.0, s, 29 + v * 7, false), cast: { rx: 1.5, ry: 0.5, cb: 0, ch: 0.35, tw: 0 } },
  // trees standing on paving, in a cast-iron grate
  ...(['ginkgo', 'camphor'] as const).map((id): PlantKind => ({
    id: `${id}_pit`, name: `${NAMES[id]}（树池）`, tree: true, solid: { w: 1.2, h: 0.7 }, paint: (s) => tree(SPECIES[id], s, true), ...treeExtras(id, SPECIES[id]),
  })),
];

// low plants: a shadow from their bulk, no sway
for (const k of PLANTS) {
  if (k.cast) continue;
  const LOW: Record<string, [number, number, number]> = {
    boxwood: [0.65, 0.55, 1.0], privet: [0.6, 0.5, 0.9], photinia: [0.8, 0.65, 1.3], azalea: [0.75, 0.55, 0.8], rose: [0.55, 0.45, 0.9],
    hedge: [1.5, 0.35, 0.9], hedge_red: [1.5, 0.35, 0.9],
  };
  const l = LOW[k.id];
  if (l) k.cast = { rx: l[0], ry: l[1], cb: 0, ch: l[2], tw: 0 };
}

export const PLANT_BY_ID: Record<string, PlantKind> = Object.fromEntries(PLANTS.map((p) => [p.id, p]));
