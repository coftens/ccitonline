/** Fruit-tree transport checks against an isolated server and disposable accounts. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {createServer} from 'node:net';
import WebSocket from 'ws';
import {FARM_ORCHARD_RULES,FARM_FRUIT_TREES,FARM_XP_LEVELS,PLAYER_RADIUS,farmSpaceWithDebris,encodeMove,packState,type FarmMessage,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-orchard-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-orchard-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',error:Error|undefined,seq=0;const clients:Client[]=[],cases:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`ows_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{error=e;});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];x=231;y=212;
 constructor(readonly acct:number,readonly token:string){}
 async connect(space?:'greenhouse'){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome'||m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1,...(space?{farm:this.acct,farmSpace:space}:{})});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(fn);if(found)return found;await pause(20);}throw Error(`WS timeout ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){if(op==='tree-uproot'){const t=store.db.prepare('select id,revision from farm_trees where owner=? and c=? and r=?').get(this.acct,Number(fields.c),Number(fields.r)) as {id:string;revision:number}|undefined;if(t)fields={id:t.id,expectedRevision:t.revision,confirm:true,...fields};}await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(400);this.x=x;this.y=y;}
 async walk(x:number,y:number){const from=this.events.length;for(let i=0;i<350&&Math.hypot(x-this.x,y-this.y)>.02;i++){const dx=x-this.x,dy=y-this.y,n=Math.hypot(dx,dy),step=Math.min(.3,n);this.x+=dx/n*step;this.y+=dy/n*step;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(100);}assert(Math.hypot(x-this.x,y-this.y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'ordinary movement must be accepted');}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`ows_${tag}_${nonce}`,randomUUID(),`果园${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const raw=(acct:number)=>{const row=store.db.prepare('select coins,bag from accounts where id=?').get(acct) as {coins:number;bag:string};return {coins:row.coins,bag:JSON.parse(row.bag) as Record<string,number>};};
const give=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(acct).bag,...items}),acct);
const ready=(acct:number,c=48,r=46,fruitCount=3)=>store.db.prepare('update farm_trees set growth_ms=?,mature_at=?,last_at=?,fruit_count=?,fruit_progress_ms=0,blocked=0,quality_age_ms=? where owner=? and c=? and r=?').run(FARM_ORCHARD_RULES.matureMs,Date.now()-FARM_ORCHARD_RULES.qualityAgeMs*2-1000,Date.now(),fruitCount,FARM_ORCHARD_RULES.qualityAgeMs*2+1000,acct,c,r);
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
 const aa=reg('A'),bb=reg('B');let a=await new Client(aa.account.id,aa.token).connect();const b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 await check('real sapling purchase checks unlock, price and duplicate payment',async()=>{
  store.db.prepare('update accounts set coins=500 where id=?').run(a.acct);await a.tp(403,122);await a.farm('tree-buy',{kind:'apricot',quantity:2});assert.equal(raw(a.acct).bag.farm_sapling_apricot??0,0);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[2],a.acct);
  const before=raw(a.acct),request=rid();await a.farm('tree-buy',{kind:'apricot',quantity:2,rid:request});await a.farm('tree-buy',{kind:'apricot',quantity:2,rid:request});assert.equal(raw(a.acct).coins,before.coins-FARM_FRUIT_TREES.apricot.price*2);assert.equal(raw(a.acct).bag.farm_sapling_apricot,2);await a.tp(231,212);await a.farm('enter');
 });
 await check('walking near an unhoed cell plants a real tree and premature harvest gives no output',async()=>{
  await a.walk(227,205);const request=rid(),s=await a.farm('tree-plant',{item:'farm_sapling_apricot',kind:'apricot',c:48,r:46,rid:request});assert.equal(s.farm!.trees!.length,1);assert.equal(s.farm!.trees![0].stage,0);assert.equal(s.farm!.trees![0].matureAt,null);assert.equal(raw(a.acct).bag.farm_sapling_apricot,1);await a.farm('tree-plant',{item:'farm_sapling_apricot',kind:'apricot',c:48,r:46,rid:request});assert.equal(raw(a.acct).bag.farm_sapling_apricot,1);const before=raw(a.acct),early=await a.farm('tree-harvest',{c:48,r:46});assert.equal(early.effect,undefined);assert.deepEqual(raw(a.acct),before);
 });
 await check('a related visitor standing on a proposed root prevents planting without taking a sapling',async()=>{
  await b.farm('enter',{owner:a.acct});await b.walk(227,205);await b.walk(219,205);await b.walk(219,203);await a.walk(223,205);await a.walk(223,203);const before=raw(a.acct).bag.farm_sapling_apricot,from=a.events.length;a.send({t:'farm',op:'tree-plant',item:'farm_sapling_apricot',kind:'apricot',c:45,r:46,rid:rid()});await a.wait(m=>m.t==='toast'&&/有人站着/.test(m.text),from);assert.equal(raw(a.acct).bag.farm_sapling_apricot,before);await b.walk(219,205);const s=await a.farm('tree-plant',{item:'farm_sapling_apricot',kind:'apricot',c:45,r:46});assert.equal(s.farm!.trees!.length,2);assert.equal(raw(a.acct).bag.farm_sapling_apricot??0,0);
 });
 await check('ready-tree collection sends the exact quality quantity once and resets the next batch',async()=>{
  ready(a.acct);const request=rid(),s=await a.farm('tree-harvest',{c:48,r:46,rid:request});assert.deepEqual(s.effect,{tool:'harvest',cells:[[48,46]],item:'fruit_apricot_gold',count:3});assert.equal(raw(a.acct).bag.fruit_apricot_gold,3);assert.equal(s.farm!.trees!.find(t=>t.c===48)!.fruitCount,0);const repeated=await a.farm('tree-harvest',{c:48,r:46,rid:request});assert.equal(repeated.effect,undefined);assert.equal(raw(a.acct).bag.fruit_apricot_gold,3);
 });
 await check('related visitors see orchard state but cannot harvest or recover the owner trees',async()=>{
  ready(a.acct);await b.walk(223,205);const before=raw(a.acct),other=raw(b.acct);let s=await b.farm('state');assert.equal(s.farm!.trees!.find(t=>t.c===48)!.fruitCount,3);for(const op of ['tree-harvest','tree-uproot']){s=await b.farm(op,{c:48,r:46});assert.equal(s.effect,undefined);}assert.deepEqual(raw(a.acct),before);assert.deepEqual(raw(b.acct),other);
 });
 await check('a second socket on the same account cannot duplicate a harvest or take over its farm',async()=>{
  const second=await new Client(aa.account.id,aa.token).connect();clients.push(second);const before=raw(a.acct).bag.fruit_apricot_gold??0,from=second.events.length;second.send({t:'farm',op:'tree-harvest',c:48,r:46,rid:rid()});await second.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),from);const s=await a.farm('tree-harvest',{c:48,r:46});assert.equal(s.effect?.count,3);assert.equal(raw(a.acct).bag.fruit_apricot_gold,before+3);await second.close();
 });
 await check('accepted walking reaches tree edges but a binary move into the root is corrected',async()=>{
  await a.walk(224,203);const from=a.events.length;a.ws.send(encodeMove(225,203,packState(2,true,false)));const correction=await a.wait(m=>m.t==='fix',from);assert(correction.t==='fix');assert(correction.x<225);assert(!farmSpaceWithDebris([],[],'field',false,[{c:48,r:46}]).circleBlocked(correction.x,correction.y,PLAYER_RADIUS));const s=await a.farm('act',{tool:'pickaxe',c:48,r:46,dir:2});assert.equal(s.effect,undefined);assert.equal(s.farm!.trees!.length,2);
 });
 await check('disconnect preserves trees and ready fruits; recovery returns exactly one earned gold sapling',async()=>{
  ready(a.acct);const first=(await a.farm('state')).farm!.trees!.find(t=>t.c===48)!;await a.close();a=await new Client(aa.account.id,aa.token).connect();clients.push(a);let s=await a.farm('state');assert.equal(s.farm!.trees!.find(t=>t.c===48)!.id,first.id);assert.equal(s.farm!.trees!.find(t=>t.c===48)!.fruitCount,3);await a.farm('tree-uproot',{c:48,r:46});assert.equal(raw(a.acct).bag.farm_sapling_apricot??0,0);await a.farm('tree-harvest',{c:48,r:46});const request=rid();s=await a.farm('tree-uproot',{c:48,r:46,rid:request});assert(!s.farm!.trees!.some(t=>t.c===48));await a.farm('tree-uproot',{c:48,r:46,rid:request});assert.equal(raw(a.acct).bag.farm_sapling_apricot_gold,1);
 });
 await check('greenhouse trees use side walkways, persist across transport and leave all crop cells available',async()=>{
  await a.walk(227,205);await a.walk(231,211);await a.farm('leave');store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);give(a.acct,{farm_sapling_orange:1});await a.close();a=await new Client(aa.account.id,aa.token).connect('greenhouse');clients.push(a);await a.walk(327,134);await a.walk(327,119);let s=await a.farm('tree-plant',{item:'farm_sapling_orange',kind:'orange',c:100,r:3});assert.equal(s.farm!.trees!.length,0);assert.equal(raw(a.acct).bag.farm_sapling_orange,1);s=await a.farm('tree-plant',{item:'farm_sapling_orange',kind:'orange',c:98,r:3});assert.equal(s.farm!.trees!.length,1);assert.equal(s.farm!.trees![0].c,98);assert.equal(s.farm!.plots.length,0);ready(a.acct,98,3,1);s=await a.farm('tree-harvest',{c:98,r:3});assert.equal(s.effect?.item,'fruit_orange_gold');assert.equal(s.effect?.count,1);assert.equal(raw(a.acct).bag.fruit_orange_gold,1);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'orchard-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Temporary server and disposable SQLite state only; no existing preview services touched.','Levels, greenhouse ownership, tree maturity and gold quality were injected only for test accounts.','Normal binary movement, request messages, observer permissions, receipts and reconnect were exercised; visual input and animation are not covered.']},null,2),'utf8');console.log(`${cases.length} orchard WebSocket groups passed`);
}finally{
 for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-orchard-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
