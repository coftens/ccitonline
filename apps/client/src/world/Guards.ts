import Phaser from 'phaser';
import { PATROLLED, Wing, isNight, type InteriorBuilding } from '@cziu/shared';
import { CHAR_H, CHAR_W, OUTFITS, SHEET_FRAMES, buildCharacterSheet, frameIndex, lookFromSeed, type Dir } from '../art/character';
import { PX_PER_M } from '../art/ground';

/** flashlight: reach (m), half-angle (rad); seconds in the beam before you are caught; walking speed */
const REACH = 5.5;
const HALF = (26 * Math.PI) / 180;
const CATCH_S = 0.55;
const SPEED = 1.15;
/** 第九批 #21: once it has seen you a guard chases: faster than a walk, slower than a run; within this reach you are caught */
const CHASE_SPEED = 4.4;
const GRAB_M = 1.0;
/** this close he notices you whichever way he faces (with no wall between) */
const HEAR_M = 1.8;
/** seconds out of his sight before he gives up */
const LOSE_S = 3.5;

export type GuardEvent = 'alert' | 'lost' | 'caught' | null;

interface Route { w: Wing; a: [number, number]; b: [number, number]; len: number; phase: number }
interface Guard { img: Phaser.GameObjects.Image; cone: Phaser.GameObjects.Graphics; tag: Phaser.GameObjects.Text }

const hash = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  return (Math.imul(h, 0x2c1b3c6d) >>> 0) / 4294967296;
};

/**
 * 第九批 #7: after lights-out (22:30–05:30) 保安 walk the corridors of 教学楼 / 图书馆 / 行政楼 / 实训楼 with a
 * flashlight — Escapists' guards, campus edition. Their rounds run on the campus clock, so every player sees the same
 * guard in the same place. Stand in the beam (through no wall) for half a second and you are caught; sitting at a desk
 * reads as 自习 and they walk on by.
 */
export class Guards {
  private readonly tex = 'guard_sheet';
  private routes: Route[] = [];
  private key = '';
  private readonly shown: Guard[] = [];
  private seenFor = 0;
  /** where each guard is and looks this frame (tests) */
  spots: { x: number; y: number; dx: number; dy: number }[] = [];
  /** no second catch right after one */
  private calmUntil = 0;
  /** the guard after the player right now (leaves his round; back on it when he gives up) */
  private chase: { i: number; x: number; y: number; unseen: number; lastX: number; lastY: number } | null = null;
  /** draw the old flat beams (the scene's real lighting draws them otherwise) */
  flatBeams = false;

  constructor(private readonly scene: Phaser.Scene, private readonly k: number) {
    if (!scene.textures.exists(this.tex)) {
      const t = scene.textures.addCanvas(this.tex, buildCharacterSheet(lookFromSeed(4242), OUTFITS.guard))!;
      for (let i = 0; i < SHEET_FRAMES; i++) t.add(i, 0, i * CHAR_W, 0, CHAR_W, CHAR_H);
    }
  }

  /** the guards' rounds on one floor: the longest corridors, walked end to end and back */
  private plan(ib: InteriorBuilding, f: number) {
    const corr = ib.plan.regions.filter((r) => r.k === 'corr').map((r) => {
      const w = ib.wings[r.w], [u0, v0, u1, v1] = r.r;
      const along = u1 - u0 >= v1 - v0;
      const a: [number, number] = along ? [u0 + 0.8, (v0 + v1) / 2] : [(u0 + u1) / 2, v0 + 0.8];
      const b: [number, number] = along ? [u1 - 0.8, (v0 + v1) / 2] : [(u0 + u1) / 2, v1 - 0.8];
      return { w, a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), phase: hash(r.id, f + 1) * 1000 };
    }).filter((q) => q.len >= 8).sort((p, q) => q.len - p.len);
    const total = corr.reduce((s, q) => s + q.len, 0);
    this.routes = corr.slice(0, Math.max(1, Math.min(5, Math.round(total / 70))));
  }

  private guard(i: number): Guard {
    while (this.shown.length <= i) {
      const img = this.scene.add.image(0, 0, this.tex, 0).setOrigin(0.5, 1).setName('in');
      const cone = this.scene.add.graphics().setName('light').setBlendMode(Phaser.BlendModes.ADD).setDepth(-150);
      const tag = this.scene.add.text(0, 0, '保安', {
        fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif", fontSize: `${12 * this.k}px`, color: '#ffe9a8', stroke: '#2a1708', strokeThickness: 3 * this.k,
      }).setOrigin(0.5, 1).setScale(1 / this.k).setDepth(1e6 - 20);
      this.shown.push({ img, cone, tag });
    }
    return this.shown[i];
  }

  private hide(from = 0) {
    for (let i = from; i < this.shown.length; i++) {
      const g = this.shown[i];
      g.img.setVisible(false); g.cone.setVisible(false); g.tag.setVisible(false);
    }
  }

  /** guards walking on the player's floor now */
  get count(): number {
    return this.key ? this.routes.length : 0;
  }

  /** this frame: did the player get noticed / shake him off / get caught? */
  update(level: { b: string; f: number } | null, ib: InteriorBuilding | null, sec: number, me: { x: number; y: number }, seated: boolean, dt: number, now: number): GuardEvent {
    if (!level || !ib || !PATROLLED.includes(level.b) || !isNight(sec)) {
      this.key = '';
      this.seenFor = 0;
      this.chase = null;
      this.hide();
      return null;
    }
    const key = `${level.b}:${level.f}`;
    if (key !== this.key) { this.key = key; this.plan(ib, level.f); this.calmUntil = now + 3000; this.chase = null; }
    const fl = ib.floor(level.f);
    let seen = -1;
    let ev: GuardEvent = null;
    const sight = (x: number, y: number) => {
      const ex = me.x - x, ey = me.y - y, d = Math.hypot(ex, ey);
      for (let q = 0.25; q < d; q += 0.25) if (!fl.open(x + (ex / d) * q, y + (ey / d) * q)) return false;
      return true;
    };
    this.spots = [];
    this.routes.forEach((r, i) => {
      // ping-pong along the corridor on the campus clock
      const s = (sec * SPEED + r.phase) % (2 * r.len), t = s < r.len ? s / r.len : 2 - s / r.len, back = s >= r.len;
      const u = r.a[0] + (r.b[0] - r.a[0]) * t, v = r.a[1] + (r.b[1] - r.a[1]) * t;
      let x = r.w.x(u, v), y = r.w.y(u, v);
      let [dx, dy] = r.w.dir((r.b[0] - r.a[0]) / r.len, (r.b[1] - r.a[1]) / r.len);
      if (back) { dx = -dx; dy = -dy; }
      const ch = this.chase?.i === i ? this.chase : null;
      if (ch) {
        // after the player (to where he last saw them); slides along walls
        const see = !seated && sight(ch.x, ch.y);
        if (see) { ch.lastX = me.x; ch.lastY = me.y; ch.unseen = 0; } else ch.unseen += dt;
        const ex = ch.lastX - ch.x, ey = ch.lastY - ch.y, L = Math.hypot(ex, ey) || 1;
        const st = Math.min(L, CHASE_SPEED * dt), nx = ch.x + (ex / L) * st, ny = ch.y + (ey / L) * st;
        if (fl.open(nx, ny)) { ch.x = nx; ch.y = ny; } else if (fl.open(nx, ch.y)) ch.x = nx; else if (fl.open(ch.x, ny)) ch.y = ny;
        x = ch.x; y = ch.y;
        if (L > 0.05) { dx = ex / L; dy = ey / L; }
        if (see && Math.hypot(me.x - x, me.y - y) < GRAB_M) {
          this.chase = null;
          this.calmUntil = now + 8000;
          ev = 'caught';
        } else if (ch.unseen > LOSE_S) {
          this.chase = null;
          this.calmUntil = now + 2500;
          ev = 'lost';
        }
      }
      this.spots.push({ x, y, dx, dy });
      const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      const g = this.guard(i);
      const px = x * PX_PER_M, py = y * PX_PER_M;
      g.img.setVisible(true).setPosition(Math.round(px), Math.round(py)).setDepth(py).setFrame(frameIndex(dir, Math.floor(ch ? now / 180 : s / 0.45) + 1));
      g.tag.setVisible(true).setPosition(Math.round(px), Math.round(py) - 30);
      // the beam
      const a0 = Math.atan2(dy, dx);
      // the beam itself is lit by Lighting (it stops at walls); this flat cone is only for when that is off
      g.cone.setVisible(this.flatBeams).clear();
      g.cone.fillStyle(0xfff1b0, 0.22);
      g.cone.beginPath();
      g.cone.moveTo(px, py - 6);
      for (let k = 0; k <= 8; k++) {
        const a = a0 - HALF + (2 * HALF * k) / 8;
        g.cone.lineTo(px + Math.cos(a) * REACH * PX_PER_M, py - 6 + Math.sin(a) * REACH * PX_PER_M);
      }
      g.cone.closePath();
      g.cone.fillPath();
      if (ch) { g.tag.setText('保安 ！'); return; }
      g.tag.setText('保安');
      // in the beam (or right beside him), with no wall between?
      const ex = me.x - x, ey = me.y - y, d = Math.hypot(ex, ey);
      if (d > REACH || seated) return;
      let da = Math.atan2(ey, ex) - a0;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      if ((Math.abs(da) > HALF && d > HEAR_M) || !sight(x, y)) return;
      seen = i;
      g.tag.setText('保安 ？');
    });
    this.hide(this.routes.length);
    this.seenFor = seen >= 0 ? this.seenFor + dt : 0;
    if (seen >= 0 && !this.chase && this.seenFor >= CATCH_S && now > this.calmUntil) {
      const sp = this.spots[seen];
      this.seenFor = 0;
      this.chase = { i: seen, x: sp.x, y: sp.y, unseen: 0, lastX: me.x, lastY: me.y };
      ev = 'alert';
    }
    return ev;
  }
}
