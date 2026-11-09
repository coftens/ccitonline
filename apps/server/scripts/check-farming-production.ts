/** Storage, production, greenhouse and quality against a disposable real SQLite database. */
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_CROPS,FARM_FACILITIES,FARM_GREENHOUSE_B,FARM_XP_LEVELS,FARM_FERTILIZERS,ITEM_BY_ID,
  farmCellCenter,farmCellSpace,farmCalendar,farmInputPlan,farmIngredientCount,farmRollQuality,farmQualityItem,taskEntries,
  type CampusMeta,type FarmMsg,type FarmTool,type FarmFacilityKind } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';
const dir=mkdtempSync(join(tmpdir(),'cziu-farm-production-')),file=join(dir,'production.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600_000,farm=new Farming(store.db,game,()=>now),seq=0,groups=0;
const gate:Pos={...FARM_AREA.gate,b:null},machines:Pos={x:451,y:122,b:null},kitchen:Pos={x:499,y:122,b:null},seeds:Pos={x:403,y:122,b:null};
const pt=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const beside=(c:number,r:number):Pos=>({...farmCellCenter(c,r),y:farmCellCenter(c,r).y+1.2,b:null});
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`prod_${++seq}`,...fields} as FarmMsg);
const call=(a:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=null)=>farm.handle(a,req(op,fields),pos,owner,pos.b===FARM_GREENHOUSE_B?'greenhouse':'field');
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string,owner=a)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},pt(c,r),owner);};
const at=(a:number,c:number,r:number)=>farm.view(a,a,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').plots.find(p=>p.c===c&&p.r===r)!;
const account=()=>{const n=++seq,r=store.register(`production_${n}`,randomUUID(),`加工测试${n}`,'');if(typeof r==='string')throw Error(r);assert(call(r.account.id,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(r.account.id);return r.account.id;};
const level=(a:number,n:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[n],a);
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const clearBag=(a:number)=>store.db.prepare("update accounts set bag='{}' where id=?").run(a);
const facility=(a:number,c:number,r:number)=>farm.view(a,a).facilities!.find(f=>f.c===c&&f.r===r)!;
const place=(a:number,kind:FarmFacilityKind,c:number,r:number)=>{game.give(a,FARM_FACILITIES[kind].item);assert(call(a,'facility-place',{kind,c,r},beside(c,r),a).changed);};
const grow=(a:number,c:number,r:number,crop='cabbage')=>{assert(act(a,c,r,'hoe').changed);assert(act(a,c,r,'seed',crop).changed);if((at(a,c,r).moistUntil??0)<=now)assert(act(a,c,r,'water').changed);};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
try{
 const a=account(),b=account();game.relate(a,b,'friend');
 check('all new items are registered once, crop variants plan low to high, and prototypes never enter plans',()=>{
   assert(ITEM_BY_ID.crop_cabbage_iridium);assert(ITEM_BY_ID.farm_pickle_potato);assert(ITEM_BY_ID.farm_juice_radish);
   const plan=farmInputPlan({crop_cabbage:1,crop_cabbage_silver:2,crop_cabbage_gold:3,crop_cabbage_iridium:4},{crop_cabbage:5})!;
   assert.deepEqual(plan.items,{crop_cabbage:1,crop_cabbage_silver:2,crop_cabbage_gold:2});assert.equal(plan.qualityBonus,6);
   assert.equal(farmIngredientCount({crop_cabbage:2,crop_cabbage_gold:3},'crop_cabbage'),5);assert.equal(farmInputPlan({crop_cabbage:1},{crop_cabbage:2}),null);
 });
 check('facility purchase validates level, location and exact costs without repeat payment',()=>{
   game.addCoins(a,1000);game.give(a,'farm_wood',100);game.give(a,'farm_stone',100);game.give(a,'farm_copper_bar',10);game.give(a,'farm_iron_bar',10);game.give(a,'farm_coal',20);
   assert(!call(a,'facility-buy',{kind:'seed_maker'},machines).changed);assert(!call(a,'facility-buy',{kind:'__proto__'},machines).changed);level(a,4);
   const old=coins(a),wood=game.count(a,'farm_wood'),m=req('facility-buy',{kind:'chest'});assert(farm.handle(a,m,machines,null).changed);assert(!farm.handle(a,m,machines,null).changed);
   assert.equal(coins(a),old-8);assert.equal(game.count(a,'farm_wood'),wood-12);assert.equal(game.count(a,'farm_chest'),1);
   assert(!call(a,'facility-buy',{kind:'chest'},gate).changed);
 });
 check('chest has 36 real slots; deposit and withdraw conserve quantities and enforce all boundaries',()=>{
   assert(call(a,'facility-place',{kind:'chest',c:10,r:10},beside(10,10),a).changed);assert.equal(facility(a,10,10).slots!.length,36);assert(facility(a,10,10).slots!.every(x=>x===null));
   game.give(a,'crop_cabbage_gold',12);const before=game.count(a,'crop_cabbage_gold'),m=req('chest-deposit',{c:10,r:10,item:'crop_cabbage_gold',quantity:7});
   assert(farm.handle(a,m,pt(10,10),a).changed);assert(!farm.handle(a,m,pt(10,10),a).changed);assert.equal(game.count(a,'crop_cabbage_gold'),before-7);assert.equal(facility(a,10,10).slots![0]!.count,7);
   assert(!call(a,'chest-deposit',{c:10,r:10,item:'farm_tool_hoe',quantity:1},pt(10,10),a).changed);
   for(const quantity of [0,-1,1.2,1000,NaN])assert(!call(a,'chest-withdraw',{c:10,r:10,item:'crop_cabbage_gold',quantity},pt(10,10),a).changed);
   assert(!call(a,'chest-withdraw',{c:10,r:10,item:'__proto__',quantity:1},pt(10,10),a).changed);
   assert(call(a,'chest-withdraw',{c:10,r:10,item:'crop_cabbage_gold',quantity:3},pt(10,10),a).changed);assert.equal(game.count(a,'crop_cabbage_gold'),before-4);
   assert(!call(a,'facility-pick',{c:10,r:10},pt(10,10),a).changed);
 });
 check('chest and machine contents stay owner-only while related guests see positions',()=>{
   const viewed=farm.view(b,a).facilities!.find(f=>f.c===10&&f.r===10)!;assert.equal(viewed.slots,undefined);assert.equal(viewed.job,undefined);
   const before=bag(a);assert(!call(b,'chest-withdraw',{c:10,r:10,item:'crop_cabbage_gold',quantity:1},pt(10,10),a).changed);assert.deepEqual(bag(a),before);
   assert(!call(a,'chest-withdraw',{c:10,r:10,item:'crop_cabbage_gold',quantity:1},gate,a).changed);
   assert(!call(b,'facility-pick',{c:10,r:10},pt(10,10),a).changed);
 });
 check('full chest overflow is rejected atomically and stacks never exceed 999',()=>{
   const slots=Array.from({length:36},()=>({item:'farm_stone',count:999}));store.db.prepare('update farm_facilities set slots=? where owner=? and c=10 and r=10').run(JSON.stringify(slots),a);
   game.give(a,'farm_stone',999);const before=game.count(a,'farm_stone');assert(!call(a,'chest-deposit',{c:10,r:10,item:'farm_stone',quantity:1},pt(10,10),a).changed);assert.equal(game.count(a,'farm_stone'),before);
   assert(call(a,'chest-withdraw',{c:10,r:10,item:'farm_stone',quantity:999},pt(10,10),a).changed);assert.equal(facility(a,10,10).slots![0],null);
   assert(call(a,'chest-deposit',{c:10,r:10,item:'farm_stone',quantity:999},pt(10,10),a).changed);assert(facility(a,10,10).slots!.every(s=>s?.count===999));
 });
 check('empty chest can be recovered exactly once and placement never overlaps crops or existing devices',()=>{
   place(a,'chest',11,10);const m=req('facility-pick',{c:11,r:10});assert(farm.handle(a,m,pt(11,10),a).changed);assert(!farm.handle(a,m,pt(11,10),a).changed);
   grow(a,11,10);assert(!call(a,'facility-place',{kind:'chest',c:11,r:10},beside(11,10),a).changed);
   assert(!act(a,10,10,'hoe').changed);game.give(a,'farm_sprinkler');assert(!call(a,'device-place',{kind:'sprinkler',c:10,r:10},pt(10,10),a).changed);
 });
 check('seed maker consumes one lowest-quality unit then yields one batch of three seeds after 60 seconds',()=>{
   place(a,'seed_maker',12,10);game.give(a,'crop_tomato',2);game.give(a,'crop_tomato_gold',1);
   const raw=game.count(a,'crop_tomato'),seed=game.count(a,'seed_tomato');const m=req('machine-start',{c:12,r:10,crop:'tomato'});
   assert(farm.handle(a,m,pt(12,10),a).changed);assert(!farm.handle(a,m,pt(12,10),a).changed);assert.equal(game.count(a,'crop_tomato'),raw-1);assert.equal(game.count(a,'crop_tomato_gold'),1);
   assert.equal(facility(a,12,10).job!.readyAt-now,60_000);assert(!call(a,'machine-collect',{c:12,r:10},pt(12,10),a).changed);assert(!call(a,'facility-pick',{c:12,r:10},pt(12,10),a).changed);
   now+=60_001;const collect=req('machine-collect',{c:12,r:10});assert(farm.handle(a,collect,pt(12,10),a).changed);assert(!farm.handle(a,collect,pt(12,10),a).changed);assert.equal(game.count(a,'seed_tomato'),seed+3);assert.equal(facility(a,12,10).job,null);
 });
 check('preserves and juice persist offline, accept quality input and never auto-stack further batches',()=>{
   place(a,'preserves_jar',13,10);place(a,'juicer',14,10);game.give(a,'crop_radish_iridium',2);
   assert(call(a,'machine-start',{c:13,r:10,crop:'radish'},pt(13,10),a).changed);assert(call(a,'machine-start',{c:14,r:10,crop:'radish'},pt(14,10),a).changed);
   assert.equal(facility(a,13,10).job!.readyAt-now,5*60_000);assert.equal(facility(a,14,10).job!.readyAt-now,10*60_000);
   now+=2*FARM_DAY_MS;assert.equal(game.count(a,'farm_pickle_radish'),0);assert.equal(game.count(a,'farm_juice_radish'),0);
   const before=facility(a,14,10);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);assert.deepEqual(facility(a,14,10),before);
   assert(call(a,'machine-collect',{c:13,r:10},pt(13,10),a).changed);assert(call(a,'machine-collect',{c:14,r:10},pt(14,10),a).changed);assert.equal(game.count(a,'farm_pickle_radish'),2);assert.equal(game.count(a,'farm_juice_radish'),2);
 });
 check('all fertilizer families are exclusive, prepaid and last through replanting until season end',()=>{
   for(const [i,kind]of(['speed','quality','retaining','deluxe'] as const).entries()){
     const c=30+i;assert(act(a,c,10,'hoe').changed);game.give(a,FARM_FERTILIZERS[kind].item);
     assert(call(a,'fertilize',{c,r:10,kind},pt(c,10),a).changed);assert(!call(a,'fertilize',{c,r:10,kind},pt(c,10),a).changed);assert.equal(at(a,c,10).fertilizer,kind);
     assert(act(a,c,10,'seed','cabbage').changed);if((at(a,c,10).moistUntil??0)<=now)assert(act(a,c,10,'water').changed);
     assert.equal(at(a,c,10).growthTargetMs,kind==='speed'?18*60_000:20*60_000);
     if(kind==='retaining')assert.equal(at(a,c,10).moistUntil,now+2*FARM_DAY_MS);
   }
 });
 check('quality roll upgrades at most the first item, and owner plus visitor yields remain conserved',()=>{
   const c=33,r=10;level(a,10);at(a,c,r);const desired=0.01;
   let cycle='';for(let i=0;i<10000;i++){const test=`quality:${i}`;const roll=createHash('sha256').update(`${a}:${c}:${r}:${test}`).digest().readUInt32BE(0)/0x1_0000_0000;if(roll<desired){cycle=test;break;}}assert(cycle);
   store.db.prepare('update farm_plots set cycle=?,growth_ms=growth_target_ms,ready_at=? where owner=? and c=? and r=?').run(cycle,now,a,c,r);
   const before=farmIngredientCount(bag(a),'crop_cabbage'),friend=farmIngredientCount(bag(b),'crop_cabbage'),xp=farm.personal(a).xp!;
   assert(act(b,c,r,'harvest',undefined,a).changed);assert(act(a,c,r,'harvest').changed);assert.equal(farmIngredientCount(bag(a),'crop_cabbage')-before,5);assert.equal(farmIngredientCount(bag(b),'crop_cabbage')-friend,1);
   assert.equal(game.count(a,'crop_cabbage_iridium'),1);assert.equal(farm.personal(a).xp,xp+8);assert.equal(farm.personal(b).xp,0);
   assert.equal(farmRollQuality(0,null,0),'normal');assert.equal(farmRollQuality(10,'deluxe',0),'iridium');
 });
 check('cooking and legacy seed making accept higher qualities but consume normal stock first',()=>{
   clearBag(b);game.give(b,'crop_wheat',1);game.give(b,'crop_wheat_silver',1);game.give(b,'crop_wheat_iridium',1);
   assert(call(b,'cook',{recipe:'flour'},kitchen).changed);assert.equal(game.count(b,'farm_flour'),1);assert.equal(game.count(b,'crop_wheat_iridium'),1);
   assert(call(b,'seeds',{crop:'wheat'},seeds).changed);assert.equal(game.count(b,'crop_wheat_iridium'),0);assert.equal(game.count(b,'seed_wheat'),2);
 });
 check('quality procurement pays exact +1/+2/+3 per unit and retries cannot duplicate bonus',()=>{
   const c=account();clearBag(c);const order=farm.orders(c).offers[0];assert.equal(Object.values(order.input).reduce((a,b)=>a+b,0),4);
   const item=Object.keys(order.input)[0];game.give(c,item,1);game.give(c,farmQualityItem(item,'silver'),1);game.give(c,farmQualityItem(item,'gold'),1);game.give(c,farmQualityItem(item,'iridium'),1);
   assert(call(c,'order-accept',{id:order.id}).changed);game.farmOrdersOf=id=>farm.orders(id);
   assert(taskEntries(game.state(c),null,meta).find(t=>t.id===`farm-order:${order.id}`)!.objective.includes('4/4'));
   const m=req('order-deliver',{id:order.id}),balance=coins(c);assert(farm.handle(c,m,{x:608,y:582,b:null},null).changed);
   assert.equal(coins(c),balance+order.coins+6);assert.equal(farmIngredientCount(bag(c),item),0);assert(!farm.handle(c,m,{x:608,y:582,b:null},null).changed);assert.equal(coins(c),balance+order.coins+6);
 });
 check('retired greenhouse purchase refuses payment while an explicitly old-owned fixture preserves crops through migration',()=>{
   const c=account();store.db.prepare('update farm_restoration set reserved=0 where owner=?').run(c);game.addCoins(c,200);game.give(c,'farm_wood',40);game.give(c,'farm_stone',30);grow(c,84,42,'cabbage');
   assert(!call(c,'greenhouse-build',{},gate,c).changed);level(c,4);const balance=coins(c),items=bag(c),m=req('greenhouse-build');assert(!farm.handle(c,m,gate,c).changed);assert.deepEqual(bag(c),items);assert.equal(coins(c),balance);
   store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=0 where acct=?').run(c);farm=new Farming(store.db,game,()=>now);
   assert.equal(coins(c),balance);assert(farm.personal(c).greenhouseOwned);assert.equal(at(c,100,0).crop,'cabbage');
   assert(act(c,101,0,'hoe').changed);assert(act(c,101,0,'seed','tomato').changed);assert(!act(c,83,42,'seed','tomato').changed);
   assert.equal(at(c,101,0).moistUntil,0);const atStart=now;now=farmCalendar(now).nextDayAt+1000;const cal=farmCalendar(now);
   if(cal.weather==='rain')assert.equal(at(c,101,0).growthMs,0);assert(act(c,101,0,'water').changed);
   now=FARM_EPOCH+21*FARM_DAY_MS;const p=at(c,101,0);assert.equal(p.witheredAt,0);assert(p.growthMs!>=p.growthTargetMs!);assert(now>atStart);
   now+=36500*FARM_DAY_MS;assert.equal(at(c,101,0).witheredAt,0);assert.equal(at(c,101,0).harvestCount,0);
 });
 check('specializations are one-time level-five choices with level-ten passive bonuses',()=>{
   const c=account();assert(!call(c,'profession-choose',{profession:'cultivator'},gate,c).changed);level(c,5);
   assert(call(c,'profession-choose',{profession:'cultivator'},gate,c).changed);assert(!call(c,'profession-choose',{profession:'producer'},gate,c).changed);
   const crop=FARM_CROPS.find(d=>d.seasons.includes(farmCalendar(now).season))!;grow(c,20,20,crop.id);assert.equal(at(c,20,20).growthTargetMs,crop.minutes*60000*.9);
   level(c,10);grow(c,21,20,crop.id);assert.equal(at(c,21,20).growthTargetMs,crop.minutes*60000*.8);
   const p=account();level(p,5);assert(call(p,'profession-choose',{profession:'producer'},gate,p).changed);place(p,'juicer',15,15);game.give(p,'crop_cabbage');
   assert(call(p,'machine-start',{c:15,r:15,crop:'cabbage'},pt(15,15),p).changed);assert.equal(facility(p,15,15).job!.readyAt-now,8*60000);
   level(p,10);const order=farm.orders(p).offers[0];for(const [item,n]of Object.entries(order.input))game.give(p,item,n);assert(call(p,'order-accept',{id:order.id}).changed);
   const before=coins(p);assert(call(p,'order-deliver',{id:order.id},{x:608,y:582,b:null}).changed);assert.equal(coins(p)-before,order.coins+Math.floor(order.coins*.2));
 });
 check('season change clears every fertilizer but never destroys greenhouse planting or stored items',()=>{
   now=farmCalendar(now).nextSeasonAt;const plots=farm.view(a,a).plots;assert(plots.every(p=>!p.fertilized&&p.fertilizer===null));assert.equal(facility(a,10,10).slots!.length,36);
 });
 check('rollback during a chest withdrawal preserves both chest stock and bag and permits retry',()=>{
   const before=game.count(a,'farm_stone'),stock=facility(a,10,10).slots,m=req('chest-withdraw',{c:10,r:10,item:'farm_stone',quantity:2});
   store.db.exec("create trigger production_abort before update of bag on accounts begin select raise(abort,'test'); end");const warn=console.warn;console.warn=()=>{};
   try{assert(!farm.handle(a,m,pt(10,10),a).changed);}finally{console.warn=warn;store.db.exec('drop trigger production_abort');}
   assert.equal(game.count(a,'farm_stone'),before);assert.deepEqual(facility(a,10,10).slots,stock);assert(farm.handle(a,m,pt(10,10),a).changed);assert.equal(game.count(a,'farm_stone'),before+2);
 });
 check('storage prevents free seed-restock farming and filled contents survive a real reopen',()=>{
   const c=account();clearBag(c);store.db.prepare('delete from farm_plots where owner=?').run(c);place(c,'chest',10,10);
   const crop=FARM_CROPS.find(d=>d.seasons.includes(farmCalendar(now).season))!;game.give(c,crop.seed,1);assert(call(c,'chest-deposit',{c:10,r:10,item:crop.seed,quantity:1},pt(10,10),c).changed);assert(!call(c,'restock').changed);
   const before=farm.view(c,c),p=farm.personal(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);
   assert.deepEqual(farm.view(c,c),before);assert.deepEqual(farm.personal(a),p);
 });
 check('facilities cannot be placed under the owner and stale reconnect locations resolve outside stored furniture',()=>{
   const c=account();game.give(c,'farm_chest');const before=game.count(c,'farm_chest');
   assert(!call(c,'facility-place',{kind:'chest',c:10,r:10},pt(10,10),c).changed);assert.equal(game.count(c,'farm_chest'),before);assert.equal(farm.view(c,c).facilities!.length,0);
   const edge={...pt(10,10),x:pt(10,10).x+.8};assert(!call(c,'facility-place',{kind:'chest',c:10,r:10},edge,c).changed);
   assert(call(c,'facility-place',{kind:'chest',c:10,r:10},beside(10,10),c).changed);const center=farmCellCenter(10,10);
   assert(farm.blocker(c).circleBlocked(center.x,center.y,.3));assert.deepEqual(farm.arrival(c,center),FARM_AREA.arrival);
   const clear={x:center.x,y:center.y+1.2};assert.deepEqual(farm.arrival(c,clear),clear);assert.deepEqual(farm.arrival(c,{x:NaN,y:0}),FARM_AREA.arrival);
 });
 check('greenhouse crops are never bird targets and do not contribute to the 16-outdoor-crop threshold',()=>{
   const c=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(c); // Owned-room fixture; restoration has its own end-to-end suite.
   const crop=FARM_CROPS.find(d=>d.seasons.includes(farmCalendar(now).season))!,insert=store.db.prepare('insert or replace into farm_plots(owner,c,r,crop,planted_at,cycle,growth_target_ms) values(?,?,?,?,?,?,?)');
   for(let r=0;r<3;r++)for(let col=100;col<106;col++)insert.run(c,col,r,crop.id,now,`house:${col},${r}`,crop.minutes*60000);
   for(let col=20;col<35;col++)insert.run(c,col,20,crop.id,now,`field:${col}`,crop.minutes*60000);
   now=farmCalendar(now).nextDayAt+1;let plots=farm.view(c,c).plots;assert.equal(plots.reduce((n,p)=>n+(p.birdLoss??0),0),0);
   insert.run(c,35,20,crop.id,now,'field:35',crop.minutes*60000);now=farmCalendar(now).nextDayAt+1;plots=farm.view(c,c).plots;
   assert.equal(farm.view(c,c,'greenhouse').plots.reduce((n,p)=>n+(p.birdLoss??0),0),0);
   assert.equal(plots.filter(p=>p.r===20).reduce((n,p)=>n+(p.birdLoss??0),0),1);
 });
 console.log(`${groups} farming production DB groups passed`);
}finally{store.db.close();rmSync(dir,{recursive:true});}
