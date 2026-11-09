/** Street-furniture sprites (pixel templates, Stardew-style dark outlines). Origins are at the base centre. */
import { hex, type RGB } from './noise';
import { BIKE_COLORS } from './character';
import { parkedTwoSeatBike } from './twoSeatBike';

type Pal = Record<string, RGB | null>;

function sprite(rows: string[], pal: Pal): HTMLCanvasElement {
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]];
      if (!c) continue;
      const i = (y * w + x) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
  });
  ctx.putImageData(img, 0, 0);
  return cv;
}

const O = hex('#2b1d1a');

/** Double-arm campus street lamp, ~7 m (scaled like buildings). */
function lamp(): HTMLCanvasElement {
  const rows: string[] = [];
  rows.push('...ooooo.........ooooo...');
  rows.push('..oLLLLLo.......oLLLLLo..');
  rows.push('..ogggggoooooooooggggggo.');
  rows.push('...ooooommmmmmmmmooooo...');
  rows.push('...........omo...........');
  for (let i = 0; i < 52; i++) rows.push(i % 13 === 6 ? '..........ommmo..........' : '...........omMo..........'.slice(0, 25));
  rows.push('..........ommmMo.........');
  rows.push('.........ommmmMMo........');
  rows.push('.........oooooooo........');
  return sprite(rows, { '.': null, o: O, L: hex('#fff1bf'), g: hex('#e8c56a'), m: hex('#5d6875'), M: hex('#8e9aa8') });
}

function bin(): HTMLCanvasElement {
  return sprite([
    '.oooooooooo.',
    'oGGGGoBBBBBo',
    'ogggggobbbbo',
    'oGggggoBbbbo',
    'ogggggobbbbo',
    'ogggggobbbbo',
    'og.ggg ob.bo'.replace(' ', 'o'),
    'ogggggobbbbo',
    'ogggggobbbbo',
    'odddddoeeeeo',
    'oooooooooooo',
  ], { '.': null, o: O, G: hex('#7cc48e'), g: hex('#3f8f5a'), d: hex('#2e6a43'), B: hex('#8fb3dc'), b: hex('#4f78a8'), e: hex('#38587c') });
}

function benchH(): HTMLCanvasElement {
  return sprite([
    '.oooooooooooooooooooooooooo.',
    'oWWWWWWWWWWWWWWWWWWWWWWWWWWo',
    'owwwwwwwwwwwwwwwwwwwwwwwwwwo',
    'oooooooooooooooooooooooooooo',
    '.oWWWWWWWWWWWWWWWWWWWWWWWWo.',
    '.owwwwwwwwwwwwwwwwwwwwwwwwo.',
    '.oWWWWWWWWWWWWWWWWWWWWWWWWo.',
    '.owwwwwwwwwwwwwwwwwwwwwwwwo.',
    '.oddddddddddddddddddddddddo.',
    '.oooooooooooooooooooooooooo.',
    '..oio..................oio..',
    '..oio..................oio..',
    '..ooo..................ooo..',
  ], { '.': null, o: O, W: hex('#dc9a55'), w: hex('#b8743a'), d: hex('#8a5328'), i: hex('#4a4e57') });
}

function benchV(): HTMLCanvasElement {
  const rows = ['.oooooooo.'];
  for (let i = 0; i < 24; i++) rows.push(i % 3 === 2 ? '.oddddddo.' : i % 2 ? '.owwwwwwo.' : '.oWWWWWWo.');
  rows.push('.oooooooo.', '.oi....io.', '.oo....oo.');
  return sprite(rows, { '.': null, o: O, W: hex('#dc9a55'), w: hex('#b8743a'), d: hex('#8a5328'), i: hex('#4a4e57') });
}

/** Parked bicycle seen end-on (they stand perpendicular to the dorm facade). */
function bike(v: number): HTMLCanvasElement {
  return parkedTwoSeatBike(v);
}

function hydrant(): HTMLCanvasElement {
  return sprite([
    '...ooo...',
    '..oRRRo..',
    '.oRrrRRo.',
    '..oRRRo..',
    '.ooRRRoo.',
    'oGoRrRoGo',
    '.ooRRRoo.',
    '..oRrRo..',
    '..oRrRo..',
    '..oRrRo..',
    '.oRRRRRo.',
    '.ooooooo.',
  ], { '.': null, o: O, R: hex('#d63b30'), r: hex('#f06a55'), G: hex('#c9ccd0') });
}

/** Stardew-style wooden direction post; v picks which way the two arrow boards point. */
function signpost(v: number): HTMLCanvasElement {
  const W = 44, C = 22;                       // sprite width, post centre column
  const blank = () => Array<string>(W).fill('.');
  // one arrow board, 7 rows tall, from the post outwards, with a pointed tip
  const board = (dir: 1 | -1): string[] => {
    const rows = Array.from({ length: 7 }, blank);
    const len = 19;
    for (let r = 0; r < 7; r++) {
      const tip = 3 - Math.abs(r - 3);           // 0..3..0
      const reach = len + tip;
      for (let k = -3; k <= reach; k++) {
        const x = C + dir * k;
        if (x < 0 || x >= W) continue;
        const edge = r === 0 || r === 6 || k === -3 || k === reach;
        rows[r][x] = edge ? 'o' : r === 1 ? 'W' : r === 5 ? 'd' : (k % 5 === 2 && r === 3 ? 'g' : 'w');
      }
    }
    return rows.map((r) => r.join(''));
  };
  const post = (shade: string) => {
    const r = blank();
    r[C - 3] = 'o'; r[C + 2] = 'o';
    for (let x = C - 2; x <= C + 1; x++) r[x] = x === C - 2 ? 'Q' : shade;
    return r.join('');
  };
  const dirs: [1 | -1, 1 | -1][] = [[1, -1], [-1, 1], [1, 1]];
  const [d1, d2] = dirs[v % 3];
  const cap = blank(); for (let x = C - 3; x <= C + 2; x++) cap[x] = 'o';
  const rows = [cap.join(''), post('P'), ...board(d1), post('P'), ...board(d2)];
  for (let i = 0; i < 20; i++) rows.push(post(i % 6 === 2 ? 'p' : 'P'));
  const foot = blank(); for (let x = C - 4; x <= C + 3; x++) foot[x] = x === C - 4 || x === C + 3 ? 'o' : 'p';
  const base = blank(); for (let x = C - 4; x <= C + 3; x++) base[x] = 'o';
  rows.push(foot.join(''), base.join(''));
  return sprite(rows, {
    '.': null, o: O, W: hex('#ecc283'), w: hex('#d39a55'), d: hex('#a66c34'), g: hex('#8c5a2b'),
    P: hex('#9a6534'), Q: hex('#c08546'), p: hex('#6e4422'),
  });
}

/** Register all prop textures on a Phaser texture manager-like object. */
export function propTextures(): Record<string, HTMLCanvasElement> {
  const t: Record<string, HTMLCanvasElement> = {
    prop_lamp: lamp(), prop_bin: bin(), prop_bench_h: benchH(), prop_bench_v: benchV(), prop_hydrant: hydrant(),
  };
  BIKE_COLORS.forEach((_, i) => (t[`prop_bike_${i}`] = bike(i)));
  for (let i = 0; i < 3; i++) t[`prop_signpost_${i}`] = signpost(i);
  return t;
}
