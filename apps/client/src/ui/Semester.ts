import type {StoryLine} from './StoryDialogue';
import {
  CLASS_BUILDINGS, CLASS_ROOMS, CLASS_SIT_S, GACHA, GRADUATE, ITEM_BY_ID, JOBS, JOB_BY_ID, MYSTERIES, PERIOD_TIP, QUIZ, RECIPES,
  SEM_CAP, SPOT_ITEM, SPOT_STRUCT, STATS, STAT_KEYS, STUDY_BUILDINGS, STUDY_TICK_S, BELLS, WEEKDAY_NAMES, bellAt, fmtHM, gradeOf,
  inWindow, periodAt, quizFor, spotId, statLevel, storyLine, xpForLevel, ITEM_PROPS, MYSTERY_PROPS, type CloseUpCue, type CloseUpDef,
  type CampusTime, type ClientMsg, type Interiors, type JobDef, type Mystery, type MystStep, type SelfState, type SemState, type World,
} from '@cziu/shared';
import { itemImg } from '../art/items';
import type { Sound } from '../audio/Sound';
import { note, para, type Card, type CardAction } from './Card';
import { JobGame } from './JobGame';
import type { MapMark } from './mapText';
import { Sheet, btn, h } from './Sheet';

export interface SemHooks {
  story:(lines:StoryLine[],cue?:CloseUpCue|CloseUpCue[]|null)=>void;
  /** hold a prop up (实物特写) */
  hold:(def:CloseUpDef)=>void;
  world: World;
  send(m: ClientMsg): void;
  card: Card;
  audio: Sound;
  self(): SelfState | null;
  investigating(): boolean;
  wondersUnlocked(): boolean;
  openWonders(): void;
  clock(): CampusTime;
  /** where the player is (metres; building / floor inside) */
  pos(): { x: number; y: number; b: string | null; f: number };
  interiors(): Interiors | null;
  /** where a place's door is outdoors (label / building id) */
  resolve(id: string): { x: number; y: number } | null;
  navigate(x: number, y: number, name: string): void;
  /** a mini-game owns the keys */
  setBusy(on: boolean): void;
  /** the toy flies (paper plane / kite) */
  effect(kind: 'plane' | 'kite'): void;
  /** the seat the player is on (furniture kind; '' for an outdoor bench), else null */
  seat(): string | null;
}

export interface SpotHere { id: string; name: string; verb: string; done: boolean }
export interface MystHere { m: Mystery; i: number; st: MystStep; timeOk: boolean }

const TRACK_KEY = 'cziu.track';
const CN = '一二三四五六七';

/**
 * 第九批 #7 「常信奇妙学期」 on the client (docs/玩法设计-第九批.md): the 手账 (J — today, abilities, the 七不思议,
 * recipes, the semester), the routine's timers (seated in a classroom while a bell rings → the roll call and the
 * quiz; seated at a desk → 自习 every minute), scavenging spots and mystery steps where the player stands, jobs, the
 * story cards. The server checks and gives everything; this only asks and shows.
 */
export class Semester {
  readonly journal: Sheet;
  activeJob: string | null = null;
  private sitAt = 0;
  private studyAt = 0;
  private classAsked = -1;
  private reachAt = new Map<string, number>();
  private track: string | null = null;
  private hintedSeat = false;

  constructor(private readonly h: SemHooks) {
    try { this.track = localStorage.getItem(TRACK_KEY); } catch { /* private mode */ }
    this.journal = new Sheet('journal', '手账', ['今天', '能力', '合成', '学期'], (tab, body) => this.render(tab, body));
    const tb = document.getElementById('toolbar');
    if (tb && !document.getElementById('tb-journal')) {
      const b = h_('button.btn', { id: 'tb-journal', title: '手账（J）：今天做什么、能力、合成与学期' }, '手账');
      b.addEventListener('click', () => this.journal.toggle());
      tb.insertBefore(b, document.getElementById('tb-book'));
    }
  }

  get s(): SemState | null {
    return this.h.self()?.sem ?? null;
  }

  syncTabs() {
    this.journal.setTabs(this.h.wondersUnlocked() ? ['今天', '能力', '七不思议', '合成', '学期'] : ['今天', '能力', '合成', '学期']);
    void this.journal.refresh();
  }

  private objective(id: string, label = '接取任务'): HTMLElement {
    const accepted = this.s?.objectives?.includes(id) ?? false;
    return btn(accepted ? '放弃该任务' : label, () => this.h.send({ t: 'sem', op: 'objective', id, on: !accepted }));
  }

  private has(id: string): number {
    return this.h.self()?.bag[id] ?? 0;
  }

  // ---------------------------------------------------------------------------------------------- server pushes

  /** A new self state: a fresh roll call opens the quiz. */
  onSelf(prev: SelfState | null, next: SelfState | null) {
    if (prev?.acct !== next?.acct) this.activeJob = null;
    const a = prev?.sem?.today.classes ?? [], b = next?.sem?.today.classes ?? [];
    const t = this.h.clock(), bell = bellAt(t.sec, t.weekend);
    if (prev && bell >= 0 && b.includes(bell) && !a.includes(bell) && !next!.sem.today.quizzed.includes(bell)) {
      setTimeout(() => this.showQuiz(bell), 900);
    }
    this.syncTabs();
  }

  reveal(m: { title: string; tag: string; pages: string[]; myst?: string; step?: number }) {
    this.h.audio.play('stamp');
    this.h.story(m.pages.map(page=>storyLine(m.title,page)), m.myst ? MYSTERY_PROPS[`${m.myst}:${m.step}`] : null);
  }

  onJob(m: { job: string; ok: boolean }) {
    const def = JOB_BY_ID[m.job];
    if (!m.ok || !def) return;
    this.h.card.hide();
    this.h.setBusy(true);
    this.activeJob = def.id;
    new JobGame(def, (score) => {
      this.activeJob = null;
      this.h.setBusy(false);
      if (score === null) note('提前下班了', '这一班不算钱');
      else this.h.send({ t: 'sem', op: 'job', job: def.id, end: true, score });
    });
  }

  // ---------------------------------------------------------------------------------------------- the routine

  private showQuiz(bell: number) {
    if (this.h.card.open) return;
    const t = this.h.clock();
    const [q, opts] = QUIZ[quizFor(t.day, bell)];
    this.h.card.show({
      title: '课堂小测', tag: `第 ${bell + 1} 节`, pages: [[para(q), para('答对：学分 +1、学识 +3（一节课只能答一次）', 'dim')]],
      actions: opts.map((o, i) => ({ label: `${'ABCD'[i]}. ${o}`, run: () => this.h.send({ t: 'sem', op: 'quiz', a: i }) })),
    });
  }

  /** the room type where the player is (indoors) */
  private roomType(): string | null {
    const p = this.h.pos(), ib = p.b ? this.h.interiors()?.get(p.b)?.at(p.f) : null;
    const r = ib?.roomAt(p.x, p.y);
    return r ? r.f[Math.min(p.f, r.f.length - 1)]?.[0] ?? null : null;
  }

  /** A few times a second: seated → the roll call after 30 s in a classroom during a bell, 自习 every minute. */
  tick(now = performance.now()) {
    const s = this.s, seat = this.h.seat(), p = this.h.pos();
    if (!s || seat === null || !p.b) { this.sitAt = 0; this.hintedSeat = false; return; }
    if (!this.sitAt) { this.sitAt = now; this.studyAt = now; }
    const sat = (now - this.sitAt) / 1000;
    const t = this.h.clock(), bell = bellAt(t.sec, t.weekend);
    const inClass = bell >= 0 && CLASS_BUILDINGS.includes(p.b) && CLASS_ROOMS.has(this.roomType() ?? '');
    if (!this.hintedSeat) {
      this.hintedSeat = true;
      if (inClass && !s.today.classes.includes(bell)) note('上课铃响着', `坐满 ${CLASS_SIT_S} 秒就签到（第 ${bell + 1} 节）`);
      else if (STUDY_BUILDINGS.includes(p.b) && s.today.studyXp < SEM_CAP.studyXp) note('开始自习', '坐着不动，每分钟学识 +1（晚自习 ×2）');
    }
    if (inClass && sat >= CLASS_SIT_S && !s.today.classes.includes(bell) && this.classAsked !== bell) {
      this.classAsked = bell;
      this.h.send({ t: 'sem', op: 'class' });
    }
    if (STUDY_BUILDINGS.includes(p.b) && sat >= STUDY_TICK_S && now - this.studyAt >= STUDY_TICK_S * 1000 && s.today.studyXp < SEM_CAP.studyXp) {
      this.studyAt = now;
      this.h.send({ t: 'sem', op: 'study' });
    }
  }

  /** A lap of the track on foot. */
  lap(ms: number) {
    if (this.s && this.s.today.laps < SEM_CAP.laps) this.h.send({ t: 'sem', op: 'lap', ms });
  }

  // ---------------------------------------------------------------------------------------------- where the player stands

  /** A spot to search within reach: an outdoor structure, or a piece of furniture on this floor. */
  spotNear(): SpotHere | null {
    const s = this.s;
    if (!s) return null;
    const p = this.h.pos();
    if (!p.b) {
      const list = this.h.world.meta.structures ?? [];
      let best: SpotHere | null = null, bd = Infinity;
      list.forEach((st, i) => {
        const def = SPOT_STRUCT[st.t];
        if (!def) return;
        const d = Math.hypot(st.x - p.x, st.y - (st.d ?? 1) / 2 - p.y) - Math.max(st.w ?? 1, st.d ?? 1) / 2;
        if (d < 1.4 && d < bd) { bd = d; const id = spotId(null, 0, i); best = { id, name: def.name, verb: def.verb, done: s.today.spots.includes(id) }; }
      });
      return best;
    }
    const fl = this.h.interiors()?.floor(p.b, p.f);
    if (!fl) return null;
    let best: SpotHere | null = null, bd = Infinity;
    fl.items.forEach((it, i) => {
      const def = SPOT_ITEM[it.t];
      if (!def) return;
      const dx = Math.max(0, Math.abs(it.x - p.x) - it.w / 2), dy = Math.max(0, Math.abs(it.y - p.y) - it.d / 2), d = Math.hypot(dx, dy);
      if (d < 0.9 && d < bd) { bd = d; const id = spotId(p.b, p.f, i); best = { id, name: def.name, verb: def.verb, done: s.today.spots.includes(id) }; }
    });
    return best;
  }

  search(sp: SpotHere) {
    if (sp.done) return note(`这个${sp.name}今天已经翻过了`, '明天再来看看');
    this.h.audio.play('card');
    this.h.send({ t: 'sem', op: 'search', spot: sp.id });
  }

  /** the next step of each mystery not solved yet */
  private open(): MystHere[] {
    const s = this.s;
    if (!s || !this.h.investigating()) return [];
    const sec = this.h.clock().sec;
    return MYSTERIES.flatMap((m) => {
      const i = s.myst[m.id] ?? 0;
      if (!s.objectives?.includes(`myst:${m.id}`)) return [];
      if (i >= m.steps.length) return [];
      const st = m.steps[i];
      return [{ m, i, st, timeOk: !st.when || inWindow(sec, st.when) }];
    });
  }

  private onLevel(st: MystStep, p: { b: string | null; f: number }) {
    return (st.where.b ?? null) === p.b && (!st.where.b || (st.where.f ?? 0) === p.f);
  }

  /** A mystery step to look into where the player stands (E). */
  mystHere(): MystHere | null {
    const p = this.h.pos();
    return this.open().find((q) => q.st.act === 'look' && this.onLevel(q.st, p) && Math.hypot(q.st.where.x - p.x, q.st.where.y - p.y) <= q.st.where.r) ?? null;
  }

  look(q: MystHere) {
    this.h.send({ t: 'sem', op: 'myst', id: q.m.id, step: q.i });
  }

  /** Walking into a 'reach' step does it (the server checks where and when). */
  autoReach() {
    const p = this.h.pos(), now = performance.now();
    for (const q of this.open()) {
      if (q.st.act !== 'reach' || !q.timeOk || !this.onLevel(q.st, p)) continue;
      if (Math.hypot(q.st.where.x - p.x, q.st.where.y - p.y) > q.st.where.r) continue;
      const key = `${q.m.id}:${q.i}`;
      if (now - (this.reachAt.get(key) ?? 0) < 4000) continue;
      this.reachAt.set(key, now);
      this.h.send({ t: 'sem', op: 'myst', id: q.m.id, step: q.i });
    }
  }

  /** sparkles where a mystery step is waiting now, on this level */
  glints(): { x: number; y: number }[] {
    const p = this.h.pos();
    return this.open().filter((q) => q.timeOk && this.onLevel(q.st, p) && Math.hypot(q.st.where.x - p.x, q.st.where.y - p.y) < 40).map((q) => ({ x: q.st.where.x, y: q.st.where.y }));
  }

  /** the tracked mystery's next step on the map (inside a building: at its door) */
  leads(): MapMark[] {
    const open = this.open();
    const q = open.find((x) => x.m.id === this.track) ?? open[0];
    if (!q) return [];
    const w = q.st.where;
    const at = w.b ? this.h.resolve(w.b) : { x: w.x, y: w.y };
    if (!at) return [];
    const where = w.b ? `（${this.h.world.meta.labels.find((l) => l.id === w.b)?.name ?? w.b} ${(w.f ?? 0) + 1}F）` : '';
    return [{ x: at.x, y: at.y, color: '#8a4fd0', letter: '?', text: `七不思议：${q.m.title}${where}` }];
  }

  // ---------------------------------------------------------------------------------------------- places' cards

  jobsAt(place: string): JobDef[] {
    return JOBS.filter((j) => j.place.includes(place));
  }

  /** card buttons for the jobs here, the blind box at the marts, the ceremony at 行政楼 */
  placeActions(place: string): CardAction[] {
    const s = this.s, out: CardAction[] = [];
    for (const j of this.jobsAt(place)) {
      const n = s?.today.jobs[j.id] ?? 0;
      out.push({ label: `打工：${j.name}（${n}/${SEM_CAP.jobs}）`, run: () => this.h.send({ t: 'sem', op: 'job', job: j.id }) });
    }
    if ((GACHA.shops as readonly string[]).includes(place)) out.push({ label: `校园盲盒（${GACHA.price} 币）`, run: () => this.h.send({ t: 'sem', op: 'gacha' }) });
    if (place === GRADUATE.place && s && !s.graduated) out.push({ label: '毕业典礼', run: () => this.h.send({ t: 'sem', op: 'graduate' }) });
    return out;
  }

  stationActions(): CardAction[] {
    return this.has('cat_bed') ? [{ label: '捐一个猫窝', run: () => this.h.send({ t: 'sem', op: 'donate' }) }] : [];
  }

  /** bag buttons for the semester's items */
  itemActions(id: string): Node[] {
    const d = ITEM_BY_ID[id];
    const out: Node[] = [];
    if (d.toy === 'plane') out.push(btn('扔出去', () => { this.h.send({ t: 'sem', op: 'toy', item: id }); this.h.effect('plane'); }));
    if (d.toy === 'kite') out.push(btn('放风筝', () => { this.h.send({ t: 'sem', op: 'toy', item: id }); this.h.effect('kite'); }));
    if (d.xp) out.push(btn(`读一遍（${STATS[d.xp[0]].name} +${d.xp[1]}）`, () => this.h.send({ t: 'sem', op: 'read', item: id })));
    if (id === 'cat_bed') out.push(h_('span.dim', null, '送到小动物救助站：走到门口按 E'));
    if (id === 'flashlight') out.push(h_('span.dim', null, '带在身上：夜里会亮（七不思议用得上）'));
    const prop = ITEM_PROPS[id];
    if (prop) out.push(btn(prop.kind === 'book' ? '翻开' : '拿起来看看', () => this.h.hold(prop)));
    if (d.cat === 'mat') {
      const uses = RECIPES.filter((r) => r.need[id]).map((r) => ITEM_BY_ID[r.out].name);
      if (uses.length) out.push(h_('span.dim', null, `能做：${uses.join('、')}（手账 → 合成）`));
    }
    if (d.cat === 'clue') out.push(h_('span.dim', null, '七不思议的线索（手账 → 七不思议）'));
    return out;
  }

  // ---------------------------------------------------------------------------------------------- the 手账

  private render(tab: string, body: HTMLElement) {
    const s = this.s;
    if (!s) {
      fill(body, para('登录账号后可以记录学期进度：上课攒学分、打工赚校园币、翻找材料合成道具、接取校园任务。', 'dim'));
      this.journal.setTag(null);
      return;
    }
    const g = gradeOf(s.credits);
    this.journal.setTag(`${s.title ? `「${s.title}」· ` : ''}${g.name} · 学分 ${s.credits}`);
    if (tab === '今天') return this.renderToday(body, s);
    if (tab === '能力') return this.renderStats(body, s);
    if (tab === '七不思议') return this.renderMyst(body, s);
    if (tab === '合成') return this.renderCraft(body, s);
    return this.renderTerm(body, s);
  }

  private go(id: string, name: string) {
    const t = this.h.resolve(id);
    if (t) { this.journal.close(); this.h.navigate(t.x, t.y, name); }
  }

  private renderToday(body: HTMLElement, s: SemState) {
    const t = this.h.clock(), per = periodAt(t), bell = bellAt(t.sec, t.weekend);
    const T = s.today;
    const row = (label: string, val: string, hint: string, go?: [string, string]) => h_('div.sem-row', null,
      h_('b', null, label), h_('span.sem-val', null, val), h_('span.dim', null, hint), go ? btn('导航', () => this.go(go[0], go[1])) : null);
    const quests = this.h.self()?.quests ?? [];
    fill(body, 
      h_('div.sem-now', null,
        h_('div.sem-clock', null, `${WEEKDAY_NAMES[t.weekday]} ${fmtHM(t.sec)} · ${per.name}`),
        para(PERIOD_TIP[per.key]),
        bell >= 0 ? para(`第 ${bell + 1} 节 ${fmtHM(BELLS[bell][0])}–${fmtHM(BELLS[bell][1])} · ${T.classes.includes(bell) ? '已签到 ✓' : '还没签到'}`, 'dim') : null),
      h_('h4', null, '今天'),
      row('上课签到', `${T.classes.length} / ${t.weekend ? 0 : BELLS.length}`, '上课铃响时坐在教学楼 / 实训楼的教室里 30 秒', ['jxl_c', '教学楼']),
      row('课堂小测', `${T.quiz} / ${SEM_CAP.quiz}`, '签到后弹出，答对学分 +1'),
      row('自习', `学识 ${T.studyXp} / ${SEM_CAP.studyXp}`, '坐在图书馆 / 教室里，每分钟 +1，晚自习 ×2', ['library', '图文信息中心']),
      row('跑圈', `${T.laps} / ${SEM_CAP.laps}`, '沿田径场跑道跑一整圈：体能 +3', ['stadium', '田径场']),
      ...JOBS.map((j) => row(`打工 · ${j.name}`, `${T.jobs[j.id] ?? 0} / ${SEM_CAP.jobs}`, `${j.when ? '饭点 · ' : ''}${j.need ? `${STATS[j.need[0]].name} ${j.need[1]} 级 · ` : ''}去${j.place.map((pl) => this.h.world.meta.labels.find((l) => l.id === pl)?.name ?? pl).join(' / ')}`, [j.place[0], j.name])),
      row('跑腿委托', `${quests.filter((q) => q.step === 3).length} / ${quests.length}`, '背包 → 跑腿'),
      row('翻找材料', `${T.searches} / ${SEM_CAP.searches}`, '柜子、书架、零件架、回收桶、快递纸箱……走近按 E'),
      row('合成', `${T.crafts} / ${SEM_CAP.crafts}`, '手账 → 合成'),
      row('校园盲盒', `${T.gacha} / ${SEM_CAP.gacha}`, '宿舍区超市的扭蛋机', ['mart_s', '超市']),
      T.caught ? para(`今晚被保安发现了 ${T.caught} 次。坐在座位上假装自习，手电照过来也不会被注意。`, 'warn') : null,
    );
  }

  private renderStats(body: HTMLElement, s: SemState) {
    const now = Date.now();
    fill(body, 
      para('四项能力靠做事慢慢长：每升一级，能接的工作、能做的道具、能解的谜都更多。', 'dim'),
      ...STAT_KEYS.map((k) => {
        const xp = s.xp[k], lv = statLevel(xp), a = xpForLevel(lv), b = xpForLevel(lv + 1);
        const buff = (s.buffs[k] ?? 0) > now ? `  经验 ×1.5（还剩 ${Math.ceil(((s.buffs[k] ?? 0) - now) / 60000)} 分钟）` : '';
        return h_('div.stat', null,
          h_('div.stat-head', null, h_('b', { style: `color:${STATS[k].color}` }, STATS[k].name), h_('span', null, `${lv} 级`), h_('span.dim', null, `${xp - a} / ${b - a}${buff}`)),
          h_('div.stat-bar', null, h_('i', { style: `width:${Math.round(((xp - a) / (b - a)) * 100)}%;background:${STATS[k].color}` })),
          para(`怎么练：${STATS[k].how}`, 'dim'));
      }),
      para('超市的速溶咖啡 / 功能饮料 / 巧克力：吃了之后 15 分钟内对应能力经验 ×1.5。', 'dim'),
    );
  }

  private renderMyst(body: HTMLElement, s: SemState) {
    if (!this.h.wondersUnlocked()) { fill(body, para('尚未开放的活动。', 'dim')); return; }
    const solved = MYSTERIES.filter((m) => (s.myst[m.id] ?? 0) >= m.steps.length).length;
    if (!this.h.investigating()) {
      fill(body, h_('div.w-intro', null, h_('h3', null, '校园里的七个小谜题'),
        para('七不思议已永久开放。在任务面板继续调查后，就可以接取并追踪校园线索。', 'dim'),
        para(`调查记录 · 已解开 ${solved} / ${MYSTERIES.length}`),
        btn('打开任务面板', () => this.h.openWonders())));
      return;
    }
    fill(body, 
      para(`常信七不思议 · 已解开 ${solved} / ${MYSTERIES.length}。沿着校园线索探索，留意各条线索的时间和地点。`, 'dim'),
      btn('任务总览 / 暂停调查', () => this.h.openWonders()),
      ...MYSTERIES.map((m) => {
        const i = s.myst[m.id] ?? 0, done = i >= m.steps.length, st = m.steps[Math.min(i, m.steps.length - 1)];
        const needs: Node[] = [];
        if (!done) {
          if (st.when) needs.push(h_('span.need', null, `时间 ${st.when[0]}–${st.when[1]}`));
          for (const [id, n] of Object.entries(st.need?.items ?? {})) needs.push(h_('span.need' + (this.has(id) >= n ? '.ok' : ''), null, `${ITEM_BY_ID[id]?.name ?? id}${this.has(id) >= n ? ' ✓' : ''}`));
          if (st.need?.bonds) needs.push(h_('span.need', null, `小动物亲密度合计 ${st.need.bonds}`));
          if (st.need?.clear) needs.push(h_('span.need', null, '晴朗的夜晚'));
        }
        const tracked = (this.track ?? this.open()[0]?.m.id) === m.id;
        return h_('div.myst' + (done ? '.done' : ''), null,
          h_('div.myst-head', null, h_('b', null, `之${CN[m.no - 1]} · ${m.title}`), h_('span.tag', null, done ? '已解开' : i ? `进行中 ${i}/${m.steps.length}` : '未开始')),
          para(m.rumor, 'dim'),
          done ? null : para(`下一步：${st.hint}`),
          needs.length ? h_('div.needs', null, ...needs) : null,
          done ? null : h_('div.acts', null, this.objective(`myst:${m.id}`, '接取这条调查'),
            btn(tracked ? '追踪中' : '追踪（地图上标出来）', () => { this.track = m.id; try { localStorage.setItem(TRACK_KEY, m.id); } catch { /* */ } void this.journal.refresh(); }, { disabled: tracked }),
            btn('导航', () => { const w = st.where; if (w.b) this.go(w.b, m.title); else { this.journal.close(); this.h.navigate(w.x, w.y, m.title); } })));
      }),
    );
  }

  private renderCraft(body: HTMLElement, s: SemState) {
    const cra = statLevel(s.xp.cra), p = this.h.pos();
    fill(body, 
      para(`手艺 ${cra} 级。材料靠翻找（柜子、书架、零件架、回收桶、快递纸箱）和超市。标着「工作台」的要在实训楼的工作台旁边做。`, 'dim'),
      h_('div.w-section', null, h_('h3', null, '救助站委托 · 给猫咪一个家'), para('制作一个猫窝，送给救助站志愿者。', 'dim'), this.objective('donate', '接取救助站委托')),
      ...RECIPES.map((r) => {
        const out = ITEM_BY_ID[r.out];
        const lack = Object.entries(r.need).filter(([id, n]) => this.has(id) < n);
        const why = cra < r.lv ? `手艺要 ${r.lv} 级` : lack.length ? '材料不够' : r.at === 'bench' && p.b !== 'sx_a' ? '去实训楼的工作台旁边' : null;
        return h_('div.recipe', null, itemImg(r.out, true, 2),
          h_('div', null,
            h_('b', null, out.name), h_('span.dim', null, `  手艺 ${r.lv} 级${r.at === 'bench' ? ' · 工作台' : ''}${this.has(r.out) ? ` · 已有 ${this.has(r.out)}` : ''}`),
            h_('div.needs', null, ...Object.entries(r.need).map(([id, n]) => h_('span.need' + (this.has(id) >= n ? '.ok' : ''), null, `${ITEM_BY_ID[id]?.name ?? id} ${this.has(id)}/${n}`))),
            para(out.desc, 'dim')),
          h_('div.acts', null, this.objective(`craft:${r.id}`, '接取制作目标'), btn('合成', () => this.h.send({ t: 'sem', op: 'craft', r: r.id }), { disabled: why })));
      }),
    );
  }

  private renderTerm(body: HTMLElement, s: SemState) {
    const g = gradeOf(s.credits);
    const solved = MYSTERIES.filter((m) => (s.myst[m.id] ?? 0) >= m.steps.length).length;
    const pct = Math.min(100, Math.round((s.credits / GRADUATE.credits) * 100));
    fill(body, 
      h_('div.sem-now', null, h_('div.sem-clock', null, `${g.name} · 学分 ${s.credits}`), g.next ? para(`再拿 ${g.next.at - s.credits} 学分升到${g.next.name}`, 'dim') : null),
      s.graduated ? null : this.objective('semester', '接取学期主线'),
      h_('div.stat-bar.big', null, h_('i', { style: `width:${pct}%` })),
      h_('h4', null, '毕业条件'),
      para(`学分 ${s.credits} / ${GRADUATE.credits}${s.credits >= GRADUATE.credits ? ' ✓' : ''}`),
      para(this.h.wondersUnlocked() ? `校园谜题 ${solved} / ${MYSTERIES.length}${solved >= MYSTERIES.length ? ' ✓' : ''}` : '校园特别活动：等待探索开放'),
      para('都满足后，去行政楼参加毕业典礼（走到楼前按 E）。', 'dim'),
      s.graduated ? para('你已经毕业啦 🎓 称号「常信毕业生」', 'ok') : btn('导航到行政楼', () => this.go('admin', '行政楼')),
      h_('h4', null, '学分从哪来'),
      para('上课签到 +1（每节）· 课堂小测答对 +1 · 自习每 10 分钟 +1（每天最多 3）· 解开一个七不思议 +4～10', 'dim'),
      s.title ? para(`称号：「${s.title}」（显示在名片上）`) : null,
    );
  }
}

// a local alias: inside the class `h` is the hooks
const h_ = h;
/** replace a panel's children, skipping the nulls of optional lines */
const fill = (el: HTMLElement, ...kids: (Node | null)[]) => el.replaceChildren(...kids.filter((k): k is Node => !!k));
