/** Real binary movement and tool messages against a disposable local server. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import WebSocket from 'ws';
import {encodeMove,decodeSnap,packState,type FarmMessage,type ServerMsg,type SnapEntry} from '@cziu/shared';
import {Store} from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-moving-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-moving-interaction-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const p=createServer();p.on('error',no);p.listen(0,'127.0.0.1',()=>{const a=p.address();assert(a&&typeof a!=='string');p.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',serverError:Error|undefined,seq=0;const cases:string[]=[],clients:Client[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`mvws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{serverError=e;});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];snaps:{at:number;list:SnapEntry[]}[]=[];x=231;y=212;id=0;
 constructor(readonly acct:number,readonly token:string){}
 async connect(owner?:number){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.binaryType='arraybuffer';this.ws.on('message',(data,binary)=>{if(binary){const snap=decodeSnap(new DataView(data as ArrayBuffer));if(snap)this.snaps.push({at:Date.now(),list:snap.list});return;}const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome'){this.id=m.me.id;this.x=m.x;this.y=m.y;}if(m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1,...(owner?{farm:owner,farmSpace:'greenhouse'}:{})});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm'&&(!owner||m.farm?.space==='greenhouse'),0);await pause(200);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(test:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+7000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(15);}throw Error(`WS timeout ${this.events.slice(-5).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async walk(x:number,y:number){const from=this.events.length;for(let i=0;i<300&&Math.hypot(x-this.x,y-this.y)>.02;i++){const dx=x-this.x,dy=y-this.y,n=Math.hypot(dx,dy),step=Math.min(.25,n);const nx=this.x+dx/n*step,ny=this.y+dy/n*step;this.x=nx;this.y=ny;this.ws.send(encodeMove(nx,ny,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(100);}assert(Math.hypot(x-this.x,y-this.y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'normal walk must be accepted without corrections');}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`mvws_${tag}_${nonce}`,randomUUID(),`移耕${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const until=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<until&&!serverError&&server.exitCode===null)await pause(30);assert(!serverError);assert(log.includes('[server] '),log);
 const aa=reg('A'),bb=reg('B');let a=await new Client(aa.account.id,aa.token).connect(),b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.farm('claim');await b.farm('claim');
 store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,hoe=4,water=4,water_left=100 where acct=?').run(a.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(a.acct,b.acct,'friend',Date.now());await a.close();await b.close();a=await new Client(aa.account.id,aa.token).connect(aa.account.id);b=await new Client(bb.account.id,bb.token).connect(aa.account.id);clients.push(a,b);await a.walk(340,130);
 await check('real binary walking travels beyond the old point-eight limit while an iridium hoe retains eighteen target cells',async()=>{
  const begun=Date.now();a.send({t:'farm',op:'start',tool:'hoe',c:105,r:9,dir:3});await a.walk(342,130);await pause(Math.max(0,1600-(Date.now()-begun)));
  const s=await a.farm('act',{tool:'hoe',c:105,r:9,dir:3});assert.equal(s.effect?.cells.length,18);assert.equal(s.farm!.space,'greenhouse');assert.equal(s.farm!.plots.filter(p=>p.c>=104&&p.c<=106&&p.r>=4&&p.r<=9).length,18);
  const seen=b.snaps.flatMap(s=>s.list).find(p=>p.id===a.id&&Math.abs(p.x-342)<.05&&Math.abs(p.y-130)<.05&&(p.state&4)!==0);assert(seen,'observer must receive accepted moving position');
 });
 await check('walking and charged watering preserve the same footprint, exact water cost and replay safety',async()=>{
  const begun=Date.now();a.send({t:'farm',op:'start',tool:'water',c:105,r:9,dir:3});await a.walk(340,130);await pause(Math.max(0,1600-(Date.now()-begun)));
  const request=rid(),s=await a.farm('act',{tool:'water',c:105,r:9,dir:3,rid:request});assert.equal(s.effect?.cells.length,18);assert.equal(s.personal.waterLeft,95);assert(s.farm!.plots.filter(p=>p.c>=104&&p.c<=106&&p.r>=4&&p.r<=9).every(p=>(p.moistUntil??0)>Date.now()));
  const replay=await a.farm('act',{tool:'water',c:105,r:9,dir:3,rid:request});assert.equal(replay.effect,undefined);assert.equal(replay.personal.waterLeft,95);
 });
 await check('continuous accepted movement still permits planting and harvest without a stop-state packet',async()=>{
  const before=bag(a.acct).seed_cabbage;await a.walk(340.75,130);const planted=await a.farm('act',{tool:'seed',crop:'cabbage',c:105,r:9,dir:3});assert.equal(planted.farm!.plots.find(p=>p.c===105&&p.r===9)?.crop,'cabbage');assert.equal(bag(a.acct).seed_cabbage,before-1);
  store.db.prepare('update farm_plots set growth_ms=growth_target_ms,ready_at=?,growth_at=? where owner=? and c=105 and r=9').run(Date.now()-1,Date.now(),a.acct);await a.walk(341.5,130);const cropBefore=bag(a.acct).crop_cabbage??0,s=await a.farm('act',{tool:'harvest',c:105,r:9,dir:3});assert.equal(s.effect?.tool,'harvest');assert.equal(bag(a.acct).crop_cabbage,cropBefore+6);
 });
 await check('walking outside current reach rejects release without consuming water or moving the saved target',async()=>{
  a.send({t:'farm',op:'start',tool:'water',c:105,r:9,dir:3});await a.walk(345,130);const s=await a.farm('act',{tool:'water',c:105,r:9,dir:3});assert.equal(s.effect,undefined);assert.equal(s.personal.waterLeft,95);assert.equal(s.farm!.plots.length,18);
  const before=bag(a.acct).seed_cabbage,rejected=await a.farm('act',{tool:'seed',crop:'cabbage',c:105,r:9,dir:3});assert.equal(rejected.effect,undefined);assert.equal(bag(a.acct).seed_cabbage,before);
 });
 await check('movement cannot retarget a held charge, spoof its direction, or bypass a visitor permission',async()=>{
  await a.walk(340,130);a.send({t:'farm',op:'start',tool:'hoe',c:107,r:9,dir:3});await a.walk(341,130);const bad=await a.farm('act',{tool:'hoe',c:107,r:9,dir:2});assert.equal(bad.effect,undefined);assert(!bad.farm!.plots.some(p=>p.c===107&&p.r===9));
  await b.walk(340,130);const visitor=await b.farm('act',{tool:'hoe',c:107,r:9,dir:3});assert.equal(visitor.effect,undefined);assert(!visitor.farm!.plots.some(p=>p.c===107&&p.r===9));
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'moving-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Independent temporary server/database only.','Greenhouse ownership and iridium grades were injected for reachable dry-cell charging tests.','Crop maturation was accelerated only in the disposable database; movement used normal binary protocol with observer snapshots.','No client keyboard or touch automation in this script.']},null,2),'utf8');console.log(`${cases.length} moving farm WS groups passed`);
}finally{
 for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-moving-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
