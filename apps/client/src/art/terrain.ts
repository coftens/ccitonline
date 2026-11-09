/**
 * Heightfield terrain in projection — stairs, terraces, the sunken music plaza.
 *
 * z(x, y) in metres over a world box is drawn per screen column, nearest (south) cell first, keeping the highest row
 * painted so far (voxel-space style): a cell whose top rises above that row shows its top pixel, and the rows between
 * its top and what is in front of it are its south-facing side (a riser, a retaining wall, a step's front). Risers
 * that face north and walls that face east or west never show — exactly as the buildings.
 */
import { type RGB } from './noise';
import { Pix, S, type StructurePart } from './pix';
import { HEIGHT_SCALE } from './buildings';
import type { ElevZone } from '../world/elevation';

export const zpx = (z: number) => Math.round(z * HEIGHT_SCALE * S);
export const TERRAIN_DEPTH = -440;            // above the ground decals (-450), below everything that stands

export interface Terrain {
  /** world metres [x0, y0, x1, y1] */
  box: [number, number, number, number];
  /** height of the surface (m), null where the terrain is not (transparent, hides nothing) */
  h: (x: number, y: number) => number | null;
  /** colour of the surface seen from above */
  top: (x: number, y: number, z: number) => RGB;
  /** colour of a south-facing side, dz metres below its top edge */
  face: (x: number, y: number, z: number, dz: number) => RGB;
  /** lowest level (m), for the canvas size; 0 for raised terrain */
  zLow?: number;
}

/** Paints the terrain; returns the canvas placed in world px. */
export function paintTerrain(t: Terrain, zMax: number, depth = TERRAIN_DEPTH, fade = false): StructurePart {
  const [x0, y0, x1, y1] = t.box;
  const zLow = t.zLow ?? 0;
  const X0 = Math.floor(x0 * S), X1 = Math.ceil(x1 * S);
  const Y0 = Math.floor(y0 * S) - zpx(zMax) - 1, Y1 = Math.ceil(y1 * S) + zpx(-zLow) + 1;
  const p = new Pix(X1 - X0 + 1, Y1 - Y0 + 1);
  const k = HEIGHT_SCALE * S;
  for (let X = X0; X <= X1; X++) {
    const wx = (X + 0.5) / S;
    let horizon = Infinity;
    for (let Yc = Math.ceil(y1 * S); Yc >= Math.floor(y0 * S); Yc--) {
      const wy = (Yc + 0.5) / S;
      const z = t.h(wx, wy);
      if (z === null) continue;
      if (horizon === Infinity) horizon = Yc + 1;              // in front of the terrain: flat ground
      const r = Yc - Math.round(z * k);
      if (r >= horizon) continue;
      p.set(X - X0, r - Y0, t.top(wx, wy, z));
      for (let Y = r + 1; Y < horizon; Y++) p.set(X - X0, Y - Y0, t.face(wx, wy, z, (Y - r) / k));
      horizon = r;
    }
  }
  return { canvas: p.canvas(), x: X0, y: Y0, depth: Math.round(depth), ...(fade ? { fade } : {}) };
}

/** Axis-aligned boxes (r m half-size) along a segment, for oblique collision walls. */
export function segmentSolids(ax: number, ay: number, bx: number, by: number, r = 0.25): [number, number, number, number][] {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 1.6)));
  const out: [number, number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
    out.push([x - r, y - r, x + r, y + r]);
  }
  return out;
}

export interface StairSpec {
  /** wall point (m) and outward unit normal: the stair runs out from the wall and down */
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** width along the wall, landing depth at the top, risers, rise and tread (m) */
  w: number;
  land: number;
  n: number;
  rise: number;
  tread: number;
  /** cheek walls: thickness and height above the flight (0 = none) */
  cheek: number;
  cheekH: number;
  /** door width (a mat on the landing) */
  door: number;
  colors: { tread: RGB; nose: RGB; riser: RGB; joint: RGB; cheekTop: RGB; cheekFace: RGB; mat: RGB; matHi: RGB };
}

/**
 * A grand stair against a wall: landing at the top (n × rise up), n risers down and out, cheek walls both sides.
 * Returns the painted terrain, the cheeks as collision and the elevation zone (a smooth ramp, so walking is smooth).
 */
export function stair(sp: StairSpec): { part: StructurePart; solids: [number, number, number, number][]; zone: ElevZone } {
  const { x, y, nx, ny, w, land, n, rise, tread, cheek, cheekH, door, colors: c } = sp;
  const tx = -ny, ty = nx, run = n * tread, L = land + run, top = n * rise;
  const uv = (wx: number, wy: number): [number, number] => {
    const dx = wx - x, dy = wy - y;
    return [dx * tx + dy * ty, dx * nx + dy * ny];
  };
  const smooth = (v: number) => (v <= land ? top : Math.max(0, (top * (L - v)) / run));
  const corners = [[-w / 2, -0.4], [w / 2, -0.4], [-w / 2, L], [w / 2, L]].map(([u, v]) => [x + tx * u + nx * v, y + ty * u + ny * v]);
  const box: [number, number, number, number] = [
    Math.min(...corners.map((q) => q[0])), Math.min(...corners.map((q) => q[1])),
    Math.max(...corners.map((q) => q[0])), Math.max(...corners.map((q) => q[1])),
  ];
  const isCheek = (u: number) => cheek > 0 && Math.abs(u) > w / 2 - cheek;
  const part = paintTerrain({
    box,
    h: (wx, wy) => {
      const [u, v] = uv(wx, wy);
      if (Math.abs(u) > w / 2 || v < -0.4 || v > L) return null;
      if (isCheek(u)) return smooth(v) + cheekH;
      if (v <= land) return top;
      return Math.min(n, Math.ceil((L - v) / tread - 1e-6)) * rise;
    },
    top: (wx, wy) => {
      const [u, v] = uv(wx, wy);
      if (isCheek(u)) return c.cheekTop;
      if (v <= land) {
        if (Math.abs(u) < door / 2 && v > 0.15 && v < 1) return (Math.floor((u + 50) * 8) & 1) ? c.mat : c.matHi;
        return (u + 100) % 0.9 < 0.07 || (v + 100) % 0.9 < 0.07 ? c.joint : c.tread;
      }
      const l = (L - v) % tread;
      return l < 1.2 / S ? c.nose : c.tread;
    },
    face: (wx, wy, _z, dz) => {
      const [u] = uv(wx, wy);
      return isCheek(u) ? (dz < 0.12 ? c.cheekTop : c.cheekFace) : c.riser;
    },
  }, top + cheekH + 0.2);
  const solids: [number, number, number, number][] = [];
  if (cheek > 0) {
    for (const side of [-1, 1]) {
      const u = side * (w / 2 - cheek / 2);
      solids.push(...segmentSolids(x + tx * u, y + ty * u, x + tx * u + nx * L, y + ty * u + ny * L, Math.max(0.2, cheek / 2)));
    }
  }
  const zone: ElevZone = {
    box,
    at: (wx, wy) => {
      const [u, v] = uv(wx, wy);
      if (Math.abs(u) > w / 2 || v < -0.4 || v > L) return null;
      return smooth(v);
    },
  };
  return { part, solids, zone };
}
