import Phaser from 'phaser';
import { CAMPUS_PICNIC_RULES as RULES, type CampusPicnicEffect, type CampusPicnicMat, type CampusPicnicState } from '@cziu/shared';
import { CAMPUS_PICNIC_MAT_H as H, CAMPUS_PICNIC_MAT_W as W, campusPicnicBasketArt, campusPicnicMatArt, campusPicnicVaseArt } from '../art/campusPicnic';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

type Point = { x: number; y: number };
type Sprites = { id: string; mat: Phaser.GameObjects.Image; basket: Phaser.GameObjects.Image; vase: Phaser.GameObjects.Image; count: Phaser.GameObjects.Text; name: Phaser.GameObjects.Text; basketKey: string; vaseKey: string; data: CampusPicnicMat };
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** The flat mat sits with the ground decals; the basket and vase stand up at the mat's line. */
const GROUND = -409.5, NAME_NEAR_M = 6, MAX_FLYING = 12;

/** Every picnic mat on the player's line, as the server last described it. Nothing here collides. */
export class CampusPicnicLayer {
  private readonly sprites = new Map<string, Sprites>();
  private readonly textures = new Set<string>();
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  private state: CampusPicnicState | null = null;
  private alive = true;

  constructor(private readonly scene: Phaser.Scene) {
    staticTexture(scene, 'campus_picnic_mat', campusPicnicMatArt()); this.textures.add('campus_picnic_mat');
    scene.events.once('shutdown', () => this.destroy());
    void document.fonts.load(`12px ${FONT}`, '0123456789份「」').catch(() => undefined).then(() => { if (this.alive) for (const s of this.sprites.values()) { s.count.updateText(); s.name.updateText(); } });
  }

  receive(state: CampusPicnicState | null) { this.state = state; }

  update(active: boolean, pos: Point, tint: number) {
    if (!this.alive) return;
    const mats = active ? this.state?.mats ?? [] : [], live = new Set(mats.map(m => m.id));
    for (const [id, s] of this.sprites) if (!live.has(id)) { this.drop(s); this.sprites.delete(id); }
    const zoom = Math.max(1, this.scene.cameras.main.zoom);
    for (const m of mats) {
      const s = this.sprites.get(m.id) ?? this.create(m);
      s.data = m;
      const x = Math.round(m.x * S), y = Math.round(m.y * S);
      s.mat.setPosition(x - W / 2, y - H / 2).setTint(tint).setVisible(true);
      const basketKey = this.icon(`campus_picnic_basket_${m.food?.item ?? ''}`, () => campusPicnicBasketArt(m.food?.item ?? null));
      if (basketKey !== s.basketKey) { s.basket.setTexture(basketKey); s.basketKey = basketKey; }
      s.basket.setPosition(x - 9, y + 3).setDepth(y + 3).setTint(tint).setVisible(true);
      const vaseKey = m.flowers.length ? this.icon(`campus_picnic_vase_${m.flowers.join('_')}`, () => campusPicnicVaseArt(m.flowers)) : '';
      if (vaseKey !== s.vaseKey) { if (vaseKey) s.vase.setTexture(vaseKey); s.vaseKey = vaseKey; }
      s.vase.setPosition(x + 12, y + 3).setDepth(y + 3).setTint(tint).setVisible(!!vaseKey);
      const label = m.food ? `${m.food.remaining} 份` : '';
      if (s.count.text !== label) s.count.setText(label);
      s.count.setVisible(!!label).setScale(1 / zoom).setPosition(x - 9, y - 12).setDepth(y + 4);
      const near = Math.hypot(pos.x - m.x, pos.y - m.y) <= NAME_NEAR_M, owner = m.mine ? '我的野餐垫' : `「${m.ownerName}」的野餐垫`;
      if (s.name.text !== owner) s.name.setText(owner);
      s.name.setVisible(near).setScale(1 / zoom).setPosition(x, y - H / 2 - 4).setDepth(y + 4);
    }
  }

  private create(m: CampusPicnicMat): Sprites {
    const s: Sprites = {
      id: m.id, data: m, basketKey: '', vaseKey: '',
      mat: this.scene.add.image(0, 0, 'campus_picnic_mat').setOrigin(0).setDepth(GROUND),
      basket: this.scene.add.image(0, 0, '__WHITE').setOrigin(.5, 1),
      vase: this.scene.add.image(0, 0, '__WHITE').setOrigin(.5, 1),
      count: this.scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#4a2f18', backgroundColor: '#f2dcae', padding: { x: 3, y: 1 } }).setOrigin(.5, 1),
      name: this.scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#fff4dc', backgroundColor: '#4a2f18cc', padding: { x: 3, y: 1 } }).setOrigin(.5, 1),
    };
    this.sprites.set(m.id, s);
    return s;
  }

  private drop(s: Sprites) { s.mat.destroy(); s.basket.destroy(); s.vase.destroy(); s.count.destroy(); s.name.destroy(); }

  private icon(key: string, draw: () => HTMLCanvasElement) {
    if (!this.textures.has(key)) { staticTexture(this.scene, key, draw()); this.textures.add(key); }
    return key;
  }

  /** A confirmed change, played once: the mat unrolls, food and flowers drop in, a portion flies to whoever took it. */
  effect(e: CampusPicnicEffect, actorAt: Point | null) {
    const s = this.sprites.get(e.id), x = e.x * S, y = e.y * S;
    if (e.kind === 'lay' && s) { s.mat.setScale(.1, 1); this.scene.tweens.add({ targets: s.mat, scaleX: 1, duration: 260, ease: 'Back.easeOut' }); return; }
    if (e.kind === 'fold') {
      const ghost = this.scene.add.image(x - W / 2, y - H / 2, 'campus_picnic_mat').setOrigin(0).setDepth(GROUND);
      this.scene.tweens.add({ targets: ghost, scaleX: .05, alpha: .4, duration: 260, onComplete: () => ghost.destroy() });
      return;
    }
    if (!e.item) return;
    const at = e.kind === 'flower' || e.kind === 'unflower' ? { x: x + 12, y: y - 4 } : { x: x - 9, y: y - 4 };
    const hand = actorAt ? { x: actorAt.x * S, y: actorAt.y * S - 14 } : { x: at.x, y: at.y - 24 };
    const toMat = e.kind === 'food' || e.kind === 'flower';
    this.toss(e.item, Math.min(e.count ?? 1, 4), toMat ? hand : at, toMat ? at : hand);
  }

  private toss(item: string, count: number, from: Point, to: Point) {
    const key = `campus_picnic_item_${item}`;
    if (!this.textures.has(key)) { const art = farmItemCanvas(item); if (!art) return; staticTexture(this.scene, key, art); this.textures.add(key); }
    for (let i = 0; i < count && this.flying.size < MAX_FLYING; i++) {
      const icon = this.scene.add.image(Math.round(from.x), Math.round(from.y), key).setDepth(Math.max(from.y, to.y) + 40).setVisible(false);
      this.flying.add(icon);
      this.scene.tweens.add({
        targets: icon, x: { value: to.x, ease: 'Linear' }, y: { value: to.y, ease: 'Back.easeIn' }, scaleX: .7, scaleY: .7, duration: 300, delay: i * 70,
        onStart: () => icon.setVisible(true), onComplete: () => { this.flying.delete(icon); icon.destroy(); },
      });
    }
  }

  /** The mat under a world-pixel click, if any. */
  pick(X: number, Y: number): string | null {
    for (const s of this.sprites.values()) if (s.mat.visible && Math.abs(X - s.data.x * S) <= W / 2 + 2 && Math.abs(Y - s.data.y * S) <= H / 2 + 10) return s.id;
    return null;
  }

  inspect() {
    return { flying: this.flying.size, reach: RULES.reach, mats: [...this.sprites.values()].map(s => ({ id: s.id, visible: s.mat.visible, x: s.mat.x, y: s.mat.y, depth: s.mat.depth, scaleX: s.mat.scaleX, tint: s.mat.tintTopLeft, basketTint: s.basket.tintTopLeft, count: s.count.visible ? s.count.text : null, vase: s.vase.visible ? s.vaseKey : null, name: s.name.visible ? s.name.text : null })) };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const icon of this.flying) icon.destroy();
    this.flying.clear();
    for (const s of this.sprites.values()) this.drop(s);
    this.sprites.clear();
    for (const key of this.textures) removeStaticTexture(this.scene, key);
    this.textures.clear();
  }
}
