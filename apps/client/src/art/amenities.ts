/**
 * Everyday campus furniture by the doors (用户 11-03 学吉大宿舍: 快递柜、垃圾桶、花箱、单车棚), placed by the pipeline
 * along the wall beside dorm entrances. x, y = ground anchor (south edge centre), metres; w = length along the wall.
 *
 *   parcel_locker  快递柜: a bank of green steel lockers in mixed sizes round a touch-screen column, a little rain hood
 *   sort_bins      垃圾分类: four wheelie bins (可回收 blue, 有害 red, 厨余 green, 其他 grey) in front of a sign board
 *   bike_shed      单车棚: a corrugated polycarbonate roof on steel posts over a row of parked bikes
 *   notice_board   公告栏: glass notice case on posts (its notices come from the server, 策划案 §4.1)
 *   vending        自动售货机 beside a few busy doors
 */
import type { CampusStructure } from '@cziu/shared';
import { hash2, hex, type RGB } from './noise';
import { Pix, S, part, type StructureArt } from './pix';
import { zpx } from './terrain';

const LOCKER = hex('#4f8f6b'), LOCKER_DK = hex('#3c7356'), LOCKER_HI = hex('#6aa983');
const SCREEN = hex('#2a3340'), SCREEN_HI = hex('#5aa7d8'), HOOD = hex('#d9dcdc'), HOOD_DK = hex('#a9aeb0');
const BINS: RGB[] = [hex('#2f6fb5'), hex('#c8392f'), hex('#3d8f4a'), hex('#5d6166')];
const BOARD = hex('#f2f1ec'), BOARD_DK = hex('#c9c8c2'), POST = hex('#6f757a'), POST_HI = hex('#9aa1a6');
const ROOF = hex('#9fc8d6'), ROOF_DK = hex('#7eaabb'), ROOF_HI = hex('#c9e4ec'), STEEL = hex('#5d646b');
const TYRE = hex('#2c2f34'), SPOKE = hex('#9aa3ad');
const BIKE_FRAMES: RGB[] = [hex('#d9534a'), hex('#3d7cc4'), hex('#3a3f48'), hex('#e7b93c'), hex('#f2f2ee'), hex('#4f9a5c')];

/** 快递柜: w m long, 0.6 m deep, 2 m tall. */
function parcelLocker(s: CampusStructure): StructureArt {
  const W = Math.round((s.w ?? 3.6) * S), D = Math.round(0.6 * S), H = zpx(2.0), HOOD_Z = 3;
  const p = new Pix(W + 4, D + H + HOOD_Z + 3);
  const top = 1, front = top + D + HOOD_Z;
  // rain hood over the top, overhanging the front
  p.rect(1, top, W + 2, D + HOOD_Z, HOOD);
  p.rect(1, top + D + HOOD_Z - 1, W + 2, 1, HOOD_DK);
  // locker face: columns of doors, the screen column in the middle
  const cols = Math.max(3, Math.round(W / 9)), cwid = W / cols, mid = cols >> 1;
  for (let c = 0; c < cols; c++) {
    const x0 = Math.round(2 + c * cwid), x1 = Math.round(2 + (c + 1) * cwid);
    p.rect(x0, front, x1 - x0, H, LOCKER);
    p.rect(x0, front, 1, H, LOCKER_HI);
    p.rect(x1 - 1, front, 1, H, LOCKER_DK);
    if (c === mid) {
      p.rect(x0 + 2, front + 4, x1 - x0 - 4, 6, SCREEN);
      p.rect(x0 + 3, front + 5, x1 - x0 - 6, 3, SCREEN_HI);
      p.rect(x0 + 3, front + 12, x1 - x0 - 6, 2, SCREEN);                  // scanner + slot
      continue;
    }
    // doors in three sizes, a handle dot on each
    let y = front + 1, k = 0;
    while (y < front + H - 2) {
      const hh = [3, 4, 6][Math.floor(hash2(c, k, 7) * 3)];
      const y1 = Math.min(front + H - 2, y + hh);
      p.rect(x0 + 1, y1, x1 - x0 - 2, 1, LOCKER_DK);
      p.set(x1 - 3, y + ((y1 - y) >> 1), LOCKER_HI, 1.2);
      y = y1 + 1; k++;
    }
  }
  p.rect(2, front + H - 1, W, 1, LOCKER_DK, 0.8);                           // plinth
  p.outline();
  const x0 = s.x - (s.w ?? 3.6) / 2, x1 = s.x + (s.w ?? 3.6) / 2;
  return { parts: [part(p, (W + 4) / 2, front + H, s.x, s.y, s.y)], solids: [[x0, s.y - 0.6, x1, s.y]] };
}

/** 垃圾分类: four bins in a row in front of a white sign with the four colour bands. */
function sortBins(s: CampusStructure): StructureArt {
  const BW = 9, gap = 2, n = 4, W = n * BW + (n - 1) * gap, D = 8, H = zpx(1.0), SIGN = zpx(1.8);
  const p = new Pix(W + 6, SIGN + D + 4);
  const base = SIGN + D + 2;                                  // ground row of the bins' front
  // sign board on two posts behind the bins
  const sy = base - D - SIGN + 1;
  p.rect(2, sy, 1, SIGN, POST); p.rect(W + 3, sy, 1, SIGN, POST);
  p.rect(1, sy, W + 4, 9, BOARD);
  p.rect(1, sy + 8, W + 4, 1, BOARD_DK);
  BINS.forEach((c, i) => p.rect(3 + i * (BW + gap), sy + 2, BW - 1, 4, c));
  // bins: lid (top face), body, a white icon, wheels
  BINS.forEach((c, i) => {
    const x0 = 3 + i * (BW + gap), fy = base - H;
    p.rect(x0, fy - D + 3, BW, D - 3, c, 0.86);                // lid seen from above
    p.rect(x0, fy - D + 3, BW, 1, c, 1.1);
    p.rect(x0 + 2, fy - 2, BW - 4, 1, c, 0.7);                 // handle
    p.rect(x0, fy, BW, H, c);
    p.rect(x0, fy, 1, H, c, 1.12);
    p.rect(x0 + BW - 1, fy, 1, H, c, 0.8);
    p.rect(x0 + 3, fy + 3, 3, 3, BOARD);                       // the category pictogram
    p.set(x0 + 4, fy + 4, c);
    p.set(x0 + 1, base, TYRE); p.set(x0 + BW - 2, base, TYRE);
  });
  p.outline();
  const half = (W + 6) / 2 / S;
  return { parts: [part(p, (W + 6) / 2, base + 1, s.x, s.y, s.y)], solids: [[s.x - half, s.y - 0.6, s.x + half, s.y]] };
}

/** 单车棚: w m long, 2.4 m deep, roof 2.4 m up; bikes parked nose-in under it. */
function bikeShed(s: CampusStructure): StructureArt {
  const L = s.w ?? 9, W = Math.round(L * S), D = Math.round(2.4 * S), RZ = zpx(2.4);
  const p = new Pix(W + 4, D + RZ + 4);
  const g0 = RZ + 2;                    // ground row of the back posts
  const g1 = g0 + D;                    // ground row of the front posts
  // bikes: end-on, every 0.65 m, wheels touching the front row, a few missing
  for (let x = 4; x < W - 2; x += 10) {
    if (hash2(Math.round(s.x * 10) + x, Math.round(s.y), 3) < 0.15) continue;
    const c = BIKE_FRAMES[Math.floor(hash2(x, Math.round(s.x), 5) * BIKE_FRAMES.length)];
    const fy = g1 - 2;
    p.rect(x + 1, fy - 9, 2, 10, TYRE);                       // front wheel (end-on)
    p.rect(x, fy - 13, 4, 1, SPOKE);                           // handlebar
    p.rect(x + 1, fy - 12, 2, 3, c);                           // head tube
    p.rect(x + 1, fy - 18, 2, 6, c, 0.9);                      // frame running back
    p.rect(x, fy - 20, 4, 2, hex('#78503c'));                  // leather driver seat
    p.rect(x + 1, fy - 8, 1, 8, hex('#e9debd'));             // cream tyre stripe
    p.rect(x - 1, fy - 15, 6, 3, hex('#343436'));             // leather rear cushion
    p.rect(x, fy - 15, 4, 2, hex('#78503c'));
    p.rect(x, fy - 15, 4, 1, hex('#b98358'));
    p.rect(x - 1, fy - 12, 6, 2, hex('#b58f58'));            // woven basket
    p.rect(x - 1, fy - 12, 6, 1, hex('#e1c594'));
    p.rect(x - 1, fy - 10, 2, 1, SPOKE); p.rect(x + 3, fy - 10, 2, 1, SPOKE);
    p.rect(x + 1, fy - 24, 2, 5, TYRE, 0.9);                   // rear wheel top
  }
  // posts: back row full height, front row
  for (let x = 1; x < W + 2; x += Math.max(24, Math.round(W / Math.max(1, Math.round(L / 3))))) {
    p.rect(x, g0 - RZ, 2, RZ, STEEL);
    p.rect(x, g1 - RZ - 2, 2, RZ + 2, POST);
    p.rect(x, g1 - RZ - 2, 1, RZ + 2, POST_HI);
  }
  p.rect(W, g0 - RZ, 2, RZ, STEEL);
  p.rect(W, g1 - RZ - 2, 2, RZ + 2, POST);
  // roof: corrugated sheet sloping down to the front, a gutter along its edge
  for (let y = g0 - RZ - 2; y <= g1 - RZ - 2; y++) {
    for (let x = 0; x < W + 4; x++) {
      const r = x % 4;
      p.set(x, y, r === 0 ? ROOF_DK : r === 1 ? ROOF_HI : ROOF);
    }
  }
  p.rect(0, g1 - RZ - 1, W + 4, 2, STEEL);
  p.outline();
  return {
    parts: [part(p, (W + 4) / 2, g1, s.x, s.y, s.y)],
    solids: [[s.x - L / 2, s.y - 2.4, s.x + L / 2, s.y - 0.2]],
  };
}

const CORK = hex('#b98a55'), CORK_DK = hex('#9c7244'), FRAME = hex('#3f5f7a'), FRAME_HI = hex('#5f84a3'), GLASS_HI = hex('#e8f4fa');
const PAPER = [hex('#fbfaf3'), hex('#fff0b8'), hex('#d8ecff'), hex('#ffe0e6')];
const INK_ACCENT = [hex('#ea5415'), hex('#2f6fb5'), hex('#3d8f4a'), hex('#c8392f')];

/** 公告栏: a glass-fronted notice case on two posts under a little hood, posters pinned inside (2.4 m wide). */
function noticeBoard(s: CampusStructure): StructureArt {
  const L = s.w ?? 2.4, W = Math.round(L * S), D = 5, H = zpx(2.1), B0 = zpx(0.75);
  const p = new Pix(W + 4, D + H + 3);
  const g = D + H + 1;                       // ground row
  const top = g - H;                         // top of the hood's front
  // posts
  for (const x of [3, W - 1]) { p.rect(x, g - B0, 2, B0, POST); p.rect(x, g - B0, 1, B0, POST_HI); }
  // hood: its top face, then the front edge
  p.rect(1, top - D + 1, W + 2, D, FRAME_HI, 0.95);
  p.rect(1, top, W + 2, 2, FRAME);
  // the case: frame, cork, posters, glass glints
  const y0 = top + 2, y1 = g - B0;
  p.rect(2, y0, W, y1 - y0, FRAME);
  p.rect(3, y0 + 1, W - 2, y1 - y0 - 2, CORK);
  for (let x = 3; x < W + 1; x++) for (let y = y0 + 1; y < y1 - 1; y++) if (hash2(x, y, 31) < 0.12) p.set(x, y, CORK_DK);
  let x = 5, k = 0;
  while (x < W - 4) {
    const pw = 5 + Math.floor(hash2(k, Math.round(s.x), 2) * 3), ph = Math.min(y1 - y0 - 4, 6 + Math.floor(hash2(k, 9, 3) * 3));
    const py = y0 + 2 + Math.floor(hash2(k, 4, 5) * Math.max(1, y1 - y0 - 4 - ph));
    const c = PAPER[k % PAPER.length], a = INK_ACCENT[Math.floor(hash2(k, Math.round(s.y), 7) * INK_ACCENT.length)];
    p.rect(x, py, pw, ph, c);
    p.rect(x, py, pw, 2, a);                                  // the poster's coloured header
    for (let ly = py + 3; ly < py + ph - 1; ly += 2) p.rect(x + 1, ly, pw - 2 - (ly % 3), 1, c, 0.78);   // text lines
    p.set(x + (pw >> 1), py, hex('#d63b30'));                 // drawing pin
    x += pw + 2; k++;
  }
  // glass: two diagonal glints
  for (let i = 0; i < 4; i++) { p.set(6 + i, y0 + 1 + i, GLASS_HI, 1); p.set(W - 10 + i, y0 + 1 + i, GLASS_HI, 1); }
  p.rect(2, y1 - 1, W, 1, FRAME, 0.8);
  p.outline();
  return { parts: [part(p, (W + 4) / 2, g, s.x, s.y, s.y)], solids: [[s.x - L / 2, s.y - 0.4, s.x + L / 2, s.y]] };
}

const VEND_BODY = [hex('#c8392f'), hex('#2f6fb5'), hex('#eeeeea')];
const DRINK = [hex('#e8504a'), hex('#f2c14e'), hex('#58a65c'), hex('#3f7fb5'), hex('#f4f0e6'), hex('#8e6cc8'), hex('#2f3238')];

/** 自动售货机: 1 m wide, 0.8 m deep, 1.85 m tall; a lit window of drinks, the pay panel, the pickup slot. */
function vending(s: CampusStructure): StructureArt {
  const W = 16, D = 10, H = zpx(1.85);
  const body = VEND_BODY[(s.v ?? 0) % VEND_BODY.length];
  const p = new Pix(W + 2, D + H + 2);
  const g = D + H, top = g - H;
  p.rect(1, top - D + 1, W, D, body, 0.82);                // roof seen from above
  p.rect(1, top - D + 1, W, 1, body, 1.05);
  p.rect(1, top, W, H, body);
  p.rect(1, top, 1, H, body, 1.12);
  p.rect(W, top, 1, H, body, 0.78);
  // window: three shelves of drinks behind glass
  const wx = 3, ww = 9, wy = top + 2, wh = Math.round(H * 0.55);
  p.rect(wx, wy, ww, wh, hex('#dff1f7'));
  for (let r = 0; r < 3; r++) {
    const sy = wy + 1 + r * Math.floor(wh / 3);
    for (let c = 0; c < 4; c++) {
      const col = DRINK[Math.floor(hash2(c, r, Math.round(s.x * 3)) * DRINK.length)];
      p.rect(wx + 1 + c * 2, sy, 1, 2, col);
    }
    p.rect(wx, sy + 2, ww, 1, hex('#9fb4bd'));
  }
  p.set(wx + 1, wy, GLASS_HI); p.set(wx + 2, wy + 1, GLASS_HI);
  // pay panel: a little screen, the QR sticker, buttons
  p.rect(13, wy + 1, 2, 2, hex('#2a3340'));
  p.rect(13, wy + 4, 2, 2, hex('#fbfaf3'));
  p.set(13, wy + 7, hex('#f2c14e')); p.set(14, wy + 8, hex('#f2c14e'));
  // pickup slot + a brand strip
  p.rect(3, g - 4, 10, 3, hex('#23272c'));
  p.rect(3, wy + wh + 1, 11, 1, body, 0.7);
  p.outline();
  return { parts: [part(p, (W + 2) / 2, g, s.x, s.y, s.y)], solids: [[s.x - 0.5, s.y - 0.8, s.x + 0.5, s.y]] };
}

export const AMENITY_PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = {
  parcel_locker: parcelLocker, sort_bins: sortBins, bike_shed: bikeShed, notice_board: noticeBoard, vending,
};
