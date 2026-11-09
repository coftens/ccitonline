/**
 * V2 interiors (掀屋顶进楼): a floor painted per pixel from the plan's geometry — floor materials laid along each
 * room's own axes, thin straight walls (a cutaway seen from above, Prison-Architect style) with the north walls'
 * faces showing (blackboards, posters, skirting), windows in the outer wall, doorway thresholds, stair cores (landing,
 * up / down flights with handrails, the lift) — and the furniture sprites. 16 px per metre like outdoors.
 */
import { IC, ITEM_SIZE, roomFrame, washroomKind, type InteriorBuilding, type InteriorFloor, type InteriorRegion, type Item, type RoomType } from '@cziu/shared';
import { publicWashroomArt } from './washrooms';
import { hash2, hex, mix, pack, type RGB } from './noise';
import { Pix, S } from './pix';
import { zpx } from './terrain';

// ------------------------------------------------------------------------------------------------ floors

/** A floor material at local pixel (pu, pv) (along / across the room's axes). */
type Floor = (pu: number, pv: number) => RGB;
const tone = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const md = (a: number, n: number) => ((a % n) + n) % n;

const planks = (base: string, seam: string, len = 24, w = 4): Floor => {
  const B = hex(base), D = hex(seam);
  return (pu, pv) => {
    const row = Math.floor(pv / w), off = md(row * 9, len);
    if (md(pv, w) === w - 1 || md(pu + off, len) === 0) return D;
    return tone(B, 0.96 + hash2(Math.floor((pu + off) / len), row, 3) * 0.08);
  };
};
const tiles = (base: string, joint: string, size = 8, vary = 0.05): Floor => {
  const B = hex(base), J = hex(joint);
  return (pu, pv) => (md(pu, size) === 0 || md(pv, size) === 0 ? J : tone(B, 1 - vary + hash2(Math.floor(pu / size), Math.floor(pv / size), 5) * vary * 2));
};
const carpet = (base: string, fleck: string, stripe?: string): Floor => {
  const B = hex(base), F = hex(fleck), T = stripe ? hex(stripe) : null;
  return (pu, pv) => {
    if (T && md(pv, 32) < 2) return T;
    return hash2(pu, pv, 11) < 0.12 ? F : tone(B, 0.97 + hash2(pu >> 1, pv >> 1, 2) * 0.06);
  };
};
const terrazzo = (base: string, a: string, b: string, grid = 0): Floor => {
  const B = hex(base), A = hex(a), C = hex(b), G = tone(hex(base), 0.88);
  return (pu, pv) => {
    if (grid && (md(pu, grid) === 0 || md(pv, grid) === 0)) return G;
    const h = hash2(pu, pv, 7);
    return h < 0.06 ? A : h > 0.95 ? C : B;
  };
};
const checker = (a: string, b: string, size = 16): Floor => {
  const A = hex(a), B = hex(b);
  return (pu, pv) => (md(Math.floor(pu / size) + Math.floor(pv / size), 2) ? A : B);
};

const ROOM_FLOOR: Record<RoomType, Floor> = {
  classroom: planks('#d6b285', '#b8935f'),
  lecture: planks('#c99c6a', '#a57a4a'),
  computer: tiles('#c4c9cd', '#a7adb2', 10, 0.02),
  electronics: tiles('#b7c3bf', '#99a6a2', 10, 0.02),
  machining: terrazzo('#a9a59d', '#959188', '#bdb9b1', 32),
  office: carpet('#7f8ea2', '#93a1b3'),
  meeting: carpet('#8a6d5e', '#9c8170', '#7a5e50'),
  reading: carpet('#6d8a6a', '#7f9b7b'),
  stacks: planks('#b99067', '#99714b', 32, 5),
  exhibit: tiles('#6e6963', '#5c5752', 16, 0.03),
  kitchen: tiles('#e9ecea', '#c6cbc8', 5, 0.01),
  storage: terrazzo('#aeaaa2', '#99958d', '#c0bcb4'),
  toilet: tiles('#cfe0e6', '#aac2ca', 5, 0.02),
  stairs: tiles('#c9c2b4', '#a59d8f', 8, 0.02),
  corridor: terrazzo('#dcd6ca', '#c4bdb0', '#eee9de', 24),
  lobby: checker('#d4cbbc', '#c6bcab', 16),
  balcony: tiles('#e1e4de', '#b8c0b7', 8, 0.02),
  dorm: tiles('#e4ded2', '#cbc3b4', 10, 0.03),
};
const PUBLIC_WC_FLOOR={
  men: tiles('#dce6e3','#bdcdca',8,.008),women:tiles('#e8e0d6','#cfc3b5',8,.008),single:tiles('#e0e5d9','#c1cbb8',8,.008),
};
const WC_SKIRT=hex('#77918a'),WC_CAP=hex('#eff2e6'),WC_GROUT=hex('#b1c5bd'),WC_FACE=hex('#dce6dc');
const HALL_FLOOR = { atrium: checker('#d9d0c0', '#cbc0ad', 16), dining: tiles('#e7dcc5', '#cdbfa6', 10, 0.02), cafe: planks('#8f6040', '#6e4a30', 20, 4), service: tiles('#dce5e5', '#b8cbcd', 16, 0.02) };
const WALL_CAP = hex('#f3f0e9'), WALL_EDGE = hex('#c9c2b6'), WALL_FACE = hex('#d9d2c5'), WALL_FACE_DK = hex('#b4ab9c'), SKIRT = hex('#8d8476');
const EXT_CAP = hex('#e7e1d6');
const GLASS = hex('#a9d5e8'), GLASS_HI = hex('#e9f6fb'), FRAME = hex('#7d8790');
const BOARD = hex('#2f5a46'), BOARD_FRAME = hex('#8b6a45'), CHALK = hex('#cfe0d4'), WHITEBOARD = hex('#f4f6f6');
const MAT = hex('#5b5650'), MAT_HI = hex('#6c675f');
const THRESHOLD = hex('#9a7550');
const RAIL = hex('#8a5a38'), RAIL_DK = hex('#5d3c26'), STEEL_L = hex('#b9c0c6'), STEEL_D = hex('#7c848b');
const UP_C = hex('#5aa86a'), DOWN_C = hex('#e08a3a');
const POSTERS = [hex('#d9534a'), hex('#3f7fb5'), hex('#e7b93c'), hex('#4f9a5c'), hex('#8e6cc8')];
const FACE = 5;
const M = 7;
const T_EXT = 0.3;

/** Q cells whose whole 3×3 neighbourhood is one region and one kind of floor (painted without the exact test). */
const uniformCache = new WeakMap<InteriorBuilding, Uint8Array>();
function uniform(b: InteriorBuilding): Uint8Array {
  let u = uniformCache.get(b);
  if (u) return u;
  const { kind, reg, W, H } = b.cells;
  u = new Uint8Array(W * H);
  const floorish = (k: number) => k === IC.CORR || k === IC.LOBBY || k === IC.ROOM || k === IC.HALL;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const c = j * W + i, k = kind[c], r = reg[c];
    if (!floorish(k)) continue;
    let same = true;
    for (let dj = -1; dj <= 1 && same; dj++) for (let di = -1; di <= 1 && same; di++) {
      const n = c + dj * W + di;
      same = kind[n] === k && reg[n] === r;
    }
    if (same) u[c] = 1;
  }
  uniformCache.set(b, u);
  return u;
}

/** Per-region painting info for one floor. */
interface RegionPaint {
  rg: InteriorRegion | null;
  floor: Floor;
  type: RoomType | 'hall';
  /** classroom / meeting boards on the front wall */
  board: 'black' | 'white' | null;
  front?: ReturnType<typeof roomFrame>;
}

function regionPaint(fl: InteriorFloor): Map<number, RegionPaint> {
  const b = fl.b, out = new Map<number, RegionPaint>();
  for (const rg of b.plan.regions) {
    const type = (fl.roomType(rg.id) ?? (rg.k === 'corr' ? 'corridor' : rg.k === 'lobby' ? 'lobby' : 'storage')) as RoomType;
    const board = type === 'classroom' || type === 'lecture' ? 'black' : type === 'meeting' || type === 'computer' ? 'white' : null;
    const name=b.roomById.get(rg.id)?.f[fl.f]?.[1]??'';
    const floor=type==='toilet'&&!b.id.startsWith('dorm_')?PUBLIC_WC_FLOOR[washroomKind(b.id,rg.id,name)]:ROOM_FLOOR[type]??ROOM_FLOOR.storage;
    out.set(rg.id, { rg, floor, type, board, front: board ? roomFrame(b, rg) : undefined });
  }
  for (const h of b.plan.halls) out.set(h.id, { rg: null, floor: HALL_FLOOR[fl.hallKind(h)] ?? HALL_FLOOR.atrium, type: 'hall', board: null });
  return out;
}

/** p (across) / q (from the front wall) of a world point in a room's frame. */
function frontPQ(F: ReturnType<typeof roomFrame>, x: number, y: number): [number, number] {
  const u = F.w.u(x, y), v = F.w.v(x, y), r = F.r;
  switch (F.front) {
    case 'v0': return [u - r[0], v - r[1]];
    case 'v1': return [r[2] - u, r[3] - v];
    case 'u0': return [r[3] - v, u - r[0]];
    default: return [v - r[1], r[2] - u];
  }
}

const K_WALL = 100, K_EXT = 101, K_THRESH = 102, K_ROOF = 103;
/** a lower part's roof seen from the floors above it (工业互联网大楼's 云制造实训中心: the blue ridged roof outside) */
const ROOF = hex('#4f78b8'), ROOF_SEAM = hex('#3f659f'), ROOF_HI = hex('#6b91cc'), ROOF_EDGE = hex('#86a8d8');

/**
 * Paint world-pixel rectangle [X0, X0 + Wpx) × [Y0, Y0 + Hpx) of a floor (low furniture included).
 * X0, Y0 are multiples of 4 (the 0.25 m grid).
 */
export function paintFloorChunk(fl: InteriorFloor, X0: number, Y0: number, Wpx: number, Hpx: number): HTMLCanvasElement {
  const b = fl.b, P = b.plan, f = fl.f;
  const { kind, reg, W: GW, H: GH } = b.cells;
  // a level's plan (same bbox and grid as its building's): whatever the ground floor covers and this floor does not is roof
  const below = b.base?.cells.kind ?? null;
  const uni = uniform(b);
  const paint = regionPaint(fl);
  const BW = Wpx + 2 * M, BH = Hpx + 2 * M;
  const rb = new Int32Array(BW * BH), kb = new Uint8Array(BW * BH), db = new Uint8Array(BW * BH);
  const gx0 = X0 - M, gy0 = Y0 - M;
  const qx0 = Math.round(P.x0 * S), qy0 = Math.round(P.y0 * S);
  // 1. region + kind of every pixel (exact where the 0.25 m grid is not uniform)
  for (let by = 0; by < BH; by++) {
    const gy = gy0 + by, y = (gy + 0.5) / S;
    const j = Math.floor((gy - qy0) / 4);
    let spans: number[] | null = null;
    for (let bx = 0; bx < BW; bx++) {
      const gx = gx0 + bx, i = Math.floor((gx - qx0) / 4), o = by * BW + bx;
      if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const c = j * GW + i;
      if (uni[c]) { rb[o] = reg[c]; kb[o] = kind[c]; continue; }
      const roof = below !== null && below[c] !== IC.OUT;
      if (kind[c] === IC.OUT && (i === 0 || j === 0 || i === GW - 1 || j === GH - 1 || (kind[c - 1] === IC.OUT && kind[c + 1] === IC.OUT && kind[c - GW] === IC.OUT && kind[c + GW] === IC.OUT))) {
        if (roof) kb[o] = K_ROOF;
        continue;
      }
      const x = (gx + 0.5) / S;
      if (!spans) spans = b.spans(y);
      let ins = false;
      for (let s = 0; s + 1 < spans.length; s += 2) if (x >= spans[s] && x <= spans[s + 1]) { ins = true; break; }
      if (!ins) {
        if (roof) kb[o] = K_ROOF;
        continue;
      }
      const r = b.regionAt(x, y);
      rb[o] = r;
      let k = b.baseKind(r, x, y);
      const exteriorAccess = f === 0 || P.stairs.some(s => s.exterior);
      if (b.edgeDist(x, y) < T_EXT) k = exteriorAccess && b.exitAt(x, y) ? IC.EXIT : K_EXT;
      else if (b.exitAt(x, y)) k = exteriorAccess ? IC.EXIT : K_EXT;
      kb[o] = k;
      if (b.opened(x, y)) db[o] = 1;
    }
  }
  // 2. walls where two regions meet (2 px either side), thresholds where a doorway cuts them
  for (let by = 2; by < BH - 2; by++) for (let bx = 2; bx < BW - 2; bx++) {
    const o = by * BW + bx, r = rb[o], k = kb[o];
    if (!r || k === K_EXT || k === IC.EXIT) continue;
    const gx = gx0 + bx, gy = gy0 + by;
    const c = Math.floor((gy - qy0) / 4) * GW + Math.floor((gx - qx0) / 4);
    if (c >= 0 && c < uni.length && uni[c]) continue;
    for (const n of [o - 2, o + 2, o - 2 * BW, o + 2 * BW, o - 1, o + 1, o - BW, o + BW]) {
      const rn = rb[n];
      if (rn && rn !== r && b.wallBetween(r, rn)) {
        kb[o] = db[o] ? K_THRESH : K_WALL;
        break;
      }
    }
  }
  // 3. colours
  const img = new ImageData(Wpx, Hpx);
  const buf = new Uint32Array(img.data.buffer);
  const solidK = (k: number) => k === K_WALL || k === K_EXT;
  for (let py = 0; py < Hpx; py++) for (let px = 0; px < Wpx; px++) {
    const bx = px + M, by = py + M, o = by * BW + bx;
    const r = rb[o];
    let k = kb[o];
    if (!r && k === 0) continue;
    const gx = X0 + px, gy = Y0 + py;
    const x = (gx + 0.5) / S, y = (gy + 0.5) / S;
    let col: RGB;
    if (k === K_ROOF) {
      // standing seams north–south, the parapet along the lower part's own edge
      col = b.base!.edgeDist(x, y) < T_EXT ? ROOF_EDGE : md(gx, 12) === 0 ? ROOF_SEAM : md(gx, 12) === 1 ? ROOF_HI : ROOF;
      buf[py * Wpx + px] = pack(col[0], col[1], col[2]);
      continue;
    }
    if (k === K_WALL || k === K_EXT) {
      // the cap; a darker edge where it meets the floor; windows along the outer wall
      const edge = !solidK(kb[o - 1]) || !solidK(kb[o + 1]) || !solidK(kb[o - BW]) || !solidK(kb[o + BW]);
      col = k === K_EXT ? EXT_CAP : WALL_CAP;
      if (k === K_EXT) {
        const [e, t] = b.edgeAt(x, y);
        const w = md(t + e * 1.7, 3.2);
        if (e >= 0 && w > 0.45 && w < 2.75) col = md(gx + gy, 7) === 0 ? GLASS_HI : edge ? FRAME : GLASS;
        else if (edge) col = WALL_EDGE;
      } else if (edge) col = WALL_EDGE;
      buf[py * Wpx + px] = pack(col[0], col[1], col[2]);
      continue;
    }
    if (k === IC.EXIT) {
      col = md(gx + gy, 3) === 0 ? MAT_HI : MAT;
      buf[py * Wpx + px] = pack(col[0], col[1], col[2]);
      continue;
    }
    // floor kinds: material from the region, in its own axes
    const rp = paint.get(r);
    if (k === IC.UP || k === IC.DOWN || k === IC.LANDING || k === IC.SOLID || k === IC.LIFT) col = stairPixel(fl, r, k, x, y, gx, gy);
    else {
      let pu = gx, pv = gy;
      if (rp?.rg) {
        const w = b.wings[rp.rg.w];
        pu = Math.round(w.u(x, y) * S);
        pv = Math.round(w.v(x, y) * S);
      }
      col = (rp?.floor ?? ROOM_FLOOR.storage)(pu, pv);
      if (k === K_THRESH) col = THRESHOLD;
    }
    // the face of a wall standing just north of here, its skirting, a board or poster on it
    let face = 0;
    for (let d = 1; d <= FACE; d++) if (solidK(kb[o - d * BW])) { face = d; break; }
    if (face && k !== K_THRESH) {
      col = face === FACE ? SKIRT : face === 1 ? WALL_FACE : WALL_FACE_DK;
      if(rp?.type==='toilet'&&!b.id.startsWith('dorm_'))col=face===FACE?WC_SKIRT:face===1?WC_CAP:md(gx,8)===0?WC_GROUT:WC_FACE;
      if (face > 1 && face < FACE) {
        if (rp?.board && rp.front) {
          const [p, q] = frontPQ(rp.front, x, y);
          if (q < 0.8 && p > rp.front.W * 0.18 && p < rp.front.W * 0.82) col = rp.board === 'black' ? (face === 2 ? BOARD_FRAME : hash2(gx, gy, 9) < 0.06 ? CHALK : BOARD) : face === 2 ? STEEL_L : WHITEBOARD;
        } else if (rp?.type === 'corridor' || rp?.type === 'lobby') {
          const cell = Math.floor(gx / 26);
          if (hash2(cell, Math.floor(gy / 40), 31) < 0.3 && md(gx, 26) > 5 && md(gx, 26) < 18) col = POSTERS[Math.floor(hash2(cell, 3, 7) * POSTERS.length)];
        }
      }
    } else {
      // contact shadow along walls to the west / east and below a face
      if (solidK(kb[o - 1]) || solidK(kb[o + 1])) col = tone(col, 0.9);
      if (solidK(kb[o - (FACE + 1) * BW])) col = tone(col, 0.86);
    }
    buf[py * Wpx + px] = pack(col[0], col[1], col[2]);
  }
  const cv = document.createElement('canvas');
  cv.width = Wpx;
  cv.height = Hpx;
  const ctx = cv.getContext('2d')!;
  ctx.putImageData(img, 0, 0);
  // low furniture painted in, back to front
  const lo = fl.items.filter((it) => !it.tall).sort((a, c) => a.y - c.y);
  for (const it of lo) {
    const sp = itemSprite(it);
    const X = Math.round(it.x * S) - X0 - sp.ax, Y = Math.round((it.y + it.d / 2) * S) - Y0 - sp.ay;
    if (X > Wpx || Y > Hpx || X + sp.cv.width < 0 || Y + sp.cv.height < 0) continue;
    ctx.drawImage(sp.cv, X, Y);
  }
  return cv;
}

const LAND = ROOM_FLOOR.corridor;

/** A pixel of a stair core: the landing (arrows at the foot of each flight), treads, handrails, the lift. */
function stairPixel(fl: InteriorFloor, id: number, k: number, x: number, y: number, gx: number, gy: number): RGB {
  const b = fl.b, st = b.stairById.get(id)!;
  // flights lead on only where the next floor has this core too (the ground floor has no down, the top no up)
  const goesUp = fl.leads(id, true), goesDown = fl.leads(id, false);
  const w = b.wings[st.w], u = w.u(x, y), v = w.v(x, y), [du, dv] = st.d;
  // along: metres from the landing edge of the flights; across: metres from the up flight's outer side
  const lane0 = st.up;
  const along = du > 0 ? u - lane0[0] : du < 0 ? lane0[2] - u : dv > 0 ? v - lane0[1] : lane0[3] - v;
  const lat = (r: number[]) => (du ? (v - r[1]) / (r[3] - r[1]) : (u - r[0]) / (r[2] - r[0]));
  const pu = Math.round(w.u(x, y) * S), pv = Math.round(w.v(x, y) * S);
  if (k === IC.LANDING) {
    let col = LAND(pu, pv);
    // a painted arrow at the foot of each flight that leads somewhere: ↑ green up, ↓ orange down
    for (const [r, c, ok] of [[st.up, UP_C, goesUp], [st.down, DOWN_C, goesDown]] as const) {
      if (!ok) continue;
      const lt = lat(r as unknown as number[]);
      if (lt < 0.2 || lt > 0.8) continue;
      const a = -along;                                 // metres before the flight
      const off = Math.abs(lt - 0.5) * (du ? r[3] - r[1] : r[2] - r[0]);
      if (a > 0.25 && a < 1.25 && Math.abs(a - 0.45 - off) < 0.09) col = c;
    }
    return col;
  }
  if (k === IC.LIFT) {
    // the car's roof and, on the landing side, its doors
    const r = st.lift!.r;
    if (st.lift!.facing) {
      const [nx, ny] = st.lift!.facing!;
      const back = nx > 0 ? r[2] - u : nx < 0 ? u - r[0] : ny > 0 ? r[3] - v : v - r[1];
      const cars = Math.max(1, st.lift!.cars ?? 1);
      const pos = (nx ? (v - r[1]) / (r[3] - r[1]) : (u - r[0]) / (r[2] - r[0])) * cars;
      const across = pos - Math.floor(pos);
      const span = (nx ? r[3] - r[1] : r[2] - r[0]) / cars;
      // A masonry divider and broad metal doors keep stacked cars readable at normal game zoom.
      if (cars > 1 && Math.min(across, 1 - across) * span < 0.14) return WALL_CAP;
      if (back < 0.38) return Math.abs(across - 0.5) < 0.025 ? STEEL_D : STEEL_L;
      if (back < 0.46) return STEEL_D;
      if (cars > 1) {
        const depth = nx ? r[2] - r[0] : r[3] - r[1];
        const along = back / depth;
        if (Math.min(Math.abs(along - across), Math.abs(1 - along - across)) < 0.025) return hex('#a5b2bd');
        return md(pu + pv, 13) === 0 ? hex('#8c99a5') : hex('#74818d');
      }
      return md(pu + pv, 9) === 0 ? hex('#6c737a') : hex('#5e656c');
    }
    const lt = lat(r), back = du > 0 ? u - r[0] : du < 0 ? r[2] - u : dv > 0 ? v - r[1] : r[3] - v;
    if (back < 0.12) return Math.abs(lt - 0.5) < 0.015 ? STEEL_D : STEEL_L;
    if (back < 0.2) return STEEL_D;
    return md(pu + pv, 9) === 0 ? hex('#6c737a') : hex('#5e656c');
  }
  // a flight is drawn only on the floors it leads from: below the lowest floor's down flight is a store, past the
  // highest floor's up flight a balustrade (both painted as solid further down)
  const lane = k === IC.UP && goesUp ? st.up : k === IC.DOWN && goesDown ? st.down : null;
  if (lane) {
    const lt = lat(lane);
    if (lt < 0.07 || lt > 0.93) return lt < 0.035 || lt > 0.965 ? RAIL_DK : RAIL;    // handrails
    const t = along, n = Math.floor(t / 0.28), in_ = t - n * 0.28;
    const len = du ? lane[2] - lane[0] : lane[3] - lane[1];
    const g = Math.max(0, Math.min(1, t / len));
    const base = k === IC.UP ? mix(hex('#c9c2b4'), hex('#eee8dc'), g) : mix(hex('#c9c2b4'), hex('#8f887c'), g);
    return in_ < 0.06 ? tone(base, 1.12) : in_ > 0.22 ? tone(base, 0.8) : base;
  }
  // solid: the wall between the flights, the closed-off flight (storage under the stairs below, a balustrade at the top)
  const inLane = (r: number[]) => (du ? v >= r[1] && v <= r[3] : u >= r[0] && u <= r[2]) && along >= 0;
  if (!goesDown && inLane(st.down as unknown as number[])) {
    const lt = lat(st.down);
    if (along < 0.15) return lt > 0.3 && lt < 0.7 ? hex('#8b6a45') : hex('#9a8f80');     // the cupboard door
    return md(pu, 6) === 0 || md(pv, 6) === 0 ? hex('#a59d8f') : hex('#b9b1a3');
  }
  if (!goesUp && inLane(st.up as unknown as number[])) {
    if (along < 0.12) return md(Math.round((du ? v : u) * S), 4) === 0 ? RAIL_DK : RAIL;   // balustrade
    return LAND(pu, pv);
  }
  const between = (du ? v > Math.min(st.up[3], st.down[3]) - 1e-3 && v < Math.max(st.up[1], st.down[1]) + 1e-3 : u > Math.min(st.up[2], st.down[2]) - 1e-3 && u < Math.max(st.up[0], st.down[0]) + 1e-3) && along >= 0;
  if (between) return md(gx + gy, 2) ? RAIL : RAIL_DK;
  return md(gx, 5) === 0 ? WALL_EDGE : WALL_CAP;
}

// ------------------------------------------------------------------------------------------------ furniture

export interface ItemSprite {
  cv: HTMLCanvasElement;
  /** canvas px that sits on the footprint's south-edge centre */
  ax: number;
  ay: number;
}

const cache = new Map<string, ItemSprite>();

/** The sprite of an item (cached by kind and variant). */
const variant = (v: number) => ((Math.floor(v) % 4) + 4) % 4;

export function itemSprite(it: Pick<Item, 't' | 'v'>): ItemSprite {
  const key = `${it.t}_${variant(it.v)}`;
  let sp = cache.get(key);
  if (!sp) {
    sp = publicWashroomArt({t:it.t,v:variant(it.v)}) ?? (PAINTERS[it.t] ?? plainBox)(it.t, variant(it.v));
    cache.set(key, sp);
  }
  return sp;
}

const WOOD = hex('#d2a86f'), WOOD_DK = hex('#a77c48'), WOOD_RED = hex('#8b5a3a'), WOOD_RED_DK = hex('#6a4029');
const STEEL = hex('#c3c8cc'), STEEL_DK = hex('#8f969c'), STEEL_LO = hex('#6f767c');
const CHAIRS = [hex('#3f7fb5'), hex('#d9534a'), hex('#4f9a5c'), hex('#e7b93c')];
const BOOKS = [hex('#c8392f'), hex('#2f6fb5'), hex('#3d8f4a'), hex('#e7b93c'), hex('#8e6cc8'), hex('#e9894a'), hex('#f4f0e6'), hex('#2f3238')];
const INK = hex('#2b1d1a');

/** A Pix for a footprint w × d m of height h m, with `extra` px of room below the base (chairs …) and `above` px over
 * the top face (monitors, bottles … standing on it). */
function canvasFor(t: string, h: number, extra = 0, side = 0, above = 0) {
  const [w, d] = ITEM_SIZE[t];
  const W = Math.round(w * S), D = Math.round(d * S), H = zpx(h);
  const p = new Pix(W + 2 + side * 2, above + D + H + 2 + extra);
  const top = 1 + above;
  return { p, W, D, H, x0: 1 + side, top, front: top + D, base: top + D + H, ax: (W + 2 + side * 2) / 2, ay: top + D + H };
}
const done = (c: ReturnType<typeof canvasFor>, outline = true): ItemSprite => {
  if (outline) c.p.outline();
  return { cv: c.p.canvas(), ax: c.ax, ay: c.ay };
};

function plainBox(t: string): ItemSprite {
  const c = canvasFor(t, 0.8);
  c.p.rect(c.x0, c.top, c.W, c.D, WOOD);
  c.p.rect(c.x0, c.front, c.W, c.H, WOOD_DK);
  return done(c);
}

/** A chair seen from behind / in front: seat + backrest, w 6 px. */
function chair(p: Pix, x: number, y: number, col: RGB, back: 'n' | 's') {
  p.rect(x, y, 6, 3, col);
  p.rect(x, y, 6, 1, col, 1.15);
  if (back === 's') { p.rect(x, y + 3, 6, 3, col, 0.8); p.rect(x, y + 3, 6, 1, col, 1.05); }
  else { p.rect(x, y - 3, 6, 3, col, 0.85); p.rect(x, y - 3, 6, 1, col, 1.1); }
  p.set(x, y + 3 + (back === 's' ? 3 : 0), STEEL_LO); p.set(x + 5, y + 3 + (back === 's' ? 3 : 0), STEEL_LO);
}

/** Office chair profile: backrest west, cushion east, five-spoke base below. */
function eastChair(p: Pix, x: number, feet: number) {
  x=Math.round(x);feet=Math.round(feet);
  const frame=hex('#343a3d'),cloth=hex('#5b6870'),light=hex('#829299');
  p.rect(x-3,feet-7,6,3,cloth);p.rect(x-3,feet-7,5,1,light);
  p.rect(x-4,feet-12,2,8,frame);p.rect(x-4,feet-11,2,5,cloth);p.set(x-4,feet-11,light);
  p.rect(x,feet-4,1,4,STEEL_LO);p.line(x-3,feet,x+3,feet,frame);
  p.set(x-3,feet+1,frame);p.set(x+3,feet+1,frame);p.set(x,feet+2,frame);
  p.rect(x-2,feet-9,5,1,frame);
}

/** East-facing workstation: chair to the west, screen to the east, upper-left lighting. */
function eastDesk(t: string, v: number): ItemSprite {
  const c=canvasFor(t,.75,5,13,5),{p,x0,top,front,W,D,H}=c;
  const computer=t==='pc_e',wood=computer?hex('#d6d6c7'):hex('#b88c61'),edge=computer?hex('#888e87'):hex('#785638');
  // Recessed legs and drawer unit leave visible knee space on the chair side.
  p.rect(x0+1,front,2,H,edge);p.rect(x0+W-3,front,2,H,edge);
  p.rect(x0+W-5,front+1,4,H-2,tone(edge,.88));
  for(let y=front+2;y<front+H-2;y+=3){p.rect(x0+W-5,y,4,1,tone(edge,.7));p.rect(x0+W-4,y+1,2,1,STEEL);}
  p.rect(x0,top,W,D,wood);p.rect(x0,top,W,1,tone(wood,1.2));p.rect(x0,top,1,D,tone(wood,1.13));
  p.rect(x0,front,W,2,edge);p.rect(x0+1,front,W-2,1,tone(wood,1.05));
  if(!computer)for(let y=top+5;y<front-2;y+=6)p.rect(x0+2,y,W-4,1,tone(wood,.96));
  // Screen faces west toward the person; keyboard and mouse remain on the near side.
  const sy=top+Math.floor(D/2)-5;
  p.rect(x0+W-4,sy-3,3,9,hex('#303c43'));p.rect(x0+W-5,sy-2,2,7,hex('#85afbd'));
  p.rect(x0+W-5,sy-2,1,2,hex('#bedbe0'));p.rect(x0+W-4,sy+6,2,2,STEEL_LO);p.rect(x0+W-6,sy+8,5,1,STEEL_DK);
  p.rect(x0+1,sy+1,3,6,hex('#525c60'));for(let y=sy+2;y<sy+6;y+=2)p.rect(x0+2,y,1,1,STEEL);
  p.rect(x0+1,top+D-4,2,2,hex('#5b686c'));
  if(!computer){
    p.rect(x0+2,top+2,4,4,hex('#eee6d3'));p.rect(x0+3,top+3,2,1,hex('#aaa99c'));
    p.rect(x0+W-4,top+D-5,2,3,[hex('#637f75'),hex('#a9684c'),hex('#7987a0'),hex('#81734d')][v%4]);p.set(x0+W-4,top+D-5,hex('#e0dac5'));
  }
  eastChair(p,x0-7,c.base-D/2+1);
  return done(c);
}

function diningSofa(t: string, v: number, north: boolean): ItemSprite {
  const c = canvasFor(t, .55, 0, 0, 5), { p, x0, top, front, W, D, H } = c;
  const col = [hex('#577e94'), hex('#799080'), hex('#b48160'), hex('#667b9b')][v % 4];
  p.rect(x0, top, W, D, col); p.rect(x0, front, W, H, tone(col, .65));
  p.rect(x0+2, top+2, W-4, D-4, tone(col, 1.15));
  for (let x=12; x<W-5; x+=13) p.rect(x0+x, top+2, 1, D-4, tone(col,.85));
  const back = north ? front-3 : top-5;
  p.rect(x0, back, W, 7, tone(col,.75)); p.rect(x0, back, W, 2, tone(col,1.15));
  p.rect(x0, top, 3, D+H, tone(col,.8)); p.rect(x0+W-3, top, 3, D+H, tone(col,.8));
  return done(c);
}

function servingWindow(t: string, v: number, east: boolean): ItemSprite {
  const c = canvasFor(t, 1.25, 0, 0, 12), { p, x0, top, front, W, D, H } = c;
  const cream=hex('#e4d7bd'), frame=hex('#906946'), glass=hex('#b4d8df');
  p.rect(x0,top,W,D,cream); p.rect(x0,front,W,H,hex('#bda98a'));
  if (east) {
    p.rect(x0,top,5,D,frame); p.rect(x0+5,top+4,W-6,D-8,glass);
    for(let y=8;y<D-7;y+=15) { p.rect(x0+7,top+y,W-9,9,STEEL); p.rect(x0+8,top+y+2,W-11,5,BOOKS[(v+y)%BOOKS.length]); }
    p.rect(x0,top,W,4,frame);p.rect(x0,front-4,W,4,frame);
    p.rect(x0+W-3,top+4,3,D-8,STEEL);
    p.rect(x0,top-7,6,D+7,frame);
  } else {
    p.rect(x0,top-10,W,9,frame);p.rect(x0+4,top-7,W-8,4,hex('#f2e0a4'));
    p.rect(x0,top-1,4,D+1,frame);p.rect(x0+W-4,top-1,4,D+1,frame);
    p.rect(x0+4,top+1,W-8,D-3,glass);
    for(let x=8,k=v;x<W-10;x+=12,k++){p.rect(x0+x,top+5,10,8,STEEL);p.rect(x0+x+1,top+6,8,5,BOOKS[k%BOOKS.length]);}
    p.rect(x0,front-3,W,3,STEEL);p.rect(x0+2,front+3,W-4,2,frame);
  }
  return done(c);
}

const PAINTERS: Record<string, (t: string, v: number) => ItemSprite> = {
  office_desk_e: eastDesk,
  pc_e: eastDesk,
  office_long_table_e: (t,v) => PAINTERS.office_long_table(t,v),
  stool_e: (t,v) => PAINTERS.stool(t,v),
  serving_s: (t, v) => servingWindow(t, v, false),
  serving_e: (t, v) => servingWindow(t, v, true),
  dining_sofa_s: (t, v) => diningSofa(t, v, false),
  dining_sofa_n: (t, v) => diningSofa(t, v, true),
  dining_table: (t, v) => PAINTERS.coffee_table(t, v),
  /** classroom double desk, two chairs behind it facing the board */
  desk2: (t, v) => {
    const c = canvasFor(t, 0.75, 8);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD); p.rect(x0, top, W, 1, WOOD, 1.1);
    p.rect(x0, front, W, H, WOOD_DK); p.rect(x0 + 1, front + 1, W - 2, 2, WOOD_DK, 0.8);           // drawer slot
    p.rect(x0, front + H - 1, 1, 1, STEEL_LO); p.rect(x0 + W - 1, front + H - 1, 1, 1, STEEL_LO);
    // books / a pencil case on top now and then
    if (v % 2) { p.rect(x0 + 3, top + 2, 4, 3, BOOKS[v]); p.rect(x0 + 3, top + 2, 4, 1, BOOKS[v], 1.2); }
    const col = CHAIRS[v % CHAIRS.length];
    chair(p, x0 + Math.round(W * 0.25) - 3, c.base + 1, col, 's');
    chair(p, x0 + Math.round(W * 0.75) - 3, c.base + 1, col, 's');
    return done(c);
  },
  lectern: (t) => {
    const c = canvasFor(t, 1.05);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD_RED); p.rect(x0, top, W, 1, WOOD_RED, 1.2);
    p.rect(x0, front, W, H, WOOD_RED_DK);
    p.rect(x0 + W / 2 - 3, front + 3, 6, 4, hex('#e3c35a'));                                       // school badge
    p.rect(x0 + 2, top + 2, 6, 3, hex('#2f3238')); p.rect(x0 + 3, top + 2, 4, 2, hex('#5aa7d8'));  // a laptop
    return done(c);
  },
  seats: (t, v) => {
    // a row of fold-down auditorium seats
    const c = canvasFor(t, 0.55, 4);
    const { p, x0, top, W, D } = c;
    const col = v % 2 ? hex('#b23a33') : hex('#2f5f9c');
    for (let x = 0; x + 6 <= W; x += 7) {
      p.rect(x0 + x, top + 1, 6, D - 1, col, 0.85);              // back
      p.rect(x0 + x, top + 1, 6, 1, col, 1.15);
      p.rect(x0 + x, top + D, 6, c.H, col);                      // seat
      p.set(x0 + x, top + D + c.H, STEEL_LO); p.set(x0 + x + 5, top + D + c.H, STEEL_LO);
    }
    p.rect(x0, c.base, W, 2, WOOD_DK);                             // the writing ledge of the row in front
    return done(c);
  },
  pc: (t, v) => {
    const c = canvasFor(t, 0.75, 7, 0, 6);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#e9e6df')); p.rect(x0, front, W, H, hex('#c9c5bc'));
    // monitor standing at the back, keyboard in front
    p.rect(x0 + W / 2 - 5, top - 6, 10, 7, hex('#2b2f35')); p.rect(x0 + W / 2 - 4, top - 5, 8, 4, v % 3 ? hex('#5aa7d8') : hex('#7fc79a'));
    p.rect(x0 + W / 2 - 1, top + 1, 2, 2, hex('#2b2f35'));
    p.rect(x0 + W / 2 - 4, top + D - 4, 8, 2, hex('#55595f'));
    p.rect(x0 + W - 5, top + D - 4, 2, 2, hex('#55595f'));
    chair(p, x0 + W / 2 - 3, c.base + 1, hex('#3a3f48'), 's');
    return done(c);
  },
  workbench: (t, v) => {
    const c = canvasFor(t, 0.9, 7, 0, 4);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#5f9a74')); p.rect(x0, top, W, 1, hex('#77b28c'));                 // green ESD mat
    p.rect(x0, front, W, H, STEEL_DK); p.rect(x0, front, W, 1, STEEL);
    // an oscilloscope, a power supply, a soldering station
    p.rect(x0 + 3, top - 4, 9, 6, hex('#d9dcdc')); p.rect(x0 + 4, top - 3, 5, 3, hex('#3a7a5a')); p.set(x0 + 10, top - 2, hex('#e0473a'));
    p.rect(x0 + W - 12, top - 2, 7, 4, hex('#3c4652')); p.set(x0 + W - 10, top - 1, hex('#f2c14e'));
    p.rect(x0 + W / 2, top + 3, 4, 2, hex('#c8392f'));
    if (v % 2) p.line(x0 + W / 2 + 4, top + 4, x0 + W / 2 + 9, top + 2, hex('#2f3238'));
    chair(p, x0 + W / 2 - 3, c.base + 1, hex('#2f3238'), 's');
    return done(c);
  },
  lathe: (t, v) => {
    const c = canvasFor(t, 1.3);
    const { p, x0, top, front, W, D, H } = c;
    const body = v % 2 ? hex('#6f8f86') : hex('#7a8ea3');
    p.rect(x0, top + 3, W, D - 3, tone(body, 1.1)); p.rect(x0, front, W, H, body);
    p.rect(x0 + 2, top, 8, 5, tone(body, 0.9));                                                   // headstock
    p.rect(x0 + 10, top + 4, W - 14, 3, STEEL);                                                    // bed / spindle
    p.rect(x0 + W / 2, top + 2, 4, 4, STEEL_DK);                                                   // tool post
    p.rect(x0 + 3, front + 3, 5, 4, hex('#f2c14e')); p.set(x0 + 5, front + 4, INK);                // warning plate
    p.rect(x0, front + H - 2, W, 2, tone(body, 0.7));
    p.rect(x0 + W - 6, front + 2, 2, 2, hex('#e0473a'));                                           // the red stop button
    return done(c);
  },
  office_desk: (t, v) => {
    const c = canvasFor(t, 0.75, 7, 0, 4);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD_RED); p.rect(x0, top, W, 1, WOOD_RED, 1.2);
    p.rect(x0, front, W, H, WOOD_RED_DK); p.rect(x0 + W - 7, front + 1, 6, H - 1, WOOD_RED_DK, 0.85);
    p.rect(x0 + 3, top - 4, 8, 6, hex('#2b2f35')); p.rect(x0 + 4, top - 3, 6, 3, hex('#9fcbe6'));    // monitor
    p.rect(x0 + 13, top + 2, 5, 4, hex('#f4f0e6')); p.rect(x0 + 14, top + 3, 3, 1, hex('#b7b0a2'));   // papers
    if (v % 2) p.rect(x0 + W - 6, top + 2, 3, 3, hex('#d9534a'));                                     // a mug
    chair(p, x0 + W / 2 - 3, c.base + 1, hex('#2f3238'), 's');
    return done(c);
  },
  /** A north-south side table; the first segment carries the office copier. */
  office_long_table: (t, v) => {
    const c = canvasFor(t, 0.75, 0, 0, v === 0 ? 9 : 0);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD); p.rect(x0, top, W, 1, tone(WOOD, 1.15));
    p.rect(x0, front, W, H, WOOD_DK);
    for (let y = 2; y < D; y += 9) {
      p.rect(x0 + 1, top + y, 2, 7, WOOD_DK);
      p.rect(x0 + 2, top + y + 3, 2, 1, STEEL_LO);
    }
    if (v === 0) {
      const cx = x0 + Math.round(W / 2) - 5, cy = top + Math.round(D / 2) - 6;
      p.rect(cx, cy - 6, 10, 12, STEEL_DK); p.rect(cx + 1, cy - 7, 8, 5, STEEL);
      p.rect(cx + 2, cy - 9, 6, 3, hex('#f5f4ec'));
      p.rect(cx + 2, cy - 1, 6, 3, hex('#555b62')); p.set(cx + 7, cy - 5, hex('#74b8bd'));
      p.rect(cx + 2, cy + 4, 6, 1, STEEL_LO);
    } else {
      for (let y = 4; y < D - 5; y += 12) {
        p.rect(x0 + 4, top + y, W - 8, 5, hex('#f1eee5'));
        p.rect(x0 + 5, top + y + 1, W - 10, 1, hex('#b9b4a7'));
      }
    }
    return done(c);
  },
  stool: (t, v) => {
    const c = canvasFor(t, 0.45);
    const { p, x0, top, front, W, D, H } = c;
    const col = v % 2 ? hex('#8c6c48') : hex('#a58254');
    p.rect(x0, top, W, D, col); p.rect(x0, top, W, 1, tone(col, 1.15));
    p.rect(x0, front, W, 2, tone(col, 0.75));
    p.rect(x0 + 1, front + 2, 1, H - 2, STEEL_LO); p.rect(x0 + W - 2, front + 2, 1, H - 2, STEEL_LO);
    return done(c);
  },
  cabinet: (t, v) => {
    const c = canvasFor(t, 1.8);
    const { p, x0, top, front, W, D, H } = c;
    const body = v % 2 ? hex('#cfd3d0') : hex('#b9c1c8');
    p.rect(x0, top, W, D, tone(body, 1.06)); p.rect(x0, front, W, H, body);
    for (let y = front + 3; y < front + H - 1; y += 4) { p.rect(x0 + 1, y, W - 2, 1, tone(body, 0.8)); p.rect(x0 + W / 2 - 1, y - 2, 2, 1, STEEL_LO); }
    return done(c);
  },
  rack: (t, v) => {
    const c = canvasFor(t, 1.8);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL);
    for (let y = front; y < front + H; y += 5) {
      p.rect(x0, y, W, 1, STEEL_DK);
      for (let x = x0 + 1; x < x0 + W - 4; x += 6) if (hash2(x, y, v) < 0.75) p.rect(x, y + 1, 5, 4, hash2(x, y, v + 1) < 0.5 ? hex('#c9a46c') : hex('#b0905e'));
    }
    p.rect(x0, front, 1, H, STEEL_LO); p.rect(x0 + W - 1, front, 1, H, STEEL_LO);
    return done(c);
  },
  lockers: (t, v) => PAINTERS.cabinet(t, v + 1),
  shelf: (t, v) => {
    const c = canvasFor(t, 2.0);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD); p.rect(x0, front, W, H, WOOD_DK);
    for (let y = front + 1; y < front + H - 2; y += 5) {
      let x = x0 + 1;
      while (x < x0 + W - 1) {
        const bw = 1 + Math.floor(hash2(x, y, v) * 2), bh = 3 + Math.floor(hash2(x, y, v + 3) * 2);
        const col = BOOKS[Math.floor(hash2(x, y, v + 7) * BOOKS.length)];
        p.rect(x, y + (4 - bh), bw, bh, col);
        x += bw + (hash2(x, y, 9) < 0.1 ? 2 : 0);
      }
      p.rect(x0, y + 4, W, 1, WOOD_RED_DK);
    }
    return done(c);
  },
  table4: (t, v) => {
    const c = canvasFor(t, 0.75, 7, 0);
    const { p, x0, top, front, W, D, H } = c;
    const col = CHAIRS[v % CHAIRS.length];
    chair(p, x0 + Math.round(W * 0.25) - 3, top + 1, col, 'n');
    chair(p, x0 + Math.round(W * 0.75) - 3, top + 1, col, 'n');
    p.rect(x0, top + 2, W, D - 2, hex('#e8dcc4')); p.rect(x0, top + 2, W, 1, hex('#f6efe0'));
    p.rect(x0, front, W, H, hex('#bda985'));
    if (v % 3 === 0) { p.rect(x0 + 4, top + 4, 4, 3, hex('#f4f0e6')); p.rect(x0 + W - 9, top + 4, 4, 3, hex('#f4f0e6')); }   // trays / books
    chair(p, x0 + Math.round(W * 0.25) - 3, c.base + 1, col, 's');
    chair(p, x0 + Math.round(W * 0.75) - 3, c.base + 1, col, 's');
    return done(c);
  },
  round: (t, v) => {
    const c = canvasFor(t, 0.75, 5);
    const { p, x0, top, W, D } = c;
    const r = W / 2;
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (((x - r + 0.5) / r) ** 2 + ((y - D / 2 + 0.5) / (D / 2)) ** 2 <= 1) p.set(x0 + x, top + y, hex('#f1ece2'));
    p.rect(x0 + r - 1, c.front, 2, c.H, STEEL_LO);
    p.rect(x0 + r - 2, top + 3, 3, 3, hex('#f4f0e6')); p.set(x0 + r - 1, top + 3, hex('#6e4a30'));   // a coffee cup
    chair(p, x0 - 1, c.base + 1, v % 2 ? hex('#4f9a5c') : hex('#e9894a'), 's');
    return done(c);
  },
  meeting: (t) => {
    const c = canvasFor(t, 0.75, 7);
    const { p, x0, top, front, W, D, H } = c;
    for (let x = 4; x + 6 < W; x += 9) chair(p, x0 + x, top + 1, hex('#2f3238'), 'n');
    p.rect(x0, top + 2, W, D - 2, WOOD_RED); p.rect(x0, top + 2, W, 1, WOOD_RED, 1.2);
    for (let x = 6; x + 4 < W; x += 9) p.rect(x0 + x, top + 6, 4, 3, hex('#f4f0e6'));               // name cards / papers
    p.rect(x0 + W / 2 - 3, top + D / 2, 6, 3, hex('#4f9a5c'));                                       // a flower bowl
    p.rect(x0, front, W, H, WOOD_RED_DK);
    for (let x = 4; x + 6 < W; x += 9) chair(p, x0 + x, c.base + 1, hex('#2f3238'), 's');
    return done(c);
  },
  sofa: (t, v) => {
    const c = canvasFor(t, 0.8);
    const { p, x0, top, front, W, D, H } = c;
    const col = v % 2 ? hex('#b0574a') : hex('#4f6e8a');
    p.rect(x0, top, W, D, tone(col, 0.85)); p.rect(x0 + 2, top + 4, W - 4, D - 4, col);
    p.rect(x0 + W / 2, top + 4, 1, D - 4, tone(col, 0.8));
    p.rect(x0, front, W, H, tone(col, 0.75));
    return done(c);
  },
  stove: (t, v) => {
    const c = canvasFor(t, 0.9, 0, 0, 3);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL); p.rect(x0, front, W, H, STEEL_DK);
    for (let k = 0; k < 2; k++) {
      const bx = x0 + 3 + k * (W / 2);
      p.rect(bx, top + 3, 8, 6, hex('#3a3c40'));
      p.set(bx + 3, top + 5, hex('#f06a3a')); p.set(bx + 4, top + 6, hex('#ffb84a'));
    }
    if (v % 2) { p.rect(x0 + 4, top - 3, 7, 5, hex('#3a3c40')); p.rect(x0 + 5, top - 3, 5, 1, STEEL); }   // a wok
    for (let x = x0 + 2; x < x0 + W - 2; x += 5) p.set(x, front + 3, hex('#2f3238'));
    return done(c);
  },
  sink: (t) => {
    const c = canvasFor(t, 0.9);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL); p.rect(x0 + 2, top + 2, W / 2 - 3, D - 4, STEEL_DK); p.rect(x0 + W / 2 + 1, top + 2, W / 2 - 3, D - 4, STEEL_DK);
    p.rect(x0 + W / 2 - 1, top, 2, 3, STEEL_LO);
    p.rect(x0, front, W, H, STEEL_DK);
    return done(c);
  },
  /** Dorm WC: open-top privacy cubicle, ceramic squat pan and an inward-open door. */
  dorm_squat: (t, v) => {
    const c = canvasFor(t, 1.7), { p, x0, top, front, W, D, H } = c;
    const panel = hex('#8eaea1'), edge = hex('#46665e'), cap = hex('#c5d8c9');
    const tile = hex('#d9e3df'), grout = hex('#b5c8c2'), porcelain = hex('#fcfcf2'), shade = hex('#b9cdcd');
    const north = v % 2 === 1, tankY = north ? front - 5 : top + 2;
    p.rect(x0, top, W, D, tile);
    for (let y = top + 5; y < front; y += 6) p.rect(x0 + 1, y, W - 2, 1, grout);
    p.rect(x0 + Math.floor(W / 2), top, 1, D, grout);
    const cx = x0 + Math.floor(W / 2), py = top + 8;
    // Raised nonslip foot pads on both sides of an elongated recessed bowl, with no toilet seat.
    p.rect(cx - 5, py, 10, 12, shade); p.rect(cx - 4, py - 1, 8, 14, porcelain);
    p.rect(cx - 2, py + 2, 4, 8, shade); p.rect(cx - 1, py + 3, 2, 6, hex('#4b6b70'));
    p.set(cx, py + 9, hex('#7babb1'));
    for (const dx of [-4, 3]) for (let y = py + 1; y < py + 11; y += 2) p.set(cx + dx, y, hex('#91aaa5'));
    p.rect(cx - 4, tankY, 8, 3, porcelain); p.rect(cx - 3, tankY + 2, 6, 1, shade);
    p.set(cx + 2, tankY + 1, STEEL_LO); p.rect(cx, north ? py + 12 : tankY + 3, 1, 3, STEEL);
    // Partition tops/side faces, two hinges, folded door and a small latch. Clear cutaway keeps the pan visible.
    p.rect(x0, top, 2, D + H - 2, edge); p.rect(x0 + W - 2, top, 2, D + H - 2, edge);
    p.rect(x0, top, 1, D + H - 2, cap); p.rect(x0 + W - 2, top, 1, D + H - 2, panel);
    const backY = north ? front - 2 : top;
    p.rect(x0, backY, W, 2, cap);
    if (north) { p.rect(x0 + 2, front, W - 4, H - 2, panel); p.rect(x0 + 2, front + H - 4, W - 4, 2, edge); }
    else { p.rect(x0 + 2, front, 3, H - 3, panel); p.rect(x0 + 2, front + H - 4, 3, 1, edge); }
    const doorY = north ? top + 1 : front - 8;
    p.rect(x0 + 2, doorY, 3, 8, panel); p.rect(x0 + 2, doorY, 1, 8, cap);
    p.set(x0 + 4, doorY + 5, hex('#d3b56a')); p.set(x0 + 1, doorY + 1, STEEL); p.set(x0 + 1, doorY + 6, STEEL);
    p.rect(x0 + W - 5, py + 5, 2, 3, porcelain); // tissue holder
    p.rect(x0, front + H - 2, 2, 2, STEEL_LO); p.rect(x0 + W - 2, front + H - 2, 2, 2, STEEL_LO);
    return done(c);
  },
  /** Shared dorm washstand: two porcelain basins, taps, mirror and soap pump. */
  dorm_basin: (t, v) => {
    const c = canvasFor(t, .85, 0, 0, 9), { p, x0, top, front, W, D, H } = c;
    const facesSouth = v % 2 === 1;
    if (facesSouth) {
      p.rect(x0, top - 9, W, 9, STEEL_LO); p.rect(x0 + 1, top - 8, W - 2, 7, hex('#c9e5e5'));
      p.line(x0 + 3, top - 4, x0 + 7, top - 8, hex('#f2fcf7')); p.line(x0 + W - 9, top - 2, x0 + W - 4, top - 7, hex('#eaf6f2'));
    }
    p.rect(x0, top, W, D, hex('#f7f5eb')); p.rect(x0, front, W, H, hex('#b9c8bf'));
    for (const cx of [x0 + 6, x0 + W - 7]) {
      p.rect(cx - 4, top + 3, 8, D - 4, hex('#bbcfd0')); p.rect(cx - 3, top + 4, 6, D - 6, hex('#dcebea'));
      p.set(cx, top + D - 3, hex('#657e81'));
      const tapY = facesSouth ? top : front - 4;
      p.rect(cx, tapY, 1, 4, STEEL_LO); p.rect(cx, tapY, 3, 1, STEEL); p.set(cx + 2, tapY + 1, hex('#f7ffff'));
      p.rect(cx, front + 2, 1, H - 3, STEEL_LO); p.rect(cx, front + H - 3, 3, 1, STEEL);
    }
    p.rect(x0 + W / 2 - 1, top + 1, 2, 4, hex('#d7ac69')); p.rect(x0 + W / 2 - 1, top, 3, 1, hex('#526e60'));
    p.rect(x0, front, W, 1, hex('#e2e4d8')); p.rect(x0 + 1, front + H - 1, 2, 1, STEEL_LO); p.rect(x0 + W - 3, front + H - 1, 2, 1, STEEL_LO);
    if (!facesSouth) {
      // Back of the mirror on the south wall, lowered as a cutaway so both basins remain readable.
      p.rect(x0, front - 1, W, H, STEEL_LO); p.rect(x0 + 1, front, W - 2, H - 2, hex('#c6d1c7'));
      p.rect(x0 + 1, front - 1, W - 2, 1, hex('#eff6ec'));
    }
    return done(c);
  },
  stall: (t) => {
    const c = canvasFor(t, 2.0);
    const { p, x0, top, front, W, D, H } = c;
    const P_ = hex('#c4dccf'), P_DK = hex('#9fbcaf');
    p.rect(x0, top, W, D, tone(P_, 1.05));
    p.rect(x0 + 2, top + 2, W - 4, D - 3, hex('#e4ecee'));                                          // the WC seen inside
    p.rect(x0 + W / 2 - 2, top + 3, 4, 5, hex('#fbfbf8'));
    p.rect(x0, front, W, H, P_); p.rect(x0, front, 1, H, P_DK); p.rect(x0 + W - 1, front, 1, H, P_DK);
    p.rect(x0 + W - 4, front + H / 2, 2, 2, STEEL_LO);                                               // latch
    p.rect(x0, front + H - 2, W, 2, hex('#e4ecee'));                                                 // gap under the door
    return done(c);
  },
  washbasin: (t) => {
    const c = canvasFor(t, 0.85);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#f1efe9'));
    for (let k = 0; k < 2; k++) p.rect(x0 + 3 + k * (W / 2), top + 2, W / 2 - 6, D - 4, hex('#d6dfe2'));
    p.rect(x0, front, W, H, hex('#d8d4ca'));
    return done(c);
  },
  vitrine: (t, v) => {
    const c = canvasFor(t, 1.2);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, GLASS); p.rect(x0 + 2, top + 2, W - 4, D - 4, hex('#e9e2cf'));
    p.rect(x0 + 5, top + 3, 4, 4, [hex('#c9a227'), hex('#c8392f'), hex('#7a5a3a'), hex('#3a6f9a')][v]);   // the exhibit
    p.set(x0 + W - 4, top + 3, GLASS_HI); p.set(x0 + W - 5, top + 4, GLASS_HI);
    p.rect(x0, front, W, H, hex('#3c3a38')); p.rect(x0 + 2, front + 2, W - 4, 2, hex('#c9a227'));
    return done(c);
  },
  panel: (t, v) => {
    const c = canvasFor(t, 2.0);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#5c5752')); p.rect(x0, front, W, H, hex('#f1ece0'));
    p.rect(x0 + 2, front + 2, W - 4, 4, hex('#8b2a2a'));                                             // title band
    for (let k = 0; k < 3; k++) {
      p.rect(x0 + 3 + k * 10, front + 8, 8, 6, [hex('#9a8a6a'), hex('#6d7f8f'), hex('#a07a5a')][(k + v) % 3]);
      p.rect(x0 + 3 + k * 10, front + 15, 8, 1, hex('#b8b0a0'));
    }
    return done(c);
  },
  plant: (t, v) => {
    const c = canvasFor(t, 1.2);
    const { p, x0, W } = c;
    const pot = v % 2 ? hex('#c27a4f') : hex('#e9e5dc');
    p.rect(x0 + 1, c.base - 5, W - 2, 5, pot); p.rect(x0 + 1, c.base - 5, W - 2, 1, tone(pot, 1.15));
    const G = [hex('#2f6a34'), hex('#3f8a43'), hex('#5aa855'), hex('#7cc46a')];
    for (let y = 0; y < c.base - 5; y++) for (let x = 0; x < W + 2; x++) {
      const dx = (x - (W + 2) / 2) / ((W + 2) / 2), dy = (y - (c.base - 5) * 0.5) / ((c.base - 5) * 0.55);
      if (dx * dx + dy * dy <= 1 && hash2(x, y, v + 4) < 0.82) p.set(x, y, G[Math.min(3, Math.floor((1 - dy) * 1.5 + hash2(x, y, 6) * 1.5))]);
    }
    return done(c);
  },
  bar: (t) => {
    const c = canvasFor(t, 1.1, 0, 0, 7);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#3a2a22')); p.rect(x0, top, W, 1, hex('#5a4030'));
    p.rect(x0 + 4, top - 7, 9, 9, hex('#2f3238')); p.rect(x0 + 5, top - 6, 7, 3, STEEL); p.set(x0 + 8, top - 2, hex('#e0473a'));   // coffee machine
    for (let x = x0 + 18; x < x0 + W - 4; x += 5) p.rect(x, top + 2, 3, 3, hex('#f4f0e6'));
    p.rect(x0, front, W, H, hex('#6e4a30')); p.rect(x0, front + 2, W, 2, hex('#ea5415'));             // the orange stripe
    return done(c);
  },
  service_desk: (t) => {
    const c = canvasFor(t, 1.05, 0, 0, 4);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#efe9dd')); p.rect(x0 + 2, top + 2, W - 4, D - 6, hex('#d2c3a6'));
    p.rect(x0 + 6, top - 4, 8, 6, hex('#2b2f35')); p.rect(x0 + 7, top - 3, 6, 3, hex('#9fcbe6'));
    p.rect(x0 + W - 16, top - 4, 8, 6, hex('#2b2f35')); p.rect(x0 + W - 15, top - 3, 6, 3, hex('#9fcbe6'));
    p.rect(x0, front, W, H, hex('#8b5a3a')); p.rect(x0, front + 2, W, 1, hex('#c9a227'));
    return done(c);
  },
  tray_line: (t, v) => {
    const c = canvasFor(t, 1.0);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL);
    const FOOD = [hex('#c8392f'), hex('#58a65c'), hex('#e7b93c'), hex('#8a5a38'), hex('#f4f0e6'), hex('#e9894a')];
    for (let x = x0 + 2, k = v; x < x0 + W - 6; x += 7, k++) { p.rect(x, top + 2, 6, D - 4, STEEL_DK); p.rect(x + 1, top + 3, 4, D - 6, FOOD[k % FOOD.length]); }
    p.rect(x0, front, W, H, STEEL_DK); p.rect(x0, front + 1, W, 1, GLASS);
    return done(c);
  },
  // ---------------------------------------------------------------------------------------- 第七批: details
  /** a bottled water dispenser: blue bottle on top, hot / cold taps, drip tray */
  dispenser: (t) => {
    const c = canvasFor(t, 1.05, 0, 0, 6);
    const { p, x0, top, front, W, D, H } = c;
    const BOT = hex('#7fc3e8'), BOT_DK = hex('#4f9cc8');
    p.rect(x0, top, W, D, hex('#f1f1ee')); p.rect(x0, front, W, H, hex('#e2e2dc'));
    // the bottle: a dome on the top face, standing up past it
    p.rect(x0 + 1, top - 5, W - 2, 6, BOT); p.rect(x0 + 2, top - 6, W - 4, 1, BOT); p.rect(x0 + 1, top - 5, 1, 6, BOT_DK);
    p.set(x0 + W - 3, top - 4, GLASS_HI); p.rect(x0 + 1, top - 2, W - 2, 1, BOT_DK);
    p.set(x0 + 2, front + 2, hex('#d9534a')); p.set(x0 + W - 3, front + 2, hex('#3f7fb5'));               // taps
    p.rect(x0 + 1, front + 4, W - 2, 1, STEEL_DK);                                                         // drip tray
    p.rect(x0 + 1, front + H - 3, W - 2, 2, tone(hex('#e2e2dc'), 0.88));                                   // cupboard
    return done(c);
  },
  /** a sorting bin pair: green 可回收 / grey 其他 */
  bin: (t, v) => {
    const c = canvasFor(t, 0.7);
    const { p, x0, top, front, W, D, H } = c;
    const half = Math.floor(W / 2);
    const A = hex('#3d8f4a'), B = v % 2 ? hex('#6f767c') : hex('#c8392f');
    p.rect(x0, top, half, D, tone(A, 1.15)); p.rect(x0 + half, top, W - half, D, tone(B, 1.15));
    p.rect(x0 + 1, top + 2, half - 2, 1, tone(A, 0.55)); p.rect(x0 + half + 1, top + 2, W - half - 2, 1, tone(B, 0.55));   // slots
    p.rect(x0, front, half, H, A); p.rect(x0 + half, front, W - half, H, B);
    p.set(x0 + half / 2, front + 2, hex('#f4f0e6')); p.set(x0 + half + (W - half) / 2, front + 2, hex('#f4f0e6'));
    p.rect(x0 + half, front, 1, H, tone(B, 0.7));
    return done(c);
  },
  /** a slatted wooden bench on steel legs */
  bench: (t) => {
    const c = canvasFor(t, 0.45);
    const { p, x0, top, front, W, D, H } = c;
    for (let y = 0; y < D; y++) p.rect(x0, top + y, W, 1, y % 2 ? WOOD : tone(WOOD, 1.12));
    p.rect(x0, front, W, 1, WOOD_DK);
    for (const lx of [x0 + 2, x0 + W - 4]) p.rect(lx, front + 1, 2, H - 1, STEEL_LO);
    return done(c);
  },
  /** the fire-hose cabinet: red box, glass door with the hose reel, a white label */
  firebox: (t) => {
    const c = canvasFor(t, 1.6);
    const { p, x0, top, front, W, D, H } = c;
    const R = hex('#c8302a');
    p.rect(x0, top, W, D, tone(R, 1.1)); p.rect(x0, front, W, H, R);
    p.rect(x0 + 1, front + 2, W - 2, H - 7, GLASS);
    for (let a = 0; a < 24; a++) {                                                                         // the reel
      const r = 3, cx = x0 + W / 2, cy = front + 2 + (H - 7) / 2;
      p.set(cx + Math.cos((a / 24) * Math.PI * 2) * r, cy + Math.sin((a / 24) * Math.PI * 2) * r, hex('#e0473a'));
    }
    p.set(x0 + W / 2, front + 2 + (H - 7) / 2, STEEL_DK); p.set(x0 + W - 3, front + 3, GLASS_HI);
    p.rect(x0 + 2, front + H - 4, W - 4, 2, hex('#f4f0e6')); p.set(x0 + 3, front + H - 3, R); p.set(x0 + 5, front + H - 3, R);
    return done(c);
  },
  /** a cork notice board with pinned notices under a red header */
  noticeboard: (t, v) => {
    const c = canvasFor(t, 1.9);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD_RED_DK);
    p.rect(x0, front, W, H - 5, WOOD_RED); p.rect(x0 + 1, front + 4, W - 2, H - 11, hex('#c99a63'));
    p.rect(x0 + 1, front + 1, W - 2, 2, hex('#b8322b'));
    const PAPER = [hex('#f4f0e6'), hex('#f7e08a'), hex('#bfe0f2'), hex('#f2c4c4'), hex('#cfe8c4')];
    for (let x = x0 + 2, k = v; x < x0 + W - 6; x += 6, k++) {
      const h = 4 + (k % 3), y = front + 5 + (k % 2);
      p.rect(x, y, 5, h, PAPER[k % PAPER.length]);
      p.rect(x + 1, y + 1, 3, 1, hex('#8f887c')); if (h > 4) p.rect(x + 1, y + 3, 2, 1, hex('#8f887c'));
      p.set(x + 2, y, [hex('#d9534a'), hex('#3f7fb5'), hex('#e7b93c')][k % 3]);                            // the pin
    }
    p.rect(x0 + 2, front + H - 5, 1, 5, STEEL_LO); p.rect(x0 + W - 3, front + H - 5, 1, 5, STEEL_LO);   // legs on the wall
    return done(c);
  },
  /** a white panel radiator under a window */
  radiator: (t) => {
    const c = canvasFor(t, 0.6);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#f4f4f0'));
    p.rect(x0, front, W, H, hex('#e6e6e0'));
    for (let x = x0 + 1; x < x0 + W - 1; x += 2) p.rect(x, front + 1, 1, H - 2, hex('#c9c9c2'));
    p.set(x0 + W - 1, front + H - 2, hex('#d9534a'));                                                     // the valve
    return done(c);
  },
  /** a wall urinal with a privacy divider */
  urinal: (t) => {
    const c = canvasFor(t, 1.2);
    const { p, x0, top, front, W, D, H } = c;
    const POR = hex('#fbfbf8'), POR_DK = hex('#d6dcdf');
    p.rect(x0, top, 1, D + H, hex('#9fbcaf'));                                                            // divider
    p.rect(x0 + 2, top + 1, W - 3, D - 1, POR_DK);
    p.rect(x0 + 2, front + 2, W - 3, H - 4, POR); p.rect(x0 + 3, front + 4, W - 5, H - 8, POR_DK);
    p.set(x0 + W / 2, front + 1, STEEL_DK); p.rect(x0 + W / 2 - 1, front, 3, 1, STEEL);                   // flush
    return done(c);
  },
  /** an office workstation: fabric partitions on two sides, desk, monitor, chair */
  cubicle: (t, v) => {
    const c = canvasFor(t, 1.1, 7, 0, 6);
    const { p, x0, top, front, W, D, H } = c;
    const FAB = v % 2 ? hex('#7f93a6') : hex('#8f9a86'), FAB_DK = tone(FAB, 0.78);
    p.rect(x0, top - 5, W, 6, FAB); p.rect(x0, top - 5, W, 1, tone(FAB, 1.15)); p.rect(x0, top - 5, W, 1, STEEL, 1);   // back screen
    p.rect(x0, top - 5, 2, D + 5, FAB_DK);                                                                 // side screen
    p.rect(x0 + 2, top + 1, W - 2, D - 6, hex('#e9e2d0')); p.rect(x0 + 2, top + D - 5, W - 2, 1, hex('#cfc6b0'));
    p.rect(x0 + W / 2 - 4, top - 3, 9, 6, hex('#2b2f35')); p.rect(x0 + W / 2 - 3, top - 2, 7, 3, v % 3 ? hex('#9fcbe6') : hex('#bfe0b8'));
    p.rect(x0 + W / 2 - 3, top + 5, 7, 2, hex('#55595f'));                                                 // keyboard
    p.rect(x0 + 4, top + 3, 4, 3, hex('#f4f0e6')); p.rect(x0 + W - 5, top + 2, 2, 3, [hex('#d9534a'), hex('#4f9a5c'), hex('#e7b93c')][v % 3]);
    p.rect(x0 + 2, front - 4, W - 2, 4, tone(hex('#e9e2d0'), 0.85));
    p.rect(x0, front, W, H - 4, FAB_DK); p.rect(x0 + 2, front, W - 2, 1, tone(FAB, 0.6));
    chair(p, x0 + W / 2 - 3, c.base - 2, hex('#2f3238'), 's');
    return done(c);
  },
  /** a printer / copier: grey body, paper drawer, control panel */
  printer: (t) => {
    const c = canvasFor(t, 1.0);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#dcdcd6')); p.rect(x0 + 1, top + 1, W - 4, D - 3, hex('#b9bab4'));
    p.rect(x0 + 2, top + 2, W - 6, 2, hex('#fbfbf8'));                                                   // a sheet coming out
    p.rect(x0 + W - 3, top + 1, 2, 2, hex('#2f3238')); p.set(x0 + W - 2, top + 3, hex('#5ac46a'));         // the panel
    p.rect(x0, front, W, H, hex('#c9c9c2'));
    for (let y = front + 2; y < front + H - 1; y += 3) p.rect(x0 + 1, y, W - 2, 1, hex('#a9aaa3'));
    return done(c);
  },
  /** a long library reading table with green banker's lamps and chairs on both sides */
  read_desk: (t, v) => {
    const c = canvasFor(t, 0.75, 7, 0, 4);
    const { p, x0, top, front, W, D, H } = c;
    for (let x = 4; x + 6 < W; x += 8) chair(p, x0 + x, top + 1, hex('#6a4029'), 'n');
    p.rect(x0, top + 2, W, D - 2, WOOD_RED); p.rect(x0, top + 2, W, 1, tone(WOOD_RED, 1.2));
    p.rect(x0 + 2, top + D / 2, W - 4, 1, WOOD_RED_DK);                                                 // the centre divider
    for (let x = 6; x + 3 < W; x += 12) {
      p.rect(x0 + x, top + D / 2 - 3, 4, 2, hex('#2f7a4a')); p.set(x0 + x + 1, top + D / 2 - 1, hex('#c9a227'));   // lamp
      p.rect(x0 + x, top + D / 2 - 1, 4, 1, hex('#ffe9a8'), 1);
    }
    if (v % 2) { p.rect(x0 + 3, top + D - 4, 5, 3, hex('#f4f0e6')); p.rect(x0 + 4, top + D - 4, 3, 1, BOOKS[v]); }
    p.rect(x0, front, W, H, WOOD_RED_DK);
    for (let x = 4; x + 6 < W; x += 8) chair(p, x0 + x, c.base + 1, hex('#6a4029'), 's');
    return done(c);
  },
  /** the canteen condiments bar: soy, vinegar, chilli oil, chopstick holders */
  condiments: (t) => {
    const c = canvasFor(t, 0.9, 0, 0, 3);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL); p.rect(x0, top, W, 1, tone(STEEL, 1.1));
    const BOTTLE = [hex('#3a2418'), hex('#5a3a22'), hex('#c8392f'), hex('#e7b93c')];
    for (let x = x0 + 1, k = 0; x < x0 + W - 2; x += 3, k++) {
      p.rect(x, top - 2 + (k % 2), 2, 4, BOTTLE[k % BOTTLE.length]); p.set(x, top - 2 + (k % 2), tone(BOTTLE[k % BOTTLE.length], 1.6));
    }
    p.rect(x0 + W - 4, top + D - 3, 3, 2, hex('#c99a63'));                                               // chopsticks
    p.rect(x0, front, W, H, STEEL_DK); p.rect(x0 + 1, front + 2, W - 2, 1, STEEL);
    return done(c);
  },
  /** a tray-return rack: steel shelves of stacked trays */
  tray_rack: (t, v) => {
    const c = canvasFor(t, 1.5);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL);
    const TRAY = [hex('#e9894a'), hex('#4f9a5c'), hex('#3f7fb5')];
    for (let y = front + 1; y < front + H - 2; y += 4) {
      p.rect(x0, y + 3, W, 1, STEEL_DK);
      for (let x = x0 + 1; x < x0 + W - 3; x += 4) if (hash2(x, y, v) < 0.8) p.rect(x, y + 1, 3, 2, TRAY[Math.floor(hash2(x, y, v + 3) * 3)]);
    }
    p.rect(x0, front, 1, H, STEEL_LO); p.rect(x0 + W - 1, front, 1, H, STEEL_LO);
    p.rect(x0 + 1, front + H - 2, W - 2, 2, hex('#2f3238'));                                              // the conveyor slot
    return done(c);
  },
  /** a whiteboard on the wall: aluminium frame, marker scribbles, a marker tray */
  whiteboard: (t, v) => {
    const c = canvasFor(t, 1.6);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL_DK);
    p.rect(x0, front, W, H - 4, STEEL); p.rect(x0 + 1, front + 1, W - 2, H - 7, hex('#fbfbf8'));
    const INKS = [hex('#2f3238'), hex('#3f7fb5'), hex('#c8392f')];
    for (let k = 0; k < 4; k++) {
      const y = front + 3 + k * 2, x1 = x0 + 3 + Math.floor(hash2(k, v, 3) * 5), x2 = x0 + W - 4 - Math.floor(hash2(k, v, 4) * 8);
      if (y < front + H - 7) p.line(x1, y, x2, y, INKS[(k + v) % 3]);
    }
    p.rect(x0 + 2, front + H - 5, W - 4, 1, STEEL_DK); p.set(x0 + 5, front + H - 6, hex('#3f7fb5')); p.set(x0 + 7, front + H - 6, hex('#c8392f'));
    p.rect(x0 + 2, front + H - 4, 1, 4, STEEL_LO); p.rect(x0 + W - 3, front + H - 4, 1, 4, STEEL_LO);
    return done(c);
  },
  /** an L-shaped lounge sofa with cushions */
  sofa_l: (t, v) => {
    const c = canvasFor(t, 0.8);
    const { p, x0, top, front, W, D, H } = c;
    const col = [hex('#4f6e8a'), hex('#b0574a'), hex('#6f8f5c'), hex('#8a6f9a')][v % 4], dk = tone(col, 0.78);
    p.rect(x0, top, W, D, dk);                                                                           // backrest seen from above
    p.rect(x0 + 2, top + 3, W - 4, D - 3, col);
    for (let x = x0 + 2 + Math.floor((W - 4) / 3); x < x0 + W - 3; x += Math.floor((W - 4) / 3)) p.rect(x, top + 3, 1, D - 3, dk);
    p.rect(x0 + 4, top + 3, 4, 3, hex('#f2d27a')); p.rect(x0 + W - 9, top + 3, 4, 3, hex('#f4f0e6'));   // cushions
    p.rect(x0, front, W, H, tone(col, 0.7));
    // the chaise sticking out toward the room
    p.rect(x0 + W - 9, front, 9, H + 4, col); p.rect(x0 + W - 9, front + H + 1, 9, 3, tone(col, 0.7));
    return done(c);
  },
  /** a low coffee table: a cup, a magazine */
  coffee_table: (t, v) => {
    const c = canvasFor(t, 0.45);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD); p.rect(x0, top, W, 1, tone(WOOD, 1.15));
    p.rect(x0 + 3, top + 2, 5, 4, [hex('#3f7fb5'), hex('#d9534a')][v % 2]); p.rect(x0 + 4, top + 3, 3, 1, hex('#f4f0e6'));
    p.rect(x0 + W - 5, top + 3, 2, 2, hex('#f4f0e6')); p.set(x0 + W - 5, top + 3, hex('#6e4a30'));
    p.rect(x0, front, W, H, WOOD_DK);
    return done(c);
  },
  /** 上下床 from above: the upper bunk on top (pillow at the north end); the front face is the bed's south end, the
   * lower bunk seen from its foot under the upper frame: the far pillow in the shadow, the quilt over the feet. Seats.ts
   * lies people on both; a sleeper's head sits on the upper pillow, or peeks over the lower quilt (world/Avatars.ts). */
  bunk: (t, v) => {
    const c = canvasFor(t, 1.8);
    const { p, x0, top, front, W, D, H } = c;
    const QUILTS = [hex('#6f9fd0'), hex('#e59a8c'), hex('#8cc39a'), hex('#e5c66f')];
    const q1 = QUILTS[v % 4], q2 = QUILTS[(v + 2) % 4];
    const FR = hex('#5d7b93'), FR_D = hex('#46606f'), PILLOW = hex('#fbfaf5'), SHEET = hex('#e9ebe4');
    p.rect(x0, top, W, D, FR);
    p.rect(x0 + 1, top + 1, W - 2, D - 2, SHEET);
    p.rect(x0 + 2, top + 2, W - 4, 5, PILLOW); p.rect(x0 + 2, top + 6, W - 4, 1, hex('#d9d6cc'));
    p.rect(x0 + 1, top + 9, W - 2, D - 11, q1); p.rect(x0 + 1, top + 9, W - 2, 2, tone(q1, 1.15));      // quilt, folded back
    for (let y = top + 15; y < top + D - 3; y += 6) p.rect(x0 + 2, y, W - 4, 1, tone(q1, 0.88));
    p.rect(x0, top, 1, Math.round(D / 2), FR_D); p.rect(x0 + W - 1, top, 1, Math.round(D / 2), FR_D);  // guard rails
    // south end: the upper frame, the shadow under it with the far pillow, the near quilt, the lower frame, the ladder
    p.rect(x0, front, W, H, hex('#3d3b3d'));
    p.rect(x0 + 2, front + 4, W - 4, 2, tone(PILLOW, 0.62));
    p.rect(x0 + 1, front + 9, W - 2, H - 11, tone(q2, 0.92)); p.rect(x0 + 1, front + 9, W - 2, 1, tone(q2, 1.12));
    p.rect(x0 + 2, front + 12, W - 4, 1, tone(q2, 0.8));
    p.rect(x0, front, W, 3, FR); p.rect(x0, front, W, 1, tone(FR, 1.25));
    p.rect(x0, front + H - 2, W, 2, FR);
    p.rect(x0, front, 1, H, FR_D); p.rect(x0 + W - 1, front, 1, H, FR_D);
    p.rect(x0 + W - 3, front + 3, 1, H - 5, STEEL_DK);                                                 // the ladder up the post
    for (let y = front + 5; y < front + H - 3; y += 3) p.rect(x0 + W - 3, y, 2, 1, STEEL);
    return done(c);
  },
  /** a dorm desk against the side wall: books, a lamp, a laptop or a mug */
  dorm_desk: (t, v) => {
    const c = canvasFor(t, 0.75, 0, 0, 5);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD); p.rect(x0, top, 1, D, tone(WOOD, 1.12));
    p.rect(x0, front, W, H, WOOD_DK); p.rect(x0 + 2, front + 2, W - 4, 1, WOOD_DK, 0.8);
    for (let k = 0; k < 4; k++) p.rect(x0 + 1 + k * 2, top + 1, 2, 4, BOOKS[(v + k) % BOOKS.length]);   // books standing up
    p.rect(x0 + 2, top + 7, 6, 5, hex('#2f3238')); p.rect(x0 + 3, top + 8, 4, 3, v % 2 ? hex('#5aa7d8') : hex('#c6c8cc'));
    p.rect(x0 + W - 3, top + D - 5, 2, 2, [hex('#d9534a'), hex('#f4f0e6'), hex('#3f7fb5')][v % 3]);    // a mug
    p.set(x0 + 2, top - 3, hex('#f2d35a')); p.rect(x0 + 1, top - 2, 3, 2, hex('#e8e4da')); p.rect(x0 + 2, top, 1, 2, STEEL_LO);
    return done(c);
  },
  /** 洗衣房: a coin washing machine, the lid and its round window on top */
  washer: (t, v) => {
    const c = canvasFor(t, 0.9);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, hex('#f3f4f1')); p.rect(x0 + 2, top + 2, W - 4, D - 4, hex('#c9d4da'));
    p.rect(x0 + 3, top + 3, W - 6, D - 6, hex('#8ea6b3'));
    p.rect(x0, front, W, H, hex('#dfe2de')); p.rect(x0 + 1, front + 1, W - 2, 2, hex('#4b5560'));
    p.set(x0 + 2 + (v % 3) * 2, front + 1, hex('#7fe08a'));
    p.rect(x0 + W - 4, front + 4, 2, 2, hex('#e7b93c'));
    return done(c);
  },
  /** 开水房: an electric water boiler, taps on the front */
  boiler: (t, v) => {
    const c = canvasFor(t, 1.5);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, STEEL); p.rect(x0, top, W, 1, tone(STEEL, 1.12));
    p.rect(x0, front, W, H, STEEL_DK); p.rect(x0 + 2, front + 2, W - 4, 3, hex('#2f3238'));
    p.set(x0 + 4, front + 3, hex('#e0473a')); p.set(x0 + 7, front + 3, hex('#7fe08a'));
    for (let k = 0; k < 3; k++) p.rect(x0 + 3 + k * 4, front + 8, 2, 2, STEEL_LO);
    p.rect(x0 + 1, front + H - 2, W - 2, 1, hex('#9fb4c0'));                                           // the drip tray
    void v;
    return done(c);
  },
  /** 电视房: a low cabinet and the set on it, its back towards us (it faces the sofas) */
  tv: (t, v) => {
    const c = canvasFor(t, 0.5, 0, 0, 12);
    const { p, x0, top, front, W, D, H } = c;
    p.rect(x0, top, W, D, WOOD_RED); p.rect(x0, front, W, H, WOOD_RED_DK);
    p.rect(x0 + 2, top - 11, W - 4, 12, hex('#26292e')); p.rect(x0 + 3, top - 10, W - 6, 1, hex('#3a3f46'));
    p.rect(x0 + 2, top - 12, W - 4, 1, [hex('#5aa7d8'), hex('#7fc79a')][v % 2]);                        // the screen's glow
    p.rect(x0 + W / 2 - 2, top + 1, 4, 2, hex('#3a3f46'));
    return done(c);
  },
  /** 淋浴室: a shower cubicle, the curtain half drawn */
  shower: (t, v) => {
    const c = canvasFor(t, 2.0);
    const { p, x0, top, front, W, D, H } = c;
    const tile = hex('#d7e6ea'), curtain = [hex('#8fc1d9'), hex('#e3b5c2'), hex('#bfd99a'), hex('#e9d48f')][v % 4];
    p.rect(x0, top, W, D, hex('#c4dccf'));
    p.rect(x0 + 2, top + 2, W - 4, D - 3, tile);
    p.rect(x0 + W / 2 - 1, top + D / 2 - 1, 2, 2, STEEL_LO);                                           // the drain
    p.rect(x0 + W / 2 - 2, top + 2, 4, 2, STEEL);                                                      // shower head
    p.rect(x0, front, W, 1, STEEL);
    p.rect(x0, front + 1, Math.round(W * 0.6), H - 3, curtain);
    for (let x = 2; x < W * 0.6; x += 3) p.rect(x0 + x, front + 1, 1, H - 3, curtain, 0.85);
    p.rect(x0 + Math.round(W * 0.6), front + 1, W - Math.round(W * 0.6), H - 3, tile, 0.9);
    p.rect(x0, front + H - 2, W, 2, hex('#e4ecee'));
    return done(c);
  },
  /** the entrance mat (flat; you walk over it) */
  mat: (t) => {
    const [w, d] = ITEM_SIZE[t];
    const W = Math.round(w * S), D = Math.round(d * S);
    const p = new Pix(W, D);
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
      const edge = x < 2 || y < 2 || x >= W - 2 || y >= D - 2;
      p.set(x, y, edge ? hex('#7a2e2a') : x % 3 === 0 ? hex('#4a4744') : hex('#5c5854'));
    }
    return { cv: p.canvas(), ax: W / 2, ay: D };
  },
};

/** Every tall item's texture key, built on demand. */
export function itemKey(it: Pick<Item, 't' | 'v'>): string {
  return `int_${it.t}_${variant(it.v)}`;
}
