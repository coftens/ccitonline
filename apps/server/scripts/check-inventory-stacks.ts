/** Isolated SQLite + real Game/Farming/Inventory services; legacy quantities/positions are explicit fixtures. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,farmCellCenter,type CampusMeta,type InventoryContainer,type InventoryMsg,type InventorySlotRef,type InventoryState,type InventoryContainerState} from '@cziu/shared';
import {Store} from '../src/store';import {Game} from '../src/game';import {Farming} from '../src/farming';import {Inventory,type InventoryActor} from '../src/inventory';import {inventoryTotals} from '../src/inventoryData';
const dir=mkdtempSync(join(tmpdir(),'cziu-inventory-')),store=new Store(join(dir,'test.db')),db=store.db,meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta,game=new Game(db,meta,join(dir,'photos')),farm=new Farming(db,game),inventory=new Inventory(db,game,farm),cases:string[]=[];let seq=0;
const bag:InventoryContainer={kind:'bag'};
const setup=()=>{const result=store.register(`inv_${++seq}`,randomUUID(),`物品${seq}`,'');if(typeof result==='string')throw Error(result);const owner=result.account.id;assert(farm.handle(owner,{t:'farm',op:'claim',rid:`claim_${++seq}`},{...FARM_AREA.gate,b:null},null,'field').changed);for(const table of ['farm_debris','farm_plots'])db.prepare(`delete from ${table} where owner=?`).run(owner);return {owner,pos:{...farmCellCenter(20,20),y:farmCellCenter(20,20).y+1.4,b:null},farmOwner:owner,farmSpace:'field',mounted:false} as InventoryActor;};
const send=(actor:InventoryActor,m:Omit<InventoryMsg,'t'|'rid'>|Record<string,unknown>)=>inventory.handle(actor,{t:'inventory',rid:`inventory_${++seq}`,...m} as InventoryMsg);
const state=(actor:InventoryActor)=>game.inventory.state(actor.owner);
const ref=(s:InventoryState,c:InventoryContainer,index:number):InventorySlotRef=>({container:c,revision:s.revision,index,stack:structuredClone(s.slots[index])});
const bagRef=(a:InventoryActor,index:number)=>ref(state(a),bag,index);
const slot=(a:InventoryActor,item:string)=>state(a).slots.findIndex(s=>s?.item===item&&s.count>0);
const snapshot=(a:InventoryActor)=>db.prepare('select bag,inventory_stacks,inventory_revision,inventory_order from accounts where id=?').get(a.owner);
const chest=(a:InventoryActor,c=20,r=20):InventoryContainer=>{const id=randomUUID();db.prepare("insert into farm_facilities(owner,id,kind,c,r,slots) values(?,?,'chest',?,?,'[]')").run(a.owner,id,c,r);return {kind:'chest',id,c,r,space:'field'};};
const chestState=(a:InventoryActor,c:InventoryContainer):InventoryContainerState=>{const result=send(a,{op:'state',containers:[c]});assert(result.accepted,result.reason);return result.containers[0];};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log('PASS '+name);};
try{
 check('legacy migration keeps sparse slots, tools, unknown items, qualities and more than 256 slots without quantity loss',()=>{
  const a=setup(),order=Array(273).fill(null);order[0]='farm_tool_hoe';order[3]='crop_cabbage';order[260]='crop_cabbage_silver';order[272]='legacy_unknown';const stock={crop_cabbage:2001,crop_cabbage_silver:9,legacy_unknown:7};
  db.prepare('update accounts set bag=?,inventory_order=?,inventory_stacks=?,inventory_version=0 where id=?').run(JSON.stringify(stock),JSON.stringify(order),'[]',a.owner);
  const s=state(a);assert(s.slots.length>=273);assert.equal(s.slots[0]?.item,'farm_tool_hoe');assert.equal(s.slots[3]?.count,999);assert.equal(s.slots[260]?.item,'crop_cabbage_silver');assert.equal(s.slots[272]?.item,'legacy_unknown');assert.deepEqual({...inventoryTotals(s.slots)},stock);assert.equal(state(a).revision,s.revision);
  assert.match(game.setInventoryOrder(a.owner,['crop_cabbage'])??'',/刷新/);assert.deepEqual(state(a),s);
 });
 check('independent split, same-item swap, merge, take from tail and give preserve IDs and exact aggregate totals',()=>{
  const a=setup();game.give(a.owner,'crop_cabbage',30);let s=state(a),i=slot(a,'crop_cabbage'),j=30;const id=s.slots[i]!.stackId;
  assert(send(a,{op:'transfer',source:ref(s,bag,i),target:ref(s,bag,j),quantity:12}).accepted);s=state(a);assert.equal(s.slots[i]?.count,18);assert.equal(s.slots[i]?.stackId,id);const split=s.slots[j]!.stackId;assert.notEqual(split,id);
  assert(send(a,{op:'swap',source:ref(s,bag,i),target:ref(s,bag,j)}).accepted);s=state(a);assert.equal(s.slots[i]?.stackId,split);assert.equal(s.slots[j]?.stackId,id);assert.equal(s.slots[i]?.count,12);assert.equal(s.slots[j]?.count,18);
  assert(game.take(a.owner,'crop_cabbage',8));s=state(a);assert.equal(s.slots[i]?.count,12);assert.equal(s.slots[j]?.count,10);game.give(a.owner,'crop_cabbage',3);s=state(a);assert.equal(s.slots[i]?.count,15);
  assert(send(a,{op:'transfer',source:ref(s,bag,j),target:ref(s,bag,i),quantity:10}).accepted);assert.equal(state(a).slots[j],null);assert.equal(game.count(a.owner,'crop_cabbage'),25);assert.deepEqual({...inventoryTotals(state(a).slots)},game.state(a.owner)!.bag);
  const before=state(a),raw=game.state(a.owner)!.bag;db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw,crop_cabbage:27}),a.owner);const updated=state(a);assert.equal(updated.slots[i]?.stackId,before.slots[i]?.stackId);assert.equal(updated.slots[i]?.count,27);
 });
 check('bag to chest and chest to chest are exact atomic moves; style and expansion preserve contents and IDs',()=>{
  const a=setup(),one=chest(a),two=chest(a,21,20);game.give(a.owner,'crop_cabbage',20);let bs=state(a),cs=chestState(a,one);const original=bs.slots[slot(a,'crop_cabbage')]!.stackId;
  let result=send(a,{op:'swap',source:ref(bs,bag,slot(a,'crop_cabbage')),target:ref(cs,one,0)});assert(result.accepted,result.reason);assert.equal(game.count(a.owner,'crop_cabbage'),0);cs=chestState(a,one);assert.equal(cs.slots[0]?.stackId,original);
  const second=chestState(a,two);result=send(a,{op:'transfer',source:ref(cs,one,0),target:ref(second,two,2),quantity:7});assert(result.accepted,result.reason);assert.equal(chestState(a,one).slots[0]?.count,13);assert.equal(chestState(a,two).slots[2]?.count,7);
  cs=chestState(a,one);assert(send(a,{op:'chest-style',container:one,revision:cs.revision,color:'teal',name:'食堂备菜'}).accepted);const styled=chestState(a,one);assert.equal(styled.color,'teal');assert.equal(styled.name,'食堂备菜');assert.deepEqual(styled.slots,cs.slots);
  game.give(a.owner,'farm_big_chest');const upgrade=farm.handle(a.owner,{t:'farm',op:'chest-upgrade',c:20,r:20,rid:`upgrade_${++seq}`},a.pos,a.owner,'field');assert(upgrade.changed,upgrade.toast);const expanded=chestState(a,one);assert.equal(expanded.slots.length,70);assert.equal(expanded.slots[0]?.stackId,original);assert.equal(expanded.color,'teal');assert.equal(expanded.name,'食堂备菜');
  const publicBox=farm.production.list(a.owner,false).find(f=>f.id===(one as {id:string}).id)!;assert.equal(publicBox.slots,undefined);assert.equal(publicBox.storageRevision,undefined);assert.equal(publicBox.chestColor,'teal');
 });
 check('stale windows and duplicate IDs cannot duplicate items; failed late writes roll back both containers and receipt',()=>{
  const a=setup(),c=chest(a);game.give(a.owner,'crop_cabbage',9);const s=state(a),cs=chestState(a,c),m={t:'inventory',rid:`once_${++seq}`,op:'transfer',source:ref(s,bag,slot(a,'crop_cabbage')),target:ref(cs,c,0),quantity:5} as InventoryMsg;
  assert(inventory.handle(a,m).accepted);const before=snapshot(a);assert(inventory.handle(a,m).accepted);assert.deepEqual(snapshot(a),before);assert(!inventory.handle(a,{...m,rid:`stale_${++seq}`} as InventoryMsg).accepted);assert.equal(game.count(a.owner,'crop_cabbage'),4);
  const next={t:'inventory',rid:`rollback_${++seq}`,op:'transfer',source:bagRef(a,slot(a,'crop_cabbage')),target:ref(chestState(a,c),c,1),quantity:4} as InventoryMsg,original=snapshot(a),chestBefore=JSON.stringify(chestState(a,c));
  db.exec(`create trigger fail_inventory before insert on inventory_receipts when new.owner=${a.owner} begin select raise(abort,'inventory rollback fixture');end;`);assert(!inventory.handle(a,next).accepted);assert.deepEqual(snapshot(a),original);assert.equal(JSON.stringify(chestState(a,c)),chestBefore);assert.equal(db.prepare('select 1 from inventory_receipts where owner=? and rid=?').get(a.owner,next.rid),undefined);db.exec('drop trigger fail_inventory');assert(inventory.handle(a,next).accepted);assert.equal(game.count(a.owner,'crop_cabbage'),0);
 });
 check('tool storage, different-item split, overflowing target, visitor, wrong-space, distance and blocked path are rejected',()=>{
  const a=setup(),c=chest(a);game.give(a.owner,'crop_cabbage',1500);game.give(a.owner,'farm_wood',5);const cs=chestState(a,c),s=state(a),i=slot(a,'crop_cabbage'),j=s.slots.findIndex((x,k)=>k!==i&&x?.item==='crop_cabbage');
  const before=snapshot(a);assert(!send(a,{op:'transfer',source:ref(s,bag,j),target:ref(s,bag,i),quantity:1}).accepted);assert(!send(a,{op:'transfer',source:ref(s,bag,j),target:bagRef(a,slot(a,'farm_wood')),quantity:1}).accepted);assert(!send(a,{op:'swap',source:bagRef(a,slot(a,'farm_tool_hoe')),target:ref(cs,c,0)}).accepted);assert.deepEqual(snapshot(a),before);
  const other=setup();assert(!send({...other,farmOwner:a.owner,pos:a.pos},{op:'state',containers:[c]}).accepted);assert(!send({...a,farmSpace:'greenhouse'},{op:'state',containers:[c]}).accepted);assert(!send({...a,pos:{...FARM_AREA.gate,b:null}},{op:'state',containers:[c]}).accepted);
  const p=farmCellCenter(20,20);a.pos={x:p.x,y:p.y+4,b:null};db.prepare("insert into farm_decorations(owner,id,kind,c,r,axis,open,revision) values(?,?,'fence_wood',20,21,'h',0,1)").run(a.owner,randomUUID());farm.inventoryChanged(a.owner);assert(!send(a,{op:'state',containers:[c]}).accepted);
 });
 check('sorting protects first eight, keeps distinct quality and preserves an expanded bag',()=>{
  const a=setup();game.give(a.owner,'crop_cabbage',20);game.give(a.owner,'crop_cabbage_silver',3);const s=state(a);assert(send(a,{op:'transfer',source:ref(s,bag,slot(a,'crop_cabbage')),target:ref(s,bag,30),quantity:10}).accepted);const initial=state(a),prefix=structuredClone(initial.slots.slice(0,8)),before=inventoryTotals(initial.slots);
  for(const mode of ['category','quantity','merge']){const current=state(a);assert(send(a,{op:'sort',container:bag,revision:current.revision,mode}).accepted);assert.deepEqual(state(a).slots.slice(0,8),prefix);assert.deepEqual(inventoryTotals(state(a).slots),before);assert(state(a).slots.length>=initial.slots.length);}
 });
 check('malformed legacy quantity or JSON is preserved instead of replaced with an empty inventory',()=>{
  const a=setup();state(a);for(const raw of ['{"crop_cabbage":-1}','{"crop_cabbage":1.5}','{broken']){db.prepare('update accounts set bag=? where id=?').run(raw,a.owner);const before=snapshot(a);assert.throws(()=>game.give(a.owner,'crop_cabbage',1));const result=send(a,{op:'state'});assert.equal(result.accepted,false);assert.equal(result.bag,null);assert.deepEqual(snapshot(a),before);}
 });
 const out=resolve('output/p06-inventory');mkdirSync(out,{recursive:true});writeFileSync(join(out,'db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limitations:['Isolated database and real domain services. Legacy items, stock and positions use explicit fixtures; no physical phone or UI claim.']},null,2));console.log(`${cases.length} inventory stack groups passed`);
}finally{db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-inventory-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
