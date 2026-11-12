/** Ticket purchases, permanent access, saved progress and accepted-task ranking on an isolated database. */
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Interiors, PASSPORT_STAMPS, WONDER_TICKET, WONDER_TICKET_REQUIREMENTS, taskEntries, type CampusMeta, type WView } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, day } from '../src/game';
import { Semester } from '../src/semester';
import { Wonders, type WPlayer } from '../src/wonders';

const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
const dir = mkdtempSync(join(tmpdir(), 'cziu-ticket-')), store = new Store(':memory:');
let checks = 0;
const check = (name: string, fn: () => void) => { fn(); checks++; console.log(`PASS ${name}`); };
try {
  const game = new Game(store.db, meta, dir), sem = new Semester(store.db, meta, ints, game, () => null);
  game.semOf = a => sem.state(a);
  const reg = store.register('ticketcheck', randomUUID(), '门票测试员', '');
  if (typeof reg === 'string') throw new Error(reg);
  const id = reg.account.id;
  const p: WPlayer = { id: 1, account: { id }, name: '门票测试员', x: 0, y: 0, state: 0, line: 1, level: null, movedAt: Date.now() };
  let view: WView;
  const w = new Wonders(store.db, ints, {
    send: (_p, m) => { if ((m as { v?: WView }).v) view = (m as { v: WView }).v; }, toast: () => {},
    place: (q, line, level, x, y) => Object.assign(q, { line, level, x, y }), byAcct: () => p, nearby: () => [p],
    mystDone: () => false, reward: () => {}, isStudent: () => true, access: a => game.wonderAccess(a),
    claimTicket: a => game.claimWonderTicket(a), useTicket: a => game.useWonderTicket(a), changed: () => {},
  });
  w.online(p);
  check('new accounts have no story task; direct begin, accept and use cannot bypass the ticket', () => {
    for (const op of ['begin', 'accept', 'use-ticket', 'lobby', 'start']) w.handle(p, { op });
    assert.equal(view!.access.unlocked, false); assert.equal(view!.pre!.steps.length, 0);
    assert.equal(w.runOf(p), null); assert.equal(taskEntries(game.state(id), view!, meta).length, 0);
  });
  const desk = w.ticketDesk; Object.assign(p, { x: desk.x, y: desk.y, level: { b: desk.b, f: desk.f } });
  check('each unmet condition blocks charging and issuing', () => {
    assert.equal(WONDER_TICKET_REQUIREMENTS.price, 10000);
    assert.equal(game.wonderAccess(id).price, 10000);
    store.db.prepare('update accounts set coins = 11000 where id = ?').run(id);
    assert.match(game.claimWonderTicket(id)!, /护照/);
    store.mergeStamps(id, Object.fromEntries(PASSPORT_STAMPS.map(s => [s, Date.now()])));
    assert.match(game.claimWonderTicket(id)!, /成就/);
    game.syncExploration(id, { v: { walkM: 10000, rides: 5, benchSits: 1, laps: 1, lapBest: 60000, skipBest: 6, night: 1, rain: 1, photos: 1, notices: 1, chats: 50 }, seen: {}, met: {} }, new Map());
    assert.match(game.claimWonderTicket(id)!, /每日委托/);
    store.db.prepare('update accounts set quest_total = 9, coins = 9999 where id = ?').run(id);
    assert.equal(game.claimWonderTicket(id), '需要 10000 校园币');
    assert.equal(game.state(id)!.coins, 9999); assert.equal(game.count(id, WONDER_TICKET), 0);
  });
  check('the former 100-coin balance cannot purchase a ticket or lose coins', () => {
    store.db.prepare('update accounts set coins = 100 where id = ?').run(id);
    assert.equal(game.claimWonderTicket(id), '需要 10000 校园币');
    assert.equal(game.state(id)!.coins, 100); assert.equal(game.count(id, WONDER_TICKET), 0);
  });
  check('remote purchase is rejected, a desk purchase costs exactly 10000 and does not start a task', () => {
    store.db.prepare('update accounts set coins = 10000 where id = ?').run(id);
    p.level = null; w.handle(p, { op: 'ticket' }); assert.equal(game.state(id)!.coins, 10000);
    p.level = { b: desk.b, f: desk.f }; w.handle(p, { op: 'ticket' });
    assert.equal(game.state(id)!.coins, 0); assert.equal(game.count(id, WONDER_TICKET), 1);
    assert.equal(view!.access.unlocked, false); assert.equal(w.investigating(id), false);
    assert.equal(taskEntries(game.state(id), view!, meta).length, 0);
    w.handle(p, { op: 'ticket' }); assert.equal(game.count(id, WONDER_TICKET), 1); assert.equal(game.state(id)!.coins, 0);
  });
  check('using the inventory ticket consumes it once, permanently opens the activity and accepts its task', () => {
    w.handle(p, { op: 'use-ticket' }); assert(game.wonderAccess(id).unlocked);
    assert.equal(game.count(id, WONDER_TICKET), 0); assert(w.investigating(id));
    assert.equal(taskEntries(game.state(id), view!, meta)[0].id, 'wonders');
    for (const b of ['canteen1', 'library', 'admin', null]) assert(w.levelAllowed(p, b));
    w.handle(p, { op: 'use-ticket' }); assert.equal(game.state(id)!.coins, 0);
    w.handle(p, { op: 'pause' }); w.handle(p, { op: 'begin' }); assert(w.investigating(id));
    assert(game.claimWonderTicket(id)); assert.equal(game.state(id)!.coins, 0);
    const restored = new Game(store.db, meta, dir); assert(restored.wonderAccess(id).unlocked);
  });
  check('daily completion increments once even after the reputation cap; rollover keeps total', () => {
    const q = { slot: 0, tpl: 'book', from: 'dorm_1', to: 'library', step: 2, coins: 8, gift: null };
    store.db.prepare('update accounts set quest_day = ?, quests = ?, quest_total = 8, rep_day = ?, rep_today = 30 where id = ?').run(day(), JSON.stringify([q]), day(), id);
    game.give(id, 'book'); game.quest(id, 'act', 0, { x: 0, y: 0, b: 'library' });
    assert.equal(game.questTotal(id), 9); game.quest(id, 'act', 0, { x: 0, y: 0, b: 'library' }); assert.equal(game.questTotal(id), 9);
    store.db.prepare("update accounts set quest_day = '2000-01-01' where id = ?").run(id); game.quests(id); assert.equal(game.questTotal(id), 9);
  });
  check('only accepted objectives appear and rank from large stories to everyday jobs', () => {
    const pos = { x: 0, y: 0, b: null, f: 0, sat: 0 };
    for (const target of ['semester', 'donate', 'craft:paper_plane', 'myst:corridor']) sem.handle(id, { t: 'sem', op: 'objective', id: target, on: true }, pos);
    game.quest(id, 'take', 0, pos);
    const state = game.state(id)!;
    const rows = taskEntries(state, view!, meta, 'sf');
    assert(rows.some(t => t.id === 'semester')); assert(rows.some(t => t.kind === 'daily')); assert(rows.some(t => t.id === 'donate'));
    assert(rows.every((r, i) => i === 0 || rows[i - 1].rank <= r.rank));
    sem.handle(id, { t: 'sem', op: 'objective', id: 'donate', on: false }, pos);
    assert(!taskEntries(game.state(id), view!, meta).some(t => t.id === 'donate'));
    game.give(id, 'newspaper'); sem.handle(id, { t: 'sem', op: 'craft', r: 'paper_plane' }, pos);
    assert(!taskEntries(game.state(id), view!, meta).some(t => t.id === 'craft:paper_plane'));
  });
  check('the ticket counter has a reachable interaction position on the service-center floor', () => {
    const floor = ints.floor(desk.b, desk.f)!;
    const near = floor.nearestFree(desk.x, desk.y, .3, desk.r);
    assert(near && Math.hypot(near.x - desk.x, near.y - desk.y) <= desk.r);
  });
  check('surplus coins remain after purchase and duplicate use or purchase never charges again', () => {
    const extra = store.register('ticketsurplus', randomUUID(), '余款测试员', '');
    if (typeof extra === 'string') throw new Error(extra);
    const extraId = extra.account.id;
    store.db.prepare(`update accounts set coins = 10001, quest_total = 9,
      stamps = (select stamps from accounts where id = ?),
      exploration = (select exploration from accounts where id = ?) where id = ?`).run(id, id, extraId);
    assert.equal(game.claimWonderTicket(extraId), null);
    assert.equal(game.state(extraId)!.coins, 1); assert.equal(game.count(extraId, WONDER_TICKET), 1);
    assert(game.claimWonderTicket(extraId)); assert.equal(game.state(extraId)!.coins, 1);
    assert.equal(game.useWonderTicket(extraId), null); assert(game.wonderAccess(extraId).unlocked);
    assert(game.useWonderTicket(extraId)); assert(game.claimWonderTicket(extraId));
    assert.equal(game.state(extraId)!.coins, 1); assert.equal(game.count(extraId, WONDER_TICKET), 0);
  });
  console.log(`${checks} ticket and task groups passed`);
} finally { store.db.close(); rmdirSync(dir); }
