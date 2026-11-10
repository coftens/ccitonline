/** M1 production server + WebSockets. Raw setup and accelerated elapsed time are explicit fixtures. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_XP_LEVELS,FARM_MUSHROOM_LOG_RULES,FARM_DELIVERY_POINTS,type FarmMessage,type FarmShareState,type ServerMsg,type FarmFacility,type FarmProductionJob} from '@cziu/shared';
import {Store} from '../src/store';
const out=resolve('output/mushroom-log-20261109'),dir=mkdtempSync(join(tmpdir(),'cziu-mushroom-transport-')),file=join(dir,'test.db'),nonce=randomUUID().slice(0,8),store=new Store(file);
store.db.exec('pragma busy_timeout=5000');
const port=await new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
assert(![5208,8807,5222,5223,5224,8787,8823].includes(port));
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),cases:string[]=[],clients:Client[]=[];let log='',sequence=0;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'absent-roster.json'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));
class Client {
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number,readonly token:string){}
 async open(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(d,b)=>{if(!b)this.events.push(JSON.parse(String(d)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(predicate:(m:ServerMsg)=>boolean,from:number){const end=Date.now()+8000;while(Date.now()<end){const m=this.events.slice(from).find(predicate);if(m)return m;await pause(20);}throw Error('Mushroom WS timeout: '+this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(','));}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:`m1_ws_${nonce}_${++sequence}`,...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async share(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length,rid=`m1_share_${nonce}_${++sequence}`;this.send({t:'farmShare',op,rid,...fields});return await this.wait(m=>m.t==='farmShare'&&m.rid===rid,from) as FarmShareState;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(560);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(name:string)=>{const r=store.register(`m1_${name}_${nonce}`,randomUUID(),`菌${name}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const connect=async(r:ReturnType<typeof register>)=>{const c=new Client(r.account.id,r.token);clients.push(c);return c.open();};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const xp=(a:number)=>(store.db.prepare('select xp from farm_accounts where acct=?').get(a) as {xp:number}).xp;
const coins=(a:number)=>(store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins;
const logAt=(m:FarmMessage)=>m.farm!.facilities!.find(f=>f.kind==='mushroom_log')!;
const ready=(a:number)=>{const row=store.db.prepare('select id,batch_id,ready_at from farm_mushroom_logs where owner=?').get(a) as {id:string;batch_id:string;ready_at:number};assert(row&&!row.ready_at);store.db.prepare('update farm_mushroom_logs set progress_ms=?,at=? where owner=? and id=? and batch_id=?').run(FARM_MUSHROOM_LOG_RULES.workMs-1000,Date.now()-2000,a,row.id,row.batch_id);};
const collect=async(a:Client,f:FarmFacility,fields:Record<string,unknown>={})=>a.farm('mushroom-log-collect',{id:f.id,c:f.c,r:f.r,expectedBatchId:f.mushroomLog!.batchId,...fields});
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log('PASS '+name);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&server.exitCode===null)await pause(40);assert(log.includes('[server] '),'isolated production server did not start');
 const aa=register('owner'),bb=register('friend');let a=await connect(aa);const b=await connect(bb);
 for(const c of [a,b]){await c.farm('claim');store.db.prepare('delete from farm_debris where owner=?').run(c.acct);store.db.prepare('delete from farm_plots where owner=?').run(c.acct);}
 store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[4],a.acct);
 store.db.prepare('update accounts set bag=?,inventory_order=? where id=?').run(JSON.stringify({farm_hardwood:10,farm_moss:10,farm_preserves_jar:1}),JSON.stringify(['farm_hardwood','farm_moss','farm_preserves_jar']),a.acct);
 store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 await check('real shop crafting consumes ten hardwood and moss once then actual field placement starts a hidden-output batch',async()=>{
  await a.tp(451,122);const money=coins(a.acct),rid=`m1_craft_${nonce}`;await a.farm('facility-buy',{kind:'mushroom_log',rid});assert.equal(bag(a.acct).farm_mushroom_log,1);assert.equal(bag(a.acct).farm_hardwood??0,0);assert.equal(bag(a.acct).farm_moss??0,0);assert.equal(coins(a.acct),money);await a.farm('facility-buy',{kind:'mushroom_log',rid});assert.equal(bag(a.acct).farm_mushroom_log,1);
  await a.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);await a.farm('enter');const m=await a.farm('facility-place',{kind:'mushroom_log',c:51,r:47}),f=logAt(m);assert(f&&f.mushroomLog?.status==='working');assert.equal(f.mushroomLog.product,null);assert.equal(f.mushroomLog.requiredMs,14400000);assert.equal(bag(a.acct).farm_mushroom_log??0,0);
 });
 await check('visitor packets reveal readiness only and cannot collect or recover the owner batch',async()=>{
  ready(a.acct);const own=logAt(await a.farm('state'));assert.equal(own.mushroomLog!.status,'ready');await b.farm('enter',{owner:a.acct});const guest=logAt(await b.farm('state'));assert.equal(guest.mushroomLog,undefined);assert.deepEqual(guest.mushroomLogAppearance,{status:'ready'});
  const before=bag(a.acct);await collect(b,own);await b.farm('mushroom-log-pick',{id:own.id,c:51,r:47,expectedBatchId:own.mushroomLog!.batchId,discardProgress:true});assert.deepEqual(bag(a.acct),before);assert.equal(bag(b.acct)[own.mushroomLog!.product!.item]??0,0);
 });
 await check('ripe result survives actual disconnect reconnect and denied recovery then one pickup grants exact output and five XP',async()=>{
  const before=logAt(await a.farm('state'));await a.close();a=await connect(aa);const after=logAt(await a.farm('enter'));assert.deepEqual(after.mushroomLog!.product,before.mushroomLog!.product);assert.equal(after.mushroomLog!.batchId,before.mushroomLog!.batchId);
  await a.farm('mushroom-log-pick',{id:after.id,c:51,r:47,expectedBatchId:after.mushroomLog!.batchId,discardProgress:true});assert.equal(bag(a.acct).farm_mushroom_log??0,0);const oldXP=xp(a.acct),stock=bag(a.acct),rid=`m1_pick_${nonce}`,result=await collect(a,after,{rid}),product=after.mushroomLog!.product!;assert.equal(result.effect!.item,product.item);assert.equal(result.effect!.count,product.count);assert.equal(bag(a.acct)[product.item],(stock[product.item]??0)+product.count);assert.equal(xp(a.acct),oldXP+5);assert.notEqual(logAt(result).mushroomLog!.batchId,after.mushroomLog!.batchId);await collect(a,after,{rid});assert.equal(xp(a.acct),oldXP+5);
 });
 await check('real generated batches feed a preserve jar with exact identity while no finished mushroom or pickle is granted',async()=>{
  for(let i=0;i<40&&(bag(a.acct).forage_commonmushroom??0)<4;i++){ready(a.acct);await collect(a,logAt(await a.farm('state')));}
  assert((bag(a.acct).forage_commonmushroom??0)>=4);await a.farm('mushroom-log-pick',{id:logAt(await a.farm('state')).id,c:51,r:47,expectedBatchId:logAt(await a.farm('state')).mushroomLog!.batchId,discardProgress:true});assert.equal(bag(a.acct).farm_mushroom_log,1);
  await a.farm('facility-place',{kind:'preserves_jar',c:51,r:47});const before=bag(a.acct).forage_commonmushroom;const started=await a.farm('machine-start',{c:51,r:47,item:'forage_commonmushroom'}),job=started.farm!.facilities!.find(f=>f.kind==='preserves_jar')!.job!;assert.equal(bag(a.acct).forage_commonmushroom,before-1);assert.equal(job.output,'farm_pickle_wild_commonmushroom');assert.equal(job.count,2);
  const completed:FarmProductionJob={...job,readyAt:Date.now()-1};store.db.prepare('update farm_facilities set job=? where owner=? and c=51 and r=47').run(JSON.stringify(completed),a.acct);await a.farm('machine-collect',{c:51,r:47});assert.equal(bag(a.acct).farm_pickle_wild_commonmushroom,2);
 });
 await check('actual owner fungi procurement pays once and keeps the shared daily three-order limit',async()=>{
  const m=await a.farm('state'),offer=m.orders!.offers.find(o=>o.tpl==='fungi')!;assert(offer);assert(!Object.keys(offer.input).some(id=>id.startsWith('forage_redmushroom')));await a.farm('order-accept',{id:offer.id});await a.farm('leave');const point=FARM_DELIVERY_POINTS.find(p=>p.place===offer.place)!;await a.tp(point.x,point.y);const before=bag(a.acct),money=coins(a.acct),rid=`m1_delivery_${nonce}`;await a.farm('order-deliver',{id:offer.id,rid});for(const[id,n]of Object.entries(offer.input))assert.equal(bag(a.acct)[id]??0,(before[id]??0)-n);assert.equal(coins(a.acct),money+offer.coins);const replay=await a.farm('order-deliver',{id:offer.id,rid});assert.equal(coins(a.acct),money+offer.coins);assert.equal(replay.orders!.completedToday,1);assert.equal(replay.orders!.limit,3);
 });
 await check('the genuinely processed pickle is shared to a related player and consumed through real use messages',async()=>{
  await b.farm('leave');await a.tp(337,212);await b.tp(337,212);const placed=await a.share('place',{station:'garden',slot:0,item:'farm_pickle_wild_commonmushroom',quantity:1,audience:'relations'});assert(placed.accepted,placed.reason);assert((await b.share('take',{id:placed.mine!.id})).accepted);assert.equal(bag(b.acct).farm_pickle_wild_commonmushroom,1);store.db.prepare('update accounts set hunger=20 where id=?').run(b.acct);await pause(560);const from=b.events.length;b.send({t:'use',item:'farm_pickle_wild_commonmushroom'});await b.wait(m=>m.t==='self',from);assert.equal(bag(b.acct).farm_pickle_wild_commonmushroom??0,0);assert((store.db.prepare('select hunger from accounts where id=?').get(b.acct) as {hunger:number}).hunger>20);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'mushroom-log-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,port,limits:['Disposable real production server, new owner/friend accounts, SQLite and actual WebSockets; no browser rendering or physical phone claim.','Setup fixtures: level4, ten hardwood, ten moss, one preserve jar, cleared placement cells, relation and initial hunger.','Only elapsed production progress/job ready timestamps are accelerated. Batch IDs and random products are never overwritten or selected; no finished mushroom or pickle is granted.','Reconnect uses the actual WebSocket login; database restart persistence is covered separately in the DB suite.','This transport chain uses common mushrooms. Actual tree-generated five-species, drying, cooking and quality procurement are covered by the DB suite.']},null,2),'utf8');console.log(`${cases.length} mushroom log WS groups passed`);
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'mushroom-log-ws-failure.json'),JSON.stringify({cases,error:String(error)},null,2),'utf8');throw error;}
finally{for(const c of clients)await c.close();server.kill();await new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-mushroom-transport-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
