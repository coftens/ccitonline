/**
 * 七不思议 full walkthrough against a real server (two accounts over real sockets, walking real routes indoors; only the
 * outdoor leg between buildings uses WONDERS_TEST warp). Checks at every step that both players see the same state.
 *   WONDERS_TEST=1 PORT=8799 DB_FILE=/tmp/w.db node --import tsx src/main.ts
 *   node --import tsx scripts/wonders-walk.ts /tmp/w.db 8799
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { Interiors, WonderBlocker, decodeSnap, encodeMove, floorRoute, packState, type InteriorsData, type WAct, type WChaser, type WSpot, type WView } from '@cziu/shared';
import { findRoom, NODES, PRE } from '../src/wonders-script';

const [dbFile, port] = [process.argv[2], process.argv[3] ?? '8799'];
const HERE = dirname(fileURLToPath(import.meta.url));
const ints = new Interiors(JSON.parse(readFileSync(join(HERE, '../../client/public/campus/interiors.json'), 'utf8')) as InteriorsData);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** the reveal titles of nodes that deal each player their own page */
const PAGE_TITLES = new Set(NODES.filter((n) => n.pages).map((n) => n.title.slice(0, 14)));
let fails = 0;
const check = (n: string, ok: boolean, d: unknown = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : ' ' + JSON.stringify(d)}`); };

const api = async (path: string, body: unknown) => (await (await fetch(`http://127.0.0.1:${port}/campus/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()) as { token: string; account: { id: number } };

class Bot {
  ws!: WebSocket; v: WView | null = null; x = 0; y = 0; b: string | null = null; f = 0; pages: string[] = []; says: string[] = []; dir = 0; acct = 0; frozenBell = false;
  /** every peer id this account had (a reconnect gets a new one); when the run began and ended for it */
  pids: number[] = []; runFrom = 0; runTo = 0; ghosts = 0; chasers: WChaser[] = []; line = 1;
  /** holds pages only it was dealt (or was handed); relic hand-overs received; times it went down holding some */
  own = false; relics = 0; lost = 0;
  /** peer ids seen in position snapshots, with when */
  onSnap: ((ids: number[]) => void) | null = null;
  constructor(readonly name: string, readonly token: string) {}
  async connect(x: number, y: number, b: string, f: number, line = 1) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    await new Promise((r) => this.ws.once('open', r));
    this.ws.on('message', (raw, bin) => {
      if (bin) {
        const buf = raw as Buffer, s = decodeSnap(new DataView(buf.buffer, buf.byteOffset, buf.byteLength));
        if (s && this.onSnap) this.onSnap(s.list.map((e) => e.id));
        return;
      }
      const m = JSON.parse(raw.toString());
      if (m.t === 'welcome') { this.pids.push(m.me.id); this.line = m.line; }
      if (m.t === 'wm') this.chasers = m.list;
      if (m.t === 'w') {
        if (m.big?.includes('铃响')) this.frozenBell = true; if (m.say?.includes('铃声停')) this.frozenBell = false; if (m.big) this.says.push(m.big); if (m.reveal) this.pages.push(...m.reveal); if (m.say) this.says.push(m.say);
        if (m.ghost) this.ghosts++;
        if (m.reveal && (m.title === '遗物' || PAGE_TITLES.has(m.title))) { this.own = true; if (m.title === '遗物') this.relics++; }
        if (m.say?.startsWith(`「${this.name}`) && m.say.includes('倒下了')) { if (this.own) this.lost++; this.own = false; }
        if (m.v) {
          if (!this.v?.run && m.v.run) { this.runFrom = Date.now(); this.runTo = 0; }
          if (this.v?.run && !m.v.run) this.runTo = Date.now();
          this.v = m.v;
          this.own = !!m.v.run?.notes?.length;
        }
      }
      if (m.t === 'warp' || m.t === 'level') { this.x = m.x; this.y = m.y; this.b = m.b; this.f = m.f; }
      if (m.t === 'fix') { this.x = m.x; this.y = m.y; }
      if (m.t === 'toast') this.says.push(m.text);
    });
    this.x = x; this.y = y; this.b = b; this.f = f;
    this.send({ t: 'hello', name: this.name, token: this.token, x, y, b, f, line });
    await sleep(600);
    this.w('sync');
    await sleep(200);
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  w(op: string, more: Record<string, unknown> = {}) { this.send({ t: 'w', op, ...more }); }
  get run() { return this.v?.run ?? null; }
  get down() { return !!this.run?.members.find((m) => m.acct === this.acct)?.down; }
  move(x: number, y: number) {
    const dx = x - this.x, dy = y - this.y;
    this.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
    this.x = x; this.y = y;
    this.ws.send(encodeMove(x, y, packState(this.dir, true, this.b !== 'library')));
  }
  blocker() {
    const fl = ints.floor(this.b!, this.f)!;
    const seals = new Set((this.run?.seals ?? []).filter((s) => s.startsWith(`${this.b}:${this.f}:`)).map((s) => Number(s.split(':')[2])));
    return new WonderBlocker(fl, ints.get(this.b!)!, seals);
  }
  /** walk there for real; floors by lift; another building: test warp to one of its doors */
  async go(s: WSpot, label: string, active: () => boolean = () => !NODES.some((n) => n.id === label) || !!this.run?.act.some((a) => a.id === label)): Promise<boolean> {
    for (let tries = 0; tries < 12; tries++) {
      if (!active()) return true;
      if (this.down) return false; // caught on the way: the loop hands the step to whoever is still up
      if (this.b !== s.b) {
        const d = ints.get(s.b)!.plan.doors[0];
        this.w('testwarp', { b: s.b, f: 0, x: d.ix, y: d.iy });
        await sleep(400);
        continue;
      }
      if (this.f !== s.f) {
        const ib = ints.get(this.b)!;
        const lifts = ib.lifts;
        const p = floorRoute(this.blocker(), this, lifts);
        if (!p) { check(`lift reachable for ${label}`, false, [this.b, this.f]); return false; }
        if (!(await this.walk(p, active))) continue;
        if (!active()) return true;
        const l = ib.liftNear(this.x, this.y, 2.5);
        if (!l) continue;
        this.send({ t: 'level', b: this.b, f: s.f, x: l.x, y: l.y });
        this.f = s.f; this.x = l.x; this.y = l.y;
        await sleep(300);
        continue;
      }
      if (Math.hypot(this.x - s.x, this.y - s.y) <= s.r + 0.5) return true;
      const p = floorRoute(this.blocker(), this, [s], s.r);
      if (!p) { check(`route to ${label}`, false, s); return false; }
      if (await this.walk(p, active) && Math.hypot(this.x - s.x, this.y - s.y) <= s.r + 0.5) return true;
      await sleep(500);
    }
    if (!active()) return true;
    if (this.down) return false;
    check(`reach ${label}`, false, { s, at: [this.b, this.f, this.x, this.y] });
    return false;
  }
  private async walk(path: [number, number][], active: () => boolean) {
    const b0 = this.b, f0 = this.f;
    for (let i = 1; i < path.length; i++) {
      const [tx, ty] = path[i];
      while (this.frozenBell && active() && !this.down) await sleep(100);
      if (!active() || this.down || this.b !== b0 || this.f !== f0) return false;
      this.move(tx, ty);
      await sleep(this.b === 'library' ? 125 : 70);
      if (this.b !== b0 || this.f !== f0 || Math.hypot(this.x - tx, this.y - ty) > 0.01) return false; // warped / corrected
    }
    return true;
  }
}

const same = (a: Bot, b: Bot, when: string) => {
  const ra = a.run!, rb = b.run!;
  const ka = JSON.stringify([ra.ch, ra.items.map((i) => i.id), ra.act.map((x) => x.id), ra.seals, ra.decor.length]);
  const kb = JSON.stringify([rb.ch, rb.items.map((i) => i.id), rb.act.map((x) => x.id), rb.seals, rb.decor.length]);
  if (ka !== kb) check(`both players agree (${when})`, false, [ka, kb]);
};

async function waitFor(cond: () => boolean, ms: number) { const t = Date.now(); while (!cond() && Date.now() - t < ms) await sleep(100); return cond(); }

/**
 * Draw the chaser off the seats: wait a few metres past where it comes out (nearer to it than anyone seated, so it picks
 * you), then stay about 4 m ahead of it, out along the route to the far end of the floor.
 */
async function lure(q: Bot, seats: WSpot, on: () => boolean) {
  await waitFor(() => q.chasers.some((c) => c.b === seats.b && c.f === seats.f), 3000);
  const c0 = q.chasers.find((c) => c.b === seats.b && c.f === seats.f);
  if (!c0) return;
  const ib = ints.get(seats.b)!, fl = ib.floor(seats.f);
  const start = fl.nearestFree(c0.x + 6, c0.y - 3, 0.3, 3)!;
  await q.go({ b: seats.b, f: seats.f, x: start.x, y: start.y, r: 0.5 }, 'lure start', on);
  const far = [...ib.lifts, ...ib.plan.stairs.map((s) => ib.laneEnd(s, 'down')), ...ib.plan.rooms.filter((r) => r.f.length > seats.f)]
    .sort((u, v) => Math.hypot(v.x - seats.x, v.y - seats.y) - Math.hypot(u.x - seats.x, u.y - seats.y));
  let way: [number, number][] | null = null;
  for (const e of far.slice(0, 8)) if ((way = floorRoute(q.blocker(), q, [e]))) break;
  for (let i = 1; way && i < way.length && on() && !q.down;) {
    const c = q.chasers.find((k) => k.b === seats.b && k.f === seats.f);
    if (c && Math.hypot(c.x - q.x, c.y - q.y) < 4) { q.move(way[i][0], way[i][1]); i++; }
    await sleep(70);
  }
  while (on() && !q.down) await sleep(200);
}

async function main() {
  const tag = String(Math.floor(Math.random() * 90000) + 10000);
  const ua = await api('register', { user: `wa${tag}`, pass: 'secret123', name: `甲${tag}` });
  const ub = await api('register', { user: `wb${tag}`, pass: 'secret123', name: `乙${tag}` });
  const ug = await api('register', { user: `wc${tag}`, pass: 'secret123', name: `丙${tag}` });
  const db = new DatabaseSync(dbFile);
  const preAll = JSON.stringify(PRE.map((p) => p.id));
  for (const u of [ua, ub]) {
    db.prepare('insert into wonder_pre (acct, json) values (?, ?)').run(u.account.id, preAll);
    db.prepare("update accounts set role = 'student' where id = ?").run(u.account.id);
    db.prepare('insert into wonder_tickets (acct, issued, used) values (?, 1, 1)').run(u.account.id);
  }
  // W_FROM=n_flee: start from a save just before that node (everything earlier done)
  if (process.env.W_FROM) {
    const k = NODES.findIndex((n) => n.id === process.env.W_FROM), done = NODES.slice(0, k).map((n) => n.id);
    const ch = NODES[k].ch, items = [...new Set(NODES.slice(0, k).flatMap((n) => n.fx?.give ?? []))];
    const prev = NODES.slice(0, k).reverse();
    const check = prev.find((n) => n.fx?.check)?.fx?.check ?? null, chaser = prev.find((n) => n.fx?.chaser !== undefined)?.fx?.chaser ?? null;
    db.prepare('insert into wonder_saves (owner, json, at) values (?, ?, 0)').run(ua.account.id, JSON.stringify({ done, items, shown: [], seals: [], open: ['jxl_a', 'library', 'sx_a', 'canteen1', 'admin'], mood: { dark: 0.9, view: 8 }, ch, check, fp: [], rules: true, chaser }));
  }
  db.close();
  const club = ints.get('jxl_a')!.floor(4).items.find((i) => i.t === 'cubicle' && ints.get('jxl_a')!.regionIdAt(i.x, i.y) === findRoom(ints.get('jxl_a')!.plan.rooms, 4, '文博楼 502 办公室').id)!;
  const free = ints.get('jxl_a')!.floor(4).nearestFree(club.x, club.y + 1, 0.3, 4)!;
  const A = new Bot('甲', ua.token), B = new Bot('乙', ub.token), G = new Bot('丙', ug.token);
  await A.connect(free.x, free.y, 'jxl_a', 4); await B.connect(free.x, free.y, 'jxl_a', 4); await G.connect(free.x, free.y, 'jxl_a', 4);
  A.acct = ua.account.id; B.acct = ub.account.id;
  for (const player of [A, B, G]) player.w('begin');
  await sleep(300);

  // gate: no prerequisite, no entry
  G.w('lobby'); await sleep(300);
  check('prerequisite blocks an account that has not passed', !G.says.join().match(/^$/) && G.v?.lobby === null, G.says);
  A.w('lobby'); await sleep(300); B.w('sync'); await sleep(200);
  check('B sees the lobby to join', (B.v?.canJoin.length ?? 0) === 1, B.v?.canJoin);
  B.w('join', { host: A.acct }); await sleep(300);
  G.w('join', { host: A.acct }); await sleep(200);
  check('C cannot join without the prerequisite', A.v?.lobby?.names.length === 2, A.v?.lobby);
  B.w('ready', { mode: 'on' }); await sleep(200);
  A.w('start', { mode: process.env.W_FROM ? 'continue' : 'new' }); await waitFor(() => !!A.run && !!B.run, 3000);
  check('run started for both', !!A.run && !!B.run);
  G.ws.close(); await sleep(400);
  await G.connect(free.x, free.y, 'jxl_a', 4, A.line);
  check('isolation: an outsider cannot request the private line in hello', G.line !== A.line && G.line < 100000, [G.line, A.line]);
  const relations = new DatabaseSync(dbFile);
  relations.prepare('insert or replace into relations (a,b,kind,at) values (?,?,?,?)').run(Math.min(ua.account.id,ug.account.id),Math.max(ua.account.id,ug.account.id),'friend',Date.now());
  relations.close();
  G.send({t:'reltp',acct:A.acct}); await sleep(400);
  check('isolation: even a friend cannot teleport into the run', G.line !== A.line, [G.line,A.line]);
  // isolation: while the run is on (a second's slack at both ends, when lines change) the outsider gets nothing of the
  // team — no snapshot entry, no join / rename / chat — and the team nothing of the outsider. Judged at the end, once
  // the run's end time is known (a join and the team's own view arrive on different sockets in either order).
  const during = (t: number) => !!A.runFrom && t > A.runFrom + 1000 && (!A.runTo || t < A.runTo - 1000);
  const team = (id: number) => A.pids.includes(id) || B.pids.includes(id);
  const seen: [number, string][] = [];
  G.onSnap = (ids) => { if (ids.some(team)) seen.push([Date.now(), `C's snapshot has the team ${ids}`]); };
  A.onSnap = (ids) => { if (ids.some((i) => G.pids.includes(i))) seen.push([Date.now(), `A's snapshot has C ${ids}`]); };
  G.ws.on('message', (raw, bin) => { if (!bin) { const m = JSON.parse(raw.toString()); if (['join', 'rename', 'chat', 'emote'].includes(m.t) && team(m.p?.id ?? m.id)) seen.push([Date.now(), `C heard ${m.t}`]); } });

  // anti-skip: a later node, a teleport, another building (a fresh run only: W_FROM starts late on purpose)
  if (!process.env.W_FROM) {
    A.w('act', { id: 'n_final', code: '孙既白' }); A.w('act', { id: 'n_roll', code: '孙既白' }); await sleep(300);
    check('anti-skip: later nodes refused', A.run!.ch === 0 && A.run!.act.some((x) => x.id === 'n_roster'), A.run!.act.map((x) => x.id));
    A.send({ t: 'tp', x: 100, y: 100 }); await sleep(200);
    check('anti-skip: teleport refused', A.b === 'jxl_a' && Math.hypot(A.x - free.x, A.y - free.y) < 1, [A.x, A.y]);
  }

  const t0 = Date.now();
  let guard = 0, wrongDone = false, fleeDone = false;
  const has = (id: string) => A.run?.act.some((x) => x.id === id);
  while (A.run && guard++ < 90) {
    const act = A.run.act;
    same(A, B, 'step');
    if (!act.length) { await sleep(200); continue; }
    // the optional file first: the true ending needs it
    const a: WAct = act.find((x) => x.id === 'n_roll2') ?? act.find((x) => x.id !== 'n_ch7') ?? act[0];
    const node = NODES.find((n) => n.id === a.id)!;
    const t1 = Date.now();
    const X = A.run.members.find((m) => m.acct === A.acct)?.down ? B : A;
    if (a.kind === 'loop') {
      const gates = node.gates!.map((g) => ({ b: g.b, f: g.f, x: g.x!, y: g.y!, r: 1.5 }));
      for (let k = 0; k < 20 && has(a.id); k++) {
        const anom = A.run!.decor.some((d) => d.id.startsWith('a_'));
        const ver = A.run!.ver;
        await X.go(gates[anom ? 1 : 0], 'loop gate', () => !!has(a.id) && A.run?.ver === ver);
        await sleep(1800);
      }
    } else if (a.kind === 'plates') {
      const need = a.need ?? 1;
      const up = [A, B].filter((q) => !q.down), bots = up.slice(0, need), spare = up.slice(need);
      const t2 = Date.now();
      // the last seats: whoever is spare draws 第七个 off, the way a team would
      let lureOn = true;
      const lures = a.id === 'n_hold' ? spare.map((q) => lure(q, a.spots[0], () => lureOn && !!has(a.id))) : [];
      await Promise.all(bots.map((q, i) => q.go(a.spots[i], a.id)));
      await waitFor(() => !has(a.id) || bots.some((q) => q.down), (a.hold! + 12) * 1000);
      lureOn = false;
      await Promise.all(lures);
      if (a.id === 'n_hold') {
        console.log(`   n_hold: hold ${a.hold}s, need ${need}, lure ${spare.map((q) => q.name)} ${spare.some((q) => q.down) ? 'caught' : 'safe'}, ${((Date.now() - t2) / 1000).toFixed(0)}s`);
        if (up.length > 1) check('the last seats take longer with a team (someone has to lure)', a.hold === NODES.find((n) => n.id === 'n_hold')!.holdTeam, a.hold);
      }
      if (has(a.id)) { await sleep(500); continue; }
    } else if (a.kind === 'seq') {
      if (!wrongDone) { // a wrong order resets it
        wrongDone = true;
        await X.go(a.spots[3], 'seq'); X.w('act', { id: a.id, spot: 3 }); await sleep(400);
        check('wrong shelf order resets', (A.run!.act.find((x) => x.id === a.id)?.seq ?? 1) === 0);
      }
      for (let i = 0; i < a.spots.length; i++) { await X.go(a.spots[i], 'seq'); X.w('act', { id: a.id, spot: i }); await sleep(300); }
    } else if (a.kind === 'craft') {
      X.w('act', { id: a.id }); await sleep(300);
    } else if (a.kind === 'code') {
      await X.go(a.at!, a.id);
      if (a.id === 'n_roll') { X.w('act', { id: a.id, code: '赵衡' }); await sleep(600); check('wrong answer starts the chase', A.chasers.some((c) => c.id === 'teacher')); await sleep(2600); }
      const ans = node.answer![0];
      X.w('act', { id: a.id, code: ans }); await sleep(3000);
    } else if (a.kind === 'reach') {
      const up = [A, B].filter((q) => !A.run!.members.find((m) => m.acct === q.acct)?.down);
      if (a.id === 'n_flee' && up.length === 2 && !fleeDone) {
        fleeDone = true;
        // one runs for the door; the other walks into 第七个 (the one holding pages, so the hand-over is seen). Only they
        // go down (the door does not need them): they watch the teammate they pick, their pages go to that teammate, and
        // they wake at the next task point.
        const [run, die] = B.own || !A.own ? [A, B] : [B, A];
        let sawDown = false, watched = false;
        const spy = setInterval(() => {
          const me = A.run?.members.find((m) => m.acct === die.acct);
          if (me?.down && !sawDown) { sawDown = true; die.w('watch', { acct: run.acct }); }
          if (me?.down && me.watch === run.acct) watched = true;
        }, 100);
        const g0 = die.ghosts, r0 = run.relics, own = die.own, s0 = run.says.length;
        const into = async () => {
          await waitFor(() => die.chasers.some((c) => c.b === 'jxl_a'), 3000);
          const c = die.chasers.find((k) => k.b === 'jxl_a')!;
          await die.go({ b: c.b, f: c.f, x: c.x, y: c.y, r: 0.4 }, 'into the chaser', () => !!has(a.id));
        };
        await Promise.all([run.go(a.at!, a.id), into()]);
        await waitFor(() => !has(a.id), 20000);
        clearInterval(spy);
        check('caught alone: that player goes down, the team goes on', sawDown && !run.says.slice(s0).some((s) => s.includes('任务失败')), run.says.slice(s0));
        check('the one down watches the teammate they picked', watched && die.ghosts > g0, [watched, die.ghosts - g0]);
        if (own) check('what only they had goes to the teammate', run.relics > r0, [run.relics, r0]);
        else console.log('SKIP the hand-over at n_flee: neither holds pages of their own now');
        check('woken at the next task point', !die.down && die.b === 'jxl_a' && die.f === 4, [die.b, die.f]);
      } else await Promise.all(up.map((q) => q.go(a.at!, a.id)));
    } else {
      await X.go(a.at!, a.id);
      X.w('act', { id: a.id }); await sleep(400);
    }
    console.log(`  ${a.id} ${((Date.now() - t1) / 1000).toFixed(0)}s  ch ${A.run?.ch} items ${A.run?.items.length} by ${X.name} at ${X.b} ${X.f} ${X.x.toFixed(1)},${X.y.toFixed(1)} says ${X.says.slice(-1)} dead ${A.run?.members.filter((m) => m.down).length}`);
    if (A.run && A.run.act.some((x) => x.id === a.id)) console.log('   still active, retrying');
    if (a.id === 'n_ch7' && !has(a.id)) {
      const d2 = new DatabaseSync(dbFile), row = d2.prepare('select json from wonder_saves where owner = ?').get(A.acct) as { json: string } | undefined;
      d2.close();
      const retry = row && (JSON.parse(row.json).retry as string | undefined);
      check('the last chapter keeps a save from before the mirror', !!retry && JSON.parse(retry).ch === 6 && !JSON.parse(retry).done.includes('n_ch7'), retry?.slice(0, 80));
    }
    if (a.id === 'n_shelves') {
      // reconnect mid-run: state back whole
      const before = JSON.stringify(A.run!.items);
      B.ws.close(); await sleep(800);
      check('team sees B offline', A.run!.members.some((m) => m.acct === B.acct && !m.online));
      await B.connect(A.x, A.y, 'library', 0); await sleep(600);
      check('B reconnects into the run, same items', JSON.stringify(B.run?.items) === before, B.run?.items);
    }
    if (A.pages.length > 60) A.pages.splice(0, 40);
  }
  check('finished with the true ending', A.v?.ends.includes('true') === true, A.v?.ends);
  check('B got the same ending', B.v?.ends.includes('true') === true, B.v?.ends);
  check('back on the public line', A.run === null && B.run === null);
  const leaks = seen.filter(([t]) => during(t)).map(([, s]) => s);
  check('isolation: outsider and team never saw each other during the run', leaks.length === 0, leaks.slice(0, 4));
  check(`whoever fell holding their own pages handed them over (${A.lost + B.lost} times)`, A.relics === B.lost && B.relics === A.lost, { A: [A.relics, A.lost], B: [B.relics, B.lost] });
  console.log(`walk time ${((Date.now() - t0) / 60000).toFixed(1)} min (bot, answers known); fails ${fails}`);
  // abandon: restart, leave at once
  A.w('begin'); A.w('lobby'); await sleep(300);
  A.w('start', { mode: 'new' }); await waitFor(() => !!A.run, 2000);
  const bx = A.x;
  A.w('leave'); await sleep(500);
  check('abandon: out of the run at once', A.run === null, A.run);
  void bx;

  // 结局一 without the 原件 (solo): the last seats alone, then the save goes back to just before the mirror, so the true
  // ending needs no full replay
  {
    const k = NODES.findIndex((n) => n.id === 'n_hold'), k6 = NODES.findIndex((n) => n.id === 'n_key');
    const gives = (to: number) => [...new Set(NODES.slice(0, to).flatMap((n) => n.fx?.give ?? []))];
    const ch6 = { done: NODES.slice(0, k6).map((n) => n.id), items: gives(k6), shown: [], seals: [], open: ['jxl_a', 'library', 'sx_a', 'canteen1', 'admin'], mood: { dark: 0.92, view: 7 }, ch: 6, check: NODES.find((n) => n.id === 'n_eyes')!.fx!.check!, fp: [], rules: true, chaser: null };
    const flee = NODES.find((n) => n.id === 'n_flee')!.fx!;
    const s7 = { ...ch6, done: NODES.slice(0, k).map((n) => n.id), items: gives(k).filter((i) => i !== 'roll'), ch: 7, check: flee.check, chaser: flee.chaser, mood: { dark: 0.95, view: 7, other: true }, retry: JSON.stringify(ch6) };
    const d2 = new DatabaseSync(dbFile);
    d2.prepare('insert into wonder_saves (owner, json, at) values (?, ?, 0) on conflict(owner) do update set json = excluded.json').run(A.acct, JSON.stringify(s7));
    d2.close();
    A.w('begin'); A.w('lobby'); await sleep(300);
    A.w('start', { mode: 'continue' }); await waitFor(() => !!A.run, 3000);
    check('solo: the 里世界 has no way out', A.run?.exit === false, A.run?.exit);
    const h = A.run?.act.find((x) => x.id === 'n_hold');
    check('solo: the last seats need one player for 12 s', h?.hold === 12 && h?.need === 1, [h?.hold, h?.need]);
    const t3 = Date.now();
    await waitFor(() => !has('n_hold') || A.down, 20000);
    check('solo: held before 第七个 gets up there', !A.down && !has('n_hold'), { down: A.down, s: ((Date.now() - t3) / 1000).toFixed(1) });
    const fin = A.run?.act.find((x) => x.id === 'n_final');
    if (fin) { await A.go(fin.at!, 'n_final'); A.w('act', { id: 'n_final', code: '孙既白' }); }
    await waitFor(() => !A.run, 4000);
    check('no 原件: 结局一, and the save goes back to before the mirror', A.v?.ends.includes('seat') === true && A.v?.save === 6, [A.v?.ends, A.v?.save]);
    A.w('begin'); A.w('lobby'); await sleep(300);
    A.w('start', { mode: 'continue' }); await waitFor(() => !!A.run, 3000);
    check('continue: chapter 6 again, mirror and 原件 waiting', A.run?.ch === 6 && !!A.run?.act.some((x) => x.id === 'n_ch7') && !!A.run?.act.some((x) => x.id === 'n_key'), A.run?.act.map((x) => x.id));
    A.w('leave'); await sleep(400);
  }
  console.log(`fails ${fails}`);
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
