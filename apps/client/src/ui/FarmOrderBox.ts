import {firstSupplyStory} from './CampusStories';
import type {StoryLine} from './StoryDialogue';
import { FARM_DELIVERY_POINTS, FARM_QUALITY_NAMES, ITEM_BY_ID, farmCropQuality, farmIngredientCount, farmIngredientVariants, farmOrderDepositPlan, farmOrderItemCount, farmOrderMerge, farmOrderMissing, farmOrderQualityBonus, farmProfessionBonus,
  type FarmMsg, type FarmOrder, type FarmOrderItems, type FarmPersonal, type SelfState } from '@cziu/shared';
import { farmUiIcon } from '../art/farmUiIcons';
import { itemImg } from '../art/items';
import { ScenePopover } from './ScenePopover';
import { FARM_ORDER_PILE_W, FARM_ORDER_PILE_H } from '../art/farmOrderBox';
import { PX_PER_M } from '../art/ground';
import { h } from './Sheet';
import './CanteenShift.css';
import './FarmOrderBox.css';
import {farmFirstSupplyPanel} from './FarmFirstSupply';
import { setCanteenPanelContent } from './CanteenPanel';

export interface FarmOrderBoxHooks {
  self(): SelfState | null;
  send(message: FarmMsg): void;
  screen(x: number, y: number): { x: number; y: number } | null;
  pos(): { x: number; y: number };
  /** The full procurement book, which also covers guests and new orders. */
  catalogue(place: string): void;
  personal(): FarmPersonal;
  garden?():void;
  eatFirstMeal?():void;
}
const REACH = 4, REQUEST_TIMEOUT = 1100;
const name = (id: string) => id === 'farm_honey' ? '蜂蜜' : ITEM_BY_ID[id]?.name ?? id;
const list = (items: FarmOrderItems) => Object.entries(items).map(([id, n]) => `${name(id)} ×${n}`).join('、');
/** Stars read as a colour and one character; honey has no quality, so its kinds go by name. */
const chipLabel = (id: string) => farmCropQuality(id) === 'normal' && id.startsWith('farm_honey') ? name(id).slice(0, 2) : FARM_QUALITY_NAMES[farmCropQuality(id)].slice(0, 1);

/** The order box at a procurement stall: store now, finish later, without leaving the scene. */
export class FarmOrderBoxUI {
  onStory?:(lines:StoryLine[])=>void;
  private readonly popover: ScenePopover;
  private place: string | null = null;
  private line = 0;
  private chosen = '';
  private key = '';
  private pendingUntil = 0;
  private pendingBoxes = '';
  private destroyed = false;
  private firstSupply=false;

  constructor(private readonly hooks: FarmOrderBoxHooks) {
    this.popover = new ScenePopover(hooks, () => { this.place = null; });
  }

  get active() { return this.popover.isOpen; }
  takeDismissTap() { return this.popover.takeDismissTap(); }
  close() { this.popover.close(); }

  private get busy() { return performance.now() < this.pendingUntil; }
  private here(place: string) { return this.hooks.self()?.farmOrders?.active.filter(order => order.place === place) ?? []; }
  private boxes() { const state=this.hooks.self()?.farmOrders;return JSON.stringify([state?.active.map(order => [order.id, order.box])??[],state?.firstSupply]); }

  /** Whether the stall under a tap is close enough to use; a far one is just somewhere to walk to. */
  within(place: string) {
    const point = FARM_DELIVERY_POINTS.find(p => p.place === place), pos = this.hooks.pos();
    return !!point && Math.hypot(point.x - pos.x, point.y - pos.y) < REACH;
  }

  prompt(place: string) {
    const orders = this.here(place);
    const first=this.hooks.self()?.farmOrders?.firstSupply;if(place==='canteen1'&&first&&!first.mealMade)return orders.length?`首次备菜 / ${orders.length} 张日常单`:first.delivered?'留2份白菜 · 拌试吃餐':'备菜架 · 缺4份白菜';
    if (!orders.length) return '食堂采购 · 接单 / 交付';
    if (orders.length > 1) return `订单箱 · ${orders.length} 张采购单`;
    return `订单箱 · 已存 ${farmOrderItemCount(orders[0].box ?? {})}/${farmOrderItemCount(orders[0].input)}`;
  }

  /** E, the prompt button or a tap on the stall. */
  use(place: string) {
    if (this.destroyed) return;
    const self = this.hooks.self(), point = FARM_DELIVERY_POINTS.find(p => p.place === place);
    this.firstSupply=place==='canteen1'&&!!self?.farmOrders?.firstSupply&&!self.farmOrders.firstSupply.mealMade;
    if (!self || !point || !this.here(place).length&&!this.firstSupply) { this.close(); this.hooks.catalogue(place); return; }
    if (this.place === place) { this.close(); return; }
    this.popover.show('section.canteen-shift-popup.farm-box-popup', '订单箱', self.acct, this.line, { ax: point.x - 2 / PX_PER_M, ay: point.y - 13 / PX_PER_M, width: FARM_ORDER_PILE_W, height: FARM_ORDER_PILE_H });
    this.place = place; this.key = '';
    // The reward preview uses the profession, which only arrives with farm state.
    this.hooks.send({ t: 'farm', op: 'state' });
    this.render();
    this.popover.position();
  }

  update(active: boolean, line: number) {
    if (this.destroyed) return;
    this.line = line;
    if (this.pendingUntil && (!this.busy || this.boxes() !== this.pendingBoxes)) this.pendingUntil = 0;
    const place = this.place;
    if (!place) return;
    if (!active || !this.popover.holds(this.hooks.self()?.acct ?? null, line) || !this.here(place).length&&!this.firstSupply) { this.close(); return; }
    this.render();
    this.popover.position();
  }

  private send(op: 'order-deposit' | 'order-withdraw', id: string, items?: FarmOrderItems) {
    if (this.busy) return;
    this.pendingUntil = performance.now() + REQUEST_TIMEOUT;
    this.pendingBoxes = this.boxes();
    this.hooks.send(op === 'order-deposit' ? { t: 'farm', op, id, rid: crypto.randomUUID(), ...(items ? { items } : {}) } : { t: 'farm', op, id, rid: crypto.randomUUID() });
    this.render();
  }

  /** Rebuilds only when something the popover shows has changed. */
  private render() {
    const root = this.popover.root, place = this.place, self = this.hooks.self(), state = self?.farmOrders;
    if (!root || !place || !self || !state) return;
    if(this.firstSupply&&state.firstSupply){
      const signature=JSON.stringify([state.firstSupply,self.bag,this.busy,state.active]);if(signature===this.key)return;this.key=signature;
      const send=(op:'first-supply-deliver'|'first-supply-mix')=>{if(this.busy)return;this.pendingUntil=performance.now()+REQUEST_TIMEOUT;this.pendingBoxes=this.boxes();this.hooks.send({t:'farm',op,rid:crypto.randomUUID()});this.render();};
      const orders=this.here(place),parts=farmFirstSupplyPanel(state.firstSupply,self.bag,this.busy,{talk:()=>{const lines=firstSupplyStory(state.firstSupply!);this.close();this.onStory?.(lines);},deliver:()=>send('first-supply-deliver'),mix:()=>send('first-supply-mix'),garden:()=>{this.close();this.hooks.garden?.();},orders:orders.length?undefined:()=>{this.close();this.hooks.catalogue(place);},eat:()=>this.hooks.eatFirstMeal?.(),close:()=>this.close()});
      if(orders.length)parts.splice(1,0,this.sectionTabs(orders.length));
      setCanteenPanelContent(root,parts);this.popover.position();return;
    }
    const orders = this.here(place), order = orders.find(o => o.id === this.chosen) ?? orders[0];
    if (!order) return;
    this.chosen = order.id;
    const personal = this.hooks.personal(), bag = self.bag;
    const counts = orders.flatMap(o => Object.keys(o.input).flatMap(base => farmIngredientVariants(base).map(id => bag[id] ?? 0)));
    const key = JSON.stringify([orders, order.id, counts, state.completedToday, state.limit, this.busy, personal.profession, personal.level,state.firstSupply]);
    if (key === this.key) return;
    this.key = key;
    const held = order.box ?? {}, parts: Node[] = [this.heading(orders.length > 1 ? '订单箱' : order.title, order, state)];
    if(place==='canteen1'&&state.firstSupply&&!state.firstSupply.mealMade)parts.push(this.sectionTabs(orders.length));
    if (orders.length > 1) {
      parts.push(h('div.canteen-tabs', null, ...orders.map(o => {
        const tab = h('button.canteen-tab', { type: 'button', 'aria-pressed': o.id === order.id }, o.title);
        tab.addEventListener('click', () => { this.chosen = o.id; this.render(); });
        return tab;
      })));
    }
    parts.push(h('div.canteen-stock', null, ...Object.entries(order.input).map(([base, need]) => this.row(order, base, need, bag))));
    if (farmOrderItemCount(held)) parts.push(h('p.canteen-caption.farm-box-stored', null, `箱内：${list(held)}`));
    const choices = [this.primary(order, bag, state.completedToday >= state.limit)];
    if (farmOrderItemCount(held)) choices.push(this.choice('取回存料', `原样退回 ${farmOrderItemCount(held)} 份，单子保留`, `退回 ${farmOrderItemCount(held)} 份 单子保留`, () => this.send('order-withdraw', order.id)));
    parts.push(h('div.canteen-choices', null, ...choices));
    setCanteenPanelContent(root, parts);
    this.popover.position();
  }

  private sectionTabs(count:number){
    return h('div.canteen-tabs.farm-box-sections',{'aria-label':'备菜与采购'},...[[true,'首次备菜'],[false,`日常订单 (${count})`]].map(([first,label])=>{
      const tab=h('button.canteen-tab',{type:'button','aria-pressed':this.firstSupply===first},String(label));
      tab.addEventListener('click',()=>{this.firstSupply=first===true;this.key='';this.render();});return tab;
    }));
  }

  private heading(title: string, order: FarmOrder, state: NonNullable<SelfState['farmOrders']>) {
    const point = FARM_DELIVERY_POINTS.find(p => p.place === order.place);
    const icon = farmUiIcon('orders', 24);
    icon.classList.add('canteen-icon');
    icon.setAttribute('aria-hidden', 'true');
    const book = h('button.farm-box-book', { type: 'button' }, '采购簿');
    book.addEventListener('click', () => { const place = order.place; this.close(); this.hooks.catalogue(place); });
    const close = h('button.btn.canteen-close', { type: 'button', 'aria-label': '关闭' }, '×');
    close.addEventListener('click', () => this.close());
    return h('div.canteen-heading', null, icon, h('div.canteen-title', null, h(`b${title.length > 5 ? '.long' : ''}${title.length > 6 ? '.longer' : ''}`, null, title),
      h('small', null, point ? h('span.canteen-site', null, `${point.name} · `) : null, `今日 ${state.completedToday}/${state.limit}`)), book, close);
  }

  private row(order: FarmOrder, base: string, need: number, bag: FarmOrderItems) {
    const stored = farmIngredientCount(order.box ?? {}, base), short = stored < need;
    const owned = short ? farmIngredientVariants(base).filter(id => (bag[id] ?? 0) > 0) : [];
    const chips = owned.map(id => {
      const quality = farmCropQuality(id), label = `存入 1 份${name(id)}，背包还有 ${bag[id]}`;
      const chip = h(`button.farm-box-chip.${quality}`, { type: 'button', title: label, 'aria-label': label }, `${chipLabel(id)}×${bag[id]}`) as HTMLButtonElement;
      chip.disabled = this.busy;
      chip.addEventListener('click', () => this.send('order-deposit', order.id, { [id]: 1 }));
      return chip;
    });
    const tail = chips.length ? h('div.farm-box-chips', null, ...chips) : short ? h('small.none', null, '背包没有') : null;
    return h(`div.canteen-stock-row.farm-box-row${short ? '.short' : ''}`, null, itemImg(base, true, 1), h('span', null, name(base)), h('small', null, `${Math.min(stored, need)}/${need}`), tail);
  }

  private primary(order: FarmOrder, bag: FarmOrderItems, full: boolean) {
    const held = order.box ?? {}, plan = farmOrderDepositPlan(bag, order.input, held), count = farmOrderItemCount(plan), after = farmOrderMerge(held, plan), left = farmOrderItemCount(farmOrderMissing(order.input, after));
    const personal = this.hooks.personal(), coins = order.coins + farmOrderQualityBonus(after) + farmProfessionBonus(personal.profession, personal.level ?? 0, order.coins);
    const gain = `校园币 +${coins} · 声望 +${order.rep}`, tomorrow = '今日委托已满，明天到这里结算', store = () => this.send('order-deposit', order.id);
    if (count && !left) return full ? this.choice(`存入 ${count} 份`, tomorrow, '明天到这里结算', store, true) : this.choice(`存入 ${count} 份并结算`, gain, `+${coins} 币 声望 +${order.rep}`, store, true);
    if (count) return this.choice(`存入 ${count} 份`, `还差 ${left} 份 · 交齐至少 +${coins} 币`, `还差 ${left} 份 至少 +${coins} 币`, store, true);
    if (!left) return full ? this.choice('已备齐', tomorrow, '明天到这里结算', store, true, true) : this.choice('结算', gain, `+${coins} 币 声望 +${order.rep}`, store, true);
    return this.choice('背包里没有所需食材', `还差 ${left} 份，已存的留在箱里`, `还差 ${left} 份`, store, true, true);
  }

  /** `short` replaces `sub` where the choices sit side by side on a phone; it has to keep the consequence. */
  private choice(title: string, sub: string, short: string, run: () => void, primary = false, blocked = false) {
    const button = h(`button.canteen-choice${primary ? '.primary' : ''}`, { type: 'button' }, h('b', null, title), h('small.canteen-long', null, sub), h('small.canteen-short', null, short)) as HTMLButtonElement;
    button.disabled = blocked || this.busy;
    button.addEventListener('click', run);
    return button;
  }

  inspect() {
    const pos = this.hooks.pos(), me = this.hooks.screen(pos.x, pos.y), head = this.hooks.screen(pos.x, pos.y - 28 / 16);
    return { open: this.popover.isOpen, place: this.place, order: this.place ? this.chosen : null, pending: this.busy, me, head };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.popover.destroy();
  }
}
