/** Real device, vehicle and procurement messages against the dedicated local farming test DB. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import { encodeMove, FARM_AREA, FARM_PRIVATE_LINE, type FarmMessage, type FarmVehicle, type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

const root=resolve('output/farming-live-20261106'),file=resolve(process.env.FARM_TEST_DB??join(root,'test.db'));
assert.equal(file.toLowerCase(),join(root,'test.db').toLowerCase());assert(existsSync(file));
const port=Number(process.env.FARM_TEST_PORT??8799),store=new Store(file),nonce=randomUUID().replaceAll('-','').slice(0,7);
let seq=0;const created:number[]=[],clients:Client[]=[],results:{name:string;passed:boolean;details?:unknown}[]=[];
const rid=()=>`p2ws_${nonce}_${++seq}`,pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
class Client{
  ws!:WebSocket;id=0;line=0;events:ServerMsg[]=[];
  constructor(readonly acct:number,readonly token:string){}
  send(msg:unknown){this.ws.send(JSON.stringify(msg));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length,timeout=6000):Promise<ServerMsg>{
    const end=Date.now()+timeout;while(Date.now()<end){const m=this.events.slice(from).find(test);if(m)return m;await pause(10);}
    throw Error(`timeout account ${this.acct}; recent kinds ${this.events.slice(-8).map(m=>m.t).join(',')}`);
  }
  async connect(farm?:number){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(binary)return;const m=JSON.parse(String(raw)) as ServerMsg;this.events.push(m);if(m.t==='welcome'){this.id=m.me.id;this.line=m.line;}});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,x:231,y:212,line:1,...(farm?{farm}:{})});await this.wait(m=>m.t==='welcome',0);return this;
  }
  async farm(op:string,fields:Record<string,unknown>={}):Promise<FarmMessage>{
    const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;
  }
  async vehicleOp(op:string,fields:Record<string,unknown>={}):Promise<FarmVehicle|null>{
    const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});const m=await this.wait(m=>m.t==='farmVehicle'&&m.owner===this.acct,from);
    assert(m.t==='farmVehicle');return m.vehicle;
  }
  async enter(owner=this.acct){const from=this.events.length;this.send({t:'farm',op:'enter',owner});await this.wait(m=>m.t==='farm'&&m.farm?.owner===owner,from);assert.equal(this.line,FARM_PRIVATE_LINE+owner);}
  async leave(){const from=this.events.length;this.send({t:'farm',op:'leave'});await this.wait(m=>m.t==='welcome'&&m.line<FARM_PRIVATE_LINE,from);}
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(300);}
  async state(){await pause(510);return this.farm('state');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});await pause(60);}
}
const register=(tag:string)=>{const reg=store.register(`p2${tag}${nonce}`,randomUUID(),`机${tag}${nonce.slice(0,4)}`,'回归');if(typeof reg==='string')throw Error(reg);created.push(reg.account.id);return reg;};
const dbAccount=(id:number)=>{assert(created.includes(id));const row=store.db.prepare('select coins,bag,quest_total from accounts where id=?').get(id) as {coins:number;bag:string;quest_total:number};return {...row,bag:JSON.parse(row.bag) as Record<string,number>};};
const setBag=(id:number,items:Record<string,number>)=>{const a=dbAccount(id);store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...a.bag,...items}),id);};
const check=async(name:string,run:()=>Promise<unknown>)=>{const details=await run();results.push({name,passed:true,...(details===undefined?{}:{details})});console.log(`PASS ${name}`);};
try{
  const aa=register('A'),bb=register('B'),cc=register('C');
  const a=await new Client(aa.account.id,aa.token).connect(),b=await new Client(bb.account.id,bb.token).connect(),c=await new Client(cc.account.id,cc.token).connect();clients.push(a,b,c);
  await a.farm('claim');await b.farm('claim');setBag(a.acct,{screw:50,wire:50,farm_copper_bar:1,farm_iron_bar:1});store.db.prepare('update accounts set coins=1000 where id=?').run(a.acct);
  store.db.prepare('update farm_accounts set xp=380 where acct=?').run(a.acct);
  const ask=b.events.length;a.send({t:'relask',to:b.id,kind:'friend'});await b.wait(m=>m.t==='relask',ask);const relation=a.events.length;b.send({t:'relans',from:a.id,kind:'friend',ok:true});await a.wait(m=>m.t==='self'&&!!m.s?.rels.some(r=>r.acct===b.acct),relation);
  await check('machine shop purchases charge real materials and expose persistent tractor ownership',async()=>{
    await a.tp(451,122);const before=dbAccount(a.acct);await a.farm('device-buy',{kind:'sprinkler'});const bought=await a.farm('tractor-buy');
    const after=dbAccount(a.acct);assert.equal(after.coins,before.coins-24-120);assert.equal(after.bag.screw,before.bag.screw-6);assert.equal(after.bag.wire,before.bag.wire-4);assert.equal(after.bag.farm_copper_bar??0,0);assert.equal(after.bag.farm_iron_bar??0,0);assert.equal(after.bag.farm_sprinkler,1);assert(bought.personal.tractorOwned);
    await a.tp(231,212);await a.enter();await b.enter(a.acct);
  });
  await check('sprinkler placement and future seeds auto-water without spending can water or crossing farms',async()=>{
    const water=(await a.state()).personal.waterLeft;
    const placed=await a.farm('device-place',{kind:'sprinkler',c:52,r:48});assert.equal(placed.farm?.devices?.length,1);assert.equal(dbAccount(a.acct).bag.farm_sprinkler??0,0);
    const sample=placed.farm!.plots.find(p=>p.tutorial)!;assert(sample.wateredAt);assert.equal(sample.readyAt-sample.wateredAt,45_000);assert.equal(placed.personal.waterLeft,water);
    await pause(300);await a.farm('act',{tool:'hoe',c:52,r:49,dir:0});await pause(300);const seeded=await a.farm('act',{tool:'seed',crop:'cabbage',c:52,r:49,dir:0});assert(seeded.farm!.plots.find(p=>p.c===52&&p.r===49)!.wateredAt);assert.equal(seeded.personal.waterLeft,water);
    const denied=await b.farm('device-pick',{c:52,r:48});assert.equal(denied.farm?.devices?.length,1);
    assert(c.events.every(m=>m.t!=='farm'||m.farm===null),'public outsider never receives the other farm');
  });
  await check('mount/mode messages are lightweight, private, and cannot be stopped by a duplicate window',async()=>{
    const fromB=b.events.length,fromC=c.events.length,fromA=a.events.length;const v=await a.vehicleOp('tractor-mount');assert(v?.mounted);await b.wait(m=>m.t==='farmVehicle'&&m.owner===a.acct,fromB);
    assert(!a.events.slice(fromA).some(m=>m.t==='farm'),'mount avoids full-field snapshot');assert(!c.events.slice(fromC).some(m=>m.t==='farmVehicle'));
    const second=await new Client(aa.account.id,aa.token).connect();clients.push(second);await second.close();const state=await a.state();assert(state.vehicle?.mounted,'closing public twin must not stop controller tractor');
    const mode=await a.vehicleOp('tractor-mode',{tool:'hoe',crop:'cabbage',working:false});assert.equal(mode?.working,false);
  });
  await check('packet spam cannot obtain repeated free driving distance; no-motion mode sends no farm work',async()=>{
    const initial=(await a.state()).vehicle!;const at=Date.now();
    for(let n=1;n<=100;n++)a.ws.send(encodeMove(initial.x,initial.y-n*.1,7));
    await pause(150);const state=await a.state();const after=state.vehicle!;const moved=Math.hypot(after.x-initial.x,after.y-initial.y);
    assert(moved<=1.25+(Date.now()-at)/1000*4.2+.01);assert(moved<2.0,`spam gained ${moved} metres`);
    const plots=state.farm!.plots.length;await a.vehicleOp('tractor-mode',{tool:'hoe',crop:'cabbage',working:true});for(let n=0;n<20;n++)a.ws.send(encodeMove(after.x,after.y,7));await pause(250);assert.equal((await a.state()).farm!.plots.length,plots);
    return {acceptedBurstDistance:moved};
  });
  await check('accepted driving produces work with 250ms movement broadcasts, not one full field per movement packet',async()=>{
    await a.vehicleOp('tractor-mode',{tool:'hoe',crop:'cabbage',working:false});const initial=(await a.state()).vehicle!;
    const beforeA=a.events.length,beforeB=b.events.length,beforeC=c.events.length;
    let y=initial.y;
    for(let n=0;n<12;n++){await pause(100);y-=.30;a.ws.send(encodeMove(initial.x,y,7));}
    await pause(80);
    const quietA=a.events.slice(beforeA),quietB=b.events.slice(beforeB);assert(!quietA.some(m=>m.t==='farm'));assert(!quietB.some(m=>m.t==='farm'));
    const moves=quietB.filter(m=>m.t==='farmVehicle');assert(moves.length>0&&moves.length<=6,`vehicle broadcasts ${moves.length}`);assert(!c.events.slice(beforeC).some(m=>m.t==='farmVehicle'));
    const beforeWork=(await a.state()).farm!.plots.length;await a.vehicleOp('tractor-mode',{tool:'hoe',crop:'cabbage',working:true});
    for(let n=0;n<12;n++){await pause(100);y-=.30;a.ws.send(encodeMove(initial.x,y,7));}
    const after=await a.state();assert(after.farm!.plots.length>beforeWork);assert(b.events.slice(beforeB).some(m=>m.t==='farm'&&m.farm?.plots.length===after.farm!.plots.length));
    return {lightweightBroadcasts:moves.length,newPlots:after.farm!.plots.length-beforeWork};
  });
  await check('leaving, changing farm owner and disconnecting clear and broadcast tractor runtime',async()=>{
    let from=b.events.length;await a.leave();await b.wait(m=>m.t==='farmVehicle'&&m.owner===a.acct&&m.vehicle===null,from);
    await a.enter();await a.vehicleOp('tractor-mount');from=b.events.length;await a.enter(b.acct);await b.wait(m=>m.t==='farmVehicle'&&m.owner===a.acct&&m.vehicle===null,from);assert.equal((await a.state()).vehicle,null);
    await a.enter();await a.vehicleOp('tractor-mount');from=b.events.length;await a.close();await b.wait(m=>m.t==='farmVehicle'&&m.owner===a.acct&&m.vehicle===null,from);
    const reconnect=await new Client(aa.account.id,aa.token).connect(a.acct);clients.push(reconnect);const resumed=await reconnect.wait(m=>m.t==='farm'&&m.farm?.owner===a.acct,0) as FarmMessage;assert.equal(resumed.vehicle,null);assert(resumed.personal.tractorOwned);await reconnect.leave();
  });
  await check('procurement real WS completion consumes inputs, increments common quota and resists retries',async()=>{
    const current=clients.at(-1)!;const state=await current.state(),order=state.orders!.offers.find(o=>o.tpl==='greens')!;assert(order);
    const accepted=await current.farm('order-accept',{id:order.id});assert(accepted.orders!.active.some(o=>o.id===order.id));
    setBag(current.acct,order.input);await current.tp(608,582);
    const before=dbAccount(current.acct),request=rid();const complete=await current.farm('order-deliver',{id:order.id,rid:request});const after=dbAccount(current.acct);
    for(const item of Object.keys(order.input))assert.equal(after.bag[item]??0,0);assert.equal(after.coins,before.coins+order.coins);assert.equal(after.quest_total,before.quest_total+1);assert.equal(complete.orders?.completedToday,1);
    await pause(550);await current.farm('order-deliver',{id:order.id,rid:request});assert.equal(dbAccount(current.acct).coins,after.coins);
  });
  const report={passed:true,port,accountsCreated:created.length,groups:results.length,results,limitations:['No production data touched. Only accounts created by this script were pre-funded or given order inputs.','Real crop wait duration is not claimed by these integration tests.']};
  writeFileSync(join(root,'phase2-ws-report.json'),JSON.stringify(report,null,2),'utf8');console.log(`${results.length} phase2 WebSocket groups passed`);
}finally{for(const c of clients)await c.close();store.db.close();}
