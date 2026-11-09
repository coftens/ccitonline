/**
 * 第九批: small shop buildings in the dorm area (用户在截图上画的位置).
 *
 *   mini_mart   超市 — a one-storey shop with a glass front full of shelves, a red sign band, a striped awning, a drinks
 *               fridge and crates outside. x, y = south wall centre; w × d; h the wall height; text = the sign
 *   mart_front  a shop inside a building whose door faces east (西辅楼的超市): red lightbox sign on two posts by the door, a
 *               drinks fridge and crates. x, y = the sign's foot; w its width
 *   club_stall  社团招新展位 — art/clubs.ts (34 社团各一套 + 虚位以待 / 自定义). k = stall id; the stalls list sets text
 *               (header), v (colour of a custom club), club (preset id), pending
 *   sf_hut      顺丰快递 — a prefab parcel hut: panel walls, a dark sign band, a service window with parcels on the
 *               shelves behind, a metal door, boxes stacked outside
 *
 * Same 3/4 view and outline as the other structures (the south face and the flat roof above it).
 */
import type { CampusStructure } from '@cziu/shared';
import { clubBooth } from './clubs';
import { hash2, hex, type RGB } from './noise';
import { Pix, S, STRUCT_Z, drawText, part, type StructureArt } from './pix';

const sh = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Flat roof with a parapet, `D` px deep, its front edge at row `eave`. */
function flatRoof(p: Pix, x0: number, w: number, eave: number, D: number, roof: RGB, edge: RGB) {
  for (let y = eave - D; y < eave; y++) for (let x = x0; x < x0 + w; x++) {
    const n = hash2(x >> 1, y >> 1, 77);
    p.set(x, y, roof, 0.95 + 0.08 * n);
  }
  p.rect(x0, eave - D, w, 2, edge);
  p.rect(x0, eave - 2, w, 2, sh(edge, 0.85));
  p.rect(x0, eave - D, 2, D, edge);
  p.rect(x0 + w - 2, eave - D, 2, D, edge);
}

/** A crate of drink bottles. */
function crate(p: Pix, x: number, y: number, c: RGB) {
  p.rect(x, y - 6, 10, 6, c);
  p.rect(x, y - 6, 10, 1, sh(c, 1.3));
  for (let k = 1; k < 10; k += 3) p.rect(x + k, y - 9, 2, 3, hex('#7ac0e0'));
}

function miniMart(s: CampusStructure): StructureArt {
  const w = s.w ?? 6.8, d = s.d ?? 4.2, h = s.h ?? 3.4;
  const W = Math.round(w * S), Hh = Math.round(h * STRUCT_Z), D = Math.round(d * S * 0.6);
  const PW = W + 8;
  const ground = D + Hh + 8;
  const p = new Pix(PW, ground + 2);
  const fx = 4;
  // wall: white tiles
  for (let x = 0; x < W; x++) for (let z = 0; z < Hh; z++) {
    const tile = x % 8 === 0 || z % 6 === 0;
    p.set(fx + x, ground - 1 - z, tile ? hex('#d8d6d0') : hex('#f2f0ea'), 0.97 + 0.05 * hash2(x >> 2, z >> 2, 9));
  }
  p.rect(fx, ground - 3, W, 3, hex('#7a7e84'));
  p.rect(fx, ground - 3, W, 1, hex('#a4a8ae'));
  // sign band across the top
  const signH = Math.round(Hh * 0.27), signY = ground - Hh;
  p.rect(fx, signY, W, signH, hex('#d8352a'));
  p.rect(fx, signY, W, 1, hex('#ee6a5a'));
  p.rect(fx, signY + signH - 1, W, 1, hex('#9a2218'));
  drawText(p, s.text ?? '超市', fx + W / 2, signY + signH / 2, hex('#ffffff'), hex('#8a1a12'));
  // striped awning under the sign
  const awY = signY + signH, awH = 5;
  for (let x = 0; x < W; x++) for (let y = 0; y < awH; y++) p.set(fx + x, awY + y, (x >> 2) % 2 ? hex('#f4f0e6') : hex('#e04a3a'), y === awH - 1 ? 0.8 : 1);
  for (let x = 0; x < W; x += 4) p.set(fx + x + 2, awY + awH, (x >> 2) % 2 ? hex('#d8d2c4') : hex('#b83a2c'));
  // shop window (west 60 %): shelves of goods behind the glass
  const top = awY + awH + 2, bottom = ground - 4;
  const winW = Math.round(W * 0.58), wx = fx + 3;
  p.rect(wx - 1, top - 1, winW + 2, bottom - top + 2, hex('#5a5e66'));
  p.rect(wx, top, winW, bottom - top, hex('#bfe0ea'));
  const goods = [hex('#e85a4a'), hex('#f2c040'), hex('#4a9ad8'), hex('#5ab85a'), hex('#f08a3a'), hex('#c870c8'), hex('#ffffff')];
  for (let row = top + 3; row < bottom - 3; row += 6) {
    p.rect(wx + 1, row + 4, winW - 2, 1, hex('#8a8e96'));                   // shelf
    for (let x = wx + 2; x < wx + winW - 3; x += 3) {
      const g = goods[Math.floor(hash2(x, row, 3) * goods.length)];
      const gh = 2 + Math.floor(hash2(x, row, 5) * 3);
      p.rect(x, row + 4 - gh, 2, gh, g);
    }
  }
  for (let k = 0; k < bottom - top; k++) p.set(wx + winW - 4 - Math.floor(k / 2), top + k, hex('#e4f4f8'));     // glare
  p.rect(wx + Math.round(winW / 2), top, 1, bottom - top, hex('#5a5e66'));
  // glass door (east): two panels, handles, a 营业中 plate
  const dw = Math.round(W * 0.26), dx = fx + W - dw - 6;
  p.rect(dx - 1, top - 1, dw + 2, ground - 3 - top + 1, hex('#5a5e66'));
  p.rect(dx, top, dw, ground - 3 - top, hex('#9fcad8'));
  p.rect(dx + Math.round(dw / 2), top, 1, ground - 3 - top, hex('#5a5e66'));
  p.rect(dx + Math.round(dw / 2) - 3, top + 12, 1, 6, hex('#e8e8e8'));
  p.rect(dx + Math.round(dw / 2) + 2, top + 12, 1, 6, hex('#e8e8e8'));
  p.rect(dx + 3, top + 4, 8, 3, hex('#f2c040'));
  // outside: a drinks fridge by the door and a stack of crates
  const fr = dx - 12;
  p.rect(fr, ground - 24, 9, 22, hex('#2a6ad0'));
  p.rect(fr + 1, ground - 21, 7, 16, hex('#bfe6f6'));
  for (let y = ground - 20; y < ground - 6; y += 4) for (let x = fr + 2; x < fr + 7; x += 2) p.set(x, y, [hex('#e85a4a'), hex('#f2c040'), hex('#5ab85a')][((x + y) >> 1) % 3]);
  p.rect(fr, ground - 24, 9, 2, hex('#e8eef8'));
  crate(p, fx + W + 1 - 10, ground - 1, hex('#3a8a4a'));
  crate(p, fx + W + 1 - 10, ground - 7, hex('#d8a030'));
  // roof with a parapet and an AC unit
  const eave = signY;
  flatRoof(p, fx, W, eave, D, hex('#a8acb0'), hex('#d8dade'));
  p.rect(fx + W - 16, eave - D + 4, 10, 6, hex('#e8eaec'));
  p.rect(fx + W - 15, eave - D + 5, 4, 4, hex('#8a8e94'));
  p.outline();
  const x0 = s.x - w / 2, x1 = s.x + w / 2;
  return { parts: [part(p, PW / 2, ground, s.x, s.y, s.y)], solids: [[x0, s.y - d, x1, s.y]] };
}

function sfHut(s: CampusStructure): StructureArt {
  const w = s.w ?? 7, d = s.d ?? 3.2, h = s.h ?? 2.8;
  const W = Math.round(w * S), Hh = Math.round(h * STRUCT_Z), D = Math.round(d * S * 0.6);
  const PW = W + 20;
  const ground = D + Hh + 6;
  const p = new Pix(PW, ground + 2);
  const fx = 10;
  // prefab panels: light grey with seams every panel
  for (let x = 0; x < W; x++) for (let z = 0; z < Hh; z++) {
    const seam = x % 12 === 0;
    p.set(fx + x, ground - 1 - z, seam ? hex('#b8bcc0') : hex('#e2e4e6'), 0.97 + 0.05 * hash2(x >> 2, z >> 3, 21));
  }
  p.rect(fx, ground - 4, W, 4, hex('#3a3e44'));                          // dark skirting
  // sign band: charcoal with white lettering and a red tag
  const signH = Math.round(Hh * 0.3), signY = ground - Hh;
  p.rect(fx, signY, W, signH, hex('#26292c'));
  p.rect(fx, signY, W, 1, hex('#4a4e54'));
  p.rect(fx + 4, signY + 3, 4, signH - 6, hex('#d8302a'));
  drawText(p, s.text ?? '顺丰快递', fx + W / 2 + 3, signY + signH / 2, hex('#ffffff'));
  // service window with a counter: parcels on the shelves inside
  const top = signY + signH + 3;
  const ww = Math.round(W * 0.44), wx = fx + 8, wb = ground - 12;
  p.rect(wx - 1, top - 1, ww + 2, wb - top + 2, hex('#4a4e54'));
  p.rect(wx, top, ww, wb - top, hex('#3a3430'));
  for (let row = top + 2; row < wb - 2; row += 6) {
    p.rect(wx + 1, row + 4, ww - 2, 1, hex('#8a7a66'));
    for (let x = wx + 2; x < wx + ww - 4;) {
      const bw = 3 + Math.floor(hash2(x, row, 8) * 3), bh = 2 + Math.floor(hash2(x, row, 2) * 2);
      p.rect(x, row + 4 - bh, bw, bh, hash2(x, row, 4) < 0.2 ? hex('#f0ecdf') : hex('#c8945a'));
      p.set(x, row + 4 - bh, hex('#e0b07a'));
      x += bw + 1;
    }
  }
  p.rect(wx - 2, wb, ww + 4, 3, hex('#9aa0a6'));                         // counter
  p.rect(wx - 2, wb, ww + 4, 1, hex('#c8ced4'));
  // metal door with a small window
  const dw = 13, dx = fx + W - dw - 8;
  p.rect(dx - 1, top - 1, dw + 2, ground - 4 - top + 1, hex('#4a4e54'));
  p.rect(dx, top, dw, ground - 4 - top, hex('#8a949e'));
  p.rect(dx + 3, top + 3, dw - 6, 6, hex('#bfe0ea'));
  p.rect(dx + dw - 3, top + 14, 2, 2, hex('#e8e8e8'));
  // outside: stacked parcels (west) and a hand cart with boxes (east)
  const box = (x: number, y: number, bw: number, bh: number) => {
    p.rect(x, y - bh, bw, bh, hex('#c8945a'));
    p.rect(x, y - bh, bw, 1, hex('#e0b07a'));
    p.rect(x + Math.floor(bw / 2), y - bh, 1, bh, hex('#a8763e'));
  };
  box(1, ground - 1, 8, 6); box(2, ground - 7, 7, 5); box(1, ground - 12, 6, 4);
  const cx = fx + W + 2;
  p.rect(cx, ground - 3, 8, 2, hex('#3a3e44'));
  p.rect(cx + 7, ground - 16, 1, 14, hex('#3a3e44'));
  box(cx, ground - 3, 7, 6); box(cx + 1, ground - 9, 5, 4);
  // roof: dark, flat, a little overhang
  const eave = signY;
  flatRoof(p, fx - 1, W + 2, eave, D, hex('#5a6068'), hex('#7a828a'));
  p.rect(fx + 6, eave - D + 4, 9, 5, hex('#e8eaec'));                    // AC unit
  p.rect(fx + 7, eave - D + 5, 3, 3, hex('#8a8e94'));
  p.outline();
  const x0 = s.x - w / 2, x1 = s.x + w / 2;
  return { parts: [part(p, PW / 2, ground, s.x, s.y, s.y)], solids: [[x0, s.y - d, x1, s.y]] };
}

function martFront(s: CampusStructure): StructureArt {
  const w = s.w ?? 4.6, W = Math.round(w * S);
  const PW = W + 28, H = 64, ground = H - 2;
  const p = new Pix(PW, H);
  // the lightbox on two posts, its arrow pointing west at the door in the wall
  const sx = 2, top = ground - 44, bh = 16;
  p.rect(sx + 3, top + bh, 2, ground - top - bh, hex('#5a5e66'));
  p.rect(sx + W - 5, top + bh, 2, ground - top - bh, hex('#5a5e66'));
  p.rect(sx, top, W, bh, hex('#d8352a'));
  p.rect(sx, top, W, 1, hex('#ee6a5a'));
  p.rect(sx, top + bh - 1, W, 1, hex('#9a2218'));
  drawText(p, s.text ?? '超市', sx + W / 2 + 4, top + bh / 2, hex('#ffffff'), hex('#8a1a12'));
  for (let k = 0; k < 4; k++) p.rect(sx + 4 + k, top + bh / 2 - k, 1, 2 * k + 1, hex('#ffe08a'));
  // drinks fridge + crates east of the sign
  const fx = sx + W + 2;
  p.rect(fx, ground - 24, 10, 23, hex('#2a6ad0'));
  p.rect(fx + 1, ground - 21, 8, 17, hex('#bfe6f6'));
  for (let y = ground - 20; y < ground - 6; y += 4) for (let x = fx + 2; x < fx + 8; x += 2) p.set(x, y, [hex('#e85a4a'), hex('#f2c040'), hex('#5ab85a')][((x + y) >> 1) % 3]);
  p.rect(fx, ground - 24, 10, 2, hex('#e8eef8'));
  crate(p, fx + 12, ground - 1, hex('#3a8a4a'));
  crate(p, fx + 12, ground - 7, hex('#d8a030'));
  p.outline();
  return { parts: [part(p, sx + W / 2, ground, s.x, s.y, s.y)], solids: [[s.x + w / 2, s.y - 0.6, s.x + w / 2 + 1.5, s.y]] };
}

/** canopy colours a club can pick (index = structure v) */
export { CLUB_COLORS } from './clubs';

export const SHOP_PAINTERS: Record<string, (s: CampusStructure) => StructureArt> = { mini_mart: miniMart, sf_hut: sfHut, mart_front: martFront, club_stall: clubBooth };
