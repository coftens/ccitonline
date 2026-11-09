/** Actual WS messages against an isolated temporary campus server. No existing preview is touched. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join,resolve,sep,basename } from 'node:path';
import { inflateSync } from 'node:zlib';
import WebSocket from 'ws';
import { FORESTRY_RULES,World,PLAYER_RADIUS,campusTree,installFarmWorks,installFarmProcurement,type CampusMeta,type CampusPlant,type CampusTree,type ForestryMessage,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-forestry-ws-')),file=join(dir,'test.db'),out=resolve('output/campus-forestry-20261107');
const nonce=randomUUID().slice(0,8),cases:string[]=[],clients:Client[]=[];
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(new URL('../../client/public/campus/campus.bin',import.meta.url)))));installFarmWorks(world);installFarmProcurement(world);
const source=JSON.parse(readFileSync(new URL('../../client/public/campus/plants.json',import.meta.url),'utf8')).plants as CampusPlant[];
const nodes=source.map(campusTree).filter((t):t is CampusTree=>!!t).map(t=>({tree:t,at:world.nearestFree(t.x,t.y+1.4,PLAYER_RADIUS,2)})).filter(p=>p.at&&Math.hypot(p.at.x-p.tree.x,p.at.y-p.tree.y)<FORESTRY_RULES.reach).sort((a,b)=>Math.hypot(a.tree.x-231,a.tree.y-212)-Math.hypot(b.tree.x-231,b.tree.y-212));
assert(nodes.length>=2);const aNode=nodes[0],bNode=nodes.find(n=>Math.hypot(n.tree.x-aNode.tree.x,n.tree.y-aNode.tree.y)>10)!;
let seq=0,serverLog='',serverFailure:Error|undefined;
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`fws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.on('error',error=>{serverFailure=error;});server.stdout.on('data',data=>{serverLog+=String(data);});server.stderr.on('data',data=>{serverLog+=String(data);});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number|null,readonly token?:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='welcome',0);if(this.acct)await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(test:(m:ServerMsg)=>boolean,from=this.events.length){const deadline=Date.now()+8000;while(Date.now()<deadline){const m=this.events.slice(from).find(test);if(m)return m;await pause(15);}throw Error(`WS timeout: ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(', ')}`);}
 async tree(op:'inspect'|'chop',tree=aNode.tree.id,request=rid()){await pause(125);const from=this.events.length;this.send({t:'forestry',op,tree,rid:request});return await this.wait(m=>m.t==='forestry'&&m.rid===request,from) as ForestryMessage;}
 async farm(op:string){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid()});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(400);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`fws_${tag}_${nonce}`,randomUUID(),`采木${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const deadline=Date.now()+15000;while(!serverLog.includes('[server] ')&&Date.now()<deadline&&!serverFailure&&server.exitCode===null)await pause(25);assert(!serverFailure);assert(serverLog.includes('[server] '),serverLog);
 const aa=reg('A'),bb=reg('B'),cc=reg('C');let a=await new Client(aa.account.id,aa.token).connect();const b=await new Client(bb.account.id,bb.token).connect(),missing=await new Client(cc.account.id,cc.token).connect(),guest=await new Client(null).connect();clients.push(a,b,missing,guest);await a.farm('claim');await b.farm('claim');
 await check('live fixed-tree inspection succeeds only near the real campus node',async()=>{
   await a.tp(aNode.at!.x,aNode.at!.y);const state=await a.tree('inspect');assert(state.accepted);assert.equal(state.tree!.id,aNode.tree.id);assert.equal(state.effect,undefined);
   assert(!(await a.tree('inspect','maple:1:1')).accepted);await a.tp(231,212);assert(!(await a.tree('chop')).accepted);await a.tp(aNode.at!.x,aNode.at!.y);
 });
 await check('live guests and accounts without the permanent axe cannot receive materials',async()=>{
   await missing.tp(aNode.at!.x,aNode.at!.y);assert(!(await missing.tree('chop')).accepted);await guest.tp(aNode.at!.x,aNode.at!.y);assert(!(await guest.tree('chop')).accepted);assert.equal(bag(cc.account.id).farm_wood??0,0);
 });
 let completedRid='';
 await check('four authoritative ordinary-axe strikes deliver exactly three wood and one sap',async()=>{
   const before=bag(a.acct!);for(let i=0;i<4;i++){await pause(650);const request=rid(),r=await a.tree('chop',aNode.tree.id,request);assert(r.accepted);assert(r.effect);assert.equal(r.effect.grade,0);assert.equal(r.effect.drops.length,i===3?2:0);if(i===3)completedRid=request;else assert.equal(bag(a.acct!).farm_wood??0,before.farm_wood??0);}
   assert.equal(bag(a.acct!).farm_wood,(before.farm_wood??0)+3);assert.equal(bag(a.acct!).farm_sap,(before.farm_sap??0)+1);assert((await a.tree('inspect')).tree!.readyAt>Date.now());
   const self=await a.wait(m=>m.t==='self'&&(m.s?.bag.farm_sap??0)>=1,0);assert.equal(self.t,'self');
 });
 await check('replay, account reconnect and public line changes preserve the same cooldown and do not replay drops',async()=>{
   await pause(650);const replay=await a.tree('chop',aNode.tree.id,completedRid);assert(!replay.accepted);assert.equal(replay.effect,undefined);const ready=replay.tree!.readyAt;
   await a.close();a=await new Client(aa.account.id,aa.token).connect();clients.push(a);await a.tp(aNode.at!.x,aNode.at!.y);assert.equal((await a.tree('inspect')).tree!.readyAt,ready);
   a.send({t:'line',n:2});await pause(300);const result=await a.tree('chop');assert(!result.accepted);assert.equal(result.effect,undefined);assert.equal(result.tree!.readyAt,ready);assert.equal(bag(a.acct!).farm_wood,3);
 });
 await check('a second player independently harvests the same tree while the first remains on cooldown',async()=>{
   store.db.prepare('update farm_accounts set axe=4 where acct=?').run(b.acct!);await b.tp(aNode.at!.x,aNode.at!.y);const result=await b.tree('chop');assert(result.accepted);assert.equal(result.effect!.grade,4);assert.equal(bag(b.acct!).farm_wood,3);assert.equal(bag(a.acct!).farm_wood,3);
 });
 await check('two simultaneous same-account sockets compete for one harvest and both receive the updated inventory',async()=>{
   const second=await new Client(aa.account.id,aa.token).connect();clients.push(second);store.db.prepare('update farm_accounts set axe=4 where acct=?').run(a.acct!);
   await a.tp(bNode.at!.x,bNode.at!.y);await second.tp(bNode.at!.x,bNode.at!.y);await pause(650);
   const requestA=rid(),requestB=rid(),fromA=a.events.length,fromB=second.events.length;
   a.send({t:'forestry',op:'chop',tree:bNode.tree.id,rid:requestA});second.send({t:'forestry',op:'chop',tree:bNode.tree.id,rid:requestB});
   const results=await Promise.all([a.wait(m=>m.t==='forestry'&&m.rid===requestA,fromA),second.wait(m=>m.t==='forestry'&&m.rid===requestB,fromB)]) as ForestryMessage[];
   assert.equal(results.filter(r=>r.accepted).length,1);assert.equal(results.filter(r=>r.effect?.drops.length).length,1);assert.equal(bag(a.acct!).farm_wood,6);assert.equal(bag(a.acct!).farm_sap,2);
   await a.wait(m=>m.t==='self'&&m.s?.bag.farm_wood===6,fromA);await second.wait(m=>m.t==='self'&&m.s?.bag.farm_wood===6,fromB);await second.close();
 });
 await check('private farm requests are rejected even with a valid public-tree ID',async()=>{
   await a.tp(231,212);await a.farm('enter');const r=await a.tree('chop');assert(!r.accepted);assert.equal(r.effect,undefined);assert.equal(bag(a.acct!).farm_wood,6);await a.farm('leave');
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'forestry-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,treeIds:[aNode.tree.id,bNode.tree.id],limits:['New temporary accounts used normal claim; axe upgrades injected for focused grade/concurrency checks.','20-minute expiry and rollback are tested with the DB controlled clock; no live time acceleration.']},null,2),'utf8');console.log(`${cases.length} forestry WebSocket groups passed`);
}finally{
 for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();
 assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-forestry-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
