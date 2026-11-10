import {
  BUFF_MS, BUFF_MUL, CREDIT, DUO_ACTS, HUNGER, ITEMS, ITEM_BY_ID, ITEM_CAT_NAME, QUEST_BY_ID, RELATIONS, REL_ASK_S, REL_NAME, ROLE_NAME, SHOPS, STATS,
  GENDER_NAME, gateShort, gradeOf, placeDist, placeName, rankOf,
  type ClientMsg, type DuoAct, type GateId, type ItemCat, type Peer, type Quest, type RelKind, type SelfState, type StatKey, type World, type FarmPersonal,
} from '@cziu/shared';
import { itemImg } from '../art/items';
import type { Sound } from '../audio/Sound';
import type { Account } from './Account';
import { note, para, row, type Card, type CardAction } from './Card';
import { Sheet, btn, flash, h } from './Sheet';
import { ticketPreview } from './Ticket';
import { CanteenReviews } from './CanteenReviews';
import { InventoryGrid,InventoryGestureGroup } from './InventoryGrid';
import {InventoryController,inventoryTotals} from './InventoryController';
import type {InventoryMessage,InventoryStack,InventorySort} from '@cziu/shared';
import { farmInventoryStacks, farmInventoryDef, farmInventoryImage, farmInventoryName, notifyInventoryOrder } from './FarmInventory';

export interface PlayHooks {
  world: World;
  send(m: ClientMsg): void;
  account: Account;
  card: Card;
  audio: Sound;
  /** the player, metres; the building they are in */
  pos(): { x: number; y: number; b: string | null };
  navigate(x: number, y: number, name: string): void;
  /** follow a player (peer id) on foot; null stops */
  follow(id: number | null, name?: string): void;
  following(): number | null;
  /** my peer id on the server */
  myId(): number;
  online?():boolean;
  inventoryContext?():string;
}

const QUEST_STEP = ['可以接', '去取件', '去送达', '已完成'];
const buffText = (k: StatKey) => `${STATS[k].name}经验 ×${BUFF_MUL} · ${BUFF_MS / 60000} 分钟`;

/**
 * 第八批 #1 #11 #12 on the client: the logged-in player's own numbers (pushed by the server after every change),
 * the HUD line, the bag (物品 / 跑腿 / 物品图鉴 / 关系), shops, canteen ratings and relationship asks.
 */
export class Play {
  self: SelfState | null = null;
  private selfAt = 0;
  private readonly hudEl: HTMLElement;
  readonly bag: Sheet;
  private readonly canteenReviews: CanteenReviews;
  private activeShop: string | null = null;
  private askEl: HTMLElement | null = null;
  /** 第九批: more buttons for an item in the bag (toys, notes, materials …) */
  itemExtra: (id: string) => Node[] = () => [];
  farmPersonal:()=>FarmPersonal|null=()=>null;
  onItemSelected:(id:string|null)=>void=()=>{};
  private inventoryGrid:InventoryGrid|null=null;
  private inventoryGesture:InventoryGestureGroup|null=null;
  private pickedStack:string|null=null;
  readonly inventory:InventoryController;

  constructor(private readonly h: PlayHooks) {
    this.inventory=new InventoryController({self:()=>this.self,online:()=>h.online?.()??false,context:()=>h.inventoryContext?.()??String(this.self?.acct??''),send:m=>h.send(m),sound:chest=>h.audio.farm(chest?'store':'inventory'),apply:(bag)=>{if(this.self)this.setSelf({...this.self,inventory:bag,bag:inventoryTotals(bag)});}});
    this.hudEl = h0('div', { id: 'hud-me' });
    document.querySelector('.hud-where')?.append(this.hudEl);
    this.bag = new Sheet('bag', '背包', ['物品', '跑腿', '物品图鉴', '关系'], (tab, body) => this.renderBag(tab, body));
    this.canteenReviews = new CanteenReviews(h.account, () => this.short('rate'));
    const tb = document.getElementById('toolbar');
    if (tb && !document.getElementById('tb-bag')) {
      const b = h0('button.btn', { id: 'tb-bag', title: '背包（B）' }, '背包');
      b.addEventListener('click', () => this.bag.toggle());
      tb.insertBefore(b, document.getElementById('tb-book'));
    }
    this.renderHud();
  }

  // ---------------------------------------------------------------------------------------------- state

  setSelf(s: SelfState | null) {
    const before = this.self;
    this.self = s;
    notifyInventoryOrder();
    this.selfAt = performance.now();
    if (s && before && rankOf(s.rep).name !== rankOf(before.rep).name) flash(`称号升级：${rankOf(s.rep).name}`, `声望 ${s.rep}`);
    this.h.account.self = s;
    this.h.account.render();
    this.renderHud();
    // Keep a touch pick or drag alive while unrelated presence/hunger updates arrive.
    const inventoryChanged=before?.acct!==s?.acct||JSON.stringify(before?.bag)!==JSON.stringify(s?.bag)||before?.inventory?.revision!==s?.inventory?.revision||JSON.stringify(before?.inventoryOrder)!==JSON.stringify(s?.inventoryOrder);
    if(this.bag.tab!=='物品'||inventoryChanged)void this.bag.refresh();
    else if(s&&this.bag.isOpen)this.bag.setTag(`校园币 ${s.coins} · 饱腹 ${Math.round(this.hunger())}`);
    if (this.activeShop && this.h.card.open && this.h.card.title === SHOPS[this.activeShop]?.name && document.querySelector('#card .shop-row')) this.shopCard(this.activeShop);
  }

  get role() {
    return this.self?.role ?? 'guest';
  }

  /** null when allowed, else what is missing. */
  short(g: GateId): string | null {
    return gateShort(g, this.self ? { role: this.self.role, rep: this.self.rep, credit: this.self.credit } : null);
  }

  /** Hunger now (the server's number run down since it came). */
  hunger(): number {
    if (!this.self) return HUNGER.max;
    return Math.max(0, this.self.hunger - ((performance.now() - this.selfAt) / 1000) * HUNGER.perSec);
  }

  /** Too hungry to run. */
  get weak(): boolean {
    return !!this.self && this.hunger() < HUNGER.weak;
  }

  has(item: string): number {
    return this.self?.bag[item] ?? 0;
  }

  /** Called a few times a second. */
  renderHud() {
    this.inventory.update();
    const s = this.self;
    if (!s) {
      this.hudEl.replaceChildren(h0('span.dim', null, this.h.account.loggedIn ? '连接中……' : '游客（幽灵）· 别人看不到你 · 登录后积累声望'));
      return;
    }
    const hu = Math.round(this.hunger());
    const bar = h0('span.hbar' + (hu < HUNGER.warn ? '.low' : ''), { title: `饱腹度 ${hu}` }, h0('i', { style: `width:${hu}%` }));
    const r = rankOf(s.rep);
    this.hudEl.replaceChildren(
      h0('span', null, '饱腹 '), bar, h0('span', null, ` ${hu}`),
      h0('span.sep', null, '·'), h0('span', null, `校园币 ${s.coins}`),
      h0('span.sep', null, '·'), h0('span', { title: `声望 ${s.rep}，信用 ${s.credit}` }, `${r.name} ${s.rep}`),
      ...(s.sem ? [h0('span.sep', null, '·'), h0('span', { title: '手账（J）' }, `${gradeOf(s.sem.credits).name} 学分 ${s.sem.credits}`)] : []),
      ...(hu < HUNGER.weak ? [h0('span.warn', null, ' 饿得跑不动了')] : hu < HUNGER.warn ? [h0('span.warn', null, ' 有点饿')] : []),
    );
  }

  // ---------------------------------------------------------------------------------------------- the bag

  private renderBag(tab: string, body: HTMLElement) {
    this.inventoryGrid?.destroy();this.inventoryGrid=null;
    this.inventoryGesture?.destroy();this.inventoryGesture=null;
    const s = this.self;
    if (!s) {
      body.replaceChildren(para('登录账号后才有背包、跑腿任务、物品图鉴和关系。游客是「幽灵」：可以逛校园，但不能和玩家、小动物互动。', 'dim'),
        btn('登录 / 注册', () => { this.bag.close(); this.h.account.toggle(true); }));
      this.bag.setTag(null);
      return;
    }
    this.bag.setTag(`校园币 ${s.coins} · 饱腹 ${Math.round(this.hunger())}`);
    if (tab === '物品') return this.renderItems(body, s);
    if (tab === '跑腿') return this.renderQuests(body, s);
    if (tab === '物品图鉴') return this.renderCatalog(body, s);
    return this.renderRels(body, s);
  }

  private renderItems(body: HTMLElement, s: SelfState) {
    const personal=this.farmPersonal();
    const state=farmInventoryStacks(s,personal),own=state.slots;
    const detail = h0('div.item-detail.inventory-detail-empty', {'aria-live':'polite'});
    const show = (stack:InventoryStack) => {
      const id=stack.item;this.pickedStack=stack.stackId;detail.classList.remove('inventory-detail-empty');
      const d = farmInventoryDef(id,personal);
      if(!d){detail.replaceChildren(h0('b',null,`${id} ×${stack.count}`),para('保留的旧物品，暂不可使用。','dim'));return;}
      const acts: Node[] = [];
      if (d.food) acts.push(btn(`吃掉（饱腹 +${d.food}）`, () => this.h.send({ t: 'use', item: id })));
      if (d.feeds) acts.push(h0('span.dim', null, `走到${d.feeds === 'cat' ? '猫咪' : '狗狗'}旁边按 E 选「喂食」`));
      if (d.play) acts.push(h0('span.dim', null, `走到${d.play === 'cat' ? '猫咪' : '狗狗'}旁边按 E 选「逗玩」（不会用掉）`));
      if (d.cat === 'errand') acts.push(h0('span.dim', null, '跑腿任务的物品，送到地方就交出去'));
      if (d.buff) acts.push(h0('span.dim', null, `${buffText(d.buff)}；同类效果刷新时间`));
      if (id === 'wonders_ticket') acts.push(btn('使用门票 · 永久开放', () => { this.h.send({ t: 'use', item: id }); this.bag.close(); }));
      if(Object.hasOwn(ITEM_BY_ID,id))acts.push(...this.itemExtra(id));
      detail.classList.toggle('ticket-detail', id === 'wonders_ticket');
      detail.replaceChildren(id === 'wonders_ticket' ? ticketPreview() : farmInventoryImage(id,48,personal), h0('div', null, h0('b', null, `${d.name}${id.startsWith('farm_tool_')?'':` ×${stack.count}`}`), para(d.desc, 'dim'), h0('div.acts', null, ...acts)));
    };
    this.inventoryGesture=new InventoryGestureGroup({allowed:()=>!!this.self?.inventory&&this.self.acct===s.acct&&this.h.online?.()!==false&&!this.inventory.busy,context:()=>this.h.inventoryContext?.()??String(this.self?.acct??''),submit:(source,target,quantity)=>{this.inventory.request(quantity===null?{t:'inventory',op:'swap',source,target}:{t:'inventory',op:'transfer',source,target,quantity});}});
    this.inventoryGrid=new InventoryGrid({container:{kind:'bag'},state:()=>farmInventoryStacks(this.self,this.farmPersonal()),group:this.inventoryGesture,name:id=>farmInventoryName(id,personal),image:(id,size)=>farmInventoryImage(id,size,personal),onSelect:stack=>{if(stack)show(stack);else{this.pickedStack=null;detail.replaceChildren();detail.classList.add('inventory-detail-empty');}this.onItemSelected(stack?.item??null);}});
    const picked=own.find(x=>x?.stackId===this.pickedStack);if(picked)show(picked);
    else this.pickedStack=null;
    const sort=h0('details.inventory-sort'),summary=h0('summary',null,'整理'),choices=h0('div');sort.append(summary,choices);for(const[mode,label]of [['category','按类别'],['quantity','按数量'],['merge','合并同类']] as [InventorySort,string][]){choices.append(btn(label,()=>{const current=this.self?.inventory;if(current)this.inventory.request({t:'inventory',op:'sort',container:{kind:'bag'},revision:current.revision,mode,protectHotbar:true});}));}
    body.replaceChildren(
      h0('div.hunger-row', null, h0('span', null, '饱腹度'), h0('span.hbar.big' + (this.hunger() < HUNGER.warn ? '.low' : ''), null, h0('i', { style: `width:${Math.round(this.hunger())}%` })), h0('span', null, `${Math.round(this.hunger())} / 100`),sort),
      this.inventoryGrid.el, detail,
    );
  }
  receiveInventory(m:InventoryMessage){this.inventory.receive(m);}

  private renderQuests(body: HTMLElement, s: SelfState) {
    const meta = this.h.world.meta;
    const list = s.quests.map((q) => {
      const t = QUEST_BY_ID[q.tpl];
      const item = ITEM_BY_ID[t.item];
      const go = (place: string) => {
        const l = meta.labels.find((x) => x.id === place);
        if (l) { this.bag.close(); this.h.navigate(l.x, l.y + 8, l.name); }
      };
      const acts: Node[] = [];
      if (q.step === 0) acts.push(btn('接下', () => this.h.send({ t: 'quest', op: 'take', slot: q.slot })));
      if (q.step === 1) acts.push(btn(`导航到${placeName(meta, q.from)}`, () => go(q.from)));
      if (q.step === 2) acts.push(btn(`导航到${placeName(meta, q.to)}`, () => go(q.to)));
      if (q.step === 1 || q.step === 2) acts.push(btn('放弃', () => this.h.send({ t: 'quest', op: 'drop', slot: q.slot })));
      const rewards={...q.rewards};if(q.gift)rewards[q.gift]=(rewards[q.gift]??0)+1;
      const gift=Object.entries(rewards).map(([id,n])=>`、${ITEM_BY_ID[id]?.name??id} ×${n}`).join('');
      return h0('div.quest' + (q.step === 3 ? '.done' : ''), null,
        itemImg(t.item, true, 2),
        h0('div.q', null,
          h0('b', null, `${t.who}：${t.title}`), h0('span.tag.step', null, QUEST_STEP[q.step]),
          para(`「${t.ask}」`),
          para(`从「${placeName(meta, q.from)}」取${item.name}，送到「${placeName(meta, q.to)}」。到了地方按 E。`, 'dim'),
          para(`奖励：校园币 ${q.coins}${gift}、声望 +2`, 'dim'),
          h0('div.acts', null, ...acts)));
    });
    const quota=s.farmOrders,remaining=quota?Math.max(0,quota.limit-quota.completedToday):null;
    body.replaceChildren(para(quota?`今日剩 ${remaining} / ${quota.limit} 次 · 跑腿、采购、自备供料共用`:'今日委托额度同步中…', 'dim'), ...list);
  }

  private renderCatalog(body: HTMLElement, s: SelfState) {
    const got = ITEMS.filter((i) => s.found[i.id]).length;
    const info = h0('div.item-detail', null, para(`已收集 ${got} / ${ITEMS.length} 种。拿到过的物品会点亮。`, 'dim'));
    const groups = (Object.keys(ITEM_CAT_NAME) as ItemCat[]).map((cat) => {
      const items = ITEMS.filter((i) => i.cat === cat);
      return h0('div.group', null,
        h0('h4', null, `${ITEM_CAT_NAME[cat]} · ${items.filter((i) => s.found[i.id]).length}/${items.length}`),
        h0('div.item-grid', null, ...items.map((d) => {
          const f = !!s.found[d.id];
          const c = h0('button.item-cell' + (f ? '' : '.unknown'), { title: f ? d.name : '？？？' }, itemImg(d.id, f, 2));
          c.addEventListener('click', () => info.replaceChildren(itemImg(d.id, f, 3), h0('div', null,
            h0('b', null, f ? d.name : '？？？'), para(f ? d.desc : '还没拿到过。', 'dim'),
            para(`获得：${d.how}${d.price ? `（${d.price} 校园币）` : ''}`, 'dim'),
            f ? para(`第一次拿到：${new Date(s.found[d.id]).toLocaleDateString('zh-CN')}`, 'dim') : null)));
          return c;
        })));
    });
    body.replaceChildren(info, ...groups);
  }

  private renderRels(body: HTMLElement, s: SelfState) {
    const me = this.h.myId();
    const rows = s.rels.map((r) => h0('div.rel', null,
      h0('span.kind.k-' + r.kind, null, REL_NAME[r.kind]),
      h0('b', null, r.name),
      h0('span.dim', null, r.id ? `在线 · ${r.line} 线` : '离线'),
      h0('span.acts', null,
        btn('传送', () => { this.h.send({ t: 'reltp', acct: r.acct }); this.bag.close(); }, { disabled: r.id ? null : 'TA 不在线' }),
        btn(this.h.following() === r.id && r.id ? '停止跟随' : '跟随', () => {
          if (this.h.following() === r.id) this.h.follow(null);
          else { this.h.follow(r.id, r.name); this.bag.close(); }
        }, { disabled: r.id && r.id !== me ? null : 'TA 不在线' }),
        btn('解除', () => { if (confirm(`和「${r.name}」解除${REL_NAME[r.kind]}关系？`)) this.h.send({ t: 'relend', acct: r.acct }); }))));
    body.replaceChildren(
      para('点一下别的玩家，在名片上申请成为朋友、恋人、饭搭子或室友，对方接受才算。有关系的人之间可以随时传送、自动跟随，见面还有专属动作。', 'dim'),
      ...(rows.length ? rows : [para('还没有绑定任何关系。', 'dim')]),
    );
  }

  // ---------------------------------------------------------------------------------------------- errands

  /** An errand step that can be done where the player stands (E then does it). */
  questHere(): { q: Quest; text: string } | null {
    const s = this.self;
    if (!s) return null;
    const p = this.h.pos();
    const at = (place: string) => p.b === place || placeDist(this.h.world.meta, place, p.x, p.y) <= 7;
    for (const q of s.quests) {
      const t = QUEST_BY_ID[q.tpl], item = ITEM_BY_ID[t.item];
      if (q.step === 1 && at(q.from)) return { q, text: `取件：${item.name}（${t.title}）` };
      if (q.step === 2 && at(q.to)) return { q, text: `交付：${item.name}（${t.title}）` };
    }
    return null;
  }

  doQuest(q: Quest) {
    this.h.send({ t: 'quest', op: 'act', slot: q.slot });
  }

  /** The errands board (公告栏 / an NPC who asks for help). */
  questCard(who?: string) {
    const s = this.self;
    if (!s) return this.h.card.show({ title: '跑腿委托', tag: '任务', pages: [[para('登录账号后才能接跑腿任务。', 'dim')]], actions: [{ label: '登录', run: () => this.h.account.toggle(true) }] });
    const meta = this.h.world.meta;
    const open = s.quests.filter((q) => q.step === 0);
    const actions: CardAction[] = open.map((q) => ({ label: `接「${QUEST_BY_ID[q.tpl].title}」`, run: () => this.h.send({ t: 'quest', op: 'take', slot: q.slot }) }));
    actions.push({ label: '打开背包', run: () => this.bag.open('跑腿') });
    this.h.card.show({
      title: who ? `${who}：能帮个忙吗？` : '跑腿委托', tag: '任务',
      pages: [s.quests.map((q) => {
        const t = QUEST_BY_ID[q.tpl];
        return row(QUEST_STEP[q.step], `${t.who}·${t.title}：${placeName(meta, q.from)} → ${placeName(meta, q.to)}（${q.coins} 币）`);
      })],
      actions,
    });
  }

  // ---------------------------------------------------------------------------------------------- shops

  shopCard(shop: string) {
    const sh = SHOPS[shop];
    if (!sh) return;
    this.activeShop = shop;
    const s = this.self;
    if (!s) return this.h.card.show({ title: sh.name, tag: '商店', pages: [[para('登录账号后才能买东西（游客是幽灵，店员看不见你）。', 'dim')]], actions: [{ label: '登录', run: () => this.h.account.toggle(true) }] });
    const rows = sh.items.map((id) => {
      const d = ITEM_BY_ID[id];
      const effect = [d.food ? `饱腹 +${d.food}` : d.feeds ? `${d.feeds === 'cat' ? '猫' : '狗'}零食` : d.play ? '玩具' : '', d.buff ? buffText(d.buff) : ''].filter(Boolean).join(' · ');
      return h0('div.shop-row', null, itemImg(id, true, 2), h0('div.shop-info', null, h0('span.n', null, d.name), h0('span.dim', null, effect)),
        h0('span.price', null, `${d.price} 币`), btn('买', () => { this.h.send({ t: 'buy', shop, item: id }); this.h.audio.play('coin'); }, { disabled: s.coins < (d.price ?? 0) ? '校园币不够' : null }));
    });
    this.h.card.show({ title: sh.name, tag: `校园币 ${s.coins}`, pages: [rows], actions: [{ label: '背包', run: () => this.bag.open('物品') }] });
  }

  // ---------------------------------------------------------------------------------------------- canteen ratings

  ratingRow(place: string): HTMLElement { return this.canteenReviews.summary(place); }

  openRating(place: string, floor = 0) { this.canteenReviews.open(place, floor); }

  // ---------------------------------------------------------------------------------------------- relationships

  /** The name-card rows for a player (identity, rank, a heart; how they are related to me). */
  cardRows(p: Peer): Node[] {
    const out: Node[] = [];
    if (!p.acct) return [row('身份', '游客')];
    out.push(row('身份', p.role === 'student' ? h0('span.ok', null, '本校学生 ✓') : ROLE_NAME[p.role ?? 'player']));
    out.push(row('性别', GENDER_NAME[p.gender ?? 'undisclosed']));
    if (p.rank) out.push(row('称号', p.rank));
    if (p.love) out.push(row('状态', h0('span.love', null, '❤ 恋爱中')));
    for (const c of p.clubs ?? []) out.push(row('社团', c));
    if (p.marks?.length) out.push(row('纪念', p.marks.join(' · ')));
    const r = this.self?.rels.find((x) => x.acct === p.acct);
    if (r) out.push(row('关系', `你们是${REL_NAME[r.kind]}`));
    return out;
  }

  /** Relationship buttons on a player card. */
  cardActions(p: Peer, dist: number | null): CardAction[] {
    if (!p.acct || !this.self || p.acct === this.self.acct) return [];
    const r = this.self.rels.find((x) => x.acct === p.acct);
    const out: CardAction[] = [];
    if (r) {
      const acts = RELATIONS.find((x) => x.id === r.kind)!.acts;
      for (const a of acts) out.push({ label: DUO_ACTS[a].name, run: () => this.duo(p, a, dist) });
      const f = this.h.following() === p.id;
      out.push({ label: f ? '停止跟随' : '跟随 TA', run: () => this.h.follow(f ? null : p.id, p.name) });
    }
    out.push({ label: r ? '改变关系' : '申请关系', run: () => this.askCard(p, r?.kind ?? null), keep: true });
    return out;
  }

  private duo(p: Peer, a: DuoAct, dist: number | null) {
    if (dist !== null && dist > DUO_ACTS[a].near) return note(`走近一点才能${DUO_ACTS[a].name}`, `现在相距 ${Math.round(dist)} m`);
    this.h.send({ t: 'duo', to: p.id, a });
  }

  private askCard(p: Peer, cur: RelKind | null) {
    const actions: CardAction[] = RELATIONS.filter((r) => r.id !== cur).map((r) => ({
      label: r.name, run: () => this.h.send({ t: 'relask', to: p.id, kind: r.id }),
    }));
    this.h.card.show({
      title: `和「${p.name}」成为……`, tag: '关系',
      pages: [[para('选一种关系发出申请，对方接受才成立。恋人同时只能有一个；名片上只显示「恋爱中」，不会显示是谁。', 'dim')]],
      actions,
    });
  }

  /** Someone asks me (a small panel at the top with 接受 / 拒绝, gone after REL_ASK_S). */
  asked(from: Peer, kind: RelKind) {
    this.askEl?.remove();
    const done = (ok: boolean) => { this.h.send({ t: 'relans', from: from.id, kind, ok }); el.remove(); };
    const el = h0('div.panel.ask', null,
      h0('b', null, `「${from.name}」想和你成为${REL_NAME[kind]}`),
      h0('div.dim', null, kind === 'lover' ? '名片上会有一颗爱心（不显示是谁）' : '有关系的人之间可以传送、跟随'),
      h0('div.acts', null, btn('接受', () => done(true)), btn('拒绝', () => done(false))));
    document.body.append(el);
    this.askEl = el;
    this.h.audio.play('card');
    setTimeout(() => el.remove(), REL_ASK_S * 1000);
  }

  /** Credit explained for the account panel. */
  static creditNote(c: number): string {
    return c >= 90 ? '非常靠谱' : c >= 70 ? '靠谱' : c >= CREDIT.start ? '正常' : c >= 40 ? '偏低：少数功能受限' : '很低：多数功能受限';
  }
}

const h0 = h;
