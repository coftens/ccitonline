/** Real prerequisite progression and every campus-mystery location, against an isolated account. */
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { Interiors, MYSTERIES, MYST_BY_ID, WONDER_TICKET, World, floorRoute, type CampusMeta, type WView } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Semester, type SemPos } from '../src/semester';
import { Wonders, type WPlayer } from '../src/wonders';
import { PRE } from '../src/wonders-script';

const campus = new URL('../../client/public/campus/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('campus.json', campus), 'utf8')) as CampusMeta;
const ints = new Interiors(JSON.parse(readFileSync(new URL('interiors.json', campus), 'utf8')));
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(new URL('campus.bin', campus)))));
const store = new Store(':memory:'), dir = mkdtempSync(join(tmpdir(), 'wonders-pre-'));
let now = Date.UTC(2026, 10, 5, 15, 30);
try {
  const game = new Game(store.db, meta, dir), sem = new Semester(store.db, meta, ints, game, () => ({ kind: 'clear', intensity: 0, text: '晴' }), () => now);
  assert.equal(game.animals().length, 0, 'mysteries must remain playable on an empty campus');
  game.semOf = a => sem.state(a);
  const reg = store.register('preaudit', randomUUID(), '前置测试员', '');
  if (typeof reg === 'string') throw new Error(reg);
  const acct = reg.account.id;
  const p: WPlayer = { id: 1, account: { id: acct }, name: '前置测试员', line: 1, level: null, x: 0, y: 0, state: 0, movedAt: now };
  let view: WView;
  const w = new Wonders(store.db, ints, {
    access: a => game.wonderAccess(a), claimTicket: a => game.claimWonderTicket(a), useTicket: a => game.useWonderTicket(a), changed: () => {},
    send: (_p, m) => { if ((m as { v?: WView }).v) view = (m as { v: WView }).v; }, toast: () => {},
    place: (q, line, level, x, y) => Object.assign(q, { line, level, x, y }), byAcct: () => p, nearby: () => [p],
    mystDone: (a, id) => (sem.state(a).myst[id] ?? 0) >= MYST_BY_ID[id].steps.length, reward: () => {}, isStudent: () => true,
  });
  const pos = (): SemPos => ({ x: p.x, y: p.y, b: p.level?.b ?? null, f: p.level?.f ?? 0, sat: 0 });
  game.give(acct, WONDER_TICKET); w.handle(p, { op: 'use-ticket' });
  const preAct = (id: string, code?: string) => {
    const target = view!.pre!.steps.find(s => s.id === id)?.at;
    assert(target, `${id} should be offered`);
    const fl = ints.floor(target.b, target.f)!;
    const from = target.f === 0 ? ints.get(target.b)!.plan.doors[0] : null;
    assert(floorRoute(fl, from ? { x: from.ix, y: from.iy } : ints.get(target.b)!.lifts[0], [target], target.r), `${id} not reachable`);
    Object.assign(p, { level: { b: target.b, f: target.f }, x: target.x, y: target.y });
    w.handle(p, { op: 'pre', id, code });
  };
  preAct('p_notice'); assert.equal(view!.pre!.count, 1);
  assert(view!.pre!.steps.some(s => s.id === 'p_myst'));
  game.give(acct, 'flashlight');
  let spots = 0;
  for (const m of MYSTERIES) {
    sem.handle(acct, { t: 'sem', op: 'objective', id: `myst:${m.id}`, on: true }, pos());
    for (let i = 0; i < m.steps.length; i++) {
      const s = m.steps[i], loc = s.where;
      if (loc.b) {
        const b = ints.get(loc.b)!;
        const fl = b.floor(loc.f ?? 0), starts = b.lifts.length ? b.lifts : b.plan.doors.map(d => ({ x: d.ix, y: d.iy }));
        assert(starts.some(start => floorRoute(fl, start, [loc], loc.r)), `unreachable public mystery: ${m.id}:${i}`);
      } else {
        const at = world.nearestFree(loc.x, loc.y, .3, loc.r);
        assert(at && Math.hypot(at.x - loc.x, at.y - loc.y) <= loc.r, `no free outdoor interaction for ${m.id}:${i}`);
      }
      spots++;
      if (s.when) {
        const [hh, mm] = s.when[0].split(':').map(Number);
        now = Date.UTC(2026, 10, 5, hh - 8, mm + 1);
      }
      Object.assign(p, { level: loc.b ? { b: loc.b, f: loc.f ?? 0 } : null, x: loc.x, y: loc.y });
      if (m.id === 'blackcat' && i === 0) {
        assert.equal(game.count(acct, 'cat_can'), 0);
        const missing = sem.handle(acct, { t: 'sem', op: 'myst', id: m.id, step: i }, pos());
        assert.equal(missing.changed, undefined, 'black cat requires an offering');
        assert(missing.toast?.includes('猫罐头'));
        assert.equal(game.buy(acct, 'rescue', 'cat_can', 1, pos()), null);
      }
      for (const [item, n] of Object.entries(s.need?.items ?? {})) if (game.count(acct, item) < n) game.give(acct, item, n - game.count(acct, item));
      const result = sem.handle(acct, { t: 'sem', op: 'myst', id: m.id, step: i }, pos());
      assert(result.changed, `${m.id}:${i} failed: ${result.toast}`);
      assert.equal(sem.state(acct).myst[m.id], i + 1);
      if (m.id === 'blackcat' && i === 0) assert.equal(game.count(acct, 'cat_can'), 0, 'offering consumed once');
      const coins = game.state(acct)!.coins, credits = sem.state(acct).credits;
      sem.handle(acct, { t: 'sem', op: 'myst', id: m.id, step: i }, pos());
      assert.equal(game.state(acct)!.coins, coins); assert.equal(sem.state(acct).credits, credits);
      w.sendView(p);
    }
    console.log(`PASS campus mystery ${m.id}: location, acceptance, time/items and duplicate-step rejection`);
  }
  assert.equal(view!.pre!.count, 2, 'corridor and shelf404 should advance the entry prerequisite');
  for (const id of ['p_paper', 'p_log', 'p_card']) preAct(id);
  preAct('p_door', 'incorrect'); assert.equal(view!.pre!.done, false);
  preAct('p_door', PRE.find(s => s.id === 'p_door')!.code![0]);
  assert(view!.pre!.done); assert.equal(view!.pre!.count, PRE.length);
  w.handle(p, { op: 'lobby' }); assert(view!.lobby?.isHost);
  w.handle(p, { op: 'start', mode: 'new' }); assert(view!.run);
  w.handle(p, { op: 'leave' }); assert.equal(view!.run, null); assert.equal(view!.participation, 'paused');
  assert(game.wonderAccess(acct).unlocked); assert.equal(p.line, 1);
  console.log(`PASS full entry prerequisite (${PRE.length} steps) through start/leave; ${spots} campus-mystery locations`);
} finally { store.db.close(); rmdirSync(dir); }
