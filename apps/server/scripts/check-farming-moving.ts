/** Moving tool use keeps its target and verifies current reach in an isolated SQLite store. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_CHARGE_MS,FARM_TOOL_REACH,farmCellCenter,type FarmMsg,type CampusMeta} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
const dir=mkdtempSync(join(tmpdir(),'cziu-moving-farm-')),store=new Store(join(dir,'test.db'));
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const game=new Game(store.db,meta,join(dir,'photos'));let now=FARM_EPOCH+3600000,seq=0;
const farm=new Farming(store.db,game,()=>now),cases:string[]=[];
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`moving_${++seq}`,...fields} as FarmMsg);
const at=(c:number,r:number,dx=0,dy=0):Pos=>{const p=farmCellCenter(c,r);return {x:p.x+dx,y:p.y+dy,b:null};};
const call=(a:number,m:FarmMsg,p:Pos,owner:number|null=a)=>farm.handle(a,m,p,owner);
const act=(a:number,tool:string,c:number,r:number,p=at(c,r),extra:Record<string,unknown>={})=>{now+=300;return call(a,req('act',{tool,c,r,dir:0,...extra}),p);};
const account=()=>{const n=++seq,r=store.register(`moving_${n}`,randomUUID(),`移耕${n}`,'');if(typeof r==='string')throw Error(r);assert(call(r.account.id,req('claim'),{...FARM_AREA.gate,b:null},null).changed);store.db.prepare('delete from farm_debris where owner=?').run(r.account.id);return r.account.id;};
const start=(a:number,tool:'hoe'|'water',c:number,r:number,p:Pos,dir=0)=>call(a,{t:'farm',op:'start',tool,c,r,dir},p);
const check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 check('a charged upgraded hoe can move four metres and retains its fixed nine-cell footprint',()=>{
  const a=account();store.db.prepare('update farm_accounts set hoe=3 where acct=?').run(a);
  assert.deepEqual(start(a,'hoe',20,20,at(20,20,-2)),{});now+=FARM_CHARGE_MS*3+20;
  const r=call(a,req('act',{tool:'hoe',c:20,r:20,dir:0}),at(20,20,2));assert(r.changed);assert.equal(r.effect!.cells.length,9);assert.equal(farm.view(a,a).plots.filter(p=>p.r>=20&&p.r<=22&&p.c>=19&&p.c<=21).length,9);
 });
 check('moving charged watering uses the server elapsed grade and charges eighteen water for eighteen cells once',()=>{
  const a=account();store.db.prepare('update farm_accounts set hoe=4,water=4,water_left=100 where acct=?').run(a);
  start(a,'hoe',30,20,at(30,20,-2));now+=FARM_CHARGE_MS*4+20;assert(call(a,req('act',{tool:'hoe',c:30,r:20,dir:0}),at(30,20,2)).changed);
  now+=300;start(a,'water',30,20,at(30,20,-2));now+=FARM_CHARGE_MS*4+20;
  const m=req('act',{tool:'water',c:30,r:20,dir:0}),r=call(a,m,at(30,20,2));assert.equal(r.effect!.cells.length,18);assert.equal(farm.personal(a).waterLeft,82);
  now+=300;assert(!call(a,m,at(30,20,2)).changed);assert.equal(farm.personal(a).waterLeft,82);
 });
 check('current five-metre reach is inclusive but walking beyond it cannot till or spend water and seeds',()=>{
  const a=account();start(a,'hoe',10,10,at(10,10));now+=450;assert(call(a,req('act',{tool:'hoe',c:10,r:10,dir:0}),at(10,10,FARM_TOOL_REACH)).changed);
  now+=300;start(a,'hoe',12,10,at(12,10));now+=450;assert(!call(a,req('act',{tool:'hoe',c:12,r:10,dir:0}),at(12,10,FARM_TOOL_REACH+.01)).changed);
  start(a,'water',10,10,at(10,10));now+=450;const water=farm.personal(a).waterLeft;assert(!call(a,req('act',{tool:'water',c:10,r:10,dir:0}),at(10,10,FARM_TOOL_REACH+.01)).changed);assert.equal(farm.personal(a).waterLeft,water);
  const seeds=game.count(a,'seed_cabbage');assert(!act(a,'seed',10,10,at(10,10,FARM_TOOL_REACH+.01),{crop:'cabbage'}).changed);assert.equal(game.count(a,'seed_cabbage'),seeds);
 });
 check('moving does not permit target, direction, tool, owner or charge-time substitutions',()=>{
  for(const kind of ['target','direction','tool','owner','expired','future'] as const){
   const a=account(),b=account();game.relate(a,b,'friend');store.db.prepare('update farm_accounts set hoe=4,water=4 where acct=?').run(a);
   const tool=kind==='owner'?'water':'hoe';start(a,tool,40,20,at(40,20,-2));const begun=now;now+=kind==='expired'?10001:1000;if(kind==='future')now=begun-1;
   const m=req('act',{tool:kind==='tool'?'water':tool,c:kind==='target'?41:40,r:20,dir:kind==='direction'?2:0});
   const result=call(a,m,at(40,20,2),kind==='owner'?b:a);assert(!result.changed,kind);assert.match(result.toast??'',/蓄力/,kind);now=Math.max(now,begun)+1000;
  }
 });
 check('unstarted or cancelled charges never inherit a higher grade from movement or a client grade field',()=>{
  const a=account();store.db.prepare('update farm_accounts set hoe=4 where acct=?').run(a);
  start(a,'hoe',60,20,at(60,20,-2));now+=1800;call(a,{t:'farm',op:'cancel'},at(60,20,2));
  const result=call(a,req('act',{tool:'hoe',c:60,r:20,dir:0,grade:4}),at(60,20,2));assert.equal(result.effect!.cells.length,1);
 });
 check('ordinary planting and harvesting work from changing reachable positions with exact inventory effects',()=>{
  const a=account();assert(act(a,'hoe',22,22,at(22,22,-2)).changed);const before=game.count(a,'seed_cabbage');assert(act(a,'seed',22,22,at(22,22,2),{crop:'cabbage'}).changed);assert.equal(game.count(a,'seed_cabbage'),before-1);
  assert(act(a,'water',22,22,at(22,22,0,2)).changed);const p=farm.view(a,a).plots.find(p=>p.c===22&&p.r===22)!;now=p.readyAt+1;
  const cropBefore=game.count(a,'crop_cabbage');assert(act(a,'harvest',22,22,at(22,22,-2)).changed);assert.equal(game.count(a,'crop_cabbage'),cropBefore+6);
 });
 check('device placement uses the current reachable target and still rejects foreign ownership and remote placement',()=>{
  const a=account(),b=account();game.relate(a,b,'friend');game.give(a,'farm_sprinkler',2);
  assert(call(a,req('device-place',{kind:'sprinkler',c:25,r:25}),at(25,25,2)).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
  assert(!call(a,req('device-place',{kind:'sprinkler',c:26,r:25}),at(26,25,5.01)).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
  assert(!call(a,req('device-place',{kind:'sprinkler',c:27,r:25}),at(27,25,2),b).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
 });
 const out=resolve('output/farming-moving-interaction-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'moving-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Isolated SQLite database and controlled clock; not a client input or animation test.','Only test accounts received upgraded tools or fixture materials.']},null,2),'utf8');console.log(`${cases.length} moving farm DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-moving-farm-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
