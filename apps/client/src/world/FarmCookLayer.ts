import Phaser from 'phaser';
import { FARM_COOK_STATION as STATION, type FarmCookMethod, type FarmCookStep } from '@cziu/shared';
import { FARM_COOK_ART_H as H, FARM_COOK_ART_W as W, FARM_COOK_FIRE, FARM_COOK_MOUTH, farmCookOvenFillArt, farmCookVesselArt } from '../art/farmCooking';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

export interface FarmCookScene { method: FarmCookMethod; step: FarmCookStep; needle: number; fill: number }
type Point = { x: number; y: number };
type Puff = { x: number; y: number; born: number; life: number; size: number; color: number };
/** Just above the bench's own layer (art layer 189 of the kitchen), so the bench never covers the pot. */
const DEPTH = (STATION.ay + 1.1) * S, MAX_FLYING = 12, LINGER_MS = 1300;

/**
 * The pot on the prep bench, drawn only in the window that is cooking. Nothing collides; every toss follows a reply the
 * server has already accepted.
 */
export class FarmCookLayer {
  private readonly vessel: Phaser.GameObjects.Image;
  private readonly bread: Phaser.GameObjects.Image;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly textures = new Set<string>();
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  private puffs: Puff[] = [];
  private method: FarmCookMethod | null = null;
  private last: FarmCookScene | null = null;
  private lingerUntil = 0;
  private nextPuff = 0;
  private alive = true;

  constructor(private readonly scene: Phaser.Scene) {
    const left = Math.round(STATION.ax * S - W / 2), top = Math.round(STATION.ay * S - H);
    this.vessel = scene.add.image(left, top, '__WHITE').setOrigin(0, 0).setDepth(DEPTH).setVisible(false);
    staticTexture(scene, 'farm_cook_bread', farmCookOvenFillArt()); this.textures.add('farm_cook_bread');
    this.bread = scene.add.image(left, top, 'farm_cook_bread').setOrigin(0, 0).setDepth(DEPTH + .05).setVisible(false);
    this.fx = scene.add.graphics().setDepth(DEPTH + .1);
    scene.events.once('shutdown', () => this.destroy());
  }

  private get origin(): Point { return { x: Math.round(STATION.ax * S - W / 2), y: Math.round(STATION.ay * S - H) }; }
  private mouth(): Point { const o = this.origin, m = FARM_COOK_MOUTH[this.method ?? 'mix']; return { x: o.x + m.x, y: o.y + m.y }; }

  update(cook: FarmCookScene | null, now: number) {
    if (!this.alive) return;
    if (cook) { this.last = cook; this.lingerUntil = 0; }
    const shown = cook ?? (now < this.lingerUntil ? this.last : null);
    this.fx.clear();
    if (!shown) { this.vessel.setVisible(false); this.bread.setVisible(false); this.puffs = []; return; }
    if (shown.method !== this.method) {
      this.method = shown.method;
      const key = `farm_cook_vessel_${shown.method}`;
      if (!this.textures.has(key)) { staticTexture(this.scene, key, farmCookVesselArt(shown.method)); this.textures.add(key); }
      this.vessel.setTexture(key);
    }
    const o = this.origin, heating = !!cook && shown.step === 'heat';
    // A mixing bowl rocks while it is tossed; everything else stays put on the bench.
    this.vessel.setPosition(o.x + (heating && shown.method === 'mix' ? Math.round(Math.sin(now / 55)) : 0), o.y).setVisible(true);
    this.bread.setVisible(shown.method === 'bake' && shown.step !== 'order');
    const fire = FARM_COOK_FIRE[shown.method];
    if (fire && cook) {
      const level = heating ? shown.needle : .15;
      if (shown.method === 'bake') {
        this.fx.fillStyle(0xff9a3c, .12 + level * .45).fillRect(o.x + fire.x, o.y + fire.y - 2, fire.w, 6);
      } else {
        // Flame tongues under the pot: taller to the right of the bar, flickering a pixel either way.
        for (let i = 0; i < 4; i++) {
          const h = 1 + Math.round(level * 3) + (Math.sin(now / 70 + i * 1.7) > .3 ? 1 : 0), x = o.x + fire.x + 1 + i * 3;
          this.fx.fillStyle(0xe2552b, 1).fillRect(x, o.y + fire.y + 2 - h, 2, h);
          if (h > 1) this.fx.fillStyle(0xffd36a, 1).fillRect(x, o.y + fire.y + 2 - Math.ceil(h / 2), 1, Math.ceil(h / 2));
        }
      }
    }
    if (cook && shown.method !== 'mix' && shown.step !== 'order' && now >= this.nextPuff) {
      this.nextPuff = now + (heating ? 260 : 520);
      const m = this.mouth();
      this.puffs.push({ x: m.x + Math.round(Math.sin(now) * 3), y: m.y, born: now, life: 900, size: 2, color: 0xf3efe4 });
    }
    this.drawPuffs(now);
  }

  private drawPuffs(now: number) {
    this.puffs = this.puffs.filter(p => now - p.born < p.life);
    for (const p of this.puffs) {
      const t = (now - p.born) / p.life;
      if (t < 0) continue;
      this.fx.fillStyle(p.color, .75 * (1 - t)).fillRect(Math.round(p.x + Math.sin(t * 6) * 2), Math.round(p.y - t * 14), p.size + Math.round(t * 2), p.size + Math.round(t * 2));
    }
  }

  /** A grey puff when a round goes wrong; it is the round, not the ingredients, that is lost. */
  smoke(now = performance.now()) {
    const m = this.mouth();
    for (let i = 0; i < 6; i++) this.puffs.push({ x: m.x - 5 + i * 2, y: m.y + 1, born: now + i * 40, life: 700, size: 3, color: 0x8a8a80 });
  }

  /** An ingredient from the player's hands into the pot. */
  drop(item: string, pos: Point) { this.toss(item, 1, { x: pos.x * S, y: pos.y * S - 14 }, this.mouth()); }

  /** The pot stays a moment while the dish flies to the player. */
  finish(item: string, count: number, pos: Point) {
    this.lingerUntil = performance.now() + LINGER_MS;
    this.toss(item, Math.min(count, 4), this.mouth(), { x: pos.x * S, y: pos.y * S - 14 }, 150);
  }

  private icon(item: string) {
    const key = `farm_cook_item_${item}`;
    if (this.textures.has(key)) return key;
    const art = farmItemCanvas(item);
    if (!art) return null;
    staticTexture(this.scene, key, art);
    this.textures.add(key);
    return key;
  }

  private toss(item: string, count: number, from: Point, to: Point, delay = 0) {
    const key = this.icon(item);
    if (!key) return;
    for (let i = 0; i < count && this.flying.size < MAX_FLYING; i++) {
      const icon = this.scene.add.image(Math.round(from.x + (i % 3 - 1) * 4), Math.round(from.y), key).setDepth(DEPTH + 40).setVisible(false);
      this.flying.add(icon);
      this.scene.tweens.add({
        targets: icon, x: { value: to.x, ease: 'Linear' }, y: { value: to.y, ease: 'Back.easeIn' }, scaleX: .7, scaleY: .7, duration: 300, delay: delay + i * 70,
        onStart: () => icon.setVisible(true), onComplete: () => { this.flying.delete(icon); icon.destroy(); },
      });
    }
  }

  /** World-pixel hit test on the pot, for a click or tap on it. */
  pick(X: number, Y: number) {
    const o = this.origin;
    return this.vessel.visible && X >= o.x - 2 && X <= o.x + W + 2 && Y >= o.y - 4 && Y <= o.y + H;
  }

  inspect() {
    return { vessel: this.vessel.visible ? this.method : null, depth: this.vessel.depth, bread: this.bread.visible, flying: this.flying.size, puffs: this.puffs.length, x: this.vessel.x, y: this.vessel.y };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const icon of this.flying) icon.destroy();
    this.flying.clear();
    this.vessel.destroy(); this.bread.destroy(); this.fx.destroy();
    for (const key of this.textures) removeStaticTexture(this.scene, key);
    this.textures.clear();
  }
}
