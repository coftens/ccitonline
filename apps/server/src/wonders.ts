/**
 * 七不思议「第八节课」 engine (docs/七不思议设计.md). One authoritative team state per run: progress and items live here,
 * every change bumps `ver` and the whole view goes to every member, so nobody can disagree. A run sits on a private
 * line, which is what hides everyone else. The script (wonders-script.ts) is never sent: only the nodes active now.
 */
import type { DatabaseSync } from 'node:sqlite';
import { WonderBlocker, floorRoute, roomFrame, unpackState, type Blocker, type Interiors, type Level, type WChaser, type WRunView, type WSpot, type WView, type WonderAccess } from '@cziu/shared';
import { findRoom, DRESS, CARS, CLUB, DECOR, ITEMS, NODES, PRE, type ChaserDef, type Fx, type Mood, type Spot, type WNode } from './wonders-script';
import { DECOR_PROPS, ITEM_PROPS_W, NODE_PROPS, PRE_PROPS, pageCue, seatEndingCue, trueEndingCue } from './wonders-props';

export const PRIVATE_LINE = 100000;
const MAX_TEAM = 4;
const HINT_AT_MIN = [4, 8, 14];
const BELL_MIN = [6, 9];
const OFFLINE_MS = 10 * 60_000;
const IDLE_MS = 90_000;
const INITIAL_SEALS = ['canteen1:0:米面库', 'library:0:储藏间@484.6,426.4', 'admin:3:档案室'];
const DECOR_START = ['d_board'];

export interface WPlayer {
  id: number; name: string; line: number; x: number; y: number; state: number; level: Level | null; movedAt: number;
  account?: { id: number } | null;
}
export interface WDeps {
  access: (acct: number) => WonderAccess;
  claimTicket: (acct: number) => string | null;
  useTicket: (acct: number) => string | null;
  changed: (acct: number) => void;
  send: (p: WPlayer, m: unknown) => void;
  toast: (p: WPlayer, t: string, sub?: string) => void;
  /** to a line and a spot, told to the client */
  place: (p: WPlayer, line: number, level: Level | null, x: number, y: number) => void;
  byAcct: (a: number) => WPlayer | null;
  nearby: (p: WPlayer, r: number) => WPlayer[];
  mystDone: (acct: number, id: string) => boolean;
  reward: (acct: number, ending: string) => void;
  isStudent: (acct: number) => boolean;
}

interface Member { acct: number; name: string; home: { line: number; level: Level | null; x: number; y: number }; down: number; left: number; last?: { level: Level | null; x: number; y: number } }
interface Chaser { def: ChaserDef; b: string; f: number; x: number; y: number; grace: number; path: [number, number][]; pathAt: number; moving: boolean; lostAt: number }
interface Save { fp: string[]; rules: boolean; chaser: ChaserDef | null; done: string[]; items: string[]; shown: string[]; seals: string[]; open: string[]; mood: Mood; ch: number; check: Spot | null; retry?: string; pages?: [number, string[]][] }
interface Run extends Save {
  id: number; line: number; owner: number; members: Map<number, Member>; ver: number; since: Map<string, number>; asked: Map<string, number>;
  chasers: Chaser[]; hold: Map<string, number>; seq: Map<string, number>; loop: { pass: number; anom: string | null; busy: number } | null; wrongAt: number; pageN: number; ending: string | null;
  sentHold: number;
  snap: string;
  chaserDefSave: ChaserDef | null;
  cars: { id: string; look: string; x: number; y: number; hx: number; hy: number; st: 'idle' | 'rev' | 'go'; t: number; dx: number; dy: number }[];
  bell: { next: number; until: number; from: Map<number, [number, number]> };
  running: Map<number, number>;
  watch: Map<number, number>;
  pageOf: Map<number, string[]>;
}

const NODE = new Map(NODES.map((n) => [n.id, n]));
const dec = new Map(DECOR.map((d) => [d.id, d]));
const DIRS: [number, number][] = [[0, 1], [-1, 0], [1, 0], [0, -1]];

export class Wonders {
  private readonly runs = new Map<number, Run>();
  private readonly lobbies = new Map<number, { host: number; acc: number[]; ready: Set<number> }>();
  private readonly byAccount = new Map<number, Run>();
  private seq = 1;
  readonly ticketDesk: WSpot;
  private readonly spotCache = new Map<Spot, WSpot>();
  /** script spots that name furniture or rooms that do not exist (tests read this) */
  readonly problems: string[] = [];

  constructor(private readonly db: DatabaseSync, private readonly ints: Interiors, private readonly d: WDeps) {
    const desk = ints.floor('canteen1', 2)?.items.find(i => i.t === 'service_desk');
    if (!desk) throw new Error('七不思议售票处缺少学生服务中心柜台');
    this.ticketDesk = { b: 'canteen1', f: 2, x: desk.x, y: desk.y, r: 3.5 };
    db.exec(`create table if not exists wonder_pre (acct integer primary key, json text not null);
      create table if not exists wonder_saves (owner integer primary key, json text not null, at integer not null);
      create table if not exists wonder_ends (acct integer not null, ending text not null, at integer not null, primary key (acct, ending));`);
    db.exec(`create table if not exists wonder_enrollment (acct integer primary key, status text not null);
      insert or ignore into wonder_enrollment (acct, status)
      select acct, 'accepted' from wonder_pre union select owner, 'accepted' from wonder_saves union select acct, 'accepted' from wonder_ends;`);
    for (const n of NODES) { for (const s of [n.at, n.center, ...(n.spots ?? []), ...(n.gates ?? [])]) if (s) this.spot(s, n.id); this.chaserSpots(n.fx); this.chaserSpots(n.wrong); }
    for (const d0 of DECOR) this.spot(d0.at, d0.id);
    for (const p0 of PRE) if (p0.at) this.spot(p0.at, p0.id);
    this.dressing(0);
  }

  private chaserSpots(fx?: Fx) { if (fx?.chaser) this.spot(fx.chaser.at, fx.chaser.id); if (fx?.tp) this.spot(fx.tp, 'tp'); if (fx?.check) this.spot(fx.check, 'check'); }

  // ---------------------------------------------------------------------------------- where things are

  private spot(s: Spot, who = ''): WSpot {
    const hit = this.spotCache.get(s);
    if (hit) return hit;
    const ib = this.ints.get(s.b), fl = ib?.floor(s.f);
    let x = s.x, y = s.y;
    if (!ib || !fl) this.problems.push(`${who}: no floor ${s.b} ${s.f}`);
    else if (s.room !== undefined) {
      const room = findRoom(ib.plan.rooms, s.f, s.room);
      const rid = room?.id;
      if (!room) this.problems.push(`${who}: no room ${s.room}`);
      else { x = room.x; y = room.y; }
      if (s.item) {
        const its = fl.items.filter((i) => i.t === s.item && ib.regionIdAt(i.x, i.y) === rid);
        const it = its[(s.n ?? 0)];
        if (it) { x = it.x; y = it.y; }
        else this.problems.push(`${who}: no ${s.item}#${s.n ?? 0} in ${s.b} ${s.f + 1}F room ${s.room} (has ${[...new Set(fl.items.filter((i) => ib.regionIdAt(i.x, i.y) === rid).map((i) => i.t))].join(',')})`);
      }
    }
    const w: WSpot = { b: s.b, f: s.f, x: (x ?? 0) + (s.offset?.[0] ?? 0), y: (y ?? 0) + (s.offset?.[1] ?? 0), r: s.r ?? 2 };
    this.spotCache.set(s, w);
    return w;
  }

  private at(p: WPlayer, s: Spot): boolean {
    const w = this.spot(s);
    return p.level?.b === w.b && p.level.f === w.f && Math.hypot(p.x - w.x, p.y - w.y) <= w.r + 0.7;
  }

  // ---------------------------------------------------------------------------------- hooks used by main.ts

  lineOf(acct: number): number | null { return this.byAccount.get(acct)?.line ?? null; }

  runOf(p: WPlayer): Run | null { return p.account ? this.byAccount.get(p.account.id) ?? null : null; }

  /** collision for the movement validator */
  blocker(p: WPlayer, base: Blocker): Blocker {
    const r = this.runOf(p);
    return r && p.level ? this.patched(r, p.level.b, p.level.f, base) : base;
  }

  private patched(r: Run, b: string, f: number, base: Blocker): Blocker {
    return new WonderBlocker(base, this.ints.get(b)!, this.sealIds(r, b, f), this.solids());
  }

  private sealIds(r: Run, b: string, f: number) {
    return new Set(this.ids(r.seals).filter((s) => s.startsWith(`${b}:${f}:`)).map((s) => Number(s.split(':')[2])));
  }

  /** 'b:f:room name' → 'b:f:region id' */
  private ids(list: string[]) {
    return list.map((k) => {
      const [b, f, n] = k.split(':'), rooms = this.ints.get(b)?.plan.rooms ?? [];
      const id = /^\d+$/.test(n) ? Number(n) : findRoom(rooms, Number(f), n)?.id ?? -1;
      return `${b}:${f}:${id}`;
    });
  }

  private solids() { return [] as [number, number, number, number][]; }

  /** may this player change to (b) — doors the story keeps shut */
  levelAllowed(p: WPlayer, b: string | null): boolean {
    const r = this.runOf(p);
    if (!r) return true;
    if (b === null) return this.canExit(r);
    return p.level?.b === b || r.open.includes(b);
  }

  /** outdoors from chapter 2 on, except in the 里世界 (it has no doors out) */
  private canExit(r: Run) { return r.ch >= 2 && !r.mood.other; }

  speed(p: WPlayer): number { return this.runOf(p)?.mood.speed ?? 1; }

  /** a player's socket came (logged in): back into their run */
  online(p: WPlayer) {
    const acct = p.account?.id;
    if (!acct) return;
    const r = this.byAccount.get(acct);
    if (!r) return void this.sendView(p);
    const m = r.members.get(acct)!;
    const l = m.left && m.last ? m.last : { level: p.level, x: p.x, y: p.y };
    m.left = 0;
    delete m.last;
    this.d.place(p, r.line, l.level, l.x, l.y);
    this.push(r);
  }

  /** socket gone: the seat is kept for a while */
  offline(p: WPlayer) {
    if (p.account) this.lobbyLeave(p.account.id);
    const r = this.runOf(p);
    if (!r) return;
    const m = r.members.get(p.account!.id)!;
    m.left = Date.now();
    m.last = { level: p.level, x: p.x, y: p.y };
    this.push(r, p);
  }

  // ---------------------------------------------------------------------------------- views

  private participation(acct: number): WView['participation'] {
    const row = this.db.prepare('select status from wonder_enrollment where acct = ?').get(acct) as { status: WView['participation'] } | undefined;
    return row?.status ?? 'available';
  }

  investigating(acct: number): boolean { return this.d.access(acct).unlocked && this.participation(acct) === 'investigating'; }

  private enroll(acct: number, status: Exclude<WView['participation'], 'available'>) {
    this.db.prepare('insert into wonder_enrollment (acct, status) values (?, ?) on conflict(acct) do update set status = excluded.status').run(acct, status);
  }

  private preState(acct: number): string[] {
    const row = this.db.prepare('select json from wonder_pre where acct = ?').get(acct) as { json: string } | undefined;
    return row ? JSON.parse(row.json) : [];
  }

  private preDone(acct: number): boolean { return this.preState(acct).includes(PRE[PRE.length - 1].id); }

  private preActive(acct: number) {
    const done = this.preState(acct);
    if (!this.investigating(acct)) return { done, active: [] as typeof PRE };
    let ch = false;
    for (const st of PRE) if (st.myst && !done.includes(st.id) && (st.after ?? []).every((a) => done.includes(a)) && st.myst.every((m) => this.d.mystDone(acct, m))) { done.push(st.id); ch = true; this.pending.push([acct, st.text, st.id]); }
    if (ch) this.db.prepare('insert into wonder_pre (acct, json) values (?, ?) on conflict(acct) do update set json = excluded.json').run(acct, JSON.stringify(done));
    return { done, active: PRE.filter((s) => !done.includes(s.id) && (s.after ?? []).every((a) => done.includes(a))) };
  }

  private pending: [number, string[], string][] = [];
  /** the prop a 入社考核 step hands this player (实物特写) */
  private preProp(id: string, name: string) { const c = PRE_PROPS[id]; return typeof c === 'function' ? c(name) : c; }
  private nodeProp(r: Run, id: string) { const c = NODE_PROPS[id]; return typeof c === 'function' ? c([...r.members.values()].map((m) => m.name)) : c; }

  private active(r: Run): WNode[] {
    return NODES.filter((n) => !r.done.includes(n.id) && n.ch <= r.ch && (n.until === undefined || r.ch <= n.until) && (n.after ?? []).every((a) => r.done.includes(a)));
  }

  /** plates: how many must stand on them (the spare ones may be off drawing the chaser away) */
  private need(r: Run, n: WNode) { return Math.max(1, Math.min(this.activeCount(r) - (n.spare ?? 0), n.spots!.length)); }

  /** plates: how long. A team counts the ones down too, so a lure who gets caught does not shorten it for the rest */
  private holdOf(r: Run, n: WNode) {
    const team = this.activeCount(r) + [...r.members.values()].filter((m) => m.down && !m.left).length;
    return team > 1 ? n.holdTeam ?? n.hold! : n.hold!;
  }

  /** plates held by different players: one player standing where two spots overlap holds only one (Kuhn's matching) */
  private held(r: Run, n: WNode): number {
    const mem = [...r.members.values()].filter((m) => !m.down && !m.left).map((m) => this.d.byAcct(m.acct)).filter((q): q is WPlayer => !!q);
    const on = n.spots!.map((s) => mem.flatMap((q, i) => (this.at(q, s) ? [i] : [])));
    const owner = new Map<number, number>();
    const take = (s: number, seen: Set<number>): boolean => {
      for (const i of on[s]) {
        if (seen.has(i)) continue;
        seen.add(i);
        const o = owner.get(i);
        if (o === undefined || take(o, seen)) { owner.set(i, s); return true; }
      }
      return false;
    };
    return on.filter((_, s) => take(s, new Set())).length;
  }

  private view(p: WPlayer): WView {
    const acct = p.account!.id, r = this.byAccount.get(acct);
    const access = this.d.access(acct);
    const ends = (this.db.prepare('select ending from wonder_ends where acct = ?').all(acct) as { ending: string }[]).map((e) => e.ending);
    if (!r) {
      const { done, active } = this.preActive(acct);
      for (const [a, text, id] of this.pending.splice(0)) { const q = this.d.byAcct(a); if (q) this.d.send(q, { t: 'w', reveal: text, title: '入社考核', prop: this.preProp(id, q.name) }); }
      const lobby = [...this.lobbies.values()].find((l) => l.acc.includes(acct)) ?? null;
      const save = this.db.prepare('select json from wonder_saves where owner = ?').get(acct) as { json: string } | undefined;
      const canJoin = lobby ? [] : this.d.nearby(p, 15).filter((q) => q.account && this.lobbies.has(q.account.id)).map((q) => ({ host: q.account!.id, name: q.name }));
      return {
        access, ticketDesk: this.ticketDesk, participation: access.unlocked ? this.participation(acct) : 'available', run: null, ends,
        pre: { done: done.includes(PRE[PRE.length - 1].id), count: done.length, total: PRE.length, steps: active.map((s) => ({ id: s.id, title: s.title, verb: s.verb ?? '查看', at: s.at ? this.spot(s.at) : null, prompt: s.code ? s.prompt ?? '密码' : undefined })) },
        ...{ student: this.d.isStudent(acct) },
        lobby: lobby ? { host: lobby.host, isHost: lobby.host === acct, names: lobby.acc.map((a) => this.d.byAcct(a)?.name ?? '?'),
          members: lobby.acc.map((a) => ({ acct: a, name: this.d.byAcct(a)?.name ?? '离线队员', ready: a === lobby.host || lobby.ready.has(a) })) } : null,
        canJoin, save: save ? (JSON.parse(save.json) as Save).ch : null, club: this.spot(CLUB),
      };
    }
    const now = Date.now();
    const act = this.active(r).map((n) => {
      if (!r.since.has(n.id)) r.since.set(n.id, now);
      const mins = (now - r.since.get(n.id)!) / 60000;
      let lv = HINT_AT_MIN.filter((m) => mins >= m).length;
      lv = Math.max(lv, r.asked.get(n.id) ?? 0);
      const need = n.kind === 'plates' ? this.need(r, n) : undefined;
      return {
        id: n.id, title: n.title, kind: n.kind, verb: n.verb ?? '调查', at: n.at ? this.spot(n.at) : null, spots: n.kind === 'loop' ? [] : (n.spots ?? []).map((s) => this.spot(s)),
        prompt: n.prompt, hints: n.hints.slice(0, lv), hintLeft: 3 - lv, need, hold: n.kind === 'plates' ? this.holdOf(r, n) : n.hold, held: r.hold.get(n.id) ?? 0, seq: r.seq.get(n.id) ?? 0, pass: n.kind === 'loop' ? r.loop?.pass ?? 0 : undefined, passes: n.passes,
        items: n.need?.map((i) => ITEMS[i]?.name ?? i),
      };
    });
    return {
      run: {
        id: r.id, ver: r.ver, ch: r.ch, owner: r.owner, act, items: r.items.map((id) => ({ id, ...ITEMS[id], prop: ITEM_PROPS_W[id] })), notes: r.pageOf.get(acct) ?? [],
        members: [...r.members.values()].map((m) => { const q = this.d.byAcct(m.acct); return { acct: m.acct, name: m.name, pid: q?.id ?? 0, online: !m.left && !!q, down: !!m.down, watch: r.watch.get(m.acct) ?? 0 }; }),
        decor: [...r.shown.map((id) => dec.get(id)).filter(Boolean).map((x) => ({ id: x!.id, kind: x!.kind, text: x!.text, say: x!.say, prop: DECOR_PROPS[x!.id], at: this.spot(x!.at) })), ...this.dressing(r.ch)],
        seals: this.ids(r.seals), open: r.open, mood: r.mood, ending: r.ending, fp: this.ids(r.fp), exit: this.canExit(r), check: r.check ? this.spot(r.check) : null,
      },
      access, ticketDesk: this.ticketDesk, participation: 'investigating', ends, pre: null, lobby: null, canJoin: [], save: null, club: this.spot(CLUB), student: true,
    };
  }

  /** the rooms' dressing up to this chapter (positions worked out once) */
  private dressing(ch: number): WRunView['decor'] {
    if (!this.dressed) {
      this.dressed = [];
      const roomUsed=new Map<string,{x:number;y:number}[]>();
      DRESS.forEach((d, n) => {
        const ib = this.ints.get(d.b)!.at(d.f), fl = ib.floor(d.f), room = findRoom(ib.plan.rooms, d.f, d.room);
        if (!room) { this.problems.push(`dress: no ${d.room}`); return; }
        const region=ib.plan.regions.find(r=>r.id===room.id)!;const F=roomFrame(ib,region);
        const roomKey=`${d.b}:${d.f}:${room.id}`;
        const used=roomUsed.get(roomKey)??[];roomUsed.set(roomKey,used);
        const put = (kind: string, say: string[] | undefined, i: number) => {
          const wall=['poster','missing_board','frost_unit','lecture_clock','roster_board','shelf_front','closed_cubicle','burnt_door','lockers_open','service_light'].includes(kind);
          const floor=['wet_steps','blood_trail','papers','glass','floor_drain','cold_threshold','severed_cable'].includes(kind);
          const points:{x:number;y:number;score:number}[]=[];
          for(let v=.65;v<F.D-.5;v+=.45)for(let u=.65;u<F.W-.5;u+=.45){
            const [x,y]=F.at(u,v);if(ib.regionIdAt(x,y)!==room.id||fl.circleBlocked(x,y,.3))continue;
            if(used.some(p=>Math.hypot(x-p.x,y-p.y)<.85))continue;
            const edge=Math.min(u,F.W-u,v,F.D-v),center=Math.hypot(x-room.x,y-room.y);
            const target=(i%3+1)/4*F.W;
            const score=wall?edge*3+Math.abs(u-target)*.3:floor?Math.abs(center-Math.min(2,F.D*.25))+Math.abs(u-target)*.12:Math.abs(edge-1.3)+Math.abs(u-target)*.35;
            points.push({x,y,score});
          }
          points.sort((a,b)=>a.score-b.score);const q=points[0];
          if(!q){this.problems.push(`dress: no free placement ${d.room} ${kind}`);return;}
          used.push(q);
          this.dressed!.push({ ch: d.ch, v: { id: `dr${n}_${i}`, kind, say, prop: say ? DECOR_PROPS[say[0]] : undefined, at: { b: d.b, f: d.f, x: q.x, y: q.y, r: 1.8 } } });
        };
        d.kinds.forEach((k, i) => put(k, undefined, i));
        d.say?.forEach(([k, t], i) => put(k, t, d.kinds.length + i));
      });
    }
    return this.dressed.filter((q) => q.ch <= ch).map((q) => q.v);
  }
  private dressed: { ch: number; v: WRunView['decor'][number] }[] | null = null;

  sendView(p: WPlayer) { if (p.account) this.d.send(p, { t: 'w', v: this.view(p) }); }

  private push(r: Run, except?: WPlayer) {
    r.ver++;
    for (const m of r.members.values()) { const q = this.d.byAcct(m.acct); if (q && q !== except) this.sendView(q); }
  }

  private all(r: Run, msg: unknown) { for (const m of r.members.values()) { const q = this.d.byAcct(m.acct); if (q) this.d.send(q, msg); } }

  private activeCount(r: Run): number {
    let n = 0;
    const now = Date.now();
    for (const m of r.members.values()) {
      const q = this.d.byAcct(m.acct);
      if (q && !m.left && !m.down && now - this.lastMove(q) < IDLE_MS) n++;
    }
    return Math.max(1, n);
  }

  private readonly moved = new Map<number, { x: number; y: number; at: number }>();
  private lastMove(p: WPlayer) {
    const c = this.moved.get(p.id);
    if (!c || c.x !== p.x || c.y !== p.y) { this.moved.set(p.id, { x: p.x, y: p.y, at: Date.now() }); return Date.now(); }
    return c.at;
  }

  // ---------------------------------------------------------------------------------- messages

  handle(p: WPlayer, m: Record<string, unknown>) {
    const acct = p.account?.id;
    if (!acct) return this.d.toast(p, '登录账号后才能参加七不思议');
    const r = this.byAccount.get(acct);
    switch (m.op) {
      case 'sync': return this.sendView(p);
      case 'accept':
        return this.d.toast(p, '请到第一食堂三楼学生服务中心领取门票，再到背包使用');
      case 'ticket': {
        if (!this.at(p, this.ticketDesk)) return this.d.toast(p, '请到第一食堂三楼的学生服务中心柜台领票');
        const why = this.d.claimTicket(acct);
        if (why) this.d.toast(p, why);
        else { this.d.changed(acct); this.d.toast(p, '七不思议门票已放入背包', '点击使用后永久开放，领取门票不会开始任务'); }
        return this.sendView(p);
      }
      case 'use-ticket': {
        const why = this.d.useTicket(acct);
        if (why) return this.d.toast(p, why);
        this.enroll(acct, 'investigating');
        this.d.changed(acct);
        this.sendView(p);
        return this.d.toast(p, '七不思议已永久开放', '已接取校园调查，可从任务栏查看；之后续玩和重玩无需再购票');
      }
      case 'begin':
        if (!this.d.access(acct).unlocked) return this.d.toast(p, '请先在背包使用七不思议门票');
        this.enroll(acct, 'investigating');
        return this.sendView(p);
      case 'pause':
        if (r) return this.leave(p, r);
        this.lobbyLeave(acct);
        if (this.participation(acct) !== 'available') this.enroll(acct, 'paused');
        return this.sendView(p);
      case 'ready': {
        if (!this.investigating(acct)) return;
        const l = [...this.lobbies.values()].find((l) => l.acc.includes(acct));
        if (!l || l.host === acct) return;
        if (m.mode === 'on') l.ready.add(acct); else l.ready.delete(acct);
        for (const a of l.acc) { const q = this.d.byAcct(a); if (q) this.sendView(q); }
        return;
      }
      case 'teststart': // look check only: resume a crafted save without walking to the club room
        if (process.env.WONDERS_TEST && !r) { this.enroll(acct, 'investigating'); this.lobbies.set(acct, { host: acct, acc: [acct], ready: new Set() }); this.start(p, acct, true, true); }
        return;
      case 'testwarp': // walkthrough test only: the outdoor leg between two buildings
        if (process.env.WONDERS_TEST && r && Number.isFinite(m.x) && Number.isFinite(m.y)) this.d.place(p, r.line, m.b === null ? null : { b: String(m.b), f: Number(m.f) }, Number(m.x), Number(m.y));
        return;
      case 'pre': return this.preAct(p, acct, String(m.id), m.code);
      case 'lobby': if (r) return this.d.toast(p, '先结束当前任务才能重新组队'); return this.lobbyOpen(p, acct);
      case 'join': if (r) return this.d.toast(p, '先结束当前任务才能加入别的队伍'); return this.lobbyJoin(p, acct, Number(m.host));
      case 'unlobby': this.lobbyLeave(acct); return this.sendView(p);
      case 'start': return this.start(p, acct, m.mode === 'continue');
      case 'dropsave': if (!this.d.access(acct).unlocked) return; this.db.prepare('delete from wonder_saves where owner = ?').run(acct); return this.sendView(p);
    }
    if (!r) return;
    switch (m.op) {
      case 'leave': return this.leave(p, r);
      case 'hint': {
        const id = String(m.id);
        if (!this.active(r).some((n) => n.id === id)) return;
        r.asked.set(id, Math.min(3, (r.asked.get(id) ?? 0) + 1));
        return this.push(r);
      }
      case 'act': return this.act(p, r, String(m.id), m.code, Number(m.spot));
      case 'watch': {
        const to = Number(m.acct), q = r.members.get(to);
        if (q && !q.down && r.members.get(acct)!.down) { r.watch.set(acct, to); this.push(r); }
        return;
      }
    }
  }

  private preAct(p: WPlayer, acct: number, id: string, code: unknown) {
    if (!this.investigating(acct) || this.runOf(p)) return this.d.toast(p, '先在任务面板开始调查', '任务面板 K → 开始任务');
    const { done, active } = this.preActive(acct);
    const st = active.find((s) => s.id === id);
    if (!st || !st.at) return this.sendView(p);
    if (!this.at(p, st.at)) return this.d.toast(p, '不在这里');
    if (st.code && !st.code.includes(String(code ?? '').trim())) return this.d.toast(p, '密码不对');
    done.push(id);
    this.db.prepare('insert into wonder_pre (acct, json) values (?, ?) on conflict(acct) do update set json = excluded.json').run(acct, JSON.stringify(done));
    this.d.send(p, { t: 'w', reveal: st.text, title: '入社考核', prop: this.preProp(st.id, p.name) });
    this.sendView(p);
  }

  private lobbyOpen(p: WPlayer, acct: number) {
    if (!this.investigating(acct)) return this.d.toast(p, '请先领取并开始七不思议任务', '任务面板 K');
    if (!this.d.isStudent(acct)) return this.d.toast(p, '七不思议只允许本校认证的学生游玩', '账号面板 → 学生认证');
    if (!this.preDone(acct)) return this.d.toast(p, '先完成入社考核');
    if (!this.at(p, { ...CLUB, r: 8 })) return this.d.toast(p, '要到文博楼 502 办公室才能发起');
    this.lobbyLeave(acct);
    this.lobbies.set(acct, { host: acct, acc: [acct], ready: new Set() });
    for (const q of this.d.nearby(p, 15)) if (q.account) this.sendView(q);
    this.sendView(p);
  }

  private lobbyJoin(p: WPlayer, acct: number, host: number) {
    if (!this.investigating(acct)) return this.d.toast(p, '请先领取并开始七不思议任务', '任务面板 K');
    if (host === acct) return this.sendView(p);
    const l = this.lobbies.get(host), h = this.d.byAcct(host);
    if (!l || !h) return this.sendView(p);
    if (!this.d.isStudent(acct)) return this.d.toast(p, '七不思议只允许本校认证的学生游玩');
    if (!this.preDone(acct)) return this.d.toast(p, '要先完成入社考核才能加入');
    if (l.acc.length >= MAX_TEAM) return this.d.toast(p, '队伍满了（最多 4 人）');
    if (h.line !== p.line || h.level?.b !== p.level?.b || h.level?.f !== p.level?.f || Math.hypot(h.x - p.x, h.y - p.y) > 15) return this.d.toast(p, '到同一楼层走近队长才能加入');
    this.lobbyLeave(acct);
    l.acc.push(acct);
    l.ready.clear();
    for (const a of l.acc) { const q = this.d.byAcct(a); if (q) this.sendView(q); }
  }

  private lobbyLeave(acct: number) {
    for (const [h, l] of this.lobbies) {
      if (!l.acc.includes(acct)) continue;
      if (h === acct) {
        this.lobbies.delete(h);
        for (const a of l.acc) { const q = this.d.byAcct(a); if (q && a !== acct) this.sendView(q); }
      } else {
        l.acc = l.acc.filter((a) => a !== acct);
        l.ready.clear();
        for (const a of l.acc) { const q = this.d.byAcct(a); if (q) this.sendView(q); }
      }
    }
  }

  private start(p: WPlayer, acct: number, cont: boolean, testing = false) {
    if (this.runOf(p)) return this.d.toast(p, '任务已经开始');
    const l = this.lobbies.get(acct);
    if (!l) return this.d.toast(p, '只有队长能开始');
    const team = l.acc.map((a) => this.d.byAcct(a)).filter((q): q is WPlayer => !!q);
    if (!testing) {
      if (!this.at(p, { ...CLUB, r: 8 })) return this.d.toast(p, '请到文博楼 502 开始剧情');
      if (team.length !== l.acc.length || team.some((q) => Math.hypot(q.x - p.x, q.y - p.y) > 20 || q.line !== p.line || q.level?.b !== p.level?.b || q.level?.f !== p.level?.f)) return this.d.toast(p, '所有队员需在线，并在同一楼层集合');
      if (team.some((q) => !this.investigating(q.account!.id) || !this.preDone(q.account!.id) || !this.d.isStudent(q.account!.id) || this.runOf(q))) return this.d.toast(p, '队员需开始调查、通过入社考核和学生认证');
      if (l.acc.some((a) => a !== acct && !l.ready.has(a))) return this.d.toast(p, '等待每位队员点击「准备开始」');
    }
    const row = cont ? this.db.prepare('select json from wonder_saves where owner = ?').get(acct) as { json: string } | undefined : undefined;
    if (cont && !row) return this.d.toast(p, '还没有可继续的存档，请选择开始新剧情');
    this.lobbies.delete(acct);
    const s: Save = row ? JSON.parse(row.json) : { done: [], items: [], shown: [...DECOR_START], seals: [...INITIAL_SEALS], open: [], mood: { dark: 0.6, view: 12, music: 'drone', speed: 1 }, ch: 0, check: null, fp: [], rules: false, chaser: null };
    const id = this.seq++;
    const r: Run = {
      ...s, id, line: PRIVATE_LINE + id, owner: acct, members: new Map(), ver: 1, since: new Map(), asked: new Map(), chasers: [], hold: new Map(), seq: new Map(), loop: null, wrongAt: 0, pageN: 0, ending: null, sentHold: 0, snap: '', chaserDefSave: null,
      cars: CARS.map((c) => ({ ...c, hx: c.x, hy: c.y, st: 'idle' as const, t: 0, dx: 0, dy: 0 })), bell: { next: 0, until: 0, from: new Map() }, running: new Map(), watch: new Map(), pageOf: new Map(),
    };
    if (s.chaser) this.fx(r, { chaser: s.chaser });
    this.runs.set(id, r);
    // a continued run wakes at its checkpoint; a new one where everyone stands (the club room)
    const ck = r.check ? this.spot(r.check) : null;
    for (const q of team) {
      r.members.set(q.account!.id, { acct: q.account!.id, name: q.name, home: { line: q.line, level: q.level, x: q.x, y: q.y }, down: 0, left: 0 });
      this.byAccount.set(q.account!.id, r);
      if (ck) this.d.place(q, r.line, { b: ck.b, f: ck.f }, ...this.free(ck.b, ck.f, ck.x, ck.y));
      else this.d.place(q, r.line, q.level, q.x, q.y);
    }
    // Older saves had no pages; reconstruct them from completed discoveries. If the party changed, keep orphaned
    // pages with its leader so a clue cannot disappear with a player who did not rejoin.
    if (s.pages) {
      for (const [holder, pages] of s.pages) {
        const to = r.members.has(holder) ? holder : acct;
        r.pageOf.set(to, [...(r.pageOf.get(to) ?? []), ...pages]);
      }
    } else {
      for (const n of NODES) if (n.pages && r.done.includes(n.id)) n.pages.forEach((pages, i) => {
        const to = team[i % team.length].account!.id;
        r.pageOf.set(to, [...(r.pageOf.get(to) ?? []), ...pages]);
      });
    }
    this.save(r);
    if (!cont) this.all(r, { t: 'w', title: '第八节课', reveal: ['纯属虚构。随时可在任务面板 K 放弃，回到正常校园；如有身体不适请立即结束。', '活动室里没有人。灯开着，桌上的茶还是热的，像有人刚出去。', '你们是来报到的。靠门那张桌上，摊着一本名册。'] });
    this.push(r);
  }

  private free(b: string, f: number, x: number, y: number): [number, number] {
    const fl = this.ints.floor(b, f);
    if (!fl) return [x, y];
    // Use the navigation grid too: a physically free sliver between desks may round into furniture when routing.
    // Grid-aligned arrivals also survive the movement protocol's coordinate rounding.
    const cx = Math.round(x / 0.4), cy = Math.round(y / 0.4);
    for (let ring = 0; ring <= 20; ring++) {
      const candidates: [number, number][] = [];
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const px = (cx + dx) * 0.4, py = (cy + dy) * 0.4;
        if (!fl.circleBlocked(px, py, 0.32)) candidates.push([px, py]);
      }
      candidates.sort((a, c) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(c[0] - x, c[1] - y));
      if (candidates.length) return candidates[0];
    }
    const a = fl.nearestFree(x, y, 0.3, 8);
    return a ? [a.x, a.y] : [x, y];
  }

  private save(r: Run) {
    r.chaserDefSave = r.chasers[0]?.def ?? null;
    const s: Save = { fp: r.fp, rules: r.rules, chaser: r.chaserDefSave, done: r.done, items: r.items, shown: r.shown, seals: r.seals, open: r.open, mood: r.mood, ch: r.ch, check: r.check, retry: r.retry, pages: [...r.pageOf] };
    r.snap = JSON.stringify(s);
    this.db.prepare('insert into wonder_saves (owner, json, at) values (?, ?, ?) on conflict(owner) do update set json = excluded.json, at = excluded.at').run(r.owner, r.snap, Date.now());
  }

  /** give up: back to normal at once, the others go on */
  leave(p: WPlayer, r: Run) {
    const acct = p.account!.id, m = r.members.get(acct)!;
    this.save(r);
    this.enroll(acct, 'paused');
    this.passPages(r, acct);
    r.members.delete(acct);
    this.byAccount.delete(acct);
    this.d.place(p, m.home.line, m.home.level, m.home.x, m.home.y);
    this.sendView(p);
    if (!r.members.size) this.runs.delete(r.id);
    else {
      if (r.owner === acct) r.owner = [...r.members.keys()][0];
      this.save(r);
      this.all(r, { t: 'w', say: `「${m.name}」放弃了任务` });
      this.push(r);
    }
  }

  // ---------------------------------------------------------------------------------- puzzles

  private act(p: WPlayer, r: Run, id: string, code: unknown, spotN: number) {
    const n = NODE.get(id);
    if (!n || !this.active(r).includes(n) || r.members.get(p.account!.id)!.down) return this.sendView(p);
    if (n.at && !this.at(p, n.at)) return this.d.toast(p, '要站到跟前才行');
    switch (n.kind) {
      case 'look': return this.done(r, n, p);
      case 'use': case 'craft':
        if ((n.need ?? []).some((i) => !r.items.includes(i))) return this.d.toast(p, `还缺：${(n.need ?? []).filter((i) => !r.items.includes(i)).map((i) => ITEMS[i]?.name ?? i).join('、')}`);
        return this.done(r, n, p);
      case 'code': {
        const now = Date.now();
        if (now - r.wrongAt < 2500) return this.d.toast(p, '手在抖，缓一缓再试');
        const a = String(code ?? '').trim();
        if (n.endIf) {
          if (a === '孙既白' && r.items.includes(n.endIf)) return this.finish(r, 'true');
          if (a === '我' || a === '孙既白') return this.finish(r, 'seat', a !== '我');
          r.wrongAt = now;
          return this.d.toast(p, '黑板上划掉了这个名字');
        }
        if (!n.answer!.includes(a)) {
          r.wrongAt = now;
          if (n.wrong) this.fx(r, n.wrong);
          if (n.wrongText) this.all(r, { t: 'w', reveal: n.wrongText, title: '不对' });
          return this.push(r);
        }
        return this.done(r, n, p);
      }
      case 'seq': {
        const i = r.seq.get(id) ?? 0, s = n.spots![spotN];
        if (!s || !this.at(p, s)) return;
        if (spotN !== i) {
          r.seq.set(id, 0);
          if (n.wrong) this.fx(r, n.wrong);
          if (n.wrongText) this.all(r, { t: 'w', reveal: n.wrongText, title: '不对' });
          return this.push(r);
        }
        r.seq.set(id, i + 1);
        if (i + 1 >= n.spots!.length) return this.done(r, n, p);
        return this.push(r);
      }
    }
  }

  private done(r: Run, n: WNode, p?: WPlayer) {
    if (r.done.includes(n.id)) return;
    const before = r.snap, ch0 = r.ch;
    r.done.push(n.id);
    if (n.pages) {
      // every page is dealt, to whoever is connected: fewer players than pages, some get two (two players, three clues: the
      // order still has one answer)
      const on = [...r.members.values()].filter((m) => !m.left), mem = on.length ? on : [...r.members.values()], k = n.pages.length;
      mem.forEach((m, i) => {
        const q = this.d.byAcct(m.acct);
        const pages = mem.length >= k ? n.pages![i % k] : n.pages!.filter((_, j) => j % mem.length === i).flat();
        r.pageOf.set(m.acct, [...(r.pageOf.get(m.acct) ?? []), ...pages]);
        if (q) this.d.send(q, { t: 'w', reveal: [...pages, ...(n.text ?? [])], title: n.title.slice(0, 14), prop: pageCue(pages) });
      });
    } else if (n.text) this.all(r, { t: 'w', reveal: n.text, title: `第 ${n.ch} 章`, prop: this.nodeProp(r, n.id) });
    if (n.fx) this.fx(r, n.fx);
    // into the last chapter: keep the save from just before, so 结局一 can go back for the 原件 without replaying it all
    if (ch0 < 7 && r.ch >= 7 && before) r.retry = before;
    // the next task point: the dead come back (at the checkpoint, else beside a living teammate)
    for (const m of r.members.values()) {
      if (!m.down) continue;
      m.down = 0;
      const q = this.d.byAcct(m.acct), c = r.check ? this.spot(r.check) : null;
      const mate = [...r.members.values()].map((x) => this.d.byAcct(x.acct)).find((x) => x && x !== q && x.level);
      if (q && c) { const [x, y] = this.free(c.b, c.f, c.x, c.y); this.d.place(q, r.line, { b: c.b, f: c.f }, x, y); } else if (q && mate) this.d.place(q, r.line, mate.level, mate.x, mate.y);
      if (q) this.d.send(q, { t: 'w', big: '你醒了过来' });
    }
    this.save(r);
    void p;
    this.push(r);
  }

  /** `called`: the team named him without the 原件 (the altered page still says 缺席) rather than sitting down themselves */
  private finish(r: Run, e: 'seat' | 'true', called = false) {
    const pages = e === 'true'
      ? ['你们把六样东西放上讲台，又把点名册的原件摊开在最上面，照着念。', '「孙既白。」', '第七个位子上的人抬起了头。', '孙既白｜「到。」', '这一声不是从黑板后面来的，就在你们身边。很轻，像怕答错。', '粉笔在名册上打了一个勾。他把那只布鞋穿上，站起来，朝门口走去，没有回头。', '下课铃响了。从 1999 年上到现在的那节课，下课了。', '灯一盏一盏亮起来。你们走出教室，把连廊从头数到尾：一百步。', '（结局二「到」）']
      : [...(called
        ? ['「孙既白。」', '没有人答到。讲台上那页残页写的是「缺席」。照这本名册，他今晚没有来。', '名册不认，这一声就不算数。']
        : ['没有人点他的名字。黑板上的字又描了一遍：现在，交上来。']),
        '第七个位子不能一直空着。队伍里有一个人走过去，坐了下来。', '「到。」', '答到的是活人的声音。这一年的点名，对上了数。', '旁边那个人没有抬头。他还在等，等有人点他的名字。', '第二天，活动室的名册上，又有一个名字被尺子比着划掉了。公告栏多了一张招新启事，墨还没干。', '（结局一「补位」。点名册的原件还在某个地方。队长回文博楼 502 点「继续」，能从照镜子之前重来。）'];
    this.all(r, { t: 'w', reveal: pages, title: e === 'true' ? '下课' : '第七个', prop: e === 'true' ? trueEndingCue(pages) : seatEndingCue(pages, [...r.members.values()].map((m) => m.name)), end: true });
    r.ending = e;
    for (const m of r.members.values()) {
      // the reward once per ending: replaying from the retry save is for the story, not a farm
      const fresh = Number(this.db.prepare('insert or ignore into wonder_ends (acct, ending, at) values (?, ?, ?)').run(m.acct, e, Date.now()).changes) > 0;
      if (fresh) this.d.reward(m.acct, e);
    }
    if (e === 'seat' && r.retry) this.db.prepare('insert into wonder_saves (owner, json, at) values (?, ?, ?) on conflict(owner) do update set json = excluded.json, at = excluded.at').run(r.owner, r.retry, Date.now());
    else this.db.prepare('delete from wonder_saves where owner = ?').run(r.owner);
    for (const m of [...r.members.values()]) {
      const q = this.d.byAcct(m.acct);
      this.enroll(m.acct, 'accepted');
      r.members.delete(m.acct);
      this.byAccount.delete(m.acct);
      if (q) { this.d.place(q, m.home.line, m.home.level, m.home.x, m.home.y); this.sendView(q); }
    }
    this.runs.delete(r.id);
  }

  private fx(r: Run, f: Fx) {
    for (const i of f.give ?? []) if (!r.items.includes(i)) r.items.push(i);
    for (const i of f.take ?? []) r.items = r.items.filter((x) => x !== i);
    for (const i of f.show ?? []) if (!r.shown.includes(i)) r.shown.push(i);
    for (const i of f.hide ?? []) r.shown = r.shown.filter((x) => x !== i);
    for (const i of f.seal ?? []) if (!r.seals.includes(i)) r.seals.push(i);
    for (const i of f.unseal ?? []) { const id = this.ids([i])[0]; r.seals = r.seals.filter((x) => this.ids([x])[0] !== id); }
    for (const i of f.open ?? []) if (!r.open.includes(i)) r.open.push(i);
    for (const i of f.close ?? []) r.open = r.open.filter((x) => x !== i);
    if (f.mood) r.mood = { ...r.mood, tint: undefined, other: false, ...f.mood };
    if (f.chapter !== undefined) r.ch = f.chapter;
    if (f.check) r.check = f.check;
    for (const i of f.fp ?? []) if (!r.fp.includes(i)) r.fp.push(i);
    if (f.hazards || f.bell) r.rules = true;
    if (f.sting) this.all(r, { t: 'w', sting: f.sting });
    if (f.big) this.all(r, { t: 'w', big: f.big });
    if (f.anim) this.all(r, { t: 'w', anim: { kind: f.anim.kind, text: f.anim.text, at: this.spot(f.anim.at) } });
    if (f.chaser === null) r.chasers = [];
    else if (f.chaser && !r.chasers.some((c) => c.def === f.chaser)) {
      const a = this.spot(f.chaser.at), [x, y] = this.free(a.b, a.f, a.x, a.y);
      r.chasers = [{ def: f.chaser, b: a.b, f: a.f, x, y, grace: Date.now() + (f.chaser.grace ?? 3) * 1000, path: [], pathAt: 0, moving: false, lostAt: 0 }];
    }
    if (f.tp) this.tpAll(r, f.tp);
  }

  private tpAll(r: Run, s: Spot) {
    const a = this.spot(s);
    // A story transition is not the player breaking the bell's stand-still rule.
    r.bell.from.clear();
    r.running.clear();
    for (const m of r.members.values()) {
      const q = this.d.byAcct(m.acct);
      const [x, y] = this.free(a.b, a.f, a.x, a.y);
      const level = { b: a.b, f: a.f };
      if (m.left || !q) m.last = { level, x, y };
      else this.d.place(q, r.line, level, x, y);
    }
  }

  // ---------------------------------------------------------------------------------- real time (5 Hz)

  tick(dt: number) {
    const now = Date.now();
    for (const r of [...this.runs.values()]) {
      let expired = false;
      for (const m of [...r.members.values()]) {
        if (m.left && now - m.left > OFFLINE_MS) {
          this.passPages(r, m.acct);
          r.members.delete(m.acct); this.byAccount.delete(m.acct);
          this.enroll(m.acct, 'paused'); expired = true;
        }
      }
      if (expired) {
        if (!r.members.has(r.owner) && r.members.size) r.owner = [...r.members.values()].find(m => !m.left)?.acct ?? r.members.keys().next().value!;
        this.save(r);
        if (r.members.size) this.push(r);
      }
      if (!r.members.size) { this.runs.delete(r.id); continue; }
      this.plates(r, dt);
      this.loopTick(r);
      this.reachTick(r);
      this.chase(r, dt, now);
      if (r.rules) this.rulesTick(r, dt, now);
      this.ghosts(r);
    }
  }

  private plates(r: Run, dt: number) {
    for (const n of this.active(r)) {
      if (n.kind !== 'plates') continue;
      const on = this.held(r, n), need = this.need(r, n);
      const h0 = r.hold.get(n.id) ?? 0, h = on >= need ? h0 + dt : 0;
      r.hold.set(n.id, h);
      if (h >= this.holdOf(r, n)) { r.hold.delete(n.id); this.done(r, n); continue; }
      if (Math.floor(h) !== Math.floor(h0) || (h === 0 && h0 > 0)) this.push(r);
    }
  }

  private loopTick(r: Run) {
    const n = this.active(r).find((x) => x.kind === 'loop');
    if (!n) return;
    r.loop ??= { pass: 0, anom: null, busy: 0 };
    const L = r.loop;
    if (Date.now() < L.busy) return;
    let chose = -1;
    for (const m of r.members.values()) {
      if (m.down || m.left) continue;
      const q = this.d.byAcct(m.acct);
      if (!q) continue;
      n.gates!.forEach((g, i) => { if (this.at(q, g)) chose = i; });
    }
    if (chose < 0) return;
    const ok = L.anom ? chose === 1 : chose === 0;
    L.pass = ok ? L.pass + 1 : 0;
    if (L.anom) r.shown = r.shown.filter((x) => x !== L.anom);
    if (!ok) this.all(r, { t: 'w', sting: 'scream', say: '不对。连廊又回到了起点。' });
    if (L.pass >= n.passes!) { r.loop = null; return this.done(r, n); }
    // the next stretch: half the time something is wrong
    L.anom = Math.random() < 0.5 ? n.anomalies![Math.floor(Math.random() * n.anomalies!.length)] : null;
    if (L.anom) r.shown.push(L.anom);
    L.busy = Date.now() + 1500;
    this.tpAll(r, n.center!);
    this.push(r);
  }

  private reachTick(r: Run) {
    for (const n of this.active(r)) {
      if (n.kind !== 'reach') continue;
      for (const m of r.members.values()) { const q = this.d.byAcct(m.acct); if (q && !m.down && this.at(q, n.at!)) { this.done(r, n); break; } }
    }
  }

  /** dead players stand (unseen) where the teammate they watch stands */
  hidden(p: WPlayer): boolean { const r = this.runOf(p); return !!r?.members.get(p.account!.id)?.down; }

  private ghosts(r: Run) {
    const living = [...r.members.values()].filter((m) => !m.down && !m.left);
    for (const m of r.members.values()) {
      if (!m.down) continue;
      const q = this.d.byAcct(m.acct);
      let w = r.watch.get(m.acct);
      if (!w || !living.some((x) => x.acct === w)) { w = living[0]?.acct; if (w) r.watch.set(m.acct, w); }
      const t = w ? this.d.byAcct(w) : null;
      if (!q || !t) continue;
      if (q.level?.b !== t.level?.b || q.level?.f !== t.level?.f) this.d.place(q, r.line, t.level, t.x, t.y);
      else { q.x = t.x; q.y = t.y; this.d.send(q, { t: 'w', ghost: [t.x, t.y] }); }
    }
  }

  /** one player dead. Alone, or at a point the story cannot go on without them: everyone back to the last task point. */
  private kill(r: Run, acct: number, why: string) {
    const m = r.members.get(acct), p = this.d.byAcct(acct);
    if (!m || m.down) return;
    m.down = Date.now();
    r.loop = null;
    if (process.env.WONDERS_TEST) console.log(`[wonders] down ${m.name} (${why}) at ${p?.level?.b} ${p?.level?.f} ${p?.x.toFixed(1)},${p?.y.toFixed(1)}; chasers ${r.chasers.map((c) => `${c.def.id}@${c.f}:${c.x.toFixed(1)},${c.y.toFixed(1)}`)}`);
    if (p) this.d.send(p, { t: 'w', sting: 'scream', big: why });
    const alive = [...r.members.values()].filter((x) => !x.down && !x.left);
    const critical = this.active(r).some((n) => n.critical);
    if (!alive.length || critical) return this.fail(r, why);
    this.passPages(r, acct);
    this.all(r, { t: 'w', say: `「${m.name}」倒下了（下一个任务点会回来）` });
    this.push(r);
  }

  private passPages(r: Run, acct: number) {
    const mine = r.pageOf.get(acct);
    const recipient = [...r.members.values()].find((m) => m.acct !== acct && !m.down && !m.left);
    if (mine?.length && recipient) {
      const to = this.d.byAcct(recipient.acct), name = r.members.get(acct)!.name;
      r.pageOf.set(recipient.acct, [...(r.pageOf.get(recipient.acct) ?? []), ...mine]);
      r.pageOf.delete(acct);
      if (to) this.d.send(to, { t: 'w', reveal: [`「${name}」留下的线索纸页到了你手上：`, ...mine], title: '遗物' });
    }
  }

  private fail(r: Run, why: string) {
    const s: Save = r.snap ? JSON.parse(r.snap) : null;
    if (s) { r.done = s.done; r.items = s.items; r.shown = s.shown; r.seals = s.seals; r.open = s.open; r.mood = s.mood; r.ch = s.ch; r.check = s.check; r.fp = s.fp; r.rules = s.rules; }
    r.chasers = [];
    if (s?.chaser) this.fx(r, { chaser: s.chaser });
    r.seq.clear(); r.hold.clear();
    r.since.clear();
    r.loop = null;
    r.bell.next = 0; r.bell.until = 0; r.bell.from.clear();
    r.running.clear();
    for (const c of r.cars) { c.st = 'idle'; c.x = c.hx; c.y = c.hy; }
    for (const m of r.members.values()) m.down = 0;
    this.all(r, { t: 'w', sting: 'hit', big: '任务失败', say: `${why} 回到上一个任务点。` });
    const c = r.check ?? null;
    if (c) this.tpAll(r, c);
    else { const a = this.spot(CLUB); this.tpAll(r, { b: a.b, f: a.f, x: a.x, y: a.y }); }
    this.push(r);
  }

  /** 规则怪谈 */
  private rulesTick(r: Run, dt: number, now: number) {
    const team = [...r.members.values()].filter((m) => !m.down && !m.left).map((m) => this.d.byAcct(m.acct)).filter((q): q is WPlayer => !!q);
    // the black cars: too close and it starts; still close and it comes for you
    for (const c of r.cars) {
      const out = team.filter((q) => !q.level);
      if (c.st === 'go') {
        c.x += c.dx * 11 * dt; c.y += c.dy * 11 * dt; c.t -= dt;
        for (const q of out) if (Math.hypot(q.x - c.x, q.y - c.y) < 1.5) this.kill(r, q.account!.id, '你被车撞了');
        if (c.t <= 0) { c.st = 'idle'; c.x = c.hx; c.y = c.hy; }
        continue;
      }
      const q = out.reduce<WPlayer | null>((a, b) => (!a || Math.hypot(b.x - c.hx, b.y - c.hy) < Math.hypot(a.x - c.hx, a.y - c.hy) ? b : a), null);
      const d = q ? Math.hypot(q.x - c.hx, q.y - c.hy) : 99;
      if (c.st === 'idle' && d < 7) { c.st = 'rev'; c.t = 2.6; this.d.send(q!, { t: 'w', sting: 'engine', big: '它发动了。走开' }); }
      else if (c.st === 'rev') {
        if (d > 11) { c.st = 'idle'; continue; }
        c.t -= dt;
        if (c.t <= 0 && q) { const L = d || 1; c.st = 'go'; c.dx = (q.x - c.hx) / L; c.dy = (q.y - c.hy) / L; c.t = 3; this.all(r, { t: 'w', sting: 'horn' }); }
      }
    }
    // the bell: stand still till it stops
    const B = r.bell;
    if (!B.next) B.next = now + (BELL_MIN[0] + Math.random() * (BELL_MIN[1] - BELL_MIN[0])) * 60000;
    if (!B.until && now > B.next && !r.chasers.length) {
      B.until = now + 7000; B.from.clear();
      this.all(r, { t: 'w', sting: 'bell', big: '铃响了。站住别动' });
    }
    if (B.until) {
      const grace = now > B.until - 5000;
      for (const q of team) {
        const k = q.account!.id;
        if (grace && !B.from.has(k)) B.from.set(k, [q.x, q.y]);
        const o = B.from.get(k);
        if (o && Math.hypot(q.x - o[0], q.y - o[1]) > 0.8) { B.from.delete(k); this.kill(r, k, '你动了'); }
      }
      if (now > B.until) { B.until = 0; B.next = 0; this.all(r, { t: 'w', say: '铃声停了。' }); }
    }
    // no running in the library
    for (const q of team) {
      const k = q.account!.id;
      if (q.level?.b !== 'library') { r.running.delete(k); continue; }
      if (unpackState(q.state).running && unpackState(q.state).moving) {
        const t = (r.running.get(k) ?? 0) + dt;
        if (t >= 1 && t - dt < 1) this.d.send(q, { t: 'w', sting: 'hit', big: '嘘。' });
        if (t >= 4) { r.running.delete(k); this.kill(r, k, '管理员找到你了'); } else r.running.set(k, t);
      } else if (r.running.has(k)) r.running.set(k, Math.max(0, (r.running.get(k) ?? 0) - dt / 2));
    }
  }

  private chase(r: Run, dt: number, now: number) {
    const out: WChaser[] = [];
    for (const c of r.chasers) {
      const team = [...r.members.values()].filter((m) => !m.left && !m.down).map((m) => this.d.byAcct(m.acct)).filter((q): q is WPlayer => !!q && q.level?.b === c.b);
      c.moving = false;
      const same = team.filter((q) => q.level!.f === c.f);
      const base = this.ints.floor(c.b, c.f)!;
      const bl = this.patched(r, c.b, c.f, base);
      if (!same.length && team.length) {
        // it follows you up the stairs, a few seconds behind
        if (!c.lostAt) c.lostAt = now;
        if (now - c.lostAt > 6000) {
          const q = team[0], fl = this.ints.floor(c.b, q.level!.f)!;
          const stairs = this.ints.get(c.b)!.plan.stairs.map((s) => this.ints.get(c.b)!.laneEnd(s, 'down'));
          const st = stairs.sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
          const a = fl.nearestFree(st.x, st.y, 0.3, 6) ?? st;
          c.f = q.level!.f; c.x = a.x; c.y = a.y; c.path = []; c.lostAt = 0;
          this.all(r, { t: 'w', sting: 'hit', say: `${c.def.name}跟上来了` });
        }
      } else if (same.length && now > c.grace) {
        c.lostAt = 0;
        const q = same.reduce((a, b) => (Math.hypot(a.x - c.x, a.y - c.y) < Math.hypot(b.x - c.x, b.y - c.y) ? a : b));
        const look = c.def.kind === 'statue' && same.some((v) => this.watching(v, c, base));
        if (!look) {
          if (now - c.pathAt > 900 || !c.path.length) {
            c.pathAt = now;
            c.path = floorRoute(bl as never, c, [q]) ?? [];
            c.path.shift();
          }
          let left = c.def.speed * dt;
          while (left > 0 && c.path.length) {
            const [tx, ty] = c.path[0], L = Math.hypot(tx - c.x, ty - c.y);
            if (L <= left) { c.x = tx; c.y = ty; left -= L; c.path.shift(); } else { c.x += ((tx - c.x) / L) * left; c.y += ((ty - c.y) / L) * left; left = 0; }
            c.moving = true;
          }
        }
        for (const v of same) {
          if (Math.hypot(v.x - c.x, v.y - c.y) < 0.9) {
            c.grace = now + 3500;
            this.kill(r, v.account!.id, `被${c.def.name}抓住了`);
            break;
          }
        }
      }
      out.push({ id: c.def.id, name: c.def.name, look: c.def.look, b: c.b, f: c.f, x: c.x, y: c.y, moving: c.moving });
    }
    for (const c of r.cars) if (c.st !== 'idle' || r.rules) out.push({ id: c.id, name: '', look: c.look, b: '', f: 0, x: c.x, y: c.y, moving: c.st !== 'idle' });
    this.all(r, { t: 'wm', list: out });
  }

  /** is v facing the thing, close enough, with no wall between? */
  private watching(v: WPlayer, c: Chaser, fl: { open(x: number, y: number): boolean }): boolean {
    const ex = c.x - v.x, ey = c.y - v.y, d = Math.hypot(ex, ey);
    if (d > 14) return false;
    const [dx, dy] = DIRS[unpackState(v.state).dir];
    if ((ex * dx + ey * dy) / (d || 1) < 0.5) return false;
    for (let t = 0.3; t < d; t += 0.3) if (!fl.open(v.x + (ex / d) * t, v.y + (ey / d) * t)) return false;
    return true;
  }
}
