/** New-crop transactions over actual sockets; only this script's temporary store and accounts are touched. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,rmSync,writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join,resolve,sep,basename } from 'node:path';
import WebSocket from 'ws';
import { FARM_CROP_BY_ID,FARM_STARTER_CROP_IDS,FARM_FACILITIES,FARM_RECIPES,FARM_XP_LEVELS,FARM_GREENHOUSE,ITEM_BY_ID,encodeMove,farmCalendar,farmCropVariants,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-crops-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-crops-20261107');
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file),nonce=randomUUID().slice(0,7),clients:Client[]=[],cases:string[]=[],owned:number[]=[];store.db.exec('pragma busy_timeout=5000');
let seq=0,serverLog='',serverFailure:Error|undefined;
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`cws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.on('error',e=>{serverFailure=e;});server.stdout.on('data',d=>{serverLog+=String(d);});server.stderr.on('data',d=>{serverLog+=String(d);});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];x=231;y=212;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='warp'||m.t==='fix'||m.t==='welcome'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(test:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const m=this.events.slice(from).find(test);if(m)return m;await pause(15);}throw Error(`Timeout acct${this.acct}: ${this.events.slice(-7).map(m=>m.t==='toast'?m.text:m.t).join(', ')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(400);}
 async walk(x:number,y:number){for(let i=0;i<600&&Math.hypot(this.x-x,this.y-y)>.05;i++){const dx=x-this.x,dy=y-this.y,len=Math.hypot(dx,dy),step=Math.min(.62,len);this.x+=dx/len*step;this.y+=dy/len*step;this.ws.send(encodeMove(this.x,this.y,Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3));await pause(95);}assert(Math.hypot(this.x-x,this.y-y)<.1,`did not reach ${x},${y}: ${this.x},${this.y}`);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`cws_${tag}_${nonce}`,randomUUID(),`新种${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);owned.push(r.account.id);return r;};
const raw=(a:number)=>{assert(owned.includes(a));const row=store.db.prepare('select coins,bag from accounts where id=?').get(a) as {coins:number;bag:string};return {...row,bag:JSON.parse(row.bag) as Record<string,number>};};
const give=(a:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(a).bag,...items}),a);
const total=(a:number,base:string)=>farmCropVariants(base).reduce((n,id)=>n+(raw(a).bag[id]??0),0);
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const end=Date.now()+15000;while(!serverLog.includes('[server] ')&&Date.now()<end&&!serverFailure&&server.exitCode===null)await pause(25);assert(!serverFailure);assert(serverLog.includes('[server] '),serverLog);
 const aa=reg('A'),bb=reg('B');let a=await new Client(aa.account.id,aa.token).connect();const b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.farm('claim');await b.farm('claim');
 store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);
 await check('starter contents and actual seed purchases preserve old grants and exact new-seed costs',async()=>{
  for(const id of FARM_STARTER_CROP_IDS)assert.equal(raw(a.acct).bag[FARM_CROP_BY_ID[id].seed],id==='cabbage'?8:4);
  const before=raw(a.acct).coins;await a.tp(403,122);
  for(const crop of ['corn','strawberry','pumpkin']){assert.equal(raw(a.acct).bag[`seed_${crop}`]??0,0);const request=rid();await a.farm('buy',{crop,quantity:1,rid:request});await a.farm('buy',{crop,quantity:1,rid:request});assert.equal(raw(a.acct).bag[`seed_${crop}`],1);}
  assert.equal(raw(a.acct).coins,before-12);await a.tp(231,212);const prior=raw(a.acct);await a.farm('buy',{crop:'corn',quantity:1});assert.deepEqual(raw(a.acct),prior);
 });
 await check('outdoor new seeds obey the active season and rejected planting keeps seeds',async()=>{
  await a.farm('enter');const s=await a.farm('act',{tool:'hoe',c:50,r:48,dir:0});assert(s.farm!.plots.some(p=>p.c===50&&p.r===48));
  const crop=['corn','strawberry','pumpkin'].find(id=>!FARM_CROP_BY_ID[id].seasons.includes(farmCalendar(Date.now()).season))!,before=raw(a.acct).bag[`seed_${crop}`];await a.farm('act',{tool:'seed',crop,c:50,r:48,dir:0});assert.equal(raw(a.acct).bag[`seed_${crop}`],before);const state=await a.farm('state');assert.equal(state.farm!.plots.find(p=>p.c===50&&p.r===48)!.crop,null);
 });
 await check('the real greenhouse door leads to three new indoor crops regardless of outdoor season',async()=>{
  store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);await a.walk(FARM_GREENHOUSE.door.x,208);await a.walk(FARM_GREENHOUSE.door.x,FARM_GREENHOUSE.door.y);let s=await a.farm('greenhouse-enter');assert.equal(s.farm!.space,'greenhouse');await a.walk(340,128);
  for(const [i,crop]of ['corn','strawberry','pumpkin'].entries()){const c=104+i;await a.farm('act',{tool:'hoe',c,r:8,dir:3});s=await a.farm('act',{tool:'seed',crop,c,r:8,dir:3});assert.equal(s.farm!.plots.find(p=>p.c===c&&p.r===8)!.crop,crop);s=await a.farm('act',{tool:'water',c,r:8,dir:3});assert((s.farm!.plots.find(p=>p.c===c&&p.r===8)!.moistUntil??0)>Date.now());assert.equal(raw(a.acct).bag[`seed_${crop}`]??0,0);}
 });
 await check('actual harvest transactions distinguish regrowing corn and strawberries from single-harvest pumpkin',async()=>{
  // Only these test-owned growing records are advanced; the real server still validates harvest and grants.
  store.db.prepare('update farm_plots set growth_ms=growth_target_ms,ready_at=?,growth_at=? where owner=? and r=8 and c between 104 and 106').run(Date.now()-1,Date.now()-1,a.acct);
  for(const [i,crop]of ['corn','strawberry','pumpkin'].entries()){const c=104+i,before=total(a.acct,`crop_${crop}`),request=rid();let s=await a.farm('act',{tool:'harvest',c,r:8,dir:3,rid:request});await a.farm('act',{tool:'harvest',c,r:8,dir:3,rid:request});assert.equal(total(a.acct,`crop_${crop}`)-before,FARM_CROP_BY_ID[crop].yield);const p=s.farm!.plots.find(p=>p.c===c&&p.r===8)!;assert.equal(p.crop,crop==='pumpkin'?null:crop);assert.equal(p.harvestCount,1);s=await a.farm('act',{tool:'harvest',c,r:8,dir:3});assert.equal(total(a.acct,`crop_${crop}`)-before,FARM_CROP_BY_ID[crop].yield);}
 });
 await check('reconnect retains new crop identities, harvest cycles and indoor space',async()=>{
  const s=await a.farm('state'),before=s.farm!.plots.map(p=>({c:p.c,r:p.r,crop:p.crop,cycle:p.cycle,harvestCount:p.harvestCount}));await a.close();await pause(200);a=await new Client(aa.account.id,aa.token).connect();clients.push(a);const restored=await a.farm('state');assert.equal(restored.farm!.space,'greenhouse');assert.deepEqual(restored.farm!.plots.map(p=>({c:p.c,r:p.r,crop:p.crop,cycle:p.cycle,harvestCount:p.harvestCount})),before);
 });
 await check('actual preserve and seed machines accept new produce and never turn strawberries into pickles',async()=>{
  give(a.acct,{farm_preserves_jar:1,farm_seed_maker:1,crop_strawberry_gold:2});await a.farm('facility-place',{kind:'preserves_jar',c:104,r:9});await a.farm('facility-place',{kind:'seed_maker',c:106,r:9});
  let s=await a.farm('machine-start',{c:104,r:9,crop:'strawberry'});const jam=s.farm!.facilities!.find(f=>f.c===104&&f.r===9)!.job!;assert.equal(jam.output,'farm_jam_strawberry');assert.equal(jam.readyAt-jam.startedAt,FARM_FACILITIES.preserves_jar.minutes*60000);await a.farm('machine-collect',{c:104,r:9});assert.equal(raw(a.acct).bag.farm_jam_strawberry??0,0);
  s=await a.farm('machine-start',{c:106,r:9,crop:'strawberry'});const seed=s.farm!.facilities!.find(f=>f.c===106&&f.r===9)!.job!;assert.equal(seed.output,'seed_strawberry');assert.equal(seed.readyAt-seed.startedAt,60000);
  for(const f of s.farm!.facilities!)store.db.prepare('update farm_facilities set job=? where owner=? and id=?').run(JSON.stringify({...f.job,readyAt:Date.now()-1}),a.acct,f.id);
  const beforeSeed=raw(a.acct).bag.seed_strawberry??0;const request=rid();await a.farm('machine-collect',{c:104,r:9,rid:request});await a.farm('machine-collect',{c:104,r:9,rid:request});await a.farm('machine-collect',{c:106,r:9});assert.equal(raw(a.acct).bag.farm_jam_strawberry,2);assert.equal(raw(a.acct).bag.seed_strawberry,beforeSeed+3);assert.equal(raw(a.acct).bag.farm_pickle_strawberry??0,0);
 });
 await check('new food recipes consume real inventory once at the processing shop',async()=>{
  await a.farm('leave');await a.tp(499,122);give(a.acct,{crop_potato:1});
  for(const id of ['corn_cup','berry_bowl','pumpkin_soup']){const def=FARM_RECIPES.find(r=>r.id===id)!,before=Object.fromEntries(Object.keys(def.input).map(item=>[item,total(a.acct,item)])),request=rid();await a.farm('cook',{recipe:id,rid:request});await a.farm('cook',{recipe:id,rid:request});for(const [item,n]of Object.entries(def.input))assert.equal(total(a.acct,item),before[item]-n);assert.equal(raw(a.acct).bag[def.output],def.count);}
 });
 await check('daily offers use registered outputs and already accepted requirements remain frozen through level change',async()=>{
  let s=await a.farm('state');const order=s.orders!.offers[1];await a.farm('order-accept',{id:order.id});s=await a.farm('state');const accepted=s.orders!.active.find(o=>o.id===order.id)!;store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[4],a.acct);s=await a.farm('state');assert.deepEqual(s.orders!.active.find(o=>o.id===order.id),accepted);for(const offer of s.orders!.offers)for(const id of Object.keys(offer.input))assert(ITEM_BY_ID[id]);const again=await a.farm('state');assert.deepEqual(again.orders!.offers,s.orders!.offers);
  const inputs=Object.fromEntries(Object.entries(accepted.input).map(([id,n])=>[`${id}_silver`,n]));give(a.acct,inputs);await a.tp(539,557);const before=raw(a.acct).coins,request=rid();await a.farm('order-deliver',{id:accepted.id,rid:request});await a.farm('order-deliver',{id:accepted.id,rid:request});assert(raw(a.acct).coins>=before+accepted.coins);assert.equal((await a.farm('state')).orders!.active.length,0);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'crops-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Temporary server, DB and fresh accounts; no existing preview or production data touched.','Greenhouse ownership and machines were injected for focused transport checks; seeds were purchased with normal starter money.','Only test-owned crop growth and machine deadlines were advanced. These are not real 80–180 minute crop or 1–5 minute production waits.','Season boundaries, fertilizer and all catalogue qualities are covered by the controlled-clock DB suite.']},null,2),'utf8');console.log(`${cases.length} crop expansion WebSocket groups passed`);
}finally{for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-crops-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
