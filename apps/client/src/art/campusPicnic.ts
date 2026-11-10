import { farmItemCanvas } from './farmItemAtlas';

/** The mat as laid: 2.6 m × 1.6 m of lawn at 16 px a metre, plus a pixel of fringe each side. */
export const CAMPUS_PICNIC_MAT_W = 44, CAMPUS_PICNIC_MAT_H = 28;

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const box = (x: number, y: number, bw: number, bh: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, bw, bh); };
  return { cv, c, box };
}

/** A red-and-cream gingham blanket, laid slightly askew at one corner, with a woven fringe on the short ends. */
export function campusPicnicMatArt(): HTMLCanvasElement {
  const { cv, box } = canvas(CAMPUS_PICNIC_MAT_W, CAMPUS_PICNIC_MAT_H);
  const W = CAMPUS_PICNIC_MAT_W, H = CAMPUS_PICNIC_MAT_H;
  box(2, 2, W - 4, H - 3, 'rgba(40,52,20,.28)');
  box(1, 1, W - 4, H - 4, '#f1e3c4');
  for (let y = 1; y < H - 3; y += 6) box(1, y, W - 4, 3, '#d9826a');
  for (let x = 1; x < W - 3; x += 6) box(x, 1, 3, H - 4, 'rgba(201,82,70,.62)');
  for (let y = 1; y < H - 3; y += 6) for (let x = 1; x < W - 3; x += 6) box(x, y, 3, 3, '#b8463c');
  box(1, 1, W - 4, 1, '#fff4dc'); box(1, H - 4, W - 4, 1, '#9a4a38');
  for (let y = 2; y < H - 4; y += 2) { box(0, y, 1, 1, '#e7c99a'); box(W - 3, y, 1, 1, '#e7c99a'); }
  // A folded-back corner: the mat was just shaken out.
  box(W - 9, H - 9, 5, 5, '#f7ecd2'); box(W - 9, H - 9, 5, 1, '#c99f78');
  return cv;
}

/** A short glass jar on the mat with the owner's flowers standing in it. */
export function campusPicnicVaseArt(flowers: readonly string[]): HTMLCanvasElement {
  const { cv, c, box } = canvas(16, 22);
  flowers.slice(0, 3).forEach((item, i) => {
    const art = farmItemCanvas(item), x = [1, 6, 3][i], y = [1, 2, 0][i];
    box(x + 4, y + 7, 1, 7, '#4f7a3a');
    if (art) c.drawImage(art, 0, 0, art.width, art.height, x, y, 9, 9);
  });
  box(3, 13, 10, 8, 'rgba(206,232,236,.75)'); box(3, 13, 10, 1, '#f4fbfb'); box(3, 20, 10, 1, '#7d9aa0');
  box(2, 13, 1, 8, '#a9c4c8'); box(13, 13, 1, 8, '#a9c4c8'); box(4, 17, 8, 3, 'rgba(120,170,190,.55)');
  return cv;
}

/** The food basket on the mat, the food heaped in it. */
export function campusPicnicBasketArt(item: string | null): HTMLCanvasElement {
  const { cv, c, box } = canvas(18, 16);
  const art = item ? farmItemCanvas(item) : null;
  if (art) c.drawImage(art, 0, 0, art.width, art.height, 3, 0, 12, 12);
  box(1, 8, 16, 7, '#c99a55'); box(1, 7, 16, 2, '#e3bf7e'); box(2, 15, 14, 1, '#7a5530');
  for (let i = 2; i < 17; i += 3) box(i, 10, 1, 4, '#9a7038');
  box(4, 3, 1, 5, '#8a6236'); box(13, 3, 1, 5, '#8a6236'); box(4, 2, 10, 1, '#8a6236');
  return cv;
}
