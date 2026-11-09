/** Greenhouse restoration against an ephemeral server and a disposable database containing explicit legacy fixtures. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_DELIVERY_POINTS,FARM_CROP_BY_ID,FARM_DAY_MS,FARM_RESTORATION_NODES,FARM_RESTORATION_RULES,FARM_RESTORATION_BENCH,
  encodeMove,packState,farmGreenhouseCell,type CampusMeta,type FarmMessage,type FarmRestorationNode,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';
import {Game} from '../src/game';
import {Farming} from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-restoration-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-greenhouse-repair-20261107'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert(address&&typeof address!=='string');probe.close(()=>yes(address.port));});});
assert(![5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');let sequence=0,log='',serverError:Error|undefined;
const clients:Client[]=[],cases:string[]=[],created:number[]=[],pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`repairws_${nonce}_${++sequence}`;
const register=(tag:string)=>{const n=++sequence,result=store.register(`rw_${n}_${nonce}`,randomUUID(),`修复${tag.slice(0,4)}${n}${nonce.slice(0,2)}`,'');if(typeof result==='string')throw Error(result);created.push(result.account.id);return result;};
const bag=(acct:number)=>{assert(created.includes(acct));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;};
const grant=(acct:number,items:Record<string,number>)=>{const current=bag(acct);for(const[id,count]of Object.entries(items))current[id]=(current[id]??0)+count;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(current),acct);};
const coins=(acct:number)=>(store.db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const repair=(acct:number)=>store.db.prepare('select * from farm_restoration where owner=?').get(acct);
const fixtureCrop=(owner:number,c:number,r:number,kind='cabbage')=>{
  const now=Date.now(),target=FARM_CROP_BY_ID[kind].minutes*60_000;store.db.prepare(`insert into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,moist_until,growth_at)
    values(?,?,?,?,?,?,?,?,?,?,?,?)`).run(owner,c,r,kind,now,now,now-1,randomUUID(),target,target,now+FARM_DAY_MS,now);
};
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const fixtureGame=new Game(store.db,meta,join(dir,'photos')),fixtureFarm=new Farming(store.db,fixtureGame);
const legacyOwned=register('LegacyOwned'),legacySite=register('LegacySite'),aa=register('A'),bb=register('B');
for(const acct of [legacyOwned.account.id,legacySite.account.id]){
  assert(fixtureFarm.handle(acct,{t:'farm',op:'claim',rid:rid()},{...FARM_AREA.gate,b:null},null).changed);
  store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);
  store.db.prepare('delete from farm_restoration where owner=?').run(acct);
}
store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(legacyOwned.account.id);
fixtureCrop(legacyOwned.account.id,104,5,'strawberry');
store.db.prepare("insert into farm_facilities(owner,id,kind,c,r,slots) values(?,?,'chest',99,8,?)").run(legacyOwned.account.id,'legacy-chest',JSON.stringify([{item:'crop_wheat_gold',count:4}]));
store.db.prepare("insert into farm_devices(owner,id,kind,c,r) values(?,?,'sprinkler',100,9)").run(legacyOwned.account.id,'legacy-sprinkler');
store.db.prepare("insert into farm_trees(owner,id,kind,c,r,last_at) values(?,?,'apple',98,3,?)").run(legacyOwned.account.id,'legacy-indoor-tree',Date.now());
fixtureCrop(legacySite.account.id,85,47);
store.db.prepare("insert into farm_facilities(owner,id,kind,c,r) values(?,?,'chest',86,47)").run(legacySite.account.id,'occupied-chest');
store.db.prepare("insert into farm_devices(owner,id,kind,c,r) values(?,?,'sprinkler',87,47)").run(legacySite.account.id,'occupied-sprinkler');
store.db.prepare("insert into farm_trees(owner,id,kind,c,r,last_at) values(?,?,'apple',83,47,?)").run(legacySite.account.id,'occupied-tree',Date.now());
for(const owner of [aa.account.id,legacySite.account.id])store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(owner,bb.account.id),Math.max(owner,bb.account.id),'friend',Date.now());
const legacyCrop=store.db.prepare('select c,r,crop,cycle from farm_plots where owner=?').get(legacyOwned.account.id),siteCrop=store.db.prepare('select c,r,crop,cycle from farm_plots where owner=?').get(legacySite.account.id);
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
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(test);if(found)return found;await pause(20);}throw Error(`Restoration WS timeout acct=${this.acct}: ${this.events.slice(-8).map(m=>m.t==='toast'?m.text:m.t).join(', ')}`);}
  async farm(op:string,fields:Record<string,unknown>={}){await pause(570);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  async walk(x:number,y:number){const from=this.events.length;for(let n=0;n<600&&Math.hypot(this.x-x,this.y-y)>.02;n++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.4,d);this.x+=dx/d*step;this.y+=dy/d*step;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'normal route to repair targets must be accepted');}
  async tp(x:number,y:number){await pause(310);const from=this.events.length;this.x=x;this.y=y;this.send({t:'tp',x,y});await pause(350);assert(!this.events.slice(from).some(m=>m.t==='fix'),'public teleport test landing must be walkable');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const connect=async(acct:number,token:string,restore?:Parameters<Client['connect']>[0])=>{const client=new Client(acct,token);clients.push(client);return await client.connect(restore);};
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
const nearBench={x:FARM_RESTORATION_BENCH.x,y:FARM_RESTORATION_BENCH.y+1};
try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!serverError&&server.exitCode===null)await pause(30);assert(!serverError);assert(log.includes('[server] '),log);
  let a=await connect(aa.account.id,aa.token),b=await connect(bb.account.id,bb.token);
  await check('new claims reserve the ruined greenhouse without coins experience or a purchase gate',async()=>{
    const state=await a.farm('claim');assert.equal(state.personal.level,0);assert.equal(state.personal.restoration!.phase,'clearing');assert(state.personal.restoration!.reserved);assert.deepEqual(Object.values(state.personal.restoration!.hits),[0,0,0,0]);await b.farm('claim');store.db.prepare('update accounts set coins=0 where id=?').run(a.acct);
    store.db.prepare('delete from farm_debris where owner in (?,?)').run(a.acct,b.acct);store.db.prepare('delete from farm_plots where owner in (?,?)').run(a.acct,b.acct);
    await a.farm('enter');await b.farm('enter',{owner:a.acct});const old=await a.farm('greenhouse-build');assert(!old.personal.greenhouseOwned);assert.equal(old.effect,undefined);assert.equal(coins(a.acct),0);
  });
  await check('distant repairs are rejected then real binary walking reaches the physical work targets',async()=>{
    grant(a.acct,{farm_wood:7,farm_stone:3});const before=bag(a.acct),state=await a.farm('greenhouse-clear',{target:'vine_west',tool:'scythe'});assert.equal(state.effect,undefined);assert.deepEqual(bag(a.acct),before);assert.equal(state.farm!.restoration!.hits.vine_west,0);
    await Promise.all([a.walk(nearBench.x,nearBench.y),b.walk(nearBench.x+1,nearBench.y)]);assert(Math.hypot(a.x-FARM_RESTORATION_BENCH.x,a.y-FARM_RESTORATION_BENCH.y)<FARM_RESTORATION_RULES.reach);
  });
  await check('wrong tools guest operations and early contributions never alter repair progress or inventory',async()=>{
    await a.walk(FARM_RESTORATION_NODES.vine_west.x,nearBench.y);const before=repair(a.acct),items=bag(a.acct);const wrong=await a.farm('greenhouse-clear',{target:'vine_west',tool:'axe'});assert.equal(wrong.effect,undefined);assert.deepEqual(repair(a.acct),before);
    for(const[op,fields]of [['greenhouse-clear',{target:'wood_east',tool:'axe'}],['greenhouse-contribute',{}],['greenhouse-restore',{}]] as const){const state=await b.farm(op,fields);assert.equal(state.effect,undefined);assert.deepEqual(repair(a.acct),before);}
    await a.walk(nearBench.x,nearBench.y);assert.equal((await a.farm('greenhouse-contribute')).effect,undefined);assert.deepEqual(bag(a.acct),items);assert.deepEqual(repair(a.acct),before);
  });
  await check('four individual debris targets each need two confirmed swings and replayed hits never advance twice',async()=>{
    for(const target of Object.keys(FARM_RESTORATION_NODES) as FarmRestorationNode[]){const node=FARM_RESTORATION_NODES[target];await a.walk(node.x,nearBench.y);const request=rid(),first=await a.farm('greenhouse-clear',{target,tool:node.tool,rid:request});assert.equal(first.farm!.restoration!.hits[target],1);assert.equal(first.effect?.tool,node.tool);assert.deepEqual(first.effect?.repair,{target,op:'clear',completed:false});
      const repeat=await a.farm('greenhouse-clear',{target,tool:node.tool,rid:request});assert.equal(repeat.effect,undefined);assert.equal(repeat.farm!.restoration!.hits[target],1);const second=await a.farm('greenhouse-clear',{target,tool:node.tool});assert.equal(second.farm!.restoration!.hits[target],2);assert.deepEqual(second.effect?.repair,{target,op:'clear',completed:true});}
    const state=await a.farm('state');assert.equal(state.farm!.restoration!.phase,'frame');assert.equal(state.personal.level,0);assert.equal(coins(a.acct),0);assert.equal(bag(a.acct).farm_wood,7);assert.equal(bag(a.acct).farm_stone,3);await a.walk(nearBench.x,nearBench.y);
  });
  await check('partial chosen-material payments consume only that material and duplicate receipts cannot cross material types',async()=>{
    const request=rid(),wood=await a.farm('greenhouse-contribute',{material:'wood',rid:request});assert.equal(wood.farm!.restoration!.wood,7);assert.equal(wood.farm!.restoration!.stone,0);assert.equal(bag(a.acct).farm_wood??0,0);assert.equal(bag(a.acct).farm_stone,3);assert.equal(wood.effect?.item,'farm_wood');assert.equal(wood.effect?.repair?.op,'contribute');
    const repeated=await a.farm('greenhouse-contribute',{material:'stone',rid:request});assert.equal(repeated.effect,undefined);assert.equal(repeated.farm!.restoration!.stone,0);assert.equal(bag(a.acct).farm_stone,3);
    const both=await a.farm('greenhouse-contribute');assert.equal(both.farm!.restoration!.wood,7);assert.equal(both.farm!.restoration!.stone,3);assert.equal(bag(a.acct).farm_stone??0,0);assert.equal(both.farm!.restoration!.phase,'frame');
  });
  await check('reconnect preserves deposited materials and another window cannot bypass the active farm controller',async()=>{
    await a.close();a=await connect(aa.account.id,aa.token,{owner:aa.account.id,space:'field'});const restored=await a.farm('state');assert.equal(restored.farm!.restoration!.wood,7);assert.equal(restored.farm!.restoration!.stone,3);const twin=await connect(aa.account.id,aa.token),from=twin.events.length;grant(a.acct,{farm_wood:50,farm_stone:50});const before=bag(a.acct);twin.send({t:'farm',op:'greenhouse-contribute',rid:rid()});await twin.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),from);assert.deepEqual(bag(a.acct),before);await twin.close();
    const fill=await a.farm('greenhouse-contribute');assert.equal(fill.farm!.restoration!.wood,40);assert.equal(fill.farm!.restoration!.stone,30);assert.equal(fill.farm!.restoration!.phase,'fixtures');assert.equal(bag(a.acct).farm_wood,17);assert.equal(bag(a.acct).farm_stone,23);assert.equal(coins(a.acct),0);assert.equal(fill.personal.level,0);
  });
  await check('installation without a completed food order is refused without taking further materials',async()=>{
    const before=bag(a.acct),state=await a.farm('greenhouse-restore');assert(!state.personal.greenhouseOwned);assert.equal(state.effect,undefined);assert.equal(state.farm!.restoration!.deliveryDone,false);assert.deepEqual(bag(a.acct),before);assert.equal(coins(a.acct),0);
  });
  await check('closing and revoking a relation reject stale visitor repair requests without changing the owners state',async()=>{
    const before=repair(a.acct),from=b.events.length;await a.farm('open',{value:false});await b.wait(m=>m.t==='farm'&&m.farm===null,from);assert.equal((await b.farm('greenhouse-contribute')).effect,undefined);assert.deepEqual(repair(a.acct),before);await a.farm('open',{value:true});await b.farm('enter',{owner:a.acct});
    const revoked=b.events.length;a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,revoked);assert.equal((await b.farm('greenhouse-restore')).effect,undefined);assert.deepEqual(repair(a.acct),before);
  });
  await check('one real accepted food order unlocks installation and duplicate completion grants no extra eligibility or rewards',async()=>{
    const state=await a.farm('state'),order=state.orders!.offers[0];assert(order);await a.farm('order-accept',{id:order.id});grant(a.acct,order.input);await a.farm('leave');const desk=FARM_DELIVERY_POINTS.find(p=>p.place===order.place)!;await a.tp(desk.x,desk.y+2);const request=rid(),delivered=await a.farm('order-deliver',{id:order.id,rid:request});assert(delivered.personal.restoration!.deliveryDone);const balance=coins(a.acct),stock=bag(a.acct);await a.farm('order-deliver',{id:order.id,rid:request});assert.equal(coins(a.acct),balance);assert.deepEqual(bag(a.acct),stock);
    await a.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);await a.farm('enter');await a.walk(nearBench.x,nearBench.y);const before=bag(a.acct),install=rid(),finished=await a.farm('greenhouse-restore',{rid:install});assert(finished.personal.greenhouseOwned);assert.equal(finished.personal.level,0);assert.equal(finished.farm!.restoration!.phase,'complete');assert.deepEqual(finished.effect?.repair,{target:'bench',op:'install',completed:true});assert.equal(finished.effect?.tool,'seed');assert.equal(coins(a.acct),balance);assert.deepEqual(bag(a.acct),before);assert.equal((await a.farm('greenhouse-restore',{rid:install})).effect,undefined);assert.deepEqual(bag(a.acct),before);
  });
  await check('restored greenhouse immediately opens its independent 120-cell room and working water trough',async()=>{
    await a.walk(FARM_GREENHOUSE.door.x,FARM_GREENHOUSE.door.y);const entered=await a.farm('greenhouse-enter');assert.equal(entered.farm!.space,'greenhouse');assert.equal(entered.farm!.area!.cols*entered.farm!.area!.rows,120);assert(entered.farm!.plots.every(p=>farmGreenhouseCell(p.c,p.r)));assert.equal(entered.farm!.restoration!.phase,'complete');
    await a.walk(FARM_GREENHOUSE_AREA.trough.x,FARM_GREENHOUSE_AREA.trough.y+2);store.db.prepare('update farm_accounts set water_left=0 where acct=?').run(a.acct);const refill=await a.farm('refill');assert.equal(refill.personal.waterLeft,40);assert.equal(refill.farm!.space,'greenhouse');const before=bag(a.acct);assert.equal((await a.farm('greenhouse-contribute')).effect,undefined);assert.deepEqual(bag(a.acct),before);
  });
  await check('pre-existing built greenhouses remain complete and retain crop identity chest contents devices and fruit trees',async()=>{
    const old=await connect(legacyOwned.account.id,legacyOwned.token,{owner:legacyOwned.account.id,space:'greenhouse'}),state=await old.farm('state');assert(state.personal.greenhouseOwned);assert.equal(state.farm!.restoration!.phase,'complete');assert.deepEqual(store.db.prepare('select c,r,crop,cycle from farm_plots where owner=?').get(old.acct),legacyCrop);assert.equal(state.farm!.facilities!.find(f=>f.id==='legacy-chest')!.slots![0]!.count,4);assert(state.farm!.devices!.some(d=>d.id==='legacy-sprinkler'));assert(state.farm!.trees!.some(t=>t.id==='legacy-indoor-tree'));await old.close();
  });
  await check('an occupied legacy unbuilt footprint stays unreserved and a preparation attempt preserves every existing object',async()=>{
    const old=await connect(legacySite.account.id,legacySite.token,{owner:legacySite.account.id,space:'field'});await old.walk(nearBench.x,nearBench.y);let state=await old.farm('state');assert.equal(state.farm!.restoration!.phase,'site');assert.equal(state.farm!.restoration!.reserved,false);assert(state.farm!.restoration!.obstructionCount>=4);const before=bag(old.acct);state=await old.farm('greenhouse-prepare');assert.equal(state.effect,undefined);assert.equal(state.farm!.restoration!.reserved,false);assert.deepEqual(bag(old.acct),before);assert.deepEqual(store.db.prepare('select c,r,crop,cycle from farm_plots where owner=?').get(old.acct),siteCrop);assert(state.farm!.facilities!.some(f=>f.id==='occupied-chest'));assert(state.farm!.devices!.some(d=>d.id==='occupied-sprinkler'));assert(state.farm!.trees!.some(t=>t.id==='occupied-tree'));
    await old.walk(299,209);await old.farm('act',{tool:'harvest',c:85,r:47,dir:3});await old.farm('act',{tool:'pickaxe',c:85,r:47,dir:3});await old.walk(301,209);await old.farm('facility-pick',{c:86,r:47});await old.farm('device-pick',{c:87,r:47});await old.walk(295,208.5);const removing=(await old.farm('state')).farm!.trees!.find(t=>t.c===83&&t.r===47)!;await old.farm('tree-uproot',{id:removing.id,expectedRevision:removing.revision,confirm:true,c:83,r:47});await old.walk(nearBench.x,nearBench.y);assert.equal((await old.farm('state')).farm!.restoration!.obstructionCount,0);
    await b.farm('enter',{owner:old.acct});await b.walk(303,209);await b.walk(303,205);await pause(570);const occupied=old.events.length,prepared=rid();old.send({t:'farm',op:'greenhouse-prepare',rid:prepared});await old.wait(m=>m.t==='toast'&&/有人/.test(m.text),occupied);assert.equal((repair(old.acct) as {reserved:number}).reserved,0);await b.walk(303,209);state=await old.farm('greenhouse-prepare',{rid:prepared});assert(state.farm!.restoration!.reserved);assert.equal(state.farm!.restoration!.phase,'clearing');assert.equal(state.effect?.repair?.op,'prepare');assert.equal(bag(old.acct).farm_chest,1);assert.equal(bag(old.acct).farm_sprinkler,1);assert.equal(bag(old.acct).farm_sapling_apple,1);await b.farm('leave');await old.close();
  });
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'restoration-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Temporary server, ephemeral port and disposable database only; no preview ports or existing player data were touched.','Old-save fixtures were prepared before the server boot by removing restoration rows only from isolated legacy accounts.','Materials and one order input were granted only to test accounts; repair actions, payment, order acceptance/delivery, installation and entry used real WebSocket requests.','Movement used normal binary packets; UI layout, rendered construction animation and physical phone input are not covered.']},null,2),'utf8');console.log(`${cases.length} restoration WebSocket groups passed`);
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'restoration-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error)},null,2),'utf8');throw error;
}finally{
  for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-restoration-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
