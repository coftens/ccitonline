/** G05 production transport. Materials, level and elapsed clocks below are explicit isolated fixtures. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import WebSocket from 'ws';
import {FARM_AREA,FARM_DAY_MS,FARM_ORCHARD_RULES,FARM_SPECIAL_WOOD_SEEDS,FARM_SPECIAL_WOOD_RECIPES,FARM_MYSTIC_TRIAL_ITEMS,FARM_WOOD_TREES,FARM_XP_LEVELS,FARM_FRUIT_TREES,farmCellCenter,farmGreenRainVariant,encodeMove,packState,type FarmMessage,type FarmWoodKind,type FarmWoodSpecialCycle,type FarmStatsState,type FarmSpecialWoodlandState,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const dir=mkdtempSync(join(tmpdir(),'cziu-special-wood-ws-')),file=join(dir,'test.db'),out=resolve('output/farming-special-woodland-20261109'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
assert(![5185,5208,8807,8787].includes(port));
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
const clients:Client[]=[],accounts:number[]=[],cases:string[]=[];let sequence=0,log='',serverError:Error|undefined;
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`specialws_${nonce}_${++sequence}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'absent-fixture-roster.json'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>log+=String(d));server.stderr.on('data',d=>log+=String(d));server.on('error',e=>serverError=e);

class Client {
  ws!:WebSocket;events:ServerMsg[]=[];x:number=FARM_AREA.gate.x;y:number=FARM_AREA.gate.y;peerId=0;
  constructor(readonly acct:number,readonly token:string){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data)) as ServerMsg;this.events.push(m);if(m.t==='welcome'||m.t==='fix'||m.t==='warp'){this.x=m.x;this.y=m.y;}if(m.t==='welcome')this.peerId=m.me.id;});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,...FARM_AREA.gate,line:1});
    await this.wait(m=>m.t==='self'&&m.s?.acct===this.acct,0);await this.wait(m=>m.t==='farm',0);await pause(100);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(fn:(m:ServerMsg)=>boolean,from=this.events.length){const end=Date.now()+8000;while(Date.now()<end){const found=this.events.slice(from).find(fn);if(found)return found;await pause(15);}throw Error(`G05 WS timeout account ${this.acct}: ${this.events.slice(-10).map(m=>m.t==='toast'?m.text:m.t).join(',')}`);}
  async farm(op:string,fields:Record<string,unknown>={}){await pause(560);const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});return await this.wait(m=>m.t==='farm',from) as FarmMessage;}
  async stats(){await pause(560);const key=rid(),from=this.events.length;this.send({t:'farmStats',op:'state',rid:key});return await this.wait(m=>m.t==='farmStats'&&m.rid===key,from) as FarmStatsState;}
  async walk(x:number,y:number){const from=this.events.length;for(let n=0;n<500&&Math.hypot(this.x-x,this.y-y)>.02;n++){const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy),step=Math.min(.3,d);this.x+=dx/d*step;this.y+=dy/d*step;this.ws.send(encodeMove(this.x,this.y,packState(Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3,true,false)));await pause(90);}assert(Math.hypot(this.x-x,this.y-y)<.05);assert(!this.events.slice(from).some(m=>m.t==='fix'),'fixture path must remain clear');}
  async approach(c:number){await this.walk(farmCellCenter(c,47).x,208);}
  async tp(x:number,y:number){this.x=x;this.y=y;this.send({t:'tp',x,y});await pause(500);assert(Math.hypot(this.x-x,this.y-y)<3,'fixture teleport must arrive near the requested public shop');}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',yes);this.ws.close();});}
}
const register=(tag:string)=>{const r=store.register(`specialws_${tag}_${nonce}`,randomUUID(),`特林${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);accounts.push(r.account.id);return r;};
const connect=async(acct:number,token:string)=>{const c=new Client(acct,token);clients.push(c);return c.connect();};
const bag=(a:number)=>{assert(accounts.includes(a));return JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;};
const grant=(a:number,items:Record<string,number>)=>{const b=bag(a);for(const[id,n]of Object.entries(items))b[id]=(b[id]??0)+n;store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(b),a);};
const seen=(s:FarmMessage,id:string)=>{const tree=s.farm?.woodTrees?.find(t=>t.id===id);assert(tree,`tree ${id} absent in received snapshot`);return tree;};
const getWood=(a:number,id:string)=>store.db.prepare('select * from farm_wood_trees where owner=? and id=?').get(a,id) as {id:string;kind:FarmWoodKind;c:number;r:number;revision:number;variant:number;planted_at:number};
const forceMature=(a:number,id:string)=>{const t=getWood(a,id),now=Date.now();store.db.prepare('update farm_wood_trees set growth_ms=?,mature_at=?,last_at=? where owner=? and id=?').run(FARM_WOOD_TREES[t.kind].growthMs,now-100,now,a,id);};
const cycleRow=(a:number,id:string)=>store.db.prepare('select * from farm_wood_ecology where owner=? and tree_id=?').get(a,id) as {special_cycle:string;moss_cycle:string;seed_cycle:string};
const forceCycleReady=(a:number,id:string)=>{const e=cycleRow(a,id),c=JSON.parse(e.special_cycle) as FarmWoodSpecialCycle,duration=c.readyAt-c.startedAt;c.readyAt=Date.now()-100;c.startedAt=c.readyAt-duration;store.db.prepare('update farm_wood_ecology set special_cycle=? where owner=? and tree_id=?').run(JSON.stringify(c),a,id);store.db.prepare("update farm_tappers set started_at=?,ready_at=? where owner=? and scope='field' and tree_id=?").run(c.startedAt,c.readyAt,a,id);return c;};
const check=async(name:string,fn:()=>Promise<void>)=>{await fn();cases.push(name);console.log('PASS',name);};

try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!serverError&&server.exitCode===null)await pause(30);
  assert(!serverError);assert(log.includes('[server] '),'isolated production server did not become ready');
  const aa=register('A'),bb=register('B'),cc=register('C');let a=await connect(aa.account.id,aa.token);const b=await connect(bb.account.id,bb.token),c=await connect(cc.account.id,cc.token);
  for(const player of [a,b,c])await player.farm('claim');
  for(const table of ['farm_debris','farm_plots'])store.db.prepare(`delete from ${table} where owner in (?,?,?)`).run(a.acct,b.acct,c.acct);
  store.db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct),'friend',Date.now());
  store.db.prepare('update farm_accounts set xp=?,axe=4,scythe_grade=1,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(FARM_XP_LEVELS[10],a.acct);
  const ids:Partial<Record<FarmWoodKind,string>>={},exchangeReplay=rid();let trialUnlockedAt=0;

  await check('permanent trial uses actual partial deliveries and rejects stale or replayed submissions',async()=>{
    await a.tp(403,122);grant(a.acct,Object.fromEntries(FARM_MYSTIC_TRIAL_ITEMS.map(item=>[item,3])));
    const mystic=FARM_SPECIAL_WOOD_SEEDS.find(d=>d.kind==='mystic')!;grant(a.acct,mystic.input);const before=bag(a.acct);
    await a.farm('wood-special-buy',{kind:'mystic',quantity:1,expectedInputs:mystic.input});assert.deepEqual(bag(a.acct),before);
    await a.farm('wood-trial-start');const key=rid();await a.farm('wood-trial-submit',{item:'farm_oak_resin',quantity:1,expectedDelivered:0,rid:key});
    await a.farm('wood-trial-submit',{item:'farm_oak_resin',quantity:1,expectedDelivered:0,rid:key});assert.equal(bag(a.acct).farm_oak_resin,2);
    await a.farm('wood-trial-submit',{item:'farm_oak_resin',quantity:1,expectedDelivered:0});assert.equal(bag(a.acct).farm_oak_resin,2);
    await a.farm('wood-trial-submit',{item:'farm_oak_resin',quantity:2,expectedDelivered:1});
    let s:FarmMessage=await a.farm('state');for(const item of FARM_MYSTIC_TRIAL_ITEMS.slice(1))s=await a.farm('wood-trial-submit',{item,quantity:3,expectedDelivered:0});
    assert(s.personal.specialWoodland!.trial.unlockedAt);trialUnlockedAt=s.personal.specialWoodland!.trial.unlockedAt!;
    assert.equal(bag(a.acct).farm_mystic_seed??0,0);assert.deepEqual(s.personal.specialWoodland!.trial.delivered,Object.fromEntries(FARM_MYSTIC_TRIAL_ITEMS.map(item=>[item,3])));
  });
  await check('four special seed exchanges consume the displayed exact materials once and reject the old free buy route',async()=>{
    for(const d of FARM_SPECIAL_WOOD_SEEDS){const input=Object.fromEntries(Object.entries(d.input).map(([item,count])=>[item,count*2]));grant(a.acct,input);const before=bag(a.acct),key=d.kind==='fern'?exchangeReplay:rid();
      await a.farm('wood-special-buy',{kind:d.kind,quantity:2,expectedInputs:input,rid:key});await a.farm('wood-special-buy',{kind:d.kind,quantity:2,expectedInputs:input,rid:key});
      assert.equal(bag(a.acct)[d.output],(before[d.output]??0)+2);for(const[item,count]of Object.entries(input))assert.equal(bag(a.acct)[item]??0,(before[item]??0)-count);
      const saved=bag(a.acct);await a.farm('wood-buy',{kind:d.kind,quantity:1});assert.deepEqual(bag(a.acct),saved);
    }
  });
  await check('seven material and cooking routes produce actual registered outputs and stale displayed input spends nothing',async()=>{
    const locations={machines:[451,122],seeds:[403,122],kitchen:[499,122]} as const;
    for(const d of FARM_SPECIAL_WOOD_RECIPES){const[x,y]=locations[d.shop];await a.tp(x,y);grant(a.acct,d.input);const before=bag(a.acct);
      await a.farm('wood-special-craft',{recipe:d.id,quantity:1,expectedInputs:{}});assert.deepEqual(bag(a.acct),before);
      const key=rid();await a.farm('wood-special-craft',{recipe:d.id,quantity:1,expectedInputs:d.input,rid:key});await a.farm('wood-special-craft',{recipe:d.id,quantity:1,expectedInputs:d.input,rid:key});
      assert.equal(bag(a.acct)[d.output],(before[d.output]??0)+d.count);for(const[item,count]of Object.entries(d.input))assert.equal(bag(a.acct)[item]??0,(before[item]??0)-count);
    }
    await a.tp(231,212);await a.farm('enter');await b.farm('enter',{owner:a.acct});await c.farm('enter');
  });
  await check('real planting creates four distinct tree identities and persistent green appearance while visitors have no private ecology',async()=>{
    for(const[kind,column]of [['fern',48],['mushroom',54],['green_rain',57],['mystic',60]] as const){await a.approach(column);const before=bag(a.acct),s=await a.farm('wood-plant',{kind,c:column,r:47});assert(s.effect?.wood);ids[kind]=s.effect.wood.id;const t=seen(s,ids[kind]!);assert.equal(t.stage,0);assert.equal(bag(a.acct)[FARM_WOOD_TREES[kind].seed],before[FARM_WOOD_TREES[kind].seed]-1);if(kind==='green_rain')assert.equal(t.variant,farmGreenRainVariant(a.acct,column,47));forceMature(a.acct,t.id);}
    const s=await a.farm('state'),guest=await b.farm('state');
    for(const id of Object.values(ids)){assert.equal(seen(s,id!).stage,4);for(const key of ['moss','seedReady','seedCycleId','seedReadyAt','specialCycle','tapper'])assert(!Object.hasOwn(seen(guest,id!),key));}
    assert(!Object.hasOwn(guest.farm!.tools,'specialWoodland'));assert(!Object.hasOwn(guest.farm!.tools,'treeMove'));
    const before=bag(a.acct);await b.farm('wood-prune',{id:ids.mushroom,tool:'scythe',expectedCycleId:seen(s,ids.mushroom!).specialCycle!.cycleId});assert.deepEqual(bag(a.acct),before);
  });
  await check('five mushroom batches use real scythe transport, correct scythe grade and only one payment per cycle',async()=>{
    await a.approach(54);await b.approach(54);const observer=bag(b.acct),outsiderFrom=c.events.length;
    for(const output of ['forage_commonmushroom','forage_commonmushroom','forage_redmushroom','forage_commonmushroom','forage_purplemushroom']){
      const batch=forceCycleReady(a.acct,ids.mushroom!),before=bag(a.acct)[output]??0,from=b.events.length,key=rid();
      const s=await a.farm('wood-prune',{id:ids.mushroom,tool:'scythe',expectedCycleId:batch.cycleId,rid:key});assert.equal(s.effect!.tool,'scythe');assert.equal(bag(a.acct)[output],before+1);
      const anim=await b.wait(m=>m.t==='farm-wood-anim'&&m.woodId===ids.mushroom,from);assert(anim.t==='farm-wood-anim');assert.equal(anim.tool,'scythe');assert.equal(anim.grade,1);assert.equal(anim.by,a.peerId);assert.equal(anim.drops[0].item,output);
      const replayFrom=b.events.length;await a.farm('wood-prune',{id:ids.mushroom,tool:'scythe',expectedCycleId:batch.cycleId,rid:key});assert.equal(bag(a.acct)[output],before+1);assert(!b.events.slice(replayFrom).some(m=>m.t==='farm-wood-anim'));
    }
    assert.deepEqual(bag(b.acct),observer);assert(!c.events.slice(outsiderFrom).some(m=>m.t==='farm-wood-anim'));
  });
  await check('fern attach and unfinished detach preserve the current manual two-yield batch',async()=>{
    await a.approach(48);grant(a.acct,{farm_heavy_tapper:1,farm_tapper:1});let s=await a.farm('state');const batch=seen(s,ids.fern!).specialCycle!;
    s=await a.farm('tapper-attach',{treeId:ids.fern,kind:'heavy'});let tap=seen(s,ids.fern!).tapper!;assert.equal(tap.count,2);assert.equal(tap.jobId,batch.cycleId);assert.equal(tap.readyAt,batch.readyAt);
    s=await a.farm('tapper-detach',{treeId:ids.fern,tapperId:tap.id,expectedJobId:tap.jobId,mode:'discard'});assert.deepEqual(seen(s,ids.fern!).specialCycle,batch);assert.equal(bag(a.acct).farm_heavy_tapper,1);
    s=await a.farm('tapper-attach',{treeId:ids.fern,kind:'normal'});tap=seen(s,ids.fern!).tapper!;assert.equal(tap.count,2);assert.equal(tap.readyAt,batch.readyAt);
    const guest=seen(await b.farm('state'),ids.fern!);assert.equal(guest.tapper,undefined);assert.deepEqual(guest.tapperAppearance,{kind:'normal',ready:false});
  });
  await check('occupied move target refuses and retry moves a working bucket without resetting identity or spending inventory',async()=>{
    await a.approach(48);const old=seen(await a.farm('state'),ids.fern!),before=bag(a.acct);
    const start=await a.farm('tree-move-begin',{kind:'wood',id:old.id,expectedRevision:old.revision});const intent=start.personal.treeMove!;assert(intent);assert.equal(getWood(a.acct,old.id).c,48);
    await b.approach(45);const dest=farmCellCenter(45,47);await b.walk(dest.x,dest.y);await a.approach(45);
    const rejected=await a.farm('tree-move-commit',{intentId:intent.id,c:45,r:47});assert.equal(rejected.personal.treeMove!.id,intent.id);assert.equal(getWood(a.acct,old.id).c,48);assert.deepEqual(bag(a.acct),before);
    await b.walk(dest.x,208);const moved=await a.farm('tree-move-commit',{intentId:intent.id,c:45,r:47});const current=seen(moved,old.id);assert.equal(current.c,45);assert.equal(current.plantedAt,old.plantedAt);assert.deepEqual(current.tapper,old.tapper);assert.deepEqual(current.specialCycle,old.specialCycle);assert.equal(moved.personal.treeMove,null);assert.deepEqual(bag(a.acct),before);
  });
  await check('a full shared bucket moves intact and P07 lists its product once under machineReady',async()=>{
    forceCycleReady(a.acct,ids.fern!);const s=await a.farm('state'),old=seen(s,ids.fern!),before=bag(a.acct),intent=(await a.farm('tree-move-begin',{kind:'wood',id:old.id,expectedRevision:old.revision})).personal.treeMove!;
    await a.approach(48);const moved=await a.farm('tree-move-commit',{intentId:intent.id,c:48,r:47}),current=seen(moved,old.id);assert.equal(current.c,48);assert.deepEqual(current.tapper,old.tapper);assert.deepEqual(current.specialCycle,old.specialCycle);assert.deepEqual(bag(a.acct),before);
    const stats=await a.stats(),stock=stats.stock.find(row=>row.item==='forage_fiddlehead')!;assert(stats.available);assert.equal(stock.machineReady,2);assert.equal(stock.treeReady,0);assert.equal(stock.bag,before.forage_fiddlehead??0);
    const privateStats=await b.stats();assert.equal(privateStats.acct,b.acct);assert(!privateStats.stock.some(row=>row.machineReady===2&&row.item==='forage_fiddlehead'));
  });
  await check('bucket collect then unfinished detach keeps next mode deadline and manual harvest does not duplicate that batch',async()=>{
    let tree=seen(await a.farm('state'),ids.fern!),tap=tree.tapper!,before=bag(a.acct).forage_fiddlehead??0;
    let s=await a.farm('tapper-collect',{treeId:tree.id,tapperId:tap.id,expectedJobId:tap.jobId});tree=seen(s,tree.id);assert.equal(bag(a.acct).forage_fiddlehead,before+2);assert.equal(tree.specialCycle!.count,1);assert.equal(tree.specialCycle!.readyAt-tree.specialCycle!.startedAt,40*60000);
    await a.farm('tapper-collect',{treeId:tree.id,tapperId:tap.id,expectedJobId:tap.jobId});assert.equal(bag(a.acct).forage_fiddlehead,before+2);
    tap=tree.tapper!;const cycle=tree.specialCycle!;s=await a.farm('tapper-detach',{treeId:tree.id,tapperId:tap.id,expectedJobId:tap.jobId,mode:'discard'});assert.deepEqual(seen(s,tree.id).specialCycle,cycle);
    const ready=forceCycleReady(a.acct,tree.id);s=await a.farm('wood-prune',{id:tree.id,tool:'scythe',expectedCycleId:ready.cycleId});assert.equal(bag(a.acct).forage_fiddlehead,before+3);assert.equal(seen(s,tree.id).specialCycle!.count,2);assert.equal(seen(s,tree.id).specialCycle!.mode,'manual');
  });
  await check('green moss harvest uses scythe grade and shaking uses no tool grade while observer inventory stays unchanged',async()=>{
    await a.approach(57);await b.approach(57);const before=bag(a.acct),observer=bag(b.acct),id=ids.green_rain!,variant=getWood(a.acct,id).variant;
    store.db.prepare('update farm_wood_ecology set moss_work=?,last_at=?,seed_ready_at=? where owner=? and tree_id=?').run(60*60000,Date.now(),Date.now()-100,a.acct,id);
    const t=seen(await a.farm('state'),id),from=b.events.length;
    await a.farm('wood-moss',{id,expectedMossCycleId:t.moss!.cycleId});assert.equal(bag(a.acct).farm_moss,(before.farm_moss??0)+2);
    const moss=await b.wait(m=>m.t==='farm-wood-anim'&&m.woodId===id,from);assert(moss.t==='farm-wood-anim');assert.equal(moss.tool,'scythe');assert.equal(moss.grade,1);
    const shakeFrom=b.events.length;await a.farm('wood-shake',{id,expectedSeedCycleId:t.seedCycleId});const shake=await b.wait(m=>m.t==='farm-wood-anim'&&m.woodId===id,shakeFrom);assert(shake.t==='farm-wood-anim');assert.equal(shake.tool,'harvest');assert.equal(shake.grade,0);assert.equal(shake.drops[0].item,'farm_green_rain_seed');assert.equal(bag(a.acct).farm_green_rain_seed,(before.farm_green_rain_seed??0)+1);
    const inventory=bag(a.acct);await a.farm('wood-moss',{id,expectedMossCycleId:t.moss!.cycleId});await a.farm('wood-shake',{id,expectedSeedCycleId:t.seedCycleId});await a.farm('tapper-attach',{treeId:id,kind:'normal'});assert.deepEqual(bag(a.acct),inventory);assert.equal(getWood(a.acct,id).variant,variant);assert.deepEqual(bag(b.acct),observer);
  });
  await check('mystic axe transport retains axe grade and emits exact hardwood plus sap with no second cooldown payout',async()=>{
    await a.approach(60);await b.approach(60);const before=bag(a.acct),from=b.events.length,s=await a.farm('wood-prune',{id:ids.mystic,tool:'axe'});
    assert.equal(s.effect!.tool,'axe');assert.equal(bag(a.acct).farm_hardwood,(before.farm_hardwood??0)+3);assert.equal(bag(a.acct).farm_sap,(before.farm_sap??0)+1);
    const anim=await b.wait(m=>m.t==='farm-wood-anim'&&m.woodId===ids.mystic,from);assert(anim.t==='farm-wood-anim');assert.equal(anim.grade,4);assert.equal(anim.tool,'axe');
    const saved=bag(a.acct);await a.farm('wood-prune',{id:ids.mystic});assert.deepEqual(bag(a.acct),saved);assert.equal(seen(s,ids.mystic!).stage,4);
  });
  await check('second window cannot see or commit another controllers intent and disconnect cancels without moving assets',async()=>{
    const t=seen(await a.farm('state'),ids.mystic!),intent=(await a.farm('tree-move-begin',{kind:'wood',id:t.id,expectedRevision:t.revision})).personal.treeMove!,before=bag(a.acct);
    const other=await connect(aa.account.id,aa.token);assert.equal((await other.farm('state')).personal.treeMove,null);
    const from=other.events.length;other.send({t:'farm',op:'tree-move-commit',intentId:intent.id,c:63,r:47,rid:rid()});await other.wait(m=>m.t==='toast'&&m.text.includes('另一窗口'),from);assert.equal(getWood(a.acct,t.id).c,60);
    await other.close();await a.close();const closedBy=Date.now()+2000;while(store.db.prepare('select 1 from farm_tree_move_intents where owner=?').get(aa.account.id)&&Date.now()<closedBy)await pause(20);assert(!store.db.prepare('select 1 from farm_tree_move_intents where owner=?').get(aa.account.id));
    a=await connect(aa.account.id,aa.token);const state=await a.farm('state');assert.equal(state.personal.treeMove,null);assert.equal(state.personal.specialWoodland!.trial.unlockedAt,trialUnlockedAt);assert.deepEqual(bag(a.acct),before);assert.equal(getWood(a.acct,t.id).c,60);
  });
  await check('source revisions and expired intents reject stale commits and keep the complete source tree',async()=>{
    await a.approach(48);let t=seen(await a.farm('state'),ids.fern!),intent=(await a.farm('tree-move-begin',{kind:'wood',id:t.id,expectedRevision:t.revision})).personal.treeMove!;
    await a.farm('tapper-attach',{treeId:t.id,kind:'normal'});await a.approach(45);const stale=await a.farm('tree-move-commit',{intentId:intent.id,c:45,r:47});assert.equal(getWood(a.acct,t.id).c,48);assert(!stale.effect?.treeMove);await a.farm('tree-move-cancel',{intentId:intent.id});
    await a.approach(48);t=seen(await a.farm('state'),t.id);intent=(await a.farm('tree-move-begin',{kind:'wood',id:t.id,expectedRevision:t.revision})).personal.treeMove!;store.db.prepare('update farm_tree_move_intents set expires_at=? where owner=?').run(Date.now()-1,a.acct);
    const before=bag(a.acct);await a.approach(45);const expired=await a.farm('tree-move-commit',{intentId:intent.id,c:45,r:47});assert.equal(expired.personal.treeMove,null);assert.equal(getWood(a.acct,t.id).c,48);assert.deepEqual(bag(a.acct),before);
  });
  await check('seed-stage recovery pays exactly one seed and refuses the removed identity',async()=>{
    await a.approach(66);const before=bag(a.acct).farm_fern_tree_seed;const planted=await a.farm('wood-plant',{kind:'fern',c:66,r:47}),id=planted.effect!.wood!.id,t=seen(planted,id),key=rid();
    await a.farm('wood-seed-recover',{id,expectedRevision:t.revision,rid:key});await a.farm('wood-seed-recover',{id,expectedRevision:t.revision,rid:key});assert.equal(bag(a.acct).farm_fern_tree_seed,before);assert(!getWood(a.acct,id));
  });
  let fruitId='',fruitAge=0;
  await check('fruit move intent survives real greenhouse entry and preserves three gold fruits and mature age',async()=>{
    await a.approach(70);grant(a.acct,{[FARM_FRUIT_TREES.apple.sapling]:1});let s=await a.farm('tree-plant',{item:'farm_sapling_apple',kind:'apple',c:70,r:47});fruitId=s.farm!.trees!.find(t=>t.c===70)!.id;
    fruitAge=Date.now()-2*FARM_ORCHARD_RULES.qualityAgeMs;store.db.prepare('update farm_trees set growth_ms=?,mature_at=?,fruit_count=3,fruit_progress_ms=0,last_at=?,quality_age_ms=? where owner=? and id=?').run(FARM_ORCHARD_RULES.matureMs,fruitAge,Date.now(),2*FARM_ORCHARD_RULES.qualityAgeMs,a.acct,fruitId);
    s=await a.farm('state');const source=s.farm!.trees!.find(t=>t.id===fruitId)!;assert.equal(source.quality,'gold');const before=bag(a.acct),intent=(await a.farm('tree-move-begin',{kind:'fruit',id:fruitId,expectedRevision:source.revision})).personal.treeMove!;
    await a.walk(303,208);await a.walk(303,207);s=await a.farm('greenhouse-enter');assert.equal(s.space,'greenhouse');assert.equal(s.personal.treeMove!.id,intent.id);
    await a.walk(326,134);await a.walk(326,120);s=await a.farm('tree-move-commit',{intentId:intent.id,c:98,r:3});const moved=s.farm!.trees!.find(t=>t.id===fruitId)!;assert(moved);assert.equal(moved.c,98);assert.equal(moved.fruitCount,3);assert.equal(moved.matureAt,fruitAge);assert.equal(moved.quality,'gold');assert.deepEqual(bag(a.acct),before);
    assert(!(await b.farm('state')).farm!.trees!.some(t=>t.id===fruitId));
  });
  await check('fruit move back through the door preserves age and inventory without duplicating the greenhouse tree',async()=>{
    const source=(await a.farm('state')).farm!.trees!.find(t=>t.id===fruitId)!,before=bag(a.acct),intent=(await a.farm('tree-move-begin',{kind:'fruit',id:fruitId,expectedRevision:source.revision})).personal.treeMove!;
    await a.walk(326,134);await a.walk(340,134);let s=await a.farm('greenhouse-leave');assert.equal(s.personal.treeMove!.id,intent.id);await a.walk(303,208);await a.approach(73);
    s=await a.farm('tree-move-commit',{intentId:intent.id,c:73,r:47});const tree=s.farm!.trees!.find(t=>t.id===fruitId)!;assert.equal(tree.c,73);assert.equal(tree.matureAt,fruitAge);assert.equal(tree.fruitCount,3);assert.equal(tree.quality,'gold');assert.deepEqual(bag(a.acct),before);
    const count=store.db.prepare('select count(*) as n from farm_trees where owner=? and id=?').get(a.acct,fruitId) as {n:number};assert.equal(count.n,1);
  });
  await check('natural seeding defaults off schedules a future turn and settles at most two children without missed-day replay',async()=>{
    const prior=await a.farm('state');assert.equal(prior.personal.specialWoodland!.naturalSeeding.enabled,false);let s=await a.farm('wood-natural-seeding',{enabled:true});assert(s.personal.specialWoodland!.naturalSeeding.nextAt!>Date.now()+FARM_DAY_MS-5000);
    const row=store.db.prepare('select json from farm_special_woodland where owner=?').get(a.acct) as {json:string},state=JSON.parse(row.json) as FarmSpecialWoodlandState;state.naturalSeeding.nextAt=Date.now()-6*FARM_DAY_MS-1000;store.db.prepare('update farm_special_woodland set json=? where owner=?').run(JSON.stringify(state),a.acct);
    // External fixture edits do not invalidate the production one-second settlement throttle.
    await pause(1100);const before=prior.farm!.woodTrees!.length;s=await a.farm('state');const after=s.farm!.woodTrees!.length;assert(after>before&&after<=before+2,`natural spread ${before}->${after}, next=${s.personal.specialWoodland!.naturalSeeding.nextAt}`);assert(s.personal.specialWoodland!.naturalSeeding.nextAt!>Date.now());assert.equal((await a.farm('state')).farm!.woodTrees!.length,after);
    s=await a.farm('wood-natural-seeding',{enabled:false});assert.equal(s.personal.specialWoodland!.naturalSeeding.nextAt,null);assert.equal(s.farm!.woodTrees!.length,after);
  });
  await check('leaving cancels pending move and revoked relationships evict visitors before any woodland transaction',async()=>{
    const source=(await a.farm('state')).farm!.trees!.find(t=>t.id===fruitId)!,before=bag(a.acct);await a.farm('tree-move-begin',{kind:'fruit',id:fruitId,expectedRevision:source.revision});const left=await a.farm('leave');assert.equal(left.personal.treeMove,null);
    assert(!store.db.prepare('select 1 from farm_tree_move_intents where owner=?').get(a.acct));assert.equal((store.db.prepare('select c from farm_trees where owner=? and id=?').get(a.acct,fruitId) as {c:number}).c,73);
    store.db.prepare('delete from relations where a=? and b=?').run(Math.min(a.acct,b.acct),Math.max(a.acct,b.acct));const guest=await b.farm('wood-prune',{id:ids.mystic,tool:'axe'});assert.equal(guest.farm,null);assert.deepEqual(bag(a.acct),before);
    await a.tp(403,122);const replayBefore=bag(a.acct),fern=FARM_SPECIAL_WOOD_SEEDS.find(d=>d.kind==='fern')!;await a.farm('wood-special-buy',{kind:'fern',quantity:2,expectedInputs:Object.fromEntries(Object.entries(fern.input).map(([item,count])=>[item,count*2])),rid:exchangeReplay});assert.deepEqual(bag(a.acct),replayBefore);
  });

  mkdirSync(out,{recursive:true});writeFileSync(join(out,'special-woodland-ws-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,port,limits:['Real production server, actual WebSockets and movement; all accounts and database disposable. Raw materials, levels, greenhouse ownership and elapsed growth/production times are explicit fixtures.','No natural waiting, physical phone, UI/art, production concurrency or retention claim.','Nearby scythe/axe/shake events and actual inventory permissions are covered; animation rendering is validated by the client workstream.']},null,2),'utf8');console.log(cases.length+' special woodland WS groups passed');
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'special-woodland-ws-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.stack:String(error)},null,2),'utf8');throw error;}
finally{for(const client of clients)await client.close();const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',yes);});server.kill();await stopped;store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-special-wood-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
