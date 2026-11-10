/** Pixel helpers shared by the structure painters (landmarks, entrances): a small RGBA buffer, crisp pixel text. */
import { CLUB_TEXT, type CampusStructure } from '@cziu/shared';
import { hex, pack, type RGB } from './noise';
import { PX_PER_M } from './ground';
import type { ElevZone } from '../world/elevation';

export const S = PX_PER_M;
export const STRUCT_Z = 12; // px per metre of height
export const OUTLINE = hex('#2b1d1a');
export const STRUCT_FONT = "12px 'Fusion Pixel 12px Proportional SC', sans-serif";

export interface StructurePart {
  canvas: HTMLCanvasElement;
  /** world px of the canvas' top-left corner */
  x: number;
  y: number;
  depth: number;
  /** fade out while it hides the player (a tall thing north of a building, seen only through it) */
  fade?: boolean;
  /** Fraction of scene dimming restored by a local sign light (0 normal, 1 unshaded). */
  nightLift?: number;
}

export interface StructureArt {
  parts: StructurePart[];
  /** collision boxes, metres [x0, y0, x1, y1] */
  solids: [number, number, number, number][];
  /** ground that is not at 0 (stairs, terraces, sunken plaza): characters are drawn lifted by it */
  elev?: ElevZone[];
  /** animated (社团展位): the parts' canvases at frame t = 0..3, same order as parts; StructureLayer cycles them */
  frames?: (t: number) => HTMLCanvasElement[];
}

const PAINTED_TEXT: Record<string, string> = { lib_south: 'LIBRARY图书馆', lib_north: '图书馆', canteen1_west: '天润楼第一食堂1st Canteen', kiosk: '蜜雪冰城Cotti Coffee库迪咖啡', club_stall: CLUB_TEXT };

/** Text that must be in the loaded font subsets before painting. */
export function structureText(list: CampusStructure[]): string {
  // + the lettering the grand entrances paint themselves
  return list.map((s) => (s.text ?? '') + (PAINTED_TEXT[s.t] ?? '')).join('');
}

/** Small RGBA pixel buffer with shape helpers. */
export class Pix {
  readonly img: ImageData;
  readonly buf: Uint32Array;
  constructor(readonly w: number, readonly h: number) {
    this.img = new ImageData(w, h);
    this.buf = new Uint32Array(this.img.data.buffer);
  }
  set(x: number, y: number, c: RGB, k = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.buf[y * this.w + x] = pack(c[0] * k, c[1] * k, c[2] * k);
  }
  rect(x0: number, y0: number, w: number, h: number, c: RGB, k = 1) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, k);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, k = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, k);
  }
  filled(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.buf[y * this.w + x] >>> 24 > 0;
  }
  /** Dark 1 px outline around everything painted so far (Stardew look). */
  outline(c: RGB = OUTLINE) {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.filled(x, y)) continue;
      if (this.filled(x - 1, y) || this.filled(x + 1, y) || this.filled(x, y - 1) || this.filled(x, y + 1)) add.push(y * this.w + x);
    }
    const o = pack(...c);
    for (const i of add) this.buf[i] = o;
  }
  canvas(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w;
    cv.height = this.h;
    cv.getContext('2d')!.putImageData(this.img, 0, 0);
    return cv;
  }
}

/** Crisp pixel text: the font rendered to a canvas, alpha thresholded → list of lit pixels. */
export function textPixels(text: string): { w: number; h: number; on: Uint8Array } {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  ctx.font = STRUCT_FONT;
  const w = Math.ceil(ctx.measureText(text).width) + 2, h = 14;
  cv.width = w;
  cv.height = h;
  ctx.font = STRUCT_FONT;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000';
  ctx.fillText(text, 1, 1);
  const d = ctx.getImageData(0, 0, w, h).data;
  const on = new Uint8Array(w * h);
  // the browser smears each font pixel into its neighbours (alpha ~110–200): only the solid core is the glyph
  for (let i = 0; i < w * h; i++) on[i] = d[i * 4 + 3] > 200 ? 1 : 0;
  return { w, h, on };
}

export function drawText(p: Pix, text: string, cx: number, cy: number, c: RGB, shadow?: RGB) {
  const t = textPixels(text);
  const x0 = Math.round(cx - t.w / 2), y0 = Math.round(cy - t.h / 2);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    if (!t.on[y * t.w + x]) continue;
    if (shadow) p.set(x0 + x + 1, y0 + y + 1, shadow);
  }
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.set(x0 + x, y0 + y, c);
}

/** Box seen in 3/4: top face (d px deep) above a front face (h px tall); returns the front face's top row. */
export function box(p: Pix, x0: number, y0: number, w: number, d: number, h: number, topC: RGB, frontC: RGB) {
  p.rect(x0, y0, w, d, topC);
  p.rect(x0, y0, w, 1, topC, 1.08);
  p.rect(x0, y0 + d, w, h, frontC);
  p.rect(x0, y0 + d, w, 1, frontC, 0.82);
  return y0 + d;
}

export const part = (p: Pix, ax: number, ay: number, wx: number, wy: number, depth: number): StructurePart =>
  ({ canvas: p.canvas(), x: Math.round(wx * S - ax), y: Math.round(wy * S - ay), depth: Math.round(depth * S) });
