/** Independent greenhouse space over real sockets; only newly created isolated test accounts are changed. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync,mkdirSync,writeFileSync } from 'node:fs';
import { resolve,join } from 'node:path';
import WebSocket from 'ws';
import { FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_PRIVATE_LINE,decodeSnap,encodeMove,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
const dbFile=resolve(process.env.FARM_TEST_DB??'output/farming-live-20261106/test.db'),out=resolve('output/greenhouse-interior-20261106');
assert.equal(dbFile.toLowerCase(),resolve('output/farming-live-20261106/test.db').toLowerCase());assert(existsSync(dbFile));mkdirSync(out,{recursive:true});
const store=new Store(dbFile),port=Number(process.env.FARM_TEST_PORT??8799),nonce=randomUUID().slice(0,6),clients:Client[]=[],owned:number[]=[],cases:string[]=[];store.db.exec('pragma busy_timeout=5000');
let seq=0;const rid=()=>`ghws_${nonce}_${++seq}`,pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];snaps:{at:number;ids:number[]}[]=[];x=231;y=212;id=0;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(binary){const b=data as Buffer,s=decodeSnap(new DataView(b.buffer,b.byteOffset,b.byteLength));if(s)this.snaps.push({at:Date.now(),ids:s.list.map(p=>p.id)});return;}const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome')this.id=m.me.id;if(m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const until=Date.now()+7000;while(Date.now()<until){const m=this.events.slice(from).find(test);if(m)return m;await pause(12);}throw Error(`Timeout acct${this.acct}: ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(550);const at=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',at) as FarmMessage;}
 async claim(){const at=this.events.length;this.send({t:'farm',op:'claim',rid:rid()});return await this.wait(m=>m.t==='farm'&&m.personal.claimed,at) as FarmMessage;}
 async reject(op:string,fields:Record<string,unknown>={}){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});await this.wait(m=>m.t==='toast',from);}
 async walk(x:number,y:number){for(let n=0;n<600&&Math.hypot(this.x-x,this.y-y)>.04;n++){const dx=x-this.x,dy=y-this.y,len=Math.hypot(dx,dy),step=Math.min(.65,len);this.x+=dx/len*step;this.y+=dy/len*step;this.ws.send(encodeMove(this.x,this.y,Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3));await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.1);}
 async close(){if(this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`gh${tag}${nonce}`,randomUUID(),`室${tag}${nonce}`,'');if(typeof r==='string')throw Error(r);owned.push(r.account.id);return r;};
const give=(a:number,items:Record<string,number>)=>{assert(owned.includes(a));const row=store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string};store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...JSON.parse(row.bag),...items}),a);};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
 const aa=reg('A'),bb=reg('B'),cc=reg('C'),a=await new Client(aa.account.id,aa.token).connect(),b=await new Client(bb.account.id,bb.token).connect(),c=await new Client(cc.account.id,cc.token).connect();clients.push(a,b,c);
 await a.claim();await b.claim();store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);
 store.db.prepare('update farm_accounts set xp=1300 where acct=?').run(a.acct);store.db.prepare('update accounts set coins=300 where id=?').run(a.acct);give(a.acct,{farm_wood:40,farm_stone:30,farm_sprinkler:1,farm_chest:1,farm_fertilizer:1});
 store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 await check('retired purchase is refused and an explicitly owned-room fixture requires a nearby authorized door visit',async()=>{
   await a.farm('enter');const refused=await a.farm('greenhouse-build');assert(!refused.personal.greenhouseOwned);
   // This suite covers room transport; staged on-site repair is exercised by check-farming-restoration-ws.ts.
   store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);const built=await a.farm('state');assert(built.personal.greenhouseOwned);assert.equal(built.farm!.space,'field');await a.reject('greenhouse-enter');await c.reject('greenhouse-enter');
   await b.farm('enter',{owner:a.acct});await a.walk(FARM_GREENHOUSE.door.x,208);await a.walk(FARM_GREENHOUSE.door.x,FARM_GREENHOUSE.door.y);
   const inside=await a.farm('greenhouse-enter');assert.equal(inside.farm!.space,'greenhouse');assert.equal(inside.farm!.area!.cols,12);assert.equal(inside.farm!.area!.rows,10);await pause(100);assert.equal(a.x,FARM_GREENHOUSE_AREA.arrival.x);assert.equal(a.y,FARM_GREENHOUSE_AREA.arrival.y);
 });
 await check('same-owner outside and inside players do not receive each other in movement snapshots',async()=>{
   // Put the outdoor peer within both snapshot and nearby-chat radius of the indoor arrival.
   // Isolation must come from the room key, not happen accidentally because the garden gate is far away.
   await b.walk(315,208);await b.walk(315,120);assert(Math.hypot(a.x-b.x,a.y-b.y)<30);
   const from=Date.now();await pause(450);const own=a.snaps.filter(s=>s.at>=from),outside=b.snaps.filter(s=>s.at>=from);assert(own.length&&outside.length);assert(own.every(s=>!s.ids.includes(b.id)));assert(outside.every(s=>!s.ids.includes(a.id)));
   const before=b.events.length,ownChat=a.events.length,text=`室内隔离${nonce}`;a.send({t:'chat',scope:'near',text});await a.wait(m=>m.t==='chat'&&m.text===text,ownChat);await pause(200);assert(!b.events.slice(before).some(m=>m.t==='chat'&&m.text===text));
   const welcome=a.events.filter((m):m is Extract<ServerMsg,{t:'welcome'}>=>m.t==='welcome').at(-1)!;assert(!welcome.roster.some(p=>p.id===b.id));
   const state=await b.farm('state');assert.equal(state.farm!.space,'field');assert(state.farm!.plots.every(p=>p.c<94));
 });
 await check('real indoor planting rejects outside coordinates, keeps fertilizer and can water from the northern trough',async()=>{
   await a.walk(333,115);await a.farm('act',{tool:'hoe',c:102,r:2,dir:0});await a.farm('fertilize',{c:102,r:2,kind:'speed'});let state=await a.farm('act',{tool:'seed',crop:'tomato',c:102,r:2,dir:0});assert.equal(state.farm!.plots.find(p=>p.c===102&&p.r===2)!.crop,'tomato');
   await a.farm('act',{tool:'water',c:102,r:2,dir:0});await a.reject('act',{tool:'hoe',c:40,r:40,dir:0});
   await a.walk(340,106);state=await a.farm('refill');assert.equal(state.personal.waterLeft,40);await a.reject('tractor-mount');
 });
 await check('equipment works on the wooden rim while planting on the rim and outer walking floor is rejected',async()=>{
   await a.walk(353,112);let state=await a.farm('device-place',{kind:'sprinkler',c:112,r:0});assert(state.farm!.devices!.some(d=>d.c===112&&d.r===0));
   await a.walk(352,111);await a.farm('act',{tool:'hoe',c:111,r:0,dir:0});state=await a.farm('act',{tool:'seed',crop:'tomato',c:111,r:0,dir:0});assert(state.farm!.plots.find(p=>p.c===111&&p.r===0)!.moistUntil!>Date.now());
   await a.reject('act',{tool:'hoe',c:112,r:0,dir:0});await a.walk(355,115);await a.reject('facility-place',{kind:'chest',c:113,r:2});
 });
 await check('entering friend joins only the interior snapshot group and receives only indoor plots',async()=>{
   await b.walk(315,208);await b.walk(303,208);await b.walk(303,207);const state=await b.farm('greenhouse-enter');assert.equal(state.farm!.space,'greenhouse');assert(state.farm!.plots.some(p=>p.c===102));assert(state.farm!.plots.every(p=>p.c>=100));
   const at=Date.now();await pause(450);assert(a.snaps.filter(s=>s.at>=at).some(s=>s.ids.includes(b.id)));assert(b.snaps.filter(s=>s.at>=at).some(s=>s.ids.includes(a.id)));
   const outsider=await c.farm('state');assert.equal(outsider.farm,null);
 });
 await check('indoor disconnect restores the same space and leaving uses the southern door',async()=>{
   await a.close();await pause(120);const again=await new Client(aa.account.id,aa.token).connect();clients.push(again);const state=await again.wait(m=>m.t==='farm'&&m.farm?.space==='greenhouse',0) as FarmMessage;assert.equal(state.farm!.owner,a.acct);await pause(100);
   await again.reject('greenhouse-leave');await again.walk(340,134);const field=await again.farm('greenhouse-leave');assert.equal(field.farm!.space,'field');await pause(100);assert.equal(again.x,FARM_GREENHOUSE.door.x);assert.equal(again.y,FARM_GREENHOUSE.door.y);
   assert(field.farm!.plots.every(p=>p.c<94));const at=Date.now();await pause(400);assert(b.snaps.filter(s=>s.at>=at).every(s=>!s.ids.includes(again.id)));
 });
 await check('closing a farm evicts an indoor visitor to the public campus without leaking indoor snapshots',async()=>{
   const owner=clients.at(-1)!,from=b.events.length;await owner.farm('open',{value:false});await b.wait(m=>m.t==='farm'&&m.farm===null,from);const w=await b.wait(m=>m.t==='welcome'&&m.line<FARM_PRIVATE_LINE,from);assert(w.t==='welcome');
   const state=await b.farm('state');assert.equal(state.farm,null);assert.equal(state.space,'field');await owner.farm('open',{value:true});
 });
 writeFileSync(join(out,'greenhouse-ws-report.json'),JSON.stringify({passed:true,port,groups:cases.length,cases,limitations:['Only new test accounts were given setup coins, materials and farming XP.','Offline seasons and migration losslessness are covered by the injected-clock database suite.','No production data touched.']},null,2),'utf8');console.log(`${cases.length} greenhouse interior WebSocket groups passed`);
}finally{for(const c of clients)await c.close();store.db.close();}
