/** Real overview privacy, immediate read/write independence and no-inventory effects on an ephemeral server. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,type ServerMsg,type FarmMessage,type FarmStatsState} from '@cziu/shared';
import {Store} from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-stats-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-stats-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});assert(![8807,5208,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let seq=0,log='',error:Error|undefined;const clients:Client[]=[],accounts:number[]=[],cases:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`statsws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));server.on('error',e=>error=e);
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number|null,readonly token?:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(binary)return;this.events.push(JSON.parse(String(raw)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',...(this.token?{token:this.token}:{}),...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='welcome',0);if(this.acct!==null)await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const x=this.events.slice(from).find(fn);if(x)return x;await pause(15);}throw Error(`Stats WS timeout ${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async stats(fields:Record<string,unknown>={}){await pause(520);const from=this.events.length,request=rid();this.send({t:'farmStats',op:'state',rid:request,...fields});return await this.wait(m=>m.t==='farmStats'&&m.rid===request,from) as FarmStatsState;}
 async tp(x:number,y:number){await pause(310);const from=this.events.length;this.send({t:'tp',x,y});await pause(350);assert(!this.events.slice(from).some(m=>m.t==='fix'));}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`sws_${tag}_${nonce}`,randomUUID(),`概览${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);accounts.push(r.account.id);return r;};
const connect=async(acct:number|null,token?:string)=>{const c=new Client(acct,token);clients.push(c);return c.connect();};
const bag=(a:number)=>{assert(accounts.includes(a));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;};
const give=(a:number,items:Record<string,number>)=>{const b=bag(a);for(const[id,n]of Object.entries(items))b[id]=(b[id]??0)+n;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(b),a);};
const stock=(s:FarmStatsState,item:string)=>s.stock.find(v=>v.item===item);
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log('PASS',name);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
 const aa=register('A'),bb=register('B'),cc=register('C');let a=await connect(aa.account.id,aa.token);const b=await connect(bb.account.id,bb.token),c=await connect(cc.account.id,cc.token),guest=await connect(null);await a.farm('claim');await b.farm('claim');
 store.db.prepare('delete from farm_debris where owner in (?,?)').run(aa.account.id,bb.account.id);store.db.prepare('delete from farm_plots where owner in (?,?)').run(aa.account.id,bb.account.id);give(aa.account.id,{crop_rice:5,fruit_apple_gold:2});give(bb.account.id,{fruit_cherry:19});
 await check('anonymous and unclaimed readers receive account-stamped empty unavailable responses',async()=>{
  const anon=await guest.stats({owner:aa.account.id});assert.equal(anon.acct,null);assert(!anon.available);assert.deepEqual(anon.stock,[]);const newbie=await c.stats();assert.equal(newbie.acct,cc.account.id);assert(!newbie.available);assert.equal(newbie.spaces.field,null);
 });
 await check('claimed public readers receive only their own exact-quality stocks despite forged owner fields',async()=>{
  const s=await a.stats({owner:bb.account.id,acct:bb.account.id});assert(s.available);assert.equal(s.scope,'own');assert.equal(s.acct,aa.account.id);assert.equal(stock(s,'fruit_apple_gold')!.bag,2);assert(!stock(s,'fruit_cherry'));const other=await b.stats({owner:aa.account.id});assert.equal(stock(other,'fruit_cherry')!.bag,19);assert(!stock(other,'fruit_apple_gold'));
 });
 await check('consecutive state reads receive explicit same-rid rate responses and do not affect a mill deposit',async()=>{
  await a.tp(499,132);await pause(520);const first=rid(),second=rid(),deposit=rid(),from=a.events.length;
  // No waiting between the real read and write messages: reading must never consume mutation cooldown.
  a.send({t:'farmStats',op:'state',rid:first});a.send({t:'farmStats',op:'state',rid:second});a.send({t:'farmMill',op:'deposit',item:'crop_rice',quantity:1,rid:deposit});
  const [one,two,stored]=await Promise.all([a.wait(m=>m.t==='farmStats'&&m.rid===first,from),a.wait(m=>m.t==='farmStats'&&m.rid===second,from),a.wait(m=>m.t==='farmMill'&&m.rid===deposit,from)]);assert(one.t==='farmStats'&&one.available);assert(two.t==='farmStats'&&!two.available&&two.retryAfterMs!>0);assert.equal(two.rid,second);assert.deepEqual(two.stock,[]);assert(stored.t==='farmMill'&&stored.accepted);assert.equal(bag(aa.account.id).crop_rice,4);
 });
 await check('own overview works inside a private farm and cannot interfere with immediate ground actions',async()=>{
  await a.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);await a.farm('enter');await pause(520);const read=rid(),write=rid(),from=a.events.length;a.send({t:'farmStats',op:'state',rid:read});a.send({t:'farm',op:'act',tool:'hoe',c:50,r:48,dir:3,rid:write});
  const s=await a.wait(m=>m.t==='farmStats'&&m.rid===read,from);assert(s.t==='farmStats'&&s.available);const tilled=await a.wait(m=>m.t==='farm'&&m.effect?.tool==='hoe',from);assert(tilled.t==='farm');assert(tilled.farm!.plots.some(p=>p.c===50&&p.r===48));await a.farm('leave');
 });
 await check('a visitor in another garden still sees their own stocks before and after relation revocation',async()=>{
  store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(aa.account.id,bb.account.id),Math.max(aa.account.id,bb.account.id),'friend',Date.now());await b.farm('enter',{owner:aa.account.id});const s=await b.stats({owner:aa.account.id});assert(s.available);assert.equal(s.acct,bb.account.id);assert.equal(stock(s,'fruit_cherry')!.bag,19);assert(!stock(s,'fruit_apple_gold'));const from=b.events.length;a.send({t:'relend',acct:bb.account.id});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const after=await b.stats({owner:aa.account.id});assert.equal(after.acct,bb.account.id);assert(!stock(after,'fruit_apple_gold'));
 });
 await check('ready machine and idle hopper overview never consumes extra raw material or collects output',async()=>{
  const now=Date.now();store.db.prepare('insert into farm_facilities(owner,id,kind,c,r,slots) values(?,?,?,?,?,?)').run(aa.account.id,randomUUID(),'hopper',20,20,JSON.stringify([{item:'fruit_apple_gold',count:10}]));store.db.prepare('insert into farm_facilities(owner,id,kind,c,r,slots,job) values(?,?,?,?,?,?,?)').run(aa.account.id,randomUUID(),'dehydrator',20,21,'[]',JSON.stringify({input:'fruit_apple_gold',inputCount:5,source:'bag',output:'farm_dried_apple',count:1,startedAt:now-900000,readyAt:now-1}));
  const before=bag(aa.account.id),s=await a.stats();assert.equal(s.spaces.field!.machines.ready,1);assert.equal(s.spaces.field!.hoppers.waitingOutput,1);assert.equal(stock(s,'farm_dried_apple')!.machineReady,1);assert.equal(stock(s,'fruit_apple_gold')!.hoppers,10);assert.equal(stock(s,'fruit_apple_gold')!.processingInput,0);await a.stats();assert.deepEqual(bag(aa.account.id),before);
 });
 await check('mill completion settles only to output bin and unstarted staged ingredients remain staged',async()=>{
  const now=Date.now();store.db.prepare('update farm_mills set input=?,output=?,batch=? where owner=?').run(JSON.stringify([{item:'crop_rice',count:1}]),'[]',JSON.stringify({id:'stats-due',inputs:[{item:'crop_beet_gold',count:2}],outputs:[{item:'farm_sugar',count:6}],startedAt:now-900000,readyAt:now-1}),aa.account.id);const before=bag(aa.account.id),s=await a.stats();assert.equal(s.mill!.state,'idle');assert.equal(stock(s,'farm_sugar')!.millOutput,6);assert.equal(stock(s,'crop_rice')!.millInput,1);assert.equal(stock(s,'farm_sugar')!.bag,0);assert(!stock(s,'crop_beet_gold'));assert.deepEqual(bag(aa.account.id),before);
 });
 await check('same-account second windows and reconnects preserve counts without allocating a new personal farm',async()=>{
  const before=await a.stats(),twin=await connect(aa.account.id,aa.token),copy=await twin.stats();assert.deepEqual(copy.stock,before.stock);assert.deepEqual(copy.spaces,before.spaces);await twin.close();await a.close();a=await connect(aa.account.id,aa.token);const restored=await a.stats();assert.deepEqual(restored.stock,before.stock);assert.deepEqual(restored.mill,before.mill);assert.equal((store.db.prepare('select count(*) n from farm_accounts where acct=?').get(aa.account.id) as {n:number}).n,1);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'stats-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Temporary localhost server and disposable database; preview services and real accounts untouched.','Machine deadlines, stored ingredients and mill due batch are controlled fixtures; reads and inventory comparisons use real WebSocket transport.','Does not certify client overview rendering, mobile layout, student retention or production concurrency.']},null,2));
}catch(e){mkdirSync(out,{recursive:true});writeFileSync(join(out,'stats-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:e instanceof Error?e.message:String(e)},null,2));throw e;}
finally{for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',yes);});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-stats-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
