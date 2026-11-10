import Phaser from 'phaser';
import { FARM_DELIVERY_POINTS, farmOrderItemCount, farmOrderMissing, type FarmOrder, type SelfState } from '@cziu/shared';
import { FARM_ORDER_PILE_W, farmOrderPileArt } from '../art/farmOrderBox';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

export type FarmOrderBoxEffect = 'store' | 'return' | 'settle';
interface Stall { place: string; x: number; y: number; pile: Phaser.GameObjects.Image; tag: Phaser.GameObjects.Text; pileKey: string; texture: string; pieces: number }
type Point = { x: number; y: number };
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** World pixels from the delivery point: the basket's left edge and base, and the desk the player can tap. */
const BASKET_LEFT = -22, BASKET_BASE = -13, DESK = { left: -56, right: 56, top: -93, bottom: -13 };
/** Beside the basket rather than on it: a player at the counter stands right in front of the middle. */
const TAG = { x: -32, y: -18 };
/** Effects are for a player standing there; a cancel from across campus just changes the basket. */
const NEAR_M = 8, MAX_PIECES_PER_KIND = 5, MAX_FLYING = 16;

/**
 * Each player's own view of the stall basket. Nothing here collides or is shared: the pile follows the box in `self`,
 * so every animation is something the server has already confirmed.
 */
export class FarmOrderBoxLayer {
  private readonly stalls: Stall[] = [];
  private readonly icons = new Set<string>();
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  private snapshot: SelfState['farmOrders'] = undefined;
  private seen: Map<string, FarmOrder> | null = null;
  private acct: number | null = null;
  private coins = 0;
  private shown = false;
  private alive = true;
  private firstSupply:import('@cziu/shared').FarmFirstSupplyState|undefined;
  private cargoOrigins=new Map<string,{at:number;point:Point}>();

  constructor(private readonly scene: Phaser.Scene, private readonly effect: (kind: FarmOrderBoxEffect, at: Point) => void) {
    for (const point of FARM_DELIVERY_POINTS) {
      const x = point.x * S, y = point.y * S, place = point.place;
      const pile = scene.add.image(x + BASKET_LEFT, y + BASKET_BASE, '__WHITE').setOrigin(0, 1).setDepth(y - 15.5).setVisible(false);
      const tag = scene.add.text(x + TAG.x, y + TAG.y, '', { fontFamily: FONT, fontSize: '12px', color: '#4a2f18', backgroundColor: '#f2dcae', padding: { x: 3, y: 1 } }).setOrigin(.5).setDepth(y - 15).setVisible(false);
      this.stalls.push({ place, x: point.x, y: point.y, pile, tag, pileKey: '', texture: `farm_order_pile_${place}`, pieces: 0 });
    }
    scene.events.once('shutdown', () => this.destroy());
    void document.fonts.load(`12px ${FONT}`, '0123456789/').catch(() => undefined).then(() => { if (this.alive) for (const stall of this.stalls) stall.tag.updateText(); });
  }

  update(self: SelfState | null, visible: boolean, pos: Point) {
    if (!this.alive) return;
    this.shown = visible;
    if (self?.farmOrders !== this.snapshot || (self?.acct ?? null) !== this.acct) {
      this.snapshot = self?.farmOrders;
      this.changed(self, visible, pos);
    }
    const camera = this.scene.cameras.main, view = camera.worldView, zoom = Math.max(1, camera.zoom);
    for (const stall of this.stalls) {
      const x = stall.x * S, y = stall.y * S, on = visible && x > view.x - 100 && x < view.right + 100 && y > view.y - 20 && y < view.bottom + 130;
      stall.pile.setVisible(on && stall.pieces > 0);
      stall.tag.setVisible(on && !!stall.tag.text).setScale(1 / zoom);
    }
  }

  /** The stall whose desk is under a world-pixel click. */
  pick(X: number, Y: number): string | null {
    for (const stall of this.stalls) {
      const dx = X - stall.x * S, dy = Y - stall.y * S;
      if (this.shown && dx >= DESK.left && dx <= DESK.right && dy >= DESK.top && dy <= DESK.bottom) return stall.place;
    }
    return null;
  }

  private changed(self: SelfState | null, visible: boolean, pos: Point) {
    const active = self?.farmOrders?.active ?? [], acct = self?.acct ?? null, coins = self?.coins ?? 0;
    const before = this.seen, sameAccount = acct === this.acct, paid = coins > this.coins;
    this.seen = acct === null ? null : new Map(active.map(order => [order.id, order]));
    const beforeFirst=this.firstSupply;this.firstSupply=self?.farmOrders?.firstSupply;
    this.acct = acct; this.coins = coins;
    for (const stall of this.stalls) this.repaint(stall, active.filter(order => order.place === stall.place));
    const firstStall=this.stalls.find(s=>s.place==='canteen1');
    if(sameAccount&&beforeFirst&&firstStall&&visible&&Math.hypot(pos.x-firstStall.x,pos.y-firstStall.y)<=NEAR_M){
      if(!beforeFirst.delivered&&this.firstSupply?.delivered){this.toss('crop_cabbage',4,this.hand(pos),this.basket(firstStall));this.effect('store',firstStall);}
      if(!beforeFirst.mealMade&&this.firstSupply?.mealMade){this.toss('crop_cabbage',2,this.hand(pos),this.basket(firstStall));this.toss('farm_salad',1,this.basket(firstStall),this.hand(pos),340);this.effect('return',firstStall);}
    }
    if (!sameAccount || !before || !this.seen){this.cargoOrigins.clear();return;}
    for (const [id, old] of before) {
      const stall = this.stalls.find(s => s.place === old.place);
      if (!stall || !visible || Math.hypot(pos.x - stall.x, pos.y - stall.y) > NEAR_M) continue;
      const now = this.seen.get(id), held = old.box ?? {};
      if (!now) {
        if (paid) this.settled(stall, old, pos);
        else if (farmOrderItemCount(held)) { for (const [item, n] of Object.entries(held)) this.toss(item, n, this.basket(stall), this.hand(pos)); this.effect('return', stall); }
        continue;
      }
      let stored = 0, returned = 0;
      for (const item of new Set([...Object.keys(held), ...Object.keys(now.box ?? {})])) {
        const delta = (now.box?.[item] ?? 0) - (held[item] ?? 0);
        if (delta > 0) {const origin=this.cargoOrigins.get(id);stored += delta;this.toss(item, delta,origin&&performance.now()-origin.at<2500?origin.point:this.hand(pos),this.basket(stall));}
        else if (delta < 0) { returned -= delta; this.toss(item, -delta, this.basket(stall), this.hand(pos)); }
      }
      if (stored) this.effect('store', stall);
      else if (returned) this.effect('return', stall);
    }
    this.cargoOrigins.clear();
  }
  cargo(kind:'load'|'unload'|'return',state:import('@cziu/shared').FarmDeliveryState,pos:Point){
    if(!state.cargo||Math.hypot(state.x-pos.x,state.y-pos.y)>8)return;const car={x:state.x*S+12,y:state.y*S-18};
    if(kind==='unload'){this.cargoOrigins.set(state.cargo.orderId,{at:performance.now(),point:car});return;}
    for(const[item,count]of Object.entries(state.cargo.items))this.toss(item,count,kind==='load'?this.hand(pos):car,kind==='load'?car:this.hand(pos));
  }

  private settled(stall: Stall, order: FarmOrder, pos: Point) {
    const held = order.box ?? {}, basket = this.basket(stall);
    for (const [item, n] of Object.entries(farmOrderMissing(order.input, held))) this.toss(item, n, this.hand(pos), basket);
    for (const [item, n] of Object.entries(held)) this.toss(item, n, basket, { x: basket.x, y: basket.y - 22 }, 300, 0);
    this.effect('settle', stall);
  }

  private basket(stall: Stall): Point { return { x: stall.x * S + BASKET_LEFT + FARM_ORDER_PILE_W / 2, y: stall.y * S + BASKET_BASE - 12 }; }
  private hand(pos: Point): Point { return { x: pos.x * S, y: pos.y * S - 14 }; }

  private repaint(stall: Stall, orders: FarmOrder[]) {
    const items: Record<string, number> = {};
    let need = 0;
    for (const order of orders) {
      need += farmOrderItemCount(order.input);
      for (const [item, n] of Object.entries(order.box ?? {})) items[item] = (items[item] ?? 0) + n;
    }
    const first=stall.place==='canteen1'&&!this.firstSupply?.mealMade?this.firstSupply:undefined;
    const orderStored=farmOrderItemCount(items);
    if(first?.delivered)items.crop_cabbage=(items.crop_cabbage??0)+4;
    const stored = farmOrderItemCount(items), key = JSON.stringify(Object.entries(items).sort());
    stall.pieces = stored;
    const supplyLabel=first?.delivered?'待拌试吃餐':first?'备菜缺4份':'';
    const label = [supplyLabel,orders.length?`采购 ${orderStored}/${need}`:''].filter(Boolean).join('\n');
    if (stall.tag.text !== label) stall.tag.setText(label);
    if (key === stall.pileKey) return;
    stall.pileKey = key;
    stall.pile.setTexture('__WHITE');
    removeStaticTexture(this.scene, stall.texture);
    if (stored) { staticTexture(this.scene, stall.texture, farmOrderPileArt(items)); stall.pile.setTexture(stall.texture); }
  }

  private icon(item: string) {
    const key = `farm_order_item_${item}`;
    if (this.icons.has(key)) return key;
    const art = farmItemCanvas(item);
    if (!art) return null;
    staticTexture(this.scene, key, art);
    this.icons.add(key);
    return key;
  }

  private toss(item: string, count: number, from: Point, to: Point, delay = 0, endAlpha = 1) {
    const key = this.icon(item);
    if (!key) return;
    for (let i = 0; i < Math.min(count, MAX_PIECES_PER_KIND) && this.flying.size < MAX_FLYING; i++) {
      const icon = this.scene.add.image(Math.round(from.x + (i % 3 - 1) * 4), Math.round(from.y), key).setDepth(Math.max(from.y, to.y) + 40).setVisible(false);
      this.flying.add(icon);
      this.scene.tweens.add({
        targets: icon, x: { value: to.x, ease: 'Linear' }, y: { value: to.y, ease: 'Back.easeIn' }, scaleX: .7, scaleY: .7, alpha: endAlpha, duration: 280, delay: delay + i * 60,
        onStart: () => icon.setVisible(true), onComplete: () => { this.flying.delete(icon); icon.destroy(); },
      });
    }
  }

  inspect() {
    return {
      flying: this.flying.size,
      stalls: this.stalls.map(s => ({ place: s.place, tag: s.tag.visible ? s.tag.text : null, pile: s.pile.visible ? s.pieces : 0, depth: s.pile.depth })),
    };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const icon of this.flying) icon.destroy();
    this.flying.clear();
    for (const stall of this.stalls) { stall.pile.destroy(); stall.tag.destroy(); removeStaticTexture(this.scene, stall.texture); }
    for (const key of this.icons) removeStaticTexture(this.scene, key);
    this.stalls.length = 0;
  }
}
