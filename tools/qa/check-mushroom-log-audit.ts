import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_XP_LEVELS,FARM_WOOD_TREES,FARM_FORAGE_BASES,FARM_PLANT_BY_ID,ITEM_BY_ID,farmCellCenter,farmCropBase,farmCropQuality,farmCropForSeedItem,farmSeedInputPlan,farmMachineInputPlan,type CampusMeta,type FarmMsg,type FarmWoodKind} from '../../packages/shared/src/index';
import {Store} from '../../apps/server/src/store';
import {Game,type Pos} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';
import type {FarmingProduction} from '../../apps/server/src/farmingProduction';

const dir=mkdtempSync(join(tmpdir(),'cziu-mushroom-audit-')),store=new Store(join(dir,'test.db')),meta=JSON.parse(readFileSync(new URL('../../apps/client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta,game=new Game(store.db,meta,join(dir,'photos'));
let now=FARM_EPOCH+3600000,seq=0;const farm=new Farming(store.db,game,()=>now),cases:{name:string;passed:boolean}[]=[];
const near=(c:number,r:number):Pos=>{const p=farmCellCenter(c,r);return{x:p.x,y:p.y+1.3,b:null};};
const call=(a:number,op:string,extra:Record<string,unknown>={},pos:Pos={...FARM_AREA.gate,b:null},owner:number|null=a)=>farm.handle(a,{t:'farm',op,rid:'m1audit_'+(++seq),...extra} as FarmMsg,pos,owner,'field',{occupants:[pos],controller:'audit:'+a});
const account=()=>{now=FARM_EPOCH+3600000;const result=store.register('m1audit_'+(++seq),randomUUID(),'审计'+seq,'');assert(typeof result!=='string');const a=result.account.id;assert(call(a,'claim',{},undefined,null).changed);store.db.prepare('delete from farm_debris where owner=?').run(a);store.db.prepare('delete from farm_plots where owner=?').run(a);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a);return a;};
const plant=(a:number,kind:FarmWoodKind,c:number,r:number)=>{game.give(a,FARM_WOOD_TREES[kind].seed);const result=call(a,'wood-plant',{kind,c,r},near(c,r));assert(result.changed,result.toast);return farm.view(a,a).woodTrees!.find(t=>t.c===c&&t.r===r)!;};
const log=(a:number)=>{game.give(a,'farm_mushroom_log');const result=call(a,'facility-place',{kind:'mushroom_log',c:20,r:20},near(20,20));assert(result.changed,result.toast);return farm.view(a,a).facilities!.find(f=>f.kind==='mushroom_log')!;};
const state=(a:number)=>farm.view(a,a).facilities!.find(f=>f.kind==='mushroom_log')!.mushroomLog!;
const saved=(a:number)=>store.db.prepare('select ready_at,product_json,neighbors_json from farm_mushroom_logs where owner=?').get(a) as {ready_at:number;product_json:string|null;neighbors_json:string|null};
const readProjected=(a:number)=>(farm as unknown as {production:FarmingProduction}).production.list(a,true,now).find(f=>f.kind==='mushroom_log')!.mushroomLog!;
const check=(name:string,run:()=>void)=>{run();cases.push({name,passed:true});console.log('PASS '+name);};
try{
 check('green rain moss boost is evaluated at ready time rather than the later read',()=>{
  const a=account(),start=now;plant(a,'oak',23,20);plant(a,'green_rain',23,23);now=start+195*60000;log(a);const due=state(a).readyAt!;assert.equal(due,start+435*60000);now=start+480*60000;farm.advance(a,now,true);
  const frozen=state(a);assert.equal(frozen.neighbors.treeCount,2);assert.equal(frozen.neighbors.mossCount,1);assert.deepEqual(frozen.neighbors.matureKinds,{oak:1,green_rain:1});assert.equal(frozen.neighbors.qualityChance,3/40);assert.equal(farm.view(a,a).woodTrees!.filter(t=>t.moss?.ready).length,2);
 });
 check('actual whole-tree transplant crossing completion freezes old location and old moss first',()=>{
  const a=account();const oak=plant(a,'oak',23,20);now+=8*3600000;farm.advance(a,now,true);log(a);const due=state(a).readyAt!;now=due-1000;const current=farm.view(a,a).woodTrees!.find(t=>t.id===oak.id)!;assert(call(a,'tree-move-begin',{kind:'wood',id:oak.id,expectedRevision:current.revision},near(23,20)).changed);const intent=farm.personal(a,true,'audit:'+a).treeMove!;assert(intent);
  now=due+1000;assert.equal(saved(a).product_json,null);const preview=readProjected(a);assert.equal(saved(a).product_json,null);const result=call(a,'tree-move-commit',{intentId:intent.id,c:30,r:20},near(30,20));assert(result.changed,result.toast);assert.deepEqual(JSON.parse(saved(a).product_json!),preview.product);assert.deepEqual(JSON.parse(saved(a).neighbors_json!),preview.neighbors);const frozen=state(a);assert.equal(frozen.readyAt,due);assert.equal(frozen.neighbors.treeCount,1);assert.equal(frozen.neighbors.mossCount,1);assert.equal(farm.view(a,a).woodTrees![0].c,30);now+=2*86400000;assert.deepEqual(state(a).product,frozen.product);
 });
 check('rollback clock cannot advance or duplicate a pending mushroom batch',()=>{
  const a=account();log(a);const begin=state(a);now+=30*60000;farm.advance(a,now,true);const ahead=state(a);now-=20*60000;farm.advance(a,now,true);const backwards=state(a);assert.equal(backwards.progressMs,ahead.progressMs);assert.equal(backwards.batchId,begin.batchId);assert.equal(backwards.product,null);now=begin.readyAt!;farm.advance(a,now,true);const ready=state(a);assert.equal(ready.status,'ready');assert.equal(ready.startedAt,begin.startedAt);assert.equal(ready.readyAt,begin.readyAt);
 });
 check('new resource qualities preserve all old forage identity and exact planting sources',()=>{
  for(const base of FARM_FORAGE_BASES)for(const suffix of ['','_silver','_gold','_iridium']){const id=base+suffix;assert(ITEM_BY_ID[id]);assert.equal(farmCropBase(id),base);assert.equal(farmCropQuality(id),suffix?suffix.slice(1):'normal');assert.equal(ITEM_BY_ID[id].food,ITEM_BY_ID[base].food);}
  for(const base of ['forage_redmushroom','forage_purplemushroom','forage_morel','forage_chanterelle'])for(const suffix of ['','_silver','_gold','_iridium']){const id=base+suffix;assert.equal(farmCropForSeedItem(id),null);assert.equal(farmSeedInputPlan('coffee',{[id]:9},id),null);assert(!Object.values(FARM_PLANT_BY_ID).some(c=>c.item===id));}
  assert.equal(farmSeedInputPlan('coffee',{crop_coffee_gold:1,crop_coffee:2},'crop_coffee_gold')?.item,'crop_coffee_gold');assert.equal(farmMachineInputPlan('seed_maker',{forage_commonmushroom_gold:1},undefined,'forage_commonmushroom_gold')?.output,'seed_wild_autumn');assert.equal(farmMachineInputPlan('dehydrator',{forage_purplemushroom:3,forage_purplemushroom_gold:2},undefined,'forage_purplemushroom'),null);
 });
 for(const operation of ['fertilize','plant','seed-recover','uproot'])check(`project-only ready becomes persisted before actual wood-${operation} mutation`,()=>{
  const a=account();let source:ReturnType<typeof plant>|undefined;
  if(operation==='fertilize'||operation==='uproot')source=plant(a,'oak',23,20);
  if(operation==='uproot'){now+=8*3600000;farm.advance(a,now,true);}
  log(a);const due=state(a).readyAt!;
  if(operation==='seed-recover'){now=due-1000;source=plant(a,'oak',23,20);}
  now=due+1;assert.equal(saved(a).product_json,null);const preview=readProjected(a);assert.equal(preview.status,'ready');assert.equal(saved(a).product_json,null,'read-only state should not persist itself');
  let result;if(operation==='plant')result=(()=>{game.give(a,FARM_WOOD_TREES.oak.seed);return call(a,'wood-plant',{kind:'oak',c:23,r:20},near(23,20));})();
  else if(operation==='fertilize'){game.give(a,'farm_tree_fertilizer');result=call(a,'wood-fertilize',{id:source!.id},near(23,20));}
  else if(operation==='seed-recover')result=call(a,'wood-seed-recover',{id:source!.id,expectedRevision:source!.revision},near(23,20));
  else result=call(a,'wood-uproot',{id:source!.id,confirm:true},near(23,20));
  assert(result.changed,result.toast);const persisted=saved(a);assert.equal(persisted.ready_at,due);assert.deepEqual(JSON.parse(persisted.product_json!),preview.product);assert.deepEqual(JSON.parse(persisted.neighbors_json!),preview.neighbors);
  now+=8*3600000;farm.advance(a,now,true);assert.equal(saved(a).product_json,persisted.product_json);assert.equal(saved(a).neighbors_json,persisted.neighbors_json);
 });
 for(const timing of ['before','after'])check(`late natural seeding ${timing} completion persists the correct ready topology`,()=>{
  const a=account();plant(a,'oak',23,20);now+=8*3600000;farm.advance(a,now,true);assert(call(a,'wood-natural-seeding',{enabled:true}).changed);log(a);const due=state(a).readyAt!,reservation=due+(timing==='before'?-1:1)*3600000;
  const setting=store.db.prepare('select json from farm_special_woodland where owner=?').get(a) as {json:string},json=JSON.parse(setting.json);json.naturalSeeding.nextAt=reservation;store.db.prepare('update farm_special_woodland set json=? where owner=?').run(JSON.stringify(json),a);
  now=due+2*3600000;assert.equal(saved(a).product_json,null);farm.advance(a,now,true);const rows=store.db.prepare('select id,c,r,planted_at from farm_wood_trees where owner=?').all(a) as {id:string;c:number;r:number;planted_at:number}[];assert(rows.length>1,'real seeding must create a new tree');const actual=rows.filter(t=>t.planted_at<=due&&Math.max(Math.abs(t.c-20),Math.abs(t.r-20))<=3).length,persisted=saved(a);assert.equal(persisted.ready_at,due);assert(persisted.product_json);assert.equal(JSON.parse(persisted.neighbors_json!).treeCount,actual);if(timing==='after')assert.equal(actual,1);const frozen=persisted.product_json;now+=86400000;farm.advance(a,now,true);assert.equal(saved(a).product_json,frozen);
 });
 const out=resolve('output/playwright/mushroom-log-audit-20261109');mkdirSync(out,{recursive:true});writeFileSync(join(out,'independent-db-report.json'),JSON.stringify({passed:true,count:cases.length,cases,limits:['Disposable SQLite and injected clock; tree seedlings/log materials/level are setup fixtures.','Production handlers plant, transplant and freeze outputs; this does not test real network timing or physical phones.']},null,2),'utf8');
}finally{store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-mushroom-audit-'));rmSync(target,{recursive:true,maxRetries:10,retryDelay:100});}
