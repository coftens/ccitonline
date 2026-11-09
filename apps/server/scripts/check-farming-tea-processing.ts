/** C02: harvested tea -> exact machine batch -> food and shared food, against disposable SQLite state. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_ITEMS,FARM_FACILITIES,FARM_MACHINE_RECIPES,ITEM_BY_ID,
 farmCellCenter,farmMachineInputPlan,farmMachineRecipeForItem,farmProcessingMultiplier,farmShareItemAllowed,farmShareSlotPoint,
 type CampusMeta,type FarmFacilityKind,type FarmMsg,type FarmShareMsg} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {FarmSharing} from '../src/farmSharing';

const dir=mkdtempSync(join(tmpdir(),'cziu-tea-processing-')),file=join(dir,'test.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let now=FARM_EPOCH+3600_000,seq=0,store=new Store(file),game=new Game(store.db,meta,photos);
let farm=new Farming(store.db,game,()=>now),sharing=new FarmSharing(store.db,game,()=>now);
const leaf='farm_tea_leaf',pickle='farm_pickle_tea_leaf',cases:string[]=[];
const gate:Pos={...FARM_AREA.gate,b:null},seeds:Pos={x:403,y:122,b:null},machines:Pos={x:451,y:122,b:null},kitchen:Pos={x:499,y:122,b:null};
const pt=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:null});
const near=(c:number,r:number):Pos=>({...pt(c,r),y:pt(c,r).y+1.2});
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`tea_${++seq}`,...fields} as FarmMsg);
const call=(acct:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=null)=>farm.handle(acct,req(op,fields),pos,owner,'field');
const facility=(acct:number,c=10,r=10)=>farm.view(acct,acct).facilities!.find(f=>f.c===c&&f.r===r)!;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const balances=(acct:number)=>({...store.db.prepare('select coins,rep,credit,quest_total from accounts where id=?').get(acct) as object,xp:farm.personal(acct).xp});
const level=(acct:number,n:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[n],acct);
const account=()=>{
 const n=++seq,result=store.register(`tea_processing_${n}`,randomUUID(),`茶叶验证${n}`,'');
 if(typeof result==='string')throw Error(result);
 const acct=result.account.id;assert(call(acct,'claim').changed);
 store.db.prepare('delete from farm_debris where owner=?').run(acct);
 store.db.prepare('delete from farm_plots where owner=?').run(acct);return acct;
};
const placeFixture=(acct:number,kind:FarmFacilityKind,c:number,r:number)=>{
 game.give(acct,FARM_FACILITIES[kind].item);
 const result=call(acct,'facility-place',{kind,c,r},near(c,r),acct);assert(result.changed,result.toast);
};
const sharePos:Pos={...farmShareSlotPoint('garden',0)!,b:null};
const shareReq=(op:string,fields:Record<string,unknown>={}):FarmShareMsg=>({t:'farmShare',op,rid:`tea_share_${++seq}`,...fields} as FarmShareMsg);
const share=(acct:number,op:string,fields:Record<string,unknown>={})=>sharing.handle(acct,shareReq(op,fields),sharePos,1,true);
const quiet=<T>(run:()=>T)=>{const warn=console.warn;console.warn=()=>{};try{return run();}finally{console.warn=warn;}};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};
try{
 const a=account(),b=account();game.relate(a,b,'friend');
 check('one registered edible product accepts only ordinary tea in a preserves jar',()=>{
  assert.equal(FARM_ITEMS.filter(i=>i.id===pickle).length,1);
  assert.equal(FARM_MACHINE_RECIPES.filter(r=>r.output===pickle).length,1);
  assert.equal(ITEM_BY_ID[pickle].food,22);assert.equal(ITEM_BY_ID[pickle].buff,undefined);
  const plan=farmMachineInputPlan('preserves_jar',{[leaf]:1},undefined,leaf)!;
  assert.equal(plan.recipeId,'preserve_tea_leaf');assert.equal(plan.input,leaf);assert.equal(plan.inputCount,1);
  assert.equal(plan.output,pickle);assert.equal(plan.count,2);assert.equal(plan.minutes,5);
  assert(farmShareItemAllowed(pickle));assert(!farmShareItemAllowed(leaf));
  for(const input of ['farm_tea_leaf_silver','farm_tea_leaf_gold','farm_tea_leaf_iridium','farm_tea_sapling','farm_green_tea']){
   assert.equal(farmMachineInputPlan('preserves_jar',{[input]:9},undefined,input),null);
  }
  for(const kind of ['juicer','seed_maker','dehydrator','oil_maker'] as const)assert.equal(farmMachineRecipeForItem(kind,leaf),null);
  assert.equal(farmMachineInputPlan('preserves_jar',{[leaf]:1},'cabbage',leaf),null);
 });
 check('tea is bought planted and harvested from real personal bushes without visitor harvest or bonus XP',()=>{
  level(a,4);game.addCoins(a,1000);
  assert(call(a,'tea-buy',{quantity:5},seeds).changed);assert(call(a,'tea-buy',{quantity:1},seeds).changed);
  assert.equal(game.count(a,'farm_tea_sapling'),6);
  for(let c=20;c<26;c++)assert(call(a,'tea-plant',{c,r:20},near(c,20),a).changed);
  assert.equal(game.count(a,leaf),0);assert.equal(game.count(a,'farm_tea_sapling'),0);
  now=FARM_EPOCH+6*FARM_DAY_MS+3600_000;
  const teas=farm.view(a,a).tea!;assert.equal(teas.length,6);assert(teas.every(t=>t.leafCount===2));
  const before=balances(a);
  assert(!call(b,'tea-harvest',{id:teas[0].id},near(teas[0].c,20),a).changed);
  for(const t of teas)assert(call(a,'tea-harvest',{id:t.id},near(t.c,t.r),a).changed);
  assert.equal(game.count(a,leaf),12);assert.deepEqual(balances(a),before);
 });
 check('existing green tea still consumes one harvested leaf for one cup at the workshop',()=>{
  const message=req('cook',{recipe:'green_tea'}),before=game.count(a,leaf);
  assert(farm.handle(a,message,kitchen,null).changed);assert(!farm.handle(a,message,kitchen,null).changed);
  assert.equal(game.count(a,leaf),before-1);assert.equal(game.count(a,'farm_green_tea'),1);
  assert.equal(ITEM_BY_ID.farm_green_tea.food,24);assert(farmShareItemAllowed('farm_green_tea'));
 });
 check('real shop jar purchase and direct exact-input start deduct once and advertise the exact output',()=>{
  for(const [item,n] of Object.entries(FARM_FACILITIES.preserves_jar.materials))game.give(a,item,n);
  assert(call(a,'facility-buy',{kind:'preserves_jar'},machines).changed);
  assert(call(a,'facility-place',{kind:'preserves_jar',c:10,r:10},near(10,10),a).changed);
  const message=req('machine-start',{c:10,r:10,item:leaf}),before=game.count(a,leaf);
  assert(farm.handle(a,message,near(10,10),a).changed);assert(!farm.handle(a,message,near(10,10),a).changed);
  assert.equal(game.count(a,leaf),before-1);
  assert.deepEqual(facility(a).job,{recipeId:'preserve_tea_leaf',input:leaf,inputCount:1,source:'bag',output:pickle,count:2,startedAt:now,readyAt:now+300_000});
 });
 check('busy early remote and guest actions leave input and output unchanged and hide private batch contents',()=>{
  const before=bag(a),guest=farm.view(b,a).facilities!.find(f=>f.c===10&&f.r===10)!;
  assert.equal(guest.job,undefined);assert.equal(guest.slots,undefined);
  assert(!call(a,'machine-start',{c:10,r:10,item:leaf},near(10,10),a).changed);
  assert(!call(a,'machine-collect',{c:10,r:10},near(10,10),a).changed);
  assert(!call(a,'machine-collect',{c:10,r:10},gate,a).changed);
  assert(!call(b,'machine-collect',{c:10,r:10},near(10,10),a).changed);
  assert(!call(b,'machine-start',{c:10,r:10,item:leaf},near(10,10),a).changed);
  assert.deepEqual(bag(a),before);assert.equal(game.count(b,pickle),0);
 });
 check('finished batch is collected once with an actual pickup effect then food consumes one portion for 22 hunger',()=>{
  now=facility(a).job!.readyAt;const message=req('machine-collect',{c:10,r:10});
  const result=farm.handle(a,message,near(10,10),a);assert(result.changed);
  assert.equal(result.effect!.item,pickle);assert.equal(result.effect!.count,2);
  assert(!farm.handle(a,message,near(10,10),a).changed);assert.equal(game.count(a,pickle),2);
  assert.equal(facility(a).job,null);game.setHunger(a,20);game.use(a,pickle);
  assert.equal(game.hunger(a),42);assert.equal(game.count(a,pickle),1);
  assert.equal(game.use(a,leaf),'这个不能吃');
 });
 check('real second batch becomes shareable portions with relation checks and no currency or XP rewards',()=>{
  assert(call(a,'machine-start',{c:10,r:10,item:leaf},near(10,10),a).changed);
  now=facility(a).job!.readyAt;assert(call(a,'machine-collect',{c:10,r:10},near(10,10),a).changed);
  assert.equal(game.count(a,pickle),3);const beforeA=balances(a),beforeB=balances(b);
  assert(share(a,'place',{station:'garden',slot:0,item:pickle,quantity:2,audience:'relations'}).accepted);
  const basket=sharing.state(a,1).mine!;assert.equal(basket.item,pickle);assert.equal(basket.remaining,2);
  const stranger=account();assert(!share(stranger,'take',{id:basket.id}).accepted);
  const take=shareReq('take',{id:basket.id});assert(sharing.handle(b,take,sharePos,1,true).accepted);
  assert(!sharing.handle(b,take,sharePos,1,true).accepted);assert(!share(b,'take',{id:basket.id}).accepted);
  assert.equal(game.count(b,pickle),1);game.setHunger(b,10);game.use(b,pickle);
  assert.equal(game.hunger(b),32);assert.equal(game.count(b,pickle),0);
  assert(share(a,'reclaim',{id:basket.id}).accepted);assert.equal(game.count(a,pickle),2);
  assert(!share(a,'reclaim',{id:basket.id}).accepted);assert.equal(sharing.state(a,1).mine,null);
  assert.deepEqual(balances(a),beforeA);assert.deepEqual(balances(b),beforeB);
  const row=store.db.prepare('select total,remaining,returned from farm_share_baskets where id=?').get(basket.id) as {total:number;remaining:number;returned:number};
  assert.equal(row.total,row.remaining+row.returned+1);
 });
 check('start failure rolls back leaf and receipt; same request can retry and survives database reopen',()=>{
  const message=req('machine-start',{c:10,r:10,item:leaf}),before=bag(a);
  store.db.exec("create trigger fail_tea_job before update of job on farm_facilities when NEW.job is not null begin select raise(abort,'test tea start rollback'); end");
  try{assert(!quiet(()=>farm.handle(a,message,near(10,10),a)).changed);}finally{store.db.exec('drop trigger fail_tea_job');}
  assert.deepEqual(bag(a),before);assert.equal(facility(a).job,null);
  assert(farm.handle(a,message,near(10,10),a).changed);const job=facility(a).job!;
  store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);sharing=new FarmSharing(store.db,game,()=>now);
  assert.deepEqual(facility(a).job,job);assert(!farm.handle(a,message,near(10,10),a).changed);
  now=job.readyAt;assert(call(a,'machine-collect',{c:10,r:10},near(10,10),a).changed);
 });
 check('hopper skips brewed tea feeds only one raw-leaf batch and never backfills missed cycles',()=>{
  placeFixture(a,'hopper',12,9);placeFixture(a,'preserves_jar',12,10);
  assert(call(a,'chest-deposit',{c:12,r:9,item:'farm_green_tea',quantity:1},near(12,9),a).changed);
  assert.equal(facility(a,12,10).job,null);
  assert(call(a,'chest-deposit',{c:12,r:9,item:leaf,quantity:3},near(12,9),a).changed);
  const job=facility(a,12,10).job!;assert.equal(job.source,'hopper');assert.equal(job.input,leaf);
  const slots=()=>facility(a,12,9).slots!;
  assert.equal(slots().find(s=>s?.item===leaf)!.count,2);
  now+=2*FARM_DAY_MS;assert.deepEqual(facility(a,12,10).job,job);assert.equal(slots().find(s=>s?.item===leaf)!.count,2);
  const before=game.count(a,pickle),message=req('machine-collect',{c:12,r:10});
  assert(farm.handle(a,message,near(12,10),a).changed);assert(!farm.handle(a,message,near(12,10),a).changed);
  assert.equal(game.count(a,pickle),before+2);assert.equal(facility(a,12,10).job!.startedAt,now);
  assert.equal(facility(a,12,10).job!.readyAt,now+300_000);assert.equal(slots().find(s=>s?.item===leaf)!.count,1);
  assert.equal(slots().find(s=>s?.item==='farm_green_tea')!.count,1);
 });
 check('empty stock is rejected and producer duration uses the existing specialization without output inflation',()=>{
  const c=account();level(c,5);assert(call(c,'profession-choose',{profession:'producer'},gate,c).changed);
  placeFixture(c,'preserves_jar',10,10);
  assert(!call(c,'machine-start',{c:10,r:10,item:leaf},near(10,10),c).changed);
  // Isolated duration fixture; the food/share chain above uses only harvested leaves and collected products.
  game.give(c,leaf);assert(call(c,'machine-start',{c:10,r:10,item:leaf},near(10,10),c).changed);
  assert.equal(facility(c).job!.readyAt-now,300_000*farmProcessingMultiplier('producer',5));
  assert.equal(facility(c).job!.count,2);
 });
 const out=resolve('output/tea-processing-20261109');mkdirSync(out,{recursive:true});
 writeFileSync(join(out,'tea-processing-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,
  catalogue:{machineRecipes:FARM_MACHINE_RECIPES.length,farmItems:FARM_ITEMS.length,uniqueFarmItems:new Set(FARM_ITEMS.map(i=>i.id)).size,allItems:Object.keys(ITEM_BY_ID).length},
  limitations:['Disposable SQLite accounts; tea growth and processing use an accelerated injected server clock.',
   'XP, coins and machine materials are setup fixtures; main food/share flow never grants leaves or final products directly.',
   'The isolated specialization-duration check grants one raw leaf; it does not claim to test growth.',
   'This script does not exercise a browser, physical touchscreen or WebSocket transport.']},null,2),'utf8');
 console.log(`${cases.length} C02 tea-processing DB groups passed`);
}finally{
 store.db.close();const target=resolve(dir);
 assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-tea-processing-'));
 rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});
}
