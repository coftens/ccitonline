import * as THREE from 'three';
import type { WonderTheme } from '../../world/wonderSceneLayout';

/**
 * Surfaces for the first-person rooms, painted procedurally (no image files): a colour map, a height map turned into
 * a normal map (grout sits below the tiles, boards have seams, plaster has blisters), and a roughness map (wet floor is
 * glossy, dry tile is not). Same seed, same room, every time.
 */
const S = 512;
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** smooth value noise in [0, 1], tiling at `period` cells */
function noiser(seed: number) {
  const r = rng(seed), P = new Float32Array(256 * 256);
  for (let i = 0; i < P.length; i++) P[i] = r();
  const at = (x: number, y: number, period: number) => P[((y % period + period) % period) * 256 + ((x % period + period) % period)];
  return (x: number, y: number, period: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi, period), b = at(xi + 1, yi, period), c = at(xi, yi + 1, period), d = at(xi + 1, yi + 1, period);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
/** fractal noise over the whole texture, tiling */
function fbm(n: ReturnType<typeof noiser>, u: number, v: number, base: number, oct = 4) {
  let s = 0, amp = .5, f = base;
  for (let o = 0; o < oct; o++) { s += amp * n(u * f, v * f, f); amp *= .5; f *= 2; }
  return s;
}

interface Layers { color: Uint8ClampedArray<ArrayBuffer>; height: Float32Array; rough: Float32Array }
type Painter = (L: Layers, seed: number) => void;

function bake(painter: Painter, seed: number) {
  const L: Layers = { color: new Uint8ClampedArray(new ArrayBuffer(S * S * 4)), height: new Float32Array(S * S), rough: new Float32Array(S * S).fill(.8) };
  painter(L, seed);
  const tex = (data: Uint8ClampedArray<ArrayBuffer>, srgb: boolean) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    cv.getContext('2d')!.putImageData(new ImageData(data, S, S), 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // normals from the height field (Sobel, wrapping at the edges so the tiles stay seamless)
  const nrm = new Uint8ClampedArray(new ArrayBuffer(S * S * 4)), rgh = new Uint8ClampedArray(new ArrayBuffer(S * S * 4)), H = L.height;
  const h = (x: number, y: number) => H[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x - 1, y) + h(x - 1, y + 1));
    const dy = (h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x, y - 1) + h(x + 1, y - 1));
    const k = 3.2, nx = -dx * k, ny = -dy * k, len = Math.hypot(nx, ny, 1), o = (y * S + x) * 4;
    nrm[o] = (nx / len * .5 + .5) * 255; nrm[o + 1] = (ny / len * .5 + .5) * 255; nrm[o + 2] = (1 / len * .5 + .5) * 255; nrm[o + 3] = 255;
    const rv = Math.max(0, Math.min(1, L.rough[y * S + x])) * 255; rgh[o] = rgh[o + 1] = rgh[o + 2] = rv; rgh[o + 3] = 255;
  }
  return { map: tex(L.color, true), normalMap: tex(nrm, false), roughnessMap: tex(rgh, false) };
}

const put = (L: Layers, i: number, r: number, g: number, b: number) => { L.color[i * 4] = r; L.color[i * 4 + 1] = g; L.color[i * 4 + 2] = b; L.color[i * 4 + 3] = 255; };

/** glazed tiles: `n` per side of the texture, grout lines, a little colour and gloss per tile, grime gathering low */
const tiles = (n: number, base: RGB, grout: RGB, grime: RGB, wetFloor = false): Painter => (L, seed) => {
  const nz = noiser(seed), r = rng(seed + 9), per: [number, number, number][] = [];
  for (let i = 0; i < n * n; i++) per.push([r() * .06 - .03, r() * .14, r()]);
  const cell = S / n, gw = Math.max(2, cell * .055);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), lx = x - cx * cell, ly = y - cy * cell;
    const edge = Math.min(lx, ly, cell - lx, cell - ly), inG = edge < gw / 2;
    const t = per[cy * n + cx], dirt = fbm(nz, x / S, y / S, 4) , streak = fbm(nz, x / S * 8, y / S * .5, 2);
    const i = y * S + x, dark = Math.max(0, dirt - .45) * 1.4 + Math.max(0, streak - .62) * .8;
    let c: RGB;
    if (inG) { c = grout; L.height[i] = 0; L.rough[i] = .95; }
    else {
      const k = 1 + t[0] - dark * .35;
      c = [base[0] * k, base[1] * k, base[2] * k];
      L.height[i] = Math.min(1, edge / (gw * 1.6)) * .9 + .1;
      L.rough[i] = wetFloor ? .18 + t[1] + dirt * .3 : .22 + t[1];
    }
    const g = Math.min(1, dark * .9);
    put(L, i, c[0] * (1 - g) + grime[0] * g, c[1] * (1 - g) + grime[1] * g, c[2] * (1 - g) + grime[2] * g);
  }
};

/** poured concrete, patched and damp; puddles are dark and glossy */
const concrete = (base: RGB, wet: number): Painter => (L, seed) => {
  const nz = noiser(seed);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x, n1 = fbm(nz, u, v, 6), n2 = fbm(nz, u + .3, v + .7, 24, 3), pud = fbm(nz, u + .5, v, 3, 3);
    const puddle = Math.max(0, (pud - (1 - wet * .5)) * 6), k = .8 + n1 * .35 + (n2 - .5) * .12 - Math.min(.25, puddle * .25);
    put(L, i, base[0] * k, base[1] * k, base[2] * k);
    L.height[i] = n2 * .5 + n1 * .2 - Math.min(.2, puddle * .2);
    L.rough[i] = Math.max(.08, .9 - puddle * 1.2 - wet * .2);
  }
};

/** old plaster, yellowed; a painted dado band below; blisters and peeling; water stains run down */
const plaster = (base: RGB, dado: RGB | null): Painter => (L, seed) => {
  const nz = noiser(seed);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x, n1 = fbm(nz, u, v, 4), fine = fbm(nz, u, v, 64, 2), peel = fbm(nz, u + .2, v + .4, 8, 3);
    const low = dado && v > .62, stain = Math.max(0, fbm(nz, u * 3, v * .4, 3, 2) - .6) * (1 - v) * 1.4;
    const c = low ? dado! : base, peeled = peel > .66, k = (peeled ? .82 : 1) * (.9 + n1 * .2) - stain * .45;
    put(L, i, c[0] * k, c[1] * k, c[2] * (k - stain * .1));
    L.height[i] = (peeled ? .2 : .55) + fine * .25 + (low && Math.abs(v - .62) < .006 ? .4 : 0);
    L.rough[i] = low ? .45 : .88;
  }
};

/** floorboards, worn pale where people walked, dust in the seams */
const boards = (base: RGB): Painter => (L, seed) => {
  const nz = noiser(seed), r = rng(seed + 3), rows = 6, per = Array.from({ length: rows * 4 }, () => [r() * .25 - .12, r()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = Math.floor(y / (S / rows)), off = per[row * 4][1] * S, seg = Math.floor(((x + off) % S) / (S / 2)), p = per[row * 4 + seg + 1];
    const ly = y % (S / rows), seam = ly < 3 || ((x + off) % (S / 2)) < 3, grain = Math.sin((x / S * 40 + fbm(nz, x / S, y / S, 8, 2) * 6) * Math.PI) * .5 + .5;
    const i = y * S + x, k = (1 + p[0]) * (.85 + grain * .2) * (seam ? .55 : 1);
    put(L, i, base[0] * k, base[1] * k, base[2] * k);
    L.height[i] = seam ? 0 : .6 + grain * .2;
    L.rough[i] = seam ? 1 : .62 + grain * .15;
  }
};

/** galvanised sheet with seams and rivets, frosted toward the edges */
const metal = (base: RGB, frost: number): Painter => (L, seed) => {
  const nz = noiser(seed);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x, spangle = fbm(nz, u, v, 32, 2), seam = (x % (S / 2)) < 4, rivet = Math.hypot((x % (S / 4)) - S / 8, (y % (S / 8)) - 4) < 4;
    const fr = Math.max(0, fbm(nz, u, v, 5) - (1 - frost)) * 2.5, k = .8 + spangle * .3;
    put(L, i, base[0] * k + fr * 120, base[1] * k + fr * 125, base[2] * k + fr * 130);
    L.height[i] = seam ? 0 : rivet ? 1 : .5 + spangle * .1;
    L.rough[i] = .35 + spangle * .2 + fr * .5;
  }
};

export type RGB = [number, number, number];
/** `*UV`: metres one copy of the texture covers (walls: across, and up — 0 = stretched floor to ceiling, for a dado band) */
export interface RoomSkin { wall: THREE.MeshStandardMaterial; floor: THREE.MeshStandardMaterial; ceiling: THREE.MeshStandardMaterial; wallUV: [number, number]; floorUV: number; ceilUV: number; fog: number; fogColor: number; height: number; ambient: number }

const cache = new Map<string, RoomSkin>();

/** the surfaces of a room by its story theme (washroom, cold store, the hidden 404 room, the rest) */
export function roomSkin(theme: WonderTheme): RoomSkin {
  const hit = cache.get(theme);
  if (hit) return hit;
  const mat = (p: Painter, seed: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ ...bake(p, seed), ...extra });
  let skin: RoomSkin;
  if (theme === 'mirror') skin = {
    wall: mat(tiles(8, [214, 224, 214], [120, 124, 112], [92, 86, 60]), 11),
    floor: mat(tiles(16, [150, 156, 152], [70, 72, 70], [58, 54, 40], true), 12),
    ceiling: mat(plaster([196, 196, 186], null), 13),
    wallUV: [1.2, 1.2], floorUV: 1.6, ceilUV: 2.4, fog: .085, fogColor: 0x0a100e, height: 2.8, ambient: .05,
  };
  else if (theme === 'cold') skin = {
    wall: mat(tiles(5, [226, 232, 234], [150, 158, 162], [110, 96, 70]), 21),
    floor: mat(concrete([128, 134, 138], .8), 22),
    ceiling: mat(metal([150, 156, 160], .55), 23, { metalness: .55 }),
    wallUV: [1.5, 1.5], floorUV: 2.4, ceilUV: 2.2, fog: .11, fogColor: 0x101a1f, height: 3.1, ambient: .045,
  };
  else if (theme === 'archive') skin = {
    wall: mat(plaster([196, 184, 150], [84, 104, 86]), 31),
    floor: mat(boards([118, 86, 56]), 32),
    ceiling: mat(plaster([178, 170, 148], null), 33),
    wallUV: [2.2, 0], floorUV: 1.9, ceilUV: 2.6, fog: .09, fogColor: 0x0f0c08, height: 2.7, ambient: .04,
  };
  else skin = {
    wall: mat(plaster([186, 180, 160], [96, 108, 96]), 41),
    floor: mat(concrete([112, 108, 100], .35), 42),
    ceiling: mat(plaster([170, 168, 158], null), 43),
    wallUV: [2.2, 0], floorUV: 2.4, ceilUV: 2.6, fog: .08, fogColor: 0x0b0b0a, height: 2.8, ambient: .05,
  };
  cache.set(theme, skin);
  return skin;
}

/** a canvas painted once and used as a texture (posters, labels, faces) */
export function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  paint(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
