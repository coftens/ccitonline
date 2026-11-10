/** Independent sockets validate pots, tea and owner-only mutation with temporary accounts and server. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_BEE_RULES,FARM_DAY_MS,FARM_TEA_RULES,farmCalendar,farmCellCenter,encodeMove,packState,type FarmMessage,type FarmPotView,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-pots-tea-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-pots-tea-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',error:Error|undefined,seq=0;const clients:Client[]=[],ids:number[]=[],cases:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`ptws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));server.on('error',e=>error=e);
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(binary)return;const m=JSON.parse(String(raw)) as ServerMsg;this.events.push(m);if(m.t==='welcome'||m.t==='fix'||m.t==='warp'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const m=this.events.slice(from).find(fn);if(m)return m;await pause(15);}throw Error(`Pot/tea WS timeout ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async denied(op:string,fields:Record<string,unknown>,reason:RegExp){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});const m=await this.wait(m=>m.t==='toast',from);assert(m.t==='toast');assert.match(m.text,reason);await pause(30);assert(!this.events.slice(from).some(m=>m.t==='farm'&&m.effect));}
 async walk(x:number,y:number){const from=this.events.length;for(let i=0;i<200&&Math.hypot(x-this.x,y-this.y)>.03;i++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),s=Math.min(.3,d);this.x+=dx/d*s;this.y+=dy/d*s;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(85);}assert(Math.hypot(x-this.x,y-this.y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'));}
 async close(){if(this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`ptws_${tag}_${nonce}`,randomUUID(),`茶盆${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);ids.push(r.account.id);return r;};
const connect=async(acct:number,token:string)=>{const c=new Client(acct,token);clients.push(c);return c.connect();};
const bag=(a:number)=>{assert(ids.includes(a));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;};
const give=(a:number,items:Record<string,number>)=>{const b=bag(a);for(const[id,n]of Object.entries(items))b[id]=(b[id]??0)+n;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(b),a);};
const pot=(s:FarmMessage,c=50,r=47):FarmPotView=>s.farm!.pots!.find(p=>p.c===c&&p.r===r)!;
const readyPot=(a:number,id:string)=>store.db.prepare('update farm_pots set growth_ms=growth_target_ms,ready_at=?,growth_at=?,sim_at=?,moist_until=? where owner=? and id=?').run(Date.now()-1,Date.now(),Date.now(),Date.now()+FARM_DAY_MS,a,id);
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
 const aa=reg('A'),bb=reg('B');let a=await connect(aa.account.id,aa.token);const b=await connect(bb.account.id,bb.token);await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(a.acct,b.acct,'friend',Date.now());give(a.acct,{farm_garden_pot:4,farm_tea_sapling:2,seed_strawberry:2,seed_kale:1,seed_bluejazz:1,farm_bee_house:1});await a.farm('enter');await b.farm('enter',{owner:a.acct});
 let p!:FarmPotView;
 await check('placing a pot needs no tilling and a same-space peer under the new base prevents any item consumption',async()=>{
  await a.walk(229,208);await b.walk(229,205);const before=bag(a.acct);await a.denied('pot-place',{c:50,r:47},/有人站着/);assert.deepEqual(bag(a.acct),before);await b.walk(231,205);const s=await a.farm('pot-place',{c:50,r:47});p=pot(s);assert(p);assert.equal(p.crop,null);assert(!s.farm!.plots.some(x=>x.c===50&&x.r===47));assert.equal(bag(a.acct).farm_garden_pot,before.farm_garden_pot-1);
 });
 await check('real pot seed and water requests preserve independent soil and reject stale plant identifiers',async()=>{
  let s=await a.farm('pot-seed',{id:p.id,crop:'strawberry'});p=pot(s);assert(p.plantId);assert.equal(p.crop!.crop,'strawberry');const water=s.personal.waterLeft,alreadyWet=p.moistUntil>s.at||!!p.retainsWater;s=await a.farm('pot-act',{id:p.id,plantId:p.plantId,c:50,r:47,tool:'water',dir:3});assert.equal(s.personal.waterLeft,water-(alreadyWet?0:1));assert.equal(!!s.effect,!alreadyWet);s=await a.farm('pot-act',{id:p.id,plantId:'stale',c:50,r:47,tool:'harvest',dir:3});assert.equal(s.effect,undefined);assert.equal(pot(s).crop!.crop,'strawberry');
 });
 await check('related visitors can take a limited crop portion but cannot clear move or recover the pot',async()=>{
  readyPot(a.acct,p.id);await b.walk(231,208);let s=await b.farm('pot-act',{id:p.id,plantId:p.plantId,c:50,r:47,tool:'harvest',dir:3});assert.equal(bag(b.acct).crop_strawberry,1);assert.equal(s.personal.xp,0);assert.equal(pot(s).crop!.stolen,1);for(const[op,fields]of [['pot-pick',{id:p.id}],['pot-move',{id:p.id,c:49,r:47}],['pot-uproot',{id:p.id,plantId:p.plantId}]] as const){s=await b.farm(op,fields);assert.equal(s.effect,undefined);}assert.equal(pot(s).id,p.id);
 });
 await check('moving a ripe pot preserves its harvest identity and cannot reset a visitors already-used claim',async()=>{
  const latest=pot(await a.farm('state'));const s=await a.farm('pot-move',{id:p.id,expectedRevision:latest.revision,c:49,r:47});assert.equal(pot(s,49).id,p.id);assert.equal(pot(s,49).plantId,p.plantId);const repeated=await b.farm('pot-act',{id:p.id,plantId:p.plantId,c:49,r:47,tool:'harvest',dir:3});assert.equal(repeated.effect,undefined);assert.equal(bag(b.acct).crop_strawberry,1);const harvest=await a.farm('pot-act',{id:p.id,plantId:p.plantId,c:49,r:47,tool:'harvest',dir:3});assert.equal(harvest.effect?.tool,'harvest');assert.equal(harvest.effect?.drops?.reduce((n,d)=>n+d.count,0),5);assert.equal(pot(harvest,49).crop!.harvestCount,1);p=pot(harvest,49);
 });
 await check('confirmed uproot removes only the current plant then empty recovery returns exactly one pot',async()=>{
  const before=bag(a.acct).farm_garden_pot??0;let s=await a.farm('pot-pick',{id:p.id});assert.equal(s.effect,undefined);const request=rid();s=await a.farm('pot-uproot',{id:p.id,plantId:p.plantId,rid:request});assert.equal(pot(s,49).crop,null);const repeat=await a.farm('pot-uproot',{id:p.id,plantId:p.plantId,rid:request});assert.equal(repeat.effect,undefined);s=await a.farm('pot-pick',{id:p.id});assert(!s.farm!.pots!.some(x=>x.id===p.id));assert.equal(bag(a.acct).farm_garden_pot,before+1);
 });
 await check('tea seedlings are solid from placement and owner harvest is one actual leaf payout with no extra XP',async()=>{
  await a.walk(231,208);let s=await a.farm('tea-plant',{c:52,r:47});const t=s.farm!.tea!.find(t=>t.c===52)!;assert(t);assert.equal(t.stage,0);const at=farmCellCenter(52,47);await a.walk(at.x,207);const from=a.events.length;for(let n=0;n<7;n++){a.y-=.2;a.ws.send(encodeMove(a.x,a.y,packState(3,true,false)));await pause(90);}assert(a.events.slice(from).some(m=>m.t==='fix'));assert(a.y>at.y+FARM_TEA_RULES.half);await a.walk(at.x,208);store.db.prepare('update farm_tea_bushes set planted_at=?,mature_at=?,last_at=?,last_yield_day=?,leaf_count=2 where owner=? and id=?').run(Date.now()-8*3600000,Date.now()-2*3600000,Date.now(),farmCalendar(Date.now()).dayIndex,a.acct,t.id);const xp=s.personal.xp,request=rid();s=await a.farm('tea-harvest',{id:t.id,rid:request});assert.deepEqual(s.effect,{tool:'harvest',cells:[[52,47]],item:'farm_tea_leaf',count:2});assert.equal(s.personal.xp,xp);assert.equal(bag(a.acct).farm_tea_leaf,2);s=await a.farm('tea-harvest',{id:t.id,rid:request});assert.equal(s.effect,undefined);assert.equal(bag(a.acct).farm_tea_leaf,2);await b.walk(231,208);assert.equal((await b.farm('tea-uproot',{id:t.id})).effect,undefined);
 });
 await check('pot tea is attached to its stable host and cannot be recovered as an empty pot or moved across rooms',async()=>{
  await a.walk(237,208);let s=await a.farm('pot-place',{c:54,r:47});const p=pot(s,54);s=await a.farm('tea-plant',{potId:p.id});assert(pot(s,54).tea);assert.equal(pot(s,54).crop,null);assert.equal(pot(s,54).plantId,null);const water=s.personal.waterLeft;s=await a.farm('pot-act',{id:p.id,plantId:null,c:54,r:47,tool:'water',dir:3});assert.equal(s.effect,undefined);assert.equal(s.personal.waterLeft,water);assert.equal((await a.farm('pot-pick',{id:p.id})).effect,undefined);assert.equal((await a.farm('pot-move',{id:p.id,c:100,r:3})).effect,undefined);
 });
 await check('mature outdoor pot flowers influence the real beehouse collection without being consumed',async()=>{
  await a.walk(243,208);let s=await a.farm('facility-place',{kind:'bee_house',c:57,r:47});assert(s.farm!.facilities!.some(f=>f.kind==='bee_house'));s=await a.farm('pot-place',{c:58,r:47});const p=pot(s,58);s=await a.farm('pot-seed',{id:p.id,crop:'bluejazz'});assert(pot(s,58).crop);readyPot(a.acct,p.id);store.db.prepare('update farm_facilities set bee_progress_ms=?,bee_at=? where owner=? and c=57 and r=47').run(FARM_BEE_RULES.cycleMs,Date.now(),a.acct);s=await a.farm('bee-collect',{c:57,r:47});assert.equal(s.effect?.item,'farm_honey_bluejazz');assert.equal(pot(s,58).crop!.crop,'bluejazz');assert.equal(bag(a.acct).farm_honey_bluejazz,1);
 });
 await check('another account window cannot mutate the active garden and reconnect retains tea and pot state',async()=>{
  const twin=await connect(aa.account.id,aa.token);await twin.denied('pot-place',{c:56,r:47},/另一窗口/);await twin.close();const before=await a.farm('state');await a.close();a=await connect(aa.account.id,aa.token);const after=await a.farm('state');assert.deepEqual(after.farm!.pots!.map(p=>[p.id,p.c,p.r,p.plantId,p.crop?.crop,p.tea?.id]),before.farm!.pots!.map(p=>[p.id,p.c,p.r,p.plantId,p.crop?.crop,p.tea?.id]));assert.deepEqual(after.farm!.tea!.map(t=>[t.id,t.leafCount,t.lastYieldDay]),before.farm!.tea!.map(t=>[t.id,t.leafCount,t.lastYieldDay]));
 });
 await check('revoking friendship ejects the visitor and stale pot actions cannot use old instance permissions',async()=>{
  const before=bag(b.acct),from=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const s=await b.farm('pot-act',{id:'old',plantId:null,c:54,r:47,tool:'water',dir:3});assert.equal(s.effect,undefined);assert.equal(s.farm,null);assert.deepEqual(bag(b.acct),before);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'pots-tea-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Ephemeral server and disposable accounts; no existing preview or player database touched.','Crop maturity, tea mature/leaf fixtures and hive readiness are accelerated isolated setup; real long-period tea rules are covered by controlled DB tests.','Real socket movement, ownership, crop/tea effects, stale targets, moving claim identity and reconnect were checked; mobile UI and art quality are separate acceptance.']},null,2),'utf8');console.log(`${cases.length} pots/tea WS groups passed`);
}catch(e){mkdirSync(out,{recursive:true});writeFileSync(join(out,'pots-tea-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:e instanceof Error?e.message:String(e)},null,2),'utf8');throw e;
}finally{for(const c of clients)await c.close();const end=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',yes);});server.kill();await end;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-pots-tea-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
