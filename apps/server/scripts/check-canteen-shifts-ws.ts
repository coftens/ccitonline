/** S02 canteen shift transport: an isolated server, disposable accounts and real position checks. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {createServer} from 'node:net';
import WebSocket from 'ws';
import {CANTEEN_SHIFT_RULES as RULES,FARM_CROPS,Interiors,canteenStation,farmIngredientCount,type CanteenShiftReply,type CanteenShiftState,type CanteenStationKind,type FarmMessage,type InteriorsData,type SelfState,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-canteen-ws-')),file=join(dir,'test.db'),out=resolve('output/claude-c1-20261109'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
const interiors=new Interiors(JSON.parse(readFileSync(resolve('apps/client/public/campus/interiors.json'),'utf8')) as InteriorsData);
const door=interiors.get('canteen1')!.plan.doors[0];
let log='',error:Error|undefined,seq=0;const clients:Client[]=[],cases:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`cws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{error=e;});

class Client{
  ws!:WebSocket;events:ServerMsg[]=[];
  constructor(readonly acct:number,readonly token:string){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,x:door.x-1,y:door.y,line:1});
    await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);
    return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(fn);if(found)return found;await pause(15);}throw Error(`WS timeout ${this.events.slice(-6).map(m=>m.t).join(',')}`);}
  async enter(){await this.send({t:'tp',x:door.x-1,y:door.y});await pause(300);this.send({t:'level',b:'canteen1',f:0,x:door.ix,y:door.iy});await pause(120);}
  async to(kind:CanteenStationKind,index=0){const s=canteenStation('canteen1',kind,index);await pause(280);this.send({t:'tp',x:s.x,y:s.y,in:true});await pause(120);}
  async shift(op:string,fields:Record<string,unknown>={},request=rid()){await pause(120);const from=this.events.length;this.send({t:'canteenShift',op,rid:request,...fields});return await this.wait(m=>m.t==='canteenShift'&&m.rid===request,from) as CanteenShiftReply;}
  async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  latest():SelfState{for(let i=this.events.length-1;i>=0;i--){const m=this.events[i];if(m.t==='self'&&m.s)return m.s;}throw Error('no self');}
  state():CanteenShiftState{const s=this.latest().canteenShift;assert(s,'self carries the shift state');return s;}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`cws_${tag}_${nonce}`,randomUUID(),`出餐${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const raw=(acct:number)=>{const r=store.db.prepare('select coins,bag from accounts where id=?').get(acct) as {coins:number;bag:string};return{coins:r.coins,bag:JSON.parse(r.bag) as Record<string,number>};};
const give=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(acct).bag,...items}),acct);
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
/** Lets the server-side timers expire without waiting for them in real time. */
const skipUnpack=(acct:number)=>store.db.prepare("update canteen_shifts set ready_at=? where acct=? and status='active'").run(Date.now()-1,acct);
const skipCut=(acct:number)=>store.db.prepare("update canteen_shifts set cut_at=? where acct=? and status='active'").run(Date.now()-RULES.cutMs-1,acct);

try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
  const aa=reg('A');let a=await new Client(aa.account.id,aa.token).connect();clients.push(a);

  await check('a guest gets a login reason and no state',async()=>{
    const guest=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`),events:ServerMsg[]=[];guest.on('message',(d,b)=>{if(!b)events.push(JSON.parse(String(d)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{guest.once('open',yes);guest.once('error',no);});guest.send(JSON.stringify({t:'hello',x:door.x-1,y:door.y,line:1}));await pause(300);
    const request=rid();guest.send(JSON.stringify({t:'canteenShift',op:'accept',place:'canteen1',dish:'main',path:'backup',rid:request}));
    const end=Date.now()+3000;let reply:CanteenShiftReply|undefined;while(Date.now()<end&&!reply){reply=events.find(m=>m.t==='canteenShift'&&m.rid===request) as CanteenShiftReply|undefined;await pause(20);}
    assert(reply);assert(!reply.accepted);assert.match(reply.reason??'',/登录/);
    await new Promise<void>(yes=>{guest.once('close',()=>yes());guest.close();});
    assert.equal((store.db.prepare('select count(*) n from canteen_shifts').get() as {n:number}).n,0);
  });
  await check('self sends the dishes and quota before any shift exists',async()=>{
    const s=a.state();assert.equal(s.active,null);assert(s.dishes.length>=1);assert.equal(s.limit,RULES.perDay);assert.equal(s.doneToday,0);
  });
  await check('standing outside or far inside refuses by the server-side position',async()=>{
    const outside=await a.shift('accept',{place:'canteen1',dish:'main',path:'own'});assert(!outside.accepted);assert.match(outside.reason??'',/看板/);
    await a.enter();await a.to('prep');
    const far=await a.shift('accept',{place:'canteen1',dish:'main',path:'own'});assert(!far.accepted);assert.equal(a.state().active,null);
  });
  await check('a repeated request settles once and both windows of one account see the update',async()=>{
    const dish=a.state().dishes[0];give(a.acct,dish.input);await a.to('board');
    const second=await new Client(aa.account.id,aa.token).connect();clients.push(second);
    const request=rid(),fromSecond=second.events.length;
    const first=await a.shift('accept',{place:'canteen1',dish:'main',path:'own'},request);assert(first.accepted,first.reason);
    await second.wait(m=>m.t==='self'&&!!m.s?.canteenShift?.active,fromSecond);assert.equal(second.state().active?.phase,'open');
    const repeated=await a.shift('accept',{place:'canteen1',dish:'main',path:'own'},request);assert.equal(repeated.duplicate,true);
    await a.to('prep');const prep=rid(),bag=raw(a.acct).bag;
    assert((await a.shift('prep',{},prep)).accepted);const taken=raw(a.acct).bag;assert.notDeepEqual(taken,bag);
    assert.equal((await a.shift('prep',{},prep)).duplicate,true);assert.deepEqual(raw(a.acct).bag,taken);
    await second.close();
  });
  await check('the second window racing one step is refused by the current state',async()=>{
    const second=await new Client(aa.account.id,aa.token).connect();clients.push(second);await second.enter();await second.to('bench');await a.to('bench');
    const before=raw(a.acct).coins,dish=a.state().active!.dish;
    a.send({t:'canteenShift',op:'start',rid:rid()});second.send({t:'canteenShift',op:'start',rid:rid()});await pause(400);
    assert.equal(raw(a.acct).coins,before+dish.coins,'procurement paid exactly once');
    assert.equal(second.state().active?.phase,'working');await second.close();
  });
  await check('a click flood is throttled without changing anything',async()=>{
    const before=JSON.stringify(a.state().active),flood=[rid(),rid(),rid()];await pause(150);
    for(const request of flood)a.send({t:'canteenShift',op:'serve',rid:request});await pause(300);
    const replies=a.events.filter((m):m is CanteenShiftReply=>m.t==='canteenShift'&&flood.includes(m.rid));assert.equal(replies.length,3);assert(replies.every(r=>!r.accepted));assert(replies.some(r=>/太快/.test(r.reason??'')));
    assert.equal(JSON.stringify(a.state().active),before);
  });
  await check('a disconnect mid-round resumes from the database with the same ticket',async()=>{
    assert((await a.shift('cut-begin')).accepted);assert.equal(a.state().active?.cutting,true);
    const ticket=a.state().active!.ticket,id=a.state().active!.id;await a.close();
    a=await new Client(aa.account.id,aa.token).connect();clients.push(a);
    assert.equal(a.state().active?.id,id);assert.deepEqual(a.state().active?.ticket,ticket);assert.equal(a.state().active?.cutting,true);
    const outside=await a.shift('cut-finish');assert(!outside.accepted);assert.match(outside.reason??'',/灶台/);assert.equal(a.state().active?.step,'cut');
    await a.enter();await a.to('bench');
  });
  await check('real position checks drive all three rounds and the last window pays the wage',async()=>{
    for(let guard=0;guard<4&&a.state().active;guard++){
      const shift=a.state().active!;
      if(!shift.cutting)assert((await a.shift('cut-begin')).accepted);
      skipCut(a.acct);const cut=await a.shift('cut-finish');assert(cut.accepted,cut.reason);
      const ticket=a.state().active!.ticket!;
      assert((await a.shift('plate',{side:ticket.side})).accepted);
      const wrong=await a.shift('serve');assert(!wrong.accepted,'the bench is not a window');
      const coins=raw(a.acct).coins;await a.to('window',ticket.window);
      const served=await a.shift('serve');assert(served.accepted,served.reason);
      if(a.state().active){assert.equal(a.state().active!.round,shift.round+1);await a.to('bench');}
      else{assert.equal(served.effect?.kind,'finish');assert(raw(a.acct).coins>coins);}
    }
    assert.equal(a.state().active,null);assert.equal(a.state().doneToday,1);
  });
  await check('another account cannot see or cancel the shift, and cancelling while unpacked returns to no shift',async()=>{
    const bb=reg('B'),b=await new Client(bb.account.id,bb.token).connect();clients.push(b);assert.equal(b.state().active,null);
    await a.to('board');assert((await a.shift('accept',{place:'canteen1',dish:'main',path:'backup'})).accepted);
    assert(!(await b.shift('cancel')).accepted);assert.equal(a.state().active?.phase,'open');assert.equal(b.state().active,null);
    await a.to('prep');assert((await a.shift('prep')).accepted);skipUnpack(a.acct);
    const cancel=await a.shift('cancel');assert(cancel.accepted);assert.equal(a.state().active,null);await b.close();
  });
  await check('crops planted, watered and harvested on the personal field are what the prep table takes',async()=>{
    const cc=reg('C'),c=await new Client(cc.account.id,cc.token).connect();clients.push(c);
    c.send({t:'tp',x:231,y:212});await pause(400);await c.farm('claim');
    store.db.prepare('delete from farm_debris where owner=?').run(c.acct);store.db.prepare('delete from farm_plots where owner=?').run(c.acct);
    const dish=c.state().dishes[0],needs=Object.entries(dish.input),before=raw(c.acct).bag;
    for(const [item] of needs)assert.equal(farmIngredientCount(before,item),0,'nothing was handed to this account before the harvest');
    const crops=needs.map(([item])=>FARM_CROPS.find(x=>x.item===item)!);
    // Only a crop that is not a starter needs a seed from outside; everything after that goes through the real farm.
    give(c.acct,Object.fromEntries(crops.filter(x=>!before[x.seed]).map(x=>[x.seed,1])));
    await c.farm('enter');
    for(const [i,crop] of crops.entries()){const cell={c:50+i,r:48,dir:0};await c.farm('act',{tool:'hoe',...cell});await c.farm('act',{tool:'seed',crop:crop.id,...cell});await c.farm('act',{tool:'water',...cell});}
    assert.equal((store.db.prepare('select count(*) n from farm_plots where owner=? and crop is not null').get(c.acct) as {n:number}).n,crops.length,'the real farm planted every crop');
    // Only this account's growing plots are advanced; the harvest is the real transaction.
    store.db.prepare('update farm_plots set growth_ms=growth_target_ms,ready_at=?,growth_at=? where owner=?').run(Date.now()-1,Date.now()-1,c.acct);
    for(const i of crops.keys())await c.farm('act',{tool:'harvest',c:50+i,r:48,dir:0});
    for(const [item,count] of needs)assert(farmIngredientCount(raw(c.acct).bag,item)>=count,`harvested ${item}`);
    await c.farm('leave');await c.enter();await c.to('board');
    const accepted=await c.shift('accept',{place:'canteen1',dish:dish.id,path:'own'});assert(accepted.accepted,accepted.reason);
    await c.to('prep');const handed=await c.shift('prep');assert(handed.accepted,handed.reason);
    const taken=c.state().active!.reserved;for(const [item,count] of needs)assert.equal(farmIngredientCount(taken,item),count,`prep table took ${item}`);
    await c.to('bench');const started=await c.shift('start');assert(started.accepted,started.reason);assert.equal(c.state().active?.phase,'working');
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'canteen-shifts-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Temporary server and disposable SQLite state only; no existing preview services touched.','Unpack and chop timers were moved through the test database; the real timers are covered by the controlled-clock database check and the browser edge flow.','Position changes use the existing tp message; the browser flow is covered separately.','Crop growth was advanced on the test account; a real 20-240 minute wait was not observed. The farm transactions themselves are real, the farm screen was not driven here.','Bike, fishing, sports and investigation busy wiring is not driven here; the database check covers the busy reason path and the browser edge flow drives a real seat.']},null,2),'utf8');
  console.log(`${cases.length} canteen shift WebSocket groups passed`);
}finally{
  for(const c of clients)await c.close();
  const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;
  store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-canteen-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
