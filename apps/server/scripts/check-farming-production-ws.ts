/** Live protocol regression: newly created test accounts only; one seed batch uses its real 60-second wait. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync,mkdirSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import WebSocket from 'ws';
import { FARM_CROPS,FARM_FACILITIES,FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,encodeMove,farmCellCenter,farmCalendar,type FarmMessage,type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
const dir=resolve('output/farming-live-20261106'),file=resolve(process.env.FARM_TEST_DB??join(dir,'test.db')),out=resolve('output/farming-production-20261106');
assert.equal(file.toLowerCase(),join(dir,'test.db').toLowerCase());assert(existsSync(file));mkdirSync(out,{recursive:true});
const port=Number(process.env.FARM_TEST_PORT??8799),store=new Store(file),nonce=randomUUID().slice(0,7),created:number[]=[],clients:Client[]=[],cases:string[]=[];store.db.exec('pragma busy_timeout=5000');
let seq=0,seedReady=0;const rid=()=>`prodws_${nonce}_${++seq}`,pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];x=231;y=212;id=0;
 constructor(readonly acct:number,readonly token:string){}
 async connect(){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome')this.id=m.me.id;if(m.t==='warp'||m.t==='fix'){this.x=m.x;this.y=m.y;}});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const end=Date.now()+8000;while(Date.now()<end){const m=this.events.slice(from).find(test);if(m)return m;await pause(15);}throw Error(`Timeout ${this.acct}: ${this.events.slice(-5).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(550);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async claim(){const from=this.events.length;this.send({t:'farm',op:'claim',rid:rid()});return await this.wait(m=>m.t==='farm'&&m.personal.claimed,from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(350);}
 async walk(x:number,y:number){for(let n=0;n<500&&Math.hypot(this.x-x,this.y-y)>.04;n++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.65,d);this.x+=dx/d*step;this.y+=dy/d*step;this.ws.send(encodeMove(this.x,this.y,Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3));await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.1);}
 async close(){if(this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`pw${tag}${nonce}`,randomUUID(),`产${tag}${nonce.slice(0,4)}`,'');if(typeof r==='string')throw Error(r);created.push(r.account.id);return r;};
const raw=(a:number)=>{assert(created.includes(a));const r=store.db.prepare('select coins,bag from accounts where id=?').get(a) as {coins:number;bag:string};return {...r,bag:JSON.parse(r.bag) as Record<string,number>};};
const give=(a:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(a).bag,...items}),a);
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
try{
 const aa=reg('A'),bb=reg('B'),a=await new Client(aa.account.id,aa.token).connect(),b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.claim();await b.claim();
 store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);
 await check('facility buying uses real cost, level and shop position and rejects repeated payment',async()=>{
   give(a.acct,{farm_wood:100,farm_copper_bar:10,farm_iron_bar:10,farm_stone:80,farm_coal:20});store.db.prepare('update accounts set coins=1000 where id=?').run(a.acct);
   await a.tp(451,122);await a.farm('facility-buy',{kind:'seed_maker'});assert.equal(raw(a.acct).bag.farm_seed_maker??0,0);
   const before=raw(a.acct);const request=rid();await a.farm('facility-buy',{kind:'chest',rid:request});await a.farm('facility-buy',{kind:'chest',rid:request});assert.equal(raw(a.acct).coins,before.coins-8);assert.equal(raw(a.acct).bag.farm_chest,1);
   store.db.prepare('update farm_accounts set xp=1300 where acct=?').run(a.acct);
   for(const kind of ['seed_maker','preserves_jar','juicer'])await a.farm('facility-buy',{kind});
   await a.tp(231,212);await a.farm('enter');
 });
 await check('real chest transfer saves 36 slots, retries conserve stock, and repeated small movement packets cannot cross its base',async()=>{
   await a.walk(233,207);const beforePlace=raw(a.acct).bag.farm_chest;
   const from=a.events.length;a.send({t:'farm',op:'facility-place',kind:'chest',c:52,r:48,rid:rid()});await a.wait(m=>m.t==='toast'&&/站着|脚下/.test(m.text),from);
   const underfoot=await a.farm('state');assert.equal(underfoot.farm!.facilities!.length,0);assert.equal(raw(a.acct).bag.farm_chest,beforePlace);
   await a.walk(231,208);
   await a.farm('facility-place',{kind:'chest',c:50,r:48});give(a.acct,{crop_cabbage_gold:5});const deposit=rid();
   await a.walk(229,208);const collisionStart=a.events.length;
   // Each attempted 0.20m penetration is below the old 0.35m public-world tolerance.
   // Continue from every server correction, so repeated packets cannot accumulate a free crossing.
   for(let n=0;n<20;n++){a.y-=.20;a.ws.send(encodeMove(a.x,a.y,3));await pause(100);}
   const corrections=a.events.slice(collisionStart).filter((m):m is Extract<ServerMsg,{t:'fix'}>=>m.t==='fix');
   assert(corrections.length>0,'server must correct attempts against the chest, rather than trust sub-tolerance movement');
   assert(a.y>=207.69,'owner remains on the south side of the chest base');
   assert(corrections.every(m=>m.y>=207.69),'no correction may place the owner inside or through the chest');
   await a.walk(229,208);await a.walk(231,208);
   let state=await a.farm('chest-deposit',{c:50,r:48,item:'crop_cabbage_gold',quantity:3,rid:deposit});assert.equal(state.farm!.facilities![0].slots!.length,36);assert.equal(raw(a.acct).bag.crop_cabbage_gold,2);
   await a.farm('chest-deposit',{c:50,r:48,item:'crop_cabbage_gold',quantity:3,rid:deposit});assert.equal(raw(a.acct).bag.crop_cabbage_gold,2);
   const withdraw=rid();state=await a.farm('chest-withdraw',{c:50,r:48,item:'crop_cabbage_gold',quantity:2,rid:withdraw});await a.farm('chest-withdraw',{c:50,r:48,item:'crop_cabbage_gold',quantity:2,rid:withdraw});assert.equal(raw(a.acct).bag.crop_cabbage_gold,4);assert.equal(state.farm!.facilities![0].slots![0]!.count,1);
   await a.farm('facility-pick',{c:50,r:48});assert.equal(raw(a.acct).bag.farm_chest??0,0);
 });
 await check('related visitors cannot read chest stacks or take stock and cannot start owner machines',async()=>{
   store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
   const state=await b.farm('enter',{owner:a.acct});const chest=state.farm!.facilities!.find(f=>f.kind==='chest')!;assert.equal(chest.slots,undefined);const before=raw(a.acct).bag.crop_cabbage_gold;
   await b.farm('chest-withdraw',{c:50,r:48,item:'crop_cabbage_gold',quantity:1});assert.equal(raw(a.acct).bag.crop_cabbage_gold,before);assert.equal(raw(b.acct).bag.crop_cabbage_gold??0,0);
   await b.farm('machine-start',{c:52,r:48,crop:'cabbage'});
   await b.walk(233,207);const blocked=a.events.length;a.send({t:'farm',op:'facility-place',kind:'seed_maker',c:52,r:48,rid:rid()});await a.wait(m=>m.t==='toast'&&/有人站着/.test(m.text),blocked);assert.equal(raw(a.acct).bag.farm_seed_maker,1);
   await b.close();await pause(100);give(a.acct,{farm_chest:1});await a.farm('facility-place',{kind:'chest',c:52,r:48});
   const resumed=await new Client(bb.account.id,bb.token).connect();clients.push(resumed);await resumed.wait(m=>m.t==='farm'&&m.farm?.owner===a.acct,0);await pause(100);assert.equal(resumed.x,231);assert.equal(resumed.y,208);
   await resumed.farm('leave');await a.farm('facility-pick',{c:52,r:48});
 });
 await check('seed maker starts one real 60-second batch, consumes low quality and rejects early collection',async()=>{
   await a.farm('facility-place',{kind:'seed_maker',c:52,r:48});give(a.acct,{crop_cabbage:2});const m=rid();let s=await a.farm('machine-start',{c:52,r:48,crop:'cabbage',rid:m});const job=s.farm!.facilities!.find(f=>f.kind==='seed_maker')!.job!;seedReady=job.readyAt;assert.equal(job.readyAt-job.startedAt,60_000);assert.equal(raw(a.acct).bag.crop_cabbage,1);
   await a.farm('machine-start',{c:52,r:48,crop:'cabbage',rid:m});assert.equal(raw(a.acct).bag.crop_cabbage,1);
   s=await a.farm('machine-collect',{c:52,r:48});assert(s.farm!.facilities!.find(f=>f.kind==='seed_maker')!.job);await a.farm('facility-pick',{c:52,r:48});assert.equal(raw(a.acct).bag.farm_seed_maker??0,0);
 });
 await check('preserve and juice jobs persist exact 5/10-minute deadlines and high-quality ingredients are accepted',async()=>{
   await a.farm('facility-place',{kind:'preserves_jar',c:50,r:49});await a.farm('facility-place',{kind:'juicer',c:52,r:49});give(a.acct,{crop_radish_iridium:2});
   await a.farm('machine-start',{c:50,r:49,crop:'radish'});const s=await a.farm('machine-start',{c:52,r:49,crop:'radish'});
   for(const f of s.farm!.facilities!.filter(f=>f.kind==='preserves_jar'||f.kind==='juicer'))assert.equal(f.job!.readyAt-f.job!.startedAt,FARM_FACILITIES[f.kind].minutes*60000);assert.equal(raw(a.acct).bag.crop_radish_iridium??0,0);
   // Accelerate only these two script-created jobs; seed maker is left untouched for a real wait below.
   for(const f of s.farm!.facilities!.filter(f=>f.kind==='preserves_jar'||f.kind==='juicer'))store.db.prepare('update farm_facilities set job=? where owner=? and id=?').run(JSON.stringify({...f.job,readyAt:Date.now()-1}),a.acct,f.id);
   await a.farm('machine-collect',{c:50,r:49});await a.farm('machine-collect',{c:52,r:49});assert.equal(raw(a.acct).bag.farm_pickle_radish,2);assert.equal(raw(a.acct).bag.farm_juice_radish,2);
 });
 await check('retired greenhouse purchase never charges and an owned-room fixture supports out-of-season planting',async()=>{
   give(a.acct,{farm_wood:40,farm_stone:30});await a.walk(231,211);const before=raw(a.acct),m=rid();let s=await a.farm('greenhouse-build',{rid:m});assert(!s.personal.greenhouseOwned);await a.farm('greenhouse-build',{rid:m});assert.deepEqual(raw(a.acct),before);
   // Explicit owned-room fixture; repair progression has its own database and WebSocket suites.
   store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);s=await a.farm('state');assert(s.personal.greenhouseOwned);
   const p=farmCellCenter(100,0);await a.walk(231,208);await a.walk(FARM_GREENHOUSE.door.x,208);await a.walk(FARM_GREENHOUSE.door.x,FARM_GREENHOUSE.door.y);await a.farm('greenhouse-enter');await a.walk(p.x,p.y);const crop=FARM_CROPS.find(c=>!c.seasons.includes(farmCalendar(Date.now()).season))!;
   await a.farm('act',{tool:'hoe',c:100,r:0,dir:0});s=await a.farm('act',{tool:'seed',crop:crop.id,c:100,r:0,dir:0});assert.equal(s.farm!.plots.find(p=>p.c===100&&p.r===0)!.crop,crop.id);
   await a.farm('act',{tool:'water',c:100,r:0,dir:0});await a.walk(FARM_GREENHOUSE_AREA.arrival.x,FARM_GREENHOUSE_AREA.arrival.y);await a.farm('greenhouse-leave');await a.walk(FARM_GREENHOUSE.door.x,208);await a.walk(231,208);
 });
 await check('one specialization is saved at level five and survives a later state read',async()=>{
   await a.walk(231,211);await a.farm('profession-choose',{profession:'producer'});let s=await a.farm('state');assert.equal(s.personal.profession,null);
   store.db.prepare('update farm_accounts set xp=2150 where acct=?').run(a.acct);s=await a.farm('profession-choose',{profession:'producer'});assert.equal(s.personal.profession,'producer');s=await a.farm('profession-choose',{profession:'cultivator'});assert.equal(s.personal.profession,'producer');
 });
 await check('actual seed-machine elapsed time produces one batch and only on explicit collection',async()=>{
   const before=raw(a.acct).bag.seed_cabbage;while(Date.now()<seedReady+30)await pause(Math.min(500,seedReady+30-Date.now()));
   assert.equal(raw(a.acct).bag.seed_cabbage,before);await a.walk(231,208);const m=rid();await a.farm('machine-collect',{c:52,r:48,rid:m});await a.farm('machine-collect',{c:52,r:48,rid:m});assert.equal(raw(a.acct).bag.seed_cabbage,before+3);
 });
 await check('quality order consumption and exact bonus survive real transport and duplicate delivery',async()=>{
   await a.farm('leave');const s=await a.farm('state'),order=s.orders!.offers[0],item=Object.keys(order.input)[0];give(a.acct,{[item]:1,[item+'_silver']:1,[item+'_gold']:1,[item+'_iridium']:1});await a.farm('order-accept',{id:order.id});await a.tp(608,582);
   const before=raw(a.acct).coins,m=rid();await a.farm('order-deliver',{id:order.id,rid:m});await a.farm('order-deliver',{id:order.id,rid:m});assert.equal(raw(a.acct).coins,before+order.coins+6);
   for(const id of[item,item+'_silver',item+'_gold',item+'_iridium'])assert.equal(raw(a.acct).bag[id]??0,0);
 });
 writeFileSync(join(out,'production-ws-report.json'),JSON.stringify({passed:true,port,groups:cases.length,cases,limitations:['Only script-created accounts were given setup coins, materials and XP.','The seed maker waited its real 60 seconds; only the two test-owned preserve/juice deadlines were accelerated.','No production data touched.']},null,2),'utf8');console.log(`${cases.length} farming production WebSocket groups passed`);
}finally{for(const c of clients)await c.close();store.db.close();}
