import type { FarmCookMethod } from '@cziu/shared';

/** Canvas size of every bench prop; the layer anchors it bottom-centre on the prep bench. */
export const FARM_COOK_ART_W = 28, FARM_COOK_ART_H = 22;
/** Where the flame or the oven glow goes, from the art's top-left. */
export const FARM_COOK_FIRE: Record<FarmCookMethod, { x: number; y: number; w: number } | null> = {
  fry: { x: 7, y: 15, w: 12 }, simmer: { x: 8, y: 15, w: 11 }, bake: { x: 7, y: 9, w: 13 }, mix: null,
};
/** The mouth of the vessel, where ingredients land and steam rises. */
export const FARM_COOK_MOUTH: Record<FarmCookMethod, { x: number; y: number }> = {
  fry: { x: 13, y: 7 }, simmer: { x: 13, y: 5 }, bake: { x: 13, y: 4 }, mix: { x: 13, y: 11 },
};

function canvas() {
  const cv = document.createElement('canvas');
  cv.width = FARM_COOK_ART_W; cv.height = FARM_COOK_ART_H;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const box = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  return { cv, box };
}

/** A two-ring camping burner on the bench, the shared base for the wok and the pot. */
function burner(box: (x: number, y: number, w: number, h: number, color: string) => void) {
  box(4, 18, 20, 3, '#3c3a33'); box(5, 17, 18, 1, '#6d6a5c'); box(4, 21, 20, 1, '#29261f');
  box(6, 16, 2, 2, '#57544a'); box(20, 16, 2, 2, '#57544a');
  box(22, 18, 4, 2, '#8b6a3c'); box(24, 17, 2, 1, '#d6b46c');
}

/** The vessel each method uses; all are code-drawn in the kitchen's muted palette. */
export function farmCookVesselArt(method: FarmCookMethod): HTMLCanvasElement {
  const { cv, box } = canvas();
  if (method === 'fry') {
    burner(box);
    box(5, 8, 17, 2, '#5c605b'); box(4, 7, 19, 1, '#a9ada0');
    box(6, 10, 15, 2, '#45494a'); box(8, 12, 11, 2, '#373a3b'); box(10, 14, 7, 1, '#2b2d2d');
    box(7, 9, 4, 1, '#7d8279');
    box(22, 8, 5, 2, '#7a5530'); box(26, 7, 2, 2, '#56391f');
  } else if (method === 'simmer') {
    burner(box);
    box(7, 4, 13, 1, '#e8c79a'); box(6, 5, 15, 2, '#b8693b');
    box(6, 7, 15, 7, '#c4773f'); box(6, 9, 15, 1, '#8f4a26'); box(7, 13, 13, 2, '#8a4524');
    box(8, 7, 3, 4, '#e2a066');
    box(3, 7, 3, 2, '#7b4020'); box(21, 7, 3, 2, '#7b4020');
    box(8, 5, 11, 1, '#5b3a22');
  } else if (method === 'bake') {
    // A small tabletop oven in the same teal as the big one by the door, so it reads as kitchen equipment.
    box(3, 2, 22, 17, '#425f58'); box(4, 3, 20, 15, '#74938c'); box(4, 3, 20, 1, '#a7bcb0');
    box(6, 6, 15, 9, '#2f2a20'); box(7, 7, 13, 7, '#554a35');
    box(6, 16, 15, 1, '#d6caa0'); box(21, 5, 2, 2, '#e1c36d'); box(21, 9, 2, 2, '#b9c4a8');
    box(4, 19, 3, 2, '#2c3b37'); box(21, 19, 3, 2, '#2c3b37');
  } else {
    box(3, 18, 22, 3, '#a8834e'); box(3, 18, 22, 1, '#d2ae72'); box(3, 21, 22, 1, '#6b4f2c');
    box(6, 10, 16, 2, '#f0eadb'); box(5, 9, 18, 1, '#ffffff');
    box(6, 12, 16, 3, '#d8e0d0'); box(6, 13, 16, 1, '#6f8f9a'); box(8, 15, 12, 2, '#b9c6bd'); box(10, 17, 8, 1, '#8ea29a');
    box(7, 10, 4, 1, '#ffffff');
  }
  return cv;
}

/** Bread or roots through the oven window, shown only while baking. */
export function farmCookOvenFillArt(): HTMLCanvasElement {
  const { cv, box } = canvas();
  box(8, 11, 5, 3, '#edc27b'); box(14, 11, 5, 3, '#edc27b'); box(8, 13, 11, 1, '#aa7141');
  return cv;
}
