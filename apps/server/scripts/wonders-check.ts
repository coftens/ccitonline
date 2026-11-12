/** Regression checks for saved locks, private clues and safe story arrivals, using the real interiors. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Interiors, floorRoute, packState, WONDER_TICKET_REQUIREMENTS, type WView } from '@cziu/shared';
import {visualDecor,composeWonderRoom,stageWonderDecor,type VisualDecor} from '../../client/src/world/wonderSceneLayout';
import { Wonders, type WPlayer } from '../src/wonders';
import { CLUB, DECOR, DRESS, NODES, PRE, findRoom } from '../src/wonders-script';

const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
let passed = 0;
function check(name: string, test: () => void) { test(); console.log(`PASS ${name}`); passed++; }
function harness(count = 2) {
  const db = new DatabaseSync(':memory:'), views = new Map<number, WView>();
  const unlocked = new Set<number>(), tickets = new Set<number>();
  const people: WPlayer[] = Array.from({ length: count }, (_, i) => ({ id: i + 1, account: { id: i + 1 }, name: `test${i + 1}`, x: 0, y: 0, line: 1, level: { b: 'jxl_a', f: 4 }, state: packState(0, false, false), movedAt: Date.now() }));
  const w = new Wonders(db, ints, {
    access: a => ({ unlocked: unlocked.has(a), ticketOwned: tickets.has(a), stamps: 20, stampTotal: 20, achievements: 10, achievementNeed: 10, errands: 9, errandNeed: 9, coins: WONDER_TICKET_REQUIREMENTS.price, price: WONDER_TICKET_REQUIREMENTS.price }),
    claimTicket: a => { tickets.add(a); return null; },
    useTicket: a => { if (!tickets.has(a)) return '没有门票'; tickets.delete(a); unlocked.add(a); return null; }, changed: () => {},
    send: (p, m) => { const msg = m as { v?: WView }; if (msg.v) views.set(p.id, msg.v); }, toast: () => {},
    place: (p, line, level, x, y) => { Object.assign(p, { line, level, x, y, movedAt: Date.now() }); },
    byAcct: (id) => people.find((p) => p.account!.id === id) ?? null, nearby: () => people, mystDone: () => true, reward: () => {}, isStudent: () => true,
  });
  assert.deepEqual(w.problems, []);
  const club = w['spot'](CLUB);
  for (const p of people) { Object.assign(p, { x: club.x, y: club.y }); db.prepare('insert into wonder_pre values (?, ?)').run(p.id, JSON.stringify(PRE.map((p) => p.id))); }
  const start = (save?: unknown) => {
    if (save) db.prepare('insert or replace into wonder_saves values (1, ?, 0)').run(JSON.stringify(save));
    for (const p of people) { unlocked.add(p.id); w.handle(p, { op: 'begin' }); }
    w.handle(people[0], { op: 'lobby' });
    for (const p of people.slice(1)) w.handle(p, { op: 'join', host: 1 });
    for (const p of people.slice(1)) w.handle(p, { op: 'ready', mode: 'on' });
    w.handle(people[0], { op: 'start', mode: save ? 'continue' : 'new' });
    assert(views.get(1)?.run);
  };
  const act = (id: string) => { const n = NODES.find((n) => n.id === id)!; if (n.at) { const s = w['spot'](n.at); Object.assign(people[0], { x: s.x, y: s.y, level: { b: s.b, f: s.f } }); } w.handle(people[0], { op: 'act', id, code: n.answer?.[0] }); };
  return { db, views, people, w, start, act, unlocked, tickets };
}

check('ticket claims require the desk; only using the item activates investigation, never campus locks', () => {
  const h = harness(1), p = h.people[0];
  h.db.prepare('delete from wonder_pre').run();
  h.w.online(p);
  assert.equal(h.views.get(1)!.participation, 'available');
  assert.deepEqual(h.views.get(1)!.pre!.steps, []);
  h.w.handle(p, { op: 'begin' });
  assert.equal(h.views.get(1)!.participation, 'available');
  const spot = h.w['spot'](PRE[0].at!);
  Object.assign(p, { x: spot.x, y: spot.y, level: { b: spot.b, f: spot.f } });
  h.w.handle(p, { op: 'pre', id: PRE[0].id });
  assert.equal(h.views.get(1)!.pre!.count, 0);
  h.w.handle(p, { op: 'ticket' }); assert.equal(h.tickets.size, 0);
  const desk = h.w.ticketDesk;
  Object.assign(p, { x: desk.x, y: desk.y, level: { b: desk.b, f: desk.f } });
  for (const op of ['ticket', 'use-ticket', 'pause']) {
    h.w.handle(p, { op });
    assert.equal(h.w.runOf(p), null);
    assert.equal(h.w.lineOf(1), null);
    for (const b of ['canteen1', 'library', 'jxl_a', 'admin', null]) assert(h.w.levelAllowed(p, b));
    if (op === 'use-ticket') {
      assert(h.views.get(1)!.pre!.steps.length > 0);
      Object.assign(p, { x: spot.x, y: spot.y, level: { b: spot.b, f: spot.f } });
      h.w.handle(p, { op: 'pre', id: PRE[0].id });
      assert(h.views.get(1)!.pre!.count > 0);
    } else assert.equal(h.views.get(1)!.pre!.steps.length, 0);
  }
  const count = h.views.get(1)!.pre!.count;
  h.w.offline(p); h.w.online(p);
  assert.equal(h.views.get(1)!.participation, 'paused');
  assert.equal(h.views.get(1)!.pre!.count, count);
  h.db.close();
});

check('lobbies require every teammate to be ready and on the same floor; leaving releases restrictions', () => {
  const h = harness(), [a, b] = h.people;
  h.w.handle(a, { op: 'start' }); assert.equal(h.w.runOf(a), null);
  for (const p of h.people) { h.unlocked.add(p.id); h.w.handle(p, { op: 'begin' }); }
  h.w.handle(a, { op: 'lobby' }); h.w.handle(b, { op: 'join', host: 1 });
  h.w.handle(a, { op: 'start' }); assert.equal(h.w.runOf(a), null);
  h.w.handle(b, { op: 'ready', mode: 'on' }); b.level = { b: 'jxl_a', f: 3 };
  h.w.handle(a, { op: 'start' }); assert.equal(h.w.runOf(a), null);
  b.level = { b: 'jxl_a', f: 4 };
  h.w.handle(a, { op: 'start' }); assert(h.w.runOf(a));
  assert.equal(h.w.levelAllowed(a, 'canteen1'), false);
  const id = h.w.runOf(a)!.id;
  h.w.handle(a, { op: 'start' }); assert.equal(h.w.runOf(a)!.id, id);
  h.w.handle(a, { op: 'leave' }); assert(h.w.levelAllowed(a, 'canteen1'));
  assert.equal(h.views.get(1)!.participation, 'paused'); assert.equal(a.line, 1);
  h.w.handle(b, { op: 'leave' }); assert.equal(h.w.runOf(b), null);
  h.db.close();
});

check('old enrollment progress is preserved without enabling investigation on upgrade', () => {
  const h = harness(1), before = h.db.prepare('select json from wonder_pre where acct = 1').get();
  // Reconstructing the service exercises the database migration using existing progress.
  const upgraded = new Wonders(h.db, ints, h.w['d']);
  upgraded.online(h.people[0]);
  assert.equal(h.views.get(1)!.participation, 'available');
  assert.equal(h.views.get(1)!.access.unlocked, false);
  assert.deepEqual(h.db.prepare('select json from wonder_pre where acct = 1').get(), before);
  assert.equal(upgraded.runOf(h.people[0]), null);
  assert(upgraded.levelAllowed(h.people[0], 'canteen1'));
  h.db.close();
});

check('121 randomized lecture-hall arrivals are free and can reach the final lectern', () => {
  const h = harness(1), n = NODES.find((n) => n.id === 'n_flee')!, center = h.w['spot'](n.fx!.tp!), goal = h.w['spot'](NODES.find((n) => n.id === 'n_final')!.at!);
  const fl = ints.floor(center.b, center.f)!;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const [x, y] = h.w['free'](center.b, center.f, center.x - 0.5 + i / 10, center.y - 0.5 + j / 10);
    assert(!fl.circleBlocked(x, y, 0.3)); assert(floorRoute(fl, { x, y }, [goal], goal.r));
  }
  h.db.close();
});

check('hidden-room locks survive save, leave and continue', () => {
  const h = harness(1); h.start();
  const before = h.views.get(1)!.run!.seals;
  h.w.handle(h.people[0], { op: 'leave' }); h.start(JSON.parse((h.db.prepare('select json from wonder_saves').get() as { json: string }).json));
  assert.deepEqual(h.views.get(1)!.run!.seals, before);
  assert(before.every((s) => !s.endsWith(':-1'))); h.db.close();
});

for (const count of [1, 2, 3, 4]) check(`${count} players receive all three private clue pages; reconnect and resume keep them`, () => {
  const h = harness(count); h.start(); const r = h.w.runOf(h.people[0])!;
  r.done = NODES.slice(0, NODES.findIndex((n) => n.id === 'n_pages')).map((n) => n.id); r.ch = 5;
  h.act('n_pages'); const expected = NODES.find((n) => n.id === 'n_pages')!.pages!.flat();
  assert.deepEqual([...new Set(h.people.flatMap((p) => h.views.get(p.id)!.run!.notes!))].sort(), [...expected].sort());
  for (const p of h.people) { const before = h.views.get(p.id)!.run!.notes; h.w.offline(p); h.w.online(p); assert.deepEqual(h.views.get(p.id)!.run!.notes, before); }
  const save = JSON.parse((h.db.prepare('select json from wonder_saves where owner=1').get() as { json: string }).json);
  const restored = harness(count); restored.start(save);
  for (const p of restored.people) assert.deepEqual(restored.views.get(p.id)!.run!.notes, h.views.get(p.id)!.run!.notes);
  restored.db.close(); h.db.close();
});

check('a fallen player hands over clues and revives on the next completed task', () => {
  const h = harness(); h.start(); const r = h.w.runOf(h.people[0])!;
  r.done = NODES.slice(0, NODES.findIndex((n) => n.id === 'n_pages')).map((n) => n.id); r.ch = 5;
  h.act('n_pages'); const notes = h.views.get(2)!.run!.notes!;
  h.w['kill'](r, 2, 'regression'); assert(h.views.get(2)!.run!.members[1].down);
  assert(notes.every((line) => h.views.get(1)!.run!.notes!.includes(line)));
  h.w['done'](r, NODES.find((n) => n.id === 'n_shelves')!);
  assert(!h.views.get(2)!.run!.members[1].down); h.db.close();
});

check('old numeric locks still open when their key is used', () => {
  const h = harness(1); h.start(); const r = h.w.runOf(h.people[0])!;
  r.seals = h.views.get(1)!.run!.seals; r.ch = 6; r.done.push('n_eyes');
  h.act('n_key'); assert(!h.views.get(1)!.run!.seals.some((s) => s.startsWith('admin:3:'))); h.db.close();
});
check('cold-room props and the mirror are inside their named rooms', () => {
  const h = harness(1);
  for (const id of ['d_hook1','d_hook2','d_bag','d_cold','d_mirror']) {
    const d = DECOR.find((d) => d.id === id)!, s = h.w['spot'](d.at), ib = ints.get(s.b)!;
    assert.equal(ib.regionIdAt(s.x,s.y), findRoom(ib.plan.rooms,s.f,d.at.room!)!.id);
  }
  const mirror = h.w['spot'](DECOR.find(d=>d.id==='d_mirror')!.at);
  assert(mirror.x > 775 && mirror.y > 400, 'mirror must be in E east-end toilet, not D');
  h.db.close();
});
check('one person cannot hold two overlapping seats for a two-person team', () => {
  const h=harness();h.start();const r=h.w.runOf(h.people[0])!,node=NODES.find(n=>n.id==='n_here')!;
  r.ch=2;r.done=NODES.slice(0,NODES.indexOf(node)).map(n=>n.id);
  const s=h.w['spot'](node.spots![0]);Object.assign(h.people[0],{x:s.x,y:s.y,level:{b:s.b,f:s.f}});
  h.w.tick(.2);assert.equal(r.hold.get(node.id),0);
  const s2=h.w['spot'](node.spots![1]);Object.assign(h.people[1],{x:s2.x,y:s2.y,level:{b:s2.b,f:s2.f}});
  h.w.tick(.2);assert((r.hold.get(node.id)??0)>0);h.db.close();
});
check('black car warns, charges, downs one player and assigns a living spectator target', () => {
  const h=harness();h.start();const r=h.w.runOf(h.people[0])!,car=r.cars[0];r.rules=true;
  Object.assign(h.people[0],{x:car.x+3,y:car.y,level:null});h.w.tick(.2);assert.equal(car.st,'rev');
  for(let i=0;i<20;i++)h.w.tick(.2);
  assert(r.members.get(1)!.down);assert.equal(r.members.get(2)!.down,0);assert.equal(r.watch.get(1),2);
  h.w['kill'](r,2,'whole team caught');assert([...r.members.values()].every(m=>!m.down));
  h.db.close();
});
check('solo final hold finishes before the chaser reaches the arrival aisle', () => {
  const h=harness(1);h.start();const r=h.w.runOf(h.people[0])!,flee=NODES.find(n=>n.id==='n_flee')!;
  const original=Date.now;let now=original();Date.now=()=>now;
  try {
    r.done=NODES.slice(0,NODES.indexOf(flee)+1).map(n=>n.id);r.ch=7;
    h.w['fx'](r,flee.fx!);
    for(let i=0;i<65;i++){now+=200;h.people[0].movedAt=now;h.w.tick(.2);}
    assert(r.done.includes('n_hold'));assert(!r.members.get(1)!.down);
  } finally {Date.now=original;h.db.close();}
});
check('refreshing authentication during a run keeps the current building and position', () => {
  const h = harness(1); h.start();
  const p = h.people[0], door = ints.get('canteen1')!.plan.doors[0];
  Object.assign(p, { level: { b: 'canteen1', f: 0 }, x: door.ix, y: door.iy });
  h.w.online(p);
  assert.deepEqual(p.level, { b: 'canteen1', f: 0 });
  assert.equal(p.x, door.ix); assert.equal(p.y, door.iy);
  h.w.offline(p); h.w.online(p);
  p.x += 1; const currentX = p.x;
  h.w.online(p); assert.equal(p.x, currentX, 'a second auth must not restore the old disconnect position');
  h.db.close();
});

check('offline teammates reconnect to a story teleport that happened while they were away', () => {
  const h = harness(); h.start(); const r = h.w.runOf(h.people[0])!;
  h.w.offline(h.people[1]);
  const checkpoint = NODES.find(n => n.id === 'n_flee')!.fx!.tp!;
  h.w['tpAll'](r, checkpoint);
  h.w.online(h.people[1]);
  assert.deepEqual(h.people[1].level, h.people[0].level);
  assert.equal(h.people[1].x, h.people[0].x); assert.equal(h.people[1].y, h.people[0].y);
  h.db.close();
});

check('an expired offline leader hands over pages and the save to the remaining team', () => {
  const h = harness(); h.start(); const r = h.w.runOf(h.people[0])!;
  r.pageOf.set(1, ['offline leader clue']);
  h.w.offline(h.people[0]);
  r.members.get(1)!.left = Date.now() - 11 * 60_000;
  h.w.tick(0);
  assert.equal(r.owner, 2); assert.equal(h.w.runOf(h.people[0]), null);
  assert(h.views.get(2)!.run!.notes!.includes('offline leader clue'));
  const save = h.db.prepare('select json from wonder_saves where owner = 2').get() as { json: string };
  assert(save && JSON.parse(save.json).pages.some(([acct, pages]: [number, string[]]) => acct === 2 && pages.includes('offline leader clue')));
  h.db.close();
});

check('a failed bell resets hazards instead of immediately killing players at the checkpoint again', () => {
  const h = harness(1); h.start(); const r = h.w.runOf(h.people[0])!;
  r.rules = true; r.bell = { next: Date.now() - 1000, until: Date.now() + 3000, from: new Map([[1, [0, 0]]]) };
  r.running.set(1, 3.9);
  h.w['save'](r); h.w['fail'](r, 'bell regression');
  assert.equal(r.bell.until, 0); assert.equal(r.bell.from.size, 0); assert.equal(r.running.size, 0);
  h.db.close();
});

check('downed spectators cannot choose a corridor-loop exit for the living teammate', () => {
  const h = harness(); h.start(); const r = h.w.runOf(h.people[0])!, loop = NODES.find(n => n.id === 'n_loop')!;
  r.ch = 1; r.members.get(1)!.down = Date.now();
  const gate = h.w['spot'](loop.gates![0]);
  Object.assign(h.people[0], { level: { b: gate.b, f: gate.f }, x: gate.x, y: gate.y });
  h.w['loopTick'](r);
  assert.equal(r.loop?.pass ?? 0, 0);
  h.db.close();
});
check('story dressing and visual anchors stay in their own rooms on the actual floor', () => {
  const h=harness(1),all=h.w['dressing'](7),occupied=new Map<string,{x:number;y:number}[]>();
  assert.equal(all.length,DRESS.reduce((n,d)=>n+d.kinds.length+(d.say?.length??0),0));
  for(const d of all){
    const group=DRESS[Number(/^dr(\d+)_/.exec(d.id)![1])],fl=ints.floor(d.at.b,d.at.f)!,room=findRoom(fl.b.plan.rooms,d.at.f,group.room)!;
    assert.equal(fl.b.regionIdAt(d.at.x,d.at.y),room.id,d.id);assert(!fl.circleBlocked(d.at.x,d.at.y,.3),d.id);
    const key=`${d.at.b}:${d.at.f}`,used=occupied.get(key)??[];occupied.set(key,used);
    const visual=visualDecor(fl,d,used);assert.equal(fl.b.regionIdAt(visual.at.x,visual.at.y),room.id,`visual ${d.id}`);
    if(visual.face!==undefined)used.push(visual.at);
  }
  const fl=ints.floor('canteen1',0)!,cold:VisualDecor[]=[...DECOR.map(d=>({...d,at:h.w['spot'](d.at)})),...all].filter(d=>d.at.b==='canteen1'&&d.at.f===0);
  const composed=composeWonderRoom(fl,cold),hook=composed.find(d=>d.id==='d_hook1')!;
  assert(composed.some(d=>d.id==='visual_cold_rail'));
  for(const d of composed.filter(d=>['hanging_wrap','frost_unit','ceiling_rail'].includes(d.kind)))assert.equal(fl.b.regionIdAt(d.at.x,d.at.y),fl.b.regionIdAt(hook.at.x,hook.at.y),d.id);
  h.db.close();
});
check('staged layouts preserve source data and keep the mirror, archive and cold reveals in their room',()=>{
 const h=harness(1),decor:VisualDecor[]=[...DECOR.map(d=>({...d,at:h.w['spot'](d.at)})),...h.w['dressing'](7)],before=JSON.stringify(decor);
 for(const [building,floor,name] of [['jxl_a',0,'女卫生间@783.1,413.6'],['library',0,'储藏间@484.6,426.4'],['canteen1',0,'米面库'],['jxl_a',4,'阶梯教室 501']] as const){
  const fl=ints.floor(building,floor)!,room=findRoom(fl.b.plan.rooms,floor,name)!,local=decor.filter(d=>d.at.b===building&&d.at.f===floor),used:{x:number;y:number}[]=[];
  const staged=stageWonderDecor(fl,local).map(d=>{const v=visualDecor(fl,d,used);if(v.face!==undefined)used.push(v.at);return v;});
  const composed=composeWonderRoom(fl,staged);
  for(const original of local.filter(d=>fl.b.regionIdAt(d.at.x,d.at.y)===room.id&&d.kind!=='service_light')){
   const actual=composed.find(d=>d.id===original.id)!;assert(actual,original.id);assert.equal(fl.b.regionIdAt(actual.at.x,actual.at.y),room.id,original.id);assert(fl.open(actual.at.x,actual.at.y),original.id);
   assert.deepEqual(actual.say,original.say);
  }
  const mirror=composed.find(d=>d.kind==='mirror');if(mirror){const dx=room.x-mirror.at.x,dy=room.y-mirror.at.y,d=Math.hypot(dx,dy);assert(d>2&&d<5);assert((dx*Math.cos(mirror.face!)+dy*Math.sin(mirror.face!))/d>.97,'mirror faces the room');}
  if(building==='canteen1')assert.equal(composed.filter(d=>d.kind==='ceiling_rail').length,1);
 }
 assert.equal(JSON.stringify(decor),before);h.db.close();
});
console.log(`${passed} regression groups passed`);
