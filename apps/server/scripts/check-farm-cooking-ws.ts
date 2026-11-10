/** 上灶 over real sockets: its own server and temporary SQLite, disposable accounts, positions held by the server, real time. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_COOK_METHODS,FARM_COOK_STATION,farmCookInput,farmCookMethod,farmCookOrder,farmCookRecipe,farmCookZone,
  type FarmCookReply,type FarmCookView,type FarmRecipe,type SelfState,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-cooking-ws-')),file=join(dir,'test.db'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
let log='',failure:Error|undefined,seq=0,groups=0;const clients:Client[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`ckw_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{failure=e;});
const SALAD=farmCookRecipe('salad')!,RICE=farmCookRecipe('pineapple_rice')!;

class Client{
  ws!:WebSocket;events:ServerMsg[]=[];last=0;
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
    while(Date.now()<end){const hit=this.events.slice(from).find(test);if(hit)return hit;await pause(10);}
    throw Error(`timeout on ${this.acct}; recent ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);
  }
  get self():SelfState{const m=[...this.events].reverse().find(e=>e.t==='self');assert(m&&m.t==='self'&&m.s);return m.s;}
  /** Sends one cooking request, no faster than a person taps (the server throttles at 100 ms), and waits for its echoed id. */
  async cook(fields:Record<string,unknown>,id=rid()){
    while(Date.now()-this.last<110)await pause(5);
    this.last=Date.now();this.send({t:'farmCook',rid:id,...fields});
    return await this.wait(m=>m.t==='farmCook'&&m.rid===id) as FarmCookReply;
  }
  async state(test:(s:SelfState)=>boolean,from=this.events.length){const m=await this.wait(e=>e.t==='self'&&!!e.s&&test(e.s),from);assert(m.t==='self'&&m.s);return m.s;}
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(320);}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`ckw_${tag}_${nonce}`,randomUUID(),`上灶${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const setBag=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(items),acct);
const rounds=(acct:number,recipe:string)=>(store.db.prepare('select rounds from farm_cook_mastery where acct=? and recipe=?').get(acct,recipe) as {rounds:number}|undefined)?.rounds??0;
const check=async(name:string,run:()=>Promise<void>)=>{await run();groups++;console.log(`PASS ${name}`);};
const claim=async(c:Client)=>{
  await c.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);c.send({t:'farm',op:'claim',rid:rid()});
  const end=Date.now()+8000;
  while(!store.db.prepare('select 1 from farm_accounts where acct=? and claimed=1').get(c.acct)){assert(Date.now()<end,`claim timed out for ${c.acct}`);await pause(30);}
};
/** A fresh account with tools, the recipe's ingredients and nothing else, standing at the prep bench. */
const prepare=async(tag:string,recipe:FarmRecipe,batch=1)=>{
  const r=register(tag),one=await new Client(r.account.id,r.token).connect(),acct=r.account.id;clients.push(one);
  await claim(one);setBag(acct,farmCookInput(recipe,batch));await one.tp(FARM_COOK_STATION.x,FARM_COOK_STATION.y);
  return {r,one,acct};
};
const pot=(c:Client)=>c.self.farmCook?.active as FarmCookView;
/** Waits on the real clock until the needle is in the middle of the zone, then taps with the elapsed time it saw. */
const tapHeat=async(c:Client,s:FarmCookView)=>{
  const method=farmCookMethod(farmCookRecipe(s.recipe)!),z=farmCookZone(s.id,s.attempt,'heat',method),e=Math.round((z.from+z.to)/2*FARM_COOK_METHODS[method].heat.sweepMs);
  while(Date.now()<s.stepAt+e)await pause(2);
  return c.cook({op:'heat',session:s.id,elapsed:e});
};
const holdPlate=async(c:Client,s:FarmCookView,id?:string)=>{
  const method=farmCookMethod(farmCookRecipe(s.recipe)!),z=farmCookZone(s.id,s.attempt,'plate',method),hold=Math.round((z.from+z.to)/2*FARM_COOK_METHODS[method].plate.fillMs);
  while(Date.now()<s.stepAt+hold)await pause(2);
  return c.cook({op:'plate',session:s.id,hold},id);
};
const fresh=async(c:Client,test:(s:FarmCookView|null)=>boolean)=>(await c.state(s=>test(s.farmCook?.active??null),0)).farmCook!.active as FarmCookView;

try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!failure&&server.exitCode===null)await pause(30);assert(!failure);assert(log.includes('[server] '),log);

  await check('a whole round on the real clock: every step echoes its id, both windows follow, the bag moves once',async()=>{
    const {r,one,acct}=await prepare('round',RICE),two=await new Client(acct,r.token).connect();clients.push(two);
    const begin=await one.cook({op:'begin',recipe:RICE.id,batch:1});assert(begin.accepted,begin.reason);assert.equal(begin.effect?.kind,'begin');
    let s=await fresh(two,a=>a?.recipe===RICE.id);assert.deepEqual(bag(acct),farmCookInput(RICE,1));
    for(const item of farmCookOrder(RICE)){const out=await one.cook({op:'pick',session:s.id,item});assert(out.accepted,out.reason);}
    s=await fresh(one,a=>a?.step==='heat');
    const heat=await tapHeat(one,s);assert(heat.accepted,heat.reason);
    s=await fresh(one,a=>a?.step==='plate');assert.deepEqual(bag(acct),farmCookInput(RICE,1),'still nothing taken');
    const from=two.events.length,done=await holdPlate(one,s);assert(done.accepted,done.reason);
    assert.equal(done.effect?.kind,'done');assert.equal(done.effect?.grade,'优');assert.equal(done.effect?.count,RICE.count+1);
    assert.deepEqual(bag(acct),{[RICE.output]:RICE.count+1});assert.equal(rounds(acct,RICE.id),1);
    const after=await two.state(x=>!x.farmCook?.active&&x.farmCook?.mastery[RICE.id]===1,from);assert.equal(after.farmCook!.bonusToday,1);
    await two.close();
  });

  await check('the same plate sent twice in a row pays once',async()=>{
    const {one,acct}=await prepare('double',SALAD);
    assert((await one.cook({op:'begin',recipe:SALAD.id,batch:1})).accepted);
    let s=await fresh(one,a=>a?.step==='heat');assert((await tapHeat(one,s)).accepted);s=await fresh(one,a=>a?.step==='plate');
    const method=farmCookMethod(SALAD),z=farmCookZone(s.id,s.attempt,'plate',method),hold=Math.round((z.from+z.to)/2*FARM_COOK_METHODS[method].plate.fillMs),id=rid();
    while(Date.now()<s.stepAt+hold)await pause(2);
    one.send({t:'farmCook',rid:id,op:'plate',session:s.id,hold});one.send({t:'farmCook',rid:id,op:'plate',session:s.id,hold});
    await pause(400);
    const replies=one.events.filter(m=>m.t==='farmCook'&&m.rid===id) as FarmCookReply[];assert.equal(replies.length,2);
    assert.equal(replies.filter(m=>m.effect?.kind==='done').length,1);
    assert.deepEqual(bag(acct),{[SALAD.output]:SALAD.count+1});assert.equal(rounds(acct,SALAD.id),1);
  });

  await check('two windows lighting the stove together: the later pot wins and the other window is told',async()=>{
    const {r,one,acct}=await prepare('race',SALAD),two=await new Client(acct,r.token).connect();clients.push(two);await two.tp(FARM_COOK_STATION.x,FARM_COOK_STATION.y);
    const [a,b]=await Promise.all([one.cook({op:'begin',recipe:SALAD.id,batch:1}),pause(120).then(()=>two.cook({op:'begin',recipe:SALAD.id,batch:1}))]);
    assert(a.accepted&&b.accepted);assert.match(b.effect!.sub!,/上一锅已作废/);
    const live=(store.db.prepare('select id from farm_cook_sessions where acct=?').get(acct) as {id:string}).id;
    const stale=one.events.filter(m=>m.t==='self'&&m.s?.farmCook?.active).map(m=>m.t==='self'&&m.s!.farmCook!.active!.id).find(id=>id!==live)!;
    assert(stale,'window one saw its own pot first');
    assert.match((await one.cook({op:'heat',session:stale,elapsed:10})).reason!,/另一个窗口/);
    assert.match((await one.cook({op:'cancel',session:stale})).reason!,/已经结束/);
    assert.equal((store.db.prepare('select id from farm_cook_sessions where acct=?').get(acct) as {id:string}).id,live);
    assert.deepEqual(bag(acct),farmCookInput(SALAD,1));
    await two.close();
  });

  await check('reach is judged from the server position; walking off keeps the pot, cancel takes nothing',async()=>{
    const {one,acct}=await prepare('range',RICE);
    await one.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);
    assert.match((await one.cook({op:'begin',recipe:RICE.id,batch:1,x:FARM_COOK_STATION.x,y:FARM_COOK_STATION.y})).reason!,/料理桌/);
    await one.tp(FARM_COOK_STATION.x,FARM_COOK_STATION.y);assert((await one.cook({op:'begin',recipe:RICE.id,batch:1})).accepted);
    const s=await fresh(one,a=>!!a);await one.tp(499,124);
    assert.match((await one.cook({op:'pick',session:s.id,item:'farm_oil'})).reason!,/回到料理桌/);
    const cancel=await one.cook({op:'cancel',session:s.id});assert(cancel.accepted);assert.equal(cancel.effect?.kind,'cancel');
    assert.deepEqual(bag(acct),farmCookInput(RICE,1));await fresh(one,a=>a===null);
  });

  await check('a socket dropped mid-round loses nothing; the pot can be replaced after reconnecting',async()=>{
    const {r,one,acct}=await prepare('drop',RICE);
    assert((await one.cook({op:'begin',recipe:RICE.id,batch:1})).accepted);const s=await fresh(one,a=>!!a);
    one.send({t:'farmCook',rid:rid(),op:'pick',session:s.id,item:'farm_oil'});await one.close();await pause(300);
    assert.deepEqual(bag(acct),farmCookInput(RICE,1));
    const back=await new Client(acct,r.token).connect();clients.push(back);await back.tp(FARM_COOK_STATION.x,FARM_COOK_STATION.y);
    assert.equal(back.self.farmCook?.active?.id,s.id,'the pot is still there for two minutes');
    const again=await back.cook({op:'begin',recipe:RICE.id,batch:1});assert(again.accepted);assert.match(again.effect!.sub!,/上一锅已作废/);
    assert.deepEqual(bag(acct),farmCookInput(RICE,1));await back.close();
  });

  await check('a lag of 300 ms on the real clock is forgiven',async()=>{
    const {one}=await prepare('lag',SALAD);
    assert((await one.cook({op:'begin',recipe:SALAD.id,batch:1})).accepted);const s=await fresh(one,a=>a?.step==='heat');
    const z=farmCookZone(s.id,s.attempt,'heat','mix'),e=Math.round((z.from+z.to)/2*FARM_COOK_METHODS.mix.heat.sweepMs);
    while(Date.now()<s.stepAt+e+300)await pause(2);
    const out=await one.cook({op:'heat',session:s.id,elapsed:e});assert(out.accepted,out.reason);
  });

  await check('a guest and an account without tools get a reason and no pot',async()=>{
    const guest=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`),events:ServerMsg[]=[];guest.on('message',(d,binary)=>{if(!binary)events.push(JSON.parse(String(d)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{guest.once('open',yes);guest.once('error',no);});guest.send(JSON.stringify({t:'hello',x:FARM_AREA.gate.x,y:FARM_AREA.gate.y,line:1}));await pause(400);
    const id=rid();guest.send(JSON.stringify({t:'farmCook',rid:id,op:'begin',recipe:SALAD.id,batch:1}));await pause(300);
    assert(events.some(e=>e.t==='farmCook'&&e.rid===id&&!e.accepted&&/登录/.test(e.reason??'')));guest.close();
    const r=register('nofarm'),raw=await new Client(r.account.id,r.token).connect();clients.push(raw);setBag(r.account.id,farmCookInput(SALAD,1));await raw.tp(FARM_COOK_STATION.x,FARM_COOK_STATION.y);
    assert.match((await raw.cook({op:'begin',recipe:SALAD.id,batch:1})).reason!,/领取农具/);
    assert.equal((store.db.prepare('select count(*) n from farm_cook_sessions where acct=?').get(r.account.id) as {n:number}).n,0);
    await raw.close();
  });

  await check('a flood of requests is throttled, nothing is created, and the socket keeps answering',async()=>{
    const {one,acct}=await prepare('flood',SALAD);
    assert((await one.cook({op:'begin',recipe:SALAD.id,batch:1})).accepted);const s=await fresh(one,a=>!!a);
    for(let i=0;i<60;i++)one.send({t:'farmCook',rid:rid(),op:i%2?'heat':'plate',session:s.id,elapsed:5,hold:5});
    await pause(800);
    assert(one.events.some(m=>m.t==='farmCook'&&/太快/.test(m.reason??'')));
    assert.deepEqual(bag(acct),farmCookInput(SALAD,1));assert.equal(rounds(acct,SALAD.id),0);
    await pause(200);const cancel=await one.cook({op:'cancel',session:(await fresh(one,a=>!!a)).id});assert(cancel.accepted);
  });

  console.log(`${groups} cooking WebSocket groups passed`);
}finally{
  for(const c of clients)await c.close();
  const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();
  assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-cooking-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
