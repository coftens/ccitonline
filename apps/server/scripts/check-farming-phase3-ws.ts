/** Real phase3 messages, restricted to newly created accounts in the dedicated local test database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync,mkdirSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import WebSocket from 'ws';
import { FARM_CROPS,FARM_DEVICES,farmCalendar,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

const root=resolve('output/farming-live-20261106'),file=resolve(process.env.FARM_TEST_DB??join(root,'test.db'));
assert.equal(file.toLowerCase(),join(root,'test.db').toLowerCase());assert(existsSync(file));
const out=resolve('output/farming-phase3-20261106');mkdirSync(out,{recursive:true});
const port=Number(process.env.FARM_TEST_PORT??8799),store=new Store(file),nonce=randomUUID().slice(0,8),created:number[]=[],clients:Client[]=[],cases:string[]=[];
store.db.exec('pragma busy_timeout=5000');
let seq=0;const rid=()=>`p3ws_${nonce}_${++seq}`,pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
class Client{
  ws!:WebSocket;events:ServerMsg[]=[];
  constructor(readonly acct:number,readonly token:string){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='welcome',0);await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{
    const end=Date.now()+6000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(15);}throw Error(`Timeout: ${this.events.slice(-5).map(m=>m.t).join(',')}`);
  }
  async farm(op:string,fields:Record<string,unknown>={}){const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  async act(tool:string,c=50,r=48,extra:Record<string,unknown>={}){await pause(300);return this.farm('act',{tool,c,r,dir:3,...extra});}
  async enter(){return this.farm('enter');}
  async leave(){return this.farm('leave');}
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(350);}
  async state(){await pause(550);return this.farm('state');}
  async close(){if(this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});await pause(40);}
}
const register=(tag:string)=>{const v=store.register(`p3${tag}${nonce}`,randomUUID(),`耕${tag}${nonce.slice(0,5)}`,'');if(typeof v==='string')throw Error(v);created.push(v.account.id);return v;};
const raw=(a:number)=>{assert(created.includes(a));const row=store.db.prepare('select coins,bag from accounts where id=?').get(a) as {coins:number;bag:string};return {...row,bag:JSON.parse(row.bag) as Record<string,number>};};
const give=(a:number,items:Record<string,number>)=>{assert(created.includes(a));store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(a).bag,...items}),a);};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
  const aa=register('A'),a=await new Client(aa.account.id,aa.token).connect();clients.push(a);
  const crop=FARM_CROPS.find(c=>c.seasons.includes(farmCalendar(Date.now()).season))!;
  await check('new account receives calendar, experience, tool grades and persistent clearing nodes over WS',async()=>{
    const from=a.events.length;a.send({t:'farm',op:'claim',rid:rid()});
    const claimed=await a.wait(m=>m.t==='farm'&&m.personal.claimed,from) as FarmMessage;assert(claimed.calendar);assert.equal(claimed.personal.xp,0);assert.equal(claimed.personal.pickaxe,0);
    const entered=await a.enter();assert(entered.farm!.debris!.length>=100);assert.equal(entered.farm!.calendar!.season,claimed.calendar.season);
  });
  await check('clearing validates tool, yields actual materials once and synchronizes removed nodes',async()=>{
    store.db.prepare('insert or replace into farm_debris(owner,c,r,kind,hp) values(?,50,48,?,1)').run(a.acct,'weed');
    const before=raw(a.acct).bag.farm_fiber??0;assert((await a.act('pickaxe')).farm!.debris!.some(d=>d.c===50&&d.r===48));
    const request=rid();const cleared=await a.act('scythe',50,48,{rid:request});assert(!cleared.farm!.debris!.some(d=>d.c===50&&d.r===48));assert.equal(raw(a.acct).bag.farm_fiber,before+2);
    await pause(550);await a.act('scythe',50,48,{rid:request});assert.equal(raw(a.acct).bag.farm_fiber,before+2);
  });
  await check('out-of-season seed remains in inventory and current crop uses authoritative moisture progress',async()=>{
    await a.act('hoe');const wrong=FARM_CROPS.find(c=>!c.seasons.includes(farmCalendar(Date.now()).season))!,stock=raw(a.acct).bag[wrong.seed];
    await pause(550);await a.act('seed',50,48,{crop:wrong.id});assert.equal(raw(a.acct).bag[wrong.seed],stock);
    const planted=await a.act('seed',50,48,{crop:crop.id});assert.equal(planted.farm!.plots.find(p=>p.c===50&&p.r===48)!.crop,crop.id);
    const watered=await a.act('water');const p=watered.farm!.plots.find(p=>p.c===50&&p.r===48)!;assert((p.moistUntil??0)>Date.now());assert.equal(p.growthTargetMs,crop.minutes*60000);
  });
  await check('harvesting gives one crop XP award and retry cannot duplicate output or XP',async()=>{
    const p=(await a.state()).farm!.plots.find(p=>p.c===50&&p.r===48)!,before=raw(a.acct).bag[crop.item]??0;
    store.db.prepare('update farm_plots set growth_ms=growth_target_ms,ready_at=? where owner=? and c=50 and r=48 and cycle=?').run(Date.now()-1,a.acct,p.cycle);
    const request=rid(),harvested=await a.act('harvest',50,48,{rid:request});assert.equal(harvested.personal.xp,crop.xp);assert.equal(raw(a.acct).bag[crop.item],before+crop.yield);
    await pause(550);const again=await a.act('harvest',50,48,{rid:request});assert.equal(again.personal.xp,crop.xp);assert.equal(raw(a.acct).bag[crop.item],before+crop.yield);
  });
  await check('withered crop rejects water and harvesting then scythe clears it without removing soil',async()=>{
    store.db.prepare('update farm_plots set crop=?,withered_at=?,ready_at=0 where owner=? and c=50 and r=48').run(crop.id,Date.now(),a.acct);
    const before=raw(a.acct).bag[crop.item]??0;await pause(550);await a.act('harvest');await pause(550);await a.act('water');assert.equal(raw(a.acct).bag[crop.item]??0,before);
    const clear=await a.act('scythe');const p=clear.farm!.plots.find(p=>p.c===50&&p.r===48)!;assert(p);assert.equal(p.crop,null);assert.equal(p.witheredAt,0);
  });
  await check('new tools survive null-slot ordering on both authenticated windows',async()=>{
    const twin=await new Client(aa.account.id,aa.token).connect();clients.push(twin);const from=a.events.length,other=twin.events.length,items=['farm_tool_axe',null,'farm_tool_pickaxe','farm_tool_scythe'];
    a.send({t:'inventoryOrder',items});const first=await a.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_axe',from),second=await twin.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_axe',other);
    assert(first.t==='self'&&second.t==='self');assert.deepEqual(first.s!.inventoryOrder,items);assert.deepEqual(second.s!.inventoryOrder,items);
  });
  await check('forge purchase smelting and pickaxe upgrade charge real stock; recipe retry is safe',async()=>{
    await a.leave();await a.tp(355,122);store.db.prepare('update accounts set coins=1000 where id=?').run(a.acct);
    await a.farm('material-buy',{item:'farm_copper_ore',quantity:10});await a.farm('material-buy',{item:'farm_coal',quantity:2});
    const request=rid();await a.farm('smelt',{recipe:'copper',rid:request});await pause(550);await a.farm('smelt',{recipe:'copper',rid:request});assert.equal(raw(a.acct).bag.farm_copper_bar,1);
    await a.farm('smelt',{recipe:'copper'});const upgraded=await a.farm('upgrade',{tool:'pickaxe',expected:0});assert.equal(upgraded.personal.pickaxe,1);assert.equal(raw(a.acct).bag.farm_copper_bar??0,0);assert.equal(raw(a.acct).coins,974);
  });
  await check('scarecrow level gate and exact materials are enforced before placement and recovery',async()=>{
    await a.tp(451,122);const before=raw(a.acct).coins;await pause(550);await a.farm('device-buy',{kind:'scarecrow'});assert.equal(raw(a.acct).coins,before);
    store.db.prepare('update farm_accounts set xp=100 where acct=?').run(a.acct);give(a.acct,{...FARM_DEVICES.scarecrow.materials});await a.farm('device-buy',{kind:'scarecrow'});assert.equal(raw(a.acct).bag.farm_scarecrow,1);
    await a.tp(231,212);await a.enter();const placed=await a.farm('device-place',{kind:'scarecrow',c:52,r:48});assert(placed.farm!.devices!.some(d=>d.kind==='scarecrow'));
    const picked=await a.farm('device-pick',{c:52,r:48});assert(!picked.farm!.devices!.some(d=>d.kind==='scarecrow'));assert.equal(raw(a.acct).bag.farm_scarecrow,1);
  });
  await check('craft works at the UI machine-shop counter and smelting remains forge-only',async()=>{
    await a.leave();give(a.acct,{farm_fiber:4,farm_wood:1});await a.tp(355,122);
    await pause(550);await a.farm('craft',{recipe:'fertilizer'});assert.equal(raw(a.acct).bag.farm_fiber,4);assert.equal(raw(a.acct).bag.farm_fertilizer??0,0);
    await a.tp(451,122);const request=rid();await a.farm('craft',{recipe:'fertilizer',rid:request});assert.equal(raw(a.acct).bag.farm_fertilizer,3);
    await pause(550);await a.farm('craft',{recipe:'fertilizer',rid:request});assert.equal(raw(a.acct).bag.farm_fertilizer,3);
    give(a.acct,{farm_copper_ore:5,farm_coal:1});await pause(550);await a.farm('smelt',{recipe:'copper'});assert.equal(raw(a.acct).bag.farm_copper_ore,5);
  });
  writeFileSync(join(out,'phase3-ws-report.json'),JSON.stringify({passed:true,port,groups:cases.length,cases,limitations:['Only newly created test accounts were given materials or had one crop accelerated/withered.','Calendar rollover and 100-year offline checks use injected clocks in the database suite; the WS process uses real server time.','No production data touched.']},null,2),'utf8');
  console.log(`${cases.length} farming phase3 WebSocket groups passed`);
}finally{for(const c of clients)await c.close();store.db.close();}
