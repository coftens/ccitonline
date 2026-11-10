import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_PLANTER_MOVE_RULES,FARM_TOOL_REACH,farmCellCenter,farmCellSpace,farmInSpace,
 farmPlanterMovePlacementProblem,farmPlanterMoveSnapshot,farmPlanterMoveSafetyProblem,
 type FarmPlanterMoveIntent,type FarmPlanterMoveMsg,type FarmSpace,type FarmView} from '@cziu/shared';
import type {Pos} from './game';
import type {FarmResult} from './farming';
import type {FarmingPots} from './farmingPots';
import type {FarmingTea} from './farmingTea';

interface IntentRow {controller:string;id:string;expires_at:number;json:string}
const processEpoch=randomUUID();
/** Source stays planted until a single transaction relocates the original entity. */
export class FarmingPlanterMove {
 snapshot:(owner:number,space:FarmSpace,now:number)=>FarmView=()=>{throw Error('Planter snapshot not connected');};
 occupants:(owner:number,space:FarmSpace)=>{x:number;y:number}[]=()=>[];
 constructor(private readonly db:DatabaseSync,private readonly pots:FarmingPots,private readonly tea:FarmingTea){
  db.exec('create table if not exists farm_planter_move_intents(owner integer primary key,controller text not null,id text not null unique,expires_at integer not null,json text not null,epoch text not null)');
  db.prepare('delete from farm_planter_move_intents where epoch<>?').run(processEpoch);
 }
 private row(owner:number){return this.db.prepare('select * from farm_planter_move_intents where owner=?').get(owner) as IntentRow|undefined;}
 private matches(owner:number,intent:FarmPlanterMoveIntent){
  if(intent.kind==='tea'){const source=this.tea.row(owner,intent.sourceId);return !!source&&!source.pot_id&&source.c===intent.fromC&&source.r===intent.fromR&&source.revision===intent.revision;}
  const source=this.pots.row(owner,intent.sourceId),tea=source?this.tea.inPot(owner,source.id):undefined;
  return !!source&&source.c===intent.fromC&&source.r===intent.fromR&&source.revision===intent.revision&&source.plant_id===intent.plantId&&(source.crop?source.cycle:null)===intent.cycle&&(tea?.id??null)===intent.teaId&&(tea?.revision??null)===intent.teaRevision;
 }
 state(owner:number,now:number,controller?:string):FarmPlanterMoveIntent|null{
  const row=this.row(owner);if(!row||controller!==undefined&&row.controller!==controller)return null;
  const intent=JSON.parse(row.json) as FarmPlanterMoveIntent;
  if(row.expires_at<=now||!this.matches(owner,intent)){this.clear(owner,row.controller);return null;}
  return intent;
 }
 clear(owner:number,controller?:string){if(controller===undefined)this.db.prepare('delete from farm_planter_move_intents where owner=?').run(owner);else this.db.prepare('delete from farm_planter_move_intents where owner=? and controller=?').run(owner,controller);}
 keepAcrossSpace(owner:number,controller:string,now:number){this.state(owner,now,controller);}
 handle(owner:number,message:FarmPlanterMoveMsg,pos:Pos,space:FarmSpace,controller:string,now:number):FarmResult{
  if(message.op==='planter-move-cancel'){
   const row=this.row(owner);if(!row||row.controller!==controller||row.id!==message.intentId)return {toast:'搬运已取消或目标已变化'};
   this.clear(owner,controller);return {changed:true};
  }
  if(message.op==='planter-move-begin'){
   if(message.kind!=='pot'&&message.kind!=='tea'||!Number.isSafeInteger(message.expectedRevision)||message.expectedRevision<0)return {toast:'请选择真实的花盆或茶丛'};
   const source=message.kind==='pot'?this.pots.row(owner,message.id):this.tea.row(owner,message.id);
   if(!source||source.revision!==message.expectedRevision||'pot_id'in source&&source.pot_id)return {toast:'植株身份或状态已变化；盆中茶请连盆移动'};
   const c=source.c!,r=source.r!,at=farmCellCenter(c,r);
   if(farmCellSpace(c,r)!==space||!farmInSpace(pos.x,pos.y,space,.5)||Math.hypot(pos.x-at.x,pos.y-at.y)>FARM_TOOL_REACH)return {toast:'请先走近要搬的花盆或茶丛'};
   this.pots.advance(owner,now);this.tea.advance(owner,now);
   const view=this.snapshot(owner,space,now),base={id:randomUUID(),sourceId:source.id,fromSpace:space,fromC:c,fromR:r,revision:source.revision,expiresAt:now+FARM_PLANTER_MOVE_RULES.intentMs};
   let intent:FarmPlanterMoveIntent;
   if(message.kind==='pot'){
    const pot=view.pots!.find(p=>p.id===source.id)!;
    intent={...base,kind:'pot',plantId:pot.plantId,cycle:pot.crop?.cycle??null,teaId:pot.tea?.id??null,teaRevision:pot.tea?.revision??null,pot};
   }else{const tea=view.tea!.find(t=>t.id===source.id)!;intent={...base,kind:'tea',plantId:null,cycle:null,teaId:tea.id,teaRevision:tea.revision,tea};}
   this.db.prepare('insert into farm_planter_move_intents(owner,controller,id,expires_at,json,epoch) values(?,?,?,?,?,?) on conflict(owner) do update set controller=excluded.controller,id=excluded.id,expires_at=excluded.expires_at,json=excluded.json,epoch=excluded.epoch').run(owner,controller,intent.id,intent.expiresAt,JSON.stringify(intent),processEpoch);
   return {changed:true,toast:'走到目标空地放下；可穿过本人温室门，植株与盆土保留'};
  }
  const intent=this.state(owner,now,controller);if(!intent||intent.id!==message.intentId)return {toast:'搬运已取消、源物已变化或超过5分钟，请重新选取'};
  if(!Number.isInteger(message.c)||!Number.isInteger(message.r)||farmCellSpace(message.c,message.r)!==space||!farmInSpace(pos.x,pos.y,space,.5))return {toast:'请在当前菜园空间选择目标'};
  const at=farmCellCenter(message.c,message.r);if(Math.hypot(pos.x-at.x,pos.y-at.y)>FARM_TOOL_REACH)return {toast:'走近目标空地再放下'};
  if(intent.fromSpace===space&&intent.fromC===message.c&&intent.fromR===message.r){this.clear(owner,controller);return {changed:true,toast:'植株留在原处'};}
  // Settle under the original climate, then use the current live row, never the begin snapshot.
  this.pots.advance(owner,now);this.tea.advance(owner,now);
  const before=this.snapshot(owner,space,now),error=farmPlanterMovePlacementProblem(before,intent,message.c,message.r);if(error)return {toast:error};
  const after=farmPlanterMoveSnapshot(before,intent,message.c,message.r),occupants={field:this.occupants(owner,'field'),greenhouse:this.occupants(owner,'greenhouse')};occupants[space]=[...occupants[space],pos];
  const safety=farmPlanterMoveSafetyProblem(before,after,intent.fromSpace,space,occupants);if(safety)return {toast:safety};
  const result=intent.kind==='pot'?this.pots.move(this.pots.row(owner,intent.sourceId)!,message.c,message.r):this.tea.move(this.tea.row(owner,intent.sourceId)!,message.c,message.r);
  if(!result.changed)return result;
  if(intent.kind==='pot')this.pots.arrive(this.pots.row(owner,intent.sourceId)!,now);
  this.clear(owner,controller);
  return {changed:true,ownerChanged:owner,effect:{tool:'seed',cells:[[message.c,message.r]],planterMove:{kind:intent.kind,id:intent.sourceId,fromSpace:intent.fromSpace,fromC:intent.fromC,fromR:intent.fromR,toSpace:space,c:message.c,r:message.r}},toast:'已完整搬好，成长、盆土与待收产物保留'};
 }
}
