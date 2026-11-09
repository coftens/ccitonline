/** Owner overview aggregation and actual SQLite settlement, using disposable accounts and a controlled clock. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_BEE_RULES,FARM_ORCHARD_RULES,farmStatsSummary,farmCellCenter,
 type FarmStatsSource,type FarmStatsState,type FarmPlot,type FarmFacility,type FarmPotView,type FarmTeaView,type FarmFruitTree,type FarmStatsMsg,type CampusMeta} from '@cziu/shared';
import {Store} from '../src/store';
import {Game} from '../src/game';
import {Farming} from '../src/farming';
import {FarmingMill} from '../src/farmingMill';
import {FarmingStats} from '../src/farmingStats';
const dir=mkdtempSync(join(tmpdir(),'cziu-farm-stats-')),file=join(dir,'test.db'),out=resolve('output/farming-stats-20261107'),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let now=FARM_EPOCH+3600000,store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),farm=new Farming(store.db,game,()=>now),mill=new FarmingMill(store.db,game,()=>now),stats=new FarmingStats(store.db,farm,mill,()=>now),seq=0;
const cases:string[]=[],times:Record<string,number>={};
const request=():FarmStatsMsg=>({t:'farmStats',op:'state',rid:`stats_${++seq}`});
const source=(extra:Partial<FarmStatsSource>={}):FarmStatsSource=>({revision:1,greenhouseOwned:true,restorationReserved:false,plots:[],devices:[],facilities:[],debris:[],trees:[],pots:[],tea:[],bag:{},mill:{t:'farmMill',acct:1,at:now,input:[],output:[],batch:null},...extra});
const plot=(c:number,r:number,crop:string|null='cabbage',extra:Partial<FarmPlot>={}):FarmPlot=>({c,r,crop,plantedAt:now,wateredAt:0,readyAt:0,cycle:`${c}:${r}`,stolen:0,growthMs:0,growthTargetMs:1_200_000,moistUntil:0,...extra});
const pot=(id:string,c:number,r:number,extra:Partial<FarmPotView>={}):FarmPotView=>({id,c,r,plantId:null,crop:null,tea:null,moistUntil:0,fertilizer:null,...extra});
const tea=(id:string,c:number,r:number,extra:Partial<FarmTeaView>={}):FarmTeaView=>({id,c,r,plantedAt:now-21_600_000,matureAt:now-1,lastYieldDay:0,leafCount:0,stage:4,status:'resting',nextLeafAt:now+FARM_DAY_MS,...extra});
const facility=(id:string,kind:FarmFacility['kind'],c:number,r:number,extra:Partial<FarmFacility>={}):FarmFacility=>({id,kind,c,r,...extra});
const stock=(s:FarmStatsState,item:string)=>s.stock.find(r=>r.item===item);
const summary=(s:FarmStatsSource)=>farmStatsSummary(s,1,'pure',now);
const check=(name:string,run:()=>void)=>{const at=performance.now();run();times[name]=performance.now()-at;cases.push(name);console.log('PASS',name);};
const account=(claim=true)=>{const n=++seq,r=store.register(`stats_${n}`,randomUUID(),`概览${n}`,'');if(typeof r==='string')throw Error(r);if(claim){assert(farm.handle(r.account.id,{t:'farm',op:'claim',rid:`claim${n}`},{...FARM_AREA.gate,b:null},null).changed);store.db.prepare('delete from farm_debris where owner=?').run(r.account.id);store.db.prepare('delete from farm_plots where owner=?').run(r.account.id);}return r.account.id;};
const fixedInventory=(a:number)=>store.db.prepare('select bag,coins,inventory_order from accounts where id=?').get(a);
const xp=(a:number)=>store.db.prepare('select xp,harvests from farm_accounts where acct=?').get(a);
const insertFacility=(a:number,id:string,kind:string,c:number,r:number,slots:unknown[]=[],job:unknown=null)=>store.db.prepare('insert into farm_facilities(owner,id,kind,c,r,slots,job) values(?,?,?,?,?,?,?)').run(a,id,kind,c,r,JSON.stringify(slots),job?JSON.stringify(job):null);
try{
 check('field crop categories are exclusive while dry and trellis counts are orthogonal',()=>{
  const p=[plot(1,1,null),plot(2,1),plot(3,1,'greenbean',{readyAt:now-1,growthMs:1200000}),plot(4,1,'tomato',{witheredAt:now-1})],s=summary(source({plots:p})).spaces.field!;
  assert.deepEqual(s.plots,{tilled:4,empty:1,sowableEmpty:1,growing:1,ready:1,withered:1,dryGrowing:1,trellis:1});assert.equal(s.plots.empty+s.plots.growing+s.plots.ready+s.plots.withered,s.plots.tilled);
 });
 check('empty underlying tilled soil beneath pots devices and the reserved greenhouse is not immediately sowable',()=>{
  const s=summary(source({restorationReserved:true,plots:[plot(20,20,null),plot(21,20,null),plot(22,20,null),plot(84,42,null)],pots:[pot('p',20,20)],devices:[{id:'s',c:21,r:20,kind:'sprinkler'}]})).spaces.field!;
  assert.equal(s.plots.empty,4);assert.equal(s.plots.sowableEmpty,1);assert.equal(s.pots.total,1);assert.equal(s.pots.empty,1);
 });
 check('irrigated field rice and container rice have different dryness with no phantom greenhouse rain',()=>{
  const s=summary(source({plots:[plot(20,49,'rice'),plot(80,20,'rice')],pots:[pot('p',22,49,{crop:plot(22,49,'rice')}),pot('i',98,4,{crop:plot(98,4,'rice')})]}));
  assert.equal(s.spaces.field!.plots.dryGrowing,1);assert.equal(s.spaces.field!.pots.dryGrowing,1);assert.equal(s.spaces.greenhouse!.pots.dryGrowing,1);
 });
 check('container states partition all pots and potted tea is counted once as tea',()=>{
  const t=tea('t',98,4,{potId:'tea-pot',leafCount:3,status:'full'}),s=summary(source({pots:[pot('e',100,2),pot('g',101,2,{crop:plot(101,2)}),pot('r',102,2,{crop:plot(102,2,'cabbage',{readyAt:now-1})}),pot('w',103,2,{crop:plot(103,2,'cabbage',{witheredAt:now-1})}),pot('tea-pot',98,4,{tea:t})],tea:[tea('ground',99,6),t]})).spaces.greenhouse!;
  assert.deepEqual(s.pots,{total:5,empty:1,growing:1,ready:1,withered:1,dryGrowing:1,teaHosts:1});assert.equal(s.tea.total,2);assert.equal(s.tea.ground,1);assert.equal(s.tea.potted,1);assert.equal(s.tea.readyBushes,1);assert.equal(s.tea.leafUnits,3);
 });
 check('fruit trees count objects separately from retained fruit during an off season',()=>{
  const trees=[{id:'full',kind:'apple',c:20,r:20,stage:4,status:'full',growthMs:FARM_ORCHARD_RULES.matureMs,blocked:false,matureAt:now-100,fruitCount:3,fruitProgressMs:0,nextFruitAt:null,quality:'gold'},{id:'dormant',kind:'apple',c:23,r:20,stage:4,status:'out_of_season',growthMs:FARM_ORCHARD_RULES.matureMs,blocked:false,matureAt:now-100,fruitCount:2,fruitProgressMs:0,nextFruitAt:null,quality:'normal'}] as FarmFruitTree[],s=summary(source({trees})).spaces.field!;
  assert.equal(s.trees.total,2);assert.equal(s.trees.readyTrees,2);assert.equal(s.trees.fruitUnits,5);assert.equal(s.trees.full,1);assert.equal(s.trees.outOfSeason,1);
 });
 check('machine-ready output is never double-counted with already committed input',()=>{
  const job={input:'fruit_apple_gold',inputCount:5,source:'hopper' as const,output:'farm_dried_apple',count:1,startedAt:now-900000,readyAt:now-1},s=summary(source({facilities:[facility('ready','dehydrator',20,20,{job}),facility('work','dehydrator',22,20,{job:{...job,readyAt:now+1000}}),facility('idle','juicer',24,20)]}));
  assert.deepEqual(s.spaces.field!.machines,{total:3,idle:1,working:1,ready:1});assert.equal(stock(s,'fruit_apple_gold')!.processingInput,5);assert.equal(stock(s,'farm_dried_apple')!.machineReady,1);assert.equal(stock(s,'farm_dried_apple')!.plannedOutput,1);assert.equal(s.nextChangeAt,now+1000);
 });
 check('ready honey is counted as ready even when located indoors or queried in winter',()=>{
  const s=summary(source({facilities:[facility('bee','bee_house',100,4,{bee:{status:'ready',progressMs:FARM_BEE_RULES.cycleMs,readyAt:now,honey:'farm_honey',flower:null}})]})).spaces.greenhouse!;
  assert.equal(s.bees.total,1);assert.equal(s.bees.ready,1);assert.equal(s.bees.indoors,0);
 });
 check('36 and 70 chest slots and exact qualities remain distinct from stored unit totals',()=>{
  const s=summary(source({bag:{fruit_apple:2,fruit_apple_gold:3},facilities:[facility('c','chest',20,20,{slots:[{item:'fruit_apple',count:999},{item:'fruit_apple',count:2}]}),facility('b','big_chest',22,20,{slots:[{item:'fruit_apple_gold',count:7}]})]}));
  assert.deepEqual(s.spaces.field!.storage,{chests:2,usedSlots:3,totalSlots:106});assert.equal(stock(s,'fruit_apple')!.chests,1001);assert.equal(stock(s,'fruit_apple_gold')!.chests,7);assert.equal(stock(s,'fruit_apple')!.bag,2);
 });
 check('hopper statuses inspect compatible exact stacks without starting or consuming anything',()=>{
  const slots=[{item:'fruit_apple',count:2},{item:'fruit_apple_gold',count:3}],fs=[facility('h','hopper',20,20,{slots}),facility('d','dehydrator',20,21),facility('h2','hopper',23,20,{slots:[{item:'crop_corn',count:2}]}),facility('oil','oil_maker',23,21),facility('h3','hopper',25,20)],before=JSON.stringify(fs),s=summary(source({facilities:fs}));
  assert.equal(s.spaces.field!.hoppers.needsInput,1);assert.equal(s.spaces.field!.hoppers.readyToFeed,1);assert.equal(s.spaces.field!.hoppers.noMachine,1);assert.equal(JSON.stringify(fs),before);assert.equal(stock(s,'fruit_apple_gold')!.hoppers,3);
 });
 check('enricher supplies stay separate from soil fertilizer and other storage',()=>{
  const s=summary(source({devices:[{id:'s',kind:'sprinkler',c:20,r:20,attachment:'enricher',fertilizer:'quality',fertilizerCount:7},{id:'t',kind:'sprinkler_plus',c:24,r:20,attachment:'enricher',fertilizer:null,fertilizerCount:0}],plots:[plot(22,20,null,{fertilizer:'quality',fertilized:true})]}));
  assert.equal(s.spaces.field!.devices.enrichers,2);assert.equal(s.spaces.field!.devices.emptyEnrichers,1);assert.equal(stock(s,'farm_quality_fertilizer')!.enrichers,7);
 });
 check('mill raw staging active snapshot and output are separate from farm spaces',()=>{
  const s=summary(source({mill:{t:'farmMill',acct:1,at:now,input:[{item:'crop_rice',count:2}],output:[{item:'farm_sugar',count:9}],batch:{id:'batch',startedAt:now-100,readyAt:now+1000,inputs:[{item:'crop_wheat_gold',count:6}],outputs:[{item:'farm_flour',count:6}]}}}));
  assert.equal(stock(s,'crop_rice')!.millInput,2);assert.equal(stock(s,'crop_wheat_gold')!.processingInput,6);assert.equal(stock(s,'farm_flour')!.plannedOutput,6);assert.equal(stock(s,'farm_sugar')!.millOutput,9);assert.equal(s.mill!.state,'working');assert.equal(s.spaces.field!.machines.total+s.spaces.greenhouse!.machines.total,0);
 });
 check('locked greenhouse is absent rather than a fictitious empty available room',()=>{
  const s=summary(source({greenhouseOwned:false,plots:[plot(100,2)],pots:[pot('p',99,4)]}));assert.equal(s.spaces.greenhouse,null);assert.equal(s.greenhouseOwned,false);
 });
 check('anonymous unclaimed and banned accounts never receive private overview rows',()=>{
  const a=account(false);assert(!stats.handle(null,request()).available);const unclaimed=stats.handle(a,request());assert.equal(unclaimed.acct,a);assert(!unclaimed.available);assert.deepEqual(unclaimed.stock,[]);store.db.prepare('update accounts set banned_until=? where id=?').run(now+10000,a);assert.equal(stats.handle(a,request()).acct,null);
 });
 check('real owner snapshot ignores a supplied foreign owner and does not require visiting or an open gate',()=>{
  const a=account(),b=account();game.give(a,'fruit_apple',2);game.give(b,'fruit_apple_gold',11);store.db.prepare('update farm_accounts set open=0 where acct=?').run(b);const s=stats.handle(a,{...request(),owner:b,acct:b} as FarmStatsMsg);assert(s.available);assert.equal(s.acct,a);assert.equal(stock(s,'fruit_apple')!.bag,2);assert(!stock(s,'fruit_apple_gold'));
 });
 check('stats reads leave hopper stocks machine work and usable inventory unchanged while settling ready mill output',()=>{
  const a=account(),h=randomUUID(),d=randomUUID();insertFacility(a,h,'hopper',20,20,[{item:'fruit_apple_gold',count:10}]);insertFacility(a,d,'dehydrator',20,21);
  store.db.prepare('insert into farm_mills(owner,input,output,batch) values(?,?,?,?)').run(a,'[]','[]',JSON.stringify({id:'ready',inputs:[{item:'crop_wheat',count:4}],outputs:[{item:'farm_flour',count:4}],startedAt:now-900000,readyAt:now-1}));
  const before=fixedInventory(a),beforeXp=xp(a),s=stats.handle(a,request());assert(s.available);assert.equal(s.spaces.field!.hoppers.readyToFeed,1);assert.equal(s.spaces.field!.machines.idle,1);assert.equal(stock(s,'fruit_apple_gold')!.hoppers,10);assert.equal(stock(s,'farm_flour')!.millOutput,4);assert.equal(stock(s,'farm_flour')!.bag,0);assert(!stock(s,'crop_wheat'));assert.equal(s.mill!.state,'idle');
  for(let i=0;i<3;i++)assert(stats.handle(a,request()).available);assert.deepEqual(fixedInventory(a),before);assert.deepEqual(xp(a),beforeXp);assert.equal((store.db.prepare('select job from farm_facilities where id=?').get(d) as {job:string|null}).job,null);
 });
 check('same-time settling makes an indoor pot ready in overview without harvesting it',()=>{
  const a=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);game.give(a,'farm_garden_pot');game.give(a,'seed_cabbage');const pos={...farmCellCenter(100,4),y:farmCellCenter(100,4).y+1.2,b:'farm_greenhouse'};
  assert(farm.handle(a,{t:'farm',op:'pot-place',c:100,r:4,rid:`p${++seq}`},pos,a,'greenhouse').changed);const p=farm.view(a,a,'greenhouse').pots![0];assert(farm.handle(a,{t:'farm',op:'pot-seed',id:p.id,crop:'cabbage',rid:`p${++seq}`},pos,a,'greenhouse').changed);
  store.db.prepare('update farm_pots set watered_at=?,moist_until=?,growth_at=?,sim_at=? where owner=?').run(now,now+FARM_DAY_MS,now,now,a);now+=20*60000;const before=fixedInventory(a),s=stats.handle(a,request());assert.equal(s.at,now);assert.equal(s.spaces.greenhouse!.pots.ready,1);assert.equal(s.spaces.greenhouse!.pots.dryGrowing,0);assert.deepEqual(fixedInventory(a),before);
 });
 check('state rate responses are explicit and carry the original request ID without any private payload',()=>{
  const a=account(),m=request(),s=stats.handle(a,m,251);assert.equal(s.rid,m.rid);assert.equal(s.retryAfterMs,251);assert(!s.available);assert.equal(s.spaces.field,null);assert.deepEqual(s.stock,[]);assert.match(s.reason!,/稍后/);
 });
 check('malformed messages and invalid persisted inventory return unavailability without repairing or deleting data',()=>{
  const a=account();assert(!stats.handle(a,{t:'farmStats',op:'state',rid:'bad rid'}).available);store.db.prepare('update accounts set bag=? where id=?').run('broken-json',a);const old=console.warn;console.warn=()=>{};let result:FarmStatsState;try{result=stats.handle(a,request());}finally{console.warn=old;}assert(!result.available);assert.equal((fixedInventory(a) as {bag:string}).bag,'broken-json');
 });
 check('actual reopen retains stores and report arithmetic without new stock or experience',()=>{
  const a=account();game.give(a,'crop_cabbage_gold',8);insertFacility(a,randomUUID(),'big_chest',20,20,[{item:'crop_cabbage_gold',count:4}]);const before=stats.handle(a,request()),inventory=fixedInventory(a),experience=xp(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);mill=new FarmingMill(store.db,game,()=>now);stats=new FarmingStats(store.db,farm,mill,()=>now);const after=stats.handle(a,request());assert.deepEqual(after.stock,before.stock);assert.deepEqual(after.spaces,before.spaces);assert.deepEqual(fixedInventory(a),inventory);assert.deepEqual(xp(a),experience);
 });
 check('full field aggregation remains demand-driven with bounded response size and correct units',()=>{
  const plots=Array.from({length:4700},(_,i)=>plot(i%94,Math.floor(i/94),'cabbage',{readyAt:now-1})),pots=Array.from({length:128},(_,i)=>pot(`p${i}`,i%32*2,Math.floor(i/32))),fs=Array.from({length:128},(_,i)=>facility(`f${i}`,'big_chest',i%32*2,10+Math.floor(i/32),{slots:[{item:'farm_wood',count:999}]}));
  const s=summary(source({plots,pots,facilities:fs}));assert.equal(s.spaces.field!.plots.ready,4700);assert.equal(s.spaces.field!.pots.total,128);assert.equal(s.spaces.field!.storage.totalSlots,128*70);assert.equal(stock(s,'farm_wood')!.chests,128*999);assert(JSON.stringify(s).length<10_000);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'stats-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,times,limits:['Controlled-clock, disposable SQLite accounts and pure aggregation fixtures; not UI or physical-phone evidence.','Stats reads may settle existing time-based growth and mill output, but verified usable inventory/experience/coins and idle hopper material remain unchanged.','Dense-case elapsed time is a local diagnostic, not a production concurrency benchmark.']},null,2));
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'stats-db-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error)},null,2));throw error;}
finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-farm-stats-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
