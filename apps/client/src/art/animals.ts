/**
 * 校园小动物 sprites (第八批 #3): cats and dogs in 13 coats, painted procedurally in the characters' Stardew style —
 * soft shapes (body / head / ears / legs / tail ellipses and strokes) filled with the coat's pattern, lit from above,
 * the far legs darker, a 1 px dark outline. 24 × 20 px a frame; the feet stand on row 18.
 *
 *   0–15  walk: down, left, right, up × 4 frames      16–19  sit: down, left, right, up
 *   20–21 lie left / right        22–23 asleep (curled up, breathing)
 *   24–27 groom (cats: licking a paw; dogs: sitting, wagging) left ×2, right ×2
 *   28–29 stretch (dogs: a play bow) left / right      30 happy (sitting, eyes shut)     31–32 eating left / right
 */
import { COAT_BY_ID, type Species } from '@cziu/shared';
import { hex, pack, type RGB } from './noise';

export const ANIMAL_W = 24;
export const ANIMAL_H = 20;
export const ANIMAL_FRAMES = 33;
/** the feet row: the sprite's origin y = FOOT / ANIMAL_H */
export const ANIMAL_FOOT = 18.5;

// regions a pixel can belong to
const BODY = 1, HEAD = 2, EAR = 3, EAR_IN = 4, LEG = 5, TAIL = 6, MUZZLE = 7, NOSE = 8, EYE = 9, COLLAR = 10, BELL = 11, EYE_SHUT = 12, BROW = 13;

/** A frame being built: region per pixel plus the pixel's position inside its shape (−1 … 1), far side flag. */
class Model {
  readonly reg = new Uint8Array(ANIMAL_W * ANIMAL_H);
  readonly lx = new Float32Array(ANIMAL_W * ANIMAL_H);
  readonly ly = new Float32Array(ANIMAL_W * ANIMAL_H);
  readonly far = new Uint8Array(ANIMAL_W * ANIMAL_H);

  put(x: number, y: number, r: number, lx: number, ly: number, far = 0) {
    if (x < 0 || y < 0 || x >= ANIMAL_W || y >= ANIMAL_H) return;
    const i = y * ANIMAL_W + x;
    this.reg[i] = r;
    this.lx[i] = lx;
    this.ly[i] = ly;
    this.far[i] = far;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, r: number, far = 0) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v <= 1) this.put(x, y, r, u, v, far);
    }
  }

  /** A stroke through points, w px thick; ly runs −1 at the start to 1 at the end. */
  stroke(pts: [number, number][], w: number, r: number, far = 0) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.ceil(L * 3));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        const s = total ? ((run + L * t) / total) * 2 - 1 : 0;
        for (let yy = Math.floor(y - w / 2); yy <= Math.floor(y + w / 2 - 0.01); yy++) for (let xx = Math.floor(x - w / 2); xx <= Math.floor(x + w / 2 - 0.01); xx++) this.put(xx, yy, r, 0, s, far);
      }
      run += L;
    }
  }

  tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number, far = 0) {
    const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.ceil(Math.max(ax, bx, cx)), y0 = Math.floor(Math.min(ay, by, cy)), y1 = Math.ceil(Math.max(ay, by, cy));
    const s = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d1 = s(px, py, ax, ay, bx, by), d2 = s(px, py, bx, by, cx, cy), d3 = s(px, py, cx, cy, ax, ay);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) this.put(x, y, r, 0, (py - Math.min(ay, by, cy)) / Math.max(1, y1 - y0) * 2 - 1, far);
    }
  }

  dot(x: number, y: number, r: number) {
    this.put(Math.floor(x), Math.floor(y), r, 0, 0);
  }

  /** Mirror left ↔ right (a left-facing view → the right-facing one). */
  mirror(): Model {
    const m = new Model();
    for (let y = 0; y < ANIMAL_H; y++) for (let x = 0; x < ANIMAL_W; x++) {
      const i = y * ANIMAL_W + x, j = y * ANIMAL_W + (ANIMAL_W - 1 - x);
      m.reg[j] = this.reg[i]; m.lx[j] = -this.lx[i]; m.ly[j] = this.ly[i]; m.far[j] = this.far[i];
    }
    return m;
  }
}

// ------------------------------------------------------------------------------------------------ coats

interface Coat {
  base: RGB;
  dark: RGB;
  light: RGB;
  eye: RGB;
  nose: RGB;
  line: RGB;
  /** which of base / dark / light / p (a patch colour) a pixel takes */
  pick(reg: number, lx: number, ly: number, x: number, y: number, view: View): RGB;
}

type View = 'side' | 'front' | 'back';

/** smooth value noise in [0, 1) (patches of calico / tortie fur) */
function vnoise(x: number, y: number, seed: number): number {
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * sx, b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * sx;
  return a + (b - a) * sy;
}

const PINK = hex('#e98f97');
const DARK_LINE = hex('#141216');
const WARM_LINE = hex('#3a281e');

/** belly / chest / muzzle / paws: the parts that are white on a bicolour coat */
function underside(reg: number, lx: number, ly: number, view: View): boolean {
  if (reg === MUZZLE) return true;
  if (reg === LEG) return ly > 0.25;
  if (reg === BODY) return view === 'front' ? ly > -0.2 && Math.abs(lx) < 0.75 : view === 'side' ? ly > 0.35 || (lx < -0.55 && ly > -0.35) : ly > 0.75;
  if (reg === HEAD) return view === 'front' ? ly > 0.3 : view === 'side' ? ly > 0.45 && lx < 0.2 : false;
  return false;
}

function coat(id: string): Coat {
  const mk = (base: string, dark: string, light: string, eye: string, nose: RGB, line: RGB, pick: Coat['pick']): Coat =>
    ({ base: hex(base), dark: hex(dark), light: hex(light), eye: hex(eye), nose, line, pick });
  const c = (s: string) => hex(s);
  switch (id) {
    case 'orange': return mk('#e99a42', '#c26b22', '#f8e4c4', '#6f9a2c', PINK, WARM_LINE, function (this: Coat, reg, lx, ly, x, y, view) {
      if (underside(reg, lx, ly, view) && (reg !== BODY || ly > 0.5 || view !== 'side')) return this.light;
      if (reg === TAIL && (x + y) % 3 === 0) return this.dark;
      if (reg === BODY && ly < 0.25 && x % 3 === 0) return this.dark;
      if (reg === HEAD && ly < -0.35 && x % 2 === 0) return this.dark;
      if (reg === LEG && ly < 0 && y % 2 === 0) return this.dark;
      return this.base;
    });
    case 'tabby': return mk('#9b8a6c', '#4c4031', '#d9ccb1', '#7a9a3a', PINK, WARM_LINE, function (this: Coat, reg, lx, ly, x, y, view) {
      if (reg === MUZZLE || (underside(reg, lx, ly, view) && reg === BODY && ly > 0.55)) return this.light;
      if (reg === TAIL) return (x + y) % 2 === 0 ? this.dark : this.base;
      if (reg === BODY && ly < 0.45 && (x % 2 === 0 || (y % 3 === 0 && ly < -0.3))) return this.dark;
      if (reg === HEAD && ly < -0.2 && (x % 2 === 1)) return this.dark;
      if (reg === LEG && y % 2 === 0) return this.dark;
      return this.base;
    });
    case 'tuxedo': return mk('#2c2a30', '#1c1b20', '#f4f2ec', '#d8c23a', PINK, DARK_LINE, function (this: Coat, reg, lx, ly, _x, _y, view) {
      if (underside(reg, lx, ly, view)) return this.light;
      if (reg === HEAD && view === 'front' && Math.abs(lx) < 0.18 && ly > -0.2) return this.light;   // the blaze
      return this.base;
    });
    case 'calico': return mk('#f4f1ea', '#2e2a2a', '#f4f1ea', '#c2a02c', PINK, WARM_LINE, function (this: Coat, reg, lx, ly, _x, _y, view) {
      if (underside(reg, lx, ly, view)) return this.light;
      if (reg === EAR) return lx < 0 ? c('#e08a3a') : this.dark;
      if (reg !== BODY && reg !== HEAD && reg !== TAIL) return this.base;
      const n = vnoise(lx * 1.7 + reg * 3.1, ly * 1.7 + 0.4, 11);
      return n > 0.6 ? c('#e08a3a') : n < 0.3 ? this.dark : this.base;
    });
    case 'tortie': return mk('#35261f', '#221812', '#b9672c', '#d0a838', hex('#6a4a40'), DARK_LINE, function (this: Coat, reg, lx, ly, x, y) {
      if (reg === MUZZLE) return c('#5a3a28');
      if (reg === LEG && ly > 0.5) return this.base;
      const n = vnoise(x * 0.7, y * 0.7, 23) + vnoise(lx * 2 + reg, ly * 2, 7) * 0.4;
      return n > 0.85 ? this.light : n > 0.7 ? c('#8a4a22') : this.base;
    });
    case 'black': return mk('#2a2830', '#1a191e', '#3d3b46', '#e8c838', hex('#4a3a42'), DARK_LINE, function (this: Coat, reg, _lx, ly) {
      if ((reg === BODY || reg === HEAD) && ly < -0.6) return this.light;
      return this.base;
    });
    case 'white': return mk('#f4f2ec', '#d6d0c6', '#ffffff', '#5aa0e0', PINK, hex('#5a4a40'), function (this: Coat, reg, _lx, ly) {
      if ((reg === BODY || reg === TAIL) && ly > 0.55) return this.dark;
      return this.base;
    });
    case 'blue': return mk('#8a97aa', '#6c788c', '#aab4c4', '#e8a030', hex('#7a6a78'), hex('#2a2a36'), function (this: Coat, reg, _lx, ly) {
      if ((reg === BODY || reg === HEAD) && ly < -0.6) return this.light;
      if ((reg === BODY || reg === TAIL) && ly > 0.6) return this.dark;
      return this.base;
    });
    // dogs
    case 'yellow': return mk('#d8a25a', '#b4803c', '#f2ddb0', '#3a2414', hex('#2a2224'), WARM_LINE, function (this: Coat, reg, lx, ly, _x, _y, view) {
      if (underside(reg, lx, ly, view)) return this.light;
      if (reg === EAR) return this.dark;
      if (reg === TAIL && ly > 0.5) return this.light;
      return this.base;
    });
    case 'blackdog': return mk('#2e2c30', '#1c1b1e', '#4c474c', '#8a6038', hex('#121012'), DARK_LINE, function (this: Coat, reg, _lx, ly) {
      if ((reg === BODY || reg === HEAD) && ly < -0.6) return this.light;
      if (reg === MUZZLE) return c('#3d383a');
      return this.base;
    });
    case 'whitedog': return mk('#f3f0e8', '#d8d1c2', '#ffffff', '#3a2414', hex('#2a2224'), hex('#5a4a40'), function (this: Coat, reg, _lx, ly) {
      if ((reg === BODY || reg === TAIL) && ly > 0.55) return this.dark;
      if (reg === EAR) return c('#ecdcc0');
      return this.base;
    });
    case 'foureye': return mk('#2b292c', '#1b1a1c', '#c9823c', '#5a3a1e', hex('#121012'), DARK_LINE, function (this: Coat, reg, _lx, ly, _x, _y, view) {
      if (reg === BROW) return this.light;
      if (reg === MUZZLE || (reg === LEG && ly > -0.2) || (reg === BODY && (view === 'front' ? ly > 0.1 : ly > 0.55))) return this.light;
      if (reg === HEAD && view === 'side' && ly > 0.5) return this.light;
      if (reg === TAIL && ly > 0.6) return this.light;
      return this.base;
    });
    case 'corgi': return mk('#d98a3e', '#b4692a', '#f7f2e8', '#3a2414', hex('#2a2224'), WARM_LINE, function (this: Coat, reg, lx, ly, _x, _y, view) {
      if (underside(reg, lx, ly, view) || (reg === LEG)) return this.light;
      if (reg === HEAD && view === 'front' && Math.abs(lx) < 0.16) return this.light;   // white blaze
      if (reg === EAR_IN) return c('#f0b8a0');
      return this.base;
    });
    default: return coat('orange');
  }
}

// ------------------------------------------------------------------------------------------------ shapes

type Build = 'cat' | 'dog' | 'corgi';
const buildOf = (species: Species, coatId: string): Build => (species === 'cat' ? 'cat' : coatId === 'corgi' ? 'corgi' : 'dog');

/** Collar ring on a side view: a short band where the neck is. */
function sideCollar(m: Model, x: number, y0: number, y1: number, bell: boolean) {
  m.stroke([[x, y0], [x + 0.6, y1]], 1.2, COLLAR);
  if (bell) m.dot(x - 0.2, y1 + 0.4, BELL);
}

/** Cat / dog seen from the side, facing left. pose: stand (walk frame f), sit, lie, sleep, groom, stretch, eat. */
function side(b: Build, pose: string, f: number, collar: boolean, bell: boolean): Model {
  const m = new Model();
  const dog = b !== 'cat', corgi = b === 'corgi';
  // walk: legs swing [near front, far front, near back, far back]
  const swing = [[0, 0, 0, 0], [1.2, -1.2, -1.2, 1.2], [0, 0, 0, 0], [-1.2, 1.2, 1.2, -1.2]][f & 3];
  const lift = [[0, 0, 0, 0], [0, 0.8, 0.8, 0], [0, 0, 0, 0], [0.8, 0, 0, 0.8]][f & 3];
  if (pose === 'stand' || pose === 'eat') {
    const bob = f === 1 || f === 3 ? -0.3 : 0;
    const by = (dog ? (corgi ? 13.4 : 11.8) : 13) + bob;
    const hip = by + (corgi ? 1.8 : dog ? 1.6 : 1.4);
    const legW = dog ? 1.8 : 1.6;
    const fx = dog ? 8.6 : 8.6, bx = dog ? 16.2 : 15.8;
    // tail first (behind the body)
    if (b === 'cat') m.stroke([[17.6, by - 0.5], [19.6, by - 2.6], [20.4, by - 5.4], [19.8 + (f === 1 ? 0.6 : f === 3 ? -0.4 : 0), by - 7.4]], 1.6, TAIL);
    else if (b === 'dog') m.stroke([[18.6, by - 1.6], [20.4, by - 3.6], [20.2, by - 6], [18.6 + (f & 1 ? 0.6 : 0), by - 6.6]], 1.8, TAIL);
    else m.ellipse(19.6, by - 0.6, 1.3, 1.1, TAIL);
    // far legs, body, near legs
    m.stroke([[fx + 1.3, hip], [fx + 1.3 + swing[1], 18 - lift[1]]], legW, LEG, 1);
    m.stroke([[bx + 1.3, hip], [bx + 1.3 + swing[3], 18 - lift[3]]], legW, LEG, 1);
    m.ellipse(12.4, by, dog ? (corgi ? 6.6 : 6.2) : 5.6, dog ? (corgi ? 2.9 : 3.2) : 2.9, BODY);
    m.stroke([[fx, hip], [fx + swing[0], 18 - lift[0]]], legW, LEG);
    m.stroke([[bx, hip], [bx + swing[2], 18 - lift[2]]], legW, LEG);
    const eat = pose === 'eat';
    const hx = dog ? 6 : 6.2, hy = eat ? by + 1.6 : by - (dog ? (corgi ? 3.0 : 4.2) : 3.6);
    head(m, b, hx, hy, eat);
    if (collar) sideCollar(m, hx + 2.2, hy + 0.8, hy + 3.2, bell);
    return m;
  }
  if (pose === 'sit' || pose === 'groom') {
    const g = pose === 'groom' ? f & 1 : 0;
    // tail on the ground behind
    if (corgi) m.ellipse(17.4, 16.6, 1.3, 1, TAIL);
    else m.stroke([[15.6, 17.4], [18.6, 17.6], [20.2 + (dog ? (f & 1 ? 0.8 : -0.4) : 0), 16.2 - (dog ? (f & 1) : 0)]], dog ? 1.8 : 1.6, TAIL);
    m.ellipse(13.8, corgi ? 15 : 14, corgi ? 3.8 : 3.6, corgi ? 3 : 3.8, BODY);
    m.ellipse(11, corgi ? 13.8 : dog ? 11.8 : 12.6, dog ? 2.8 : 2.4, corgi ? 2.8 : dog ? 3.8 : 3.2, BODY);
    m.stroke([[11.6, 13], [11.6, 18]], dog ? 1.8 : 1.6, LEG, 1);
    if (pose === 'groom' && b === 'cat') m.stroke([[10.6, 12.6], [8.6, 10.4 + g * 0.4]], 1.6, LEG);
    else m.stroke([[10.2, 13], [10.2, 18]], dog ? 1.8 : 1.6, LEG);
    const hy = (corgi ? 9.8 : dog ? 6.6 : 8.2) + (pose === 'groom' && b === 'cat' ? 0.6 + g * 0.4 : 0);
    head(m, b, 9.6, hy, false);
    if (collar) sideCollar(m, 11.6, hy + 0.8, hy + 3.2, bell);
    return m;
  }
  if (pose === 'lie') {
    if (corgi) m.ellipse(19.6, 16.2, 1.3, 1, TAIL);
    else m.stroke([[17.6, 16.8], [21, 17.4], [22.3, 16.6]], dog ? 1.8 : 1.6, TAIL);
    m.ellipse(12.8, 15.3, dog ? 6.4 : 5.8, 2.6, BODY);
    m.ellipse(dog ? 3.8 : 5.2, 17.3, dog ? 2 : 1.6, 0.8, LEG);
    head(m, b, dog ? 6.2 : 6.6, dog ? 13 : 12.8, false);
    if (collar) sideCollar(m, 8.8, 13.6, 15.8, bell);
    return m;
  }
  if (pose === 'stretch') {
    // front stretched out low, the back end up (a dog's play bow)
    if (b === 'cat') m.stroke([[17.8, 11], [19.4, 7.4], [20.4, 5.4]], 1.6, TAIL);
    else if (b === 'dog') m.stroke([[18.4, 9.6], [20.2, 7], [19.6, 5]], 1.8, TAIL);
    else m.ellipse(19.4, 10.6, 1.3, 1.1, TAIL);
    m.stroke([[15.4, 13.4], [15.8, 18]], dog ? 1.8 : 1.6, LEG, 1);
    m.stroke([[9.4, 15.6], [5.4, 18]], dog ? 1.8 : 1.6, LEG, 1);
    m.ellipse(10.4, 14.6, 3.6, 2.2, BODY);
    m.ellipse(14.6, corgi ? 13.2 : 12.4, 3.8, 2.6, BODY);
    m.stroke([[16.6, 13.4], [17, 18]], dog ? 1.8 : 1.6, LEG);
    m.stroke([[10.6, 15.6], [6.8, 18]], dog ? 1.8 : 1.6, LEG);
    head(m, b, 6.4, 13, false);
    return m;
  }
  // sleep: curled up, nose in the tail
  const k = f & 1;
  m.ellipse(12.6, 15 - k * 0.2, dog ? 5.8 : 5.2, 3 + k * 0.25, BODY);
  if (!corgi) m.stroke([[7.6, 17.6], [12, 17.8], [16.4, 17.4]], dog ? 1.8 : 1.6, TAIL);
  head(m, b, dog ? 8.2 : 8.4, 14.6, false, true);
  return m;
}

/** A head facing left at (hx, hy): ears, muzzle, nose, eye; `down` lowered to a bowl; `shut` asleep. */
function head(m: Model, b: Build, hx: number, hy: number, down: boolean, shut = false) {
  const dog = b !== 'cat';
  const r = dog ? 3.1 : 3;
  // far ear, head, near ear
  if (b === 'cat') {
    m.tri(hx + 0.2, hy - 2, hx + 1.4, hy - 4.6, hx + 2.3, hy - 1.6, EAR, 1);
    m.ellipse(hx, hy, r + 0.1, r - 0.1, HEAD);
    m.tri(hx - 2, hy - 1.8, hx - 1.2, hy - 4.8, hx + 0.2, hy - 2.2, EAR);
    m.dot(hx - 1.1, hy - 2.6, EAR_IN);
    m.ellipse(hx - 1.9, hy + 1.1, 1.5, 1.1, MUZZLE);
    m.dot(hx - 3.1, hy + 0.4, NOSE);
  } else {
    const big = b === 'corgi';
    m.tri(hx + 0.4, hy - 2, hx + (big ? 2.2 : 1.8), hy - (big ? 5.6 : 4.8), hx + 2.8, hy - 1.4, EAR, 1);
    m.ellipse(hx, hy, r, r - 0.2, HEAD);
    m.ellipse(hx - 3.1, hy + 1.2, 2, 1.3, MUZZLE);
    m.tri(hx - 2.2, hy - 1.6, hx - (big ? 1.4 : 1), hy - (big ? 6 : 5.2), hx + 0.6, hy - 2.2, EAR);
    if (big) m.dot(hx - 1, hy - 3, EAR_IN);
    m.dot(hx - 4.8, hy + 0.6, NOSE);
  }
  if (shut || down) m.stroke([[hx - 2.2, hy - 0.4], [hx - 1, hy - 0.4]], 1, EYE_SHUT);
  else m.dot(hx - 1.4, hy - 0.6, EYE);
  if (b !== 'cat' && !shut && !down) m.dot(hx - 1.4, hy - 1.6, BROW);
}

/** Facing the camera (down). pose: stand (walk frame f), sit, happy, groom (dogs: wag). */
function front(b: Build, pose: string, f: number, collar: boolean, bell: boolean): Model {
  const m = new Model();
  const dog = b !== 'cat', corgi = b === 'corgi';
  const cx = 12.5;
  const sit = pose !== 'stand';
  const wag = pose === 'groom' ? (f & 1 ? 1 : -1) : 0;
  // tail peeking out at the side (behind)
  if (!corgi) {
    if (sit && !dog) m.stroke([[cx + 1.5, 17.6], [cx + 4.6, 17.6], [cx + 5.4, 16]], 1.6, TAIL);
    else m.stroke([[cx + 2.6, 15], [cx + 4 + wag * 0.8, 13], [cx + 4.4 + wag * 1.4, 10.6]], dog ? 1.8 : 1.6, TAIL);
  }
  const bodyY = corgi ? 15 : sit ? 14.4 : 14;
  m.ellipse(cx, bodyY, dog ? 3.9 : 3.5, corgi ? 2.8 : 3.5, BODY);
  // legs: two front ones, the back paws peeking out beside them
  const lift = pose === 'stand' ? [[0, 0], [0.8, 0], [0, 0], [0, 0.8]][f & 3] : [0, 0];
  const top = corgi ? 16 : 15;
  m.ellipse(cx - 3.1, 17.6, 1.1, 0.8, LEG, 1);
  m.ellipse(cx + 3.1, 17.6, 1.1, 0.8, LEG, 1);
  m.stroke([[cx - 1.4, top], [cx - 1.4, 18 - lift[0]]], dog ? 1.8 : 1.6, LEG);
  m.stroke([[cx + 1.4, top], [cx + 1.4, 18 - lift[1]]], dog ? 1.8 : 1.6, LEG);
  const hy = corgi ? 9.4 : dog ? 7.8 : 8.6;
  // ears, head, face
  if (b === 'cat') {
    m.tri(cx - 3.9, hy - 1.2, cx - 3.3, hy - 4.9, cx - 1.2, hy - 2.9, EAR);
    m.tri(cx + 3.9, hy - 1.2, cx + 3.3, hy - 4.9, cx + 1.2, hy - 2.9, EAR);
    m.ellipse(cx, hy, 3.7, 3.2, HEAD);
    m.dot(cx - 2.9, hy - 2.6, EAR_IN);
    m.dot(cx + 2.4, hy - 2.6, EAR_IN);
    m.ellipse(cx, hy + 1.6, 1.8, 1.1, MUZZLE);
  } else {
    const big = corgi;
    m.tri(cx - 4.1, hy - 1, cx - (big ? 4.4 : 3.6), hy - (big ? 6.2 : 5.2), cx - 1.4, hy - 2.6, EAR);
    m.tri(cx + 4.1, hy - 1, cx + (big ? 4.4 : 3.6), hy - (big ? 6.2 : 5.2), cx + 1.4, hy - 2.6, EAR);
    m.ellipse(cx, hy, 3.8, 3.3, HEAD);
    if (big) { m.dot(cx - 3.4, hy - 3.4, EAR_IN); m.dot(cx + 2.9, hy - 3.4, EAR_IN); }
    m.ellipse(cx, hy + 2, 2.2, 1.6, MUZZLE);
  }
  if (pose === 'happy') {
    m.stroke([[cx - 2.6, hy - 0.3], [cx - 1.2, hy - 0.3]], 1, EYE_SHUT);
    m.stroke([[cx + 1.1, hy - 0.3], [cx + 2.5, hy - 0.3]], 1, EYE_SHUT);
  } else {
    m.dot(cx - 2, hy - 0.4, EYE);
    m.dot(cx + 2, hy - 0.4, EYE);
    if (dog) { m.dot(cx - 2, hy - 1.4, BROW); m.dot(cx + 2, hy - 1.4, BROW); }
  }
  m.dot(cx, hy + (dog ? 1.2 : 1), NOSE);
  if (collar) {
    m.stroke([[cx - 2.6, hy + 3.2], [cx + 2.6, hy + 3.2]], 1, COLLAR);
    if (bell) m.dot(cx, hy + 4.2, BELL);
  }
  return m;
}

/** Walking away (up) / sitting with the back to the camera. */
function back(b: Build, pose: string, f: number, collar: boolean): Model {
  const m = new Model();
  const dog = b !== 'cat', corgi = b === 'corgi';
  const cx = 12.5;
  const sit = pose === 'sit';
  const lift = sit ? [0, 0] : [[0, 0], [0.8, 0], [0, 0], [0, 0.8]][f & 3];
  const top = corgi ? 16 : 15.4;
  m.stroke([[cx - 1.7, top], [cx - 1.7, 18 - lift[0]]], dog ? 1.8 : 1.6, LEG);
  m.stroke([[cx + 1.7, top], [cx + 1.7, 18 - lift[1]]], dog ? 1.8 : 1.6, LEG);
  m.ellipse(cx, corgi ? 15 : 13.8, dog ? 3.9 : 3.4, corgi ? 2.9 : 3.4, BODY);
  const hy = corgi ? 9.6 : dog ? 7.8 : 8.8;
  if (b === 'cat') {
    m.tri(cx - 3.8, hy - 1, cx - 3.2, hy - 4.7, cx - 1.2, hy - 2.8, EAR);
    m.tri(cx + 3.8, hy - 1, cx + 3.2, hy - 4.7, cx + 1.2, hy - 2.8, EAR);
  } else {
    m.tri(cx - 4, hy - 1, cx - (corgi ? 4.3 : 3.5), hy - (corgi ? 6 : 5), cx - 1.4, hy - 2.6, EAR);
    m.tri(cx + 4, hy - 1, cx + (corgi ? 4.3 : 3.5), hy - (corgi ? 6 : 5), cx + 1.4, hy - 2.6, EAR);
  }
  m.ellipse(cx, hy, 3.6, 3.1, HEAD);
  if (collar) m.stroke([[cx - 2.4, hy + 3], [cx + 2.4, hy + 3]], 1, COLLAR);
  // the tail, nearest the camera
  if (corgi) m.ellipse(cx, 15.6, 1.4, 1.1, TAIL);
  else if (sit) m.stroke([[cx + 1, 17.6], [cx + 4.6, 17.4], [cx + 5.6, 15.8]], dog ? 1.8 : 1.6, TAIL);
  else if (dog) m.stroke([[cx, 12.6], [cx + 1.6, 10.6], [cx + 0.6, 9.4 + (f & 1) * 0.4]], 1.8, TAIL);
  else m.stroke([[cx, 15.6], [cx + 1, 12.6], [cx + 2 + (f === 1 ? 0.6 : f === 3 ? -0.6 : 0), 10.2], [cx + 1.4, 8.4]], 1.6, TAIL);
  return m;
}

// ------------------------------------------------------------------------------------------------ painting

const COLLAR_COL: Record<string, RGB> = { red: hex('#d8433a'), blue: hex('#3a7ad0'), yellow: hex('#e8c030'), bell: hex('#d8433a') };
const BELL_COL = hex('#f6d040');

function paint(buf: Uint32Array, ox: number, stride: number, m: Model, cz: Coat, view: View, collar: string, flat: RGB | null) {
  const W = ANIMAL_W, H = ANIMAL_H;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && m.reg[y * W + x] > 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = m.reg[i];
    let c: RGB;
    if (!r) {
      // outline: any empty pixel next to a painted one
      if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) c = flat ? flat : cz.line;
      else continue;
    } else if (flat) c = flat;
    else {
      const lx = m.lx[i], ly = m.ly[i];
      if (r === EYE) c = cz.eye;
      else if (r === EYE_SHUT) c = cz.line;
      else if (r === NOSE) c = cz.nose;
      else if (r === EAR_IN) c = cz.base[0] + cz.base[1] + cz.base[2] < 200 ? hex('#5a3a40') : PINK;
      else if (r === COLLAR) c = COLLAR_COL[collar] ?? hex('#d8433a');
      else if (r === BELL) c = BELL_COL;
      else if (r === BROW) c = cz.pick(BROW, 0, 0, x, y, view) === cz.light ? cz.light : cz.pick(HEAD, 0, -0.5, x, y, view);
      else {
        c = cz.pick(r, lx, ly, x, y, view);
        // light from above, the underside and the far limbs in shade
        let k = 1;
        if ((r === BODY || r === HEAD) && ly < -0.55) k = 1.08;
        if ((r === BODY || r === TAIL) && ly > 0.6) k = 0.88;
        if (m.far[i]) k *= 0.74;
        c = [c[0] * k, c[1] * k, c[2] * k];
      }
    }
    buf[y * stride + ox + x] = pack(Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2]));
  }
}

/** The model for frame n (see the header). */
function frameModel(b: Build, n: number, collar: boolean, bell: boolean): { m: Model; view: View } {
  if (n < 16) {
    const dir = n >> 2, f = n & 3;
    if (dir === 0) return { m: front(b, 'stand', f, collar, bell), view: 'front' };
    if (dir === 3) return { m: back(b, 'stand', f, collar), view: 'back' };
    const s = side(b, 'stand', f, collar, bell);
    return { m: dir === 2 ? s.mirror() : s, view: 'side' };
  }
  const L = (pose: string, f = 0) => side(b, pose, f, collar, bell);
  switch (n) {
    case 16: return { m: front(b, 'sit', 0, collar, bell), view: 'front' };
    case 17: return { m: L('sit'), view: 'side' };
    case 18: return { m: L('sit').mirror(), view: 'side' };
    case 19: return { m: back(b, 'sit', 0, collar), view: 'back' };
    case 20: return { m: L('lie'), view: 'side' };
    case 21: return { m: L('lie').mirror(), view: 'side' };
    case 22: case 23: return { m: L('sleep', n - 22), view: 'side' };
    case 24: case 25:
      return b === 'cat' ? { m: L('groom', n - 24), view: 'side' } : { m: front(b, 'groom', n - 24, collar, bell), view: 'front' };
    case 26: case 27:
      return b === 'cat' ? { m: L('groom', n - 26).mirror(), view: 'side' } : { m: front(b, 'groom', n - 26, collar, bell), view: 'front' };
    case 28: return { m: L('stretch'), view: 'side' };
    case 29: return { m: L('stretch').mirror(), view: 'side' };
    case 30: return { m: front(b, 'happy', 0, collar, bell), view: 'front' };
    case 31: return { m: L('eat'), view: 'side' };
    default: return { m: L('eat').mirror(), view: 'side' };
  }
}

/** A whole sheet (ANIMAL_FRAMES frames side by side); `flat` paints a silhouette in one colour. */
export function buildAnimalSheet(species: Species, coatId: string, collar: string, flat?: string): HTMLCanvasElement {
  const b = buildOf(species, coatId);
  const cz = coat(COAT_BY_ID[coatId]?.id ?? (species === 'cat' ? 'orange' : 'yellow'));
  const W = ANIMAL_W * ANIMAL_FRAMES, H = ANIMAL_H;
  const img = new ImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const hasCollar = collar !== 'none' && !!collar;
  for (let n = 0; n < ANIMAL_FRAMES; n++) {
    const { m, view } = frameModel(b, n, hasCollar, collar === 'bell');
    paint(buf, n * ANIMAL_W, W, m, cz, view, collar, flat ? hex(flat) : null);
  }
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  cv.getContext('2d')!.putImageData(img, 0, 0);
  return cv;
}

/** One frame scaled up (UI previews, the 图鉴): a crisp canvas k× the size. */
export function animalPortrait(species: Species, coatId: string, collar: string, k = 4, frame = 16, flat?: string): HTMLCanvasElement {
  const sheet = buildAnimalSheet(species, coatId, collar, flat);
  const cv = document.createElement('canvas');
  cv.width = ANIMAL_W * k;
  cv.height = ANIMAL_H * k;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet, frame * ANIMAL_W, 0, ANIMAL_W, ANIMAL_H, 0, 0, ANIMAL_W * k, ANIMAL_H * k);
  cv.className = 'pixel';
  return cv;
}

/** The frame to show for a pose (t = seconds, for the breathing / grooming loops). */
export function animalFrame(pose: string, dir: number, walked: number, t: number, species: Species): number {
  switch (pose) {
    case 'walk': return (dir & 3) * 4 + (Math.floor(walked / (species === 'cat' ? 0.26 : 0.34)) & 3);
    case 'stand': return (dir & 3) * 4;
    case 'sit': return 16 + (dir & 3);
    case 'lie': return dir === 2 ? 21 : 20;
    case 'sleep': case 'curl': return 22 + (Math.floor(t / 1.6) & 1);
    case 'groom': return (dir === 2 ? 26 : 24) + (Math.floor(t / 0.45) & 1);
    case 'stretch': return dir === 2 ? 29 : 28;
    case 'happy': return 30;
    case 'eat': return dir === 2 ? 32 : 31;
    default: return (dir & 3) * 4;
  }
}
