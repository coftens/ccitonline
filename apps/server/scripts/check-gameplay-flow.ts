/** Isolated end-to-end domain checks for accounts, semester, errands and animals. Never opens player data. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Interiors, ITEMS, JOBS, MYSTERIES, QUEST_BY_ID, QUIZ, RECIPES, SPOT_ITEM, SPOT_STRUCT,
  campusTime, quizFor, type CampusMeta, type InteriorsData, type SemMsg,
} from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Semester, type SemPos } from '../src/semester';

const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')) as InteriorsData);
const root = mkdtempSync(join(tmpdir(), 'cziu-gameplay-'));
const store = new Store(join(root, 'test.db'));
const game = new Game(store.db, meta, join(root, 'photos'));
const realNow = Date.now;
let now = Date.UTC(2026, 10, 5, 0, 30);
Date.now = () => now;
const sem = new Semester(store.db, meta, ints, game, () => null, () => now);
game.semOf = a => sem.state(a);
let count = 0;
let failures = 0;
const check = (name: string, test: () => void) => {
  try { test(); count++; console.log(`PASS ${name}`); }
  catch (error) { failures++; console.error(`FAIL ${name}: ${(error as Error).message}`); }
};
function account(name: string) {
  const r = store.register(`qa_${name}`, 'local-test-pass', name, 'tester');
  assert.equal(typeof r, 'object');
  return (r as Exclude<typeof r, string>).account.id;
}
const a = account('first'), b = account('second');
const pos = (place: string): SemPos => {
  const p = meta.labels.find(l => l.id === place)!;
  assert.ok(p, place);
  return { x: p.x, y: p.y, b: null, f: 0, sat: 0 };
};
const outside: SemPos = { x: 0, y: 0, b: null, f: 0, sat: 0 };
const call = (m: SemMsg, at: SemPos = outside, id = a) => sem.handle(id, m, at);
function setSemester(id: number, patch: Record<string, unknown>) {
  store.db.prepare('update accounts set sem = ? where id = ?').run(JSON.stringify({ ...sem.state(id), ...patch }), id);
}
try {
  check('fresh and restarted campuses do not populate animal fixtures', () => {
    assert.equal(game.animals().length, 0);
    assert.equal(new Game(store.db, meta, join(root, 'photos')).animals().length, 0);
  });
  check('registration validates names/accounts/passwords; login and logout invalidate the session', () => {
    assert.equal(typeof store.register('x', 'password', 'third', ''), 'string');
    assert.equal(typeof store.register('qa_third', 'x', 'third', ''), 'string');
    assert.equal(typeof store.register('qa_first', 'password', 'third', ''), 'string');
    assert.equal(typeof store.register('qa_third', 'password', 'first', ''), 'string');
    assert.equal(store.login('qa_first', 'wrong'), null);
    const r = store.login('qa_first', 'local-test-pass');
    assert.ok(r && typeof r === 'object');
    assert.equal(store.session(r.token)?.id, a);
    store.logout(r.token);
    assert.equal(store.session(r.token), null);
  });
  check('daily login, reputation cap, active credit and hunger survive normal reconnects', () => {
    const initial = game.state(a)!;
    assert.equal(initial.credit, 60);
    assert.equal(game.online(a).length, 1);
    assert.equal(game.online(a).length, 0);
    assert.equal(game.state(a)!.coins, initial.coins + 5);
    assert.equal(game.addRep(a, 100, 'test'), 27);
    assert.equal(game.addRep(a, 1, 'test'), 0);
    assert.equal(game.addRep(a, 10, 'adopted', '', false), 10);
    assert.equal(game.active(a, 599), false);
    assert.equal(game.active(a, 1), true);
    assert.equal(game.active(a, 600), false);
    const h = game.hunger(a); now += 90_000;
    assert.ok(game.hunger(a) < h);
    const current = game.hunger(a); game.online(a);
    assert.equal(game.hunger(a), current, 'a second window must not reset hunger');
    game.offline(a); const saved = game.hunger(a); now += 90_000;
    assert.equal(game.hunger(a), saved); game.online(a);
  });
  check('student review is optional, cannot be duplicated and unlocks student features', () => {
    assert.equal(game.role(a), 'player');
    assert.equal(typeof game.applyStudent(a, 'A', '123', ''), 'string');
    assert.equal(game.applyStudent(a, 'Test Student', '2026110501', 'test'), null);
    assert.equal(typeof game.applyStudent(a, 'Test Student', '2026110501', ''), 'string');
    const r = game.students()[0] as { id: number };
    assert.equal(game.reviewStudent(r.id, true, ''), a);
    assert.equal(game.reviewStudent(r.id, true, ''), null);
    assert.equal(game.role(a), 'student');
    game.adjust(a, { rep: 100, credit: 20 });
    assert.equal(game.gate(a, 'adopt'), null);
  });
  check('online credit counts real elapsed time: 599 seconds cannot award; 600 can; disconnect flushes partial minutes', () => {
    const id = account('timed'); game.online(id);
    now += 1000; assert.equal(game.active(id), false);
    now += 540_000; assert.equal(game.active(id), false);
    game.online(id); now += 58_000;
    assert.equal(game.active(id), false); assert.equal(game.state(id)!.credit, 60);
    now += 1000; assert.equal(game.active(id), true); assert.equal(game.state(id)!.credit, 61);
    game.offline(id);
    const short = account('short'); game.online(short); now += 20_000; game.offline(short);
    const saved = store.db.prepare('select active_sec from accounts where id = ?').get(short) as { active_sec: number };
    assert.equal(saved.active_sec, 20); assert.equal(game.state(short)!.credit, 60);
  });
  check('all daily errands progress pickup/delivery once; abandoning returns the parcel', () => {
    const offers = game.quests(a); assert.equal(offers.length, 3);
    for (const q of offers) {
      const item = QUEST_BY_ID[q.tpl].item;
      assert.ok(game.quest(a, 'take', q.slot, outside).text.startsWith('接了'));
      game.quest(a, 'act', q.slot, outside); assert.equal(game.quests(a)[q.slot].step, 1);
      game.quest(a, 'act', q.slot, pos(q.from)); assert.equal(game.count(a, item), 1);
      if (q.slot === 0) {
        game.quest(a, 'drop', q.slot, outside); assert.equal(game.count(a, item), 0);
        game.quest(a, 'take', q.slot, outside); game.quest(a, 'act', q.slot, pos(q.from));
      }
      const coins = game.state(a)!.coins, total = game.questTotal(a);
      assert.ok(game.quest(a, 'act', q.slot, pos(q.to)).done);
      assert.equal(game.state(a)!.coins, coins + q.coins);
      assert.equal(game.questTotal(a), total + 1);
      assert.equal(game.count(a, item), 0);
      assert.equal(game.quest(a, 'act', q.slot, pos(q.to)).done, undefined);
    }
  });
  const room = ints.get('jxl_a')!.at(0).plan.rooms.find(r => r.f[0][0] === 'classroom')!;
  const classroom: SemPos = { x: room.x, y: room.y, b: 'jxl_a', f: 0, sat: 30 };
  check('class attendance and quiz award once; standing/outdoor sign-in cannot award credits', () => {
    now = Date.UTC(2026, 10, 5, 0, 30);
    assert.equal(call({ t: 'sem', op: 'class' }, outside).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'class' }, { ...classroom, sat: 0 }).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'class' }, classroom).changed, true);
    const credits = sem.state(a).credits;
    assert.equal(call({ t: 'sem', op: 'class' }, classroom).changed, undefined);
    const t = campusTime(now), bell = sem.state(a).today.classes[0];
    const right = QUIZ[quizFor(t.day, bell)][2];
    assert.equal(call({ t: 'sem', op: 'quiz', a: right }, classroom).changed, true);
    assert.equal(sem.state(a).credits, credits + 1);
    assert.equal(call({ t: 'sem', op: 'quiz', a: right }, classroom).changed, undefined);
  });
  check('study and lap boundaries reject repeats and remote actions; activity limits persist', () => {
    assert.equal(call({ t: 'sem', op: 'study' }, classroom).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'study' }, { ...classroom, sat: 60 }).changed, true);
    assert.equal(call({ t: 'sem', op: 'study' }, { ...classroom, sat: 60 }).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'lap', ms: 60_000 }).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'lap', ms: 1000 }, pos('stadium')).changed, undefined);
    now += 60_000;
    assert.equal(call({ t: 'sem', op: 'lap', ms: 60_000 }, pos('stadium')).changed, true);
    assert.equal(call({ t: 'sem', op: 'lap', ms: 60_000 }, pos('stadium')).changed, undefined);
  });
  check('scavenging validates furniture/building and prevents repeated searches', () => {
    const i = meta.structures!.findIndex(s => !!SPOT_STRUCT[s.t]);
    const st = meta.structures![i];
    const here = { ...outside, x: st.x, y: st.y };
    assert.equal(call({ t: 'sem', op: 'search', spot: `s:${i}` }).changed, undefined);
    now += 2000;
    assert.equal(call({ t: 'sem', op: 'search', spot: `s:${i}` }, here).changed, true);
    now += 2000;
    assert.equal(call({ t: 'sem', op: 'search', spot: `s:${i}` }, here).changed, undefined);
    const fl = ints.floor('sx_a', 0)!;
    const n = fl.items.findIndex(it => !!SPOT_ITEM[it.t]), it = fl.items[n];
    now += 2000;
    assert.equal(call({ t: 'sem', op: 'search', spot: `i:sx_a:0:${n}` }, { x: it.x, y: it.y, b: 'sx_a', f: 1, sat: 0 }).changed, undefined);
    now += 2000;
    assert.equal(call({ t: 'sem', op: 'search', spot: `i:sx_a:0:${n}` }, { x: it.x, y: it.y, b: 'sx_a', f: 0, sat: 0 }).changed, true);
  });
  check('all eight recipes consume materials, award output/experience and finish accepted goals', () => {
    assert.equal(call({ t: 'sem', op: 'craft', r: 'fishing_rod' }).changed, undefined);
    setSemester(a, { xp: { int: 100, fit: 100, cha: 100, cra: 100 } });
    const bench = ints.floor('sx_a', 0)!.items.find(it => it.t === 'workbench')!;
    for (const r of RECIPES) {
      for (const [id, n] of Object.entries(r.need)) game.give(a, id, n);
      const n = game.count(a, r.out);
      call({ t: 'sem', op: 'objective', id: `craft:${r.id}`, on: true });
      if (r.at === 'bench') assert.equal(call({ t: 'sem', op: 'craft', r: r.id }).changed, undefined);
      assert.equal(call({ t: 'sem', op: 'craft', r: r.id }, { x: bench.x, y: bench.y, b: 'sx_a', f: 0, sat: 0 }).changed, true, r.id);
      assert.equal(game.count(a, r.out), n + (r.n ?? 1));
      assert.ok(!sem.state(a).objectives!.includes(`craft:${r.id}`));
    }
  });
  check('all four jobs require a real shift and pay only once after the shift', () => {
    now = Date.UTC(2026, 10, 5, 4, 0); // lunch in campus time
    for (const j of JOBS) {
      const at = pos(j.place[0]);
      assert.equal(call({ t: 'sem', op: 'job', job: j.id }).job?.ok, false);
      assert.equal(call({ t: 'sem', op: 'job', job: j.id }, at).job?.ok, true);
      now += 42_000;
      const coins = game.state(a)!.coins;
      assert.equal(call({ t: 'sem', op: 'job', job: j.id, end: true, score: 30 }, at).changed, true);
      assert.equal(game.state(a)!.coins, coins + 13);
      assert.equal(call({ t: 'sem', op: 'job', job: j.id, end: true, score: 30 }, at).changed, undefined);
    }
  });
  check('blind boxes, paper planes, reading and donations use inventory and complete goals', () => {
    assert.equal(call({ t: 'sem', op: 'gacha' }).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'gacha' }, pos('mart_n')).changed, true);
    const planes = game.count(a, 'paper_plane');
    assert.equal(call({ t: 'sem', op: 'toy', item: 'paper_plane' }).changed, true);
    assert.equal(game.count(a, 'paper_plane'), planes - 1);
    const book = ITEMS.find(i => i.xp)!; game.give(a, book.id);
    assert.equal(call({ t: 'sem', op: 'read', item: book.id }).changed, true);
    assert.equal(call({ t: 'sem', op: 'read', item: book.id }).changed, undefined);
    call({ t: 'sem', op: 'objective', id: 'donate', on: true });
    assert.equal(call({ t: 'sem', op: 'donate' }).changed, undefined);
    assert.equal(call({ t: 'sem', op: 'donate' }, pos('rescue_station')).changed, true);
    assert.ok(!sem.state(a).objectives!.includes('donate'));
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=', 'base64');
  check('player animal registration validates station/photo, persists and prevents duplicate registrations', () => {
    const draft = { species: 'cat', coat: 'orange', collar: 'red', persona: 'friendly', zone: 'station', name: 'QA Cat', intro: 'test animal' };
    assert.equal(typeof game.adopt(a, 'first', draft, png, outside), 'string');
    assert.equal(typeof game.adopt(a, 'first', draft, null, pos('rescue_station')), 'string');
    const pet = game.adopt(a, 'first', draft, png, pos('rescue_station'));
    assert.equal(typeof pet, 'object');
    assert.equal(game.animals().length, 1);
    assert.deepEqual(new Game(store.db, meta, join(root, 'photos')).animals(), game.animals());
    assert.equal(typeof game.adopt(a, 'first', draft, png, pos('rescue_station')), 'string');
  });
  check('animal food/toys require inventory; affection, bestiary and comments are persistent', () => {
    const cat = game.animals().find(x => x.species === 'cat' && x.move.p === 'friendly')!;
    const here = { ...outside, x: cat.x, y: cat.y };
    assert.equal(game.pet(a, cat.id, 'pet', undefined, outside).ok, false);
    assert.equal(game.pet(a, cat.id, 'pet', undefined, here).ok, true);
    const food = ITEMS.find(x => x.feeds === 'cat')!, toy = 'teaser';
    if (game.count(a, food.id)) game.take(a, food.id, game.count(a, food.id));
    assert.equal(game.pet(a, cat.id, 'feed', food.id, here).ok, false);
    game.give(a, food.id); game.give(a, toy);
    assert.equal(game.pet(a, cat.id, 'feed', food.id, here).ok, true);
    assert.equal(game.count(a, food.id), 0);
    assert.equal(game.pet(a, cat.id, 'play', toy, here).ok, true);
    assert.equal(game.count(a, toy), 1);
    assert.ok(game.bestiary(a).length);
    assert.equal(game.comment(a, 'first', cat.id, 'test comment'), null);
    assert.ok(game.detail(cat.id, a)!.comments.length);
  });
  check('photo approval/hide/reapproval preserves the image and its access control', () => {
    const id = game.addPhoto(a, 'first', 1, png); assert.equal(typeof id, 'number');
    assert.equal(game.photo(id as number), null);
    assert.ok(game.photo(id as number, a));
    game.setPhoto(id as number, 'ok'); assert.ok(game.photo(id as number));
    game.setPhoto(id as number, 'hidden'); assert.equal(game.photo(id as number), null);
    assert.ok(game.photo(id as number, 0, true), 'admin must retain a hidden photo for review');
    game.setPhoto(id as number, 'ok'); assert.ok(game.photo(id as number), 'reapproval must restore the image');
  });
  check('animal nominations/votes, rating limits and player relationships persist', () => {
    game.adjust(b, { role: 'student', rep: 100, credit: 20 });
    const r = game.propose(a, 'first', 1, 'intro', 'A new test introduction');
    assert.equal(typeof r, 'object');
    const id = (r as { id: number }).id;
    assert.notEqual(typeof game.vote(b, 1, id), 'string');
    assert.notEqual(typeof game.vote(b, 1, id), 'string');
    assert.equal(game.rate(a, 'first', 'canteen1', 5, 'test rating'), null);
    assert.equal(typeof game.rate(a, 'first', 'canteen1', 4, ''), 'string');
    assert.equal(game.ratings('canteen1').n, 1);
    store.follow(a, b, true); assert.equal(store.following(a)[0].id, b);
    store.follow(a, b, false); assert.equal(store.following(a).length, 0);
    assert.equal(game.relate(a, b, 'friend'), null);
    assert.equal(game.relKind(a, b), 'friend');
    assert.equal(game.unrelate(a, b), true);
    assert.equal(game.relKind(a, b), null);
  });
  check('graduation requires 100 credits and all seven investigations; rewards only once', () => {
    assert.equal(call({ t: 'sem', op: 'graduate' }, pos('admin')).changed, undefined);
    call({ t: 'sem', op: 'objective', id: 'semester', on: true });
    setSemester(a, { credits: 100, myst: Object.fromEntries(MYSTERIES.map(m => [m.id, m.steps.length])) });
    assert.equal(call({ t: 'sem', op: 'graduate' }, pos('admin')).changed, true);
    assert.equal(game.count(a, 'diploma'), 1);
    assert.equal(call({ t: 'sem', op: 'graduate' }, pos('admin')).changed, undefined);
    assert.ok(sem.state(a).graduated);
    const reloaded = new Semester(store.db, meta, ints, game, () => null, () => now);
    assert.deepEqual(reloaded.state(a), sem.state(a));
  });
} finally {
  Date.now = realNow;
  store.db.close();
}
console.log(`${count} gameplay groups passed; ${failures} failed`);
process.exitCode = failures ? 1 : 0;
