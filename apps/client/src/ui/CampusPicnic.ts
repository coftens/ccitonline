import { CAMPUS_PICNIC_LOOKS, CAMPUS_PICNIC_RULES as RULES, ITEM_BY_ID, campusPicnicLookPlan, farmIngredientCount, campusPicnicFlowerAllowed, campusPicnicFoodAllowed, campusPicnicPoint, campusPicnicSpotProblem,
  type CampusPicnicMat, type CampusPicnicMsg, type CampusPicnicState, type FarmShareAudience, type SelfState, type World } from '@cziu/shared';
import { campusPicnicBasketArt, campusPicnicMatArt, campusPicnicVariant } from '../art/campusPicnic';
import { itemImg } from '../art/items';
import { note } from './Card';
import { ScenePopover } from './ScenePopover';
import { h } from './Sheet';
import {farmPopupPlacement,type FarmPopupRect} from './FarmPopupPlacement';
import {farmActionSnapshot} from './FarmMaterialTrade';
import './CanteenShift.css';
import './CampusPicnic.css';

export interface CampusPicnicHooks {
  self(): SelfState | null;
  send(message: CampusPicnicMsg): void;
  screen(x: number, y: number): { x: number; y: number } | null;
  pos(): { x: number; y: number };
  /** The way the player faces, as a vector. */
  facing(): { dx: number; dy: number };
  world(): World;
  doors(): readonly { x: number; y: number }[];
  /** The plantings drawn on the lawns, which a mat keeps off. */
  plants(): readonly { t: string; x: number; y: number }[];
  login(): void;
  /** Sit down at a spot on a mat (the scene's own sitting, which stands up on the next step). */
  sit(seat: CampusPicnicSeat, mat: string): void;
  /** Someone else is already sitting or standing at this spot. */
  occupied(x: number, y: number): boolean;
  /** The mat this player sits on, if any. */
  seatedOn(): string | null;
}
export type CampusPicnicSeat = { x: number; y: number; facing: 'down' | 'left' | 'right' };
export type CampusPicnicTarget = { kind: 'lay' } | { kind: 'own' | 'take' | 'look' | 'sit' | 'toast'; id: string } | { kind: 'eat'; id: string; item: string };
/**
 * Where people sit on a mat: one behind the basket and vase (they stand in the middle), facing out over them, and one on
 * each short end facing in, clear of them. Offsets from the mat's centre, in metres.
 */
const SEATS: readonly CampusPicnicSeat[] = [{ x: 0, y: -.45, facing: 'down' }, { x: -1.45, y: .1, facing: 'right' }, { x: 1.45, y: .1, facing: 'left' }];
/** Tighter than the server's reach, so latency can't turn a prompt into a refusal. */
const REACH = RULES.reach - .3, STILL_MS = 600, REQUEST_TIMEOUT = 5000, SHOWN_FOODS = 8;
const name = (id: string) => ITEM_BY_ID[id]?.name ?? id;

/**
 * Picnic mats on campus lawns. Laying, taking and opening one's own mat are scene actions on E; only the owner's
 * arranging uses a small popover beside the mat, which closes on a step, an outside tap, Esc or a change of line.
 */
export class CampusPicnicUI {
  private current: CampusPicnicState | null = null;
  private readonly popover: ScenePopover;
  private root: HTMLElement | null = null;
  private key = '';
  private matId: string | null = null;
  private pending: { rid: string; until: number } | null = null;
  private available = false;
  private line = 0;
  private acct: number | null = null;
  private offset = 0;
  private stillSince = 0;
  /** Where the player came to rest: stillness is measured from here, not frame to frame (a slow walk moves little per frame). */
  private restAt: { x: number; y: number } | null = null;
  private choice: { item: string; quantity: number; audience: FarmShareAudience } = { item: '', quantity: 1, audience: 'everyone' };
  private destroyed = false;
  private photoPrint:HTMLElement|null=null;
  private photoMat:string|null=null;

  constructor(private readonly hooks: CampusPicnicHooks) {
    this.popover = new ScenePopover(hooks, () => { this.root = null; this.key = ''; this.matId = null; });
  }

  get state() { return this.current; }
  get active() { return !!this.root; }
  private get now() { return Date.now() + this.offset; }
  private get busy() { return !!this.pending && performance.now() < this.pending.until; }
  private mats() { return this.current && this.current.line === this.line ? this.current.mats.filter(m => m.expiresAt > this.now) : []; }
  private mat(id: string) { return this.mats().find(m => m.id === id) ?? null; }
  takeDismissTap() { return this.popover.takeDismissTap(); }

  receive(state: CampusPicnicState) {
    if (this.destroyed) return;
    this.current = state; this.offset = state.at - Date.now();
    if (this.pending && state.rid === this.pending.rid) {
      this.pending = null;
      if (state.accepted === false && state.reason) note(state.reason);
      const got = state.accepted && state.effect?.kind === 'take' ? state.mats.find(m => m.id === state.effect!.id) : null;
      if (got && state.effect?.item) note(`领到一份${name(state.effect.item)}`, `来自「${got.ownerName}」的野餐垫`);
      if (state.accepted && state.effect?.kind === 'unlock') note('丰收筐解锁了', '野餐垫上的篮子系上红绸、摆着自家的菜；名片上也会写');
      if (state.accepted && state.effect?.kind === 'eat' && state.effect.item) note(`吃了一份${name(state.effect.item)}`, `饱腹 ${Math.round(this.hooks.self()?.hunger ?? 0)}`);
    }
    if (this.root && (!this.matId || !this.mat(this.matId)?.mine)) this.close();
    this.refresh();
  }

  update(available: boolean, line: number) {
    if (this.destroyed) return;
    const acct = this.hooks.self()?.acct ?? null;
    if (acct !== this.acct || line !== this.line) { this.close(); this.pending = null; this.photoPrint?.remove();this.photoPrint=null; }
    this.acct = acct; this.line = line; this.available = available;
    if (this.pending && performance.now() >= this.pending.until) this.pending = null;
    const p = this.hooks.pos();
    if (!this.restAt || Math.hypot(p.x - this.restAt.x, p.y - this.restAt.y) > .05) { this.stillSince = performance.now(); this.restAt = { ...p }; }
    this.positionPhoto();
    if (!this.root) return;
    if (!available || !this.popover.holds(acct, line) || !this.matId || !this.mat(this.matId)?.mine) { this.close(); return; }
    this.refresh();
    this.popover.position();
  }

  /**
   * What E means here: a mat in reach first (someone else's portion, then sitting down when standing on a mat, then
   * one's own mat's popover), and laying one's own last.
   */
  target(): CampusPicnicTarget | null {
    if (!this.available || this.destroyed) return null;
    const seated = this.hooks.seatedOn();
    if (seated) return this.atTable(seated);
    const p = this.hooks.pos(), near = this.mats().map(m => ({ m, d: Math.hypot(m.x - p.x, m.y - p.y) })).filter(x => x.d <= REACH).sort((a, b) => a.d - b.d)[0]?.m;
    if (near) {
      const on = Math.abs(p.x - near.x) <= RULES.half.x + .05 && Math.abs(p.y - near.y) <= RULES.half.y + .05;
      if (!near.mine && near.canTake) return { kind: 'take', id: near.id };
      if (on && this.seat(near)) return { kind: 'sit', id: near.id };
      return { kind: near.mine ? 'own' : 'look', id: near.id };
    }
    const self = this.hooks.self();
    if (!self || (self.bag[RULES.mat] ?? 0) < 1 || this.current?.mine || performance.now() - this.stillSince < STILL_MS) return null;
    return this.layProblem() ? null : { kind: 'lay' };
  }

  /**
   * Sitting on a mat, E is dining there: take a portion if one is waiting, eat the mat's dish if it is in the bag, and
   * otherwise raise a cup (two or more cups together make the group photo).
   */
  private atTable(id: string): CampusPicnicTarget | null {
    const m = this.mat(id), self = this.hooks.self();
    if (!m || !self) return null;
    if (!m.mine && m.canTake) return { kind: 'take', id };
    const dish = m.food?.item ?? null;
    if (dish && (self.bag[dish] ?? 0) > 0 && (ITEM_BY_ID[dish]?.food ?? 0) > 0) return { kind: 'eat', id, item: dish };
    return { kind: 'toast', id };
  }

  private layPoint() { const p = this.hooks.pos(), f = this.hooks.facing(); return campusPicnicPoint(p.x, p.y, f.dx, f.dy); }
  private layProblem() { const at = this.layPoint(); return campusPicnicSpotProblem(this.hooks.world(), at.x, at.y, { doors: this.hooks.doors(), plants: this.hooks.plants(), mats: this.mats() }); }

  prompt(t: CampusPicnicTarget): string {
    if (t.kind === 'lay') return '铺开野餐垫';
    const m = this.mat(t.id);
    if (!m) return '野餐垫';
    if (t.kind === 'own') return '我的野餐垫 · 摆食物、插花、收起';
    if (t.kind === 'sit') return m.mine ? '在野餐垫上坐一会儿' : `坐下歇会儿 · 「${m.ownerName}」的野餐垫`;
    if (t.kind === 'take') return `领一份${name(m.food!.item)} · 「${m.ownerName}」的野餐垫`;
    if (t.kind === 'eat') return `吃一份${name(t.item)}`;
    if (t.kind === 'toast') return this.seatedHere(m) > 1 ? '举杯 · 大家一起举杯就合照' : '举杯';
    return `「${m.ownerName}」的野餐垫 · ${this.why(m)}`;
  }

  private why(m: CampusPicnicMat) {
    if (!this.hooks.self()) return '登录后可以领一份';
    if (!m.food) return m.flowers.length ? '摆着花，篮子空着' : '篮子空着';
    if (m.claimed) return '你已经领过一份了';
    if (m.food.audience === 'relations') return '只给关系同学';
    return '现在不能领';
  }

  use(t: CampusPicnicTarget): boolean {
    if (this.destroyed || !this.available) return false;
    if (!this.hooks.self()) { this.hooks.login(); return true; }
    if (this.busy) return true;
    if (t.kind === 'lay') {
      const problem = this.layProblem();
      if (problem) { note(problem); return true; }
      const at = this.layPoint();
      this.send({ op: 'lay', x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 });
      return true;
    }
    const m = this.mat(t.id);
    if (!m) return false;
    if (t.kind === 'take') { this.send({ op: 'take', id: m.id }); return true; }
    if (t.kind === 'eat') { this.send({ op: 'eat', id: m.id, item: t.item }); return true; }
    if (t.kind === 'toast') { this.send({ op: 'toast', id: m.id }); return true; }
    if (t.kind === 'sit') { const seat = this.seat(m); if (seat) this.hooks.sit(seat, m.id); return !!seat; }
    if (t.kind === 'look') { note(`「${m.ownerName}」的野餐垫`, this.why(m)); return true; }
    if (this.root && this.matId === m.id) { this.close(); return true; }
    this.open(m);
    return true;
  }

  /**
   * The print of a group photo this player is in: the screen at the shutter, who was in it and where, with a link to
   * save it. It slides away by itself; nothing stays on screen.
   */
  showPhoto(src: string, people: string[], mat: string,kind='合照') {
    this.photoPrint?.remove();this.photoMat=mat;
    const m = this.mat(mat), d = new Date(), p2 = (n: number) => String(n).padStart(2, '0');
    const save = h('a.btn.campus-picnic-btn', { href: src, download: `像素常信-野餐合照-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.png` }, '保存');
    const close=h('button.campus-picnic-close',{type:'button','aria-label':'收起野餐照片'},'×');close.addEventListener('click',()=>{print.remove();if(this.photoPrint===print)this.photoPrint=null;});
    const print = h('figure.campus-picnic-print', { 'aria-label': '野餐'+kind,title:people.join('、') }, close,h('strong.campus-photo-kind',null,'野餐'+kind),h('img', { src, alt: '野餐'+kind }),
      h('figcaption', null, h('b', null, people.join('、')), h('small', null, `${kind==='纪念卡'?'未完整入镜 · ':''}${m ? `「${m.ownerName}」的野餐垫 · ` : ''}${p2(d.getHours())}:${p2(d.getMinutes())}`)), save);
    for (const event of ['pointerdown', 'click']) print.addEventListener(event, ev => ev.stopPropagation());
    document.body.append(print);this.photoPrint=print;this.positionPhoto();
    setTimeout(() => print.classList.add('away'), 9000);
    setTimeout(() => {print.remove();if(this.photoPrint===print)this.photoPrint=null;}, 9600);
  }

  private positionPhoto(){
    const print=this.photoPrint;if(!print?.isConnected)return;
    const mat=this.photoMat?this.mat(this.photoMat):null,at=mat?this.hooks.screen(mat.x,mat.y):null,me=this.hooks.screen(this.hooks.pos().x,this.hooks.pos().y);
    const anchor=at&&at.x>=0&&at.x<=innerWidth&&at.y>=0&&at.y<=innerHeight?at:me??{x:innerWidth/2,y:innerHeight/2};
    const controls:FarmPopupRect[]=[...document.querySelectorAll<HTMLElement>('#stick,#toolbar,#zoom-btns,#prompt,#mini,#minimap,.hud-where,#note,#map-btn,#mini-toggle')].flatMap(el=>!el.hidden&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'?[el.getBoundingClientRect()]:[]);
    const safe={left:8,right:innerWidth-8,top:8,bottom:innerHeight-8},width=innerWidth<760?160:208,bounds={left:Math.min(anchor.x-88,(me?.x??anchor.x)-32),right:Math.max(anchor.x+88,(me?.x??anchor.x)+32),top:Math.min(anchor.y-96,(me?.y??anchor.y)-100),bottom:Math.max(anchor.y+28,(me?.y??anchor.y)+8)};
    print.classList.remove('compact');print.style.width=width+'px';
    let placement=farmPopupPlacement({x:anchor.x,y:anchor.y,bounds},width,print.offsetHeight,safe,controls);
    if(!placement||placement.maxHeight<print.offsetHeight){print.classList.add('compact');for(const w of innerWidth<760?[120,112,104,96]:[180]){print.style.width=w+'px';placement=farmPopupPlacement({x:anchor.x,y:anchor.y,bounds},print.offsetWidth,print.offsetHeight,safe,controls);if(placement&&placement.maxHeight>=print.offsetHeight)break;}}
    print.style.visibility=placement?'visible':'hidden';if(placement){print.style.left=placement.left+'px';print.style.top=placement.top+'px';}
  }

  /** How many people sit at this mat's spots now, this player included. */
  private seatedHere(m: CampusPicnicMat) {
    return SEATS.filter(s => this.hooks.occupied(m.x + s.x, m.y + s.y)).length + (this.hooks.seatedOn() === m.id ? 1 : 0);
  }

  /** Whether a mat is still laid on this line (someone sitting on it stands up once it is folded or expires). */
  hasMat(id: string) { return !!this.mat(id); }

  /** The free spot on this mat nearest the player, in world metres. */
  private seat(m: CampusPicnicMat): CampusPicnicSeat | null {
    const p = this.hooks.pos();
    return SEATS.map(s => ({ ...s, x: m.x + s.x, y: m.y + s.y })).filter(s => !this.hooks.occupied(s.x, s.y))
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? null;
  }

  /** A tap on a mat in reach: the owner's tap always opens the popover (E on the mat sits down); anyone else's does what E would. */
  tapMat(id: string): boolean {
    const t = this.target();
    if (!t || t.kind === 'lay' || t.id !== id) return false;
    return this.use(this.mat(id)?.mine && t.kind !== 'take' ? { kind: 'own', id } : t);
  }

  private send(fields: { op: string; [key: string]: unknown }) {
    if (this.busy) return;
    const rid = crypto.randomUUID();
    this.pending = { rid, until: performance.now() + REQUEST_TIMEOUT };
    this.hooks.send({ t: 'campusPicnic', rid, ...fields } as CampusPicnicMsg);
    this.refresh();
  }

  private open(m: CampusPicnicMat) {
    const self = this.hooks.self();
    if (!self) return;
    this.root = this.popover.show('section.canteen-shift-popup.campus-picnic-popup', '我的野餐垫', self.acct, this.line, { ax: m.x, ay: m.y, width:44, height:28 });
    this.matId = m.id; this.key = '';
    const foods = this.foods();
    if (!foods.includes(this.choice.item)) this.choice = { ...this.choice, item: foods[0] ?? '', quantity: 1 };
    this.refresh();
    this.popover.position();
  }

  close() { this.popover.close(); }

  private foods() { const bag = this.hooks.self()?.bag ?? {}; return Object.keys(bag).filter(id => bag[id] > 0 && campusPicnicFoodAllowed(id)).slice(0, SHOWN_FOODS); }
  private flowersInBag() { const bag = this.hooks.self()?.bag ?? {}; return Object.keys(bag).filter(id => bag[id] > 0 && campusPicnicFlowerAllowed(id)); }

  private refresh() {
    const root = this.root, m = this.matId ? this.mat(this.matId) : null;
    if (!root || !m) return;
    const bag = this.hooks.self()?.bag ?? {};
    const key = JSON.stringify([m.food, m.flowers, this.current?.looks, Object.keys(CAMPUS_PICNIC_LOOKS.harvest_basket.cost).map(id => farmIngredientCount(bag, id)), this.choice, this.busy, this.foods().map(id => [id, bag[id]]), this.flowersInBag().map(id => [id, bag[id]]), Math.ceil((m.expiresAt - this.now) / 60_000)]);
    if (key === this.key) return;
    this.key = key;
    root.replaceChildren(this.heading(m), ...this.foodSection(m), ...this.flowerSection(m), ...this.lookSection(), this.foldButton(m));
    this.popover.position();
  }

  private heading(m: CampusPicnicMat) {
    const close = h('button.btn.canteen-close', { type: 'button', 'aria-label': '关闭' }, '×');
    close.addEventListener('click', () => this.close());
    const icon = campusPicnicMatArt(campusPicnicVariant(m.owner)); icon.className = 'canteen-icon campus-picnic-icon'; icon.setAttribute('aria-hidden', 'true');
    const minutes = Math.max(1, Math.ceil((m.expiresAt - this.now) / 60_000));
    return h('div.canteen-heading', null, icon, h('div.canteen-title', null, h('b', null, '我的野餐垫'), h('small', null, `约 ${minutes} 分钟后自动收起`)), close);
  }

  private foodSection(m: CampusPicnicMat): Node[] {
    if (m.food) {
      const back = this.button(`收回剩下的 ${m.food.remaining} 份`, () => this.send({ op: 'unfood', id: m.id }));
      const basket = campusPicnicBasketArt(m.food.item, Math.min(3, m.food.remaining)); basket.className = 'campus-picnic-basket'; basket.setAttribute('aria-hidden', 'true');
      return [h('div.campus-picnic-food', null, basket, h('div', null, h('b', null, name(m.food.item)),
        h('small', null, `剩 ${m.food.remaining}/${m.food.total} 份 · ${m.food.audience === 'everyone' ? '所有同学' : '关系同学'}每人一份`))), back];
    }
    const foods = this.foods(), bag = this.hooks.self()?.bag ?? {};
    if (!foods.length) return [h('p.canteen-caption', null, '背包里还没有自种的果品或料理。')];
    const chips = h('div.campus-picnic-chips', null, ...foods.map(id => {
      const chip = h(`button.campus-picnic-chip${id === this.choice.item ? '.on' : ''}`, { type: 'button', 'aria-pressed': id === this.choice.item, title: name(id) }, itemImg(id, true, 2), h('small', null, String(bag[id]))) as HTMLButtonElement;
      chip.disabled = this.busy;
      chip.addEventListener('click', () => { this.choice = { ...this.choice, item: id, quantity: Math.min(this.choice.quantity, bag[id]) }; this.key = ''; this.refresh(); });
      return chip;
    }));
    const max = Math.min(RULES.maxPortions, bag[this.choice.item] ?? 0), q = Math.max(1, Math.min(this.choice.quantity, max));
    const step = (d: number) => { this.choice = { ...this.choice, quantity: Math.max(1, Math.min(max, q + d)) }; this.key = ''; this.refresh(); };
    const minus = this.button('−', () => step(-1), q <= 1), plus = this.button('+', () => step(1), q >= max);
    const who = (a: FarmShareAudience, label: string) => { const b = this.button(label, () => { this.choice = { ...this.choice, audience: a }; this.key = ''; this.refresh(); }); b.classList.toggle('on', this.choice.audience === a); b.setAttribute('aria-pressed', String(this.choice.audience === a)); return b; };
    const put = this.button(`摆上 ${q} 份${name(this.choice.item)}`, () => this.send({ op: 'food', id: m.id, item: this.choice.item, quantity: q, audience: this.choice.audience }), !max);
    put.classList.add('primary');
    return [chips, h('div.campus-picnic-row', null, minus, h('b.campus-picnic-qty', null, String(q)), plus, who('everyone', '所有同学'), who('relations', '关系同学')), put];
  }

  private flowerSection(m: CampusPicnicMat): Node[] {
    const placed = m.flowers.map((id, index) => { const b = h('button.campus-picnic-chip.in', { type: 'button', title: `取回${name(id)}` }, itemImg(id, true, 2), h('small', null, '取回')) as HTMLButtonElement; b.disabled = this.busy; this.bindAction(b, () => this.send({ op: 'unflower', id: m.id, index })); return b; });
    const room = m.flowers.length < RULES.maxFlowers ? this.flowersInBag() : [];
    const bag = this.hooks.self()?.bag ?? {};
    const add = room.map(id => { const b = h('button.campus-picnic-chip', { type: 'button', title: `插上${name(id)}` }, itemImg(id, true, 2), h('small', null, String(bag[id]))) as HTMLButtonElement; b.disabled = this.busy; this.bindAction(b, () => this.send({ op: 'flower', id: m.id, item: id })); return b; });
    const caption = `花瓶 ${m.flowers.length}/${RULES.maxFlowers}${!placed.length && !add.length ? ' · 背包里没有自种的花' : ''}`;
    return [h('p.canteen-caption.campus-picnic-label', null, caption), ...(placed.length || add.length ? [h('div.campus-picnic-chips', null, ...placed, ...add)] : [])];
  }

  /**
   * The harvest basket: what it costs from the bag (any quality, lowest first, as the server takes it) and the one
   * button to unlock it for good; once unlocked, one line saying where it shows.
   */
  private lookSection(): Node[] {
    const look = CAMPUS_PICNIC_LOOKS.harvest_basket, bag = this.hooks.self()?.bag ?? {};
    if ((this.current?.looks ?? []).includes('harvest_basket')) return [h('p.canteen-caption.campus-picnic-label', null, `${look.name}已解锁 · 篮子系红绸，名片上有「${look.name}」`)];
    const need = Object.entries(look.cost).map(([id, n]) => {
      const have = farmIngredientCount(bag, id);
      return h(`span.campus-picnic-need${have >= n ? '.ok' : ''}`, { title: name(id) }, itemImg(id, true, 2), h('small', null, `${Math.min(have, n)}/${n}`));
    });
    const unlock = this.button(`换${look.name}（永久）`, () => this.send({ op: 'unlock', look: 'harvest_basket' }), !campusPicnicLookPlan(bag, 'harvest_basket'));
    return [h('p.canteen-caption.campus-picnic-label', null, `${look.name} · 用自种的菜换，篮子系红绸、名片显示`), h('div.campus-picnic-row', null, ...need, unlock)];
  }

  private foldButton(m: CampusPicnicMat) {
    const left = (m.food?.remaining ?? 0) + m.flowers.length;
    return this.button(left ? `收起野餐垫 · ${left} 件回背包` : '收起野餐垫', () => this.send({ op: 'fold', id: m.id }));
  }

  private bindAction(button:HTMLButtonElement,run:()=>void) {
    const read=()=>this.root&&this.available&&!this.busy&&this.hooks.self()?.acct===this.acct&&this.popover.holds(this.acct,this.line)?JSON.stringify([this.acct,this.line,this.matId,this.matId?this.mat(this.matId):null,this.choice,this.hooks.self()?.bag]):null;
    const take=farmActionSnapshot(button,read);
    button.addEventListener('click',()=>{const held=take();if(held&&held===read())run();});
  }

  private button(label: string, run: () => void, disabled = false) {
    const b = h('button.btn.campus-picnic-btn', { type: 'button' }, label) as HTMLButtonElement;
    b.disabled = disabled || this.busy;
    this.bindAction(b,run);
    return b;
  }

  inspect() {
    const t = this.target();
    return { open: this.active, mat: this.matId, pending: this.busy, line: this.line, mats: this.mats().length, mine: this.current?.mine?.id ?? null, target: t, problem: this.layProblem(), still: performance.now() - this.stillSince };
  }

  destroy() { if (this.destroyed) return; this.destroyed = true; this.popover.destroy();this.photoPrint?.remove();this.photoPrint=null; }
}
