/** 特色出餐 props: original code-drawn pixels in the interior palette; flat colour, light from the upper left. */
import type { CanteenSideId } from '@cziu/shared';
import { textPixels } from './pix';

export const CANTEEN_FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
const OUT = '#3f2a1a', WOOD = '#8a6238', WOOD_LT = '#b9915c', WOOD_HI = '#dfc38e', PAPER = '#eee1b9', PAPER_DK = '#c9b488';

function sheet(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const box = (x: number, y: number, bw: number, bh: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, bw, bh); };
  /** Thresholded glyphs: canvas text is otherwise smeared into its neighbours and turns to mud once the camera zooms in. */
  const label = (text: string, x: number, y: number, color: string) => {
    const t = textPixels(text), x0 = Math.round(x - t.w / 2), y0 = Math.round(y - t.h / 2);
    c.fillStyle = color;
    for (let row = 0; row < t.h; row++) for (let col = 0; col < t.w; col++) if (t.on[row * t.w + col]) c.fillRect(x0 + col, y0 + row, 1, 1);
  };
  return { cv, c, box, label };
}

/** The shortage board: a countertop frame with slips pinned under a 缺货 header, about two people wide. */
export function canteenBoardArt(): HTMLCanvasElement {
  const { cv, box, label } = sheet(36, 38);
  for (const x of [6, 26]) { box(x, 32, 4, 6, OUT); box(x + 1, 32, 2, 5, WOOD); }
  box(0, 10, 36, 24, OUT); box(2, 12, 32, 20, WOOD_LT); box(2, 12, 32, 1, WOOD_HI); box(3, 15, 30, 16, '#a97f4b');
  const slip = (x: number, y: number, h: number, leaf: string, root: string) => {
    box(x, y, 8, h, OUT); box(x + 1, y + 1, 6, h - 2, PAPER); box(x + 1, y + h - 2, 6, 1, PAPER_DK);
    box(x + 2, y + 5, 4, 3, root); box(x + 3, y + 3, 2, 2, leaf);
    box(x + 3, y - 1, 2, 2, '#b4482f');
  };
  slip(5, 17, 12, '#587b40', '#d88a3c'); slip(14, 17, 13, '#587b40', '#c9c06a'); slip(23, 17, 12, '#587b40', '#b05a48');
  box(3, 0, 30, 15, OUT); box(4, 1, 28, 13, PAPER); box(4, 13, 28, 1, PAPER_DK);
  label('缺货', 18, 7, '#8a3322');
  return cv;
}

/** Prep station: an open crate of greens with a tally slip clipped to its side. */
export function canteenCrateArt(): HTMLCanvasElement {
  const { cv, box } = sheet(40, 30);
  for (const [x, y, c] of [[6, 6, '#7f9f52'], [14, 2, '#9bb763'], [22, 5, '#d88a3c'], [29, 3, '#7f9f52'], [10, 9, '#c77d51'], [25, 9, '#9bb763']] as const) {
    box(x, y, 7, 7, OUT); box(x + 1, y + 1, 5, 5, c); box(x + 1, y + 1, 2, 1, '#e8eab0');
  }
  box(1, 12, 38, 18, OUT); box(3, 14, 34, 14, WOOD_LT);
  for (const y of [18, 23]) { box(3, y, 34, 2, WOOD); box(3, y + 2, 34, 1, WOOD_HI); }
  box(3, 14, 34, 1, WOOD_HI); box(7, 14, 3, 14, WOOD); box(30, 14, 3, 14, WOOD);
  box(14, 17, 12, 10, OUT); box(15, 18, 10, 8, PAPER); box(17, 20, 6, 1, '#9a835d'); box(17, 23, 4, 1, '#9a835d');
  return cv;
}

/** Bench station: a chopping board with a knife and something half cut. */
export function canteenCuttingArt(frame = 0): HTMLCanvasElement {
  const { cv, box } = sheet(32, 20);
  box(1, 9, 30, 10, OUT); box(2, 10, 28, 7, WOOD_LT); box(2, 10, 28, 1, WOOD_HI); box(2, 17, 28, 1, WOOD);
  for (let i = 0; i < 3; i++) { box(4 + i * 4, 11, 4, 5, OUT); box(5 + i * 4, 12, 2, 3, '#d88a3c'); }
  box(17, 11, 6, 5, OUT); box(18, 12, 4, 3, '#d88a3c'); box(21, 9, 2, 3, '#587b40');
  const lift = frame ? 3 : 0, nudge = frame ? 1 : 0;
  box(13 + nudge, 6 - lift, 9, 3, OUT); box(14 + nudge, 6 - lift, 7, 2, '#d7dee0');
  box(22 + nudge, 6 - lift, 6, 3, OUT); box(23 + nudge, 7 - lift, 4, 1, '#5e4633');
  return cv;
}

/** A hanging window number: only shown while this player's ticket needs it. */
export function canteenFlagArt(text: string): HTMLCanvasElement {
  const { cv, box, label } = sheet(44, 30);
  box(20, 18, 4, 12, OUT); box(21, 18, 2, 11, WOOD);
  box(0, 0, 44, 20, OUT); box(1, 1, 42, 18, '#426d5a'); box(3, 3, 38, 14, PAPER); box(3, 16, 38, 1, PAPER_DK);
  label(text, 22, 9, '#2f4426');
  return cv;
}

export function canteenArrowArt(): HTMLCanvasElement {
  const { cv, box } = sheet(14, 12);
  const rows = [[4, 6], [4, 6], [0, 14], [1, 12], [3, 8], [5, 4]];
  rows.forEach(([x, w], i) => box(x, i * 2, w, 2, OUT));
  [[5, 4], [5, 4], [2, 10], [4, 6], [6, 2]].forEach(([x, w], i) => box(x, i * 2 + (i ? 0 : 1), w, i ? 2 : 1, '#ffd84a'));
  box(5, 1, 1, 3, '#fff3b0');
  return cv;
}

/** A plated side dish: the plate carried to the window and the choice buttons share this art. */
export function canteenSideArt(side: CanteenSideId): HTMLCanvasElement {
  const { cv, box } = sheet(24, 20);
  const plate = () => { box(1, 12, 22, 7, OUT); box(2, 13, 20, 4, '#f2ece0'); box(2, 13, 20, 1, '#ffffff'); box(4, 17, 16, 1, '#b9b09a'); };
  if (side === 'soup') {
    plate();
    box(5, 4, 14, 11, OUT); box(6, 5, 12, 9, '#7ba0a8'); box(6, 5, 12, 3, '#e0b45e'); box(8, 6, 3, 1, '#f6dc94'); box(13, 7, 2, 1, '#587b40');
    box(8, 1, 1, 2, '#e9e4d6'); box(14, 0, 1, 3, '#e9e4d6');
  } else if (side === 'bun') {
    plate();
    for (const x of [3, 12]) { box(x, 5, 10, 9, OUT); box(x + 1, 6, 8, 7, '#f5edd6'); box(x + 2, 6, 4, 2, '#ffffff'); box(x + 1, 11, 8, 2, '#dccfae'); }
  } else {
    plate();
    box(4, 4, 16, 10, OUT); box(5, 5, 14, 8, '#f8f5ea'); box(7, 5, 6, 2, '#ffffff');
    for (const [x, y] of [[8, 8], [12, 7], [15, 9], [10, 11], [6, 10]]) box(x, y, 1, 1, '#d7d0ba');
  }
  return cv;
}

/** The same dish at hand size, carried to the window at chest height so the face stays visible. */
export function canteenCarryArt(side: CanteenSideId): HTMLCanvasElement {
  const { cv, box } = sheet(14, 10);
  if (side === 'soup') { box(3, 2, 8, 5, OUT); box(4, 3, 6, 3, '#7ba0a8'); box(4, 3, 6, 1, '#e0b45e'); box(6, 0, 1, 2, '#e9e4d6'); box(8, 0, 1, 2, '#e9e4d6'); }
  else if (side === 'bun') { for (const x of [1, 7]) { box(x, 2, 6, 5, OUT); box(x + 1, 3, 4, 3, '#f5edd6'); box(x + 1, 3, 2, 1, '#ffffff'); } }
  else { box(3, 1, 8, 6, OUT); box(4, 2, 6, 4, '#f8f5ea'); box(5, 2, 3, 1, '#ffffff'); box(6, 4, 1, 1, '#d7d0ba'); box(8, 3, 1, 1, '#d7d0ba'); }
  box(0, 6, 14, 4, OUT); box(1, 7, 12, 2, '#f2ece0'); box(1, 7, 12, 1, '#ffffff');
  return cv;
}

/** Popover heading icon: a torn meal ticket. */
export function canteenTicketArt(): HTMLCanvasElement {
  const { cv, box } = sheet(24, 24);
  box(3, 2, 18, 20, OUT); box(4, 3, 16, 18, PAPER); box(4, 18, 16, 3, PAPER_DK);
  for (let x = 4; x < 20; x += 4) box(x, 21, 2, 1, OUT);
  box(7, 6, 10, 2, '#8a3322'); box(7, 10, 10, 1, '#9a835d'); box(7, 13, 7, 1, '#9a835d'); box(7, 16, 9, 1, '#9a835d');
  return cv;
}
