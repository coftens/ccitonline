import { farmItemCanvas } from './farmItemAtlas';

/** Canvas size of the cart in every direction; the layer anchors it at the cart's centre on the ground. */
export const FARM_CART_W = 32, FARM_CART_H = 24;
type Box = (x: number, y: number, w: number, h: number, color: string) => void;

function canvas(w = FARM_CART_W, h = FARM_CART_H) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const box: Box = (x, y, bw, bh, color) => { c.fillStyle = color; c.fillRect(x, y, bw, bh); };
  return { cv, c, box };
}

/** A small woven basket, with the crop just harvested heaped on top. */
function basket(c: CanvasRenderingContext2D, box: Box, x: number, y: number, item: string | null) {
  const art = item ? farmItemCanvas(item) : null;
  if (art) c.drawImage(art, 0, 0, art.width, art.height, x, y - 5, 9, 9);
  box(x, y + 2, 9, 5, '#c99a55'); box(x, y + 1, 9, 1, '#e3bf7e'); box(x + 1, y + 7, 7, 1, '#7a5530');
  for (let i = 1; i < 9; i += 2) box(x + i, y + 3, 1, 3, '#9a7038');
}

/**
 * The 手推丰收车 seen from the side (moving left or right) or from above (moving up or down), handles towards the player.
 * Directions are the farm's: 0 down, 1 left, 2 right, 3 up. Code-drawn in the field's warm wood palette.
 */
export function farmCartArt(dir: number, baskets: number, item: string | null, locked: boolean): HTMLCanvasElement {
  const { cv, c, box } = canvas();
  const side = dir === 1 || dir === 2;
  if (side) {
    box(9, 9, 21, 8, '#9b6a3c'); box(9, 8, 21, 1, '#c69156'); box(9, 12, 21, 1, '#6f4a28'); box(9, 16, 21, 1, '#5a3a20');
    box(28, 16, 2, 6, '#5a3a20');
    box(1, 11, 9, 2, '#6f4a28'); box(0, 10, 3, 2, '#3e2a18');
    box(14, 15, 9, 9, '#3b2f25'); box(15, 16, 7, 7, '#8a6a45'); box(18, 16, 1, 7, '#3b2f25'); box(15, 19, 7, 1, '#3b2f25'); box(17, 18, 3, 3, '#c9a46a');
    for (let i = 0; i < baskets; i++) basket(c, box, 10 + i * 5 - (i % 2), 3 - (i % 2) * 2, item);
  } else {
    box(5, 6, 22, 13, '#9b6a3c'); box(5, 5, 22, 1, '#c69156'); box(5, 18, 22, 1, '#5a3a20');
    for (let x = 9; x < 27; x += 5) box(x, 6, 1, 12, '#7f5530');
    box(1, 10, 4, 8, '#3b2f25'); box(27, 10, 4, 8, '#3b2f25'); box(2, 11, 2, 6, '#8a6a45'); box(28, 11, 2, 6, '#8a6a45');
    const handleY = dir === 0 ? 0 : 19;
    box(8, handleY, 2, 5, '#6f4a28'); box(22, handleY, 2, 5, '#6f4a28'); box(7, dir === 0 ? 0 : 22, 4, 2, '#3e2a18'); box(21, dir === 0 ? 0 : 22, 4, 2, '#3e2a18');
    for (let i = 0; i < baskets; i++) basket(c, box, 6 + (i % 2) * 11, 7 + Math.floor(i / 2) * 5 - 4, item);
  }
  if (locked) {
    // Under a tarp until it is earned: still a cart, clearly not yet in use.
    c.fillStyle = '#5f7a5a'; c.fillRect(side ? 8 : 4, side ? 6 : 4, side ? 23 : 24, side ? 8 : 12);
    box(side ? 8 : 4, side ? 6 : 4, side ? 23 : 24, 1, '#86a07c'); box(side ? 12 : 8, side ? 9 : 9, 2, 2, '#e8dcae');
  }
  if(dir===1){const mirrored=canvas();mirrored.c.translate(FARM_CART_W,0);mirrored.c.scale(-1,1);mirrored.c.drawImage(cv,0,0);return mirrored.cv;}
  return cv;
}

/** One basket lifted off the cart while unloading. */
export function farmCartBasketArt(item: string | null): HTMLCanvasElement {
  const { cv, c, box } = canvas(11, 14);
  basket(c, box, 1, 5, item);
  return cv;
}
