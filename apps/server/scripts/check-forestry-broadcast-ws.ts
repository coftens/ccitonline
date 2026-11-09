/** Isolated live transport checks for public forestry animation; never touches a preview server. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename,join,resolve,sep } from 'node:path';
import { inflateSync } from 'node:zlib';
import WebSocket from 'ws';
import { FORESTRY_RULES,FORESTRY_VIEW_RANGE,World,Interiors,PLAYER_RADIUS,campusTree,installFarmWorks,installFarmProcurement,
  type CampusMeta,type CampusPlant,type CampusTree,type InteriorsData,type ForestryMessage,type ForestryAnimation,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

type Point={x:number;y:number};
const dir=mkdtempSync(join(tmpdir(),'cziu-forest-broadcast-')),file=join(dir,'test.db'),out=resolve('output/campus-forestry-multiplayer-20261107');
const nonce=randomUUID().slice(0,8),cases:string[]=[],clients:Client[]=[];
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(new URL('../../client/public/campus/campus.bin',import.meta.url)))));installFarmWorks(world);installFarmProcurement(world);
const interiorData=JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json',import.meta.url),'utf8')) as InteriorsData,interiors=new Interiors(interiorData);
const indoorPoints=Object.entries(interiorData.buildings).flatMap(([b,plan])=>plan.doors.flatMap(door=>{
  const at=interiors.floor(b,0)?.nearestFree(door.ix,door.iy,PLAYER_RADIUS,2);return at?[{b,f:0,...at}]:[];
}));
const source=JSON.parse(readFileSync(new URL('../../client/public/campus/plants.json',import.meta.url),'utf8')).plants as CampusPlant[];
const nodes=source.map(campusTree).filter((t):t is CampusTree=>!!t).flatMap(tree=>{
  const at=world.nearestFree(tree.x,tree.y+1.4,PLAYER_RADIUS,2);return at&&Math.hypot(at.x-tree.x,at.y-tree.y)<FORESTRY_RULES.reach?[{tree,at}]:[];
}).sort((a,b)=>Math.hypot(a.tree.x-231,a.tree.y-212)-Math.hypot(b.tree.x-231,b.tree.y-212));
const primary=nodes.find(n=>indoorPoints.some(p=>Math.hypot(p.x-n.at.x,p.y-n.at.y)<FORESTRY_VIEW_RANGE-2));assert(primary);
const inside=indoorPoints.find(p=>Math.hypot(p.x-primary.at.x,p.y-primary.at.y)<FORESTRY_VIEW_RANGE-2)!;
const secondary=nodes.find(n=>n.tree.id!==primary.tree.id&&Math.hypot(n.at.x-primary.at.x,n.at.y-primary.at.y)>5)!;assert(secondary);
const radial=(distance:number):Point=>{
  for(let i=0;i<72;i++){const angle=i*Math.PI/36,p={x:primary.at.x+Math.cos(angle)*distance,y:primary.at.y+Math.sin(angle)*distance};if(!world.circleBlocked(p.x,p.y,PLAYER_RADIUS))return p;}
  throw Error(`No public walkable point at distance ${distance}`);
};
const closePoint=radial(FORESTRY_VIEW_RANGE-.25),farPoint=radial(FORESTRY_VIEW_RANGE+.25);
let seq=0,serverLog='',serverFailure:Error|undefined;
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`fb_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.on('error',error=>{serverFailure=error;});server.stdout.on('data',data=>{serverLog+=String(data);});server.stderr.on('data',data=>{serverLog+=String(data);});

class Client{
  ws!:WebSocket;events:ServerMsg[]=[];id=0;line=1;
  constructor(readonly acct:number|null,readonly token?:string){}
  async connect(start:Point={x:231,y:212},line=1,level?:{b:string;f:number}){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome'){this.id=m.me.id;this.line=m.line;}});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,...start,line,...level});
    await this.wait(m=>m.t==='welcome',0);if(this.acct)await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);return this;
  }
  send(message:unknown){this.ws.send(JSON.stringify(message));}
  async wait(test:(message:ServerMsg)=>boolean,from=this.events.length){const deadline=Date.now()+8000;while(Date.now()<deadline){const m=this.events.slice(from).find(test);if(m)return m;await pause(15);}throw Error(`WS timeout, acct ${this.acct}, recent types: ${this.events.slice(-8).map(m=>m.t).join(',')}`);}
  async tree(op:'inspect'|'chop',tree=primary!.tree.id,request=rid()){
    await pause(130);const from=this.events.length;this.send({t:'forestry',op,tree,rid:request});return await this.wait(m=>m.t==='forestry'&&m.rid===request,from) as ForestryMessage;
  }
  async farm(op:string){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid()});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  async tp(p:Point){this.send({t:'tp',...p});await pause(350);}
  async changeLine(line:number){const from=this.events.length;this.send({t:'line',n:line});await this.wait(m=>m.t==='welcome'&&m.line===line,from);}
  animations(from=0){return this.events.slice(from).filter((m):m is ForestryAnimation=>m.t==='forestry-anim');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`fb_${tag}_${nonce}`,randomUUID(),`林${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
const cursors=(list:Client[])=>list.map(c=>c.events.length);
const noNewAnimations=(list:Client[],from:number[])=>list.forEach((c,i)=>assert.equal(c.animations(from[i]).length,0,`Unexpected broadcast to peer ${c.id}`));

try{
  const deadline=Date.now()+15000;while(!serverLog.includes('[server] ')&&Date.now()<deadline&&!serverFailure&&server.exitCode===null)await pause(25);assert(!serverFailure);assert(serverLog.includes('[server] '),serverLog);
  const aa=reg('A'),bb=reg('B'),mm=reg('M'),pp=reg('P');
  const actor=await new Client(aa.account.id,aa.token).connect(),observer=await new Client(bb.account.id,bb.token).connect(),missing=await new Client(mm.account.id,mm.token).connect(),privateViewer=await new Client(pp.account.id,pp.token).connect();
  clients.push(actor,observer,missing,privateViewer);await actor.farm('claim');await observer.farm('claim');await privateViewer.farm('claim');await privateViewer.farm('enter');
  const ghost=await new Client(null).connect(primary.at),edge=await new Client(null).connect(closePoint),far=await new Client(null).connect(farPoint),otherLine=await new Client(null).connect(primary.at,2),indoor=await new Client(null).connect(inside,1,{b:inside.b,f:0});
  clients.push(ghost,edge,far,otherLine,indoor);assert.equal(otherLine.line,2);await indoor.wait(m=>m.t==='level'&&m.b===inside.b,0);
  await actor.tp(primary.at);await observer.tp(primary.at);await missing.tp(primary.at);
  const spectators=[observer,ghost,edge],blocked=[actor,far,otherLine,indoor,privateViewer];
  let finishedRid='',firstCooldown=0;
  await check('inspection and invalid attempts produce no public animation or spectator rewards',async()=>{
    const from=cursors(clients),before=bag(observer.acct!);assert((await actor.tree('inspect')).accepted);assert(!(await actor.tree('chop','maple:1:1')).accepted);
    assert(!(await missing.tree('chop')).accepted);assert(!(await ghost.tree('chop')).accepted);await pause(180);noNewAnimations(clients,from);assert.deepEqual(bag(observer.acct!),before);
  });
  await check('four confirmed ordinary axe hits are broadcast once to nearby same-line viewers including ghosts',async()=>{
    const before=bag(actor.acct!),viewerBag=bag(observer.acct!),allFrom=cursors(clients),received:string[]=[];
    for(let i=0;i<4;i++){
      await pause(650);const viewerFrom=cursors(spectators),blockedFrom=cursors(blocked),request=rid();const result=await actor.tree('chop',primary.tree.id,request);assert(result.accepted&&result.effect);assert.equal(result.effect.grade,0);
      for(let j=0;j<spectators.length;j++){
        const message=await spectators[j].wait(m=>m.t==='forestry-anim'&&m.by===actor.id,viewerFrom[j]) as ForestryAnimation;
        assert.equal(spectators[j].animations(viewerFrom[j]).length,1);assert.equal(message.tree,primary.tree.id);assert.equal(message.x,primary.tree.x);assert.equal(message.y,primary.tree.y);
        assert.equal(message.actorX,primary.at.x);assert.equal(message.actorY,primary.at.y);assert.equal(message.grade,0);assert.equal(message.dir,3);assert(Number.isFinite(message.at));assert(message.event.length>0);
        assert.equal(message.drops.length,i===3?2:0);assert(!('progress'in message));assert(!('readyAt'in message));assert(!('acct'in message));assert.equal(typeof message.tree,'string');
        assert.deepEqual(Object.keys(message).sort(),['t','event','by','tree','x','y','actorX','actorY','dir','grade','drops','at'].sort());
        if(j===0)received.push(message.event);else assert.equal(message.event,received[i]);
      }
      await pause(80);noNewAnimations(blocked,blockedFrom);if(i===3){finishedRid=request;firstCooldown=result.tree!.readyAt;assert.deepEqual(result.effect.drops,[{item:'farm_wood',count:3},{item:'farm_sap',count:1}]);}
    }
    assert.equal(new Set(received).size,4);assert.equal(bag(actor.acct!).farm_wood,(before.farm_wood??0)+3);assert.equal(bag(actor.acct!).farm_sap,(before.farm_sap??0)+1);assert.deepEqual(bag(observer.acct!),viewerBag);
    for(const c of spectators)assert.equal(c.animations(allFrom[clients.indexOf(c)]).length,4);
  });
  await check('the 30-metre boundary, indoor levels, other lines and private farms receive no leaked hit events',async()=>{
    assert(Math.abs(Math.hypot(closePoint.x-primary.at.x,closePoint.y-primary.at.y)-(FORESTRY_VIEW_RANGE-.25))<.001);
    assert(Math.abs(Math.hypot(farPoint.x-primary.at.x,farPoint.y-primary.at.y)-(FORESTRY_VIEW_RANGE+.25))<.001);
    assert(Math.hypot(inside.x-primary.at.x,inside.y-primary.at.y)<FORESTRY_VIEW_RANGE);
    assert.equal(edge.animations().length,4);for(const c of [far,otherLine,indoor,privateViewer])assert.equal(c.animations().length,0);assert.equal(actor.animations().length,0);
  });
  await check('completed request replay, cooldown and forged animation packets never rebroadcast',async()=>{
    const from=cursors(clients),before=bag(actor.acct!);const replay=await actor.tree('chop',primary.tree.id,finishedRid);assert(!replay.accepted);assert.equal(replay.tree!.readyAt,firstCooldown);
    assert(!(await actor.tree('chop')).accepted);actor.send({t:'forestry-anim',event:'forged',by:actor.id,tree:primary.tree.id,x:primary.tree.x,y:primary.tree.y,actorX:primary.at.x,actorY:primary.at.y,dir:3,grade:4,drops:[{item:'farm_wood',count:999}],at:Date.now()});
    await pause(300);noNewAnimations(clients,from);assert.deepEqual(bag(actor.acct!),before);
  });
  await check('another player harvests the same tree independently and spectators receive the correct actor',async()=>{
    store.db.prepare('update farm_accounts set axe=4 where acct=?').run(observer.acct!);const aFrom=actor.events.length,bFrom=observer.events.length,otherFrom=cursors([far,otherLine,indoor,privateViewer]);
    const result=await observer.tree('chop');assert(result.accepted);const message=await actor.wait(m=>m.t==='forestry-anim'&&m.by===observer.id,aFrom) as ForestryAnimation;
    assert.equal(message.grade,4);assert.equal(message.drops[0].count,3);assert.equal(observer.animations(bFrom).length,0);assert.equal(bag(observer.acct!).farm_wood,3);assert.equal(bag(actor.acct!).farm_wood,3);noNewAnimations([far,otherLine,indoor,privateViewer],otherFrom);
  });
  await check('rapid hit rejection sends no event and later accepted hits keep their own identity',async()=>{
    await actor.tp(secondary.at);await observer.tp(secondary.at);await pause(650);const firstFrom=observer.events.length,first=await actor.tree('chop',secondary.tree.id);assert(first.accepted);await observer.wait(m=>m.t==='forestry-anim'&&m.by===actor.id,firstFrom);
    await pause(40);const from=observer.events.length,tooFast=await actor.tree('chop',secondary.tree.id);assert(!tooFast.accepted);await pause(120);assert.equal(observer.animations(from).length,0);
    await pause(650);const request=rid(),acceptedFrom=observer.events.length;assert((await actor.tree('chop',secondary.tree.id,request)).accepted);await observer.wait(m=>m.t==='forestry-anim'&&m.by===actor.id,acceptedFrom);const retryFrom=observer.events.length;assert(!(await actor.tree('chop',secondary.tree.id,request)).accepted);await pause(100);assert.equal(observer.animations(retryFrom).length,0);
  });
  await check('same-account windows see one public harvest event and share one inventory grant',async()=>{
    store.db.prepare('update farm_accounts set axe=4 where acct=?').run(actor.acct!);const second=await new Client(aa.account.id,aa.token).connect(secondary.at);clients.push(second);await pause(700);
    const actorFrom=actor.events.length,secondFrom=second.events.length,observerFrom=observer.events.length,before=bag(actor.acct!),ra=rid(),rb=rid();
    actor.send({t:'forestry',op:'chop',tree:secondary.tree.id,rid:ra});second.send({t:'forestry',op:'chop',tree:secondary.tree.id,rid:rb});
    const results=await Promise.all([actor.wait(m=>m.t==='forestry'&&m.rid===ra,actorFrom),second.wait(m=>m.t==='forestry'&&m.rid===rb,secondFrom)]) as ForestryMessage[];
    assert.equal(results.filter(r=>r.accepted).length,1);assert.equal(results.filter(r=>r.effect?.drops.length).length,1);
    const winner=results[0].accepted?actor:second,loser=winner===actor?second:actor;
    const event=await observer.wait(m=>m.t==='forestry-anim'&&m.by===winner.id,observerFrom) as ForestryAnimation;assert.equal(observer.animations(observerFrom).length,1);
    assert.equal(winner.animations(winner===actor?actorFrom:secondFrom).length,0);assert.equal(loser.animations(loser===actor?actorFrom:secondFrom).length,1);assert.equal(loser.animations(loser===actor?actorFrom:secondFrom)[0].event,event.event);
    assert.equal(bag(actor.acct!).farm_wood,(before.farm_wood??0)+3);assert.equal(bag(actor.acct!).farm_sap,(before.farm_sap??0)+1);
    for(const c of [actor,second])await c.wait(m=>m.t==='self'&&m.s?.bag.farm_wood===bag(actor.acct!).farm_wood,c===actor?actorFrom:secondFrom);await second.close();
  });
  await check('moving a bystander to another public line stops future events without exposing cooldowns',async()=>{
    await observer.changeLine(2);const next=nodes.find(n=>n.tree.id!==primary.tree.id&&n.tree.id!==secondary.tree.id)!;await actor.tp(next.at);await observer.tp(next.at);await pause(650);const from=observer.events.length;
    const result=await actor.tree('chop',next.tree.id);assert(result.accepted);await pause(180);assert.equal(observer.animations(from).length,0);assert.equal(bag(observer.acct!).farm_wood,3);
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'broadcast-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,trees:[primary.tree.id,secondary.tree.id],publicRadius:FORESTRY_VIEW_RANGE,testedDistances:[FORESTRY_VIEW_RANGE-.25,FORESTRY_VIEW_RANGE+.25],indoor:{building:inside.b,distance:Math.hypot(inside.x-primary.at.x,inside.y-primary.at.y)},limits:['Temporary accounts and database only; axe upgrades injected for grade/concurrency checks.','Uses actual WebSocket events, not a rendered-browser visual assertion.','No production store or existing preview process touched.']},null,2),'utf8');console.log(`${cases.length} forestry broadcast WebSocket groups passed`);
}finally{
  for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();
  assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-forest-broadcast-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
