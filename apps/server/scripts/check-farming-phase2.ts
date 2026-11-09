/** Sprinklers, driving and procurement against a temporary file database; never touches production. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FARM_AREA, FARM_TRACTOR, FARM_DELIVERY_POINTS, FARM_EPOCH, farmCellCenter,
  type CampusMeta, type FarmMsg, type FarmOrder, type FarmTool } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-farm-phase2-')),file=join(dir,'phase2.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600_000,farm=new Farming(store.db,game,()=>now),seq=0,checks=0;
const wireHooks=()=>{game.farmOrdersOf=a=>farm.orders(a);game.activeFarmTasks=a=>farm.orders(a).active.length;};wireHooks();
const gate:Pos={...FARM_AREA.gate,b:null},machines:Pos={x:451,y:122,b:null},point=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:null});
const request=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`p2_${++seq}`,...fields} as FarmMsg);
const call=(a:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=null)=>farm.handle(a,request(op,fields),pos,owner);
const act=(a:number,c:number,r:number,tool:FarmTool,crop?:string)=>{now+=300;return call(a,'act',{c,r,dir:0,tool,crop},point(c,r),a);};
const register=(n:number)=>{const v=store.register(`farm_phase2_${n}`,randomUUID(),`农机回归${n}`,'');if(typeof v==='string')throw Error(v);return v.account.id;};
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const check=(name:string,fn:()=>void)=>{fn();checks++;console.log(`PASS ${name}`);};
const delivery=(order:FarmOrder):Pos=>({...FARM_DELIVERY_POINTS.find(p=>p.place===order.place)!,b:null});
const giveOrder=(a:number,o:FarmOrder)=>{for(const [item,n]of Object.entries(o.input))game.give(a,item,n);};
const mode=(a:number,tool:FarmTool,working=true)=>call(a,'tractor-mode',{tool,crop:'cabbage',working},gate,a);
const driveTo=(a:number,x:number,y:number,toolDir?:number)=>{
  const all=[];let v=farm.vehicle(a)!;assert(v);
  for(let guard=0;Math.hypot(v.x-x,v.y-y)>.001&&guard<1000;guard++){
    const dx=x-v.x,dy=y-v.y,dist=Math.hypot(dx,dy),step=Math.min(.7,dist),dir=toolDir??(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3);
    now+=250;all.push(farm.drive(a,{x:v.x+dx/dist*step,y:v.y+dy/dist*step,b:null},dir));v=farm.vehicle(a)!;
  }
  assert(Math.hypot(v.x-x,v.y-y)<.01);return all;
};
try{
  const a=register(1),friend=register(2),ordersAcct=register(3),ordinaryAcct=register(4);
  for(const id of[a,friend,ordersAcct,ordinaryAcct]){assert(call(id,'claim').changed);game.addCoins(id,2000);game.give(id,'screw',200);game.give(id,'wire',100);}
  // Device ownership mechanics are exercised here; unlock gates/material progression have dedicated phase3 checks.
  store.db.exec('delete from farm_debris');store.db.prepare('update farm_accounts set xp=15000 where acct=?').run(a);
  for(const item of ['farm_copper_bar','farm_iron_bar','farm_gold_bar'])game.give(a,item,20);
  game.relate(a,friend,'friend');
  check('device purchases consume exact materials and coins, reject remote/invalid requests and duplicate receipts',()=>{
    assert(!call(a,'device-buy',{kind:'sprinkler'}).changed);assert(!call(a,'device-buy',{kind:'__proto__'},machines).changed);
    const cash=coins(a),copper=game.count(a,'farm_copper_bar'),iron=game.count(a,'farm_iron_bar'),m=request('device-buy',{kind:'sprinkler'});
    assert(farm.handle(a,m,machines,null).changed);assert.equal(coins(a),cash-24);assert.equal(game.count(a,'farm_copper_bar'),copper-1);assert.equal(game.count(a,'farm_iron_bar'),iron-1);assert.equal(game.count(a,'farm_sprinkler'),1);
    assert(!farm.handle(a,m,machines,null).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
    assert(call(a,'device-buy',{kind:'sprinkler_plus'},machines).changed);assert.equal(game.count(a,'farm_sprinkler_plus'),1);
  });
  check('cross sprinkler waters existing crops once, uses no watering-can water and excludes diagonal cells',()=>{
    for(const [c,r] of[[30,19],[29,20],[31,20],[30,21],[31,21]]){assert(act(a,c,r,'hoe').changed);assert(act(a,c,r,'seed','cabbage').changed);}
    const water=farm.personal(a).waterLeft;const placement=call(a,'device-place',{kind:'sprinkler',c:30,r:20},point(30,20),a);
    assert(placement.changed);assert.equal(placement.effect!.cells.length,4);assert.equal(farm.personal(a).waterLeft,water);assert.equal(game.count(a,'farm_sprinkler'),0);
    const plots=farm.view(a,a).plots;assert.equal(plots.find(p=>p.c===31&&p.r===21)!.wateredAt,0);
    assert(plots.find(p=>p.c===30&&p.r===19)!.wateredAt>0);assert.equal(farm.view(friend,a).devices!.length,1);
    assert(!call(a,'device-place',{kind:'sprinkler',c:30,r:20},point(30,20),a).changed);
    assert(!act(a,30,20,'hoe').changed);assert(!act(a,30,20,'seed','cabbage').changed);
  });
  check('sprinkler placement rejects crops, visitors and remote targets; pickup is exactly once',()=>{
    assert(!call(a,'device-place',{kind:'sprinkler_plus',c:31,r:21},point(31,21),a).changed);assert.equal(game.count(a,'farm_sprinkler_plus'),1);
    assert(!call(friend,'device-pick',{c:30,r:20},point(30,20),a).changed);
    assert(!call(a,'device-pick',{c:30,r:20},gate,a).changed);
    const pickup=request('device-pick',{c:30,r:20});assert(farm.handle(a,pickup,point(30,20),a).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
    assert(!farm.handle(a,pickup,point(30,20),a).changed);assert(!call(a,'device-pick',{c:30,r:20},point(30,20),a).changed);assert.equal(game.count(a,'farm_sprinkler'),1);
    assert(call(a,'device-place',{kind:'sprinkler',c:30,r:20},point(30,20),a).changed);
  });
  check('ring sprinkler supports all eight neighbours and tutorial timing; subsequent planting auto-waters',()=>{
    const placed=call(a,'device-place',{kind:'sprinkler_plus',c:50,r:47},point(50,47),a);assert(placed.changed);
    const tutorial=farm.view(a,a).plots.find(p=>p.tutorial)!;assert.equal(tutorial.readyAt-tutorial.wateredAt,45_000);
    const water=farm.personal(a).waterLeft;assert(act(a,49,46,'hoe').changed);assert(act(a,49,46,'seed','potato').changed);
    const planted=farm.view(a,a).plots.find(p=>p.c===49&&p.r===46)!;assert(planted.wateredAt);assert.equal(planted.readyAt-planted.wateredAt,240*60_000);assert.equal(farm.personal(a).waterLeft,water);
  });
  check('tractor ownership persists, payment is once, mount is owner-only at the parking and manual tools are blocked',()=>{
    assert(!call(a,'tractor-buy').changed);const cash=coins(a),screws=game.count(a,'screw'),m=request('tractor-buy');assert(farm.handle(a,m,machines,null).changed);
    assert.equal(coins(a),cash-FARM_TRACTOR.coins);assert.equal(game.count(a,'screw'),screws-6);assert(farm.personal(a).tractorOwned);
    assert(!farm.handle(a,m,machines,null).changed);assert(!call(a,'tractor-buy',{},machines).changed);
    assert(!call(a,'tractor-mount',{},point(10,10),a).changed);assert(!call(friend,'tractor-mount',{},gate,a).changed);
    assert(call(a,'tractor-mount',{},gate,a).changed);assert.equal(farm.vehicle(a)?.working,false);assert(farm.view(friend,a).vehicle?.mounted);
    assert(!act(a,51,48,'water').changed);assert(!call(a,'start',{tool:'hoe',c:51,r:48,dir:3},point(51,48),a).changed);
    assert(!call(a,'tractor-mode',{tool:'bogus',working:true},gate,a).changed);
  });
  check('tractor work requires real motion; working off and stationary turning do not till',()=>{
    const initial=farm.view(a,a).plots.length;now+=500;assert(!farm.drive(a,gate,2).changed);assert.equal(farm.view(a,a).plots.length,initial);
    driveTo(a,231,206,3);assert.equal(farm.view(a,a).plots.length,initial);
    assert(mode(a,'hoe').changed);now+=500;assert(!farm.drive(a,{x:231,y:206,b:null},3).changed);
    const results=driveTo(a,231,202,3);assert(results.some(r=>r.changed));
    assert(results.every(r=>!r.effect||r.effect.cells.every(([c,r])=>c>=0&&c<FARM_AREA.cols&&r>=0&&r<FARM_AREA.rows)));
    const after=farm.view(a,a).plots.length;now+=500;assert(!farm.drive(a,{x:231,y:202,b:null},1).changed);assert.equal(farm.view(a,a).plots.length,after);
  });
  check('driven seed/water/harvest cycle uses stock, skips occupied device cells and never repeats mature yield',()=>{
    mode(a,'hoe',false);driveTo(a,231,208,3);const rowBefore=farm.view(a,a).plots.length;
    game.give(a,'seed_cabbage',20);
    assert(mode(a,'seed').changed);const seedBefore=game.count(a,'seed_cabbage');const sow=driveTo(a,231,202,3);assert(sow.some(r=>r.changed));assert(game.count(a,'seed_cabbage')<seedBefore);
    assert.equal(farm.view(a,a).plots.length,rowBefore,'seed attachment does not create tilled cells');
    mode(a,'water',false);driveTo(a,231,208,3);store.db.prepare('update farm_accounts set water_left=2 where acct=?').run(a);mode(a,'water');
    const watered=driveTo(a,231,202,3);assert.equal(watered.reduce((n,r)=>n+(r.effect?.cells.length??0),0),2);assert.equal(farm.personal(a).waterLeft,0);
    assert.equal(farm.vehicle(a)?.working,false,'the last water stops the attachment but keeps the seat');assert(watered.some(r=>r.toast?.includes('水壶已空')));
    mode(a,'harvest',false);driveTo(a,231,208,3);const ripe=farm.view(a,a).plots.filter(p=>p.crop&&p.wateredAt);now=Math.max(now,...ripe.map(p=>p.readyAt))+1;
    const before=game.count(a,'crop_cabbage');mode(a,'harvest');const harvest=driveTo(a,231,202,3);assert(harvest.some(r=>r.changed));const gained=game.count(a,'crop_cabbage')-before;assert(gained>0);
    mode(a,'harvest',false);driveTo(a,231,208,3);mode(a,'harvest');driveTo(a,231,202,3);assert.equal(game.count(a,'crop_cabbage')-before,gained);
    // Switching back to seed must permit a new cycle in previously harvested cells during the same ride.
    mode(a,'seed',false);driveTo(a,231,208,3);game.give(a,'seed_cabbage',20);mode(a,'seed');assert(driveTo(a,231,202,3).some(r=>r.changed));
  });
  check('tractor cannot sweep teleports; dismount and stop discard runtime state without losing ownership',()=>{
    const before=farm.view(a,a).plots.length;now+=250;const jump=farm.drive(a,point(5,5),3);assert(jump.toast);assert.equal(farm.vehicle(a)?.working,false);assert.equal(farm.view(a,a).plots.length,before);
    assert(call(a,'tractor-dismount',{},point(5,5),a).changed);assert.equal(farm.vehicle(a),null);assert(farm.personal(a).tractorOwned);
    assert(call(a,'tractor-mount',{},gate,a).changed);farm.stopVehicle(a);assert.equal(farm.vehicle(a),null);
  });
  check('empty seed/water attachments refuse startup and last seed stops with one clear notice',()=>{
    assert(call(a,'tractor-mount',{},gate,a).changed);
    const stock=game.count(a,'seed_cabbage');if(stock)game.take(a,'seed_cabbage',stock);
    assert.match(mode(a,'seed').toast!,/所选种料不足/);assert.equal(farm.vehicle(a)?.working,false);
    store.db.prepare('update farm_accounts set water_left=0 where acct=?').run(a);
    assert.match(mode(a,'water').toast!,/水壶已空/);assert.equal(farm.vehicle(a)?.working,false);
    mode(a,'hoe');driveTo(a,231,208,3);mode(a,'hoe',false);driveTo(a,231,212,3);
    game.give(a,'seed_cabbage',1);assert(mode(a,'seed').changed);
    const driven=driveTo(a,231,207,3);assert.equal(game.count(a,'seed_cabbage'),0);assert(farm.vehicle(a)?.mounted);assert.equal(farm.vehicle(a)?.working,false);
    assert.equal(driven.filter(r=>r.toast?.includes('种子已用完')).length,1,'exhaustion only announces once');
    const extras=driveTo(a,231,206,3);assert(!extras.some(r=>r.toast));farm.stopVehicle(a);
  });
  check('procurement and ordinary errands share the same three active slots in both directions',()=>{
    now=Date.now(); // Ordinary errands use the live clock; align quota-day checks before simulated rollover.
    assert.equal(farm.orders(ordersAcct).offers.length,3);const ordinary=game.quests(ordersAcct);
    for(const q of ordinary.slice(0,2))game.quest(ordersAcct,'take',q.slot,gate);
    const offer=farm.orders(ordersAcct).offers[0];assert(call(ordersAcct,'order-accept',{id:offer.id}).changed);
    assert(!call(ordersAcct,'order-accept',{id:farm.orders(ordersAcct).offers[0].id}).changed);
    assert.match(game.quest(ordersAcct,'take',ordinary[2].slot,gate).text,/已有3份/);
    assert(call(ordersAcct,'order-cancel',{id:offer.id}).changed);assert.equal(farm.orders(ordersAcct).active.length,0);
    assert(!call(ordersAcct,'order-accept',{id:offer.id}).changed);
    for(const q of ordinary.slice(0,2))game.quest(ordersAcct,'drop',q.slot,gate);
  });
  check('procurement delivery validates place, exact ingredients, duplicate claims and real rewards',()=>{
    const order=farm.orders(ordersAcct).offers[0];assert(call(ordersAcct,'order-accept',{id:order.id}).changed);
    assert(!call(ordersAcct,'order-deliver',{id:order.id},delivery(order)).changed,'insufficient stock');giveOrder(ordersAcct,order);
    assert(!call(ordersAcct,'order-deliver',{id:order.id},gate).changed);assert(!call(ordersAcct,'order-deliver',{id:order.id},delivery(order),ordersAcct).changed);
    const cash=coins(ordersAcct),total=game.questTotal(ordersAcct),m=request('order-deliver',{id:order.id});
    assert(farm.handle(ordersAcct,m,delivery(order),null).changed);assert.equal(coins(ordersAcct),cash+order.coins);assert.equal(game.questTotal(ordersAcct),total+1);assert.equal(farm.orders(ordersAcct).completedToday,1);
    assert(!farm.handle(ordersAcct,m,delivery(order),null).changed);assert.equal(coins(ordersAcct),cash+order.coins);
  });
  check('three completed farming orders block an ordinary errand without taking its parcel',()=>{
    const orders=farm.orders(ordinaryAcct).offers;
    for(const o of orders){assert(call(ordinaryAcct,'order-accept',{id:o.id}).changed);giveOrder(ordinaryAcct,o);assert(call(ordinaryAcct,'order-deliver',{id:o.id},delivery(o)).changed);}
    assert.equal(game.dailyCompleted(ordinaryAcct,now),3);
    const q=game.quests(ordinaryAcct)[0];game.quest(ordinaryAcct,'take',q.slot,gate);
    game.quest(ordinaryAcct,'act',q.slot,{x:0,y:0,b:q.from});const itemCount=JSON.parse((store.db.prepare('select bag from accounts where id=?').get(ordinaryAcct) as {bag:string}).bag);
    const result=game.quest(ordinaryAcct,'act',q.slot,{x:0,y:0,b:q.to});assert.match(result.text,/完成3份/);
    assert.deepEqual(JSON.parse((store.db.prepare('select bag from accounts where id=?').get(ordinaryAcct) as {bag:string}).bag),itemCount);
  });
  check('accepted prior-day orders survive rollover and use the completion day quota',()=>{
    const old=farm.orders(ordersAcct).offers[0];assert(call(ordersAcct,'order-accept',{id:old.id}).changed);giveOrder(ordersAcct,old);
    const oldId=old.id;now+=86_400_000;assert(farm.orders(ordersAcct).active.some(o=>o.id===oldId));assert(farm.orders(ordersAcct).offers.every(o=>!o.id.startsWith(oldId.slice(0,10))));
    for(let i=0;i<3;i++)assert(game.claimDailyCompletion(ordersAcct,`test:ordinary:${i}`,'预设已完成委托',now));
    const input=Object.entries(old.input).map(([id])=>[id,game.count(ordersAcct,id)]),cash=coins(ordersAcct);
    assert(!call(ordersAcct,'order-deliver',{id:oldId},delivery(old)).changed);assert.equal(coins(ordersAcct),cash);for(const [id,count]of input)assert.equal(game.count(ordersAcct,String(id)),count);
    now+=86_400_000;assert(call(ordersAcct,'order-deliver',{id:oldId},delivery(old)).changed);assert.equal(farm.orders(ordersAcct).completedToday,1);
  });
  check('a failed order transaction rolls back quota, ingredients, coins, totals and completion state together',()=>{
    const order=farm.orders(ordersAcct).offers[0];assert(call(ordersAcct,'order-accept',{id:order.id}).changed);giveOrder(ordersAcct,order);
    const before={cash:coins(ordersAcct),total:game.questTotal(ordersAcct),quota:game.dailyCompleted(ordersAcct,now),bag:(store.db.prepare('select bag from accounts where id=?').get(ordersAcct) as {bag:string}).bag};
    store.db.exec("create trigger phase2_abort before update of bag on accounts begin select raise(abort,'phase2 rollback'); end;");
    const m=request('order-deliver',{id:order.id}),warn=console.warn;console.warn=()=>{};
    try{assert(!farm.handle(ordersAcct,m,delivery(order),null).changed);}finally{console.warn=warn;store.db.exec('drop trigger phase2_abort');}
    assert.equal(coins(ordersAcct),before.cash);assert.equal(game.questTotal(ordersAcct),before.total);assert.equal(game.dailyCompleted(ordersAcct,now),before.quota);assert.equal((store.db.prepare('select bag from accounts where id=?').get(ordersAcct) as {bag:string}).bag,before.bag);assert(farm.orders(ordersAcct).active.some(o=>o.id===order.id));
    assert(farm.handle(ordersAcct,m,delivery(order),null).changed);
  });
  check('devices, tractor ownership, accepted order snapshots and shared quotas survive reopening',()=>{
    const order=farm.orders(ordersAcct).offers[0];assert(call(ordersAcct,'order-accept',{id:order.id}).changed);
    const devices=farm.view(a,a).devices,personal=farm.personal(a),savedOrders=farm.orders(ordersAcct);
    store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);wireHooks();
    assert.deepEqual(farm.view(a,a).devices,devices);assert.deepEqual(farm.personal(a),personal);assert.equal(farm.vehicle(a),null);assert.deepEqual(farm.orders(ordersAcct),savedOrders);
    assert.equal(farm.message(a,a).orders?.limit,3);assert.equal(farm.message(a,a).vehicle,null);
  });
  console.log(`${checks} farming phase2 groups passed`);
}finally{
  store.db.close();for(const name of ['phase2.db','phase2.db-shm','phase2.db-wal']){const p=join(dir,name);if(existsSync(p))unlinkSync(p);}if(existsSync(photos))rmdirSync(photos);rmdirSync(dir);
}
