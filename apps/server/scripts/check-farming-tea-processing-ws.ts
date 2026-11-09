/** C02 real transport. --preview keeps a separate browser fixture alive until interrupted. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,type FarmMessage,type FarmShareState,type ServerMsg,type FarmProductionJob} from '@cziu/shared';
import {Store} from '../src/store';

const preview=process.argv.includes('--preview'),out=resolve('output/tea-processing-20261109');
const dir=mkdtempSync(join(tmpdir(),'cziu-tea-transport-')),file=join(dir,'test.db'),nonce=randomUUID().slice(0,8);
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
const allocate=()=>new Promise<number>((yes,no)=>{const server=createServer();server.on('error',no);server.listen(0,'127.0.0.1',()=>{const address=server.address();assert(address&&typeof address!=='string');server.close(()=>yes(address.port));});});
const port=await allocate(),browserPort=await allocate(),fixturePort=await allocate();
assert([port,browserPort,fixturePort].every(p=>![5208,8807,5222,5223,5224,8787].includes(p)));
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),leaf='farm_tea_leaf',pickle='farm_pickle_tea_leaf',cases:string[]=[];
let log='',sequence=0,fixtureServer:ReturnType<typeof createServer>|undefined,vite:ReturnType<typeof spawn>|undefined,stopPreview:(()=>void)|undefined;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'absent-roster.json'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));
const clients:Client[]=[];
class Client {
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number,readonly token:string){}
 async open(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(d,binary)=>{if(!binary)this.events.push(JSON.parse(String(d)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(message:unknown){this.ws.send(JSON.stringify(message));}
 async wait(predicate:(m:ServerMsg)=>boolean,from:number){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(predicate);if(found)return found;await pause(20);}throw Error('Tea WS timeout: '+this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(','));}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:`tea_ws_${nonce}_${++sequence}`,...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async share(op:string,fields:Record<string,unknown>={}){await pause(560);const rid=`tea_ws_share_${nonce}_${++sequence}`,from=this.events.length;this.send({t:'farmShare',op,rid,...fields});return await this.wait(m=>m.t==='farmShare'&&m.rid===rid,from) as FarmShareState;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(560);}
 async eat(){await pause(560);const from=this.events.length;this.send({t:'use',item:pickle});return this.wait(m=>m.t==='self',from);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`t_${tag}_${nonce}`,randomUUID(),`茶${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const open=async(r:ReturnType<typeof register>)=>{const c=new Client(r.account.id,r.token);clients.push(c);return c.open();};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const job=(acct:number)=>JSON.parse((store.db.prepare('select job from farm_facilities where owner=? and c=51 and r=47').get(acct) as {job:string|null})?.job??'null') as FarmProductionJob|null;
const ready=(acct:number)=>{const current=job(acct);assert(current?.output===pickle&&current.input===leaf&&current.count===2);current.readyAt=Date.now()-100;current.startedAt=current.readyAt-300_000;store.db.prepare('update farm_facilities set job=? where owner=? and c=51 and r=47').run(JSON.stringify(current),acct);};
const fixture=async(c:Client)=>{await c.farm('claim');store.db.prepare('delete from farm_debris where owner=?').run(c.acct);store.db.prepare('delete from farm_plots where owner=?').run(c.acct);store.db.prepare('update accounts set bag=?,inventory_order=?,hunger=20 where id=?').run(JSON.stringify({[leaf]:2,farm_preserves_jar:1}),JSON.stringify([leaf,pickle,'farm_preserves_jar']),c.acct);await c.farm('enter');await c.farm('facility-place',{kind:'preserves_jar',c:51,r:47});assert(store.db.prepare("select 1 from farm_facilities where owner=? and c=51 and r=47 and kind='preserves_jar'").get(c.acct));assert(job(c.acct)===null);};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log('PASS '+name);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&server.exitCode===null)await pause(40);assert(log.includes('[server] '),'isolated game server did not start');
 const owner=register('owner'),friend=register('friend'),a=await open(owner),b=await open(friend);
 await fixture(a);await b.farm('claim');store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 await b.farm('enter',{owner:a.acct});
 await check('actual WebSocket exact leaf start deducts one and repeats cannot consume another',async()=>{
  const rid=`tea_repeat_${nonce}`;const result=await a.farm('machine-start',{c:51,r:47,item:leaf,rid});
  assert.equal(bag(a.acct)[leaf],1);assert.equal(job(a.acct)!.readyAt-job(a.acct)!.startedAt,300_000);
  assert.equal(result.farm!.facilities!.find(f=>f.c===51)!.job!.output,pickle);
  await a.farm('machine-start',{c:51,r:47,item:leaf,rid});assert.equal(bag(a.acct)[leaf],1);
 });
 await check('early collect and related visitor collect cannot obtain or reveal the private batch',async()=>{
  await a.farm('machine-collect',{c:51,r:47});assert.equal(bag(a.acct)[pickle]??0,0);
  const guest=await b.farm('machine-collect',{c:51,r:47});assert.equal(guest.farm!.facilities!.find(f=>f.c===51)!.job,undefined);assert.equal(bag(b.acct)[pickle]??0,0);
 });
 await check('elapsed-time fixture produces exactly two via actual collect and replay produces zero',async()=>{
  ready(a.acct);const rid=`tea_collect_${nonce}`,collected=await a.farm('machine-collect',{c:51,r:47,rid});
  assert.equal(collected.effect!.item,pickle);assert.equal(collected.effect!.count,2);assert.equal(bag(a.acct)[pickle],2);assert.equal(job(a.acct),null);
  await a.farm('machine-collect',{c:51,r:47,rid});assert.equal(bag(a.acct)[pickle],2);
 });
 await check('real relation sharing escrows one collected portion and a friend eats it through WebSocket',async()=>{
  await a.farm('leave');await b.farm('leave');await a.tp(337,212);await b.tp(337,212);
  const placed=await a.share('place',{station:'garden',slot:0,item:pickle,quantity:1,audience:'relations'});assert(placed.accepted,placed.reason);assert.equal(bag(a.acct)[pickle],1);
  const taken=await b.share('take',{id:placed.mine!.id});assert(taken.accepted,taken.reason);assert.equal(bag(b.acct)[pickle],1);
  const before=(store.db.prepare('select hunger from accounts where id=?').get(b.acct) as {hunger:number}).hunger;
  // Keep the hunger test below max; unlike the main fixture, the friend started with normal login hunger.
  store.db.prepare('update accounts set hunger=20 where id=?').run(b.acct);
  const ate=await b.eat();assert(ate.t==='self');assert.equal(bag(b.acct)[pickle]??0,0);assert(ate.s!.hunger>41&&ate.s!.hunger<=42);
  assert(before>=0);assert(!(await b.share('take',{id:placed.mine!.id})).accepted);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'tea-processing-ws-report.json'),JSON.stringify({passed:true,cases,groups:cases.length,port,limits:['Separate real production server, real WebSockets and SQLite; new disposable owner/friend accounts.',
  'Two ordinary raw tea leaves, a jar, inventory order, clear placement cells and initial hunger are fixtures; no final tea pickles granted.',
  'Only the existing job timestamps are shortened after checking its recipe and output. No natural five-minute waiting claim.',
  'This transport suite does not render the browser; --preview prepares a separate account for that test.']},null,2),'utf8');
 console.log(`${cases.length} tea processing WS groups passed`);
 if(preview){
  const browserAccount=register('browser'),c=await open(browserAccount);await fixture(c);await c.farm('leave');await c.close();
  vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(browserPort),'--strictPort'],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(port)}});
  let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));
  const viteEnd=Date.now()+15000;while(!viteLog.includes('Local:')&&Date.now()<viteEnd&&vite.exitCode===null)await pause(40);
  assert(viteLog.includes('Local:'),'separate Vite preview did not start');
  fixtureServer=createServer((request,response)=>{
   response.setHeader('Content-Type','application/json');response.setHeader('Cache-Control','no-store');
   if(request.method==='GET'&&request.url==='/session'){response.end(JSON.stringify({token:browserAccount.token,acct:c.acct}));return;}
   if(request.method==='POST'&&request.url==='/ready'){try{ready(c.acct);response.end(JSON.stringify({ok:true}));}catch{response.statusCode=409;response.end(JSON.stringify({ok:false}));}return;}
   if(request.method==='POST'&&request.url==='/stop'){response.end(JSON.stringify({ok:true}));setTimeout(()=>stopPreview?.(),25);return;}
   if(request.method==='GET'&&request.url==='/state'){response.end(JSON.stringify({acct:c.acct,bag:bag(c.acct),job:job(c.acct),hunger:(store.db.prepare('select hunger from accounts where id=?').get(c.acct) as {hunger:number}).hunger}));return;}
   response.statusCode=404;response.end('{}');
  });await new Promise<void>(yes=>fixtureServer!.listen(fixturePort,'127.0.0.1',yes));
  const config={clientUrl:`http://127.0.0.1:${browserPort}/?noreport&teaFixturePort=${fixturePort}`,fixtureUrl:`http://127.0.0.1:${fixturePort}`,acct:c.acct};
  writeFileSync(join(out,'tea-preview.json'),JSON.stringify(config,null,2),'utf8');console.log('TEA_PREVIEW '+JSON.stringify(config));
  await new Promise<void>(yes=>{stopPreview=yes;process.once('SIGINT',yes);process.once('SIGTERM',yes);});
 }
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'tea-processing-ws-failure.json'),JSON.stringify({cases,error:String(error)},null,2),'utf8');throw error;}
finally{
 for(const c of clients)await c.close();if(fixtureServer)await new Promise<void>(yes=>fixtureServer!.close(()=>yes()));
 if(vite) {vite.kill();await new Promise<void>(yes=>{if(vite!.exitCode!==null||vite!.signalCode!==null)yes();else vite!.once('exit',()=>yes());});}
 server.kill();await new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});store.db.close();
 assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-tea-transport-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
