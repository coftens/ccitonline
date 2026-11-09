import Phaser from 'phaser';
import { PX_PER_M } from '../art/ground';

/**
 * 第九批 #7: little things drawn over the world — the sparkle where a 七不思议 step is waiting (only when it is the
 * right time), the beam of the player's own flashlight after dark, a paper plane gliding off, a kite on its string.
 */
export class Glints {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly beam: Phaser.GameObjects.Graphics;
  private readonly toys: Phaser.GameObjects.Graphics;
  private plane: { x: number; y: number; dx: number; dy: number; t: number } | null = null;
  private kiteUntil = 0;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(1e6 - 60).setName('light').setBlendMode(Phaser.BlendModes.ADD);
    this.beam = scene.add.graphics().setDepth(-150).setName('light').setBlendMode(Phaser.BlendModes.ADD);
    this.toys = scene.add.graphics().setDepth(1e6 - 61).setName('ui');
  }

  /** throw a paper plane from (x, y) metres along (dx, dy) */
  throwPlane(x: number, y: number, dx: number, dy: number) {
    this.plane = { x, y, dx, dy, t: 0 };
  }

  flyKite(now: number) {
    this.kiteUntil = now + 25_000;
  }

  update(glints: { x: number; y: number }[], light: { x: number; y: number; dx: number; dy: number; on: boolean }, me: { x: number; y: number }, now: number, dt: number) {
    // sparkles: a four-pointed star breathing in and out, a little above the spot
    this.gfx.clear();
    for (const g of glints) {
      const k = 0.6 + 0.4 * Math.sin(now / 260 + g.x);
      const x = Math.round(g.x * PX_PER_M), y = Math.round(g.y * PX_PER_M - 14 - 3 * Math.sin(now / 500));
      const r = Math.round(3 + 4 * k);
      this.gfx.fillStyle(0xfff2a0, 0.35 + 0.5 * k);
      this.gfx.fillRect(x - r, y - 1, r * 2 + 1, 3);
      this.gfx.fillRect(x - 1, y - r, 3, r * 2 + 1);
      this.gfx.fillStyle(0xffffff, 0.9);
      this.gfx.fillRect(x - 1, y - 1, 3, 3);
      this.gfx.fillStyle(0xfff2a0, 0.25 * k);
      this.gfx.fillCircle(x, y, 9);
    }
    // the flashlight's beam ahead of the player
    this.beam.clear();
    if (light.on) {
      const px = light.x * PX_PER_M, py = light.y * PX_PER_M - 8, a0 = Math.atan2(light.dy, light.dx);
      for (const [reach, alpha] of [[7, 0.12], [5, 0.12], [3, 0.14]] as const) {
        this.beam.fillStyle(0xfff4c8, alpha);
        this.beam.beginPath();
        this.beam.moveTo(px, py);
        for (let k = 0; k <= 10; k++) {
          const a = a0 - 0.45 + (0.9 * k) / 10;
          this.beam.lineTo(px + Math.cos(a) * reach * PX_PER_M, py + Math.sin(a) * reach * PX_PER_M);
        }
        this.beam.closePath();
        this.beam.fillPath();
      }
      this.beam.fillStyle(0xfff4c8, 0.1);
      this.beam.fillCircle(light.x * PX_PER_M, light.y * PX_PER_M - 6, 1.4 * PX_PER_M);
    }
    // toys
    this.toys.clear();
    const p = this.plane;
    if (p) {
      p.t += dt;
      const d = 7 * p.t, lift = Math.sin(Math.min(1, p.t / 3) * Math.PI) * 26 + 10;
      const x = (p.x + p.dx * d) * PX_PER_M, y = (p.y + p.dy * d) * PX_PER_M - lift - 4 * Math.sin(p.t * 5);
      this.toys.fillStyle(0x2b1d1a, 0.25).fillEllipse((p.x + p.dx * d) * PX_PER_M, (p.y + p.dy * d) * PX_PER_M, 8, 3);
      this.toys.fillStyle(0xfbf8ee, 1).fillTriangle(x - 6 * p.dx - 3 * p.dy, y - 6 * p.dy + 3 * p.dx, x + 6 * p.dx, y + 6 * p.dy, x - 6 * p.dx + 3 * p.dy, y - 6 * p.dy - 3 * p.dx);
      this.toys.lineStyle(1, 0x8a8e96, 1).lineBetween(x - 5 * p.dx, y - 5 * p.dy, x + 5 * p.dx, y + 5 * p.dy);
      if (p.t > 3.2) this.plane = null;
    }
    if (now < this.kiteUntil) {
      const hx = me.x * PX_PER_M + 4, hy = me.y * PX_PER_M - 18;
      const kx = hx + 40 + 8 * Math.sin(now / 700), ky = hy - 90 + 6 * Math.cos(now / 520);
      this.toys.lineStyle(1, 0xfbf8ee, 0.8).lineBetween(hx, hy, kx, ky + 8);
      this.toys.fillStyle(0xe85a4a, 1).fillTriangle(kx, ky - 10, kx + 8, ky, kx, ky + 10).fillStyle(0xf2c040, 1).fillTriangle(kx, ky - 10, kx - 8, ky, kx, ky + 10);
      for (let k = 1; k <= 3; k++) this.toys.fillStyle(k % 2 ? 0x4a9ad8 : 0xe85a4a, 1).fillRect(kx - 1 + 3 * Math.sin(now / 300 + k), ky + 10 + k * 5, 3, 3);
    }
  }
}
