import { farmItemCanvas } from './farmItemAtlas';

/**
 * The picnic mat's look, cut from the Stardew Valley sheets the project owner supplied (tools/campus-art/picnic_atlas.py
 * builds public/assets/campus/picnic-stardew.png and lists every source rectangle): three cloths, the Egg Festival
 * basket without its eggs, the blue glazed planter as a vase, the dust puff and the glint. The food and flowers are the
 * players' real item icons, never scaled.
 */
export const CAMPUS_PICNIC_MAT_W = 44, CAMPUS_PICNIC_MAT_H = 28, CAMPUS_PICNIC_MAT_VARIANTS = 3;
const PIECES = {
  basketBack: [0, 28], basketFront: [16, 28], vaseBack: [32, 28], vaseFront: [48, 28],
  dust0: [64, 28], dust1: [80, 28], dust2: [96, 28], dust3: [112, 28], dust4: [128, 28],
  sparkle0: [144, 28], sparkle1: [160, 28], sparkle2: [176, 28], sparkle3: [192, 28],
} as const;
export type CampusPicnicPiece = keyof typeof PIECES;
/** The puff as the cloth settles: small, then breaking up (the largest frame is too big for a picnic cloth). */
export const CAMPUS_PICNIC_DUST = ['dust0', 'dust1', 'dust2', 'dust4'] as const;
export const CAMPUS_PICNIC_SPARKLE = ['sparkle0', 'sparkle1', 'sparkle2', 'sparkle3'] as const;

let sheet: HTMLImageElement | null = null;
let loading: Promise<void> | null = null;
export function loadCampusPicnicArt(): Promise<void> {
  return loading ??= new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => { sheet = image; resolve(); };
    image.onerror = () => { loading = null; reject(new Error('野餐垫素材加载失败')); };
    image.src = `${import.meta.env.BASE_URL}assets/campus/picnic-stardew.png`;
  });
}
export const campusPicnicArtReady = () => !!sheet;

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  return { cv, c };
}
function cut(x: number, y: number, w: number, h: number) {
  const { cv, c } = canvas(w, h);
  if (sheet) c.drawImage(sheet, x, y, w, h, 0, 0, w, h);
  return cv;
}

/** The same owner always lays the same cloth, so neighbouring mats are told apart at a glance. */
export const campusPicnicVariant = (owner: number) => ((owner % CAMPUS_PICNIC_MAT_VARIANTS) + CAMPUS_PICNIC_MAT_VARIANTS) % CAMPUS_PICNIC_MAT_VARIANTS;
/** 0 red gingham, 1 blue gingham, 2 the cream festival cloth. */
export function campusPicnicMatArt(variant = 0): HTMLCanvasElement {
  return cut(variant * CAMPUS_PICNIC_MAT_W, 0, CAMPUS_PICNIC_MAT_W, CAMPUS_PICNIC_MAT_H);
}
export function campusPicnicPieceArt(piece: CampusPicnicPiece): HTMLCanvasElement {
  const [x, y] = PIECES[piece];
  return cut(x, y, 16, 16);
}

/** The cloth rolled up: a short cylinder of its hem colour, lit on top, as long as the side it rolls along. */
export function campusPicnicRollArt(variant: number, length: number, vertical: boolean): HTMLCanvasElement {
  const mat = campusPicnicMatArt(variant), probe = mat.getContext('2d')!;
  const at = (x: number, y: number) => { const d = probe.getImageData(x, y, 1, 1).data; return `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`; };
  const binding = at(22, 1), hem = at(22, 2), cloth = at(22, 9), shade = at(22, CAMPUS_PICNIC_MAT_H - 3);
  const { cv, c } = vertical ? canvas(length, 5) : canvas(5, length);
  const band = (i: number, color: string) => { c.fillStyle = color; if (vertical) c.fillRect(1, i, length - 2, 1); else c.fillRect(i, 1, 1, length - 2); };
  [binding, hem, cloth, shade, binding].forEach((color, i) => band(i, color));
  c.fillStyle = binding;
  if (vertical) { c.fillRect(0, 1, 1, 3); c.fillRect(length - 1, 1, 1, 3); } else { c.fillRect(1, 0, 3, 1); c.fillRect(1, length - 1, 3, 1); }
  return cv;
}

/** Up to three portions of the food heaped in the basket: the icons overlap, the weave and handle in front of them. */
export function campusPicnicBasketArt(item: string | null, portions: number): HTMLCanvasElement {
  const { cv, c } = canvas(22, 20);
  c.drawImage(campusPicnicPieceArt('basketBack'), 3, 4);
  const art = item ? farmItemCanvas(item) : null, n = Math.max(0, Math.min(3, portions));
  if (art) for (const [x, y] of ([[], [[3, 1]], [[0, 2], [6, 2]], [[0, 2], [6, 2], [3, 0]]] as [number, number][][])[n]) c.drawImage(art, 0, 0, 16, 16, x, y, 16, 16);
  c.drawImage(campusPicnicPieceArt('basketFront'), 3, 4);
  return cv;
}

/** The vase without its flowers: the flowers stand in it as their own sprites, so they can sway. */
export const campusPicnicVaseBack = () => campusPicnicPieceArt('vaseBack');
export const campusPicnicVaseFront = () => campusPicnicPieceArt('vaseFront');
/**
 * Where each flower stands for one, two or three in the vase (offsets of its 16 px icon from the vase's top-left), in
 * the order they were put in; the middle of three is tallest and drawn behind the other two.
 */
export function campusPicnicFlowerSpots(n: number): { x: number; y: number; back: boolean }[] {
  if (n <= 1) return [{ x: 0, y: -7, back: false }];
  if (n === 2) return [{ x: -3, y: -6, back: false }, { x: 3, y: -5, back: false }];
  return [{ x: -4, y: -6, back: false }, { x: 4, y: -5, back: false }, { x: 0, y: -8, back: true }];
}
export const campusPicnicFlowerArt = (item: string) => farmItemCanvas(item);
