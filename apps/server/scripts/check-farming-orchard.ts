/** Fruit-tree rules against disposable SQLite state and a controlled authoritative clock. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,FARM_ORCHARD_RULES,FARM_FRUIT_TREES,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_GREENHOUSE_B,FARM_CHARGE_MS,PLAYER_RADIUS,ITEMS,ITEM_BY_ID,
 farmCellCenter,farmCellSpace,farmTreeCellValid,farmTreeClearanceCells,farmFruitQuality,farmQualityItem,farmInputPlan,farmProductionOutput,
 type FarmMsg,type FarmTool,type CampusMeta,type FarmFruitKind} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {FarmSimulation} from '../src/farmingSimulation';
import {orchardSeasonElapsed} from '../src/farmingOrchard';
import {relocateGreenhouse} from '../src/farmingGreenhouse';
const dir=mkdtempSync(join(tmpdir(),'cziu-orchard-')),file=join(dir,'test.db'),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),seq=0;
const HOUR=3600000,cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},shop:Pos={x:403,y:122,b:null};
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`orchard_${++seq}`,...(op==='tree-plant'?{item:FARM_FRUIT_TREES[fields.kind as FarmFruitKind]?.sapling}:{}),...fields} as FarmMsg);
const pos=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const near=(c:number,r:number):Pos=>({...pos(c,r),y:pos(c,r).y+1.2});
const call=(a:number,op:string,fields:Record<string,unknown>={},p=gate,owner:number|null=null)=>farm.handle(a,req(op,fields),p,owner,p.b===FARM_GREENHOUSE_B?'greenhouse':'field');
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},near(c,r),a);};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const level=(a:number,n:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[n],a);
const account=()=>{const n=++seq,result=store.register(`orchard_${n}`,randomUUID(),`果园${n}`,'');if(typeof result==='string')throw Error(result);assert(call(result.account.id,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(result.account.id);store.db.prepare('delete from farm_plots where owner=?').run(result.account.id);return result.account.id;};
const reset=()=>{now=FARM_EPOCH+HOUR;};
const indoor=(a:number)=>store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);
const tree=(a:number,c=20,r=20)=>farm.view(a,a,farmCellSpace(c,r)??'field').trees!.find(t=>t.c===c&&t.r===r)!;
const plant=(a:number,c=20,r=20,kind:FarmFruitKind='apricot')=>{const sapling=FARM_FRUIT_TREES[kind].sapling,before=game.count(a,sapling);game.give(a,sapling);const result=call(a,'tree-plant',{kind,c,r},near(c,r),a);assert(result.changed,result.toast);assert.deepEqual(result.effect,{tool:'seed',cells:[[c,r]],item:sapling,count:1});assert.equal(game.count(a,sapling),before);return tree(a,c,r);};
const collect=(a:number,c=20,r=20)=>call(a,'tree-harvest',{c,r},near(c,r),a);
const uproot=(a:number,c=20,r=20)=>call(a,'tree-uproot',{c,r,id:tree(a,c,r).id,expectedRevision:tree(a,c,r).revision,confirm:true},near(c,r),a);
const facility=(a:number,c:number,r:number)=>{game.give(a,'farm_chest');const result=call(a,'facility-place',{kind:'chest',c,r},near(c,r),a);assert(result.changed,result.toast);};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};
try{
 check('eight saplings and fruit quality items have unique identities and valid fruit-only processing',()=>{
  assert.equal(Object.keys(FARM_FRUIT_TREES).length,8);assert.equal(new Set(ITEMS.map(i=>i.id)).size,ITEMS.length);
  for(const [kind,d]of Object.entries(FARM_FRUIT_TREES)){assert(ITEM_BY_ID[d.sapling]);for(const q of ['normal','silver','gold','iridium'] as const)assert(ITEM_BY_ID[farmQualityItem(d.fruit,q)]);assert.equal(farmProductionOutput('seed_maker',kind),null);assert.deepEqual(farmProductionOutput('preserves_jar',kind),{item:`farm_jam_${kind}`,count:2});assert.deepEqual(farmProductionOutput('juicer',kind),{item:`farm_juice_${kind}`,count:2});}
  assert.deepEqual(farmInputPlan({fruit_apple:1,fruit_apple_gold:2},{fruit_apple:2}),{items:{fruit_apple:1,fruit_apple_gold:1},qualityBonus:2});
 });
 check('sapling purchase enforces shop, level, integer quantities, price and duplicate receipt',()=>{
  reset();const a=account();game.addCoins(a,1000);assert(!call(a,'tree-buy',{kind:'apricot',quantity:1},shop).changed);level(a,2);assert(!call(a,'tree-buy',{kind:'apricot',quantity:1},gate).changed);
  for(const quantity of [0,-1,1.5,6,NaN])assert(!call(a,'tree-buy',{kind:'apricot',quantity},shop).changed);assert(!call(a,'tree-buy',{kind:'unknown',quantity:1},shop).changed);
  const money=coins(a),m=req('tree-buy',{kind:'apricot',quantity:2});assert(farm.handle(a,m,shop,null).changed);assert(!farm.handle(a,m,shop,null).changed);assert.equal(coins(a),money-120);assert.equal(game.count(a,'farm_sapling_apricot'),2);
 });
 check('pickaxe restores empty fertilized soil but cannot remove healthy crops or recover fertilizer',()=>{
  reset();const a=account();game.give(a,'farm_fertilizer');assert(act(a,20,20,'hoe').changed);assert(call(a,'fertilize',{c:20,r:20,kind:'speed'},near(20,20),a).changed);game.give(a,'farm_sapling_apricot');assert(!call(a,'tree-plant',{kind:'apricot',c:20,r:20},near(20,20),a).changed);
  assert(act(a,20,20,'pickaxe').changed);assert.equal(game.count(a,'farm_fertilizer'),0);assert.equal(farm.view(a,a).plots.length,0);assert(call(a,'tree-plant',{kind:'apricot',c:20,r:20},near(20,20),a).changed);
  assert(act(a,25,20,'hoe').changed);assert(act(a,25,20,'seed','cabbage').changed);assert(!act(a,25,20,'pickaxe').changed);assert.equal(farm.view(a,a).plots[0].crop,'cabbage');
 });
 check('roots require clear center and surrounding crops, devices, facilities or debris prevent planting',()=>{
  for(const kind of ['crop','device','facility','debris'] as const){reset();const a=account();if(kind==='crop'){assert(act(a,21,20,'hoe').changed);assert(act(a,21,20,'seed','cabbage').changed);}else if(kind==='device'){game.give(a,'farm_sprinkler');assert(call(a,'device-place',{kind:'sprinkler',c:21,r:20},near(21,20),a).changed);}else if(kind==='facility')facility(a,21,20);else store.db.prepare("insert into farm_debris(owner,c,r,kind,hp) values(?,21,20,'weed',1)").run(a);
   game.give(a,'farm_sapling_apricot');assert(!call(a,'tree-plant',{kind:'apricot',c:20,r:20},near(20,20),a).changed,kind);assert.equal(game.count(a,'farm_sapling_apricot'),1);assert.equal(farm.view(a,a).trees!.length,0);}
  reset();const a=account();assert(act(a,21,20,'hoe').changed);plant(a);assert.equal(tree(a).blocked,false);
 });
 check('tree spacing keeps disjoint three-by-three squares and gates plus indoor crop beds remain excluded',()=>{
  reset();const a=account();plant(a);game.give(a,'farm_sapling_apricot',10);for(const[c,r]of [[22,20],[22,22],[20,18]])assert(!call(a,'tree-plant',{kind:'apricot',c,r},near(c,r),a).changed);plant(a,23,20);
  for(const[c,r]of [[0,10],[93,10],[10,0],[10,49],[50,47],[50,48],[100,3],[99,3],[98,-1],[98,10],[114,3]])assert.equal(farmTreeCellValid(c,r),false,`${c},${r}`);
  assert(farmTreeCellValid(98,0));assert(farmTreeCellValid(113,9));assert.equal(farmTreeClearanceCells(20,20).length,9);indoor(a);plant(a,98,3,'orange');plant(a,113,3,'apple');assert.equal(farm.view(a,a).trees!.length,2);assert.equal(farm.view(a,a,'greenhouse').trees!.length,2);
 });
 check('planting checks standing position and creates a space-specific collision with safe reconnect arrival',()=>{
  reset();const a=account();game.give(a,'farm_sapling_apricot');assert(!call(a,'tree-plant',{kind:'apricot',c:20,r:20},pos(20,20),a).changed);assert(call(a,'tree-plant',{kind:'apricot',c:20,r:20},near(20,20),a).changed);
  const p=pos(20,20);assert(farm.blocker(a).circleBlocked(p.x,p.y,PLAYER_RADIUS));assert.deepEqual(farm.arrival(a,p),FARM_AREA.arrival);assert(!farm.blocker(a).circleBlocked(p.x+1.3,p.y,PLAYER_RADIUS));assert(uproot(a).changed);assert(!farm.blocker(a).circleBlocked(p.x,p.y,PLAYER_RADIUS));
 });
 check('saplings grow without water in every season and become mature at six hours with first fruit after seven',()=>{
  for(const season of[0,7,14,21]){now=FARM_EPOCH+season*FARM_DAY_MS+HOUR;const a=account(),begun=now;plant(a);now=begun+FARM_ORCHARD_RULES.matureMs-1;assert.equal(tree(a).stage,3);assert.equal(tree(a).matureAt,null);now++;assert.equal(tree(a).stage,4);assert.equal(tree(a).matureAt,now);assert.equal(tree(a).fruitCount,0);now+=HOUR;assert.equal(tree(a).fruitCount,season===0?1:0);assert.equal(tree(a).growthMs,FARM_ORCHARD_RULES.matureMs);}
 });
 check('placing and removing nearby equipment settles elapsed young growth and resumes only remaining time',()=>{
  for(const kind of ['device','facility'] as const){reset();const a=account(),begun=now;plant(a);now+=2*HOUR;if(kind==='device'){game.give(a,'farm_sprinkler');assert(call(a,'device-place',{kind:'sprinkler',c:21,r:20},near(21,20),a).changed);}else facility(a,21,20);assert.equal(tree(a).status,'blocked');assert.equal(tree(a).growthMs,2*HOUR);now+=10*HOUR;assert.equal(tree(a).growthMs,2*HOUR);assert(call(a,kind==='device'?'device-pick':'facility-pick',{c:21,r:20},near(21,20),a).changed);assert.equal(tree(a).status,'growing');now+=4*HOUR;assert.equal(tree(a).matureAt,begun+16*HOUR);assert.equal(tree(a).fruitCount,0);}
 });
 check('neighboring crop pauses a sapling until actual harvest and empty tilled soil is allowed afterward',()=>{
  reset();const a=account();plant(a);now+=HOUR;assert(act(a,21,20,'hoe').changed);assert(act(a,21,20,'seed','cabbage').changed);const before=tree(a).growthMs;assert(tree(a).blocked);assert(act(a,21,20,'water').changed);const p=farm.view(a,a).plots.find(p=>p.c===21&&p.r===20)!;now=p.readyAt+1;assert.equal(tree(a).growthMs,before);assert(act(a,21,20,'harvest').changed);const resumed=now;assert.equal(tree(a).blocked,false);now=resumed+FARM_ORCHARD_RULES.matureMs-before;assert.equal(tree(a).matureAt,now);
 });
 check('mature trees keep fruiting with crops or facilities immediately beside them',()=>{
  reset();const a=account();plant(a);now+=6*HOUR;assert.equal(tree(a).stage,4);facility(a,21,20);assert(act(a,20,21,'hoe').changed);assert(act(a,20,21,'seed','cabbage').changed);now+=HOUR;assert.equal(tree(a).blocked,false);assert.equal(tree(a).fruitCount,1);
 });
 check('seasonal partial fruit pauses through other seasons while existing fruit stays harvestable',()=>{
  now=FARM_EPOCH+7*FARM_DAY_MS-6.5*HOUR;const a=account();plant(a);now+=6.5*HOUR;assert.equal(tree(a).fruitCount,0);assert.equal(tree(a).fruitProgressMs,.5*HOUR);assert.equal(tree(a).status,'out_of_season');assert.equal(tree(a).nextFruitAt,null);
  now=FARM_EPOCH+28*FARM_DAY_MS+.5*HOUR-1;assert.equal(tree(a).fruitCount,0);now++;assert.equal(tree(a).fruitCount,1);now=FARM_EPOCH+35*FARM_DAY_MS;assert.equal(tree(a).fruitCount,3);assert(collect(a).changed);assert.equal(tree(a).status,'out_of_season');
 });
 check('greenhouse fruiting runs in winter and indoor equipment can pause only young trees',()=>{
  now=FARM_EPOCH+21*FARM_DAY_MS+HOUR;const a=account();indoor(a);plant(a,98,3,'orange');now+=HOUR;facility(a,99,3);assert.equal(tree(a,98,3).status,'blocked');now+=HOUR;assert.equal(tree(a,98,3).growthMs,HOUR);assert(call(a,'facility-pick',{c:99,r:3},near(99,3),a).changed);now+=6*HOUR;assert.equal(tree(a,98,3).fruitCount,1);assert(collect(a,98,3).changed);assert.equal(game.count(a,'fruit_orange'),1);
 });
 check('many offline years stay capped at three with no accrued backlog after collection',()=>{
  reset();const a=account();indoor(a);plant(a,98,3);now+=2800*FARM_DAY_MS;assert.equal(tree(a,98,3).fruitCount,3);const m=req('tree-harvest',{c:98,r:3}),result=farm.handle(a,m,near(98,3),a,'greenhouse');assert.deepEqual(result.effect,{tool:'harvest',cells:[[98,3]],item:'fruit_apricot_iridium',count:3});assert(!farm.handle(a,m,near(98,3),a,'greenhouse').changed);assert(!collect(a,98,3).changed);assert.equal(game.count(a,'fruit_apricot_iridium'),3);assert.equal(tree(a,98,3).fruitProgressMs,0);now+=HOUR-1;assert.equal(tree(a,98,3).fruitCount,0);now++;assert.equal(tree(a,98,3).fruitCount,1);
 });
 check('quality increases from actual maturity at twenty-eight-day intervals and stops at iridium',()=>{
  assert.equal(farmFruitQuality(28*FARM_DAY_MS-1),'normal');assert.equal(farmFruitQuality(28*FARM_DAY_MS),'silver');assert.equal(farmFruitQuality(56*FARM_DAY_MS),'gold');assert.equal(farmFruitQuality(84*FARM_DAY_MS),'iridium');assert.equal(farmFruitQuality(1000*FARM_DAY_MS),'iridium');
  reset();const a=account(),begun=now;indoor(a);plant(a,98,3);facility(a,99,3);now+=28*FARM_DAY_MS;assert.equal(tree(a,98,3).quality,'normal');assert(call(a,'facility-pick',{c:99,r:3},near(99,3),a).changed);now+=6*HOUR;const mature=now;assert.equal(tree(a,98,3).matureAt,begun+28*FARM_DAY_MS+6*HOUR);now=mature+28*FARM_DAY_MS;assert.equal(tree(a,98,3).quality,'silver');assert(collect(a,98,3).changed);assert.equal(game.count(a,'fruit_apricot_silver'),3);
 });
 check('tree operations enforce ownership, room, reach, valid fields and unmounted state',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');plant(a);now+=9*HOUR;const before=bag(a);for(const op of ['tree-harvest','tree-uproot']){assert(!call(b,op,{c:20,r:20},near(20,20),a).changed);assert(!call(a,op,{c:20,r:20},gate,a).changed);assert(!call(a,op,{c:20,r:20},{...near(20,20),b:FARM_GREENHOUSE_B},a).changed);assert(!call(a,op,{c:NaN,r:20},near(20,20),a).changed);}assert.deepEqual(bag(a),before);
  store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);assert(call(a,'tractor-mount',{}, {x:228,y:212,b:null},a).changed);assert(!collect(a).changed);assert(call(a,'tractor-dismount',{},gate,a).changed);assert(collect(a).changed);
 });
 check('uprooting refuses fruit and returns one ordinary sapling whose replant starts young again',()=>{
  reset();const a=account();plant(a);now+=9*HOUR;assert(!uproot(a).changed);assert(collect(a).changed);const m=req('tree-uproot',{c:20,r:20,id:tree(a).id,expectedRevision:tree(a).revision,confirm:true});assert(farm.handle(a,m,near(20,20),a).changed);assert(!farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,'farm_sapling_apricot'),1);assert(call(a,'tree-plant',{kind:'apricot',c:20,r:20},near(20,20),a).changed);assert.equal(tree(a).growthMs,0);assert.equal(tree(a).quality,'normal');assert.equal(tree(a).matureAt,null);assert.equal(game.count(a,'farm_wood'),0);
 });
 check('tool actions and equipment never overwrite a root and an upgraded hoe skips roots inside its footprint',()=>{
  reset();const a=account();plant(a);game.give(a,'farm_sprinkler');game.give(a,'farm_chest');game.give(a,'farm_fertilizer');for(const tool of ['hoe','water','seed','harvest','axe','pickaxe','scythe'] as const)assert(!act(a,20,20,tool,'cabbage').changed);for(const[op,extra]of [['device-place',{kind:'sprinkler'}],['facility-place',{kind:'chest'}],['fertilize',{kind:'speed'}]] as const)assert(!call(a,op,{c:20,r:20,...extra},near(20,20),a).changed);
  store.db.prepare('update farm_accounts set hoe=3 where acct=?').run(a);call(a,'start',{tool:'hoe',c:20,r:19,dir:0},near(20,19),a);now+=FARM_CHARGE_MS*3+20;const result=call(a,'act',{tool:'hoe',c:20,r:19,dir:0},near(20,19),a);assert.equal(result.effect!.cells.length,8);assert(!result.effect!.cells.some(([c,r])=>c===20&&r===20));assert.equal(farm.view(a,a).trees!.length,1);
 });
 check('seasonal debris avoids every young clearance and mature root',()=>{
  reset();const a=account();plant(a);plant(a,24,20);store.db.prepare('update farm_trees set growth_ms=?,mature_at=? where owner=? and c=24').run(FARM_ORCHARD_RULES.matureMs,now-1,a);const simulation=new FarmSimulation(store.db);for(let season=0;season<12;season++){store.db.prepare('delete from farm_debris where owner=?').run(a);simulation.seedDebris(a,season,240);for(const d of simulation.debris(a)){assert(!(Math.abs(d.c-20)<=1&&Math.abs(d.r-20)<=1));assert(!(d.c===24&&d.r===20));}}
 });
 check('driving implements skip tree roots while continuing work across nearby soil',()=>{
  reset();const a=account();plant(a,48,46);store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);assert(call(a,'tractor-mount',{},gate,a).changed);assert(call(a,'tractor-mode',{tool:'hoe',crop:'cabbage',working:true},gate,a).changed);
  const effects:[number,number][]=[];let v=farm.vehicle(a)!;for(let guard=0;guard<80&&Math.hypot(v.x-227,v.y-204)>.01;guard++){const dx=227-v.x,dy=204-v.y,d=Math.hypot(dx,dy),step=Math.min(.7,d);now+=250;const result=farm.drive(a,{x:v.x+dx/d*step,y:v.y+dy/d*step,b:null},3);effects.push(...result.effect?.cells??[]);v=farm.vehicle(a)!;}assert(Math.hypot(v.x-227,v.y-204)<.01);assert(effects.some(([c,r])=>c===49&&r===46));assert(!effects.some(([c,r])=>c===48&&r===46));assert(!farm.view(a,a).plots.some(p=>p.c===48&&p.r===46));assert.equal(tree(a,48,46).stage,0);
 });
 check('restoration preparation preserves conflicting legacy trees and historical relocation preserves indoor clearances',()=>{
  reset();const a=account();store.db.prepare('update farm_restoration set reserved=0 where owner=?').run(a);plant(a,83,42);const money=coins(a),items=bag(a);assert(!call(a,'greenhouse-prepare',{}, {x:303,y:208.5,b:null},a).changed);assert(!call(a,'greenhouse-build',{},gate,a).changed);assert.deepEqual(bag(a),items);assert.equal(coins(a),money);assert(!farm.personal(a).greenhouseOwned);assert(uproot(a,83,42).changed);assert(call(a,'greenhouse-prepare',{}, {x:303,y:208.5,b:null},a).changed);indoor(a);plant(a,98,0); // Indoor fixture; full staged restoration is covered by its dedicated suite.
  for(let c=84;c<91;c++)store.db.prepare("insert into farm_facilities(owner,id,kind,c,r) values(?,?,'chest',?,42)").run(a,randomUUID(),c);const original=tree(a,98,0);relocateGreenhouse(store.db,a);const facilities=farm.view(a,a,'greenhouse').facilities!;assert.equal(facilities.length,7);assert(facilities.every(f=>!(Math.abs(f.c-98)<=1&&Math.abs(f.r)<=1)));assert.equal(tree(a,98,0).id,original.id);assert.equal(tree(a,98,0).blocked,false);
 });
 check('fruit processing consumes quality variants, produces jam or juice and rejects seed-making',()=>{
  reset();const a=account();for(const[kind,c]of [['preserves_jar',20],['juicer',22],['seed_maker',24]] as const){game.give(a,`farm_${kind}`);assert(call(a,'facility-place',{kind,c,r:20},near(c,20),a).changed);}game.give(a,'fruit_apple_gold',3);
  assert(call(a,'machine-start',{c:20,r:20,crop:'apple'},near(20,20),a).changed);assert(call(a,'machine-start',{c:22,r:20,crop:'apple'},near(22,20),a).changed);assert(!call(a,'machine-start',{c:24,r:20,crop:'apple'},near(24,20),a).changed);assert.equal(game.count(a,'fruit_apple_gold'),1);now+=10*60000+1;assert(call(a,'machine-collect',{c:20,r:20},near(20,20),a).changed);assert(call(a,'machine-collect',{c:22,r:20},near(22,20),a).changed);assert.equal(game.count(a,'farm_jam_apple'),2);assert.equal(game.count(a,'farm_juice_apple'),2);
 });
 check('bounded season integration handles centuries and backward clocks cannot duplicate fruit progress',()=>{
  for(const season of ['spring','summer','autumn','winter'] as const)assert.equal(orchardSeasonElapsed(FARM_EPOCH,FARM_EPOCH+2800*FARM_DAY_MS,season),700*FARM_DAY_MS);assert.equal(orchardSeasonElapsed(FARM_EPOCH+7*FARM_DAY_MS,FARM_EPOCH+28*FARM_DAY_MS,'spring'),0);assert.equal(orchardSeasonElapsed(FARM_EPOCH+1,FARM_EPOCH,'spring'),0);
  reset();const a=account();plant(a);now+=6.5*HOUR;assert.equal(tree(a).fruitProgressMs,.5*HOUR);now-=.25*HOUR;assert.equal(tree(a).fruitProgressMs,.5*HOUR);now+=.25*HOUR;assert.equal(tree(a).fruitProgressMs,.5*HOUR);now+=.5*HOUR;assert.equal(tree(a).fruitCount,1);now-=.5*HOUR;assert(collect(a).changed);now+=HOUR;assert.equal(tree(a).fruitCount,0);assert.equal(tree(a).fruitProgressMs,.5*HOUR);now+=.5*HOUR;assert.equal(tree(a).fruitCount,1);
 });
 check('failed fruit reset rolls back inventory and request receipt for safe retry',()=>{
  reset();const a=account();plant(a);now+=9*HOUR;assert.equal(tree(a).fruitCount,3);const before=bag(a),m=req('tree-harvest',{c:20,r:20});store.db.exec("create trigger reject_tree_reset before update of fruit_count on farm_trees when NEW.fruit_count=0 and OLD.fruit_count>0 begin select raise(abort,'test fruit reset failure'); end");const warn=console.warn;console.warn=()=>{};let result;try{result=farm.handle(a,m,near(20,20),a);}finally{console.warn=warn;}assert(!result.changed);assert.deepEqual(bag(a),before);assert.equal(tree(a).fruitCount,3);assert('rid'in m);assert(!store.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(a,m.rid!));store.db.exec('drop trigger reject_tree_reset');assert(farm.handle(a,m,near(20,20),a).changed);assert.equal(game.count(a,'fruit_apricot'),3);
 });
 check('failed sapling insertion or return rolls back payment and tree deletion',()=>{
  reset();const a=account();game.give(a,'farm_sapling_apricot');const m=req('tree-plant',{kind:'apricot',c:20,r:20}),before=bag(a);store.db.exec("create trigger reject_tree_insert before insert on farm_trees begin select raise(abort,'test tree insert failure'); end");let warn=console.warn;console.warn=()=>{};try{assert(!farm.handle(a,m,near(20,20),a).changed);}finally{console.warn=warn;}assert.deepEqual(bag(a),before);store.db.exec('drop trigger reject_tree_insert');assert(farm.handle(a,m,near(20,20),a).changed);
  const id=tree(a).id,remove=req('tree-uproot',{c:20,r:20,id:tree(a).id,expectedRevision:tree(a).revision,confirm:true});store.db.exec(`create trigger reject_sapling_return before update of bag on accounts when NEW.id=${a} begin select raise(abort,'test sapling return failure'); end`);warn=console.warn;console.warn=()=>{};try{assert(!farm.handle(a,remove,near(20,20),a).changed);}finally{console.warn=warn;}assert.equal(tree(a).id,id);store.db.exec('drop trigger reject_sapling_return');assert(farm.handle(a,remove,near(20,20),a).changed);assert.equal(game.count(a,'farm_sapling_apricot'),1);
 });
 check('a real database reopen preserves identity, actual maturity, blocked growth and pending fruit',()=>{
  reset();const a=account();plant(a);plant(a,24,20);now+=2*HOUR;facility(a,25,20);now+=5*HOUR;const first=tree(a),second=tree(a,24,20);assert.equal(first.fruitCount,1);assert.equal(second.growthMs,2*HOUR);assert(second.blocked);store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);assert.deepEqual(tree(a),first);assert.deepEqual(tree(a,24,20),second);assert(collect(a).changed);
 });
 const out=resolve('output/farming-orchard-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'orchard-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Disposable SQLite database and controlled clock; six-hour growth and twenty-eight-day aging are accelerated test time.','Fixtures grant levels, equipment, greenhouse ownership or selected persisted states only to isolated test accounts.','No existing preview or production database modified; this suite does not validate browser appearance.']},null,2),'utf8');console.log(`${cases.length} orchard DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-orchard-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
