/**
 * 七不思议: the props of a run and the icons of its items, painted once per kind. Same outline and top-left light as the
 * rest of the game, but dirtier: wet highlights on blood, soot, stains, things slightly wrong.
 */
import { hash2, hex, type RGB } from './noise';
import { Pix, drawText } from './pix';
import { CHAR_H, CHAR_W } from './character';
import { buildAvatarSheet } from './avatars';
import { sceneProp } from './wonderScenes';

const c = hex;
const B0 = c('#2a0505'), B1 = c('#560a0a'), B2 = c('#8a1212'), B3 = c('#b82020'), WET = c('#e86a5a');
const K0 = c('#0b0a0d'), K1 = c('#1c1a1f'), K2 = c('#34313a');
const SKIN0 = c('#6e5a48'), SKIN1 = c('#a08a70'), SKIN2 = c('#cdb79a'), SKIN3 = c('#e6d6bc');
const PAPER0 = c('#8e8263'), PAPER1 = c('#c9bd98'), PAPER2 = c('#e8dfc2');
const ST0 = c('#4a4e56'), ST1 = c('#7d838c'), ST2 = c('#b4bac2'), ST3 = c('#e6ecf2');
const RUST = c('#7a4422');

export const HORROR_W = 24, HORROR_H = 40, HORROR_FRAMES = 16;

/** Purpose-drawn silhouettes: joints, apron and cleaver, chalk coat, scorched uniform. */
export function paintChaser(look: string, direction = 0, frame = 0): HTMLCanvasElement {
  const p = new Pix(HORROR_W, HORROR_H), side = direction === 1 || direction === 2, back = direction === 3;
  const step = frame % 2 ? (frame === 1 ? -1 : 1) : 0, bob = frame % 2 ? 1 : 0;
  const dummy = look === 'dummy', chef = look === 'chef', seventh = look === 'seventh';
  const cloth = dummy ? SKIN2 : chef ? PAPER2 : seventh ? c('#344550') : K2;
  const shade = dummy ? SKIN0 : chef ? PAPER0 : seventh ? c('#192a36') : K1;
  const skin = seventh ? c('#77746b') : dummy ? SKIN3 : SKIN1;
  const x = side ? 9 : 6, width = side ? 7 : 12;
  p.rect(8, 29, 3, 7 + step, shade); p.rect(14, 29, 3, 7 - step, cloth);
  p.rect(7, 36 + step, 5, 2, K0); p.rect(13, 36 - step, 6, 2, K0);
  p.rect(x, 14 + bob, width, 17, cloth); p.rect(x, 14 + bob, 2, 17, shade);
  p.rect(10, 12 + bob, 4, 3, skin); p.rect(8, 4 + bob, 9, 9, skin);
  p.rect(8, 4 + bob, 2, 9, SKIN0);
  p.rect(x - 2, 16 + bob, 2, 13 - step, shade); p.rect(x + width, 16 + bob, 2, 12 + step, cloth);
  p.rect(x - 2, 28 + bob - step, 2, 3, seventh ? K0 : skin); p.rect(x + width, 27 + bob + step, 2, 3, skin);
  if (!dummy) { p.rect(7, 3 + bob, 11, 3, K0); p.rect(back ? 8 : 15, 6 + bob, 2, back ? 7 : 4, K0); }
  if (!back) {
    p.rect(side ? 8 : 10, 8 + bob, 2, 1, K0); if (!side) p.rect(14, 8 + bob, 2, 1, K0);
    p.rect(11, 11 + bob, 4, 1, dummy ? SKIN0 : B1);
    if (seventh || look === 'eyes') { p.set(10, 8 + bob, B3); if (!side) p.set(15, 8 + bob, B3); }
  }
  if (dummy) {
    p.line(12, 15, 12, 29, SKIN0); p.line(x, 22, x + width - 1, 22, SKIN0);
    for (const [jx, jy] of [[7, 16], [18, 16], [6, 24], [19, 24], [9, 32], [15, 32]]) { p.rect(jx, jy + bob, 2, 2, ST0); p.set(jx, jy + bob, ST2); }
    if (!back) { p.rect(10, 17 + bob, 5, 4, K1); p.line(13, 13, 15, 19, B1); }
  } else if (chef) {
    p.rect(6, 1 + bob, 13, 3, PAPER2); p.rect(8, 4 + bob, 9, 1, PAPER0);
    if (!back) { p.rect(8, 16 + bob, 8, 14, PAPER1); pool(p, 12, 24, 4, 5, 21); }
    p.rect(20, 23 + step, 2, 9, RUST); p.rect(18, 29 + step, 5, 6, ST2); p.rect(18, 34 + step, 5, 1, B2);
  } else if (seventh) {
    p.rect(7, 17 + bob, 10, 1, ST1); p.line(13, 14, 16, 30, K0);
    p.rect(8, 21, 4, 7, K0); p.set(9, 22, c('#e87529')); p.set(11, 26, B3);
    p.rect(3, 29 - step, 3, 3, K0); p.line(3, 30, 2, 34, K0); p.line(5, 31, 5, 35, K0);
    p.rect(7, 37 + step, 5, 1, c('#778e98')); p.rect(13, 37 - step, 6, 1, c('#778e98'));
  } else {
    p.rect(11, 15 + bob, 3, 7, PAPER1); p.rect(12, 17 + bob, 1, 10, B1);
    p.rect(4, 28 - step, 1, 5, PAPER2); // chalk in the hanging hand
    for (let y = 21; y < 31; y += 3) p.set(13, y, ST0);
  }
  p.outline(K0);
  const cv = p.canvas();
  if (direction !== 2) return cv;
  const flipped = document.createElement('canvas'); flipped.width = HORROR_W; flipped.height = HORROR_H;
  const g = flipped.getContext('2d')!; g.translate(HORROR_W, 0); g.scale(-1, 1); g.drawImage(cv, 0, 0);
  return flipped;
}

export function buildChaserSheet(look: string): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = HORROR_W * HORROR_FRAMES; cv.height = HORROR_H;
  const g = cv.getContext('2d')!;
  for (let d = 0; d < 4; d++) for (let f = 0; f < 4; f++) g.drawImage(paintChaser(look, d, f), (d * 4 + f) * HORROR_W, 0);
  return cv;
}

/** Same appearance as the player; after a few seconds the reflection stops and smiles independently. */
export function paintMirror(seed: number, frame: number, wrong: boolean): HTMLCanvasElement {
  const cv = paintDecor('mirror'), g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#34464e'; g.fillRect(3, 3, 38, 44);
  const avatar = buildAvatarSheet(seed);
  g.drawImage(avatar, frame * CHAR_W, 0, CHAR_W, CHAR_H, 10, 12, 24, 42);
  g.fillStyle = 'rgba(70,104,116,.25)'; g.fillRect(3, 3, 38, 44);
  if (wrong) { g.fillStyle = '#ed2929'; g.fillRect(17, 24, 2, 1); g.fillRect(24, 24, 2, 1); g.fillStyle = '#efe0bd'; g.fillRect(18, 29, 7, 1); }
  g.strokeStyle = '#a9bac1'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(33, 4); g.lineTo(28, 15); g.lineTo(34, 23); g.lineTo(23, 35); g.lineTo(25, 46); g.stroke();
  g.fillStyle = '#65161a'; g.fillRect(5, 34, 5, 7); for (let x = 5; x < 10; x += 2) g.fillRect(x, 30, 1, 6);
  g.fillStyle = '#3a3026'; g.fillRect(0, 47, 44, 3); g.fillStyle = '#b4bac2'; g.fillRect(2, 50, 40, 6);
  return cv;
}

/** An irregular pool: dark rim, deep middle, one wet glint at the top left. */
function pool(p: Pix, cx: number, cy: number, rx: number, ry: number, seed: number) {
  for (let y = -ry - 3; y <= ry + 3; y++) for (let x = -rx - 3; x <= rx + 3; x++) {
    const a = Math.atan2(y, x);
    const wob = 0.8 + 0.09 * Math.sin(a * 2 + seed) + 0.06 * Math.sin(a * 5 + seed * 2) + 0.1 * hash2(Math.round(a * 5), seed, 3);
    const d = Math.hypot(x / rx, y / ry) / wob;
    if (d > 1) continue;
    const n = hash2(cx + x, cy + y, seed);
    p.set(cx + x, cy + y, d > 0.86 ? B0 : d > 0.62 ? B1 : n > 0.8 ? B3 : B2);
  }
  const gx = cx - Math.round(rx * 0.35), gy = cy - Math.round(ry * 0.35);
  p.rect(gx, gy, Math.max(2, Math.round(rx * 0.25)), 1, WET);
  p.set(gx - 1, gy + 1, B3);
}

function drops(p: Pix, cx: number, cy: number, n: number, spread: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const a = hash2(i, seed, 1) * 6.283, r = spread * (0.5 + hash2(i, seed, 2) * 0.5);
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r * 0.7);
    p.set(x, y, B2); if (i % 2) { p.set(x + 1, y, B1); p.set(x, y + 1, B0); }
  }
}

/** A human hand print: palm, four fingers and a thumb, smeared downward. */
function handprint(p: Pix, x: number, y: number, flip: boolean, seed: number) {
  const X = (d: number) => (flip ? x + 8 - d : x + d);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { if ((i === 0 || i === 7) && (j === 0 || j === 7)) continue; p.set(X(i), y + j, hash2(i, j, seed) > 0.8 ? B1 : B2); }
  [[1, 6], [3, 8], [5, 7], [7, 5]].forEach(([fx, L]) => { for (let k = 1; k <= L; k++) p.set(X(fx), y - k, k === L ? B3 : B2); });
  for (let k = 0; k < 4; k++) { p.set(X(8 + k), y + 3 - k + 1, B2); }
  for (let k = 0; k < 6; k++) if (hash2(k, seed, 4) > 0.3) p.set(X(1 + k), y + 8 + (k % 3), B1);
  for (let k = 0; k < 9; k++) p.set(X(3), y + 8 + k, k > 6 ? B0 : B1);
}


/** the second batch of props: what makes a room feel lived in, and then left in a hurry */
function paintMore(kind: string): Pix | null {
  let p: Pix;
  const W = c('#7a5a3c'), W0 = c('#4a3422'), W1 = c('#a07c54');
  switch (kind) {
    case 'desk_over': // a desk on its side, legs towards you
      p = new Pix(44, 30); p.rect(4, 6, 36, 16, W); p.rect(4, 6, 36, 2, W1); p.rect(4, 20, 36, 2, W0);
      for (let k = 0; k < 4; k++) p.rect(8 + k * 8, 10, 5, 1, W0);
      p.rect(2, 22, 3, 7, ST0); p.rect(39, 22, 3, 7, ST0); p.rect(6, 2, 2, 5, ST1); p.rect(35, 1, 2, 6, ST1); p.rect(16, 13, 9, 1, B1); p.rect(18, 14, 1, 5, B1); break;
    case 'papers':
      p = new Pix(52, 34);
      for (let i = 0; i < 11; i++) { const x = 3 + Math.round(hash2(i, 1, 4) * 38), y = 2 + Math.round(hash2(i, 2, 4) * 22); p.rect(x, y, 9, 7, i % 3 ? PAPER2 : PAPER1); p.rect(x, y + 6, 9, 1, PAPER0); p.rect(x + 1, y + 2, 6, 1, K2); p.rect(x + 1, y + 4, 5, 1, K2); }
      p.rect(22, 18, 5, 3, B1); return p;
    case 'glass':
      p = new Pix(34, 22);
      for (let i = 0; i < 22; i++) { const x = 2 + Math.round(hash2(i, 3, 9) * 28), y = 2 + Math.round(hash2(i, 4, 9) * 16), n = 1 + i % 3; for (let k = 0; k < n; k++) p.set(x + k, y - k, i % 2 ? ST3 : c('#8fb4c4')); p.set(x, y + 1, K2); } return p;
    case 'chalk_body': // the police outline, on a classroom floor
      p = new Pix(64, 40);
      { const line = (a: number[][]) => a.forEach((q, i) => { if (!i) return; const [x0, y0] = a[i - 1], [x1, y1] = q, n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let k = 0; k <= n; k++) p.set(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), c('#e8e4d8')); });
        for (let a = 0; a < 6.3; a += 0.2) p.set(Math.round(10 + Math.cos(a) * 6), Math.round(18 + Math.sin(a) * 6), c('#e8e4d8'));
        line([[16, 14], [30, 8], [36, 2]]); line([[16, 22], [30, 30], [24, 38]]); line([[30, 8], [48, 12], [60, 6]]); line([[30, 30], [46, 24], [60, 32]]); line([[48, 12], [46, 24]]); }
      return p;
    case 'bag': // a school bag, spilled
      p = new Pix(30, 26); p.rect(6, 4, 16, 16, c('#2f4a70')); p.rect(6, 4, 3, 16, c('#476a98')); p.rect(19, 4, 3, 16, c('#1f3250')); p.rect(9, 11, 10, 7, c('#253c5c')); p.rect(11, 1, 6, 4, c('#1f3250')); p.rect(12, 2, 4, 2, K0);
      p.rect(20, 18, 9, 6, PAPER2); p.rect(21, 20, 6, 1, K2); p.rect(3, 20, 6, 2, c('#d8a030')); break;
    case 'lockers_open':
      p = new Pix(52, 52);
      for (let i = 0; i < 3; i++) { const x = 2 + i * 16; p.rect(x, 4, 15, 44, ST0); p.rect(x + 1, 5, 13, 42, K0); p.rect(x + 3, 9, 9, 1, ST0); }
      p.rect(0, 5, 3, 42, ST1); p.rect(16, 6, 2, 40, ST2); // doors hanging
      p.rect(22, 12, 8, 26, c('#3a3e50')); p.rect(23, 9, 6, 3, K2); // a uniform on a hanger
      p.rect(36, 40, 12, 6, B1); for (let y = 30; y < 44; y += 3) p.set(40, y, B2); break;
    case 'wet_steps': // bare feet, coming out of the wall
      p = new Pix(26, 74);
      for (let i = 0; i < 6; i++) { const x = i % 2 ? 15 : 5, y = 64 - i * 12, col = c('#3e5a6c'); p.rect(x, y, 5, 7, col); p.rect(x + 1, y + 7, 3, 2, col); for (let k = 0; k < 4; k++) p.set(x + k, y - 2, col); p.set(x, y, c('#7c9cb0')); } return p;
    case 'crack':
      p = new Pix(56, 42);
      { let x = 28, y = 2; for (let i = 0; i < 44; i++) { x += Math.round(hash2(i, 1, 3) * 4) - 2; y += 1; p.set(x, y, K0); p.set(x + 1, y, K1); if (i % 9 === 4) for (let k = 1; k < 10; k++) p.set(x + k, y + (k >> 1), K0); if (i % 11 === 6) for (let k = 1; k < 8; k++) p.set(x - k, y + (k >> 1), K0); } }
      return p;
    case 'cobweb':
      p = new Pix(34, 34); { const w = c('#c8c8c8'); for (let a = 0; a < 5; a++) for (let d = 1; d < 30; d++) p.set(Math.round(Math.cos(a * 0.38) * d), Math.round(Math.sin(a * 0.38) * d), w); for (const r of [9, 16, 24]) for (let a = 0; a < 1.6; a += 0.04) if (hash2(Math.round(a * 30), r, 1) > 0.3) p.set(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), w); } return p;
    case 'doll': // a paper doll with a name on it, standing up by itself
      p = new Pix(20, 32); p.rect(6, 2, 8, 8, PAPER2); p.rect(6, 2, 8, 2, K1); p.set(8, 6, K0); p.set(11, 6, K0); p.rect(9, 8, 2, 1, B2); p.rect(4, 10, 12, 16, c('#a82828')); p.rect(4, 10, 2, 16, c('#c84040')); p.rect(1, 12, 3, 8, PAPER1); p.rect(16, 12, 3, 8, PAPER1); p.rect(6, 26, 3, 5, PAPER1); p.rect(11, 26, 3, 5, PAPER1); p.rect(9, 12, 2, 12, PAPER2); break;
    case 'tray_rot':
      p = new Pix(36, 24); p.rect(2, 4, 32, 17, ST1); p.rect(2, 4, 32, 1, ST3); p.rect(2, 20, 32, 1, ST0);
      p.rect(5, 7, 12, 10, c('#d8d0b0')); for (let i = 0; i < 10; i++) p.set(6 + (i * 7) % 10, 8 + (i * 3) % 8, K2); p.rect(20, 7, 11, 5, c('#5a6a20')); p.rect(20, 13, 11, 4, B1); p.set(23, 9, c('#c8d8a0')); p.set(27, 15, WET); for (let i = 0; i < 5; i++) p.set(8 + i * 5, 3 - (i % 2), K0); break;
    case 'pot': // the big pot; don't look in
      p = new Pix(36, 34); p.rect(4, 8, 28, 22, ST0); p.rect(4, 8, 5, 22, ST1); p.rect(27, 8, 5, 22, K2); p.rect(2, 5, 32, 5, ST1); p.rect(5, 6, 26, 3, B1); p.rect(10, 6, 6, 1, WET); p.rect(19, 5, 4, 2, c('#d8c8b0')); p.rect(0, 12, 4, 3, K2); p.rect(32, 12, 4, 3, K2);
      for (const x of [8, 14, 26]) p.rect(x, 10, 1, 6 + (x % 5), B2); p.rect(8, 30, 20, 2, K0); break;
    case 'knife_rack':
      p = new Pix(36, 36); p.rect(2, 4, 32, 4, W0); for (let i = 0; i < 5; i++) { const x = 5 + i * 6; p.rect(x, 8, 2, 7, W); p.rect(x, 15, 3 + (i % 2), 13 - i, ST2); p.rect(x, 15, 1, 13 - i, ST3); if (i !== 2) p.set(x + 1, 26 - i, B2); } p.rect(17, 8, 2, 7, K0); break;
    case 'gurney':
      p = new Pix(56, 34); p.rect(3, 8, 50, 7, c('#c4cad0')); p.rect(3, 8, 50, 2, c('#e8eef2')); p.rect(8, 15, 2, 14, ST0); p.rect(46, 15, 2, 14, ST0); p.rect(6, 28, 6, 3, K1); p.rect(44, 28, 6, 3, K1); p.rect(16, 9, 26, 5, B1); p.rect(20, 10, 9, 1, B3); p.rect(38, 14, 2, 9, B2); break;
    case 'torso': // the spare mannequin, with the front opened
      p = new Pix(26, 44); p.rect(7, 2, 12, 11, SKIN2); p.rect(7, 2, 2, 11, SKIN3); p.rect(10, 6, 2, 2, K0); p.rect(15, 6, 2, 2, K0); p.rect(11, 13, 5, 3, SKIN1); p.rect(4, 15, 18, 20, SKIN2); p.rect(4, 15, 2, 20, SKIN3); p.rect(20, 15, 2, 20, SKIN0);
      p.rect(9, 18, 9, 14, K0); p.rect(10, 20, 3, 5, B2); p.rect(14, 21, 3, 6, B1); p.rect(11, 26, 5, 4, c('#a05050')); p.rect(11, 35, 4, 7, ST0); p.rect(6, 41, 14, 2, ST0); break;
    case 'fuse_box':
      p = new Pix(30, 40); p.rect(3, 3, 24, 34, ST0); p.rect(3, 3, 24, 1, ST1); p.rect(6, 7, 18, 26, K1); for (let i = 0; i < 4; i++) { p.rect(8, 9 + i * 6, 6, 4, ST1); p.rect(16, 9 + i * 6, 6, 4, i === 2 ? K0 : ST1); } p.rect(16, 21, 6, 4, c('#c8561c')); for (let k = 0; k < 14; k++) p.set(24 + (k % 3), 2 + k * 2, K0); break;
    case 'burnt_door':
      p = new Pix(36, 56); p.rect(3, 2, 30, 52, K1); p.rect(3, 2, 2, 52, K2); for (let y = 4; y < 52; y += 3) for (let x = 5; x < 31; x++) if (hash2(x, y, 7) > 0.72) p.set(x, y, c('#2e241c')); p.rect(26, 28, 3, 4, ST0);
      for (const [x, y] of [[10, 34], [14, 36], [18, 33], [22, 37], [12, 42], [20, 44]]) for (let k = 0; k < 9; k++) p.set(x + (k >> 2), y - k, c('#c8c0b0')); p.rect(8, 50, 20, 3, c('#c8561c')); break;
    case 'books_fallen':
      p = new Pix(52, 30); ['#7a2018', '#2f4a70', '#3a6a3a', '#8a6a20', '#50306a', '#5a4a3a', '#7a2018'].forEach((col, i) => { const x = 2 + (i * 7) % 40, y = 4 + (i * 11) % 18, q = c(col); p.rect(x, y, 13, 7, q); p.rect(x, y, 13, 1, sh2(q)); p.rect(x + 1, y + 6, 11, 1, PAPER2); }); break;
    case 'crows': // on the ground, all facing you
      p = new Pix(46, 22); for (let i = 0; i < 4; i++) { const x = 3 + i * 11, y = 6 + (i % 2) * 3; p.rect(x, y, 7, 7, K0); p.rect(x + 2, y - 3, 4, 4, K0); p.set(x + 6, y - 2, c('#c8a050')); p.set(x + 3, y - 2, B3); p.rect(x + 2, y + 7, 1, 3, K2); p.rect(x + 5, y + 7, 1, 3, K2); } break;
    case 'umbrella': // red, open, on a dry night
      p = new Pix(40, 34); p.rect(8, 8, 24, 8, c('#a82020')); p.rect(12, 5, 16, 3, c('#c83030')); p.rect(16, 3, 8, 2, c('#d84040')); for (let x = 8; x < 32; x += 6) p.rect(x, 16, 3, 2, c('#7a1414')); p.rect(19, 16, 2, 15, K2); p.rect(21, 30, 3, 2, K2); p.rect(3, 31, 34, 1, c('#3e5a6c')); break;
    case 'poster': // MISSING. the same face every year
      p = new Pix(26, 34); p.rect(2, 2, 22, 30, PAPER2); p.rect(2, 31, 22, 1, PAPER0); p.rect(5, 3, 16, 3, B2); p.rect(8, 8, 10, 11, K2); p.rect(10, 10, 6, 6, PAPER0); p.rect(10, 12, 6, 1, K0); for (let y = 21; y < 30; y += 2) p.rect(5, y, 16, 1, K2); p.set(2, 2, ST1); p.set(23, 2, ST1); break;
    case 'bike_down':
      p = new Pix(48, 28); for (const x of [10, 36]) for (let a = 0; a < 6.3; a += 0.15) p.set(Math.round(x + Math.cos(a) * 8), Math.round(16 + Math.sin(a) * 8), K1); p.rect(10, 15, 26, 2, c('#2f6f9f')); p.rect(22, 7, 2, 9, c('#2f6f9f')); p.rect(19, 6, 7, 2, K1); p.rect(36, 5, 2, 11, c('#2f6f9f')); p.rect(34, 4, 7, 2, K1); p.rect(0, 25, 18, 1, B1); break;
    default: return null;
  }
  p.outline();
  return p;
}
const sh2 = (q: RGB): RGB => [Math.min(255, q[0] * 1.3), Math.min(255, q[1] * 1.3), Math.min(255, q[2] * 1.3)];

export const MORE_KINDS = ['desk_over', 'papers', 'glass', 'chalk_body', 'bag', 'lockers_open', 'wet_steps', 'crack', 'cobweb', 'doll', 'tray_rot', 'pot', 'knife_rack', 'gurney', 'torso', 'fuse_box', 'burnt_door', 'books_fallen', 'crows', 'umbrella', 'poster', 'bike_down'];
/** things that stand (sorted with the player); the rest lie on the floor */
export const STANDING = ['class_blackboard','tool_bench','archive_boxes','pipe_valves','fourth_meal','ceiling_rail','missing_board','roster_board','frost_unit','hanging_wrap','lecture_clock','service_light','evidence_desk','closed_cubicle','shelf_front','empty_place','figure', 'hook', 'mirror', 'portrait', 'chair', 'candle', 'lockers_open', 'doll', 'pot', 'knife_rack', 'gurney', 'torso', 'fuse_box', 'burnt_door', 'umbrella', 'poster', 'desk_over'];

export function paintDecor(kind: string, text?: string): HTMLCanvasElement {
  const scene=sceneProp(kind,text);if(scene)return scene;
  const more = paintMore(kind);
  if (more) return more.canvas();
  let p: Pix;
  switch (kind) {
    case 'blood_pool':
      p = new Pix(72, 50); pool(p, 34, 26, 22, 14, 3); pool(p, 58, 38, 7, 4, 6); drops(p, 34, 26, 14, 33, 5); break;
    case 'blood_trail': // something heavy was dragged: two parallel smears with finger marks
      p = new Pix(36, 128);
      for (let y = 0; y < 128; y++) {
        const cx = 18 + Math.round(5 * Math.sin(y / 17)), w = 7 - y / 26;
        for (let x = -Math.ceil(w); x <= w; x++) {
          const streak = hash2(x + 40, y >> 3, 7);
          if (streak > 0.25 + y / 260) p.set(cx + x, y, streak > 0.85 ? B3 : streak > 0.5 ? B2 : B1);
        }
      }
      pool(p, 18, 10, 10, 7, 2); handprint(p, 4, 58, false, 1); drops(p, 18, 90, 10, 15, 3); break;
    case 'handprints':
      p = new Pix(96, 62); handprint(p, 8, 14, false, 1); handprint(p, 32, 36, true, 2); handprint(p, 54, 12, false, 3); handprint(p, 78, 34, true, 4); break;
    case 'burn':
      p = new Pix(88, 64);
      for (let y = 0; y < 64; y++) for (let x = 0; x < 88; x++) {
        const n = hash2(x >> 1, y >> 1, 9), d = Math.hypot(x - 44, (y - 32) * 1.35);
        if (d > 38 * (0.55 + n * 0.55)) continue;
        p.set(x, y, d < 14 ? (n > 0.82 ? c('#5a2a12') : K0) : n > 0.7 ? c('#3a3430') : K1);
      }
      for (let i = 0; i < 14; i++) p.set(20 + Math.round(hash2(i, 1, 2) * 48), 16 + Math.round(hash2(i, 2, 2) * 32), c('#c8561c'));
      break;
    case 'figure': // too tall, too thin, the head a little to one side
      p = new Pix(24, 64);
      p.rect(9, 6, 8, 10, K0); p.rect(8, 8, 1, 6, K1); p.rect(10, 5, 6, 1, K1);
      p.rect(10, 10, 2, 1, B3); p.rect(14, 10, 2, 1, B3); p.set(11, 10, WET); p.set(15, 10, WET); p.rect(11, 13, 4, 1, c('#d8d0c0'));
      p.rect(8, 16, 9, 26, K0); p.rect(8, 16, 1, 26, K1);
      p.rect(5, 17, 3, 34, K0); p.rect(17, 17, 3, 36, K0); p.rect(4, 51, 3, 4, K1); p.rect(18, 53, 3, 4, K1);
      p.rect(9, 42, 3, 20, K0); p.rect(14, 42, 3, 20, K0); break;
    case 'chair': { // a school chair, facing you, alone in the corridor
      p = new Pix(22, 32); const w = c('#7a5a3c'), d = c('#4a3422'), m = ST0;
      p.rect(3, 2, 16, 9, w); p.rect(3, 2, 16, 1, c('#a07c54')); p.rect(3, 10, 16, 1, d);
      p.rect(4, 11, 2, 7, m); p.rect(16, 11, 2, 7, m);
      p.rect(2, 18, 18, 4, w); p.rect(2, 18, 18, 1, c('#a07c54')); p.rect(2, 21, 18, 1, d);
      p.rect(3, 22, 2, 9, m); p.rect(17, 22, 2, 9, m); p.rect(7, 22, 1, 7, K1); p.rect(14, 22, 1, 7, K1);
      for (let i = 0; i < 5; i++) p.set(7 + i * 2, 18, B2); p.rect(9, 21, 1, 4, B1); break;
    }
    case 'shoes': { // one pair, toes to the wall, standing in water
      p = new Pix(36, 20);
      for (const x of [3, 19]) {
        p.rect(x, 6, 7, 8, c('#d8d4c8')); p.rect(x + 1, 3, 5, 4, c('#b8b2a4')); p.rect(x + 2, 4, 3, 3, K1);
        p.rect(x, 13, 11, 3, c('#ece8dc')); p.rect(x, 16, 12, 1, K2); p.rect(x + 7, 12, 3, 1, c('#b8b2a4'));
        p.set(x + 2, 8, K2); p.set(x + 4, 8, K2); p.set(x + 2, 10, K2); p.set(x + 4, 10, K2);
      }
      for (let x = 1; x < 34; x++) if (hash2(x, 3, 1) > 0.3) p.set(x, 18, c('#4a6878')); break;
    }
    case 'cleaver':
      p = new Pix(40, 24);
      p.rect(3, 4, 21, 13, ST1); p.rect(3, 4, 21, 2, ST3); p.rect(3, 15, 21, 2, ST2); p.set(21, 7, K0); p.set(22, 7, K0);
      p.rect(24, 8, 13, 5, c('#3a2414')); p.rect(24, 8, 13, 1, c('#6a4426')); p.set(27, 10, ST2); p.set(32, 10, ST2);
      pool(p, 10, 12, 6, 4, 4); for (let k = 0; k < 4; k++) p.rect(5 + k * 4, 17, 1, 2 + k % 3, B1); break;
    case 'hook': { // a meat hook on a rail, with what is left on it
      p = new Pix(30, 72);
      p.rect(0, 0, 30, 3, ST0); p.rect(0, 0, 30, 1, ST1); p.rect(14, 3, 2, 12, ST1); p.rect(15, 3, 1, 12, ST0);
      p.rect(9, 15, 12, 30, B1); p.rect(9, 15, 2, 30, B0); p.rect(18, 17, 3, 26, B2);
      for (let y = 18; y < 42; y += 5) { p.rect(11, y, 7, 1, c('#d8b4a0')); p.rect(11, y + 1, 7, 1, B2); }
      p.rect(13, 13, 4, 2, ST2); p.rect(16, 45, 2, 5, ST2); p.rect(12, 50, 6, 2, ST2); p.rect(11, 47, 2, 3, ST2);
      p.rect(11, 45, 2, 13, B1); p.rect(16, 52, 1, 11, B2); p.set(16, 66, B2); p.set(12, 62, B1); break;
    }
    case 'bodybag':
      p = new Pix(64, 28);
      p.rect(4, 5, 56, 18, K1); p.rect(4, 5, 56, 2, K2); p.rect(4, 21, 56, 2, K0); p.rect(2, 8, 2, 12, K1); p.rect(60, 8, 2, 12, K1);
      // the shape of a head and shoulders under the plastic
      p.rect(49, 7, 9, 8, K2); p.rect(36, 6, 12, 3, K2); p.rect(12, 8, 22, 2, c('#28252c'));
      for (let x = 6; x < 58; x += 2) p.set(x, 14, ST1); p.rect(58, 13, 2, 3, ST2);
      pool(p, 18, 24, 11, 3, 6); break;
    case 'mirror': // cracked, and what stands in it is not quite you
      p = new Pix(44, 58);
      p.rect(0, 0, 44, 50, c('#3a3026')); p.rect(0, 0, 44, 1, c('#6a5a44'));
      p.rect(3, 3, 38, 44, c('#4e6068'));
      for (let y = 3; y < 47; y++) for (let x = 3; x < 41; x++) if ((x + y) % 19 < 2) p.set(x, y, c('#7c929a'));
      p.rect(16, 14, 12, 12, K0); p.rect(13, 26, 18, 21, K0); p.rect(19, 19, 2, 1, B3); p.rect(24, 19, 2, 1, B3); p.rect(19, 23, 7, 1, c('#d8d0c0'));
      [[28, 8], [30, 11], [27, 15], [33, 18], [31, 22], [36, 27], [24, 30], [20, 36]].forEach(([x, y], i, a) => {
        if (!i) return; const [x0, y0] = a[i - 1]; const n = Math.max(Math.abs(x - x0), Math.abs(y - y0));
        for (let k = 0; k <= n; k++) p.set(Math.round(x0 + ((x - x0) * k) / n), Math.round(y0 + ((y - y0) * k) / n), ST3);
      });
      p.rect(2, 50, 40, 6, ST2); p.rect(2, 50, 40, 1, ST3); p.rect(2, 55, 40, 1, ST0); p.rect(18, 51, 8, 3, ST0); p.rect(21, 47, 2, 3, ST1);
      handprint(p, 6, 28, false, 7); break;
    case 'portrait': // gold frame, an old man; the eyes are the only clean thing on it
      p = new Pix(36, 46);
      p.rect(0, 0, 36, 44, c('#6a4a1e')); p.rect(0, 0, 36, 1, c('#c8a050')); p.rect(0, 0, 1, 44, c('#a8843c')); p.rect(35, 0, 1, 44, c('#3a2810')); p.rect(0, 43, 36, 1, c('#3a2810'));
      p.rect(3, 3, 30, 38, c('#23201c'));
      for (let y = 3; y < 41; y++) for (let x = 3; x < 33; x++) if (hash2(x >> 1, y >> 1, 5) > 0.85) p.set(x, y, c('#2e2a24'));
      p.rect(11, 9, 14, 16, SKIN1); p.rect(11, 9, 3, 16, SKIN0); p.rect(12, 7, 12, 3, c('#c8c4bc')); p.rect(13, 22, 10, 3, SKIN0);
      p.rect(13, 14, 4, 2, c('#f4f0e6')); p.rect(19, 14, 4, 2, c('#f4f0e6')); p.rect(15, 14, 2, 2, B2); p.rect(21, 14, 2, 2, B2); p.rect(13, 13, 4, 1, K1); p.rect(19, 13, 4, 1, K1);
      p.rect(17, 17, 2, 3, SKIN0); p.rect(15, 21, 6, 1, K1);
      p.rect(6, 26, 24, 15, K1); p.rect(15, 26, 6, 7, c('#d8d4c8')); p.rect(17, 27, 2, 8, B1);
      for (let k = 0; k < 9; k++) p.set(15, 16 + k, B1); for (let k = 0; k < 7; k++) p.set(21, 16 + k, B1); break;
    case 'candle':
      p = new Pix(14, 28);
      p.rect(5, 11, 5, 14, c('#e8dfc4')); p.rect(5, 11, 1, 14, c('#fff6dc')); p.rect(9, 11, 1, 14, c('#a89a78')); p.rect(3, 25, 9, 2, K2); p.rect(4, 15, 1, 5, c('#e8dfc4'));
      p.rect(7, 9, 1, 2, K0); p.rect(6, 5, 3, 4, c('#ff9a30')); p.rect(7, 2, 1, 3, c('#ffd070')); p.set(7, 7, c('#fff4c0')); break;
    case 'note': {
      p = new Pix(24, 18);
      p.rect(3, 3, 18, 13, PAPER1); p.rect(3, 3, 18, 1, PAPER2); p.rect(20, 3, 1, 13, PAPER0); p.rect(3, 15, 18, 1, PAPER0);
      p.rect(17, 3, 4, 3, K2); p.rect(17, 5, 2, 2, PAPER0);
      for (let y = 6; y < 14; y += 2) for (let x = 5; x < 16; x++) if (hash2(x, y, 3) > 0.25) p.set(x, y, K2);
      p.rect(5, 13, 3, 2, B1); p.set(8, 14, B2); break;
    }
    case 'label':
      p = new Pix(24, 20); p.rect(1, 1, 22, 17, c('#3a2a18')); p.rect(3, 3, 18, 13, PAPER1); p.rect(3, 3, 18, 1, PAPER2); if (text) drawText(p, text, 12, 10, K0); break;
    case 'redtext':
    default: { // written with a finger: wet, and it has run
      const t = text ?? '？', w = Math.max(44, [...t].length * 15 + 12);
      p = new Pix(w, 36);
      if (text) {
        drawText(p, t, w / 2, 10, B3, B0);
        for (let i = 0; i < w / 5; i++) { const x = 6 + Math.round(hash2(i, 3, 8) * (w - 12)), L = 4 + Math.round(hash2(i, 4, 8) * 14); for (let k = 0; k < L; k++) p.set(x, 16 + k, k === L - 1 ? B3 : B1); }
      }
      return p.canvas();
    }
  }
  if (['figure', 'chair', 'shoes', 'cleaver', 'hook', 'bodybag', 'mirror', 'portrait', 'candle', 'note', 'label'].includes(kind)) p.outline();
  return p.canvas();
}

// ------------------------------------------------------------------------------------------------ item icons (32 px)

export const WITEM_IDS = ['calendar', 'shoe', 'page', 'tape', 'fusewire', 'fuse', 'arm_l', 'arm_r', 'leg_l', 'leg_r', 'hand', 'ticket', 'cassette', 'battery', 'radio', 'radio_full', 'photo', 'roll', 'shard'];

function limb(p: Pix, x0: number, y0: number, x1: number, y1: number, r: number) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let k = 0; k <= n; k++) {
    const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) p.set(x + i, y + j, i + j < -r / 2 ? SKIN3 : i + j > r / 2 ? SKIN1 : SKIN2);
  }
}

export function paintItem(id: string): HTMLCanvasElement {
  const p = new Pix(32, 32);
  const lines = (x: number, y: number, w: number, n: number, col: RGB, seed = 1) => { for (let k = 0; k < n; k++) for (let i = 0; i < w; i++) if (hash2(i, k, seed) > 0.22) p.set(x + i, y + k * 2, col); };
  switch (id) {
    case 'calendar':
      p.rect(5, 5, 22, 23, PAPER1); p.rect(5, 5, 22, 6, c('#7a2018')); p.rect(9, 3, 2, 5, ST1); p.rect(21, 3, 2, 5, ST1);
      for (let y = 13; y < 26; y += 3) for (let x = 7; x < 25; x += 3) p.rect(x, y, 2, 2, PAPER0);
      for (let a = 0; a < 6.3; a += 0.3) p.set(Math.round(19 + Math.cos(a) * 4), Math.round(20 + Math.sin(a) * 3.4), B3);
      p.rect(26, 22, 1, 6, K1); p.rect(23, 27, 4, 1, K1); break;
    case 'shoe':
      p.rect(6, 12, 10, 11, c('#d8d4c8')); p.rect(8, 8, 8, 5, c('#a8a294')); p.rect(9, 9, 6, 3, K1);
      p.rect(14, 16, 12, 7, c('#c4beae')); p.rect(22, 18, 5, 5, c('#e6e2d6')); p.rect(5, 23, 23, 3, c('#ece8dc')); p.rect(5, 26, 23, 1, K2);
      for (let x = 15; x < 22; x += 2) { p.set(x, 15, K2); p.set(x + 1, 17, K2); }
      p.rect(9, 26, 6, 1, K0); for (const [x, y] of [[8, 28], [17, 29], [24, 28]]) { p.set(x, y, c('#6a92a8')); p.set(x, y + 1, c('#4a6878')); } break;
    case 'page':
      p.rect(6, 4, 19, 25, PAPER1); p.rect(6, 4, 19, 1, PAPER2);
      for (let y = 4; y < 29; y++) { const n = Math.round(hash2(y >> 1, 1, 4) * 3); p.rect(25 - n, y, n + 1, 1, K0); }
      lines(8, 8, 13, 4, K2); p.rect(8, 17, 13, 3, K0); p.rect(8, 18, 3, 1, K2); lines(8, 22, 13, 3, K2, 3); break;
    case 'tape':
      for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) { const d = Math.hypot(x, y); if (d <= 11 && d >= 5) p.set(16 + x, 16 + y, d > 10 ? K0 : x + y < 0 ? K2 : K1); else if (d < 5 && d >= 4) p.set(16 + x, 16 + y, PAPER0); }
      p.rect(24, 22, 6, 4, K1); p.rect(24, 22, 6, 1, K2); break;
    case 'fusewire':
      p.rect(9, 8, 14, 16, c('#6a5a44')); p.rect(9, 8, 14, 1, c('#8a7a60')); p.rect(7, 6, 18, 3, c('#4a3a28')); p.rect(7, 23, 18, 3, c('#4a3a28'));
      for (let y = 10; y < 23; y += 2) p.rect(9, y, 14, 1, ST2); p.rect(23, 14, 5, 1, ST3); p.rect(27, 14, 1, 6, ST3); break;
    case 'fuse':
      p.rect(4, 12, 5, 8, ST2); p.rect(23, 12, 5, 8, ST2); p.rect(4, 12, 5, 1, ST3); p.rect(9, 11, 14, 10, K1);
      for (let x = 10; x < 23; x += 3) p.rect(x, 11, 1, 10, K2); p.rect(9, 15, 14, 1, ST1); p.rect(14, 8, 3, 3, c('#d0601c')); p.rect(15, 6, 1, 2, c('#ffb040')); break;
    case 'arm_l': case 'arm_r': { // plaster arm, torn end, scratched
      limb(p, 7, 8, 16, 18, 3); limb(p, 16, 18, 24, 20, 2);
      p.rect(25, 18, 3, 5, SKIN2); for (let k = 0; k < 3; k++) p.rect(28, 18 + k * 2, 2, 1, SKIN1);
      p.rect(4, 5, 5, 5, K1); p.set(5, 6, B2); p.set(7, 8, B3); for (let k = 0; k < 4; k++) p.set(11 + k, 10 + k * 2, SKIN0);
      if (id === 'arm_r') { pool(p, 7, 8, 3, 2, 2); p.set(6, 13, B2); } break;
    }
    case 'leg_l': case 'leg_r':
      limb(p, 12, 5, 15, 16, 4); limb(p, 15, 16, 15, 24, 3); p.rect(13, 26, 10, 3, SKIN2); p.rect(13, 28, 10, 1, SKIN0);
      p.rect(9, 3, 8, 3, K1); p.rect(13, 15, 5, 1, SKIN0); if (id === 'leg_r') { p.rect(11, 2, 3, 4, c('#c8bda0')); p.set(16, 3, B2); p.rect(12, 8, 1, 7, B1); } break;
    case 'hand': { // burnt, four fingers hooked, the nails worn away: it was clawing at a door
      const H0 = c('#2c2019'), H1 = c('#4e3a2c'), H2 = c('#6f5541'), E = c('#e0641c');
      p.rect(8, 15, 15, 10, H1); p.rect(8, 15, 2, 10, H2); p.rect(21, 15, 2, 10, H0); p.rect(11, 25, 9, 5, H1); p.rect(11, 25, 2, 5, H2); p.rect(18, 25, 2, 5, H0);
      ([[8, 8], [12, 11], [16, 10], [20, 7]] as [number, number][]).forEach(([x, L]) => {
        p.rect(x, 15 - L, 3, L, H1); p.rect(x, 15 - L, 1, L, H2); p.rect(x + 2, 15 - L, 1, L, H0);
        p.rect(x + 1, 15 - L - 2, 2, 2, H1); p.rect(x + 2, 15 - L, 2, 2, H0); // hooked tip
        p.rect(x, 12, 3, 1, H0); p.rect(x, 9, 3, 1, H0); // knuckles
      });
      p.rect(23, 18, 3, 6, H1); p.rect(23, 18, 1, 6, H2); p.rect(25, 15, 3, 4, H1); p.rect(27, 14, 2, 2, H0);
      for (const [x, y] of [[11, 18], [15, 21], [19, 17], [14, 16], [17, 24], [13, 27]]) { p.set(x, y, E); p.set(x + 1, y, H0); }
      p.rect(12, 30, 7, 1, B1); break;
    }
    case 'ticket':
      p.rect(3, 9, 26, 15, c('#c8b070')); p.rect(3, 9, 26, 1, c('#e8d498')); p.rect(3, 23, 26, 1, c('#8a7640'));
      for (let y = 10; y < 24; y += 2) p.set(21, y, c('#6a5a30')); p.set(3, 16, K0); p.set(28, 16, K0);
      lines(5, 12, 13, 2, K2); p.rect(5, 18, 5, 3, B2); drawText(p, '4', 25, 16, B1); pool(p, 12, 22, 3, 1, 3); break;
    case 'cassette':
      p.rect(3, 7, 26, 18, K1); p.rect(3, 7, 26, 1, K2); p.rect(6, 9, 20, 7, PAPER1); lines(8, 10, 16, 2, B1, 6);
      p.rect(8, 17, 16, 5, K0); for (const x of [11, 21]) { p.rect(x - 1, 18, 3, 3, ST2); p.set(x, 19, K0); } p.rect(13, 19, 6, 2, c('#3a2a20')); p.rect(9, 25, 14, 2, K2); break;
    case 'battery':
      p.rect(8, 6, 16, 22, c('#c07a18')); p.rect(8, 6, 3, 22, c('#e8a838')); p.rect(21, 6, 3, 22, c('#7a4c0c')); p.rect(8, 6, 16, 6, K1); p.rect(13, 3, 6, 3, ST2); p.rect(13, 3, 6, 1, ST3);
      p.rect(14, 16, 4, 1, K0); p.rect(15, 15, 2, 3, K0); p.rect(14, 22, 4, 1, K0); p.rect(8, 25, 6, 3, RUST); p.set(10, 24, RUST); break;
    case 'radio': case 'radio_full':
      p.rect(3, 10, 26, 17, c('#4a3c2c')); p.rect(3, 10, 26, 1, c('#7a6448')); p.rect(3, 26, 26, 1, K0); p.rect(21, 3, 1, 7, ST2); p.set(21, 2, ST3);
      for (let y = 13; y < 25; y += 2) for (let x = 5; x < 15; x += 2) p.set(x, y, K0);
      p.rect(17, 13, 10, 4, c('#c8b070')); p.rect(21, 13, 1, 4, B2); p.rect(18, 20, 3, 3, ST1); p.rect(23, 20, 3, 3, ST1);
      if (id === 'radio_full') { p.rect(5, 19, 10, 6, K1); p.rect(6, 20, 8, 2, PAPER1); p.set(7, 23, ST2); p.set(12, 23, ST2); p.rect(26, 11, 2, 1, B3); } break;
    case 'photo':
      p.rect(5, 5, 22, 22, PAPER2); p.rect(7, 7, 18, 14, c('#6a6660'));
      for (const x of [9, 13, 17, 21]) { p.rect(x, 12, 3, 3, c('#b8b0a0')); p.rect(x - 1, 15, 5, 6, K2); }
      p.rect(13, 12, 3, 3, c('#d8d0c0')); p.rect(13, 13, 3, 1, K0); // the one face
      for (let x = 5; x < 27; x++) { const h = 4 + Math.round(hash2(x, 2, 6) * 8) + (x > 16 ? (x - 16) : 0); p.rect(x, 27 - h, 1, h, K0); p.set(x, 27 - h - 1, c('#6a3414')); p.set(x, 27 - h, c('#c8561c')); }
      for (let y = 5; y < 13; y++) { const n = Math.round(hash2(y, 3, 6) * 4); p.rect(5, y, n, 1, K0); } break;
    case 'roll':
      p.rect(7, 3, 19, 26, c('#5a1e16')); p.rect(7, 3, 2, 26, c('#3a120c')); p.rect(9, 3, 17, 1, c('#8a3024')); p.rect(9, 27, 17, 2, PAPER1);
      p.rect(12, 7, 11, 8, PAPER2); lines(13, 9, 9, 3, K2, 7); p.rect(12, 18, 11, 2, c('#c8a050')); pool(p, 20, 24, 3, 2, 6); p.rect(10, 9, 1, 6, B3); break;
    case 'shard':
      for (let y = 3; y < 29; y++) { const t = (y - 3) / 26, l = Math.round(8 + 10 * t), r = Math.round(24 - 10 * Math.abs(t - 0.3) * 1.2); for (let x = l; x < r; x++) p.set(x, y, (x + y) % 9 < 2 ? ST3 : c('#7c929a')); }
      p.rect(14, 10, 4, 4, K0); p.set(15, 11, B3); p.set(17, 11, B3); for (let k = 0; k < 5; k++) p.set(18 - (k >> 1), 22 + k, B2); p.rect(16, 27, 2, 2, B3); break;
  }
  p.outline();
  return p.canvas();
}

export function wonderSheet(): string {
  const kinds: [string, string?][] = [['blood_pool'], ['blood_trail'], ['handprints'], ['burn'], ['figure'], ['chair'], ['shoes'], ['cleaver'], ['hook'], ['bodybag'], ['mirror'], ['portrait'], ['candle'], ['note'], ['label', '甲'], ['redtext', '第101步'], ...MORE_KINDS.map((k): [string] => [k])];
  const cv = document.createElement('canvas'); cv.width = 1320; cv.height = 1200;
  const g = cv.getContext('2d')!; g.imageSmoothingEnabled = false;
  g.fillStyle = '#6e685e'; g.fillRect(0, 0, cv.width, cv.height);
  let x = 10, y = 10, row = 0;
  for (const [k, t] of kinds) { const a = paintDecor(k, t), w = a.width * 3, h = a.height * 3; if (x + w > 1310) { x = 10; y += row + 10; row = 0; } g.drawImage(a, x, y, w, h); x += w + 14; row = Math.max(row, h); }
  x = 10; y += row + 14;
  for (const id of WITEM_IDS) { const a = paintItem(id); if (x + 96 > 1310) { x = 10; y += 106; } g.drawImage(a, x, y, 96, 96); x += 104; }
  return cv.toDataURL();
}
