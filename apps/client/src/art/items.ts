/**
 * 物品图标 (第八批 #11): 16 × 16 px icons for the bag and the 物品图鉴, in the props' style — flat colour, light from
 * the upper left, a dark 1 px outline. Each one is a few shapes; `silhouette` paints the same shape in one colour for
 * items not found yet.
 */
import { hex, pack, type RGB } from './noise';
import { farmItemCanvas } from './farmItemAtlas';

const N = 16;
const LINE = hex('#2b1d1a');

class Icon {
  readonly c = new Array<RGB | null>(N * N).fill(null);
  set(x: number, y: number, c: RGB) {
    x = Math.floor(x); y = Math.floor(y);
    if (x >= 0 && y >= 0 && x < N && y < N) this.c[y * N + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  ell(cx: number, cy: number, rx: number, ry: number, c: RGB, lit?: RGB, shade?: RGB) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v > 1) continue;
      this.set(x, y, lit && u + v < -0.7 ? lit : shade && u + v > 0.75 ? shade : c);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, w = 1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.set(x + i - (w - 1) / 2, y + j - (w - 1) / 2, c);
    }
  }
  canvas(flat?: RGB): HTMLCanvasElement {
    const img = new ImageData(N, N);
    const buf = new Uint32Array(img.data.buffer);
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && this.c[y * N + x] !== null;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = this.c[y * N + x];
      if (c) buf[y * N + x] = pack(...(flat ?? c));
      else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) buf[y * N + x] = pack(...(flat ?? LINE));
    }
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    cv.getContext('2d')!.putImageData(img, 0, 0);
    return cv;
  }
}

const C = (s: string) => hex(s);
const WHITE = C('#fbf8ee'), CREAM = C('#f0e2c0'), BROWN = C('#9a6a3a'), DKBROWN = C('#6a4426'), RED = C('#d8433a'), GREEN = C('#5a9a3e');

/** A cup with a straw / lid; body colour, drink colour. */
function cup(p: Icon, body: RGB, drink: RGB, lid = WHITE) {
  // tapering towards the bottom, the drink showing at the top, a highlight down the left
  for (let y = 5; y < 15; y++) { const half = 4 - Math.floor((y - 5) / 4); p.rect(8 - half, y, half * 2, 1, y < 8 ? drink : body); }
  p.rect(3, 4, 10, 2, lid);
  p.rect(5, 6, 1, 7, C('#ffffff'));
}

/** Small kraft packet with a crop-shaped label, not just a different bag tint. */
function seedPacket(p: Icon, crop: 'cabbage' | 'tomato' | 'wheat' | 'potato' | 'radish') {
  p.rect(5, 1, 6, 2, C('#dfc18a'));p.rect(6,3,4,2,C('#9b6c3c'));p.ell(8,9,5,5,C('#d7b57c'),C('#efd39a'),C('#ad824c'));
  p.rect(4, 12, 8, 2, C('#b08b57'));p.line(8,3,12,2,C('#a77943'));
  p.rect(5, 6, 6, 5, C('#f2e2b3')); p.rect(4, 5, 1, 6, C('#ead09a'));
  p.rect(6, 2, 4, 1, C('#f5e0b0')); p.set(11, 4, C('#9b7949'));
  if (crop === 'cabbage') {
    p.ell(7, 8, 2, 2, C('#5f9142')); p.ell(9, 8, 2, 2, C('#89b459'));
    p.rect(7, 7, 2, 4, C('#dce2ac')); p.set(8, 6, C('#9dc36a'));
  } else if (crop === 'tomato') {
    p.ell(8, 9, 3, 2, C('#cc503d'), C('#f18a56'), C('#a73731'));
    p.line(6, 6, 9, 7, C('#4b773b')); p.line(8, 6, 7, 8, C('#578940'));
  } else if (crop === 'wheat') {
    p.line(7, 10, 8, 6, C('#8d6b35'));
    p.set(7, 6, C('#d0a346')); p.set(9, 7, C('#d0a346')); p.set(6, 8, C('#d0a346')); p.set(8, 9, C('#d0a346'));
  } else if(crop==='radish'){
    p.rect(7,7,3,3,C('#f8f0d9'));p.rect(7,10,2,2,C('#d8dec2'));p.set(7,12,C('#bfc8aa'));p.rect(7,7,1,4,C('#ffffff'));p.line(8,7,6,5,C('#53843d'));p.line(8,7,10,5,C('#80a954'));p.set(8,5,C('#a9c574'));
  } else {
    p.ell(8, 8.5, 3, 2.5, C('#b68d51'), C('#dfbc7e'), C('#977043'));
    p.set(7, 8, C('#886442')); p.set(9, 9, C('#886442'));
  }
  p.set(5, 13, C('#ead29b')); p.set(10, 13, C('#ead29b'));
}

const PAINT: Record<string, (p: Icon) => void> = {
  farm_sprinkler(p) {
    p.ell(8,13,4,2,C('#916c41'),C('#c5a76d'),C('#674b35'));
    p.rect(7,7,2,6,C('#b68c54'));p.rect(7,8,1,5,C('#e0c488'));
    p.rect(3,5,10,3,C('#b68c54'));p.rect(7,2,3,9,C('#bd985e'));
    p.rect(2,5,2,3,C('#c5d0ba'));p.rect(12,5,2,3,C('#c5d0ba'));
    p.rect(7,1,3,2,C('#cdd5be'));p.rect(7,10,3,2,C('#b4ba9e'));
    p.ell(8,6.5,2.8,2.8,C('#d2af6b'),C('#f0d598'),C('#937346'));p.set(8,6,C('#5c725a'));
  },
  farm_sprinkler_plus(p) {
    p.ell(8,13,4,2,C('#4e777c'),C('#9bbeb3'),C('#35535f'));
    p.rect(7,8,2,5,C('#739f9c'));p.rect(7,9,1,4,C('#bdd4c0'));
    p.ell(8,6.5,6,4.5,C('#3e6570'),C('#a9ccca'),C('#304d58'));
    p.ell(8,6.3,3.5,2.2,C('#7fa9aa'),C('#c4ddcc'));p.ell(8,6.5,1.4,1.3,C('#375b65'));
    p.rect(7,1,2,3,C('#c5d7c4'));p.rect(7,10,2,2,C('#b2cbc1'));
    p.rect(1,5,3,2,C('#c5d7c4'));p.rect(12,5,3,2,C('#c5d7c4'));
  },
  seed_cabbage(p) { seedPacket(p, 'cabbage'); },
  seed_tomato(p) { seedPacket(p, 'tomato'); },
  seed_wheat(p) { seedPacket(p, 'wheat'); },
  seed_potato(p) { seedPacket(p, 'potato'); },
  seed_radish(p) { seedPacket(p, 'radish'); },
  crop_radish(p) {
    p.ell(8,9,3.7,4.6,C('#ddd9b9'),C('#fff0c9'),C('#b5bc9b'));p.line(8,12,7,15,C('#c5c9a8'));p.line(8,6,4,2,C('#6d9449'),2);p.line(8,6,9,1,C('#9ab867'),2);p.line(9,6,13,3,C('#7ca252'),2);p.rect(5,8,2,3,C('#fff4d3'));
  },
  crop_cabbage(p) {
    p.ell(8, 9, 5.5, 5.5, C('#507c38'), C('#8daf55'), C('#3c632e'));
    p.ell(5, 8.5, 2.5, 4, C('#7ea34e'), C('#b2cb75'));
    p.ell(11, 8, 2.3, 4.4, C('#679647'), C('#a4c56c'));
    p.ell(8, 6.5, 3, 4.2, C('#a3c56c'), C('#d0df9a'), C('#6f9c4f'));
    p.line(7, 5, 8, 12, C('#e5e6b4'), 2); p.line(4, 8, 7, 12, C('#c6d38e')); p.line(11, 7, 9, 12, C('#b7d17e'));
    p.rect(6, 12, 5, 2, C('#e5dfac')); p.rect(7, 14, 3, 1, C('#bba575'));
  },
  crop_tomato(p) {
    p.ell(8, 9.5, 5.8, 5, C('#d8563d'), C('#f68d62'), C('#ad352d'));
    p.ell(6, 8.5, 2.8, 3.8, C('#e76546'), C('#f79b6c'));
    p.line(8, 2, 7, 5, C('#547a37'), 2);
    p.line(4, 4, 11, 6, C('#477235')); p.line(7, 5, 5, 7, C('#75a14c')); p.line(8, 5, 10, 3, C('#75a14c'));
    p.rect(4, 8, 2, 2, C('#fbb38a')); p.set(10, 13, C('#952e2a'));
  },
  crop_wheat(p) {
    p.line(5, 14, 9, 2, C('#986e32')); p.line(8, 14, 12, 5, C('#a27c38'));
    for (const [x,y] of [[7,4],[6,7],[5,10]]) { p.line(x,y,x+2,y+1,C('#e3ba58'),2); p.set(x,y-1,C('#f5d780')); }
    for (const [x,y] of [[10,3],[9,6],[8,9]]) { p.line(x,y,x-1,y+2,C('#cda044'),2); p.set(x,y,C('#f4d47a')); }
    p.line(11,7,13,6,C('#e6bf64'),2); p.line(10,10,12,9,C('#d5ac51'),2);
    p.line(3,13,10,13,C('#9d6339')); p.line(4,12,10,14,C('#c58b50'));
  },
  crop_potato(p) {
    p.ell(8, 9, 6, 4.5, C('#b28a51'), C('#dbb47a'), C('#87613c'));
    p.ell(6, 8, 3.2, 3.5, C('#c7a063'), C('#e3c087'));
    for (const [x,y] of [[5,8],[9,6],[11,10],[7,12]]) { p.set(x,y,C('#7a5538')); p.set(x+1,y-1,C('#e3c18a')); }
    p.set(3,10,C('#99713f')); p.set(12,8,C('#c8a46b'));
  },
  farm_flour(p) {
    p.rect(5, 2, 6, 2, C('#d8bb8c')); p.rect(4, 4, 8, 3, C('#eee0b8'));
    p.ell(8, 10, 5, 4.6, C('#e4d5ac'), C('#fff0cd'), C('#baa177'));
    p.rect(4, 12, 8, 2, C('#c4ad81')); p.rect(5, 5, 6, 1, C('#9d7f4d'));
    p.rect(6, 8, 5, 4, C('#9b9a61')); p.line(8,11,9,8, C('#f5e5b0'));
    p.set(7,8,C('#f5e5b0')); p.set(9,9,C('#f5e5b0')); p.set(7,10,C('#f5e5b0'));
    p.set(4,8,WHITE); p.set(12,11,C('#a78b62'));
  },
  farm_salad(p) {
    p.ell(8, 11, 6.5, 3.8, C('#7faaa0'), C('#b5d4bd'), C('#4d7c78'));
    p.ell(8, 8.8, 6.2, 2.9, C('#dfdfbd'), C('#fbf3d2'));
    p.ell(5, 8, 2.6, 2.1, C('#7ea44d'), C('#b2cc75')); p.ell(9,7.5,2.7,2.2,C('#5a8b3e'),C('#91b85e'));
    p.ell(7, 9.8, 2.1, 1.3, C('#a1bd60')); p.ell(11,9,2,1.8,C('#da6045'),C('#f59c6f'));
    p.ell(5,10,1.7,1.4,C('#db6247')); p.rect(4,12,8,1,C('#d8ddc0')); p.rect(6,14,4,1,C('#456b66'));
  },
  farm_baked_potato(p) {
    p.ell(8, 12, 6.5, 2.3, C('#cfdbd0'), WHITE, C('#829b95'));
    p.ell(8, 8.5, 5.5, 3.8, C('#a9713c'), C('#d59d59'), C('#785033'));
    p.line(4,8,12,9,C('#f3d79a'),2); p.line(5,8,11,8,C('#fff0c1'));
    p.rect(7,7,3,2,C('#efcc55')); p.set(7,7,C('#fff1a5')); p.set(5,9,GREEN); p.set(10,9,GREEN);
    p.line(6,3,5,5,C('#d7ddc9')); p.line(10,2,9,4,C('#e8e9d9'));
  },
  farm_bread(p) {
    p.ell(8, 9, 6.2, 4.7, C('#c98b42'), C('#edbb70'), C('#9c6030'));
    p.rect(3,12,10,2,C('#a76b34')); p.line(5,6,4,9,C('#f4d39b'),2); p.line(9,5,8,9,C('#f4d39b'),2); p.line(12,7,11,10,C('#e7bc7a'));
    p.set(4,7,C('#ffdfab')); p.set(8,6,C('#ffe3b3')); p.set(10,12,C('#ba7939'));
  },
  wonders_ticket(p) {
    p.rect(2, 4, 12, 8, C('#f6d58f'));
    p.rect(2, 4, 12, 1, C('#fff0be')); p.rect(2, 11, 12, 1, C('#bb8248'));
    p.rect(1, 5, 1, 2, C('#f6d58f')); p.rect(14, 5, 1, 2, C('#f6d58f'));
    p.rect(1, 9, 1, 2, C('#f6d58f')); p.rect(14, 9, 1, 2, C('#f6d58f'));
    for (const y of [5, 7, 9]) p.set(10, y, C('#9a683a'));
    p.ell(5, 8, 2, 2, C('#b64b2e')); p.rect(4, 7, 2, 1, C('#ffdf9c')); p.set(5, 9, C('#ffdf9c'));
    p.rect(8, 6, 1, 4, C('#79502b')); p.rect(11, 6, 2, 1, C('#79502b')); p.rect(12, 7, 1, 3, C('#79502b'));
  },
  baozi(p) {
    p.ell(8, 10, 6.5, 4.5, WHITE, C('#ffffff'), C('#e6dcc8'));
    for (const [x, y] of [[8, 6], [6, 7], [10, 7], [7, 8], [9, 8]]) p.set(x, y, C('#d8ccb4'));
    p.set(8, 5, C('#e6dcc8'));
    p.rect(3, 14, 10, 1, C('#c8b890'));
  },
  soymilk(p) { cup(p, C('#f2ead8'), C('#efe2c0')); p.line(10, 1, 9, 5, C('#e04a6a')); },
  jianbing(p) {
    p.ell(8, 9, 6.5, 5, C('#e8b45a'), C('#f2cc7a'), C('#c88a3a'));
    p.line(3, 9, 13, 9, C('#f6e7a8'));
    p.rect(5, 6, 2, 2, GREEN); p.rect(10, 11, 2, 1, GREEN); p.rect(8, 7, 2, 1, C('#8a5a2a'));
  },
  chicken_rice(p) {
    p.ell(8, 11, 7, 3.5, C('#e8e4da'), WHITE, C('#c8c2b4'));
    p.rect(2, 11, 12, 3, C('#3a6ab0'));
    p.ell(8, 9, 5.5, 2.2, WHITE);
    p.ell(9, 7.5, 3.4, 2.2, C('#c9782e'), C('#e09a4a'), C('#9a5a22'));
    p.line(5, 9, 4, 10, C('#f2ead8'), 1);
  },
  malatang(p) {
    p.ell(8, 11, 7, 3.6, C('#e8e4da'), WHITE, C('#c8c2b4'));
    p.ell(8, 9.5, 5.8, 2.2, C('#d8442e'));
    for (const [x, y, c] of [[5, 9, GREEN], [8, 9, C('#f2d08a')], [10, 10, C('#8a5a3a')], [11, 9, GREEN], [7, 10, C('#f6f0e0')]] as [number, number, RGB][]) p.rect(x, y, 2, 1, c);
  },
  lemonade(p) { cup(p, C('#e8f4f0'), C('#f2e05a')); p.ell(11, 5, 2.2, 2.2, C('#f6e04a'), C('#fff6a0')); p.line(7, 1, 8, 5, C('#3a9ad0')); },
  icecream(p) {
    for (let y = 8; y < 15; y++) { const h = Math.max(0, 4 - Math.floor((y - 8) * 0.6)); p.rect(8 - h, y, h * 2, 1, (y % 2) ? C('#d8a050') : C('#c88a3a')); }
    p.ell(8, 6, 4.5, 3.8, C('#fbf6e8'), C('#ffffff'), C('#e8dcc4'));
    p.set(7, 2, C('#e04a5a'));
  },
  latte(p) { cup(p, C('#f4efe6'), C('#c89a6a'), C('#3a3a3a')); p.rect(3, 8, 10, 3, C('#3a2a22')); p.rect(5, 9, 6, 1, C('#f2ead8')); },
  mx_strawberry_shake(p) { cup(p, C('#f5c4d3'), C('#db667f')); p.ell(8, 5, 4, 2.5, WHITE); p.rect(7, 10, 3, 2, RED); p.line(10, 1, 9, 5, RED); },
  mx_jasmine_milk(p) { cup(p, C('#e8efd7'), C('#c5d5a4')); p.line(10, 1, 9, 5, GREEN); p.ell(9, 10, 1.6, 1.3, WHITE); },
  mx_coffee_float(p) { cup(p, C('#a77a53'), DKBROWN); p.ell(8, 5, 4, 2.5, WHITE); p.ell(8, 3, 2, 1.5, WHITE); p.rect(7, 10, 3, 2, RED); },
  cotti_americano(p) { cup(p, C('#67402b'), C('#342219'), C('#ded4c8')); p.rect(7, 10, 3, 3, WHITE); p.rect(8, 11, 1, 1, DKBROWN); },
  cotti_classic_latte(p) { cup(p, C('#ead3ad'), C('#b58861'), C('#3a3a3a')); p.rect(7, 10, 3, 3, WHITE); p.rect(8, 11, 1, 1, BROWN); },
  cotti_mocha(p) { cup(p, C('#a07354'), C('#6c432d'), C('#3a3a3a')); p.rect(7, 10, 3, 3, WHITE); p.rect(8, 11, 1, 1, DKBROWN); },
  cotti_cappuccino(p) { cup(p, C('#e5c8a3'), C('#ab7b51')); p.ell(8, 5, 4, 2, WHITE); p.set(8, 4, BROWN); p.set(10, 5, BROWN); },
  cotti_orange_americano(p) { cup(p, C('#efab40'), DKBROWN); p.ell(11, 6, 2, 2, C('#f9b439'), C('#ffe090')); p.line(7, 1, 8, 5, C('#65432b')); },
  bread(p) {
    p.ell(8, 6, 6.5, 4, C('#d89a4a'), C('#e8b46a'), C('#b47a32'));
    p.rect(2, 6, 12, 8, C('#d89a4a'));
    p.rect(3, 7, 10, 6, C('#f6e4b8'));
    p.rect(4, 8, 1, 1, C('#e8d098')); p.rect(9, 10, 1, 1, C('#e8d098'));
  },
  apple(p) {
    p.ell(8, 9.5, 5.5, 5, C('#d8402e'), C('#f07a5a'), C('#a82a22'));
    p.line(8, 4, 9, 2, DKBROWN);
    p.ell(11, 3, 2, 1.2, GREEN);
  },
  cat_stick(p) {
    p.line(4, 13, 12, 3, C('#e86aa0'), 3);
    p.line(4, 13, 12, 3, C('#f6a8c8'), 1);
    p.rect(11, 1, 3, 3, C('#f4f0f0'));
    p.set(6, 10, C('#ffffff')); p.set(7, 9, C('#ffffff'));
    p.ell(4, 13.5, 1.6, 1.2, C('#c8a06a'));
  },
  cat_can(p) {
    p.rect(3, 5, 10, 9, C('#3a8ad0'));
    p.rect(3, 5, 10, 2, C('#c8ccd2'));
    p.ell(8, 5, 5, 1.6, C('#e4e6ea'), C('#ffffff'));
    p.rect(3, 13, 10, 1, C('#9aa0a8'));
    // a fish on the label
    p.ell(8, 10, 2.6, 1.4, C('#f6a840'));
    p.set(11, 9, C('#f6a840')); p.set(11, 11, C('#f6a840')); p.set(6, 10, LINE);
  },
  cat_food(p) {
    p.ell(8, 12, 6.5, 2.8, C('#e05a5a'), C('#f08a8a'), C('#b83a3a'));
    p.ell(8, 10, 5.5, 2, C('#a86a3a'));
    for (const [x, y] of [[5, 9], [7, 10], [9, 9], [11, 10], [8, 9]]) p.set(x, y, C('#c8884a'));
    p.set(10, 13, WHITE); p.set(6, 13, WHITE);
  },
  dog_food(p) {
    p.ell(8, 12, 6.5, 2.8, C('#3a7ad0'), C('#6a9ae0'), C('#2a5aa8'));
    p.ell(8, 10, 5.5, 2, C('#8a5a32'));
    for (const [x, y] of [[5, 9], [7, 10], [10, 9], [9, 10]]) p.set(x, y, C('#b07a44'));
  },
  dog_chew(p) {
    p.line(4, 12, 12, 4, C('#e8d4a8'), 2);
    p.ell(3.5, 12.5, 2, 2, C('#e8d4a8'), WHITE); p.ell(5, 14, 1.6, 1.6, C('#e8d4a8'));
    p.ell(12.5, 3.5, 2, 2, C('#e8d4a8'), WHITE); p.ell(11, 2, 1.6, 1.6, C('#e8d4a8'));
    p.line(6, 10, 10, 6, C('#d0b888'));
  },
  teaser(p) {
    p.line(2, 14, 9, 6, BROWN, 1);
    p.line(9, 6, 11, 3, C('#9a9aa0'));
    p.ell(12, 3, 2.2, 1.6, C('#e85a8a'), C('#f6a0c0'));
    p.ell(13.5, 5, 1.6, 2, C('#5ab0e0'));
    p.set(10, 2, C('#f6d040'));
  },
  ball(p) {
    p.ell(8, 8.5, 5.5, 5.5, C('#d8e84a'), C('#f0f8a0'), C('#a8b82a'));
    p.line(4, 5, 7, 9, WHITE); p.line(7, 9, 6, 13, WHITE);
    p.line(12, 4, 10, 8, WHITE); p.line(10, 8, 12, 12, WHITE);
  },
  parcel(p) {
    p.rect(2, 6, 12, 8, C('#c89a5a'));
    p.rect(2, 4, 12, 2, C('#dcb070'));
    p.rect(7, 4, 2, 10, C('#e8d4a0'));
    p.rect(3, 10, 3, 2, WHITE); p.set(4, 11, LINE);
  },
  book(p) {
    p.rect(3, 2, 10, 12, C('#3a6ab0'));
    p.rect(3, 2, 2, 12, C('#2a4a88'));
    p.rect(6, 4, 6, 2, CREAM);
    p.rect(11, 13, 2, 2, WHITE);
    p.rect(7, 10, 3, 2, C('#f2ead8'));
  },
  papers(p) {
    p.rect(2, 4, 12, 10, C('#c8a066'));
    p.rect(2, 4, 12, 1, C('#dcb880'));
    p.ell(8, 8, 1.4, 1.4, C('#a87a40'));
    p.line(8, 8, 10, 11, C('#f2ead8'));
    p.rect(9, 2, 4, 2, WHITE);
  },
  lunchbox(p) {
    p.rect(2, 7, 12, 7, C('#f2f0ea'));
    p.rect(2, 5, 12, 2, C('#d8433a'));
    p.rect(6, 3, 4, 2, C('#d8433a'));
    p.rect(3, 9, 10, 1, C('#d8d2c4'));
  },
  coffee_cup(p) {
    p.rect(2, 6, 5, 8, C('#f4efe6')); p.rect(2, 4, 5, 2, C('#3a3a3a')); p.rect(2, 9, 5, 2, C('#8a5a3a'));
    p.rect(9, 5, 5, 9, C('#f4efe6')); p.rect(9, 3, 5, 2, C('#3a3a3a')); p.rect(9, 8, 5, 2, C('#8a5a3a'));
  },
  kibble_bag(p) {
    p.rect(3, 4, 10, 10, C('#e8a040'));
    p.rect(4, 2, 8, 2, C('#c88430'));
    p.ell(8, 9, 3, 3, WHITE);
    p.ell(8, 9.5, 1.4, 1.2, C('#f2a0b0'));
    for (const [x, y] of [[6, 7], [8, 6.5], [10, 7]]) p.set(x, y, C('#f2a0b0'));
  },
  badge(p) {
    p.ell(8, 8, 6, 6, C('#2a5aa8'), C('#4a7ac8'), C('#1a3a78'));
    p.ell(8, 8, 4, 4, C('#f6d040'), C('#fff0a0'));
    p.rect(7, 5, 2, 6, C('#2a5aa8')); p.rect(5, 7, 6, 2, C('#2a5aa8'));
  },
  postcard(p) {
    p.rect(1, 3, 14, 10, C('#f6f2e6'));
    p.rect(2, 4, 7, 8, C('#7ab0e0'));
    p.rect(2, 9, 7, 3, GREEN);
    p.rect(4, 6, 3, 4, C('#e8e4da'));
    p.rect(11, 4, 3, 3, RED);
    p.rect(10, 9, 4, 1, C('#b8b0a0')); p.rect(10, 11, 4, 1, C('#b8b0a0'));
  },
  ginkgo(p) {
    for (let y = 2; y < 10; y++) { const h = Math.floor((y - 1) * 0.8); p.rect(8 - h, y, h * 2, 1, y < 4 ? C('#f6dc5a') : C('#f2c838')); }
    p.set(8, 2, C('#e8a828'));
    p.line(8, 9, 9, 14, C('#c89a3a'));
    p.line(5, 6, 8, 9, C('#e0b030'));
  },
  paw_sticker(p) {
    p.ell(8, 8, 7, 7, WHITE);
    p.ell(8, 10, 2.8, 2.2, C('#e86a8a'));
    for (const [x, y] of [[4.6, 6.6], [7, 4.6], [9.6, 4.6], [11.6, 6.6]]) p.ell(x + 0.2, y + 0.2, 1.3, 1.4, C('#e86a8a'));
  },
  // 第九批: supermarket snacks and drinks
  noodles(p) {
    p.rect(3, 5, 10, 9, C('#d8433a')); p.rect(3, 5, 10, 2, C('#f2f0ea')); p.rect(2, 4, 12, 1, C('#e8e4da'));
    p.ell(8, 10, 2.6, 2, C('#f2c040'), C('#fff0a0')); p.rect(4, 13, 8, 1, C('#a82a22'));
  },
  chips(p) {
    p.rect(3, 3, 10, 11, C('#f2c040')); p.rect(3, 2, 10, 1, C('#d8a020')); p.rect(3, 14, 10, 1, C('#d8a020'));
    p.ell(8, 9, 3, 2.4, C('#f6e0a0'), C('#fff6d0')); p.rect(4, 5, 8, 1, C('#d8433a'));
  },
  spicy_strip(p) {
    p.rect(3, 4, 10, 9, C('#e8e4da')); p.rect(3, 4, 10, 2, C('#d8433a'));
    for (let k = 0; k < 4; k++) p.line(4 + k * 2, 12, 6 + k * 2, 7, C('#c82a1a'));
  },
  water(p) {
    p.rect(6, 1, 4, 2, C('#3a8ad0')); p.rect(5, 3, 6, 2, C('#cfe8f6'));
    p.rect(4, 5, 8, 9, C('#bfe0f2')); p.rect(4, 8, 8, 3, C('#3a8ad0')); p.rect(5, 5, 1, 8, WHITE);
  },
  coffee_can(p) {
    p.rect(4, 3, 8, 11, C('#6a4426')); p.rect(4, 3, 8, 2, C('#c8ccd2')); p.rect(4, 13, 8, 1, C('#9aa0a8'));
    p.rect(5, 7, 6, 3, C('#f2ead8')); p.rect(6, 8, 4, 1, C('#8a5a3a')); p.rect(5, 5, 1, 7, C('#8a5a3a'));
  },
  energy_drink(p) {
    p.rect(4, 3, 8, 11, C('#2a5aa8')); p.rect(4, 3, 8, 2, C('#c8ccd2')); p.rect(4, 13, 8, 1, C('#9aa0a8'));
    p.line(9, 6, 7, 9, C('#f6d040')); p.line(7, 9, 9, 9, C('#f6d040')); p.line(9, 9, 7, 12, C('#f6d040')); p.rect(5, 5, 1, 7, C('#4a7ac8'));
  },
  chocolate(p) {
    p.rect(2, 4, 12, 9, C('#6a3a22')); p.rect(2, 4, 12, 1, C('#8a5a3a'));
    for (let x = 2; x < 14; x += 4) p.rect(x, 4, 1, 9, C('#4a2614')); p.rect(2, 8, 12, 1, C('#4a2614'));
    p.rect(9, 2, 5, 4, C('#d8433a')); p.rect(9, 2, 5, 1, C('#f06a5a'));
  },
  notebook(p) {
    p.rect(3, 2, 10, 12, C('#5a9a3e')); p.rect(3, 2, 2, 12, C('#3a7a2a'));
    p.rect(6, 4, 5, 2, CREAM); for (let y = 8; y < 13; y += 2) p.rect(6, y, 6, 1, C('#8ac86a'));
    p.rect(11, 1, 2, 4, RED);
  },
  // materials
  cardboard(p) { p.rect(2, 5, 12, 8, C('#c89a5a')); p.rect(2, 5, 12, 1, C('#dcb070')); p.line(3, 7, 13, 11, C('#a8763e')); p.rect(9, 6, 3, 2, C('#e8d4a0')); },
  tape(p) { p.ell(8, 8, 6, 6, C('#e8dcb8'), C('#fff6d8'), C('#c8b88a')); p.ell(8, 8, 2.6, 2.6, C('#9a6a3a')); p.ell(8, 8, 1.6, 1.6, C('#f0e6d0')); p.line(12, 12, 15, 14, C('#e8dcb8'), 2); },
  battery(p) { p.rect(5, 4, 6, 10, C('#2a2a30')); p.rect(5, 4, 6, 3, C('#e0a020')); p.rect(7, 2, 2, 2, C('#c8ccd2')); p.rect(6, 5, 1, 8, C('#4a4a52')); p.rect(7, 9, 2, 1, WHITE); },
  wire(p) { p.line(2, 12, 6, 4, C('#d8433a'), 2); p.line(6, 4, 10, 12, C('#d8433a'), 2); p.line(10, 12, 13, 5, C('#d8433a'), 2); p.rect(1, 12, 2, 2, C('#e0a050')); p.rect(13, 3, 2, 2, C('#e0a050')); },
  bottle(p) { p.rect(6, 1, 4, 2, C('#5ab85a')); p.rect(5, 3, 6, 2, C('#cfeef0')); p.rect(4, 5, 8, 9, C('#bfe6e8')); p.rect(4, 8, 8, 2, C('#5ab85a')); p.rect(5, 5, 1, 8, WHITE); },
  newspaper(p) { p.rect(2, 3, 12, 11, C('#ece6d6')); p.rect(3, 4, 10, 2, C('#4a4a4a')); p.rect(3, 7, 5, 4, C('#9a9a9a')); for (let y = 7; y < 13; y += 2) p.rect(9, y, 4, 1, C('#7a7a7a')); p.rect(3, 12, 5, 1, C('#7a7a7a')); },
  screw(p) { p.ell(5, 5, 3, 3, C('#c8ccd2'), WHITE, C('#8a9098')); p.line(4, 5, 6, 5, C('#5a6068')); p.line(7, 7, 12, 12, C('#a8aeb6'), 2); for (let k = 8; k < 13; k += 2) p.set(k, k - 1, C('#6a7078')); },
  cloth(p) { p.rect(2, 4, 12, 9, C('#d870a0')); p.rect(2, 4, 12, 1, C('#f0a0c0')); for (let x = 3; x < 14; x += 3) for (let y = 6; y < 13; y += 3) p.set(x, y, C('#f6d0e0')); p.line(2, 13, 6, 10, C('#b85080')); },
  bulb(p) { p.ell(8, 6, 4.5, 4.5, C('#fff0a0'), WHITE, C('#e8c860')); p.rect(6, 10, 4, 3, C('#c8ccd2')); p.rect(6, 11, 4, 1, C('#8a9098')); p.rect(7, 13, 2, 1, C('#5a6068')); p.line(7, 5, 9, 7, C('#e0a020')); },
  magnet(p) { p.rect(3, 3, 3, 9, C('#d8433a')); p.rect(10, 3, 3, 9, C('#3a6ab0')); p.rect(3, 11, 10, 3, C('#9aa0a8')); p.rect(3, 2, 3, 2, C('#e8e4da')); p.rect(10, 2, 3, 2, C('#e8e4da')); },
  lens(p) { p.ell(8, 8, 6, 6, C('#bfe0ea'), WHITE, C('#8ab8c8')); p.ell(8, 8, 4.4, 4.4, C('#d8f0f6'), WHITE); p.line(5, 6, 7, 4, WHITE); },
  string(p) { p.ell(8, 9, 5, 5, C('#f2ece0'), WHITE, C('#d8ccb4')); for (let y = 5; y < 14; y += 2) p.line(4, y, 12, y + 1, C('#d8ccb4')); p.line(12, 6, 15, 2, C('#f2ece0')); },
  bamboo(p) { for (let k = 0; k < 3; k++) { p.line(3 + k * 3, 14, 7 + k * 3, 2, C('#d8c080')); p.set(5 + k * 3, 8, C('#a89048')); } },
  // made things
  paper_plane(p) {
    // a dart from above, nose to the upper right: lines from the nose to the back edge, a crease down the middle
    for (let k = 0; k <= 12; k++) p.line(14, 2, 2 + k / 3, 8 + k / 2, k < 6 ? WHITE : C('#e0dcd0'));
    p.line(14, 2, 4, 11, C('#b8b0a0'));
  },
  cat_bed(p) { p.ell(8, 10, 7, 4.5, C('#c89a5a'), C('#dcb070'), C('#a8763e')); p.ell(8, 9.5, 5, 2.8, C('#e870a0'), C('#f6a8c8')); p.ell(8, 9, 2.4, 1.6, C('#f6d040')); p.set(9, 8, LINE); },
  flashlight(p) { p.rect(2, 7, 8, 4, C('#3a3f48')); p.rect(2, 7, 8, 1, C('#5a606a')); p.rect(10, 6, 3, 6, C('#c8ccd2')); p.rect(13, 7, 2, 4, C('#fff0a0')); p.rect(5, 6, 2, 1, C('#d8433a')); },
  kite(p) {
    for (let y = 1; y < 9; y++) { const w = y < 5 ? y : 9 - y; p.rect(8 - w, y, w, 1, C('#e85a4a')); p.rect(8, y, w, 1, C('#f2c040')); }
    p.line(8, 9, 6, 15, C('#fbf8ee')); p.rect(5, 11, 2, 1, C('#4a9ad8')); p.rect(6, 13, 2, 1, C('#e85a4a'));
  },
  radio(p) { p.rect(2, 6, 12, 8, C('#8a5a3a')); p.rect(2, 6, 12, 1, C('#a87a4a')); p.ell(6, 10, 2.6, 2.6, C('#3a3a3a')); p.rect(9, 8, 4, 2, C('#f2e8c8')); p.rect(10, 11, 2, 2, C('#c8ccd2')); p.line(11, 6, 14, 1, C('#9aa0a8')); },
  telescope(p) { p.line(3, 12, 12, 4, C('#3a6ab0'), 3); p.line(3, 12, 12, 4, C('#5a8ad0'), 1); p.ell(12.5, 3.5, 2, 2, C('#bfe0ea')); p.line(6, 10, 4, 15, C('#6a4426')); p.line(6, 10, 9, 15, C('#6a4426')); },
  // clues
  note_404(p) { p.rect(3, 3, 10, 10, C('#f6f0d8')); p.line(3, 3, 13, 13, C('#e8dcb8')); p.rect(4, 6, 8, 3, C('#f6f0d8')); p.rect(5, 7, 1, 1, LINE); p.rect(7, 7, 2, 1, LINE); p.rect(10, 7, 1, 1, LINE); p.rect(4, 11, 6, 1, C('#b8b0a0')); },
  old_diary(p) { p.rect(3, 2, 10, 12, C('#7a3a2a')); p.rect(3, 2, 2, 12, C('#5a2a1a')); p.rect(7, 5, 4, 3, C('#c8a060')); p.rect(13, 3, 1, 10, C('#f2ead8')); p.rect(8, 12, 3, 3, C('#c8a060')); },
  note_2004(p) { p.rect(2, 4, 12, 8, C('#f6f0d8')); for (let k = 0; k < 4; k++) p.rect(3 + k * 3, 6, 2, 4, k % 2 ? C('#3a6ab0') : LINE); p.rect(3, 11, 10, 1, C('#7ab0e0')); },
  radio_note(p) { p.rect(3, 2, 10, 12, C('#f6f0d8')); for (let y = 4; y < 13; y += 2) p.rect(4, y, 7 - (y % 4), 1, C('#7a7a7a')); p.line(11, 3, 13, 1, C('#8a5a3a')); p.ell(11, 12, 1.6, 1.6, C('#d8433a')); },
  copper_key(p) { p.ell(5, 5, 3.4, 3.4, C('#b87a3a'), C('#d89a5a'), C('#8a5a2a')); p.ell(5, 5, 1.4, 1.4, C('#3a2a22')); p.line(7, 7, 13, 13, C('#b87a3a'), 2); p.rect(11, 12, 2, 2, C('#b87a3a')); p.set(9, 11, C('#6ab07a')); p.set(4, 3, C('#6ab07a')); },
  star_chart(p) {
    p.rect(1, 2, 14, 12, C('#24305a')); p.rect(1, 2, 14, 1, C('#3a4a7a'));
    for (const [x, y] of [[3, 5], [5, 6], [7, 6], [9, 7], [10, 9], [12, 10], [13, 12]] as [number, number][]) p.set(x, y, C('#fff2a0'));
    p.line(3, 5, 9, 7, C('#5a6aa0')); p.line(9, 7, 13, 12, C('#5a6aa0'));
  },
  time_capsule(p) { p.rect(3, 4, 10, 9, C('#9aa0a8')); p.rect(3, 4, 10, 2, C('#c8ccd2')); p.rect(3, 12, 10, 1, C('#6a7078')); p.rect(7, 7, 2, 3, C('#b87a3a')); p.rect(5, 2, 6, 2, C('#f6f0d8')); },
  diploma(p) { p.rect(2, 4, 12, 8, C('#d8433a')); p.rect(2, 4, 12, 1, C('#f06a5a')); p.rect(4, 6, 8, 4, C('#f6e0a0')); p.ell(12, 12, 2, 2, C('#f6d040'), C('#fff0a0')); p.line(12, 13, 11, 15, C('#d8433a')); p.line(12, 13, 13, 15, C('#d8433a')); },
  // 校园盲盒
  g_swan(p) { p.ell(8, 11, 5.5, 3, WHITE, WHITE, C('#e0dcd0')); p.line(6, 10, 5, 4, WHITE, 2); p.ell(5.5, 3.5, 1.8, 1.4, WHITE); p.rect(3, 3, 2, 1, C('#f2a020')); p.set(6, 3, LINE); },
  g_orange_cat(p) { p.ell(8, 10, 5.5, 4.5, C('#f2a040'), C('#f8c070'), C('#d88020')); p.rect(4, 4, 2, 3, C('#f2a040')); p.rect(10, 4, 2, 3, C('#f2a040')); p.set(6, 9, LINE); p.set(10, 9, LINE); p.rect(7, 11, 2, 1, C('#e86a8a')); p.line(8, 1, 8, 4, C('#c8ccd2')); },
  g_black_cat(p) { p.ell(8, 10, 5.5, 4.5, C('#2a2a32'), C('#4a4a52'), C('#1a1a20')); p.rect(4, 4, 2, 3, C('#2a2a32')); p.rect(10, 4, 2, 3, C('#2a2a32')); p.set(6, 9, C('#f6d040')); p.set(10, 9, C('#f6d040')); p.line(8, 1, 8, 4, C('#c8ccd2')); },
  g_motto(p) { p.rect(5, 1, 6, 14, C('#c8ccd2')); p.rect(5, 1, 6, 1, WHITE); p.ell(8, 3.5, 1.2, 1.2, C('#2b1d1a')); for (let y = 6; y < 14; y += 2) p.rect(6, y, 4, 1, C('#5a6068')); },
  g_magnet(p) { p.ell(8, 9, 6.5, 5, C('#e8e4da'), WHITE, C('#c8c2b4')); p.ell(8, 7, 3.4, 3, C('#7ab0e0'), C('#a8d0f0')); p.rect(3, 9, 10, 3, C('#c8c2b4')); for (let x = 4; x < 13; x += 2) p.rect(x, 9, 1, 3, C('#9aa0a8')); },
  g_gear(p) { for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; p.rect(8 + Math.cos(a) * 5.5 - 1, 8 + Math.sin(a) * 5.5 - 1, 2, 2, C('#c8a040')); } p.ell(8, 8, 4.5, 4.5, C('#e0b840'), C('#f6d870'), C('#b88a20')); p.ell(8, 8, 1.6, 1.6, C('#6a4426')); },
  g_ticket(p) { p.rect(1, 4, 14, 8, C('#f6e0a0')); p.rect(1, 4, 14, 1, C('#fff0c0')); p.rect(10, 4, 1, 8, C('#c8a060')); p.rect(3, 6, 5, 1, C('#d8433a')); p.rect(3, 8, 4, 1, C('#8a6a3a')); p.ell(13, 8, 1.2, 1.2, C('#d8433a')); },
  g_runner(p) { p.rect(3, 13, 10, 2, C('#d0623a')); p.ell(9, 3, 1.8, 1.8, C('#f0c8a0')); p.line(9, 5, 7, 9, C('#3a6ab0'), 2); p.line(7, 9, 4, 12, C('#24304a')); p.line(7, 9, 10, 12, C('#24304a')); p.line(8, 6, 12, 7, C('#3a6ab0')); p.line(8, 6, 5, 5, C('#3a6ab0')); },
  g_sakura(p) { p.rect(1, 3, 14, 10, C('#f6f2e6')); p.rect(2, 4, 12, 8, C('#bfe0f2')); for (const [x, y] of [[5, 7], [9, 6], [11, 9], [6, 10]] as [number, number][]) { p.ell(x, y, 1.8, 1.8, C('#f6b8d0'), WHITE); } p.rect(2, 11, 12, 1, GREEN); },
  g_statue(p) { p.rect(4, 12, 8, 3, C('#9aa0a8')); p.rect(4, 12, 8, 1, C('#c8ccd2')); p.ell(8, 4, 2, 2, C('#7a8088')); p.rect(6, 6, 4, 6, C('#7a8088')); p.rect(5, 7, 1, 3, C('#7a8088')); p.rect(10, 7, 1, 3, C('#7a8088')); },
};

/** Fish share a silhouette family, with species-specific fins, markings and rare metallic highlights. */
function fishIcon(p: Icon, body: string, fin: string, pattern: 'scale' | 'stripe' | 'spot' | 'long' | 'whisker' | 'star', rare = false) {
  const b = C(body), f = C(fin);
  const long = pattern === 'long' || pattern === 'star';
  p.ell(7, 8, long ? 5.8 : 4.8, long ? 2.5 : 3.6, b, WHITE, C('#57776f'));
  p.line(11, 8, 14, 5, f, 2); p.line(11, 8, 14, 11, f, 2); p.line(14, 5, 14, 11, f);
  p.line(5, 5, 8, long ? 3 : 2, f); p.line(8, long ? 3 : 2, 10, 5, f);
  p.line(7, 10, 10, 12, f, 2); p.line(5, 7, 5, 10, C('#698b7b'));
  p.set(3, 7, LINE); p.set(2, 9, C('#f2c09a'));
  if (pattern === 'stripe') for (const x of [6, 8, 10]) p.line(x, 6, x - 1, 10, C('#3d6e58'));
  if (pattern === 'spot') for (const [x, y] of [[6, 6], [8, 8], [10, 7], [7, 10]]) p.set(x, y, C('#7a5138'));
  if (pattern === 'scale') for (const [x, y] of [[6, 7], [8, 6], [10, 8], [8, 9]]) p.set(x, y, C('#e0e7c8'));
  if (pattern === 'whisker' || pattern === 'long') { p.line(2, 9, 1, 12, C('#d7b06c')); p.line(4, 10, 4, 13, C('#d7b06c')); }
  if (rare) { p.set(1, 2, C('#fff0a6')); p.rect(12, 1, 1, 3, C('#fff0a6')); p.rect(11, 2, 3, 1, C('#fff0a6')); }
  if (pattern === 'star') { p.set(6, 7, WHITE); p.set(9, 8, WHITE); p.set(11, 7, WHITE); p.line(2, 8, 1, 6, C('#a7dced')); }
}

Object.assign(PAINT, {
  fish_crucian: (p: Icon) => fishIcon(p, '#b7cbc3', '#8ea99c', 'scale'),
  fish_carp: (p: Icon) => fishIcon(p, '#c99b57', '#db6b4f', 'scale'),
  fish_grass: (p: Icon) => fishIcon(p, '#a1b880', '#6d9666', 'scale'),
  fish_silver: (p: Icon) => fishIcon(p, '#dce3de', '#8ca6b2', 'scale'),
  fish_loach: (p: Icon) => { fishIcon(p, '#a38151', '#c7a565', 'long'); for (let x = 5; x < 12; x += 2) p.set(x, 8, C('#674d35')); },
  fish_catfish: (p: Icon) => fishIcon(p, '#d7bb6c', '#968451', 'whisker'),
  fish_black: (p: Icon) => { fishIcon(p, '#6c8f82', '#435e55', 'scale'); p.line(5, 5, 10, 5, C('#3e5650')); },
  fish_bass: (p: Icon) => fishIcon(p, '#8fb287', '#a9c594', 'stripe'),
  fish_mandarin: (p: Icon) => fishIcon(p, '#e6ad7a', '#d67f61', 'spot'),
  fish_moon_koi: (p: Icon) => { fishIcon(p, '#e1e8ef', '#b8a6dd', 'scale', true); p.ell(8, 7, 1.5, 1.5, C('#e6bd84')); },
  fish_jade_king: (p: Icon) => { fishIcon(p, '#55bda3', '#edca74', 'spot', true); p.rect(6, 3, 4, 2, C('#edca74')); },
  fish_star_arowana: (p: Icon) => fishIcon(p, '#749fc6', '#d6c1e8', 'star', true),
  fishing_rod: (p: Icon) => {
    p.line(2, 14, 9, 2, C('#ba8f4c'), 2); p.line(3, 14, 9, 2, C('#e3c47c'));
    p.ell(5, 10, 2, 2, C('#64938a'), WHITE); p.line(9, 2, 14, 7, C('#c9d6c9')); p.line(14, 7, 14, 11, C('#c9d6c9'));
    p.rect(13, 10, 2, 3, C('#e9e0b3')); p.rect(13, 13, 2, 1, RED);
  },
  fishing_bait: (p: Icon) => { p.rect(3, 5, 10, 9, C('#bf9b67')); p.rect(2, 4, 12, 3, C('#e0cf9f')); p.line(5, 9, 7, 8, C('#d88972'), 2); p.line(7, 8, 10, 11, C('#d88972'), 2); },
  bait_feed: (p: Icon) => { p.ell(8, 11, 6, 3, C('#8a6948'), C('#a78559')); p.line(3, 9, 6, 6, C('#d69179'), 2); p.line(6, 6, 10, 9, C('#d69179'), 2); p.line(10, 9, 12, 6, C('#d69179'), 2); },
  junk_boot: (p: Icon) => { p.rect(6, 2, 6, 10, C('#82694f')); p.rect(3, 10, 9, 4, C('#82694f')); p.rect(2, 13, 11, 2, C('#473e35')); p.rect(7, 3, 4, 1, C('#b09667')); p.line(5, 11, 10, 11, C('#4b4437')); },
  junk_can: (p: Icon) => { p.rect(4, 4, 9, 9, C('#9ba59b')); p.rect(3, 3, 11, 2, C('#c8cec0')); p.rect(4, 12, 9, 2, C('#6c827c')); p.rect(5, 6, 3, 3, C('#bd885a')); p.rect(10, 10, 2, 2, C('#bd885a')); p.line(7, 3, 10, 3, C('#738c83')); },
  junk_bag: (p: Icon) => { p.line(4, 3, 4, 6, C('#b6d0ca'), 2); p.line(11, 2, 12, 6, C('#b6d0ca'), 2); p.rect(3, 6, 10, 8, C('#b6d0ca')); p.line(6, 7, 8, 10, C('#6e9b96')); p.line(10, 9, 8, 13, C('#dae5d7')); },
  junk_algae: (p: Icon) => { for (let x = 4; x <= 12; x += 3) { p.line(x, 13, x - 2, 8, C('#467b50'), 2); p.line(x - 2, 8, x, 3 + x % 4, C('#76a269'), 2); } p.ell(8, 13, 5, 2, C('#416b48')); },
  treasure_coin: (p: Icon) => { p.ell(8, 8, 6, 6, C('#c7a75d'), C('#f2d68c'), C('#8e7445')); p.ell(8, 8, 4, 4, C('#d8bc78')); p.rect(6, 6, 4, 4, C('#50685a')); p.rect(6, 6, 4, 1, C('#8d713f')); },
  treasure_pearl: (p: Icon) => { p.ell(8, 10, 6, 4, C('#bda9bd'), C('#e0c3d4')); p.ell(8, 8, 3.5, 3.5, C('#e8e9e1'), WHITE, C('#b7c9cf')); p.rect(5, 4, 2, 2, WHITE); },
  treasure_jade: (p: Icon) => { p.line(4, 1, 5, 5, C('#ac915f')); p.line(12, 1, 10, 5, C('#ac915f')); p.ell(8, 10, 5, 5, C('#6dbb9c'), C('#bbe7c5'), C('#3b947c')); p.line(7, 6, 7, 13, C('#c8eed0')); p.line(7, 9, 10, 7, C('#9dd9b8')); },
  treasure_chest: (p: Icon) => { p.rect(2, 7, 12, 7, C('#966243')); p.ell(8, 6, 6, 4, C('#b98753'), C('#d3ad6c')); p.rect(2, 8, 12, 2, C('#d5b66d')); p.rect(4, 4, 2, 10, C('#d5b66d')); p.rect(10, 4, 2, 10, C('#d5b66d')); p.rect(7, 8, 3, 4, C('#f1ce74')); p.set(8, 10, LINE); },
});

Object.assign(PAINT, {
  farm_wood:(p:Icon)=>{p.line(3,11,12,5,C('#9c703e'),5);p.line(3,9,11,4,C('#d4ab6b'),2);p.ell(3.5,11,2.6,2.6,C('#e1be7c'));p.ell(3.5,11,1.2,1.2,C('#a47b44'));p.line(7,11,13,8,C('#6d4d2e'));},
  farm_stone:(p:Icon)=>{p.ell(8,9,6,4.5,C('#8a9989'),C('#bec6b2'),C('#65796e'));p.line(4,7,8,5,C('#dce0c8'));p.line(10,8,11,12,C('#62756a'));},
  farm_fiber:(p:Icon)=>{for(let x=4;x<=12;x+=2){p.line(8,13,x,3+(x%3),C('#698e44'));p.line(x,5,x-2,3,C('#afbb6c'));}p.line(5,10,11,11,C('#bb9658'),2);p.line(5,9,11,10,C('#e1bd7d'));},
  farm_coal:(p:Icon)=>{p.ell(8,9,5.8,5,C('#3e4640'),C('#6a7565'),C('#222d2c'));p.line(4,7,7,5,C('#8e9980'));p.line(9,6,12,10,C('#5b685c'));p.line(6,10,8,13,C('#212c29'));},
  farm_fertilizer:(p:Icon)=>{p.rect(5,2,6,2,C('#d7ba81'));p.rect(6,4,4,2,C('#805e36'));p.ell(8,10,5,4.8,C('#b49157'),C('#d7b477'),C('#8e703f'));p.rect(5,8,6,4,C('#53673d'));p.line(8,11,8,8,C('#c4d38b'));p.set(7,9,C('#a0bd6d'));p.set(9,8,C('#a0bd6d'));},
  farm_sprinkler_iridium:(p:Icon)=>{p.rect(7,5,2,9,C('#8970ad'));p.ell(8,13,4,2,C('#6d5b92'),C('#b99ed1'));p.ell(8,6,5.5,3.8,C('#9980b8'),C('#d4bde8'),C('#625184'));for(const [x,y]of [[2,3],[12,3],[2,9],[12,9]])p.rect(x,y,2,2,C('#d9d7d5'));p.rect(7,3,2,3,C('#ede4e6'));},
  farm_scarecrow:(p:Icon)=>{p.line(8,6,8,15,C('#9e7643'),2);p.line(2,8,14,8,C('#c1a466'));p.rect(5,7,6,6,C('#73969a'));p.rect(2,8,3,3,C('#73969a'));p.rect(11,8,3,3,C('#73969a'));p.ell(8,5,3,3,C('#d8b77b'));p.rect(4,2,8,2,C('#b99658'));p.rect(6,1,4,2,C('#d0ae6e'));p.set(7,5,LINE);p.set(9,5,LINE);p.rect(7,8,2,2,C('#c7764f'));},
});
for(const [metal,base,light,dark]of [
  ['copper','#b8794f','#e5b27d','#7f4d35'],['iron','#8a9f9d','#c4d3c7','#566d73'],['gold','#c3a048','#efce77','#94702f'],['iridium','#9572b2','#d0b2df','#624a80'],
]){
  PAINT[`farm_${metal}_ore`]=(p:Icon)=>{p.ell(8,10,6,4,C('#65776e'),C('#9ca995'),C('#445a52'));for(const [x,y]of [[4,8],[8,5],[11,9]]){p.ell(x,y,2.4,2.7,C(base),C(light),C(dark));p.set(x-1,y-1,C(light));}};
  PAINT[`farm_${metal}_bar`]=(p:Icon)=>{p.rect(3,7,10,5,C(base));p.line(3,7,6,4,C(light),2);p.rect(6,4,6,3,C(light));p.line(12,4,14,9,C(base),2);p.rect(3,11,11,2,C(dark));p.line(4,8,11,8,C(light));};
}

const cache = new Map<string, string>();

/** An item's icon as a data URL (cached); `found` false gives its silhouette. */
export function itemIcon(id: string, found = true): string {
  const key = `${id}:${found ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const atlas=farmItemCanvas(id);
  if(atlas){
    const ctx=atlas.getContext('2d')!;
    if(!found){ctx.globalCompositeOperation='source-in';ctx.fillStyle='#7a6a58';ctx.fillRect(0,0,atlas.width,atlas.height);}
    const url=atlas.toDataURL();cache.set(key,url);return url;
  }
  const p = new Icon();
  (PAINT[id] ?? ((q: Icon) => q.ell(8, 8, 5, 5, C('#aaaaaa'))))(p);
  const url = p.canvas(found ? undefined : C('#7a6a58')).toDataURL();
  cache.set(key, url);
  return url;
}

/** An <img> of the icon, drawn crisp at k× (CSS). */
export function itemImg(id: string, found = true, k = 2): HTMLImageElement {
  const im = new Image(16 * k, 16 * k);
  im.src = itemIcon(id, found);
  im.className = 'pixel icon';
  im.alt = '';
  return im;
}
