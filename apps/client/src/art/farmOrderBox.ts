import { farmItemCanvas } from './farmItemAtlas';

/** Lines up with the delivery basket in farmProcurementArt: art x 42..82, y 65..93. */
export const FARM_ORDER_PILE_W = 40, FARM_ORDER_PILE_H = 28;
const ICON = 16, MAX_PIECES = 11;
/** Fill order: the ends of the front row first, because a player at the counter stands in front of the middle; then the pile climbs. */
const SPOTS: [number, number][] = [[0, 10], [24, 10], [6, 10], [18, 10], [12, 10], [3, 5], [21, 5], [9, 5], [15, 5], [12, 0], [6, 0]];

/** Every kind gets a piece before any kind gets a second one, so a small ingredient can't vanish from a large pile. */
function pieces(items: Record<string, number>) {
  const kinds = Object.entries(items).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)), out: string[] = [];
  for (let round = 0; out.length < MAX_PIECES; round++) {
    const row = kinds.filter(([, n]) => n > round);
    if (!row.length) break;
    out.push(...row.map(([id]) => id));
  }
  return out.slice(0, MAX_PIECES);
}

/** What the player has stored, drawn inside the stall's basket: the front of the basket is repainted over the pile. */
export function farmOrderPileArt(items: Record<string, number>): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = FARM_ORDER_PILE_W; cv.height = FARM_ORDER_PILE_H;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const pile = pieces(items);
  // Back rows first, so nearer pieces overlap them.
  for (let i = pile.length - 1; i >= 0; i--) {
    const art = farmItemCanvas(pile[i]), [x, y] = SPOTS[i];
    if (art) c.drawImage(art, 0, 0, art.width, art.height, x, y, ICON, ICON);
    else { c.fillStyle = '#c79a5a'; c.fillRect(x + 3, y + 6, 10, 8); }
  }
  const box = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  box(0, 22, 2, 6, '#5e4633'); box(38, 22, 2, 6, '#5e4633'); box(2, 22, 36, 4, '#9c7848'); box(0, 26, 40, 2, '#5e4633');
  for (let x = 3; x < 37; x += 8) box(x, 22, 2, 4, '#d5b071');
  box(2, 22, 36, 1, '#dfbc82');
  return cv;
}
