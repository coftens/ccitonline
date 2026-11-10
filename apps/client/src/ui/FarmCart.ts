import { FARM_CART_RULES as RULES, farmCartAtHome, farmCartInField, farmCartPickable, farmCartPoint, farmCartSideCells, farmCartUnlocked, farmCellCenter,
  type FarmMessage, type FarmMsg, type FarmPersonal, type FarmView } from '@cziu/shared';
import { note } from './Card';

export interface FarmCartHooks {
  view(): FarmView | null;
  personal(): FarmPersonal;
  serverNow(): number;
  pos(): { x: number; y: number };
  /** Farm direction code the player faces: 0 down, 1 left, 2 right, 3 up. */
  dir(): number;
  /** Riding the electric machine: the cart waits. */
  mounted(): boolean;
  /** The game socket is up; with it down the cart stops rather than queue requests nobody will answer. */
  online(): boolean;
  blocked?(): boolean;
  send(message: FarmMsg): void;
  sound(cue: 'take' | 'park' | 'unload'): void;
}
export type FarmCartTarget = 'push' | 'park' | 'locked';
export interface FarmCartScene { x: number; y: number; dir: number; moving: boolean; items: number; crop: string | null; pushing: boolean; locked: boolean }
type Point = { x: number; y: number };

/**
 * 手推丰收车: one per player, drawn only for that player, in their own field. While pushed, every ripe crop in the two
 * cells beside it is asked for with the ordinary hand-harvest request, paced under the server's action cooldown.
 * Nothing here decides a harvest: the farm state the server sends back is what fills the baskets.
 */
export class FarmCartUI {
  private pushing = false;
  private interactionRevision = 0;
  /** Where it was left; null means at home. */
  private parked: Point | null = null;
  private cart: Point = { ...RULES.home };
  private dir = 2;
  private moving = false;
  private items = 0;
  private crop: string | null = null;
  private queue: [number, number][] = [];
  private asked = new Map<string, number>();
  private lastSent = 0;
  private lastPos: Point | null = null;
  private owner: number | null = null;
  /** The last account whose field this was: the baskets stay on the cart between its visits, not across accounts. */
  private lastOwner: number | null = null;
  /** Unloads waiting for the scene layer to animate them. */
  private unloads: { items: number; crop: string | null; at: Point }[] = [];

  constructor(private readonly hooks: FarmCartHooks) {}

  /** In the player's own outdoor field, unlocked or not. */
  private get here() { const v = this.hooks.view(); return !!v?.mine && (v.space ?? 'field') === 'field'; }
  private get unlocked() { return farmCartUnlocked(this.hooks.personal().harvests ?? 0); }
  get isPushing() { return this.pushing; }

  target(): FarmCartTarget | null {
    if (!this.here || this.hooks.mounted() || !this.hooks.online() || this.hooks.blocked?.()) return null;
    if (this.pushing) return 'park';
    const p = this.hooks.pos(), at = this.parked ?? RULES.home;
    if (Math.hypot(p.x - at.x, p.y - at.y) > RULES.reach) return null;
    return this.unlocked ? 'push' : 'locked';
  }

  prompt(t: FarmCartTarget): string {
    if (t === 'locked') return `丰收推车 · 再手收 ${RULES.unlockHarvests - (this.hooks.personal().harvests ?? 0)} 次解锁`;
    if (t === 'push') return this.items ? `推丰收车 · 车上 ${this.items} 份` : '推丰收车 · 经过时收两侧熟菜';
    const p = this.hooks.pos();
    return farmCartAtHome(p.x, p.y) && this.items ? `停车卸筐 · ${this.items} 份` : '停下丰收车';
  }

  interactionKey(t: FarmCartTarget) { return this.target()===t ? `${this.hooks.view()?.owner}:${t}:${this.interactionRevision}` : null; }

  use(t: FarmCartTarget) {
    if (this.target() !== t) return;
    this.interactionRevision++;
    if (t === 'locked') { note(`手收 ${RULES.unlockHarvests} 次后，入口旁的丰收推车就能用`, '推车只是少点几下，收成和手收一样'); return; }
    if (t === 'push') { this.pushing = true; this.parked = null; this.queue = []; this.dir = this.hooks.dir(); this.lastPos = null; this.hooks.sound('take'); return; }
    this.park();
  }

  /** Stop where the cart is; at home the baskets come off. */
  private park() {
    if (!this.pushing) return;
    this.pushing = false; this.queue = [];
    const at = { ...this.cart };
    if (farmCartAtHome(at.x, at.y)) {
      this.parked = null; this.cart = { ...RULES.home };
      if (this.items) { this.unloads.push({ items: this.items, crop: this.crop, at: { ...RULES.home } }); this.items = 0; this.crop = null; this.hooks.sound('unload'); return; }
    } else this.parked = at;
    this.hooks.sound('park');
  }

  /** Leaving the field, the greenhouse, the machine or the account: the cart goes home and keeps its baskets for the next visit. */
  private reset(keepItems: boolean) {
    this.interactionRevision++; this.unloads = [];
    this.pushing = false; this.parked = null; this.cart = { ...RULES.home }; this.queue = []; this.asked.clear(); this.lastPos = null;
    if (!keepItems) { this.items = 0; this.crop = null; }
  }

  update() {
    const v = this.hooks.view(), owner = v?.mine ? v.owner : null;
    if (owner !== this.owner) {
      this.reset(owner === null || this.lastOwner === null || owner === this.lastOwner);
      if (owner !== null) this.lastOwner = owner;
      this.owner = owner;
    }
    if (!this.here || this.hooks.mounted() || !this.hooks.online()) { if (this.pushing) { this.pushing = false; this.queue = []; this.parked = farmCartInField(this.cart.x, this.cart.y) ? { ...this.cart } : null; } return; }
    if (!this.pushing) { this.moving = false; this.cart = this.parked ?? { ...RULES.home }; return; }
    const p = this.hooks.pos(), dx = this.lastPos ? p.x - this.lastPos.x : 0, dy = this.lastPos ? p.y - this.lastPos.y : 0;
    this.moving = Math.hypot(dx, dy) > .01;
    this.lastPos = { ...p };
    // Heading follows where the cart is actually pushed, not where the player turns to pick: harvest animations turn the
    // character to each cell. On a diagonal it keeps its axis until the other one clearly wins.
    if (this.moving) {
      const ax = Math.abs(dx), ay = Math.abs(dy), across = this.dir === 1 || this.dir === 2 ? ay > ax * 1.3 : ax > ay * 1.3;
      const horizontal = (this.dir === 1 || this.dir === 2) !== across;
      this.dir = horizontal ? (dx > 0 ? 2 : dx < 0 ? 1 : this.dir) : (dy > 0 ? 0 : dy < 0 ? 3 : this.dir);
    }
    const goal = farmCartPoint(p.x, p.y, this.dir);
    // The cart swings round to the new heading instead of jumping, as a pushed cart would.
    this.cart = { x: this.cart.x + (goal.x - this.cart.x) * .35, y: this.cart.y + (goal.y - this.cart.y) * .35 };
    // This is an actively pushed basket, not another unattended harvesting station.
    if (this.moving && !this.hooks.blocked?.()) this.collect(v!, p); else this.queue = [];
  }

  /** Queue the ripe cells beside the cart, then send at most one, never faster than the server allows. */
  private collect(view: FarmView, p: Point) {
    const now = this.hooks.serverNow(), at = performance.now();
    for (const [key, t] of this.asked) if (at - t > RULES.retryMs) this.asked.delete(key);
    for (const [c, r] of farmCartSideCells(this.cart.x, this.cart.y, this.dir)) {
      const key = `${c},${r}`;
      if (this.asked.has(key) || this.queue.some(q => q[0] === c && q[1] === r)) continue;
      if (farmCartPickable(view.plots.find(q => q.c === c && q.r === r), now)) this.queue.push([c, r]);
    }
    this.queue = this.queue.filter(([c, r]) => { const m = farmCellCenter(c, r); return Math.hypot(m.x - p.x, m.y - p.y) <= RULES.sendReach && farmCartPickable(view.plots.find(q => q.c === c && q.r === r), now); });
    if (!this.queue.length || at - this.lastSent < RULES.gapMs) return;
    const [c, r] = this.queue.shift()!;
    this.asked.set(`${c},${r}`, at); this.lastSent = at;
    this.hooks.send({ t: 'farm', op: 'act', tool: 'harvest', c, r, dir: this.dir, rid: crypto.randomUUID() });
  }

  /** A farm state from the server: drops for a cell this cart asked for go into its baskets, even if it has just been parked. */
  observe(m: FarmMessage) {
    const e = m.effect;
    if (!e || e.tool !== 'harvest' || !m.farm?.mine || m.farm.owner!==this.owner || (m.farm.space??'field')!=='field' || !this.here) return;
    const mine = e.cells.filter(([c, r]) => this.asked.has(`${c},${r}`));
    if (!mine.length) return;
    // The same message brings the harvested view, so the cell is free to be asked again when something ripens there.
    for (const [c, r] of mine) this.asked.delete(`${c},${r}`);
    const drops = e.drops?.length ? e.drops : e.item ? [{ c: mine[0][0], r: mine[0][1], item: e.item, count: e.count ?? 1 }] : [];
    for (const d of drops) if (mine.some(([c,r])=>c===d.c&&r===d.r)) { this.items += d.count; this.crop = d.item; }
  }

  scene(): FarmCartScene | null {
    if (!this.here) return null;
    return { x: this.cart.x, y: this.cart.y, dir: this.dir, moving: this.pushing && this.moving, items: this.items, crop: this.crop, pushing: this.pushing, locked: !this.unlocked };
  }

  /** Unloads since the last call, for the scene layer to play once each. */
  takeUnloads() { const out = this.unloads; this.unloads = []; return out; }

  inspect() {
    return { pushing: this.pushing, parked: this.parked, cart: this.cart, dir: this.dir, items: this.items, crop: this.crop, queue: this.queue.length, asked: [...this.asked.keys()], here: this.here, unlocked: this.unlocked, target: this.target() };
  }
}
