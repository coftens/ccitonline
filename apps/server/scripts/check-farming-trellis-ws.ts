/** Real trellis planting, movement and lifecycle messages on an isolated localhost server and disposable SQLite state. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_CROP_BY_ID,FARM_DAY_MS,FARM_XP_LEVELS,FARM_TRELLIS_HALF,PLAYER_RADIUS,FARM_GREENHOUSE_AREA,
  farmCellCenter,farmRollQuality,farmLiveTrellis,encodeMove,packState,type FarmMessage,type FarmPlot,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-trellis-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-trellis-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let sequence=0,log='',serverError:Error|undefined;
const clients:Client[]=[],cases:string[]=[],created:number[]=[],guardTimings:{name:string;ms:number}[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`tw_${nonce}_${++sequence}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',data=>{log+=String(data);});server.stderr.on('data',data=>{log+=String(data);});server.on('error',error=>{serverError=error;});
class Client{
  ws!:WebSocket;events:ServerMsg[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;id=0;
  constructor(readonly acct:number,readonly token:string){}
  async connect(restore?:{owner:number;space:'field'|'greenhouse'}){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(binary)return;const m=JSON.parse(String(raw)) as ServerMsg;this.events.push(m);if(m.t==='welcome')this.id=m.me.id;if(m.t==='welcome'||m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1,...(restore?{farm:restore.owner,farmSpace:restore.space}:{})});
    await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='welcome',0);await this.wait(m=>m.t==='farm'&&(!restore||m.farm?.owner===restore.owner&&m.farm.space===restore.space),0);await pause(150);return this;
  }
  send(message:unknown){this.ws.send(JSON.stringify(message));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(15);}throw Error(`Trellis WS timeout acct=${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(', ')}`);}
  async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  async denied(op:string,fields:Record<string,unknown>,reason:RegExp){await pause(560);const from=this.events.length,started=performance.now();this.send({t:'farm',op,rid:rid(),...fields});const message=await this.wait(m=>m.t==='toast',from);assert(message.t==='toast');assert.match(message.text,reason);const elapsed=performance.now()-started;await pause(45);assert(!this.events.slice(from).some(m=>m.t==='farm'&&m.effect));return elapsed;}
  move(x:number,y:number){const dx=x-this.x,dy=y-this.y;this.x=x;this.y=y;this.ws.send(encodeMove(x,y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));}
  async walk(x:number,y:number){const from=this.events.length;for(let n=0;n<500&&Math.hypot(this.x-x,this.y-y)>.02;n++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.3,d);this.move(this.x+dx/d*step,this.y+dy/d*step);await pause(85);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'normal route must remain traversable');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string)=>{const result=store.register(`tw_${tag}_${nonce}`,randomUUID(),`棚架${tag}${nonce.slice(0,3)}`,'');if(typeof result==='string')throw Error(result);created.push(result.account.id);return result;};
const connect=async(acct:number,token:string,restore?:Parameters<Client['connect']>[0])=>{const client=new Client(acct,token);clients.push(client);return await client.connect(restore);};
const bag=(acct:number)=>{assert(created.includes(acct));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;};
const grant=(acct:number,items:Record<string,number>)=>{const current=bag(acct);for(const[id,count]of Object.entries(items))current[id]=(current[id]??0)+count;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(current),acct);};
const progress=(acct:number)=>store.db.prepare('select xp,harvests from farm_accounts where acct=?').get(acct) as {xp:number;harvests:number};
const plot=(state:FarmMessage,c=105,r=9):FarmPlot=>state.farm!.plots.find(p=>p.c===c&&p.r===r)!;
const row=(owner:number,c=105,r=9)=>store.db.prepare('select * from farm_plots where owner=? and c=? and r=?').get(owner,c,r) as {crop:string|null;cycle:string;stolen:number;withered_at:number;fertilizer:string|null;moist_until:number;growth_target_ms:number};
const revision=(owner:number)=>store.db.prepare('update farm_accounts set revision=revision+1 where acct=?').run(owner);
const fixture=(owner:number,c:number,r:number,state:'young'|'mature'|'withered'='young',quality=false)=>{
  const now=Date.now(),target=FARM_CROP_BY_ID.greenbean.minutes*60_000;let cycle:string=randomUUID();
  if(quality){for(let n=0;n<10000;n++){cycle=`tw-quality-${c}-${r}-${n}`;const roll=createHash('sha256').update(`${owner}:${c}:${r}:${cycle}`).digest().readUInt32BE(0)/0x1_0000_0000;if(farmRollQuality(10,'deluxe',roll)==='iridium')break;if(n===9999)throw Error('quality fixture not found');}}
  store.db.prepare(`insert or replace into farm_plots(owner,c,r,crop,cycle,planted_at,watered_at,ready_at,growth_ms,growth_target_ms,moist_until,growth_at,withered_at,fertilized,fertilizer)
    values(?,?,?,'greenbean',?,?,?,?,?,?,?,?,?,?,?)`).run(owner,c,r,cycle,now,now,state==='mature'?now-1:0,state==='mature'?target:0,target,now+FARM_DAY_MS,now,state==='withered'?now:0,quality?1:0,quality?'deluxe':null);
};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
const rootPoint=farmCellCenter(105,9);
const collision=async(client:Client,c=105,r=9)=>{
  const point=farmCellCenter(c,r);await client.walk(point.x,point.y+1.4);const from=client.events.length;
  for(let n=0;n<8;n++){client.move(point.x,client.y-.2);await pause(90);}
  const fixes=client.events.slice(from).filter((m):m is Extract<ServerMsg,{t:'fix'}>=>m.t==='fix');assert(fixes.length>0,'small steps must be corrected by the live root');assert(client.y>=point.y+FARM_TRELLIS_HALF+PLAYER_RADIUS-.03);await client.walk(point.x,point.y+2);
};
try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!serverError&&server.exitCode===null)await pause(30);assert(!serverError);assert(log.includes('[server] '),log);
  const aa=register('A'),bb=register('B');let a=await connect(aa.account.id,aa.token),b=await connect(bb.account.id,bb.token);await a.farm('claim');await b.farm('claim');
  store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,xp=? where acct=?').run(FARM_XP_LEVELS[10],a.acct);
  store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());grant(a.acct,{seed_greenbean:12});await a.close();await b.close();a=await connect(aa.account.id,aa.token,{owner:aa.account.id,space:'greenhouse'});b=await connect(bb.account.id,bb.token,{owner:aa.account.id,space:'greenhouse'});
  await a.walk(rootPoint.x,rootPoint.y+2);await b.walk(rootPoint.x,rootPoint.y);
  let seedReceipt='';
  await check('a real peer standing on the proposed trellis prevents planting before any seed or request is consumed',async()=>{
    const tilled=await a.farm('act',{tool:'hoe',c:105,r:9,dir:3});assert.equal(plot(tilled).crop,null);const before=bag(a.acct);seedReceipt=rid();const elapsed=await a.denied('act',{tool:'seed',crop:'greenbean',c:105,r:9,dir:3,rid:seedReceipt},/有人站着/);guardTimings.push({name:'occupied root',ms:elapsed});assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct).crop,null);assert(!store.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(a.acct,seedReceipt));
    await b.walk(rootPoint.x+2,rootPoint.y);const state=await a.farm('act',{tool:'seed',crop:'greenbean',c:105,r:9,dir:3,rid:seedReceipt});assert.equal(plot(state).crop,'greenbean');assert.equal(bag(a.acct).seed_greenbean,before.seed_greenbean-1);assert.equal(state.effect?.tool,'seed');
  });
  await check('new seedlings block repeated sub-cell binary movement and duplicate seed attempts consume nothing',async()=>{
    await collision(a);const before=bag(a.acct),cycle=row(a.acct).cycle;await a.denied('act',{tool:'seed',crop:'greenbean',c:105,r:9,dir:3,rid:seedReceipt},/没有作物|已经种|开垦/);await a.denied('act',{tool:'seed',crop:'greenbean',c:105,r:9,dir:3},/没有作物|已经种|开垦/);assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct).cycle,cycle);
  });
  await check('ripe trellises still block movement and cannot be uprooted or damaged by generic axes or scythes',async()=>{
    fixture(a.acct,105,9,'mature',true);revision(a.acct);await pause(1100);await a.farm('state');await collision(a);const before=bag(a.acct),cycle=row(a.acct).cycle;
    for(const [op,fields]of [['trellis-uproot',{c:105,r:9}],['act',{tool:'axe',c:105,r:9,dir:3}],['act',{tool:'scythe',c:105,r:9,dir:3}]] as const){const state=await a.farm(op,fields);assert.equal(state.effect,undefined);assert.equal(row(a.acct).cycle,cycle);assert.equal(row(a.acct).crop,'greenbean');assert.deepEqual(bag(a.acct),before);}
  });
  await check('normal basket harvest grants the real quality split and preserves a living blocking regrowth plant',async()=>{
    const before=bag(a.acct),xp=progress(a.acct),cycle=row(a.acct).cycle,state=await a.farm('act',{tool:'harvest',c:105,r:9,dir:3});assert.equal(state.effect?.tool,'harvest');assert.equal((bag(a.acct).crop_greenbean??0)-(before.crop_greenbean??0),4);assert.equal((bag(a.acct).crop_greenbean_iridium??0)-(before.crop_greenbean_iridium??0),1);assert.equal(plot(state).crop,'greenbean');assert.notEqual(plot(state).cycle,cycle);assert.equal(plot(state).growthTargetMs,60*60_000);assert.equal(plot(state).harvestCount,1);assert.equal(progress(a.acct).xp-xp.xp,12);assert(farmLiveTrellis(plot(state)));await collision(a);
    const empty=await a.farm('act',{tool:'harvest',c:105,r:9,dir:3});assert.equal(empty.effect,undefined);assert.equal(bag(a.acct).crop_greenbean_iridium,1);
  });
  await check('visitors may inspect but cannot uproot and same-account second windows cannot take farm control',async()=>{
    const before=bag(a.acct),cycle=row(a.acct).cycle,visitor=await b.farm('trellis-uproot',{c:105,r:9});assert.equal(visitor.effect,undefined);assert.equal(row(a.acct).cycle,cycle);assert.deepEqual(bag(a.acct),before);
    const twin=await connect(a.acct,aa.token);await twin.denied('trellis-uproot',{c:105,r:9},/另一窗口/);assert.equal(row(a.acct).cycle,cycle);await twin.close();
  });
  await check('disconnect reconnect preserves plant cycle fertilizer and inventory then owner removal keeps soil without refunds',async()=>{
    const expected=row(a.acct),before=bag(a.acct),xp=progress(a.acct);await a.close();a=await connect(aa.account.id,aa.token,{owner:aa.account.id,space:'greenhouse'});const restored=await a.farm('state');assert.equal(plot(restored).cycle,expected.cycle);assert.equal(plot(restored).fertilizer,'deluxe');assert.deepEqual(bag(a.acct),before);await collision(a);
    const request=rid(),removed=await a.farm('trellis-uproot',{c:105,r:9,rid:request});assert.deepEqual(removed.effect,{tool:'axe',cells:[[105,9]]});assert.equal(plot(removed).crop,null);assert.equal(plot(removed).fertilizer,'deluxe');assert.equal(plot(removed).moistUntil,expected.moist_until);assert.deepEqual(bag(a.acct),before);assert.deepEqual(progress(a.acct),xp);assert.equal((await a.farm('trellis-uproot',{c:105,r:9,rid:request})).effect,undefined);assert.equal((await a.farm('trellis-uproot',{c:105,r:9})).effect,undefined);assert.deepEqual(bag(a.acct),before);await a.walk(rootPoint.x,rootPoint.y);await a.walk(rootPoint.x,rootPoint.y+2);
    const planted=await a.farm('act',{tool:'seed',crop:'greenbean',c:105,r:9,dir:3});assert(farmLiveTrellis(plot(planted)));const newCycle=plot(planted).cycle;assert.equal((await a.farm('trellis-uproot',{c:105,r:9,rid:request})).effect,undefined);assert.equal(row(a.acct).cycle,newCycle);
  });
  await check('withered trellises release collision while leaving a dead plant that normal scythe cleanup can remove',async()=>{
    const before=bag(a.acct);store.db.prepare('update farm_plots set withered_at=?,ready_at=0 where owner=? and c=105 and r=9').run(Date.now(),a.acct);revision(a.acct);await pause(1100);const state=await a.farm('state');assert(!farmLiveTrellis(plot(state)));assert(plot(state).witheredAt!>0);await a.walk(rootPoint.x,rootPoint.y);const cleared=await a.farm('act',{tool:'scythe',c:105,r:9,dir:0});assert.equal(plot(cleared).crop,null);assert.deepEqual(bag(a.acct),before);await a.walk(rootPoint.x,rootPoint.y+2);
  });
  await check('remote and cross-space uproot requests leave healthy trellises intact and do not affect inventory',async()=>{
    fixture(a.acct,109,3);fixture(a.acct,48,46);revision(a.acct);const before=bag(a.acct);for(const[c,r]of [[109,3],[48,46]] as const){const state=await a.farm('trellis-uproot',{c,r});assert.equal(state.effect,undefined);assert.equal(row(a.acct,c,r).crop,'greenbean');assert.deepEqual(bag(a.acct),before);}
  });
  await check('greenhouse edge crops keep the wooden rim route to the trough and southern exit reachable by actual movement',async()=>{
    await a.walk(327,131);await a.walk(327,129);const seeded=await a.farm('act',{tool:'hoe',c:100,r:9,dir:2});assert.equal(plot(seeded,100,9).crop,null);const placed=await a.farm('act',{tool:'seed',crop:'greenbean',c:100,r:9,dir:2});assert.equal(plot(placed,100,9).crop,'greenbean');
    await a.walk(327,107);await a.walk(FARM_GREENHOUSE_AREA.trough.x,FARM_GREENHOUSE_AREA.trough.y+2);store.db.prepare('update farm_accounts set water_left=0 where acct=?').run(a.acct);assert.equal((await a.farm('refill')).personal.waterLeft,40);await a.walk(327,107);await a.walk(327,133);await a.walk(FARM_GREENHOUSE_AREA.exit.x,FARM_GREENHOUSE_AREA.exit.y);assert.equal((await a.farm('greenhouse-leave')).farm!.space,'field');
  });
  await check('a new field trellis cannot seal the last return route of a same-farm visitor on the other side',async()=>{
    await a.farm('leave');await b.farm('leave');store.db.prepare('delete from farm_plots where owner=? and c<94').run(a.acct);for(let c=0;c<FARM_AREA.cols;c++)if(c!==50)fixture(a.acct,c,46);store.db.prepare('insert into farm_plots(owner,c,r) values(?,50,46)').run(a.acct);revision(a.acct);await pause(1100);await a.farm('enter');await b.farm('enter',{owner:a.acct});const gap=farmCellCenter(50,46);await a.walk(gap.x,gap.y+2);await b.walk(gap.x,gap.y+2);await b.walk(gap.x,gap.y-2);
    const before=bag(a.acct),from=b.events.length,elapsed=await a.denied('act',{tool:'seed',crop:'greenbean',c:50,r:46,dir:3},/回入口的路/);guardTimings.push({name:'94-cell row with visitor across final gap',ms:elapsed});assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct,50,46).crop,null);await b.walk(gap.x,gap.y+2);assert(!b.events.slice(from).some(m=>m.t==='fix'));const state=await a.farm('state');assert.equal(state.farm!.plots.filter(p=>p.r===46&&p.crop==='greenbean').length,93);
  });
  await check('ending the relationship revokes old visitor trellis removal requests without touching owner plants',async()=>{
    const before=bag(b.acct),from=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const state=await b.farm('trellis-uproot',{c:49,r:46});assert.equal(state.effect,undefined);assert.equal(state.farm,null);assert.deepEqual(bag(b.acct),before);assert.equal(row(a.acct,49,46).crop,'greenbean');
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'trellis-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,guardTimings,limitations:['Ephemeral local server and disposable SQLite accounts only; no preview ports 5208/8807 or production state were touched.','Maturity, guaranteed quality, withering, greenhouse ownership and the 94-cell adversarial row are isolated fixtures; no real two-hour growth or season wait was performed.','Successful seed, harvest, uproot, watering and movement used real WebSocket requests. Footprint/escape refusals verify main.ts same-space peer collection.','Recorded guard timings include localhost transport and polling, are diagnostic only, and are not a server-load benchmark.','Client pointer routing, pixel art, destructive-action confirmation UI and mobile layout are validated separately; no UI confirmation is claimed here.']},null,2),'utf8');console.log(`${cases.length} trellis WebSocket groups passed`);
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'trellis-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error),guardTimings},null,2),'utf8');throw error;
}finally{
  for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-trellis-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
