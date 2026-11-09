/**
 * Ground painter: turns the 0.5 m surface grid + vector extras into Stardew-style pixel art at 16 px/m,
 * one 32 m chunk at a time. Every pixel is a pure function of world position, so chunks tile seamlessly
 * and look identical for every player.
 *
 *   1. classify each pixel by "bilinear majority" of the 4 nearest cells (smooth, slightly wavy edges)
 *   2. find the nearest pixel of a different surface within 3 px (edges: curbs, grass rims, shore foam, AO)
 *   3. paint the surface texture + edge treatment
 *   4. stamp vector markings (lane dashes, zebra crossings, court / pitch / track lines, parking stalls)
 */
import { CLASS_BY_KEY, CLASSES, type Season, type World } from '@cziu/shared';
import { fbm, hash2, hashInt, hex, mix, pack, vnoise, type RGB } from './noise';
import { bloomColor, fallenLeaf, flower, sprig, GARDEN_LEAF, type PixelPen } from './garden';

export const PX_PER_M = 16;
export const CHUNK_M = 32;
export const CHUNK_PX = CHUNK_M * PX_PER_M;
const MARGIN = 4;
const SPAN = CHUNK_PX + 2 * MARGIN;
const CELL_PX = 8; // 0.5 m cells

const id = (k: string) => CLASS_BY_KEY[k].id;
const VOID = id('void'), GRASS = id('grass'), ASPH = id('asphalt'), SIDE = id('sidewalk'), PLAZA = id('plaza');
const TILE = id('tile'), PATH = id('path'), CONC = id('concrete'), PARK = id('parking'), WATER = id('water');
const BRIDGE = id('bridge'), TRACK = id('track'), PITCH = id('pitch'), COURT = id('court'), COURTG = id('court_green');
const BLD = id('building'), WALL = id('wall'), OUTER = id('outer_building');

/** Tie-break order for the bilinear majority (thin, important things win). */
const PRIORITY = new Uint8Array(256);
[GRASS, CONC, SIDE, TILE, PLAZA, PATH, PITCH, COURTG, COURT, TRACK, PARK, ASPH, BRIDGE, WATER, OUTER, WALL, BLD, VOID].forEach(
  (c, i) => (PRIORITY[c] = i + 1),
);
/** Edge groups: neighbours in the same group don't form an edge (asphalt ↔ parking, buildings ↔ outer). */
const GROUP = new Uint8Array(256).map((_, i) => i);
GROUP[PARK] = ASPH;
GROUP[OUTER] = BLD;
GROUP[COURTG] = COURT;

// ---- palette (warm, saturated, Stardew-ish) ----------------------------------------------------------------
const G_DEEP = hex('#3f7a2c'), G_DARK = hex('#548f34'), G_BASE = hex('#69a83f'), G_LIGHT = hex('#86c052'), G_TIP = hex('#a3d468');
const G_DRY = hex('#8fae4a');
const G_MID_DK = mix(G_BASE, G_DARK, 0.55), G_MID_LT = mix(G_BASE, G_LIGHT, 0.5);
/** 4×4 ordered-dither thresholds: smooth tone changes rendered with a limited palette, the pixel-art way. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const ASPHALT = hex('#585d69'), ASPH_DK = hex('#4b4f5a'), ASPH_LT = hex('#6a6f7b'), GUTTER = hex('#3f434c');
const CURB = hex('#cdc9bd'), CURB_TOP = hex('#e2dfd5'), CURB_DK = hex('#9d998f');
const BRICK_A = hex('#b49c8c'), BRICK_B = hex('#a68e80'), BRICK_J = hex('#8a7569');
const GRANITE = hex('#d2cdc2'), GRANITE_J = hex('#b2ac9f');
const TILE_A = hex('#e3d2a4'), TILE_J = hex('#c7b383'), TILE_BAND = hex('#8395a6'), TILE_BAND_J = hex('#6c7d8d');
const COBBLE: RGB[] = [hex('#cdb48e'), hex('#c4a983'), hex('#d4bd98'), hex('#bfa47e')];
const COBBLE_J = hex('#9c8462');
const CONCRETE = hex('#b6b2a8'), CONC_J = hex('#999488');
const PARKING = hex('#5e636e');
const WATER_C = hex('#3f8cc9'), WATER_DEEP = hex('#3577b4'), WATER_HI = hex('#7cc0ef'), FOAM = hex('#d8f0fb'), SHORE = hex('#62a8e0');
const BANK_DK = hex('#6f6252'), BANK = hex('#9a8a72'), BANK_HI = hex('#b8a88c');
const DECK = hex('#cfc4b0'), DECK_J = hex('#ada191'), RAIL = hex('#5d5853'), RAIL_HI = hex('#e8e2d6');
const TRACK_C = hex('#bf5a3c'), PITCH_A = hex('#57a046'), PITCH_B = hex('#64ad52');
const COURT_C = hex('#3f7aa8'), COURTG_C = hex('#4b8c66');
const UNDER = hex('#8a8c88'), FENCE = hex('#4a4e57'), FENCE_HI = hex('#7c818c');
const VOID_C = hex('#22382a');
const LINE_W = hex('#f1f0e8'), LINE_Y = hex('#efc443');
const IRON = hex('#4b4e52'), IRON_DK = hex('#33363a'), IRON_HI = hex('#63676c');
/** brick bands that frame and divide the granite plazas (第六批, jlu-style regular paving) */
const BAND_A = hex('#a07f70'), BAND_B = hex('#937365'), BAND_J = hex('#795e52'), BAND_EDGE = hex('#c9c1b3');

type Feature = { x0: number; y0: number; x1: number; y1: number; draw: (p: Painter) => void };

/** Per-chunk drawing surface (pixel coords are chunk-local, margin excluded). */
export class Painter {
  constructor(
    readonly buf: Uint32Array,
    readonly cls: Uint8Array,
    readonly ox: number, // world px of local (0,0)
    readonly oy: number,
  ) {}

  /** Set pixel at world px if its surface class passes `only`. */
  put(wx: number, wy: number, color: number, only?: (c: number) => boolean) {
    const x = wx - this.ox;
    const y = wy - this.oy;
    if (x < 0 || y < 0 || x >= CHUNK_PX || y >= CHUNK_PX) return;
    const c = this.cls[(y + MARGIN) * SPAN + x + MARGIN];
    if (only && !only(c)) return;
    this.buf[y * CHUNK_PX + x] = color;
  }

  /** Thick line in world metres (width in px), optional dash pattern in metres along the line. */
  line(ax: number, ay: number, bx: number, by: number, widthPx: number, color: number, only?: (c: number) => boolean,
       dash?: { on: number; off: number; phase: number }) {
    const s = PX_PER_M;
    const x0 = ax * s, y0 = ay * s, x1 = bx * s, y1 = by * s;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.01) return;
    if (Math.max(x0, x1) + widthPx < this.ox || Math.min(x0, x1) - widthPx > this.ox + CHUNK_PX) return;
    if (Math.max(y0, y1) + widthPx < this.oy || Math.min(y0, y1) - widthPx > this.oy + CHUNK_PX) return;
    const steps = Math.ceil(len * 2);
    const h = widthPx / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (dash) {
        const d = (t * len) / s + dash.phase;
        if (d % (dash.on + dash.off) > dash.on) continue;
      }
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      for (let yy = Math.round(cy - h); yy < Math.round(cy + h); yy++)
        for (let xx = Math.round(cx - h); xx < Math.round(cx + h); xx++) this.put(xx, yy, color, only);
    }
  }

  /** Filled disc at (cx, cy) metres, radius r; colour picked per pixel from the offset (metres) and distance. */
  disc(cx: number, cy: number, r: number, color: (dx: number, dy: number, d: number) => number, only?: (c: number) => boolean) {
    const s = PX_PER_M;
    for (let wy = Math.floor((cy - r) * s); wy <= (cy + r) * s; wy++) {
      for (let wx = Math.floor((cx - r) * s); wx <= (cx + r) * s; wx++) {
        const dx = (wx + 0.5) / s - cx, dy = (wy + 0.5) / s - cy, d = Math.hypot(dx, dy);
        if (d <= r) this.put(wx, wy, color(dx, dy, d), only);
      }
    }
  }

  /** Multiply pixels inside the rings (even-odd, metres) by k, where the surface class passes `only`. */
  shadePoly(rings: [number, number][][], k: number, only?: (c: number) => boolean) {
    const s = PX_PER_M;
    const xs: number[] = [];
    for (let y = 0; y < CHUNK_PX; y++) {
      const wy = (this.oy + y + 0.5) / s;
      xs.length = 0;
      for (const p of rings) {
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const [xi, yi] = p[i], [xj, yj] = p[j];
          if ((yi > wy) !== (yj > wy)) xs.push(xi + ((wy - yi) / (yj - yi)) * (xj - xi));
        }
      }
      xs.sort((a, c) => a - c);
      for (let n = 0; n + 1 < xs.length; n += 2) {
        const a = Math.max(0, Math.round(xs[n] * s) - this.ox), c = Math.min(CHUNK_PX, Math.round(xs[n + 1] * s) - this.ox);
        for (let x = a; x < c; x++) {
          if (only && !only(this.cls[(y + MARGIN) * SPAN + x + MARGIN])) continue;
          const i = y * CHUNK_PX + x, v = this.buf[i];
          this.buf[i] = pack((v & 255) * k, ((v >> 8) & 255) * k, ((v >> 16) & 255) * k);
        }
      }
    }
  }

  /**
   * Brick band along a segment (metres), `half` m either side of it, laid in running bond along whichever axis
   * the band mostly follows; a pale 1 px edge where it borders the granite, a dark one where it meets anything
   * else. `ext` lengthens it past both ends (closes the corners of an outline). Drawn on plaza pixels only.
   */
  band(ax: number, ay: number, bx: number, by: number, half: number, ext: number) {
    const s = PX_PER_M;
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 0.01) return;
    const ux = (bx - ax) / L, uy = (by - ay) / L;
    const r = half + ext + 0.1;
    const x0 = Math.max(this.ox, Math.floor((Math.min(ax, bx) - r) * s)), x1 = Math.min(this.ox + CHUNK_PX - 1, Math.ceil((Math.max(ax, bx) + r) * s));
    const y0 = Math.max(this.oy, Math.floor((Math.min(ay, by) - r) * s)), y1 = Math.min(this.oy + CHUNK_PX - 1, Math.ceil((Math.max(ay, by) + r) * s));
    if (x0 > x1 || y0 > y1) return;
    const horiz = Math.abs(ux) >= Math.abs(uy);
    for (let wy = y0; wy <= y1; wy++) {
      for (let wx = x0; wx <= x1; wx++) {
        const dx = (wx + 0.5) / s - ax, dy = (wy + 0.5) / s - ay;
        const t = dx * ux + dy * uy, n = Math.abs(-dx * uy + dy * ux);
        if (t < -ext || t > L + ext || n > half) continue;
        const lx = wx - this.ox, ly = wy - this.oy;
        const k = (ly + MARGIN) * SPAN + lx + MARGIN;
        if (this.cls[k] !== PLAZA) continue;
        let col: number;
        const nb = [this.cls[k - 1], this.cls[k + 1], this.cls[k - SPAN], this.cls[k + SPAN]];
        if (nb.some((c) => c !== PLAZA)) col = pack(...BAND_J);
        else if ((half - n) * s < 1) col = pack(...BAND_EDGE);
        else {
          const A = horiz ? wx : wy, B = horiz ? wy : wx;
          const row = B >> 2, off = (row & 1) * 4;
          if ((B & 3) === 0 || ((A + off) & 7) === 0) col = pack(...BAND_J);
          else {
            const bh = hash2((A + off) >> 3, row, 43);
            const c = bh < 0.5 ? BAND_A : BAND_B;
            const add = (bh - 0.5) * 10 + (hash2(wx, wy, 44) < 0.08 ? -6 : 0);
            col = pack(c[0] + add, c[1] + add, c[2] + add);
          }
        }
        this.buf[ly * CHUNK_PX + lx] = col;
      }
    }
  }

  /** Filled rectangle rotated by `a` around (cx, cy), metres; lengths along/across the direction a. */
  orect(cx: number, cy: number, a: number, halfAlong: number, halfAcross: number, color: number, only?: (c: number) => boolean) {
    const s = PX_PER_M;
    const r = (Math.abs(halfAlong) + Math.abs(halfAcross)) * s + 1;
    const ux = Math.cos(a), uy = Math.sin(a);
    const X = cx * s, Y = cy * s;
    for (let wy = Math.floor(Y - r); wy <= Y + r; wy++) {
      if (wy < this.oy || wy >= this.oy + CHUNK_PX) continue;
      for (let wx = Math.floor(X - r); wx <= X + r; wx++) {
        if (wx < this.ox || wx >= this.ox + CHUNK_PX) continue;
        const dx = (wx + 0.5 - X) / s, dy = (wy + 0.5 - Y) / s;
        if (Math.abs(dx * ux + dy * uy) <= halfAlong && Math.abs(-dx * uy + dy * ux) <= halfAcross) this.put(wx, wy, color, only);
      }
    }
  }
}

const onAsphalt = (c: number) => c === ASPH || c === PARK;

// ---- lawn decor (第七批 #7) --------------------------------------------------------------------------------
const ROCK = [hex('#d9d4c8'), hex('#bdb6a6'), hex('#9c9484'), hex('#756e61'), hex('#5a544a')];
const MOSS = hex('#6f8a3e');
const CLOVER = [hex('#3c7a3a'), hex('#4a8e44'), hex('#5ca452')];
/** One decor item painted into the grass around (x, y) metres. */
function paintDecor(p: Painter, d: { t: string; x: number; y: number; v: number }, season: Season) {
  const S = PX_PER_M, cx = Math.round(d.x * S), cy = Math.round(d.y * S), v = d.v | 0;
  const grass = (c: number) => c === GRASS;
  const pen: PixelPen = (x, y, color) => p.put(x, y, pack(...color), grass);
  const H = (a: number, b: number, k: number) => (hashInt(a, b, k) & 1023) / 1023;
  if (d.t === 'rock') {
    // a flat-topped landscape stone, lit from the upper left, its front face a band of darker stone, moss on top
    const rx = 7 + (v % 3) * 2, ry = 4 + (v % 2) * 2;
    for (let y = -ry - 1; y <= ry + 3; y++) for (let x = -rx - 1; x <= rx + 1; x++) {
      const wob = 1 + (H(cx + Math.round(Math.atan2(y, x) * 3), cy, 7) - 0.5) * 0.3;
      const q = (x / (rx * wob)) ** 2 + (y / (ry * wob)) ** 2;
      const qf = (x / (rx * wob)) ** 2 + ((y - 2) / (ry * wob)) ** 2;
      if (q <= 1) {
        const lit = -x / rx * 0.5 - y / ry * 0.7 + (H(cx + x, cy + y, 3) - 0.5) * 0.4;
        let c = lit > 0.6 ? ROCK[0] : lit > 0.1 ? ROCK[1] : lit > -0.4 ? ROCK[2] : ROCK[3];
        if (lit > -0.2 && H(cx + (x >> 1), cy + y, 5) < 0.12) c = MOSS;
        p.put(cx + x, cy + y, pack(...c), grass);
      } else if (qf <= 1) p.put(cx + x, cy + y, pack(...(y > ry ? ROCK[4] : ROCK[3])), grass);       // the front face
      else if (qf <= 1.35 && y > 0) p.put(cx + x + 1, cy + y + 1, pack(36, 58, 30), grass);           // contact shadow
    }
    return;
  }
  if (d.t === 'stones') {
    const n = 3 + (v % 3);
    for (let k = 0; k < n; k++) {
      const sx = cx + Math.round((H(cx, k, 11) - 0.5) * 22), sy = cy + Math.round((H(cy, k, 12) - 0.5) * 12);
      const r = 1 + (hashInt(cx, k, 13) % 2);
      const tone = [ROCK[1], hex('#c8b89a'), ROCK[2]][k % 3];
      for (let y = -r; y <= r; y++) for (let x = -r - 1; x <= r + 1; x++) {
        if ((x / (r + 1)) ** 2 + (y / r) ** 2 > 1.05) continue;
        p.put(sx + x, sy + y, pack(...(x < 0 && y < 0 ? ROCK[0] : y > 0 ? ROCK[3] : tone)), grass);
      }
      p.put(sx + r + 1, sy + r, pack(36, 58, 30), grass);
    }
    return;
  }
  if (d.t === 'clover') {
    const n = 10 + v % 5;
    for (let k = 0; k < n; k++) {
      const x = cx + Math.round((H(cx, k, 21) - .5) * 28), y = cy + Math.round((H(cy, k, 22) - .5) * 16);
      if (season === 'winter') { if (k % 4 === 0) sprig(pen, x, y, k, true); continue; }
      const leaf = season === 'autumn' ? hex('#8c924f') : CLOVER[k % 3];
      pen(x - 1, y, leaf); pen(x, y - 1, leaf); pen(x + 1, y, GARDEN_LEAF[2]); pen(x, y + 1, GARDEN_LEAF[0]);
      if (k % 5 === 0) flower(pen, x + 2, y - 1, 'violet', bloomColor(season, v));
    }
    return;
  }
  // Wildflowers grow as separated plants rather than per-pixel confetti. Each group has one main hue.
  const color = bloomColor(season, v), n = 7 + v % 4;
  for (let k = 0; k < n; k++) {
    const col = k % 4, row = Math.floor(k / 4);
    const x = cx - 15 + col * 9 + Math.floor(H(cx, k, 31) * 3);
    const y = cy - 5 + row * 6 + Math.floor(H(cy, k, 32) * 3);
    if (season === 'winter') { if (k % 3 === 0) sprig(pen, x, y, k, true); }
    else if (season === 'autumn' && k % 3 === 0) fallenLeaf(pen, x, y, v + k);
    else flower(pen, x, y, v % 2 ? 'violet' : 'daisy', color, k % 5 === 0);
  }
}

export class GroundPainter {
  private features: Feature[] = [];

  constructor(private readonly world: World, readonly season: Season = 'summer') {
    this.buildFeatures();
  }

  private cellClass(cx: number, cy: number): number {
    const w = this.world;
    if (cx < 0 || cy < 0 || cx >= w.cols || cy >= w.rows) return VOID;
    return w.grid[cy * w.cols + cx];
  }

  // ---- vector markings ------------------------------------------------------------------------------------
  private add(pts: [number, number][], pad: number, draw: (p: Painter) => void) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    this.features.push({ x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad, draw });
  }

  private buildFeatures() {
    const m = this.world.meta;
    // 第七批 #7: lawn decor first, so paths and markings drawn later stay on top
    for (const d of m.decor ?? []) this.add([[d.x, d.y]], 2.5, (p) => paintDecor(p, d, this.season));
    const yellow = pack(...LINE_Y), white = pack(...LINE_W);
    // lane markings: campus roads get a yellow dashed centre line, city roads a double yellow + white lane dashes
    for (const r of m.roads ?? []) {
      if (r.w < 6) continue;
      const pts = r.pts;
      // ends: metres to keep clear before a junction (1 = "a junction" in older worlds)
      const skip0 = r.ends[0] > 1 ? r.ends[0] : r.ends[0] ? r.w / 2 + 4 : 0;
      const skip1 = r.ends[1] > 1 ? r.ends[1] : r.ends[1] ? r.w / 2 + 4 : 0;
      this.add(pts, 2, (p) => {
        let acc = 0;
        const total = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
          const L = Math.hypot(bx - ax, by - ay);
          // clip the segment to [skip0, total - skip1]
          const t0 = Math.max(0, (skip0 - acc) / L), t1 = Math.min(1, (total - skip1 - acc) / L);
          acc += L;
          if (t1 <= t0) continue;
          const sx = ax + (bx - ax) * t0, sy = ay + (by - ay) * t0, ex = ax + (bx - ax) * t1, ey = ay + (by - ay) * t1;
          if (r.campus || r.w < 10) {
            p.line(sx, sy, ex, ey, 2, yellow, onAsphalt, { on: 2, off: 3, phase: acc - L + t0 * L });
          } else {
            const nx = -(by - ay) / L, ny = (bx - ax) / L, o = 0.12;
            p.line(sx + nx * o, sy + ny * o, ex + nx * o, ey + ny * o, 2, yellow, onAsphalt);
            p.line(sx - nx * o, sy - ny * o, ex - nx * o, ey - ny * o, 2, yellow, onAsphalt);
            const q = r.w / 4;
            for (const k of [-1, 1]) {
              p.line(sx + nx * q * k, sy + ny * q * k, ex + nx * q * k, ey + ny * q * k, 2, white, onAsphalt, { on: 3, off: 5, phase: acc - L + t0 * L });
            }
          }
        }
      });
    }
    // manhole covers in the lanes and storm-drain grates along the kerbs
    const iron = pack(...IRON), ironDk = pack(...IRON_DK), ironHi = pack(...IRON_HI);
    m.roads?.forEach((r, k) => {
      if (r.w < 6) return;
      this.add(r.pts, 2, (p) => {
        walkLine(r.pts, 31, 9 + (k % 4) * 6, (x, y, ux, uy, n) => {
          const o = (n % 2 ? 1 : -1) * r.w / 4;
          p.disc(x - uy * o, y + ux * o, 0.36, (dx, dy, d) => (d > 0.3 ? ironDk : (Math.abs(dx - dy) < 0.06 || Math.abs(dx + dy) < 0.06 || d < 0.08) ? ironHi : iron), onAsphalt);
        });
        walkLine(r.pts, 23, 4 + (k % 3) * 5, (x, y, ux, uy, n) => {
          const o = (n % 2 ? 1 : -1) * (r.w / 2 - 0.45);
          const a = Math.atan2(uy, ux);
          p.orect(x - uy * o, y + ux * o, a, 0.42, 0.2, ironDk, onAsphalt);
          for (let b = -0.3; b <= 0.3; b += 0.15) p.orect(x - uy * o + ux * b, y + ux * o + uy * b, a, 0.03, 0.14, iron, onAsphalt);
        });
      });
    });
    // zebra crossings: stripes run along the road, laid across its whole width
    for (const c of m.crossings ?? []) {
      const ux = Math.cos(c.a), uy = Math.sin(c.a);
      const nx = -uy, ny = ux;
      this.add([[c.x, c.y]], c.w, (p) => {
        const half = c.w / 2 - 0.4;
        for (let o = -half; o <= half; o += 0.9) {
          p.orect(c.x + nx * o, c.y + ny * o, c.a, 1.5, 0.22, white, onAsphalt);
        }
      });
    }
    // parking stalls: lines across the lot's long axis every 2.5 m
    for (const poly of m.parking ?? []) {
      const ax = longestEdgeAngle(poly);
      this.add(poly, 1, (p) => {
        const ux = Math.cos(ax), uy = Math.sin(ax);
        const [cx, cy] = centroid(poly);
        const ext = extent(poly, ux, uy, cx, cy);
        const extN = extent(poly, -uy, ux, cx, cy);
        for (let t = ext[0] + 1; t < ext[1]; t += 2.5) {
          const bx = cx + ux * t, by = cy + uy * t;
          p.line(bx - uy * extN[0], by + ux * extN[0], bx - uy * extN[1], by + ux * extN[1], 1, white, (k) => k === PARK);
        }
      });
    }
    // painted stalls (第六批): 2 px white lines round each bay, the aisle side left open
    const stallLine = pack(240, 240, 232);
    for (const st of m.stalls ?? []) {
      this.add(st.poly, 1, (p) => {
        for (let i = 0; i < 4; i++) {
          if (i === st.open) continue;
          const a = st.poly[i], b = st.poly[(i + 1) % 4];
          p.line(a[0], a[1], b[0], b[1], 2, stallLine, onAsphalt);
        }
      });
    }
    // running track lanes
    for (const ring of m.trackLines ?? []) {
      this.add(ring, 1, (p) => {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          p.line(a[0], a[1], b[0], b[1], 1, white, (k) => k === TRACK);
        }
      });
    }
    // shade under free-standing canopies (行政楼): the walkway between the columns reads as covered
    for (const b of m.buildings ?? []) {
      if (!b.canopy) continue;
      const rings = b.canopy.rings.map((r) => r.pts);
      this.add(rings.flat(), 1, (p) => p.shadePoly(rings, 0.8, (k) => k !== BLD));
    }
    // regular paving: a brick band round each granite square and a brick grid across its wide parts
    for (const ring of m.paving?.frames ?? []) {
      this.add(ring, 2, (p) => {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          p.band(a[0], a[1], b[0], b[1], 1, 1);
        }
      });
    }
    for (const [ax, ay, bx, by] of m.paving?.lines ?? []) {
      this.add([[ax, ay], [bx, by]], 1, (p) => p.band(ax, ay, bx, by, 0.5, 0));
    }
    // court / pitch lines from the OSM polygon's oriented box
    for (const pt of m.pitches ?? []) {
      const box = orientedBox(pt.poly);
      this.add(pt.poly, 1, (p) => drawCourt(p, pt.sport, box, white));
    }
  }

  // ---- chunk ---------------------------------------------------------------------------------------------
  paintChunk(ci: number, cj: number): HTMLCanvasElement {
    const img = this.paintChunkData(ci, cj);
    const cv = document.createElement('canvas');
    cv.width = cv.height = CHUNK_PX;
    cv.getContext('2d')!.putImageData(img, 0, 0);
    return cv;
  }

  /** Chunk pixels only (no DOM: runs in the paint worker). */
  paintChunkData(ci: number, cj: number): ImageData {
    const ox = ci * CHUNK_PX, oy = cj * CHUNK_PX;
    const cls = this.classify(ox - MARGIN, oy - MARGIN);
    const img = new ImageData(CHUNK_PX, CHUNK_PX);
    const buf = new Uint32Array(img.data.buffer);
    this.paintSurface(buf, cls, ox, oy);
    const painter = new Painter(buf, cls, ox, oy);
    this.smallDetails(painter);
    const x0 = ox / PX_PER_M, y0 = oy / PX_PER_M, x1 = x0 + CHUNK_M, y1 = y0 + CHUNK_M;
    for (const f of this.features) {
      if (f.x1 < x0 || f.x0 > x1 || f.y1 < y0 || f.y0 > y1) continue;
      f.draw(painter);
    }
    return img;
  }

  /** Sparse, world-anchored motifs; surface clipping keeps all markings and paths clear, including chunk edges. */
  private smallDetails(p: Painter) {
    const step = 24, pen: PixelPen = (x, y, color) => p.put(x, y, pack(...color), c => c === GRASS);
    for (let gy = Math.floor((p.oy - 12) / step); gy <= Math.floor((p.oy + CHUNK_PX + 12) / step); gy++) {
      for (let gx = Math.floor((p.ox - 12) / step); gx <= Math.floor((p.ox + CHUNK_PX + 12) / step); gx++) {
        const h = hashInt(gx, gy, 121), x = gx * step + 5 + ((h >> 4) % 13), y = gy * step + 7 + ((h >> 9) % 10);
        if (this.world.classAt(x / PX_PER_M, y / PX_PER_M) !== GRASS || (h & 15) > 3) continue;
        const kind = (h >> 14) % 7;
        if (this.season === 'winter') {
          if (kind < 3) sprig(pen, x, y, h, true);
          else { pen(x, y, hex('#cad6cd')); pen(x + 1, y, hex('#eaf0e7')); pen(x - 1, y + 1, hex('#a2b5a5')); }
        } else if (this.season === 'autumn' && kind < 4) {
          fallenLeaf(pen, x, y, h); if (kind === 0) fallenLeaf(pen, x + 4, y - 2, h + 1);
        } else if (kind < 2 && vnoise(x, y, 150, 77) > .46) {
          flower(pen, x, y, kind ? 'violet' : 'daisy', bloomColor(this.season, h));
        } else if (kind < 5) sprig(pen, x, y, h, this.season === 'autumn');
        else {
          pen(x - 1, y, hex('#b9b6a0')); pen(x, y, hex('#e3dbbd')); pen(x + 1, y, hex('#aaab90')); pen(x, y + 1, hex('#727c5c'));
        }
      }
    }
  }

  /** Surface class per pixel for a SPAN×SPAN window whose top-left is world px (wx0, wy0). */
  private classify(wx0: number, wy0: number): Uint8Array {
    const out = new Uint8Array(SPAN * SPAN);
    const cx0 = Math.floor(wx0 / CELL_PX) - 3, cy0 = Math.floor(wy0 / CELL_PX) - 3;
    const cw = Math.ceil(SPAN / CELL_PX) + 7;
    const cells = new Uint8Array(cw * cw);
    for (let j = 0; j < cw; j++) for (let i = 0; i < cw; i++) cells[j * cw + i] = this.cellClass(cx0 + i, cy0 + j);
    // cells on either side of a road or sidewalk edge: smoothed with the wide kernel even where the 4 nearest
    // cells agree, otherwise the smooth kerb line gets clipped back to the 0.5 m stair-steps
    const kerbNear = new Uint8Array(cw * cw);
    for (let j = 1; j < cw - 1; j++) {
      for (let i = 1; i < cw - 1; i++) {
        const k0 = cells[j * cw + i];
        let road = k0 === ASPH || k0 === SIDE, diff = false;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            const kk = cells[(j + dj) * cw + i + di];
            if (kk !== k0) diff = true;
            if (kk === ASPH || kk === SIDE) road = true;
          }
        }
        kerbNear[j * cw + i] = road && diff ? 1 : 0;
      }
    }
    const wts = new Float32Array(256);
    const bx = new Float32Array(4), by = new Float32Array(4);
    const gx6 = new Float32Array(6), gy6 = new Float32Array(6);
    for (let y = 0; y < SPAN; y++) {
      const wy = wy0 + y;
      for (let x = 0; x < SPAN; x++) {
        const wx = wx0 + x;
        let u = (wx + 0.5) / CELL_PX - 0.5 - cx0;
        let v = (wy + 0.5) / CELL_PX - 0.5 - cy0;
        let i = Math.floor(u), j = Math.floor(v);
        const a = cells[j * cw + i], b = cells[j * cw + i + 1], c = cells[(j + 1) * cw + i], d = cells[(j + 1) * cw + i + 1];
        const kerb = kerbNear[j * cw + i] | kerbNear[j * cw + i + 1] | kerbNear[(j + 1) * cw + i] | kerbNear[(j + 1) * cw + i + 1];
        if (!kerb && a === b && a === c && a === d) {
          out[y * SPAN + x] = a;
          continue;
        }
        // kerbs: roads and their sidewalks are drawn as even bands, so their edges get a wider smoothing kernel
        // (no 0.5 m stair-steps on diagonals and curves, 用户 11-03) and no organic wobble
        if (kerb) {
          gauss6(u - i, gx6);
          gauss6(v - j, gy6);
          const base6 = (j - 2) * cw + i - 2;
          for (let m = 0; m < 6; m++) for (let n = 0; n < 6; n++) wts[cells[base6 + m * cw + n]] = 0;
          for (let m = 0; m < 6; m++) for (let n = 0; n < 6; n++) wts[cells[base6 + m * cw + n]] += gx6[n] * gy6[m];
          let best6 = a, bw6 = -1;
          for (let m = 0; m < 6; m++) {
            for (let n = 0; n < 6; n++) {
              const kk = cells[base6 + m * cw + n];
              const ww = wts[kk] + PRIORITY[kk] * 1e-4;
              if (ww > bw6) { bw6 = ww; best6 = kk; }
            }
          }
          out[y * SPAN + x] = best6;
          continue;
        }
        // organic edges where grass or water is involved, crisp ones between paved surfaces
        if (a === GRASS || b === GRASS || c === GRASS || d === GRASS || a === WATER || b === WATER || c === WATER || d === WATER) {
          u += (vnoise(wx, wy, 5, 11) - 0.5) * 0.55;
          v += (vnoise(wx, wy, 5, 23) - 0.5) * 0.55;
          i = Math.floor(u); j = Math.floor(v);
        }
        // cubic B-spline over the 4×4 nearest cells: curves and diagonals come out smooth instead of in 0.5 m steps
        bspline(u - i, bx);
        bspline(v - j, by);
        const base = (j - 1) * cw + i - 1;
        for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) wts[cells[base + m * cw + n]] = 0;
        for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) wts[cells[base + m * cw + n]] += bx[n] * by[m];
        let best = a, bw = -1;
        for (let m = 0; m < 4; m++) {
          for (let n = 0; n < 4; n++) {
            const kk = cells[base + m * cw + n];
            const ww = wts[kk] + PRIORITY[kk] * 1e-4;
            if (ww > bw) { bw = ww; best = kk; }
          }
        }
        out[y * SPAN + x] = best;
      }
    }
    return out;
  }

  private paintSurface(buf: Uint32Array, cls: Uint8Array, ox: number, oy: number) {
    const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let y = 0; y < CHUNK_PX; y++) {
      const Y = oy + y;
      for (let x = 0; x < CHUNK_PX; x++) {
        const X = ox + x;
        const idx = (y + MARGIN) * SPAN + x + MARGIN;
        const c = cls[idx];
        const g = GROUP[c];
        // nearest different surface within 3 px (4-neighbourhood rays)
        let d = 0, nc = c, dir = -1;
        for (let r = 1; r <= 3 && d === 0; r++) {
          for (let k = 0; k < 4; k++) {
            const n = cls[idx + DIRS[k][1] * r * SPAN + DIRS[k][0] * r];
            if (GROUP[n] !== g) { d = r; nc = n; dir = k; break; }
          }
        }
        buf[y * CHUNK_PX + x] = this.texel(c, X, Y, d, nc, dir);
      }
    }
  }

  private texel(c: number, X: number, Y: number, d: number, nc: number, _dir: number): number {
    const h = hash2(X, Y, 7);
    // ambient occlusion at building bases
    const nearB = d > 0 && (nc === BLD || nc === OUTER) && c !== BLD && c !== OUTER;
    const ao = nearB ? [1, 0.74, 0.84, 0.93][d] : 1;
    const bank = d > 0 && d <= 2 && nc === WATER && c !== WATER && c !== BRIDGE;
    if (bank) {
      const stone = hash2(X >> 2, Y >> 2, 5) > 0.5;
      const col = d === 1 ? BANK_DK : stone ? BANK_HI : BANK;
      return pack(col[0], col[1], col[2]);
    }
    let col: RGB;
    switch (c) {
      case GRASS: {
        if (d === 1 && nc !== WATER) return shadeRGB(G_DEEP, ao);
        if (d === 2 && nc !== WATER) return shadeRGB(G_DARK, ao);
        // gentle lawn mottling: 3 tones, ordered-dithered transitions
        const patch = fbm(X, Y, 110, 3) * 2.2 - 0.6;            // ~[-0.6, 1.6]
        const lvl = Math.max(0, Math.min(1.999, patch));
        const thr = BAYER[(Y & 3) * 4 + (X & 3)];
        const tone = Math.floor(lvl) + (lvl % 1 > thr ? 1 : 0);
        let base = tone <= 0 ? G_MID_DK : tone === 1 ? G_BASE : G_MID_LT;
        if (fbm(X, Y, 170, 9) > 0.76 && thr < 0.5) base = mix(base, G_DRY, 0.35);
        // tufts: little "w" blades on a jittered 6 px lattice
        const tx = Math.floor(X / 6), ty = Math.floor(Y / 6);
        const th = hashInt(tx, ty, 31);
        if ((th & 7) < 4) {
          const lx = X - tx * 6 - ((th >> 3) % 3), ly = Y - ty * 6 - ((th >> 5) % 3);
          if ((ly === 1 && (lx === 0 || lx === 2)) || (ly === 0 && lx === 1)) {
            const tip = base === G_MID_LT ? G_TIP : G_LIGHT;
            return shadeRGB(ly === 0 ? tip : G_DARK, ao);
          }
        }
        if (h < 0.035) return shadeRGB(G_DARK, ao);
        if (h > 0.985) return shadeRGB(G_LIGHT, ao);
        return shadeRGB(base, ao);
      }
      case ASPH:
      case PARK: {
        if (d === 1) return shadeRGB(GUTTER, ao);
        col = c === PARK ? PARKING : ASPHALT;
        const t = (vnoise(X, Y, 70, 5) - 0.5) * 10;
        if (h < 0.07) return shadeRGB(ASPH_DK, ao, t);
        if (h > 0.95) return shadeRGB(ASPH_LT, ao, t);
        return shadeRGB(col, (d === 2 ? 0.95 : 1) * ao, t);
      }
      case SIDE: {
        if (d > 0 && GROUP[nc] === ASPH) return d === 1 ? pack(...CURB_TOP) : d === 2 ? pack(...CURB) : pack(...CURB_DK);
        if (d === 1 && nc === GRASS) return shadeRGB(BRICK_J, ao);
        const row = Y >> 2, off = (row & 1) * 4;
        if ((Y & 3) === 0 || ((X + off) & 7) === 0) return shadeRGB(BRICK_J, ao);
        const bh = hash2((X + off) >> 3, row, 13);
        col = bh < 0.5 ? BRICK_A : BRICK_B;
        return shadeRGB(col, ao, (bh - 0.5) * 10 + (h < 0.1 ? -6 : 0));
      }
      case PLAZA:
      case BRIDGE: {
        if (c === BRIDGE && d > 0 && d <= 2 && nc === WATER) return d === 1 ? pack(...RAIL) : pack(...RAIL_HI);
        if (c === BRIDGE && d === 3 && nc === WATER) return ((X + Y) % 20 < 3) ? pack(...RAIL) : pack(...DECK_J);
        if (d > 0 && GROUP[nc] === ASPH && c === PLAZA) return d === 1 ? pack(...CURB_TOP) : pack(...CURB);
        if (d === 1 && (nc === GRASS)) return shadeRGB(GRANITE_J, ao, -8);
        if (c === BRIDGE) {
          if ((X & 7) === 0) return shadeRGB(DECK_J, ao);
          return shadeRGB(DECK, ao, (hash2(X >> 3, Y >> 5, 19) - 0.5) * 10 + (h < 0.1 ? -6 : 0));
        }
        // 1 m granite slabs, quiet joints, a lighter edge on each slab's top/left (pixel-art bevel)
        const lx = X & 15, ly = Y & 15;
        if (lx === 0 || ly === 0) return shadeRGB(GRANITE_J, ao, 6);
        const sh = hash2(X >> 4, Y >> 4, 19);
        const bevel = lx === 1 || ly === 1 ? 5 : 0;
        const grain = h < 0.1 ? -7 : h > 0.95 ? 5 : 0;
        return shadeRGB(GRANITE, ao, (sh - 0.5) * 8 + grain + bevel);
      }
      case TILE: {
        if (d > 0 && GROUP[nc] === ASPH) return d === 1 ? pack(...CURB_TOP) : pack(...CURB);
        if (d === 1 && nc === GRASS) return shadeRGB(TILE_J, ao, -10);
        const band = ((X % 96) + 96) % 96 < 16 || ((Y % 96) + 96) % 96 < 16;
        if ((X & 7) === 0 || (Y & 7) === 0) return shadeRGB(band ? TILE_BAND_J : TILE_J, ao);
        const th = hash2(X >> 3, Y >> 3, 29);
        return shadeRGB(band ? TILE_BAND : TILE_A, ao, (th - 0.5) * 10 + (h < 0.06 ? -6 : 0));
      }
      case PATH: {
        if (d > 0 && GROUP[nc] === ASPH) return d === 1 ? pack(...CURB_TOP) : pack(...CURB);
        if (d === 1 && nc === GRASS) return shadeRGB(COBBLE_J, ao, -6);
        const [cc, cadd] = cobble(X, Y);
        return shadeRGB(cc, ao, cadd);
      }
      case CONC: {
        if (d > 0 && GROUP[nc] === ASPH) return d === 1 ? pack(...CURB_TOP) : pack(...CURB);
        if (d === 1 && nc === GRASS) return shadeRGB(CONC_J, ao, -6);
        if ((X & 31) === 0 || (Y & 31) === 0) return shadeRGB(CONC_J, ao);
        return shadeRGB(CONCRETE, ao, (vnoise(X, Y, 24, 37) - 0.5) * 8 + (h < 0.08 ? -7 : h > 0.96 ? 6 : 0));
      }
      case WATER: {
        if (d === 1) return pack(...FOAM);
        if (d === 2) return pack(...WATER_HI);
        if (d === 3) return pack(...SHORE);
        const deep = vnoise(X, Y, 90, 51);
        col = deep > 0.55 ? WATER_DEEP : WATER_C;
        const wx = Math.floor(X / 14), wy = Math.floor(Y / 7);
        const wh = hashInt(wx, wy, 61);
        if ((wh & 3) === 0) {
          const lx = X - wx * 14 - (wh >> 2) % 6, ly = Y - wy * 7 - (wh >> 5) % 5;
          const len = 3 + ((wh >> 8) % 4);
          if (ly === 0 && lx >= 0 && lx < len) return pack(...WATER_HI);
          if (ly === 1 && lx >= 1 && lx < len - 1) return shadeRGB(col, 0.92);
        }
        return shadeRGB(col, 1, (h - 0.5) * 4);
      }
      case TRACK:
        return shadeRGB(TRACK_C, ao, (h - 0.5) * 14 + (vnoise(X, Y, 40, 3) - 0.5) * 6);
      case PITCH: {
        const stripe = Math.floor(X / 80) & 1;
        return shadeRGB(stripe ? PITCH_A : PITCH_B, ao, (h - 0.5) * 8);
      }
      case COURT:
        return shadeRGB(COURT_C, ao, (h - 0.5) * 6);
      case COURTG:
        return shadeRGB(COURTG_C, ao, (h - 0.5) * 6);
      case WALL:
        return ((X + Y) & 3) === 0 ? pack(...FENCE_HI) : pack(...FENCE);
      case BLD:
      case OUTER:
        return shadeRGB(UNDER, 1, (h - 0.5) * 6);
      default:
        return pack(...VOID_C);
    }
  }

  /** Flat-colour overview at `pxPerM` (≤ 2) for zoomed-out views and the minimap. */
  paintOverview(pxPerM = 2): HTMLCanvasElement {
    const w = this.world;
    const W = Math.round(w.widthM * pxPerM), H = Math.round(w.heightM * pxPerM);
    const img = new ImageData(W, H);
    const buf = new Uint32Array(img.data.buffer);
    const lut = new Uint32Array(256);
    for (const c of CLASSES) {
      const [r, g, b] = hex(c.color);
      lut[c.id] = pack(r, g, b);
    }
    const rgb = CLASSES.reduce((m, c) => ((m[c.id] = hex(c.color)), m), [] as RGB[]);
    const step = w.cell * pxPerM;
    const at = (i: number, j: number) => w.grid[Math.max(0, Math.min(w.rows - 1, j)) * w.cols + Math.max(0, Math.min(w.cols - 1, i))];
    const bx = new Float32Array(4), by = new Float32Array(4), wts = new Float32Array(256);
    const SUB = [0.25, 0.75];
    for (let y = 0; y < H; y++) {
      const cy = Math.floor(y / step);
      for (let x = 0; x < W; x++) {
        const cx = Math.floor(x / step);
        const c0 = at(cx, cy);
        let uniform = true;
        for (let dj = -1; dj <= 1 && uniform; dj++) for (let di = -1; di <= 1; di++) if (at(cx + di, cy + dj) !== c0) { uniform = false; break; }
        if (uniform) {
          buf[y * W + x] = lut[c0];
          continue;
        }
        // edge pixel: 2×2 supersamples, each classified by the same cubic B-spline majority as the detail chunks,
        // averaged → smooth anti-aliased boundaries instead of 0.5 m stair-steps on the map
        let r = 0, g = 0, b = 0;
        for (const sy of SUB) {
          for (const sx of SUB) {
            const u = (x + sx) / step - 0.5, v = (y + sy) / step - 0.5;
            const i = Math.floor(u), j = Math.floor(v);
            bspline(u - i, bx);
            bspline(v - j, by);
            for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) wts[at(i - 1 + n, j - 1 + m)] = 0;
            let best = c0, bw = -1;
            for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) wts[at(i - 1 + n, j - 1 + m)] += bx[n] * by[m];
            for (let m = 0; m < 4; m++) {
              for (let n = 0; n < 4; n++) {
                const k = at(i - 1 + n, j - 1 + m);
                const ww = wts[k] + PRIORITY[k] * 1e-4;
                if (ww > bw) { bw = ww; best = k; }
              }
            }
            r += rgb[best][0]; g += rgb[best][1]; b += rgb[best][2];
          }
        }
        buf[y * W + x] = pack(r / 4, g / 4, b / 4);
      }
    }
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.getContext('2d')!.putImageData(img, 0, 0);
    return cv;
  }
}

/** Gaussian (σ = 1 cell) weights of the 6 cells around fractional position t ∈ [0, 1), normalised. */
function gauss6(t: number, w: Float32Array) {
  let s = 0;
  for (let k = 0; k < 6; k++) {
    const d = k - 2 - t;
    w[k] = Math.exp(-0.5 * d * d);
    s += w[k];
  }
  for (let k = 0; k < 6; k++) w[k] /= s;
}

/** Uniform cubic B-spline weights of the 4 cells around fractional position t ∈ [0, 1). */
function bspline(t: number, w: Float32Array) {
  const t2 = t * t, t3 = t2 * t;
  w[0] = (1 - t) ** 3 / 6;
  w[1] = (3 * t3 - 6 * t2 + 4) / 6;
  w[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
  w[3] = t3 / 6;
}

function shadeRGB(c: RGB, k: number, add = 0): number {
  return pack(c[0] * k + add, c[1] * k + add, c[2] * k + add);
}

/** Irregular flagstones: jittered-grid Voronoi, mortar where the two nearest stones are about equally close. */
function cobble(X: number, Y: number): [RGB, number] {
  const S = 12;
  const gx = Math.floor(X / S), gy = Math.floor(Y / S);
  let d1 = 1e9, d2 = 1e9, best = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const hx = hashInt(gx + i, gy + j, 71);
      const px = (gx + i) * S + (hx & 7) * (S / 8);
      const py = (gy + j) * S + ((hx >> 3) & 7) * (S / 8);
      const dd = (X - px) ** 2 + (Y - py) ** 2;
      if (dd < d1) { d2 = d1; d1 = dd; best = hx; } else if (dd < d2) d2 = dd;
    }
  if (Math.sqrt(d2) - Math.sqrt(d1) < 1.2) return [COBBLE_J, 0];
  if (Math.sqrt(d2) - Math.sqrt(d1) < 2.4) return [COBBLE[(best >> 7) & 3], -10];   // soft stone rim
  return [COBBLE[(best >> 7) & 3], (hash2(X, Y, 3) < 0.08 ? -6 : 0)];
}

// ---- geometry helpers for markings ------------------------------------------------------------------------
/** Call f at every `step` metres along a polyline (starting at `start`): position, unit direction, index. */
function walkLine(pts: [number, number][], step: number, start: number,
  f: (x: number, y: number, ux: number, uy: number, n: number) => void) {
  let acc = 0, next = start, n = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 1e-6) continue;
    while (next <= acc + L) {
      const t = (next - acc) / L;
      f(ax + (bx - ax) * t, ay + (by - ay) * t, (bx - ax) / L, (by - ay) / L, n++);
      next += step;
    }
    acc += L;
  }
}

function centroid(poly: [number, number][]): [number, number] {
  let x = 0, y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return [x / poly.length, y / poly.length];
}

function longestEdgeAngle(poly: [number, number][]): number {
  let best = 0, ang = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const dx = poly[i + 1][0] - poly[i][0], dy = poly[i + 1][1] - poly[i][1];
    const L = dx * dx + dy * dy;
    if (L > best) { best = L; ang = Math.atan2(dy, dx); }
  }
  return ang;
}

function extent(poly: [number, number][], ux: number, uy: number, cx: number, cy: number): [number, number] {
  let a = Infinity, b = -Infinity;
  for (const p of poly) {
    const t = (p[0] - cx) * ux + (p[1] - cy) * uy;
    a = Math.min(a, t); b = Math.max(b, t);
  }
  return [a, b];
}

interface OBox { cx: number; cy: number; a: number; hl: number; hw: number }

/** Oriented box from the polygon's longest edge: centre, angle of the long axis, half length / half width. */
function orientedBox(poly: [number, number][]): OBox {
  let a = longestEdgeAngle(poly);
  const [cx0, cy0] = centroid(poly);
  let ux = Math.cos(a), uy = Math.sin(a);
  let e1 = extent(poly, ux, uy, cx0, cy0), e2 = extent(poly, -uy, ux, cx0, cy0);
  if (e2[1] - e2[0] > e1[1] - e1[0]) {
    a += Math.PI / 2; ux = Math.cos(a); uy = Math.sin(a);
    [e1, e2] = [extent(poly, ux, uy, cx0, cy0), extent(poly, -uy, ux, cx0, cy0)];
  }
  const ml = (e1[0] + e1[1]) / 2, mw = (e2[0] + e2[1]) / 2;
  return { cx: cx0 + ux * ml - uy * mw, cy: cy0 + uy * ml + ux * mw, a, hl: (e1[1] - e1[0]) / 2, hw: (e2[1] - e2[0]) / 2 };
}

/** Court/pitch line work in the box frame (u along the long axis, v across). */
function drawCourt(p: Painter, sport: string, b: OBox, color: number) {
  const ux = Math.cos(b.a), uy = Math.sin(b.a);
  const P = (u: number, v: number): [number, number] => [b.cx + ux * u - uy * v, b.cy + uy * u + ux * v];
  const seg = (u0: number, v0: number, u1: number, v1: number) => {
    const [ax, ay] = P(u0, v0), [bx, by] = P(u1, v1);
    p.line(ax, ay, bx, by, 2, color);
  };
  const rect = (u0: number, v0: number, u1: number, v1: number) => {
    seg(u0, v0, u1, v0); seg(u1, v0, u1, v1); seg(u1, v1, u0, v1); seg(u0, v1, u0, v0);
  };
  const arc = (u: number, v: number, r: number, a0: number, a1: number) => {
    const n = Math.max(8, Math.ceil(r * 6));
    for (let i = 0; i < n; i++) {
      const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n;
      seg(u + Math.cos(t0) * r, v + Math.sin(t0) * r, u + Math.cos(t1) * r, v + Math.sin(t1) * r);
    }
  };
  // fit a standard court inside the box with a margin; scale down if the polygon is small
  if (sport === 'soccer') {
    const L = b.hl - 1, Wd = b.hw - 1;
    rect(-L, -Wd, L, Wd);
    seg(0, -Wd, 0, Wd);
    arc(0, 0, Math.min(9.15, Wd * 0.3), 0, Math.PI * 2);
    const pa = Math.min(16.5, L * 0.3), pw = Math.min(20.15, Wd * 0.6), ga = Math.min(5.5, L * 0.1), gw = Math.min(9.15, Wd * 0.3);
    for (const s of [-1, 1]) {
      rect(s * L, -pw, s * (L - pa), pw);
      rect(s * L, -gw, s * (L - ga), gw);
    }
    return;
  }
  if (sport === 'tennis') {
    const L = Math.min(11.885, b.hl - 0.5), Wd = Math.min(5.485, b.hw - 0.5);
    rect(-L, -Wd, L, Wd);
    seg(-L, -Wd * 0.75, L, -Wd * 0.75); seg(-L, Wd * 0.75, L, Wd * 0.75);
    seg(-L * 0.54, -Wd * 0.75, -L * 0.54, Wd * 0.75); seg(L * 0.54, -Wd * 0.75, L * 0.54, Wd * 0.75);
    seg(-L * 0.54, 0, L * 0.54, 0);
    const [ax, ay] = P(0, -Wd - 0.5), [bx, by] = P(0, Wd + 0.5);
    p.line(ax, ay, bx, by, 3, pack(60, 60, 64));
    return;
  }
  if (sport === 'volleyball') {
    const L = Math.min(9, b.hl - 0.5), Wd = Math.min(4.5, b.hw - 0.5);
    rect(-L, -Wd, L, Wd);
    seg(0, -Wd, 0, Wd); seg(-3, -Wd, -3, Wd); seg(3, -Wd, 3, Wd);
    return;
  }
  // basketball (default)
  const L = Math.min(14, b.hl - 0.6), Wd = Math.min(7.5, b.hw - 0.6);
  if (L < 3 || Wd < 2) return;
  rect(-L, -Wd, L, Wd);
  seg(0, -Wd, 0, Wd);
  arc(0, 0, Math.min(1.8, Wd * 0.25), 0, Math.PI * 2);
  for (const s of [-1, 1]) {
    const kw = Math.min(2.45, Wd * 0.33), kl = Math.min(5.8, L * 0.42);
    rect(s * L, -kw, s * (L - kl), kw);
    arc(s * (L - kl), 0, Math.min(1.8, kw * 0.75), s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
    const r3 = Math.min(6.75, L * 0.48, Wd - 0.3);
    arc(s * (L - 1.575), 0, r3, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
  }
}
