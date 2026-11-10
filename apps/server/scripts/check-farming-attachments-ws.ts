/** Real protocol regression with an isolated temporary server, store and newly registered accounts. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,rmSync,writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join,resolve,basename,sep } from 'node:path';
import WebSocket from 'ws';
import { FARM_SPRINKLER_ATTACHMENTS,FARM_XP_LEVELS,FARM_CROPS,farmCalendar,farmDeviceCoverage,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-attachments-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-attachments-20261107');
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');const value=address.port;probe.close(()=>yes(value));});});
const store=new Store(file),nonce=randomUUID().slice(0,8),clients:Client[]=[],cases:string[]=[];store.db.exec('pragma busy_timeout=5000');
let seq=0,serverLog='',serverFailure:Error|undefined;
const rid=()=>`aws_${nonce}_${++seq}`,pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),ADMIN_TOKEN:randomUUID(),WEATHER:'off'}});
server.on('error',error=>{serverFailure=error;});server.stdout.on('data',data=>{serverLog+=String(data);});server.stderr.on('data',data=>{serverLog+=String(data);});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(value:unknown){this.ws.send(JSON.stringify(value));}
 async wait(test:(message:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(15);}throw Error(`WS timeout: ${this.events.slice(from).filter(m=>m.t==='toast').slice(-3).map(m=>m.t==='toast'?m.text:'').join(', ')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(350);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const result=store.register(`aws_${tag}_${nonce}`,randomUUID(),`附件${tag}${nonce.slice(0,3)}`,'');if(typeof result==='string')throw Error(result);return result;};
const raw=(acct:number)=>{const row=store.db.prepare('select coins,bag from accounts where id=?').get(acct) as {coins:number;bag:string};return {...row,bag:JSON.parse(row.bag) as Record<string,number>};};
const give=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(acct).bag,...items}),acct);
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
 const end=Date.now()+15_000;while(!serverLog.includes('[server] ')&&Date.now()<end&&!serverFailure&&server.exitCode===null)await pause(25);assert(!serverFailure);assert(serverLog.includes('[server] '),serverLog);
 const aa=reg('A'),bb=reg('B');let a=await new Client(aa.account.id,aa.token).connect();const b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 await check('live purchase gates and duplicate requests preserve exact money and material costs',async()=>{
   give(a.acct,{farm_copper_bar:10,farm_iron_bar:10,farm_gold_bar:10,farm_iridium_bar:10});store.db.prepare('update accounts set coins=1000 where id=?').run(a.acct);await a.tp(451,122);await a.farm('attachment-buy',{kind:'enricher'});assert.equal(raw(a.acct).bag.farm_enricher??0,0);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a.acct);
   for(const kind of['pressure_nozzle','enricher'] as const){const d=FARM_SPRINKLER_ATTACHMENTS[kind],before=raw(a.acct),request=rid();await a.farm('attachment-buy',{kind,rid:request});await a.farm('attachment-buy',{kind,rid:request});assert.equal(raw(a.acct).coins,before.coins-d.coins);for(const [id,count]of Object.entries(d.materials))assert.equal(raw(a.acct).bag[id],before.bag[id]-count);assert.equal(raw(a.acct).bag[d.item],1);}
   await a.tp(231,212);const before=raw(a.acct);await a.farm('attachment-buy',{kind:'enricher'});assert.deepEqual(raw(a.acct),before);await a.farm('enter');
 });
 await check('live nozzle installation changes shape, waters soil and refuses to overwrite an attachment',async()=>{
   give(a.acct,{farm_sprinkler:1});await a.farm('device-place',{kind:'sprinkler',c:50,r:48});await a.farm('act',{tool:'hoe',c:51,r:49,dir:0});const request=rid();const installed=await a.farm('device-attach',{kind:'pressure_nozzle',c:50,r:48,rid:request});const d=installed.farm!.devices!.find(d=>d.c===50&&d.r===48)!;assert.equal(d.attachment,'pressure_nozzle');assert.equal(farmDeviceCoverage(d).length,8);assert((installed.farm!.plots.find(p=>p.c===51&&p.r===49)!.moistUntil??0)>Date.now());await a.farm('device-attach',{kind:'pressure_nozzle',c:50,r:48,rid:request});assert.equal(raw(a.acct).bag.farm_pressure_nozzle??0,0);
   await a.farm('device-attach',{kind:'enricher',c:50,r:48});assert.equal(raw(a.acct).bag.farm_enricher,1);await a.farm('device-detach',{c:50,r:48});assert.equal(raw(a.acct).bag.farm_pressure_nozzle,1);await a.farm('device-attach',{kind:'enricher',c:50,r:48});
 });
 await check('live fertilizer storage is prepaid and duplicate loading cannot charge or add a second batch',async()=>{
   give(a.acct,{farm_quality_fertilizer:10,farm_retaining_soil:3});const request=rid();let s=await a.farm('device-load',{c:50,r:48,kind:'quality',quantity:7,rid:request});await a.farm('device-load',{c:50,r:48,kind:'quality',quantity:7,rid:request});assert.equal(raw(a.acct).bag.farm_quality_fertilizer,3);assert.equal(s.farm!.devices![0].fertilizerCount,7);await a.farm('device-load',{c:50,r:48,kind:'retaining',quantity:1});s=await a.farm('device-load',{c:50,r:48,kind:'quality',quantity:1000});assert.equal(s.farm!.devices![0].fertilizerCount,7);assert.equal(raw(a.acct).bag.farm_retaining_soil,3);
 });
 await check('related live visitors see the attachment and cannot read or mutate stored fertilizer',async()=>{
   let s=await b.farm('enter',{owner:a.acct});assert.equal(s.farm!.devices![0].attachment,'enricher');assert.equal(s.farm!.devices![0].fertilizer,undefined);assert.equal(s.farm!.devices![0].fertilizerCount,undefined);const before=raw(a.acct),other=raw(b.acct);
   for(const [op,fields]of[['device-load',{kind:'quality',quantity:1}],['device-unload',{}],['device-detach',{}],['device-pick',{}]] as const){s=await b.farm(op,{c:50,r:48,...fields});assert.equal(s.farm!.devices![0].attachment,'enricher');}assert.deepEqual(raw(a.acct),before);assert.deepEqual(raw(b.acct),other);await b.farm('leave');
 });
 await check('live accepted seeds consume one unit; established or already fertilized cells consume none',async()=>{
   const crop=FARM_CROPS.find(c=>c.seasons.includes(farmCalendar(Date.now()).season))!;await a.farm('act',{tool:'hoe',c:51,r:48,dir:0});const request=rid();let s=await a.farm('act',{tool:'seed',crop:crop.id,c:51,r:48,dir:0,rid:request});assert.equal(s.farm!.plots.find(p=>p.c===51&&p.r===48)!.fertilizer,'quality');assert.equal(s.farm!.devices![0].fertilizerCount,6);s=await a.farm('act',{tool:'seed',crop:crop.id,c:51,r:48,dir:0,rid:request});assert.equal(s.farm!.devices![0].fertilizerCount,6);
   await a.farm('act',{tool:'hoe',c:50,r:49,dir:0});await a.farm('fertilize',{kind:'retaining',c:50,r:49});s=await a.farm('act',{tool:'seed',crop:crop.id,c:50,r:49,dir:0});assert.equal(s.farm!.plots.find(p=>p.c===50&&p.r===49)!.fertilizer,'retaining');assert.equal(s.farm!.devices![0].fertilizerCount,6);
 });
 await check('loaded metadata survives disconnect and authenticated reconnect in the same farm',async()=>{
   const acct=a.acct;await a.close();a=await new Client(acct,aa.token).connect();clients.push(a);const s=await a.farm('state');assert.equal(s.farm!.owner,acct);assert.equal(s.farm!.devices![0].attachment,'enricher');assert.equal(s.farm!.devices![0].fertilizer,'quality');assert.equal(s.farm!.devices![0].fertilizerCount,6);
 });
 await check('live device recovery refunds its attachment and remaining fertilizer exactly once',async()=>{
   const before=raw(a.acct).bag,request=rid();let s=await a.farm('device-pick',{c:50,r:48,rid:request});s=await a.farm('device-pick',{c:50,r:48,rid:request});assert.equal(s.farm!.devices!.length,0);assert.equal(raw(a.acct).bag.farm_sprinkler,(before.farm_sprinkler??0)+1);assert.equal(raw(a.acct).bag.farm_enricher,(before.farm_enricher??0)+1);assert.equal(raw(a.acct).bag.farm_quality_fertilizer,(before.farm_quality_fertilizer??0)+6);
 });
 const sibling=await new Client(a.acct,aa.token).connect();clients.push(sibling);
 const deniedSibling=async(op:string,fields:Record<string,unknown>)=>{const from=sibling.events.length;sibling.send({t:'farm',op,rid:rid(),...fields});await sibling.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),from);};
 await check('a second real connection cannot race the active controller for the last attachment',async()=>{
   give(a.acct,{farm_sprinkler:2,farm_enricher:1});await a.farm('device-place',{kind:'sprinkler',c:50,r:47});await a.farm('device-place',{kind:'sprinkler',c:52,r:47});
   const from=a.events.length;a.send({t:'farm',op:'device-attach',kind:'enricher',c:50,r:47,rid:rid()});await deniedSibling('device-attach',{kind:'enricher',c:52,r:47});await a.wait(m=>m.t==='farm'&&m.farm?.devices?.some(d=>d.c===50&&d.r===47&&d.attachment==='enricher')===true,from);
   const rows=store.db.prepare('select c,r,attachment from farm_devices where owner=?').all(a.acct);assert.equal(rows.filter(d=>d.attachment==='enricher').length,1);assert.equal(raw(a.acct).bag.farm_enricher??0,0);
 });
 await check('the final fertilizer and seed remain single-spend across live controller and stale sibling messages',async()=>{
   give(a.acct,{farm_quality_fertilizer:1});const from=a.events.length;a.send({t:'farm',op:'device-load',c:50,r:47,kind:'quality',quantity:1,rid:rid()});await deniedSibling('device-load',{c:50,r:47,kind:'quality',quantity:1});await a.wait(m=>m.t==='farm'&&m.farm?.devices?.some(d=>d.c===50&&d.r===47&&d.fertilizerCount===1)===true,from);assert.equal(raw(a.acct).bag.farm_quality_fertilizer??0,0);
   const crop=FARM_CROPS.find(c=>!c.trellis&&!c.seedSourceKind&&!c.indoorOnly&&c.seasons.includes(farmCalendar(Date.now()).season))!;give(a.acct,{[crop.seed]:1});await a.farm('act',{tool:'hoe',c:51,r:47,dir:0});await pause(350);const start=a.events.length;
   a.send({t:'farm',op:'act',tool:'seed',crop:crop.id,item:crop.seed,c:51,r:47,dir:0,rid:rid()});await deniedSibling('act',{tool:'seed',crop:crop.id,item:crop.seed,c:49,r:47,dir:0});await a.wait(m=>m.t==='farm'&&m.farm?.plots.some(p=>p.c===51&&p.r===47&&p.crop===crop.id)===true,start);
   assert.equal(raw(a.acct).bag[crop.seed]??0,0);assert.equal(store.db.prepare('select fertilizer_count from farm_devices where owner=? and c=50 and r=47').get(a.acct)!.fertilizer_count,0);assert.equal(store.db.prepare('select fertilizer from farm_plots where owner=? and c=51 and r=47').get(a.acct)!.fertilizer,'quality');
   const stock=raw(a.acct);await deniedSibling('device-detach',{c:50,r:47});assert.deepEqual(raw(a.acct),stock);
 });
 await check('closing the garden invalidates already prepared visitor attachment and sowing messages without spending',async()=>{
   await b.farm('enter',{owner:a.acct});const ownerBefore=raw(a.acct),visitorBefore=raw(b.acct),from=b.events.length;
   await a.farm('open',{value:false});await b.wait(m=>m.t==='farm'&&m.farm===null,from);
   for(const[op,fields]of [['device-detach',{}],['device-load',{kind:'quality',quantity:1}],['act',{tool:'seed',crop:'cabbage',dir:0}]] as const){const result=await b.farm(op,{c:50,r:47,...fields});assert.equal(result.effect,undefined);assert.equal(result.farm,null);}
   assert.deepEqual(raw(a.acct),ownerBefore);assert.deepEqual(raw(b.acct),visitorBefore);await a.farm('open',{value:true});
 });
 await check('real relation revocation invalidates the visitor current farm and delayed unload request',async()=>{
   await b.farm('enter',{owner:a.acct});const ownerBefore=raw(a.acct),visitorBefore=raw(b.acct),from=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,from);
   const result=await b.farm('device-unload',{c:50,r:47});assert.equal(result.effect,undefined);assert.equal(result.farm,null);assert.deepEqual(raw(a.acct),ownerBefore);assert.deepEqual(raw(b.acct),visitorBefore);
 });
 await check('only after the original window leaves may the second window manage the same stored attachment',async()=>{
   await a.farm('leave');await sibling.farm('enter');const before=raw(a.acct).bag,request=rid();await sibling.farm('device-detach',{c:50,r:47,rid:request});await sibling.farm('device-detach',{c:50,r:47,rid:request});assert.equal(raw(a.acct).bag.farm_enricher,(before.farm_enricher??0)+1);assert.equal(store.db.prepare('select attachment from farm_devices where owner=? and c=50 and r=47').get(a.acct)!.attachment,null);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'attachments-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Only newly registered temporary-store accounts received setup XP, money and ingredients.','No production store or existing live server was used.','Two live WebSocket connections share one account; the production exclusive farm controller rejects stale sibling mutations before any inventory transaction. This is transport evidence, not a two-browser UI test.','Closing and real relend are completed before the prepared visitor requests are sent, exercising permission invalidation rather than claiming simultaneous physical input.','Calendar backdating, overlap, tractor, greenhouse borders and database restart are covered by the dedicated DB script.']},null,2),'utf8');console.log(`${cases.length} farming attachment WebSocket groups passed`);
}finally{
 for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-attachments-ws-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});
}
