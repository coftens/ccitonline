/** Real daily formation, giant hits and metal scythe messages, isolated from preview and player data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_CROP_BY_ID,farmCalendar,farmGiantCells,encodeMove,packState,type ServerMsg,type FarmMessage,type FarmStatsState} from '@cziu/shared';
import {Store} from '../src/store';
import {giantFormationRoll,type GiantRow} from '../src/farmingGiants';
import type {PlotRow} from '../src/farmingSimulation';
const dir=mkdtempSync(join(tmpdir(),'cziu-giant-scythe-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-giant-scythe-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let seq=0,log='',error:Error|undefined;const cases:string[]=[],clients:Client[]=[],accounts:number[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`gsws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));server.on('error',e=>error=e);
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(binary)return;const m=JSON.parse(String(raw)) as ServerMsg;this.events.push(m);if(m.t==='welcome'||m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='welcome',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const got=this.events.slice(from).find(fn);if(got)return got;await pause(15);}throw Error(`Giant WS timeout ${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(660);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async stats(){await pause(520);const from=this.events.length,id=rid();this.send({t:'farmStats',op:'state',rid:id});return await this.wait(m=>m.t==='farmStats'&&m.rid===id,from) as FarmStatsState;}
 async walk(x:number,y:number){const from=this.events.length;for(let i=0;i<400&&Math.hypot(this.x-x,this.y-y)>.04;i++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.3,d);this.move(this.x+dx/d*step,this.y+dy/d*step);await pause(85);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'normal walk must remain clear');}
 move(x:number,y:number){const dx=x-this.x,dy=y-this.y;this.x=x;this.y=y;this.ws.send(encodeMove(x,y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));}
 async tp(x:number,y:number){await pause(350);this.send({t:'tp',x,y});this.x=x;this.y=y;await pause(350);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`gsw_${tag}_${nonce}`,randomUUID(),`巨型${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);accounts.push(r.account.id);return r;};
const connect=async(acct:number,token:string)=>{const c=new Client(acct,token);clients.push(c);return c.connect();};
const bag=(a:number)=>{assert(accounts.includes(a));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;};
const grant=(a:number,items:Record<string,number>)=>{const b=bag(a);for(const[id,n]of Object.entries(items))b[id]=(b[id]??0)+n;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(b),a);};
const giant=(a:number)=>store.db.prepare('select * from farm_giants where owner=?').get(a) as GiantRow|undefined;
const progress=(a:number)=>({...store.db.prepare('select xp,harvests from farm_accounts where acct=?').get(a) as {xp:number;harvests:number}});
const total=(a:number,item:string)=>Object.entries(bag(a)).reduce((n,[id,q])=>n+(id===item||id.startsWith(item+'_')?q:0),0);
const ripe=(a:number,c:number,r:number,kind='cauliflower')=>{const now=Date.now(),d=FARM_CROP_BY_ID[kind];store.db.prepare(`insert or replace into farm_plots(owner,c,r,crop,cycle,planted_at,watered_at,ready_at,growth_ms,growth_target_ms,growth_at,moist_until) values(?,?,?,?,?,?,?,?,?,?,?,?)`).run(a,c,r,kind,randomUUID(),now-3*3600000,now-3*3600000,now-1,d.minutes*60000,d.minutes*60000,now,now+FARM_DAY_MS);};
const candidate=(a:number)=>{
 const day=farmCalendar(Date.now()).dayIndex,at=FARM_EPOCH+day*FARM_DAY_MS;assert(day>0);for(const[c,r]of farmGiantCells({c:50,r:44}))ripe(a,c,r);
 const rows=farmGiantCells({c:50,r:44}).map(([c,r])=>store.db.prepare('select * from farm_plots where owner=? and c=? and r=?').get(a,c,r) as unknown as PlotRow);
 for(let n=0;n<100000;n++){for(const p of rows)p.cycle=`ws-giant-${n}-${p.c}-${p.r}`;if(giantFormationRoll(a,day,'cauliflower',50,44,rows)<.01)break;if(n===99999)throw Error('No winning cycle');}
 for(const p of rows)store.db.prepare('update farm_plots set cycle=?,planted_at=?,watered_at=?,ready_at=?,growth_at=? where owner=? and c=? and r=?').run(p.cycle,at-3*3600000,at-3*3600000,at-1,at-1000,a,p.c,p.r);
 store.db.prepare('update farm_accounts set last_simulated_at=?,giant_checked_day=?,revision=revision+1 where acct=?').run(at-1000,day-1,a);
};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
 const until=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<until&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
 assert.equal(farmCalendar(Date.now()).season,'spring','Real transport crop fixture uses spring; seasonal cases are controlled DB tests.');
 const aa=register('A'),bb=register('B');let a=await connect(aa.account.id,aa.token);const b=await connect(bb.account.id,bb.token);await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());await a.farm('enter');await b.farm('enter',{owner:a.acct});
 await check('a passive daily advance sees the real visitor position and refuses to grow a giant under their feet',async()=>{
  await b.walk(231,201);candidate(a.acct);const state=await a.farm('state');assert.equal(state.farm!.giants!.length,0);assert.equal(state.farm!.plots.filter(p=>p.crop==='cauliflower').length,9);const cursor=(store.db.prepare('select giant_checked_day d from farm_accounts where acct=?').get(a.acct) as {d:number}).d;await b.walk(237,201);await a.farm('state');assert(!giant(a.acct));assert.equal((store.db.prepare('select giant_checked_day d from farm_accounts where acct=?').get(a.acct) as {d:number}).d,cursor);
 });
 await check('a controlled fresh eligible day creates one real server giant with no immediate material XP or harvest reward',async()=>{
  // Rearm only the isolated fixture's previous-day cursor to test the accepted branch after the rejected-day test.
  candidate(a.acct);const before=bag(a.acct),xp=progress(a.acct),state=await a.farm('state');assert.equal(state.farm!.giants!.length,1);assert(state.farm!.giants![0].yieldCount!>=54);assert.deepEqual(bag(a.acct),before);assert.deepEqual(progress(a.acct),xp);assert.equal(state.farm!.plots.filter(p=>p.crop==='cauliflower').length,0);assert.equal((await b.farm('state')).farm!.giants![0].yieldCount,undefined);
 });
 await check('actual movement is corrected at the full giant footprint and visitors cannot chop it',async()=>{
  await a.walk(231,205);const from=a.events.length;for(let i=0;i<8;i++){a.move(231,a.y-.2);await pause(90);}assert(a.events.slice(from).some(m=>m.t==='fix'));assert(a.y>=204.29);await a.walk(231,205);const g=giant(a.acct)!,before=bag(b.acct);const denied=await b.farm('giant-hit',{id:g.id});assert.equal(denied.effect,undefined);assert.equal(giant(a.acct)!.hits,0);assert.deepEqual(bag(b.acct),before);
 });
 await check('first and second hits persist with a real 620ms cooldown and same-account extra windows cannot add damage',async()=>{
  const g=giant(a.acct)!,one=await a.farm('giant-hit',{id:g.id});assert.equal(one.effect!.giant!.hits,1);const from=a.events.length;a.send({t:'farm',op:'giant-hit',id:g.id,rid:rid()});const rejected=await a.wait(m=>m.t==='toast',from);assert(rejected.t==='toast');assert.match(rejected.text,/挥斧/);assert.equal(giant(a.acct)!.hits,1);
  const twin=await connect(a.acct,aa.token),twinFrom=twin.events.length;twin.send({t:'farm',op:'giant-hit',id:g.id,rid:rid()});const other=await twin.wait(m=>m.t==='toast',twinFrom);assert(other.t==='toast');assert.match(other.text,/另一窗口/);await twin.close();const two=await a.farm('giant-hit',{id:g.id});assert.equal(two.effect!.giant!.hits,2);assert.deepEqual(progress(a.acct),{xp:0,harvests:0});
 });
 await check('the third hit grants frozen quality loot and nine source harvests exactly once then opens the occupied route',async()=>{
  const g=giant(a.acct)!,expected=JSON.parse(g.base_loot).reduce((n:number,s:{count:number})=>n+s.count,0)+JSON.parse(g.bonus_loot)[0].count,id=rid(),done=await a.farm('giant-hit',{id:g.id,rid:id});assert(done.effect!.giant!.broken);assert.equal(done.effect!.drops!.reduce((n,d)=>n+d.count,0),expected);assert.equal(total(a.acct,'crop_cauliflower'),expected);assert.deepEqual(progress(a.acct),{xp:162,harvests:9});assert(!giant(a.acct));assert.equal((await a.farm('giant-hit',{id:g.id,rid:id})).effect,undefined);await a.walk(231,201);await a.walk(231,208);
 });
 await check('real shop upgrade messages consume the right tier materials once and preserve one logical scythe',async()=>{
  await a.farm('leave');await a.tp(355,130);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a.acct);store.db.prepare('update accounts set coins=400 where id=?').run(a.acct);grant(a.acct,{farm_gold_bar:3,farm_iridium_bar:3});let s=await a.farm('scythe-upgrade',{expected:0});assert.equal(s.personal.scythe,1);assert.equal(bag(a.acct).farm_gold_bar??0,0);s=await a.farm('scythe-upgrade',{expected:1});assert.equal(s.personal.scythe,2);assert.equal(bag(a.acct).farm_iridium_bar??0,0);assert.equal((store.db.prepare('select coins from accounts where id=?').get(a.acct) as {coins:number}).coins,160);assert.equal(Object.keys(bag(a.acct)).filter(k=>k.includes('scythe')).length,0);
 });
 await check('iridium real scythe message collects nine ordinary plants while visitor quotas use the visitor tool and never grant XP',async()=>{
  await a.tp(231,212);await a.farm('enter');await a.walk(231,205);for(let r=45;r<=47;r++)for(let c=50;c<=52;c++)ripe(a.acct,c,r);store.db.prepare('update farm_accounts set revision=revision+1 where acct=?').run(a.acct);const before=total(a.acct,'crop_cauliflower'),res=await a.farm('act',{tool:'scythe',c:51,r:46,dir:3});assert.equal(res.effect!.cells.length,9);assert.equal(total(a.acct,'crop_cauliflower')-before,45);assert.equal(res.effect!.drops!.reduce((n,d)=>n+d.count,0),45);assert.equal(res.personal.scythe,2);
  for(let c=50;c<=52;c++)ripe(a.acct,c,45);store.db.prepare('update farm_accounts set scythe_grade=2 where acct=?').run(b.acct);await b.walk(237,205);await b.walk(231,205);const xp=progress(b.acct),visitor=await b.farm('act',{tool:'scythe',c:51,r:45,dir:3});assert.equal(visitor.effect!.drops!.reduce((n,d)=>n+d.count,0),2);assert.deepEqual(progress(b.acct),xp);assert.equal(total(b.acct,'crop_cauliflower'),2);
 });
 await check('reconnect preserves upgraded tool and harvest accounting and overview does not recreate cleared giants',async()=>{
  const previous=progress(a.acct),before=bag(a.acct);await a.close();a=await connect(aa.account.id,aa.token);const state=await a.farm('state');assert.equal(state.personal.scythe,2);assert.deepEqual(progress(a.acct),previous);assert.deepEqual(bag(a.acct),before);const summary=await a.stats();assert.equal(summary.spaces.field!.giants.total,0);assert.equal(summary.spaces.field!.giants.occupiedCells,0);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'giant-scythe-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Independent ephemeral server and disposable accounts; no current preview or real player inventory changed.','Formation uses controlled ripe source rows, a deterministic winning cycle and explicit previous-day cursor fixture; it does not wait for natural one-percent luck or a real 06:00 boundary.','Real online visitor position, giant collision, three-hit cadence, exact loot, upgrades, nine-cell harvesting, quota and reconnect use actual WebSocket messages.','Shop level/coins/bars and mature scythe targets are isolated grants. UI art, input cancellation and mobile layout are separate parent acceptance.']},null,2));
}catch(e){mkdirSync(out,{recursive:true});writeFileSync(join(out,'giant-scythe-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:e instanceof Error?e.message:String(e)},null,2));throw e;}
finally{for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',yes);});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-giant-scythe-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
