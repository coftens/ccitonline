/** Separate greenhouse room, migration and permission checks in a disposable SQLite database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FARM_AREA,FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_GREENHOUSE_B,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,
  farmCellCenter,farmCellValid,farmDeviceCellValid,farmCellSpace,farmCalendar,farmGreenhouseCell,
  type FarmMsg,type FarmSpace,type FarmTool,type CampusMeta } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';
const dir=mkdtempSync(join(tmpdir(),'cziu-greenhouse-')),file=join(dir,'room.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),seq=0,groups=0;
const gate:Pos={...FARM_AREA.gate,b:null},spaceOf=(c:number,r:number):FarmSpace=>farmCellSpace(c,r)==='greenhouse'?'greenhouse':'field';
const pos=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:spaceOf(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const near=(c:number,r:number):Pos=>({...pos(c,r),y:pos(c,r).y+1.2});
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`room_${++seq}`,...fields} as FarmMsg);
const call=(a:number,op:string,fields:Record<string,unknown>={},p=gate,owner:number|null=null,space:FarmSpace=p.b===FARM_GREENHOUSE_B?'greenhouse':'field')=>farm.handle(a,req(op,fields),p,owner,space);
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string,owner=a)=>{now+=300;return call(a,'act',{c,r,tool,crop,dir:0},pos(c,r),owner);};
const get=(a:number,c:number,r:number)=>farm.view(a,a,spaceOf(c,r)).plots.find(p=>p.c===c&&p.r===r)!;
// These interior/migration fixtures represent farms predating the on-site restoration reservation.
const register=()=>{const i=++seq,r=store.register(`room_${i}`,randomUUID(),`温室${i}`,'');if(typeof r==='string')throw Error(r);assert(call(r.account.id,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(r.account.id);store.db.prepare('update farm_restoration set reserved=0 where owner=?').run(r.account.id);return r.account.id;};
const fund=(a:number)=>{store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[4],a);game.addCoins(a,200);game.give(a,'farm_wood',40);game.give(a,'farm_stone',30);};
const legacyOwned=(a:number)=>{store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=0 where acct=?').run(a);farm=new Farming(store.db,game,()=>now);};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
try{
 check('the room contains exactly 120 tillable cells, one equipment rim and two outer walking tiles',()=>{
   let soil=0;for(let r=-3;r<=12;r++)for(let c=97;c<=114;c++){if(farmCellValid(c,r))soil++;assert.equal(farmCellSpace(c,r),'greenhouse');}
   assert.equal(soil,120);assert(farmDeviceCellValid(99,-1));assert(farmDeviceCellValid(112,10));assert(!farmCellValid(99,-1));assert(!farmDeviceCellValid(98,0));assert(!farmCellValid(112,0));
   assert.equal(FARM_GREENHOUSE_AREA.cols,12);assert.equal(FARM_GREENHOUSE_AREA.rows,10);
 });
 const a=register(),friend=register(),stranger=register();game.relate(a,friend,'friend');
 check('historical already-owned shelter migration relocates occupied plots, full chests and active jobs without loss',()=>{
   assert(act(a,84,42,'hoe').changed);assert(act(a,84,42,'seed','cabbage').changed);assert(act(a,84,42,'water').changed);game.give(a,'farm_chest');game.give(a,'farm_seed_maker');
   assert(call(a,'facility-place',{kind:'chest',c:85,r:42},near(85,42),a).changed);game.give(a,'farm_stone',7);assert(call(a,'chest-deposit',{c:85,r:42,item:'farm_stone',quantity:7},near(85,42),a).changed);
   assert(call(a,'facility-place',{kind:'seed_maker',c:86,r:42},near(86,42),a).changed);game.give(a,'crop_cabbage');assert(call(a,'machine-start',{c:86,r:42,crop:'cabbage'},near(86,42),a).changed);
   const cycle=get(a,84,42).cycle,oldJob=farm.view(a,a).facilities!.find(f=>f.kind==='seed_maker')!.job;legacyOwned(a);
   assert.equal(get(a,100,0).cycle,cycle);assert(!farm.view(a,a).plots.some(p=>p.c>=84&&p.c<=90&&p.r>=42&&p.r<=47));
   const facilities=farm.view(a,a,'greenhouse').facilities!;assert.equal(facilities.find(f=>f.kind==='chest')!.slots![0]!.count,7);assert.deepEqual(facilities.find(f=>f.kind==='seed_maker')!.job,oldJob);
   assert.equal(farm.view(a,a).facilities!.length,0);assert(facilities.every(f=>!farmGreenhouseCell(f.c,f.r)));
 });
 check('field and room views isolate all placed assets while the visitor retains limited visibility',()=>{
   assert.equal(farm.message(a,a,undefined,'greenhouse').space,'greenhouse');assert.equal(farm.view(a,a,'greenhouse').area!.cols,12);
   assert(farm.view(a,a).plots.every(p=>p.c<94));assert(farm.view(a,a,'greenhouse').plots.every(p=>p.c>=100));
   const chest=farm.view(friend,a,'greenhouse').facilities!.find(f=>f.kind==='chest')!;assert.equal(chest.slots,undefined);
   assert.equal(farm.message(stranger,a,undefined,'greenhouse').farm,null);assert.throws(()=>farm.view(friend,friend,'greenhouse'));
   const m=farm.message(a,a,{tool:'hoe',cells:[[5,5],[100,0]]},'greenhouse');assert.deepEqual(m.effect!.cells,[[100,0]]);
 });
 check('cross-space requests and wrong room markers cannot act or bypass ownership checks',()=>{
   assert(!call(a,'act',{c:101,r:0,tool:'hoe',dir:0},{...pos(101,0),b:null},a,'field').changed);
   assert(!call(a,'act',{c:101,r:0,tool:'hoe',dir:0},{...pos(101,0),b:null},a,'greenhouse').changed);
   assert(!call(a,'act',{c:90,r:0,tool:'hoe',dir:0},pos(101,0),a,'greenhouse').changed);
   assert(!act(friend,101,0,'hoe',undefined,a).changed);assert(!act(stranger,101,0,'harvest',undefined,a).changed);
   assert(!act(a,84,42,'hoe').changed);assert(!act(a,90,47,'hoe').changed);
 });
 check('door entry checks construction, friendship, distance and space; restored blocked positions use safe arrivals',()=>{
   assert.equal(farm.greenhouseDoor(a,a,{...FARM_GREENHOUSE.door,b:null},true),null);
   assert(farm.greenhouseDoor(a,a,gate,true));assert(farm.greenhouseDoor(stranger,a,{...FARM_GREENHOUSE.door,b:null},true));
   assert.equal(farm.greenhouseDoor(friend,a,{...FARM_GREENHOUSE.door,b:null},true),null);
   assert.equal(farm.greenhouseDoor(a,a,{...FARM_GREENHOUSE_AREA.exit,b:FARM_GREENHOUSE_B},false),null);
   assert(farm.greenhouseDoor(a,a,{...FARM_GREENHOUSE_AREA.exit,b:null},false));
   assert.deepEqual(farm.arrival(a,FARM_GREENHOUSE.door,'greenhouse'),FARM_GREENHOUSE_AREA.arrival);
   assert(farm.blocker(a).circleBlocked(303,200,.3));assert(!farm.blocker(a).circleBlocked(303,207,.3));
   const f=farm.view(a,a,'greenhouse').facilities![0],p=farmCellCenter(f.c,f.r);assert.deepEqual(farm.arrival(a,p,'greenhouse'),FARM_GREENHOUSE_AREA.arrival);
 });
 check('year-round planting remains dry during rain and snow and grows only with water',()=>{
   assert(act(a,101,0,'hoe').changed);assert(act(a,101,0,'seed','tomato').changed);assert.equal(get(a,101,0).moistUntil,0);
   now=FARM_EPOCH+FARM_DAY_MS+3600000;assert.equal(farmCalendar(now).weather,'rain');assert.equal(get(a,101,0).growthMs,0);assert.equal(get(a,101,0).moistUntil,0);
   assert(act(a,101,0,'water').changed);now+=90*60000;assert(get(a,101,0).growthMs!>=get(a,101,0).growthTargetMs!);
 });
 check('north trough refills owned can; room entry and mounted actions never allow tractors',()=>{
   store.db.prepare('update farm_accounts set water_left=0,tractor_owned=1 where acct=?').run(a);
   assert(!call(a,'refill',{},pos(105,5),a).changed);assert(call(a,'refill',{}, {x:340,y:106,b:FARM_GREENHOUSE_B},a).changed);assert.equal(farm.personal(a).waterLeft,40);
   assert(!call(a,'tractor-mount',{}, {x:340,y:106,b:FARM_GREENHOUSE_B},a).changed);
   assert(call(a,'tractor-mount',{},gate,a).changed);assert(farm.greenhouseDoor(a,a,{...FARM_GREENHOUSE.door,b:null},true));farm.stopVehicle(a);
 });
 check('sprinklers and storage use the wooden rim; crop actions reject the rim and outside walking ring',()=>{
   game.give(a,'farm_sprinkler');assert(call(a,'device-place',{kind:'sprinkler',c:112,r:5},near(112,5),a).changed);
   assert(act(a,111,5,'hoe').changed);assert(act(a,111,5,'seed','tomato').changed);assert(get(a,111,5).moistUntil!>now);
   assert(!act(a,112,6,'hoe').changed);assert(!act(a,98,0,'hoe').changed);game.give(a,'farm_chest');
   assert(!call(a,'facility-place',{kind:'chest',c:98,r:5},near(98,5),a).changed);assert(call(a,'facility-place',{kind:'chest',c:112,r:6},near(112,6),a).changed);
 });
 check('room fertilizer and regrowing plants survive seasons and arbitrarily long offline time',()=>{
   game.give(a,'farm_fertilizer');assert(act(a,102,0,'hoe').changed);assert(call(a,'fertilize',{kind:'speed',c:102,r:0},pos(102,0),a).changed);assert(act(a,102,0,'seed','tomato').changed);assert(act(a,102,0,'water').changed);
   now=farmCalendar(now).nextSeasonAt+10;assert.equal(get(a,102,0).fertilizer,'speed');assert.equal(get(a,102,0).witheredAt,0);assert(act(a,102,0,'harvest').changed);assert.equal(get(a,102,0).growthTargetMs,54*60000);
   now+=36500*FARM_DAY_MS;const p=get(a,102,0);assert.equal(p.fertilizer,'speed');assert.equal(p.witheredAt,0);assert.equal(p.harvestCount,1);
 });
 check('old shelter migration is one-shot, preserves theft receipts, and avoids occupied destination coordinates',()=>{
   const c=register();store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=0 where acct=?').run(c);
   const insert=store.db.prepare('insert into farm_plots(owner,c,r,crop,cycle,growth_target_ms) values(?,?,?,?,?,?)');insert.run(c,84,42,'cabbage','legacy',1200000);insert.run(c,100,0,'tomato','existing',5400000);
   store.db.prepare('insert into farm_steals(acct,owner,c,r,cycle,at) values(?,?,84,42,?,?)').run(friend,c,'legacy',now);
   farm=new Farming(store.db,game,()=>now);const plots=farm.view(c,c,'greenhouse').plots;assert(plots.some(p=>p.c===100&&p.r===0&&p.cycle==='existing'));const moved=plots.find(p=>p.cycle==='legacy')!;assert.notEqual(moved.c,100);
   const receipt=store.db.prepare('select c,r from farm_steals where owner=? and cycle=?').get(c,'legacy') as {c:number;r:number};assert.equal(receipt.c,moved.c);assert.equal(receipt.r,moved.r);
   const before=farm.view(c,c,'greenhouse');farm=new Farming(store.db,game,()=>now);assert.deepEqual(farm.view(c,c,'greenhouse'),before);
 });
 check('the retired purchase endpoint cannot move an occupied legacy site or charge materials even with a full indoor fixture',()=>{
   const c=register();fund(c);const insert=store.db.prepare('insert into farm_plots(owner,c,r,crop,cycle,growth_target_ms) values(?,?,?,?,?,?)');
   for(let r=0;r<10;r++)for(let col=100;col<112;col++)insert.run(c,col,r,'tomato',`full:${col},${r}`,5400000);insert.run(c,84,42,'cabbage','outside',1200000);
   const before=store.db.prepare('select coins,bag from accounts where id=?').get(c),warn=console.warn;console.warn=()=>{};try{assert(!call(c,'greenhouse-build',{},gate,c).changed);}finally{console.warn=warn;}
   assert.deepEqual(store.db.prepare('select coins,bag from accounts where id=?').get(c),before);assert.equal(farm.personal(c).greenhouseOwned,false);assert.equal((store.db.prepare('select count(*) n from farm_plots where owner=?').get(c) as {n:number}).n,122);
 });
 check('new row/space state persists through a real database reopen',()=>{
   const before=farm.view(a,a,'greenhouse');store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);assert.deepEqual(farm.view(a,a,'greenhouse'),before);
 });
 console.log(`${groups} greenhouse interior DB groups passed`);
}finally{store.db.close();rmSync(dir,{recursive:true});}
