/** Real SQLite forestry contracts with isolated accounts and a controlled clock. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve,sep,basename } from 'node:path';
import { FORESTRY_RULES,FARM_AREA,FARM_EPOCH,FARM_CRAFTING,campusTree,campusTreeId,type CampusMeta,type CampusPlant,type ForestryMsg,type FarmMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { Game,type Pos } from '../src/game';
import { Farming } from '../src/farming';
import { Forestry } from '../src/forestry';

const dir=mkdtempSync(join(tmpdir(),'cziu-forestry-')),file=join(dir,'trees.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const plants:CampusPlant[]=[{t:'wutong',x:600,y:600},{t:'camphor',x:602,y:600},{t:'grass_clump',x:600,y:602},{t:'ginkgo',x:200,y:150},{t:'maple',x:355,y:125}];
const originalPlants=JSON.stringify(plants),aTree=campusTree(plants[0])!,bTree=campusTree(plants[1])!,at:Pos={x:601,y:600,b:null};
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),forest=new Forestry(store.db,game,plants,()=>now),seq=0;
const cases:string[]=[],req=(op:'inspect'|'chop'='chop',tree=aTree.id,fields:Record<string,unknown>={}):ForestryMsg=>({t:'forestry',op,tree,rid:`tree_${++seq}`,...fields} as ForestryMsg);
const call=(a:number|null,m=req(),p=at,allowed=true)=>forest.handle(a,m,p,allowed);
const inspect=(a:number,tree=aTree.id)=>call(a,req('inspect',tree));
const hit=(a:number,tree=aTree.id)=>{now+=FORESTRY_RULES.hitIntervalMs;return call(a,req('chop',tree));};
const account=(claimed=true,grade=0)=>{const n=++seq,r=store.register(`forest_${n}`,randomUUID(),`采集${n}`,'');if(typeof r==='string')throw Error(r);if(claimed){assert(farm.handle(r.account.id,{t:'farm',op:'claim',rid:`claim_${n}`}, {...FARM_AREA.gate,b:null},null).changed);store.db.prepare('update farm_accounts set axe=? where acct=?').run(grade,r.account.id);}return r.account.id;};
const count=(a:number,id:string)=>game.count(a,id);
const check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log(`PASS ${name}`);};
const rows=(table:'forestry_trees'|'forestry_accounts'|'forestry_requests',a:number)=>Number((store.db.prepare(`select count(*) n from ${table} where acct=?`).get(a) as {n:number}).n);
try{
 check('only the fixed eligible campus catalogue is harvestable; shrubs, farm trees and shop trees are rejected',()=>{
   const a=account();assert(inspect(a).accepted);
   for(const p of plants.slice(2))assert(!call(a,req('chop',campusTreeId(p)),{x:p.x,y:p.y,b:null}).accepted);
   for(const id of ['__proto__','constructor','maple:1:1','wutong:60000:60001','x'.repeat(121)])assert(!call(a,req('chop',id)).accepted);
   assert.equal(rows('forestry_trees',a),0);
 });
 check('request shape and IDs are bounded and invalid operations never write progress',()=>{
   const a=account();for(const fields of[{rid:''},{rid:'x'.repeat(97)},{rid:'<script>'},{rid:4},{op:'collect'},{tree:null},{t:'other'}])assert(!call(a,req('chop',aTree.id,fields)).accepted);
   assert(!forest.handle(a,null as unknown as ForestryMsg,at,true).accepted);assert.equal(rows('forestry_requests',a),0);
 });
 check('authentication, bans and permanent farm-tool ownership are checked without trusting bag strings',()=>{
   for(const a of[null,0,-1,1.5,999999])assert(!call(a).accepted);
   const a=account(false);game.give(a,'farm_tool_axe');assert(!call(a).accepted);assert(inspect(a).accepted);
   const b=account();store.db.prepare('update accounts set banned_until=? where id=?').run(now+10000,b);assert(!call(b).accepted);assert(!inspect(b).accepted);
   store.db.prepare('update accounts set banned_until=0 where id=?').run(b);store.db.prepare('update farm_accounts set claimed=0 where acct=?').run(b);assert(!call(b).accepted);
   store.db.prepare('update farm_accounts set claimed=1,axe=99 where acct=?').run(b);assert(!call(b).accepted);
 });
 check('tree reach includes the boundary and rejects interiors, mounted/instance gates and non-finite positions',()=>{
   const a=account();assert(call(a,req('inspect'),{x:aTree.x+FORESTRY_RULES.reach,y:aTree.y,b:null}).accepted);
   assert(!call(a,req(),{x:aTree.x+FORESTRY_RULES.reach+.01,y:aTree.y,b:null}).accepted);
   for(const p of[{...at,b:'farm_greenhouse'},{...at,b:'canteen1'},{...at,x:NaN},{...at,y:Infinity}])assert(!call(a,req(),p).accepted);
   assert(!call(a,req(),at,false).accepted);assert.equal(rows('forestry_trees',a),0);
 });
 check('five axe grades complete in 4, 3, 2, 2 and 1 accepted hits with exact wood and sap yield',()=>{
   for(let grade=0;grade<=4;grade++){
     const a=account(true,grade),xp=(store.db.prepare('select xp from farm_accounts where acct=?').get(a) as {xp:number}).xp;
     const expected=[4,3,2,2,1][grade];
     for(let i=0;i<expected;i++){const r=hit(a);assert(r.accepted);assert.equal(r.effect!.grade,grade);assert.equal(r.effect!.x,aTree.x);assert.equal(r.effect!.y,aTree.y);assert.equal(r.effect!.drops.length,i===expected-1?2:0);if(i<expected-1){assert.equal(count(a,'farm_wood'),0);assert.equal(count(a,'farm_sap'),0);}}
     assert.equal(count(a,'farm_wood'),3);assert.equal(count(a,'farm_sap'),1);assert.equal(inspect(a).tree!.progress,0);assert.equal(inspect(a).tree!.readyAt,now+FORESTRY_RULES.regrowMs);
     assert.equal((store.db.prepare('select xp from farm_accounts where acct=?').get(a) as {xp:number}).xp,xp);
   }
   assert.equal(JSON.stringify(plants),originalPlants);
 });
 check('inspect is read-only and never contains visual effects or material drops',()=>{
   const a=account();for(let i=0;i<10;i++){const r=inspect(a);assert(r.accepted);assert.equal(r.effect,undefined);assert.equal(r.tree!.progress,0);}
   for(const table of ['forestry_trees','forestry_accounts','forestry_requests'] as const)assert.equal(rows(table,a),0);
 });
 check('the 650ms account-wide strike interval applies across trees and separate handler instances',()=>{
   const a=account();assert(call(a).accepted);now+=649;assert(!call(a,req('chop',bTree.id)).accepted);
   const second=new Forestry(store.db,game,plants,()=>now);assert(!second.handle(a,req('chop',bTree.id),at,true).accepted);now++;
   assert(second.handle(a,req('chop',bTree.id),at,true).accepted);assert.equal(inspect(a,bTree.id).tree!.progress,3);
 });
 check('a replayed successful request cannot advance another tree or replay an effect',()=>{
   const a=account(),m=req();assert(call(a,m).accepted);now+=650;
   const repeat=call(a,m);assert(!repeat.accepted);assert.equal(repeat.effect,undefined);assert.equal(repeat.tree!.progress,3);
   assert(!call(a,{...m,tree:bTree.id}).accepted);assert.equal(inspect(a,bTree.id).tree!.progress,0);
 });
 check('separate players have private progress and cooldowns on the same preserved tree',()=>{
   const a=account(true,4),b=account();assert(call(a).accepted);assert(call(b).accepted);
   assert.equal(inspect(a).tree!.readyAt,now+FORESTRY_RULES.regrowMs);assert.equal(inspect(b).tree!.readyAt,0);assert.equal(inspect(b).tree!.progress,3);
   assert.equal(count(a,'farm_wood'),3);assert.equal(count(b,'farm_wood'),0);
 });
 check('two new request IDs competing for a completion grant materials exactly once',()=>{
   const a=account(true,2);assert(hit(a).accepted);now+=650;
   const first=call(a),second=call(a);assert(first.accepted);assert(!second.accepted);assert.equal(count(a,'farm_wood'),3);assert.equal(count(a,'farm_sap'),1);
   now+=650;assert(!call(a).accepted);assert.equal(count(a,'farm_wood'),3);
 });
 check('cooldown expiration requires a new accepted action and never accumulates unattended harvests',()=>{
   const a=account(true,4),m=req();assert(call(a,m).accepted);const deadline=inspect(a).tree!.readyAt;
   now=deadline-1;assert(!call(a).accepted);now=deadline;assert.equal(inspect(a).tree!.readyAt,0);assert.equal(count(a,'farm_wood'),3);
   const replay=call(a,m);assert(!replay.accepted);assert.equal(replay.effect,undefined);assert.equal(count(a,'farm_wood'),3);
   now+=FORESTRY_RULES.regrowMs*10;assert.equal(inspect(a).tree!.readyAt,0);assert.equal(count(a,'farm_wood'),3);assert(call(a).accepted);assert.equal(count(a,'farm_wood'),6);
 });
 check('failed material delivery rolls progress, receipt, last-hit time and both rewards back atomically',()=>{
   const a=account(true,4),m=req(),give=game.give.bind(game);
   game.give=(acct,item,n)=>{if(item==='farm_sap')throw Error('injected delivery failure');give(acct,item,n);};
   try{const r=call(a,m);assert(!r.accepted);assert.equal(r.effect,undefined);assert.equal(r.tree!.progress,0);assert.equal(r.tree!.readyAt,0);}finally{game.give=give;}
   assert.equal(count(a,'farm_wood'),0);assert.equal(count(a,'farm_sap'),0);for(const table of ['forestry_trees','forestry_accounts','forestry_requests'] as const)assert.equal(rows(table,a),0);
   assert(call(a,m).accepted);assert.equal(count(a,'farm_wood'),3);assert.equal(count(a,'farm_sap'),1);
 });
 check('progress, per-account pacing, finished cooldown and replay receipts survive a real database reopen',()=>{
   const a=account(),b=account(true,4),first=req(),last=req();assert(call(a,first).accepted);assert(call(b,last).accepted);const deadline=inspect(b).tree!.readyAt;
   store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);forest=new Forestry(store.db,game,plants,()=>now);
   assert.equal(inspect(a).tree!.progress,3);assert.equal(inspect(b).tree!.readyAt,deadline);assert(!call(a).accepted);now+=650;assert(!call(a,first).accepted);assert(!call(b,last).accepted);assert.equal(count(b,'farm_wood'),3);
   assert(call(a).accepted);assert.equal(inspect(a).tree!.progress,6);
 });
 check('sap is consumed by the actual unlocked workshop recipe and a replay cannot craft twice',()=>{
   const a=account(true,4);for(let i=0;i<2;i++){assert(hit(a,i?aTree.id:bTree.id).accepted);}assert.equal(count(a,'farm_sap'),2);
   game.give(a,'farm_fiber',2);store.db.prepare('update farm_accounts set xp=100 where acct=?').run(a);
   const recipe=FARM_CRAFTING.find(r=>r.id==='sap_compost')!;assert(recipe);assert.deepEqual(recipe.input,{farm_sap:2,farm_fiber:2});
   const m:FarmMsg={t:'farm',op:'craft',recipe:'sap_compost',rid:`craft_${++seq}`},shop:Pos={x:451,y:122,b:null};
   assert(farm.handle(a,m,shop,null).changed);assert.equal(count(a,'farm_sap'),0);assert.equal(count(a,'farm_fiber'),0);assert.equal(count(a,'farm_fertilizer'),3);
   assert(!farm.handle(a,m,shop,null).changed);assert.equal(count(a,'farm_fertilizer'),3);
 });
 check('the shipped tree catalogue contains eligible fixed nodes and does not mutate map geometry',()=>{
   const file=new URL('../../client/public/campus/plants.json',import.meta.url),raw=readFileSync(file,'utf8'),source=JSON.parse(raw).plants as CampusPlant[];
   const catalogue=source.map(campusTree).filter(Boolean);assert(catalogue.length>100);new Forestry(store.db,game,source,()=>now);assert.equal(readFileSync(file,'utf8'),raw);
 });
 const out=resolve('output/campus-forestry-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'forestry-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Uses isolated accounts and a controlled clock. Does not prove real-player resource economics or client animation quality.']},null,2),'utf8');
 console.log(`${cases.length} forestry DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-forestry-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
