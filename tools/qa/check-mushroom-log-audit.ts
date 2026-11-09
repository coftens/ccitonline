import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_XP_LEVELS,FARM_WOOD_TREES,FARM_FORAGE_BASES,FARM_PLANT_BY_ID,ITEM_BY_ID,farmCellCenter,farmCropBase,farmCropQuality,farmCropForSeedItem,farmSeedInputPlan,farmMachineInputPlan,type CampusMeta,type FarmMsg,type FarmWoodKind} from '../../packages/shared/src/index';
import {Store} from '../../apps/server/src/store';
import {Game,type Pos} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-mushroom-audit-')),store=new Store(join(dir,'test.db')),meta=JSON.parse(readFileSync(new URL('../../apps/client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta,game=new Game(store.db,meta,join(dir,'photos'));
let now=FARM_EPOCH+3600000,seq=0;const farm=new Farming(store.db,game,()=>now),cases:{name:string;passed:boolean}[]=[];
const near=(c:number,r:number):Pos=>{const p=farmCellCenter(c,r);return{x:p.x,y:p.y+1.3,b:null};};
const call=(a:number,op:string,extra:Record<string,unknown>={},pos:Pos={...FARM_AREA.gate,b:null},owner:number|null=a)=>farm.handle(a,{t:'farm',op,rid:'m1audit_'+(++seq),...extra} as FarmMsg,pos,owner,'field',{occupants:[pos],controller:'audit:'+a});
const account=()=>{now=FARM_EPOCH+3600000;const result=store.register('m1audit_'+(++seq),randomUUID(),'审计'+seq,'');assert(typeof result!=='string');const a=result.account.id;assert(call(a,'claim',{},undefined,null).changed);store.db.prepare('delete from farm_debris where owner=?').run(a);store.db.prepare('delete from farm_plots where owner=?').run(a);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a);return a;};
const plant=(a:number,kind:FarmWoodKind,c:number,r:number)=>{game.give(a,FARM_WOOD_TREES[kind].seed);const result=call(a,'wood-plant',{kind,c,r},near(c,r));assert(result.changed,result.toast);return farm.view(a,a).woodTrees!.find(t=>t.c===c&&t.r===r)!;};
const log=(a:number)=>{game.give(a,'farm_mushroom_log');const result=call(a,'facility-place',{kind:'mushroom_log',c:20,r:20},near(20,20));assert(result.changed,result.toast);return farm.view(a,a).facilities!.find(f=>f.kind==='mushroom_log')!;};
const state=(a:number)=>farm.view(a,a).facilities!.find(f=>f.kind==='mushroom_log')!.mushroomLog!;
const check=(name:string,run:()=>void)=>{run();cases.push({name,passed:true});console.log('PASS '+name);};
try{
 check('green rain moss boost is evaluated at ready time rather than the later read',()=>{
  const a=account(),start=now;plant(a,'oak',23,20);plant(a,'green_rain',23,23);now=start+195*60000;log(a);const due=state(a).readyAt!;assert.equal(due,start+435*60000);now=start+480*60000;farm.advance(a,now,true);
  const frozen=state(a);assert.equal(frozen.neighbors.treeCount,2);assert.equal(frozen.neighbors.mossCount,1);assert.deepEqual(frozen.neighbors.matureKinds,{oak:1,green_rain:1});assert.equal(frozen.neighbors.qualityChance,3/40);assert.equal(farm.view(a,a).woodTrees!.filter(t=>t.moss?.ready).length,2);
 });
 check('actual whole-tree transplant crossing completion freezes old location and old moss first',()=>{
  const a=account();const oak=plant(a,'oak',23,20);now+=8*3600000;farm.advance(a,now,true);log(a);const due=state(a).readyAt!;now=due-1000;const current=farm.view(a,a).woodTrees!.find(t=>t.id===oak.id)!;assert(call(a,'tree-move-begin',{kind:'wood',id:oak.id,expectedRevision:current.revision},near(23,20)).changed);const intent=farm.personal(a,true,'audit:'+a).treeMove!;assert(intent);
  now=due+1000;const result=call(a,'tree-move-commit',{intentId:intent.id,c:30,r:20},near(30,20));assert(result.changed,result.toast);const frozen=state(a);assert.equal(frozen.readyAt,due);assert.equal(frozen.neighbors.treeCount,1);assert.equal(frozen.neighbors.mossCount,1);assert.equal(farm.view(a,a).woodTrees![0].c,30);now+=2*86400000;assert.deepEqual(state(a).product,frozen.product);
 });
 check('rollback clock cannot advance or duplicate a pending mushroom batch',()=>{
  const a=account();log(a);const begin=state(a);now+=30*60000;farm.advance(a,now,true);const ahead=state(a);now-=20*60000;farm.advance(a,now,true);const backwards=state(a);assert.equal(backwards.progressMs,ahead.progressMs);assert.equal(backwards.batchId,begin.batchId);assert.equal(backwards.product,null);now=begin.readyAt!;farm.advance(a,now,true);const ready=state(a);assert.equal(ready.status,'ready');assert.equal(ready.startedAt,begin.startedAt);assert.equal(ready.readyAt,begin.readyAt);
 });
 check('new resource qualities preserve all old forage identity and exact planting sources',()=>{
  for(const base of FARM_FORAGE_BASES)for(const suffix of ['','_silver','_gold','_iridium']){const id=base+suffix;assert(ITEM_BY_ID[id]);assert.equal(farmCropBase(id),base);assert.equal(farmCropQuality(id),suffix?suffix.slice(1):'normal');assert.equal(ITEM_BY_ID[id].food,ITEM_BY_ID[base].food);}
  for(const base of ['forage_redmushroom','forage_purplemushroom','forage_morel','forage_chanterelle'])for(const suffix of ['','_silver','_gold','_iridium']){const id=base+suffix;assert.equal(farmCropForSeedItem(id),null);assert.equal(farmSeedInputPlan('coffee',{[id]:9},id),null);assert(!Object.values(FARM_PLANT_BY_ID).some(c=>c.item===id));}
  assert.equal(farmSeedInputPlan('coffee',{crop_coffee_gold:1,crop_coffee:2},'crop_coffee_gold')?.item,'crop_coffee_gold');assert.equal(farmMachineInputPlan('seed_maker',{forage_commonmushroom_gold:1},undefined,'forage_commonmushroom_gold')?.output,'seed_wild_autumn');assert.equal(farmMachineInputPlan('dehydrator',{forage_purplemushroom:3,forage_purplemushroom_gold:2},undefined,'forage_purplemushroom'),null);
 });
 const out=resolve('output/playwright/mushroom-log-audit-20261109');mkdirSync(out,{recursive:true});writeFileSync(join(out,'independent-db-report.json'),JSON.stringify({passed:true,count:cases.length,cases,limits:['Disposable SQLite and injected clock; tree seedlings/log materials/level are setup fixtures.','Production handlers plant, transplant and freeze outputs; this does not test real network timing or physical phones.']},null,2),'utf8');
}finally{store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-mushroom-audit-'));rmSync(target,{recursive:true,maxRetries:10,retryDelay:100});}
