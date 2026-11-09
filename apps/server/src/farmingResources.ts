import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_FACILITIES,FARM_DAY_MS,FARM_SEASON_DAYS,ITEM_BY_ID,farmCalendar,farmCellSpace,
 FARM_RESOURCE_RULES,farmIsResourceFacility,farmResourcePlacementProblem,type FarmResourceKind,type FarmResourceState} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';

export interface FarmResourceCarrier {owner:number;id:string;kind:string;c:number;r:number}
interface ResourceRow extends FarmResourceCarrier {kind:FarmResourceKind;placed_at:number;at:number;batch_id:string;sample:string|null;progress_ms:number;started_at:number;ready_at:number;event_at:number}
const HOUR=3_600_000,MINUTE=60_000,BJT=8*HOUR,MAX_DAYS=FARM_SEASON_DAYS*4+2;
const dayStart=(at:number)=>Math.floor((at+BJT)/FARM_DAY_MS)*FARM_DAY_MS-BJT;
const validTime=(at:number)=>Number.isSafeInteger(at)&&at>=0;
const solarOpen=(at:number)=>{const day=dayStart(at);return farmCalendar(day+12*HOUR).weather==='sun'&&at>=day+FARM_RESOURCE_RULES.solarStartHour*HOUR&&at<day+FARM_RESOURCE_RULES.solarEndHour*HOUR;};

/** At most one three-hour batch: a future completion is reached within a fixed calendar-cycle bound. */
export function farmSolarProgress(from:number,to:number,needed:number):{earned:number;completedAt:number|null}{
 if(to<=from||needed<=0)return {earned:0,completedAt:needed<=0?from:null};
 let earned=0;
 for(let day=dayStart(from),i=0;i<MAX_DAYS&&day<to;i++,day+=FARM_DAY_MS){
  if(farmCalendar(day+12*HOUR).weather!=='sun')continue;
  const left=Math.max(from,day+FARM_RESOURCE_RULES.solarStartHour*HOUR),right=Math.min(to,day+FARM_RESOURCE_RULES.solarEndHour*HOUR);
  if(right<=left)continue;const take=Math.min(needed-earned,right-left);earned+=take;
  if(earned>=needed)return {earned,completedAt:left+take};
 }
 return {earned,completedAt:null};
}
/** Events are after the last checked/placed instant; exactly at12:00 placement is too late. */
export function farmNextRainEvent(after:number,through=after+MAX_DAYS*FARM_DAY_MS):number|null{
 for(let day=dayStart(after),i=0;i<MAX_DAYS;i++,day+=FARM_DAY_MS){const event=day+FARM_RESOURCE_RULES.lightningHour*HOUR;if(event>through)return null;if(event>after&&farmCalendar(event).weather==='rain')return event;}return null;
}
function solarNextOpen(after:number):number|null{
 for(let day=dayStart(after),i=0;i<MAX_DAYS;i++,day+=FARM_DAY_MS){if(farmCalendar(day+12*HOUR).weather!=='sun')continue;const start=day+FARM_RESOURCE_RULES.solarStartHour*HOUR,end=day+FARM_RESOURCE_RULES.solarEndHour*HOUR;if(after<end)return Math.max(after,start);}return null;
}

/** Parent owns authorization, reach,128facility cap, placement, transaction and rid. Reads never claim assets. */
export class FarmingResources {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
  db.exec(`create table if not exists farm_resource_accounts(owner integer primary key,cursor_at integer not null);
   create table if not exists farm_resource_states(owner integer not null,id text primary key,placed_at integer not null,at integer not null,batch_id text not null,sample text,progress_ms integer not null default 0,started_at integer not null default 0,ready_at integer not null default 0,event_at integer not null default 0);
   create trigger if not exists farm_resource_facility_deleted after delete on farm_facilities begin delete from farm_resource_states where owner=old.owner and id=old.id;end;`);
 }
 private cursor(owner:number){return (this.db.prepare('select cursor_at from farm_resource_accounts where owner=?').get(owner) as {cursor_at:number}|undefined)?.cursor_at??0;}
 private now(owner:number,at:number){if(!validTime(at))throw Error('Invalid resource clock');return Math.max(at,this.cursor(owner));}
 private mark(owner:number,at:number,force=false){const old=this.cursor(owner);if(at<=old||!force&&at-old<MINUTE)return;this.db.prepare('insert into farm_resource_accounts(owner,cursor_at) values(?,?) on conflict(owner) do update set cursor_at=max(cursor_at,excluded.cursor_at)').run(owner,at);}
 private carrier(value:FarmResourceCarrier):FarmResourceCarrier&{kind:FarmResourceKind}|null{
  if(!value||!Number.isSafeInteger(value.owner)||value.owner<=0||typeof value.id!=='string'||!farmIsResourceFacility(value.kind))return null;
  const row=this.db.prepare('select owner,id,kind,c,r from farm_facilities where owner=? and id=? and kind=? and c=? and r=?').get(value.owner,value.id,value.kind,value.c,value.r) as FarmResourceCarrier|undefined;
  return row?{...row,kind:value.kind}:null;
 }
 private row(value:FarmResourceCarrier):ResourceRow|undefined{
  const carrier=this.carrier(value);if(!carrier)return;
  const state=this.db.prepare('select * from farm_resource_states where owner=? and id=?').get(carrier.owner,carrier.id) as Omit<ResourceRow,'kind'|'c'|'r'>|undefined;
  return state?{...state,...carrier}:undefined;
 }
 private rows(owner:number){return this.db.prepare('select r.*,f.kind,f.c,f.r from farm_resource_states r join farm_facilities f on f.owner=r.owner and f.id=r.id where r.owner=? order by r.id').all(owner) as unknown as ResourceRow[];}
 private save(row:ResourceRow,expectedBatchId=row.batch_id){
  const result=this.db.prepare('update farm_resource_states set at=?,batch_id=?,sample=?,progress_ms=?,started_at=?,ready_at=?,event_at=? where owner=? and id=? and batch_id=?').run(row.at,row.batch_id,row.sample,row.progress_ms,row.started_at,row.ready_at,row.event_at,row.owner,row.id,expectedBatchId);
  if(result.changes!==1)throw Error('Resource batch changed');
 }
 private project(row:ResourceRow,now:number):ResourceRow{
  const at=Math.max(row.at,now),out={...row,at};
  if(farmResourcePlacementProblem(row.kind,farmCellSpace(row.c,row.r)??'field'))return out;
  if(row.kind==='solar_panel'){
   if(row.ready_at)return out;
   const work=farmSolarProgress(row.at,at,Math.max(0,FARM_RESOURCE_RULES.solarMs-row.progress_ms));out.progress_ms=Math.min(FARM_RESOURCE_RULES.solarMs,row.progress_ms+work.earned);if(work.completedAt!==null)out.ready_at=work.completedAt;
  }else if(row.kind==='lightning_rod'){
   if(!row.started_at){const event=farmNextRainEvent(Math.max(row.at,row.placed_at,row.event_at),at);if(event!==null){out.started_at=event;out.ready_at=event+FARM_RESOURCE_RULES.lightningMs;out.event_at=event;}}
   if(out.started_at)out.progress_ms=Math.min(FARM_RESOURCE_RULES.lightningMs,Math.max(0,at-out.started_at));
  }else if(row.sample)out.progress_ms=Math.min(FARM_RESOURCE_RULES.crystalMs,Math.max(0,at-row.started_at));
  return out;
 }
 initialize(value:FarmResourceCarrier,at=this.clock()):void{
  const carrier=this.carrier(value);if(!carrier)throw Error('Resource facility identity is invalid');
  if(farmResourcePlacementProblem(carrier.kind,farmCellSpace(carrier.c,carrier.r)??'field'))throw Error('Resource facility requires outdoor soil');
  if(this.row(carrier))return;
  this.advance(carrier.owner,at);const now=this.now(carrier.owner,at);this.mark(carrier.owner,now,true);
  this.db.prepare('insert into farm_resource_states(owner,id,placed_at,at,batch_id,sample,progress_ms,started_at,ready_at,event_at) values(?,?,?,?,?,null,0,?,0,0)').run(carrier.owner,carrier.id,now,now,randomUUID(),carrier.kind==='solar_panel'?now:0);
 }
 /** Save work at minute granularity or transitions; frequent state displays use pure projections. */
 advance(owner:number,at=this.clock()):boolean{
  const rows=this.rows(owner);if(!rows.length)return false;const now=this.now(owner,at);let changed=false,forceMark=false;
  for(const row of rows){const next=this.project(row,now),transition=next.ready_at!==row.ready_at||next.started_at!==row.started_at||(row.ready_at>row.at&&row.ready_at<=next.at);
   if(transition||next.at-row.at>=MINUTE){this.save(next);changed ||= next.progress_ms!==row.progress_ms||transition;}forceMark ||= transition;}
  this.mark(owner,now,forceMark);return changed;
 }
 private view(row:ResourceRow):FarmResourceState{
  const requiredMs=row.kind==='solar_panel'?FARM_RESOURCE_RULES.solarMs:row.kind==='lightning_rod'?FARM_RESOURCE_RULES.lightningMs:FARM_RESOURCE_RULES.crystalMs;
  const output=row.kind==='crystalarium'?'farm_quartz':'farm_battery_pack',ready=!!row.ready_at&&row.ready_at<=row.at;
  let status:FarmResourceState['status']=ready?'ready':'waiting',readyAt:number|null=row.ready_at||null,nextChangeAt:number|null=null;
  if(!ready){
   if(row.kind==='crystalarium'){status=row.sample?'working':'empty';nextChangeAt=row.sample?readyAt:null;}
   else if(row.kind==='lightning_rod'){status=row.started_at?'working':'waiting';nextChangeAt=row.started_at?readyAt:farmNextRainEvent(Math.max(row.at,row.event_at));}
   else{status=solarOpen(row.at)?'working':'waiting';readyAt=farmSolarProgress(row.at,row.at+MAX_DAYS*FARM_DAY_MS,Math.max(0,requiredMs-row.progress_ms)).completedAt;const change=solarOpen(row.at)?dayStart(row.at)+FARM_RESOURCE_RULES.solarEndHour*HOUR:solarNextOpen(row.at);nextChangeAt=readyAt&&change?Math.min(readyAt,change):readyAt??change;}
  }
  return {status,batchId:row.batch_id,sample:row.sample==='farm_quartz'?'farm_quartz':null,output,count:1,progressMs:Math.min(requiredMs,row.progress_ms),requiredMs,readyAt,nextChangeAt,at:row.at};
 }
 state(carrier:FarmResourceCarrier,at=this.clock()):FarmResourceState{
  const row=this.row(carrier);if(!row)throw Error('Resource facility state is missing');return this.view(this.project(row,this.now(row.owner,at)));
 }
 private checked(carrier:FarmResourceCarrier,expectedBatchId:unknown):ResourceRow|null{
  const row=this.row(carrier);return row&&typeof expectedBatchId==='string'&&expectedBatchId===row.batch_id?row:null;
 }
 private grant(owner:number,item:string,count:number){
  if(!Object.hasOwn(ITEM_BY_ID,item))throw Error('Unknown resource output');const before=this.game.count(owner,item);this.game.give(owner,item,count);if(this.game.count(owner,item)!==before+count)throw Error('Resource output was not granted');
 }
 insert(carrier:FarmResourceCarrier,item:unknown,expectedBatchId:unknown,at=this.clock()):FarmResult{
  const row=this.checked(carrier,expectedBatchId);if(!row)return {toast:'设备或批次已变化，请重新点击'};
  if(row.kind!=='crystalarium'||item!=='farm_quartz')return {toast:'晶种机只接受1枚普通石英样本'};if(row.sample)return {toast:'样本已经在设备中，不需要再次投入'};
  if(this.game.count(row.owner,'farm_quartz')<1)return {toast:'背包里没有普通石英样本'};
  const now=Math.max(row.at,this.now(row.owner,at));if(!this.game.take(row.owner,'farm_quartz'))throw Error('Crystal sample changed');
  this.mark(row.owner,now,true);this.save({...row,at:now,batch_id:randomUUID(),sample:'farm_quartz',started_at:now,ready_at:now+FARM_RESOURCE_RULES.crystalMs,progress_ms:0},row.batch_id);
  return {changed:true,ownerChanged:row.owner,effect:{tool:'seed',cells:[[row.c,row.r]],item:'farm_quartz',count:1},toast:'石英样本已装入，40分钟后可领取1枚复制品；回收会返还样本'};
 }
 collect(carrier:FarmResourceCarrier,expectedBatchId:unknown,at=this.clock()):FarmResult{
  const current=this.checked(carrier,expectedBatchId);if(!current)return {toast:'设备或批次已变化，请重新点击'};
  const row=this.project(current,this.now(current.owner,at)),state=this.view(row);if(state.status!=='ready')return {toast:state.status==='empty'?'先放入1枚普通石英样本':'这一批尚未完成'};
  this.grant(row.owner,state.output,1);this.mark(row.owner,row.at,true);
  this.save({...row,batch_id:randomUUID(),progress_ms:0,started_at:row.kind==='lightning_rod'?0:row.at,ready_at:row.kind==='crystalarium'?row.at+FARM_RESOURCE_RULES.crystalMs:0},current.batch_id);
  return {changed:true,ownerChanged:row.owner,effect:{tool:'harvest',cells:[[row.c,row.r]],item:state.output,count:1,drops:[{c:row.c,r:row.r,item:state.output,count:1}]},toast:`已领取${ITEM_BY_ID[state.output].name}×1，下一批从现在开始`};
 }
 pick(carrier:FarmResourceCarrier,expectedBatchId:unknown,mode:unknown,at=this.clock()):FarmResult{
  const current=this.checked(carrier,expectedBatchId);if(!current)return {toast:'设备或批次已变化，请重新点击'};if(mode!=='collect'&&mode!=='discard')return {toast:'请明确领取并收回，或放弃本批进度后收回'};
  const row=this.project(current,this.now(current.owner,at)),state=this.view(row),ready=state.status==='ready';if(ready&&mode!=='collect')return {toast:'已有成品，请领取并收回'};if(!ready&&mode==='collect')return {toast:'尚无成品，可确认放弃本批进度后收回'};
  const drops:{c:number;r:number;item:string;count:number}[]=[];
  if(ready){this.grant(row.owner,state.output,1);drops.push({c:row.c,r:row.r,item:state.output,count:1});}
  if(row.sample)this.grant(row.owner,row.sample,1);this.grant(row.owner,FARM_FACILITIES[row.kind].item,1);
  this.mark(row.owner,row.at,true);const deleted=this.db.prepare('delete from farm_facilities where owner=? and id=? and kind=? and c=? and r=?').run(row.owner,row.id,row.kind,row.c,row.r);if(deleted.changes!==1)throw Error('Resource facility changed');
  this.db.prepare('delete from farm_resource_states where owner=? and id=?').run(row.owner,row.id);
  return {changed:true,ownerChanged:row.owner,...(drops.length?{effect:{tool:'harvest' as const,cells:[[row.c,row.r]] as [number,number][],drops,item:state.output,count:1}}:{}),toast:`设备${row.sample?'和石英样本':''}已收回${ready?'，本批成品已领取':state.status==='empty'?'':'，未完成进度已放弃'}`};
 }
}
