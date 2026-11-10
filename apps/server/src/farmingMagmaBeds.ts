/** Campus temperature culture uses explicit simultaneous ingredients; it is never hopper-fed. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_MAGMA_BED_RULES as RULES,farmCellSpace,farmMagmaBedInputsValid,type FarmMagmaBedBatch,type FarmMagmaBedState} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';
export interface MagmaBedCarrier {owner:number;id:string;kind:string;c:number;r:number}
interface MagmaBedRow extends MagmaBedCarrier {revision:number;at:number;batch_json:string|null}
export class FarmingMagmaBeds {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
  db.exec(`create table if not exists farm_magma_beds(owner integer not null,id text primary key,revision integer not null default 0,at integer not null,batch_json text);
   create trigger if not exists farm_magma_bed_deleted after delete on farm_facilities begin delete from farm_magma_beds where owner=old.owner and id=old.id;end;`);
 }
 private rows(owner:number){return this.db.prepare("select s.*,f.kind,f.c,f.r from farm_magma_beds s join farm_facilities f on f.id=s.id and f.owner=s.owner where s.owner=? and f.kind='magma_bed'").all(owner) as unknown as MagmaBedRow[];}
 private row(carrier:MagmaBedCarrier){return this.rows(carrier.owner).find(p=>p.id===carrier.id&&p.c===carrier.c&&p.r===carrier.r&&carrier.kind==='magma_bed'&&farmCellSpace(p.c,p.r)==='greenhouse');}
 private batch(row:MagmaBedRow):FarmMagmaBedBatch|null{
  if(!row.batch_json)return null;const batch=JSON.parse(row.batch_json) as FarmMagmaBedBatch;
  if(typeof batch.id!=='string'||!batch.id||!farmMagmaBedInputsValid(batch.inputs)||!Number.isSafeInteger(batch.startedAt)||!Number.isSafeInteger(batch.readyAt)||batch.readyAt-batch.startedAt!==RULES.durationMs||batch.output!==RULES.output||batch.count!==RULES.count)throw Error('Invalid stored magma culture; preserve original batch');
  return batch;
 }
 initialize(carrier:MagmaBedCarrier,now=this.clock()){
  if(carrier.kind!=='magma_bed'||farmCellSpace(carrier.c,carrier.r)!=='greenhouse')throw Error('Magma bed requires greenhouse');
  if(!this.row(carrier))this.db.prepare('insert into farm_magma_beds(owner,id,at) values(?,?,?)').run(carrier.owner,carrier.id,now);
 }
 state(carrier:MagmaBedCarrier,now=this.clock()):FarmMagmaBedState{
  const row=this.row(carrier);if(!row)throw Error('Magma bed state missing');const at=Math.max(now,row.at),batch=this.batch(row);
  return {revision:row.revision,at,status:!batch?'empty':batch.readyAt<=at?'ready':'working',batch};
 }
 advance(owner:number,now=this.clock()){
  let changed=false;for(const row of this.rows(owner)){const batch=this.batch(row),at=Math.max(now,row.at);if(at===row.at)continue;
   if(batch&&row.at<batch.readyAt&&at>=batch.readyAt)changed=true;
   this.db.prepare('update farm_magma_beds set at=? where owner=? and id=?').run(at,owner,row.id);
  }return changed;
 }
 private checked(carrier:MagmaBedCarrier,revision:unknown){const row=this.row(carrier);return row&&Number.isSafeInteger(revision)&&row.revision===revision?row:null;}
 start(carrier:MagmaBedCarrier,revision:unknown,inputs:unknown,now=this.clock()):FarmResult{
  const row=this.checked(carrier,revision);if(!row)return {toast:'菌床位置或状态已变化，请重新点击'};
  if(this.batch(row))return {toast:'菌床已有一批，先等成熟并领取'};
  if(!farmMagmaBedInputsValid(inputs))return {toast:'请选择红菇1、紫菇1、木材2、煤1的精确材料'};
  for(const[item,count]of Object.entries(inputs))if(this.game.count(row.owner,item)<count)return {toast:'所选品质材料不足，请重新核对投入'};
  const at=Math.max(row.at,now),batch:FarmMagmaBedBatch={id:randomUUID(),inputs:{...inputs},startedAt:at,readyAt:at+RULES.durationMs,output:RULES.output,count:RULES.count};
  for(const[item,count]of Object.entries(inputs))if(!this.game.take(row.owner,item,count))throw Error('Magma culture inputs changed');
  const saved=this.db.prepare('update farm_magma_beds set at=?,revision=revision+1,batch_json=? where owner=? and id=? and revision=? and batch_json is null').run(at,JSON.stringify(batch),row.owner,row.id,row.revision);if(saved.changes!==1)throw Error('Magma culture changed');
  return {changed:true,ownerChanged:row.owner,effect:{tool:'seed',cells:[[row.c,row.r]]},toast:'材料已投入，120分钟后长成两份普通熔岩菇；未领不续扣'};
 }
 collect(carrier:MagmaBedCarrier,revision:unknown,batchId:unknown,now=this.clock()):FarmResult{
  const row=this.checked(carrier,revision);if(!row)return {toast:'菌床位置或状态已变化，请重新点击'};
  const batch=this.batch(row),at=Math.max(row.at,now);if(!batch||typeof batchId!=='string'||batch.id!==batchId)return {toast:'这批菌菇已变化，请刷新后采收'};
  if(at<batch.readyAt)return {toast:'这批菌菇还未长成'};
  const before=this.game.count(row.owner,batch.output);this.game.give(row.owner,batch.output,batch.count);if(this.game.count(row.owner,batch.output)!==before+batch.count)throw Error('Magma harvest inventory changed');
  const saved=this.db.prepare('update farm_magma_beds set at=?,revision=revision+1,batch_json=null where owner=? and id=? and revision=?').run(at,row.owner,row.id,row.revision);if(saved.changes!==1)throw Error('Magma culture changed');
  return {changed:true,ownerChanged:row.owner,effect:{tool:'harvest',cells:[[row.c,row.r]],item:batch.output,count:batch.count,drops:[{c:row.c,r:row.r,item:batch.output,count:batch.count}]},toast:'收得普通熔岩菇×2；菌床空下来了，下批需重新选料'};
 }
 pick(carrier:MagmaBedCarrier,revision:unknown,discardBatchId:unknown,now=this.clock()):FarmResult{
  const row=this.checked(carrier,revision);if(!row)return {toast:'菌床位置或状态已变化，请重新点击'};
  const batch=this.batch(row);if(batch){if(Math.max(row.at,now)>=batch.readyAt)return {toast:'先领取成熟菌菇，再收回菌床'};if(typeof discardBatchId!=='string'||discardBatchId!==batch.id)return {toast:'收回会放弃当前未完成批次，请确认后再收回'};}
  else if(discardBatchId!==undefined)return {toast:'这批已经结束，请重新确认空床回收'};
  this.game.give(row.owner,'farm_magma_bed');const removed=this.db.prepare("delete from farm_facilities where owner=? and id=? and c=? and r=? and kind='magma_bed'").run(row.owner,row.id,row.c,row.r);if(removed.changes!==1)throw Error('Magma bed changed');
  return {changed:true,ownerChanged:row.owner,toast:batch?'菌床已收回，已确认放弃本批投入和进度':'空菌床已完整收回背包'};
 }
}
