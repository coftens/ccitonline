/** Hand-painted pixel assets for the riverside angling hut and its renewable material stations. */
import { hex } from './noise';
import { Pix, drawText } from './pix';

const C = hex;

export function fishingHutArt(): { floor: HTMLCanvasElement; hut: HTMLCanvasElement; ax: number; ay: number } {
  const floor = new Pix(168, 128), p = new Pix(168, 128);
  // A low wooden deck in front of the south-facing service counter.
  floor.rect(7, 94, 154, 29, C('#6a4731'));
  floor.rect(9, 95, 150, 25, C('#bd8c52'));
  for (let y = 95; y < 120; y += 5) {
    floor.rect(9, y, 150, 1, C('#e0b77b'));
    floor.rect(9, y + 4, 150, 1, C('#835e38'));
    for (let x = 13 + ((y % 2) * 9); x < 159; x += 32) floor.rect(x, y, 1, 4, C('#8d653b'));
  }
  floor.rect(47, 120, 74, 3, C('#845b36')); floor.rect(51, 123, 66, 2, C('#c49961'));
  // Warm timber walls, a slate-green pitched roof and a broad sheltered counter.
  p.rect(18, 50, 132, 55, C('#a97444'));
  p.rect(18, 50, 132, 3, C('#efd29b'));
  for (let y = 54; y < 105; y += 7) { p.rect(18, y, 132, 1, C('#d29d61')); p.rect(18, y + 5, 132, 1, C('#805333')); }
  p.rect(18, 96, 132, 9, C('#785338'));
  p.rect(22, 58, 7, 47, C('#d9ad73')); p.rect(139, 58, 7, 47, C('#794d31'));
  // Side storage door, with a little porthole and bronze handle.
  p.rect(32, 65, 26, 40, C('#513e2d')); p.rect(35, 67, 20, 36, C('#7a6143'));
  p.rect(38, 70, 14, 12, C('#80acb4')); p.rect(40, 71, 9, 2, C('#c8e1d4'));
  p.rect(35, 84, 20, 1, C('#b49361')); p.rect(50, 88, 2, 4, C('#eed48f'));
  // Open window, shelves and the fishmonger's apron behind the counter.
  p.rect(65, 66, 70, 29, C('#4a4136')); p.rect(68, 68, 64, 24, C('#54756d'));
  p.rect(69, 76, 62, 2, C('#c8ad73')); p.rect(69, 87, 62, 2, C('#ad874f'));
  for (let x = 72; x < 92; x += 6) { p.rect(x, 70, 3, 6, C('#e3be7b')); p.rect(x, 69, 3, 1, C('#f5e6b9')); }
  p.rect(118, 71, 8, 4, C('#bdd9d1')); p.rect(119, 69, 6, 2, C('#e1e8d2'));
  p.rect(98, 81, 16, 12, C('#e6dfc4')); p.rect(102, 83, 9, 10, C('#3c9691'));
  p.rect(101, 72, 11, 11, C('#e8b47b')); p.rect(100, 70, 13, 4, C('#d5c28b'));
  p.rect(98, 73, 17, 2, C('#8e7956')); p.set(104, 77, C('#473d32')); p.set(109, 77, C('#473d32'));
  p.rect(62, 93, 76, 5, C('#e4bd83')); p.rect(62, 98, 76, 3, C('#7c5237'));
  // A striped canopy and brass lantern make the house legible at a glance.
  p.rect(61, 63, 77, 5, C('#2c7771'));
  for (let x = 62; x < 137; x += 12) p.rect(x, 63, 6, 5, C('#e3d4a6'));
  p.rect(145, 66, 6, 3, C('#60482e')); p.rect(148, 69, 2, 3, C('#60482e'));
  p.rect(145, 72, 8, 12, C('#6a4c31')); p.rect(147, 74, 4, 7, C('#ffdc81')); p.set(148, 75, C('#fff2b5'));
  // Roof slopes: individual shingle rows retain the campus's crisp upper-left lighting.
  for (let y = 16; y < 52; y++) {
    const inset = Math.floor((51 - y) * .22);
    p.rect(11 + inset, y, 146 - inset * 2, 1, C(y % 6 === 0 ? '#3d5c52' : y % 6 === 1 ? '#83a484' : '#587c65'));
    for (let x = 16 + (Math.floor(y / 6) % 2) * 8; x < 151; x += 16) if (y % 6 > 1) p.set(x, y, C('#466851'));
  }
  p.rect(20, 14, 128, 3, C('#b3bc83')); p.rect(10, 51, 148, 4, C('#354e43'));
  p.rect(10, 51, 148, 1, C('#9bb08a')); p.rect(10, 55, 148, 2, C('#68482f'));
  // Painted fish emblem on the sign board, with visible tail, eye and gill.
  p.rect(49, 40, 70, 20, C('#493c2d')); p.rect(51, 41, 66, 17, C('#d7b578'));
  drawText(p, '溪畔渔屋', 84, 50, C('#264f47'), C('#f2d9a4'));
  p.rect(26, 42, 15, 8, C('#b5d5c3')); p.rect(24, 44, 3, 4, C('#b5d5c3'));
  p.line(41, 46, 47, 41, C('#8ab5ab')); p.line(41, 46, 47, 51, C('#8ab5ab'));
  p.rect(45, 42, 3, 9, C('#8ab5ab')); p.set(28, 44, C('#2d453b')); p.line(31, 44, 31, 48, C('#66978e'));
  // Landing net, a tub of fish and a bamboo rod propped beside the doorway.
  p.rect(20, 88, 1, 22, C('#c4a05b')); p.rect(15, 84, 11, 10, C('#7a9376'));
  for (let x = 17; x < 25; x += 3) p.line(x, 85, x, 92, C('#c1caa0'));
  p.rect(130, 101, 20, 10, C('#507e78')); p.rect(131, 100, 18, 3, C('#c1d8bd'));
  p.rect(134, 101, 10, 2, C('#85b9c4')); p.rect(136, 100, 2, 2, C('#eff3da'));
  p.line(154, 108, 142, 61, C('#d9b96f')); p.line(155, 108, 143, 61, C('#8c6c3d'));
  p.line(142, 61, 155, 91, C('#ddd7b5')); p.rect(154, 91, 2, 5, C('#db7351'));
  p.outline();
  return { floor: floor.canvas(), hut: p.canvas(), ax: 84, ay: 105 };
}

/** A pile, a spool box, a parts crate, or moist bait soil; all are small, renewable gathering points. */
export function fishingNodeArt(id: string): HTMLCanvasElement {
  const p = new Pix(32, 30);
  if (id === 'bamboo') {
    p.rect(3, 20, 26, 7, C('#826243'));
    for (let i = 0; i < 5; i++) {
      const y = 15 + i * 2;
      p.line(4, y, 27, y + (i % 2 ? 2 : -1), C('#c3b56b'));
      p.line(4, y + 1, 27, y + (i % 2 ? 3 : 0), C('#7d9957'));
      for (const x of [9, 17, 24]) p.rect(x, y, 1, 3, C('#dcd08a'));
    }
    p.rect(11, 14, 3, 12, C('#735344'));
  } else if (id === 'line') {
    p.rect(4, 12, 24, 15, C('#8b6647')); p.rect(4, 12, 24, 2, C('#d1ab74'));
    p.rect(6, 19, 20, 2, C('#d1ab74'));
    for (const x of [10, 20]) {
      p.rect(x - 3, 8, 6, 15, C('#c3ad82')); p.rect(x - 4, 7, 8, 3, C('#e1d3aa')); p.rect(x - 4, 21, 8, 2, C('#a88657'));
      for (let y = 11; y < 21; y += 2) p.rect(x - 3, y, 6, 1, C('#f5ead1'));
    }
  } else if (id === 'wire') {
    p.rect(4, 11, 25, 16, C('#597d7c')); p.rect(4, 11, 25, 2, C('#a4b7a0'));
    p.rect(6, 19, 21, 1, C('#375c5a')); p.rect(7, 14, 6, 4, C('#b1a67e')); p.line(17, 14, 24, 17, C('#d0af70'));
    p.line(16, 20, 23, 21, C('#d8d9b8')); p.rect(8, 22, 3, 3, C('#879b98'));
    p.rect(15, 10, 9, 2, C('#be8256')); p.rect(23, 11, 2, 6, C('#be8256'));
  } else {
    p.rect(3, 21, 26, 6, C('#6d523d')); p.rect(5, 18, 21, 6, C('#8b6343'));
    p.rect(8, 16, 16, 5, C('#a27550')); p.rect(5, 24, 22, 2, C('#554c36'));
    p.line(10, 20, 15, 19, C('#d39175')); p.line(15, 19, 18, 22, C('#d39175')); p.line(18, 22, 23, 21, C('#d39175'));
    p.line(7, 18, 5, 11, C('#589855')); p.line(5, 11, 2, 8, C('#77aa63'));
    p.line(25, 18, 27, 13, C('#589855')); p.line(27, 13, 30, 11, C('#77aa63'));
  }
  p.outline(); return p.canvas();
}
