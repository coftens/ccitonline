/** Order box over real sockets: its own server and temporary SQLite, disposable accounts, positions held by the server. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_DELIVERY_POINTS,farmQualityItem,type FarmOrder,type SelfState,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-order-box-ws-')),file=join(dir,'test.db'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
let log='',failure:Error|undefined,seq=0,groups=0;const clients:Client[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`obw_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{failure=e;});

class Client{
  ws!:WebSocket;events:ServerMsg[]=[];
  constructor(readonly acct:number,readonly token:string){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.events=[];
    this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,x:FARM_AREA.gate.x,y:FARM_AREA.gate.y,line:1});
    await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length){
    const end=Date.now()+8000;
    while(Date.now()<end){const hit=this.events.slice(from).find(test);if(hit)return hit;await pause(15);}
    throw Error(`timeout on ${this.acct}; recent ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);
  }
  get self():SelfState{const m=[...this.events].reverse().find(e=>e.t==='self');assert(m&&m.t==='self'&&m.s);return m.s;}
  /** Every farm op that reaches the handler answers with a toast or fresh state: waits for the toast and returns it. */
  async op(op:string,fields:Record<string,unknown>={}){
    const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});
    const m=await this.wait(e=>e.t==='toast'&&!e.text.startsWith('今天第一次来'),from);assert(m.t==='toast');return m.text;
  }
  /** Toasts go out before the fresh state, so anything read from `self` has to wait for that state. */
  async state(test:(s:SelfState)=>boolean,from=this.events.length){const m=await this.wait(e=>e.t==='self'&&!!e.s&&test(e.s),from);assert(m.t==='self'&&m.s);return m.s;}
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(320);}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`obw_${tag}_${nonce}`,randomUUID(),`订单箱${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const coins=(acct:number)=>(store.db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const give=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...bag(acct),...items}),acct);
const box=(acct:number,id:string)=>Object.fromEntries((store.db.prepare('select item,count from farm_order_boxes where acct=? and order_id=?').all(acct,id) as unknown as {item:string;count:number}[]).map(r=>[r.item,r.count]));
const status=(acct:number,id:string)=>(store.db.prepare('select status from farm_orders where acct=? and id=?').get(acct,id) as {status:string}|undefined)?.status;
const sum=(items:Record<string,number>,id:string)=>items[id]??0;
const counter=(order:FarmOrder)=>FARM_DELIVERY_POINTS.find(p=>p.place===order.place)!;
const check=async(name:string,run:()=>Promise<void>)=>{await run();groups++;console.log(`PASS ${name}`);};
const claim=async(c:Client)=>{
  await c.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);c.send({t:'farm',op:'claim',rid:rid()});
  const end=Date.now()+8000;
  while(!store.db.prepare('select 1 from farm_accounts where acct=? and claimed=1').get(c.acct)){assert(Date.now()<end,`claim timed out for ${c.acct}`);await pause(30);}
};
/** A fresh account with its farm claimed and one accepted order, standing at that order's counter. */
const prepare=async(tag:string)=>{
  const r=register(tag),one=await new Client(r.account.id,r.token).connect(),acct=r.account.id;clients.push(one);
  const from=one.events.length;await claim(one);store.db.prepare('update accounts set bag=? where id=?').run('{}',acct);
  const offer=(await one.state(s=>!!s.farmOrders?.offers.length,from)).farmOrders!.offers.find(o=>Object.keys(o.input).length===2&&Object.keys(o.input).every(id=>id.startsWith('crop_')))!;assert(offer,'no two-crop offer today');
  const accepted=one.events.length;one.send({t:'farm',op:'order-accept',id:offer.id,rid:rid()});
  const order=(await one.state(s=>!!s.farmOrders?.active.some(o=>o.id===offer.id),accepted)).farmOrders!.active.find(o=>o.id===offer.id)!,p=counter(order);await one.tp(p.x,p.y);
  return {r,one,acct,order,parts:Object.entries(order.input) as [string,number][],p};
};

try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!failure&&server.exitCode===null)await pause(30);assert(!failure);assert(log.includes('[server] '),log);

  await check('a real deposit updates the database and every window of the account',async()=>{
    const {r,one,acct,order,parts:[[a,na]],p}=await prepare('windows'),two=await new Client(acct,r.token).connect();clients.push(two);await two.tp(p.x,p.y);
    give(acct,{[a]:na});const from=two.events.length;
    assert.match(await one.op('order-deposit',{id:order.id,items:{[a]:1}}),/已存入/);
    assert.deepEqual(box(acct,order.id),{[a]:1});assert.equal(bag(acct)[a],na-1);
    await two.wait(m=>m.t==='self'&&m.s?.farmOrders?.active[0]?.box?.[a]===1,from);await one.wait(m=>m.t==='self'&&m.s?.farmOrders?.active[0]?.box?.[a]===1,0);
    await two.close();
  });
  await check('two windows racing for the last piece store it once',async()=>{
    const {r,one,acct,order,parts:[[a]],p}=await prepare('race'),two=await new Client(acct,r.token).connect();clients.push(two);await two.tp(p.x,p.y);
    give(acct,{[a]:1});const from=one.events.length,fromTwo=two.events.length;
    one.send({t:'farm',op:'order-deposit',id:order.id,rid:rid(),items:{[a]:1}});two.send({t:'farm',op:'order-deposit',id:order.id,rid:rid(),items:{[a]:1}});
    await one.wait(m=>m.t==='toast',from);await two.wait(m=>m.t==='toast',fromTwo);
    assert.equal(sum(box(acct,order.id),a),1);assert.equal(sum(bag(acct),a),0);
    await two.close();
  });
  await check('the same request id from two windows runs once',async()=>{
    const {r,one,acct,order,parts:[[a]],p}=await prepare('samerid'),two=await new Client(acct,r.token).connect();clients.push(two);await two.tp(p.x,p.y);
    give(acct,{[a]:3});const request=rid(),from=one.events.length,fromTwo=two.events.length;
    one.send({t:'farm',op:'order-deposit',id:order.id,rid:request,items:{[a]:1}});two.send({t:'farm',op:'order-deposit',id:order.id,rid:request,items:{[a]:1}});
    await one.wait(m=>m.t==='toast',from);await two.wait(m=>m.t==='toast',fromTwo);
    assert.equal(sum(box(acct,order.id),a),1);assert.equal(sum(bag(acct),a),2);
    await two.close();
  });
  await check('reach is judged from the server position and a claimed one is ignored',async()=>{
    const {one,acct,order,parts:[[a,na]],p}=await prepare('range');give(acct,{[a]:na});
    await one.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);
    for(const op of ['order-deposit','order-withdraw','order-deliver'])assert.match(await one.op(op,{id:order.id,x:p.x,y:p.y,pos:{x:p.x,y:p.y}}),/采购台/);
    assert.deepEqual(box(acct,order.id),{});assert.equal(bag(acct)[a],na);
    await one.tp(p.x,p.y);assert.match(await one.op('order-deposit',{id:order.id}),/已存入/);
  });
  await check('a socket dropped right after a deposit loses nothing and the retry changes nothing',async()=>{
    const {r,one,acct,order,parts:[[a,na]],p}=await prepare('drop');give(acct,{[a]:na});
    const request=rid();one.send({t:'farm',op:'order-deposit',id:order.id,rid:request,items:{[a]:1}});await one.close();await pause(300);
    assert.equal(sum(box(acct,order.id),a)+sum(bag(acct),a),na);
    const back=await new Client(acct,r.token).connect();clients.push(back);await back.tp(p.x,p.y);
    const kept=box(acct,order.id);assert.deepEqual(back.self.farmOrders!.active[0].box??{},kept);
    const before=bag(acct);back.send({t:'farm',op:'order-deposit',id:order.id,rid:request,items:{[a]:1}});await pause(300);
    assert.equal(sum(box(acct,order.id),a)+sum(bag(acct),a),na);
    if(sum(kept,a))assert.deepEqual(bag(acct),before,'the request had already run');
    await back.close();
  });
  await check('the settling deposit pays once, empties the box and leaves the order list in every window',async()=>{
    const {r,one,acct,order,parts:[[a,na],[b,nb]],p}=await prepare('settle'),two=await new Client(acct,r.token).connect();clients.push(two);await two.tp(p.x,p.y);
    const gold=farmQualityItem(a,'gold');give(acct,{[gold]:1,[a]:na-1,[b]:nb});const before=coins(acct),from=two.events.length;
    const text=await one.op('order-deposit',{id:order.id});assert.match(text,/已交付/);assert.match(text,/品质加价2/);
    assert.equal(coins(acct),before+order.coins+2);assert.equal(status(acct,order.id),'done');assert.deepEqual(box(acct,order.id),{});
    const m=await two.wait(e=>e.t==='self'&&!e.s?.farmOrders?.active.length&&e.s?.coins===before+order.coins+2,from);
    assert(m.t==='self'&&m.s!.farmOrders!.completedToday===1);
    assert.match(await one.op('order-deposit',{id:order.id}),/不在进行中/);assert.equal(coins(acct),before+order.coins+2);
    await two.close();
  });
  await check('withdraw returns each quality and cancel from the far side of campus refunds what is left',async()=>{
    const {one,acct,order,parts:[[a,na]]}=await prepare('refund'),gold=farmQualityItem(a,'gold');give(acct,{[gold]:1,[a]:na-2});const start=bag(acct);
    assert.match(await one.op('order-deposit',{id:order.id}),/已存入/);assert.match(await one.op('order-withdraw',{id:order.id}),/原样退回/);assert.deepEqual(bag(acct),start);assert.equal(status(acct,order.id),'active');
    assert.match(await one.op('order-deposit',{id:order.id}),/已存入/);await one.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);
    assert.match(await one.op('order-cancel',{id:order.id}),/原样退回/);assert.deepEqual(bag(acct),start);assert.deepEqual(box(acct,order.id),{});assert.equal(status(acct,order.id),'cancelled');
  });
  await check('another account cannot reach this box, even standing at the counter',async()=>{
    const {acct,one,order,parts:[[a,na]],p}=await prepare('owner'),other=register('stranger'),stranger=await new Client(other.account.id,other.token).connect();clients.push(stranger);
    await claim(stranger);await stranger.tp(p.x,p.y);give(acct,{[a]:na});give(other.account.id,{[a]:na});
    assert.match(await one.op('order-deposit',{id:order.id,items:{[a]:1}}),/已存入/);
    for(const op of ['order-deposit','order-withdraw','order-cancel','order-deliver'])assert.match(await stranger.op(op,{id:order.id}),/不在进行中/);
    assert.deepEqual(box(acct,order.id),{[a]:1});assert.equal(bag(other.account.id)[a],na);
    await stranger.close();
  });
  await check('a guest and an account that never claimed tools get a reason and no box',async()=>{
    const guest=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`),events:ServerMsg[]=[];guest.on('message',(d,binary)=>{if(!binary)events.push(JSON.parse(String(d)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{guest.once('open',yes);guest.once('error',no);});guest.send(JSON.stringify({t:'hello',x:FARM_AREA.gate.x,y:FARM_AREA.gate.y,line:1}));await pause(400);
    guest.send(JSON.stringify({t:'farm',op:'order-deposit',id:'x',rid:rid()}));await pause(300);
    assert(events.some(e=>e.t==='toast'&&/登录/.test(e.text)));guest.close();
    const r=register('nofarm'),raw=await new Client(r.account.id,r.token).connect();clients.push(raw);
    assert.match(await raw.op('order-deposit',{id:'x'}),/领取农具/);
    assert.equal((store.db.prepare('select count(*) n from farm_order_boxes where acct=?').get(r.account.id) as {n:number}).n,0);
    await raw.close();
  });
  await check('a flood of deposits stays conserved and the socket keeps answering',async()=>{
    const {one,acct,order,parts:[[a,na]]}=await prepare('flood');give(acct,{[a]:na});
    for(let i=0;i<80;i++)one.send({t:'farm',op:'order-deposit',id:order.id,rid:rid(),items:{[a]:1}});
    await pause(800);
    assert.equal(sum(box(acct,order.id),a)+sum(bag(acct),a),na);assert(sum(box(acct,order.id),a)<=na);
    await pause(300);assert.match(await one.op('order-withdraw',{id:order.id}),/原样退回/);assert.equal(bag(acct)[a],na);
  });
  console.log(`${groups} order box WebSocket groups passed`);
}finally{
  for(const c of clients)await c.close();
  const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();
  assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-order-box-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
