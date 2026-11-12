/**
 * 第九批 #7 「常信奇妙学期」 on the server: abilities, credits, the routine's activities, jobs, scavenging, crafting,
 * the 七不思议, the blind box, the ceremony. Every rule is data in @cziu/shared/semester; this is where it is
 * checked — where the player stands (and on which floor), what time it is on campus, whether they are seated, what
 * is in the bag, today's caps — before anything is given. One JSON column (accounts.sem) per player.
 */
import type { DatabaseSync } from 'node:sqlite';
import {
  BENCH_NEAR, BUFF_MS, BUFF_MUL, CLASS_BUILDINGS, CLASS_ROOMS, CLASS_SIT_S, GACHA, GRADUATE, ITEM_BY_ID, JOB_BY_ID, JOB_SECONDS,
  MYSTERIES, MYST_BY_ID, MYST_SLACK, PATROLLED, QUIZ, RECIPE_BY_ID, SEM_CAP, SPOT_ITEM, SPOT_NEAR, SPOT_STRUCT, STATS, STAT_KEYS,
  STUDY_BUILDINGS, STUDY_PER_CREDIT, STUDY_TICK_S, bellAt, campusTime, emptyToday, hm, inWindow, isNight, jobMaxScore, jobPay,
  periodAt, placeDist, quizFor, statLevel,
  type CampusMeta, type Interiors, type SemMsg, type SemState, type StatKey, type Weather,
} from '@cziu/shared';
import { day, type Game, type Pos } from './game';
import { inventoryTransaction } from './inventoryData';

/** where the player is, whether (and for how long) they have been sitting */
export interface SemPos extends Pos {
  f: number;
  /** seconds seated (0 = standing) */
  sat: number;
}

export interface SemResult {
  toast?: string;
  sub?: string;
  reveal?: { title: string; tag: string; pages: string[]; myst?: string; step?: number };
  /** the job may start / not */
  job?: { job: string; ok: boolean };
  /** the self state changed (send it) */
  changed?: boolean;
  /** the name card changed (title) */
  card?: boolean;
}

const fresh = (): SemState => ({
  xp: { int: 0, fit: 0, cha: 0, cra: 0 }, credits: 0, today: emptyToday(day()), myst: {}, buffs: {}, title: null, graduated: false,
});

export class Semester {
  /** job shifts on now: account → job, started (ms) */
  private readonly shifts = new Map<number, { job: string; at: number }>();
  /** last time (ms) per account per op (rate limits) */
  private readonly last = new Map<string, number>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly meta: CampusMeta,
    private readonly interiors: Interiors,
    private readonly game: Game,
    private readonly weather: () => Weather | null,
    /** campus time (ms); tests may shift it (SEM_CLOCK) */
    private readonly clock: () => number = () => Date.now(),
  ) {
    const cols = new Set((db.prepare('pragma table_info(accounts)').all() as { name: string }[]).map((c) => c.name));
    if (!cols.has('sem')) db.exec("alter table accounts add column sem text not null default ''");
  }

  // ---------------------------------------------------------------------------------------------- state

  private load(acct: number): SemState {
    const r = this.db.prepare('select sem from accounts where id = ?').get(acct) as { sem?: string } | undefined;
    let s: SemState;
    try { s = { ...fresh(), ...(r?.sem ? JSON.parse(r.sem) : {}) }; } catch { s = fresh(); }
    s.xp = { ...fresh().xp, ...s.xp };
    s.objectives ??= MYSTERIES.filter(m => (s.myst[m.id] ?? 0) > 0 && s.myst[m.id] < m.steps.length).map(m => `myst:${m.id}`);
    const d = day(this.clock());
    if (s.today?.day !== d) s.today = emptyToday(d);
    else s.today = { ...emptyToday(d), ...s.today };
    return s;
  }

  private save(acct: number, s: SemState) {
    const now = this.clock();
    for (const k of STAT_KEYS) if ((s.buffs[k] ?? 0) < now) delete s.buffs[k];
    this.db.prepare('update accounts set sem = ? where id = ?').run(JSON.stringify(s), acct);
  }

  state(acct: number): SemState {
    return this.load(acct);
  }

  /** The title on the name card (a mystery's, the ceremony's), if any. */
  title(acct: number): string | null {
    return this.load(acct).title;
  }

  /** Experience (a buff makes it ×1.5); returns what was given. */
  private gain(s: SemState, k: StatKey, n: number): number {
    const g = Math.round(n * ((s.buffs[k] ?? 0) > this.clock() ? BUFF_MUL : 1));
    s.xp[k] += g;
    return g;
  }

  /** From elsewhere (an NPC chat, feeding an animal, a duo act): experience, saved. Returns the text bit or ''. */
  addXp(acct: number, k: StatKey, n: number): string {
    const s = this.load(acct);
    const before = statLevel(s.xp[k]);
    const g = this.gain(s, k, n);
    this.save(acct, s);
    const up = statLevel(s.xp[k]) > before ? `（${STATS[k].name}升到 ${statLevel(s.xp[k])} 级！）` : '';
    return g ? `${STATS[k].name} +${g}${up}` : '';
  }

  /** Wage for a shift run outside the old mini-game: same jobPay and stat gain, its own daily cap. */
  settleWork(acct: number, job: string, score: number, rewardKey:string, now=this.clock()): { coins: number; text: string } {
    return inventoryTransaction(this.db,()=>{
      const s = this.load(acct), before = { ...s.xp }, pay = jobPay(score);
      this.game.addCoins(acct, pay.coins);
      const gains: Partial<Record<StatKey, number>> = {};
      for (const k of JOB_BY_ID[job]?.stats ?? []) gains[k] = this.gain(s, k, pay.xp);
      const supplies=score>0?this.game.grantWorkSupplies(acct,job,rewardKey,now):{};
      this.save(acct, s);
      return { coins: pay.coins, text: [`校园币 +${pay.coins}`,this.xpText(s,gains,before),this.suppliesText(supplies)].filter(Boolean).join(' · ') };
    });
  }

  private suppliesText(items:Record<string,number>):string {
    return Object.entries(items).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} ×${n}`).join('、');
  }

  /** Ate / drank something with a buff. */
  buff(acct: number, k: StatKey) {
    const s = this.load(acct);
    s.buffs[k] = this.clock() + BUFF_MS;
    this.save(acct, s);
  }

  private often(acct: number, op: string, ms: number): boolean {
    const key = `${acct}:${op}`, now = Date.now();
    if (now - (this.last.get(key) ?? 0) < ms) return true;
    this.last.set(key, now);
    return false;
  }

  private xpText(s: SemState, gains: Partial<Record<StatKey, number>>, before: Record<StatKey, number>): string {
    return (Object.entries(gains) as [StatKey, number][]).filter(([, g]) => g).map(([k, g]) => {
      const lv = statLevel(s.xp[k]);
      return `${STATS[k].name} +${g}${lv > statLevel(before[k]) ? `（升到 ${lv} 级！）` : ''}`;
    }).join(' · ');
  }

  // ---------------------------------------------------------------------------------------------- the messages

  handle(acct: number, m: SemMsg, pos: SemPos): SemResult {
    const s = this.load(acct);
    const before = { ...s.xp };
    const t = campusTime(this.clock());
    const done = (r: SemResult): SemResult => { this.save(acct, s); return { changed: true, ...r }; };
    const no = (toast: string, sub?: string): SemResult => ({ toast, sub });
    switch (m.op) {
      case 'objective': {
        const id = String(m.id), [kind, key] = id.split(':');
        if (!(id === 'semester' || id === 'donate' || kind === 'myst' && !!MYST_BY_ID[key] || kind === 'craft' && !!RECIPE_BY_ID[key])) return {};
        const list = new Set(s.objectives ?? []);
        if (m.on) list.add(id); else list.delete(id);
        s.objectives = [...list];
        return done({ toast: m.on ? '已加入任务追踪' : '已取消任务追踪' });
      }
      case 'class': {
        const bell = bellAt(t.sec, t.weekend);
        if (bell < 0) return no(t.weekend ? '周末没有课' : '现在不是上课时间', '看看顶上的作息表：上课铃响的时候坐在教室里');
        if (!pos.b || !CLASS_BUILDINGS.includes(pos.b)) return no('要在教学楼或实训楼的教室里上课');
        const room = this.interiors.get(pos.b)?.at(pos.f).roomAt(pos.x, pos.y);
        const type = room?.f[Math.min(pos.f, room.f.length - 1)]?.[0];
        if (!type || !CLASS_ROOMS.has(type)) return no('找一间教室坐下（走廊不算）');
        if (pos.sat < CLASS_SIT_S - 3) return no('坐下来听一会儿课再签到');
        if (s.today.classes.includes(bell)) return no(`第 ${bell + 1} 节已经签过到了`);
        s.today.classes.push(bell);
        s.credits += 1;
        const g = this.gain(s, 'int', 4);
        return done({ toast: `第 ${bell + 1} 节课签到 ✓`, sub: `学分 +1 · ${this.xpText(s, { int: g }, before)} · 课堂小测马上开始` });
      }
      case 'quiz': {
        const bell = bellAt(t.sec, t.weekend);
        if (bell < 0 || !s.today.classes.includes(bell)) return no('这节课还没签到');
        if (s.today.quizzed.includes(bell) || s.today.quiz >= SEM_CAP.quiz) return no('这节课的小测已经做过了');
        s.today.quizzed.push(bell);
        s.today.quiz += 1;
        const [, opts, right] = QUIZ[quizFor(t.day, bell)];
        if (Math.floor(Number(m.a)) !== right) return done({ toast: '答错了', sub: `正确答案：${opts[right]}` });
        s.credits += 1;
        const g = this.gain(s, 'int', 3);
        return done({ toast: '答对了！', sub: `学分 +1 · ${this.xpText(s, { int: g }, before)}` });
      }
      case 'study': {
        if (!pos.b || !STUDY_BUILDINGS.includes(pos.b)) return no('自习要坐在图书馆、教学楼或实训楼里');
        if (pos.sat < STUDY_TICK_S - 5) return {};
        if (this.often(acct, 'study', (STUDY_TICK_S - 5) * 1000)) return {};
        if (s.today.studyXp >= SEM_CAP.studyXp) return no('今天自习得够多了，学识明天再长');
        const evening = periodAt(t).key === 'study';
        const g = this.gain(s, 'int', evening ? 2 : 1);
        s.today.studyXp += g;
        s.today.studyTicks += 1;
        let credit = '';
        if (s.today.studyTicks % STUDY_PER_CREDIT === 0 && s.today.studyCredits < SEM_CAP.studyCredits) {
          s.today.studyCredits += 1;
          s.credits += 1;
          credit = ' · 学分 +1';
        }
        return done({ toast: `自习一分钟${evening ? '（晚自习 ×2）' : ''}`, sub: `${this.xpText(s, { int: g }, before)}${credit}` });
      }
      case 'lap': {
        const ms = Number(m.ms);
        if (!(ms >= 55_000) || this.often(acct, 'lap', 50_000)) return {};
        if (placeDist(this.meta, 'stadium', pos.x, pos.y) > 30) return {};
        if (s.today.laps >= SEM_CAP.laps) return no('今天跑够了', '体能明天再练');
        s.today.laps += 1;
        const g = this.gain(s, 'fit', 3);
        return done({ toast: `跑完一圈（今天第 ${s.today.laps} 圈）`, sub: this.xpText(s, { fit: g }, before) });
      }
      case 'search': return this.search(acct, s, String(m.spot), pos, done, no);
      case 'craft': {
        const r = RECIPE_BY_ID[m.r];
        if (!r) return no('没有这个配方');
        const out = ITEM_BY_ID[r.out];
        if (statLevel(s.xp.cra) < r.lv) return no(`做${out.name}要手艺 ${r.lv} 级`, '合成东西、实训室打工都能练手艺');
        if (r.at === 'bench' && !this.atBench(pos)) return no(`${out.name}要在实训楼的工作台旁边做`);
        if (s.today.crafts >= SEM_CAP.crafts) return no('今天做得太多了，手都酸了');
        for (const [id, n] of Object.entries(r.need)) {
          if ((this.game.count(acct, id)) < n) return no(`材料不够：${ITEM_BY_ID[id]?.name ?? id} 要 ${n} 个`);
        }
        for (const [id, n] of Object.entries(r.need)) this.game.take(acct, id, n);
        this.game.give(acct, r.out, r.n ?? 1);
        s.objectives = (s.objectives ?? []).filter(id => id !== `craft:${r.id}`);
        s.today.crafts += 1;
        const g = this.gain(s, 'cra', 3 + r.lv);
        return done({ toast: `做好了：${out.name}${r.n ? ` ×${r.n}` : ''}`, sub: this.xpText(s, { cra: g }, before) });
      }
      case 'job': return this.job(acct, s, m, pos, done, no, before);
      case 'myst': return this.myst(acct, s, m.id, Math.floor(Number(m.step)), pos, t.sec, done, no);
      case 'donate': {
        if (!this.game.at(pos, 'rescue_station')) return no('猫窝要送到小动物救助站');
        if (!this.game.take(acct, 'cat_bed', 1)) return no('包里没有猫窝', '合成：纸板×2 + 布头 + 胶带');
        s.objectives = (s.objectives ?? []).filter(id => id !== 'donate');
        const rep = this.game.addRep(acct, 5, 'donate', '捐猫窝', false);
        const g = this.gain(s, 'cha', 5);
        return done({ toast: '志愿者把猫窝放到窗下。还没放稳，已经有一只钻了进去', sub: `声望 +${rep} · ${this.xpText(s, { cha: g }, before)}`, card: true });
      }
      case 'gacha': {
        if (!GACHA.shops.some((pl) => this.game.at(pos, pl))) return no('扭蛋机在宿舍区的超市里');
        if (s.today.gacha >= SEM_CAP.gacha) return no('今天的盲盒卖完了');
        if (!this.game.spend(acct, GACHA.price)) return no(`校园币不够（盲盒 ${GACHA.price} 币）`);
        const pool = GACHA.pool.flatMap((id) => (id === 'g_black_cat' ? [id] : [id, id, id]));
        const id = pool[Math.floor(Math.random() * pool.length)];
        const first = this.game.count(acct, id) === 0 && !this.game.found(acct, id);
        this.game.give(acct, id, 1);
        s.today.gacha += 1;
        return done({ toast: `盲盒开出了：${ITEM_BY_ID[id].name}${first ? '（新！）' : ''}`, sub: id === 'g_black_cat' ? '隐藏款！' : ITEM_BY_ID[id].desc });
      }
      case 'toy': {
        const d = ITEM_BY_ID[m.item];
        if (!d?.toy || !this.game.count(acct, m.item)) return no('包里没有这个');
        if (d.toy === 'plane') {
          this.game.take(acct, m.item, 1);
          if (s.today.plane) return done({ toast: '纸飞机飞出去了' });
          s.today.plane = true;
          const g = this.gain(s, 'cha', 2);
          return done({ toast: '纸飞机飞出去了，好远！', sub: this.xpText(s, { cha: g }, before) });
        }
        const w = this.weather()?.kind;
        if (placeDist(this.meta, 'stadium', pos.x, pos.y) > 40) return no('风筝要去田径场放');
        if (w === 'rain' || w === 'storm' || w === 'snow') return no('下雨天放不了风筝');
        if (s.today.kite) return { toast: '风筝飞得高高的' };
        s.today.kite = true;
        const g = this.gain(s, 'cha', 5);
        return done({ toast: '风筝飞起来了！', sub: this.xpText(s, { cha: g }, before) });
      }
      case 'read': {
        const d = ITEM_BY_ID[m.item];
        if (!d?.xp || !this.game.take(acct, m.item, 1)) return no('包里没有这个');
        const g = this.gain(s, d.xp[0], d.xp[1]);
        return done({ toast: `读完了${d.name}`, sub: this.xpText(s, { [d.xp[0]]: g }, before) });
      }
      case 'caught': {
        if (!PATROLLED.includes(m.b) || pos.b !== m.b || !isNight(t.sec) || this.often(acct, 'caught', 20_000)) return {};
        s.today.caught += 1;
        const lost = s.today.caught === 1 ? this.game.addCredit(acct, -1, 'caught', '熄灯后在楼里被保安发现') : 0;
        return done({ toast: '被保安请出了楼', sub: lost ? '信用 −1（今晚第一次）' : '下次躲着点手电筒' });
      }
      case 'graduate': {
        if (s.graduated) return no('你已经毕业啦');
        if (!this.game.at(pos, GRADUATE.place)) return no('毕业典礼在行政楼举行');
        const left = MYSTERIES.filter((q) => (s.myst[q.id] ?? 0) < q.steps.length).length;
        if (s.credits < GRADUATE.credits || left) return no('还不能毕业', `学分 ${s.credits} / ${GRADUATE.credits}${left ? ` · 七不思议还差 ${left} 个` : ''}`);
        s.graduated = true;
        s.title = '常信毕业生';
        this.game.give(acct, 'diploma', 1);
        const rep = this.game.addRep(acct, 20, 'graduate', '毕业典礼', false);
        return done({
          card: true, toast: '毕业快乐！', sub: `声望 +${rep} · 称号「常信毕业生」`,
          reveal: { title: '毕业典礼', tag: '常信奇妙学期', pages: [
            '行政楼前的台阶上摆了一张长桌。念到你的名字，你走上去，接过证书。',
            '你想起攒学分的那些钟点。想起熄灯后多出来的那一步，清晨湖上的水纹，半夜收音机里的声音。',
            '还有跟着一只黑猫走进林子的那个晚上，和奠基石后面的信。',
            '信盒里那半页空白，原来是留给今天的。',
            '学士帽抛起来的时候，你没有抬头看它落在哪儿。',
            '（获得：毕业证书 · 称号「常信毕业生」）',
          ] },
        });
      }
    }
    return {};
  }

  // ---------------------------------------------------------------------------------------------- pieces

  private atBench(pos: SemPos): boolean {
    if (pos.b !== 'sx_a') return false;
    const fl = this.interiors.floor('sx_a', pos.f);
    return !!fl?.items.some((it) => it.t === 'workbench' && Math.abs(it.x - pos.x) <= it.w / 2 + BENCH_NEAR && Math.abs(it.y - pos.y) <= it.d / 2 + BENCH_NEAR);
  }

  private search(acct: number, s: SemState, spot: string, pos: SemPos, done: (r: SemResult) => SemResult, no: (t: string, s?: string) => SemResult): SemResult {
    if (this.often(acct, 'search', 1200)) return {};
    let def: { name: string; loot: [string, number][] } | undefined;
    const parts = spot.split(':');
    if (parts[0] === 's' && !pos.b) {
      const st = this.meta.structures?.[Number(parts[1])];
      def = st ? SPOT_STRUCT[st.t] : undefined;
      if (!st || !def) return no('这里没什么好翻的');
      const half = Math.max(st.w ?? 1, st.d ?? 1) / 2;
      if (Math.hypot(st.x - pos.x, st.y - (st.d ?? 1) / 2 - pos.y) > SPOT_NEAR + half + 0.6) return no('走近一点再翻');
    } else if (parts[0] === 'i' && parts[1] === pos.b && Number(parts[2]) === pos.f) {
      const it = this.interiors.floor(parts[1], pos.f)?.items[Number(parts[3])];
      def = it ? SPOT_ITEM[it.t] : undefined;
      if (!it || !def) return no('这里没什么好翻的');
      if (Math.abs(it.x - pos.x) > it.w / 2 + SPOT_NEAR || Math.abs(it.y - pos.y) > it.d / 2 + SPOT_NEAR) return no('走近一点再翻');
    } else return no('这里没什么好翻的');
    if (s.today.spots.includes(spot)) return no(`这个${def.name}今天已经翻过了`, '明天再来看看');
    if (s.today.searches >= SEM_CAP.searches) return no('今天翻得够多了', '明天再来');
    s.today.spots.push(spot);
    s.today.searches += 1;
    if (Math.random() < 0.2) return done({ toast: `翻了翻${def.name}……什么也没有`, sub: `今天还能翻 ${SEM_CAP.searches - s.today.searches} 次` });
    const total = def.loot.reduce((a, [, w]) => a + w, 0);
    let r = Math.random() * total, got = def.loot[0][0];
    for (const [id, w] of def.loot) { r -= w; if (r <= 0) { got = id; break; } }
    this.game.give(acct, got, 1);
    return done({ toast: `从${def.name}里翻到了：${ITEM_BY_ID[got]?.name ?? got}`, sub: `今天还能翻 ${SEM_CAP.searches - s.today.searches} 次` });
  }

  private job(acct: number, s: SemState, m: Extract<SemMsg, { op: 'job' }>, pos: SemPos, done: (r: SemResult) => SemResult, no: (t: string, s?: string) => SemResult, before: Record<StatKey, number>): SemResult {
    const j = JOB_BY_ID[m.job];
    if (!j) return no('没有这份工作');
    const fail = (t: string, sub?: string): SemResult => ({ toast: t, sub, job: { job: j.id, ok: false } });
    if (!m.end) {
      if (!j.place.some((pl) => this.game.at(pos, pl))) return fail(`${j.name}要到工作的地方去`);
      const t = campusTime(this.clock());
      if (j.when && !j.when.includes(periodAt(t).key)) return fail(`${j.name}只在饭点招人`);
      if (j.need && statLevel(s.xp[j.need[0]]) < j.need[1]) return fail(`${j.name}要${STATS[j.need[0]].name} ${j.need[1]} 级`);
      if ((s.today.jobs[j.id] ?? 0) >= SEM_CAP.jobs) return fail(`今天的${j.name}班次排满了`, '明天再来');
      this.shifts.set(acct, { job: j.id, at: Date.now() });
      return { job: { job: j.id, ok: true } };
    }
    const sh = this.shifts.get(acct);
    if (!sh || sh.job !== j.id) return no('这一班没有开始过');
    const sec = (Date.now() - sh.at) / 1000;
    if (sec < JOB_SECONDS - 4) return no('还没到下班时间');
    const score = Math.max(0, Math.min(Math.floor(Number(m.score) || 0), jobMaxScore(sec)));
    const pay = jobPay(score);
    const result=inventoryTransaction(this.db,()=>{
      this.game.addCoins(acct, pay.coins);
      s.today.jobs[j.id] = (s.today.jobs[j.id] ?? 0) + 1;
      const gains: Partial<Record<StatKey, number>> = {};
      for (const k of j.stats) gains[k] = this.gain(s, k, pay.xp);
      const key=`work:${s.today.day}:${j.id}:${s.today.jobs[j.id]}`;
      const supplies=score>0?this.game.grantWorkSupplies(acct,j.id,key,this.clock()):{};
      return done({toast:`${j.name}下班了 · 得分 ${score}`,sub:[`校园币 +${pay.coins}`,this.xpText(s,gains,before),this.suppliesText(supplies)].filter(Boolean).join(' · ')});
    });
    this.shifts.delete(acct);
    return result;
  }

  private myst(acct: number, s: SemState, id: string, step: number, pos: SemPos, sec: number, done: (r: SemResult) => SemResult, no: (t: string, s?: string) => SemResult): SemResult {
    const m = MYST_BY_ID[id];
    if (!m) return {};
    const at = s.myst[id] ?? 0;
    if (!s.objectives?.includes(`myst:${id}`)) return no('请先在校园线索手账接取这条调查');
    if (step !== at || at >= m.steps.length) return {};
    const st = m.steps[step];
    const w = st.where;
    if ((w.b ?? null) !== pos.b || (w.b && (w.f ?? 0) !== pos.f) || Math.hypot(w.x - pos.x, w.y - pos.y) > w.r + MYST_SLACK) return {};
    if (st.when && !inWindow(sec, st.when)) return no('现在什么也没发生', `也许要换个时间来（${st.when[0]}–${st.when[1]}）`);
    for (const [it, n] of Object.entries(st.need?.items ?? {})) {
      if (this.game.count(acct, it) < n) return no(`好像还少了点什么：${ITEM_BY_ID[it]?.name ?? it}`);
    }
    if (st.need?.bonds && this.game.bondSum(acct) < st.need.bonds) return no('它警惕地看着你，不肯靠近', `和校园里的小动物再熟一点（亲密度合计 ${this.game.bondSum(acct)} / ${st.need.bonds}）`);
    if (st.need?.clear && ['rain', 'storm', 'snow', 'fog'].includes(this.weather()?.kind ?? 'clear')) return no('今晚天上全是云', '等一个晴朗的夜晚');
    for (const it of st.take ?? []) this.game.take(acct, it, 1);
    for (const it of st.give ?? []) this.game.give(acct, it, 1);
    s.myst[id] = step + 1;
    const pages = [...st.reveal];
    let card = false, sub: string | undefined;
    if (step + 1 === m.steps.length) {
      s.objectives = (s.objectives ?? []).filter(id => id !== `myst:${m.id}`);
      s.credits += m.reward.credits;
      const rep = this.game.addRep(acct, m.reward.rep, 'myst', m.title, false);
      const before = { ...s.xp };
      const gains: Partial<Record<StatKey, number>> = {};
      for (const [k, n] of Object.entries(m.reward.xp) as [StatKey, number][]) gains[k] = this.gain(s, k, n);
      if (m.reward.title) { s.title = m.reward.title; card = true; }
      const solved = MYSTERIES.filter((q) => (s.myst[q.id] ?? 0) >= q.steps.length).length;
      sub = `学分 +${m.reward.credits} · 声望 +${rep} · ${this.xpText(s, gains, before)}`;
      pages.push(`——七不思议之${'一二三四五六七'[m.no - 1]}「${m.title}」解开了！（${solved} / ${MYSTERIES.length}）  ${sub}`);
    }
    return done({ reveal: { title: m.title, tag: `七不思议 · 之${'一二三四五六七'[m.no - 1]}`, pages, myst: m.id, step }, toast: step + 1 === m.steps.length ? `「${m.title}」解开了！` : undefined, sub, card });
  }
}

/** For tests: SEM_CLOCK=HH:MM puts the campus clock at that time of today (it runs on from there). */
export function semClock(): () => number {
  const want = process.env.SEM_CLOCK;
  if (!want || !/^\d{1,2}:\d{2}$/.test(want)) return () => Date.now();
  const offset = (hm(want) - campusTime(Date.now()).sec) * 1000;
  return () => Date.now() + offset;
}
