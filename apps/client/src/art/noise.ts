/** Deterministic integer hashing and value noise for procedural pixel art (same pixels every load, every client). */

/** 32-bit hash of two ints and a seed → [0, 1). */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Same as hash2 but returns a non-negative 31-bit int (safe with `>>` when picking several bits at once). */
export function hashInt(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 0x7fffffff;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1); `scale` is the feature size in the same units as x/y. */
export function vnoise(x: number, y: number, scale: number, seed = 0): number {
  const fx = x / scale;
  const fy = y / scale;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(fx - ix);
  const ty = smooth(fy - iy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** Two-octave value noise in [0, 1). */
export function fbm(x: number, y: number, scale: number, seed = 0): number {
  return vnoise(x, y, scale, seed) * 0.65 + vnoise(x, y, scale / 2.7, seed + 17) * 0.35;
}

export type RGB = [number, number, number];

export function hex(c: string): RGB {
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Pack to the little-endian ABGR uint32 a Uint32Array view over ImageData expects. */
export function pack(r: number, g: number, b: number, a = 255): number {
  return ((a << 24) | (clamp8(b) << 16) | (clamp8(g) << 8) | clamp8(r)) >>> 0;
}

export function clamp8(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function shade(c: RGB, k: number, add = 0): number {
  return pack(c[0] * k + add, c[1] * k + add, c[2] * k + add);
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
