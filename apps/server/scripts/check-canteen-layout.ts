/** Canteen ownership regression: restored first canteen, diagonal second canteen and all vertical circulation. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interiors, moveWithCollision, floorRoute, type CampusMeta, type InteriorsData } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { findRoom, NODES, DECOR, PRE, type Spot } from '../src/wonders-script';

const campus = join(dirname(fileURLToPath(import.meta.url)), '../../client/public/campus');
const meta = JSON.parse(readFileSync(join(campus, 'campus.json'), 'utf8')) as CampusMeta;
const interiors = new Interiors(JSON.parse(readFileSync(join(campus, 'interiors.json'), 'utf8')) as InteriorsData);
const b = interiors.get('canteen1')!;
assert.equal(b.floors, 3);
assert.equal(b.plan.stairs.length, 2);
assert.equal(b.plan.regionsExact, undefined, 'first canteen uses its original hall/east-kitchen plan');
const counts = [];
for (const buildingId of ['canteen1', 'canteen2']) {
const b = interiors.get(buildingId)!;
assert.equal(b.floors, 3);
if (buildingId === 'canteen2') {
  assert.equal(b.plan.regionsExact, true);
  assert.equal(b.plan.stairs.length, 2);
  assert(b.plan.stairs.every(s=>s.exterior && !s.lift));
  assert.equal(b.plan.wings.length, 1);
  assert(b.plan.doors.every(d => d.label === 'canteen2'));
}
for (let f = 0; f < 3; f++) {
  const fl = b.floor(f), current = fl.b, count = (t: string) => fl.items.filter(i => i.t === t).length;
  const service = buildingId === 'canteen1' && f === 2;
  assert.equal(fl.hallKind(current.plan.halls.find(h => h.kind === 'dining')!), service ? 'service' : 'dining');
  if (buildingId === 'canteen2' && f === 0) {
    assert.equal(count('table4'),32); assert.equal(count('serving_e')+count('serving_s'),12);
    assert.equal(count('dining_sofa_s'),8); assert.equal(count('dining_sofa_n'),8); assert.equal(count('dining_table'),8);
    for (const it of fl.items) {
      for (const x of [it.x-it.w/2-.2,it.x+it.w/2+.2]) for (const y of [it.y-it.d/2-.2,it.y+it.d/2+.2]) assert(fl.open(x,y),`${it.t} outside walkable floor`);
    }
    for (const [x,y] of [[470,530],[489,530],[501,530],[521,530],[489,545],[500,552]]) assert(!fl.circleBlocked(x,y,1),`main aisle blocked at ${x},${y}`);
    const d=b.plan.doors[0];
    for(const it of fl.items.filter(i=>i.t.startsWith('serving_'))) assert(floorRoute(fl,{x:d.ix,y:d.iy},[{x:it.x+(it.t==='serving_e'?2:0),y:it.y+(it.t==='serving_s'?-2:0)}],.5),`unreachable window ${it.x},${it.y}`);
  } else if (!service) {
    assert(count('table4') > 20 && count('tray_line') >= 2);
    assert(count('stove') > 0 && count('rack') > 0 && count('sink') > 0);
  } else {
    assert.equal(count('stove'), 0);
    assert.equal(count('tray_line'), 0);
    assert.equal(count('table4'), 0);
    assert(count('service_desk') >= 1 && count('seats') >= 4 && count('pc') > 0);
    assert(!b.plan.rooms.some(r => r.f[f][0] === 'kitchen'));
  }
  for (const st of current.plan.stairs) for (const up of [true, false]) {
    if ((up && f === 2) || (!up && f === 0)) continue;
    let p = current.arrival(st, !up);
    const goal = current.laneEnd(st, up ? 'up' : 'down');
    for (let step = 0; step < 300 && Math.hypot(p.x - goal.x, p.y - goal.y) > 0.25; step++) {
      const dx = goal.x-p.x, dy = goal.y-p.y, distance = Math.hypot(dx,dy), length = Math.min(0.05,distance);
      const next = moveWithCollision(fl,p.x,p.y,dx/distance*length,dy/distance*length,0.3,true);
      p = { ...p, x: next.x, y: next.y };
    }
    const spot = current.stairAt(p.x,p.y);
    assert(spot && spot.st.id === st.id && spot.t >= spot.len-0.75, `${buildingId}: stair ${st.id}, floor ${f+1}, ${up?'up':'down'} blocked`);
  }
  counts.push({buildingId,floor:f+1,tables:count('table4'),stoves:count('stove'),serviceDesks:count('service_desk'),waitingSeats:count('seats')});
}
}
let anchors = 0;
const test = (s: Spot | undefined) => {
  if (!s || s.b !== 'canteen1' || s.room === undefined) return;
  const fl = b.floor(s.f), room = findRoom(b.plan.rooms,s.f,s.room!);
  assert(room, `missing story room ${s.room}`);
  if (s.item) assert(fl.items.filter(i => i.t===s.item && b.regionIdAt(i.x,i.y)===room.id)[s.n??0], `missing ${s.item} in ${s.room}`);
  anchors++;
};
for (const n of NODES) for (const s of [n.at,n.center,...(n.spots??[]),...(n.gates??[]),n.fx?.check,n.fx?.chaser?.at]) test(s);
for (const d of DECOR) test(d.at);
for (const p of PRE) test(p.at);

const temp = mkdtempSync(join(tmpdir(),'cziu-canteen-')), store = new Store(':memory:');
try {
  const game = new Game(store.db,meta,temp);
  const account = store.register('canteen_test','test-canteen-floor','食堂测试员','测试');
  if (typeof account==='string') throw Error(account);
  const id = account.account.id;
  game.addCoins(id,100);
  for (const f of [0,1]) assert.equal(game.buy(id,'canteen1','baozi',1,{x:620,y:547,b:'canteen1',f}),null);
  const before = game.state(id)!.coins;
  assert(game.buy(id,'canteen1','baozi',1,{x:620,y:547,b:'canteen1',f:2}));
  assert.equal(game.state(id)!.coins,before);
} finally { store.db.close(); rmdirSync(temp); }
console.log(JSON.stringify(counts));
console.log(`PASS: marked second-canteen seating/windows, exterior stairs, ${anchors} first-canteen story anchors and service-floor meal-sale rejection.`);
