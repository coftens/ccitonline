/** Harvest-basket conservation, authorization, rollback and real SQLite contention in disposable state. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_SHARE_RULES,FARM_SHARE_STATIONS,FARM_FRUIT_TREES,FARM_ITEMS,farmShareItemAllowed,farmShareSlotPoint,
  type CampusMeta,type FarmShareMsg,type FarmShareStationId,type FarmShareAudience,type RelKind} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {FarmSharing} from '../src/farmSharing';
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
if(process.argv[2]==='--take-worker'){
 const[file,photos,acct,id,at,start,rid]=process.argv.slice(3),s=new Store(file);s.db.exec('pragma busy_timeout=5000');const g=new Game(s.db,meta,photos),sharing=new FarmSharing(s.db,g,()=>Number(at));
 await new Promise<void>(yes=>setTimeout(yes,Math.max(0,Number(start)-Date.now())));
 const result=sharing.handle(Number(acct),{t:'farmShare',op:'take',id,rid},{...farmShareSlotPoint('garden',0)!,b:null},1,true);process.stdout.write(JSON.stringify(result));s.db.close();process.exit(0);
}
const dir=mkdtempSync(join(tmpdir(),'cziu-farm-sharing-')),file=join(dir,'test.db'),photos=join(dir,'photos');
let store=new Store(file),game=new Game(store.db,meta,photos),now=Date.UTC(2026,10,7,12),sharing=new FarmSharing(store.db,game,()=>now),seq=0;
store.db.exec('pragma busy_timeout=5000');
const cases:string[]=[],request=(op:string,fields:Record<string,unknown>={}):FarmShareMsg=>({t:'farmShare',op,rid:`share_${++seq}`,...fields} as FarmShareMsg);
const point=(station:FarmShareStationId='garden',slot=0):Pos=>({...farmShareSlotPoint(station,slot)!,b:null});
const call=(acct:number|null,op:string,fields:Record<string,unknown>={},pos=point(),line=1,allowed=true)=>sharing.handle(acct,request(op,fields),pos,line,allowed);
const account=()=>{const n=++seq,r=store.register(`share_${n}`,randomUUID(),`分享${n}`,'');if(typeof r==='string')throw Error(r);return r.account.id;};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const balances=(acct:number)=>store.db.prepare('select coins,rep,credit,hunger,quest_total from accounts where id=?').get(acct);
const place=(acct:number,quantity=3,item='fruit_apple_gold',line=1,station:FarmShareStationId='garden',slot=0,audience:FarmShareAudience='everyone')=>{
 game.give(acct,item,quantity);const result=call(acct,'place',{station,slot,item,quantity,audience},point(station,slot),line);assert(result.accepted,result.reason);assert.deepEqual({...result.effect,id:'event'},{id:'event',kind:'place',station,slot,item,count:quantity,actor:acct,x:point(station,slot).x,y:point(station,slot).y});return sharing.state(acct,line).mine!;
};
const reset=()=>{now+=FARM_SHARE_RULES.lifetimeMs+1;sharing.expire();assert.equal((store.db.prepare("select count(*) n from farm_share_baskets where status='active'").get() as {n:number}).n,0);};
const conserved=(id:string)=>{const row=store.db.prepare('select total,remaining,returned from farm_share_baskets where id=?').get(id) as {total:number;remaining:number;returned:number};const claims=(store.db.prepare('select count(*) n from farm_share_claims where basket=?').get(id) as {n:number}).n;assert.equal(row.total,row.remaining+row.returned+claims);};
const quiet=<T>(run:()=>T):T=>{const warn=console.warn;console.warn=()=>{};try{return run();}finally{console.warn=warn;}};
const check=async(name:string,run:()=>unknown|Promise<unknown>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
const worker=(acct:number,id:string,start:number,rid=`parallel_${randomUUID()}`)=>new Promise<{accepted:boolean}>( (yes,no)=>{
 const child=spawn(process.execPath,['--import','tsx',resolve('apps/server/scripts/check-farm-sharing.ts'),'--take-worker',file,photos,String(acct),id,String(now),String(start),rid],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe']});let out='',err='';child.stdout.on('data',d=>out+=String(d));child.stderr.on('data',d=>err+=String(d));child.on('error',no);child.on('exit',code=>{if(code!==0)return no(Error(`sharing worker failed ${code}: ${err}`));try{yes(JSON.parse(out));}catch(e){no(e);}});
});
try{
 await check('the shared allowlist contains orchard qualities and farm meals but excludes shop food and raw materials',()=>{
  assert.equal(FARM_SHARE_STATIONS.length,2);assert.equal(FARM_SHARE_RULES.slots,4);for(const d of Object.values(FARM_FRUIT_TREES))for(const suffix of ['','_silver','_gold','_iridium'])assert(farmShareItemAllowed(d.fruit+suffix));
  for(const id of ['farm_salad','farm_baked_potato','farm_bread','farm_jam_apple','farm_pickle_cabbage','farm_juice_peach'])assert(farmShareItemAllowed(id));
  for(const id of ['chips','noodles','water','seed_cabbage','crop_cabbage','crop_strawberry','crop_bluejazz','farm_flour','farm_sapling_apple','farm_wood','__proto__','constructor','fruit_apple_faked',null,{},[]])assert.equal(farmShareItemAllowed(id),false);
  assert.deepEqual(FARM_ITEMS.filter(i=>(i.food??0)>0).map(i=>i.id).filter(id=>!farmShareItemAllowed(id)),[]);
 });
 await check('publishing escrows exact same-quality inventory and emits one confirmed effect with no rewards',()=>{
  reset();const a=account(),before=balances(a);game.give(a,'fruit_apple',7);game.give(a,'fruit_apple_gold',5);const m=request('place',{station:'garden',slot:0,item:'fruit_apple_gold',quantity:3,audience:'everyone'}),r=sharing.handle(a,m,point(),1,true);assert(r.accepted);assert.deepEqual(r.changedLines,[1]);assert.deepEqual(r.changedOwners,[a]);assert.equal(r.effect?.kind,'place');assert.equal(r.effect?.count,3);assert.equal(game.count(a,'fruit_apple_gold'),2);assert.equal(game.count(a,'fruit_apple'),7);assert.deepEqual(balances(a),before);assert(!sharing.handle(a,m,point(),1,true).accepted);assert.equal(game.count(a,'fruit_apple_gold'),2);conserved(sharing.state(a,1).mine!.id);
 });
 await check('publishing requires valid bounded quantity, exact item stock and a valid audience',()=>{
  reset();const a=account();game.give(a,'fruit_apple',20);game.give(a,'fruit_apple_gold',1);const before=bag(a);for(const quantity of [0,-1,1.2,13,NaN,Infinity,'2'])assert(!call(a,'place',{station:'garden',slot:0,item:'fruit_apple',quantity,audience:'everyone'}).accepted);
  for(const item of ['chips','seed_cabbage','crop_cabbage','__proto__','farm_sapling_apple'])assert(!call(a,'place',{station:'garden',slot:0,item,quantity:1,audience:'everyone'}).accepted);
  assert(!call(a,'place',{station:'garden',slot:0,item:'fruit_apple_gold',quantity:2,audience:'everyone'}).accepted);assert(!call(a,'place',{station:'garden',slot:0,item:'fruit_apple',quantity:1,audience:'friends'}).accepted);assert.deepEqual(bag(a),before);assert.equal(sharing.state(a,1).mine,null);
 });
 await check('one owner can publish only one active basket across both stations and all lines',()=>{
  reset();const a=account(),basket=place(a);game.give(a,'farm_bread',4);for(const[line,station,slot]of [[1,'garden',1],[1,'canteen1',0],[2,'garden',0]] as const)assert(!call(a,'place',{station,slot,item:'farm_bread',quantity:2,audience:'everyone'},point(station,slot),line).accepted);assert.equal(game.count(a,'farm_bread'),4);assert.equal(sharing.state(a,2).mine!.id,basket.id);assert.equal(sharing.state(a,2).mine!.line,1);assert.equal(sharing.state(a,2).baskets.length,0);
 });
 await check('four slots on each station are independent across stations and public lines',()=>{
  reset();for(const station of ['garden','canteen1'] as const)for(let slot=0;slot<4;slot++)place(account(),1,'farm_bread',1,station,slot);assert.equal(sharing.state(null,1).baskets.length,8);const a=account();game.give(a,'farm_bread',2);assert(!call(a,'place',{station:'garden',slot:0,item:'farm_bread',quantity:1,audience:'everyone'}).accepted);assert(call(a,'place',{station:'garden',slot:0,item:'farm_bread',quantity:1,audience:'everyone'},point(),2).accepted);assert.equal(sharing.state(a,2).baskets.length,1);
 });
 await check('slot coordinates define inclusive four-metre reach and invalid public contexts never spend inventory',()=>{
  reset();const a=account();game.give(a,'farm_bread',20);const fields={station:'garden',slot:0,item:'farm_bread',quantity:1,audience:'everyone'},p=point();const bad:[Pos,number,boolean][]=[[{...p,x:p.x+4.01},1,true],[{...p,b:'dorm_1'},1,true],[{...p,x:NaN},1,true],[p,1,false],[p,0,true],[p,-1,true],[p,1.5,true],[p,FARM_SHARE_RULES.publicLineLimit,true],[p,1_000_001,true]];
  for(const[pos,line,allowed]of bad)assert(!call(a,'place',fields,pos,line,allowed).accepted);for(const slot of [-1,4,1.5])assert(!call(a,'place',{...fields,slot}).accepted);assert(!call(a,'place',{...fields,station:'missing'}).accepted);assert.equal(game.count(a,'farm_bread'),20);assert(call(a,'place',fields,{...p,x:p.x+4},1,true).accepted);assert.equal(game.count(a,'farm_bread'),19);
 });
 await check('anonymous and banned accounts cannot mutate sharing while public state remains viewable',()=>{
  reset();const a=account(),b=account(),basket=place(a);game.give(b,'farm_bread',1);assert(!call(null,'take',{id:basket.id}).accepted);assert(!call(-1,'take',{id:basket.id}).accepted);store.db.prepare('update accounts set banned_until=? where id=?').run(now+10000,b);assert(!call(b,'take',{id:basket.id}).accepted);assert(!call(b,'place',{station:'garden',slot:1,item:'farm_bread',quantity:1,audience:'everyone'},point('garden',1)).accepted);const state=sharing.state(null,1);assert.equal(state.baskets.length,1);assert.equal(state.baskets[0].canTake,false);assert.equal(state.mine,null);assert.equal(sharing.state(b,1).baskets[0].canTake,false);
 });
 await check('each other account gets one exact-quality portion and repeated receipt or new request cannot claim twice',()=>{
  reset();const a=account(),b=account(),basket=place(a,3,'fruit_cherry_iridium'),before=balances(b),m=request('take',{id:basket.id}),result=sharing.handle(b,m,point(),1,true);assert(result.accepted);assert.equal(result.effect!.item,'fruit_cherry_iridium');assert.equal(result.effect!.count,1);assert.deepEqual(result.changedOwners,[b,a]);assert.equal(game.count(b,'fruit_cherry_iridium'),1);assert(!sharing.handle(b,m,point(),1,true).accepted);assert(!call(b,'take',{id:basket.id}).accepted);assert.equal(game.count(b,'fruit_cherry_iridium'),1);assert.equal(sharing.state(b,1).baskets[0].claimed,true);assert.equal(sharing.state(b,1).baskets[0].canTake,false);assert.equal(sharing.state(a,1).mine!.remaining,2);assert.deepEqual(balances(b),before);conserved(basket.id);
 });
 await check('owners cannot take their own share and strangers cannot reclaim or cross lines to take it',()=>{
  reset();const a=account(),b=account(),basket=place(a),before=bag(a);assert(!call(a,'take',{id:basket.id}).accepted);assert(!call(b,'reclaim',{id:basket.id}).accepted);assert(!call(b,'take',{id:basket.id},point(),2).accepted);assert(!call(b,'take',{id:basket.id},point('canteen1')).accepted);assert(!call(a,'reclaim',{id:basket.id},point(),2).accepted);assert.deepEqual(bag(a),before);assert.equal(game.count(b,basket.item),0);conserved(basket.id);
 });
 await check('relation-only baskets check all existing relation kinds and revoked relationships immediately lose access',()=>{
  reset();const a=account(),b=account(),basket=place(a,12,'farm_bread',1,'garden',0,'relations');assert(!sharing.state(b,1).baskets[0].canTake);assert(!call(b,'take',{id:basket.id}).accepted);game.relate(a,b,'friend');assert(sharing.state(b,1).baskets[0].canTake);game.unrelate(a,b);assert(!sharing.state(b,1).baskets[0].canTake);assert(!call(b,'take',{id:basket.id}).accepted);
  for(const kind of ['friend','lover','buddy','roommate'] as RelKind[]){const other=account();assert.equal(game.relate(a,other,kind),null);assert(sharing.state(other,1).baskets[0].canTake);assert(call(other,'take',{id:basket.id}).accepted);assert.equal(game.count(other,'farm_bread'),1);}assert.equal(sharing.state(a,1).mine!.remaining,8);conserved(basket.id);
 });
 await check('personalized views retain claimed flags, current names and a remote-line pointer to the owners basket',()=>{
  reset();const a=account(),b=account(),basket=place(a);store.db.prepare('update accounts set name=? where id=?').run(`新分享名${a}`,a);assert.equal(sharing.state(b,1).baskets[0].ownerName,`新分享名${a}`);assert(sharing.state(b,1).baskets[0].canTake);assert(!sharing.state(a,1).baskets[0].canTake);assert(sharing.state(a,1).baskets[0].mine);assert(call(b,'take',{id:basket.id}).accepted);assert(sharing.state(b,1).baskets[0].claimed);assert.equal(sharing.state(a,2).mine!.id,basket.id);assert.equal(sharing.state(null,FARM_SHARE_RULES.publicLineLimit).baskets.length,0);
 });
 await check('owner reclaim returns only unclaimed portions with original quality and never grants rewards',()=>{
  reset();const a=account(),b=account(),basket=place(a,5,'fruit_peach_silver');assert(call(b,'take',{id:basket.id}).accepted);const before=balances(a),m=request('reclaim',{id:basket.id}),r=sharing.handle(a,m,point(),1,true);assert(r.accepted);assert.equal(r.effect!.kind,'reclaim');assert.equal(r.effect!.count,4);assert.equal(game.count(a,'fruit_peach_silver'),4);assert.equal(game.count(b,'fruit_peach_silver'),1);assert.equal(sharing.state(a,1).mine,null);assert(!sharing.handle(a,m,point(),1,true).accepted);assert(!call(a,'reclaim',{id:basket.id}).accepted);assert.equal(game.count(a,'fruit_peach_silver'),4);assert.deepEqual(balances(a),before);conserved(basket.id);
 });
 await check('depletion frees the slot and old basket IDs or receipts cannot target a replacement',()=>{
  reset();const a=account(),b=account(),first=place(a,1);const claim=request('take',{id:first.id});assert(sharing.handle(b,claim,point(),1,true).accepted);assert.equal(sharing.state(a,1).mine,null);assert.equal(sharing.state(a,1).baskets.length,0);const second=place(a,2);assert.notEqual(first.id,second.id);assert(!call(b,'take',{id:first.id}).accepted);assert(!sharing.handle(b,claim,point(),1,true).accepted);assert(call(b,'take',{id:second.id}).accepted);assert.equal(game.count(b,'fruit_apple_gold'),2);assert.equal((store.db.prepare('select count(*) n from farm_share_claims where acct=?').get(b) as {n:number}).n,2);conserved(first.id);conserved(second.id);
 });
 await check('a request ID cannot be reused across operations or to publish a new basket after reclaim',()=>{
  reset();const a=account();game.give(a,'farm_bread',4);const m=request('place',{station:'garden',slot:0,item:'farm_bread',quantity:2,audience:'everyone'});assert(sharing.handle(a,m,point(),1,true).accepted);const id=sharing.state(a,1).mine!.id;assert('rid'in m);assert(!sharing.handle(a,{t:'farmShare',op:'reclaim',id,rid:m.rid},point(),1,true).accepted);assert(call(a,'reclaim',{id}).accepted);assert(!sharing.handle(a,m,point(),1,true).accepted);assert.equal(game.count(a,'farm_bread'),4);assert.equal(sharing.state(a,1).mine,null);
 });
 await check('two-hour expiry refunds exact remainder once even for an offline or newly banned owner',()=>{
  reset();const a=account(),b=account(),basket=place(a,4,'fruit_pomegranate_gold');assert(call(b,'take',{id:basket.id}).accepted);now=basket.expiresAt-1;assert.equal(sharing.expire().changedOwners.length,0);assert.equal(game.count(a,basket.item),0);store.db.prepare('update accounts set banned_until=? where id=?').run(now+10000,a);now++;assert.equal(sharing.state(b,1).baskets.length,0);const result=sharing.expire();assert.deepEqual(result,{changedLines:[1],changedOwners:[a]});assert.equal(game.count(a,basket.item),3);assert.equal(game.count(b,basket.item),1);assert.deepEqual(sharing.expire(),{changedLines:[],changedOwners:[]});assert.equal(game.count(a,basket.item),3);conserved(basket.id);
 });
 await check('invalid requests still report completed expiry refunds and line notifications',()=>{
  reset();const a=account(),b=account();const one=place(a,2,'farm_bread',1),two=place(b,3,'fruit_orange',2);now=Math.max(one.expiresAt,two.expiresAt);const r=sharing.handle(null,{t:'farmShare',op:'take',id:one.id,rid:'bad request'},point(),1,false);assert(!r.accepted);assert.deepEqual([...r.changedLines].sort(),[1,2]);assert.deepEqual([...r.changedOwners].sort((a,b)=>a-b),[a,b]);assert.equal(game.count(a,'farm_bread'),2);assert.equal(game.count(b,'fruit_orange'),3);
 });
 await check('expiry frees occupied slots before new placement and replaying expired takes cannot consume the new basket',()=>{
  reset();const a=account(),b=account(),old=place(a,2);const take=request('take',{id:old.id});assert(sharing.handle(b,take,point(),1,true).accepted);now=old.expiresAt;game.give(a,'farm_bread',1);const result=call(a,'place',{station:'garden',slot:0,item:'farm_bread',quantity:1,audience:'everyone'});assert(result.accepted);assert(result.changedOwners.includes(a));assert.equal(game.count(a,old.item),1);const current=sharing.state(a,1).mine!;assert.notEqual(current.id,old.id);assert(!sharing.handle(b,take,point(),1,true).accepted);assert.equal(sharing.state(a,1).mine!.remaining,1);conserved(old.id);
 });
 await check('invalid message shapes and identifiers never mutate inventory or expose a mutation effect',()=>{
  reset();const a=account(),basket=place(a),b=account(),before=bag(b);for(const m of [null,{t:'wrong',op:'take'},{t:'farmShare',op:'destroy',rid:'ok'},{t:'farmShare',op:'take',rid:'ok',id:{}},{t:'farmShare',op:'take',rid:'',id:basket.id},{t:'farmShare',op:'take',rid:'x'.repeat(97),id:basket.id}]){const result=sharing.handle(b,m as FarmShareMsg,point(),1,true);assert(!result.accepted);assert.equal(result.effect,undefined);}assert.deepEqual(bag(b),before);assert(sharing.handle(null,{t:'farmShare',op:'state'},point(),1,false).accepted);
 });
 await check('database unique constraints enforce active owner and occupied slot independently of handler checks',()=>{
  reset();const a=account(),b=account(),basket=place(a);const insert=store.db.prepare("insert into farm_share_baskets(id,owner,line,station,slot,item,total,remaining,audience,created_at,expires_at) values(?,?,?,'garden',?,'farm_bread',1,1,'everyone',?,?)");assert.throws(()=>insert.run(randomUUID(),a,2,1,now,now+1000),/UNIQUE/);assert.throws(()=>insert.run(randomUUID(),b,1,0,now,now+1000),/UNIQUE/);assert.throws(()=>store.db.prepare('update farm_share_baskets set remaining=-1 where id=?').run(basket.id),/CHECK/);assert.throws(()=>store.db.prepare('update farm_share_baskets set returned=12 where id=?').run(basket.id),/CHECK/);conserved(basket.id);
 });
 await check('publish insertion failure rolls back inventory and receipt and the identical request can be retried',()=>{
  reset();const a=account();game.give(a,'farm_bread',3);const m=request('place',{station:'garden',slot:0,item:'farm_bread',quantity:3,audience:'everyone'}),before=bag(a);store.db.exec("create trigger fail_share_insert before insert on farm_share_baskets begin select raise(abort,'test share insert failure'); end");assert(!quiet(()=>sharing.handle(a,m,point(),1,true)).accepted);assert.deepEqual(bag(a),before);assert('rid'in m);assert(!store.db.prepare('select 1 from farm_share_requests where acct=? and rid=?').get(a,m.rid));store.db.exec('drop trigger fail_share_insert');assert(sharing.handle(a,m,point(),1,true).accepted);assert.equal(game.count(a,'farm_bread'),0);
 });
 await check('claim stock-update failure rolls back recipient bag, claim receipt and request receipt together',()=>{
  reset();const a=account(),b=account(),basket=place(a),m=request('take',{id:basket.id});store.db.exec("create trigger fail_share_take before update of remaining on farm_share_baskets when NEW.remaining=OLD.remaining-1 begin select raise(abort,'test share take failure'); end");const before=bag(b);assert(!quiet(()=>sharing.handle(b,m,point(),1,true)).accepted);assert.deepEqual(bag(b),before);assert.equal(sharing.state(a,1).mine!.remaining,3);assert(!store.db.prepare('select 1 from farm_share_claims where basket=? and acct=?').get(basket.id,b));store.db.exec('drop trigger fail_share_take');assert(sharing.handle(b,m,point(),1,true).accepted);assert.equal(game.count(b,basket.item),1);conserved(basket.id);
 });
 await check('reclaim reset failure cannot return inventory twice and its receipt remains safely retryable',()=>{
  reset();const a=account(),basket=place(a),m=request('reclaim',{id:basket.id});store.db.exec("create trigger fail_share_reclaim before update of status on farm_share_baskets when NEW.status='reclaimed' begin select raise(abort,'test reclaim reset failure'); end");const before=bag(a);assert(!quiet(()=>sharing.handle(a,m,point(),1,true)).accepted);assert.deepEqual(bag(a),before);assert.equal(sharing.state(a,1).mine!.remaining,3);store.db.exec('drop trigger fail_share_reclaim');assert(sharing.handle(a,m,point(),1,true).accepted);assert.equal(game.count(a,basket.item),3);conserved(basket.id);
 });
 await check('expiry failure rolls back all refunds and keeps each outstanding basket for a later retry',()=>{
  reset();const a=account(),b=account(),first=place(a,2),second=place(b,4,'farm_bread',2);now=second.expiresAt;store.db.exec(`create trigger fail_share_expiry before update of status on farm_share_baskets when NEW.status='expired' and NEW.owner=${b} begin select raise(abort,'test expiry failure'); end`);assert.deepEqual(quiet(()=>sharing.expire()),{changedLines:[],changedOwners:[]});assert.equal(game.count(a,first.item),0);assert.equal(game.count(b,second.item),0);assert.equal((store.db.prepare("select count(*) n from farm_share_baskets where status='active'").get() as {n:number}).n,2);store.db.exec('drop trigger fail_share_expiry');assert.equal(sharing.expire().changedOwners.length,2);assert.equal(game.count(a,first.item),2);assert.equal(game.count(b,second.item),4);conserved(first.id);conserved(second.id);
 });
 await check('database reopen retains remaining portions, audiences and every receipt before exact offline refund',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');const basket=place(a,4,'fruit_apple_iridium',1,'garden',0,'relations'),take=request('take',{id:basket.id});assert(sharing.handle(b,take,point(),1,true).accepted);const before=sharing.state(b,1);store.db.close();store=new Store(file);store.db.exec('pragma busy_timeout=5000');game=new Game(store.db,meta,photos);sharing=new FarmSharing(store.db,game,()=>now);assert.deepEqual(sharing.state(b,1),before);assert(!sharing.handle(b,take,point(),1,true).accepted);now=basket.expiresAt;assert.equal(sharing.expire().changedOwners[0],a);assert.equal(game.count(a,basket.item),3);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);sharing=new FarmSharing(store.db,game,()=>now);assert.deepEqual(sharing.expire(),{changedLines:[],changedOwners:[]});assert.equal(game.count(a,basket.item),3);conserved(basket.id);
 });
 await check('two independent server connections racing for the last portion cannot duplicate it',async()=>{
  reset();const a=account(),b=account(),c=account(),basket=place(a,1),start=Date.now()+1800,results=await Promise.all([worker(b,basket.id,start),worker(c,basket.id,start)]);assert.equal(results.filter(r=>r.accepted).length,1);assert.equal(game.count(b,basket.item)+game.count(c,basket.item),1);assert.equal(sharing.state(a,1).mine,null);conserved(basket.id);
 });
 await check('two independent connections on one account can claim only once even using different request IDs',async()=>{
  reset();const a=account(),b=account(),basket=place(a,3),start=Date.now()+1800,results=await Promise.all([worker(b,basket.id,start),worker(b,basket.id,start)]);assert.equal(results.filter(r=>r.accepted).length,1);assert.equal(game.count(b,basket.item),1);assert.equal(sharing.state(a,1).mine!.remaining,2);conserved(basket.id);
 });
 const out=resolve('output/farming-sharing-20261107');mkdirSync(out,{recursive:true});writeFileSync(join(out,'sharing-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['All accounts and inventories are disposable fixtures; no live preview or production data were touched.','Two child Node processes with separate SQLite connections exercise real transaction contention; this is not a distributed database test.','Two-hour expiry and restart waits are accelerated by a controlled server clock.','WebSocket integration, browser layout and animation are not covered by this backend suite.']},null,2),'utf8');console.log(`${cases.length} harvest-sharing DB groups passed`);
}finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-farm-sharing-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
