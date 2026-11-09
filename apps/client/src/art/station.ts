/**
 * 小动物救助站 (第八批 #4, at 31.67946°N 119.95082°E = (599, 448) m): a wooden hut with a gable roof and the station's
 * sign, and beside it a fenced pen on a straw floor with a cat house, a kennel, food and water bowls and a
 * scratching post. Same 3/4 view and outline as the other structures.
 *
 *   rescue_hut  x, y = south wall centre; w × d the hut, h the wall height; text = the sign
 *   pet_pen     x, y = south fence centre; w × d the pen (the gate gap is in the south fence, west of centre)
 */
import type { CampusStructure } from '@cziu/shared';
import { hash2, hex, type RGB } from './noise';
import { Pix, S, STRUCT_Z, drawText, part, type StructureArt, type StructurePart } from './pix';

type Box = [number, number, number, number];

const PLANK = hex('#b47a46'), PLANK_DK = hex('#8e5a30'), PLANK_HI = hex('#cf9a62');
const SHINGLE = hex('#b8483a'), SHINGLE_DK = hex('#8e3428'), SHINGLE_HI = hex('#d86a52'), RIDGE = hex('#6e2a22');
const TRIM = hex('#f2e8d2'), DOOR = hex('#4f7f6c'), DOOR_DK = hex('#3a6052'), GLASS = hex('#9fd0e0'), GLASS_DK = hex('#5a8ea6');
const SIGN = hex('#fbf3dc'), SIGN_EDGE = hex('#6e4a2a'), SIGN_TEXT = hex('#c4372b');
const STRAW = hex('#d8bf7a'), STRAW_DK = hex('#c2a560'), STRAW_HI = hex('#ead592');
const sh = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** The hut. */
function hut(s: CampusStructure): StructureArt {
  const w = s.w ?? 5, d = s.d ?? 3.4, h = s.h ?? 2.6;
  const W = Math.round(w * S), Hh = Math.round(h * STRUCT_Z), D = Math.round(d * S * 0.6), RISE = Math.round(1.5 * STRUCT_Z), OV = 4;
  const PW = W + 2 * OV + 2;
  const ground = D + RISE + Hh + 6;
  const p = new Pix(PW, ground + 2);
  const fx = 1 + OV;
  // front wall: vertical boards
  for (let x = 0; x < W; x++) for (let z = 0; z < Hh; z++) {
    const board = x % 6;
    const c = board === 0 ? PLANK_DK : board === 1 ? PLANK_HI : PLANK;
    p.set(fx + x, ground - 1 - z, c, 0.96 + 0.06 * hash2(x >> 1, z >> 2, 5));
  }
  p.rect(fx, ground - 3, W, 3, hex('#6e7276'));                    // stone footing
  p.rect(fx, ground - 3, W, 1, hex('#9aa0a4'));
  // door (east of centre) with a little window and a paw print
  const dw = 14, dx = fx + Math.round(W * 0.62), dh = Math.round(2.05 * STRUCT_Z);
  p.rect(dx - 1, ground - 3 - dh - 1, dw + 2, dh + 1, TRIM);
  p.rect(dx, ground - 3 - dh, dw, dh, DOOR);
  p.rect(dx, ground - 3 - dh, 1, dh, DOOR_DK);
  p.rect(dx + 3, ground - dh + 1, dw - 6, 5, GLASS);
  p.rect(dx + 3, ground - dh + 1, dw - 6, 1, GLASS_DK);
  p.set(dx + dw - 3, ground - 3 - Math.round(dh / 2), hex('#f2d040'));
  const paw = (cx: number, cy: number, c: RGB) => { p.rect(cx - 1, cy, 3, 2, c); p.set(cx - 2, cy - 1, c); p.set(cx, cy - 2, c); p.set(cx + 2, cy - 1, c); };
  paw(dx + Math.round(dw / 2), ground - 3 - Math.round(dh * 0.38), hex('#f4e6c4'));
  // window (west) with a flower box
  const wx = fx + 8, wy = ground - 3 - Math.round(1.85 * STRUCT_Z), ww = 18, wh = 13;
  p.rect(wx - 1, wy - 1, ww + 2, wh + 2, TRIM);
  p.rect(wx, wy, ww, wh, GLASS);
  for (let k = 0; k < wh; k++) p.set(wx + ww - 1 - Math.floor(k / 2), wy + k, hex('#c6e6ee'));
  p.rect(wx + (ww >> 1), wy, 1, wh, TRIM);
  p.rect(wx, wy + (wh >> 1), ww, 1, TRIM);
  p.rect(wx - 2, wy + wh + 1, ww + 4, 4, hex('#8e5a30'));
  for (let k = 0; k < ww + 2; k += 2) p.set(wx - 1 + k, wy + wh, [hex('#e85a6a'), hex('#f6d040'), hex('#ffffff'), hex('#5aa04a')][(k >> 1) % 4]);
  // roof: the south slope (shingle rows) from the eave up to the ridge
  const eave = ground - 1 - Hh, ridgeY = eave - D - RISE + 4;
  for (let y = ridgeY; y <= eave + 2; y++) {
    const row = Math.floor((eave + 2 - y) / 4);
    for (let x = 1; x < PW - 1; x++) {
      const edge = (eave + 2 - y) % 4 === 0;
      const stag = ((x + (row & 1) * 4) % 8) === 0;
      let c = edge ? SHINGLE_DK : stag ? SHINGLE_DK : SHINGLE;
      if (!edge && (eave + 2 - y) % 4 === 3) c = SHINGLE_HI;
      p.set(x, y, c, x < 4 || x > PW - 5 ? 0.86 : 1);
    }
  }
  p.rect(1, ridgeY - 2, PW - 2, 3, RIDGE);
  p.rect(1, ridgeY - 2, PW - 2, 1, sh(RIDGE, 1.3));
  p.rect(1, eave + 3, PW - 2, 2, hex('#5a3a22'));                   // fascia
  // the sign over the eave
  const text = s.text ?? '小动物救助站';
  const bw = Math.min(PW - 6, 84), bh = 15, bx = Math.round((PW - bw) / 2), by = eave - 12;
  p.rect(bx - 1, by - 1, bw + 2, bh + 2, SIGN_EDGE);
  p.rect(bx, by, bw, bh, SIGN);
  p.rect(bx, by + bh - 2, bw, 2, hex('#ead9b0'));
  drawText(p, text, bx + bw / 2 + 5, by + bh / 2, SIGN_TEXT, hex('#f0c8b8'));
  paw(bx + 7, by + 8, SIGN_TEXT);
  // a lamp by the door
  p.rect(dx + dw + 3, eave + 6, 3, 5, hex('#3a3a3a'));
  p.set(dx + dw + 4, eave + 8, hex('#ffe08a'));
  p.outline();
  const x0 = s.x - w / 2, x1 = s.x + w / 2;
  return { parts: [part(p, PW / 2, ground, s.x, s.y, s.y)], solids: [[x0, s.y - d, x1, s.y]] };
}

/** The pen. */
function pen(s: CampusStructure): StructureArt {
  const w = s.w ?? 7.4, d = s.d ?? 5.4;
  const x0 = s.x - w / 2, x1 = s.x + w / 2, yN = s.y - d, yS = s.y;
  const gate0 = x0 + w * 0.36, gate1 = gate0 + 1.6;
  const parts: StructurePart[] = [], solids: Box[] = [];
  // straw floor, under everything that stands
  {
    const FW = Math.round(w * S), FH = Math.round(d * S);
    const f = new Pix(FW, FH);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const n = hash2(x, y, 41);
      const e = Math.min(x, y, FW - 1 - x, FH - 1 - y);
      if (e < 2 && hash2(x >> 1, y >> 1, 3) < 0.5) continue;           // a ragged edge into the grass
      f.set(x, y, n < 0.12 ? STRAW_DK : n > 0.9 ? STRAW_HI : STRAW);
      if (n > 0.965 && x + 2 < FW) { f.set(x + 1, y, STRAW_HI); f.set(x + 2, y, STRAW_HI); }    // straws
    }
    parts.push({ canvas: f.canvas(), x: Math.round(x0 * S), y: Math.round(yN * S), depth: -440 });
  }
  // fence: posts every metre, two rails; the side runs in 1 m pieces so things inside sort right
  const POST = hex('#9a6a3a'), POST_HI = hex('#c08a52'), RAIL = hex('#b07a46'), H = Math.round(0.95 * STRUCT_Z);
  const run = (ax: number, bx: number, y: number) => {
    const L = Math.round((bx - ax) * S);
    if (L <= 0) return;
    const q = new Pix(L + 4, H + 4);
    for (let x = 0; x <= L; x += 8) { q.rect(1 + x, 1, 3, H + 2, POST); q.rect(1 + x, 1, 1, H + 2, POST_HI); q.rect(1 + x, 0, 3, 1, POST_HI); }
    q.rect(1, 4, L + 2, 2, RAIL); q.rect(1, 4, L + 2, 1, POST_HI);
    q.rect(1, H - 2, L + 2, 2, RAIL);
    q.outline();
    parts.push(part(q, 1, H + 3, ax, y, y));
    solids.push([ax, y - 0.12, bx, y + 0.12]);
  };
  const side = (x: number) => {
    for (let y = yN; y < yS - 0.01; y += 1) {
      const y1 = Math.min(yS, y + 1);
      const q = new Pix(5, Math.round((y1 - y) * S * 0.6) + H + 3);
      const rows = q.h - H - 3;
      q.rect(1, 1, 3, q.h - 2, RAIL);
      q.rect(1, 1, 1, q.h - 2, POST_HI);
      for (let k = 0; k <= rows; k += 6) q.rect(0, 1 + k, 5, 3, POST);
      q.outline();
      parts.push(part(q, 2.5, q.h - 1, x, y1, y1));
      solids.push([x - 0.12, y, x + 0.12, y1]);
    }
  };
  run(x0, x1, yN);
  side(x0);
  side(x1);
  run(x0, gate0, yS);
  run(gate1, x1, yS);
  // a cat house (A-frame, round door) and a kennel (red roof, arched door)
  const house = (cx: number, cy: number, bw: number, wallC: RGB, roofC: RGB, round: boolean, label: string) => {
    const BW = Math.round(bw * S), WH = Math.round(bw * 0.55 * STRUCT_Z), RH = Math.round(bw * 0.5 * STRUCT_Z);
    const q = new Pix(BW + 6, WH + RH + 4);
    const g = WH + RH + 2;
    q.rect(3, g - WH, BW, WH, wallC);
    for (let x = 0; x < BW; x += 5) q.rect(3 + x, g - WH, 1, WH, sh(wallC, 0.82));
    // roof: a triangle gable facing the camera, overhanging the walls
    for (let y = 0; y < RH + 2; y++) {
      const half = Math.round(((y + 1) / (RH + 2)) * (BW / 2 + 3));
      q.rect(Math.round(3 + BW / 2 - half), g - WH - RH - 1 + y, half * 2, 1, y < 2 ? sh(roofC, 1.25) : y === RH + 1 ? sh(roofC, 0.75) : roofC);
    }
    const doorW = Math.round(BW * 0.42), doorH = Math.round(WH * 0.7), dx0 = Math.round(3 + BW / 2 - doorW / 2);
    for (let y = 0; y < doorH; y++) for (let x = 0; x < doorW; x++) {
      const u = (x + 0.5 - doorW / 2) / (doorW / 2), v = (doorH - y - 0.5) / doorH;
      if (round ? u * u + ((y + 0.5 - doorH * 0.55) / (doorH * 0.55)) ** 2 <= 1 : !(v > 0.7 && u * u + ((v - 0.7) / 0.3) ** 2 > 1)) q.set(dx0 + x, g - 1 - (doorH - 1 - y) - 1, hex('#2a1e18'));
    }
    if (label) { q.rect(Math.round(3 + BW / 2 - 5), g - WH + 1, 10, 4, SIGN); q.rect(Math.round(3 + BW / 2 - 3), g - WH + 2, 6, 1, SIGN_TEXT); }
    q.outline();
    parts.push(part(q, (BW + 6) / 2, g, cx, cy, cy));
    solids.push([cx - bw / 2, cy - bw * 0.6, cx + bw / 2, cy]);
  };
  house(x0 + 1.4, yN + 1.7, 1.1, hex('#e8c88a'), hex('#5a8ac8'), true, '');
  house(x1 - 1.5, yN + 1.9, 1.6, hex('#c89058'), hex('#c4473a'), false, 'name');
  // scratching post: a rope column with a cushioned top
  {
    const q = new Pix(12, 26);
    q.rect(4, 6, 4, 18, hex('#d8c08a'));
    for (let y = 6; y < 24; y += 2) q.rect(4, y, 4, 1, hex('#b89a62'));
    q.rect(1, 2, 10, 5, hex('#8a6ab0')); q.rect(1, 2, 10, 1, hex('#a88ad0'));
    q.rect(0, 23, 12, 3, hex('#8a6ab0'));
    q.outline();
    parts.push(part(q, 6, 25, x0 + 0.8, yS - 1.0, yS - 1.0));
    solids.push([x0 + 0.5, yS - 1.3, x0 + 1.1, yS - 0.9]);
  }
  // bowls: food (red) and water (blue)
  const bowl = (cx: number, cy: number, rim: RGB, fill: RGB) => {
    const q = new Pix(12, 7);
    q.rect(2, 1, 8, 2, fill); q.rect(1, 2, 10, 1, rim);
    q.rect(1, 3, 10, 2, rim); q.rect(2, 5, 8, 1, sh(rim, 0.75));
    q.set(3, 1, sh(fill, 1.2));
    q.outline();
    parts.push(part(q, 6, 6, cx, cy, cy));
  };
  bowl(s.x + 0.2, yN + 3.2, hex('#d8433a'), hex('#9a6a3a'));
  bowl(s.x + 1.1, yN + 3.2, hex('#3a7ad0'), hex('#9fd0e8'));
  return { parts, solids };
}

export const STATION_PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = { rescue_hut: hut, pet_pen: pen };
