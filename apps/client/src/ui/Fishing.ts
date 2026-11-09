import {
  FISHING_BAIT, FISHING_HUT, FISHING_LOOT, FISHING_LOOT_BY_ID, FISHING_NODES, FISHING_ROD, FISH_SPECIES, ITEM_BY_ID, RECIPE_BY_ID,
  type ClientMsg, type FishingCatch, type FishingLootKind, type FishingSession, type SelfState, type ServerMsg,
} from '@cziu/shared';
import { itemImg } from '../art/items';
import type { FishingSfx } from '../audio/Sound';
import { Sheet, btn, flash, h } from './Sheet';
import { FishingMotion } from './fishingMotion';
import './fishingPolish.css';

export interface FishingHooks {
  self(): SelfState | null;
  login(): void;
  pos(): { x: number; y: number; b: string | null };
  navigate(x: number, y: number, name: string): void;
  craft(): void;
  sound(event: FishingSfx): void;
  send(m: ClientMsg): void;
}

type FishingMessage = Extract<ServerMsg, { t: 'fishing' }>;
const KIND: Record<FishingLootKind, string> = { fish: '鱼儿', junk: '垃圾回收', treasure: '宝藏', material: '材料' };
const TABS = ['入门', '鱼竿与鱼饵', '鱼类图鉴', '渔获收购'];
const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
const secs = (n: number) => Math.max(0, Math.ceil(n / 1000));
const count = (s: SelfState | null, item: string) => s?.bag[item] ?? 0;

/** Small code-native symbols stay sharp over the world without adding an image download. */
function touchFishingIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32'); svg.setAttribute('aria-hidden', 'true');
  const shapes: [string, string, boolean][] = [
    ['rod', 'M7 27 22 5M19 8 23 9 26 15V23A4 4 0 0 1 18 23V21M18 21 15 24', false],
    ['fish', 'M8 16 3 11V21L8 16M8 16C12 8 23 8 28 16C23 24 12 24 8 16ZM18 11 15 6 23 10M18 21 15 26 23 22', false],
    ['reel', 'M16 7A9 9 0 1 1 15.99 7M16 11V21M11 16H21M9 9 5 5M23 23 27 27M25 6 27 4', false],
  ];
  for (const [kind, d, fill] of shapes) {
    const path = document.createElementNS(ns, 'path');
    path.dataset.icon = kind; path.setAttribute('d', d); path.setAttribute('fill', fill ? 'currentColor' : 'none');
    path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'square'); path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
}

/** The server owns the catch and fight. This surface only sends hold/release intent and displays its state. */
export class FishingUI {
  readonly sheet: Sheet;
  session: FishingSession | null = null;
  private readonly hud: HTMLElement;
  private readonly title = h('b.fishing-hud-title');
  private readonly stage = h('span.fishing-stage');
  private readonly hint = h('div.fishing-hud-hint');
  private readonly main: HTMLButtonElement;
  private readonly hold: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private readonly meters: HTMLElement;
  private readonly progress = h('i');
  private readonly tension = h('i');
  private readonly progressText = h('span');
  private readonly tensionText = h('span');
  private readonly outcome = h('div.fishing-outcome', { hidden: true, role: 'status' });
  private readonly touchRoot: HTMLElement;
  private readonly touchDial: HTMLElement;
  private readonly touchAction: HTMLButtonElement;
  private readonly touchCancel: HTMLButtonElement;
  private readonly touchLabel = h('span.fishing-touch-label');
  private readonly touchCaption = h('span.fishing-touch-caption');
  private readonly touchStatus: HTMLElement;
  private readonly touchTitle = h('b.fishing-touch-title');
  private readonly touchTimer = h('span.fishing-touch-timer');
  private readonly touchMeters: HTMLElement;
  private readonly touchProgress = h('i');
  private readonly touchTension = h('i');
  private readonly touchProgressText = h('span');
  private readonly touchTensionText = h('span');
  private readonly touchOutcome = h('div.fishing-touch-outcome', { hidden: true, role: 'status' });
  private lastSelf: SelfState | null = null;
  private enabled = false;
  private nearWater = false;
  private sentReeling = false;
  private readonly reelSources = new Set<string>();
  private readonly motion = new FishingMotion();
  private reelSequence = 0;
  private pendingCastAt = 0;
  private pending: { op: 'craft' | 'gather' | 'sell'; item?: string; at: number } | null = null;
  private cancelledId: string | null = null;
  private lastCatch: FishingCatch | null = null;
  private outcomeUntil = 0;
  private renderAt = 0;
  private hudKey = '';
  private saleKind: FishingLootKind | 'all' = 'all';

  constructor(private readonly hooks: FishingHooks) {
    this.sheet = new Sheet('fishing-book', '溪畔渔事手册', TABS, (tab, body) => this.render(tab, body));
    this.main = btn('甩出鱼竿', () => this.session?.phase === 'bite' ? this.reel() : this.cast(), { cls: 'fishing-primary' });
    this.main.id = 'fishing-cast';
    this.hold = btn('按住收线 · 松手泄力', () => {}, { cls: 'fishing-reel' });
    this.hold.id = 'fishing-reel';
    this.bindReelPointer(this.hold);
    const release = () => this.releaseReeling();
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
    // Do not wait for Phaser's next game frame to forward a time-sensitive hold/release.
    const reelKey = (event: KeyboardEvent) => {
      if (event.key !== ' ' || this.session?.phase !== 'fighting') return;
      const target = event.target as HTMLElement | null;
      if (event.type === 'keydown' && target?.closest('input,textarea,select,button,[contenteditable="true"]')) return;
      if (event.type === 'keyup' && !this.reelSources.has('keyboard')) return;
      event.preventDefault(); event.stopPropagation();
      this.setReeling(event.type === 'keydown');
    };
    window.addEventListener('keydown', reelKey, true);
    window.addEventListener('keyup', reelKey, true);
    this.cancelButton = btn('收竿', () => this.cancel(), { title: '收竿离开，放弃本次渔获' });
    this.cancelButton.setAttribute('aria-label', '收竿离开');
    this.meters = h('div.fishing-meters', null,
      h('div.fishing-meter-label', null, h('span', null, '收线进度'), this.progressText),
      h('div.fishing-meter.fishing-progress', { role: 'progressbar', 'aria-label': '收线进度', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.progress),
      h('div.fishing-meter-label', null, h('span', null, '鱼线张力'), this.tensionText),
      h('div.fishing-meter.fishing-tension', { role: 'progressbar', 'aria-label': '鱼线张力', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.tension));
    this.hud = h('aside.panel.fishing-hud', { id: 'fishing-hud', hidden: true, 'aria-label': '河岸钓鱼' },
      h('div.fishing-hud-head', null, h('div.fishing-heading',null,this.stage,this.title), h('div.fishing-hud-tools', null, btn('手册', () => this.open()), this.cancelButton)), this.hint, this.meters,
      h('div.fishing-hud-actions', null, this.main, this.hold), this.outcome);
    this.hud.addEventListener('pointerdown', e => e.stopPropagation());
    this.hud.addEventListener('pointerup', e => e.stopPropagation());
    document.body.append(this.hud);
    this.touchAction = h('button.fishing-touch-action', { id: 'fishing-touch-action', type: 'button', 'aria-label': '甩出鱼竿' },
      touchFishingIcon(), this.touchLabel);
    this.touchAction.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      if (this.session?.phase === 'fighting') return;
      if (this.session?.phase === 'bite') this.reel(); else this.cast();
    });
    this.bindReelPointer(this.touchAction);
    this.touchCancel = h('button.fishing-touch-cancel', { id: 'fishing-touch-cancel', type: 'button', 'aria-label': '收竿离开', title: '收竿离开，放弃本次渔获' }, '收竿');
    this.touchCancel.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); this.cancel(); });
    this.touchMeters = h('div.fishing-touch-meters', null,
      h('div.fishing-touch-meter-label', null, h('span', null, '收线'), this.touchProgressText),
      h('div.fishing-touch-meter.fishing-touch-progress', { role: 'progressbar', 'aria-label': '收线进度', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.touchProgress),
      h('div.fishing-touch-meter-label', null, h('span', null, '张力'), this.touchTensionText),
      h('div.fishing-touch-meter.fishing-touch-tension', { role: 'progressbar', 'aria-label': '鱼线张力', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.touchTension));
    this.touchStatus = h('div.fishing-touch-status', { id: 'fishing-touch-status', 'aria-label': '钓鱼状态' },
      h('div.fishing-touch-status-head', null, this.touchTitle, this.touchTimer), this.touchMeters);
    this.touchDial = h('div.fishing-touch-dial', null, this.touchAction, this.touchCaption);
    this.touchRoot = h('div.fishing-touch', { id: 'fishing-touch-controls', hidden: true, 'aria-label': '钓鱼虚拟按键' },
      this.touchStatus, this.touchDial, this.touchCancel, this.touchOutcome);
    for (const event of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend']) this.touchRoot.addEventListener(event, e => e.stopPropagation());
    document.body.append(this.touchRoot);
    const menu = document.getElementById('more-panel');
    const section = h('section', null, h('h4', null, '河畔生活'), h('div.hud-menu-grid', null,
      btn('渔事手册', () => this.open()), btn('溪畔渔屋', () => this.openShop())));
    menu?.append(section);
  }

  private bindReelPointer(button: HTMLButtonElement) {
    let reelGesture = false;
    let pointer: number | null = null;
    button.addEventListener('click', event => {
      if (!reelGesture || event.detail === 0) return;
      reelGesture = false;
      event.preventDefault(); event.stopImmediatePropagation();
    }, true);
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointer !== null) return;
      reelGesture = this.session?.phase === 'fighting';
      event.stopPropagation();
      if (!reelGesture) return;
      pointer = event.pointerId;
      event.preventDefault(); button.setPointerCapture(pointer); this.setReeling(true, `pointer:${pointer}`);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, event => {
      if ((event as PointerEvent).pointerId !== pointer) return;
      const source = `pointer:${pointer}`; pointer = null;
      if (name === 'pointercancel') reelGesture = false;
      this.setReeling(false, source);
    });
    button.addEventListener('keydown', event => {
      if (this.session?.phase !== 'fighting' || ![' ', 'Enter'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation(); this.setReeling(true, event.key === ' ' ? 'keyboard' : `key:${event.key}`);
    });
    button.addEventListener('keyup', event => {
      if (![' ', 'Enter'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation(); this.setReeling(false, event.key === ' ' ? 'keyboard' : `key:${event.key}`);
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
  }

  get active(): boolean { return !!this.session || this.pendingCastAt > 0; }

  open(tab?: string) {
    this.cancel();
    const alias = tab === '合成' ? TABS[1] : tab === '图鉴' ? TABS[2] : tab === '售卖' ? TABS[3] : tab;
    this.sheet.open(alias);
  }

  openShop() { this.open(TABS[3]); }

  private nearHut(): boolean {
    const p = this.hooks.pos();
    return !p.b && Math.hypot(p.x - FISHING_HUT.x, p.y - (FISHING_HUT.y + 2)) <= 4;
  }

  private go(x: number, y: number, name: string) {
    this.sheet.close(); this.hooks.navigate(x, y, name);
  }

  cast() {
    if (this.active || !this.enabled || !this.nearWater) return;
    const s = this.hooks.self();
    if (!s) { this.hooks.login(); return; }
    if (!count(s, FISHING_ROD) || !count(s, FISHING_BAIT)) { this.open(TABS[1]); return; }
    this.pendingCastAt = Date.now(); this.cancelledId = null; this.lastCatch = null;
    this.outcomeUntil = 0; this.hooks.send({ t: 'fishing', op: 'cast' });
    this.paintHud(Date.now());
  }

  reel() {
    if (this.session?.phase !== 'bite') return;
    this.hooks.send({ t: 'fishing', op: 'reel' });
  }

  setReeling(on: boolean, source = 'keyboard') {
    if (this.session?.phase !== 'fighting') { this.sentReeling = false; this.reelSources.clear(); return; }
    if (on) this.reelSources.add(source); else this.reelSources.delete(source);
    on = this.reelSources.size > 0;
    if (this.sentReeling === on) return;
    this.sentReeling = on;
    const seq = ++this.reelSequence;
    this.motion.setReeling(on, seq, performance.now());
    this.hold.classList.toggle('on', on);
    this.touchAction.classList.toggle('on', on);
    this.touchAction.setAttribute('aria-pressed', String(on));
    this.touchLabel.textContent = on ? '收线中' : '按住收线';
    this.hooks.send({ t: 'fishing', op: 'fight', reeling: on, id: this.session.id, seq });
  }

  private releaseReeling() {
    this.reelSources.clear(); this.setReeling(false);
  }

  get displaySession() { return this.motion.sample(performance.now()); }

  cancel() {
    if (!this.active) return;
    this.cancelledId = this.session?.id ?? null;
    this.session = null; this.pendingCastAt = 0; this.sentReeling = false; this.reelSources.clear(); this.motion.receive(null, performance.now());
    this.hold.classList.remove('on');
    this.touchAction.classList.remove('on');
    this.hooks.send({ t: 'fishing', op: 'cancel' });
    this.paintHud(Date.now());
  }

  gather(nodeId: string) {
    const node = FISHING_NODES.find(n => n.id === nodeId);
    if (!node) return;
    const s = this.hooks.self();
    if (!s) { this.hooks.login(); return; }
    const p = this.hooks.pos();
    if (p.b || Math.hypot(p.x - node.x, p.y - node.y) > 2.4) {
      this.go(node.x, node.y + .8, node.name); return;
    }
    if ((s.fishing?.nodes[node.id] ?? 0) > Date.now()) return;
    this.pending = { op: 'gather', item: node.item, at: Date.now() };
    this.hooks.send({ t: 'fishing', op: 'gather', node: node.id });
  }

  receive(message: FishingMessage) {
    const previous = this.session;
    if (message.session?.id === this.cancelledId) return;
    this.pendingCastAt = 0;
    this.session = message.session;
    this.motion.receive(message.session, performance.now());
    if (message.session && message.session.id !== previous?.id && message.session.phase === 'waiting') {
      this.hooks.sound('cast');
      const id = message.session.id;
      setTimeout(() => { if (this.session?.id === id) this.hooks.sound('water'); }, 180);
    }
    if (message.session?.phase === 'bite' && previous?.phase !== 'bite') this.hooks.sound('bite');
    if (message.session?.phase === 'fighting' && previous?.phase !== 'fighting') {
      this.sentReeling = false; this.reelSources.clear(); this.hooks.sound('hook');
    }
    if (!message.session) {
      this.sentReeling = false; this.reelSources.clear(); this.hold.classList.remove('on');
      if (message.reason === 'snap') { this.hooks.sound('snap'); this.showOutcome('鱼线断了', '张力过高了。下次鱼猛烈挣扎时松手泄力。'); }
      else if (message.reason === 'escape') { this.hooks.sound('escape'); this.showOutcome('鱼儿逃走了', '留意咬钩提示；溜鱼时抓住鱼势平稳的机会收线。'); }
    }
    if (message.result) {
      const r = message.result, d = FISHING_LOOT_BY_ID[r.item];
      this.lastCatch = r;
      this.hooks.sound(r.rare ? 'rare' : d?.kind === 'treasure' ? 'treasure' : 'catch');
      this.showOutcome(`${r.rare ? '稀有渔获！' : '钓到了！'}${d?.name ?? r.item} ×${r.n}`,
        `${r.size ? `${r.size.toFixed(1)} cm · ` : ''}已收入背包 · 渔屋收购 ${r.coins} 校园币`);
      flash(r.rare ? `稀有鱼：${d?.name}` : `钓到${d?.name ?? r.item}`, `${r.size ? `${r.size.toFixed(1)} cm · ` : ''}估价 ${r.coins} 校园币`);
      void this.sheet.refresh();
    }
    this.paintHud(Date.now());
  }

  /** Called by the scene even while the manual is open, so prices, cooldowns and inventory stay current. */
  update(nearWater: boolean, enabled: boolean, now: number) {
    this.nearWater = nearWater; this.enabled = enabled;
    const s = this.hooks.self(), p = this.hooks.pos();
    if (this.lastSelf !== s) this.onSelf(s);
    if (this.active && (!enabled || !s || p.b || this.session && Math.hypot(p.x - this.session.x, p.y - this.session.y) > .7)) this.cancel();
    if (this.pendingCastAt && now - this.pendingCastAt > 4000) this.pendingCastAt = 0;
    if (this.pending && now - this.pending.at > 4000) { this.pending = null; void this.sheet.refresh(); }
    this.paintMeters(this.displaySession);
    if (now >= this.renderAt) {
      this.renderAt = now + 100;
      this.paintHud(now);
      if (this.sheet.isOpen && (this.sheet.tab === TABS[0] || this.sheet.tab === TABS[1]) && now % 1000 < 110) void this.sheet.refresh();
    }
  }

  onSelf(next: SelfState | null = this.hooks.self()) {
    const prev = this.lastSelf;
    if (prev?.acct !== next?.acct) { this.cancel(); this.lastCatch = null; this.pending = null; this.outcomeUntil = 0; }
    if (prev && next && this.pending) {
      const p = this.pending;
      if (p.op === 'sell' && (next.fishing?.earned ?? 0) > (prev.fishing?.earned ?? 0) || p.item && count(next, p.item) > count(prev, p.item)) {
        this.hooks.sound(p.op); this.pending = null;
      }
    }
    this.lastSelf = next;
    void this.sheet.refresh();
  }

  private showOutcome(title: string, detail: string) {
    this.outcomeUntil = Date.now() + 10000;
    this.outcome.replaceChildren(...(this.lastCatch ? [itemImg(this.lastCatch.item, true, 3)] : []),
      h('div', null, h('b', null, title), h('div.dim', null, detail)));
    this.outcome.hidden = false;
    this.touchOutcome.replaceChildren(...(this.lastCatch ? [itemImg(this.lastCatch.item, true, 3)] : []),
      h('div', null, h('b', null, title), h('span', null, detail)));
    this.touchOutcome.hidden = false;
  }

  private paintHud(now: number) {
    const s = this.hooks.self(), session = this.displaySession;
    const touch = matchMedia('(max-width: 700px), (pointer: coarse)').matches || document.body.classList.contains('touch');
    this.hud.hidden = touch || !this.enabled || !this.nearWater;
    this.outcome.hidden = now >= this.outcomeUntil;
    this.hold.hidden = session?.phase !== 'fighting';
    this.meters.hidden = session?.phase !== 'fighting';
    this.main.hidden = session?.phase === 'fighting';
    this.cancelButton.hidden = !this.active;
    const key = `${session?.phase ?? ''}:${!!s}:${!!count(s, FISHING_ROD)}:${count(s, FISHING_BAIT)}:${!!this.pendingCastAt}:${touch}`;
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.main.disabled = !!this.pendingCastAt || session?.phase === 'waiting';
      if (session?.phase === 'bite') this.main.textContent = touch ? '咬钩了！立即提竿' : '咬钩了！立即提竿 E';
      else if (session?.phase === 'waiting' || this.pendingCastAt) this.main.textContent = '等待咬钩……';
      else this.main.textContent = !s ? '登录后甩竿' : !count(s, FISHING_ROD) ? '合成鱼竿' : !count(s, FISHING_BAIT) ? '制作鱼饵' : touch ? '甩出鱼竿' : '甩出鱼竿 E';
    }
    this.hud.classList.toggle('biting', session?.phase === 'bite');
    this.stage.textContent = session?.phase === 'fighting' ? '河岸垂钓 · 溜鱼' : session?.phase === 'bite' ? '河岸垂钓 · 提竿' : this.active ? '河岸垂钓 · 等候' : '河岸垂钓';
    this.hud.classList.toggle('fighting', session?.phase === 'fighting');
    if (session?.phase === 'fighting') {
      const danger = session.tension >= .76, pulling = session.fishPower >= .65;
      this.title.textContent = danger ? '张力危险！松手泄力' : pulling ? '鱼儿正在猛烈挣扎' : '鱼势平稳，可以收线';
      this.hint.textContent = `${touch ? '按住下方按钮收线，松手泄力' : '按住按钮 / 空格收线，松开泄力'} · 剩余 ${secs(session.fightEndsAt - now)} 秒`;
      this.progress.parentElement?.setAttribute('aria-valuenow', String(pct(session.progress)));
      this.tension.parentElement?.setAttribute('aria-valuenow', String(pct(session.tension)));
      this.progressText.textContent = `${pct(session.progress)}%`;
      this.tensionText.textContent = `${pct(session.tension)}%${danger ? ' · 危险' : ' · 安全'}`;
      this.tension.parentElement?.classList.toggle('danger', danger);
      this.hold.classList.toggle('on', this.sentReeling);
    } else if (session?.phase === 'bite') {
      this.title.textContent = '鱼漂下沉了！';
      this.hint.textContent = `还有 ${((Math.max(0, session.expiresAt - now)) / 1000).toFixed(1)} 秒提竿 · ${touch ? '点击下方按钮' : '点击按钮或按 E'}`;
    } else if (session?.phase === 'waiting') {
      this.title.textContent = '静候水下的动静';
      this.hint.textContent = '鱼饵已入水。听到咬钩提示后提竿；移动会收回鱼竿。';
    } else {
      this.title.textContent = '这里可以钓鱼';
      this.hint.textContent = count(s, FISHING_ROD) ? `竹制鱼竿 · 鱼饵 ${count(s, FISHING_BAIT)} 份 · 每次甩竿消耗 1 份` : '先用竹签、棉线和电线合成鱼竿；渔屋旁可免费采集材料。';
    }
    this.paintMeters(session);
    this.paintTouch(now, touch, s, session);
  }

  private paintMeters(session: FishingSession | null) {
    if (session?.phase !== 'fighting') return;
    const progress = Math.max(0, Math.min(1, session.progress)), tension = Math.max(0, Math.min(1, session.tension));
    for (const bar of [this.progress, this.touchProgress]) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    for (const bar of [this.tension, this.touchTension]) bar.style.transform = `scaleX(${tension.toFixed(4)})`;
    this.touchDial.style.setProperty('--fishing-progress', `${(progress * 100).toFixed(2)}%`);
  }

  private paintTouch(now: number, touch: boolean, s: SelfState | null, session: FishingSession | null) {
    const visible = touch && this.enabled && this.nearWater;
    this.touchRoot.hidden = !visible;
    document.body.classList.toggle('fishing-touch-visible', visible);
    document.body.classList.toggle('fishing-touch-session', visible && this.active);
    this.touchRoot.dataset.phase = session?.phase ?? (this.pendingCastAt ? 'waiting' : 'ready');
    this.touchRoot.classList.toggle('danger', !!session && session.tension >= .76);
    this.touchRoot.classList.toggle('reeling', this.sentReeling);
    this.touchAction.classList.toggle('on', this.sentReeling);
    this.touchOutcome.hidden = now >= this.outcomeUntil;
    this.touchStatus.hidden = !this.active;
    this.touchCancel.hidden = !this.active;
    this.touchMeters.hidden = session?.phase !== 'fighting';
    this.touchAction.disabled = !!this.pendingCastAt || session?.phase === 'waiting';
    if (session?.phase !== 'fighting') this.touchDial.style.setProperty('--fishing-progress', `${pct(session?.progress ?? 0)}%`);
    this.touchAction.removeAttribute('aria-pressed');
    if (session?.phase === 'fighting') {
      this.touchLabel.textContent = this.sentReeling ? '收线中' : '按住收线';
      this.touchCaption.textContent = this.sentReeling ? '看张力，及时松手' : '松手泄力 · 按住收线';
      this.touchAction.setAttribute('aria-label', '按住收线，松手泄力');
      this.touchAction.setAttribute('aria-pressed', String(this.sentReeling));
      this.touchTitle.textContent = this.title.textContent;
      this.touchTimer.textContent = `${secs(session.fightEndsAt - now)} 秒`;
      this.touchProgress.parentElement?.setAttribute('aria-valuenow', String(pct(session.progress)));
      this.touchTension.parentElement?.setAttribute('aria-valuenow', String(pct(session.tension)));
      this.touchProgressText.textContent = `${pct(session.progress)}%`;
      this.touchTensionText.textContent = `${pct(session.tension)}%${session.tension >= .76 ? ' 危险' : ''}`;
    } else if (session?.phase === 'bite') {
      this.touchLabel.textContent = '提竿！'; this.touchCaption.textContent = '鱼儿咬钩了，点这里';
      this.touchAction.setAttribute('aria-label', '鱼儿咬钩了，立即提竿');
      this.touchTitle.textContent = '鱼漂下沉！立即提竿';
      this.touchTimer.textContent = `${(Math.max(0, session.expiresAt - now) / 1000).toFixed(1)} 秒`;
    } else if (this.active) {
      this.touchLabel.textContent = '等候'; this.touchCaption.textContent = '留意鱼漂和咬钩声音';
      this.touchAction.setAttribute('aria-label', '等待鱼儿咬钩');
      this.touchTitle.textContent = '鱼饵入水，静候咬钩'; this.touchTimer.textContent = '';
    } else {
      const label = !s ? '登录钓鱼' : !count(s, FISHING_ROD) ? '合成鱼竿' : !count(s, FISHING_BAIT) ? '制作鱼饵' : '甩竿';
      this.touchLabel.textContent = label; this.touchAction.setAttribute('aria-label', label === '甩竿' ? '甩出鱼竿' : label);
      this.touchCaption.textContent = !s ? '登录后记录渔获' : !count(s, FISHING_ROD) ? '河岸钓鱼 · 先准备鱼竿' : !count(s, FISHING_BAIT) ? '准备鱼饵后开始钓鱼' : `鱼饵 ${count(s, FISHING_BAIT)} · 点击甩竿`;
    }
  }

  private render(tab: string, body: HTMLElement) {
    const s = this.hooks.self();
    const discovered = FISH_SPECIES.filter(f => (s?.fishing?.record[f.id]?.count ?? 0) > 0).length;
    this.sheet.setTag(`鱼类 ${discovered}/12 · 校园币 ${s?.coins ?? 0}`);
    if (tab === TABS[1]) return this.renderCraft(body, s);
    if (tab === TABS[2]) return this.renderFish(body, s);
    if (tab === TABS[3]) return this.renderShop(body, s);
    body.replaceChildren(
      h('div.fishing-intro', null,
        h('span.fishing-kicker', null, '河畔生活 · 一竿一世界'), h('h2', null, '把日子钓慢一点'),
        h('p', null, '从第一根竹竿，到稀有的星河龙鱼。这里的每一次咬钩，都可能藏着惊喜。'),
        h('div.fishing-summary', null, h('span', null, `累计甩竿 ${s?.fishing?.casts ?? 0}`), h('span', null, `成功钓获 ${s?.fishing?.caught ?? 0}`), h('span', null, `售卖收入 ${s?.fishing?.earned ?? 0} 币`))),
      h('ol.fishing-steps', null,
        h('li', null, h('b', null, '01 备竿'), h('span', null, '采集竹签 ×3、棉线 ×2、电线 ×1，合成永久鱼竿。')),
        h('li', null, h('b', null, '02 甩竿'), h('span', null, '1 份蚯蚓饵料做 8 份鱼饵。走到河岸，按钮自动出现。')),
        h('li', null, h('b', null, '03 溜鱼'), h('span', null, '咬钩后按 E 提竿。按住空格收线，鱼挣扎时松开泄力。')),
        h('li', null, h('b', null, '04 收获'), h('span', null, '收线进度满格即上鱼，张力满格会断线。到渔屋售卖渔获。'))),
      h('div.fishing-note', null, '收线时留意张力：抽线声会随张力变紧，泄力时能听到线轴放线，高张力会响起警示音。'),
      h('div.fishing-actions', null,
        btn('准备鱼竿与鱼饵', () => this.sheet.open(TABS[1]), { cls: 'fishing-primary' }),
        btn('去溪畔渔屋', () => this.go(FISHING_HUT.x, FISHING_HUT.y + 2, FISHING_HUT.name)),
        !s ? btn('登录记录渔获', () => this.hooks.login()) : null),
      this.nodesBox(s),
      h('div.fishing-note', null, '12 种鱼中有 3 种稀有鱼。也可能钓到旧靴、铁罐、古铜钱、珍珠、宝匣和合成材料；渔屋全部收购。'));
  }

  private nodesBox(s: SelfState | null): HTMLElement {
    const p = this.hooks.pos();
    return h('section.fishing-section', null, h('h3', null, '渔屋周边 · 免费采集'),
      h('p.dim', null, '每个采集点独立恢复，材料不花校园币。走近后采集，也能先导航过去。'),
      ...FISHING_NODES.map(node => {
        const near = !p.b && Math.hypot(p.x - node.x, p.y - node.y) <= 2.4;
        const remain = secs((s?.fishing?.nodes[node.id] ?? 0) - Date.now());
        return h('div.fishing-node', null, itemImg(node.item),
          h('div', null, h('b', null, node.name), h('span.dim', null, `${ITEM_BY_ID[node.item]?.name ?? node.item} ×${node.n} · 每 ${Math.round(node.cooldownMs / 1000)} 秒恢复`)),
          btn(near ? remain ? `${remain} 秒后恢复` : '采集' : '导航', () => this.gather(node.id), { disabled: near && (remain > 0 || !!this.pending) }));
      }));
  }

  private renderCraft(body: HTMLElement, s: SelfState | null) {
    body.replaceChildren(h('div.fishing-note', null, '鱼竿永久使用，不会因断线损坏。每次甩竿消耗 1 份鱼饵；空手也能从免费采集开始。'),
      ...[FISHING_ROD, FISHING_BAIT].map(id => {
        const recipe = RECIPE_BY_ID[id];
        const need = recipe?.need ?? (id === FISHING_ROD ? { bamboo: 3, string: 2, wire: 1 } : { bait_feed: 1 });
        const ready = Object.entries(need).every(([key, n]) => count(s, key) >= n);
        const owned = id === FISHING_ROD && count(s, id) > 0;
        const missing = Object.entries(need).filter(([key, n]) => count(s, key) < n).map(([key, n]) => `${ITEM_BY_ID[key]?.name ?? key}还差 ${n - count(s, key)}`).join('，');
        return h('section.fishing-craft', null, itemImg(id, true, 4),
          h('div', null, h('h3', null, id === FISHING_ROD ? '竹制鱼竿 · 永久工具' : '鱼饵 ×8'),
            h('p.dim', null, `背包已有 ${count(s, id)} ${id === FISHING_ROD ? '根' : '份'}`),
            h('div.fishing-ingredients', null, ...Object.entries(need).map(([key, n]) => h('span' + (count(s, key) >= n ? '.ok' : '.missing'), null,
              itemImg(key), `${ITEM_BY_ID[key]?.name ?? key} ${count(s, key)}/${n}`))),
            h('div.fishing-actions', null, btn(!s ? '登录后合成' : owned ? '已经拥有鱼竿' : id === FISHING_BAIT ? '制作 8 份鱼饵' : '合成鱼竿', () => {
              if (!s) { this.hooks.login(); return; }
              this.pending = { op: 'craft', item: id, at: Date.now() };
              this.hooks.send({ t: 'sem', op: 'craft', r: id }); void this.sheet.refresh();
            }, { disabled: !!s && (owned || !ready || !!this.pending), title: missing, cls: 'fishing-primary' })),
            s && !ready ? h('div.dim', null, missing) : null));
      }), this.nodesBox(s), h('div.fishing-actions', null, btn('打开校园合成手账', () => this.hooks.craft())));
  }

  private renderFish(body: HTMLElement, s: SelfState | null) {
    const totalWeight = FISHING_LOOT.reduce((sum, d) => sum + d.weight, 0);
    const fishCards = FISH_SPECIES.map(f => {
      const record = s?.fishing?.record[f.id], discovered = !!record?.count;
      return h('article.fishing-fish' + (f.rarity === 'rare' ? '.rare' : ''), null,
        h('div.fishing-fish-head', null, itemImg(f.id, discovered, 4), h('div', null, h('span.fishing-rarity', null, f.rarity === 'rare' ? '★ 稀有' : f.rarity === 'uncommon' ? '珍品' : '常见'), h('h3', null, f.name))),
        h('p', null, f.desc), h('p.dim', null, `${f.minSize}–${f.maxSize} cm · 收购 ${f.price} 币 · 上钩约 ${(f.weight / totalWeight * 100).toFixed(1)}%`),
        h('div.fishing-record', null, discovered ? `已钓获 ${record.count} 条 · 最大 ${record.best.toFixed(1)} cm` : '尚未钓获 · 发现后点亮图鉴'));
    });
    body.replaceChildren(h('div.fishing-note', null, '12 种河鱼 · 6 种常见、3 种珍品、3 种稀有。稀有鱼的挣扎更猛烈，也更需要耐心。图鉴和最大体长随账号保存。'),
      h('div.fishing-fish-grid', null, ...fishCards));
  }

  private sell(item?: string, n?: number, kind?: FishingLootKind) {
    if (!this.hooks.self()) { this.hooks.login(); return; }
    if (!this.nearHut() || this.pending) return;
    this.pending = { op: 'sell', at: Date.now() };
    this.hooks.send({ t: 'fishing', op: 'sell', ...(item ? { item, n } : kind ? { kind } : {}) });
    void this.sheet.refresh();
  }

  private renderShop(body: HTMLElement, s: SelfState | null) {
    const near = this.nearHut();
    const bag = FISHING_LOOT.filter(d => count(s, d.id) > 0);
    const selected = bag.filter(d => this.saleKind === 'all' || d.kind === this.saleKind);
    const nonMaterials = bag.filter(d => d.kind !== 'material');
    const sum = (items: typeof bag) => items.reduce((total, d) => total + count(s, d.id) * d.price, 0);
    const disabled = !s ? '登录后才能售卖' : !near ? '走到溪畔渔屋柜台再售卖' : this.pending ? '正在结算' : null;
    body.replaceChildren(
      h('div.fishing-intro', null, h('span.fishing-kicker', null, '溪畔渔屋 · 公平收购'), h('h2', null, '每一份收获都有价值'),
        h('p', null, near ? '你已到达渔屋柜台。鱼儿、宝藏、垃圾和材料都可以卖成校园币。' : '到地图上「鱼」标记的渔屋柜台售卖，收购价随时可查。'),
        h('div.fishing-actions', null, !near ? btn('导航到渔屋', () => this.go(FISHING_HUT.x, FISHING_HUT.y + 2, FISHING_HUT.name), { cls: 'fishing-primary' }) : null,
          !s ? btn('登录', () => this.hooks.login()) : null,
          btn(`售卖渔获 · ${sum(nonMaterials)} 币`, () => this.sell(), { disabled: disabled ?? (!nonMaterials.length ? '没有可售卖渔获' : null), cls: 'fishing-primary' })),
        h('p.dim', null, '批量售卖会保留合成材料。材料可在分类中单独售卖。')),
      h('div.fishing-filters', null, ...(['all', 'fish', 'treasure', 'junk', 'material'] as const).map(kind => btn(kind === 'all' ? '全部' : KIND[kind], () => {
        this.saleKind = kind; void this.sheet.refresh();
      }, { cls: this.saleKind === kind ? 'on' : '' }))),
      h('div.fishing-shop-summary', null, `${this.saleKind === 'all' ? '背包可售物品' : KIND[this.saleKind]} · ${selected.reduce((n, d) => n + count(s, d.id), 0)} 件 · 合计 ${sum(selected)} 币`,
        this.saleKind !== 'all' ? btn(`售卖本类 ${sum(selected)} 币`, () => this.sell(undefined, undefined, this.saleKind === 'all' ? undefined : this.saleKind), { disabled: disabled ?? (!selected.length ? '没有这一类渔获' : null) }) : null),
      ...selected.map(d => {
        const quantity = count(s, d.id);
        const input = h('input.fishing-quantity', { type: 'number', min: 1, max: quantity, value: 1, step: 1, 'aria-label': `${d.name}售卖数量` });
        const linePrice = h('span.fishing-line-price', null, `${d.price} 币`);
        input.addEventListener('change', () => { input.value = String(Math.max(1, Math.min(quantity, Math.floor(Number(input.value)) || 1))); linePrice.textContent = `${Number(input.value) * d.price} 币`; });
        return h('div.fishing-sale-row', null, itemImg(d.id, true, 3),
          h('div.fishing-sale-info', null, h('b', null, d.name), h('span.dim', null, `${KIND[d.kind]} · 持有 ${quantity} · 每件 ${d.price} 币`)),
          h('div.fishing-sale-actions', null, input, linePrice,
            btn('售卖', () => this.sell(d.id, Math.max(1, Math.min(quantity, Math.floor(Number(input.value)) || 1))), { disabled }),
            btn('全卖', () => this.sell(d.id, quantity), { disabled })));
      }),
      ...(!selected.length ? [h('div.fishing-empty', null, '背包里还没有这一类渔获。去河边甩一竿吧。')] : []),
      h('details.fishing-prices', null, h('summary', null, '查看全部收购价'),
        ...(['fish', 'treasure', 'junk', 'material'] as const).map(kind => h('div', null, h('h4', null, KIND[kind]),
          ...FISHING_LOOT.filter(d => d.kind === kind).map(d => h('div.fishing-price-row', null, itemImg(d.id), h('span', null, d.name), h('b', null, `${d.price} 币`)))))));
  }
}
