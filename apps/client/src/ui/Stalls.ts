/**
 * 第九批 #12 社团展位（二期）: the card at a stall and the promo bar near one. The server decides everything
 * (apps/server/src/stalls.ts, rules in packages/shared/src/clubs.ts); the booths are repainted by StructureLayer.setStalls.
 *
 *   空展位    认领表单：名单里的社团（按星级分组，已有展位的灰掉）或自定义名称 + 颜色，写一句申请理由 → 管理员审核
 *   审核中    谁在申请；申请人可以撤回
 *   已认领    介绍 / 成员两页；社长可打开独立管理面板：展位布置、社团介绍、入社审核、成员管理
 *   宣传条    走到离展位 CLUB_RULES.promo 米内，屏幕下方出现社团名、一句话和招新状态，点一下看介绍
 *
 * Claiming and joining need 本校学生认证: without it the card points at the account panel.
 */
import type {StoryLine} from './StoryDialogue';
import {clubGardenTalk,clubGardenThanks,clubGardenConversation} from './ClubGardenTalk';
import { CLUB_BY_ID, CLUB_PRESETS, CLUB_RULES, ITEM_BY_ID, clubBubbleLines, clubBubbleText, type ClubFlowerState, type ClubMine, type StallMsg, type StallState } from '@cziu/shared';
import { CLUB_COLORS, clubColor } from '../art/clubs';
import { CHAR_W, CHAR_H } from '../art/character';
import { buildAvatarSheet } from '../art/avatars';
import { para, row, type Card, type CardAction } from './Card';
import { btn, h, keepKeys, Sheet } from './Sheet';

export interface StallHost {
  card: Card;
  send: (m: StallMsg) => void;
  acct: () => number | null;
  role: () => 'guest' | 'player' | 'student';
  /** a 本校学生 application is waiting for the admin */
  studentPending: () => boolean;
  /** open the account panel (log in, or 认证本校学生 there) */
  login: () => void;
  /** stall id → its spot (metres) */
  spots: Map<string, { x: number; y: number }>;
  /** 社团鲜花 (S06): the booths' flowers, the player's bag, and giving one of their flowers to a booth. */
  flowers?: () => ClubFlowerState | null;
  bag?: () => Record<string, number>;
  giveFlower?: (stall: string, item: string) => void;
  talk?: (lines:StoryLine[]) => void;
}

const STAR_NAME = { 5: '★★★★★ 五星社团', 4: '★★★★ 四星社团', 3: '★★★ 三星社团' } as const;
const num = (id: string) => Number(id.replace(/\D/g, ''));
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86400_000);
  return d < 1 ? '今天' : `${d} 天前`;
};

// its own look (style.css is shared with the batch the other session is on): the forms and pages inside the card
const CSS = `
.club-box { display: flex; flex-direction: column; gap: 6px; max-height: min(46vh, 340px); overflow-y: auto; padding-right: 4px; }
.club-box textarea, .club-box input, .club-box select { font: inherit; padding: 4px 6px; border: 2px solid #8a5a2a; background: #fff8e6; color: #2b1d1a; box-sizing: border-box; width: 100%; }
.club-box textarea { min-height: 110px; resize: vertical; }
.club-box label { display: flex; align-items: center; gap: 6px; }
.club-box label input[type=checkbox] { width: auto; }
.club-head { display: flex; align-items: center; gap: 8px; }
.club-chip { display: inline-block; width: 12px; height: 12px; border: 2px solid #2b1d1a; flex: none; }
.club-motto { font-size: 14px; font-weight: bold; }
.club-intro { white-space: pre-wrap; line-height: 1.6; }
.club-item { display: flex; align-items: center; gap: 6px; padding: 4px 0; border-bottom: 1px dashed #c8a878; }
.club-item > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.club-item .btn { padding: 2px 8px; }
.club-mini { padding: 0 8px; margin-left: 6px; }
.club-tag { font-size: 11px; padding: 0 4px; border: 1px solid currentColor; margin-left: 4px; }
#club-manager { width: min(680px, calc(100vw - 24px)); height: min(650px, calc(100dvh - 48px)); padding: 26px 20px 16px; }
#club-manager > .card-head, #club-manager > .sheet-tabs, .club-manager-subtitle, .club-manager-footer { flex: none; }
#club-manager .card-head { margin-bottom: 2px; }
#club-manager .card-title { font-size: 24px; line-height: 28px; }
.club-manager-subtitle { color: var(--ink-dim); line-height: 20px; margin-bottom: 6px; overflow-wrap: anywhere; }
#club-manager .sheet-tabs { gap: 4px; margin-top: 6px; flex-wrap: nowrap; }
#club-manager .sheet-tabs .tab { flex: 1; padding: 7px 4px; white-space: nowrap; }
#club-manager .sheet-body { min-height: 0; padding: 18px 16px; scrollbar-color: #b58a50 #f5e2b4; scrollbar-width: thin; }
#club-manager .club-box { max-height: none; overflow: visible; padding: 0; gap: 10px; }
#club-manager .club-box > * { flex-shrink: 0; }
#club-manager input, #club-manager select { height: 34px; min-width: 0; }
#club-manager input:focus-visible, #club-manager select:focus-visible, #club-manager textarea:focus-visible { outline: 2px solid #bb6b2e; outline-offset: 2px; }
.club-display-section + .club-display-section { border-top: 1px solid #c9a269; margin-top: 16px; padding-top: 16px; }
.club-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.club-section-heading b { font-size: 14px; font-weight: normal; }
.club-field-hint { margin: 0; color: var(--ink-dim); line-height: 18px; }
.club-bubble-editor { display: grid; grid-template-columns: minmax(0, 1fr) 180px; gap: 20px; align-items: center; }
.club-bubble-editor input { margin: 10px 0 6px; }
.club-bubble-stage { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 112px; border-left: 1px dashed #c9a269; padding-left: 16px; }
.club-bubble-preview { position: relative; display: grid; place-items: center; flex: none; width: 164px; height: 46px; margin-bottom: 8px; border: 2px solid #684325; box-shadow: inset 0 0 0 2px #d9b780, 2px 3px 0 #68432533; background: #fff4d6; color: #3e2512; text-align: center; font-size: 12px; line-height: 16px; }
.club-bubble-preview > span { position: absolute; left: 50%; top: 50%; width: max-content; white-space: pre; line-height: 16px; transform: translate(-50%, -50%); }
.club-bubble-preview::after { content: ''; position: absolute; bottom: -8px; left: calc(50% - 4px); width: 6px; height: 6px; background: #fff4d6; border-right: 2px solid #684325; border-bottom: 2px solid #684325; }
.club-standin-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
.club-standin-slot { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 10px; border: 1px solid #c9a269; background: #f7e8c4; }
.club-standin-number { color: #7a5532; text-align: center; letter-spacing: 1px; }
.club-standin-portrait { position: relative; height: 72px; display: grid; place-items: center; border-bottom: 2px solid #c9a269; background: linear-gradient(0deg, #ead3a2 0 10px, transparent 10px); }
.club-standin-slot canvas { width: 32px; height: 56px; image-rendering: pixelated; }
.club-standin-empty { position: absolute; color: #b19464; font: 24px/1 var(--pixel); }
#club-manager .club-standin-slot select { width: 100%; font-size: 12px; padding: 3px 4px; text-overflow: ellipsis; }
.club-manager-footer { display: flex; align-items: center; gap: 8px; padding-top: 12px; }
.club-save-status { flex: 1; min-width: 0; color: var(--ink-dim); line-height: 18px; }
.club-manager-footer .btn { white-space: nowrap; padding: 7px 14px; }
.club-manager-footer .club-save { background: #e5ad63; border-color: #77401d; color: #3b2210; }
#club-manager .club-item { flex-wrap: wrap; gap: 8px; padding: 10px 0; }
#club-manager .club-item > span { flex: 1 1 160px; }
.club-empty { padding: 44px 12px; text-align: center; color: var(--ink-dim); }
.club-empty b { display: block; font-weight: normal; font-size: 16px; color: var(--ink); margin-bottom: 8px; }
.club-field { display: flex; flex-direction: column; gap: 6px; }
.club-field > span { align-self: flex-start; font-size: 14px; }
#club-manager .club-field textarea { min-height: 140px; }
@media (max-width: 560px) {
  #club-manager { height: min(740px, calc(100dvh - 32px)); padding: 24px 12px 12px; }
  #club-manager .sheet-body { padding: 14px 10px; }
  #club-manager .card-title { font-size: 20px; }
  .club-bubble-editor { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .club-bubble-stage { border-left: 0; padding-left: 0; min-height: 86px; gap: 6px; }
  .club-standin-grid { gap: 6px; }
  .club-standin-slot { padding: 8px 4px; }
  .club-manager-footer { flex-wrap: wrap; padding-top: 10px; }
  .club-save-status { flex-basis: 100%; font-size: 11px; }
  .club-manager-footer .btn { flex: 1; padding: 6px 8px; }
}
@media (max-height: 600px) and (min-width: 561px) {
  #club-manager { padding: 18px 16px 10px; }
  #club-manager .card-title { font-size: 20px; line-height: 24px; }
  .club-manager-subtitle { margin-bottom: 0; }
  #club-manager .sheet-tabs { margin-top: 4px; }
  #club-manager .sheet-tabs .tab { padding: 4px; }
  #club-manager .sheet-body { padding: 10px 12px; }
  .club-bubble-stage { min-height: 90px; }
  .club-display-section + .club-display-section { margin-top: 8px; padding-top: 10px; }
  .club-section-heading { margin-bottom: 4px; }
  .club-standin-grid { margin-top: 8px; }
  .club-standin-slot { padding: 6px; gap: 4px; }
  .club-standin-portrait { height: 48px; }
  .club-standin-slot canvas { width: 24px; height: 42px; }
  .club-manager-footer { padding-top: 8px; }
  .club-manager-footer .btn { padding: 5px 12px; }
}
#club-promo { position: fixed; left: 50%; transform: translateX(-50%); width: min(360px, calc(100vw - 24px)); min-height: 44px; padding: 4px 10px;
  z-index: 4; cursor: pointer; text-align: left; font: 12px/16px var(--pixel); color: var(--ink); background: var(--paper); border: 2px solid var(--wood-dk);
  border-radius: 0; box-shadow: inset 0 1px 0 #fff3cc, inset 0 -2px 0 var(--paper-dk), 0 2px 0 #291b1660; }
#club-promo:hover { background: #ffe7b4; }
#club-promo:focus-visible { outline: 2px solid #fff3cc; outline-offset: 2px; }
#club-promo:active { box-shadow: inset 0 2px 0 var(--paper-dk); }
.club-promo-head { display: flex; align-items: center; gap: 6px; }
#club-promo .club-chip { width: 8px; height: 8px; border-width: 1px; }
.club-promo-name { flex: 1; min-width: 0; font-weight: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.club-promo-status { flex: none; color: #476236; }
.club-promo-status.closed { color: var(--ink-dim); }
.club-promo-detail { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-dim); }
`;

export class StallUI {
  private dirty = false;
  private readonly manager: Sheet;
  private readonly managementPages = new Map<string, HTMLElement>();
  private readonly managerSubtitle = h('div.club-manager-subtitle');
  private readonly saveStatus = h('span.club-save-status', { 'aria-live': 'polite' });
  private saveSettings: () => void = () => {};
  private fitPreview: () => void = () => {};
  private saveButton!: HTMLButtonElement;
  list: StallState[] = [];
  /** my own clubs (null = not logged in / not loaded yet) */
  me: ClubMine | null = null;
  /** re-render the account panel's 我的社团 when my clubs change */
  onMine: () => void = () => {};
  /** what the card shows now: a stall's id, or the 社长's management pages */
  private view: { k: 'stall'; id: string } | { k: 'manage' } | null = null;
  private readonly promoEl: HTMLButtonElement;
  private promoId: string | null = null;
  private promoLayoutAt = 0;
  private flowerView?: {root:HTMLElement;refresh():void};
  flowersChanged(){if(this.host.card.open&&this.flowerView?.root.isConnected)this.flowerView.refresh();}
  flowerThanks(id:string){return clubGardenThanks(this.list.find(s=>s.id===id)?.preset??'');}

  constructor(private readonly host: StallHost) {
    document.head.append(h('style', null, CSS));
    this.manager = new Sheet('club-manager', '社团管理', ['展位布置', '社团介绍', '入社申请', '成员管理'], (tab, body) => {
      const page = this.managementPages.get(tab);
      body.replaceChildren(...(page ? [page] : []));
      this.saveButton.hidden = tab === '入社申请' || tab === '成员管理';
      if (tab === '展位布置') requestAnimationFrame(() => this.fitPreview());
    });
    this.manager.el.setAttribute('role', 'dialog');
    this.manager.el.setAttribute('aria-label', '社团管理');
    this.manager.el.querySelector('.card-head')!.after(this.managerSubtitle);
    this.saveButton = btn('保存设置', () => this.saveSettings(), { cls: 'club-save' });
    this.manager.el.append(h('div.club-manager-footer', null, this.saveStatus,
      btn('查看展位', () => { const slot = this.me?.lead?.slot; if (slot) this.show(slot); }), this.saveButton));
    this.promoEl = h('button', { id: 'club-promo', type: 'button', hidden: true, 'aria-controls': 'card' });
    this.promoEl.addEventListener('click', (e) => { e.stopPropagation(); if (this.promoId) this.show(this.promoId); });
    // Activate on release, before the hidden button loses focus; neither key reaches game shortcuts.
    let pressed: string | null = null;
    for (const type of ['keydown', 'keyup', 'keypress'] as const) this.promoEl.addEventListener(type, (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (type === 'keydown' && !e.repeat) pressed = e.key;
      if (type === 'keyup') { const activate = pressed === e.key; pressed = null; if (activate) this.promoEl.click(); }
    });
    this.promoEl.addEventListener('blur', () => { pressed = null; });
    document.body.append(this.promoEl);
  }

  setList(list: StallState[]) {
    this.list = list;
    this.refresh();
    this.promoId = null;   // repaint the bar on the next frame
  }

  setMine(me: ClubMine | null) {
    this.me = me;
    if (me?.lead?.status !== 'active') this.manager.close();
    this.refresh();
    this.onMine();
  }

  /** Keep the open card in step (but never under someone typing into it). */
  private refresh() {
    if (!this.view) return;
    const managing = this.view.k === 'manage';
    if (managing ? !this.manager.isOpen : !this.host.card.open) return;
    if (managing && this.dirty) return;
    const a = document.activeElement as HTMLElement | null;
    if (a && a.closest('#card, #club-manager') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if (this.view.k === 'stall') this.show(this.view.id);
    else this.manage(true);
  }

  saved(text: string) {
    if (text !== '社团展位设置保存了') return;
    this.dirty = false;
    this.saveStatus.textContent = '已保存 · 展位已同步';
  }

  // ---------------------------------------------------------------------------------------------- 宣传条

  /** Every frame: the bar for the active stall nearest the player (pos in metres, null indoors). */
  promo(pos: { x: number; y: number } | null) {
    let best: StallState | null = null, bd: number = CLUB_RULES.promo;
    if (pos && !this.host.card.open && !this.manager.isOpen) {
      for (const q of this.list) {
        const s = q.status === 'active' ? this.host.spots.get(q.id) : undefined;
        if (!s) continue;
        const d = Math.hypot(s.x - pos.x, s.y - pos.y);
        if (d < bd) { bd = d; best = q; }
      }
    }
    const id = best?.id ?? null;
    if (id === this.promoId && !!id !== this.promoEl.hidden) { if (best) this.placePromo(); return; }
    this.promoId = id;
    this.promoEl.hidden = !best;
    if (!best) return;
    const status = best.recruit ? '招新中' : '暂停招新', detail = best.activity || best.motto;
    this.promoEl.setAttribute('aria-label', `${best.name}，${status}，查看社团介绍`);
    this.promoEl.replaceChildren(
      h('span.club-promo-head', null,
        h('span.club-chip', { style: `background:${clubColor(best.preset, best.color)}`, 'aria-hidden': 'true' }),
        h('span.club-promo-name', null, best.name),
        h(`span.club-promo-status${best.recruit ? '' : '.closed'}`, null, status), h('span', { 'aria-hidden': 'true' }, '›')),
      ...(detail ? [h('span.club-promo-detail', null, detail)] : []),
    );
    this.placePromo(true);
  }

  /** The real HUD determines the free band; hidden promos never read layout. */
  private placePromo(force = false) {
    const now = performance.now();
    if (!force && now < this.promoLayoutAt) return;
    this.promoLayoutAt = now + 200;
    const rect = this.promoEl.getBoundingClientRect(), gap = 8;
    let top = document.documentElement.clientHeight - rect.height - 12;
    const controls = ['toolbar', 'stick', 'zoom-btns'].flatMap(id => {
      const el = document.getElementById(id);
      return el && !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' ? [el.getBoundingClientRect()] : [];
    }).sort((a, b) => b.top - a.top);
    for (const control of controls) {
      if (rect.left < control.right + gap && rect.right > control.left - gap && top < control.bottom + gap && top + rect.height > control.top - gap) top = control.top - rect.height - gap;
    }
    const value = `${Math.max(8, Math.floor(top))}px`;
    if (this.promoEl.style.top !== value) this.promoEl.style.top = value;
  }

  // ---------------------------------------------------------------------------------------------- 展位卡片

  show(id: string) {
    this.manager.close();
    this.view = { k: 'stall', id };
    const cur = this.list.find((s) => s.id === id) ?? null;
    if (!cur) return this.free(id);
    if (cur.status === 'pending') return this.pending(id, cur);
    this.active(id, cur);
  }

  /** what stops the player from claiming / joining (null = nothing) */
  private gate(what: string): { text: string; act: CardAction } | null {
    if (!this.host.acct()) return { text: `${what}要先登录账号，并通过本校学生认证。`, act: { label: '登录 / 注册', run: () => this.host.login() } };
    if (this.host.role() !== 'student') {
      return this.host.studentPending()
        ? { text: `${what}要通过本校学生认证。你的认证还在审核中，通过后再来。`, act: { label: '看看认证进度', run: () => this.host.login() } }
        : { text: `${what}要先通过本校学生认证（真实姓名 + 学号，管理员审核）。`, act: { label: '去认证', run: () => this.host.login() } };
    }
    return null;
  }

  private free(id: string) {
    const rows: Node[] = [para('二食堂门口的社团招新展位，先到先得。本校学生可以认领：选社团名单里的社团，或者自己起名，提交给管理员审核；通过后你就是社长，展位换上你们社团的造型，社长可以写介绍、审核入社申请。')];
    const actions: CardAction[] = [];
    const g = this.gate('认领展位');
    const lead = this.me?.lead;
    if (g) { rows.push(para(g.text, 'para dim')); actions.push(g.act); }
    else if (lead && lead.status !== 'rejected') {
      rows.push(para(lead.status === 'pending' ? `你在申请 ${num(lead.slot)} 号展位（「${lead.name}」），等管理员审核。` : `你已经是「${lead.name}」的社长了（${num(lead.slot)} 号展位），一人只能认领一个。`, 'para dim'));
    } else {
      if (lead?.status === 'rejected') rows.push(para(`上次「${lead.name}」的申请没有通过${lead.note ? `：${lead.note}` : ''}。`, 'para dim'));
      const form = this.applyForm(id);
      rows.push(form.el);
      actions.push({ label: '提交认领申请', run: form.submit, keep: true });
    }
    this.host.card.show({ title: `${num(id)} 号展位 · 虚位以待`, tag: '社团展位', pages: [rows], actions });
  }

  private applyForm(id: string) {
    const taken = new Set(this.list.map((q) => q.preset).filter(Boolean));
    const sel = h('select', null,
      h('option', { value: '' }, '— 选一个社团 —'),
      ...([5, 4, 3] as const).map((star) => h('optgroup', { label: STAR_NAME[star] },
        ...CLUB_PRESETS.filter((c) => c.star === star).map((c) => h('option', { value: c.id, disabled: taken.has(c.id) }, taken.has(c.id) ? `${c.name}（已有展位）` : c.name)))),
      h('optgroup', { label: '名单里没有' }, h('option', { value: '*' }, '其他社团（自己填名称）')),
    );
    const name = h('input', { maxlength: CLUB_RULES.name[1], placeholder: `社团名称（${CLUB_RULES.name[0]}–${CLUB_RULES.name[1]} 字）` });
    let color = Math.floor(Math.random() * CLUB_COLORS.length);
    const dots = this.dots(color, (i) => (color = i));
    const custom = h('div.club-box', { hidden: true, style: 'overflow:visible;max-height:none' }, name, h('div.dim', null, '展位颜色'), dots);
    const note = h('input', { maxlength: CLUB_RULES.note, placeholder: '申请说明：你在社团里的职务、联系方式等（给管理员看）' });
    sel.addEventListener('change', () => (custom.hidden = sel.value !== '*'));
    const el = this.box(h('div.dim', null, '社团'), sel, custom, note,
      h('div.dim', null, '名单里的社团会用专门设计的展位；自定义社团用通用展位，楣板写你们的名字。'));
    return {
      el,
      submit: () => {
        if (!sel.value) return void sel.focus();
        const m: StallMsg = sel.value === '*'
          ? { t: 'stall', op: 'apply', id, preset: '', name: name.value, color, note: note.value }
          : { t: 'stall', op: 'apply', id, preset: sel.value, note: note.value };
        this.host.send(m);
      },
    };
  }

  private pending(id: string, cur: StallState) {
    const mine = cur.acct === this.host.acct();
    const rows: Node[] = [row('社团', cur.name), row('申请人', cur.owner), para(mine ? '你的认领申请在等管理员审核，通过后展位会换上社团的造型。' : '有人正在申请认领这个展位，等管理员审核。', 'para dim')];
    const actions: CardAction[] = mine ? [{ label: '撤回申请', run: () => { if (confirm('撤回认领申请？展位会空出来，别人可以认领。')) this.host.send({ t: 'stall', op: 'cancel' }); } }] : [];
    this.host.card.show({ title: `${num(id)} 号展位 · 审核中`, tag: '社团展位', pages: [rows], actions });
  }

  private active(id: string, cur: StallState) {
    const me = this.host.acct();
    const lead = cur.acct === me;
    const pre = CLUB_BY_ID[cur.preset];
    const intro = this.box(
      h('div.club-head', null, h('span.club-chip', { style: `background:${clubColor(cur.preset, cur.color)}` }),
        h('span.club-motto', null, cur.motto || (pre && pre.name !== cur.name ? pre.name : cur.name)),
        pre ? h('span.club-tag', null, '★'.repeat(pre.star)) : null),
      h('div.club-intro', null, cur.intro || (lead ? '还没有介绍。点「管理社团」写上你们社团是做什么的、平时有什么活动，路过的同学就能看到。' : '社长还没有写介绍。')),
      cur.activity ? row('近期活动', cur.activity) : null,
      row('招新', cur.recruit ? '招新中，本校学生可以申请加入' : '暂停招新'),
    );
    const people = this.box(
      row('社长', cur.owner), row('成立', cur.since), row('人数', `${cur.members.length + 1} 人`),
      cur.members.length ? h('div.club-intro', null, cur.members.join('、')) : para('还没有成员。', 'para dim'),
    );
    // 社团鲜花: who gave the flowers in the vase, and one of the player's own flowers to give (once a day per booth).
    const fl = this.host.flowers?.()?.stalls[id], flowerName = (item: string) => ITEM_BY_ID[item]?.name ?? item;
    intro.append(row('鲜花', fl?.today ? `今天收到 ${fl.today} 枝${fl.flowers.length ? ` · 最近：${fl.flowers.map(f => `${f.from}送的${flowerName(f.item)}`).join('、')}` : ''}` : '今天还没有人送花'));
    const actions: CardAction[] = [];
    this.flowerView=clubGardenTalk({state:()=>this.host.flowers?.()?.stalls[id],bag:()=>this.host.bag?.()??{},loggedIn:()=>!!this.host.acct(),give:item=>{this.host.card.hide();this.host.giveFlower?.(id,item);}});
    intro.append(this.flowerView.root);
    if(this.host.talk)actions.push({label:'聊聊',run:()=>this.host.talk?.(clubGardenConversation(cur.preset,!!this.host.flowers?.()?.stalls[id]?.mine))});
    const mine = this.me?.joined.find((j) => j.club === cur.club);
    if (lead) {
      const n = this.me?.requests.length ?? 0;
      actions.push({ label: n ? `管理社团（${n} 条申请）` : '管理社团', run: () => this.manage(), keep: true });
    } else if (mine?.status === 'member') {
      actions.push({ label: '退出社团', run: () => { if (confirm(`退出「${cur.name}」？`)) this.host.send({ t: 'stall', op: 'leave', club: cur.club }); }, keep: true });
    } else if (mine) {
      intro.append(para('你已经申请加入，等社长审核。', 'para dim'));
      actions.push({ label: '撤回入社申请', run: () => this.host.send({ t: 'stall', op: 'leave', club: cur.club }), keep: true });
    } else if (cur.recruit) {
      const g = this.gate('加入社团');
      if (g) { intro.append(para(g.text, 'para dim')); actions.push(g.act); }
      else actions.push({ label: '申请加入', run: () => this.joinForm(id, cur), keep: true });
    }
    this.host.card.show({ title: cur.name, tag: `社团展位 · ${num(id)} 号`, pages: [[intro], [people]], actions });
  }

  private joinForm(id: string, cur: StallState) {
    const note = h('input', { maxlength: CLUB_RULES.note, placeholder: '给社长留句话（年级专业、想做什么，可不填）' });
    const el = this.box(para(`申请加入「${cur.name}」，社长同意后你就是成员，名片上会写「${cur.name} 成员」。最多同时加入 ${CLUB_RULES.maxJoin} 个社团。`), note);
    this.host.card.show({
      title: cur.name, tag: '申请加入', pages: [[el]],
      actions: [{ label: '提交申请', run: () => this.host.send({ t: 'stall', op: 'join', id, note: note.value }), keep: true }, { label: '返回', run: () => this.show(id), keep: true }],
    });
    note.focus();
  }

  // ---------------------------------------------------------------------------------------------- 社长

  /** Named management tabs keep draft fields mounted; the save action stays outside the scrolling body. */
  manage(keepTab = false) {
    const lead = this.me?.lead;
    const cur = lead && this.list.find((q) => q.club === lead.club);
    if (!lead || lead.status !== 'active' || !cur) { this.manager.close(); return; }
    this.view = { k: 'manage' };
    this.dirty = false;
    const custom = !cur.preset;
    const name = h('input', { maxlength: CLUB_RULES.name[1], value: cur.name });
    let color = cur.color;
    const motto = h('input', { maxlength: CLUB_RULES.motto, value: cur.motto, placeholder: `一句话宣传（${CLUB_RULES.motto} 字内，走近展位就能看到）` });
    const intro = h('textarea', { maxLength: CLUB_RULES.intro, placeholder: `社团介绍（${CLUB_RULES.intro} 字内）：做什么、什么时候活动、在哪里、怎么联系……` });
    intro.value = cur.intro;
    const activity = h('input', { maxlength: CLUB_RULES.activity, value: cur.activity, placeholder: '近期活动（如：周三晚 7 点 图书馆 302 读书会）' });
    const recruit = h('input', { type: 'checkbox', checked: cur.recruit });
    const promo = this.box(
      custom ? h('div.dim', null, '社团名称和展位颜色') : null, custom ? name : null, custom ? this.dots(color, (i) => { color = i; this.dirty = true; this.saveStatus.textContent = '有未保存的修改'; }) : null,
      h('label.club-field', null, h('span', null, '一句话宣传'), motto),
      h('label.club-field', null, h('span', null, '社团介绍'), intro),
      h('label.club-field', null, h('span', null, '近期活动'), activity),
      h('label', null, recruit, '招新中（关掉后别人不能申请加入）'),
    );
    const m = this.me!;
    const bubble = h('input', { value: cur.bubble ?? '', 'aria-label': '招新气泡', placeholder: `最多 ${CLUB_RULES.bubble} 字，留空隐藏气泡` });
    const counter = h('span.dim', { 'aria-live': 'polite' });
    const previewText = h('span');
    const preview = h('div.club-bubble-preview', { 'aria-label': '气泡预览' }, previewText);
    this.fitPreview = () => {
      if (!previewText.isConnected || !previewText.offsetWidth) return;
      previewText.style.transform = `translate(-50%, -50%) scale(${Math.min(1, 144 / previewText.offsetWidth, 32 / previewText.offsetHeight)})`;
    };
    const updateBubble = () => {
      if ([...bubble.value].length > CLUB_RULES.bubble) bubble.value = [...bubble.value].slice(0, CLUB_RULES.bubble).join('');
      counter.textContent = `${[...bubble.value].length} / ${CLUB_RULES.bubble} 字`;
      previewText.textContent = clubBubbleLines(clubBubbleText(bubble.value)) || '填写招新简介\n邀请同学一起加入';
      requestAnimationFrame(() => this.fitPreview());
    };
    bubble.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) updateBubble(); });
    bubble.addEventListener('compositionend', updateBubble);
    updateBubble();
    void document.fonts.ready.then(() => this.fitPreview());
    const candidates = m.displayCandidates ?? [];
    const selects: HTMLSelectElement[] = [], canvases: HTMLCanvasElement[] = [], emptySlots: HTMLElement[] = [];
    const standinRows = Array.from({ length: CLUB_RULES.standins }, (_, i) => {
      const canvas = h('canvas', { width: CHAR_W, height: CHAR_H, 'aria-label': `替身 ${i + 1} 预览` });
      const select = h('select', { 'aria-label': `替身 ${i + 1}` }, h('option', { value: '' }, '不展示'),
        ...candidates.map(c => h('option', { value: String(c.acct), disabled: c.look === null }, `${c.name}${c.acct === cur.acct ? '（社长）' : ''}${c.look === null ? ' · 等待登录同步形象' : ''}`)));
      select.value = String(cur.standins?.[i]?.acct ?? '');
      selects.push(select); canvases.push(canvas);
      const empty = h('span.club-standin-empty', { 'aria-hidden': true }, '＋'); emptySlots.push(empty);
      return h('div.club-standin-slot', null, h('div.club-standin-number', null, `站位 0${i + 1}`),
        h('div.club-standin-portrait', null, canvas, empty), select);
    });
    const updateStandins = () => selects.forEach((s, i) => {
      const selected = new Set(selects.filter(q => q !== s).map(q => q.value).filter(Boolean));
      for (const o of s.options) o.disabled = !!o.value && (selected.has(o.value) || candidates.find(c => String(c.acct) === o.value)?.look === null);
      const c = candidates.find(c => String(c.acct) === s.value), g = canvases[i].getContext('2d')!;
      g.clearRect(0, 0, CHAR_W, CHAR_H);
      emptySlots[i].hidden = !!c;
      if (c?.look != null) g.drawImage(buildAvatarSheet(c.look), 0, 0, CHAR_W, CHAR_H, 0, 0, CHAR_W, CHAR_H);
    });
    selects.forEach(s => s.addEventListener('change', updateStandins));
    updateStandins();
    const display = this.box(
      h('section.club-display-section.club-bubble-editor', null,
        h('div', null, h('div.club-section-heading', null, h('b', null, '招新气泡'), counter),
          h('p.club-field-hint', null, '用一句话，邀请路过的同学加入。'), bubble,
          h('p.club-field-hint', null, '最多两行，每行 12 字；留空即可隐藏。')),
        h('div.club-bubble-stage', null, h('span.dim', null, '展位上方效果'), preview)),
      h('section.club-display-section', null,
        h('div.club-section-heading', null, h('b', null, '招新替身'), h('span.dim', null, '最多 3 人')),
        h('p.club-field-hint', null, '选择本社团成员或社长，按从左到右的顺序展示。'),
        h('div.club-standin-grid', null, ...standinRows),
        h('p.club-field-hint', { style: 'margin-top:12px' }, '形象随换装同步，离线也能展示；成员退社后自动撤下。')));
    this.saveSettings = () => {
      updateBubble();
      this.host.send({ t: 'stall', op: 'edit', bubble: clubBubbleText(bubble.value), standins: selects.map(s => Number(s.value)).filter(Boolean),
        motto: motto.value, intro: intro.value, activity: activity.value, recruit: recruit.checked, ...(custom ? { name: name.value, color } : {}) });
    };
    for (const form of [display, promo]) {
      const markDirty = () => { this.dirty = true; this.saveStatus.textContent = '有未保存的修改'; };
      form.addEventListener('input', markDirty);
      form.addEventListener('change', markDirty);
    }
    const reqs = this.box(...(m.requests.length ? m.requests.map((r) => h('div.club-item', null,
      h('span', null, h('b', null, r.name), h('span.dim', null, ` · ${ago(r.at)}`), r.note ? h('div.dim', null, r.note) : null),
      btn('同意', () => this.host.send({ t: 'stall', op: 'review', acct: r.acct, ok: true })),
      btn('拒绝', () => this.host.send({ t: 'stall', op: 'review', acct: r.acct, ok: false })),
    )) : [h('div.club-empty', null, h('b', null, '暂无入社申请'), h('div', null, '同学在展位前申请加入后，会出现在这里。'))]));
    const members = this.box(
      ...(m.members.length ? m.members.map((r) => h('div.club-item', null,
        h('span', null, r.name, h('span.dim', null, ` · ${ago(r.at)}加入`)),
        btn('移出', () => { if (confirm(`把「${r.name}」移出社团？`)) this.host.send({ t: 'stall', op: 'kick', acct: r.acct }); }),
        btn('转让社长', () => { if (confirm(`把社长交给「${r.name}」？你会变成普通成员。`)) this.host.send({ t: 'stall', op: 'transfer', acct: r.acct }); },
          { disabled: r.student ? null : 'TA 还不是认证的本校学生' }),
      )) : [h('div.club-empty', null, h('b', null, '社团正在招新'), h('div', null, '通过入社申请后，即可在这里管理成员。'))]),
      h('div', { style: 'margin-top:10px' }, btn('解散社团', () => {
        if (confirm(`解散「${cur.name}」？成员都会退出，展位空出来给别人认领。`)) this.host.send({ t: 'stall', op: 'dissolve' });
      })),
    );
    this.managementPages.set('展位布置', display);
    this.managementPages.set('社团介绍', promo);
    this.managementPages.set('入社申请', reqs);
    this.managementPages.set('成员管理', members);
    this.managerSubtitle.textContent = `${cur.name} · 社长设置`;
    this.manager.setTag(`${String(num(cur.id)).padStart(2, '0')} 号展位`);
    this.saveStatus.textContent = '保存后，路过的同学即可看到';
    this.manager.open(keepTab ? this.manager.tab : '展位布置');
  }

  // ---------------------------------------------------------------------------------------------- 账号面板

  /** 我的社团 in the account panel (null = nothing to show). */
  accountBox(): HTMLElement | null {
    const m = this.me;
    if (!m || (!m.lead && !m.joined.length)) return null;
    const lines: Node[] = [h('b', null, '我的社团')];
    if (m.lead) {
      const st = { pending: '认领审核中', active: '社长', rejected: `认领没通过${m.lead.note ? `：${m.lead.note}` : ''}` }[m.lead.status];
      lines.push(h('div', null, `「${m.lead.name}」${st}`,
        m.lead.status === 'active' ? btn(m.requests.length ? `管理（${m.requests.length} 条申请）` : '管理', () => this.manage(), { cls: 'club-mini' }) : null));
    }
    for (const j of m.joined) lines.push(h('div', null, `「${j.name}」${j.status === 'member' ? '成员' : '入社申请审核中'} · ${num(j.slot)} 号展位`));
    return h('div.me-stats', null, ...lines);
  }

  // ---------------------------------------------------------------------------------------------- 小件

  private dots(on: number, pick: (i: number) => void) {
    const dots = CLUB_COLORS.map((c, i) => {
      const d = h('button.stall-dot' + (i === on ? '.on' : ''), { style: `background:${c}`, title: '展位颜色', type: 'button' });
      d.addEventListener('click', (e) => { e.stopPropagation(); pick(i); dots.forEach((x, k) => x.classList.toggle('on', k === i)); });
      return d;
    });
    return h('div.stall-dots', null, ...dots);
  }

  /** A scrolling page body whose fields take keys and clicks (a click in the card elsewhere closes it). */
  private box(...kids: (Node | null)[]) {
    const el = h('div.club-box', null, ...kids);
    keepKeys(el);
    el.addEventListener('click', (e) => e.stopPropagation());
    return el;
  }
}
