/** M1 real SQLite handlers; synthetic probability boundaries and elapsed clocks are labelled fixtures. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_GREENHOUSE_B,FARM_XP_LEVELS,FARM_DELIVERY_POINTS,FARM_MUSHROOM_BASES,FARM_EDIBLE_MUSHROOM_BASES,FARM_WOOD_TREES,ITEM_BY_ID,ITEMS,
 farmCellCenter,farmCellSpace,farmMushroomLogProgress,farmMushroomLogNeighbors,farmMushroomQualityItems,farmMachineInputPlan,farmCropBase,farmCropVariants,farmInputPlan,farmShareItemAllowed,
 type CampusMeta,type FarmMsg,type FarmMushroomLogNeighbors,type FarmWoodKind,type FarmWoodTree,type FarmMushroomLogState} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {FarmSharing} from '../src/farmSharing';
import {FarmingStats} from '../src/farmingStats';
import {FarmingMill} from '../src/farmingMill';
import {farmMushroomLogRoll} from '../src/farmingMushrooms';
const dir=mkdtempSync(join(tmpdir(),'cziu-mushroom-log-')),file=join(dir,'test.db'),photos=join(dir,'photos'),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),seq=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},machines:Pos={x:451,y:122,b:null},kitchen:Pos={x:499,y:122,b:null};
const pt=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null}),near=(c:number,r:number):Pos=>({...pt(c,r),y:pt(c,r).y+1.3});
const req=(op:string,x:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`m1_${++seq}`,...x} as FarmMsg);
const call=(a:number,op:string,x:Record<string,unknown>={},p=gate,owner:number|null=a)=>farm.handle(a,req(op,x),p,owner,p.b===FARM_GREENHOUSE_B?'greenhouse':'field',{occupants:[p],controller:`m1:${a}`});
const reset=(day=0)=>now=FARM_EPOCH+day*FARM_DAY_MS+3600000;
const account=()=>{const n=++seq,r=store.register(`m1_${n}`,randomUUID(),`菌木${n}`,'');if(typeof r==='string')throw Error(r);const a=r.account.id;assert(call(a,'claim',{},gate,null).changed);store.db.prepare('delete from farm_debris where owner=?').run(a);store.db.prepare('delete from farm_plots where owner=?').run(a);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,xp=? where acct=?').run(FARM_XP_LEVELS[10],a);return a;};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const facility=(a:number,c=20,r=20)=>farm.view(a,a,farmCellSpace(c,r)??'field').facilities!.find(f=>f.c===c&&f.r===r)!;
const state=(a:number,c=20,r=20):FarmMushroomLogState=>facility(a,c,r).mushroomLog!;
const place=(a:number,c=20,r=20)=>{game.give(a,'farm_mushroom_log');const result=call(a,'facility-place',{kind:'mushroom_log',c,r},near(c,r));assert(result.changed,result.toast);return facility(a,c,r);};
const tree=(a:number,kind:FarmWoodKind,c=23,r=20)=>{game.give(a,FARM_WOOD_TREES[kind].seed);const result=call(a,'wood-plant',{kind,c,r},near(c,r));assert(result.changed,result.toast);return farm.view(a,a).woodTrees!.find(t=>t.c===c&&t.r===r)!;};
const collect=(a:number,c=20,r=20,batch=state(a,c,r).batchId)=>{const f=facility(a,c,r);return call(a,'mushroom-log-collect',{id:f.id,c,r,expectedBatchId:batch},near(c,r));};
const finish=(a:number,c=20,r=20)=>{now=state(a,c,r).readyAt!;farm.advance(a,now,true);return state(a,c,r);};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log('PASS '+name);};
const synthetic=(n:number,m:number,kinds:FarmMushroomLogNeighbors['matureKinds']={}):FarmMushroomLogNeighbors=>({treeCount:n,mossCount:m,matureKinds:kinds,qualityChance:Math.min(1,(n+m)/40)});
try{
 check('five resource species and four qualities resolve once without creating fake crops or edible red mushrooms',()=>{
  assert.equal(ITEMS.length,new Set(ITEMS.map(i=>i.id)).size);
  for(const base of FARM_MUSHROOM_BASES)for(const item of farmMushroomQualityItems(base)){assert(ITEM_BY_ID[item]);assert.equal(farmCropBase(item),base);assert.equal(farmCropVariants(base).length,4);assert.equal(!!ITEM_BY_ID[item].food,base!=='forage_redmushroom');assert.equal(farmShareItemAllowed(item),base!=='forage_redmushroom');}
  for(const fake of ['crop_morel','crop_chanterelle','forage_magmacap_diamond','farm_truffle_diamond','forage_morel_diamond']){assert(!ITEM_BY_ID[fake]);assert.equal(farmCropBase(fake),null);}
  assert.equal(ITEM_BY_ID.forage_morel.food,12);assert.equal(ITEM_BY_ID.forage_chanterelle.food,16);
 });
 check('level-four exact hardwood and moss crafting consumes once and takes no currency',()=>{
  reset();const a=account();store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[3],a);game.give(a,'farm_hardwood',20);game.give(a,'farm_moss',20);const before=bag(a),money=coins(a);
  assert(!call(a,'facility-buy',{kind:'mushroom_log'},machines,null).changed);assert.deepEqual(bag(a),before);
  store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[4],a);const m=req('facility-buy',{kind:'mushroom_log'});assert(farm.handle(a,m,machines,null).changed);assert(!farm.handle(a,m,machines,null).changed);
  assert.equal(game.count(a,'farm_hardwood'),10);assert.equal(game.count(a,'farm_moss'),10);assert.equal(game.count(a,'farm_mushroom_log'),1);assert.equal(coins(a),money);assert(!call(a,'facility-buy',{kind:'mushroom_log'},gate,null).changed);
 });
 check('only field placement is accepted and both eight-log and total128 facility capacities are enforced atomically',()=>{
  reset();const a=account();game.give(a,'farm_mushroom_log',10);const before=game.count(a,'farm_mushroom_log');assert(!call(a,'facility-place',{kind:'mushroom_log',c:100,r:3},near(100,3)).changed);assert.equal(game.count(a,'farm_mushroom_log'),before);
  for(let i=0;i<8;i++)assert(call(a,'facility-place',{kind:'mushroom_log',c:10+i*3,r:10},near(10+i*3,10)).changed);
  assert(!call(a,'facility-place',{kind:'mushroom_log',c:35,r:10},near(35,10)).changed);assert.equal(game.count(a,'farm_mushroom_log'),2);
  const b=account();for(let i=0;i<128;i++)store.db.prepare("insert into farm_facilities(owner,id,kind,c,r) values(?,?,'chest',?,?)").run(b,randomUUID(),i%80+1,Math.floor(i/80)+1);game.give(b,'farm_mushroom_log');assert(!call(b,'facility-place',{kind:'mushroom_log',c:40,r:20},near(40,20)).changed);assert.equal(game.count(b,'farm_mushroom_log'),1);
 });
 check('working time integrates sun rain snow and exact day boundaries rather than applying current weather to the past',()=>{
  const work=240*60000;assert.equal(farmMushroomLogProgress(FARM_EPOCH,FARM_EPOCH+work,work).completedAt,FARM_EPOCH+work);
  const rainy=FARM_EPOCH+FARM_DAY_MS;assert.equal(farmMushroomLogProgress(rainy,rainy+work,work).completedAt,rainy+work/2);
  const start=rainy-60*60000;assert.equal(farmMushroomLogProgress(start,start+work,work).completedAt,start+150*60000);
  const winter=FARM_EPOCH+22*FARM_DAY_MS;assert.equal(farmMushroomLogProgress(winter,winter+work,work).completedAt,winter+work);assert.equal(farmMushroomLogProgress(start,start-1,work).earned,0);
 });
 check('processing profession cannot accelerate a new log or add harvesting mastery progression',()=>{
  reset();const a=account();store.db.prepare("update farm_accounts set profession='producer' where acct=?").run(a);place(a);const working=state(a);assert.equal(working.readyAt!-working.startedAt,240*60000);finish(a);const before=farm.personal(a);assert(collect(a).changed);assert.equal(farm.personal(a).xp,before.xp!+5);assert.equal(farm.personal(a).harvests,before.harvests);
 });
 check('mathematical N0/1/2/9/10/16 boundaries use a stable one-species one-quality batch and bounded consecutive quality upgrades',()=>{
  for(const n of [0,1,2,9,10,16])for(let i=0;i<50;i++){const neighbors=synthetic(n,Math.min(n,4),{oak:Math.min(n,1)}),a=farmMushroomLogRoll(1,'fixture',String(i),neighbors);assert.deepEqual(a,farmMushroomLogRoll(1,'fixture',String(i),neighbors));assert.equal(a.count,Math.min(5,Math.max(1,Math.floor(n/2)*(a.count===Math.floor(n/2)?1:2))));if(n<=1)assert.equal(a.count,1);if(n>=10)assert.equal(a.count,5);assert(FARM_MUSHROOM_BASES.includes(a.base));assert(farmMushroomQualityItems(a.base).includes(a.item));}
  const all=new Set(Array.from({length:4000},(_,i)=>farmMushroomLogRoll(1,'distribution',String(i),synthetic(8,4,{oak:2,pine:2,mystic:2,maple:2})).base));assert.deepEqual([...all].sort(),[...FARM_MUSHROOM_BASES].sort());
  assert.equal(synthetic(16,16).qualityChance,.8);assert.equal(farmMushroomLogRoll(1,'p0','x',synthetic(0,0)).quality,'normal');assert.equal(farmMushroomLogRoll(1,'p1','x',synthetic(20,20)).quality,'iridium');
 });
 check('seven-square neighborhood counts immature planted trees and only mature moss while excluding distant and greenhouse trees',()=>{
  const base:FarmWoodTree={id:'a',kind:'oak',c:23,r:23,plantedAt:0,growthMs:0,lastAt:0,stage:0,fertilized:false,blocked:false,matureAt:null,matureExpectedAt:1,nextStageAt:1};
  const trees=[base,{...base,id:'far',c:24},{...base,id:'indoor',c:100,r:3},{...base,id:'future',plantedAt:11},{...base,id:'mature',c:17,r:17,matureAt:5,moss:{cycleId:'m',progressMs:1,lastAt:10,requiredMs:1,ready:true,count:2 as const,rate:1 as const,nextAt:null}}];
  const n=farmMushroomLogNeighbors(trees,20,20,10);assert.equal(n.treeCount,2);assert.equal(n.mossCount,1);assert.deepEqual(n.matureKinds,{oak:1});assert.equal(n.qualityChance,3/40);
 });
 check('late read freezes topology at the actual ready moment before a neighboring sapling matures later',()=>{
  reset();const a=account();tree(a,'oak');place(a);const expected=state(a).readyAt!;now+=8*3600000;farm.advance(a,now,true);const ready=state(a);assert.equal(ready.readyAt,expected);assert.equal(ready.neighbors.treeCount,1);assert.deepEqual(ready.neighbors.matureKinds,{});assert.equal(ready.neighbors.mossCount,0);assert(farm.view(a,a).woodTrees![0].matureAt);
 });
 check('a moss harvest before completion prevents later regrown moss from being credited to the past ready batch',()=>{
  reset();const a=account(),t=tree(a,'oak');now+=8*3600000;farm.advance(a,now,true);place(a);const readyAt=state(a).readyAt!;now=readyAt-30*60000;const wood=farm.view(a,a).woodTrees![0];assert(wood.moss?.ready);assert(call(a,'wood-moss',{id:t.id,expectedMossCycleId:wood.moss!.cycleId},near(t.c,t.r)).changed);
  now=readyAt+2*3600000;farm.advance(a,now,true);assert.equal(state(a).neighbors.mossCount,0);assert(farm.view(a,a).woodTrees![0].moss?.ready);
 });
 check('ready batches freeze before tree removal and remain identical after refresh or a real SQLite reopen',()=>{
  reset();const a=account(),t=tree(a,'oak');now+=8*3600000;farm.advance(a,now,true);const f=place(a);now=state(a).readyAt!+1;assert(call(a,'wood-uproot',{id:t.id,confirm:true},near(t.c,t.r)).changed);const before=state(a);assert.equal(before.neighbors.treeCount,1);assert.equal(before.neighbors.mossCount,1);now+=40*FARM_DAY_MS;assert.deepEqual(state(a).product,before.product);
  store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);assert.deepEqual(state(a).product,before.product);assert.equal(facility(a).id,f.id);assert.equal(state(a).batchId,before.batchId);
 });
 check('actual ripe pickup grants one batch and exactly5XP then begins only one fresh batch at pickup time',()=>{
  reset();const a=account();place(a);const ready=finish(a),before=bag(a),xp=farm.personal(a).xp!;now+=10*FARM_DAY_MS;assert.equal(game.count(a,ready.product!.item),before[ready.product!.item]??0);const f=facility(a),m=req('mushroom-log-collect',{id:f.id,c:20,r:20,expectedBatchId:ready.batchId});
  assert(farm.handle(a,m,near(20,20),a).changed);assert(!farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,ready.product!.item),(before[ready.product!.item]??0)+ready.product!.count);assert.equal(farm.personal(a).xp,xp+5);assert.equal(farm.personal(a).harvests,0);assert.equal(state(a).startedAt,now);assert.equal(state(a).progressMs,0);assert.equal(state(a).product,null);assert.notEqual(state(a).batchId,ready.batchId);
 });
 check('related visitors see readiness only and cannot collect reclaim or supply hopper batches',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');const f=place(a),s=finish(a),guest=farm.view(b,a).facilities![0];assert.equal(guest.mushroomLog,undefined);assert.deepEqual(guest.mushroomLogAppearance,{status:'ready'});const before=bag(a);
  assert(!call(b,'mushroom-log-collect',{id:f.id,c:20,r:20,expectedBatchId:s.batchId},near(20,20),a).changed);assert(!call(a,'mushroom-log-collect',{id:f.id,c:20,r:20,expectedBatchId:s.batchId},gate).changed);assert(!call(a,'machine-start',{c:20,r:20,item:'forage_commonmushroom'},near(20,20)).changed);assert.deepEqual(bag(a),before);assert.equal(game.count(b,s.product!.item),0);
 });
 check('owner overview counts mushroom logs once without predicting working outputs or collecting ripe stock',()=>{
  reset();const a=account();place(a);const stats=new FarmingStats(store.db,farm,new FarmingMill(store.db,game,()=>now),()=>now),before=bag(a);
  const working=stats.handle(a,{t:'farmStats',op:'state',rid:'m1_stats_working'});assert.equal(working.spaces.field!.resources.working,1);assert(!working.stock.some(r=>r.machineReady||FARM_MUSHROOM_BASES.includes(r.item as typeof FARM_MUSHROOM_BASES[number])&&r.plannedOutput));assert.deepEqual(bag(a),before);
  const ready=finish(a);now+=1000;const result=stats.handle(a,{t:'farmStats',op:'state',rid:'m1_stats_ready'}),row=result.stock.find(r=>r.item===ready.product!.item);assert.equal(result.spaces.field!.resources.ready,1);assert.equal(result.spaces.field!.resources.total,1);assert.equal(row!.machineReady,ready.product!.count);assert.equal(row!.bag,0);assert.equal(row!.plannedOutput,0);assert.deepEqual(bag(a),before);assert.equal(state(a).batchId,ready.batchId);
 });
 check('unripe recovery requires explicit progress loss while ripe recovery is denied until actual pickup',()=>{
  reset();const a=account(),f=place(a),s=state(a),before=game.count(a,'farm_mushroom_log');assert(!call(a,'facility-pick',{c:20,r:20},near(20,20)).changed);assert(!call(a,'mushroom-log-pick',{id:f.id,c:20,r:20,expectedBatchId:s.batchId},near(20,20)).changed);
  finish(a);assert(!call(a,'mushroom-log-pick',{id:f.id,c:20,r:20,expectedBatchId:s.batchId,discardProgress:true},near(20,20)).changed);assert(collect(a).changed);const next=state(a),m=req('mushroom-log-pick',{id:f.id,c:20,r:20,expectedBatchId:next.batchId,discardProgress:true});assert(farm.handle(a,m,near(20,20),a).changed);assert(!farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,'farm_mushroom_log'),before+1);assert.equal(farm.view(a,a).facilities!.length,0);
 });
 check('pickup and recovery failures roll back products XP devices and batch receipts for safe identical retry',()=>{
  reset();const a=account(),f=place(a),s=finish(a),before=bag(a),xp=farm.personal(a).xp,m=req('mushroom-log-collect',{id:f.id,c:20,r:20,expectedBatchId:s.batchId});store.db.exec("create trigger m1_fail before update on farm_mushroom_logs begin select raise(abort,'fixture mushroom failure'); end");const warn=console.warn;console.warn=()=>{};try{assert(!farm.handle(a,m,near(20,20),a).changed);}finally{console.warn=warn;store.db.exec('drop trigger m1_fail');}assert.deepEqual(bag(a),before);assert.equal(farm.personal(a).xp,xp);assert.equal(state(a).batchId,s.batchId);assert(farm.handle(a,m,near(20,20),a).changed);
  const next=state(a),stock=bag(a),pick=req('mushroom-log-pick',{id:f.id,c:20,r:20,expectedBatchId:next.batchId,discardProgress:true});store.db.exec("create trigger m1_fail before delete on farm_facilities begin select raise(abort,'fixture recovery failure'); end");console.warn=()=>{};try{assert(!farm.handle(a,pick,near(20,20),a).changed);}finally{console.warn=warn;store.db.exec('drop trigger m1_fail');}assert.deepEqual(bag(a),stock);assert.equal(state(a).batchId,next.batchId);assert(farm.handle(a,pick,near(20,20),a).changed);assert.equal(game.count(a,'farm_mushroom_log'),1);
 });
 check('all four edible species accept each exact quality for preserve/dry while red and mixed qualities are rejected',()=>{
  for(const base of FARM_EDIBLE_MUSHROOM_BASES)for(const item of farmMushroomQualityItems(base)){
   const jar=farmMachineInputPlan('preserves_jar',{[item]:1},undefined,item),dry=farmMachineInputPlan('dehydrator',{[item]:5},undefined,item);assert(jar&&dry);assert.equal(jar.input,item);assert.equal(jar.count,2);assert.equal(dry.count,1);assert.equal(dry.inputCount,5);assert.equal(dry.minutes,15);assert(!farmMachineInputPlan('dehydrator',{[base]:3,[base+'_silver']:2},undefined,base));assert(!farmMachineInputPlan('juicer',{[item]:5},undefined,item));
  }
  for(const item of farmMushroomQualityItems('forage_redmushroom'))for(const kind of ['preserves_jar','dehydrator','juicer','seed_maker'] as const)assert.equal(farmMachineInputPlan(kind,{[item]:99},undefined,item),null);
  assert.deepEqual(farmInputPlan({forage_redmushroom:1,forage_redmushroom_gold:1},{forage_redmushroom:2})!.items,{forage_redmushroom:1,forage_redmushroom_gold:1});
 });
 check('four-fungus garden crafting validates level and exact quality materials while red mushrooms remain unusable as food',()=>{
  reset();const a=account(),input={forage_redmushroom_gold:1,forage_purplemushroom_iridium:1,forage_morel_silver:1,forage_chanterelle_gold:1};for(const[id,n]of Object.entries(input))game.give(a,id,n);const before=bag(a),hunger=game.hunger(a);game.use(a,'forage_redmushroom_gold');assert.deepEqual(bag(a),before);assert.equal(game.hunger(a),hunger);
  store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[3],a);assert(!call(a,'wood-special-craft',{recipe:'four_mushroom_speed_gro',quantity:1,expectedInputs:input},machines,null).changed);assert.deepEqual(bag(a),before);
  store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[4],a);assert(!call(a,'wood-special-craft',{recipe:'four_mushroom_speed_gro',quantity:1,expectedInputs:{}},machines,null).changed);assert.deepEqual(bag(a),before);assert(call(a,'wood-special-craft',{recipe:'four_mushroom_speed_gro',quantity:1,expectedInputs:input},machines,null).changed);for(const id of Object.keys(input))assert.equal(game.count(a,id),0);assert.equal(game.count(a,'farm_deluxe_speed_gro'),3);
 });
 check('real tree planting source produces every species then actual ingredients feed processing cooking sharing and procurement',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');const spots:[[number,number],FarmWoodKind][]=[[[17,17],'oak'],[[20,17],'pine'],[[23,17],'maple'],[[17,20],'mystic'],[[23,20],'oak'],[[17,23],'pine'],[[20,23],'maple'],[[23,23],'mystic']];
  for(const[[c,r],kind]of spots)tree(a,kind,c,r);now+=14*3600000;farm.advance(a,now,true);place(a);
  // Keep one morel for cooking and three for any actual procurement after drying five.
  const morelStock=()=>farmMushroomQualityItems('forage_morel').reduce((n,id)=>n+game.count(a,id),0);
  const seen=new Set<string>();for(let i=0;i<80;i++){const ready=finish(a);seen.add(ready.product!.base);assert(collect(a).changed);if(seen.size===5&&FARM_EDIBLE_MUSHROOM_BASES.every(base=>farmMushroomQualityItems(base).some(id=>game.count(a,id)>=5))&&morelStock()>=9)break;}
  assert(morelStock()>=9,'source batches must supply drying, cooking and possible procurement without granting final ingredients');
  assert.deepEqual([...seen].sort(),[...FARM_MUSHROOM_BASES].sort());assert(!game.count(a,'farm_dried_morel'));
  game.give(a,'farm_dehydrator');assert(call(a,'facility-place',{kind:'dehydrator',c:30,r:20},near(30,20)).changed);
  const morel=farmMushroomQualityItems('forage_morel').find(id=>game.count(a,id)>=5)!;assert(morel);const stock=game.count(a,morel);assert(call(a,'machine-start',{c:30,r:20,item:morel},near(30,20)).changed);assert.equal(game.count(a,morel),stock-5);now=facility(a,30,20).job!.readyAt;assert(call(a,'machine-collect',{c:30,r:20},near(30,20)).changed);assert.equal(game.count(a,'farm_dried_morel'),1);
  game.give(a,'farm_oil');const before=farmInputPlan(bag(a),{forage_commonmushroom:1,forage_morel:1,farm_oil:1})!;assert(before);assert(call(a,'cook',{recipe:'fried_mushroom'},kitchen,null).changed);assert.equal(game.count(a,'farm_fried_mushroom'),2);
  const sharing=new FarmSharing(store.db,game,()=>now),pos:Pos={x:337,y:210,b:null};assert(sharing.handle(a,{t:'farmShare',op:'place',station:'garden',slot:0,item:'farm_fried_mushroom',quantity:1,audience:'relations',rid:'m1_share'},pos,1,true).accepted);const basket=sharing.state(a,1).mine!;assert(sharing.handle(b,{t:'farmShare',op:'take',id:basket.id,rid:'m1_take'},pos,1,true).accepted);store.db.prepare('update accounts set hunger=10 where id=?').run(b);game.use(b,'farm_fried_mushroom');assert.equal(game.hunger(b),40);assert.equal(game.count(b,'farm_fried_mushroom'),0);
  const offer=farm.orders(a).offers.find(o=>o.tpl==='fungi')!;assert(offer);assert(!Object.keys(offer.input).some(i=>i.startsWith('forage_redmushroom')));const plan=farmInputPlan(bag(a),offer.input)!;assert(plan);assert(call(a,'order-accept',{id:offer.id}).changed);const money=coins(a),beforeDelivery=bag(a),delivery={...FARM_DELIVERY_POINTS.find(p=>p.place===offer.place)!,b:null},m=req('order-deliver',{id:offer.id});
  assert(farm.handle(a,m,delivery,null).changed);assert(!farm.handle(a,m,delivery,null).changed);assert.equal(coins(a),money+offer.coins+plan.qualityBonus);for(const[id,n]of Object.entries(plan.items))assert.equal(game.count(a,id),(beforeDelivery[id]??0)-n);assert(!farm.orders(a).offers.some(o=>o.id===offer.id));assert.equal(farm.orders(a).completedToday,1);assert.equal(farm.orders(a).limit,3);
 });
 const out=resolve('output/mushroom-log-20261109');mkdirSync(out,{recursive:true});writeFileSync(join(out,'mushroom-log-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Disposable real SQLite accounts, injected clock; raw saplings/materials/levels and greenhouse ownership are explicit setup fixtures.','N10/N16 and p1 probability cases are synthetic mathematical boundaries, not a claim current tree spacing permits that density.','Source loop plants eight actual trees and collects actual generated mushroom batches; only cooking oil is supplied as an unrelated ingredient.','No physical phone, natural waiting or live production concurrency.']},null,2),'utf8');console.log(`${cases.length} mushroom log DB groups passed`);
}finally{store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-mushroom-log-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
