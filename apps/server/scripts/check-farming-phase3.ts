/** Calendar, clearing, progression and migration checks in an isolated real SQLite database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_CROPS,FARM_DEBRIS,FARM_DEVICES,FARM_UPGRADES,FARM_XP_LEVELS,
  farmCalendar,farmCellCenter,farmDeviceCoverage,farmWaterCapacity,type CampusMeta,type FarmMsg,type FarmTool,type FarmDebrisKind } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-farm-phase3-')),file=join(dir,'phase3.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600_000,farm=new Farming(store.db,game,()=>now),seq=0,groups=0;
const gate:Pos={...FARM_AREA.gate,b:null},forge:Pos={x:355,y:122,b:null},machines:Pos={x:451,y:122,b:null};
const point=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:null});
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`phase3_${++seq}`,...fields} as FarmMsg);
const call=(a:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=null)=>farm.handle(a,req(op,fields),pos,owner);
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string,owner=a)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},point(c,r),owner);};
const plot=(a:number,c:number,r:number)=>farm.view(a,a).plots.find(p=>p.c===c&&p.r===r)!;
const account=()=>{const n=++seq,r=store.register(`phase3_${n}`,randomUUID(),`农耕测试${n}`,'');if(typeof r==='string')throw Error(r);assert(call(r.account.id,'claim').changed);return r.account.id;};
const clean=(a:number)=>store.db.prepare('delete from farm_debris where owner=?').run(a);
const grow=(a:number,c:number,r:number,crop='cabbage')=>{assert(act(a,c,r,'hoe').changed);assert(act(a,c,r,'seed',crop).changed);if((plot(a,c,r).moistUntil??0)<=now)assert(act(a,c,r,'water').changed);};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
try{
  check('calendar uses fixed CST06 days and seven-day seasons; winter snow is not rain',()=>{
    assert.equal(farmCalendar(FARM_EPOCH).day,1);assert.equal(farmCalendar(FARM_EPOCH+7*FARM_DAY_MS).season,'summer');
    assert.equal(farmCalendar(FARM_EPOCH+28*FARM_DAY_MS).year,2);assert.equal(farmCalendar(FARM_EPOCH-1).day,1);
    assert.equal(farmCalendar(FARM_EPOCH+24*FARM_DAY_MS).weather,'snow');
  });
  const a=account();clean(a);
  check('new fields and six inventory tools persist with real empty slots',()=>{
    assert.equal(farm.personal(a).level,0);assert.equal(farm.personal(a).axe,0);
    const slots=['farm_tool_axe',null,'farm_tool_pickaxe','farm_tool_scythe'];assert.equal(game.setInventoryOrder(a,slots),null);assert.deepEqual(game.inventoryOrder(a),slots);
    assert.equal(farm.message(a,null).calendar?.season,'spring');
  });
  check('out-of-season planting does not consume seed and dry crops do not grow or die',()=>{
    assert(act(a,10,10,'hoe').changed);const before=game.count(a,'seed_tomato');
    assert(!act(a,10,10,'seed','tomato').changed);assert.equal(game.count(a,'seed_tomato'),before);
    assert(act(a,10,10,'seed','cabbage').changed);now+=3600_000;
    const p=plot(a,10,10);assert.equal(p.growthMs,0);assert.equal(p.witheredAt,0);assert.equal(p.readyAt,0);
  });
  check('water gives 24h moisture; dry growth pauses and resumes without resetting progress',()=>{
    assert(act(a,10,10,'water').changed);const start=now;now+=5*60_000;assert.equal(plot(a,10,10).growthMs,5*60_000);
    store.db.prepare('update farm_plots set moist_until=? where owner=? and c=10 and r=10').run(now,a);
    now+=5*60_000;assert.equal(plot(a,10,10).growthMs,5*60_000);
    assert(act(a,10,10,'water').changed);assert.equal(plot(a,10,10).moistUntil,now+FARM_DAY_MS);
    now+=15*60_000;assert(act(a,10,10,'harvest').changed);assert.equal(game.count(a,'crop_cabbage'),6);assert.equal(farm.personal(a).xp,8);assert(now>start);
  });
  check('watered empty soil carries moisture into planting; charged watering spends per charge',()=>{
    for(let r=10;r<13;r++)assert(act(a,15,r,'hoe').changed);
    store.db.prepare('update farm_accounts set water=1,water_left=55 where acct=?').run(a);
    assert(!farm.handle(a,{t:'farm',op:'start',tool:'water',c:15,r:10,dir:0},point(15,10),a).changed);
    now+=400;const result=call(a,'act',{tool:'water',c:15,r:10,dir:0},point(15,10),a);assert.equal(result.effect?.cells.length,3);assert.equal(farm.personal(a).waterLeft,53);
    assert(act(a,15,10,'seed','cabbage').changed);assert((plot(a,15,10).readyAt??0)>now);assert.equal(farm.personal(a).waterLeft,53);
    assert.equal(farmWaterCapacity(4),100);
  });
  check('fertilizer consumes once and reduces first and repeat crop target by ten percent',()=>{
    store.db.prepare('update farm_accounts set xp=100 where acct=?').run(a);game.give(a,'farm_fiber',4);game.give(a,'farm_wood',1);
    assert(!call(a,'craft',{recipe:'fertilizer'},forge).changed);
    assert(call(a,'craft',{recipe:'fertilizer'},machines).changed);assert.equal(game.count(a,'farm_fertilizer'),3);
    assert(act(a,17,10,'hoe').changed);const m=req('fertilize',{c:17,r:10});assert(farm.handle(a,m,point(17,10),a).changed);assert(!farm.handle(a,m,point(17,10),a).changed);
    assert(act(a,17,10,'seed','cabbage').changed);assert.equal(plot(a,17,10).growthTargetMs,18*60_000);assert.equal(game.count(a,'farm_fertilizer'),2);
  });
  check('daily rain starts unwatered crops and does not use the can; snow leaves soil dry',()=>{
    assert(act(a,19,10,'hoe').changed);assert(act(a,19,10,'seed','potato').changed);const water=farm.personal(a).waterLeft;
    now=FARM_EPOCH+FARM_DAY_MS+60_000;const p=plot(a,19,10);assert.equal(farmCalendar(now).weather,'rain');assert.equal(p.growthMs,60_000);assert.equal(farm.personal(a).waterLeft,water);
  });
  check('device unlocks and costs are authoritative; old owned devices remain placeable',()=>{
    assert(!call(a,'device-buy',{kind:'sprinkler'},machines).changed);
    game.addCoins(a,500);for(const [item,n]of Object.entries(FARM_DEVICES.sprinkler.materials))game.give(a,item,n);
    store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[2],a);
    assert(call(a,'device-buy',{kind:'sprinkler'},machines).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
    store.db.prepare('update farm_accounts set xp=0 where acct=?').run(a);
    assert(call(a,'device-place',{kind:'sprinkler',c:22,r:10},point(22,10),a).changed);
    assert.equal(farmDeviceCoverage({kind:'sprinkler_iridium',c:40,r:20}).length,24);assert.equal(farmDeviceCoverage({kind:'scarecrow',c:40,r:20}).length,248);
  });
  check('sprinklers renew daily and never cross instances or spend owner water',()=>{
    now=FARM_EPOCH+2*FARM_DAY_MS+3600_000;farm.advance(a);
    assert(act(a,23,10,'hoe').changed);assert(act(a,23,10,'seed','cabbage').changed);
    const p=plot(a,23,10);assert.equal(p.moistUntil,farmCalendar(now).nextDayAt);
    const water=farm.personal(a).waterLeft;now=farmCalendar(now).nextDayAt+1000;assert((plot(a,23,10).moistUntil??0)>now);assert.equal(farm.personal(a).waterLeft,water);
    now=FARM_EPOCH+4*FARM_DAY_MS+3600_000;
    const b=account();clean(b);assert(act(b,23,10,'hoe').changed);assert(act(b,23,10,'seed','cabbage').changed);assert.equal(plot(b,23,10).moistUntil,0);
  });
  check('season-end kills mature incompatible crops; scythe removes only the plant and preserves tilled soil',()=>{
    now=FARM_EPOCH+6*FARM_DAY_MS+3600_000;farm.advance(a);grow(a,25,10,'potato');now+=4*3600_000;assert.equal(plot(a,25,10).growthMs,4*3600_000);
    now=FARM_EPOCH+7*FARM_DAY_MS;assert(plot(a,25,10).witheredAt);assert(!act(a,25,10,'harvest').changed);assert(act(a,25,10,'scythe').changed);assert.equal(plot(a,25,10).crop,null);
    assert(plot(a,51,48).crop==='cabbage'&&!plot(a,51,48).witheredAt);assert.equal(plot(a,17,10).fertilized,false);
  });
  check('tomato regrows with a new cycle; repeated harvest and long offline do not create automatic yields',()=>{
    grow(a,26,10,'tomato');now+=90*60_000;const before=plot(a,26,10).cycle,request=req('act',{tool:'harvest',c:26,r:10,dir:0});
    const xp=farm.personal(a).xp!;assert(farm.handle(a,request,point(26,10),a).changed);assert(!farm.handle(a,request,point(26,10),a).changed);
    let p=plot(a,26,10);assert.equal(p.crop,'tomato');assert.notEqual(p.cycle,before);assert.equal(p.growthTargetMs,60*60_000);assert.equal(farm.personal(a).xp,xp+12);
    now+=3*3600_000;p=plot(a,26,10);assert.equal(p.harvestCount,1);assert.equal(game.count(a,'crop_tomato'),8);assert(act(a,26,10,'harvest').changed);assert.equal(game.count(a,'crop_tomato'),16);
  });
  check('cross-season wheat survives summer to autumn but not winter',()=>{
    grow(a,27,10,'wheat');now=FARM_EPOCH+14*FARM_DAY_MS;assert.equal(plot(a,27,10).witheredAt,0);
    now=FARM_EPOCH+21*FARM_DAY_MS;assert(plot(a,27,10).witheredAt);
  });
  check('debris generation is sparse, persistent, and avoids the entry; tools and grades gate drops',()=>{
    const b=account(),debris=farm.view(b,b).debris!;assert(debris.length>100&&debris.length<=160);assert(debris.every(d=>Math.hypot(d.c-51,d.r-48)>=7&&!(d.c>=49&&d.c<=53)));
    for(const kind of ['weed','branch','stone','boulder','stump','ore'] as FarmDebrisKind[]){
      const d=debris.find(x=>x.kind===kind)!;assert(d);const def=FARM_DEBRIS[kind],before=Object.fromEntries(Object.keys(def.drops).map(id=>[id,game.count(b,id)]));
      if(def.grade)assert(!act(b,d.c,d.r,def.tool).changed);
      store.db.prepare('update farm_accounts set axe=4,pickaxe=4 where acct=?').run(b);
      while(farm.view(b,b).debris!.some(x=>x.c===d.c&&x.r===d.r))assert(act(b,d.c,d.r,def.tool).changed);
      for(const [id,n]of Object.entries(def.drops))assert.equal(game.count(b,id),before[id]+n);
      assert(!act(b,d.c,d.r,def.tool).changed);
      store.db.prepare('update farm_accounts set axe=0,pickaxe=0 where acct=?').run(b);
    }
  });
  check('material shop, smelting and four-tool upgrades consume exact ingredients and reject retries',()=>{
    const b=account();game.addCoins(b,1000);assert(!call(b,'material-buy',{item:'__proto__',quantity:1},forge).changed);
    assert(call(b,'material-buy',{item:'farm_copper_ore',quantity:10},forge).changed);game.give(b,'farm_coal',2);
    assert(call(b,'smelt',{recipe:'copper'},forge).changed);assert(call(b,'smelt',{recipe:'copper'},forge).changed);
    const m=req('upgrade',{tool:'pickaxe',expected:0});assert(farm.handle(b,m,forge,null).changed);assert(!farm.handle(b,m,forge,null).changed);assert.equal(farm.personal(b).pickaxe,1);assert.equal(game.count(b,'farm_copper_bar'),0);
    assert(!call(b,'upgrade',{tool:'pickaxe',expected:0},forge).changed);
    for(const tool of ['hoe','water','axe']){game.give(b,'farm_copper_bar',2);assert(call(b,'upgrade',{tool,expected:0},forge).changed);}
    assert.equal(farm.personal(b).waterLeft,55);assert.equal(FARM_UPGRADES.length,4);
  });
  check('seasonal offers always use obtainable crops; accepted snapshots survive rollover',()=>{
    const b=account();const current=farmCalendar(now),offers=farm.orders(b).offers;assert.equal(offers.length,3);
    for(const o of offers)for(const id of Object.keys(o.input))assert(FARM_CROPS.find(c=>c.item===id)?.seasons.includes(current.season));
    assert(call(b,'order-accept',{id:offers[0].id}).changed);now=farmCalendar(now).nextSeasonAt+1;
    assert.deepEqual(farm.orders(b).active[0].input,offers[0].input);assert.notEqual(farm.orders(b).offers[0].id,offers[0].id);
    for(const o of farm.orders(b).offers)for(const id of Object.keys(o.input))assert(FARM_CROPS.find(c=>c.item===id)?.seasons.includes(farmCalendar(now).season));
  });
  check('scarecrows prevent bird losses; unprotected losses are at most one per farm day and 20% per crop cycle',()=>{
    const b=account();clean(b);game.give(b,'seed_cabbage',30);game.give(b,'farm_scarecrow');
    assert(call(b,'device-place',{kind:'scarecrow',c:40,r:20},point(40,20),b).changed);
    for(let r=18;r<22;r++)for(let c=36;c<40;c++)grow(b,c,r);
    now=farmCalendar(now).nextDayAt+1000;assert.equal(farm.view(b,b).plots.reduce((n,p)=>n+(p.birdLoss??0),0),0);
    assert(call(b,'device-pick',{c:40,r:20},point(40,20),b).changed);
    now=farmCalendar(now).nextDayAt+1000;assert.equal(farm.view(b,b).plots.reduce((n,p)=>n+(p.birdLoss??0),0),1);
    farm.advance(b);assert.equal(farm.view(b,b).plots.reduce((n,p)=>n+(p.birdLoss??0),0),1);
    const friend=account();game.relate(b,friend,'friend');const hit=farm.view(b,b).plots.find(p=>p.birdLoss)!;const xp=farm.personal(friend).xp;
    assert(!act(friend,hit.c,hit.r,'harvest',undefined,b).changed);assert.equal(farm.personal(friend).xp,xp);
  });
  check('long offline is bounded, idempotent, and preserves a protected tutorial plot',()=>{
    const start=performance.now();now+=36500*FARM_DAY_MS;farm.advance(a);assert(performance.now()-start<2000);
    const first=farm.view(a,a);assert(first.plots.every(p=>!p.crop||p.tutorial||p.witheredAt));assert(first.debris!.length<=240);assert.equal(farm.advance(a),false);
    assert.deepEqual(farm.view(a,a),first);
  });
  check('schema reopening keeps progression, debris, plot simulation and ordering unchanged',()=>{
    const before=farm.view(a,a),personal=farm.personal(a),order=game.inventoryOrder(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);
    assert.deepEqual(farm.personal(a),personal);assert.deepEqual(farm.view(a,a),before);assert.deepEqual(game.inventoryOrder(a),order);
  });
  check('legacy growth migrates without loss and receives exactly one boundary shield',()=>{
    const b=account();clean(b);const start=now-600_000;
    store.db.prepare('insert into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle) values(?,10,10,?,?,?,?,?)').run(b,'cabbage',start,start,start+1200_000,'legacy');
    store.db.prepare('update farm_accounts set rules_version=0 where acct=?').run(b);
    farm=new Farming(store.db,game,()=>now);assert.equal(plot(b,10,10).growthMs,600_000);assert.equal(plot(b,10,10).moistUntil,now+FARM_DAY_MS);
    const boundary=farmCalendar(now).nextSeasonAt;now=boundary;assert.equal(plot(b,10,10).witheredAt,0);
    now=boundary+28*FARM_DAY_MS;assert(plot(b,10,10).witheredAt);
  });
  check('failed craft transaction rolls back inputs and request receipt together',()=>{
    const b=account();game.give(b,'farm_copper_ore',5);game.give(b,'farm_coal');const m=req('smelt',{recipe:'copper'});
    store.db.exec("create trigger phase3_abort before update of bag on accounts begin select raise(abort,'test rollback'); end");const warning=console.warn;console.warn=()=>{};
    try{assert(!farm.handle(b,m,forge,null).changed);}finally{console.warn=warning;store.db.exec('drop trigger phase3_abort');}
    assert.equal(game.count(b,'farm_copper_ore'),5);assert.equal(game.count(b,'farm_coal'),1);assert(farm.handle(b,m,forge,null).changed);assert.equal(game.count(b,'farm_copper_bar'),1);
  });
  check('a full 4700-cell field advances once per second and blocker lookups reuse the cache',()=>{
    const b=account();clean(b);const crop=FARM_CROPS.find(c=>c.seasons.includes(farmCalendar(now).season))!;
    const insert=store.db.prepare('insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,cycle,growth_target_ms,moist_until) values(?,?,?,?,?,?,?,?,?)');
    store.db.exec('begin');for(let r=0;r<50;r++)for(let c=0;c<94;c++)insert.run(b,c,r,crop.id,now,now,`full:${c},${r}`,crop.minutes*60000,now+FARM_DAY_MS);store.db.exec('commit');
    now+=1000;const started=performance.now();assert(farm.advance(b));const elapsed=performance.now()-started;assert(elapsed<2000,`full-field advance took ${elapsed}ms`);
    const at=(store.db.prepare('select last_simulated_at from farm_accounts where acct=?').get(b) as {last_simulated_at:number}).last_simulated_at;
    for(let n=0;n<10;n++){now+=50;assert.equal(farm.advance(b),false);}assert.equal((store.db.prepare('select last_simulated_at from farm_accounts where acct=?').get(b) as {last_simulated_at:number}).last_simulated_at,at);
    const blocker=farm.blocker(b);assert.equal(farm.blocker(b),blocker);console.log(`  full field advance ${Math.round(elapsed)}ms`);
  });
  check('in-second target settlement is exact, never double-counts growth, and invalid action retries avoid full-field advancement',()=>{
    const b=account();clean(b);const crop=FARM_CROPS.find(c=>c.seasons.includes(farmCalendar(now).season))!;
    grow(b,12,12,crop.id);farm.advance(b,now,true);
    const cursor=(store.db.prepare('select last_simulated_at from farm_accounts where acct=?').get(b) as {last_simulated_at:number}).last_simulated_at;
    store.db.prepare('update farm_plots set growth_ms=growth_target_ms-500,growth_at=?,ready_at=? where owner=? and c=12 and r=12').run(now,now+500,b);
    now+=600;const m=req('act',{c:12,r:12,tool:'harvest',dir:0});assert(farm.handle(b,m,point(12,12),b).changed);
    assert.equal((store.db.prepare('select last_simulated_at from farm_accounts where acct=?').get(b) as {last_simulated_at:number}).last_simulated_at,cursor);
    now+=2000;assert(!farm.handle(b,m,point(12,12),b).changed);
    assert.equal((store.db.prepare('select last_simulated_at from farm_accounts where acct=?').get(b) as {last_simulated_at:number}).last_simulated_at,cursor);
    if(crop.regrowMinutes){const p=plot(b,12,12);assert((p.growthMs??0)<=2000,'regrowth cannot include elapsed time before its harvest');}
    assert.equal(game.count(b,crop.item),crop.yield);
  });
  console.log(`${groups} farming phase3 DB groups passed`);
}finally{store.db.close();if(existsSync(dir))rmSync(dir,{recursive:true});}
