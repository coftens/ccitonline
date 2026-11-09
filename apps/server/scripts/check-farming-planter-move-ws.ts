/** Actual production WebSocket and greenhouse doors; only raw supplies, mature tea and ownership are fixtures. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_XP_LEVELS,farmCalendar,encodeMove,packState,type FarmMessage,type ServerMsg,type FarmPotView} from '@cziu/shared';
import {Store} from '../src/store';
import type {PotRow} from '../src/farmingPots';
import type {TeaRow} from '../src/farmingTea';
const dir=mkdtempSync(join(tmpdir(),'cziu-planter-ws-')),file=join(dir,'test.db'),out=resolve('output/living-pot-move-20261109'),nonce=randomUUID().slice(0,6);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',sequence=0;
const cases:string[]=[],clients:Client[]=[],pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`planterws_${nonce}_${++sequence}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'absent-roster.json'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));
class Client {
 ws!:WebSocket;events:ServerMsg[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(d,binary)=>{if(binary)return;const m=JSON.parse(String(d)) as ServerMsg;this.events.push(m);if(m.t==='welcome'||m.t==='fix'||m.t==='warp'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);await pause(100);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from:number){const end=Date.now()+10000;while(Date.now()<end){const found=this.events.slice(from).find(fn);if(found)return found;await pause(20);}throw Error('Planter WS timeout: '+this.events.slice(-9).map(m=>m.t==='toast'?m.text:m.t).join(','));}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async denied(op:string,fields:Record<string,unknown>,text:RegExp){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});await this.wait(m=>m.t==='toast'&&text.test(m.text),from);}
 async walk(x:number,y:number){const from=this.events.length;for(let i=0;i<1200&&Math.hypot(this.x-x,this.y-y)>.03;i++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.3,d);this.x+=dx/d*step;this.y+=dy/d*step;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'walking fixture encountered real collision');}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`pm_${tag}_${nonce}`,randomUUID(),`搬盆${tag}${nonce}`,'');if(typeof r==='string')throw Error(r);return r;};
const connect=async(a:number,token:string)=>{const c=new Client(a,token);clients.push(c);return c.connect();};
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const grant=(a:number,items:Record<string,number>)=>{const b=bag(a);for(const[id,n]of Object.entries(items))b[id]=(b[id]??0)+n;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(b),a);};
const row=(a:number,id:string)=>store.db.prepare('select * from farm_pots where owner=? and id=?').get(a,id) as unknown as PotRow;
const tea=(a:number,id:string)=>store.db.prepare('select * from farm_tea_bushes where owner=? and id=?').get(a,id) as unknown as TeaRow;
const see=(m:FarmMessage,id:string)=>{const p=m.farm?.pots?.find(p=>p.id===id);assert(p,`pot ${id} absent`);return p;};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log('PASS '+name);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&server.exitCode===null)await pause(40);assert(log.includes('[server] '));
 const aa=register('a'),bb=register('b');let a=await connect(aa.account.id,aa.token);const b=await connect(bb.account.id,bb.token);
 for(const p of [a,b])await p.farm('claim');
 for(const table of ['farm_debris','farm_plots'])store.db.prepare(`delete from ${table} where owner in (?,?)`).run(a.acct,b.acct);
 store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,xp=? where acct=?').run(FARM_XP_LEVELS[10],a.acct);
 store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 grant(a.acct,{farm_garden_pot:2,seed_strawberry:1,farm_fertilizer:2,farm_tea_sapling:2});await a.farm('enter');await b.farm('enter',{owner:a.acct});
 let pot!:FarmPotView;
 await check('real planting and soil operations create one revisioned living source and private begin snapshot',async()=>{
  let s=await a.farm('pot-place',{c:51,r:47});pot=s.farm!.pots![0];s=await a.farm('pot-fertilize',{id:pot.id,kind:'speed',plantId:null});s=await a.farm('pot-seed',{id:pot.id,crop:'strawberry'});pot=see(s,pot.id);
  if(!pot.crop!.wateredAt)s=await a.farm('pot-act',{id:pot.id,plantId:pot.plantId,c:51,r:47,tool:'water',dir:0});
  const original=row(a.acct,pot.id),inventory=bag(a.acct);s=await a.farm('planter-move-begin',{kind:'pot',id:pot.id,expectedRevision:original.revision});assert(s.personal.planterMove);assert.equal(s.personal.planterMove.plantId,pot.plantId);assert.equal(row(a.acct,pot.id).c,51);assert.deepEqual(bag(a.acct),inventory);
  const guest=await b.farm('state');assert(!Object.hasOwn(guest.farm!.tools,'planterMove'));assert.equal(guest.personal.planterMove,null);
 });
 await check('real walking through greenhouse door preserves intent then commits current growth with stable identity',async()=>{
  const original=row(a.acct,pot.id),inventory=bag(a.acct),intent=(await a.farm('state')).personal.planterMove!;
  await a.walk(303,208);await a.walk(303,207);let s=await a.farm('greenhouse-enter');assert.equal(s.space,'greenhouse');assert.equal(s.personal.planterMove!.id,intent.id);assert.equal(row(a.acct,pot.id).c,51);
  const key=rid();s=await a.farm('planter-move-commit',{intentId:intent.id,c:105,r:11,rid:key});pot=see(s,pot.id);assert.equal(pot.c,105);assert.equal(pot.plantId,original.plant_id);assert.equal(pot.crop!.cycle,original.cycle);assert.equal(pot.fertilizer,original.fertilizer);assert.equal(pot.moistUntil,original.moist_until);assert(pot.crop!.growthMs!>=original.growth_ms);assert.equal(s.personal.planterMove,null);assert.equal(s.effect!.planterMove!.id,pot.id);assert.equal(s.effect!.drops,undefined);
  await a.farm('planter-move-commit',{intentId:intent.id,c:105,r:11,rid:key});assert.equal(row(a.acct,pot.id).revision,pot.revision);assert.deepEqual(bag(a.acct),inventory);assert(!(await b.farm('state')).farm!.pots!.some(p=>p.id===pot.id));
 });
 await check('the same living crop returns through the door and an old cross-space message cannot move it again',async()=>{
  let s=await a.farm('state');const source=see(s,pot.id),before=row(a.acct,pot.id);s=await a.farm('planter-move-begin',{kind:'pot',id:pot.id,expectedRevision:source.revision});const intent=s.personal.planterMove!;
  s=await a.farm('greenhouse-leave');assert.equal(s.space,'field');assert.equal(s.personal.planterMove!.id,intent.id);
  s=await a.farm('planter-move-commit',{intentId:intent.id,c:87,r:49});pot=see(s,pot.id);assert.equal(pot.plantId,before.plant_id);assert.equal(pot.crop!.cycle,before.cycle);assert.equal(pot.moistUntil,before.moist_until);assert.equal(pot.c,87);
  await a.farm('planter-move-commit',{intentId:intent.id,c:88,r:49});assert.equal(row(a.acct,pot.id).c,87);
 });
 await check('full potted tea crosses both door directions retaining its host leaf count and yield cursor',async()=>{
  let s=await a.farm('pot-place',{c:88,r:49});const p=s.farm!.pots!.find(p=>p.c===88)!;s=await a.farm('tea-plant',{potId:p.id});const t=see(s,p.id).tea!,now=Date.now();
  store.db.prepare('update farm_tea_bushes set planted_at=?,mature_at=?,last_at=?,last_yield_day=?,leaf_count=3 where id=?').run(now-7*3600000,now-3600000,now,farmCalendar(now).dayIndex,t.id);
  s=await a.farm('state');const before=tea(a.acct,t.id),source=see(s,p.id);s=await a.farm('planter-move-begin',{kind:'pot',id:p.id,expectedRevision:source.revision});const intent=s.personal.planterMove!;
  assert.equal(intent.teaId,t.id);s=await a.farm('greenhouse-enter');assert.equal(s.personal.planterMove!.id,intent.id);s=await a.farm('planter-move-commit',{intentId:intent.id,c:106,r:11});assert.equal(see(s,p.id).tea!.leafCount,3);assert.equal(tea(a.acct,t.id).pot_id,p.id);assert.equal(tea(a.acct,t.id).last_yield_day,before.last_yield_day);
  s=await a.farm('planter-move-begin',{kind:'pot',id:p.id,expectedRevision:see(s,p.id).revision});const back=s.personal.planterMove!;await a.farm('greenhouse-leave');s=await a.farm('planter-move-commit',{intentId:back.id,c:88,r:49});assert.equal(see(s,p.id).tea!.id,t.id);assert.equal(tea(a.acct,t.id).mature_at,before.mature_at);assert.equal(tea(a.acct,t.id).leaf_count,3);
 });
 await check('bare tea also crosses a real door without gaining a pot or resetting mature date',async()=>{
  let s=await a.farm('tea-plant',{c:86,r:49});const t=s.farm!.tea!.find(t=>t.c===86)!,before=tea(a.acct,t.id),inventory=bag(a.acct);
  s=await a.farm('planter-move-begin',{kind:'tea',id:t.id,expectedRevision:t.revision});const intent=s.personal.planterMove!;assert.equal(intent.teaId,t.id);await a.farm('greenhouse-enter');s=await a.farm('planter-move-commit',{intentId:intent.id,c:104,r:11});const moved=s.farm!.tea!.find(q=>q.id===t.id)!;assert.equal(moved.matureAt,before.mature_at);assert.equal(moved.potId,undefined);
  s=await a.farm('planter-move-begin',{kind:'tea',id:t.id,expectedRevision:moved.revision});const back=s.personal.planterMove!;await a.farm('greenhouse-leave');await a.farm('planter-move-commit',{intentId:back.id,c:86,r:49});assert.deepEqual(bag(a.acct),inventory);
 });
 await check('same-account second window is refused and disconnect clears intent before owner restoration',async()=>{
  let s=await a.farm('state'),source=see(s,pot.id);s=await a.farm('planter-move-begin',{kind:'pot',id:pot.id,expectedRevision:source.revision});const pending=s.personal.planterMove!,inventory=bag(a.acct),other=await connect(a.acct,aa.token);
  await other.denied('planter-move-commit',{intentId:pending.id,c:88,r:48},/另一窗口/);assert.equal(row(a.acct,pot.id).c,87);await other.close();await a.close();await pause(250);
  assert(!store.db.prepare('select 1 from farm_planter_move_intents where owner=?').get(aa.account.id));a=await connect(aa.account.id,aa.token);s=await a.farm('state');assert(s.farm?.mine);assert.equal(s.personal.planterMove,null);await a.farm('planter-move-commit',{intentId:pending.id,c:88,r:48});assert.equal(row(a.acct,pot.id).c,87);assert.deepEqual(bag(a.acct),inventory);
 });
 await check('explicit cancellation and leaving invalidate old intent while source and inventory stay intact',async()=>{
  let s=await a.farm('state');s=await a.farm('planter-move-begin',{kind:'pot',id:pot.id,expectedRevision:see(s,pot.id).revision});let intent=s.personal.planterMove!;await a.farm('planter-move-cancel',{intentId:intent.id});assert.equal((await a.farm('state')).personal.planterMove,null);
  s=await a.farm('planter-move-begin',{kind:'pot',id:pot.id,expectedRevision:row(a.acct,pot.id).revision});intent=s.personal.planterMove!;const inventory=bag(a.acct);await a.farm('leave');assert(!store.db.prepare('select 1 from farm_planter_move_intents where owner=?').get(a.acct));await a.farm('planter-move-commit',{intentId:intent.id,c:100,r:3});assert.equal(row(a.acct,pot.id).c,87);assert.deepEqual(bag(a.acct),inventory);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'planter-move-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,port,limits:['Actual production server WebSocket requests, binary walking and greenhouse door transitions; separate temporary database and accounts.','Raw pot/tea seeds/fertilizer, cleared land, greenhouse ownership and farming XP are setup fixtures. Potted tea maturity and 3 leaves are an explicit timer/storage fixture.','Crop planting, fertilizer, watering when needed, intent lifecycle and all coordinate mutations are real messages; no moved duplicate entities injected.','No browser rendering, physical phone, natural growth waiting, public dorm access or production concurrency claim.']},null,2),'utf8');console.log(`${cases.length} planter transfer WS groups passed`);
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'planter-move-ws-failure.json'),JSON.stringify({cases,error:error instanceof Error?error.stack:String(error)},null,2),'utf8');throw error;}
finally{for(const c of clients)await c.close();server.kill();await new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-planter-ws-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
