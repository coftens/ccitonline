/** Living planter transfers against real SQLite; clock, ownership and raw supplies are disposable fixtures. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_GREENHOUSE_B,FARM_XP_LEVELS,FARM_PLANT_BY_ID,FARM_FERTILIZERS,FARM_FRUIT_TREES,FARM_TRACTOR,
 farmCellCenter,farmCellSpace,type CampusMeta,type FarmMsg,type FarmPlanterMoveIntent} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import type {PotRow} from '../src/farmingPots';
import type {TeaRow} from '../src/farmingTea';
const dir=mkdtempSync(join(tmpdir(),'cziu-planter-move-')),file=join(dir,'test.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),now=FARM_EPOCH+3600000,farm=new Farming(store.db,game,()=>now),sequence=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null};
const req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`pm_${++sequence}`,...fields} as FarmMsg);
const pt=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:farmCellSpace(c,r)==='greenhouse'?FARM_GREENHOUSE_B:null});
const near=(c:number,r:number):Pos=>({...pt(c,r),y:pt(c,r).y+1.2});
const call=(acct:number,op:string,fields:Record<string,unknown>={},pos=gate,owner:number|null=acct,controller=`test:${acct}`)=>farm.handle(acct,req(op,fields),pos,owner,pos.b===FARM_GREENHOUSE_B?'greenhouse':'field',{occupants:[pos],controller});
const row=(acct:number,id:string)=>store.db.prepare('select * from farm_pots where owner=? and id=?').get(acct,id) as unknown as PotRow;
const teaRow=(acct:number,id:string)=>store.db.prepare('select * from farm_tea_bushes where owner=? and id=?').get(acct,id) as unknown as TeaRow;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag);
const account=()=>{const n=++sequence,r=store.register(`pm_${n}`,randomUUID(),`搬盆${n}`,'');if(typeof r==='string')throw Error(r);const a=r.account.id;assert(call(a,'claim',{},gate,null).changed);store.db.prepare('delete from farm_debris where owner=?').run(a);store.db.prepare('delete from farm_plots where owner=?').run(a);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,xp=? where acct=?').run(FARM_XP_LEVELS[10],a);return a;};
const pot=(acct:number,c=20,r=20)=>{game.give(acct,'farm_garden_pot');assert(call(acct,'pot-place',{c,r},near(c,r)).changed);return farm.view(acct,acct,farmCellSpace(c,r)??'field').pots!.find(p=>p.c===c&&p.r===r)!;};
const plant=(acct:number,id:string,crop='strawberry')=>{const p=row(acct,id);game.give(acct,FARM_PLANT_BY_ID[crop].seed);const result=call(acct,'pot-seed',{id,crop},near(p.c,p.r));assert(result.changed,result.toast);};
const water=(acct:number,id:string,actor=acct)=>{const p=row(acct,id);now+=300;return call(actor,'pot-act',{id,plantId:p.plant_id,c:p.c,r:p.r,tool:'water',dir:0},near(p.c,p.r),acct);};
const fertilize=(acct:number,id:string,kind:keyof typeof FARM_FERTILIZERS)=>{const p=row(acct,id);game.give(acct,FARM_FERTILIZERS[kind].item);const result=call(acct,'pot-fertilize',{id,kind,plantId:p.plant_id},near(p.c,p.r));assert(result.changed,result.toast);};
const begin=(acct:number,id:string,kind:'pot'|'tea'='pot',controller=`test:${acct}`)=>{const p=kind==='pot'?row(acct,id):teaRow(acct,id);const result=call(acct,'planter-move-begin',{kind,id,expectedRevision:p.revision},near(p.c!,p.r!),acct,controller);assert(result.changed,result.toast);const intent=farm.personal(acct,true,controller).planterMove!;assert(intent);return intent;};
const commit=(acct:number,intent:FarmPlanterMoveIntent,c=100,r=3,controller=`test:${acct}`)=>call(acct,'planter-move-commit',{intentId:intent.id,c,r},near(c,r),acct,controller);
const reset=(day=0)=>{now=FARM_EPOCH+day*FARM_DAY_MS+3600000;};
const stable=(p:PotRow)=>{const {c:_c,r:_r,farm_space:_space,revision:_revision,...rest}=p;return rest;};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log('PASS '+name);};
try{
 check('wet fertilized half-grown crop preserves every live column and identity on both-space roundtrip',()=>{
  reset();const a=account(),p=pot(a);fertilize(a,p.id,'speed');plant(a,p.id);assert(water(a,p.id).changed);now+=60000;
  const intent=begin(a,p.id),before=row(a,p.id),inventory=bag(a);assert.deepEqual(row(a,p.id),before);assert.equal(intent.plantId,before.plant_id);assert.equal(intent.cycle,before.cycle);
  farm.switchTreeMoveSpace(a,a,`test:${a}`);assert.equal(farm.personal(a,true,`test:${a}`).planterMove!.id,intent.id);
  assert(commit(a,intent).changed);assert.deepEqual(stable(row(a,p.id)),stable(before));assert.equal(row(a,p.id).revision,before.revision+1);assert.deepEqual(bag(a),inventory);
  const back=begin(a,p.id);farm.switchTreeMoveSpace(a,a,`test:${a}`);assert(commit(a,back,21,20).changed);assert.deepEqual(stable(row(a,p.id)),stable(before));assert.deepEqual(bag(a),inventory);
  assert.equal(store.db.prepare('select count(*) n from farm_pots where id=?').get(p.id)!.n,1);assert(!store.db.prepare('select 1 from farm_plots where owner=?').get(a));
 });
 check('automatic growth progresses in source climate without killing the intent or restoring an old snapshot',()=>{
  reset();const a=account(),p=pot(a);plant(a,p.id);assert(water(a,p.id).changed);const intent=begin(a,p.id),old=row(a,p.id);
  now+=90000;const live=farm.view(a,a).pots!.find(p=>p.id===intent.sourceId)!;assert.equal(live.revision,old.revision);assert(live.crop!.growthMs!>old.growth_ms);
  assert(farm.personal(a,true,`test:${a}`).planterMove);assert(commit(a,intent).changed);assert.equal(row(a,p.id).growth_ms,live.crop!.growthMs);
 });
 check('ripe quality seed and visitor receipt survive transfer; regrowth retains its same plant and new cycle',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');const p=pot(a);fertilize(a,p.id,'quality');plant(a,p.id);assert(water(a,p.id).changed);now=row(a,p.id).ready_at+1;
  const ripe=row(a,p.id);assert(call(b,'pot-act',{id:p.id,plantId:ripe.plant_id,c:20,r:20,tool:'harvest',dir:0},near(20,20),a).changed);
  const before=row(a,p.id),intent=begin(a,p.id);assert(commit(a,intent).changed);assert.equal(row(a,p.id).stolen,1);assert.equal(row(a,p.id).cycle,before.cycle);
  now+=300;assert(!call(b,'pot-act',{id:p.id,plantId:before.plant_id,c:100,r:3,tool:'harvest',dir:0},near(100,3),a).changed);
  assert(call(a,'pot-act',{id:p.id,plantId:before.plant_id,c:100,r:3,tool:'harvest',dir:0},near(100,3)).changed);const growing=row(a,p.id);assert.equal(growing.plant_id,before.plant_id);assert.notEqual(growing.cycle,before.cycle);assert.equal(growing.harvest_count,1);
  const back=begin(a,p.id);assert(commit(a,back,20,20).changed);assert.deepEqual(stable(row(a,p.id)),stable(growing));
 });
 check('deluxe retaining water and source fertilizer persist without producing a free water refresh',()=>{
  reset();const a=account(),p=pot(a,100,3);plant(a,p.id,'tomato');fertilize(a,p.id,'retaining_deluxe');assert(water(a,p.id).changed);const original=row(a,p.id),intent=begin(a,p.id);
  // Summer is the valid outdoor habitat for tomato; advancing both source and target is explicit clock setup.
  now=FARM_EPOCH+7*FARM_DAY_MS+3600000;const renewed=begin(a,p.id);assert(commit(a,renewed).changed); // same place cancels, leaving real soil intact.
  const move=begin(a,p.id);assert(commit(a,move,20,20).changed);const result=row(a,p.id);assert.equal(result.retained_water,1);assert.equal(result.fertilizer,original.fertilizer);assert.equal(result.moist_until,original.moist_until);assert.equal(farm.personal(a).waterLeft,39);assert.notEqual(intent.id,move.id);
 });
 check('mature potted tea preserves both identities stored leaves daily cursor and soil on roundtrip',()=>{
  reset(5);const a=account(),p=pot(a);fertilize(a,p.id,'speed');game.give(a,'farm_tea_sapling');assert(call(a,'tea-plant',{potId:p.id},near(20,20)).changed);
  const t=farm.view(a,a).pots!.find(x=>x.id===p.id)!.tea!;now=t.matureAt;farm.view(a,a);const original=teaRow(a,t.id),before=row(a,p.id),inventory=bag(a);assert.equal(original.leaf_count,1);
  const intent=begin(a,p.id);assert.equal(intent.teaId,t.id);assert(commit(a,intent).changed);assert.deepEqual(teaRow(a,t.id),original);assert.deepEqual(stable(row(a,p.id)),stable(before));
  assert(commit(a,begin(a,p.id),21,20).changed);assert.deepEqual(teaRow(a,t.id),original);assert.deepEqual(bag(a),inventory);
 });
 check('winter outdoor tea never gains retroactive same-day leaves by moving indoors; stored leaves survive',()=>{
  reset(26);const a=account();game.give(a,'farm_tea_sapling');assert(call(a,'tea-plant',{c:20,r:20},near(20,20)).changed);const t=farm.view(a,a).tea![0];
  store.db.prepare('update farm_tea_bushes set mature_at=?,planted_at=?,last_at=?,last_yield_day=25,leaf_count=2 where id=?').run(now-3600000,now-7*3600000,now-1,t.id);
  const intent=begin(a,t.id,'tea'),before=teaRow(a,t.id);assert.equal(before.last_yield_day,26);assert.equal(before.leaf_count,2);
  assert(commit(a,intent).changed);assert.equal(teaRow(a,t.id).leaf_count,2);assert.equal(teaRow(a,t.id).last_yield_day,26);
  assert(commit(a,begin(a,t.id,'tea'),21,20).changed);assert.equal(teaRow(a,t.id).leaf_count,2);assert.equal(teaRow(a,t.id).mature_at,before.mature_at);
 });
 check('manual help watering invalidates the pending intent without losing the newly watered source',()=>{
  reset();const a=account(),b=account();game.relate(a,b,'friend');const p=pot(a);plant(a,p.id);const intent=begin(a,p.id),old=row(a,p.id).revision;assert(water(a,p.id,b).changed);
  assert.equal(row(a,p.id).revision,old+1);assert.equal(farm.personal(a,true,`test:${a}`).planterMove,null);assert(!commit(a,intent).changed);assert.equal(row(a,p.id).c,20);assert(row(a,p.id).moist_until>now);
 });
 check('tea harvest and new host planting invalidate both tea and parent-pot operation identities',()=>{
  reset(5);const a=account(),p=pot(a),empty=begin(a,p.id);game.give(a,'farm_tea_sapling');assert(call(a,'tea-plant',{potId:p.id},near(20,20)).changed);assert(!commit(a,empty).changed);
  const t=farm.view(a,a).pots![0].tea!;now=t.matureAt;const intent=begin(a,p.id),revision=row(a,p.id).revision;assert(call(a,'tea-harvest',{id:t.id},near(20,20)).changed);
  assert.equal(row(a,p.id).revision,revision+1);assert(!commit(a,intent).changed);assert.equal(game.count(a,'farm_tea_leaf'),1);assert.equal(row(a,p.id).c,20);
 });
 check('manual fertilizer harvesting and replanting each invalidate a previously accepted source',()=>{
  reset();const a=account(),p=pot(a),empty=begin(a,p.id);fertilize(a,p.id,'speed');assert(!commit(a,empty).changed);
  plant(a,p.id,'cabbage');assert(water(a,p.id).changed);now=row(a,p.id).ready_at+1;const ripe=begin(a,p.id),before=row(a,p.id);assert(call(a,'pot-act',{id:p.id,plantId:before.plant_id,c:20,r:20,tool:'harvest',dir:0},near(20,20)).changed);assert(!commit(a,ripe).changed);
  const bare=begin(a,p.id);plant(a,p.id,'cabbage');assert(!commit(a,bare).changed);assert.notEqual(row(a,p.id).plant_id,before.plant_id);
 });
 check('wrong controller owner range request replay and cancellation never duplicate or spend a live entity',()=>{
  reset();const a=account(),b=account(),p=pot(a),intent=begin(a,p.id),inventory=bag(a),source=row(a,p.id);
  assert.equal(farm.personal(a,true,'other').planterMove,null);assert(!commit(a,intent,100,3,'other').changed);assert(!call(b,'planter-move-commit',{intentId:intent.id,c:100,r:3},near(100,3),a).changed);
  assert(!call(a,'planter-move-commit',{intentId:intent.id,c:100,r:3},{x:350,y:134,b:FARM_GREENHOUSE_B}).changed);assert(farm.personal(a,true,`test:${a}`).planterMove);
  const cancel=req('planter-move-cancel',{intentId:intent.id});assert(farm.handle(a,cancel,near(20,20),a,'field',{occupants:[],controller:`test:${a}`}).changed);assert(!farm.handle(a,cancel,near(20,20),a,'field',{occupants:[],controller:`test:${a}`}).changed);
  assert(!commit(a,intent).changed);assert.deepEqual(row(a,p.id),source);assert.deepEqual(bag(a),inventory);
  const next=begin(a,p.id),message=req('planter-move-commit',{intentId:next.id,c:100,r:3}),pos=near(100,3);assert(farm.handle(a,message,pos,a,'greenhouse',{occupants:[pos],controller:`test:${a}`}).changed);assert(!farm.handle(a,message,pos,a,'greenhouse',{occupants:[pos],controller:`test:${a}`}).changed);assert.deepEqual(bag(a),inventory);
 });
 check('expiry explicit lifecycle clear and old unsigned move routes preserve original location',()=>{
  reset();const a=account(),p=pot(a),intent=begin(a,p.id);now=intent.expiresAt;assert(!commit(a,intent).changed);assert.equal(farm.personal(a,true,`test:${a}`).planterMove,null);
  const next=begin(a,p.id);farm.cancelPlanterMove(a,`test:${a}`);assert(!commit(a,next).changed);
  assert(!call(a,'pot-move',{id:p.id,c:21,r:20},near(20,20)).changed);assert(!call(a,'pot-move',{id:p.id,c:21,r:20,expectedRevision:-1},near(20,20)).changed);
  const stale=begin(a,p.id),rev=row(a,p.id).revision;assert(call(a,'pot-move',{id:p.id,c:21,r:20,expectedRevision:rev},near(20,20)).changed);assert(!commit(a,stale).changed);
  assert(!call(a,'pot-move',{id:p.id,c:100,r:3,expectedRevision:row(a,p.id).revision},near(100,3)).changed);
 });
 check('occupied targets people gates repair footprints and unrepaired greenhouse reject without removing source',()=>{
  reset();const a=account(),p=pot(a),target=pot(a,100,3),intent=begin(a,p.id);assert(!commit(a,intent).changed);assert.equal(row(a,target.id).c,100);
  farm.occupantsFor=(owner,space)=>owner===a&&space==='greenhouse'?[pt(101,3)]:[];assert(!commit(a,intent,101,3).changed);farm.occupantsFor=()=>[];
  assert(!commit(a,intent,87,45).changed);assert.equal(row(a,p.id).c,20);
  store.db.prepare('update farm_accounts set greenhouse_owned=0 where acct=?').run(a);assert(!commit(a,intent,102,3).changed);assert.equal(row(a,p.id).c,20);
 });
 check('healthy out-of-season and indoor-only crops cannot be moved outside; withered crops never revive',()=>{
  reset(21);const a=account(),p=pot(a,100,3);plant(a,p.id,'cactus');let intent=begin(a,p.id);assert(!commit(a,intent,20,20).changed);assert.equal(row(a,p.id).c,100);
  const q=pot(a,102,3);plant(a,q.id,'tomato');intent=begin(a,q.id);assert(!commit(a,intent,21,20).changed);
  store.db.prepare('update farm_pots set withered_at=? where id=?').run(now,q.id);intent=begin(a,q.id);assert(commit(a,intent,21,20).changed);assert.equal(row(a,q.id).withered_at,now);
 });
 check('source season boundary is settled before moving and rain begins only at the arrival time',()=>{
  reset(13);const a=account(),p=pot(a);plant(a,p.id,'tomato');assert(water(a,p.id).changed);now=FARM_EPOCH+14*FARM_DAY_MS-1000;const intent=begin(a,p.id);now+=2000;assert(commit(a,intent).changed);assert(row(a,p.id).withered_at>0);
  reset(3);const b=account(),q=pot(b,100,3);plant(b,q.id,'cabbage');const dry=row(b,q.id);assert.equal(dry.growth_ms,0);const moving=begin(b,q.id);now+=60000;assert(commit(b,moving,20,20).changed);assert.equal(row(b,q.id).growth_ms,0);assert(row(b,q.id).moist_until>now);
 });
 check('full 128-pot capacity permits relocation without producing an extra pot or consuming a slot',()=>{
  reset();const a=account(),p=pot(a,51,47),insert=store.db.prepare('insert into farm_pots(owner,id,c,r,sim_at) values(?,?,?,?,?)');
  for(let i=0;i<127;i++)insert.run(a,randomUUID(),i%60+1,Math.floor(i/60)+1,now);
  assert.equal(store.db.prepare('select count(*) n from farm_pots where owner=?').get(a)!.n,128);const inventory=bag(a);assert(commit(a,begin(a,p.id)).changed);
  assert.equal(store.db.prepare('select count(*) n from farm_pots where owner=?').get(a)!.n,128);assert.deepEqual(bag(a),inventory);
 });
 check('write failure rolls back coordinate revision and intent so the identical commit can be retried',()=>{
  reset();const a=account(),p=pot(a),intent=begin(a,p.id),source=row(a,p.id),message=req('planter-move-commit',{intentId:intent.id,c:100,r:3}),pos=near(100,3);
  store.db.exec("create trigger fail_planter_move before update of c on farm_pots when NEW.c<>OLD.c begin select raise(abort,'fixture move failure'); end");const warn=console.warn;console.warn=()=>{};
  try{assert(!farm.handle(a,message,pos,a,'greenhouse',{occupants:[pos],controller:`test:${a}`}).changed);}finally{console.warn=warn;store.db.exec('drop trigger fail_planter_move');}
  assert.deepEqual(row(a,p.id),source);assert.equal(farm.personal(a,true,`test:${a}`).planterMove!.id,intent.id);
  assert(farm.handle(a,message,pos,a,'greenhouse',{occupants:[pos],controller:`test:${a}`}).changed);
 });
 check('persistent source and operation revisions survive reopen while previous process intents are discarded',()=>{
  reset();const a=account(),p=pot(a);plant(a,p.id);const intent=begin(a,p.id),before=row(a,p.id);
  store.db.prepare("update farm_planter_move_intents set epoch='previous-process' where owner=?").run(a);
  store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);
  assert.deepEqual(row(a,p.id),before);assert.equal(farm.personal(a,true,`test:${a}`).planterMove,null);assert(!commit(a,intent).changed);
 });
 check('wild seed source and dry fiber preserve deterministic crop identity without manufacturing water',()=>{
  reset(7);const a=account(),wild=pot(a,100,3);game.give(a,'seed_wild_summer');assert(call(a,'pot-seed',{id:wild.id,seedSource:'wild_summer',item:'seed_wild_summer'},near(100,3)).changed);
  const original=row(a,wild.id);assert.equal(original.seed_source,'wild_summer');assert(commit(a,begin(a,wild.id),20,20).changed);assert.equal(row(a,wild.id).crop,original.crop);assert.equal(row(a,wild.id).cycle,original.cycle);assert.equal(row(a,wild.id).seed_source,original.seed_source);
  const fiber=pot(a,102,3);plant(a,fiber.id,'fiber');const before=row(a,fiber.id);assert.equal(before.moist_until,0);assert.equal(before.retained_water,0);assert(!water(a,fiber.id).changed);
  assert(commit(a,begin(a,fiber.id),21,20).changed);assert.equal(row(a,fiber.id).moist_until,0);assert.equal(row(a,fiber.id).retained_water,0);assert.equal(row(a,fiber.id).cycle,before.cycle);assert.equal(row(a,fiber.id).plant_id,before.plant_id);
 });
 check('bare immature tea keeps its exact mature deadline and old move revision cannot overwrite a pending source',()=>{
  reset();const a=account();game.give(a,'farm_tea_sapling');assert(call(a,'tea-plant',{c:20,r:20},near(20,20)).changed);const t=farm.view(a,a).tea![0],before=teaRow(a,t.id),intent=begin(a,t.id,'tea');
  assert(!call(a,'tea-move',{id:t.id,c:21,r:20},near(20,20)).changed);assert(commit(a,intent).changed);assert.equal(teaRow(a,t.id).mature_at,before.mature_at);assert.equal(teaRow(a,t.id).planted_at,before.planted_at);assert.equal(teaRow(a,t.id).leaf_count,0);
  const next=begin(a,t.id,'tea');assert(call(a,'tea-move',{id:t.id,c:101,r:3,expectedRevision:teaRow(a,t.id).revision},near(100,3)).changed);assert(!commit(a,next,22,20).changed);
 });
 check('tree and planter intents are mutually exclusive and mounting cancels the active planter safely',()=>{
  reset();const a=account(),p=pot(a,50,48);game.give(a,FARM_FRUIT_TREES.apple.sapling);assert(call(a,'tree-plant',{item:'farm_sapling_apple',kind:'apple',c:60,r:20},near(60,20)).changed);const tree=farm.view(a,a).trees![0];
  begin(a,p.id);assert(call(a,'tree-move-begin',{kind:'fruit',id:tree.id,expectedRevision:tree.revision??0},near(tree.c,tree.r)).changed);assert.equal(farm.personal(a,true,`test:${a}`).planterMove,null);assert(farm.personal(a,true,`test:${a}`).treeMove);
  const intent=begin(a,p.id);assert.equal(farm.personal(a,true,`test:${a}`).treeMove,null);store.db.prepare('update farm_accounts set tractor_owned=1 where acct=?').run(a);
  const inventory=bag(a);assert(call(a,'tractor-mount',{}, {...FARM_TRACTOR.parking,b:null}).changed);assert.equal(farm.personal(a,true,`test:${a}`).planterMove,null);assert(!commit(a,intent).changed);assert.deepEqual(bag(a),inventory);
 });
 check('closing a tea hedge gap cannot disconnect a greenhouse peer or trough from the exit',()=>{
  reset();const a=account();game.give(a,'farm_tea_sapling');assert(call(a,'tea-plant',{c:20,r:20},near(20,20)).changed);const t=farm.view(a,a).tea![0],intent=begin(a,t.id,'tea');
  // Tea roots plus player clearance join continuously; the one open cell is a genuine route north/south.
  const insert=store.db.prepare('insert into farm_tea_bushes(owner,id,c,r,planted_at,mature_at,last_at,last_yield_day) values(?,?,?,?,?,?,?,-1)');
  for(let c=97;c<=114;c++)if(c!==105)insert.run(a,randomUUID(),c,8,now,now+21600000,now);
  const before=teaRow(a,t.id),inventory=bag(a);farm.occupantsFor=(owner,space)=>owner===a&&space==='greenhouse'?[pt(105,6)]:[];
  const result=commit(a,intent,105,8);assert(!result.changed);assert.match(result.toast!,/回入口|通道/);assert.deepEqual(teaRow(a,t.id),before);assert.deepEqual(bag(a),inventory);farm.occupantsFor=()=>[];
 });
 const out=resolve('output/living-pot-move-20261109');mkdirSync(out,{recursive:true});writeFileSync(join(out,'planter-move-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Real SQLite and production handlers; all accounts/raw supplies/level/greenhouse ownership are isolated fixtures.','Growth/weather/season clocks are injected; full-capacity and previous-process epoch are explicit database fixtures.','No browser, physical phone or real public-dorm placement covered.']},null,2),'utf8');
 console.log(`${cases.length} planter transfer DB groups passed`);
}finally{store.db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-planter-move-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
