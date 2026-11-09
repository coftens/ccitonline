/**
 * Deterministic NPCs. A person's position is a pure function of (population seed, Beijing time, regime,
 * route table), so every client computes the same crowd and the server never simulates anyone.
 *
 * The route table (public/campus/npc.json) is built offline by apps/server/scripts/npc-routes.ts: places
 * (building doors, squares, gates, the track) and a walking route between every pair of them.
 */
import { BELLS, DAY, hm, type CampusTime } from './schedule';

export interface NpcNode {
  id: string;
  name: string;
  /** dorm teach lab dining library admin shop service gym gate square stadium court lake */
  kind: string;
  x: number;
  y: number;
  /** a building door: people standing here go in (hidden) */
  inside: boolean;
  /** outward direction of the door / facing of the place (queues form along it) */
  nx: number;
  ny: number;
  /** fixed standing spots (flat x,y,…): guards beside the gate houses */
  posts?: number[];
}

export interface NpcData {
  nodes: NpcNode[];
  /** "i-j" (i < j) → flat polyline x0,y0,x1,y1,… from node i to node j */
  routes: Record<string, number[]>;
  /** running loop (inner lane of the track), flat closed polyline */
  track: number[];
  /** node ids the night guard walks in a loop */
  patrol: string[];
}

// -------------------------------------------------------------------------------------------- routes

export class Route {
  readonly cum: Float32Array;
  readonly len: number;

  constructor(readonly pts: Float32Array) {
    const n = pts.length / 2;
    this.cum = new Float32Array(n);
    for (let i = 1; i < n; i++)
      this.cum[i] = this.cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    this.len = this.cum[n - 1] ?? 0;
  }

  /** Point at distance d along the route, with the direction of travel there. */
  at(d: number, out: { x: number; y: number; dx: number; dy: number }) {
    const { pts, cum } = this;
    const n = cum.length;
    if (n === 1 || d <= 0) {
      out.x = pts[0]; out.y = pts[1];
      out.dx = n > 1 ? pts[2] - pts[0] : 0; out.dy = n > 1 ? pts[3] - pts[1] : 1;
      return out;
    }
    if (d >= this.len) {
      out.x = pts[2 * n - 2]; out.y = pts[2 * n - 1];
      out.dx = pts[2 * n - 2] - pts[2 * n - 4]; out.dy = pts[2 * n - 1] - pts[2 * n - 3];
      return out;
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= d) lo = m; else hi = m;
    }
    const t = (d - cum[lo]) / (cum[hi] - cum[lo] || 1);
    out.dx = pts[2 * hi] - pts[2 * lo];
    out.dy = pts[2 * hi + 1] - pts[2 * lo + 1];
    out.x = pts[2 * lo] + out.dx * t;
    out.y = pts[2 * lo + 1] + out.dy * t;
    return out;
  }

  static line(ax: number, ay: number, bx: number, by: number): Route {
    return new Route(new Float32Array([ax, ay, bx, by]));
  }
}

export class RouteBook {
  readonly nodes: NpcNode[];
  readonly track: Route | null;
  readonly patrol: number[];
  private readonly byId = new Map<string, number>();
  private readonly cache = new Map<number, Route | null>();

  constructor(private readonly data: NpcData) {
    this.nodes = data.nodes;
    data.nodes.forEach((n, i) => this.byId.set(n.id, i));
    this.track = data.track.length >= 4 ? new Route(new Float32Array(data.track)) : null;
    this.patrol = data.patrol.map((id) => this.byId.get(id)).filter((i): i is number => i !== undefined);
  }

  idx(id: string): number {
    return this.byId.get(id) ?? -1;
  }

  ofKind(...kinds: string[]): number[] {
    const out: number[] = [];
    this.nodes.forEach((n, i) => kinds.includes(n.kind) && out.push(i));
    return out;
  }

  get(a: number, b: number): Route | null {
    const key = a * 4096 + b;
    let r = this.cache.get(key);
    if (r !== undefined) return r;
    if (a === b) r = Route.line(this.nodes[a].x, this.nodes[a].y, this.nodes[a].x, this.nodes[a].y);
    else {
      const flat = this.data.routes[a < b ? `${a}-${b}` : `${b}-${a}`];
      if (!flat) r = null;
      else {
        const pts = new Float32Array(flat);
        if (a > b) {
          // reverse the point order
          const n = pts.length / 2;
          for (let i = 0; i < n / 2; i++) {
            const j = n - 1 - i;
            [pts[2 * i], pts[2 * j]] = [pts[2 * j], pts[2 * i]];
            [pts[2 * i + 1], pts[2 * j + 1]] = [pts[2 * j + 1], pts[2 * i + 1]];
          }
        }
        r = new Route(pts);
      }
    }
    this.cache.set(key, r);
    return r;
  }

  nearest(from: number, among: number[]): number {
    const a = this.nodes[from];
    let best = among[0], bd = Infinity;
    for (const i of among) {
      const d = Math.hypot(this.nodes[i].x - a.x, this.nodes[i].y - a.y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
}

// -------------------------------------------------------------------------------------------- people

export type NpcJob = 'student' | 'teacher' | 'guard' | 'patrol' | 'cleaner' | 'chef' | 'warden' | 'courier';

export const JOB_NAMES: Record<NpcJob, string> = {
  student: '学生', teacher: '老师', guard: '保安', patrol: '保安', cleaner: '保洁阿姨', chef: '食堂师傅', warden: '宿管阿姨', courier: '快递小哥',
};

export interface NpcDef {
  id: number;
  job: NpcJob;
  seed: number;
  name: string;
  /** major (students) or post */
  tag: string;
  /** appearance seed for students and teachers */
  look: number;
  /** dorm / office / post node */
  home: number;
  /** main class building / workplace */
  work: number;
  /** second class building */
  alt: number;
  canteen: number;
  sporty: boolean;
  bookish: boolean;
  /** which post / spot among colleagues at the same place */
  slot: number;
}

export function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURNAMES = '王李张刘陈杨赵黄周吴徐孙朱马胡郭何林高罗郑梁谢宋唐许韩冯邓曹彭曾萧田董潘袁蔡蒋余于杜叶程魏苏吕丁任沈姚卢钱汪陆金邹';
const GIVEN = '子涵浩然宇轩欣怡梓萱思远佳琪俊杰雨桐一诺嘉怡晨阳志强婷婷文博明轩静雯天佑若曦泽宇可馨晓东海洋丽娜家豪诗涵逸飞紫琳';
const MAJORS = [
  '软件技术', '计算机网络技术', '物联网应用技术', '大数据技术', '云计算技术应用', '人工智能技术应用', '信息安全技术应用',
  '数字媒体技术', '电子商务', '现代通信技术', '工业机器人技术', '机电一体化技术', '电子信息工程技术', '会计信息管理',
  '动漫制作技术', '移动应用开发',
];
const GRADES = ['大一', '大二', '大三'];

function chineseName(r: () => number): string {
  const s = SURNAMES[Math.floor(r() * SURNAMES.length)];
  const g = Math.floor(r() * (GIVEN.length / 2)) * 2;
  return r() < 0.3 ? s + GIVEN[g] : s + GIVEN.slice(g, g + 2);
}

/** The whole cast, the same on every client. */
export function makePopulation(book: RouteBook, students = 1000): NpcDef[] {
  const r = mulberry32(20260901);
  const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)];
  const dorms = book.ofKind('dorm'), rooms = book.ofKind('teach', 'lab'), canteens = book.ofKind('dining');
  const offices = book.ofKind('admin', 'teach', 'lab', 'library'), gates = book.ofKind('gate');
  const out: NpcDef[] = [];
  const add = (job: NpcJob, home: number, work: number, extra: Partial<NpcDef> = {}) => {
    const id = out.length;
    out.push({
      id, job, seed: Math.floor(r() * 2 ** 31), name: chineseName(r), tag: JOB_NAMES[job], look: 1 + Math.floor(r() * 999998),
      home, work, alt: work, canteen: canteens[0] ?? home, sporty: false, bookish: false, slot: 0, ...extra,
    });
  };
  if (!dorms.length || !rooms.length || !canteens.length) return out;
  for (let i = 0; i < students; i++) {
    const home = pick(dorms);
    const near = book.nearest(home, canteens);
    add('student', home, pick(rooms), {
      alt: pick(rooms), canteen: r() < 0.7 ? near : pick(canteens),
      sporty: r() < 0.3, bookish: r() < 0.25, tag: `${pick(MAJORS)} · ${pick(GRADES)}`,
    });
  }
  for (let i = 0; i < 40; i++) add('teacher', pick(gates), pick(offices), { canteen: pick(canteens), tag: '老师' });
  // two guards at each gate by day, two patrols by night
  for (const g of gates) for (let k = 0; k < 2; k++) add('guard', g, g, { tag: `保安 · ${book.nodes[g].name}`, slot: k });
  for (let k = 0; k < 2; k++) add('patrol', gates[k % gates.length], gates[k % gates.length], { tag: '保安 · 夜间巡逻' });
  const squares = book.ofKind('square');
  for (let k = 0; k < 6 && squares.length; k++) add('cleaner', squares[(k * 3) % squares.length], squares[(k * 3) % squares.length]);
  for (const c of canteens) add('chef', c, c, { tag: `食堂师傅 · ${book.nodes[c].name}`, slot: 1 });
  for (let k = 0; k < Math.min(5, dorms.length); k++) {
    const d = dorms[Math.floor((k * dorms.length) / Math.min(5, dorms.length))];
    add('warden', d, d, { tag: `宿管 · ${book.nodes[d].name}` });
  }
  for (const e of book.ofKind('service').filter((i) => book.nodes[i].id.startsWith('express'))) add('courier', e, e);
  return out;
}

// -------------------------------------------------------------------------------------------- plans

type Seg =
  | { k: 'stay'; t0: number; t1: number; node: number; x: number; y: number; vis: boolean; dir: number; pose: number; what: string }
  | { k: 'walk'; t0: number; t1: number; route: Route; node: number; run: boolean; what: string }
  | { k: 'pace'; t0: number; t1: number; route: Route; d1: number; speed: number; node: number; what: string }
  | { k: 'loop'; t0: number; t1: number; route: Route; speed: number; phase: number; node: number; what: string };

export interface NpcState {
  x: number;
  y: number;
  /** DIRS index: 0 down, 1 left, 2 right, 3 up */
  dir: number;
  moving: boolean;
  run: boolean;
  vis: boolean;
  /** 0 standing, 1 sitting */
  pose: number;
  /** current activity, for the card */
  what: string;
  /** node the person is at or heading to */
  node: number;
}

const dirOf = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0);

/** Builds one person's day as a list of stays and walks. */
class Plan {
  segs: Seg[] = [];
  t = 0;
  x: number;
  y: number;
  /** at the node's point (false while standing at a spot near it) */
  onNode = true;

  constructor(
    private readonly book: RouteBook,
    private readonly free: (x: number, y: number) => boolean,
    private readonly r: () => number,
    public at: number,
  ) {
    this.x = book.nodes[at].x;
    this.y = book.nodes[at].y;
  }

  private node(i = this.at) {
    return this.book.nodes[i];
  }

  /** Hidden inside (or out of campus) until `until`. */
  hide(until: number, what: string) {
    this.back();
    const t1 = Math.max(until, this.t + 60);
    this.segs.push({ k: 'stay', t0: this.t, t1, node: this.at, x: this.x, y: this.y, vis: false, dir: 0, pose: 0, what });
    this.t = t1;
  }

  /** Visible at a spot near the current node (queue at a door, loitering on a square) until `until`. */
  linger(until: number, what: string, radius = 6, pose = 0) {
    const n = this.node();
    let sx = n.x, sy = n.y;
    for (let k = 0; k < 8; k++) {
      // doors: in front of the door along its normal; squares: anywhere around
      const a = n.inside ? 1.5 + this.r() * radius : this.r() * radius;
      const b = (this.r() - 0.5) * radius * (n.inside ? 1.2 : 2);
      const x = n.inside ? n.x + n.nx * a - n.ny * b : n.x + (this.r() - 0.5) * 2 * radius;
      const y = n.inside ? n.y + n.ny * a + n.nx * b : n.y + (this.r() - 0.5) * 2 * radius;
      if (this.free(x, y)) { sx = x; sy = y; break; }
    }
    this.step(sx, sy);
    const t1 = Math.max(until, this.t + 60);
    const dir = n.inside ? dirOf(-n.nx, -n.ny) : Math.floor(this.r() * 4);
    this.segs.push({ k: 'stay', t0: this.t, t1, node: this.at, x: sx, y: sy, vis: true, dir, pose, what });
    this.t = t1;
    this.onNode = false;
  }

  /** Stand still at an exact point (guards, chefs) until `until`. */
  post(x: number, y: number, dir: number, until: number, what: string, pose = 0) {
    this.step(x, y);
    const t1 = Math.max(until, this.t + 60);
    this.segs.push({ k: 'stay', t0: this.t, t1, node: this.at, x, y, vis: true, dir, pose, what });
    this.t = t1;
    this.onNode = false;
  }

  /** Short straight walk to (x, y). */
  private step(x: number, y: number) {
    const L = Math.hypot(x - this.x, y - this.y);
    if (L > 0.3) {
      const t1 = this.t + L / 1.1;
      this.segs.push({ k: 'walk', t0: this.t, t1, route: Route.line(this.x, this.y, x, y), node: this.at, run: false, what: '' });
      this.t = t1;
    }
    this.x = x; this.y = y;
  }

  /** Return from a spot to the node's own point. */
  private back() {
    if (!this.onNode) {
      const n = this.node();
      this.step(n.x, n.y);
      this.onNode = true;
    }
  }

  go(to: number, what: string, speed = 1.3, run = false) {
    if (to === this.at) return this.back();
    this.back();
    const route = this.book.get(this.at, to);
    if (!route) return;
    const t1 = this.t + route.len / speed;
    this.segs.push({ k: 'walk', t0: this.t, t1, route, node: to, run, what });
    this.t = t1;
    this.at = to;
    this.x = this.node(to).x;
    this.y = this.node(to).y;
  }

  /** Laps of a closed loop starting at its nearest point. */
  laps(route: Route, until: number, speed: number, what: string) {
    if (until <= this.t) return;
    // join the loop at its first point
    this.step(route.pts[0], route.pts[1]);
    this.segs.push({ k: 'loop', t0: this.t, t1: until, route, speed, phase: 0, node: this.at, what });
    this.t = until;
    this.step(this.node().x, this.node().y);
    this.onNode = true;
  }

  /** Back and forth along the first `d1` metres of a route (sweeping). */
  pace(route: Route, d1: number, until: number, what: string, speed = 0.45) {
    if (until <= this.t) return;
    this.back();
    this.segs.push({ k: 'pace', t0: this.t, t1: until, route, d1: Math.min(d1, route.len), speed, node: this.at, what });
    this.t = until;
  }
}

const rnd = (r: () => number, a: number, b: number) => a + r() * (b - a);
const M = 60;

function planStudent(p: Plan, d: NpcDef, r: () => number, t: CampusTime, book: RouteBook) {
  const name = (i: number) => book.nodes[i].name;
  const outdoor = book.ofKind('square', 'lake');
  const shops = book.ofKind('shop', 'service');
  const library = book.ofKind('library')[0] ?? d.work;
  const stadium = book.ofKind('stadium')[0];
  const courts = book.ofKind('court');
  const gates = book.ofKind('gate');
  const walk = rnd(r, 1.15, 1.5);
  const meal = (from: number, len: number, label: string) => {
    p.go(d.canteen, `去${name(d.canteen)}吃${label}`, walk * 1.1);
    // a few minutes in the queue outside at peak times, then inside
    if (r() < 0.6) p.linger(Math.max(p.t, from) + rnd(r, 1, 4) * M, `在${name(d.canteen)}门口排队`, 5);
    p.hide(Math.max(p.t, from) + len, `在${name(d.canteen)}吃${label}`);
  };

  if (t.weekend) {
    p.hide(hm('08:00') + rnd(r, 0, 150) * M, '周末睡懒觉');
    if (r() < 0.7) meal(p.t, rnd(r, 15, 30) * M, '早午饭');
    const x = r();
    if (x < 0.3 && gates.length) {
      // a day out
      p.go(gates[Math.floor(r() * gates.length)], '出校门玩');
      p.hide(hm('16:00') + rnd(r, 0, 300) * M, '出校玩了');
    } else if (x < 0.55) {
      p.go(library, `去${name(library)}`);
      p.hide(hm('16:30') + rnd(r, 0, 60) * M, `在${name(library)}看书`);
    } else if (x < 0.75 && outdoor.length) {
      const o = outdoor[Math.floor(r() * outdoor.length)];
      p.go(o, `去${name(o)}`);
      p.linger(p.t + rnd(r, 20, 70) * M, `在${name(o)}晒太阳`, 7, r() < 0.3 ? 1 : 0);
      p.go(d.home, '回宿舍');
      p.hide(hm('17:00') + rnd(r, 0, 40) * M, '在宿舍打游戏');
    } else p.hide(hm('17:00') + rnd(r, 0, 60) * M, '在宿舍追剧');
  } else {
    p.hide(hm('06:50') + rnd(r, 0, 45) * M, '在宿舍睡觉');
    if (r() < 0.55) meal(p.t, rnd(r, 10, 20) * M, '早饭');
    const morningSwitch = r() < 0.3;
    p.go(d.work, `去${name(d.work)}上课`, walk * 1.1);
    if (morningSwitch) {
      p.hide(BELLS[1][1] + rnd(r, 0, 4) * M, `在${name(d.work)}上课`);
      p.go(d.alt, `课间换教室，去${name(d.alt)}`, walk * 1.15);
      p.hide(BELLS[3][1] + rnd(r, 0, 5) * M, `在${name(d.alt)}上课`);
    } else p.hide(BELLS[3][1] + rnd(r, 0, 5) * M, `在${name(d.work)}上课`);
    meal(p.t, rnd(r, 20, 35) * M, '午饭');
    if (r() < 0.25 && shops.length) {
      const s = shops[Math.floor(r() * shops.length)];
      p.go(s, `去${name(s)}`);
      p.hide(p.t + rnd(r, 4, 12) * M, `在${name(s)}`);
    }
    const nap = r();
    if (nap < 0.6) {
      p.go(d.home, '回宿舍午休');
      p.hide(hm('13:05') + rnd(r, 0, 12) * M, '在宿舍午睡');
    } else if (nap < 0.8 || !outdoor.length) {
      p.go(library, `去${name(library)}`);
      p.hide(hm('13:15') + rnd(r, 0, 5) * M, `在${name(library)}午休`);
    } else {
      const o = outdoor[Math.floor(r() * outdoor.length)];
      p.go(o, `去${name(o)}`);
      p.linger(hm('13:12') + rnd(r, 0, 6) * M, `在${name(o)}发呆`, 7, r() < 0.4 ? 1 : 0);
    }
    if (r() < 0.75) {
      const room = r() < 0.5 ? d.work : d.alt;
      p.go(room, `去${name(room)}上课`, walk * 1.1);
      p.hide(BELLS[7][1] + rnd(r, 0, 5) * M, `在${name(room)}上课`);
    } else {
      p.go(library, `去${name(library)}`);
      p.hide(hm('16:40') + rnd(r, 0, 30) * M, `在${name(library)}写作业`);
    }
  }
  // evening: sport, dinner, study, a walk, back by lights-out
  if (d.sporty && r() < 0.7) {
    if (stadium !== undefined && book.track && r() < 0.55) {
      p.go(stadium, '去田径场跑步');
      p.laps(book.track, p.t + rnd(r, 20, 45) * M, rnd(r, 2.4, 3.3), '在田径场跑步');
    } else if (courts.length) {
      const c = courts[Math.floor(r() * courts.length)];
      p.go(c, `去${name(c)}打球`);
      p.linger(p.t + rnd(r, 30, 70) * M, `在${name(c)}打球`, 9);
    }
  }
  meal(Math.max(p.t, hm('17:05')), rnd(r, 18, 30) * M, '晚饭');
  // an evening out: a stroll, a night run or an errand (before or after the evening block)
  const outing = () => {
    const x = r();
    if (x < 0.55 && outdoor.length) {
      const o = outdoor[Math.floor(r() * outdoor.length)];
      p.go(o, `去${name(o)}散步`, walk * 0.85);
      p.linger(p.t + rnd(r, 15, 50) * M, `在${name(o)}散步`, 9, r() < 0.3 ? 1 : 0);
    } else if (x < 0.75 && stadium !== undefined && book.track) {
      p.go(stadium, '去夜跑');
      p.laps(book.track, Math.min(hm('22:00'), p.t + rnd(r, 20, 45) * M), rnd(r, 2.3, 3.2), '在田径场夜跑');
    } else if (shops.length) {
      const s = shops[Math.floor(r() * shops.length)];
      p.go(s, `去${name(s)}`);
      p.hide(p.t + rnd(r, 5, 15) * M, `在${name(s)}`);
    }
  };
  const eve = r();
  if (eve < (d.bookish ? 0.65 : 0.3)) {
    const room = r() < 0.5 ? library : d.work;
    p.go(room, `去${name(room)}晚自习`);
    p.hide(hm('20:30') + rnd(r, 0, 10) * M, `在${name(room)}晚自习`);
  } else if (eve < 0.6) {
    p.go(d.home, '回宿舍');
    p.hide(hm('18:40') + rnd(r, 0, 110) * M, '在宿舍');
  } else outing();
  if (r() < 0.55 && p.t < hm('21:40')) outing();
  if (p.t < hm('22:25')) p.go(d.home, '回宿舍', walk);
  p.hide(DAY + 60, '在宿舍睡觉');
}

function planTeacher(p: Plan, d: NpcDef, r: () => number, t: CampusTime, book: RouteBook) {
  const name = (i: number) => book.nodes[i].name;
  if (t.weekend) return p.hide(DAY + 60, '周末休息');
  p.hide(hm('07:30') + rnd(r, 0, 45) * M, '还没到学校');
  p.go(d.work, `去${name(d.work)}上班`, rnd(r, 1.1, 1.4));
  p.hide(hm('11:40') + rnd(r, 0, 15) * M, `在${name(d.work)}办公`);
  p.go(d.canteen, `去${name(d.canteen)}吃午饭`);
  p.hide(p.t + rnd(r, 20, 35) * M, `在${name(d.canteen)}吃午饭`);
  p.go(d.work, `回${name(d.work)}`);
  p.hide(hm('17:00') + rnd(r, 0, 60) * M, `在${name(d.work)}办公`);
  p.go(d.home, '下班回家');
  p.hide(DAY + 60, '下班了');
}

function planWorker(p: Plan, d: NpcDef, r: () => number, book: RouteBook) {
  const n = book.nodes[d.home];
  // fixed post: a listed spot (gate houses), else a little in front of the door, beside it
  const side = (d.slot % 2 ? 1 : -1) * (1.8 + (d.seed % 3) * 0.5);
  let px = n.x + n.nx * 2 - n.ny * side, py = n.y + n.ny * 2 + n.nx * side;
  let face = dirOf(n.nx, n.ny);
  if (n.posts && n.posts.length >= 2) {
    const count = n.posts.length / 2, k = (d.slot % count) * 2;
    px = n.posts[k]; py = n.posts[k + 1];
    // face the road through the gate; a second guard at a single gate house stands a step closer to it
    face = px < n.x ? 2 : 1;
    px += Math.floor(d.slot / count) * (face === 2 ? 1.5 : -1.5);
  }
  switch (d.job) {
    case 'guard':
      p.hide(hm('06:00') + (d.seed % 20) * M, '在门卫室');
      p.post(px, py, face, hm('22:00'), '站岗');
      p.hide(DAY + 60, '在门卫室值夜');
      return;
    case 'patrol': {
      const loop = book.patrol.length ? book.patrol : [d.home];
      const off = d.seed % loop.length;
      const patrol = (until: number) => {
        for (let k = 0; p.t < until && k < 200; k++) p.go(loop[(off + k) % loop.length], '夜间巡逻', 1.0);
      };
      patrol(hm('05:30'));
      p.go(d.home, '交班');
      p.hide(hm('22:30'), '在休息');
      patrol(DAY - 20 * M);
      p.hide(DAY + 60, '夜间巡逻');
      return;
    }
    case 'cleaner': {
      const others = book.ofKind('square', 'dorm', 'teach').filter((i) => i !== d.home);
      const to = others.length ? book.nearest(d.home, others) : d.home;
      const route = book.get(d.home, to);
      p.hide(hm('06:20'), '还没上班');
      if (route) p.pace(route, 50, hm('10:30'), '扫地');
      p.hide(hm('14:00'), '休息');
      if (route) p.pace(route, 50, hm('16:30'), '扫地');
      p.hide(DAY + 60, '下班了');
      return;
    }
    case 'chef':
      for (const [a, b] of [['06:45', '08:00'], ['11:30', '12:40'], ['16:50', '18:20']]) {
        p.hide(hm(a), '在后厨备菜');
        p.post(px, py, face, hm(b), '在门口招呼打饭');
      }
      p.hide(DAY + 60, '下班了');
      return;
    case 'warden':
      p.hide(hm('19:00'), '在值班室');
      p.post(px, py, face, hm('22:45'), '在楼门口坐着', 1);
      p.hide(DAY + 60, '查寝熄灯');
      return;
    case 'courier': {
      const dorms = book.ofKind('dorm');
      p.hide(hm('09:00'), '在分拣快递');
      for (const until of ['11:00', '15:30', '19:30']) {
        p.post(px, py, face, hm(until), '在驿站门口派件');
        if (until === '19:30' || !dorms.length) break;
        const dorm = dorms[Math.floor(r() * dorms.length)];
        p.go(dorm, `送件去${book.nodes[dorm].name}`, 1.7);
        p.hide(p.t + 4 * M, '送件');
        p.go(d.home, '回驿站', 1.7);
      }
      p.hide(DAY + 60, '下班了');
    }
  }
}

/** Plans per person, rebuilt when the Beijing day changes; sampled every frame. */
export class Crowd {
  private plans: Seg[][] = [];
  private cursor: Int32Array;
  private day = -1;
  private readonly tmp = { x: 0, y: 0, dx: 0, dy: 0 };

  constructor(
    readonly book: RouteBook,
    readonly people: NpcDef[],
    private readonly free: (x: number, y: number) => boolean,
  ) {
    this.cursor = new Int32Array(people.length);
  }

  private replan(t: CampusTime) {
    this.day = t.day;
    this.cursor.fill(0);
    this.plans = this.people.map((d) => {
      const r = mulberry32((d.seed ^ Math.imul(t.day, 0x9e3779b1)) >>> 0);
      const p = new Plan(this.book, this.free, r, d.home);
      if (d.job === 'student') planStudent(p, d, r, t, this.book);
      else if (d.job === 'teacher') planTeacher(p, d, r, t, this.book);
      else planWorker(p, d, r, this.book);
      return p.segs;
    });
  }

  /** Where person i is at time t (seconds of the Beijing day `t.day`). */
  sample(i: number, t: CampusTime, out: NpcState): NpcState {
    if (t.day !== this.day) this.replan(t);
    const segs = this.plans[i];
    let k = this.cursor[i];
    if (k >= segs.length || segs[k].t0 > t.sec) k = 0;
    while (k < segs.length - 1 && segs[k].t1 <= t.sec) k++;
    this.cursor[i] = k;
    const s = segs[k];
    out.moving = false; out.run = false; out.pose = 0;
    if (!s) {
      out.vis = false;
      return out;
    }
    out.what = s.what;
    out.node = s.node;
    if (s.k === 'stay') {
      out.x = s.x; out.y = s.y; out.vis = s.vis; out.dir = s.dir; out.pose = s.pose;
      return out;
    }
    out.vis = true;
    out.moving = true;
    const p = this.tmp;
    // everyone keeps their own side of the path (±1 m), fading out near the ends so doors are reached
    const lane = (((Math.imul(i + 1, 2654435761) >>> 0) % 1000) / 1000 - 0.5) * 2;
    let side = 0;
    if (s.k === 'walk') {
      const f = s.t1 > s.t0 ? (t.sec - s.t0) / (s.t1 - s.t0) : 1;
      const d = Math.min(1, Math.max(0, f)) * s.route.len;
      s.route.at(d, p);
      out.run = s.run;
      if (!s.what) out.what = segs[k + 1]?.what ?? '';
      else side = lane * Math.max(0, Math.min(1, d / 4, (s.route.len - d) / 4));
    } else if (s.k === 'loop') {
      const d = ((t.sec - s.t0) * s.speed + s.phase) % s.route.len;
      s.route.at(d, p);
      out.run = s.speed > 2;
      side = (lane + 1) * 0.9; // lanes 1–3 of the track
    } else {
      // pace: triangle wave over [0, d1]
      const span = Math.max(1, s.d1);
      const u = ((t.sec - s.t0) * s.speed) % (2 * span);
      const d = u < span ? u : 2 * span - u;
      s.route.at(d, p);
      if (u >= span) { p.dx = -p.dx; p.dy = -p.dy; }
    }
    const L = Math.hypot(p.dx, p.dy) || 1;
    out.x = p.x - (p.dy / L) * side;
    out.y = p.y + (p.dx / L) * side;
    out.dir = dirOf(p.dx, p.dy);
    return out;
  }
}
