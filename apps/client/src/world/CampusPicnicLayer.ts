import Phaser from 'phaser';
import { CAMPUS_PICNIC_RULES as RULES, type CampusPicnicEffect, type CampusPicnicMat, type CampusPicnicState } from '@cziu/shared';
import {
  CAMPUS_PICNIC_DUST, CAMPUS_PICNIC_MAT_H as H, CAMPUS_PICNIC_MAT_W as W, CAMPUS_PICNIC_SPARKLE, campusPicnicArtReady, campusPicnicBasketArt, campusPicnicRibbonArt,
  campusPicnicFlowerArt, campusPicnicFlowerSpots, campusPicnicMatArt, campusPicnicPieceArt, campusPicnicRollArt, campusPicnicVariant,
  campusPicnicVaseBack, campusPicnicVaseFront, loadCampusPicnicArt,
} from '../art/campusPicnic';
import { farmAtlasCrop } from '../art/farmAssets';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { farmHandAnchor } from '../art/farmPose';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

type Point = { x: number; y: number };
/** Who did it, where they stand (metres) and which way they face (0 down, 1 left, 2 right, 3 up). */
export type CampusPicnicActor = { x: number; y: number; dir: number };
type Side = 'left' | 'right' | 'up' | 'down';
type Shown = { food: { item: string; remaining: number } | null; flowers: string[] };
type Sprites = {
  id: string; data: CampusPicnicMat; variant: number;
  mat: Phaser.GameObjects.Image; roll: Phaser.GameObjects.Image; basket: Phaser.GameObjects.Image; ribbon: Phaser.GameObjects.Image;
  vaseBack: Phaser.GameObjects.Image; vaseFront: Phaser.GameObjects.Image; flowers: Phaser.GameObjects.Image[];
  count: Phaser.GameObjects.Text; name: Phaser.GameObjects.Text;
  basketKey: string; flowerKey: string;
  /** What the basket and vase show: the server's state, held back while a portion or flower is still in the air. */
  shown: Shown; holdUntil: number;
  lay: { at: number; side: Side } | null; dusted: boolean;
  bump: { basket: number; vase: number };
};
/** Something playing out over a few hundred milliseconds; false once finished (and cleaned up). */
type Anim = (now: number) => boolean;
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** The flat mat sits with the ground decals; the basket and vase stand up at the mat's line. */
const GROUND = -409.5, NAME_NEAR_M = 6, MAX_FLYING = 12;
/** Laying: the player bends down for LAY_DELAY, then the cloth unrolls away from them; folding is the same backwards. */
const LAY_DELAY = 180, LAY_MS = 380, FOLD_DELAY = 140, FOLD_MS = 320, ROLL_HOP_MS = 200;
/** A thrown item leaves the hand as it reaches the lowest point of the bend (seed pose: 42 % of 620 ms). */
/** A Stardew coffee mug (objects sheet, item 395): what students raise together. */
const CUP = { x: 395 % 24 * 16, y: Math.floor(395 / 24) * 16 }, EAT_MS = 1500, TOAST_MS = 1300, PHOTO_HOLD_MS = 2000;
const HOLD_Y = 50, IMPACT_MS = 260, FLIGHT_MS = 300, STAGGER_MS = 90, HOLD_UP_MS = 900, BUMP_MS = 200, DUST_FRAME_MS = 80;
/** Basket and vase centres and the tag spot, px from the mat's centre. */
const BASKET = { x: -7, y: 3 }, VASE = { x: 9, y: 3 };

const ease = (t: number) => 1 - (1 - t) ** 2;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const shownOf = (m: CampusPicnicMat): Shown => ({ food: m.food && m.food.remaining > 0 ? { item: m.food.item, remaining: m.food.remaining } : null, flowers: [...m.flowers] });
const sameShown = (a: Shown, b: Shown) => a.food?.item === b.food?.item && a.food?.remaining === b.food?.remaining && a.flowers.join() === b.flowers.join();
/** The contents just before a change, worked out from the change (for when the new state was drawn before its effect). */
function shownBefore(after: Shown, e: CampusPicnicEffect): Shown | null {
  const n = e.count ?? 1, item = e.item;
  if (!item) return null;
  if (e.kind === 'food') return { ...after, food: null };
  if (e.kind === 'take' || e.kind === 'unfood') return { ...after, food: { item, remaining: (after.food?.item === item ? after.food.remaining : 0) + n } };
  if (e.kind === 'flower') return { ...after, flowers: after.flowers.slice(0, -1) };
  if (e.kind === 'unflower') return { ...after, flowers: [...after.flowers, item] };
  return null;
}
/** Which side of the mat a player stands on, so the cloth unrolls away from them and rolls back up to them. */
function sideOf(m: Point, actor: Point | null): Side {
  if (!actor) return 'left';
  const dx = actor.x - m.x, dy = actor.y - m.y;
  return Math.abs(dx) * RULES.half.y >= Math.abs(dy) * RULES.half.x ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}

/** Every picnic mat on the player's line, as the server last described it. Nothing here collides. */
export class CampusPicnicLayer {
  private readonly sprites = new Map<string, Sprites>();
  private readonly textures = new Set<string>();
  private readonly anims: Anim[] = [];
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  /** Portions held up over a taker's head right now. */
  private readonly held = new Set<Phaser.GameObjects.Image>();
  /** Cups raised and dishes being eaten right now. */
  private readonly dining = new Set<Phaser.GameObjects.GameObject>();
  private readonly laying = new Map<string, { at: number; side: Side }>();
  private state: CampusPicnicState | null = null;
  private tint = 0xffffff;
  private now = 0;
  private alive = true;

  constructor(private readonly scene: Phaser.Scene, private readonly dpr = 1) {
    scene.events.once('shutdown', () => this.destroy());
    void loadCampusPicnicArt().catch(() => undefined);
    void document.fonts.load(`12px ${FONT}`, '0123456789份「」').catch(() => undefined).then(() => { if (this.alive) for (const s of this.sprites.values()) { s.count.updateText(); s.name.updateText(); } });
  }

  receive(state: CampusPicnicState | null) { this.state = state; }

  update(active: boolean, pos: Point, tint: number, now = performance.now()) {
    if (!this.alive) return;
    this.tint = tint; this.now = now;
    for (let i = this.anims.length - 1; i >= 0; i--) if (!this.anims[i](now)) this.anims.splice(i, 1);
    const ready = campusPicnicArtReady(), mats = active && ready ? this.state?.mats ?? [] : [], live = new Set(mats.map(m => m.id));
    for (const [id, s] of this.sprites) if (!live.has(id)) { this.drop(s); this.sprites.delete(id); }
    const zoom = Math.max(1, this.scene.cameras.main.zoom), textScale = 1 / zoom;
    for (const m of mats) {
      const s = this.sprites.get(m.id) ?? this.create(m);
      s.data = m;
      if (now >= s.holdUntil) s.shown = shownOf(m);
      const x = Math.round(m.x * S), y = Math.round(m.y * S);
      this.placeMat(s, x, y, now);
      const laid = !s.lay || now >= s.lay.at + LAY_DELAY + LAY_MS;
      // Basket: always there once the cloth is down; empty when nothing is left to take.
      const food = s.shown.food, portions = food ? Math.min(3, food.remaining) : 0;
      const harvest = m.look === 'harvest_basket';
      const basketKey = this.texture(`campus_picnic_basket_${harvest ? 'harvest' : 'plain'}_${food?.item ?? ''}_${portions}`, () => campusPicnicBasketArt(food?.item ?? null, portions, harvest));
      if (basketKey !== s.basketKey) { s.basket.setTexture(basketKey); s.basketKey = basketKey; }
      const squash = this.bumpOf(s.bump.basket, now);
      s.basket.setPosition(x + BASKET.x, y + BASKET.y).setScale(1 + squash * .5, 1 - squash).setDepth(y + BASKET.y).setTint(tint).setVisible(laid);
      const ribbonTint=((Math.max(175,tint>>16)&255)<<16)|((Math.max(150,tint>>8&255)&255)<<8)|Math.max(145,tint&255);s.ribbon.setPosition(s.basket.x,s.basket.y).setScale(s.basket.scaleX,s.basket.scaleY).setDepth(s.basket.depth+.03).setTint(ribbonTint).setVisible(laid&&harvest);
      this.placeVase(s, x, y, now, laid);
      const label = food ? `${food.remaining} 份` : '';
      if (s.count.text !== label) s.count.setText(label);
      s.count.setVisible(laid && !!label).setScale(textScale).setPosition(x + BASKET.x - 8, y + BASKET.y + 1).setDepth(y + BASKET.y + 1);
      const near = Math.hypot(pos.x - m.x, pos.y - m.y) <= NAME_NEAR_M, owner = m.mine ? '我的野餐垫' : `「${m.ownerName}」的野餐垫`;
      if (s.name.text !== owner) s.name.setText(owner);
      s.name.setVisible(laid && near).setScale(textScale).setPosition(x, y - H / 2 - 8).setDepth(y + 4);
    }
  }

  /** The cloth, cropped while it unrolls, with the roll travelling along its open edge. */
  private placeMat(s: Sprites, x: number, y: number, now: number) {
    const x0 = x - W / 2, y0 = y - H / 2;
    s.mat.setPosition(x0, y0).setTint(this.tint).setVisible(true);
    const lay = s.lay;
    if (!lay) { s.roll.setVisible(false); return; }
    const t = (now - lay.at - LAY_DELAY) / LAY_MS;
    if (t >= 1) {
      s.mat.setCrop(); s.roll.setVisible(false); s.lay = null;
      if (!s.dusted) { s.dusted = true; this.dustAlong(x, y, lay.side); }
      return;
    }
    this.unrolled(s.mat, s.roll, x0, y0, lay.side, ease(clamp01(t)), s.variant);
  }

  /** Show `p` of the cloth from the side the player stands on, and the roll at the edge still to come. */
  private unrolled(mat: Phaser.GameObjects.Image, roll: Phaser.GameObjects.Image, x0: number, y0: number, side: Side, p: number, variant: number) {
    const vertical = side === 'up' || side === 'down', key = this.rollKey(variant, vertical);
    if (roll.texture.key !== key) roll.setTexture(key);
    const w = Math.round(W * p), h = Math.round(H * p);
    roll.setTint(this.tint).setVisible(true).setDepth(y0 + H);
    if (side === 'left') { mat.setCrop(0, 0, w, H); roll.setPosition(x0 + w - 2, y0); }
    else if (side === 'right') { mat.setCrop(W - w, 0, w, H); roll.setPosition(x0 + W - w - 3, y0); }
    else if (side === 'up') { mat.setCrop(0, 0, W, h); roll.setPosition(x0, y0 + h - 2); }
    else { mat.setCrop(0, H - h, W, h); roll.setPosition(x0, y0 + H - h - 3); }
  }

  /** The vase's back, the flowers standing in it (each swaying a pixel in the breeze, out of step), then its front. */
  private placeVase(s: Sprites, x: number, y: number, now: number, laid: boolean) {
    const flowers = s.shown.flowers, show = laid && flowers.length > 0, vx = x + VASE.x - 8, vy = y + VASE.y - 16;
    const key = flowers.join('|');
    if (key !== s.flowerKey) {
      for (const f of s.flowers) f.destroy();
      s.flowers = flowers.map(item => this.scene.add.image(0, 0, this.texture(`campus_picnic_item_${item}`, () => campusPicnicFlowerArt(item) ?? campusPicnicPieceArt('sparkle0'))).setOrigin(0));
      s.flowerKey = key;
    }
    const lift = -Math.round(this.bumpOf(s.bump.vase, now) * 3), depth = y + VASE.y;
    s.vaseBack.setPosition(vx, vy + lift).setDepth(depth).setTint(this.tint).setVisible(show);
    s.vaseFront.setPosition(vx, vy + lift).setDepth(depth + .02).setTint(this.tint).setVisible(show);
    const spots = campusPicnicFlowerSpots(flowers.length);
    s.flowers.forEach((f, i) => {
      const spot = spots[i], phase = (s.data.x * 7.3 + s.data.y * 3.1 + i * 2.1) % (Math.PI * 2);
      const sway = Math.round(Math.sin(now / 900 + phase) * .9);
      f.setPosition(vx + spot.x + sway, vy + spot.y + lift).setDepth(depth + (spot.back ? .005 : .01)).setTint(this.tint).setVisible(show);
    });
  }

  private bumpOf(at: number, now: number) { const t = (now - at) / BUMP_MS; return t >= 0 && t < 1 ? Math.sin(t * Math.PI) * .14 : 0; }

  private create(m: CampusPicnicMat): Sprites {
    const variant = campusPicnicVariant(m.owner), matKey = this.texture(`campus_picnic_mat_${variant}`, () => campusPicnicMatArt(variant));
    const text = (color: string) => this.scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: `${12 * this.dpr}px`, color, stroke: '#3a2410', strokeThickness: 3 * this.dpr }).setOrigin(.5, 1);
    const s: Sprites = {
      id: m.id, data: m, variant, basketKey: '', flowerKey: '', shown: shownOf(m), holdUntil: 0, lay: this.laying.get(m.id) ?? null, dusted: false, bump: { basket: -1e9, vase: -1e9 },
      mat: this.scene.add.image(0, 0, matKey).setOrigin(0).setDepth(GROUND),
      roll: this.scene.add.image(0, 0, this.rollKey(variant, false)).setOrigin(0).setVisible(false),
      basket: this.scene.add.image(0, 0, '__WHITE').setOrigin(.5, 1),
      ribbon:this.scene.add.image(0,0,this.texture('campus_picnic_ribbon',campusPicnicRibbonArt)).setOrigin(.5,1).setVisible(false),
      vaseBack: this.scene.add.image(0, 0, this.texture('campus_picnic_vase_back', campusPicnicVaseBack)).setOrigin(0),
      vaseFront: this.scene.add.image(0, 0, this.texture('campus_picnic_vase_front', campusPicnicVaseFront)).setOrigin(0),
      flowers: [],
      count: text('#fff4dc').setOrigin(1, 1),
      name: text('#fff4dc'),
    };
    this.laying.delete(m.id);
    this.sprites.set(m.id, s);
    return s;
  }

  private drop(s: Sprites) { for (const o of [s.mat, s.roll, s.basket, s.ribbon, s.vaseBack, s.vaseFront, ...s.flowers, s.count, s.name]) o.destroy(); }

  private texture(key: string, draw: () => HTMLCanvasElement) {
    if (!this.textures.has(key)) { staticTexture(this.scene, key, draw()); this.textures.add(key); }
    return key;
  }
  private rollKey(variant: number, vertical: boolean) {
    return this.texture(`campus_picnic_roll_${variant}_${vertical ? 'v' : 'h'}`, () => campusPicnicRollArt(variant, vertical ? W : H, vertical));
  }

  /** Where the actor's hand is while bent over the mat, in world px; above the mat when nobody is in sight. */
  private hand(actor: CampusPicnicActor | null, at: Point, reach: boolean) {
    if (!actor) return { x: at.x, y: at.y - 26 };
    const anchor = farmHandAnchor(actor.dir, reach ? 11 : 10);
    return { x: actor.x * S + anchor.x, y: actor.y * S + anchor.y };
  }

  /**
   * A confirmed change, played once and timed to the actor's bend: the cloth unrolls from their feet, food and flowers
   * arc into the basket and vase (each landing bumps it), a taken portion arcs to the taker and is held up over their
   * head, and folding rolls the cloth back to them.
   */
  effect(e: CampusPicnicEffect, actor: CampusPicnicActor | null, together?: CampusPicnicActor[]) {
    if (!this.alive) return;
    // Timed from now, not from the last frame: after a slow frame that would already be in the past.
    const now = performance.now(), x = e.x * S, y = e.y * S, s = this.sprites.get(e.id);
    if (e.kind === 'lay') { this.laying.set(e.id, { at: now, side: sideOf(e, actor) }); return; }
    if (e.kind === 'fold') { if (s) this.fold(s, actor, now); return; }
    if (e.kind === 'eat') { if (actor && e.item) this.eat(e.item, actor, now); return; }
    if (e.kind === 'toast' || e.kind === 'photo') { const cups = together?.length ? together : actor ? [actor] : []; this.toast(cups, now, e.kind === 'photo'); return; }
    if (!e.item) return;
    const flower = e.kind === 'flower' || e.kind === 'unflower', spot = flower ? { x: x + VASE.x, y: y + VASE.y - 10 } : { x: x + BASKET.x, y: y + BASKET.y - 10 };
    const toMat = e.kind === 'food' || e.kind === 'flower', count = Math.min(e.count ?? 1, 4);
    const hand = this.hand(actor, spot, !toMat), start = now + IMPACT_MS * (toMat ? .6 : 1);
    const last = start + (count - 1) * STAGGER_MS;
    // The state has already moved on, but the sprites still show the contents from before it (no frame has run since):
    // keep showing them until the items have landed in the basket or vase, or have left it.
    if (s) {
      const fresh = this.state?.mats.find(m => m.id === e.id);
      if (fresh && sameShown(s.shown, shownOf(fresh))) s.shown = shownBefore(shownOf(fresh), e) ?? s.shown;
      s.holdUntil = toMat ? last + FLIGHT_MS : start;
    }
    for (let i = 0; i < count; i++) {
      const t0 = start + i * STAGGER_MS;
      this.toss(e.item, toMat ? hand : spot, toMat ? spot : hand, t0, () => {
        const target = this.sprites.get(e.id);
        if (toMat && target) target.bump[flower ? 'vase' : 'basket'] = this.now;
      });
      if (!toMat && s) this.anims.push(n => { if (n < t0) return true; const t = this.sprites.get(e.id); if (t) t.bump[flower ? 'vase' : 'basket'] = n; return false; });
    }
    if (e.kind === 'take' && actor) this.holdUp(e.item, actor, start + FLIGHT_MS);
  }

  /** An item arcing from one point to another (world px), appearing at `at`; `landed` runs as it arrives. */
  private toss(item: string, from: Point, to: Point, at: number, landed?: () => void) {
    if (this.flying.size >= MAX_FLYING) { landed?.(); return; }
    const key = this.texture(`campus_picnic_item_${item}`, () => farmItemCanvas(item) ?? campusPicnicPieceArt('sparkle0'));
    const icon = this.scene.add.image(Math.round(from.x), Math.round(from.y), key).setOrigin(.5, .5).setVisible(false);
    this.flying.add(icon);
    const arc = 10 + Math.min(14, Math.hypot(to.x - from.x, to.y - from.y) * .25);
    this.anims.push(now => {
      const t = (now - at) / FLIGHT_MS;
      if (t < 0) return true;
      if (t >= 1 || !this.alive) { this.flying.delete(icon); icon.destroy(); landed?.(); return false; }
      const k = ease(t), px = from.x + (to.x - from.x) * k, py = from.y + (to.y - from.y) * k - arc * 4 * t * (1 - t);
      icon.setPosition(Math.round(px), Math.round(py)).setDepth(Math.max(from.y, to.y) + 40).setScale(1 - .25 * t).setTint(this.tint).setVisible(true);
      return true;
    });
  }

  /** The taken portion held up over the taker's head for a moment, with Stardew's glint. */
  private holdUp(item: string, actor: CampusPicnicActor, at: number) {
    const key = this.texture(`campus_picnic_item_${item}`, () => farmItemCanvas(item) ?? campusPicnicPieceArt('sparkle0'));
    // Above the name tag (which sits just over the head), so neither hides the other.
    const x = Math.round(actor.x * S), y = Math.round(actor.y * S), icon = this.scene.add.image(x, y - HOLD_Y, key).setVisible(false);
    const glint = this.scene.add.image(x + 5, y - HOLD_Y - 6, this.texture('campus_picnic_sparkle1', () => campusPicnicPieceArt('sparkle1'))).setVisible(false);
    this.held.add(icon);
    this.anims.push(now => {
      const t = now - at;
      if (t < 0) return true;
      if (t >= HOLD_UP_MS || !this.alive) { this.held.delete(icon); icon.destroy(); glint.destroy(); return false; }
      const rise = Math.round(Math.min(1, t / 150) * 4), fade = t > HOLD_UP_MS - 200 ? (HOLD_UP_MS - t) / 200 : 1;
      icon.setPosition(x, y - HOLD_Y + 4 - rise).setDepth(y + 60).setAlpha(fade).setTint(this.tint).setVisible(true);
      const frame = Math.floor(t / DUST_FRAME_MS);
      if (frame < CAMPUS_PICNIC_SPARKLE.length) glint.setTexture(this.texture(`campus_picnic_${CAMPUS_PICNIC_SPARKLE[frame]}`, () => campusPicnicPieceArt(CAMPUS_PICNIC_SPARKLE[frame]))).setDepth(y + 61).setVisible(true);
      else glint.setVisible(false);
      return true;
    });
  }

  /**
   * Eating, sitting on the mat: the dish held in the lap goes up to the mouth three times, a few crumbs fall, and it is
   * gone. Drawn in front of the eater.
   */
  private eat(item: string, actor: CampusPicnicActor, at: number) {
    const key = this.texture(`campus_picnic_item_${item}`, () => farmItemCanvas(item) ?? campusPicnicPieceArt('sparkle0'));
    const x = Math.round(actor.x * S) + (actor.dir === 1 ? -4 : actor.dir === 2 ? 4 : 0), y = Math.round(actor.y * S);
    const dish = this.scene.add.image(x, y - 10, key).setScale(.75).setVisible(false);
    const crumbs = [0, 1, 2].map(i => this.scene.add.rectangle(x, y, 1, 1, [0xd9b26f, 0xf2e2b0, 0x9b6a35][i]).setOrigin(0).setVisible(false));
    this.dining.add(dish); for (const c of crumbs) this.dining.add(c);
    this.anims.push(now => {
      const t = now - at;
      if (t < 0) return true;
      if (t >= EAT_MS || !this.alive) { dish.destroy(); this.dining.delete(dish); for (const c of crumbs) { c.destroy(); this.dining.delete(c); } return false; }
      // Three bites: up to the mouth and back, a crumb dropping after each.
      const bite = (t / EAT_MS) * 3, phase = bite % 1, lift = Math.round(Math.sin(Math.min(1, phase * 1.6) * Math.PI) * 6);
      const left = 1 - Math.floor(bite) / 4;
      dish.setPosition(x, y - 10 - lift).setScale(.75 * left).setDepth(y + 2).setTint(this.tint).setVisible(true);
      crumbs.forEach((c, i) => { const ct = phase - .45 - i * .08; c.setVisible(ct > 0 && ct < .5).setPosition(x - 2 + i * 2, y - 12 + Math.round(ct * 18)).setDepth(y + 2); });
      return true;
    });
  }

  /**
   * Raising cups: a mug goes up over each head, tips once for the clink and glints. For a group photo everyone's cup
   * stays up together a little longer.
   */
  private toast(cups: CampusPicnicActor[], at: number, photo: boolean) {
    const key = this.texture('campus_picnic_cup', () => farmAtlasCrop('objects', CUP.x, CUP.y, 16, 16)), hold = photo ? PHOTO_HOLD_MS : TOAST_MS;
    for (const [i, actor] of cups.entries()) {
      // Raised to face height and held out towards the mat's middle (the way they face), clear of the name over the head.
      const reach = actor.dir === 1 ? -10 : actor.dir === 2 ? 10 : 8, x = Math.round(actor.x * S) + reach, y = Math.round(actor.y * S);
      const cup = this.scene.add.image(x, y - 12, key).setScale(1).setVisible(false);
      const glint = this.scene.add.image(x + Math.sign(reach) * 4, y - 30, this.texture('campus_picnic_sparkle1', () => campusPicnicPieceArt('sparkle1'))).setVisible(false);
      this.dining.add(cup); this.dining.add(glint);
      const start = at + i * 60;
      this.anims.push(now => {
        const t = now - start;
        if (t < 0) return true;
        if (t >= hold || !this.alive) { cup.destroy(); glint.destroy(); this.dining.delete(cup); this.dining.delete(glint); return false; }
        const up = ease(clamp01(t / 220)), fade = t > hold - 200 ? (hold - t) / 200 : 1;
        // The clink: a quick tip towards the middle of the mat.
        const tip = t > 260 && t < 420 ? (i % 2 ? -2 : 2) : 0;
        cup.setPosition(x + tip, Math.round(y - 12 - up * 12)).setDepth(y + 60).setAlpha(fade).setTint(this.tint).setVisible(true);
        const frame = Math.floor((t - 260) / DUST_FRAME_MS);
        if (frame >= 0 && frame < CAMPUS_PICNIC_SPARKLE.length) glint.setTexture(this.texture(`campus_picnic_${CAMPUS_PICNIC_SPARKLE[frame]}`, () => campusPicnicPieceArt(CAMPUS_PICNIC_SPARKLE[frame]))).setDepth(y + 61).setVisible(true);
        else glint.setVisible(false);
        return true;
      });
    }
  }

  /** A little dust where the far edge of the cloth comes down on the lawn. */
  private dustAlong(x: number, y: number, side: Side) {
    const far: Point[] = side === 'left' ? [{ x: x + W / 2, y: y - H / 2 + 3 }, { x: x + W / 2, y: y + H / 2 - 2 }]
      : side === 'right' ? [{ x: x - W / 2, y: y - H / 2 + 3 }, { x: x - W / 2, y: y + H / 2 - 2 }]
      : side === 'up' ? [{ x: x - W / 2 + 4, y: y + H / 2 }, { x: x + W / 2 - 4, y: y + H / 2 }]
      : [{ x: x - W / 2 + 4, y: y - H / 2 + 2 }, { x: x + W / 2 - 4, y: y - H / 2 + 2 }];
    for (const p of far) this.dust(p, this.now);
  }
  private dust(p: Point, at: number) {
    const puff = this.scene.add.image(Math.round(p.x), Math.round(p.y), this.texture('campus_picnic_dust0', () => campusPicnicPieceArt('dust0'))).setOrigin(.5, .7).setAlpha(.85).setVisible(false);
    this.anims.push(now => {
      const frame = Math.floor((now - at) / DUST_FRAME_MS);
      if (frame < 0) return true;
      if (frame >= CAMPUS_PICNIC_DUST.length || !this.alive) { puff.destroy(); return false; }
      const piece = CAMPUS_PICNIC_DUST[frame];
      puff.setTexture(this.texture(`campus_picnic_${piece}`, () => campusPicnicPieceArt(piece))).setDepth(p.y + 1).setVisible(true);
      return true;
    });
  }

  /**
   * Folding: the basket and vase hop into the owner's arms, the cloth rolls back up towards them and the roll goes
   * with them. These sprites leave the map at once, so the mat is gone for every later state.
   */
  private fold(s: Sprites, actor: CampusPicnicActor | null, at: number) {
    this.sprites.delete(s.id);
    const x = Math.round(s.data.x * S), y = Math.round(s.data.y * S), x0 = x - W / 2, y0 = y - H / 2, side = sideOf(s.data, actor);
    const hand = this.hand(actor, { x, y }, false);
    s.count.setVisible(false); s.name.setVisible(false);
    const extras = [s.basket, s.ribbon, s.vaseBack, s.vaseFront, ...s.flowers].filter(o => o.visible).map(o => ({ o, x: o.x, y: o.y }));
    this.dustAlong(x, y, side);
    let rollFrom: Point | null = null;
    this.anims.push(now => {
      const t = now - at;
      if (!this.alive) return false;
      const hop = clamp01(t / (FOLD_DELAY + 120));
      for (const { o, x: ox, y: oy } of extras) o.setPosition(Math.round(ox + (hand.x - ox) * hop), Math.round(oy + (hand.y - oy) * hop - 8 * 4 * hop * (1 - hop))).setAlpha(1 - hop).setVisible(hop < 1);
      const p = 1 - clamp01((t - FOLD_DELAY) / FOLD_MS);
      if (p > 0) { this.unrolled(s.mat, s.roll, x0, y0, side, p, s.variant); s.mat.setTint(this.tint); return true; }
      s.mat.setVisible(false);
      const k = clamp01((t - FOLD_DELAY - FOLD_MS) / ROLL_HOP_MS), from = rollFrom ??= { x: s.roll.x, y: s.roll.y };
      if (k >= 1) { this.drop(s); return false; }
      s.roll.setPosition(Math.round(from.x + (hand.x - from.x) * k), Math.round(from.y + (hand.y - from.y) * k - 6 * 4 * k * (1 - k))).setAlpha(1 - k * k);
      return true;
    });
  }

  /** The mat under a world-pixel click, if any. */
  pick(X: number, Y: number): string | null {
    for (const s of this.sprites.values()) if (s.mat.visible && Math.abs(X - s.data.x * S) <= W / 2 + 2 && Math.abs(Y - s.data.y * S) <= H / 2 + 10) return s.id;
    return null;
  }

  inspect() {
    return {
      flying: this.flying.size, held: this.held.size, dining: this.dining.size,cups:[...this.dining].filter((i):i is Phaser.GameObjects.Image=>i instanceof Phaser.GameObjects.Image&&i.texture.key==='campus_picnic_cup').map(i=>({scale:i.scaleX,rotation:i.rotation,x:i.x,y:i.y,visible:i.visible})), anims: this.anims.length, reach: RULES.reach, ready: campusPicnicArtReady(),
      mats: [...this.sprites.values()].map(s => ({
        id: s.id, visible: s.mat.visible, x: s.mat.x, y: s.mat.y, depth: s.mat.depth, scaleX: s.mat.scaleX, tint: s.mat.tintTopLeft, basketTint: s.basket.tintTopLeft, ribbonTint:s.ribbon.tintTopLeft, ribbonVisible:s.ribbon.visible,
        variant: s.variant, laying: !!s.lay, rolling: s.roll.visible, count: s.count.visible ? s.count.text : null,
        vase: s.vaseBack.visible ? s.flowerKey : null, flowers: s.flowers.filter(f => f.visible).length, basket: s.basket.visible ? s.basketKey : null,
        name: s.name.visible ? s.name.text : null,
      })),
    };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const icon of [...this.flying, ...this.held, ...this.dining]) icon.destroy();
    this.flying.clear(); this.held.clear(); this.dining.clear();
    this.anims.length = 0;
    for (const s of this.sprites.values()) this.drop(s);
    this.sprites.clear();
    for (const key of this.textures) removeStaticTexture(this.scene, key);
    this.textures.clear();
  }
}
