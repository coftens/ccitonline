import type {StoryLine} from './StoryDialogue';
/**
 * 七不思议 on the client: panel (K), objectives, story pages, the private run's look (darkness with a limited view,
 * tint, music, scares), decor and hidden rooms, the things that chase you. The server owns every fact; this only draws
 * the latest view (`apply`) and sends what the player tries. See apps/server/src/wonders.ts.
 */
import Phaser from 'phaser';
import type { Interiors, WAct, WChaser, WRunView, WSpot, WView } from '@cziu/shared';
import { WonderBlocker, storyLine, storyPageText, type CloseUpCue, type CloseUpDef } from '@cziu/shared';
import { frameIndex, type Dir } from '../art/character';
import { PX_PER_M } from '../art/ground';
import { STANDING, HORROR_W, HORROR_H, HORROR_FRAMES, buildChaserSheet, paintChaser, paintDecor, paintItem } from '../art/wonders';
import {storyGround} from '../art/wonderGround';
import { detailedMirror,portraitWatching } from '../art/wonderScenes';
import { visualDecor,wonderTheme,composeWonderRoom,stageWonderDecor,decorScale,type VisualDecor } from '../world/wonderSceneLayout';
import { MirrorMotion } from './mirrorMotion';
import './wonderScenes.css';
import { VEHICLES, vehicleSprite } from '../art/vehicles';
import { FirstPerson, type FpFrame } from './FirstPerson';
import { WonderMusic } from './wonderMusic';
import { HUNGER } from '@cziu/shared';
import { lockDigits, type LockKind, type LockSpec } from './closeup/lock';
import type { Light, RGB } from '../world/Lighting';
import { para, type Card } from './Card';
import { btn, flash, h, Sheet } from './Sheet';
import { ticketPreview } from './Ticket';

export interface WonderHost {
  /** `pin`: keep it up even if the player is moved meanwhile (the ending, which arrives as the run closes) */
  story:(lines:StoryLine[],cue?:CloseUpCue|CloseUpCue[]|null,pin?:boolean)=>void;
  /** hold a prop up (实物特写) */
  hold:(def:CloseUpDef)=>void;
  /** a story page or a prop is in front of the player */
  reading:()=>boolean;
  /** a combination lock / a name in chalk (实物特写); the server checks what is tried */
  lock:(spec:LockSpec,go:(code:string)=>void)=>void;
  chalk:(prompt:string,go:(text:string)=>void)=>void;
  scene: Phaser.Scene;
  card: Card;
  send: (m: { t: 'w'; op: string; id?: string; code?: string; spot?: number; acct?: number; host?: number; mode?: string }) => void;
  pos: () => { x: number; y: number };
  level: () => { b: string; f: number } | null;
  myAcct: () => number | null;
  interiors: () => Interiors | null;
  appearance: () => number;
  volume: (bus: 'music' | 'sfx' | 'amb') => number;
  login: () => void;
  openClues: () => void;
  openBag: () => void;
  /** the player's 饱腹 now (null: not known yet) */
  hunger: () => number | null;
  syncProgress: () => void;
}

export type WTarget =
  | { w: 'ticket'; text: string }
  | { w: 'act'; a: WAct; spot: number; text: string }
  | { w: 'pre'; id: string; prompt?: string; text: string }
  | { w: 'say'; lines: string[]; text: string; prop?: CloseUpCue }
  | { w: 'club'; text: string };

/** what each numbered lock is, so it looks like the thing in the room */
/** how long one whole run takes a player who reads everything (minutes; from the 2026-11-13 playthrough) */
const RUN_MINUTES = [60, 90] as const;
const LOCKS: Record<string, LockKind> = { p_door: 'drawer', n_date: 'door', n_cold: 'padlock', n_eyes: 'case' };
/** between the buildings the story walks through: [kind, x, y] metres */
const OUTDOOR: [string, number, number][] = [
  ['umbrella', 552, 462], ['crows', 545, 500], ['bike_down', 560, 482], ['poster', 548, 515], ['blood_trail', 556, 530], ['bag', 570, 520], ['papers', 590, 540],
  ['poster', 668, 455], ['crows', 690, 440], ['bike_down', 700, 395], ['wet_steps', 705, 372], ['umbrella', 700, 320], ['papers', 690, 280], ['chalk_body', 556, 470],
  ['bike_down', 455, 330], ['poster', 470, 395], ['crows', 480, 280], ['blood_pool', 462, 300], ['chair', 450, 240], ['papers', 440, 260], ['doll', 500, 455], ['glass', 640, 500],
];
/** what you hear and glimpse when nothing is happening */
const AMBIENT: ('steps' | 'slam' | 'whisper' | 'runner' | 'knock' | 'dark')[] = ['steps', 'slam', 'whisper', 'runner', 'knock', 'dark', 'steps', 'whisper'];

export class WonderUI {
  v: WView | null = null;
  chasers: WChaser[] = [];
  readonly panel: Sheet;
  readonly office: Sheet;
  private readonly deskSign: Phaser.GameObjects.Text;
  private readonly veil: HTMLCanvasElement;
  private shown: Phaser.GameObjects.GameObject[] = [];
  private shownKey = '';
  private decorVersion=-1;
  private decorLevel='';
  private groundTextures:string[]=[];
  private lastTintAt=0;
  private furnitureTint=new Map<Phaser.GameObjects.Image,[number,number,number,number]>();
  private readonly reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  private readonly effects = new Set<Phaser.GameObjects.GameObject>();
  private effectLevel = '';
  private pendingEffect: { kind: 'write' | 'door'; text?: string; at: WSpot; until: number } | null = null;
  private awaitingTicketUse = false;
  private readonly sprites = new Map<string, { img: Phaser.GameObjects.Image; tag: Phaser.GameObjects.Text; x: number; y: number; dir: Dir }>();
  private flashAt = 0;
  private readonly bigEl: HTMLElement;
  private readonly fpHelp: HTMLElement;
  private readonly mirrorMotion=new MirrorMotion();
  private mirrorStage='';
  private fpRoom='';
  private visual:VisualDecor[]=[];
  private mirrorPending:{id:number;node:string;at:WSpot;until:number}|null=null;
  private bigTimer = 0;
  private lampAt = 0;
  private lampOff = 0;
  lamps: { x: number; y: number }[] = [];
  private audio: { ctx: AudioContext; sfx: GainNode; amb: GainNode; beatAt: number } | null = null;
  readonly music = new WonderMusic();
  /** 「我害怕」 and the horror-music switch, on screen while a run is on */
  private readonly soundBox: HTMLElement;

  constructor(private readonly h: WonderHost) {
    this.panel = new Sheet('wonders', '七不思议 · 校园调查', ['任务总览', '线索与物品'], (_t, b) => this.render(b));
    this.office = new Sheet('ticket-office', '学生服务中心 · 活动门票', [], (_t, b) => this.renderOffice(b));
    this.deskSign = h.scene.add.text(0, 0, '活动门票 · E', { fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif", fontSize: '12px', color: '#ffe7ad', backgroundColor: '#654022', padding: { x: 5, y: 3 } }).setOrigin(.5, 1).setDepth(1e6).setVisible(false);
    this.veil = document.createElement('canvas');
    this.veil.id = 'w-veil';
    document.getElementById('game')!.append(this.veil);
    this.fp = new FirstPerson(document.getElementById('game')!);
    this.bigEl = h_('div', { id: 'w-big', hidden: true });
    document.body.append(this.bigEl);
    this.fpHelp = h_('div', { id:'w-fp-help',hidden:true }, '← → 转身 · ↑ ↓ 移动 · E 调查');
    document.body.append(this.fpHelp);
    const scared = h_('button', { id: 'w-scared', type: 'button' }), horror = h_('button', { id: 'w-horror', type: 'button' });
    this.soundBox = h_('div', { id: 'w-sound', hidden: true }, scared, horror);
    document.body.append(this.soundBox);
    const render = () => {
      scared.textContent = this.music.braveOn ? '■ 停止播放' : '我害怕';
      scared.classList.toggle('on', this.music.braveOn);
      horror.textContent = `恐怖音乐：${this.music.horror ? '开' : '关'}`;
      horror.classList.toggle('off', !this.music.horror);
    };
    this.music.onChange = render; render();
    scared.addEventListener('click', async (e) => {
      e.stopPropagation(); scared.blur();
      const r = await this.music.scared(!this.music.braveOn);
      if (r === 'missing') flash('还没有放「我害怕」的歌', '把有授权的音频放到 public/music/brave.mp3');
    });
    horror.addEventListener('click', (e) => { e.stopPropagation(); horror.blur(); this.music.setHorror(!this.music.horror); flash(this.music.horror ? '恐怖音乐已打开' : '恐怖音乐已关闭', this.music.horror ? '追逐、镜子和里世界会换成紧张的音乐' : '全程只放平静的探索音乐'); });
  }

  get run(): WRunView | null { return this.v?.run ?? null; }
  get active(): boolean { return !!this.run; }
  get unlocked(): boolean { return !!this.v?.access?.unlocked; }
  get investigating(): boolean { return this.unlocked && !this.run && this.v?.participation === 'investigating'; }
  expectTicketUse() { this.awaitingTicketUse = true; }

  open() {
    if (!this.unlocked) return;
    this.h.send({ t: 'w', op: 'sync' }); this.panel.open();
  }

  private desk(): WSpot | null {
    if (this.v?.ticketDesk) return this.v.ticketDesk;
    const item = this.h.interiors()?.floor('canteen1', 2)?.items.find(i => i.t === 'service_desk');
    return item ? { b: 'canteen1', f: 2, x: item.x, y: item.y, r: 3.5 } : null;
  }

  openOffice() {
    this.h.syncProgress();
    if (this.h.myAcct()) this.h.send({ t: 'w', op: 'sync' });
    this.office.open();
  }

  /**
   * Before setting out: how much 饱腹 the night takes. It drains with time (HUNGER.perSec), a whole run takes an hour or
   * more, and below HUNGER.weak you cannot run — and some chases can only be won running.
   */
  private foodTip(): HTMLElement {
    const now = this.h.hunger(), lo = Math.round(RUN_MINUTES[0] * 60 * HUNGER.perSec), hi = Math.round(RUN_MINUTES[1] * 60 * HUNGER.perSec);
    const need = hi + HUNGER.weak + 10, short = now !== null && now < need;
    const e = para(`备好吃的：一次通关约 ${RUN_MINUTES[0]}–${RUN_MINUTES[1]} 分钟，饱腹会掉 ${lo}–${hi}（每 ${Math.round(1 / HUNGER.perSec)} 秒 −1）；饱腹低于 ${HUNGER.weak} 就跑不动，而有几段追逐只能跑着躲开。` +
      `出发前吃到 ${need} 以上，或在背包里带两份正餐（如鸡腿饭，饱腹 +55）路上吃。` + (now === null ? '' : `现在饱腹 ${Math.round(now)}${short ? '，不太够' : '，够了'}。`), short ? 'w-warn' : 'dim');
    return e;
  }

  private renderOffice(b: HTMLElement) {
    const a = this.v?.access;
    if (!a) {
      b.replaceChildren(ticketPreview(), para('请登录后查看你的领票条件。', 'dim'), btn('登录 / 注册', () => this.h.login())); return;
    }
    const requirements = [
      ['集齐护照', a.stamps, a.stampTotal], ['完成成就', a.achievements, a.achievementNeed],
      ['累计每日委托', a.errands, a.errandNeed], ['支付校园币', a.coins, a.price],
    ] as const;
    const ready = requirements.every(([, count, need]) => count >= need);
    b.replaceChildren(ticketPreview(),
      para('领取后门票放入背包。点击使用才会永久开放七不思议，并接取校园调查。', 'dim'),
      h_('div.ticket-requirements', null, ...requirements.map(([name, count, need]) => h_('div', null, h_('span', null, name), h_('b' + (count >= need ? '.ok' : ''), null, `${count} / ${need}${count >= need ? ' ✓' : ''}`)))),
      para('每日委托按累计完成数计算；每天 3 个，跨天保留。护照与成就是资格条件，不会被消耗。', 'dim'),
      a.unlocked ? para('已永久开放，无需重复领取或付费。', 'ok') : a.ticketOwned ? btn('门票已在背包 · 去使用', () => this.h.openBag(), { cls: 'w-primary' }) :
        btn(`支付 ${a.price} 校园币 · 领取门票`, () => { this.h.syncProgress(); this.h.send({ t: 'w', op: 'ticket' }); }, { disabled: !ready || !this.near(this.desk()), cls: 'w-primary' }),
      btn('刷新条件', () => { this.h.syncProgress(); this.h.send({ t: 'w', op: 'sync' }); }));
  }

  reset() {
    this.v = null;
    this.awaitingTicketUse = false;
    this.clearRun();
    void this.panel.refresh();
  }

  private clearRun() {
    this.chasers = [];
    this.stopAudio(); this.clearDecor(); this.clearEffects(); this.pendingEffect = null; this.holdFx = false; this.heldFx = [];
    for (const s of this.sprites.values()) { s.img.destroy(); s.tag.destroy(); }
    this.sprites.clear(); this.fp.set(false); this.fpHelp.hidden = true; this.bigEl.hidden = true;
    clearTimeout(this.bigTimer);
    this.ghostAt = null; this.blackout = 0; this.lampOff = 0; this.lampAt = 0; this.nearLamp = null;
    this.effectLevel = ''; this.shownKey = '';this.decorVersion=-1;this.decorLevel='';
    this.mirrorMotion.reset();this.mirrorPending=null;this.mirrorStage='';this.fpRoom='';this.visual=[];
    document.body.classList.remove('w-scene-active','w-fp-active');
    this.veil.style.display = 'none';
  }
  /** downed: can't move */
  get down(): boolean { return !!this.run?.members.find((m) => m.acct === this.h.myAcct())?.down; }
  get speed(): number { return this.run?.mood.speed ?? 1; }

  /** Local visual/audio diagnostics used by the existing browser test hook. */
  inspect() {
    return { firstPerson: this.fp.on, decor: this.shown.length, effects: this.effects.size, lamp: this.nearLamp, mirrorStage:this.mirrorStage, mirrorPending:!!this.mirrorPending,groundTextures:this.groundTextures.length,tintedFurniture:this.furnitureTint.size,
      visual:this.visual.map(d=>({id:d.id,kind:d.kind,x:d.at.x,y:d.at.y,face:d.face})),
      flickering: performance.now() < this.lampOff, blackout: performance.now() < this.blackout,
      sound: this.audio ? { state: this.audio.ctx.state, music: this.music.inspect(), effects: this.audio.sfx.gain.value, ambience: this.audio.amb.gain.value } : null };
  }

  canEnter(b: string): boolean { return !this.run || this.h.level()?.b === b || this.run.open.includes(b); }
  canExit(): boolean { return !this.run || this.run.exit; }

  blocker(base: { circleBlocked(x: number, y: number, r: number): boolean }, b: string, f: number) {
    const r = this.run, ib = this.h.interiors()?.get(b);
    if (!r || !ib) return base;
    const seals = new Set(r.seals.filter((s) => s.startsWith(`${b}:${f}:`)).map((s) => Number(s.split(':')[2])));
    return seals.size ? new WonderBlocker(base, ib, seals) : base;
  }

  // ---------------------------------------------------------------------------- messages

  ghostAt: [number, number] | null = null;
  readonly fp: FirstPerson;

  message(m: { v?: WView; reveal?: string[]; title?: string; sting?: string; say?: string; big?: string; anim?: { kind: 'write' | 'door'; text?: string; at: WSpot }; ghost?: [number, number]; prop?: CloseUpCue; end?: boolean }) {
    if (m.ghost) this.ghostAt = m.ghost;
    // a prop is being read: the door slamming, the big words and the sting wait until it is put down
    if (m.reveal && m.prop) this.holdFx = true;
    const later = this.holdFx && !m.reveal && !!(m.big || m.anim || m.sting);
    if (later) this.heldFx.push(() => { if (m.big) this.showBig(m.big); if (m.anim) this.animate(m.anim); if (m.sting) this.sting(m.sting); });
    if (!later && m.big) this.showBig(m.big);
    if (!later && m.anim) this.animate(m.anim);
    if (m.v) this.apply(m.v);
    if (!later && m.sting) this.sting(m.sting);
    if (m.say) flash(m.say);
    if (m.reveal) this.h.story(m.reveal.map(page=>storyLine(m.title??'七不思议',page)), m.prop, !!m.end);
  }
  private holdFx = false;
  private heldFx: (() => void)[] = [];

  move(list: WChaser[]) { this.chasers = list; }

  private apply(v: WView) {
    const was = this.active;
    const unlocked = this.unlocked;
    this.v = v;
    if (!!v.run !== was) {
      if (v.run) this.panel.close();
      flash(v.run ? '第八节课开始了' : '你回到了正常的校园');
      if (!v.run) this.clearRun();
    }
    if (this.awaitingTicketUse && !unlocked && this.unlocked && v.participation === 'investigating') { this.awaitingTicketUse = false; this.panel.open(); }
    void this.office.refresh();
    if (this.panel.el && !this.panel.el.hidden) void this.panel.refresh();
  }

  // ---------------------------------------------------------------------------- what E does

  private near(s: WSpot | null | undefined, extra = 0): boolean {
    const l = this.h.level(), p = this.h.pos();
    return !!s && l?.b === s.b && l.f === s.f && Math.hypot(p.x - s.x, p.y - s.y) <= s.r + extra;
  }

  target(): WTarget | null {
    const v = this.v;
    if (!v?.run && this.near(this.desk())) return { w: 'ticket', text: '活动门票 · 学生服务中心' };
    if (!v) return null;
    if (!v.run) {
      if (!this.investigating) return null;
      for (const s of v.pre?.steps ?? []) if (this.near(s.at)) return { w: 'pre', id: s.id, prompt: s.prompt, text: s.verb };
      if (v.pre?.done && this.near({ ...v.club, r: 3 })) return { w: 'club', text: '七不思议：发起 / 加入' };
      return null;
    }
    if (this.down) return null;
    for (const a of v.run.act) {
      if (a.at && this.near(a.at)) return { w: 'act', a, spot: 0, text: a.verb };
      if (a.kind === 'seq') {
        const p = this.h.pos();
        let closest = -1, distance = Infinity;
        for (let i = 0; i < a.spots.length; i++) {
          const s = a.spots[i];
          const d = Math.hypot(p.x - s.x, p.y - s.y);
          if (this.near(s) && d < distance) { closest = i; distance = d; }
        }
        if (closest >= 0) return { w: 'act', a, spot: closest, text: '抽出这个书架上的书' };
      }
    }
    for (const d of v.run.decor) if (d.say && this.near({ ...(this.visual.find(p=>p.id===d.id)?.at??d.at), r: 1.8 })) return { w: 'say', lines: d.say, text: '看看', prop: d.prop };
    return null;
  }

  interact(t: WTarget) {
    switch (t.w) {
      case 'ticket': return this.openOffice();
      case 'pre':
        if (t.prompt) return this.askCode(t.id, t.prompt, (code) => this.h.send({ t: 'w', op: 'pre', id: t.id, code }));
        return this.h.send({ t: 'w', op: 'pre', id: t.id });
      case 'say': return this.h.story(t.lines.map(page=>storyLine('你看到',page)), t.prop);
      case 'club': return this.panel.open();
      case 'act':
        if(t.a.id==='n_ch7'&&this.fp.on&&t.a.at){
          if(this.mirrorPending)return;
          this.mirrorMotion.reveal(performance.now());
          this.mirrorPending={id:this.run!.id,node:t.a.id,at:t.a.at,until:performance.now()+1800};
          return;
        }
        if (t.a.kind === 'code') return this.askCode(t.a.id, t.a.prompt ?? '答案', (code) => this.h.send({ t: 'w', op: 'act', id: t.a.id, code }));
        return this.h.send({ t: 'w', op: 'act', id: t.a.id, spot: t.spot });
    }
  }

  /** Numbers go into the lock itself (its wheels stay where they were left); names are written on the board. */
  private askCode(id: string, prompt: string, go: (c: string) => void) {
    const digits = lockDigits(prompt);
    if (digits) this.h.lock({ kind: LOCKS[id] ?? 'padlock', digits, prompt, last: this.tries.get(id) }, (code) => { this.tries.set(id, code); go(code); });
    else this.h.chalk(prompt, go);
  }
  private readonly tries = new Map<string, string>();

  // ---------------------------------------------------------------------------- panel and HUD

  private render(b: HTMLElement) {
    const v = this.v;
    if (!v?.access?.unlocked) { this.panel.close(); return; }
    const run = v?.run;
    const status = run ? '剧情进行中' : ({ available: '入口已开放', accepted: '入口已开放', investigating: '调查进行中', paused: '已暂停' })[v.participation];
    const hero = h_('div.w-intro', null,
      h_('div.w-eyebrow', null, '校园委托 · 探索与解谜'),
      h_('div.w-intro-head', null, h_('h2', null, '寻找校园里的小秘密'), h_('span.w-status', null, status)),
      para('从一则招新启事出发，收集线索、解开谜题，写下属于你的校园调查记录。', 'dim'));
    const kids: Node[] = [hero];
    if (this.panel.tab === '线索与物品') {
      kids.push(h_('div.w-section', null, h_('h3', null, '校园线索手账'), para('查看七条校园线索、调查地点与收集记录。', 'dim'), btn('打开线索手账', () => this.h.openClues())));
      if (run) {
        if (run.notes?.length) kids.push(h_('div.w-section', null, h_('h3', null, '我保管的纸页'), ...run.notes.map((line) => para(storyPageText(line)))));
        kids.push(h_('div.w-section', null, h_('h3', null, '队伍物品'), ...(run.items.length ? run.items.map((i) => {
          const cv = paintItem(i.id); cv.className = 'w-icon';
          return h_('div.w-item', null, cv, h_('div', null, h_('b', null, i.name), para(i.desc, 'dim'), i.prop ? btn(i.prop.kind === 'book' ? '翻开' : '拿起来看看', () => { this.panel.close(); this.h.hold(i.prop!); }) : null));
        }) : [para('新的发现会记录在这里。', 'dim')])));
      }
      if (v.ends.length) kids.push(para(`已完成的故事：${v.ends.map((e) => e === 'true' ? '「到」' : '「补位」').join('、')}`, 'dim'));
    } else if (run) {
      kids.push(h_('div.w-section', null, h_('h3', null, `第八节课 · 第 ${run.ch} 章`),
        h_('div.w-team', null, ...run.members.map((m) => h_('span.w-member', null, `${m.name} · ${!m.online ? '离线' : m.down ? '等待恢复' : '探索中'}`)))));
      for (const [i, a] of run.act.entries()) kids.push(h_('div.w-act', null, h_('span.w-number', null, String(i + 1).padStart(2, '0')),
        h_('div', null, h_('b', null, a.title), ...a.hints.map((x, j) => para(`提示 ${j + 1}：${x}`, 'dim')),
          h_('div.acts', null, a.kind === 'craft' ? btn('合成', () => this.h.send({ t: 'w', op: 'act', id: a.id })) : null,
            a.hintLeft > 0 ? btn(`查看提示 · ${a.hintLeft}`, () => this.h.send({ t: 'w', op: 'hint', id: a.id })) : null))));
      if (this.down) kids.push(h_('div.w-section', null, para('下一个任务点会恢复行动。可以先跟随队友视角：'),
        ...run.members.filter((m) => !m.down && m.online && m.acct !== this.h.myAcct()).map((m) => btn(m.name, () => this.h.send({ t: 'w', op: 'watch', acct: m.acct })))));
      kids.push(h_('div.w-section', null, para('退出后恢复普通校园通行，队长存档会保留。', 'dim'),
        btn('暂停剧情 · 返回校园', () => { this.h.send({ t: 'w', op: 'leave' }); this.panel.close(); })));
    } else {
      const pre = v.pre!;
      const phase = this.investigating ? pre.done ? 3 : 2 : 1;
      kids.push(h_('ol.w-steps', null, ...['门票已使用', '校园调查', '入社考核', '组队剧情'].map((t, i) => h_('li' + (i <= phase ? '.on' : ''), null, h_('span', null, String(i + 1).padStart(2, '0')), t))));
      if (!this.investigating) {
        kids.push(h_('div.w-section', null, h_('h3', null, '入口已永久开放'),
          para('门票已经使用。进度保留，继续游玩无需再次付费。'),
          para('校园调查阶段可以自由进出建筑。只有主动开始「第八节课」剧情后，才会启用任务区域限制。', 'dim'),
          h_('div.acts', null, btn('继续调查', () => this.h.send({ t: 'w', op: 'begin' }), { cls: 'w-primary' })),
          pre.count ? para(`已保留入社考核进度 ${pre.count} / ${pre.total}`, 'dim') : null));
      } else {
        kids.push(h_('div.w-section', null, h_('div.w-section-head', null, h_('h3', null, pre.done ? '入社考核已完成' : '当前调查 · 入社考核'), h_('span.w-status', null, `${pre.count} / ${pre.total}`)),
          h_('progress.w-progress', { max: pre.total, value: pre.count, 'aria-label': '入社考核进度' }),
          ...pre.steps.map((s, i) => h_('div.w-act', null, h_('span.w-number', null, String(i + 1).padStart(2, '0')), h_('div', null, h_('b', null, s.title)))),
          !pre.done ? btn('查看校园线索', () => this.h.openClues()) : para('前往文博楼 502，独自出发或邀请朋友一起参加。', 'dim')));
        if (pre.done) {
          const team = h_('div.w-section', null, h_('h3', null, '第八节课 · 出发准备'),
            para('1–4 人 · 可保存进度 · 本校认证学生参加', 'dim'),
            para('这是包含追逐、突发音效和闪光的独立剧情。开始后使用专属路线，大地图和传送暂时停用（右上角小地图照常可用）；可随时暂停返回校园。', 'dim'),
            this.foodTip());
          if (!v.student) team.append(para('完成学生认证后可开启剧情。'), btn('查看账号认证', () => this.h.login()));
          else if (v.lobby) {
            const ready = v.lobby.members.every((m) => m.ready);
            const me = v.lobby.members.find((m) => m.acct === this.h.myAcct());
            team.append(h_('div.w-team', null, ...v.lobby.members.map((m) => h_('span.w-member', null, `${m.name} · ${m.acct === v.lobby!.host ? '队长' : m.ready ? '已准备' : '待准备'}`))));
            const actions = h_('div.acts');
            if (v.lobby.isHost) {
              actions.append(btn('开始新剧情', () => this.h.send({ t: 'w', op: 'start', mode: 'new' }), { cls: 'w-primary', disabled: !ready }));
              if (v.save !== null) actions.append(btn(`继续存档 · 第 ${v.save} 章`, () => this.h.send({ t: 'w', op: 'start', mode: 'continue' }), { disabled: !ready }));
              if (!ready) team.append(para('等待每位队员点击准备开始。', 'dim'));
            } else actions.append(btn(me?.ready ? '取消准备' : '准备开始', () => this.h.send({ t: 'w', op: 'ready', mode: me?.ready ? 'off' : 'on' }), { cls: 'w-primary' }));
            actions.append(btn('退出队伍', () => this.h.send({ t: 'w', op: 'unlobby' }))); team.append(actions);
          } else team.append(h_('div.acts', null, btn('创建队伍 · 文博楼 502', () => this.h.send({ t: 'w', op: 'lobby' }), { cls: 'w-primary' }),
            ...v.canJoin.map((j) => btn(`加入 ${j.name}`, () => this.h.send({ t: 'w', op: 'join', host: j.host }))), btn('刷新队伍', () => this.h.send({ t: 'w', op: 'sync' }))));
          kids.push(team);
        }
        kids.push(h_('div.w-footer', null, para('调查记录自动保存', 'dim'), btn('暂停调查', () => this.h.send({ t: 'w', op: 'pause' }))));
      }
    }
    b.replaceChildren(...kids);
  }

  // ---------------------------------------------------------------------------- each frame

  update(cam: Phaser.Cameras.Scene2D.Camera, now: number, dt: number, me: { x: number; y: number }) {
    if (this.holdFx && !this.h.reading()) { this.holdFx = false; for (const f of this.heldFx.splice(0)) f(); }
    const r = this.run;
    const desk = this.desk(), level = this.h.level();
    this.deskSign.setVisible(!r && !!desk && level?.b === desk.b && level.f === desk.f);
    if (desk) this.deskSign.setPosition(desk.x * PX_PER_M, desk.y * PX_PER_M - 22).setScale(1 / cam.zoom);
    this.veil.style.display = r ? 'block' : 'none';
    document.body.classList.toggle('w-scene-active',!!r);
    this.soundBox.hidden = !r;
    if (!r) { this.fp.set(false); this.fpHelp.hidden = true; return; }
    const l = this.h.level();
    const effectLevel = `${l?.b}:${l?.f}`;
    if (effectLevel !== this.effectLevel) { this.clearEffects(); this.effectLevel = effectLevel; }
    const pending = this.pendingEffect;
    if (pending) {
      if (Date.now() > pending.until) this.pendingEffect = null;
      else if (l?.b === pending.at.b && l.f === pending.at.f) { this.pendingEffect = null; this.animate(pending); }
    }
    const decorLevel=`${l?.b}:${l?.f}`;
    if(this.decorVersion!==r.ver||this.decorLevel!==decorLevel){
      this.decorVersion=r.ver;this.decorLevel=decorLevel;
      const key=JSON.stringify([decorLevel,r.decor.filter(d=>d.at.b===l?.b&&d.at.f===l?.f),r.seals,r.act.filter(a=>a.kind==='plates'),!!r.mood.other]);
      if(key!==this.shownKey){this.shownKey=key;this.drawDecor(r,l);}
    }
    // chasers
    const live = new Set<string>();
    let closest = Infinity;
    for (const c of this.chasers) {
      live.add(c.id);
      const isCar = c.look === 'car' || c.look === 'bus';
      const here = isCar ? !l : l?.b === c.b && l.f === c.f;
      let s = this.sprites.get(c.id);
      if (!s) {
        const tex = `w_${c.look}`;
        if (isCar) { if (!this.h.scene.textures.exists(tex)) this.h.scene.textures.addCanvas(tex, this.blackCar(c.look)); }
        else if (!this.h.scene.textures.exists(tex)) {
          const t = this.h.scene.textures.addCanvas(tex, buildChaserSheet(c.look))!;
          for (let i = 0; i < HORROR_FRAMES; i++) t.add(i, 0, i * HORROR_W, 0, HORROR_W, HORROR_H);
        }
        const img = this.h.scene.add.image(0, 0, tex, isCar ? undefined : 0).setOrigin(0.5, 1).setName('in');
        if (isCar) img.setTint(0x50505a);
        const tag = this.h.scene.add.text(0, 0, c.name, { fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif", fontSize: '12px', color: '#ff6a5a', stroke: '#200', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(1e6 - 20);
        s = { img, tag, x: c.x, y: c.y, dir: 'down' };
        this.sprites.set(c.id, s);
      }
      const k = Math.min(1, dt * 8);
      const dx = c.x - s.x, dy = c.y - s.y;
      if (Math.hypot(dx, dy) > 0.02) s.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      s.x += dx * k; s.y += dy * k;
      const px = s.x * PX_PER_M, py = s.y * PX_PER_M;
      s.img.setVisible(here).setPosition(Math.round(px), Math.round(py)).setDepth(py);
      if (isCar) { if (c.moving) s.img.y += Math.sin(now / 30) * 1.2; } else s.img.setFrame(frameIndex(s.dir, c.moving ? Math.floor(now / 150) + 1 : 0));
      s.tag.setVisible(here && !isCar).setPosition(Math.round(px), Math.round(py) - 30);
      if (here && (!isCar || c.moving)) closest = Math.min(closest, Math.hypot(me.x - s.x, me.y - s.y));
    }
    for (const [id, s] of this.sprites) if (!live.has(id)) { s.img.destroy(); s.tag.destroy(); this.sprites.delete(id); }
    // first-person rooms
    const room = l ? this.h.interiors()?.get(l.b)?.at(l.f).regionIdAt(me.x, me.y) : -1;
    const fpNow = !!l && r.fp.includes(`${l.b}:${l.f}:${room}`) && !this.down;
    this.fpHelp.hidden = !fpNow;
    const fpRoom=fpNow?`${l!.b}:${l!.f}:${room}`:'';
    if(fpRoom!==this.fpRoom){
      this.fpRoom=fpRoom;this.mirrorMotion.reset();this.mirrorPending=null;this.mirrorStage='';
      const focus=this.visual.find(d=>['mirror','frost_unit','missing_board'].includes(d.kind)&&d.at.b===l?.b&&d.at.f===l?.f);
      const yaw=focus?Math.atan2(focus.at.y-me.y,focus.at.x-me.x):this.yawHint();
      this.fp.set(fpNow,yaw);if(fpNow)this.fp.yaw=yaw;
    }
    document.body.classList.toggle('w-fp-active',fpNow);
    const touch=document.body.classList.contains('touch')||matchMedia('(pointer:coarse)').matches;
    this.fpHelp.textContent=touch?'拖动画面转身 · 轮盘前后移动 · 点提示调查':'← → 转身 · ↑ ↓ 前后移动 · E 调查 · K 任务';
    if (fpNow) {
      const fl = this.h.interiors()!.floor(l!.b, l!.f)!;
      const here = this.visual.filter((d) => d.at.b === l!.b && d.at.f === l!.f);
      // 镜子：里面的「你」比你慢半拍，然后不再跟着你动
      let mirror: FpFrame['mirror'] = null;
      const glass = here.find((d) => d.kind === 'mirror');
      if (glass) {
        const state = this.mirrorMotion.sample({ at: now, x: me.x, y: me.y, yaw: this.fp.yaw, frame: Number((this.h.scene as unknown as { player: { frame: { name: number } } }).player.frame.name) % 4 }, this.fp.sees(me, glass.at, fl));
        if (state.stage !== this.mirrorStage) { if (state.stage === 'frozen') this.sfx('buzz'); else if (state.stage === 'wrong') this.sfx('creak'); this.mirrorStage = state.stage; }
        mirror = { state, pose: state.pose ?? { x: me.x, y: me.y, yaw: this.fp.yaw } };
      }
      this.fp.draw({ fl, me, now, theme: wonderTheme(fl, r.decor, !!r.mood.other), other: !!r.mood.other, decor: here, mirror,
        chasers: this.chasers.filter((c) => c.b === l!.b && c.f === l!.f).map((c) => ({ x: c.x, y: c.y, key: `${c.id}:${c.look}`, image: () => paintChaser(c.look, 0, 0) })),
        paint: (kind, text) => this.fpImage(`decor:${kind}:${text ?? ''}`, () => paintDecor(kind, text)) });
    }
    if(this.mirrorPending){
      const p=this.mirrorPending;
      if(!fpNow||this.down||r.id!==p.id||!this.near(p.at)||!r.act.some(a=>a.id===p.node))this.mirrorPending=null;
      else if(now>=p.until){this.mirrorPending=null;this.h.send({t:'w',op:'act',id:p.node,spot:0});}
    }
    if(now-this.lastTintAt>500){this.lastTintAt=now;this.tintFurniture();}
    this.updatePortraits(me);
    this.flickerLamps(now, me, l);
    this.ambient(now, me, r);
    this.drawVeil(cam, r, me, now, closest);
    this.tickAudio(r, closest, now);
  }

  private readonly fpImages = new Map<string, HTMLCanvasElement>();
  private fpImage(key: string, draw: () => HTMLCanvasElement): HTMLCanvasElement {
    let image = this.fpImages.get(key);
    if (!image) { image = draw(); this.fpImages.set(key, image); }
    return image;
  }
  yawHint: () => number = () => 0;

  /** a black sedan or a bus, parked with its nose along the road */
  private blackCar(look: string): HTMLCanvasElement { return vehicleSprite(VEHICLES.findIndex((v) => v.kind === (look === 'bus' ? 'bus' : 'lux')), 's'); }

  /** 路灯: near one, it flickers now and then, with a buzz */
  private flickerLamps(now: number, me: { x: number; y: number }, l: unknown) {
    if (l) { this.lampOff = 0; return; }
    const lamp = this.lamps.find((q) => Math.hypot(q.x - me.x, q.y - me.y) < 9);
    this.nearLamp = lamp ?? null;
    if (lamp && now > this.lampAt) {
      this.lampAt = now + 1800 + Math.random() * 4200;
      this.lampOff = now + 500;
      this.buzz();
    }
  }
  private nearLamp: { x: number; y: number } | null = null;

  private showBig(text: string) {
    this.bigEl.textContent = text;
    this.bigEl.hidden = false;
    clearTimeout(this.bigTimer);
    this.bigTimer = window.setTimeout(() => (this.bigEl.hidden = true), 3200);
  }

  /** 老师写字 / 门打开 */
  private animate(a: { kind: 'write' | 'door'; text?: string; at: WSpot }) {
    const l = this.h.level(), sc = this.h.scene;
    if (l?.b !== a.at.b || l.f !== a.at.f) { this.pendingEffect = { ...a, until: Date.now() + 1500 }; if (a.kind === 'door') this.sfx('creak'); return; }
    const key = `${l.b}:${l.f}`;
    if (this.effectLevel !== key) { this.clearEffects(); this.effectLevel = key; }
    const px = a.at.x * PX_PER_M, py = a.at.y * PX_PER_M;
    if (a.kind === 'door') {
      this.sfx('creak');
      const d = sc.add.rectangle(px, py - 20, 40, 44, 0x3a2818).setDepth(py).setName('in');
      this.effects.add(d);
      sc.tweens.add({ targets: d, scaleX: 0.08, x: px + 18, duration: 1400, ease: 'Sine.easeIn', onComplete: () => { this.effects.delete(d); d.destroy(); } });
      return;
    }
    // chalk on a board: the words come one stroke at a time in a hand, dust falling off each one (never a pop-up: this
    // can happen mid-chase)
    const fam = "'Ma Shan Zheng','KaiTi','STKaiti',serif", text = a.text ?? '', chars = [...text];
    void document.fonts?.load(`16px "Ma Shan Zheng"`, text).catch(() => undefined);
    const probe = sc.add.text(0, 0, text, { fontFamily: fam, fontSize: '16px' }).setVisible(false), bw = probe.width + 20, bh = probe.height + 10;
    probe.destroy();
    const top = py - 46 - bh, board = sc.add.graphics().setDepth(1e6 - 31).setName('in');
    board.fillStyle(0x5a3a22, 1).fillRect(px - bw / 2 - 3, top - 3, bw + 6, bh + 6).fillStyle(0x203a2c, 1).fillRect(px - bw / 2, top, bw, bh);
    board.fillStyle(0xffffff, .05).fillRect(px - bw / 2 + 4, top + 3, bw * .6, 2);
    const t = sc.add.text(px - bw / 2 + 10, py - 46 - 4, '', { fontFamily: fam, fontSize: '16px', color: '#f2efe6' }).setOrigin(0, 1).setDepth(1e6 - 30).setResolution(3).setAlpha(.92);
    this.effects.add(board); this.effects.add(t);
    chars.forEach((c, i) => sc.time.delayedCall(i * 520, () => {
      if (!t.active) return;
      t.setText(t.text + c); this.sfx('chalk');
      for (let k = 0; k < 5; k++) {
        const d = sc.add.rectangle(t.x + t.width - 2 + Math.random() * 3, t.y - 4 - Math.random() * 6, 1, 1, 0xf2efe6, .8).setDepth(1e6 - 29).setName('in');
        sc.tweens.add({ targets: d, y: d.y + 6 + Math.random() * 8, x: d.x + (Math.random() - .5) * 3, alpha: 0, duration: 500 + Math.random() * 500, onComplete: () => d.destroy() });
      }
    }));
    sc.time.delayedCall(chars.length * 520 + 8000, () => { for (const o of [t, board]) { this.effects.delete(o); o.destroy(); } });
  }

  private sfx(kind: 'creak' | 'chalk' | 'engine' | 'horn' | 'buzz') {
    const a = this.ensureAudio();
    if (!a) return;
    const ctx = a.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const [f0, f1, dur, vol, ty]: [number, number, number, number, OscillatorType] =
      kind === 'creak' ? [120, 310, 1.3, 0.09, 'sawtooth'] : kind === 'chalk' ? [2300, 3100, 0.14, 0.035, 'square'] : kind === 'engine' ? [38, 92, 2.4, 0.3, 'sawtooth'] : kind === 'horn' ? [330, 330, 1.1, 0.22, 'square'] : [118, 122, 0.45, 0.05, 'sawtooth'];
    o.type = ty; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.sfx); o.start(t); o.stop(t + dur);
  }

  private buzz() { this.sfx('buzz'); }

  private ambientAt = 0;
  private blackout = 0;

  /** every half a minute or so: something at the edge of hearing or of the torch. Never the same twice in a row. */
  private ambient(now: number, me: { x: number; y: number }, r: WRunView) {
    if (!this.ambientAt) { this.ambientAt = now + 15000; return; }
    if (now < this.ambientAt) return;
    this.ambientAt = now + 20000 + Math.random() * 35000;
    const k = AMBIENT[Math.floor(Math.random() * AMBIENT.length)];
    const a = this.ensureAudio();
    if (!a) return;
    const ctx = a.ctx, t = ctx.currentTime;
    const thud = (at: number, f: number, v: number) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t + at); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + at + 0.12); g.gain.setValueAtTime(v, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.16); o.connect(g).connect(a.amb); o.start(t + at); o.stop(t + at + 0.2); };
    if (k === 'steps') for (let i = 0; i < 6; i++) thud(i * 0.46, 110, 0.14 + i * 0.03);
    else if (k === 'slam') { thud(0, 70, 0.6); this.h.scene.cameras.main.shake(120, 0.003); }
    else if (k === 'knock') for (const q of [0, 0.3, 0.6]) thud(q, 240, 0.2);
    else if (k === 'whisper') { for (let i = 0; i < 14; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 900 + Math.random() * 2400; g.gain.setValueAtTime(0.0001, t + i * 0.13); g.gain.linearRampToValueAtTime(0.012, t + i * 0.13 + 0.05); g.gain.linearRampToValueAtTime(0.0001, t + i * 0.13 + 0.12); o.connect(g).connect(a.amb); o.start(t + i * 0.13); o.stop(t + i * 0.13 + 0.13); } flash(['……到。', '……点过名了吗？', '……还差一个。'][Math.floor(Math.random() * 3)]); }
    else if (k === 'dark') { this.blackout = now + 1100; this.sfx('buzz'); }
    else if (k === 'runner') { // a figure crosses the far edge of the torchlight
      const sc = this.h.scene, tex = 'wd_figure_';
      if (!sc.textures.exists(tex)) sc.textures.addCanvas(tex, paintDecor('figure'));
      const R = (r.mood.view ?? 8) * PX_PER_M * 0.9, y = me.y * PX_PER_M - R * 0.5, dir = Math.random() < 0.5 ? 1 : -1;
      const im = sc.add.image(me.x * PX_PER_M - dir * R, y, tex).setOrigin(0.5, 1).setDepth(y).setName('in');
      sc.tweens.add({ targets: im, x: me.x * PX_PER_M + dir * R, duration: 650, onComplete: () => im.destroy() });
      thud(0.1, 130, 0.2); thud(0.3, 130, 0.2);
    }
  }

  private clearDecor() { for(const [image,tint]of this.furnitureTint)if(image.scene)image.setTint(...tint);this.furnitureTint.clear();for (const o of this.shown) o.destroy(); this.shown = [];for(const key of this.groundTextures)this.h.scene.textures.remove(key);this.groundTextures=[]; }
  private clearEffects() { for (const o of this.effects) o.destroy(); this.effects.clear(); }

  private updatePortraits(me:{x:number;y:number}){
    for(const obj of this.shown){
      const d=obj.getData('portrait') as VisualDecor|undefined;if(!d)continue;
      const image=obj as Phaser.GameObjects.Image,look=d.id==='p1'?-1:d.id==='p2'?0:Math.sign(me.x-d.at.x),wrong=this.run?.mood.other??false,down=d.id==='p2';
      const key=`w_portrait_${look}_${wrong}_${down}`;
      if(!this.h.scene.textures.exists(key))this.h.scene.textures.addCanvas(key,portraitWatching(paintDecor('portrait'),look,wrong,down));
      if(image.texture.key!==key)image.setTexture(key);
    }
  }

  private tintFurniture(){
    const l=this.h.level(),r=this.run;if(!l||!r)return;
    const fl=this.h.interiors()?.floor(l.b,l.f);if(!fl)return;
      const dressedRooms=new Set(this.visual.map(d=>fl.b.regionIdAt(d.at.x,d.at.y)));
      for(const object of this.h.scene.children.list){
        if(!(object instanceof Phaser.GameObjects.Image))continue;
        const item=object.getData('roomSprite') as {x:number;y:number}|undefined;if(this.furnitureTint.has(object)||!item||!dressedRooms.has(fl.b.regionIdAt(item.x,item.y)))continue;
        this.furnitureTint.set(object,[object.tintTopLeft,object.tintTopRight,object.tintBottomLeft,object.tintBottomRight]);
        const tone=r.mood.other?0x9b8170:fl.b.id==='sx_a'?0x9ca997:fl.b.id==='library'?0xb0a58b:0xb0b4a1;object.setTint(tone);
      }
  }

  private drawDecor(r: WRunView, l: { b: string; f: number } | null) {
    this.clearDecor();
    this.visual=[];
    if (!l) {
      // the empty campus has things lying about too (and they are not always in the same place twice)
      for (const [kind, x, y] of OUTDOOR) {
        const tex = `wd_${kind}_`;
        if (!this.h.scene.textures.exists(tex)) this.h.scene.textures.addCanvas(tex, paintDecor(kind));
        const py = y * PX_PER_M;
        this.shown.push(this.h.scene.add.image(Math.round(x * PX_PER_M), Math.round(py), tex).setOrigin(0.5, STANDING.includes(kind) ? 1 : 0.5).setDepth(STANDING.includes(kind) ? py : -180));
      }
      return;
    }
    const sc = this.h.scene, ib = this.h.interiors()?.get(l.b)?.at(l.f),fl=ib?.floor(l.f);
    const occupied:{x:number;y:number}[]=[];
    const local=r.decor.filter(d=>d.at.b===l.b&&d.at.f===l.f);
    const decor=(fl?stageWonderDecor(fl,local):local).map(d=>{const v:VisualDecor=fl?visualDecor(fl,d,occupied):d;if(v.face!==undefined)occupied.push(v.at);return v;});
    this.visual=fl?composeWonderRoom(fl,decor):decor;
    if(fl){
      const groups=new Map<number,VisualDecor[]>();for(const d of this.visual){const id=fl.b.regionIdAt(d.at.x,d.at.y);if(id<0)continue;const group=groups.get(id)??[];group.push(d);groups.set(id,group);}
      for(const [id,group]of groups){
        const art=storyGround(fl,id,group,new Set(STANDING),!!r.mood.other);if(!art)continue;
        const key=`w_ground_${l.b}_${l.f}_${id}`;sc.textures.addCanvas(key,art.cv);this.groundTextures.push(key);
        this.shown.push(sc.add.image(art.x,art.y,key).setOrigin(0,0).setDepth(-190).setName('in'));
      }
    }
    for (const d of this.visual) {
      if (d.at.b !== l.b || d.at.f !== l.f) continue;
      const flat = !STANDING.includes(d.kind);
      const scale=decorScale(d.kind),tex = flat?`wd_floor_${l.b}_${l.f}_${d.id}`:`wd_${d.kind}_${d.text ?? ''}`;
      if (!sc.textures.exists(tex)) {
        const cv=d.kind==='mirror'?detailedMirror(this.h.appearance(),{stage:'following',frame:0,shift:0,age:0}):paintDecor(d.kind,d.text);
        // Floor marks stop at the room boundary instead of bleeding through walls into adjacent rooms.
        if(flat&&ib){
          const room=ib.regionIdAt(d.at.x,d.at.y),g=cv.getContext('2d')!,pixels=g.getImageData(0,0,cv.width,cv.height);
          for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){
            const wx=d.at.x+(x+.5-cv.width/2)*scale/PX_PER_M,wy=d.at.y+(y+.5-cv.height/2)*scale/PX_PER_M;
            if(ib.regionIdAt(wx,wy)!==room)pixels.data[(y*cv.width+x)*4+3]=0;
          }
          g.putImageData(pixels,0,0);
        }
        sc.textures.addCanvas(tex,cv);
      }
      const px = d.at.x * PX_PER_M, py = d.at.y * PX_PER_M;
      const image=sc.add.image(Math.round(px),Math.round(py),tex).setOrigin(.5,flat?.5:1).setDepth(flat?-180:py).setName('in').setScale(scale);
      if(d.kind==='portrait')image.setData('portrait',d);
      this.shown.push(image);
    }
    // standing spots of machines you hold down
    for (const a of r.act) {
      if (a.kind !== 'plates') continue;
      for (const s of a.spots) if (s.b === l.b && s.f === l.f) {
        const g = sc.add.graphics().setDepth(-170).setName('in');
        g.lineStyle(2, 0xff5a4a, 0.8).strokeCircle(s.x * PX_PER_M, s.y * PX_PER_M, s.r * PX_PER_M);
        this.shown.push(g);
      }
    }
    // sealed rooms are painted out: from outside there is only wall
    if (ib) {
      const cells = ib.cells, res = ib.res;
      for (const s of r.seals) {
        const [b, f, id] = s.split(':');
        if (b !== l.b || Number(f) !== l.f) continue;
        const g = sc.add.graphics().setDepth(1e6 - 100).setName('in').setAlpha(1);
        g.fillStyle(0x4a443e, 1);
        for (let j = 0; j < cells.H; j++) for (let i = 0; i < cells.W; i++) {
          if (cells.reg[j * cells.W + i] === Number(id)) g.fillRect((ib.plan.x0 + i * res) * PX_PER_M - 1, (ib.plan.y0 + j * res) * PX_PER_M - 1, res * PX_PER_M + 2, res * PX_PER_M + 2);
        }
        this.shown.push(g);
      }
    }
  }

  /**
   * The run's light for the scene lighting (world/Lighting): the torch the player carries and a little around them,
   * candles and old service lamps in the rooms, the street lamp that flickers when something is near. Everything else
   * is the mood's darkness; the light stops at walls, so a corridor is dark until you look down it.
   */
  lightFrame(me: { x: number; y: number }, dir: number, now: number, hand: { x: number; y: number } = me): { ambient: RGB; lights: Light[] } | null {
    const r = this.run;
    if (!r) return null;
    if (now < this.blackout) return { ambient: [0, 0, 0], lights: [] };
    const m = r.mood, dark = m.dark ?? .8, view = m.view ?? 8, a = Math.max(.025, (1 - dark) * .85);
    const ambient: RGB = m.other ? [a * 2.4, a * .45, a * .45] : [a * .75, a * .82, a * 1.3];
    const closest = this.chasers.reduce((d, c) => Math.min(d, Math.hypot(c.x - me.x, c.y - me.y)), Infinity), panic = closest < 12 ? 1 - closest / 12 : 0;
    // hands shake when something is close
    const shake = this.reducedMotion.matches ? 0 : panic * (Math.sin(now / 47) * .05 + Math.sin(now / 83) * .03);
    const warm: RGB = m.other ? [1, .5, .42] : [1, .92, .76];
    const lights: Light[] = [
      { x: me.x, y: me.y, reach: Math.max(2.2, view * .4), power: .5, color: m.other ? [1, .6, .55] : [.82, .85, 1] },
      { x: hand.x, y: hand.y, dir: dir + shake, half: .42, reach: view * 1.35, power: 1, color: warm },
    ];
    const lp = this.nearLamp;
    if (lp && !this.h.level() && !(now < this.lampOff && Math.floor(now / 70) % 2)) lights.push({ x: lp.x, y: lp.y, reach: 6, power: .8, color: [1, .82, .55] });
    const l = this.h.level();
    for (const d of this.visual) {
      if (!l || d.at.b !== l.b || d.at.f !== l.f || Math.hypot(d.at.x - me.x, d.at.y - me.y) > 18) continue;
      const flicker = this.reducedMotion.matches ? 1 : .9 + .1 * Math.sin(now / 130 + d.at.x * 7) * Math.sin(now / 470 + d.at.y);
      if (d.kind === 'candle') lights.push({ x: d.at.x, y: d.at.y, reach: 2.4, power: .75 * flicker, color: [1, .7, .38] });
      else if (d.kind === 'service_light') lights.push({ x: d.at.x, y: d.at.y, reach: 3.4, power: .6 * (now % 4100 < 90 ? .2 : 1), color: [.72, .95, .9] });
      else if (d.kind === 'mirror') lights.push({ x: d.at.x, y: d.at.y, reach: 1.6, power: .25, color: [.65, .8, .82] });
      else if (d.kind === 'fuse_box') lights.push({ x: d.at.x, y: d.at.y, reach: 1.8, power: now % 2300 < 120 ? .9 : .12, color: [1, .7, .35] });
    }
    return { ambient, lights };
  }
  /** the scene lighting draws the darkness (the veil then only adds the tint, the red of panic and the flash) */
  lit = false;

  private drawVeil(cam: Phaser.Cameras.Scene2D.Camera, r: WRunView, me: { x: number; y: number }, now: number, closest: number) {
    const cv = this.veil, W = innerWidth, H = innerHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d')!;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    const m = r.mood, dark = m.dark ?? 0.8;
    const panic = closest < 12 ? 1 - closest / 12 : 0;
    if (now < this.blackout) { g.fillStyle = 'rgb(2,2,4)'; g.fillRect(0, 0, W, H); return; }
    // the scene lighting (or the 3D room, which lights itself) has the darkness: only the colour washes here
    if (this.lit || this.fp.on) return this.washes(g, W, H, m, now, panic);
    g.fillStyle = m.other ? `rgba(26,0,0,${dark})` : `rgba(4,5,12,${dark})`;
    g.fillRect(0, 0, W, H);
    // the light you carry: the view radius; it shakes when something is near
    g.globalCompositeOperation = 'destination-out';
    const sx = (me.x * PX_PER_M - cam.worldView.x) * cam.zoom * (W / cam.width), sy = ((me.y * PX_PER_M - 8) - cam.worldView.y) * cam.zoom * (H / cam.height);
    const R = (m.view ?? 8) * PX_PER_M * cam.zoom * (this.reducedMotion.matches?1:0.985+0.015*Math.sin(now/500)*(1+panic*2)) * (W / cam.width);
    const gr = g.createRadialGradient(sx, sy, R * 0.15, sx, sy, R);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(sx, sy, R, 0, 6.3); g.fill();
    const lp = this.nearLamp;
    if (lp && !(now < this.lampOff && Math.floor(now / 70) % 2)) {
      const lx = (lp.x * PX_PER_M - cam.worldView.x) * cam.zoom * (W / cam.width), ly = (lp.y * PX_PER_M - cam.worldView.y) * cam.zoom * (H / cam.height), lr = 5 * PX_PER_M * cam.zoom * (W / cam.width);
      const lg = g.createRadialGradient(lx, ly, 0, lx, ly, lr);
      lg.addColorStop(0, 'rgba(0,0,0,0.9)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(lx, ly, lr, 0, 6.3); g.fill();
    }
    // Small, room-clipped light pools create depth without revealing adjacent rooms.
    const level=this.h.level(),floor=level?this.h.interiors()?.floor(level.b,level.f):null;
    if(floor&&!this.fp.on){
      for(const d of this.visual.filter(d=>['candle','service_light','mirror','fuse_box'].includes(d.kind))){
        if(Math.hypot(d.at.x-me.x,d.at.y-me.y)>16)continue;
        const room=floor.b.roomAt(d.at.x,d.at.y),rg=room&&floor.b.plan.regions.find(r=>r.id===room.id);if(!rg)continue;
        const wing=floor.b.wings[rg.w],rr=rg.r,toScreen=(x:number,y:number)=>[(x*PX_PER_M-cam.worldView.x)*cam.zoom*(W/cam.width),(y*PX_PER_M-cam.worldView.y)*cam.zoom*(H/cam.height)];
        g.save();g.beginPath();[[rr[0],rr[1]],[rr[2],rr[1]],[rr[2],rr[3]],[rr[0],rr[3]]].forEach(([u,v],i)=>{const [x,y]=toScreen(wing.x(u,v),wing.y(u,v));if(i)g.lineTo(x,y);else g.moveTo(x,y);});g.closePath();g.clip();
        const [x,y]=toScreen(d.at.x,d.at.y),warm=d.kind==='candle',radius=(warm?1.7:2.5)*PX_PER_M*cam.zoom*(W/cam.width),flicker=this.reducedMotion.matches?1:.94+.06*Math.sin(now/(warm?470:900)+d.at.x);
        const light=g.createRadialGradient(x,y,0,x,y,radius);light.addColorStop(0,`rgba(0,0,0,${(warm?.58:.4)*flicker})`);light.addColorStop(1,'#0000');g.globalCompositeOperation='destination-out';g.fillStyle=light;g.fillRect(x-radius,y-radius,radius*2,radius*2);
        const color=g.createRadialGradient(x,y,0,x,y,radius);color.addColorStop(0,warm?'#d3a65e21':'#8fb9a91a');color.addColorStop(1,'#0000');g.globalCompositeOperation='source-over';g.fillStyle=color;g.fillRect(x-radius,y-radius,radius*2,radius*2);g.restore();
      }
    }
    this.washes(g, W, H, m, now, panic);
  }

  /** colour over everything: the mood's tint, the red of something close, the flash of a scare */
  private washes(g: CanvasRenderingContext2D, W: number, H: number, m: WRunView['mood'], now: number, panic: number) {
    g.globalCompositeOperation = 'source-over';
    if (m.tint) { g.fillStyle = m.tint + '40'; g.fillRect(0, 0, W, H); }
    if (panic > 0) { g.fillStyle = `rgba(160,0,0,${0.22 * panic * (0.6 + 0.4 * Math.sin(now / 130))})`; g.fillRect(0, 0, W, H); }
    const fl = 1 - (now - this.flashAt) / 350;
    if (fl > 0) { g.fillStyle = `rgba(200,20,10,${0.75 * fl})`; g.fillRect(0, 0, W, H); }
  }

  // ---------------------------------------------------------------------------- sound (synth, no files)

  private ensureAudio() {
    if (this.audio) return this.audio;
    try {
      // stings and the heartbeat are made here; the music is real tracks (wonderMusic.ts)
      const ctx = new AudioContext(), sfx = ctx.createGain(), amb = ctx.createGain();
      sfx.gain.value = this.h.volume('sfx'); sfx.connect(ctx.destination);
      amb.gain.value = this.h.volume('amb'); amb.connect(ctx.destination);
      this.audio = { ctx, sfx, amb, beatAt: 0 };
    } catch { return null; }
    return this.audio;
  }

  private tickAudio(r: WRunView, closest: number, now: number) {
    const a = this.ensureAudio();
    if (!a) return;
    if (a.ctx.state === 'suspended') void a.ctx.resume();
    const chase = r.mood.music === 'chase' || closest < 12;
    this.music.update({ ch: r.ch, chase, room: this.fp.on, other: !!r.mood.other }, this.h.volume('music'));
    a.sfx.gain.value = this.h.volume('sfx'); a.amb.gain.value = this.h.volume('amb');
    // the heartbeat quickens with whatever is close (part of the horror: off with it)
    const gap = !this.music.horror || this.music.braveOn ? 0 : closest < 14 ? 300 + closest * 45 : chase ? 800 : 0;
    if (gap && now - a.beatAt > gap) { a.beatAt = now; this.beat(a.ctx, a.sfx); }
  }

  private beat(ctx: AudioContext, output: GainNode) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.14);
    g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(output); o.start(t); o.stop(t + 0.2);
  }

  private sting(kind: string) {
    if (kind === 'engine') return this.sfx('engine');
    if (kind === 'horn') return this.sfx('horn');
    this.flashAt = kind === 'bell' ? 0 : performance.now();
    if (kind !== 'bell') this.h.scene.cameras.main.shake(260, 0.006);
    const a = this.ensureAudio();
    if (!a) return;
    const t = a.ctx.currentTime, fs = kind === 'scream' ? [880, 932, 1245] : kind === 'bell' ? [523, 659] : [196, 207];
    for (const f of fs) {
      const o = a.ctx.createOscillator(), g = a.ctx.createGain();
      o.type = kind === 'bell' ? 'sine' : 'sawtooth'; o.frequency.setValueAtTime(f, t);
      if (kind === 'scream') o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.8);
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'bell' ? 2 : 0.9));
      o.connect(g).connect(a.sfx); o.start(t); o.stop(t + 2);
    }
  }

  private stopAudio() {
    this.music.stop();
    if (this.audio) { void this.audio.ctx.close(); this.audio = null; }
  }
}

const h_ = h as (sel: string, attrs?: Record<string, unknown> | null, ...kids: unknown[]) => HTMLElement;
