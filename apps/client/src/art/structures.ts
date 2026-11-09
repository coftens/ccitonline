/**
 * Landmark objects (gates, booths, statues, stones, sports gear), painted procedurally in the props' Stardew
 * style: flat colour blocks, light from the upper left, a dark 1 px outline. Heights use STRUCT_Z px per metre
 * (a bit taller than buildings' HEIGHT_SCALE so human-scale things read next to the 28 px player).
 *
 * Each painter returns sprite parts placed in world px (with their own depth) and collision boxes in metres.
 */
import type { CampusStructure } from '@cziu/shared';
import { hash2, hex } from './noise';
import { Pix, S, STRUCT_Z, box, drawText, part, type StructureArt } from './pix';
import { ENTRANCE_PAINTERS } from './entrances';
import { LANDSCAPE_PAINTERS } from './landscape';
import { AMENITY_PAINTERS } from './amenities';
import { STATION_PAINTERS } from './station';
import { SHOP_PAINTERS } from './shops';

export { STRUCT_FONT, structureText, type StructureArt, type StructurePart } from './pix';

// ------------------------------------------------------------------------------------------------ painters

/** 校名墙: long low white stone wall with the school name in red. */
function nameWall(s: CampusStructure): StructureArt {
  const w = s.w ?? 12, d = s.d ?? 1.2, h = s.h ?? 2.6;
  const W = Math.round(w * S), D = Math.round(d * S * 0.6), Hh = Math.round(h * STRUCT_Z);
  const p = new Pix(W + 2, D + Hh + 2);
  const front = box(p, 1, 1, W, D, Hh, hex('#e3dfd4'), hex('#f3f0e8'));
  // granite plinth + stone joints
  p.rect(1, front + Hh - 5, W, 5, hex('#8e8b85'));
  p.rect(1, front + Hh - 5, W, 1, hex('#a9a69f'));
  for (let x = 1 + 32; x < W; x += 48) for (let y = front + 2; y < front + Hh - 5; y++) p.set(x, y, hex('#dedad0'));
  drawText(p, s.text ?? '', 1 + W / 2, front + (Hh - 5) / 2 + 1, hex('#b3302a'), hex('#e0b7a8'));
  p.outline();
  return { parts: [part(p, (W + 2) / 2, D + Hh + 1, s.x, s.y, s.y)], solids: [[s.x - w / 2, s.y - d, s.x + w / 2, s.y]] };
}

/** 门卫亭: white box with a wrap-around window band and an overhanging flat roof. */
function guardBooth(s: CampusStructure): StructureArt {
  const w = s.w ?? 5, d = s.d ?? 4, h = s.h ?? 3.2;
  const W = Math.round(w * S), D = Math.round(d * S * 0.6), Hh = Math.round(h * STRUCT_Z), OV = 5;
  const p = new Pix(W + 2 * OV + 2, D + Hh + 10);
  const y0 = 5, fx = 1 + OV;
  const wall = hex('#f2f0ea'), glass = hex('#4f7591');
  // front wall
  p.rect(fx, y0 + D, W, Hh, wall);
  p.rect(fx, y0 + D + Hh - 3, W, 3, hex('#9b978f'));
  for (let x = fx + 3; x < fx + W - 3; x++) for (let z = 12; z < Hh - 6; z++) {
    const c = ((x - fx) % 12) < 2 ? hex('#d7dadc') : glass;
    p.set(x, y0 + D + Hh - z, c, ((x + z) % 13 < 2 ? 1.35 : 1) * (z > Hh - 9 ? 0.85 : 1));
  }
  // door
  const dx = fx + Math.round(W * 0.3);
  p.rect(dx, y0 + D + 6, 14, Hh - 9, hex('#3d5a70'));
  p.rect(dx, y0 + D + 6, 14, 1, hex('#d7dadc'));
  p.rect(dx + 6, y0 + D + 6, 1, Hh - 9, hex('#d7dadc'));
  // roof slab with overhang, fascia, top
  p.rect(1, y0 - 4, W + 2 * OV, D + 4, hex('#dfe2e4'));
  p.rect(1, y0 - 4, W + 2 * OV, 1, hex('#f6f7f8'));
  p.rect(1, y0 + D, W + 2 * OV, 4, hex('#7d858c'));
  p.rect(1, y0 + D + 4, W + 2 * OV, 1, hex('#5c636a'));
  // little blue sign plate
  p.rect(fx + W - 26, y0 + D + 7, 20, 5, hex('#2f5d9e'));
  p.rect(fx + W - 24, y0 + D + 9, 16, 1, hex('#f2f2f2'));
  p.outline();
  return { parts: [part(p, p.w / 2, y0 + D + Hh, s.x, s.y, s.y)], solids: [[s.x - w / 2, s.y - d, s.x + w / 2, s.y]] };
}

/** 圆形门岗: round glass cabin under a big flat disc canopy (two parts so walking under the canopy sorts right). */
function roundBooth(s: CampusStructure): StructureArt {
  const R = Math.round(((s.w ?? 7) / 2) * S), r = Math.round(2.2 * S);
  const Hc = Math.round(3.0 * STRUCT_Z), Hk = Math.round(6.0 * STRUCT_Z), FAS = 6;
  // cabin: cylinder of radius r seen from the south
  const c = new Pix(2 * r + 3, r * 2 + Hc + 3);
  const cy0 = 1 + Hc; // row of the disc centre's north edge offset
  for (let x = -r; x <= r; x++) {
    const ys = Math.sqrt(r * r - x * x);
    const lit = 1.08 - ((x + r) / (2 * r)) * 0.3;
    // roof disc of the cabin
    for (let y = -ys; y <= ys; y++) c.set(r + 1 + x, cy0 + r + y - Hc, hex('#cfd3d6'), lit);
    for (let z = 0; z < Hc; z++) {
      const sy = cy0 + r + ys - z;
      let col = hex('#eef0f0');
      if (z > 8 && z < Hc - 5) col = (Math.round(x + r) % 9 < 2) ? hex('#d9dcde') : hex('#4d8a8a');
      if (z < 3) col = hex('#8e9294');
      const door = x > -9 && x < 5 && z < Hc - 7;
      c.set(r + 1 + x, sy, door && z >= 3 ? hex('#2f5a5c') : col, lit * ((x * 3 + z) % 17 < 2 && z > 8 ? 1.3 : 1));
    }
  }
  c.outline();
  // canopy disc at height Hk with a fascia on its south rim
  const k = new Pix(2 * R + 3, 2 * R + FAS + 3);
  for (let x = -R; x <= R; x++) {
    const ys = Math.sqrt(R * R - x * x);
    for (let y = -ys; y <= ys; y++) {
      const rr = Math.hypot(x, y);
      const col = rr > R - 4 ? hex('#f5f6f6') : Math.abs(rr - R * 0.62) < 1 ? hex('#c5cacd') : hex('#dcdfe1');
      k.set(R + 1 + x, R + 1 + y, col, 1 + (hash2(x >> 2, Math.round(y) >> 2, 3) - 0.5) * 0.03);
    }
    for (let f = 1; f <= FAS; f++) k.set(R + 1 + x, R + 1 + ys + f, f > FAS - 2 ? hex('#7d858c') : hex('#e9ebec'), f > FAS - 2 ? 1 : 0.95);
  }
  k.outline();
  return {
    parts: [
      part(c, r + 1, cy0 + 2 * r, s.x, s.y + 2.2, s.y + 2.2),
      { canvas: k.canvas(), x: Math.round(s.x * S - R - 1), y: Math.round(s.y * S - R - 1 - Hk), depth: Math.round((s.y + R / S) * S) },
    ],
    solids: [[s.x - 2, s.y - 2, s.x + 2, s.y + 2]],
  };
}

/** 电动伸缩门 (folded): aluminium lattice on wheels with the motor head at one end. */
function gateSlider(s: CampusStructure): StructureArt {
  const w = s.w ?? 4.5;
  const L = Math.round(w * S), Hh = Math.round(1.6 * STRUCT_Z);
  const p = new Pix(L + 4, Hh + 10);
  const base = Hh + 6, light = hex('#d4d9de'), dark = hex('#8d959c');
  for (let x = 0; x < L; x++) {
    const ph = x % 8;
    for (let z = 2; z < Hh - 2; z++) {
      const a = Math.round((ph / 8) * (Hh - 4)), b = Math.round(((8 - ph) / 8) * (Hh - 4));
      if (z - 2 === a) p.set(2 + x, base - z, light);
      else if (z - 2 === b) p.set(2 + x, base - z, dark);
    }
    p.set(2 + x, base - Hh + 1, light, 1.05); p.set(2 + x, base - Hh + 2, dark);
    p.set(2 + x, base - 2, dark); p.set(2 + x, base - 1, light, 0.8);
    if (x % 8 === 3) { p.set(2 + x, base, hex('#3a3f48')); p.set(3 + x, base, hex('#3a3f48')); }
  }
  // motor head
  const hx = s.v ? L - 8 : 0;
  p.rect(2 + hx, base - Hh - 4, 10, Hh + 4, hex('#b7c3cc'));
  p.rect(2 + hx, base - Hh - 4, 10, 2, hex('#e6ecf0'));
  p.rect(4 + hx, base - Hh + 3, 6, 3, hex('#1f2a33'));
  p.rect(5 + hx, base - Hh + 4, 3, 1, hex('#e04a3a'));
  p.outline();
  return { parts: [part(p, p.w / 2, base, s.x, s.y, s.y)], solids: [[s.x - w / 2, s.y - 0.4, s.x + w / 2, s.y]] };
}

/** 道闸: yellow-topped cabinet with its striped arm raised. */
function barrier(s: CampusStructure): StructureArt {
  const w = s.w ?? 5;
  const len = Math.round(w * STRUCT_Z * 0.9);
  const ang = (80 * Math.PI) / 180, dir = s.v ? -1 : 1;
  const W = Math.round(Math.cos(ang) * len) + 16, Hh = Math.round(Math.sin(ang) * len) + 18;
  const p = new Pix(W + 8, Hh + 4);
  const px = s.v ? W - 2 : 6, base = Hh + 2;
  // arm (two px thick, red/white stripes)
  const tx = px + 3, ty = base - 14;
  for (let i = 0; i <= len; i++) {
    const x = tx + Math.cos(ang) * i * dir, y = ty - Math.sin(ang) * i;
    const c = Math.floor(i / 6) % 2 ? hex('#d8393a') : hex('#f4f4f4');
    p.set(x, y, c); p.set(x + 1, y, c, 0.85);
  }
  // cabinet
  p.rect(px, base - 13, 7, 13, hex('#eef0f0'));
  p.rect(px, base - 13, 7, 3, hex('#e8b93a'));
  p.rect(px + 5, base - 12, 1, 11, hex('#c9cdcf'));
  p.set(px + 2, base - 8, hex('#e04a3a')); p.set(px + 3, base - 8, hex('#e04a3a'));
  p.outline();
  const cx = s.x + (s.v ? w / 2 : -w / 2);
  return { parts: [part(p, px + 3, base, cx, s.y, s.y)], solids: [[cx - 0.3, s.y - 0.4, cx + 0.3, s.y]] };
}

/**
 * 刘国钧先生像 (实拍): a white marble figure in a suit — right hand at the chest, the left hanging with a book — on a
 * rough white rock, and east of it a big inscribed stone: columns of red characters, the name column at its right
 * edge, carved relief along its foot.
 */
function statue(s: CampusStructure): StructureArt {
  const W = 100, GY = 72, FX = 22;
  const p = new Pix(W, GY + 3);
  const M0 = hex('#f6f5f1'), M1 = hex('#e1dfd9'), M2 = hex('#bdbab2'), M3 = hex('#97938a');
  // lit from the upper left: lighter west of the figure's axis
  const marble = (x: number, y: number, k = 1) => p.set(x, y, x < FX - 2 ? M0 : x > FX + 4 ? M2 : M1, k);
  // the inscribed stone, behind and east
  const top: number[] = [];
  for (let x = 44; x < 98; x++) {
    const u = (x - 71) / 27;
    top.push(Math.round(GY - 31 - 4 * Math.sqrt(Math.max(0, 1 - u * u)) + 6 * u * u * u * u + 1.5 * Math.sin(x * 0.7)));
  }
  for (let x = 44; x < 98; x++) for (let y = top[x - 44]; y <= GY; y++) {
    const edge = y - top[x - 44] < 2, relief = y > GY - 8;
    const c = edge ? M0 : relief ? (hash2(x >> 1, y >> 1, 5) > 0.55 ? M3 : M2) : x > 92 ? M2 : M1;
    p.set(x, y, c, 1 + (hash2(x, y, 9) - 0.5) * 0.04);
  }
  const red = hex('#c0392b');
  for (let col = 0; col < 12; col++) {                         // the text: 12 columns of small red characters
    const x = 50 + col * 3;
    for (let y = top[x - 44] + 6; y < GY - 11; y++) if (hash2(col, y >> 1, 31) > 0.3 && (y & 1) === 0) p.set(x, y, red, 0.9);
  }
  for (let k = 0; k < 5; k++) {                                // 劉國鈞先生: bigger, at the right edge
    const y = top[89 - 44] + 4 + k * 5;
    p.rect(88, y, 3, 1, red); p.rect(89, y, 1, 4, red); p.set(87, y + 2, red); p.set(91, y + 3, red);
  }
  // the rock the figure stands on
  for (let x = FX - 13; x <= FX + 13; x++) {
    const t0 = GY - 9 + Math.round(2 * Math.sin(x * 0.9) + Math.abs(x - FX) * 0.15);
    for (let y = t0; y <= GY; y++) p.set(x, y, y === t0 ? M0 : x > FX + 6 ? M3 : M2, 1 + (hash2(x, y, 3) - 0.5) * 0.08);
  }
  // legs and shoes
  for (let y = 49; y < 63; y++) for (let x = -6; x <= 6; x++) if (x !== 0) marble(FX + x, y, x === 1 ? 0.88 : 1);
  p.rect(FX - 7, 62, 6, 2, M2); p.rect(FX + 1, 62, 6, 2, M3);
  // jacket: shoulders to the hip, lapels in a V, the shirt in between
  for (let y = 26; y < 50; y++) {
    const half = y < 28 ? 7 + (y - 26) : 9 - Math.round((y - 28) / 14);
    for (let x = -half; x <= half; x++) marble(FX + x, y);
  }
  for (let y = 26; y < 37; y++) {
    const d = Math.round((36 - y) * 0.35);
    p.set(FX - d - 1, y, M3); p.set(FX + d + 1, y, M3);
    for (let x = -d; x <= d; x++) p.set(FX + x, y, M0);
  }
  for (const y of [39, 43]) p.set(FX + 1, y, M3);
  p.rect(FX - 8, 49, 17, 1, M2);
  // arms: the left (viewer's left) hangs and holds a book; the right is bent, hand at the chest
  for (let y = 27; y < 46; y++) { marble(FX - 10, y, 1.02); marble(FX - 9, y, 0.95); p.set(FX - 8, y, M2); }
  p.rect(FX - 15, 43, 5, 10, M1); p.rect(FX - 15, 43, 1, 10, M0); p.rect(FX - 11, 43, 1, 10, M2);
  for (let y = 27; y < 38; y++) { marble(FX + 9, y); marble(FX + 10, y, 0.9); }
  for (let x = FX + 2; x <= FX + 10; x++) { marble(x, 37); marble(x, 38); p.set(x, 39, M3); }
  p.rect(FX, 36, 3, 4, M0);
  // head: short hair, face, neck
  for (let y = 12; y < 25; y++) for (let x = -5; x <= 5; x++) {
    if (Math.hypot(x, (y - 18) * 0.85) > 5.2) continue;
    p.set(FX + x, y, y < 15 ? M2 : x > 2 ? M1 : M0);
  }
  p.set(FX - 2, 18, M3); p.set(FX + 2, 18, M3); p.rect(FX - 1, 21, 3, 1, M2);
  p.rect(FX - 2, 24, 5, 2, M1);
  p.outline(hex('#5c5a55'));
  return {
    parts: [part(p, FX, GY, s.x, s.y, s.y)],
    solids: [[s.x - 0.9, s.y - 0.8, s.x + 0.9, s.y], [s.x + (44 - FX) / S, s.y - 0.9, s.x + (98 - FX) / S, s.y - 0.1]],
  };
}

/** 留言石: a big faceted boulder with red brush characters in two columns. */
function stone(s: CampusStructure): StructureArt {
  const w = s.w ?? 3.4, h = s.h ?? 2;
  const W = Math.round(w * S), Hh = Math.round(h * STRUCT_Z) + 14;
  const p = new Pix(W + 4, Hh + 4);
  const body = hex('#b4a891'), lite = hex('#d8cdb4'), dark = hex('#8a7f6b');
  const top: number[] = [];
  for (let x = 0; x < W; x++) {
    const u = (x - W * 0.42) / (W * 0.55);
    const bump = 0.12 * Math.sin(x * 0.17 + 1) + 0.06 * Math.sin(x * 0.53);
    top.push(Math.round(Hh - Math.max(0.15, Math.sqrt(Math.max(0, 1 - u * u)) * (0.92 + bump)) * Hh));
  }
  for (let x = 0; x < W; x++) for (let y = top[x]; y < Hh; y++) {
    const t = (y - top[x]) / Math.max(1, Hh - top[x]);
    // chunky facets: light upper-left plane, mid front, dark lower-right
    const facet = x / W * 0.9 + t * 0.6 + (hash2(x >> 3, y >> 3, 41) - 0.5) * 0.25;
    const c = y - top[x] < 2 || facet < 0.35 ? lite : facet > 1.0 ? dark : body;
    p.set(2 + x, 2 + y, c, 1 + (hash2(x, y, 7) - 0.5) * 0.05);
  }
  for (let i = 0; i < 4; i++) {
    let x = W * (0.15 + i * 0.22), y = top[Math.round(W * (0.15 + i * 0.22))] + 3;
    for (let k = 0; k < 8; k++) { p.set(2 + x, 2 + y, dark, 0.8); x += hash2(i, k, 2) > 0.55 ? 1 : 0; y += 1; }
  }
  // inscription: 2 columns × 3 brush glyphs, read top→bottom, right→left
  const red = hex('#b8322a');
  for (let col = 0; col < 2; col++) for (let k = 0; k < 3; k++) {
    const gx = Math.round(W * 0.52) - col * 11, gy = Math.round(Hh * 0.32) + k * 9;
    for (let n = 0; n < 4; n++) {
      const r = hash2(col * 7 + k, n, 19), r2 = hash2(col * 7 + k, n, 23);
      if (r < 0.5) for (let x = 0; x < 6; x++) p.set(2 + gx + x, 2 + gy + Math.round(r2 * 6), red);
      else for (let y = 0; y < 7; y++) p.set(2 + gx + Math.round(r2 * 5), 2 + gy + y, red);
    }
  }
  p.outline();
  return { parts: [part(p, (W + 4) / 2, Hh + 2, s.x, s.y, s.y)], solids: [[s.x - w / 2 + 0.3, s.y - 1.4, s.x + w / 2 - 0.3, s.y]] };
}

/** 奠基石: polished granite block on a low base with red characters. */
function plinthStone(s: CampusStructure): StructureArt {
  const w = s.w ?? 2.6, h = s.h ?? 1.6;
  const W = Math.round(w * S), Hh = Math.round(h * STRUCT_Z), D = 9;
  const p = new Pix(W + 10, Hh + D + 8);
  box(p, 1, Hh + D - 3, W + 8, 5, 4, hex('#9a9893'), hex('#7b7975'));
  const front = box(p, 5, 1, W, D, Hh - 2, hex('#6d6b68'), hex('#55534f'));
  for (let x = 5; x < 5 + W; x += 3) p.set(x + ((x >> 2) % 2), front + 2, hex('#7a7874'));
  drawText(p, s.text ?? '', 5 + W / 2, front + (Hh - 2) / 2, hex('#d7413a'));
  p.outline();
  return { parts: [part(p, p.w / 2, Hh + D + 6, s.x, s.y, s.y)], solids: [[s.x - w / 2 - 0.3, s.y - 0.9, s.x + w / 2 + 0.3, s.y]] };
}

/** Basketball hoop on a pole; a = direction the board faces (radians, y south). */
function hoop(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI / 2;
  const fx = Math.cos(a), fy = Math.sin(a);
  const reach = 1.25;                                  // board is this far in front of the pole
  const by = s.y + fy * reach;                       // board ground row
  const poleH = Math.round(3.3 * STRUCT_Z), boardZ = Math.round(2.9 * STRUCT_Z), BH = 13;
  const side = Math.abs(fx) > Math.abs(fy);
  const p = new Pix(48, 80);
  const ox = 24, oy = 72;                              // canvas px of the pole base
  const dxp = Math.round(fx * reach * S), dyp = Math.round(fy * reach * S);
  const pole = hex('#3b4f7a'), white = hex('#f6f6f2'), red = hex('#e0612f');
  const drawPole = () => {
    p.rect(ox - 1, oy - poleH, 3, poleH, pole);
    p.rect(ox - 1, oy - poleH, 1, poleH, pole, 1.25);
    p.rect(ox - 4, oy - 2, 9, 2, hex('#2c3b5e'));
    // arm to the board
    p.line(ox, oy - poleH, ox + dxp, oy - poleH + dyp, pole);
  };
  const drawBoard = (front: boolean) => {
    const cx = ox + dxp, cy = oy + dyp - boardZ;
    if (side) {
      p.rect(cx - 1, cy - BH, 3, BH, white);
      p.line(cx, cy - 3, cx + Math.sign(fx) * 7, cy - 3, red);
      p.line(cx + Math.sign(fx) * 2, cy - 2, cx + Math.sign(fx) * 6, cy + 3, white, 0.85);
      return;
    }
    p.rect(cx - 14, cy - BH, 29, BH, white);
    if (front) {
      p.rect(cx - 14, cy - BH, 29, 1, hex('#d0d3d6'));
      p.rect(cx - 5, cy - 8, 11, 1, red); p.rect(cx - 5, cy - 8, 1, 6, red); p.rect(cx + 5, cy - 8, 1, 6, red);
      // rim + net in front of the board
      for (let x = -4; x <= 4; x++) { p.set(cx + x, cy, red); p.set(cx + x, cy + 2, red, 0.85); }
      for (let x = -3; x <= 3; x += 2) p.line(cx + x, cy + 3, cx + x * 0.6, cy + 8, white, 0.9);
    } else {
      p.rect(cx - 14, cy - BH, 29, BH, hex('#c9ccd0'));
      p.rect(cx - 14, cy - BH + 2, 29, 1, hex('#aeb2b6'));
    }
  };
  if (fy > 0 && !side) { drawPole(); drawBoard(true); }    // board south of the pole, facing the viewer
  else { drawBoard(false); drawPole(); }
  p.outline();
  const depth = Math.max(s.y, by);
  return { parts: [part(p, ox, oy, s.x, s.y, depth)], solids: [[s.x - 0.35, s.y - 0.35, s.x + 0.35, s.y + 0.35]] };
}

/** Soccer goal on the goal line, net behind it; a = direction the goal faces (into the field). */
function goal(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI / 2;
  const fx = Math.cos(a), fy = Math.sin(a);
  const half = (s.w ?? 7.32) / 2, H = Math.round(2.44 * STRUCT_Z), back = 1.8;
  const white = hex('#f6f6f2'), net = hex('#dfe6e6');
  const side = Math.abs(fx) > Math.abs(fy);
  if (side) {
    // seen from the side: two posts overlap; draw the profile
    const W = Math.round(back * S) + 6, Hh = H + Math.round(half * 2 * S) + 6;
    const p = new Pix(W, Hh);
    const fxp = fx < 0 ? W - 3 : 2, bxp = fx < 0 ? 2 : W - 3;
    p.line(fxp, Hh - 2, fxp, Hh - 2 - H, white);
    p.line(fxp, Hh - 2 - H, bxp, Hh - 2 - H * 0.6, white, 0.9);
    p.line(bxp, Hh - 2 - H * 0.6, bxp, Hh - 2, white, 0.9);
    p.outline();
    return { parts: [part(p, fxp, Hh - 2, s.x, s.y + half, s.y + half)], solids: [] };
  }
  const W = Math.round(half * 2 * S) + 4;
  const backPx = Math.round(back * S);
  const p = new Pix(W, H + backPx + 8);
  const gy = H + backPx + 4;                            // goal line row when the net is north
  const netNorth = fy > 0;
  const lineY = netNorth ? gy : H + 4;
  const backY = netNorth ? gy - backPx : H + 4 + backPx;
  // frame: posts + crossbar on the goal line, back bar on the ground; outlined before the net goes in
  p.rect(2, lineY - H, 2, H, white); p.rect(W - 4, lineY - H, 2, H, white);
  p.rect(2, lineY - H, W - 4, 2, white);
  p.rect(2, backY - 1, W - 4, 1, white, 0.85);
  p.outline();
  // net mesh between the frame and the back bar (sparse, no outline)
  const y0 = Math.min(lineY, backY) - H, y1 = Math.max(lineY, backY);
  for (let x = 4; x < W - 4; x++) for (let y = y0 + 2; y < y1; y++) {
    if (p.filled(x, y)) continue;
    if ((x + y) % 5 === 0 || (x - y + 500) % 5 === 0) p.set(x, y, net, 0.9 + ((y - y0) / (y1 - y0)) * 0.08);
  }
  const top = netNorth ? gy : H + 4;
  return {
    parts: [part(p, W / 2, top, s.x, s.y, netNorth ? s.y : s.y + back)],
    solids: [[s.x - half - 0.2, s.y - 0.2, s.x - half + 0.2, s.y + 0.2], [s.x + half - 0.2, s.y - 0.2, s.x + half + 0.2, s.y + 0.2]],
  };
}

/** Tennis net across the court centre (a = court long axis). */
function net(s: CampusStructure): StructureArt {
  const a = s.a ?? Math.PI / 2;
  const across = Math.abs(Math.sin(a)) > Math.abs(Math.cos(a)); // court runs north–south → net runs east–west
  const w = s.w ?? 12, H = Math.round(1.07 * STRUCT_Z);
  if (!across) {
    const L = Math.round(w * S);
    const p = new Pix(8, L + H + 6);
    p.rect(3, 2, 2, L, hex('#2f3a33'));
    p.rect(3, 2, 1, L, hex('#f4f4f0'));
    p.outline();
    return { parts: [part(p, 4, L + 4, s.x, s.y + w / 2, s.y + w / 2)], solids: [] };
  }
  const L = Math.round(w * S);
  const p = new Pix(L + 4, H + 6);
  for (let x = 2; x < L + 2; x++) for (let z = 1; z < H; z++) {
    if ((x + z) % 3 === 0) p.set(x, H + 3 - z, hex('#2f3a33'));
  }
  p.rect(2, 3, L, 2, hex('#f4f4f0'));
  p.rect(1, 2, 2, H + 2, hex('#3b4f45')); p.rect(L + 1, 2, 2, H + 2, hex('#3b4f45'));
  p.outline();
  return {
    parts: [part(p, (L + 4) / 2, H + 3, s.x, s.y, s.y)],
    solids: [[s.x - w / 2 - 0.2, s.y - 0.15, s.x - w / 2 + 0.2, s.y + 0.15], [s.x + w / 2 - 0.2, s.y - 0.15, s.x + w / 2 + 0.2, s.y + 0.15]],
  };
}

const PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = {
  name_wall: nameWall, guard_booth: guardBooth, round_booth: roundBooth, gate_slider: gateSlider, barrier,
  statue, stone, plinth_stone: plinthStone, hoop, goal, net, ...ENTRANCE_PAINTERS, ...LANDSCAPE_PAINTERS, ...AMENITY_PAINTERS, ...STATION_PAINTERS, ...SHOP_PAINTERS,
};

export function paintStructure(s: CampusStructure): StructureArt | null {
  const f = PAINTERS[s.t];
  return f ? f(s) : null;
}
