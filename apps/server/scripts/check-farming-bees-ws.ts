/** Beehouse transport and ownership checks against an isolated temporary server and fresh accounts. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {createServer} from 'node:net';
import WebSocket from 'ws';
import {FARM_BEE_RULES,FARM_FACILITIES,FARM_XP_LEVELS,FARM_CROPS,farmCalendar,type FarmMessage,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';
const dir=mkdtempSync(join(tmpdir(),'cziu-bees-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-bees-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let log='',error:Error|undefined,seq=0;const clients:Client[]=[],cases:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`bws_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{error=e;});
class Client{
 ws!:WebSocket;events:ServerMsg[]=[];
 constructor(readonly acct:number,readonly token:string){}
 async connect(space?:'greenhouse'){this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});this.send({t:'hello',token:this.token,x:space?340:231,y:space?134:212,line:1,...(space?{farm:this.acct,farmSpace:space}:{})});await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);return this;}
 send(m:unknown){this.ws.send(JSON.stringify(m));}
 async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(fn);if(found)return found;await pause(20);}throw Error(`WS timeout ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
 async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
 async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(400);}
 async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const reg=(tag:string)=>{const r=store.register(`bws_${tag}_${nonce}`,randomUUID(),`蜂箱${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);return r;};
const raw=(acct:number)=>{const row=store.db.prepare('select coins,bag from accounts where id=?').get(acct) as {coins:number;bag:string};return {coins:row.coins,bag:JSON.parse(row.bag) as Record<string,number>};};
const give=(acct:number,items:Record<string,number>)=>store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(acct).bag,...items}),acct);
const ready=(acct:number)=>store.db.prepare("update farm_facilities set bee_progress_ms=?,bee_at=? where owner=? and c=50 and r=48 and kind='bee_house'").run(FARM_BEE_RULES.cycleMs,Date.now(),acct);
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log(`PASS ${name}`);};
try{
 const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!error&&server.exitCode===null)await pause(30);assert(!error);assert(log.includes('[server] '),log);
 const aa=reg('A'),bb=reg('B');let a=await new Client(aa.account.id,aa.token).connect();const b=await new Client(bb.account.id,bb.token).connect();clients.push(a,b);await a.farm('claim');await b.farm('claim');store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
 const flower=FARM_CROPS.find(c=>c.produceType==='flower'&&c.seasons.includes(farmCalendar(Date.now()).season));assert(flower,'Live test expects nonwinter current season; winter boundary covered by DB suite');
 await check('flower seeds are bought with actual starter funds and a repeated purchase is not charged twice',async()=>{
  await a.tp(403,122);const before=raw(a.acct),request=rid();await a.farm('buy',{crop:flower.id,quantity:1,rid:request});await a.farm('buy',{crop:flower.id,quantity:1,rid:request});assert.equal(raw(a.acct).coins,before.coins-flower.price);assert.equal(raw(a.acct).bag[flower.seed],1);
 });
 await check('real beehouse purchase checks level, exact materials, location and duplicate payment',async()=>{
  give(a.acct,{farm_wood:40,farm_iron_bar:2,farm_coal:8});store.db.prepare('update accounts set coins=500 where id=?').run(a.acct);await a.tp(451,122);await a.farm('facility-buy',{kind:'bee_house'});assert.equal(raw(a.acct).bag.farm_bee_house??0,0);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[3],a.acct);
  const before=raw(a.acct),request=rid();await a.farm('facility-buy',{kind:'bee_house',rid:request});await a.farm('facility-buy',{kind:'bee_house',rid:request});assert.equal(raw(a.acct).coins,before.coins-FARM_FACILITIES.bee_house.coins);assert.equal(raw(a.acct).bag.farm_wood,20);assert.equal(raw(a.acct).bag.farm_iron_bar,1);assert.equal(raw(a.acct).bag.farm_coal,4);assert.equal(raw(a.acct).bag.farm_bee_house,1);
  await a.tp(231,212);const prior=raw(a.acct);await a.farm('facility-buy',{kind:'bee_house'});assert.deepEqual(raw(a.acct),prior);await a.farm('enter');
 });
 await check('placing starts a real passive batch and premature collection never grants materials or effects',async()=>{
  let s=await a.farm('facility-place',{kind:'bee_house',c:50,r:48});assert.equal(s.farm!.facilities![0].kind,'bee_house');assert.equal(s.farm!.facilities![0].bee!.status,'working');assert((s.farm!.facilities![0].bee!.readyAt??0)>Date.now()+29*60000);const before=raw(a.acct);s=await a.farm('bee-collect',{c:50,r:48});assert.equal(s.effect,undefined);assert.deepEqual(raw(a.acct),before);
 });
 await check('actual flower planting uses inventory and a ready flower is selected without being consumed',async()=>{
  await a.farm('act',{tool:'hoe',c:51,r:48,dir:0});const planted=await a.farm('act',{tool:'seed',crop:flower.id,c:51,r:48,dir:0});assert.equal(planted.farm!.plots[0].crop,flower.id);assert.equal(raw(a.acct).bag[flower.seed]??0,0);store.db.prepare('update farm_plots set growth_ms=growth_target_ms,ready_at=?,growth_at=?,moist_until=? where owner=? and c=51 and r=48').run(Date.now()-1,Date.now(),Date.now()+86400000,a.acct);ready(a.acct);
  const before=raw(a.acct).bag,request=rid(),s=await a.farm('bee-collect',{c:50,r:48,rid:request});assert.equal(s.effect?.item,`farm_honey_${flower.id}`);assert.equal(s.effect?.count,1);assert.equal(s.farm!.plots[0].crop,flower.id);assert.equal(raw(a.acct).bag[`farm_honey_${flower.id}`],(before[`farm_honey_${flower.id}`]??0)+1);const replay=await a.farm('bee-collect',{c:50,r:48,rid:request});assert.equal(replay.effect,undefined);assert.equal(raw(a.acct).bag[`farm_honey_${flower.id}`],1);
 });
 await check('flower harvest before honey changes the result to wild honey without copying the finished batch',async()=>{
  ready(a.acct);await a.farm('act',{tool:'harvest',c:51,r:48,dir:0});const before=raw(a.acct).bag,s=await a.farm('bee-collect',{c:50,r:48});assert.equal(s.effect?.item,'farm_honey');assert.equal(raw(a.acct).bag.farm_honey,(before.farm_honey??0)+1);const after=await a.farm('bee-collect',{c:50,r:48});assert.equal(after.effect,undefined);assert.equal(raw(a.acct).bag.farm_honey,1);
 });
 await check('related guests see public bee status but cannot collect, recover, feed or transfer contents',async()=>{
  ready(a.acct);const before=raw(a.acct),other=raw(b.acct);let s=await b.farm('enter',{owner:a.acct});assert.equal(s.farm!.facilities![0].bee!.status,'ready');assert.equal(s.farm!.facilities![0].job,undefined);assert.equal(s.farm!.facilities![0].slots,undefined);
  for(const op of['bee-collect','facility-pick','machine-start','chest-withdraw']){s=await b.farm(op,{c:50,r:48,crop:flower.id,item:'farm_honey',quantity:1});assert.equal(s.effect,undefined);}assert.deepEqual(raw(a.acct),before);assert.deepEqual(raw(b.acct),other);await b.farm('leave');
 });
 await check('disconnect and reconnect preserve completed production and recovery refuses to destroy pending honey',async()=>{
  const acct=a.acct;await a.close();a=await new Client(acct,aa.token).connect();clients.push(a);let s=await a.farm('state');assert.equal(s.farm!.owner,acct);assert.equal(s.farm!.facilities![0].bee!.status,'ready');const before=raw(a.acct);s=await a.farm('facility-pick',{c:50,r:48});assert.equal(s.farm!.facilities!.length,1);assert.deepEqual(raw(a.acct),before);await a.farm('bee-collect',{c:50,r:48});s=await a.farm('facility-pick',{c:50,r:48});assert.equal(s.farm!.facilities!.length,0);assert.equal(raw(a.acct).bag.farm_bee_house,1);
 });
 await check('a real cooking request consumes a honey variant and bread once and yields edible honey bread',async()=>{
  await a.farm('leave');give(a.acct,{farm_honey:0,farm_bread:1,[`farm_honey_${flower.id}`]:1});await a.tp(499,122);const request=rid();await a.farm('cook',{recipe:'honey_bread',rid:request});await a.farm('cook',{recipe:'honey_bread',rid:request});assert.equal(raw(a.acct).bag.farm_bread??0,0);assert.equal(raw(a.acct).bag[`farm_honey_${flower.id}`]??0,0);assert.equal(raw(a.acct).bag.farm_honey_bread,2);
 });
 await check('a saved honey order accepts mixed honey variants over real transport and pays only once',async()=>{
  const order={id:'2000-01-01:bee-fixture',tpl:'tea',title:'社团蜂蜜备餐',input:{farm_honey:2},coins:24,rep:2,place:'canteen1',status:'offer'};
  store.db.prepare("insert into farm_orders(acct,id,tpl,json,accepted_at,status) values(?,?,?,?,?,'active')").run(a.acct,order.id,order.tpl,JSON.stringify(order),Date.now());give(a.acct,{farm_honey:1,[`farm_honey_${flower.id}`]:1});await a.tp(608,582);const before=raw(a.acct).coins,request=rid();await a.farm('order-deliver',{id:order.id,rid:request});await a.farm('order-deliver',{id:order.id,rid:request});assert.equal(raw(a.acct).coins,before+24);assert.equal(raw(a.acct).bag.farm_honey??0,0);assert.equal(raw(a.acct).bag[`farm_honey_${flower.id}`]??0,0);
 });
 await check('an indoor beehouse reports no production and cannot claim a batch merely by reconnecting',async()=>{
  store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a.acct);await a.close();a=await new Client(aa.account.id,aa.token).connect('greenhouse');clients.push(a);let s=await a.farm('state');assert.equal(s.farm?.space,'greenhouse');s=await a.farm('facility-place',{kind:'bee_house',c:105,r:10});assert.equal(s.farm!.facilities![0].bee!.status,'indoors');const before=raw(a.acct);s=await a.farm('bee-collect',{c:105,r:10});assert.equal(s.effect,undefined);assert.equal(s.farm!.facilities![0].bee!.progressMs,0);assert.deepEqual(raw(a.acct),before);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'bees-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Temporary server and DB only; no existing preview touched.','Level, construction ingredients and active flower/hive maturity were injected or accelerated only for the test accounts.','Real 30-minute waiting, winter integration and greenhouse migration are not browser elapsed-time evidence; DB suite covers those rules.']},null,2),'utf8');console.log(`${cases.length} bees WebSocket groups passed`);
}finally{
 for(const c of clients)await c.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-bees-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
