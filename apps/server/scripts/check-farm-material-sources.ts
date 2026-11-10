/** Zero-grant material routes through actual services. Controlled fishing rolls/time explicitly exercise the new recycling branch. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { FARM_AREA,FARM_BYPRODUCT_RECIPES,FARM_CRAFTING,FARM_DEBRIS,FARM_EPOCH,FARM_FERTILIZERS,FARM_MATERIAL_SHOP,FARM_XP_LEVELS,FISHING_LOOT,FISHING_NODES,ITEM_BY_ID,Interiors,World,blockFishingHut,campusReward,farmByproductRecipeForItem,farmCellCenter,type CampusMeta,type FarmMsg,type FishingSession } from '@cziu/shared';
import { Store } from '../src/store';import {Game} from '../src/game';import {Semester} from '../src/semester';import {Fishing,type FishingResult} from '../src/fishing';import {Farming} from '../src/farming';import {inventoryTotals} from '../src/inventoryData';

const dir=mkdtempSync(join(tmpdir(),'cziu-materials-')),store=new Store(':memory:'),db=store.db,meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(resolve('apps/client/public/campus/campus.bin')))));blockFishingHut(world);
const interiors=new Interiors(JSON.parse(readFileSync(resolve('apps/client/public/campus/interiors.json'),'utf8'))),game=new Game(db,meta,dir);let now=FARM_EPOCH+100000,roll=.01,sequence=0;
const sem=new Semester(db,meta,interiors,game,()=>null,()=>now),fish=new Fishing(db,game,world,()=>now,()=>roll),farm=new Farming(db,game,()=>now);
game.semOf=a=>sem.state(a);game.fishingOf=a=>fish.state(a);
const cases:string[]=[],check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log('PASS '+name);};
const a=(()=>{const r=store.register('material_route',randomUUID(),'回收路线','');assert(typeof r!=='string');return r.account.id;})();
const wallet=()=>{const r=db.prepare('select coins,bag from accounts where id=?').get(a)!;return {coins:Number(r.coins),bag:JSON.parse(String(r.bag))};};
const assertStacks=()=>assert.deepEqual({...inventoryTotals(game.inventory.state(a).slots)},wallet().bag);
const forge={x:355,y:122,b:null},machines={x:451,y:122,b:null},shore={x:440,y:462,b:null};
const call=(fields:Record<string,unknown>,pos=machines,owner:number|null=null)=>{now+=800;return farm.handle(a,{t:'farm',rid:randomUUID(),...fields} as FarmMsg,pos,owner);};
function catchItem(item:string){
  const total=FISHING_LOOT.reduce((n,d)=>n+d.weight,0),i=FISHING_LOOT.findIndex(d=>d.id===item);assert(i>=0);roll=(FISHING_LOOT.slice(0,i).reduce((n,d)=>n+d.weight,0)+FISHING_LOOT[i].weight/2)/total;
  now+=800;assert(fish.handle(a,{t:'fishing',op:'cast'},shore).changed);now+=8000;assert.equal(fish.tick(a,shore).message?.session?.phase,'bite');
  let session=fish.handle(a,{t:'fishing',op:'reel'},shore).message!.session as FishingSession,result:FishingResult={};let pulling=false;
  for(let step=0;step<500;step++){
    if(session.tension>.62||session.fishPower>.65)pulling=false;else if(session.tension<.42)pulling=true;
    fish.handle(a,{t:'fishing',op:'fight',reeling:pulling},shore);now+=200;result=fish.tick(a,shore);
    if(result.message?.session===null){assert.equal(result.message.result?.item,item);return result;}
    if(result.message?.session)session=result.message.session;
  }
  throw Error('fishing did not finish');
}
try {
  check('new rewards stay inside existing budget; iridium is one ore from level nine only',()=>{
    const seen=new Set<string>();
    for(const level of [0,3,6,8,9,10])for(let slot=0;slot<80;slot++){
      const result=campusReward({account:1,day:'2026-11-10',level,season:'spring'},'workshop',`review:${slot}`);
      let value=0;for(const[id,n]of Object.entries(result.items)){assert(ITEM_BY_ID[id]);seen.add(id);value+=(FARM_MATERIAL_SHOP[id]??(id==='farm_refined_quartz'?8:Infinity))*n;if(id==='farm_iridium_ore')assert(level>=9&&n===1);}
      assert(value<=8);
    }
    assert(seen.has('farm_iridium_ore')&&seen.has('farm_coal'));
    const iron=FARM_CRAFTING.find(r=>r.id==='recycle_iron')!,cloth=FARM_CRAFTING.find(r=>r.id==='recycle_cloth')!;
    assert(iron.input.junk_can*2>iron.count*FARM_MATERIAL_SHOP.farm_iron_ore);assert(cloth.input.junk_boot*2>cloth.count);
    const compost=FARM_BYPRODUCT_RECIPES.find(r=>r.id==='aquatic_compost')!;assert.equal(compost.input.junk_algae,2);assert.equal(compost.input.farm_sap,1);assert.equal(compost.outputs.farm_fertilizer,1);assert.equal(compost.minutes,20);
    assert.equal(farmByproductRecipeForItem('compost_bin','junk_algae')?.id,'aquatic_compost');assert.equal(farmByproductRecipeForItem('compost_bin','farm_sap')?.id,'aquatic_compost');
  });
  check('empty account gathers rod and bait, catches two cans, and recycles once with exact conservation',()=>{
    assert.deepEqual(wallet().bag,{});const initialCoins=wallet().coins;
    for(const node of FISHING_NODES){now+=800;assert(fish.handle(a,{t:'fishing',op:'gather',node:node.id},{...node,b:null}).changed);}
    for(const recipe of ['fishing_rod','fishing_bait'])assert(sem.handle(a,{t:'sem',op:'craft',r:recipe},{...shore,f:0,sat:0}).changed);
    catchItem('junk_can');catchItem('junk_can');assert.equal(game.count(a,'junk_can'),2);
    assert(call({op:'claim'},{...FARM_AREA.gate,b:null}).changed);
    assert(!call({op:'craft',recipe:'recycle_iron'},shore).changed);assert.equal(game.count(a,'junk_can'),2);
    const request={t:'farm',op:'craft',recipe:'recycle_iron',rid:'iron-recycle-once'} as FarmMsg;now+=800;
    assert(farm.handle(a,request,machines,null).changed);assert(!farm.handle(a,request,machines,null).changed);
    assert.equal(game.count(a,'junk_can'),0);assert.equal(game.count(a,'farm_iron_ore'),1);assert.equal(wallet().coins,initialCoins);assertStacks();
    const before=wallet();assert(!call({op:'craft',recipe:'recycle_iron'}).changed);assert.deepEqual(wallet(),before);
  });
  check('fished boots become cloth and a failed conversion preserves both inputs and outputs',()=>{
    catchItem('junk_boot');catchItem('junk_boot');const before=wallet(),original=game.give.bind(game);
    game.give=(acct,id,n)=>{original(acct,id,n);if(id==='cloth')throw Error('injected recycled output failure');};
    try{assert(!call({op:'craft',recipe:'recycle_cloth'}).changed);}finally{game.give=original;}
    assert.deepEqual(wallet(),before);assert(call({op:'craft',recipe:'recycle_cloth'}).changed);assert.equal(game.count(a,'junk_boot'),0);assert.equal(game.count(a,'cloth'),1);assertStacks();
  });
  check('existing wood-to-coal route needs no added reward; algae compost consumes two items and yields once',()=>{
    const branches=farm.view(a,a).debris!.filter(d=>d.kind==='branch').slice(0,2);assert.equal(branches.length,2);
    for(const debris of branches){const pos={...farmCellCenter(debris.c,debris.r),b:null};for(let i=0;i<FARM_DEBRIS.branch.hp;i++)assert(call({op:'act',tool:'axe',c:debris.c,r:debris.r,dir:0},pos,a).changed);}
    assert.equal(game.count(a,'farm_wood'),6);assert(call({op:'craft',recipe:'coal'}).changed);assert.equal(game.count(a,'farm_wood'),0);assert.equal(game.count(a,'farm_coal'),2);
    catchItem('junk_algae');catchItem('junk_algae');
    // Remaining machine setup is an explicit level/raw-material fixture, distinct from the zero-grant fishing routes above.
    db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[1],a);game.give(a,'farm_wood',12);game.give(a,'farm_stone',4);game.give(a,'farm_sap',1);
    assert(call({op:'facility-buy',kind:'compost_bin'}).changed);
    const c=51,r=45,pos={...farmCellCenter(c,r),y:farmCellCenter(c,r).y+2,b:null};const placed=call({op:'facility-place',kind:'compost_bin',c,r},pos,a);assert(placed.changed,placed.toast);
    let f=farm.view(a,a).facilities!.find(f=>f.kind==='compost_bin')!;assert(f?.byproduct);
    const before=wallet().bag,request={op:'byproduct-start',id:f.id,c,r,recipe:'aquatic_compost',expectedInputs:{junk_algae:2,farm_sap:1},expectedRevision:f.byproduct.revision};
    assert(!call({...request,expectedInputs:{junk_algae:1,farm_sap:1}},pos,a).changed);assert.deepEqual(wallet().bag,before);
    assert(call(request,pos,a).changed);f=farm.view(a,a).facilities!.find(x=>x.id===f.id)!;assert.equal(game.count(a,'junk_algae'),0);assert.equal(game.count(a,'farm_sap'),0);
    assert(!call({op:'byproduct-collect',id:f.id,c,r,expectedBatchId:f.byproduct!.batch!.id,expectedRevision:f.byproduct!.revision},pos,a).changed);
    now=f.byproduct!.batch!.readyAt;const collect={t:'farm',op:'byproduct-collect',rid:'algae-collect-once',id:f.id,c,r,expectedBatchId:f.byproduct!.batch!.id,expectedRevision:f.byproduct!.revision} as FarmMsg;
    assert(farm.handle(a,collect,pos,a).changed);assert(!farm.handle(a,collect,pos,a).changed);assert.equal(game.count(a,FARM_FERTILIZERS.speed.item),1);assertStacks();
  });
  mkdirSync(resolve('output/material-sources'),{recursive:true});writeFileSync(resolve('output/material-sources/routes-report.json'),JSON.stringify({passed:true,cases,limits:['Initial rod/bait/can/boot recycling and wood-to-coal are actual service actions from an empty account without asset grants.','Fishing random selection, waiting/fight ticks and elapsed process time are controlled test inputs. No live RNG probability or browser travel claim.','Algae machine setup explicitly grants level 1 and construction materials/sap; its fished input and processing accounting are real handlers.']},null,2));console.log(`${cases.length} focused material routes passed`);
}finally{db.close();}
