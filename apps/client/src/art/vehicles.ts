/**
 * Parked vehicles (第六批 用户: 小轿车、豪车、大巴), seen from above the south side like everything else.
 * One catalogue entry per variant (prop `v`): body type + paint. Four headings: e / w (a flank faces the camera),
 * s (nose towards the camera), n (tail towards the camera). Sprites are anchored at the bottom centre; the ground
 * footprint is the top view of the body.
 *
 * Each vehicle is a small heightfield — the lower body (bonnet, boot, flanks) and the cabin on top of it, whose
 * roof slopes down into the windscreen and rear window — rendered in 3/4 view row by row from the back (north) to
 * the front, so the glasshouse stands up off the body and its side windows and windscreen show as faces.
 */
import { hex, type RGB } from './noise';

export type VehicleKind = 'sedan' | 'suv' | 'lux' | 'sport' | 'minibus' | 'bus';
export type Heading = 'e' | 'w' | 's' | 'n';

interface Spec {
  /** length / width of the footprint (px), total height (px), lower body height (px) */
  L: number; W: number; H: number; Hb: number;
  /** cabin from c0 to c1 (fractions of the length from the rear); the roof is flat between r0 and r1 */
  c0: number; r0: number; r1: number; c1: number;
  /** cabin inset from the flanks (px) */
  inset: number;
}

const SPECS: Record<VehicleKind, Spec> = {
  sedan: { L: 72, W: 28, H: 15, Hb: 8, c0: 0.2, r0: 0.3, r1: 0.6, c1: 0.74, inset: 3 },
  suv: { L: 76, W: 30, H: 18, Hb: 10, c0: 0.06, r0: 0.1, r1: 0.64, c1: 0.76, inset: 2 },
  lux: { L: 82, W: 30, H: 15, Hb: 8, c0: 0.2, r0: 0.3, r1: 0.6, c1: 0.73, inset: 3 },
  sport: { L: 70, W: 30, H: 11, Hb: 6, c0: 0.32, r0: 0.42, r1: 0.56, c1: 0.68, inset: 4 },
  minibus: { L: 112, W: 34, H: 26, Hb: 10, c0: 0.02, r0: 0.03, r1: 0.88, c1: 0.95, inset: 1 },
  bus: { L: 176, W: 40, H: 34, Hb: 11, c0: 0.01, r0: 0.015, r1: 0.95, c1: 0.985, inset: 1 },
};

export interface Variant { kind: VehicleKind; body: RGB; roof?: RGB; stripe?: RGB }

const C = (h: string) => hex(h);
/** The catalogue: the pipeline picks `v` by weight (sedans most, a few luxury cars, buses only in bus bays). */
export const VEHICLES: Variant[] = [
  { kind: 'sedan', body: C('#eeeeea') }, { kind: 'sedan', body: C('#c4cad0') }, { kind: 'sedan', body: C('#2e3136') },
  { kind: 'sedan', body: C('#c23b33') }, { kind: 'sedan', body: C('#3b68ad') }, { kind: 'sedan', body: C('#7d838a') },
  { kind: 'sedan', body: C('#cdb894') }, { kind: 'sedan', body: C('#2f5d4a') },
  { kind: 'suv', body: C('#eeeeea') }, { kind: 'suv', body: C('#2e3136') }, { kind: 'suv', body: C('#8a9097') },
  { kind: 'suv', body: C('#5a3b33') }, { kind: 'suv', body: C('#3d5f8a') },
  { kind: 'lux', body: C('#1d2024') }, { kind: 'lux', body: C('#1f3150') }, { kind: 'lux', body: C('#f4f3ef'), roof: C('#25282c') },
  { kind: 'sport', body: C('#d23a2e') }, { kind: 'sport', body: C('#e3b12e') },
  { kind: 'minibus', body: C('#f2f2ee'), stripe: C('#2f6fb5') }, { kind: 'minibus', body: C('#f2f2ee'), stripe: C('#2f8f5a') },
  { kind: 'bus', body: C('#f4f4f0'), stripe: C('#2f6fb5') }, { kind: 'bus', body: C('#f4f4f0'), stripe: C('#c8392f') },
];

const GLASS = C('#2f4152'), GLASS_HI = C('#86a9c4');
const TYRE = C('#1f2226'), RIM = C('#a7adb3'), RIM_HI = C('#dde1e4');
const HEAD = C('#fff3c4'), TAIL = C('#d8352b'), TAIL_DK = C('#8f231c'), CHROME = C('#d9dde0'), GRILLE = C('#2a2d32');
const PLATE = C('#2a5fb8'), PLATE_TXT = C('#eef2f6'), OUT = C('#2b1d1a'), SILL = C('#2b2e33'), POD = C('#dfe2e3');

class Buf {
  readonly d: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint8ClampedArray(w * h * 4); }
  put(x: number, y: number, c: RGB, k = 1, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.d[i] = c[0] * k; this.d[i + 1] = c[1] * k; this.d[i + 2] = c[2] * k; this.d[i + 3] = a;
  }
  solid(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] === 255; }
  outline() {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.solid(x, y)) continue;
      if (this.solid(x - 1, y) || this.solid(x + 1, y) || this.solid(x, y - 1) || this.solid(x, y + 1)) add.push(y * this.w + x);
    }
    for (const i of add) { this.d[i * 4] = OUT[0]; this.d[i * 4 + 1] = OUT[1]; this.d[i * 4 + 2] = OUT[2]; this.d[i * 4 + 3] = 255; }
  }
  /** soft contact shadow (drawn first, under the body) */
  shadow(x0: number, y0: number, w: number, h: number) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const dx = (x - x0 - w / 2) / (w / 2), dy = (y - y0 - h / 2) / (h / 2);
      if (dx * dx + dy * dy <= 1) this.put(x, y, [20, 22, 26], 1, 70);
    }
  }
  canvas(flip = false): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w; cv.height = this.h;
    const img = new ImageData(this.w, this.h);
    if (!flip) img.data.set(this.d);
    else for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const s = (y * this.w + x) * 4, t = (y * this.w + (this.w - 1 - x)) * 4;
      for (let k = 0; k < 4; k++) img.data[t + k] = this.d[s + k];
    }
    cv.getContext('2d')!.putImageData(img, 0, 0);
    return cv;
  }
}

/** Height (px) of the vehicle at `u` (0 rear … 1 front) and `e` px from the nearer flank; 0 = not there. */
function heightAt(sp: Spec, u: number, e: number): number {
  if ((u < 0.025 || u > 0.975) && e < 2) return 0;                       // rounded corners
  if (u < 0 || u > 1) return 0;
  if (e >= sp.inset && u >= sp.c0 && u <= sp.c1) {
    if (u >= sp.r0 && u <= sp.r1) return sp.H;
    const t = u < sp.r0 ? (u - sp.c0) / (sp.r0 - sp.c0) : (sp.c1 - u) / (sp.c1 - sp.r1);
    return Math.round(sp.Hb + (sp.H - sp.Hb) * t);
  }
  return sp.Hb;
}

/** Colour of an upward-facing pixel (roof, bonnet, boot, glass slopes). */
function topColour(v: Variant, sp: Spec, u: number, e: number, across: number, h: number): [RGB, number] {
  const bigV = v.kind === 'bus' || v.kind === 'minibus';
  const k0 = 1.07 - (across / sp.W) * 0.12;                                 // light from the north-west
  if (h > sp.Hb) {
    if (h < sp.H) return [(Math.round(u * 120) + across) % 9 < 2 ? GLASS_HI : GLASS, 1];   // windscreen / rear window
    if (bigV && u > 0.38 && u < 0.6 && e > sp.inset + 4) return [POD, e === sp.inset + 5 ? 0.86 : 1.02];   // roof AC pod
    if (v.kind === 'suv' && (e === sp.inset + 2) && u > sp.r0 + 0.05 && u < sp.r1 - 0.05) return [CHROME, 0.92];   // roof rails
    return [v.roof ?? v.body, k0 * 1.08 * (e === sp.inset ? 0.9 : 1)];
  }
  if (e === 0) return [v.body, k0 * 0.84];
  if (!bigV && Math.abs(u - (sp.c1 + 1) / 2) < 0.007) return [v.body, k0 * 0.9];   // bonnet crease
  return [v.body, k0];
}

/**
 * Colour of a camera-facing vertical pixel at height z (px above the ground). `flank` = a side face (else the nose
 * or tail face); u = position along the length (flanks) or across (ends, 0..1).
 */
function faceColour(v: Variant, sp: Spec, z: number, u: number, flank: boolean, front: boolean, x: number, cabinTop: number): [RGB, number] {
  const bigV = v.kind === 'bus' || v.kind === 'minibus';
  if (z > sp.Hb) {
    // glasshouse: side windows / windscreen / rear window
    if (z === cabinTop - 1) return [v.roof ?? v.body, 0.8];
    if (flank) {
      const pillar = bigV ? (x % 16) < 2 : Math.abs(u - (sp.r0 + sp.r1) / 2) < 0.025;
      if (pillar) return [v.roof ?? v.body, 0.78];
      if (bigV && u > 0.86 && u < 0.93) return [GLASS, (z & 1) ? 0.92 : 1];   // the door
    }
    return [(x + z) % 11 === 0 ? GLASS_HI : GLASS, 1];
  }
  const belt = sp.Hb - 1;
  if (z === belt) return [v.kind === 'lux' ? CHROME : v.body, v.kind === 'lux' ? 1 : 0.74];
  if (z <= 1) return [SILL, 1];
  if (v.stripe && z >= belt - 4 && z < belt - 1) return [v.stripe, 1];
  if (flank) {
    if (!bigV && (Math.abs(u - (sp.r0 + sp.r1) / 2) < 0.008 || Math.abs(u - sp.r1 - 0.02) < 0.008)) return [v.body, 0.66];   // door seams
    if (!bigV && z === belt - 2 && (Math.abs(u - sp.r0 - 0.06) < 0.02 || Math.abs(u - sp.r1 + 0.03) < 0.02)) return [v.body, 1.12];   // handles
    if (z >= belt - 3 && z < belt) {
      if (u > 0.975) return [front ? HEAD : TAIL, 1];
      if (u < 0.025) return [front ? TAIL : HEAD, 1];
    }
    return [v.body, 0.86];
  }
  // nose / tail
  const lx = Math.min(u, 1 - u) * sp.W;
  const zz = belt - z;
  if (front) {
    if (zz >= 1 && zz <= 2 && lx < 6) return [HEAD, 1];
    if (zz >= 1 && zz <= 3 && lx >= 8) return [v.kind === 'lux' ? CHROME : GRILLE, v.kind === 'lux' && (x & 1) ? 0.8 : 1];
  } else if (zz >= 1 && zz <= 3 && lx < 6) return [zz === 1 ? TAIL : TAIL_DK, 1];
  if (z >= 2 && z <= 4 && lx > sp.W / 2 - (bigV ? 6 : 5)) return [(z === 3 && x % 2 === 1) ? PLATE_TXT : PLATE, 1];   // 蓝牌
  return [v.body, 0.84 - Math.abs(u - 0.5) * 0.1];
}

/**
 * Render one column of the heightfield: ground rows g = 0..n-1 from north to south, each drawing its top pixel at
 * (base + g − h) and, where the next row is lower, the vertical face down to the next row's top.
 */
function column(b: Buf, x: number, base: number, n: number, hAt: (g: number) => number,
  top: (g: number, h: number) => [RGB, number], face: (g: number, z: number, cabinTop: number) => [RGB, number]) {
  for (let g = 0; g < n; g++) {
    const h = hAt(g);
    if (h <= 0) continue;
    const hn = g + 1 < n ? hAt(g + 1) : 0;
    const [tc, tk] = top(g, h);
    b.put(x, base + g - h, tc, tk);
    for (let sy = base + g - h + 1; sy <= base + g - hn; sy++) {
      const z = h - (sy - (base + g - h));
      if (z < 0) break;
      const [fc, fk] = face(g, z, h);
      b.put(x, sy, fc, fk);
    }
  }
}

/** A parked vehicle sprite. */
export function vehicleSprite(v: number, hd: Heading): HTMLCanvasElement {
  const vr = VEHICLES[((v % VEHICLES.length) + VEHICLES.length) % VEHICLES.length];
  const sp = SPECS[vr.kind];
  const { L, W, H } = sp;
  const edge = (a: number) => Math.min(a, W - 1 - a);
  if (hd === 'e' || hd === 'w') {
    // length along x (rear at the left, the sprite is mirrored for west), width along the ground rows
    const b = new Buf(L + 4, W + H + 4);
    const base = H + 1;
    b.shadow(1, W + H - 3, L + 2, 7);
    for (let x = 0; x < L; x++) {
      const u = x / (L - 1);
      column(b, 2 + x, base, W, (g) => heightAt(sp, u, edge(g)),
        (g, h) => topColour(vr, sp, u, edge(g), g, h),
        (_g, z, ct) => faceColour(vr, sp, z, u, true, true, x, ct));
    }
    // wheels on the near flank, half under the body
    const R = vr.kind === 'bus' || vr.kind === 'minibus' ? 7 : vr.kind === 'sport' ? 5 : 5;
    for (const a of vr.kind === 'bus' ? [0.17, 0.8] : [0.19, 0.8]) {
      const cx = 2 + Math.round(L * a), cy = base + W - 2;
      for (let dx = -R - 1; dx <= R + 1; dx++) for (let dy = -R - 1; dy <= 0; dy++) {
        const r = Math.hypot(dx, dy);
        if (r <= R + 1 && r > R) b.put(cx + dx, cy + dy, vr.body, 0.55);       // wheel arch
      }
      for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= 2; dy++) {
        const r = Math.hypot(dx, dy);
        if (r > R) continue;
        b.put(cx + dx, cy + dy, r < R * 0.5 ? (dx + dy < 0 ? RIM_HI : RIM) : TYRE);
      }
    }
    b.outline();
    return b.canvas(hd === 'w');
  }
  // nose (s) or tail (n) towards the camera: the length runs down the sprite
  const b = new Buf(W + 4, L + H + 4);
  const base = H + 1;
  b.shadow(0, L + H - 2, W + 4, 7);
  for (let x = 0; x < W; x++) {
    const e = edge(x);
    column(b, 2 + x, base, L, (g) => heightAt(sp, hd === 's' ? g / (L - 1) : 1 - g / (L - 1), e),
      (g, h) => topColour(vr, sp, hd === 's' ? g / (L - 1) : 1 - g / (L - 1), e, x, h),
      (_g, z, ct) => faceColour(vr, sp, z, x / (W - 1), false, hd === 's', x, ct));
  }
  // tyres peeking out under the bumper
  for (const tx of [2, W - 3]) for (let y = base + L - 2; y < base + L + 1; y++) for (let k = 0; k < 3; k++) b.put(tx + k, y, TYRE);
  b.outline();
  return b.canvas();
}

/** Ground footprint (m) of a variant: [length, width]. */
export function vehicleSize(v: number): [number, number] {
  const sp = SPECS[VEHICLES[((v % VEHICLES.length) + VEHICLES.length) % VEHICLES.length].kind];
  return [sp.L / 16, sp.W / 16];
}
