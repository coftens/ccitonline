/** Emote bubbles (Stardew-style): a 12×12 pixel icon in a small white speech bubble with a tail. */
import { hex, type RGB } from './noise';

const ICONS: Record<string, string[]> = {
  heart: [
    '............', '..oo....oo..', '.oRRo..oRRo.', 'oRrRRooRRRRo', 'oRrRRRRRRRRo', 'oRRRRRRRRRRo',
    '.oRRRRRRRRo.', '..oRRRRRRo..', '...oRRRRo...', '....oRRo....', '.....oo.....', '............',
  ],
  exclaim: [
    '.....oo.....', '....oOOo....', '....oOOo....', '....oOOo....', '....oOOo....', '....oOOo....',
    '.....oo.....', '.....oo.....', '....oOOo....', '....oOOo....', '.....oo.....', '............',
  ],
  question: [
    '...oooooo...', '..oBBBBBBo..', '.oBBooooBBo.', '.oBo....oBo.', '.......oBBo.', '.....ooBBo..',
    '....oBBoo...', '....oBo.....', '.....o......', '....oBo.....', '....oBo.....', '.....o......',
  ],
  sleep: [
    '......ooooo.', '......oBBBo.', '........oBo.', '.......oBo..', '......oBBBo.', 'ooooo.ooooo.',
    'oBBBo.......', '..oBo.......', '.oBo........', 'oBo.........', 'oBBBo.......', 'ooooo.......',
  ],
  happy: [
    '...oooooo...', '..oYYYYYYo..', '.oYYYYYYYYo.', 'oYYoYYYYoYYo', 'oYYoYYYYoYYo', 'oYYYYYYYYYYo',
    'oYoYYYYYYoYo', 'oYYoYYYYoYYo', '.oYYooooYYo.', '..oYYYYYYo..', '...oooooo...', '............',
  ],
  sad: [
    '...oooooo...', '..oYYYYYYo..', '.oYYYYYYYYo.', 'oYYoYYYYoYYo', 'oYYoYYYYoYYo', 'oYBYYYYYYYYo',
    'oYBYYooYYYYo', 'oYYYoYYoYYYo', '.oYYYYYYYYo.', '..oYYYYYYo..', '...oooooo...', '............',
  ],
  angry: [
    '............', '.oo..oo.....', 'oRRooRRo....', 'oRRooRRo....', '.oo..oo.....', '.....oo..oo.',
    '....oRRooRRo', '....oRRooRRo', '.oo..oo..oo.', 'oRRooRRo....', 'oRRooRRo....', '.oo..oo.....',
  ],
  note: [
    '.....oooooo.', '.....oKKKKo.', '.....oKooKo.', '.....oKo.Ko.', '.....oKo.Ko.', '.....oKo.Ko.',
    '..oooKKoooKo', '.oKKKKooKKKo', '.oKKKKooKKKo', '..ooooo.ooo.', '............', '............',
  ],
  good: [
    '.....oo.....', '....oSSo....', '....oSSo....', '...oSSSo....', 'oooSSSSooooo', 'oCooSSSSSSSo',
    'oCooSSSSSSo.', 'oCooSSSSSSSo', 'oCooSSSSSSo.', 'oCooSSSSSSSo', 'ooo.oooooooo', '............',
  ],
  idea: [
    '...oooooo...', '..oYYYYYYo..', '.oYWYYYYYYo.', '.oYWYYYYYYo.', '.oYYYYYYYYo.', '..oYYYYYYo..',
    '...oYYYYo...', '...oGGGGo...', '...oGgGGo...', '...oGGGGo...', '....oooo....', '............',
  ],
};

const PAL: Record<string, RGB> = {
  o: hex('#2b1d1a'), R: hex('#e0473e'), r: hex('#ff9c8a'), O: hex('#f08a24'), B: hex('#3f7fd0'), Y: hex('#f6cd3c'),
  K: hex('#3a3238'), S: hex('#f3c8a2'), C: hex('#3f7fb5'), W: hex('#fffbe8'), G: hex('#9aa0a6'), g: hex('#c9ccd0'),
};

/** Canvas with all emotes side by side (18×20 each: bubble + tail). */
export function emoteSheet(names: readonly string[]): HTMLCanvasElement {
  const W = 18, H = 20;
  const cv = document.createElement('canvas');
  cv.width = W * names.length;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  names.forEach((name, n) => {
    const ox = n * W;
    // bubble: outline + parchment-white fill, rounded corners, tail at the bottom centre
    ctx.fillStyle = '#2b1d1a';
    ctx.fillRect(ox + 1, 0, W - 2, 16);
    ctx.fillRect(ox, 1, W, 14);
    ctx.fillRect(ox + 7, 16, 4, 2);
    ctx.fillRect(ox + 8, 18, 2, 1);
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(ox + 2, 1, W - 4, 14);
    ctx.fillRect(ox + 1, 2, W - 2, 12);
    ctx.fillRect(ox + 8, 15, 2, 2);
    const icon = ICONS[name] ?? ICONS.exclaim;
    icon.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = PAL[row[x]];
        if (!c) continue;
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.fillRect(ox + 3 + x, 2 + y, 1, 1);
      }
    });
  });
  return cv;
}

export const EMOTE_W = 18;
export const EMOTE_H = 20;
