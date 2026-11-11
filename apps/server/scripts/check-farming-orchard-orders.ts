/** Orchard procurement: isolated SQLite fixtures, controlled dates, no preview or player database access. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_DAY_MS,FARM_EPOCH,FARM_FRUIT_TREES,FARM_ORCHARD_RULES,FARM_XP_LEVELS,FARM_ORDER_TEMPLATES,FARM_DELIVERY_POINTS,
  farmProductionOutput,farmInputPlan,type CampusMeta,type FarmFruitKind,type FarmMsg,type FarmOrder,type FarmSeason} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-orchard-orders-')),file=join(dir,'test.db');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),now=FARM_EPOCH+3_600_000,farm=new Farming(store.db,game,()=>now),sequence=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},kinds=Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[];
const request=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`orchard_order_${++sequence}`,...fields} as FarmMsg);
const call=(acct:number,op:string,fields:Record<string,unknown>={},pos=gate)=>farm.handle(acct,request(op,fields),pos,null);
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const coins=(acct:number)=>(store.db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const season=(s:FarmSeason,day=0)=>{now=FARM_EPOCH+(['spring','summer','autumn','winter'].indexOf(s)*7+day)*FARM_DAY_MS+3_600_000;};
const account=(claimed=true)=>{
  const n=++sequence,result=store.register(`orchard_order_${n}`,randomUUID(),`果园采购${n}`,'');if(typeof result==='string')throw Error(result);
  const acct=result.account.id;if(claimed){assert(call(acct,'claim').changed);store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);}return acct;
};
const level=(acct:number,value=4)=>store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[value],acct);
const orchard=(acct:number)=>farm.orders(acct).offers.find(o=>o.tpl==='orchard');
const tree=(acct:number,kind:FarmFruitKind,indoor=false,mature=true,index=0)=>{
  if(indoor)store.db.prepare('update farm_accounts set greenhouse_owned=1 where acct=?').run(acct);
  store.db.prepare('insert into farm_trees(owner,id,kind,c,r,growth_ms,last_at,mature_at) values(?,?,?,?,?,?,?,?)')
    .run(acct,randomUUID(),kind,indoor?98:20+index*3,indoor?index*3:20,mature?FARM_ORCHARD_RULES.matureMs:0,now,mature?now-1:0);
};
const machine=(acct:number,kind:'preserves_jar'|'juicer'|'seed_maker')=>store.db.prepare('insert into farm_facilities(owner,id,kind,c,r) values(?,?,?,?,20)').run(acct,randomUUID(),kind,kind==='preserves_jar'?50:kind==='juicer'?53:56);
const fill=(acct:number,order:FarmOrder)=>{for(const[item,count]of Object.entries(order.input))game.give(acct,item,count);};
const counter=(order:FarmOrder):Pos=>{const point=FARM_DELIVERY_POINTS.find(p=>p.place===order.place)!;return{x:point.x,y:point.y,b:null};};
const accept=(acct:number,order:FarmOrder)=>{assert(call(acct,'order-accept',{id:order.id}).changed);return farm.orders(acct).active.find(o=>o.id===order.id)!;};
const deliver=(acct:number,order:FarmOrder)=>call(acct,'order-deliver',{id:order.id},counter(order));
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};

try{
  check('new and unclaimed players retain original options without an orchard requirement',()=>{
    season('spring');const newPlayer=account();assert.equal(farm.orders(newPlayer).offers.length,3);assert(!orchard(newPlayer));
    assert.deepEqual(farm.orders(newPlayer).offers.map(o=>o.tpl),FARM_ORDER_TEMPLATES.map(t=>t.id));
    const unclaimed=account(false);game.give(unclaimed,'fruit_apple',3);assert.equal(farm.orders(unclaimed).offers.length,0);
  });
  check('the original three choices and flower-honey rotation stay identical across every season and day',()=>{
    const plain=account(),grower=account();level(plain);level(grower);game.give(grower,'fruit_apple',3);
    for(const s of ['spring','summer','autumn','winter'] as const)for(let day=0;day<7;day++){
      season(s,day);const baseline=farm.orders(plain),enhanced=farm.orders(grower);assert.equal(enhanced.offers.length,4);assert.deepEqual(enhanced.offers.slice(0,3),baseline.offers);assert.equal(enhanced.limit,3);
    }
  });
  check('all fruit species with in-season mature trees unlock exactly one three-fruit order worth sixteen coins',()=>{
    for(const kind of kinds){season(FARM_FRUIT_TREES[kind].season);const acct=account();tree(acct,kind);const order=orchard(acct)!;assert(order);assert.deepEqual(order.input,{[FARM_FRUIT_TREES[kind].fruit]:3});assert.equal(order.coins,16);assert.equal(order.rep,2);assert.equal(farm.orders(acct).offers.length,4);}
  });
  check('saplings blocked young trees and another owners mature tree do not create procurement',()=>{
    season('spring');const young=account();tree(young,'apricot',false,false);assert(!orchard(young));store.db.prepare('update farm_trees set blocked=1 where owner=?').run(young);now+=8*3_600_000;assert(!orchard(young));
    const owner=account(),visitor=account();tree(owner,'apricot');game.relate(owner,visitor,'friend');assert(orchard(owner));assert(!orchard(visitor));
  });
  check('an unblocked sapling qualifies as soon as authoritative projected growth reaches maturity',()=>{
    season('spring');const acct=account();tree(acct,'apricot',false,false);now+=FARM_ORCHARD_RULES.matureMs-1;assert(!orchard(acct));now++;assert(orchard(acct));
  });
  check('off-season outdoor trees and winter without a productive greenhouse cannot request fresh fruit',()=>{
    for(const kind of kinds){season('winter');const acct=account();tree(acct,kind);store.db.prepare('update farm_trees set fruit_count=3 where owner=?').run(acct);assert(!orchard(acct));}
    season('summer');const springOnly=account();tree(springOnly,'cherry');assert(!orchard(springOnly));
  });
  check('mature greenhouse trees qualify outside their season including winter and require an owned greenhouse',()=>{
    for(const kind of kinds){season('winter');const acct=account();tree(acct,kind,true);assert.deepEqual(orchard(acct)!.input,{[FARM_FRUIT_TREES[kind].fruit]:3});store.db.prepare('update farm_accounts set greenhouse_owned=0 where acct=?').run(acct);assert(!orchard(acct));}
  });
  check('stock-only fruit orders accept all fruit kinds and cap quantities at the actual available stock',()=>{
    season('winter');for(const kind of kinds)for(const count of [1,2,3,8]){const acct=account(),item=FARM_FRUIT_TREES[kind].fruit;game.give(acct,item,count);const order=orchard(acct)!;assert.deepEqual(order.input,{[item]:Math.min(3,count)});assert.equal(order.coins,Math.ceil(16*Math.min(3,count)/3));}
  });
  check('silver gold and iridium stock count as fresh fruit and delivery follows low-to-high quality input planning',()=>{
    season('winter');const acct=account();for(const suffix of ['','_silver','_gold','_iridium'])game.give(acct,`fruit_apple${suffix}`,1);
    const order=accept(acct,orchard(acct)!);assert.deepEqual(order.input,{fruit_apple:3});const before=coins(acct),plan=farmInputPlan(bag(acct),order.input)!;assert.deepEqual(plan.items,{fruit_apple:1,fruit_apple_silver:1,fruit_apple_gold:1});assert(deliver(acct,order).changed);assert.equal(coins(acct)-before,19);assert.equal(game.count(acct,'fruit_apple_iridium'),1);
    const onlyIridium=account();game.give(onlyIridium,'fruit_orange_iridium',2);assert.deepEqual(orchard(onlyIridium)!.input,{fruit_orange:2});
  });
  check('a missing or irrelevant machine never asks a fruit owner for jam or juice',()=>{
    season('spring');const acct=account();tree(acct,'apricot');machine(acct,'seed_maker');game.give(acct,'farm_preserves_jar');game.give(acct,'farm_juicer');
    for(let day=0;day<7;day++){season('spring',day);assert.deepEqual(orchard(acct)!.input,{fruit_apricot:3});}
  });
  check('only the matching placed machine enables two-unit processed orders when raw fruit is available',()=>{
    for(const kind of kinds)for(const facility of ['preserves_jar','juicer'] as const){season('winter');const acct=account();game.give(acct,FARM_FRUIT_TREES[kind].fruit,1);machine(acct,facility);const expected=farmProductionOutput(facility,kind)!,seen=new Set<string>();
      for(let day=0;day<4;day++){season('winter',day);const order=orchard(acct)!;seen.add(Object.keys(order.input)[0]);assert(Object.keys(order.input).every(item=>item===FARM_FRUIT_TREES[kind].fruit||item===expected.item));if(order.input[expected.item]){assert.equal(order.input[expected.item],2);assert.equal(order.coins,facility==='preserves_jar'?20:24);}}
      assert(seen.has(expected.item));
    }
  });
  check('machines without a matching fruit source create no orchard requirement',()=>{
    season('winter');const acct=account();machine(acct,'preserves_jar');machine(acct,'juicer');tree(acct,'apple');assert(!orchard(acct));
  });
  check('stock-only jam and juice work without trees or machines and never exceed finished inventory',()=>{
    season('winter');for(const kind of kinds)for(const facility of ['preserves_jar','juicer'] as const)for(const count of [1,2,5]){
      const acct=account(),item=farmProductionOutput(facility,kind)!.item;game.give(acct,item,count);const order=orchard(acct)!;assert.deepEqual(order.input,{[item]:Math.min(2,count)});assert.equal(order.coins,(facility==='preserves_jar'?10:12)*Math.min(2,count));
    }
  });
  check('daily rotation is deterministic and reaches every fruit plus all three usable forms',()=>{
    season('winter');const acct=account();for(const kind of kinds)game.give(acct,FARM_FRUIT_TREES[kind].fruit,3);machine(acct,'preserves_jar');machine(acct,'juicer');const seen=new Set<string>();
    const start=now;for(let day=0;day<kinds.length*3;day++){now=start+day*FARM_DAY_MS;const order=orchard(acct)!;assert.deepEqual(orchard(acct),order);seen.add(Object.keys(order.input)[0]);assert.equal(farm.orders(acct).offers.filter(o=>o.tpl==='orchard').length,1);}
    assert.equal(seen.size,kinds.length*3);for(const kind of kinds){assert(seen.has(FARM_FRUIT_TREES[kind].fruit));assert(seen.has(`farm_jam_${kind}`));assert(seen.has(`farm_juice_${kind}`));}
  });
  check('stock-backed orchard offers keep their natural-day identity and contents across the six-o-clock farming boundary',()=>{
    season('winter',1);const acct=account();for(const kind of kinds)game.give(acct,FARM_FRUIT_TREES[kind].fruit,3);machine(acct,'preserves_jar');machine(acct,'juicer');now-=70*60000;const before=orchard(acct)!;now+=20*60000;assert.deepEqual(orchard(acct),before);
  });
  check('accepted orchard content survives inventory changes removal of trees season changes and real reopen',()=>{
    season('spring',6);const acct=account();tree(acct,'apricot');const accepted=accept(acct,orchard(acct)!);store.db.prepare('delete from farm_trees where owner=?').run(acct);game.give(acct,'farm_jam_apple',2);assert.deepEqual(farm.orders(acct).active.find(o=>o.id===accepted.id),accepted);
    season('winter');store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);assert.deepEqual(farm.orders(acct).active.find(o=>o.id===accepted.id),accepted);fill(acct,accepted);assert(deliver(acct,accepted).changed);
  });
  check('pre-existing historical order snapshots retain exact ingredients titles rewards and delivery location',()=>{
    season('winter');const acct=account(),legacy:FarmOrder={id:'2026-01-02:tea',tpl:'tea',title:'旧社团茶歇备餐',input:{farm_bread:3,farm_salad:2},coins:24,rep:2,place:'canteen1',status:'active',acceptedAt:now-30*FARM_DAY_MS};
    store.db.prepare('insert into farm_orders(acct,id,tpl,json,accepted_at,status) values(?,?,?,?,?,?)').run(acct,legacy.id,legacy.tpl,JSON.stringify(legacy),legacy.acceptedAt!,'active');game.give(acct,'fruit_apple',3);assert.deepEqual(farm.orders(acct).active[0],legacy);fill(acct,legacy);const before=coins(acct);assert(deliver(acct,legacy).changed);assert.equal(coins(acct)-before,24);
  });
  check('the fourth choice keeps three active tasks and a shared three-reward daily cap without consuming blocked ingredients',()=>{
    season('winter');const acct=account();game.give(acct,'fruit_apple',3);const offers=farm.orders(acct).offers,extra=offers.find(o=>o.tpl==='orchard')!;for(const order of offers.slice(0,3))accept(acct,order);assert(!call(acct,'order-accept',{id:extra.id}).changed);assert.equal(farm.orders(acct).active.length,3);
    const first=farm.orders(acct).active[0];fill(acct,first);assert(deliver(acct,first).changed);accept(acct,extra);for(const order of farm.orders(acct).active.filter(o=>o.tpl!=='orchard')){fill(acct,order);assert(deliver(acct,order).changed);}
    assert.equal(farm.orders(acct).completedToday,3);const before=bag(acct),balance=coins(acct);assert(!deliver(acct,extra).changed);assert.deepEqual(bag(acct),before);assert.equal(coins(acct),balance);assert(farm.orders(acct).active.some(o=>o.id===extra.id));now+=FARM_DAY_MS;assert(deliver(acct,extra).changed);assert.equal(farm.orders(acct).completedToday,1);
  });
  check('errand completion slots remain shared with orchard delivery',()=>{
    season('winter');const acct=account();game.give(acct,'fruit_apple',3);const order=accept(acct,orchard(acct)!);for(let index=0;index<3;index++)assert(game.claimDailyCompletion(acct,`errand:test:${index}`,'既有跑腿任务',now));const before=bag(acct);assert(!deliver(acct,order).changed);assert.deepEqual(bag(acct),before);assert.equal(farm.orders(acct).completedToday,3);
  });
  check('duplicate or new-id delivery replays never add rewards and one daily orchard identity prevents reroll farming',()=>{
    season('winter');const acct=account();game.give(acct,'fruit_apple',6);const order=accept(acct,orchard(acct)!);assert(!orchard(acct));const deliverMessage=request('order-deliver',{id:order.id}),before=coins(acct);assert(farm.handle(acct,deliverMessage,counter(order),null).changed);assert.equal(coins(acct)-before,16);const after=bag(acct),balance=coins(acct);assert(!farm.handle(acct,deliverMessage,counter(order),null).changed);assert(!deliver(acct,order).changed);game.give(acct,'farm_jam_cherry',2);assert(!orchard(acct));assert.deepEqual(bag(acct),{...after,farm_jam_cherry:2});assert.equal(coins(acct),balance);assert.equal(farm.orders(acct).completedToday,1);
    const cancelled=account();game.give(cancelled,'fruit_apple',3);const chosen=accept(cancelled,orchard(cancelled)!);assert(call(cancelled,'order-cancel',{id:chosen.id}).changed);game.give(cancelled,'fruit_cherry',3);assert(!orchard(cancelled));
  });
  check('delivery rejects unavailable stock and remote counters without consuming or rewarding',()=>{
    season('spring');const acct=account();tree(acct,'apricot');const order=accept(acct,orchard(acct)!);const before=coins(acct);assert(!deliver(acct,order).changed);fill(acct,order);const items=bag(acct);assert(!call(acct,'order-deliver',{id:order.id},gate).changed);assert.deepEqual(bag(acct),items);assert.equal(coins(acct),before);assert.equal(farm.orders(acct).completedToday,0);assert(deliver(acct,order).changed);
  });
  const out=resolve('output/farming-sharing-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'orchard-orders-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Only a disposable SQLite database and isolated accounts were used; no preview or production inventory was modified.','Controlled dates, mature tree state, machines and inventory are test fixtures, not proof of player economic pacing.','This procurement suite does not validate the separate sharing basket or browser layouts.']},null,2),'utf8');console.log(`${cases.length} orchard procurement DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-orchard-orders-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
