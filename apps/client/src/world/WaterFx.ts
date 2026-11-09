import Phaser from 'phaser';
import { CLASS_BY_KEY, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { DETAIL_ZOOM } from './GroundLayer';

const BUCKET_M = 32;
const POOL = 90;

/** Twinkling light streaks drifting on open water (Stardew-style sparkle), only around the camera. */
export class WaterFx {
  private readonly buckets = new Map<string, number[]>();
  private readonly pts: number[] = []; // x, y pairs in world px
  private readonly glints: { img: Phaser.GameObjects.Image; t: number; life: number; vx: number }[] = [];
  private visible: number[] = [];
  private viewKey = '';

  constructor(scene: Phaser.Scene, world: World) {
    makeTextures(scene);
    const water = CLASS_BY_KEY.water.id;
    // candidate points: water cells on a jittered 2 m lattice, at least 1.5 m from the shore
    const step = Math.round(2 / world.cell), clear = Math.round(1.5 / world.cell);
    const isW = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < world.cols && cy < world.rows && world.grid[cy * world.cols + cx] === water;
    for (let cy = 0; cy < world.rows; cy += step) for (let cx = 0; cx < world.cols; cx += step) {
      if (!isW(cx, cy) || !isW(cx - clear, cy) || !isW(cx + clear, cy) || !isW(cx, cy - clear) || !isW(cx, cy + clear)) continue;
      const jx = ((cx * 7919 + cy * 104729) % 97) / 97, jy = ((cx * 6151 + cy * 3571) % 89) / 89;
      const x = (cx + jx * step) * world.cell * PX_PER_M, y = (cy + jy * step) * world.cell * PX_PER_M;
      const key = `${Math.floor(x / (BUCKET_M * PX_PER_M))},${Math.floor(y / (BUCKET_M * PX_PER_M))}`;
      const k = this.pts.length / 2;
      this.pts.push(x, y);
      (this.buckets.get(key) ?? this.buckets.set(key, []).get(key)!).push(k);
    }
    for (let i = 0; i < POOL; i++) {
      const img = scene.add.image(0, 0, `glint${i % 3}`).setDepth(-450).setVisible(false).setBlendMode(Phaser.BlendModes.ADD);
      this.glints.push({ img, t: 1, life: 1, vx: 0 });
    }
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, dt: number) {
    const on = cam.zoom >= DETAIL_ZOOM && this.pts.length > 0;
    if (!on) {
      for (const g of this.glints) if (g.img.visible) g.img.setVisible(false);
      return;
    }
    const v = cam.worldView, B = BUCKET_M * PX_PER_M;
    const i0 = Math.floor(v.x / B), i1 = Math.floor(v.right / B), j0 = Math.floor(v.y / B), j1 = Math.floor(v.bottom / B);
    const key = `${i0},${i1},${j0},${j1}`;
    if (key !== this.viewKey) {
      this.viewKey = key;
      this.visible = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.visible.push(...(this.buckets.get(`${i},${j}`) ?? []));
    }
    // fewer glints when little water is in view
    const active = Math.min(POOL, Math.ceil(this.visible.length / 6));
    this.glints.forEach((g, n) => {
      if (n >= active) {
        if (g.img.visible) g.img.setVisible(false);
        return;
      }
      g.t += dt;
      if (g.t >= g.life) {
        const k = this.visible[(Math.random() * this.visible.length) | 0];
        if (k === undefined) return void g.img.setVisible(false);
        g.t = -Math.random() * 0.8;
        g.life = 0.9 + Math.random() * 1.4;
        g.vx = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 4);
        g.img.setPosition(Math.round(this.pts[k * 2]), Math.round(this.pts[k * 2 + 1])).setVisible(false);
        return;
      }
      if (g.t < 0) return;
      const p = g.t / g.life;
      g.img.setVisible(true).setAlpha(Math.sin(p * Math.PI) * 0.85).setScale(0.6 + p * 0.8, 1);
      g.img.x += g.vx * dt;
    });
  }
}

function makeTextures(scene: Phaser.Scene) {
  const shapes: string[][] = [
    ['..xXXXx..'],
    ['.xxXXXXXxx.', '...xXXx....'],
    ['.x.', 'xXx', '.x.'],
  ];
  shapes.forEach((rows, n) => {
    const key = `glint${n}`;
    if (scene.textures.exists(key)) return;
    const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d')!;
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = ch === 'X' ? 'rgba(255,255,255,0.95)' : 'rgba(190,230,255,0.6)';
      ctx.fillRect(x, y, 1, 1);
    }));
    scene.textures.addCanvas(key, cv);
  });
}
