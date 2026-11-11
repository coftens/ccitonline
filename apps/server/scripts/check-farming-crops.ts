/** Edible-crop catalogue, seasonal loops and production compatibility in a disposable real SQLite store. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve,sep,basename } from 'node:path';
import { FARM_AREA,FARM_CROPS,FARM_CROP_BY_ID,FARM_STARTER_CROP_IDS,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_FACILITIES,FARM_RECIPES,FARM_QUALITIES,FARM_GREENHOUSE_B,ITEMS,ITEM_BY_ID,
  farmCalendar,farmCellCenter,farmCellSpace,farmCropBase,farmCropQuality,farmCropVariants,farmQualityItem,farmInputPlan,farmProductionOutput,farmFreshSupplyCrops,farmProcessedSupplyCrops,
  type CampusMeta,type FarmMsg,type FarmTool,type FarmFacilityKind } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';
const dir=mkdtempSync(join(tmpdir(),'cziu-farming-crops-')),file=join(dir,'test.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600_000,farm=new Farming(store.db,game,()=>now),seq=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},seeds:Pos={x:403,y:122,b:null},kitchen:Pos={x:499,y:122,b:null};
const request=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`crop_${++seq}`,...fields} as FarmMsg);
const pos=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const call=(a:number,op:string,fields:Record<string,unknown>={},p=gate,owner:number|null=null)=>farm.handle(a,request(op,fields),p,owner,p.b===FARM_GREENHOUSE_B?'greenhouse':'field');
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string,owner=a)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},pos(c,r),owner);};
const plot=(a:number,c:number,r:number)=>farm.view(a,a,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').plots.find(p=>p.c===c&&p.r===r)!;
const facility=(a:number,c:number,r:number)=>farm.view(a,a,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').facilities!.find(f=>f.c===c&&f.r===r)!;
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const count=(a:number,id:string)=>farmCropVariants(id).reduce((n,item)=>n+game.count(a,item),0);
const level=(a:number,l:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[l],a);
const account=()=>{const n=++seq,result=store.register(`crop_${n}`,randomUUID(),`作物${n}`,'');if(typeof result==='string')throw Error(result);assert(call(result.account.id,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(result.account.id);store.db.prepare('delete from farm_plots where owner=?').run(result.account.id);return result.account.id;};
const season=(day:number,hour=1)=>{now=FARM_EPOCH+day*FARM_DAY_MS+hour*3600_000;};
const plant=(a:number,c:number,r:number,id:string)=>{game.give(a,FARM_CROP_BY_ID[id].seed);assert(act(a,c,r,'hoe').changed);assert(act(a,c,r,'seed',id).changed);if((plot(a,c,r).moistUntil??0)<=now)assert(act(a,c,r,'water').changed);return plot(a,c,r);};
const finish=(a:number,c:number,r:number)=>{const p=plot(a,c,r);assert(p.readyAt>now);now=p.readyAt+1;return plot(a,c,r);};
const place=(a:number,kind:FarmFacilityKind,c:number,r:number)=>{game.give(a,FARM_FACILITIES[kind].item);assert(call(a,'facility-place',{kind,c,r},{...pos(c,r),y:pos(c,r).y+1.2},a).changed);};
const check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 check('standard fruit and vegetable processing crops retain supported qualities and valid processing outputs',()=>{
  const edible=FARM_CROPS.filter(c=>['vegetable','fruit','hops'].includes(c.processingProfile));for(const id of ['cabbage','tomato','wheat','potato','radish','corn','strawberry','pumpkin'])assert(edible.some(c=>c.id===id));assert.equal(new Set(ITEMS.map(i=>i.id)).size,ITEMS.length);
  for(const c of edible){assert(ITEM_BY_ID[c.seed]);assert(ITEM_BY_ID[c.item]);for(const q of FARM_QUALITIES){const id=farmQualityItem(c.item,q);if(c.fixedNormalQuality&&q!=='normal'){assert(!ITEM_BY_ID[id]);assert.equal(farmCropBase(id),null);continue;}assert(ITEM_BY_ID[id]);assert.equal(farmCropBase(id),c.item);assert.equal(farmCropQuality(id),q);}for(const kind of ['seed_maker','preserves_jar','juicer'] as const)assert(ITEM_BY_ID[farmProductionOutput(kind,c.id)!.item]);}
  for(const id of ['crop_fake','crop___proto__','crop_strawberry_silver_extra','crop_corn_gold_gold','crop_constructor'])assert.equal(farmCropBase(id),null);
  assert.equal(farmProductionOutput('preserves_jar','__proto__'),null);assert.equal(farmProductionOutput('chest','strawberry'),null);
 });
 check('starter grant retains five legacy seed types and cannot grant the added seeds for free',()=>{
  const a=account(),before=bag(a);for(const id of FARM_STARTER_CROP_IDS)assert.equal(before[FARM_CROP_BY_ID[id].seed],id==='cabbage'?8:4);
  for(const id of ['corn','strawberry','pumpkin'])assert.equal(before[FARM_CROP_BY_ID[id].seed]??0,0);
  assert(!call(a,'claim').changed);assert.deepEqual(bag(a),before);
 });
 check('normal starter money can buy every new seed and repeated purchases retain exact costs',()=>{
  const a=account(),start=coins(a);for(const crop of ['corn','strawberry','pumpkin']){const m=request('buy',{crop,quantity:1});const def=FARM_CROP_BY_ID[crop],before=coins(a);assert(farm.handle(a,m,seeds,null).changed);assert(!farm.handle(a,m,seeds,null).changed);assert.equal(coins(a),before-def.price);assert.equal(game.count(a,def.seed),1);}
  assert.equal(coins(a),start-12);const before=bag(a);assert(!call(a,'buy',{crop:'corn',quantity:1},gate).changed);assert(!call(a,'buy',{crop:'__proto__',quantity:1},seeds).changed);assert.deepEqual(bag(a),before);
 });
 check('spring strawberry regrows after harvest and a repeated request cannot collect twice',()=>{
  season(0);const a=account();plant(a,20,20,'strawberry');finish(a,20,20);const p=plot(a,20,20),before=count(a,'crop_strawberry'),xp=farm.personal(a).xp!,m=request('act',{tool:'harvest',c:20,r:20,dir:0});now+=300;
  assert(farm.handle(a,m,pos(20,20),a).changed);assert(!farm.handle(a,m,pos(20,20),a).changed);const after=plot(a,20,20);assert.equal(after.crop,'strawberry');assert.equal(after.harvestCount,1);assert.notEqual(after.cycle,p.cycle);assert.equal(after.growthTargetMs,45*60_000);assert.equal(count(a,'crop_strawberry')-before,6);assert.equal(farm.personal(a).xp,xp+12);assert(!act(a,20,20,'harvest').changed);
  finish(a,20,20);assert(act(a,20,20,'harvest').changed);assert.equal(count(a,'crop_strawberry')-before,12);assert.equal(plot(a,20,20).harvestCount,2);
 });
 check('corn remains alive across summer to autumn and regrows but dies when winter begins',()=>{
  season(13,23);const a=account();plant(a,20,20,'corn');now+=3*3600_000;let p=plot(a,20,20);assert.equal(farmCalendar(now).season,'autumn');assert.equal(p.crop,'corn');assert.equal(p.witheredAt,0);assert(p.readyAt>0&&p.readyAt<=now);assert(act(a,20,20,'harvest').changed);assert.equal(plot(a,20,20).growthTargetMs,75*60_000);
  season(21);p=plot(a,20,20);assert(p.witheredAt!>0);assert.equal(p.readyAt,0);assert(!act(a,20,20,'harvest').changed);
 });
 check('pumpkin harvest clears its crop once and preserves the usable soil',()=>{
  season(14);const a=account();plant(a,20,20,'pumpkin');finish(a,20,20);assert(act(a,20,20,'harvest').changed);const p=plot(a,20,20);assert.equal(p.crop,null);assert.equal(p.harvestCount,1);assert.equal(count(a,'crop_pumpkin'),5);const before=bag(a);assert(!act(a,20,20,'harvest').changed);assert.deepEqual(bag(a),before);
 });
 check('wrong-season attempts preserve seeds and greenhouse crops ignore the outdoor season',()=>{
  season(21);const a=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);
  for(const [i,crop]of ['corn','strawberry','pumpkin'].entries()){game.give(a,FARM_CROP_BY_ID[crop].seed,2);assert(act(a,20+i,20,'hoe').changed);assert(!act(a,20+i,20,'seed',crop).changed);assert.equal(game.count(a,FARM_CROP_BY_ID[crop].seed),2);assert(act(a,100+i,0,'hoe').changed);assert(act(a,100+i,0,'seed',crop).changed);assert.equal(plot(a,100+i,0).crop,crop);assert.equal(game.count(a,FARM_CROP_BY_ID[crop].seed),1);}
 });
 check('strawberry is rejected in summer and pumpkin in winter while old starter crop rules remain',()=>{
  season(7);const a=account();game.give(a,'seed_strawberry');assert(act(a,20,20,'hoe').changed);assert(!act(a,20,20,'seed','strawberry').changed);assert.equal(game.count(a,'seed_strawberry'),1);assert(act(a,20,20,'seed','tomato').changed);
  season(21);assert(plot(a,20,20).witheredAt);const b=account();game.give(b,'seed_pumpkin');assert(act(b,20,20,'hoe').changed);assert(!act(b,20,20,'seed','pumpkin').changed);assert(act(b,20,20,'seed','radish').changed);
 });
 check('quality variants are counted and consumed low to high for all added produce',()=>{
  for(const crop of ['corn','strawberry','pumpkin']){const base=`crop_${crop}`,plan=farmInputPlan({[base]:1,[base+'_silver']:2,[base+'_gold']:3,[base+'_iridium']:4},{[base]:5})!;assert.deepEqual(plan.items,{[base]:1,[base+'_silver']:2,[base+'_gold']:2});assert.equal(plan.qualityBonus,6);}
 });
 check('every added crop produces seeds, fruit jam or vegetable pickles and an alcohol-free drink',()=>{
  assert.deepEqual(farmProductionOutput('preserves_jar','strawberry'),{item:'farm_jam_strawberry',count:2});assert(!ITEM_BY_ID.farm_pickle_strawberry);
  for(const crop of ['corn','pumpkin'])assert.deepEqual(farmProductionOutput('preserves_jar',crop),{item:`farm_pickle_${crop}`,count:2});
  for(const id of FARM_STARTER_CROP_IDS)assert.deepEqual(farmProductionOutput('preserves_jar',id),{item:`farm_pickle_${id}`,count:2});
  for(const id of ['corn','strawberry','pumpkin']){assert.equal(farmProductionOutput('seed_maker',id)!.item,`seed_${id}`);assert.equal(farmProductionOutput('juicer',id)!.item,`farm_juice_${id}`);}
 });
 check('real machines consume new quality ingredients and deliver the correct jam, pickle, juice or seed once',()=>{
  season(0);const a=account();let col=20;for(const [kind,crop]of [['preserves_jar','strawberry'],['preserves_jar','corn'],['juicer','pumpkin'],['seed_maker','strawberry']] as const){const c=col++;place(a,kind,c,20);game.give(a,`crop_${crop}_gold`);const before=game.count(a,`crop_${crop}_gold`);assert(call(a,'machine-start',{c,r:20,crop},pos(c,20),a).changed);const job=facility(a,c,20).job!;assert.equal(game.count(a,`crop_${crop}_gold`),before-1);assert.equal(job.input,`crop_${crop}_gold`);assert.equal(job.output,farmProductionOutput(kind,crop)!.item);assert(!call(a,'machine-collect',{c,r:20},pos(c,20),a).changed);now=job.readyAt+1;const m=request('machine-collect',{c,r:20});assert(farm.handle(a,m,pos(c,20),a).changed);assert(!farm.handle(a,m,pos(c,20),a).changed);assert.equal(game.count(a,job.output),job.count);}
 });
 check('three added recipes use actual quality ingredients and produce the declared edible foods',()=>{
  const a=account();for(const id of ['corn_cup','berry_bowl','pumpkin_soup']){const recipe=FARM_RECIPES.find(r=>r.id===id)!;assert(recipe);for(const [item,n]of Object.entries(recipe.input))game.give(a,`${item}_silver`,n);const m=request('cook',{recipe:id});assert(farm.handle(a,m,kitchen,null).changed);assert(!farm.handle(a,m,kitchen,null).changed);for(const item of Object.keys(recipe.input))assert.equal(game.count(a,`${item}_silver`),0);assert.equal(game.count(a,recipe.output),recipe.count);assert(ITEM_BY_ID[recipe.output].food!>0);}
 });
 check('enricher consumes once for new strawberry plants and never on regrowing harvests',()=>{
  season(0);const a=account();game.give(a,'farm_sprinkler');game.give(a,'farm_enricher');game.give(a,'farm_fertilizer',3);assert(call(a,'device-place',{kind:'sprinkler',c:20,r:20},pos(20,20),a).changed);assert(call(a,'device-attach',{kind:'enricher',c:20,r:20},pos(20,20),a).changed);assert(call(a,'device-load',{kind:'speed',quantity:3,c:20,r:20},pos(20,20),a).changed);plant(a,21,20,'strawberry');assert.equal(plot(a,21,20).fertilizer,'speed');assert.equal(plot(a,21,20).growthTargetMs,80*60000*.9);assert.equal(farm.view(a,a).devices![0].fertilizerCount,2);finish(a,21,20);assert(act(a,21,20,'harvest').changed);assert.equal(plot(a,21,20).growthTargetMs,45*60000*.9);assert.equal(farm.view(a,a).devices![0].fertilizerCount,2);finish(a,21,20);assert(act(a,21,20,'harvest').changed);assert.equal(farm.view(a,a).devices![0].fertilizerCount,2);
 });
 check('novice orders stay familiar and level-two rotation covers eligible outdoor seasonal crops',()=>{
  for(const day of [0,7,14,21]){season(day);const a=account(),seasonal=farmFreshSupplyCrops(farmCalendar(now).season).filter(c=>!c.indoorOnly&&(c.supplyLevel??0)<=2);const novice=farm.orders(a).offers;assert.deepEqual(novice[0].input,{[seasonal[0].item]:4});assert.deepEqual(novice[1].input,{[seasonal[1].item]:4,[seasonal[0].item]:2});level(a,2);const found=new Set<string>();for(let year=0;year<4;year++)for(let n=0;n<7;n++){season(year*28+day+n);const order=farm.orders(a).offers[1];Object.keys(order.input).forEach(id=>found.add(id));assert.equal(Object.values(order.input).reduce((s,n)=>s+n,0),6);}for(const c of seasonal)assert(found.has(c.item),`never requested ${c.id}`);}
 });
 check('unaccepted staples rotate at the farming boundary while natural-day IDs and accepted snapshots stay fixed',()=>{
  now=Date.parse('2026-11-08T05:50:00+08:00');const a=account(),b=account();level(a,4);level(b,4);const before=farm.orders(a).offers,accepted=farm.orders(b).offers[1],calendar=farmCalendar(now);assert(call(b,'order-accept',{id:accepted.id}).changed);const snapshot=farm.orders(b).active[0];now=Date.parse('2026-11-08T06:10:00+08:00');const after=farm.orders(a).offers;assert.equal(farmCalendar(now).season,calendar.season);assert.equal(farmCalendar(now).day,calendar.day+1);assert.deepEqual(after.map(o=>o.id),before.map(o=>o.id));assert.deepEqual(after[0],before[0]);assert.notDeepEqual(after[1].input,before[1].input);assert.deepEqual(after[2],before[2]);assert.deepEqual(farm.orders(b).active[0],snapshot);assert(!farm.orders(b).offers.some(o=>o.id===accepted.id));
 });
 check('level-three rotating supply includes strawberry jam and level-four supplies the actual drink outputs',()=>{
  season(0);const a=account();level(a,3);const outputs=new Set<string>();for(let year=0;year<3;year++)for(let day=0;day<7;day++){season(year*28+day);const order=farm.orders(a).offers[2];const item=Object.keys(order.input)[0];assert(ITEM_BY_ID[item]);outputs.add(item);}assert(outputs.has('farm_jam_strawberry'));assert(!outputs.has('farm_pickle_strawberry'));level(a,4);let drinks=0;for(let day=0;day<7;day++){season(day);const order=farm.orders(a).offers[2],item=Object.keys(order.input)[0];if(order.title==='社团当季食材采购'){assert(item.startsWith('farm_juice_'));drinks++;}assert(ITEM_BY_ID[item]);}assert(drinks>0);
 });
 check('every seasonal processing crop remains reachable without changing the four-day flower and honey slots',()=>{
  for(const lv of [3,4])for(const start of [0,7,14,21]){
   season(start);const a=account();level(a,lv);const seasonal=farmFreshSupplyCrops(farmCalendar(now).season).filter(c=>!c.indoorOnly&&(c.supplyLevel??0)<=lv),outputs=new Set<string>();
   for(let year=0;year<4;year++)for(let day=0;day<7;day++){
    season(year*28+start+day);const offers=farm.orders(a).offers,date=new Date(now+8*3600000).toISOString().slice(0,10),orderDay=Math.floor(Date.parse(date)/FARM_DAY_MS),calendar=farmCalendar(now),rotation=((calendar.year-1)*7+calendar.day-1)%seasonal.length;
    assert.deepEqual(offers[0].input,{[seasonal[0].item]:4});assert.deepEqual(offers[1].input,{[seasonal[rotation].item]:4,[seasonal[(rotation+1)%seasonal.length].item]:2});
    const expected=start===21?'社团当季食材采购':orderDay%4===0?'社团花艺布置':orderDay%4===1?'社团蜂蜜备餐':'社团当季食材采购';assert.equal(offers[2].title,expected);if(expected==='社团当季食材采购')Object.keys(offers[2].input).forEach(id=>outputs.add(id));assert.deepEqual(farm.orders(a).offers,offers);
   }
   for(const c of farmProcessedSupplyCrops(farmCalendar(now).season,lv===3?'preserves_jar':'juicer').filter(c=>!c.indoorOnly&&(c.supplyLevel??0)<=lv))assert(outputs.has(farmProductionOutput(lv===3?'preserves_jar':'juicer',c.id)!.item),`never supplied ${c.id}, level ${lv}, season start ${start}`);
  }
 });
 check('accepted legacy order contents survive day rotation and level changes exactly',()=>{
  season(0);const a=account(),offer=farm.orders(a).offers[1];assert(call(a,'order-accept',{id:offer.id}).changed);const accepted=farm.orders(a).active[0];level(a,10);now+=2*FARM_DAY_MS;assert.deepEqual(farm.orders(a).active[0],accepted);
  const old={id:'2025-01-01:legacy',tpl:'tea',title:'旧茶歇单',input:{farm_pickle_cabbage:2},coins:24,rep:2,place:'canteen1',status:'offer'};store.db.prepare("insert into farm_orders(acct,id,tpl,json,accepted_at,status) values(?,?,?,?,?,'active')").run(a,old.id,old.tpl,JSON.stringify(old),now);assert.deepEqual(farm.orders(a).active.find(o=>o.id===old.id)!.input,old.input);
 });
 check('new quality food, legacy stacks, active jobs and saved order snapshots survive a real database reopen',()=>{
  season(1);const a=account();place(a,'chest',20,20);place(a,'preserves_jar',21,20);game.give(a,'crop_strawberry_iridium',5);game.give(a,'farm_pickle_cabbage',3);assert(call(a,'chest-deposit',{c:20,r:20,item:'crop_strawberry_iridium',quantity:3},pos(20,20),a).changed);game.give(a,'crop_cabbage');assert(call(a,'machine-start',{c:21,r:20,crop:'cabbage'},pos(21,20),a).changed);const job=facility(a,21,20).job;const offer=farm.orders(a).offers[0];assert(call(a,'order-accept',{id:offer.id}).changed);const accepted=farm.orders(a).active[0],before=bag(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);assert.deepEqual(bag(a),before);assert.deepEqual(facility(a,21,20).job,job);assert.equal(facility(a,20,20).slots![0]!.item,'crop_strawberry_iridium');assert.equal(facility(a,20,20).slots![0]!.count,3);assert.deepEqual(farm.orders(a).active[0],accepted);
 });
 const out=resolve('output/farming-crops-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'crops-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Disposable DB and controlled clock; not an elapsed real crop-growth wait.','Setup inventory/levels used for advanced recipes and machines.','Stable daily rotation has the existing seasonal-catalogue exception at the season boundary; accepted snapshots never change.']},null,2),'utf8');console.log(`${cases.length} crop expansion DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-farming-crops-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
