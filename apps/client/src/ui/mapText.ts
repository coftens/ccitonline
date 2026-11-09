/** Shared by the M map and the minimap (第九批 #5 #6): category colours / names, short place names, label boxes. */

/** marker colour per label category */
export const CAT_DOT: Record<string, string> = {
  teach: '#3d7cc4', lab: '#2f9b8f', library: '#5b5fc7', admin: '#8a6a3a', dorm: '#e0803a', dining: '#d9a520',
  sport: '#3f9b4a', shop: '#d0577f', service: '#9a6ad0', landscape: '#6a9a3a', gate: '#c0392b', bridge: '#9c7a4a',
  utility: '#7a7468',
};

export const CAT_NAME: Record<string, string> = {
  teach: '教学', lab: '实训', library: '图书馆', admin: '行政', dorm: '宿舍', dining: '餐饮', sport: '运动',
  shop: '商店', service: '服务', landscape: '景观', gate: '校门', bridge: '桥', utility: '设施',
};

/** 「超市（11号公寓北）」→「超市」: the bracket is for the archive, the map has the position */
export const shortName = (name: string) => name.replace(/[（(].*?[)）]/g, '').trim() || name;

/** Text boxes already placed (screen px): a new label is drawn only where it overlaps none of them. */
export class LabelBoxes {
  private readonly boxes: [number, number, number, number][] = [];

  fits(x0: number, y0: number, x1: number, y1: number, pad = 2): boolean {
    return !this.boxes.some(([a, b, c, d]) => x0 < c + pad && x1 > a - pad && y0 < d + pad && y1 > b - pad);
  }

  add(x0: number, y0: number, x1: number, y1: number) {
    this.boxes.push([x0, y0, x1, y1]);
  }
}

/** A filled triangle pointing along (dx, dy) — the player's arrow. */
export function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, r: number, fill: string, edge: string) {
  const a = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25);
  ctx.lineTo(x + Math.cos(a + 2.45) * r, y + Math.sin(a + 2.45) * r);
  ctx.lineTo(x + Math.cos(a) * -r * 0.35, y + Math.sin(a) * -r * 0.35);
  ctx.lineTo(x + Math.cos(a - 2.45) * r, y + Math.sin(a - 2.45) * r);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A map pin (errand / mystery / nav target): a coloured square on a dark rim, a letter in it. */
export function pin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, letter = '', r = 6) {
  ctx.fillStyle = '#2b1d1a';
  ctx.fillRect(Math.round(x - r - 1), Math.round(y - r - 1), r * 2 + 2, r * 2 + 2);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x - r), Math.round(y - r), r * 2, r * 2);
  if (letter) {
    ctx.fillStyle = '#fff8e8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(9, r * 2 - 2)}px 'Fusion Pixel 12px Proportional SC', sans-serif`;
    ctx.fillText(letter, Math.round(x), Math.round(y) + 1);
  }
}

/** One marker the map / minimap shows besides the places (errand steps, mystery leads, the nav target). */
export interface MapMark {
  x: number;
  y: number;
  color: string;
  /** one character in the pin */
  letter: string;
  /** hover / list text */
  text: string;
}
