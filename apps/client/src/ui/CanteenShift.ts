import { CANTEEN_SHIFT_RULES as RULES, CANTEEN_SHIFT_SITES, CANTEEN_SIDES, ITEM_BY_ID, canteenSideName, canteenStation, canteenWindowName, farmIngredientCount,
  type CanteenDish, type CanteenShiftEffect, type CanteenShiftMsg, type CanteenShiftPath, type CanteenShiftPlace, type CanteenShiftReply, type CanteenShiftState, type CanteenShiftView, type CanteenStationKind, type SelfState } from '@cziu/shared';
import { canteenSideArt, canteenTicketArt } from '../art/canteenShift';
import { itemImg } from '../art/items';
import type { CanteenPick } from '../world/CanteenShiftLayer';
import { note } from './Card';
import { ScenePopover } from './ScenePopover';
import { setCanteenPanelContent } from './CanteenPanel';
import { flash, h } from './Sheet';
import './CanteenShift.css';

export interface CanteenShiftHooks {
  self(): SelfState | null;
  send(message: CanteenShiftMsg): void;
  screen(x: number, y: number): { x: number; y: number } | null;
  pos(): { x: number; y: number };
  login(): void;
  job(): void;
  effect(effect: CanteenShiftEffect): void;
  /** Each stroke, with the direction of the board from where the player stands. */
  chop(dx: number, dy: number): void;
}
type PopupKind = 'board' | 'plate' | 'status';
type Popup = { root: HTMLElement; kind: PopupKind; key: string };
type Pending = { rid: string; op: string; until: number };
/** Tighter than the server's reach, so latency can't turn a prompt into a refusal. */
const REACH = RULES.reach - .2, BOARD_REACH = 1.6, REQUEST_TIMEOUT = 4000;

/** Board and side choice are small popovers; everything else happens by walking to the prop and pressing E. */
export class CanteenShiftUI {
  private readonly popover: ScenePopover;
  private popup: Popup | null = null;
  private pending: Pending | null = null;
  private chopping: { until: number; id: string; round: number; next: number } | null = null;
  private dishChoice: CanteenDish['id'] = 'main';
  private place: CanteenShiftPlace | null = null;
  private available = false;
  private line = 0;
  private acct: number | null = null;
  private clockOffset = 0;
  private lastAt = 0;
  private destroyed = false;

  constructor(private readonly hooks: CanteenShiftHooks) {
    this.popover = new ScenePopover(hooks, () => { this.popup = null; });
  }

  private get state(): CanteenShiftState | null { return this.hooks.self()?.canteenShift ?? null; }
  get shift(): CanteenShiftView | null { return this.state?.active ?? null; }
  /** Phone clocks drift: timers read the server's clock, measured from the `at` on each refresh. */
  get serverNow() { return Date.now() + this.clockOffset; }
  get chopProgress(): number | null {
    if (!this.chopping) return null;
    return Math.max(0, Math.min(1, 1 - (this.chopping.until - performance.now()) / RULES.cutMs));
  }
  private get busy() { return !!this.pending && performance.now() < this.pending.until; }
  get active() { return !!this.popup; }

  private dist(kind: CanteenStationKind, index = 0) {
    if (!this.place) return Infinity;
    const s = canteenStation(this.place, kind, index), p = this.hooks.pos();
    return Math.hypot(p.x - s.x, p.y - s.y);
  }

  /** The tap that dismissed a popover is spent: it must not also open a room card or walk the player off. */
  takeDismissTap() { return this.popover.takeDismissTap(); }

  /** What E would act on here: the station this shift needs first, then the board. */
  target(): CanteenPick | null {
    if (!this.place || !this.available) return null;
    const shift = this.shift;
    if (shift?.place === this.place) {
      if (shift.phase === 'working') {
        if (shift.step === 'serve') {
          for (const index of [0, 1]) if (this.dist('window', index) <= REACH) return { kind: 'window', index };
        } else if (this.dist('bench') <= REACH) return { kind: 'bench', index: 0 };
      } else {
        const unpacked = shift.phase === 'unpacking' && this.serverNow >= shift.readyAt;
        if ((shift.phase === 'prepped' || unpacked) && this.dist('bench') <= REACH) return { kind: 'bench', index: 0 };
        if ((shift.phase === 'open' || (shift.phase === 'unpacking' && !unpacked)) && this.dist('prep') <= REACH) return { kind: 'prep', index: 0 };
      }
    }
    return this.dist('board') <= BOARD_REACH ? { kind: 'board', index: 0 } : null;
  }

  prompt(pick: CanteenPick): string {
    const shift = this.shift;
    switch (pick.kind) {
      case 'board': return shift ? '缺货看板 · 查看班次' : '缺货看板 · 领班';
      case 'prep':
        if (shift?.phase === 'unpacking') return `拆包核对中 · 还要 ${Math.max(1, Math.ceil((shift.readyAt - this.serverNow) / 1000))} 秒`;
        return shift?.path === 'own' ? '把作物交到备料台' : '拆包核对';
      case 'bench':
        if (shift?.phase !== 'working') return shift?.path === 'own' ? '开班 · 结算采购' : '开班';
        if (shift.step === 'plate') return `配主食：${shift.ticket ? canteenSideName(shift.ticket.side) : ''}`;
        return this.chopping ? '切配中…' : '切配';
      case 'window': return `在${canteenWindowName(pick.index)}出餐`;
    }
  }

  /** The line carried over the player's head while working: this is the ticket. */
  get ticketLine(): string | null {
    const shift = this.shift;
    if (!shift?.ticket || shift.phase !== 'working' || shift.place !== this.place) return null;
    return `${shift.round}/${RULES.rounds} · ${canteenSideName(shift.ticket.side)} · ${canteenWindowName(shift.ticket.window)}`;
  }

  /** E, Space, the prompt button or a click on the prop. */
  use(kind: CanteenStationKind, index = 0): boolean {
    if (this.destroyed || !this.place) return false;
    const self = this.hooks.self();
    if (!self) { this.hooks.login(); return true; }
    if (this.dist(kind, index) > (kind === 'board' ? BOARD_REACH + .4 : REACH)) { note('走近一点再操作'); return true; }
    if (this.busy) return true;
    if (kind === 'board') {
      if (this.popup?.kind === 'board') this.close(); else this.open('board', canteenStation(this.place, 'board'));
      return true;
    }
    const shift = this.shift;
    if (!shift || shift.place !== this.place) { note(shift ? `你的班次在${CANTEEN_SHIFT_SITES[shift.place].name}` : '先到缺货看板领班'); return true; }
    if (kind === 'prep') { this.send({ op: 'prep' }); return true; }
    if (kind === 'window') { this.send({ op: 'serve' }); return true; }
    if (shift.phase !== 'working') { this.send({ op: 'start' }); return true; }
    if (shift.step === 'plate') { if (this.popup?.kind === 'plate') this.close(); else this.open('plate', canteenStation(this.place, 'bench')); return true; }
    if (shift.step === 'serve') { note(shift.ticket ? `送到${canteenWindowName(shift.ticket.window)}` : '送到窗口'); return true; }
    if (!this.chopping) this.send({ op: 'cut-begin' });
    return true;
  }

  /** From the task list: status and cancel wherever the player is, no board needed. */
  openStatus() {
    const self = this.hooks.self();
    if (!self || !this.shift) return;
    this.open('status', { ax: this.hooks.pos().x, ay: this.hooks.pos().y });
  }

  receive(m: CanteenShiftReply) {
    if (this.destroyed) return;
    const op = this.pending?.rid === m.rid ? this.pending.op : null;
    if (op) this.pending = null;
    if (m.duplicate) { this.refresh(); return; }
    if (m.effect) this.hooks.effect(m.effect);
    if (!m.accepted) {
      if (m.reason) note(m.reason, m.effect?.sub);
      if (op === 'cut-finish' || op === 'cut-begin') this.chopping = null;
      this.refresh();
      return;
    }
    if (m.effect?.text) flash(m.effect.text, m.effect.sub);
    if (op === 'cut-begin') {
      const shift = this.shift;
      if (shift) { this.chopping = { until: performance.now() + RULES.cutMs, id: shift.id, round: shift.round, next: 0 }; }
    } else if (op === 'cut-finish') {
      this.close();
      if (this.place && this.dist('bench') <= REACH) this.open('plate', canteenStation(this.place, 'bench'));
    } else if (op === 'accept' || op === 'path' || op === 'cancel' || op === 'plate') this.close();
    this.refresh();
  }

  update(place: CanteenShiftPlace | null, active: boolean, line: number) {
    if (this.destroyed) return;
    const at = this.state?.at ?? 0;
    if (at && at !== this.lastAt) { this.lastAt = at; this.clockOffset = at - Date.now(); }
    const acct = this.hooks.self()?.acct ?? null;
    if (acct !== this.acct || line !== this.line) { this.close(); this.chopping = null; this.pending = null; }
    this.acct = acct; this.line = line; this.place = place; this.available = active;
    if (this.pending && performance.now() >= this.pending.until) this.pending = null;
    this.tickChop(active);
    const popup = this.popup;
    if (!popup) return;
    if (!active || !this.popover.holds(acct, line)) { this.close(); return; }
    if (popup.kind !== 'status' && !place) { this.close(); return; }
    if (popup.kind === 'plate' && this.shift?.step !== 'plate') { this.close(); return; }
    if (popup.kind === 'status' && !this.shift) { this.close(); return; }
    this.refresh();
    this.popover.position();
  }

  private tickChop(active: boolean) {
    const chop = this.chopping;
    if (!chop) return;
    const shift = this.shift;
    if (!active || !shift || shift.id !== chop.id || shift.round !== chop.round || shift.step !== 'cut') { this.chopping = null; return; }
    if (this.dist('bench') > RULES.reach) { this.chopping = null; note('离开灶台，切配中断了', '回到灶台重新切'); return; }
    const now = performance.now();
    if (now >= chop.next) {
      chop.next = now + 800;
      const s = canteenStation(this.place!, 'bench'), at = this.hooks.pos();
      this.hooks.chop(s.ax - at.x, s.ay - at.y);
    }
    if (now >= chop.until && !this.busy) { this.send({ op: 'cut-finish' }); }
  }

  private send(fields: { op: string; [key: string]: unknown }) {
    if (this.busy) return;
    const rid = crypto.randomUUID();
    this.pending = { rid, op: fields.op, until: performance.now() + REQUEST_TIMEOUT };
    this.hooks.send({ t: 'canteenShift', rid, ...fields } as CanteenShiftMsg);
    this.refresh();
  }

  private open(kind: PopupKind, at: { ax: number; ay: number }) {
    const self = this.hooks.self();
    if (!self) return;
    const root = this.popover.show('section.canteen-shift-popup', kind === 'plate' ? '配主食' : '缺货看板', self.acct, this.line, { ...at, width: kind === 'board' ? 36 : kind === 'plate' ? 32 : 0, height: kind === 'board' ? 38 : kind === 'plate' ? 20 : 0 });
    this.popup = { root, kind, key: '' };
    this.refresh();
    this.popover.position();
  }

  close() { this.popover.close(); }

  /** Rebuilds only when something the popover shows has changed. */
  private refresh() {
    const popup = this.popup, state = this.state, bag = this.hooks.self()?.bag ?? {};
    if (!popup || !state) return;
    const counts = [...state.dishes, ...(state.active ? [state.active.dish] : [])].flatMap(d => Object.keys(d.input).map(id => farmIngredientCount(bag, id)));
    const key = JSON.stringify([popup.kind, state.active, state.dishes, state.doneToday, state.questsLeft, counts, this.busy, this.dishChoice, this.place]);
    if (key === popup.key) return;
    popup.key = key;
    if (popup.kind === 'plate') this.renderPlate(popup.root, state);
    else this.renderBoard(popup.root, state, popup.kind === 'status');
    this.popover.position();
  }

  private heading(title: string, sub: string, site = '') {
    const close = h('button.btn.canteen-close', { type: 'button', 'aria-label': '关闭' }, '×');
    close.addEventListener('click', () => this.close());
    const icon = canteenTicketArt();
    icon.className = 'canteen-icon';
    icon.setAttribute('aria-hidden', 'true');
    const name = h(`b${title.length > 5 ? '.long' : ''}`, null, title);
    return h('div.canteen-heading', null, icon, h('div.canteen-title', null, name, h('small', null, site ? h('span.canteen-site', null, `${site} · `) : null, sub)), close);
  }

  /** `short` replaces `sub` where the choices sit side by side on a phone; it has to keep the consequence. */
  private choice(title: string, sub: string, run: () => void, primary = false, short = sub) {
    const button = h(`button.canteen-choice${primary ? '.primary' : ''}`, { type: 'button' }, h('b', null, title), h('small.canteen-long', null, sub), h('small.canteen-short', null, short)) as HTMLButtonElement;
    button.disabled = this.busy;
    button.addEventListener('click', run);
    return button;
  }

  private stock(dish: CanteenDish) {
    const bag = this.hooks.self()?.bag ?? {};
    return h('div.canteen-stock', null, ...Object.entries(dish.input).map(([id, need]) => {
      const have = farmIngredientCount(bag, id), name = ITEM_BY_ID[id]?.name ?? id;
      return h(`div.canteen-stock-row${have < need ? '.short' : ''}`, null, itemImg(id, true, 1), h('span', null, name), h('small', null, `${Math.min(have, need)}/${need}`));
    }));
  }

  private renderBoard(root: HTMLElement, state: CanteenShiftState, statusOnly: boolean) {
    const shift = state.active, here = this.place, atBoard = !statusOnly && !!here;
    const site = here ?? shift?.place;
    const title = site ? CANTEEN_SHIFT_SITES[site].name : '食堂';
    const parts: Node[] = [this.heading(shift ? shift.dish.title : '缺货看板', `今日 ${state.doneToday}/${state.limit} 班`, title)];
    const choices: Node[] = [];
    if (!shift) {
      if (state.doneToday >= state.limit) parts.push(h('p.canteen-caption', null, `今天的特色出餐已满 ${state.limit} 班，明天再来。`));
      else if (!state.dishes.length) parts.push(h('p.canteen-caption', null, '今天没有缺货。'));
      else {
        const dish = state.dishes.find(d => d.id === this.dishChoice) ?? state.dishes[0];
        if (state.dishes.length > 1) {
          parts.push(h('div.canteen-tabs', null, ...state.dishes.map(d => {
            const tab = h('button.canteen-tab', { type: 'button', 'aria-pressed': d.id === dish.id }, d.title);
            tab.addEventListener('click', () => { this.dishChoice = d.id; this.refresh(); });
            return tab;
          })));
        }
        parts.push(this.stock(dish));
        const accept = (path: CanteenShiftPath) => () => this.send({ op: 'accept', place: here, dish: dish.id, path });
        if (state.questsLeft > 0) choices.push(this.choice('自产补货', `交作物 · 采购 +${dish.coins} 币、声望 +${RULES.supplyRep} · 另发工资`, accept('own'), true, `交作物 +${dish.coins} 币 声望 +${RULES.supplyRep} 另发工资`));
        else parts.push(h('p.canteen-caption', null, `今天 3 个每日委托的奖励已领完，先不收作物。`));
        choices.push(this.choice('备用供货', `拆包 ${RULES.unpackMs / 1000} 秒 · 只发工资，材料不进背包`, accept('backup'), false, `拆包 ${RULES.unpackMs / 1000} 秒 只发工资 不进背包`));
      }
      choices.push(this.choice('换做帮厨', '原有分拣小游戏 · 只在饭点招人', () => { this.close(); this.hooks.job(); }, false, '原有分拣小游戏 饭点招人'));
    } else {
      const elsewhere = !!here && shift.place !== here;
      if (elsewhere) parts.push(h('p.canteen-caption', null, `班次在${CANTEEN_SHIFT_SITES[shift.place].name}，要到那边才能继续。`));
      if (shift.phase === 'working') {
        const ticket = shift.ticket!;
        parts.push(h('p.canteen-status', null, `第 ${shift.round}/${RULES.rounds} 轮 · 餐票：${canteenSideName(ticket.side)} · ${canteenWindowName(ticket.window)}`));
        if (shift.mistakes) parts.push(h('p.canteen-caption', null, `失误 ${shift.mistakes} 次，工资会少一些。`));
        choices.push(this.choice('放弃本班', shift.settled ? '采购奖励保留，材料不退，这一班不发工资' : '这一班不发工资', () => this.send({ op: 'cancel' })));
      } else {
        const reserved = Object.keys(shift.reserved).length > 0;
        if (reserved) parts.push(h('p.canteen-status', null, '材料已交到备料台，开班前可退回。'));
        else if (shift.path === 'own') parts.push(this.stock(shift.dish));
        else parts.push(h('p.canteen-status', null, shift.phase === 'unpacking' ? '备用材料拆包核对中，材料不进背包。' : '到备料台拆包核对，材料不进背包。'));
        if (atBoard && !elsewhere) {
          const other: CanteenShiftPath = shift.path === 'own' ? 'backup' : 'own';
          if (other === 'backup' || state.questsLeft > 0) choices.push(this.choice(other === 'own' ? '改用自产补货' : '改用备用供货', reserved ? '已交的材料原样退回' : '重新到备料台', () => this.send({ op: 'path', dish: shift.dish.id, path: other })));
          const swap = state.dishes.find(d => d.id !== shift.dish.id);
          if (swap) choices.push(this.choice(`换成${swap.title}`, reserved ? '已交的材料原样退回' : '只换这一班的菜', () => this.send({ op: 'path', dish: swap.id, path: shift.path })));
        }
        choices.push(this.choice('取消班次', reserved ? '已交的材料原样退回' : '没有扣除任何物品', () => this.send({ op: 'cancel' })));
      }
    }
    parts.push(h('div.canteen-choices', null, ...choices));
    setCanteenPanelContent(root, parts);
  }

  private renderPlate(root: HTMLElement, state: CanteenShiftState) {
    const shift = state.active, ticket = shift?.ticket;
    if (!shift || !ticket) { this.close(); return; }
    const row = h('div.canteen-sides', null, ...CANTEEN_SIDES.map(side => {
      const art = canteenSideArt(side.id);
      art.setAttribute('aria-hidden', 'true');
      const button = h('button.canteen-side', { type: 'button' }, art, h('span', null, side.name)) as HTMLButtonElement;
      button.disabled = this.busy;
      button.addEventListener('click', () => this.send({ op: 'plate', side: side.id }));
      return button;
    }));
    setCanteenPanelContent(root, [this.heading('配主食', `第 ${shift.round}/${RULES.rounds} 轮`), h('p.canteen-status', null, `餐票：${canteenSideName(ticket.side)} · 送${canteenWindowName(ticket.window)}`), row]);
  }

  inspect() {
    const pos = this.hooks.pos(), me = this.hooks.screen(pos.x, pos.y), head = this.hooks.screen(pos.x, pos.y - 28 / 16);
    return { popup: this.popup?.kind ?? null, chopping: !!this.chopping, pending: this.busy, place: this.place, ticket: this.ticketLine, me, head };
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.popover.destroy();
  }
}
