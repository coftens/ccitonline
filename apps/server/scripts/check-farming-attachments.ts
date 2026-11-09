/** Sprinkler attachment contracts against isolated real SQLite stores and an injected clock. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { FARM_AREA,FARM_EPOCH,FARM_DEVICES,FARM_SPRINKLER_ATTACHMENTS,FARM_ENRICHER_CAPACITY,FARM_FERTILIZERS,FARM_GREENHOUSE_B,FARM_XP_LEVELS,
  farmCellCenter,farmCellSpace,farmCalendar,farmDeviceCoverage,type CampusMeta,type FarmMsg,type FarmDeviceKind,type FarmSprinklerAttachment,type FarmFertilizerKind,type FarmTool } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';
const dir=mkdtempSync(join(tmpdir(),'cziu-farm-attachments-')),file=join(dir,'attachments.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600_000,farm=new Farming(store.db,game,()=>now),seq=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},shop:Pos={x:451,y:122,b:null};
const pt=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`attach_${++seq}`,...fields} as FarmMsg);
const call=(acct:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=null)=>farm.handle(acct,req(op,fields),pos,owner,pos.b===FARM_GREENHOUSE_B?'greenhouse':'field');
const act=(acct:number,c:number,r:number,tool:FarmTool,crop='cabbage')=>{now+=300;return call(acct,'act',{c,r,tool,crop,dir:0},pt(c,r),acct);};
const device=(acct:number,c:number,r:number)=>farm.view(acct,acct,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').devices!.find(d=>d.c===c&&d.r===r)!;
const plot=(acct:number,c:number,r:number)=>farm.view(acct,acct,farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field').plots.find(p=>p.c===c&&p.r===r)!;
const coins=(acct:number)=>(store.db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const account=()=>{const n=++seq,result=store.register(`attachments_${n}`,randomUUID(),`附件测试${n}`,'');if(typeof result==='string')throw Error(result);const acct=result.account.id;assert(call(acct,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);return acct;};
const level=(acct:number,n:number)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[n],acct);
const place=(acct:number,kind:FarmDeviceKind,c:number,r:number)=>{game.give(acct,FARM_DEVICES[kind].item);assert(call(acct,'device-place',{kind,c,r},pt(c,r),acct).changed);};
const attach=(acct:number,kind:FarmSprinklerAttachment,c:number,r:number)=>{game.give(acct,FARM_SPRINKLER_ATTACHMENTS[kind].item);assert(call(acct,'device-attach',{kind,c,r},pt(c,r),acct).changed);};
const load=(acct:number,c:number,r:number,kind:FarmFertilizerKind,quantity:number)=>{game.give(acct,FARM_FERTILIZERS[kind].item,quantity);assert(call(acct,'device-load',{c,r,kind,quantity},pt(c,r),acct).changed);};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};
try{
 check('legacy device rows gain empty attachment columns without changing ids, owners or cells',()=>{
   const legacy=new Store(join(dir,'legacy.db'));
   try{legacy.db.exec("create table farm_devices(owner integer not null,id text not null unique,kind text not null,c integer not null,r integer not null,primary key(owner,c,r)); insert into farm_devices(owner,id,kind,c,r) values(42,'legacy-device','sprinkler',12,13)");
     new Farming(legacy.db,new Game(legacy.db,meta,join(dir,'legacy-photos')),()=>now);
     assert.deepEqual({...legacy.db.prepare('select * from farm_devices').get()},{owner:42,id:'legacy-device',kind:'sprinkler',c:12,r:13,attachment:null,fertilizer:null,fertilizer_count:0,scarecrow_variant:null,scared_count:0,hat_item:null});
   }finally{legacy.db.close();}
 });
 check('buying validates level, shop, kind, money and materials and a repeated request pays once',()=>{
   const a=account();game.addCoins(a,2000);for(const id of['farm_copper_bar','farm_iron_bar','farm_gold_bar','farm_iridium_bar'])game.give(a,id,10);
   assert(!call(a,'attachment-buy',{kind:'enricher'},shop).changed);level(a,10);
   assert(!call(a,'attachment-buy',{kind:'__proto__'},shop).changed);assert(!call(a,'attachment-buy',{kind:'enricher'},gate).changed);
   for(const kind of['pressure_nozzle','enricher'] as const){const d=FARM_SPRINKLER_ATTACHMENTS[kind],before=bag(a),money=coins(a),m=req('attachment-buy',{kind});assert(farm.handle(a,m,shop,null).changed);assert(!farm.handle(a,m,shop,null).changed);assert.equal(coins(a),money-d.coins);for(const [id,n]of Object.entries(d.materials))assert.equal(game.count(a,id),(before[id]??0)-n);assert.equal(game.count(a,d.item),1);}
   const b=account();level(b,10);game.addCoins(b,200);const before=coins(b);assert(!call(b,'attachment-buy',{kind:'pressure_nozzle'},shop).changed);assert.equal(coins(b),before);
 });
 check('attachments expand the three sprinkler shapes to 8, 24 and 48 and detach restores each shape',()=>{
   const a=account();for(const [i,kind]of(['sprinkler','sprinkler_plus','sprinkler_iridium'] as const).entries()){const c=15+i*15,r=15;place(a,kind,c,r);const old=device(a,c,r),base=farmDeviceCoverage(old).length;attach(a,'pressure_nozzle',c,r);assert.equal(farmDeviceCoverage(device(a,c,r)).length,[8,24,48][i]);assert(call(a,'device-detach',{c,r},pt(c,r),a).changed);assert.equal(farmDeviceCoverage(device(a,c,r)).length,base);}
 });
 check('installation is owner-only, nearby, in the same space, on a sprinkler, and cannot replace another attachment',()=>{
   const a=account(),b=account();game.relate(a,b,'friend');place(a,'sprinkler',20,20);place(a,'scarecrow',21,20);game.give(a,'farm_enricher',3);game.give(b,'farm_enricher');
   const before=bag(a);assert(!call(b,'device-attach',{kind:'enricher',c:20,r:20},pt(20,20),a).changed);assert(!call(a,'device-attach',{kind:'enricher',c:20,r:20},gate,a).changed);assert(!call(a,'device-attach',{kind:'enricher',c:21,r:20},pt(21,20),a).changed);assert(!call(a,'device-attach',{kind:'__proto__',c:20,r:20},pt(20,20),a).changed);assert.deepEqual(bag(a),before);
   store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);assert(!call(a,'device-attach',{kind:'enricher',c:20,r:20},pt(100,0),a).changed);
   assert(call(a,'device-attach',{kind:'enricher',c:20,r:20},pt(20,20),a).changed);const after=bag(a);assert(!call(a,'device-attach',{kind:'pressure_nozzle',c:20,r:20},pt(20,20),a).changed);assert.deepEqual(bag(a),after);
 });
 check('two different requests competing for the final attachment can install it on only one device',()=>{
   const a=account();place(a,'sprinkler',20,20);place(a,'sprinkler',22,20);game.give(a,'farm_enricher');const first=req('device-attach',{kind:'enricher',c:20,r:20}),second=req('device-attach',{kind:'enricher',c:22,r:20});assert('rid'in first&&'rid'in second);assert.notEqual(first.rid,second.rid);
   const results=[farm.handle(a,first,pt(20,20),a),farm.handle(a,second,pt(22,20),a)];assert.equal(results.filter(result=>result.changed).length,1);assert.equal(game.count(a,'farm_enricher'),0);assert.equal(farm.view(a,a).devices!.filter(d=>d.attachment==='enricher').length,1);assert.equal(device(a,22,20).attachment,null);
 });
 check('different loading and planting requests cannot duplicate the final fertilizer unit',()=>{
   const a=account();for(const c of[20,22]){place(a,'sprinkler',c,20);attach(a,'enricher',c,20);}game.give(a,'farm_quality_fertilizer');const results=[call(a,'device-load',{kind:'quality',quantity:1,c:20,r:20},pt(20,20),a),call(a,'device-load',{kind:'quality',quantity:1,c:22,r:20},pt(22,20),a)];assert.equal(results.filter(result=>result.changed).length,1);assert.equal(game.count(a,'farm_quality_fertilizer'),0);assert.equal((device(a,20,20).fertilizerCount??0)+(device(a,22,20).fertilizerCount??0),1);
   for(const [c,r]of[[20,21],[21,20]])assert(act(a,c,r,'hoe').changed);assert(act(a,20,21,'seed').changed);assert(act(a,21,20,'seed').changed);assert.equal([plot(a,20,21),plot(a,21,20)].filter(p=>p.fertilizer==='quality').length,1);assert.equal((device(a,20,20).fertilizerCount??0)+(device(a,22,20).fertilizerCount??0),0);
 });
 check('mounted owners cannot attach, detach, load, unload or recover devices',()=>{
   const a=account();place(a,'sprinkler',49,49);attach(a,'enricher',49,49);load(a,49,49,'quality',2);store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);assert(call(a,'tractor-mount',{},gate,a).changed);const before=bag(a),stock=device(a,49,49);
   for(const [op,fields]of[['device-attach',{kind:'enricher'}],['device-detach',{}],['device-load',{kind:'quality',quantity:1}],['device-unload',{}],['device-pick',{}]] as const)assert(!call(a,op,{c:49,r:49,...fields},pt(49,49),a).changed);
   assert.deepEqual(bag(a),before);assert.deepEqual(device(a,49,49),stock);assert(call(a,'tractor-dismount',{},gate,a).changed);
 });
 check('fertilizer loading is prepaid, single-kind, capped at 999 and invalid quantities preserve stock',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',998);game.give(a,'farm_quality_fertilizer',5);game.give(a,'farm_retaining_soil',2);const before=bag(a);
   for(const quantity of[0,-1,1.2,1000,NaN,Infinity])assert(!call(a,'device-load',{c:20,r:20,kind:'quality',quantity},pt(20,20),a).changed);
   assert(!call(a,'device-load',{c:20,r:20,kind:'retaining',quantity:1},pt(20,20),a).changed);assert(!call(a,'device-load',{c:20,r:20,kind:'quality',quantity:2},pt(20,20),a).changed);assert(!call(a,'device-load',{c:20,r:20,kind:'__proto__',quantity:1},pt(20,20),a).changed);assert.deepEqual(bag(a),before);
   const m=req('device-load',{c:20,r:20,kind:'quality',quantity:1});assert(farm.handle(a,m,pt(20,20),a).changed);assert(!farm.handle(a,m,pt(20,20),a).changed);assert.equal(device(a,20,20).fertilizerCount,FARM_ENRICHER_CAPACITY);assert.equal(game.count(a,'farm_quality_fertilizer'),4);
 });
 check('unloading returns every remaining unit once and leaves the attachment installed',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'speed',7);const before=game.count(a,'farm_fertilizer'),m=req('device-unload',{c:20,r:20});assert(farm.handle(a,m,pt(20,20),a).changed);assert(!farm.handle(a,m,pt(20,20),a).changed);assert.equal(game.count(a,'farm_fertilizer'),before+7);assert.equal(device(a,20,20).fertilizer,null);assert.equal(device(a,20,20).fertilizerCount,0);assert.equal(device(a,20,20).attachment,'enricher');
 });
 check('visitors see attachments and coverage but never fertilizer kind or count and cannot change any inventory',()=>{
   const a=account(),b=account();game.relate(a,b,'friend');place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'deluxe',4);const shown=farm.view(b,a).devices![0];assert.equal(shown.attachment,'enricher');assert.equal(shown.fertilizer,undefined);assert.equal(shown.fertilizerCount,undefined);
   const before=bag(a),other=bag(b),stock=device(a,20,20);for(const [op,fields]of[['device-detach',{}],['device-unload',{}],['device-load',{kind:'deluxe',quantity:1}],['device-pick',{}]] as const)assert(!call(b,op,{c:20,r:20,...fields},pt(20,20),a).changed);assert.deepEqual(bag(a),before);assert.deepEqual(bag(b),other);assert.deepEqual(device(a,20,20),stock);
 });
 check('successful hand planting consumes one device unit and applies speed before calculating growth',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'speed',2);assert(act(a,20,21,'hoe').changed);const result=act(a,20,21,'seed');assert(result.changed);assert.match(result.toast!,/已施入生长堆肥/);assert.match(result.toast!,/土地已湿润/);assert(!result.toast!.includes('记得浇水'));assert.equal(plot(a,20,21).fertilizer,'speed');assert.equal(plot(a,20,21).growthTargetMs,18*60_000);assert.equal(device(a,20,20).fertilizerCount,1);
 });
 check('planting feedback distinguishes actual quality fertilizer, existing soil fertilizer and dry soil',()=>{
   const a=account();place(a,'sprinkler_plus',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',2);assert(act(a,21,20,'hoe').changed);const enriched=act(a,21,20,'seed');assert.match(enriched.toast!,/已施入品质肥/);assert.match(enriched.toast!,/土地已湿润/);assert(!enriched.toast!.includes('记得浇水'));assert.equal(device(a,20,20).fertilizerCount,1);
   assert(act(a,21,21,'hoe').changed);game.give(a,'farm_retaining_soil');assert(call(a,'fertilize',{c:21,r:21,kind:'retaining'},pt(21,21),a).changed);const existing=act(a,21,21,'seed');assert.match(existing.toast!,/保水土继续生效/);assert(!existing.toast!.includes('已施入'));assert(!existing.toast!.includes('记得浇水'));assert.equal(device(a,20,20).fertilizerCount,1);
   assert(act(a,30,30,'hoe').changed);const dry=act(a,30,30,'seed');assert.match(dry.toast!,/记得浇水/);assert(!dry.toast!.includes('土地已湿润'));assert.equal(device(a,20,20).fertilizerCount,1);
 });
 check('overlapping enrichers choose the first stocked device in row-column order and skip empty devices',()=>{
   const a=account();for(const [c,r]of[[20,20],[20,22],[22,20]]){place(a,'sprinkler_plus',c,r);attach(a,'enricher',c,r);}load(a,20,20,'quality',1);load(a,22,20,'retaining',2);load(a,20,22,'speed',2);
   assert(act(a,21,21,'hoe').changed);assert(act(a,21,21,'seed').changed);assert.equal(plot(a,21,21).fertilizer,'quality');assert.equal(device(a,20,20).fertilizerCount,0);assert.equal(device(a,22,20).fertilizerCount,2);
   assert(act(a,21,20,'hoe').changed);assert(act(a,21,20,'seed').changed);assert.equal(plot(a,21,20).fertilizer,'retaining');assert.equal(device(a,22,20).fertilizerCount,1);assert.equal(device(a,20,22).fertilizerCount,2);
 });
 check('already fertilized soil, missing seeds, invalid seasons and established plants consume no enricher units',()=>{
   const a=account();place(a,'sprinkler_plus',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',10);assert(act(a,21,20,'hoe').changed);game.give(a,'farm_retaining_soil');assert(call(a,'fertilize',{c:21,r:20,kind:'retaining'},pt(21,20),a).changed);assert(act(a,21,20,'seed').changed);assert.equal(device(a,20,20).fertilizerCount,10);assert.equal(plot(a,21,20).fertilizer,'retaining');
   assert(act(a,21,21,'hoe').changed);assert(!act(a,21,21,'seed','tomato').changed);assert(!act(a,22,20,'seed').changed);assert(!act(a,21,20,'seed').changed);const count=game.count(a,'seed_cabbage');assert(game.take(a,'seed_cabbage',count));assert(!act(a,21,21,'seed').changed);assert.equal(device(a,20,20).fertilizerCount,10);
   assert(call(a,'device-unload',{c:20,r:20},pt(20,20),a).changed);load(a,20,20,'deluxe',3);assert.equal(plot(a,21,20).fertilizer,'retaining');assert.equal(plot(a,21,21).fertilizer,null);assert.equal(device(a,20,20).fertilizerCount,3);
 });
 check('an empty enricher never pulls fertilizer from the backpack automatically',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);game.give(a,'farm_quality_fertilizer',20);assert(act(a,20,21,'hoe').changed);assert(act(a,20,21,'seed').changed);assert.equal(plot(a,20,21).fertilizer,null);assert.equal(game.count(a,'farm_quality_fertilizer'),20);
 });
 check('a failed planting transaction rolls back both the seed and prepaid fertilizer and permits one retry',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',3);assert(act(a,20,21,'hoe').changed);const before=bag(a),stock=device(a,20,20),m=req('act',{tool:'seed',crop:'cabbage',c:20,r:21,dir:0});store.db.exec("create trigger attachments_plant_abort before update of crop on farm_plots begin select raise(abort,'test'); end");const warn=console.warn;console.warn=()=>{};now+=300;
   try{assert(!farm.handle(a,m,pt(20,21),a).changed);}finally{console.warn=warn;store.db.exec('drop trigger attachments_plant_abort');}assert.deepEqual(bag(a),before);assert.deepEqual(device(a,20,20),stock);assert.equal(plot(a,20,21).crop,null);now+=300;assert(farm.handle(a,m,pt(20,21),a).changed);assert.equal(game.count(a,'seed_cabbage'),before.seed_cabbage-1);assert.equal(device(a,20,20).fertilizerCount,2);
 });
 check('installing a nozzle wets new cells immediately without backdating their previous dry time',()=>{
   const a=account();place(a,'sprinkler',20,20);assert(act(a,21,21,'hoe').changed);assert(act(a,21,21,'seed').changed);now+=60_000;assert.equal(plot(a,21,21).growthMs,0);now+=500;attach(a,'pressure_nozzle',20,20);assert.equal(plot(a,21,21).growthMs,0);assert((plot(a,21,21).moistUntil??0)>now);now+=10_000;assert.equal(plot(a,21,21).growthMs,10_000);
 });
 check('nozzle watering continues through daily simulation and detach preserves only previously granted moisture',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'pressure_nozzle',20,20);assert(act(a,21,21,'hoe').changed);assert(act(a,21,21,'seed').changed);now=farmCalendar(now).nextDayAt+1000;assert((plot(a,21,21).moistUntil??0)>now);assert(call(a,'device-detach',{c:20,r:20},pt(20,20),a).changed);const until=plot(a,21,21).moistUntil;assert(until);assert.equal(plot(a,21,21).moistUntil,until);
 });
 check('greenhouse wooden borders support attachments and coverage never crosses the field-interior namespace',()=>{
   const a=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);place(a,'sprinkler_iridium',99,-1);attach(a,'pressure_nozzle',99,-1);const coverage=farmDeviceCoverage(device(a,99,-1));assert(coverage.some(([c,r])=>c===100&&r===0));assert(coverage.every(([c,r])=>farmCellSpace(c,r)==='greenhouse'));assert(!coverage.some(([c,r])=>c<100||r<0));
   assert(call(a,'device-detach',{c:99,r:-1},pt(99,-1),a).changed);attach(a,'enricher',99,-1);load(a,99,-1,'deluxe',2);assert(act(a,100,0,'hoe').changed);assert(act(a,100,0,'seed','tomato').changed);assert.equal(plot(a,100,0).fertilizer,'deluxe');assert.equal(device(a,99,-1).fertilizerCount,1);
   place(a,'sprinkler_iridium',93,0);attach(a,'pressure_nozzle',93,0);assert(farmDeviceCoverage(device(a,93,0)).every(([c,r])=>farmCellSpace(c,r)==='field'));
 });
 check('regrowing tomatoes retain soil fertilizer without spending another stored unit',()=>{
   const a=account();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);place(a,'sprinkler',100,0);attach(a,'enricher',100,0);load(a,100,0,'quality',3);assert(act(a,100,1,'hoe').changed);assert(act(a,100,1,'seed','tomato').changed);const stock=device(a,100,0).fertilizerCount;now+=100*60_000;assert(act(a,100,1,'harvest').changed);assert.equal(plot(a,100,1).crop,'tomato');assert.equal(device(a,100,0).fertilizerCount,stock);now+=60*60_000;assert(act(a,100,1,'harvest').changed);assert.equal(device(a,100,0).fertilizerCount,stock);
 });
 check('tractor planting uses the same prepaid enricher path for each accepted seed',()=>{
   const a=account();store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);place(a,'sprinkler_plus',49,45);attach(a,'enricher',49,45);load(a,49,45,'speed',8);for(const [c,r]of[[49,46],[50,46]])assert(act(a,c,r,'hoe').changed);
   assert(call(a,'tractor-mount',{},gate,a).changed);const start=pt(49,47);now+=1000;farm.drive(a,start,3);assert(call(a,'tractor-mode',{tool:'seed',crop:'cabbage',working:true},start,a).changed);now+=500;const moved={...start,y:start.y-1};assert(farm.drive(a,moved,3).changed);for(const [c,r]of[[49,46],[50,46]])assert.equal(plot(a,c,r).fertilizer,'speed');assert.equal(device(a,49,45).fertilizerCount,6);
 });
 check('detaching and recovering a loaded device return attachment and all unused fertilizer exactly once',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',9);const before=bag(a),m=req('device-detach',{c:20,r:20});assert(farm.handle(a,m,pt(20,20),a).changed);assert(!farm.handle(a,m,pt(20,20),a).changed);assert.equal(game.count(a,'farm_enricher'),(before.farm_enricher??0)+1);assert.equal(game.count(a,'farm_quality_fertilizer'),(before.farm_quality_fertilizer??0)+9);assert.equal(device(a,20,20).attachment,null);
   assert(call(a,'device-attach',{kind:'enricher',c:20,r:20},pt(20,20),a).changed);assert(call(a,'device-load',{kind:'quality',quantity:9,c:20,r:20},pt(20,20),a).changed);const pick=req('device-pick',{c:20,r:20}),stock=bag(a);assert(farm.handle(a,pick,pt(20,20),a).changed);assert(!farm.handle(a,pick,pt(20,20),a).changed);assert.equal(game.count(a,'farm_sprinkler'),(stock.farm_sprinkler??0)+1);assert.equal(game.count(a,'farm_enricher'),(stock.farm_enricher??0)+1);assert.equal(game.count(a,'farm_quality_fertilizer'),(stock.farm_quality_fertilizer??0)+9);
 });
 check('attachment and unused stock survive a real database reopen and old greenhouse relocation',()=>{
   const a=account();store.db.prepare('update farm_restoration set reserved=0 where owner=?').run(a); // Explicit pre-restoration, already-owned shelter fixture.
   place(a,'sprinkler',84,42);attach(a,'enricher',84,42);load(a,84,42,'retaining',17);const original=device(a,84,42);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=0 where acct=?').run(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);const moved=farm.view(a,a,'greenhouse').devices!.find(d=>d.id===original.id)!;assert(moved);assert.equal(moved.attachment,'enricher');assert.equal(moved.fertilizer,'retaining');assert.equal(moved.fertilizerCount,17);const after={...moved};store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);assert.deepEqual({...farm.view(a,a,'greenhouse').devices!.find(d=>d.id===original.id)},after);
 });
 check('a failed refund transaction rolls back stock, attachment and request receipt and can retry safely',()=>{
   const a=account();place(a,'sprinkler',20,20);attach(a,'enricher',20,20);load(a,20,20,'quality',3);const before=bag(a),stock=device(a,20,20),m=req('device-pick',{c:20,r:20});store.db.exec("create trigger attachments_abort before update of bag on accounts begin select raise(abort,'test'); end");const warn=console.warn;console.warn=()=>{};try{assert(!farm.handle(a,m,pt(20,20),a).changed);}finally{console.warn=warn;store.db.exec('drop trigger attachments_abort');}assert.deepEqual(bag(a),before);assert.deepEqual(device(a,20,20),stock);assert(farm.handle(a,m,pt(20,20),a).changed);
 });
 const out=resolve('output/farming-attachments-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'attachments-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['The clock is injected to test calendar and offline boundaries.','Test-owned accounts receive setup materials, XP and fixtures; these checks do not establish natural economy pacing.','All stores are disposable and no production data is touched.']},null,2),'utf8');console.log(`${cases.length} farming attachment DB groups passed`);
}finally{store.db.close();rmSync(dir,{recursive:true});}
