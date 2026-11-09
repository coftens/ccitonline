import Phaser from 'phaser';
import { PX_PER_M } from '../art/ground';

/**
 * Something standing that casts a shadow (metres): a crown / head whose footprint is an ellipse rx × ry, from cb to
 * cb + ch above the ground, on a trunk / pole tw wide (0 = none). People are a crown from the ground up.
 */
export interface Caster {
  x: number;
  y: number;
  rx: number;
  ry: number;
  cb: number;
  ch: number;
  tw: number;
}

/** Calls add for every caster standing in the rectangle (metres). */
export type CasterQuery = (x0: number, y0: number, x1: number, y1: number, add: (c: Caster) => void) => void;

/** above the ground decals and terrain (−450 / −440), below the route line (−300) and everything that stands */
const DEPTH = -350;
const RGB = [22, 36, 27];
/** no longer than this many metres per metre of height (the sun just over the horizon) */
const MAX_LEN = 3.0;
/** over this many world px across (the map overview) shadows are off */
const MAX_PX = 2600;
/** world px painted past the view on every side, so the camera can move a while before a repaint */
const PAD = 224;
const S = PX_PER_M;

/**
 * Sun shadows of trees, shrubs, lamps and people (第七批 #6; buildings cast none, by request). The still casters are
 * painted opaque into one canvas a little bigger than the view — overlapping shadows merge instead of stacking
 * darker — and shown translucent; it is repainted only when the view nears its edge or the sun has moved. People get
 * a stretched ellipse each, every frame. Long to the west in the morning, short to the north at noon, long to the
 * east in the evening, faint under cloud, gone at night.
 */
export class ShadowLayer {
  private readonly cv = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly img: Phaser.GameObjects.Image;
  private readonly people: Phaser.GameObjects.Image[] = [];
  /** the painted area (world px) and the sun it was painted for */
  private area = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private sun = { elev: -90, az: 0 };
  private paintedAt = 0;
  /** casters painted at the last repaint, people drawn last frame (tests / perf) */
  drawn = 0;
  dynamic = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.cv.width = this.cv.height = 64;
    this.ctx = this.cv.getContext('2d', { willReadFrequently: true })!;
    this.tex = scene.textures.addCanvas('sh_canvas', this.cv)!;
    this.img = scene.add.image(0, 0, 'sh_canvas').setOrigin(0, 0).setDepth(DEPTH).setName('shadow').setVisible(false);
    if (!scene.textures.exists('sh_disc')) {
      const d = document.createElement('canvas');
      d.width = d.height = 16;
      const g = d.getContext('2d')!;
      g.fillStyle = `rgb(${RGB.join(',')})`;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 64) g.fillRect(x, y, 1, 1);
      scene.textures.addCanvas('sh_disc', d);
    }
  }

  /**
   * elev / az: the sun (degrees; azimuth clockwise from north); strength 0 … 1 (cloud); still: plants, lamps;
   * moving: people.
   */
  update(cam: Phaser.Cameras.Scene2D.Camera, elev: number, az: number, strength: number, still: CasterQuery, moving: CasterQuery) {
    const v = cam.worldView;
    const sunK = Math.max(0, Math.min(1, (elev - 0.5) / 7));
    const alpha = 0.3 * sunK * strength;
    if (alpha < 0.02 || v.width > MAX_PX || v.height > MAX_PX) return this.hide();
    // ground direction away from the sun (x east, y south) and length per metre of height — a touch shorter than
    // true: in this view north and up both point up the screen, so true winter-noon shadows would stick out over
    // the crowns
    const a = (az * Math.PI) / 180;
    const sx = -Math.sin(a), sy = Math.cos(a);
    const L = Math.min(MAX_LEN, 0.75 / Math.tan((Math.max(elev, 1) * Math.PI) / 180));
    const ar = this.area, now = performance.now();
    const stale = v.x - 48 < ar.x0 || v.y - 48 < ar.y0 || v.right + 48 > ar.x1 || v.bottom + 48 > ar.y1
      || Math.abs(elev - this.sun.elev) > 0.4 || Math.abs(az - this.sun.az) > 0.6 || now - this.paintedAt > 30000;
    if (stale) this.paint(v, elev, az, sx, sy, L, still);
    if (!this.img.visible) this.img.setVisible(true);
    if (this.img.alpha !== alpha) this.img.setAlpha(alpha);
    // people: an ellipse from the feet away from the sun
    const rot = Math.atan2(sy, sx);
    let n = 0;
    moving(v.x / S - 2, v.y / S - 2, v.right / S + 2, v.bottom / S + 2, (c) => {
      let im = this.people[n];
      if (!im) {
        im = this.scene.add.image(0, 0, 'sh_disc').setOrigin(0.08, 0.5).setDepth(DEPTH + 1).setName('shadow');
        this.people.push(im);
      }
      const len = Math.max(c.rx * 2, c.ch * L) * S;
      im.setPosition(Math.round(c.x * S), Math.round(c.y * S - 1)).setRotation(rot).setScale(len / 16, (c.rx * 2 * S) / 16)
        .setAlpha(alpha).setVisible(true);
      n++;
    });
    for (let i = n; i < this.people.length; i++) if (this.people[i].visible) this.people[i].setVisible(false);
    this.dynamic = n;
  }

  private paint(v: Phaser.Geom.Rectangle, elev: number, az: number, sx: number, sy: number, L: number, casters: CasterQuery) {
    const x0 = Math.floor(v.x - PAD), y0 = Math.floor(v.y - PAD);
    const W = Math.ceil(v.width + 2 * PAD), H = Math.ceil(v.height + 2 * PAD);
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
      this.tex.setSize(W, H);
    }
    const g = this.ctx;
    g.clearRect(0, 0, W, H);
    g.fillStyle = `rgb(${RGB.join(',')})`;
    g.strokeStyle = g.fillStyle;
    g.lineCap = 'butt';
    const reach = Math.min(400, 16 * L * S);
    let n = 0;
    casters((x0 - reach) / S, (y0 - reach) / S, (x0 + W + reach) / S, (y0 + H + reach) / S, (c) => {
      const fx = c.x * S - x0, fy = c.y * S - y0;
      // the trunk / pole: a bar from the foot to under the crown's bottom
      if (c.tw > 0 && c.cb > 0) {
        g.lineWidth = Math.max(1, c.tw * S);
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx + sx * c.cb * L * S, fy + sy * c.cb * L * S);
        g.stroke();
      }
      // the crown: its footprint swept along the shadow from its bottom to its top, fuller in the middle
      const run = c.ch * L * S;
      const steps = Math.max(1, Math.min(10, Math.ceil(run / 3)));
      g.beginPath();
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const z = c.cb + c.ch * t;
        const prof = c.cb > 0 ? Math.sqrt(Math.max(0.12, 1 - (2 * t - 1) ** 2)) : 1 - t * 0.55;
        const px = fx + sx * z * L * S, py = fy + sy * z * L * S;
        g.moveTo(px + c.rx * S * prof, py);
        g.ellipse(px, py, Math.max(0.5, c.rx * S * prof), Math.max(0.5, c.ry * S * prof), 0, 0, Math.PI * 2);
      }
      g.fill();
      n++;
    });
    // hard pixel edges (no anti-aliased fringe): every pixel is either shadow or not
    const img = g.getImageData(0, 0, W, H), d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
    g.putImageData(img, 0, 0);
    this.tex.refresh();
    this.img.setPosition(x0, y0);
    this.area = { x0, y0, x1: x0 + W, y1: y0 + H };
    this.sun = { elev, az };
    this.paintedAt = performance.now();
    this.drawn = n;
  }

  /** The shadow canvas's alpha at world px (X, Y) (tests): 255 = in shadow, −1 = outside the painted area. */
  probe(X: number, Y: number): number {
    const x = Math.round(X - this.area.x0), y = Math.round(Y - this.area.y0);
    if (x < 0 || y < 0 || x >= this.cv.width || y >= this.cv.height) return -1;
    return this.ctx.getImageData(x, y, 1, 1).data[3];
  }

  get info() {
    return { ...this.area, alpha: this.img.alpha, visible: this.img.visible, people: this.dynamic };
  }

  hide() {
    if (this.img.visible) this.img.setVisible(false);
    for (const p of this.people) if (p.visible) p.setVisible(false);
    this.drawn = 0;
  }
}
