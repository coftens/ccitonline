import Phaser from 'phaser';
import { PX_PER_M } from '../art/ground';

export type RGB = [number, number, number];
/** a light source in metres: a cone when `dir` is set (half-angle `half`), else a point light */
export interface Light { x: number; y: number; reach: number; color: RGB; power: number; dir?: number; half?: number }
export interface LightFrame {
  /** 'dark': the scene is multiplied by ambient + lights (a building after lights-out); 'night': lights are added on
   *  top of the night tint (outdoors) */
  mode: 'off' | 'dark' | 'night';
  ambient: RGB;
  lights: Light[];
  /** true where light cannot pass (walls, buildings) */
  blocked: (x: number, y: number) => boolean;
}

/** The map is drawn at a third of the screen and scaled up: soft edges for free, cheap enough for phones. */
const SCALE = 3;
const RAYS_CONE = 44;
const RAYS_POINT = 56;

/**
 * Real light for the world: each lamp is a cone or a point, falls off with distance (roughly inverse-square with a soft
 * end), is brightest along its axis, and stops at walls — the rays are cast through the floor plan (or the campus
 * collision grid outdoors), so nothing shines through a wall. In a dark building the whole scene is multiplied by the
 * light map (what the beam misses stays dark, what it hits keeps its own colours); outdoors at night the beam is added
 * to the night tint instead. Drawn into a small canvas once per frame and laid over the camera's view, below the
 * labels and name tags.
 */
export class Lighting {
  private readonly cv = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private readonly scratch = document.createElement('canvas');
  private readonly s: CanvasRenderingContext2D;
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly img: Phaser.GameObjects.Image;
  private mode: LightFrame['mode'] = 'off';
  private readonly conic: boolean;

  constructor(private readonly scene: Phaser.Scene) {
    this.cv.width = 64; this.cv.height = 64;
    this.g = this.cv.getContext('2d')!;
    this.s = this.scratch.getContext('2d')!;
    this.conic = typeof this.s.createConicGradient === 'function';
    this.tex = scene.textures.addCanvas('lightmap', this.cv)!;
    // 'light' keeps DayNight from tinting it; just under the labels / name tags / bubbles (9e5)
    this.img = scene.add.image(0, 0, 'lightmap').setOrigin(0, 0).setDepth(8.99e5).setName('light').setVisible(false);
  }

  get active() { return this.mode !== 'off'; }

  update(frame: LightFrame, cam: Phaser.Cameras.Scene2D.Camera) {
    if (frame.mode !== this.mode) {
      this.mode = frame.mode;
      this.img.setVisible(frame.mode !== 'off').setBlendMode(frame.mode === 'dark' ? Phaser.BlendModes.MULTIPLY : Phaser.BlendModes.ADD);
    }
    if (frame.mode === 'off') return;
    const W = Math.max(32, Math.round(cam.width / SCALE)), H = Math.max(32, Math.round(cam.height / SCALE));
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; this.tex.setSize(W, H); }
    const v = cam.worldView, g = this.g;
    const kx = W / v.width, ky = H / v.height;
    const toX = (x: number) => (x * PX_PER_M - v.x) * kx, toY = (y: number) => (y * PX_PER_M - v.y) * ky;
    g.globalCompositeOperation = 'source-over';
    const [ar, ag, ab] = frame.ambient;
    g.fillStyle = frame.mode === 'dark' ? `rgb(${ar * 255 | 0},${ag * 255 | 0},${ab * 255 | 0})` : '#000';
    g.fillRect(0, 0, W, H);
    const pad = 2 + Math.max(...frame.lights.map((l) => l.reach), 0);
    const left = v.x / PX_PER_M - pad, top = v.y / PX_PER_M - pad, right = (v.x + v.width) / PX_PER_M + pad, bottom = (v.y + v.height) / PX_PER_M + pad;
    for (const l of frame.lights) {
      if (l.x < left || l.x > right || l.y < top || l.y > bottom || l.power <= 0) continue;
      this.light(l, frame, toX, toY, (kx + ky) / 2 * PX_PER_M);
    }
    this.tex.refresh();
    this.img.setPosition(v.x, v.y).setDisplaySize(v.width, v.height);
  }

  /** one light: occluded shape × radial falloff × angular profile, added into the map */
  private light(l: Light, frame: LightFrame, toX: (x: number) => number, toY: (y: number) => number, pxPerM: number) {
    const R = l.reach * pxPerM, size = Math.ceil(R * 2 + 4);
    if (size < 4) return;
    if (this.scratch.width < size || this.scratch.height < size) { this.scratch.width = Math.max(size, this.scratch.width); this.scratch.height = Math.max(size, this.scratch.height); }
    const s = this.s, cx = toX(l.x), cy = toY(l.y), ox = cx - size / 2, oy = cy - size / 2, lx = size / 2, ly = size / 2;
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, size, size);
    const [r, g, b] = l.color.map((c) => Math.round(c * 255));
    const col = (a: number) => `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a * l.power)).toFixed(3)})`;
    // angular profile: bright along the axis, a soft rim, nothing past it
    if (l.dir !== undefined && this.conic) {
      const half = l.half ?? .4, soft = Math.min(.35, half * .6), T = Math.PI * 2;
      const cg = s.createConicGradient(l.dir - Math.PI, lx, ly);
      const at = (da: number) => .5 + da / T;
      cg.addColorStop(0, col(0)); cg.addColorStop(Math.max(0, at(-half - soft)), col(0));
      cg.addColorStop(at(-half), col(.38)); cg.addColorStop(at(-half * .5), col(.82)); cg.addColorStop(.5, col(1));
      cg.addColorStop(at(half * .5), col(.82)); cg.addColorStop(at(half), col(.38));
      cg.addColorStop(Math.min(1, at(half + soft)), col(0)); cg.addColorStop(1, col(0));
      s.fillStyle = cg;
    } else s.fillStyle = col(1);
    s.fillRect(0, 0, size, size);
    // distance: about inverse-square near the lamp, eased to nothing at the reach
    s.globalCompositeOperation = 'destination-in';
    const rg = s.createRadialGradient(lx, ly, 0, lx, ly, R);
    rg.addColorStop(0, '#000'); rg.addColorStop(.1, 'rgba(0,0,0,.95)'); rg.addColorStop(.25, 'rgba(0,0,0,.78)'); rg.addColorStop(.45, 'rgba(0,0,0,.52)');
    rg.addColorStop(.66, 'rgba(0,0,0,.27)'); rg.addColorStop(.84, 'rgba(0,0,0,.09)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    s.fillStyle = rg;
    s.fillRect(0, 0, size, size);
    // walls: cast the rays and keep only what they reach
    s.fillStyle = '#000';
    s.beginPath();
    const cone = l.dir !== undefined, half = (l.half ?? .4) + .4, n = cone ? RAYS_CONE : RAYS_POINT;
    if (cone) s.moveTo(lx, ly);
    for (let i = 0; i <= n; i++) {
      const a = cone ? l.dir! - half + 2 * half * i / n : i / n * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let d = .12;
      while (d < l.reach && !frame.blocked(l.x + dx * d, l.y + dy * d)) d += .16;
      // light falls a little way onto the wall it hits
      d = Math.min(l.reach, d + .12);
      const px = toX(l.x + dx * d) - ox, py = toY(l.y + dy * d) - oy;
      if (i || cone) s.lineTo(px, py); else s.moveTo(px, py);
    }
    s.closePath();
    s.fill();
    this.g.globalCompositeOperation = 'lighter';
    this.g.drawImage(this.scratch, 0, 0, size, size, ox, oy, size, size);
  }

  destroy() { this.img.destroy(); this.scene.textures.remove('lightmap'); }
}
