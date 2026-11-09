/** Harvest-sharing transport validation with a disposable server, ephemeral port and isolated inventory. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {inflateSync} from 'node:zlib';
import WebSocket from 'ws';
import {FARM_AREA,FARM_SHARE_RULES,FARM_SHARE_STATIONS,PLAYER_RADIUS,Interiors,World,blockFishingHut,installFarmWorks,installFarmProcurement,installFarmSharing,encodeMove,packState,farmShareSlotPoint,
  type CampusMeta,type FarmShareState,type FarmShareBasket,type FarmMessage,type ServerMsg,type InteriorsData} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-sharing-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-sharing-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
assert(![5208,8807,8787].includes(port),'sharing checks must never use preview or production ports');
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',serverError:Error|undefined,sequence=0;
const clients:Client[]=[],accounts:number[]=[],cases:string[]=[],limitations:string[]=[];
const gardenPoint=farmShareSlotPoint('garden',0)!,gardenApproach={x:gardenPoint.x,y:gardenPoint.y+2};
// Fixed regression corridors from the user's layout correction; these stay clear even if stalls move again.
const releasedPaths=[{name:'garden stone walkway',xFrom:334,xTo:346,y:216},{name:'canteen plaza corridor',xFrom:614,xTo:626,y:584},{name:'canteen pedestrian sidewalk',xFrom:614,xTo:626,y:591}];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`sws_${nonce}_${++sequence}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',data=>{log+=String(data);});server.stderr.on('data',data=>{log+=String(data);});server.on('error',error=>{serverError=error;});
class Client{
  ws!:WebSocket;events:ServerMsg[]=[];x=gardenApproach.x;y=gardenApproach.y;id=0;line=1;
  constructor(readonly acct:number|null,readonly token?:string){}
  async connect(options:{x?:number;y?:number;line?:number;b?:string;f?:number}={}){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message',(raw,binary)=>{if(binary)return;const message=JSON.parse(String(raw)) as ServerMsg;this.events.push(message);if(message.t==='welcome'){this.id=message.me.id;this.line=message.line;}if(message.t==='welcome'||message.t==='warp'||message.t==='fix'||message.t==='level'){this.x=message.x;this.y=message.y;}});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',...(this.token?{token:this.token}:{}),...gardenApproach,line:1,...options});
    await this.wait(m=>m.t==='welcome',0);if(this.acct!==null)await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farmShare',0);return this;
  }
  send(message:unknown){this.ws.send(JSON.stringify(message));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(20);}throw Error(`Sharing WS timeout acct=${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t==='farmShare'?`${m.t}:${m.accepted}:${m.reason}`:m.t).join(', ')}`);}
  async share(op:string,fields:Record<string,unknown>={}){
    await pause(310);const start=this.events.length,request={t:'farmShare',op,...(op==='state'?{}:{rid:rid()}),...fields};this.send(request);
    return await this.wait(m=>m.t==='farmShare'&&(op==='state'?m.accepted!==undefined:m.rid===(request as {rid?:string}).rid),start) as FarmShareState;
  }
  async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const start=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',start) as FarmMessage;}
  async tp(x:number,y:number){await pause(310);const start=this.events.length;this.x=x;this.y=y;this.send({t:'tp',x,y});await pause(310);assert(!this.events.slice(start).some(m=>m.t==='fix'),`test landing (${x},${y}) must be walkable`);}
  async setLine(line:number){const start=this.events.length;this.send({t:'line',n:line});await this.wait(m=>m.t==='welcome'&&m.line===line,start);await pause(310);}
  async walk(x:number,y:number){const start=this.events.length;for(let n=0;n<150&&Math.hypot(this.x-x,this.y-y)>.02;n++){const dx=x-this.x,dy=y-this.y,distance=Math.hypot(dx,dy),step=Math.min(.3,distance);this.x+=dx/distance*step;this.y+=dy/distance*step;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(100);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(start).some(m=>m.t==='fix'),'ordinary clear-path movement should be accepted');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string)=>{const result=store.register(`sws_${tag}_${nonce}`,randomUUID(),`分享${tag}${nonce.slice(0,3)}`,'');if(typeof result==='string')throw Error(result);accounts.push(result.account.id);return result;};
const raw=(acct:number)=>{assert(accounts.includes(acct));const row=store.db.prepare('select bag,coins,rep,quest_total from accounts where id=?').get(acct) as {bag:string;coins:number;rep:number;quest_total:number};return {...row,bag:JSON.parse(row.bag) as Record<string,number>};};
const grant=(acct:number,item:string,quantity:number)=>{const current=raw(acct);store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...current.bag,[item]:(current.bag[item]??0)+quantity}),acct);};
const count=(acct:number,item:string)=>raw(acct).bag[item]??0;
const basket=(state:FarmShareState,id:string)=>state.baskets.find(b=>b.id===id)!;
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
const spawnClient=async(acct:number|null,token?:string,options:Parameters<Client['connect']>[0]={})=>{const client=new Client(acct,token);clients.push(client);return await client.connect(options);};
const place=async(owner:Client,quantity=3,item='fruit_apple_gold',audience:'everyone'|'relations'='everyone',slot=0)=>{
  assert(owner.acct);grant(owner.acct,item,quantity);const state=await owner.share('place',{station:'garden',slot,item,quantity,audience});assert(state.accepted,state.reason);assert(state.mine);return state.mine;
};
try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!serverError&&server.exitCode===null)await pause(30);assert(!serverError);assert(log.includes('[server] '),log);
  await check('relocated sharing desks leave the complete former stone plaza and sidewalk corridors walkable in the real World',async()=>{
    const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
    const grid=new Uint8Array(inflateSync(readFileSync(new URL('../../client/public/campus/campus.bin',import.meta.url)))),world=new World(meta,grid);
    blockFishingHut(world);installFarmWorks(world);installFarmProcurement(world);installFarmSharing(world);
    for(const path of releasedPaths)for(let x=path.xFrom;x<=path.xTo;x+=.25)assert(!world.circleBlocked(x,path.y,PLAYER_RADIUS),`${path.name} remains obstructed at (${x},${path.y})`);
    for(const station of FARM_SHARE_STATIONS)assert(world.circleBlocked(station.x,station.y-.5,PLAYER_RADIUS),`${station.id} desk must retain its own collider`);
  });
  const guest=await spawnClient(null),aa=register('A'),bb=register('B'),cc=register('C');let a=await spawnClient(aa.account.id,aa.token),b=await spawnClient(bb.account.id,bb.token);const c=await spawnClient(cc.account.id,cc.token);
  let first:FarmShareBasket;
  await check('public placement escrows real inventory and each same-line viewer receives its own owner/take flags',async()=>{
    grant(a.acct!,'fruit_apple_gold',5);const before=raw(a.acct!),fromB=b.events.length,fromGuest=guest.events.length,request=rid();const state=await a.share('place',{station:'garden',slot:0,item:'fruit_apple_gold',quantity:3,audience:'everyone',rid:request});assert(state.accepted,state.reason);first=state.mine!;assert(first);assert.equal(first.remaining,3);assert.equal(first.expiresAt-first.createdAt,FARM_SHARE_RULES.lifetimeMs);assert(first.mine&&!first.canTake&&!first.claimed);assert.equal(count(a.acct!,'fruit_apple_gold'),before.bag.fruit_apple_gold-3);
    assert.equal(state.effect?.kind,'place');assert.equal(state.effect?.actor,a.acct);assert.equal(state.effect?.count,3);assert.equal(state.effect?.item,'fruit_apple_gold');assert.equal(state.effect?.x,a.x);assert.equal(state.effect?.y,a.y);assert.notEqual(a.id,a.acct,'peer id must differ so actor assertions catch ID confusion');
    const observer=await b.wait(m=>m.t==='farmShare'&&m.effect?.id===state.effect!.id,fromB) as FarmShareState;assert(!basket(observer,first.id).mine&&basket(observer,first.id).canTake);assert.equal(observer.mine,null);assert.equal(observer.effect?.actor,a.acct);
    const anonymous=await guest.wait(m=>m.t==='farmShare'&&m.baskets.some(v=>v.id===first.id),fromGuest) as FarmShareState;assert(!basket(anonymous,first.id).canTake);assert.equal(anonymous.mine,null);
    const refresh=await a.wait(m=>m.t==='self'&&m.s?.bag.fruit_apple_gold===2,0);assert(refresh.t==='self');assert.equal(raw(a.acct!).coins,before.coins);assert.equal(raw(a.acct!).rep,before.rep);
    const replay=await a.share('place',{station:'garden',slot:0,item:'fruit_apple_gold',quantity:3,audience:'everyone',rid:request});assert(!replay.accepted);assert.equal(replay.effect,undefined);assert.equal(count(a.acct!,'fruit_apple_gold'),2);
  });
  await check('taking grants one exact-quality portion and broadcasts one actor-account effect without duplicate rewards',async()=>{
    const before=raw(b.acct!),fromA=a.events.length,request=rid(),state=await b.share('take',{id:first.id,rid:request});assert(state.accepted,state.reason);assert.equal(count(b.acct!,first.item),(before.bag[first.item]??0)+1);assert.equal(state.effect?.count,1);assert.equal(state.effect?.actor,b.acct);assert.equal(state.effect?.item,first.item);assert(basket(state,first.id).claimed&&!basket(state,first.id).canTake);
    const observer=await a.wait(m=>m.t==='farmShare'&&m.effect?.id===state.effect!.id,fromA) as FarmShareState;assert.equal(observer.mine!.remaining,2);assert.equal(observer.effect?.actor,b.acct);
    const observed=a.events.length,replay=await b.share('take',{id:first.id,rid:request});assert(!replay.accepted);assert.equal(replay.effect,undefined);const second=await b.share('take',{id:first.id});assert(!second.accepted);assert.equal(second.effect,undefined);assert(!a.events.slice(observed).some(m=>m.t==='farmShare'&&m.effect));assert.equal(count(b.acct!,first.item),1);assert.equal(raw(b.acct!).coins,before.coins);assert.equal(raw(b.acct!).rep,before.rep);assert.equal(raw(b.acct!).quest_total,before.quest_total);
  });
  await check('anonymous viewers and unrelated reclaim requests are rejected without effect or basket changes',async()=>{
    const guestTake=await guest.share('take',{id:first.id});assert(!guestTake.accepted);assert.match(guestTake.reason!,/登录/);assert.equal(guestTake.effect,undefined);const before=raw(b.acct!),reclaim=await b.share('reclaim',{id:first.id});assert(!reclaim.accepted);assert.match(reclaim.reason!,/自己的/);assert.equal(reclaim.effect,undefined);assert.deepEqual(raw(b.acct!),before);assert.equal((await a.share('state')).mine!.remaining,2);
  });
  await check('owner reclaim refunds only remaining portions and replay never repeats the refund effect',async()=>{
    const before=count(a.acct!,first.item),fromB=b.events.length,request=rid(),state=await a.share('reclaim',{id:first.id,rid:request});assert(state.accepted);assert.equal(state.effect?.kind,'reclaim');assert.equal(state.effect?.actor,a.acct);assert.equal(state.effect?.count,2);assert.equal(count(a.acct!,first.item),before+2);assert.equal(state.mine,null);assert(!state.baskets.some(v=>v.id===first.id));await b.wait(m=>m.t==='farmShare'&&m.effect?.id===state.effect!.id,fromB);const repeated=await a.share('reclaim',{id:first.id,rid:request});assert(!repeated.accepted);assert.equal(repeated.effect,undefined);assert.equal(count(a.acct!,first.item),before+2);
  });
  await check('distant clients cannot place or take a nearby basket through stale target IDs',async()=>{
    const shared=await place(a);await c.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);const before=raw(c.acct!),take=await c.share('take',{id:shared.id});assert(!take.accepted);assert.match(take.reason!,/走近/);assert.equal(take.effect,undefined);assert.deepEqual(raw(c.acct!),before);grant(c.acct!,'farm_bread',1);const denied=await c.share('place',{station:'garden',slot:1,item:'farm_bread',quantity:1,audience:'everyone'});assert(!denied.accepted);assert.match(denied.reason!,/走近/);assert.equal(count(c.acct!,'farm_bread'),1);await c.tp(gardenApproach.x,gardenApproach.y);assert((await a.share('reclaim',{id:shared.id})).accepted);
  });
  await check('public lines isolate visible baskets mutations and effects while an owner retains the remote-line pointer',async()=>{
    await c.setLine(2);const fromC=c.events.length,shared=await place(a);assert(!(await c.share('state')).baskets.some(v=>v.id===shared.id));assert(!c.events.slice(fromC).some(m=>m.t==='farmShare'&&m.effect));const denied=await c.share('take',{id:shared.id});assert(!denied.accepted);assert.match(denied.reason!,/线路/);assert.equal(denied.effect,undefined);
    await a.setLine(2);const own=await a.share('state');assert.equal(own.baskets.length,0);assert.equal(own.mine!.id,shared.id);assert.equal(own.mine!.line,1);assert(!(await a.share('reclaim',{id:shared.id})).accepted);await a.setLine(1);assert((await a.share('reclaim',{id:shared.id})).accepted);await c.setLine(1);
  });
  await check('relationship revocation rejects a previously permitted basket request over the real relation protocol',async()=>{
    const from=b.events.length;a.send({t:'relask',to:b.id,kind:'friend'});await b.wait(m=>m.t==='relask'&&m.from.id===a.id,from);const selfA=a.events.length;b.send({t:'relans',from:a.id,kind:'friend',ok:true});await a.wait(m=>m.t==='self'&&!!m.s?.rels.some(r=>r.acct===b.acct),selfA);
    const shared=await place(a,3,'farm_bread','relations'),permitted=await b.share('state');assert(basket(permitted,shared.id).canTake);const stale={t:'farmShare',op:'take',id:shared.id,rid:rid()},fromEnd=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='self'&&!m.s?.rels.some(r=>r.acct===a.acct),fromEnd);await pause(310);const before=count(b.acct!,shared.item),fromTake=b.events.length;b.send(stale);const denied=await b.wait(m=>m.t==='farmShare'&&m.rid===stale.rid,fromTake) as FarmShareState;assert(!denied.accepted);assert.match(denied.reason!,/关系/);assert.equal(denied.effect,undefined);assert(!basket(denied,shared.id).canTake);assert.equal(count(b.acct!,shared.item),before);assert.equal((await a.share('state')).mine!.remaining,3);assert((await a.share('reclaim',{id:shared.id})).accepted);
  });
  await check('two real sockets racing for the last portion grant once and identify only the winning account in the effect',async()=>{
    const shared=await place(a,1,'fruit_cherry_iridium'),beforeB=count(b.acct!,shared.item),beforeC=count(c.acct!,shared.item),fromA=a.events.length;await pause(310);const fromB=b.events.length,fromC=c.events.length,br=rid(),cr=rid();b.send({t:'farmShare',op:'take',id:shared.id,rid:br});c.send({t:'farmShare',op:'take',id:shared.id,rid:cr});const replies=await Promise.all([b.wait(m=>m.t==='farmShare'&&m.rid===br,fromB),c.wait(m=>m.t==='farmShare'&&m.rid===cr,fromC)]) as FarmShareState[];assert.equal(replies.filter(s=>s.accepted).length,1);assert.equal(count(b.acct!,shared.item)-beforeB+count(c.acct!,shared.item)-beforeC,1);const winner=replies.find(s=>s.accepted)!,loser=replies.find(s=>!s.accepted)!;assert.equal(winner.effect?.count,1);assert.equal(winner.effect?.actor,replies[0].accepted?b.acct:c.acct);assert.equal(loser.effect,undefined);assert.equal(a.events.slice(fromA).filter(m=>m.t==='farmShare'&&m.effect?.kind==='take').length,1);assert.equal((await a.share('state')).mine,null);
  });
  await check('two windows for one recipient cannot claim twice and both receive the single inventory update',async()=>{
    const twin=await spawnClient(b.acct,bb.token),shared=await place(a,3,'fruit_peach_silver'),before=count(b.acct!,shared.item);await pause(310);const fromB=b.events.length,fromTwin=twin.events.length,one=rid(),two=rid();b.send({t:'farmShare',op:'take',id:shared.id,rid:one});twin.send({t:'farmShare',op:'take',id:shared.id,rid:two});const replies=await Promise.all([b.wait(m=>m.t==='farmShare'&&m.rid===one,fromB),twin.wait(m=>m.t==='farmShare'&&m.rid===two,fromTwin)]) as FarmShareState[];assert.equal(replies.filter(s=>s.accepted).length,1);assert.equal(count(b.acct!,shared.item),before+1);await twin.wait(m=>m.t==='self'&&m.s?.bag[shared.item]===before+1,fromTwin);assert.equal((await a.share('state')).mine!.remaining,2);await twin.close();assert((await a.share('reclaim',{id:shared.id})).accepted);
  });
  await check('disconnect and reconnect retain basket identity remaining stock and recipient claim flags',async()=>{
    const shared=await place(a,4,'fruit_orange_gold');assert((await b.share('take',{id:shared.id})).accepted);await a.close();await b.close();a=await spawnClient(aa.account.id,aa.token);b=await spawnClient(bb.account.id,bb.token);const owner=await a.share('state'),recipient=await b.share('state');assert.equal(owner.mine!.id,shared.id);assert.equal(owner.mine!.remaining,3);assert(basket(recipient,shared.id).claimed&&!basket(recipient,shared.id).canTake);assert(!(await b.share('take',{id:shared.id})).accepted);assert((await a.share('reclaim',{id:shared.id})).accepted);
  });
  await check('interior and private-farm contexts cannot mutate public baskets and show no public basket list',async()=>{
    const shared=await place(a),interiors=new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json',import.meta.url),'utf8')) as InteriorsData);
    const building=interiors.buildings.values().next().value!;const door=building.plan.doors.find(d=>!building.floor(0).circleBlocked(d.ix,d.iy,.25))!;assert(door);const dd=register('D'),indoor=await spawnClient(dd.account.id,dd.token,{b:building.id,f:0,x:door.ix,y:door.iy});await indoor.wait(m=>m.t==='level'&&m.b===building.id,0);const state=await indoor.share('state');assert.equal(state.baskets.length,0);const denied=await indoor.share('take',{id:shared.id});assert(!denied.accepted);assert.match(denied.reason!,/室外/);assert.equal(denied.effect,undefined);await indoor.close();
    await c.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);await c.farm('claim');await c.farm('enter');const from=c.events.length,old=count(c.acct!,shared.item);await pause(310);c.send({t:'farmShare',op:'take',id:shared.id,rid:rid()});await c.wait(m=>m.t==='toast'&&/离开菜园/.test(m.text)||m.t==='farmShare'&&m.accepted===false,from);assert.equal(count(c.acct!,shared.item),old);assert(!c.events.slice(from).some(m=>m.t==='farmShare'&&m.effect));assert(c.events.filter((m):m is FarmShareState=>m.t==='farmShare').at(-1)!.baskets.length===0);await c.farm('leave');await c.tp(gardenApproach.x,gardenApproach.y);assert((await a.share('reclaim',{id:shared.id})).accepted);
  });
  await check('state-triggered expiration refunds exact remaining quality once and pushes the online owners self inventory',async()=>{
    const shared=await place(a,4,'fruit_pomegranate_iridium');assert((await b.share('take',{id:shared.id})).accepted);const before=count(a.acct!,shared.item);await pause(310);const fromA=a.events.length,fromC=c.events.length;store.db.prepare('update farm_share_baskets set expires_at=? where id=?').run(Date.now()-1,shared.id);c.send({t:'farmShare',op:'state'});const response=await c.wait(m=>m.t==='farmShare'&&m.accepted!==undefined,fromC) as FarmShareState;assert(response.accepted);assert.equal(response.effect,undefined);assert(!response.baskets.some(v=>v.id===shared.id));await a.wait(m=>m.t==='self'&&m.s?.bag[shared.item]===before+3,fromA);assert.equal(count(a.acct!,shared.item),before+3);assert.equal((await a.share('state')).mine,null);assert.equal(count(a.acct!,shared.item),before+3);assert(!(await b.share('take',{id:shared.id})).accepted);
  });
  await check('binary movement approaches the harvest table but cannot cross its tabletop collider',async()=>{
    const point=farmShareSlotPoint('garden',0)!;await a.tp(point.x,point.y+2);await a.walk(point.x,point.y+1.2);const start=a.events.length;a.ws.send(encodeMove(point.x,point.y-.4,packState(3,true,false)));const fix=await a.wait(m=>m.t==='fix',start);assert(fix.t==='fix');assert(fix.y>point.y,'large crossing must remain on the south side');
    await a.tp(point.x,point.y+1.2);const smallStart=a.events.length;for(let n=0;n<12;n++){a.y-=.2;a.ws.send(encodeMove(a.x,a.y,packState(3,true,false)));await pause(100);}const corrections=a.events.slice(smallStart).filter((m):m is Extract<ServerMsg,{t:'fix'}>=>m.t==='fix');assert(corrections.length>0,'small movement packets must be corrected at the table');assert(a.y>point.y,'repeated small moves must not cross the harvest table');
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'sharing-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,stations:FARM_SHARE_STATIONS,releasedPaths,limitations:[...limitations,'An ephemeral localhost server and disposable SQLite database were used; preview ports 8807/5208 and production state were not touched.','Inventory and expiration timestamps were fixtures on isolated accounts; the two-hour lifetime was not waited in real time.','Real JSON requests, binary movement, personalized messages, relationship changes and multi-socket contention were exercised; one additional geometry group loads the real campus World and all runtime farm colliders. No browser layout or animation quality is claimed.']},null,2),'utf8');console.log(`${cases.length} harvest-sharing protocol and geometry groups passed`);
}catch(error){
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'sharing-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error),limitations:['Only the independent temporary server and disposable accounts were used.','A failed case is retained as a failing assertion; partial passes do not imply a completed integration check.']},null,2),'utf8');throw error;
}finally{
  for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-sharing-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
