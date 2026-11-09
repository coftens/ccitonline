/** Three-cell scythe harvests over real binary movement and farm messages, isolated from all preview state. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_CROP_BY_ID,FARM_DAY_MS,FARM_XP_LEVELS,FARM_TOOL_REACH,farmCellCenter,farmScytheFootprint,farmRollQuality,
  encodeMove,decodeSnap,packState,type FarmMessage,type FarmEffect,type FarmPlot,type ServerMsg,type SnapEntry} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-scythe-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-scythe-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',serverError:Error|undefined,sequence=0;
const clients:Client[]=[],cases:string[]=[],created:number[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`scythews_${nonce}_${++sequence}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',data=>{log+=String(data);});server.stderr.on('data',data=>{log+=String(data);});server.on('error',error=>{serverError=error;});
class Client{
  ws!:WebSocket;events:ServerMsg[]=[];snaps:{at:number;list:SnapEntry[]}[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;id=0;
  constructor(readonly acct:number,readonly token:string){}
  async connect(restore?:{owner:number;space:'field'|'greenhouse'}){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.binaryType='arraybuffer';
    this.ws.on('message',(data,binary)=>{
      if(binary){const snapshot=decodeSnap(new DataView(data as ArrayBuffer));if(snapshot)this.snaps.push({at:Date.now(),list:snapshot.list});return;}
      const message=JSON.parse(String(data)) as ServerMsg;this.events.push(message);if(message.t==='welcome')this.id=message.me.id;if(message.t==='welcome'||message.t==='warp'||message.t==='fix'){this.x=message.x;this.y=message.y;}
    });
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1,...(restore?{farm:restore.owner,farmSpace:restore.space}:{})});
    await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='welcome',0);await this.wait(m=>m.t==='farm'&&(!restore||m.farm?.owner===restore.owner&&m.farm.space===restore.space),0);await pause(150);return this;
  }
  send(message:unknown){this.ws.send(JSON.stringify(message));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(20);}throw Error(`Scythe WS timeout acct=${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(', ')}`);}
  async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  move(x:number,y:number){const dx=x-this.x,dy=y-this.y;this.x=x;this.y=y;this.ws.send(encodeMove(x,y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));}
  async walk(x:number,y:number){const from=this.events.length;for(let n=0;n<400&&Math.hypot(this.x-x,this.y-y)>.02;n++){const dx=x-this.x,dy=y-this.y,distance=Math.hypot(dx,dy),step=Math.min(.3,distance);this.move(this.x+dx/distance*step,this.y+dy/distance*step);await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'ordinary farm movement should remain accepted');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string)=>{const result=store.register(`scythews_${tag}_${nonce}`,randomUUID(),`镰收${tag}${nonce.slice(0,3)}`,'');if(typeof result==='string')throw Error(result);created.push(result.account.id);return result;};
const spawnClient=async(acct:number,token:string,restore?:Parameters<Client['connect']>[0])=>{const client=new Client(acct,token);clients.push(client);return await client.connect(restore);};
const bag=(acct:number)=>{assert(created.includes(acct));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;};
const progress=(acct:number)=>store.db.prepare('select xp,harvests from farm_accounts where acct=?').get(acct) as {xp:number;harvests:number};
const delta=(before:Record<string,number>,after:Record<string,number>)=>Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])].sort().map(item=>[item,(after[item]??0)-(before[item]??0)] as const).filter(([,count])=>count!==0));
const totals=(effect:FarmEffect)=>{const sum:Record<string,number>={};for(const d of effect.drops??[])sum[d.item]=(sum[d.item]??0)+d.count;return Object.fromEntries(Object.entries(sum).sort(([a],[b])=>a.localeCompare(b)));};
const row=(owner:number,c:number,r:number)=>store.db.prepare('select * from farm_plots where owner=? and c=? and r=?').get(owner,c,r) as {crop:string|null;cycle:string;stolen:number;withered_at:number;growth_ms:number;harvest_count:number};
const crop=(owner:number,c:number,r:number,kind='kale',state:'mature'|'young'|'withered'='mature',quality=false)=>{
  const now=Date.now(),target=FARM_CROP_BY_ID[kind].minutes*60_000;let cycle=randomUUID() as string;
  if(quality){for(let n=0;n<10000;n++){cycle=`ws-quality-${c}-${r}-${n}`;const roll=createHash('sha256').update(`${owner}:${c}:${r}:${cycle}`).digest().readUInt32BE(0)/0x1_0000_0000;if(farmRollQuality(10,'deluxe',roll)==='iridium')break;if(n===9999)throw Error('Unable to create isolated quality fixture');}}
  store.db.prepare(`insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,moist_until,growth_at,withered_at,fertilized,fertilizer)
    values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(owner,c,r,kind,now,now,state==='mature'?now-1:0,cycle,state==='mature'?target:0,target,state==='young'?0:now+FARM_DAY_MS,now,state==='withered'?now:0,quality?1:0,quality?'deluxe':null);
};
const plantState=(message:FarmMessage,c:number,r:number):FarmPlot=>message.farm!.plots.find(p=>p.c===c&&p.r===r)!;
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!serverError&&server.exitCode===null)await pause(30);assert(!serverError);assert(log.includes('[server] '),log);
  const aa=register('A'),bb=register('B');let a=await spawnClient(aa.account.id,aa.token),b=await spawnClient(bb.account.id,bb.token);
  await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);
  store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a.acct);
  store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
  await a.farm('enter');await b.farm('enter',{owner:a.acct});await a.walk(228.7,207);await b.walk(231,208);
  for(const[c,kind]of [[49,'wheat'],[50,'kale'],[51,'wheat']] as const)crop(a.acct,c,47,kind,'mature',true);
  let firstRequest='';
  await check('normal basket harvesting refuses mature wheat and kale for owner and friend without altering crops',async()=>{
    for(const client of [a,b])for(const c of [50,51]){const before=bag(client.acct),original=row(a.acct,c,47),from=client.events.length,state=await client.farm('act',{tool:'harvest',c,r:47,dir:0});assert.equal(state.effect,undefined);assert.deepEqual(bag(client.acct),before);assert.equal(row(a.acct,c,47).crop,original.crop);assert.equal(row(a.acct,c,47).cycle,original.cycle);assert(client.events.slice(from).some(m=>m.t==='toast'&&/镰刀/.test(m.text)));}
  });
  await check('continuous accepted binary walking permits a three-cell sweep with exact mixed-quality drops and no stationary requirement',async()=>{
    const before=bag(a.acct),xp=progress(a.acct),from=a.events.length,observerFrom=b.events.length,snapFrom=b.snaps.length,startX=a.x;firstRequest=rid();await pause(560);
    for(let n=0;n<6;n++){a.move(startX+(n+1)*.1,207);if(n===2)a.send({t:'farm',op:'act',tool:'scythe',c:50,r:47,dir:0,rid:firstRequest});await pause(90);}
    const state=await a.wait(m=>m.t==='farm'&&m.effect?.tool==='scythe',from) as FarmMessage;assert.deepEqual(state.effect!.cells,farmScytheFootprint(50,47,0));assert.deepEqual(totals(state.effect!),delta(before,bag(a.acct)));
    assert.deepEqual(totals(state.effect!),{crop_kale:4,crop_kale_iridium:1,crop_wheat:14,crop_wheat_iridium:2});assert.equal(progress(a.acct).xp-xp.xp,32);assert.equal(progress(a.acct).harvests-xp.harvests,3);
    for(const c of [49,50,51])assert.equal(plantState(state,c,47).crop,null);assert(!a.events.slice(from).some(m=>m.t==='fix'));
    await b.wait(m=>m.t==='farm'&&m.farm?.plots.some(p=>p.c===50&&p.r===47&&!p.crop)===true,observerFrom);assert(!b.events.slice(observerFrom).some(m=>m.t==='farm'&&m.effect),'observer must not receive another players inventory-pickup effect');
    assert(b.snaps.slice(snapFrom).some(s=>s.list.some(p=>p.id===a.id&&p.x>startX+.15&&Math.abs(p.y-207)<.05&&(p.state&4)!==0)),'friend sees accepted moving-state snapshots during the action');
  });
  await check('same request replay and new requests against empty soil cannot duplicate drops or farming experience',async()=>{
    const before=bag(a.acct),xp=progress(a.acct);const replay=await a.farm('act',{tool:'scythe',c:50,r:47,dir:0,rid:firstRequest}),empty=await a.farm('act',{tool:'scythe',c:50,r:47,dir:0});assert.equal(replay.effect,undefined);assert.equal(empty.effect,undefined);assert.deepEqual(bag(a.acct),before);assert.deepEqual(progress(a.acct),xp);
  });
  await check('a sweep harvests only its mature scythe crop while unripe grain and healthy hand-picked vegetables remain intact',async()=>{
    crop(a.acct,49,47,'wheat','young');crop(a.acct,50,47,'kale');crop(a.acct,51,47,'cabbage');const young=row(a.acct,49,47),hand=row(a.acct,51,47),before=bag(a.acct),state=await a.farm('act',{tool:'scythe',c:50,r:47,dir:0});assert.deepEqual(state.effect!.cells,[[50,47]]);assert.equal(state.effect!.drops!.reduce((n,d)=>n+d.count,0),5);assert.deepEqual(totals(state.effect!),delta(before,bag(a.acct)));assert.equal(row(a.acct,49,47).crop,'wheat');assert.equal(row(a.acct,49,47).cycle,young.cycle);assert.equal(row(a.acct,49,47).growth_ms,0);assert.equal(row(a.acct,51,47).crop,'cabbage');assert.equal(row(a.acct,51,47).cycle,hand.cycle);assert.equal(row(a.acct,51,47).harvest_count,hand.harvest_count);
  });
  await check('each side cell enforces its own five-metre range even when the target itself is reachable',async()=>{
    for(const c of [52,53,54])crop(a.acct,c,47,'kale');const target=farmCellCenter(53,47);await a.walk(target.x-3.25,target.y);assert(Math.hypot(a.x-farmCellCenter(54,47).x,a.y-farmCellCenter(54,47).y)>FARM_TOOL_REACH);
    const state=await a.farm('act',{tool:'scythe',c:53,r:47,dir:0});assert.deepEqual(state.effect!.cells,[[53,47],[52,47]]);assert(state.effect!.drops!.every(d=>d.c!==54));assert.equal(row(a.acct,54,47).crop,'kale');const before=bag(a.acct),outOfReach=await a.farm('act',{tool:'scythe',c:54,r:47,dir:0});assert.equal(outOfReach.effect,undefined);assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct,54,47).crop,'kale');
  });
  await check('a friends sweep takes only two permitted normal portions and preserves all standing plants and both players XP',async()=>{
    for(const c of [49,50,51])crop(a.acct,c,48,'kale');await b.walk(229,209);const before=bag(b.acct),ownerBefore=bag(a.acct),ownerXP=progress(a.acct),friendXP=progress(b.acct);const state=await b.farm('act',{tool:'scythe',c:50,r:48,dir:0});assert.deepEqual(state.effect!.cells,[[50,48],[51,48]]);assert.deepEqual(state.effect!.drops,[{c:50,r:48,item:'crop_kale',count:1},{c:51,r:48,item:'crop_kale',count:1}]);assert.deepEqual(delta(before,bag(b.acct)),{crop_kale:2});assert.deepEqual(bag(a.acct),ownerBefore);assert.deepEqual(progress(a.acct),ownerXP);assert.deepEqual(progress(b.acct),friendXP);assert.equal(state.farm!.visitorRemaining,0);for(const c of [49,50,51])assert.equal(row(a.acct,c,48).crop,'kale');assert.equal(row(a.acct,49,48).stolen,0);assert.equal(row(a.acct,50,48).stolen,1);assert.equal(row(a.acct,51,48).stolen,1);
    const after=bag(b.acct),again=await b.farm('act',{tool:'scythe',c:50,r:48,dir:0});assert.equal(again.effect,undefined);assert.deepEqual(bag(b.acct),after);
  });
  await check('visitors never clear the owners weeds or withered crops when swinging the scythe',async()=>{
    store.db.prepare("insert or replace into farm_debris(owner,c,r,kind,hp) values(?,48,48,'weed',1)").run(a.acct);crop(a.acct,47,48,'wheat','withered');await b.walk(225,209);const before=bag(b.acct),state=await b.farm('act',{tool:'scythe',c:48,r:48,dir:0});assert.equal(state.effect,undefined);assert.deepEqual(bag(b.acct),before);assert(store.db.prepare('select 1 from farm_debris where owner=? and c=48 and r=48').get(a.acct));assert(row(a.acct,47,48).withered_at>0);assert.equal(row(a.acct,47,48).crop,'wheat');
  });
  await check('closing the garden ejects a connected visitor and stale scythe requests cannot change stock',async()=>{
    const from=b.events.length;await a.farm('open',{value:false});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const before=bag(b.acct),plants=[49,50,51].map(c=>row(a.acct,c,48)),state=await b.farm('act',{tool:'scythe',c:50,r:48,dir:0});assert.equal(state.effect,undefined);assert.equal(state.farm,null);assert.deepEqual(bag(b.acct),before);assert.deepEqual([49,50,51].map(c=>row(a.acct,c,48)),plants);await a.farm('open',{value:true});
  });
  await check('ending the relationship over WebSocket immediately revokes the visitors previous farm context',async()=>{
    await b.farm('enter',{owner:a.acct});await b.walk(229,209);const before=bag(b.acct),from=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const state=await b.farm('act',{tool:'scythe',c:50,r:48,dir:0});assert.equal(state.effect,undefined);assert.equal(state.farm,null);assert.deepEqual(bag(b.acct),before);assert(!store.db.prepare('select 1 from relations where a=? and b=?').get(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct)));
  });
  await check('a second owner window cannot control the first windows field or produce an extra scythe payout',async()=>{
    const twin=await spawnClient(a.acct,aa.token),before=bag(a.acct),from=twin.events.length;twin.send({t:'farm',op:'act',tool:'scythe',c:54,r:47,dir:0,rid:rid()});await twin.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),from);assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct,54,47).crop,'kale');assert(!twin.events.slice(from).some(m=>m.t==='farm'&&m.effect));await twin.close();
  });
  await check('greenhouse scythe work remains in its own room and public or field requests cannot touch those crops',async()=>{
    await a.farm('leave');store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);await a.close();a=await spawnClient(aa.account.id,aa.token,{owner:aa.account.id,space:'greenhouse'});await a.walk(340,131);
    for(const c of [104,105,106])crop(a.acct,c,9,'kale','mature',true);crop(a.acct,50,47,'wheat');const outside=row(a.acct,50,47),before=bag(a.acct),rejected=await a.farm('act',{tool:'scythe',c:50,r:47,dir:0});assert.equal(rejected.effect,undefined);assert.deepEqual(bag(a.acct),before);assert.equal(row(a.acct,50,47).crop,outside.crop);
    const publicBefore=bag(b.acct),publicAttempt=await b.farm('act',{tool:'scythe',c:105,r:9,dir:0});assert.equal(publicAttempt.effect,undefined);assert.deepEqual(bag(b.acct),publicBefore);
    const state=await a.farm('act',{tool:'scythe',c:105,r:9,dir:0});assert.equal(state.farm!.space,'greenhouse');assert.deepEqual(state.effect!.cells,farmScytheFootprint(105,9,0));assert(state.effect!.drops!.every(d=>d.c>=104&&d.c<=106&&d.r===9));assert.deepEqual(totals(state.effect!),delta(before,bag(a.acct)));assert.equal(row(a.acct,50,47).crop,'wheat');for(const c of [104,105,106])assert.equal(row(a.acct,c,9).crop,null);
  });
  await check('disconnect reconnect retains the harvested empty soil exact quality inventory and no repeated payout',async()=>{
    const before=bag(a.acct),xp=progress(a.acct);await a.close();a=await spawnClient(aa.account.id,aa.token,{owner:aa.account.id,space:'greenhouse'});const state=await a.farm('state');assert.equal(state.farm!.space,'greenhouse');for(const c of [104,105,106])assert.equal(plantState(state,c,9).crop,null);assert.deepEqual(bag(a.acct),before);assert.deepEqual(progress(a.acct),xp);const repeated=await a.farm('act',{tool:'scythe',c:105,r:9,dir:0});assert.equal(repeated.effect,undefined);assert.deepEqual(bag(a.acct),before);assert.deepEqual(progress(a.acct),xp);
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'scythe-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['An ephemeral local server and disposable SQLite accounts were used; ports 5208/8807/8787 and existing player state were not touched.','Mature/young/withered crops, guaranteed quality cycles, experience and greenhouse ownership are isolated fixtures, not a real growth wait or economy proof.','Real binary movement, moving observer snapshots, request/receipt handling, permissions, space isolation and reconnect were checked; browser visuals and client click/touch cadence are not covered.','Tractor harvesting is covered by the separate database suite and is not repeated through driving in this WebSocket run.']},null,2),'utf8');console.log(`${cases.length} scythe WebSocket groups passed`);
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'scythe-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error)},null,2),'utf8');throw error;
}finally{
  for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-scythe-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
