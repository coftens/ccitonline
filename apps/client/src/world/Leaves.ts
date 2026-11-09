import Phaser from 'phaser';
import { PX_PER_M } from '../art/ground';
import { pack, type RGB } from '../art/noise';

/** A tree that sheds this season: foot (metres), crown half-width, crown bottom / height (m), leaf colours, rate 0 … 1. */
export interface Shedder {
  x: number;
  y: number;
  rx: number;
  cb: number;
  ch: number;
  cols: RGB[];
  rate: number;
  /** petals (small, pale, slower) rather than leaves */
  petals?: boolean;
}

interface Leaf {
  img: Phaser.GameObjects.Image;
  /** ground position under the leaf (m), height above it (m) */
  gx: number;
  gy: number;
  h: number;
  vh: number;
  sway: number;
  phase: number;
  /** seconds since it landed (−1 = still falling) */
  rest: number;
  stay: number;
  flipT: number;
  frame: number;
  key: string;
}

const MAX = 160;
const Z = 9.6;   // px per metre up
const S = PX_PER_M;
/** leaves a second per tree at rate 1 in calm air */
const BASE = 0.22;

/**
 * Falling leaves and petals (第七批 #5): spawned in the crowns of the trees around the view that shed this season,
 * they flutter down (side to side, tumbling between three shapes, drifting with the wind), lie on the ground a
 * while and fade. Spring: cherry petals; summer: a few green leaves; autumn: ginkgo gold, maple red, plane-tree brown,
 * the most of the year; winter: nothing. A small pool of images, nothing when the view is the map overview.
 */
export class Leaves {
  private readonly pool: Leaf[] = [];
  private readonly keys = new Set<string>();
  private carry = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  get active(): number {
    return this.pool.filter((l) => l.img.visible).length;
  }

  /** wind 0 … ~1.2; shedders(x0, y0, x1, y1) lists the shedding trees in that rectangle (metres). */
  update(cam: Phaser.Cameras.Scene2D.Camera, dt: number, now: number, wind: number, on: boolean,
    shedders: (x0: number, y0: number, x1: number, y1: number) => Shedder[]) {
    const v = cam.worldView;
    const t = now / 1000;
    if (!on || v.width > 2600) {
      for (const l of this.pool) if (l.img.visible) l.img.setVisible(false);
      return;
    }
    // spawn
    const src = shedders(v.x / S - 4, v.y / S - 10, v.right / S + 4, v.bottom / S + 4);
    let total = 0;
    for (const s of src) total += s.rate;
    this.carry += total * BASE * (0.6 + wind) * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      let pick = Math.random() * total;
      const s = src.find((q) => (pick -= q.rate) <= 0) ?? src[src.length - 1];
      if (s) this.spawn(s);
    }
    // move
    const drift = 0.25 + wind * 0.9;   // m/s to the east (the prevailing breeze), gusting
    for (const l of this.pool) {
      if (!l.img.visible) continue;
      if (l.rest < 0) {
        l.h -= l.vh * dt;
        l.gx += (drift * (0.6 + 0.4 * Math.sin(t * 0.7 + l.phase))) * dt;
        l.flipT -= dt;
        if (l.flipT <= 0) {
          l.flipT = 0.14 + Math.random() * 0.12;
          l.frame = (l.frame + 1) % 3;
          l.img.setTexture(`${l.key}_${l.frame}`);
        }
        if (l.h <= 0) { l.h = 0; l.rest = 0; }
      } else {
        l.rest += dt;
        if (l.rest > l.stay) {
          const a = 1 - (l.rest - l.stay) / 1.5;
          if (a <= 0) { l.img.setVisible(false); continue; }
          l.img.setAlpha(a);
        }
      }
      const sway = l.rest < 0 ? Math.sin(t * 2.3 + l.phase) * l.sway : 0;
      const X = Math.round((l.gx + sway) * S), Y = Math.round(l.gy * S - l.h * Z);
      l.img.setPosition(X, Y).setDepth(l.gy * S + 0.5);
    }
  }

  private spawn(s: Shedder) {
    let l = this.pool.find((q) => !q.img.visible);
    if (!l) {
      if (this.pool.length >= MAX) return;
      l = { img: this.scene.add.image(0, 0, '__WHITE').setOrigin(0.5, 1).setName('leaf'), gx: 0, gy: 0, h: 0, vh: 0, sway: 0, phase: 0, rest: -1, stay: 0, flipT: 0, frame: 0, key: '' };
      this.pool.push(l);
    }
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s.rx * 0.85;
    l.gx = s.x + Math.cos(a) * r;
    l.gy = s.y + Math.sin(a) * r * 0.6;
    l.h = s.cb + s.ch * (0.15 + Math.random() * 0.6);
    l.vh = s.petals ? 0.45 + Math.random() * 0.3 : 0.7 + Math.random() * 0.5;
    l.sway = s.petals ? 0.35 : 0.25 + Math.random() * 0.2;
    l.phase = Math.random() * 6.28;
    l.rest = -1;
    l.stay = 3 + Math.random() * 5;
    l.flipT = Math.random() * 0.2;
    l.frame = Math.floor(Math.random() * 3);
    l.key = this.texture(s.cols[Math.floor(Math.random() * s.cols.length)], !!s.petals);
    l.img.setTexture(`${l.key}_${l.frame}`).setAlpha(1).setVisible(true);
  }

  /** Three tumbling shapes of a leaf (3 px, darker edge) or a petal (2 px) in one colour. */
  private texture(c: RGB, petal: boolean): string {
    const key = `leaf_${petal ? 'p' : 'l'}_${c.map((x) => Math.round(x)).join('_')}`;
    if (this.keys.has(key)) return key;
    const dk: RGB = [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
    const shapes: [number, number, boolean][][] = petal
      ? [[[0, 0, false], [1, 0, false], [0, 1, false], [1, 1, true]], [[0, 0, false], [1, 0, true]], [[0, 0, false], [0, 1, true]]]
      : [[[0, 0, false], [1, 0, false], [2, 0, true], [0, 1, true], [1, 1, false]],
         [[1, 0, false], [0, 1, false], [1, 1, false], [1, 2, true]],
         [[0, 0, true], [1, 0, false], [2, 0, false]]];
    shapes.forEach((px, i) => {
      const cv = document.createElement('canvas');
      cv.width = 3;
      cv.height = 3;
      const g = cv.getContext('2d')!;
      const img = g.createImageData(3, 3);
      const buf = new Uint32Array(img.data.buffer);
      for (const [x, y, edge] of px) buf[(y + (petal ? 1 : 0)) * 3 + x] = pack(...(edge ? dk : c));
      g.putImageData(img, 0, 0);
      this.scene.textures.addCanvas(`${key}_${i}`, cv);
    });
    this.keys.add(key);
    return key;
  }
}
