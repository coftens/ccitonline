/**
 * Landscape structures from the user's photos (docs/ref/实拍图):
 *
 *   sunken_plaza  下沉式音乐广场: a half bowl opening east — red-brown timber tiers on grey stone steps down to a
 *                 sunken floor (h m deep) with a compass inlay, three radial aisles, a raised half-round stage against
 *                 the stone back wall. Drawn as a heightfield, so the north tiers' risers show and people walk down
 *                 into it (elevation zone). x, y = centre of the straight east edge; d = rim radius; w = floor radius
 *   colonnade     艺术长廊: a long curved white pergola — two rows of square columns, longitudinal beams, cross beams
 *                 — along the polyline in `text` ("x,y x,y …")
 *   kiosk         一食堂北侧 蜜雪冰城 + 库迪咖啡: a one-storey shop box whose fronts face north (the camera never sees
 *                 them), so their light-box signs stand out front on posts, with 雪王 and a freezer
 *   wall_sign     characters on a facade (云制造实训中心): text at h m on the wall at (x, y)
 *   fence         田径场 3 m green chain-link fence, one straight run per entry (gates are gaps between runs)
 *   platform      教学楼E 西南角: roof slab on full-height columns over a round stair tower with balcony rings
 */
import type { CampusStructure } from '@cziu/shared';
import { hash2, hex, pack, type RGB } from './noise';
import { Pix, S, drawText, part, textPixels, type StructureArt, type StructurePart } from './pix';
import { TERRAIN_DEPTH, paintTerrain, zpx, type Terrain } from './terrain';
import { canvasFor, sh, type Box } from './entrances';

const GR = hex('#d7d2c6'), GR_J = hex('#bcb5a8'), GR_DK = hex('#a39c8f'), GR_HI = hex('#ebe7de');
const STONE = hex('#c4c0b8'), STONE_DK = hex('#9a958c');
const TIMBER = hex('#a4553f'), TIMBER_DK = hex('#86412f'), TIMBER_HI = hex('#bd6a51');
const FLOOR = hex('#d3d0c9'), FLOOR_LN = hex('#aaa59b'), FLOOR_IN = hex('#8f8b84');
const WHITE = hex('#f1f1ee'), WHITE_DK = hex('#cfd0cc'), WHITE_HI = hex('#ffffff');

/** 下沉式音乐广场 */
function sunkenPlaza(s: CampusStructure): StructureArt {
  const cx = s.x, cy = s.y, R = s.d ?? 46, F = s.w ?? 35, H = s.h ?? 2.4;
  const NT = 6, TW = (R - F) / NT, STEP = H / NT;            // the outermost tier is the rim itself
  const RIM = 1.6;                                            // granite coping round the rim
  const SR = 9, SH = 0.9, SS = 3, SST = 0.55;                // stage: radius, height above the floor, steps
  const AISLE = [Math.PI, -0.72 * Math.PI, 0.72 * Math.PI];   // radial stairs: W, NW, SW (y points south)
  const WALL_Z = 0.9;                                         // the balustrade along the top of the back wall
  const SCR = 4.5, SCR_Z = 1.1;                               // the black screen on the stage: half width, top above the ground
  const aisleAt = (dx: number, dy: number, r: number) => AISLE.some((a) => {
    let d = Math.abs(Math.atan2(dy, dx) - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d * r < 1.3;
  });
  const zone = (x: number, y: number): number | null => {
    const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    if (dx > 0 || r > R) return null;
    if (r <= SR) return -H + SH;
    if (r <= SR + SS * SST) return -H + SH * (1 - (r - SR) / (SS * SST + SST));
    if (r <= F) return -H;
    return -H + (H * (r - F)) / (R - F);
  };
  const t: Terrain = {
    box: [cx - R - RIM, cy - R - RIM, cx + 0.9, cy + R + RIM],
    zLow: -H,
    h: (x, y) => {
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
      if (dx > 0.9) return null;
      if (dx > 0) return Math.abs(dy) <= R ? (dx > 0.3 && dx < 0.65 ? WALL_Z : 0) : null;    // back wall coping + balustrade
      if (dx > -0.9 && dx < -0.3 && Math.abs(dy) < SCR) return SCR_Z;                         // the screen
      if (r > R + RIM) return null;
      if (r > R - TW) return 0;                                                           // rim ring + coping
      if (r <= SR) return -H + SH;
      if (r <= SR + SS * SST) return -H + SH - Math.ceil((r - SR) / SST) * (SH / (SS + 1));
      if (r <= F) return -H;
      if (aisleAt(dx, dy, r)) return -H + Math.ceil(((r - F) / TW) * 2 - 1e-6) * (STEP / 2);
      return -H + Math.ceil((r - F) / TW - 1e-6) * STEP;
    },
    top: (x, y, z) => {
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
      if (dx > 0) return z > 0.5 ? WHITE_HI : Math.abs(dy) % 1.2 < 0.08 ? STONE_DK : STONE;
      if (z === SCR_Z) return hex('#2b3034');
      if (r > R - TW) {                                        // coping: big granite slabs along the arc
        const a = Math.atan2(dy, dx) * R;
        return r > R + RIM - 1 / S || a % 1.4 < 0.08 ? GR_J : r > R - 1.5 / S && r < R + 1.5 / S ? GR_HI : GR;
      }
      if (r <= SR) return r > SR - 0.35 ? GR_HI : (Math.floor((dy + 50) * 1.2) & 1 ? FLOOR : sh(FLOOR, 1.04));
      if (r <= SR + SS * SST) return ((r - SR) % SST) > SST - 1.2 / S ? GR_HI : GR;
      if (r <= F) {                                            // floor: granite slabs, rings and radial lines, round covers
        const a = Math.atan2(dy, dx), seg = (a + Math.PI) / (Math.PI / 8), fr = seg - Math.floor(seg);
        const ring = [16, 25].find((q) => Math.abs(r - q) < 0.7);
        if (ring && Math.min(fr, 1 - fr) * (Math.PI / 8) * r < 0.7) {
          const d = Math.hypot(Math.min(fr, 1 - fr) * (Math.PI / 8) * r, r - ring);
          if (d < 0.7) return d > 0.55 ? FLOOR_LN : d < 0.3 ? FLOOR_IN : sh(FLOOR, 0.94);
        }
        if (Math.abs(r - 16) < 0.07 || Math.abs(r - 25) < 0.07 || Math.abs(r - F + 0.4) < 0.07) return FLOOR_LN;
        if (r > SR + 2.5 && Math.min(fr, 1 - fr) * (Math.PI / 8) * r < 0.06) return FLOOR_LN;
        const jx = ((x % 1.5) + 1.5) % 1.5, jy = ((y % 1.5) + 1.5) % 1.5;
        if (jx < 0.06 || jy < 0.06) return sh(FLOOR, 0.965);
        return sh(FLOOR, 0.985 + 0.03 * hash2(Math.floor(x / 1.5), Math.floor(y / 1.5), 61));
      }
      if (aisleAt(dx, dy, r)) return ((r - F) % (TW / 2)) > TW / 2 - 1.2 / S ? GR_HI : GR;
      const l = (r - F) % TW;                                  // tier: stone tread inside, timber seat outside
      if (l > TW - 1.2 / S) return GR_HI;
      if (l > TW * 0.42) return Math.floor(r * S) % 4 === 0 ? TIMBER_DK : l > TW - 3 / S ? TIMBER_HI : TIMBER;
      return GR;
    },
    face: (x, y, z, dz) => {
      const dx = x - cx;
      if (dx > 0) return z > 0.5 ? (dz < 0.12 ? WHITE : Math.floor(x * S) % 3 === 0 ? WHITE_DK : sh(STONE_DK, 0.8)) : sh(STONE_DK, 0.92);
      if (z === SCR_Z) return dz < 0.08 ? hex('#4a5157') : hex('#1f2326');
      if (z > -H + SH - 0.01 && Math.hypot(dx, y - cy) <= SR + 0.1) return GR_DK;
      return dz < 0.07 ? GR : sh(GR_DK, 0.96);
    },
  };
  const part = paintTerrain(t, Math.max(WALL_Z, SCR_Z) + 0.2);
  return {
    parts: [part],
    solids: [[cx - 0.1, cy - R, cx + 0.9, cy + R], [cx - 0.9, cy - SCR, cx - 0.3, cy + SCR]],   // back wall, screen
    elev: [{ box: [cx - R, cy - R, cx, cy + R], at: zone }],
  };
}

/** Catmull-Rom through the points, sampled every `step` m: [x, y, tx, ty]. */
function smoothPath(pts: [number, number][], step: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const P = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const at = (t: number): [number, number] => {
      const t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
    };
    let prev = at(0);
    const n = Math.max(200, Math.ceil((Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step) * 4));
    for (let k = 1; k <= n; k++) {
      const q = at(k / n);
      const d = Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      carry += d;
      if (carry >= step || (i === 0 && k === 1 && !out.length)) {
        const L = d || 1;
        out.push([q[0], q[1], (q[0] - prev[0]) / L, (q[1] - prev[1]) / L]);
        carry = Math.max(0, carry - step);
      }
      prev = q;
    }
  }
  return out;
}

/**
 * 艺术长廊 (实拍 艺术长廊 / 艺术长廊2): a curved granite walk with a brown stone strip and flower medallions down the
 * middle, round planters on it, and on both edges a row of slender white columns carrying one continuous beam.
 */
function colonnade(s: CampusStructure): StructureArt {
  const pts = (s.text ?? '').trim().split(/\s+/).map((q) => q.split(',').map(Number) as [number, number]);
  if (pts.length < 2) return { parts: [], solids: [] };
  const HALF = 2.5, Z = 3.4, BEAM = 0.4, COL = 3.2, STEP = 1 / S;
  const line = smoothPath(pts, STEP);
  const parts: StructurePart[] = [];
  const solids: Box[] = [];
  const along = (i: number) => i * STEP;
  // the middle strip and its medallions, flat on the ground (under everything that stands)
  {
    const xs = line.map((q) => q[0]), ys = line.map((q) => q[1]);
    const c = canvasFor([Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2], 0, 0, 1);
    const put = (wx: number, wy: number, col: RGB) => c.set(Math.floor(wx * S), Math.floor(wy * S), col);
    const BR = hex('#9b7f66'), BR_DK = hex('#82674f'), BR_HI = hex('#c9b59c');
    line.forEach(([x, y, tx, ty], i) => {
      for (let o = -0.6; o <= 0.6; o += 0.5 / S) {
        const edge = Math.abs(o) > 0.6 - 1.2 / S;
        put(x - ty * o, y + tx * o, edge ? BR_DK : (Math.floor(along(i) / 0.6) & 1) ? BR : sh(BR, 1.05));
      }
    });
    for (let a = 9; a < along(line.length - 1) - 2; a += 9) {
      const [x, y] = line[Math.round(a / STEP)];
      for (let dy = -1.3; dy <= 1.3; dy += 0.5 / S) for (let dx = -1.3; dx <= 1.3; dx += 0.5 / S) {
        const r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
        if (r > 1.25) continue;
        const petal = r < 0.95 * Math.abs(Math.cos(3 * th)) + 0.15;
        put(x + dx, y + dy, r > 1.25 - 1.5 / S ? BR_DK : petal ? (r < 0.2 ? BR_DK : BR_HI) : hex('#c9c3b8'));
      }
    }
    parts.push(c.done(TERRAIN_DEPTH / S));
  }
  // columns on both edges, every COL m: round, white, lit from the west, base and capital
  const Hc = zpx(Z - BEAM), SHADE = [0.84, 0.97, 1.04, 1.04, 1.0, 0.94, 0.86, 0.78];
  const colPix = new Pix(12, Hc + 4);
  for (let yy = 0; yy < Hc; yy++) for (let xx = 0; xx < 8; xx++) colPix.set(2 + xx, 1 + yy, WHITE, SHADE[xx] * (yy > Hc - 4 ? 0.92 : 1));
  colPix.rect(1, 1, 10, 2, WHITE_HI); colPix.rect(1, Hc - 1, 10, 3, WHITE, 0.9); colPix.rect(1, Hc - 1, 10, 1, WHITE_HI);
  colPix.outline(hex('#6c6f72'));
  for (let i = Math.round(COL / 2 / STEP); i < line.length; i += Math.round(COL / STEP)) {
    const [x, y, tx, ty] = line[i];
    for (const side of [-1, 1]) {
      const cx = x - ty * HALF * side, cy = y + tx * HALF * side;
      parts.push(part(colPix, 6, Hc + 2, cx, cy, cy));
      solids.push([cx - 0.3, cy - 0.3, cx + 0.3, cy + 0.15]);
    }
  }
  // the beams: each row in ~6 m pieces, so each sorts with the people beside and under it
  const CH = Math.round(6 / STEP);
  for (const side of [-1, 1]) {
    for (let i0 = 0; i0 < line.length - 1; i0 += CH) {
      const seg = line.slice(i0, Math.min(line.length, i0 + CH + 1)).map(([x, y, tx, ty]) => [x - ty * HALF * side, y + tx * HALF * side, tx, ty]);
      const xs = seg.map((q) => q[0]), ys = seg.map((q) => q[1]);
      const b: Box = [Math.min(...xs) - 0.4, Math.min(...ys) - 0.4, Math.max(...xs) + 0.4, Math.max(...ys) + 0.4];
      const c = canvasFor(b, Z - BEAM, Z);
      const top = zpx(Z), bot = zpx(Z - BEAM);
      // south-facing side first (from the southern edge of the beam), then the top over it
      for (const [x, y, tx, ty] of seg) {
        const o = (tx >= 0 ? 1 : -1) * BEAM / 2;
        const ex = x - ty * o, ey = y + tx * o;
        const X = Math.floor(ex * S), Yg = Math.floor(ey * S);
        for (let Y = Yg - top; Y <= Yg - bot; Y++) c.set(X, Y, WHITE_DK, Y === Yg - bot ? 0.85 : 1);
      }
      for (const [x, y, tx, ty] of seg) for (let o = -BEAM / 2; o <= BEAM / 2; o += 0.5 / S) {
        const wx = x - ty * o, wy = y + tx * o;
        c.set(Math.floor(wx * S), Math.floor(wy * S) - top, Math.abs(o) > BEAM / 2 - 1.2 / S ? WHITE_HI : WHITE);
      }
      parts.push(c.done(b[3], hex('#7c8084')));
    }
  }
  // cast shadows to the south-east (as the buildings'): beams as bands, columns as streaks — one translucent layer
  {
    const SX = 0.28 * Z, SY = 0.18 * Z;
    const xs = line.map((q) => q[0]), ys = line.map((q) => q[1]);
    const c = canvasFor([Math.min(...xs) - HALF - 1, Math.min(...ys) - HALF - 1, Math.max(...xs) + HALF + SX + 1, Math.max(...ys) + HALF + SY + 1], 0, 0, 1);
    const mark = (wx: number, wy: number) => {
      const X = Math.floor(wx * S) - c.X0, Y = Math.floor(wy * S) - c.Y0;
      if (X >= 0 && Y >= 0 && X < c.p.w && Y < c.p.h) c.p.buf[Y * c.p.w + X] = pack(40, 46, 52, 64);
    };
    for (const side of [-1, 1]) for (const [x, y, tx, ty] of line) {
      const bx = x - ty * HALF * side + SX, by = y + tx * HALF * side + SY;
      for (let o = -BEAM / 2; o <= BEAM / 2; o += 0.5 / S) mark(bx - ty * o, by + tx * o);
    }
    for (let i = Math.round(COL / 2 / STEP); i < line.length; i += Math.round(COL / STEP)) {
      const [x, y, tx, ty] = line[i];
      for (const side of [-1, 1]) {
        const cx = x - ty * HALF * side, cy = y + tx * HALF * side;
        for (let k = 0; k <= 1; k += 0.5 / S / Math.hypot(SX, SY)) for (let o = -0.2; o <= 0.2; o += 0.5 / S) mark(cx + SX * k + o, cy + SY * k);
      }
    }
    parts.push(c.done((TERRAIN_DEPTH + 2) / S));
  }
  // round planters along the middle, between the medallions: clipped shrubs, now and then a small palm
  for (let a = 4.5, k = 0; a < along(line.length - 1) - 2; a += 9, k++) {
    const [x, y] = line[Math.round(a / STEP)];
    const q = new Pix(26, k % 3 === 1 ? 34 : 22);
    const by = q.h - 6;
    for (let yy = 0; yy < 5; yy++) for (let xx = 1; xx < 25; xx++) q.set(xx, by + yy, GR, xx < 6 ? 1.06 : xx > 19 ? 0.86 : 0.97);
    q.rect(1, by, 24, 1, GR_HI);
    const G = [hex('#4f8a3c'), hex('#5f9a45'), hex('#6fae4f')];
    for (let yy = 0; yy < 12; yy++) for (let xx = 0; xx < 22; xx++) {
      if (Math.hypot(xx - 11, (yy - 11) * 1.4) > 11) continue;
      q.set(2 + xx, by - 11 + yy, G[(xx * 7 + yy * 3) % 5 === 0 ? 0 : xx < 9 && yy < 7 ? 2 : 1]);
    }
    if (k % 3 === 1) {
      for (let yy = 0; yy < 14; yy++) q.set(13, by - 10 - yy, hex('#7a5a3a'));
      for (const [dx, dy] of [[-6, 2], [-4, 0], [4, 0], [6, 2], [-2, -1], [2, -1]]) q.line(13, by - 24, 13 + dx, by - 24 + dy + 2, hex('#3f7a34'));
    }
    q.outline();
    parts.push(part(q, 13, by + 5, x, y, y));
    solids.push([x - 0.7, y - 0.5, x + 0.7, y + 0.2]);
  }
  return { parts, solids };
}

/** A light-box sign on two posts: lines of white text on a coloured board. */
function lightBox(lines: string[], bg: RGB, fg: RGB, x: number, y: number, emblem?: (p: Pix, ox: number, oy: number) => void): StructureArt {
  const tw = Math.max(...lines.map((l) => textPixels(l).w)) + (emblem ? 18 : 10);
  const bh = 6 + lines.length * 13, PH = 22;
  const p = new Pix(tw + 4, bh + PH + 3);
  for (const cx of [5, tw - 4]) {
    p.rect(cx, bh + 1, 3, PH, hex('#5f646a'));
    p.rect(cx + 2, bh + 1, 1, PH, hex('#40454a'));
  }
  p.rect(1, 1, tw + 2, bh, bg);
  p.rect(1, 1, tw + 2, 1, bg, 1.25);
  p.rect(1, bh - 1, tw + 2, 2, bg, 0.7);
  if (emblem) emblem(p, 4, Math.round(bh / 2) - 6);
  lines.forEach((l, i) => drawText(p, l, 3 + (emblem ? 8 : 0) + tw / 2, 4 + i * 13 + 6, fg));
  p.outline();
  const half = (tw / 2 - 4) / S;
  return {
    parts: [part(p, p.w / 2, bh + PH + 1, x, y, y)],
    solids: [[x - half - 0.15, y - 0.2, x - half + 0.15, y + 0.05], [x + half - 0.15, y - 0.2, x + half + 0.15, y + 0.05]],
  };
}

const MIXUE = hex('#e3222b'), COTTI = hex('#1d1d1f');

/** a little snow-king: white body, red cape, gold crown, sceptre */
function snowKing(x: number, y: number): StructureArt {
  const p = new Pix(18, 30);
  const W = hex('#fbfbfb'), Wd = hex('#d9dde2'), RED = hex('#e3222b'), GOLD = hex('#f2c230'), INK = hex('#2a2a2a');
  for (let yy = 0; yy < 30; yy++) for (let xx = 0; xx < 18; xx++) {
    const head = Math.hypot(xx - 9, (yy - 10) * 1.05) <= 6.2, body = Math.hypot((xx - 9) * 0.9, yy - 21) <= 7.6 && yy < 29;
    if (body) p.set(xx, yy, xx > 12 ? Wd : W);
    if (head) p.set(xx, yy, xx > 12 ? Wd : W);
  }
  for (let yy = 15; yy < 28; yy++) { p.set(2 + Math.floor((yy - 15) / 5), yy, RED); p.set(15 - Math.floor((yy - 15) / 5), yy, RED, 0.85); }
  p.rect(5, 2, 9, 3, GOLD); p.set(5, 1, GOLD); p.set(9, 0, GOLD); p.set(9, 1, GOLD); p.set(13, 1, GOLD);
  p.set(7, 10, INK); p.set(11, 10, INK); p.rect(8, 13, 3, 1, RED);
  p.rect(15, 12, 1, 14, hex('#c9a46a')); p.rect(14, 10, 3, 3, hex('#ff8fb4'));
  p.outline();
  return { parts: [part(p, 9, 29, x, y, y)], solids: [[x - 0.35, y - 0.3, x + 0.35, y + 0.05]] };
}

/**
 * 一食堂北侧 (实拍 + 用户 11-03 标的位置): one low box whose shopfronts face WEST — 蜜雪冰城 on the north 2/3, Cotti
 * Coffee 库迪咖啡 on the south 1/3, pink awnings over both. West faces are out of the camera's view, so: the two
 * fascia sign boxes show from above as a red / black band along the west roof edge, the awnings as a pink strip,
 * and each shop has a light-box sign standing in front of it (facing the camera); 雪王 stands between the shops.
 * x, y = south edge centre; w × d the box.
 */
function kiosk(s: CampusStructure): StructureArt {
  const w = s.w ?? 24, d = s.d ?? 11, h = s.h ?? 4;
  const x0 = s.x - w / 2, x1 = s.x + w / 2, yN = s.y - d;
  const ySplit = yN + d * 0.64;                                     // 蜜雪 north of it, 库迪 south
  const PINK = hex('#e48aa0'), PINK_DK = hex('#c76a82');
  const parts: StructurePart[] = [];
  const solids: Box[] = [[x0, yN, x1, s.y]];
  const c = canvasFor([x0 - 1.2, yN, x1, s.y], 0, h + 0.6);
  // pink awnings along the west front, ~2.6 m up, scalloped edge
  c.flat(2.6, (wx, wy) => {
    if (wx < x0 - 1.1 || wx >= x0 || wy < yN + 0.3 || wy > s.y - 0.3 || Math.abs(wy - ySplit) < 0.12) return null;
    if (wx < x0 - 1.0) return ((Math.floor(wy * S) >> 1) & 1) ? PINK_DK : null;
    return ((Math.floor(wy * S) >> 2) & 1) ? PINK : sh(PINK, 1.08);
  });
  // roof: parapet, membrane; the shop signs' boxes along the west edge (red over 蜜雪, black over 库迪)
  c.flat(h, (wx, wy) => {
    if (wx < x0 - 0.5 || wx > x1 || wy < yN || wy > s.y) return null;
    if (wx < x0 + 0.2) return wy < ySplit ? (wx < x0 - 0.35 ? sh(MIXUE, 0.8) : MIXUE) : (wx < x0 - 0.35 ? sh(COTTI, 1.6) : COTTI);
    const e = Math.min(wx - x0, x1 - wx, wy - yN, s.y - wy);
    if (e < 0.35) return e < 1 / S ? WHITE_HI : WHITE;
    if (e < 0.35 + 1.5 / S) return GR_DK;
    return sh(hex('#b4b1a9'), 0.97 + 0.05 * hash2(Math.floor(wx * 4), Math.floor(wy * 4), 13));
  });
  // the south wall (behind the canteen), plain white
  for (let X = Math.round(x0 * S); X < Math.round(x1 * S); X++) {
    const wx = (X + 0.5) / S;
    c.vert(wx, s.y, 0, h, WHITE, wx > x1 - 0.5 ? 0.88 : 1);
  }
  // the south end of the sign box and awning, which face the camera
  for (let X = Math.round((x0 - 0.5) * S); X < Math.round(x0 * S); X++) c.vert((X + 0.5) / S, s.y, h - 1.4, h, COTTI);
  parts.push(c.done(s.y, hex('#6e6a66'), true));
  // in front: each shop's light box (facing the camera), 雪王, a planter, a bin. The 一食堂 drum just south hides
  // the front's southern part from the camera, so they stand out to the north-west, where they stay in view
  const a = lightBox(['蜜雪冰城'], MIXUE, WHITE_HI, x0 - 3.9, yN + 2);
  const b = lightBox(['Cotti Coffee', '库迪咖啡'], COTTI, WHITE_HI, x0 - 8.8, yN + 7);
  const k = snowKing(x0 - 5.6, yN + 3.5);
  for (const o of [a, b, k]) { parts.push(...o.parts); solids.push(...o.solids); }
  const planter = (px: number, py: number, body: RGB, text: string) => {
    const q = new Pix(30, 18);
    for (let yy = 0; yy < 6; yy++) for (let xx = 2; xx < 28; xx += 3) q.set(xx + (yy & 1), 1 + yy, hex(yy < 3 ? '#4f8a3c' : '#3f7a34'));
    q.rect(1, 6, 28, 11, body);
    q.rect(1, 6, 28, 1, sh(body, 1.15));
    if (text) drawText(q, text, 15, 12, body === MIXUE ? WHITE_HI : MIXUE);
    q.outline();
    parts.push(part(q, 15, 17, px, py, py));
    solids.push([px - 0.9, py - 0.4, px + 0.9, py]);
  };
  planter(x0 - 2.3, yN + 3.4, MIXUE, '蜜雪');
  const bin = new Pix(10, 15);
  bin.rect(1, 1, 8, 3, hex('#2f6fd0')); bin.rect(2, 4, 6, 10, hex('#2a5fb8')); bin.rect(2, 4, 2, 10, hex('#3f82e0'));
  bin.outline();
  parts.push(part(bin, 5, 14, x0 - 1.5, yN + 1.0, yN + 1.0));
  return { parts, solids };
}

/** Characters on a facade (no board), dark grey with a light edge, h m up the wall at (x, y). */
function wallSign(s: CampusStructure): StructureArt {
  const t = textPixels(s.text ?? '');
  const p = new Pix(t.w * 2 + 4, t.h * 2 + 4);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) {
    p.rect(2 + x * 2 + 1, 2 + y * 2 + 1, 2, 2, hex('#c9ccce'));
  }
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.rect(2 + x * 2, 2 + y * 2, 2, 2, hex('#33393f'));
  return { parts: [part(p, p.w / 2, p.h / 2 + zpx(s.h ?? 8), s.x, s.y, s.y + 0.1)], solids: [] };
}

/**
 * Bridge parapets (用户 11-03: 桥要做出来): white stone balustrades along both edges of the deck over the water — a rail
 * cap, a post every 2 m, a bigger pillar with a cap at each end — and their shadow on the water. x, y = middle of the
 * span, a = direction of the deck, d = span over the water, w = deck width. In ~2 m pieces, each sorted by its own
 * south end, so people on the bridge pass in front of / behind the right bits.
 */
function bridgeRail(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI / 2, ax = Math.cos(a), ay = Math.sin(a), nx = -ay, ny = ax;
  const d = s.d ?? 10, w = s.w ?? 8, RH = 0.95, PH = 1.15, EH = 1.45;
  const TOP = hex('#efeee9'), FACE = hex('#d3d1ca'), DK = hex('#aeaba3'), INK = hex('#6f6d68');
  const parts: StructurePart[] = [];
  const solids: Box[] = [];
  const at = (t: number, o: number): [number, number] => [s.x + ax * t + nx * o, s.y + ay * t + ny * o];
  // a square block (post / pillar) of side q standing at (wx, wy), height h: south face, then its top with a cap
  const block = (c: ReturnType<typeof canvasFor>, wx: number, wy: number, q: number, h: number) => {
    for (let X = Math.round((wx - q / 2) * S); X < Math.round((wx + q / 2) * S); X++) {
      const u = (X + 0.5) / S - (wx - q / 2);
      c.vert((X + 0.5) / S, wy + q / 2, 0, h, u < q * 0.3 ? FACE : u > q * 0.75 ? DK : sh(FACE, 0.95));
    }
    for (let yy = -q / 2; yy <= q / 2; yy += 0.5 / S) for (let xx = -q / 2; xx <= q / 2; xx += 0.5 / S) {
      c.set(Math.floor((wx + xx) * S), Math.floor((wy + yy) * S) - zpx(h), Math.abs(xx) > q / 2 - 1.2 / S || Math.abs(yy) > q / 2 - 1.2 / S ? FACE : TOP);
    }
  };
  for (const side of [-1, 1]) {
    const off = side * (w / 2 - 0.25);
    const n = Math.max(1, Math.round(d / 2));
    for (let i = 0; i < n; i++) {
      const t0 = -d / 2 + (d * i) / n, t1 = -d / 2 + (d * (i + 1)) / n;
      const [x0, y0] = at(t0, off), [x1, y1] = at(t1, off);
      const b: Box = [Math.min(x0, x1) - 0.6, Math.min(y0, y1) - 0.6, Math.max(x0, x1) + 0.6, Math.max(y0, y1) + 0.6];
      const c = canvasFor(b, 0, EH);
      // the rail: its cap along the edge (the long sides face east / west: only the cap and the south end show)
      for (let t = t0; t <= t1; t += 0.5 / S) for (let o = -0.15; o <= 0.15; o += 0.5 / S) {
        const [wx, wy] = at(t, off + o);
        c.set(Math.floor(wx * S), Math.floor(wy * S) - zpx(RH), Math.abs(o) > 0.15 - 1.2 / S ? FACE : TOP);
      }
      // balusters seen through the gap under the cap: thin uprights every 0.5 m
      for (let t = t0 + 0.25; t < t1; t += 0.5) {
        const [wx, wy] = at(t, off);
        c.vert(wx, wy, 0.15, RH - 0.1, DK, 0.95);
      }
      const end = i === 0 || i === n - 1;
      const [px, py] = at(i === 0 ? t0 : t1, off);
      if (end) block(c, px, py, 0.55, EH);
      else block(c, px, py, 0.34, PH);
      if (i === n - 1 && n > 1) { const [qx, qy] = at(t0, off); block(c, qx, qy, 0.34, PH); }
      parts.push(c.done(b[3] - 0.3, INK));
      const [sx0, sy0] = at(t0, off), [sx1, sy1] = at(t1, off);
      solids.push([Math.min(sx0, sx1) - 0.2, Math.min(sy0, sy1) - 0.2, Math.max(sx0, sx1) + 0.2, Math.max(sy0, sy1) + 0.2]);
    }
  }
  // shadows on the water / deck to the south-east (translucent, under everything that stands)
  {
    const SX = 0.35, SY = 0.25;
    const cs = [at(-d / 2, -w / 2), at(d / 2, -w / 2), at(-d / 2, w / 2), at(d / 2, w / 2)];
    const b: Box = [Math.min(...cs.map((q) => q[0])) - 1, Math.min(...cs.map((q) => q[1])) - 1, Math.max(...cs.map((q) => q[0])) + 2, Math.max(...cs.map((q) => q[1])) + 2];
    const c = canvasFor(b, 0, 0, 1);
    for (const side of [-1, 1]) {
      const off = side * (w / 2 - 0.25);
      for (let t = -d / 2; t <= d / 2; t += 0.5 / S) for (let o = 0.15; o <= 0.15 + RH * SX * 2; o += 0.5 / S) {
        const [wx, wy] = at(t, off);
        const X = Math.floor((wx + o) * S) - c.X0, Y = Math.floor((wy + o * (SY / SX)) * S) - c.Y0;
        if (X >= 0 && Y >= 0 && X < c.p.w && Y < c.p.h) c.p.buf[Y * c.p.w + X] = pack(24, 36, 52, 70);
      }
    }
    parts.push(c.done((TERRAIN_DEPTH + 3) / S));
  }
  return { parts, solids };
}

/**
 * 田径场围网 (用户 11-03: 田径场有大概 3 m 高的绿色网围起来): dark green chain-link — posts every ~2.5 m with a cap,
 * a top rail and a kick rail, a diamond mesh you see through. x, y = middle of a straight run, a = its direction,
 * d = its length, h = height. East–west runs show the whole mesh; north–south runs are seen edge-on as a thin
 * strip. In post-to-post pieces, each sorted by its own south end.
 */
function meshFence(s: CampusStructure): StructureArt {
  const a = s.a ?? 0, ax = Math.cos(a), ay = Math.sin(a), d = s.d ?? 5, h = s.h ?? 3;
  const POST = hex('#23412a'), POST_HI = hex('#46754f'), RAIL = hex('#4f8659'), RAIL_DK = hex('#33603d');
  const WIRE = pack(34, 78, 46, 215), WIRE_EDGE = pack(40, 90, 54, 120);
  const parts: StructurePart[] = [], solids: Box[] = [];
  const at = (t: number): [number, number] => [s.x + ax * t, s.y + ay * t];
  const HP = zpx(h), edgeOn = Math.abs(ax) < 0.3;
  const n = Math.max(1, Math.round(d / 2.5));
  for (let i = 0; i < n; i++) {
    const t0 = -d / 2 + (d * i) / n, t1 = -d / 2 + (d * (i + 1)) / n;
    const [x0, y0] = at(t0), [x1, y1] = at(t1);
    const b: Box = [Math.min(x0, x1) - 0.2, Math.min(y0, y1) - 0.2, Math.max(x0, x1) + 0.2, Math.max(y0, y1) + 0.2];
    const c = canvasFor(b, 0, h + 0.2);
    const put = (X: number, Y: number, v: number) => {
      const px = X - c.X0, py = Y - c.Y0;
      if (px >= 0 && py >= 0 && px < c.p.w && py < c.p.h) c.p.buf[py * c.p.w + px] = v;
    };
    for (let t = t0; t <= t1 + 1e-6; t += 0.5 / S) {
      const [wx, wy] = at(t);
      const X = Math.round(wx * S), Yg = Math.round(wy * S);
      for (let z = 2; z < HP - 1; z++) {
        const Y = Yg - z;
        if (edgeOn) {
          // seen edge-on: a strip of mesh 4 px wide (the net leans into view a little), dense in the middle
          for (let dx = -1; dx <= 2; dx++) put(X + dx, Y, (((Y + dx) % 3) + 3) % 3 === 0 || dx === 0 || dx === 1 ? WIRE : WIRE_EDGE);
          continue;
        }
        if (((X + Y) % 5 + 5) % 5 && ((X - Y) % 5 + 5) % 5) continue;     // diamond mesh in screen space
        put(X, Y, WIRE);
      }
      for (let dx = edgeOn ? -1 : 0; dx <= (edgeOn ? 2 : 0); dx++) {
        c.set(X + dx, Yg - HP, RAIL);
        c.set(X + dx, Yg - HP + 1, RAIL_DK);
        c.set(X + dx, Yg - 1, RAIL_DK);
      }
    }
    const post = (t: number) => {
      const [wx, wy] = at(t);
      const X = Math.round(wx * S), Yg = Math.round(wy * S), w = edgeOn ? 4 : 2, x0 = edgeOn ? X - 1 : X;
      for (let Y = Yg - HP - 1; Y <= Yg; Y++) for (let dx = 0; dx < w; dx++) c.set(x0 + dx, Y, dx === 0 ? POST_HI : POST);
      for (let dx = 0; dx < w; dx++) c.set(x0 + dx, Yg - HP - 2, POST_HI);
    };
    post(t0);
    if (i === n - 1) post(t1);
    parts.push(c.done(b[3] - 0.2));
    solids.push([Math.min(x0, x1) - 0.15, Math.min(y0, y1) - 0.15, Math.max(x0, x1) + 0.15, Math.max(y0, y1) + 0.15]);
  }
  return { parts, solids };
}

/**
 * 教学楼E 西南角 (用户 11-03 + 实拍): not a wing but an open platform — E's flat roof runs on over the corner on tall
 * round granite columns, and under it stands a round stair tower ringed by curved white balcony slabs with railings.
 * You walk underneath. x, y = tower centre, d = tower radius, h = roof height, v = storeys,
 * text = "roof outline x,y … | column x,y …".
 */
function platform(s: CampusStructure): StructureArt {
  const [ringTxt, colTxt = ''] = (s.text ?? '').split('|');
  const pts = (t: string) => t.trim().split(/\s+/).filter(Boolean).map((q) => q.split(',').map(Number) as [number, number]);
  const poly = pts(ringTxt), cols = pts(colTxt);
  const h = s.h ?? 19.5, R = s.d ?? 3.2, floors = s.v ?? 5, RB = R + 1.0, FAS = 1.2;
  const ROOF = hex('#a7aeb0'), RIM = hex('#f2f3f0'), RIM_DK = hex('#c9cbc6'), DRUM = hex('#c7c9c4');
  const parts: StructurePart[] = [], solids: Box[] = [];
  const inside = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const pb: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // shade under the roof (translucent, on the ground)
  {
    const c = canvasFor(pb, 0, 0, 1);
    for (let py = 0; py < c.p.h; py++) for (let px = 0; px < c.p.w; px++) {
      if (inside((c.X0 + px + 0.5) / S, (c.Y0 + py + 0.5) / S)) c.p.buf[py * c.p.w + px] = pack(20, 28, 40, 46);
    }
    parts.push(c.done((TERRAIN_DEPTH + 3) / S));
  }
  // the stair tower: a drum with slit windows, then the balcony rings in front of it at every storey
  {
    const c = canvasFor([s.x - RB, s.y - RB, s.x + RB, s.y + RB], 0, h);
    const fpx = h / floors;
    for (let X = Math.floor((s.x - R) * S); X <= Math.ceil((s.x + R) * S); X++) {
      const dx = (X + 0.5) / S - s.x;
      if (Math.abs(dx) > R) continue;
      const ys_ = s.y + Math.sqrt(R * R - dx * dx), k = 0.8 + 0.28 * (-dx / R) * 0.6 + 0.12 * Math.sqrt(1 - (dx / R) ** 2);
      for (let z = 0; z < h - 0.1; z += 0.5 / S) {
        const lz = z % fpx;
        const slit = Math.abs(dx) < 0.35 && lz > fpx * 0.35 && lz < fpx * 0.8;
        c.set(Math.round((s.x + dx) * S), Math.round(ys_ * S) - zpx(z), slit ? hex('#3a4450') : sh(DRUM, k));
      }
    }
    for (let k = 1; k < floors; k++) {
      const z0 = k * fpx;
      for (let X = Math.floor((s.x - RB) * S); X <= Math.ceil((s.x + RB) * S); X++) {
        const dx = (X + 0.5) / S - s.x;
        if (Math.abs(dx) > RB) continue;
        const yb = s.y + Math.sqrt(RB * RB - dx * dx), Yg = Math.round(yb * S), lk = 0.9 + 0.14 * (-dx / RB);
        for (let zz = 0; zz < 4; zz++) c.set(X, Yg - zpx(z0) + zz, sh(RIM, lk * (zz === 3 ? 0.8 : 1)));          // slab edge
        const railTop = zpx(z0 + 1.05);
        c.set(X, Yg - railTop, sh(RIM_DK, lk)); c.set(X, Yg - railTop + 1, sh(RIM_DK, lk * 0.85));               // handrail
        if (X % 3 === 0) for (let Y = Yg - railTop + 2; Y < Yg - zpx(z0); Y++) c.set(X, Y, hex('#8d918f'));      // bars
      }
    }
    parts.push(c.done(s.y + RB - 0.2));
    solids.push([s.x - R * 0.85, s.y - R * 0.85, s.x + R * 0.85, s.y + R * 0.85]);
  }
  // full-height granite columns
  for (const [cx, cy] of cols) {
    const r = 0.42, c = canvasFor([cx - r, cy - r, cx + r, cy + r], 0, h);
    for (let X = Math.floor((cx - r) * S); X <= Math.ceil((cx + r) * S); X++) {
      const u = ((X + 0.5) / S - (cx - r)) / (2 * r);
      if (u < 0 || u > 1) continue;
      const k = 0.78 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.25));
      c.vert((X + 0.5) / S, cy + r * 0.6, 0, h, sh(hex('#c9c7c0'), k));
    }
    parts.push(c.done(cy + r));
    solids.push([cx - r, cy - r, cx + r, cy + r]);
  }
  // the roof slab: E's grey roof with its white parapet, and a white fascia along the south-facing edges
  {
    const c = canvasFor(pb, h, h + FAS);
    c.flat(h + FAS, (wx, wy) => {
      if (!inside(wx, wy)) return null;
      const e = Math.min(...[0.25, 0.5].map((d) => (inside(wx - d, wy) && inside(wx + d, wy) && inside(wx, wy - d) && inside(wx, wy + d) ? 9 : d)));
      return e <= 0.25 ? RIM : e <= 0.5 ? RIM_DK : sh(ROOF, 1 + (hash2(Math.floor(wx), Math.floor(wy), 7) - 0.5) * 0.04);
    });
    for (let X = Math.floor(pb[0] * S); X <= Math.ceil(pb[2] * S); X++) {
      const wx = (X + 0.5) / S;
      let south = -1;
      for (let wy = pb[3]; wy >= pb[1]; wy -= 0.5 / S) if (inside(wx, wy)) { south = wy; break; }
      if (south < 0) continue;
      for (let z = h; z < h + FAS; z += 0.5 / S) c.set(X, Math.round(south * S) - zpx(z), z < h + 0.15 ? RIM_DK : RIM);
    }
    parts.push(c.done(pb[3], undefined, true));
  }
  return { parts, solids };
}

export const LANDSCAPE_PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = {
  sunken_plaza: sunkenPlaza, colonnade, kiosk, wall_sign: wallSign, bridge_rail: bridgeRail, fence: meshFence, platform,
};
