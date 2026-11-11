/** Flowers and passive beehouses, with isolated SQLite persistence and a controlled authoritative clock. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,FARM_BEE_RULES,FARM_CROPS,FARM_CROP_BY_ID,FARM_FACILITIES,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_GREENHOUSE_B,FARM_RECIPES,ITEMS,ITEM_BY_ID,
 farmCellCenter,farmCellSpace,farmBeeCoverage,farmBeeFlower,farmHoneyVariants,farmInputPlan,farmProductionOutput,
 type FarmMsg,type FarmTool,type CampusMeta,type FarmPlot,type FarmFacilityKind} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {beeActiveElapsed} from '../src/farmingBees';
const dir=mkdtempSync(join(tmpdir(),'cziu-bees-')),file=join(dir,'test.db'),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),seq=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},shop:Pos={x:451,y:122,b:null},kitchen:Pos={x:499,y:122,b:null};
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`bee_${++seq}`,...fields} as FarmMsg);
const pos=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const near=(c:number,r:number):Pos=>({...pos(c,r),y:pos(c,r).y+1.2});
const call=(a:number,op:string,fields:Record<string,unknown>={},p=gate,owner:number|null=null)=>farm.handle(a,req(op,fields),p,owner,p.b===FARM_GREENHOUSE_B?'greenhouse':'field');
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},pos(c,r),a);};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const level=(a:number,n:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[n],a);
const account=()=>{const n=++seq,result=store.register(`bee_${n}`,randomUUID(),`花蜂${n}`,'');if(typeof result==='string')throw Error(result);assert(call(result.account.id,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(result.account.id);store.db.prepare('delete from farm_plots where owner=?').run(result.account.id);return result.account.id;};
const reset=()=>{now=FARM_EPOCH+3600000;};
const hive=(a:number,c=20,r=20)=>farm.view(a,a,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').facilities!.find(f=>f.c===c&&f.r===r)!;
const plot=(a:number,c:number,r:number)=>farm.view(a,a,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').plots.find(p=>p.c===c&&p.r===r)!;
const place=(a:number,c=20,r=20,kind:FarmFacilityKind='bee_house')=>{game.give(a,FARM_FACILITIES[kind].item);assert(call(a,'facility-place',{kind,c,r},near(c,r),a).changed);return hive(a,c,r);};
const collect=(a:number,c=20,r=20)=>call(a,'bee-collect',{c,r},near(c,r),a);
const flower=(a:number,c:number,r:number,crop='bluejazz',mature=true)=>{store.db.prepare('insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,moist_until,growth_at) values(?,?,?,?,?,?,?,?,?,?,?,?)').run(a,c,r,crop,now,now,mature?now-1:now+60000,randomUUID(),mature?1:0,1,now+FARM_DAY_MS,now);};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};
try{
 check('crop catalogue retains legacy outputs while flowers have quality variants and reject juice or pickles',()=>{
  assert.equal(new Set(FARM_CROPS.map(c=>c.id)).size,FARM_CROPS.length);assert.equal(new Set(ITEMS.map(i=>i.id)).size,ITEMS.length);
  for(const id of ['bluejazz','poppy','fairyrose','sunflower','tulip','summerspangle']){const c=FARM_CROP_BY_ID[id];assert.equal(c.produceType,'flower');assert(ITEM_BY_ID[c.seed]);for(const q of['','_silver','_gold','_iridium'])assert(ITEM_BY_ID[c.item+q]);assert.equal(farmProductionOutput('seed_maker',id)!.item,c.seed);assert.equal(farmProductionOutput('preserves_jar',id),null);assert.equal(farmProductionOutput('juicer',id),null);assert.equal(farmProductionOutput('bee_house',id),null);}
  assert.equal(farmProductionOutput('preserves_jar','strawberry')!.item,'farm_jam_strawberry');assert.equal(farmHoneyVariants('farm_honey').length,7);
 });
 check('beehouse purchase enforces level, shop, exact ingredients and repeated payment protection',()=>{
  reset();const a=account(),d=FARM_FACILITIES.bee_house;game.addCoins(a,500);for(const[id,n]of Object.entries(d.materials))game.give(a,id,n);
  assert(!call(a,'facility-buy',{kind:'bee_house'},shop).changed);level(a,3);assert(!call(a,'facility-buy',{kind:'bee_house'},gate).changed);const before=coins(a),m=req('facility-buy',{kind:'bee_house'});assert(farm.handle(a,m,shop,null).changed);assert(!farm.handle(a,m,shop,null).changed);assert.equal(coins(a),before-d.coins);assert.equal(game.count(a,d.item),1);for(const id of Object.keys(d.materials))assert.equal(game.count(a,id),0);
 });
 check('flower planting follows seasons, needs water and produces a real single harvest',()=>{
  reset();const a=account();game.give(a,'seed_bluejazz');assert(act(a,21,20,'hoe').changed);assert(act(a,21,20,'seed','bluejazz').changed);assert.equal(plot(a,21,20).readyAt,0);assert(act(a,21,20,'water').changed);now=plot(a,21,20).readyAt+1;assert(act(a,21,20,'harvest').changed);assert.equal(plot(a,21,20).crop,null);assert.equal(Object.entries(bag(a)).filter(([id])=>id.startsWith('crop_bluejazz')).reduce((n,[,v])=>n+v,0),5);
  game.give(a,'seed_poppy');assert(!act(a,21,20,'seed','poppy').changed);assert.equal(game.count(a,'seed_poppy'),1);
 });
 check('coverage is Manhattan five with sixty tiles and never extends into another room',()=>{
  assert.equal(farmBeeCoverage(20,20).length,60);assert(farmBeeCoverage(20,20).some(([c,r])=>c===25&&r===20));assert(!farmBeeCoverage(20,20).some(([c,r])=>c===23&&r===23));assert(farmBeeCoverage(0,0).every(([c,r])=>c>=0&&r>=0));assert.equal(farmBeeCoverage(100,0).length,0);
 });
 check('flower selection rejects immature, harvested, withered or distant flowers and resolves nearest ties by row/column',()=>{
  const p=(c:number,r:number,crop='bluejazz',extra:Partial<FarmPlot>={}):FarmPlot=>({c,r,crop,readyAt:now-1,plantedAt:now-1000,wateredAt:now-1000,cycle:'x',stolen:0,...extra});
  assert.deepEqual(farmBeeFlower([p(21,20),p(20,19,'poppy'),p(19,20,'fairyrose')],20,20,now),{c:20,r:19,crop:'poppy'});
  assert.deepEqual(farmBeeFlower([p(19,20),p(21,20,'fairyrose')],20,20,now),{c:19,r:20,crop:'bluejazz'});
  for(const bad of[p(26,20),p(21,20,'cabbage'),p(21,20,'bluejazz',{witheredAt:now}),p(21,20,'bluejazz',{crop:null}),p(21,20,'bluejazz',{readyAt:now+1000,growthMs:0,growthTargetMs:1000})])assert.equal(farmBeeFlower([bad],20,20,now),null);
  assert.deepEqual(farmBeeFlower([p(21,20,'bluejazz',{readyAt:now+1000,growthMs:0,growthTargetMs:1000})],20,20,now+1001),{c:21,r:20,crop:'bluejazz'});
 });
 check('thirty-minute passive production needs no inputs and caps all offline time at one batch',()=>{
  reset();const a=account();const h=place(a);assert.equal(h.bee!.status,'working');assert.equal(h.bee!.readyAt,now+FARM_BEE_RULES.cycleMs);now+=FARM_BEE_RULES.cycleMs-1;assert(!collect(a).changed);now++;const m=req('bee-collect',{c:20,r:20}),r=farm.handle(a,m,near(20,20),a);assert(r.changed);assert.deepEqual(r.effect,{tool:'harvest',cells:[[20,20]],item:'farm_honey',count:1});assert.equal(game.count(a,'farm_honey'),1);assert(!farm.handle(a,m,near(20,20),a).changed);assert(!collect(a).changed);
  now+=150*FARM_DAY_MS;assert.equal(hive(a).bee!.status,'ready');assert(collect(a).changed);assert.equal(game.count(a,'farm_honey'),2);assert.equal(hive(a).bee!.progressMs,0);
 });
 check('the nearest mature flower defines honey at collection without consuming the flower',()=>{
  reset();const a=account();place(a);flower(a,23,20,'bluejazz');now+=FARM_BEE_RULES.cycleMs;const flowerBefore=plot(a,23,20).crop;assert.equal(hive(a).bee!.honey,'farm_honey_bluejazz');const result=collect(a);assert(result.changed);assert.equal(result.effect!.item,'farm_honey_bluejazz');assert.equal(game.count(a,'farm_honey_bluejazz'),1);assert.equal(plot(a,23,20).crop,flowerBefore);
 });
 check('harvesting the flower before honey reverts the completed batch to wild honey',()=>{
  reset();const a=account();place(a);flower(a,21,20);now+=FARM_BEE_RULES.cycleMs;assert.equal(hive(a).bee!.honey,'farm_honey_bluejazz');assert(act(a,21,20,'harvest').changed);assert.equal(hive(a).bee!.honey,'farm_honey');assert(collect(a).changed);assert.equal(game.count(a,'farm_honey'),1);assert.equal(game.count(a,'farm_honey_bluejazz'),0);
 });
 check('an immature flower can finish during an already working honey batch and determines the eventual product',()=>{
  reset();const a=account();place(a);game.give(a,'seed_bluejazz');assert(act(a,21,20,'hoe').changed);assert(act(a,21,20,'seed','bluejazz').changed);assert(act(a,21,20,'water').changed);const deadline=plot(a,21,20).readyAt;
  now+=30*60000;assert.equal(hive(a).bee!.honey,'farm_honey');now=deadline+1;assert.equal(hive(a).bee!.honey,'farm_honey_bluejazz');assert(collect(a).changed);assert.equal(game.count(a,'farm_honey_bluejazz'),1);
 });
 check('winter pauses incomplete production and spring resumes only the remaining productive minutes',()=>{
  now=FARM_EPOCH+21*FARM_DAY_MS-15*60000;const a=account();place(a);now+=30*60000;assert.equal(hive(a).bee!.status,'winter');assert.equal(hive(a).bee!.progressMs,15*60000);assert.equal(hive(a).bee!.readyAt,null);assert(!collect(a).changed);
  now=FARM_EPOCH+28*FARM_DAY_MS+15*60000-1;assert.equal(hive(a).bee!.status,'working');assert(!collect(a).changed);now++;assert(collect(a).changed);assert.equal(game.count(a,'farm_honey'),1);
 });
 check('already finished honey remains collectible in winter while its next batch pauses',()=>{
  now=FARM_EPOCH+21*FARM_DAY_MS-60*60000;const a=account();place(a);now+=2*3600000;assert.equal(hive(a).bee!.status,'ready');const r=collect(a);assert(r.changed);assert.match(r.toast!,/春季/);assert.equal(hive(a).bee!.status,'winter');
 });
 check('a hive placed inside the greenhouse never accrues production even next to indoor flowers',()=>{
  reset();const a=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);place(a,100,0);flower(a,101,0);now+=80*FARM_DAY_MS;assert.equal(hive(a,100,0).bee!.status,'indoors');assert.equal(hive(a,100,0).bee!.progressMs,0);assert.equal(hive(a,100,0).bee!.flower,null);assert(!collect(a,100,0).changed);
 });
 check('honey collection checks ownership, distance, space and stationary non-vehicle use',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');place(a);now+=FARM_BEE_RULES.cycleMs;const before=bag(a),seen=farm.view(b,a).facilities![0];assert.equal(seen.bee!.status,'ready');assert.equal(seen.slots,undefined);assert.equal(seen.job,undefined);
  assert(!call(b,'bee-collect',{c:20,r:20},near(20,20),a).changed);assert(!call(a,'bee-collect',{c:20,r:20},gate,a).changed);assert(!call(a,'bee-collect',{c:20,r:20},{...near(20,20),b:FARM_GREENHOUSE_B},a).changed);assert.deepEqual(bag(a),before);
  store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);assert(call(a,'tractor-mount',{}, {x:228,y:212,b:null},a).changed);assert(!collect(a).changed);assert(call(a,'tractor-dismount',{},gate,a).changed);assert(collect(a).changed);
 });
 check('recovery preserves the equipment, refuses to discard ready honey and resets unfinished progress',()=>{
  reset();const a=account();place(a);now+=10*60000;const m=req('facility-pick',{c:20,r:20});assert(farm.handle(a,m,near(20,20),a).changed);assert(!farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,'farm_bee_house'),1);assert(call(a,'facility-place',{kind:'bee_house',c:20,r:20},near(20,20),a).changed);assert.equal(hive(a).bee!.progressMs,0);now+=FARM_BEE_RULES.cycleMs;assert(!call(a,'facility-pick',{c:20,r:20},near(20,20),a).changed);assert(collect(a).changed);assert(call(a,'facility-pick',{c:20,r:20},near(20,20),a).changed);assert.equal(game.count(a,'farm_bee_house'),1);
 });
 check('hives reject crop input, regular machine collection and chest transfers without losing items',()=>{
  reset();const a=account();place(a);game.give(a,'crop_bluejazz',2);const before=bag(a);assert(!call(a,'machine-start',{c:20,r:20,crop:'bluejazz'},near(20,20),a).changed);assert(!call(a,'machine-collect',{c:20,r:20},near(20,20),a).changed);assert(!call(a,'chest-deposit',{c:20,r:20,item:'crop_bluejazz',quantity:1},near(20,20),a).changed);assert.deepEqual(bag(a),before);
 });
 check('flowers can make seeds but cannot become juice or pickles',()=>{
  reset();const a=account();for(const[kind,c]of [['seed_maker',20],['preserves_jar',21],['juicer',22]] as const)place(a,c,20,kind);game.give(a,'crop_bluejazz_gold',3);assert(call(a,'machine-start',{c:20,r:20,crop:'bluejazz'},near(20,20),a).changed);assert(!call(a,'machine-start',{c:21,r:20,crop:'bluejazz'},near(21,20),a).changed);assert(!call(a,'machine-start',{c:22,r:20,crop:'bluejazz'},near(22,20),a).changed);assert.equal(game.count(a,'crop_bluejazz_gold'),2);now+=60001;assert(call(a,'machine-collect',{c:20,r:20},near(20,20),a).changed);assert.equal(game.count(a,'seed_bluejazz'),3);
 });
 check('honey recipes accept mixed variants in ordinary-first order with no quality premium',()=>{
  const plan=farmInputPlan({farm_honey:1,farm_honey_bluejazz:1,farm_honey_poppy:2},{farm_honey:3})!;assert.deepEqual(plan.items,{farm_honey:1,farm_honey_bluejazz:1,farm_honey_poppy:1});assert.equal(plan.qualityBonus,0);
  reset();const a=account();game.give(a,'farm_honey_bluejazz');game.give(a,'farm_bread');const recipe=FARM_RECIPES.find(r=>r.id==='honey_bread')!;assert(recipe);const m=req('cook',{recipe:recipe.id});assert(farm.handle(a,m,kitchen,null).changed);assert(!farm.handle(a,m,kitchen,null).changed);assert.equal(game.count(a,'farm_honey_bluejazz'),0);assert.equal(game.count(a,'farm_bread'),0);assert.equal(game.count(a,recipe.output),recipe.count);
 });
 check('novices never receive flower ingredients in food orders; unlocked third orders rotate useful flower/honey/processing needs',()=>{
  reset();const a=account();for(let day=0;day<28;day++){now=FARM_EPOCH+day*FARM_DAY_MS+3600000;for(const order of farm.orders(a).offers)for(const id of Object.keys(order.input))assert(!id.includes('bluejazz')&&!id.includes('poppy')&&!id.includes('fairyrose')&&!id.includes('honey'));}
  level(a,3);const titles=new Set<string>();for(let day=0;day<21;day++){now=FARM_EPOCH+day*FARM_DAY_MS+3600000;const orders=farm.orders(a).offers;for(const o of orders.slice(0,2))for(const id of Object.keys(o.input))assert.equal(FARM_CROPS.find(c=>c.item===id)!.produceType==='flower',false);titles.add(orders[2].title);}assert(titles.has('社团花艺布置'));assert(titles.has('社团蜂蜜备餐'));assert(titles.has('社团当季食材采购'));
  now=FARM_EPOCH+22*FARM_DAY_MS;assert.equal(farm.orders(a).offers[2].title,'社团当季食材采购');
 });
 check('honey delivery consumes actual variants once, retains accepted requirements and has no invented quality bonus',()=>{
  reset();const a=account();level(a,3);let offer;for(let day=0;day<7;day++){now=FARM_EPOCH+day*FARM_DAY_MS+3600000;offer=farm.orders(a).offers.find(o=>o.title==='社团蜂蜜备餐');if(offer)break;}assert(offer);assert(call(a,'order-accept',{id:offer.id}).changed);game.give(a,'farm_honey');game.give(a,'farm_honey_bluejazz');const money=coins(a);now+=FARM_DAY_MS;const saved=farm.orders(a).active[0];assert.deepEqual(saved.input,{farm_honey:2});const m=req('order-deliver',{id:offer.id}),delivery:Pos={x:608,y:582,b:null};assert(farm.handle(a,m,delivery,null).changed);assert(!farm.handle(a,m,delivery,null).changed);assert.equal(coins(a),money+offer.coins);assert.equal(game.count(a,'farm_honey'),0);assert.equal(game.count(a,'farm_honey_bluejazz'),0);
 });
 check('historical already-owned greenhouse migration preserves settled working and ready hive metadata',()=>{
  reset();const a=account();store.db.prepare('update farm_restoration set reserved=0 where owner=?').run(a);const first=place(a,84,42),second=place(a,85,42);now+=10*60000;store.db.prepare('update farm_facilities set bee_progress_ms=? where owner=? and id=?').run(FARM_BEE_RULES.cycleMs,a,second.id);farm.advance(a,now,true);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=0 where acct=?').run(a);farm=new Farming(store.db,game,()=>now);const list=farm.view(a,a,'greenhouse').facilities!,working=list.find(f=>f.id===first.id)!,ready=list.find(f=>f.id===second.id)!;assert.equal(working.bee!.status,'indoors');assert.equal(working.bee!.progressMs,10*60000);assert.equal(ready.bee!.status,'ready');now+=3*FARM_DAY_MS;assert.equal(hive(a,working.c,working.r).bee!.progressMs,10*60000);const r=collect(a,ready.c,ready.r);assert(r.changed);assert.match(r.toast!,/室内不产蜜/);assert.equal(game.count(a,'farm_honey'),1);
 });
 check('bounded seasonal integration handles many years and clock rollback never creates extra production',()=>{
  assert.equal(beeActiveElapsed(FARM_EPOCH,FARM_EPOCH+2800*FARM_DAY_MS),2100*FARM_DAY_MS);assert.equal(beeActiveElapsed(FARM_EPOCH+22*FARM_DAY_MS,FARM_EPOCH+27*FARM_DAY_MS),0);assert.equal(beeActiveElapsed(FARM_EPOCH+1000,FARM_EPOCH),0);
  reset();const a=account();place(a);now+=10*60000;assert.equal(hive(a).bee!.progressMs,10*60000);now-=5*60000;assert.equal(hive(a).bee!.progressMs,10*60000);now+=5*60000;assert.equal(hive(a).bee!.progressMs,10*60000);now+=20*60000;assert(collect(a).changed);
 });
 check('a real database reopen preserves hive identity, partial work, contents and existing machine jobs',()=>{
  reset();const a=account(),first=place(a);place(a,21,20,'seed_maker');game.give(a,'crop_cabbage');assert(call(a,'machine-start',{c:21,r:20,crop:'cabbage'},near(21,20),a).changed);now+=10*60000;const state=hive(a).bee,job=hive(a,21,20).job;store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);assert.equal(hive(a).id,first.id);assert.deepEqual(hive(a).bee,state);assert.deepEqual(hive(a,21,20).job,job);now+=20*60000;assert(collect(a).changed);
 });
 check('failed honey grants roll back inventory, progress reset and request receipt, allowing safe retry',()=>{
  reset();const a=account();place(a);now+=FARM_BEE_RULES.cycleMs;const before=bag(a),m=req('bee-collect',{c:20,r:20});store.db.exec("create trigger reject_bee_reset before update of bee_progress_ms on farm_facilities when NEW.kind='bee_house' and NEW.bee_progress_ms=0 begin select raise(abort,'test bee reset failure'); end");
  const oldWarn=console.warn;console.warn=()=>{};let r;try{r=farm.handle(a,m,near(20,20),a);}finally{console.warn=oldWarn;}assert(!r.changed);assert.deepEqual(bag(a),before);assert.equal(hive(a).bee!.status,'ready');assert('rid' in m);assert(!store.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(a,m.rid!));store.db.exec('drop trigger reject_bee_reset');assert(farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,'farm_honey'),1);
 });
 const out=resolve('output/farming-bees-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'bees-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Isolated SQLite data and controlled clock, not a real 30-minute production wait.','Advanced equipment, flowers, levels and some ready-state records are injected for focused rules and migration checks.','No live preview or production database modified.']},null,2),'utf8');console.log(`${cases.length} bees DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-bees-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
