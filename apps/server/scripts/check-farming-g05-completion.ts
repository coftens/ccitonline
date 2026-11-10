/** Targeted G05 evidence: production Farming transactions, explicit clock/qualification fixtures. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_SEASON_DAYS,FARM_SEASONS,FARM_GREENHOUSE_B,FARM_XP_LEVELS,FARM_WOOD_TREES,FARM_FRUIT_TREES,FARM_ORCHARD_RULES,FARM_SPECIAL_WOOD_MACHINE_RECIPES,FARM_FACILITIES,ITEM_BY_ID,farmCellCenter,farmCellSpace,type CampusMeta,type FarmMsg,type FarmWoodKind,type FarmFruitKind,type FarmFruitTree,type FarmTreeMoveIntent} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-g05-completion-')),out=resolve('output/g05-completion-20261109');
const store=new Store(join(dir,'test.db')),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const game=new Game(store.db,meta,join(dir,'photos'));let now=FARM_EPOCH+3600000,seq=0;
const farm=new Farming(store.db,game,()=>now),cases:string[]=[],observations:unknown[]=[];
const minute=60000,hour=3600000,seasonMs=FARM_SEASON_DAYS*FARM_DAY_MS,yearMs=seasonMs*4;
const gate:Pos={...FARM_AREA.gate,b:null};
const near=(c:number,r:number):Pos=>{const p=farmCellCenter(c,r);return{x:p.x+1.2,y:p.y+1.2,b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null};};
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`g05_close_${++seq}`,...fields} as FarmMsg);
const send=(a:number,m:FarmMsg,p:Pos,owner:number|null=a)=>farm.handle(a,m,p,owner,p.b===FARM_GREENHOUSE_B?'greenhouse':'field',{occupants:[p],controller:`close:${a}`});
const call=(a:number,op:string,fields:Record<string,unknown>={},p=gate,owner:number|null=a)=>send(a,req(op,fields),p,owner);
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const balances=(a:number)=>({...store.db.prepare('select coins,rep,credit,quest_total from accounts where id=?').get(a) as object,xp:farm.personal(a).xp});
const account=(at=FARM_EPOCH+3600000)=>{now=at;const n=++seq,result=store.register(`g05close_${n}`,randomUUID(),`收口${n}`,'');if(typeof result==='string')throw Error(result);const a=result.account.id;assert(call(a,'claim',{},gate,null).changed);for(const table of ['farm_debris','farm_plots'])store.db.prepare(`delete from ${table} where owner=?`).run(a);store.db.prepare('update farm_accounts set xp=?,axe=4,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(FARM_XP_LEVELS[10],a);return a;};
const wood=(a:number,id:string)=>farm.view(a,a).woodTrees!.find(t=>t.id===id)!;
const plantWood=(a:number,kind:FarmWoodKind,c=20,r=20)=>{game.give(a,FARM_WOOD_TREES[kind].seed);const result=call(a,'wood-plant',{kind,c,r},near(c,r));assert(result.changed,result.toast);return wood(a,result.effect!.wood!.id);};
const fruit=(a:number,id:string,space:'field'|'greenhouse')=>farm.view(a,a,space).trees!.find(t=>t.id===id)!;
const plantFruit=(a:number,kind:FarmFruitKind,c=20,r=20)=>{game.give(a,FARM_FRUIT_TREES[kind].sapling);const result=call(a,'tree-plant',{kind,item:FARM_FRUIT_TREES[kind].sapling,c,r},near(c,r));assert(result.changed,result.toast);return farm.view(a,a,farmCellSpace(c,r)!).trees!.find(t=>t.c===c&&t.r===r)!;};
const begin=(a:number,kind:'wood'|'fruit',t:{id:string;c:number;r:number;revision?:number})=>{const result=call(a,'tree-move-begin',{kind,id:t.id,expectedRevision:t.revision},near(t.c,t.r));assert(result.changed,result.toast);return farm.personal(a,true,`close:${a}`).treeMove!;};
const move=(a:number,i:FarmTreeMoveIntent,c:number,r:number)=>{const result=call(a,'tree-move-commit',{intentId:i.id,c,r},near(c,r));assert(result.changed,result.toast);assert(!farm.personal(a,true,`close:${a}`).treeMove);};
const fixtureFruit=(a:number,t:FarmFruitTree,matureAt:number,fruitCount:number,progress:number,lastAt=now)=>{store.db.prepare('update farm_trees set growth_ms=?,mature_at=?,fruit_count=?,fruit_progress_ms=?,last_at=?,quality_age_ms=? where owner=? and id=?').run(FARM_ORCHARD_RULES.matureMs,matureAt,fruitCount,progress,lastAt,Math.max(0,lastAt-matureAt),a,t.id);return fruit(a,t.id,farmCellSpace(t.c,t.r)!);};
const check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log('PASS',name);};
const sameFruit=(a:number,id:string,space:'field'|'greenhouse',count:number,progress:number,matureAt:number)=>{const t=fruit(a,id,space);assert.equal(t.fruitCount,count);assert.equal(t.fruitProgressMs,progress);assert.equal(t.matureAt,matureAt);assert.equal(t.growthMs,FARM_ORCHARD_RULES.matureMs);return t;};
try{
 for(const recipe of FARM_SPECIAL_WOOD_MACHINE_RECIPES)check(`machine ${recipe.id}: tree harvest to exact batch and one collection`,()=>{
  const a=account(),kind=recipe.inputs[0]==='forage_purplemushroom'?'mushroom':'fern',source=plantWood(a,kind);
  now=source.plantedAt+FARM_WOOD_TREES[kind].growthMs;farm.advance(a,now,true);
  let harvested=0;while(game.count(a,recipe.inputs[0])<recipe.inputCount){const t=wood(a,source.id),cycle=t.specialCycle!;now=cycle.readyAt;const result=call(a,'wood-prune',{id:t.id,tool:'scythe',expectedCycleId:cycle.cycleId},near(t.c,t.r));assert(result.changed,result.toast);harvested++;assert(harvested<=25);}
  game.give(a,FARM_FACILITIES[recipe.machine].item);assert(call(a,'facility-place',{kind:recipe.machine,c:10,r:10},near(10,10)).changed);
  const facility=()=>farm.view(a,a).facilities!.find(f=>f.c===10&&f.r===10)!;
  const before=bag(a),score=balances(a),start=req('machine-start',{c:10,r:10,item:recipe.inputs[0]});
  assert(send(a,start,near(10,10)).changed);assert(!send(a,start,near(10,10)).changed);
  const expectedBag={...before};expectedBag[recipe.inputs[0]]-=recipe.inputCount;if(!expectedBag[recipe.inputs[0]])delete expectedBag[recipe.inputs[0]];
  assert.deepEqual(bag(a),expectedBag);assert.deepEqual(facility().job,{recipeId:recipe.id,input:recipe.inputs[0],inputCount:recipe.inputCount,source:'bag',output:recipe.output,count:recipe.outputCount,startedAt:now,readyAt:now+recipe.minutes*minute});
  const deadline=facility().job!.readyAt;assert(!call(a,'machine-start',{c:10,r:10,item:recipe.inputs[0]},near(10,10)).changed);
  now=deadline-1;assert(!call(a,'machine-collect',{c:10,r:10},near(10,10)).changed);assert.deepEqual(bag(a),expectedBag);
  now=deadline;const collect=req('machine-collect',{c:10,r:10}),result=send(a,collect,near(10,10));assert(result.changed);assert.equal(result.effect!.item,recipe.output);assert.equal(result.effect!.count,recipe.outputCount);assert(!send(a,collect,near(10,10)).changed);assert(!call(a,'machine-collect',{c:10,r:10},near(10,10)).changed);expectedBag[recipe.output]=(expectedBag[recipe.output]??0)+recipe.outputCount;assert.deepEqual(bag(a),expectedBag);assert.equal(facility().job,null);assert.deepEqual(balances(a),score);
  store.db.prepare('update accounts set hunger=10 where id=?').run(a);game.use(a,recipe.output);assert.equal(game.hunger(a),10+ITEM_BY_ID[recipe.output].food!);assert.equal(game.count(a,recipe.output),recipe.outputCount-1);
  game.give(a,'forage_redmushroom',5);const redBag=bag(a);assert(!call(a,'machine-start',{c:10,r:10,item:'forage_redmushroom'},near(10,10)).changed);assert.deepEqual(bag(a),redBag);
  observations.push({recipe:recipe.id,harvestedTreeBatches:harvested,source:recipe.inputs[0],inputCount:recipe.inputCount,outputCount:recipe.outputCount,minutes:recipe.minutes});
 });
 check('mature moss booster entering radius applies boost only after relocation',()=>{
  const a=account(),oak=plantWood(a,'oak'),green=plantWood(a,'green_rain',30,20);now=oak.plantedAt+6*hour+70*minute;farm.advance(a,now,true);
  const before=wood(a,oak.id).moss!;assert.equal(before.progressMs,70*minute);assert.equal(before.rate,1);assert(wood(a,green.id).moss!.ready);const stock=bag(a),matureAt=wood(a,green.id).matureAt;
  move(a,begin(a,'wood',wood(a,green.id)),23,20);let moss=wood(a,oak.id).moss!;assert.equal(moss.progressMs,70*minute);assert.equal(moss.rate,1.5);assert.equal(wood(a,green.id).matureAt,matureAt);assert(wood(a,green.id).moss!.ready);
  now+=10*minute;farm.advance(a,now,true);moss=wood(a,oak.id).moss!;assert.equal(moss.progressMs,85*minute);assert(!moss.ready);assert.deepEqual(bag(a),stock);
 });
 check('mature moss booster leaving radius settles old boost without retroactive loss',()=>{
  const a=account(),oak=plantWood(a,'oak'),green=plantWood(a,'green_rain',23,20);now=oak.plantedAt+6*hour+70*minute;farm.advance(a,now,true);assert.equal(wood(a,oak.id).moss!.progressMs,75*minute);
  now+=5*minute;move(a,begin(a,'wood',wood(a,green.id)),30,20);let moss=wood(a,oak.id).moss!;assert.equal(moss.progressMs,82.5*minute);assert.equal(moss.rate,1);
  now+=5*minute;farm.advance(a,now,true);moss=wood(a,oak.id).moss!;assert.equal(moss.progressMs,87.5*minute);assert(!moss.ready);now+=2.5*minute;farm.advance(a,now,true);assert(wood(a,oak.id).moss!.ready);
 });
 check('deleting a mature retained-moss booster uses exact old and new rate segments',()=>{
  const a=account(),oak=plantWood(a,'oak'),green=plantWood(a,'green_rain',23,20);now=oak.plantedAt+6*hour+70*minute;farm.advance(a,now,true);assert.equal(wood(a,oak.id).moss!.progressMs,75*minute);const stock=bag(a);
  now+=5*minute;assert(call(a,'wood-uproot',{id:green.id,confirm:true},near(23,20)).changed);assert(!wood(a,green.id));assert.equal(wood(a,oak.id).moss!.progressMs,82.5*minute);assert.equal(wood(a,oak.id).moss!.rate,1);assert.deepEqual(bag(a),stock);
  now+=5*minute;farm.advance(a,now,true);assert.equal(wood(a,oak.id).moss!.progressMs,87.5*minute);now+=2.5*minute;farm.advance(a,now,true);assert(wood(a,oak.id).moss!.ready);
 });
 const ages:[number,string][]=[[0,'normal'],[28*FARM_DAY_MS-1,'normal'],[28*FARM_DAY_MS,'silver'],[56*FARM_DAY_MS-1,'silver'],[56*FARM_DAY_MS,'gold'],[84*FARM_DAY_MS-1,'gold'],[84*FARM_DAY_MS,'iridium'],[84*FARM_DAY_MS+1,'iridium']];
 for(const kind of Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[])check(`${kind}: eight exact age boundary cases preserve quality both ways`,()=>{
  const a=account(FARM_EPOCH+20*yearMs+hour);let t=plantFruit(a,kind);const stock=bag(a),score=balances(a);
  for(const[age,quality]of ages){const matureAt=now-age;t=fixtureFruit(a,t,matureAt,3,0);assert.equal(t.quality,quality);const oldRevision=t.revision!;
   move(a,begin(a,'fruit',t),98,3);t=sameFruit(a,t.id,'greenhouse',3,0,matureAt);assert.equal(t.quality,quality);assert.equal(t.revision,oldRevision+1);
   move(a,begin(a,'fruit',t),20,20);t=sameFruit(a,t.id,'field',3,0,matureAt);assert.equal(t.quality,quality);assert.equal(t.revision,oldRevision+2);assert.deepEqual(bag(a),stock);assert.deepEqual(balances(a),score);
  }observations.push({kind,ageCases:ages.length,moves:ages.length*2});
 });
 const progress=.99*FARM_ORCHARD_RULES.fruitMs,remaining=.01*FARM_ORCHARD_RULES.fruitMs;
 for(const kind of Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[])check(`${kind}: 99 percent both directions and season start/end settle old space`,()=>{
  const seasonIndex=FARM_SEASONS.indexOf(FARM_FRUIT_TREES[kind].season),start=FARM_EPOCH+20*yearMs+seasonIndex*seasonMs,end=start+seasonMs;
  // Outside season -> greenhouse: old outdoor hour must not become indoor progress.
  let a=account(end+hour),t=plantFruit(a,kind),matureAt=now-100*FARM_DAY_MS;t=fixtureFruit(a,t,matureAt,1,progress,now-hour);const stock=bag(a);
  sameFruit(a,t.id,'field',1,progress,matureAt);move(a,begin(a,'fruit',t),98,3);sameFruit(a,t.id,'greenhouse',1,progress,matureAt);now+=remaining;farm.advance(a,now,true);sameFruit(a,t.id,'greenhouse',2,0,matureAt);assert.deepEqual(bag(a),stock);
  // Indoor -> outside season -> indoor: earned partial fruit freezes outdoors and resumes once inside.
  a=account(end+hour);t=plantFruit(a,kind,98,3);matureAt=now-100*FARM_DAY_MS;t=fixtureFruit(a,t,matureAt,1,progress);const returnBag=bag(a);move(a,begin(a,'fruit',t),20,20);sameFruit(a,t.id,'field',1,progress,matureAt);now+=2*hour;farm.advance(a,now,true);t=sameFruit(a,t.id,'field',1,progress,matureAt);move(a,begin(a,'fruit',t),98,3);sameFruit(a,t.id,'greenhouse',1,progress,matureAt);now+=remaining;farm.advance(a,now,true);sameFruit(a,t.id,'greenhouse',2,0,matureAt);assert.deepEqual(bag(a),returnBag);
  // Source outdoor crosses season end during a held move: only 10s in season accrues, not 20s.
  a=account(end-10000);t=plantFruit(a,kind);matureAt=now-100*FARM_DAY_MS;t=fixtureFruit(a,t,matureAt,1,progress);let intent=begin(a,'fruit',t);now=end+10000;move(a,intent,98,3);sameFruit(a,t.id,'greenhouse',1,progress+10000,matureAt);now+=remaining-10000;farm.advance(a,now,true);sameFruit(a,t.id,'greenhouse',2,0,matureAt);
  // Source indoor crosses season end while returning: both sides of the boundary remain indoor until commit.
  a=account(end-10000);t=plantFruit(a,kind,98,3);matureAt=now-100*FARM_DAY_MS;t=fixtureFruit(a,t,matureAt,1,progress);intent=begin(a,'fruit',t);now=end+10000;move(a,intent,20,20);sameFruit(a,t.id,'field',1,progress+20000,matureAt);now+=hour;farm.advance(a,now,true);sameFruit(a,t.id,'field',1,progress+20000,matureAt);
  // Source outdoor crosses season start: earlier off-season 10s cannot be credited.
  a=account(start-10000);t=plantFruit(a,kind);matureAt=now-100*FARM_DAY_MS;t=fixtureFruit(a,t,matureAt,1,progress);intent=begin(a,'fruit',t);now=start+10000;move(a,intent,98,3);sameFruit(a,t.id,'greenhouse',1,progress+10000,matureAt);
  observations.push({kind,season:FARM_FRUIT_TREES[kind].season,progressScenarios:5});
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'completion-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,observations,limits:['Disposable SQLite; real production Farming.handle and inventory transactions. Tree/machine qualification and clock advances are explicit fixtures. Machine raw inputs are actually harvested from planted special trees.','No natural waiting, browser UI, physical phone, new-player economy or production concurrency claims.']},null,2));console.log(cases.length+' G05 completion groups passed');
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'completion-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,observations,error:error instanceof Error?error.stack:String(error)},null,2));throw error;}
finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-g05-completion-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
