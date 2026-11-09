import { JOB_NAMES, achievements, type ExploreProgress, type ExploreStat, type CampusLabel, type NpcDef, type World } from '@cziu/shared';
import { byId } from '../hud';
import { openPanel } from './Panels';

// ------------------------------------------------------------------------------------------------ stats

const STATS_KEY = 'cziu.stats';
type StatKey = ExploreStat;

/** Per-browser play statistics for the archive's achievements (saved every few seconds). */
class Stats {
  account: number | null = null;
  onSave: (progress: ExploreProgress) => void = () => {};
  private key = STATS_KEY;
  private v: Partial<Record<StatKey, number>> = {};
  private dirty = false;
  /** label id → first visit (ms) */
  seen: Record<string, number> = {};
  /** NPC id → name · tag (people talked to) */
  met: Record<string, string> = {};

  constructor() {
    try {
      const j = JSON.parse(localStorage.getItem(STATS_KEY) ?? '{}');
      this.v = j.v ?? {};
      this.seen = j.seen ?? {};
      this.met = j.met ?? {};
    } catch { /* private mode / bad data */ }
    setInterval(() => this.flush(), 5000);
    addEventListener('pagehide', () => this.flush());
  }

  get(k: StatKey): number {
    return this.v[k] ?? 0;
  }

  snapshot(): ExploreProgress { return { v: { ...this.v }, seen: { ...this.seen }, met: { ...this.met } }; }

  bind(acct: number | null, server?: ExploreProgress) {
    if (acct === this.account) return;
    try { localStorage.setItem(this.key, JSON.stringify(this.snapshot())); } catch { /* private mode */ }
    this.account = acct;
    this.key = acct ? `${STATS_KEY}.${acct}` : STATS_KEY;
    let local: ExploreProgress = { v: {}, seen: {}, met: {} };
    try {
      local = JSON.parse(localStorage.getItem(this.key) ?? '{}');
      if (acct && !localStorage.getItem(`${STATS_KEY}.owner`)) {
        local = JSON.parse(localStorage.getItem(STATS_KEY) ?? '{}');
        localStorage.setItem(`${STATS_KEY}.owner`, String(acct));
      }
    } catch { /* private mode */ }
    this.v = { ...local.v };
    for (const [k, n] of Object.entries(server?.v ?? {}) as [StatKey, number][]) this.v[k] = k === 'lapBest' && n > 0 ? Math.min(this.v[k] || Infinity, n) : Math.max(this.v[k] ?? 0, n);
    this.seen = { ...local.seen, ...server?.seen };
    this.met = { ...local.met, ...server?.met };
    this.dirty = true;
  }

  merge(server: ExploreProgress) {
    for (const [k, n] of Object.entries(server.v) as [StatKey, number][]) this.v[k] = k === 'lapBest' && n > 0 ? Math.min(this.v[k] || Infinity, n) : Math.max(this.v[k] ?? 0, n);
    this.seen = { ...this.seen, ...server.seen }; this.met = { ...this.met, ...server.met };
  }

  add(k: StatKey, n = 1) {
    this.v[k] = this.get(k) + n;
    this.dirty = true;
  }

  max(k: StatKey, n: number) {
    if (n > this.get(k)) { this.v[k] = n; this.dirty = true; }
  }

  /** Smallest positive value (a best lap time). */
  min(k: StatKey, n: number) {
    if (!this.get(k) || n < this.get(k)) { this.v[k] = n; this.dirty = true; }
  }

  visit(id: string) {
    if (this.seen[id]) return;
    this.seen[id] = Date.now();
    this.dirty = true;
  }

  meet(d: NpcDef) {
    if (this.met[d.id]) return;
    this.met[d.id] = `${d.name} · ${d.tag}`;
    this.dirty = true;
  }

  private flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const progress = this.snapshot();
    try { localStorage.setItem(this.key, JSON.stringify(progress)); } catch { /* private mode */ }
    if (this.account) this.onSave(progress);
  }
}

export const stats = new Stats();

// ------------------------------------------------------------------------------------------------ the book

const CAT_ORDER = ['teach', 'lab', 'library', 'admin', 'dining', 'dorm', 'shop', 'service', 'sport', 'landscape', 'gate', 'bridge'];
const CAT_NAME: Record<string, string> = {
  teach: '教学', lab: '实训', library: '图书馆', admin: '行政', dorm: '宿舍', dining: '餐饮', sport: '运动',
  shop: '商业', service: '服务', landscape: '景观', gate: '校门', bridge: '桥',
};

interface BookHooks {
  /** 第八批: the 动物图鉴 page */
  animals(): Node[];
  world: World;
  colors: Record<string, string>;
  openLabel(l: CampusLabel): void;
  people(): NpcDef[];
  /** stamps collected / total, and the passport page itself */
  passport(): { got: number; total: number; nodes: Node[] };
  online(): number;
  plants(): Record<string, number>;
}

const fmtLap = (ms: number) => `${Math.floor(ms / 60000)}:${((ms / 1000) % 60).toFixed(1).padStart(4, '0')}`;

const TABS = ['楼宇图鉴', '动物图鉴', '人物', '打卡护照', '成就', '校园数据'] as const;

/**
 * 校园档案 (策划案 §3.2, M3): a clipboard with paper tabs — building directory (seen ones in ink, the rest
 * pencilled), people, the passport, achievements and campus numbers. Tab or the toolbar opens it.
 */
export class Book {
  private tab: (typeof TABS)[number] = '楼宇图鉴';

  constructor(private readonly h: BookHooks) {
    byId('tb-book').addEventListener('click', () => this.toggle());
    byId('book-close').addEventListener('click', () => this.toggle(false));
    const tabs = byId('book-tabs');
    for (const t of TABS) {
      const b = document.createElement('button');
      b.className = 'tab';
      b.textContent = t;
      b.addEventListener('click', () => { this.tab = t; this.render(); });
      tabs.append(b);
    }
  }

  get open(): boolean {
    return !byId('book').hidden;
  }

  /** Open on a tab. */
  show(tab: (typeof TABS)[number]) {
    this.tab = tab;
    this.toggle(true);
  }

  toggle(show?: boolean) {
    const el = byId('book');
    el.hidden = show === undefined ? !el.hidden : !show;
    if (!el.hidden) { openPanel(el); this.render(); }
  }

  private render() {
    byId('book-tabs').querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.textContent === this.tab));
    const body = byId('book-body');
    body.scrollTop = 0;
    const nodes = this.tab === '楼宇图鉴' ? this.directory() : this.tab === '动物图鉴' ? this.h.animals() : this.tab === '人物' ? this.people()
      : this.tab === '打卡护照' ? this.h.passport().nodes : this.tab === '成就' ? this.achievements() : this.numbers();
    body.replaceChildren(...nodes);
    const seen = this.places().filter((l) => stats.seen[l.id]).length;
    byId('book-tag').textContent = `去过 ${seen}/${this.places().length}`;
  }

  private places(): CampusLabel[] {
    return this.h.world.meta.labels.filter((l) => l.kind !== 'utility' && CAT_ORDER.includes(l.category));
  }

  private directory(): Node[] {
    const out: Node[] = [];
    const hint = document.createElement('div');
    hint.className = 'dim';
    hint.textContent = '走到楼宇或地标旁边就算「去过」。点名字打开它的卡片，可以导航或传送过去。';
    out.push(hint);
    for (const cat of CAT_ORDER) {
      const ls = this.places().filter((l) => l.category === cat);
      if (!ls.length) continue;
      const g = document.createElement('div');
      g.className = 'group';
      const h = document.createElement('h4');
      h.textContent = `${CAT_NAME[cat]} · ${ls.filter((l) => stats.seen[l.id]).length}/${ls.length}`;
      const grid = document.createElement('div');
      grid.className = 'entries';
      for (const l of ls) {
        const e = document.createElement('div');
        e.className = `entry${stats.seen[l.id] ? ' seen' : ''}`;
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = this.h.colors[l.category] ?? '#fff';
        const n = document.createElement('span');
        n.className = 'n';
        n.textContent = l.name;
        e.append(dot, n);
        e.title = stats.seen[l.id] ? `${new Date(stats.seen[l.id]).toLocaleDateString('zh-CN')} 第一次来` : '还没去过';
        e.addEventListener('click', () => { this.toggle(false); this.h.openLabel(l); });
        grid.append(e);
      }
      g.append(h, grid);
      out.push(g);
    }
    return out;
  }

  private people(): Node[] {
    const ppl = this.h.people();
    const byJob = new Map<string, number>();
    for (const p of ppl) byJob.set(JOB_NAMES[p.job], (byJob.get(JOB_NAMES[p.job]) ?? 0) + 1);
    const g = document.createElement('div');
    g.className = 'group';
    const h = document.createElement('h4');
    h.textContent = `校园里的人 · ${ppl.length} 位（按作息表行动）`;
    g.append(h, ...[...byJob].map(([k, n]) => stat(k, `${n} 人`)), stat('在线的同学', `${this.h.online()} 人`));
    const m = document.createElement('div');
    m.className = 'group';
    const mh = document.createElement('h4');
    const met = Object.values(stats.met);
    mh.textContent = `说过话的人 · ${met.length}`;
    m.append(mh);
    if (!met.length) m.append(Object.assign(document.createElement('div'), { className: 'dim', textContent: '走到 NPC 旁边按 E，或者点一下他们，就能聊两句。' }));
    const grid = document.createElement('div');
    grid.className = 'entries';
    for (const s of met.slice(-120).reverse()) {
      const e = document.createElement('div');
      e.className = 'entry seen';
      e.textContent = s;
      grid.append(e);
    }
    m.append(grid);
    return [g, m];
  }

  private achievements(): Node[] {
    const pass = this.h.passport();
    const list = achievements(stats.snapshot(), pass.got, pass.total, this.places().map(l => l.id));
    const got = list.filter(a => a.done).length;
    const head = document.createElement('div');
    head.className = 'dim';
    head.textContent = `已获得 ${got}/${list.length}（${stats.account ? '记录已关联账号，自动同步' : '游客记录暂存在本机'}）`;
    return [head, ...list.map(({ mark: m, name, done: ok, how }) => {
      const e = document.createElement('div');
      e.className = `ach${ok ? ' got' : ''}`;
      const medal = document.createElement('div');
      medal.className = 'medal';
      medal.textContent = m;
      const t = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = name;
      const d = document.createElement('div');
      d.className = 'dim';
      d.textContent = how;
      t.append(b, d);
      e.append(medal, t);
      return e;
    })];
  }

  private numbers(): Node[] {
    const m = this.h.world.meta;
    const props = new Map<string, number>();
    for (const p of m.props ?? []) props.set(p.t, (props.get(p.t) ?? 0) + 1);
    const roadKm = m.roads.filter((r) => r.campus).reduce((s, r) => s + r.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]), 0), 0) / 1000;
    const plants = this.h.plants();
    const trees = Object.entries(plants).filter(([k]) => k.startsWith('tree:')).reduce((s, [, n]) => s + n, 0);
    const g = document.createElement('div');
    g.className = 'group';
    const h = document.createElement('h4');
    h.textContent = '按 1:1 比例画出来的校园';
    g.append(
      h,
      stat('地图范围', `${Math.round(m.grid.width * m.grid.cell)} × ${Math.round(m.grid.height * m.grid.cell)} m`),
      stat('楼宇', `${m.buildings.filter((b) => b.cat !== 'outer').length} 栋`),
      stat('校内道路', `${roadKm.toFixed(1)} km`),
      stat('斑马线', `${m.crossings.length} 处`),
      stat('乔木', `${trees} 棵`),
      stat('灌木 / 花坛', `${Object.values(plants).reduce((a, b) => a + b, 0) - trees} 丛`),
      stat('路灯', `${props.get('lamp') ?? 0} 盏`),
      stat('长椅', `${props.get('bench') ?? 0} 张`),
      stat('共享单车', `${props.get('bike') ?? 0} 辆`),
      stat('停着的汽车', `${props.get('car') ?? 0} 辆`),
      stat('画线车位', `${m.stalls?.length ?? 0} 个`),
    );
    const me = document.createElement('div');
    me.className = 'group';
    const mh = document.createElement('h4');
    mh.textContent = '我在常信';
    me.append(
      mh,
      stat('走过', `${(stats.get('walkM') / 1000).toFixed(2)} km`),
      stat('骑车', `${(stats.get('rideM') / 1000).toFixed(2)} km · ${stats.get('rides')} 次`),
      stat('跑圈', `${stats.get('laps')} 圈${stats.get('lapBest') ? ` · 最好 ${fmtLap(stats.get('lapBest'))}` : ''}`),
      stat('打水漂', `${stats.get('skips')} 次 · 最多 ${stats.get('skipBest')} 个`),
      stat('来过', `${stats.get('visits')} 次`),
    );
    return [g, me];
  }
}

function stat(k: string, v: string): HTMLElement {
  const r = document.createElement('div');
  r.className = 'stat';
  const a = document.createElement('span');
  a.textContent = k;
  const b = document.createElement('span');
  b.textContent = v;
  r.append(a, b);
  return r;
}
