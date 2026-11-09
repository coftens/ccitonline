import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_SPECIAL_WOOD_RULES,FARM_TOOL_REACH,farmCellCenter,farmCellSpace,farmInSpace,farmTreeMovePlacementProblem,farmTreeMoveSnapshot,farmTreeMoveSafetyProblem,type FarmTreeMoveIntent,type FarmSpecialWoodlandMsg,type FarmSpace,type FarmView} from '@cziu/shared';
import type {Pos} from './game';import type {FarmResult} from './farming';import type {FarmingWoodland} from './farmingWoodland';import type {FarmingOrchard} from './farmingOrchard';
interface MoveRow {owner:number;controller:string;id:string;expires_at:number;json:string}
const processEpoch=randomUUID();
/** Intent storage participates in the same SQLite transaction as the final coordinate mutation. */
export class FarmingTreeMove {
 snapshot:(owner:number,space:FarmSpace,now:number)=>FarmView=()=>{throw Error('Tree move snapshot not connected');};
 occupants:(owner:number,space:FarmSpace)=>{x:number;y:number}[]=()=>[];
 constructor(private readonly db:DatabaseSync,private readonly woodland:FarmingWoodland,private readonly orchard:FarmingOrchard){db.exec('create table if not exists farm_tree_move_intents(owner integer primary key,controller text not null,id text not null unique,expires_at integer not null,json text not null,epoch text not null)');this.db.prepare('delete from farm_tree_move_intents where epoch<>?').run(processEpoch);}
 private row(owner:number){return this.db.prepare('select * from farm_tree_move_intents where owner=?').get(owner) as MoveRow|undefined;}
 state(owner:number,now:number,controller?:string):FarmTreeMoveIntent|null{const row=this.row(owner);if(!row||row.expires_at<=now||controller!==undefined&&row.controller!==controller)return null;return JSON.parse(row.json) as FarmTreeMoveIntent;}
 clear(owner:number,controller?:string){if(controller===undefined)this.db.prepare('delete from farm_tree_move_intents where owner=?').run(owner);else this.db.prepare('delete from farm_tree_move_intents where owner=? and controller=?').run(owner,controller);}
 keepAcrossSpace(owner:number,controller:string,now:number){const intent=this.state(owner,now,controller);if(intent?.kind!=='fruit')this.clear(owner,controller);}
 handle(owner:number,m:Extract<FarmSpecialWoodlandMsg,{op:'tree-move-begin'|'tree-move-commit'|'tree-move-cancel'}>,pos:Pos,space:FarmSpace,controller:string,now:number):FarmResult{
  if(m.op==='tree-move-cancel'){const current=this.state(owner,now,controller);if(m.intentId&&current?.id!==m.intentId)return{toast:'移植目标已经变化'};this.clear(owner,controller);return{changed:true};}
  if(m.op==='tree-move-begin'){
   if(m.kind!=='wood'&&m.kind!=='fruit')return{toast:'请选择真实的木树或果树'};const source=m.kind==='wood'?this.woodland.row(owner,m.id):this.orchard.row(owner,m.id);if(!source||source.revision!==m.expectedRevision)return{toast:'树木身份或状态已变化，请重新选取'};
   const fromSpace=farmCellSpace(source.c,source.r),at=farmCellCenter(source.c,source.r);if(fromSpace!==space||!farmInSpace(pos.x,pos.y,space,.5)||Math.hypot(pos.x-at.x,pos.y-at.y)>FARM_TOOL_REACH)return{toast:'请先走近要移植的这棵树'};
   const view=this.snapshot(owner,space,now),t=m.kind==='wood'?this.woodland.tappers.row(owner,'field',source.id):undefined,base={id:randomUUID(),sourceId:source.id,fromC:source.c,fromR:source.r,fromSpace,revision:source.revision,expiresAt:now+FARM_SPECIAL_WOOD_RULES.moveIntentMs,tapperId:t?.id??null,jobId:t?.job_id??null};
   const intent:FarmTreeMoveIntent=m.kind==='wood'?{...base,kind:'wood',wood:view.woodTrees!.find(p=>p.id===source.id)!}:{...base,kind:'fruit',fruit:view.trees!.find(p=>p.id===source.id)!};
   this.db.prepare('insert into farm_tree_move_intents(owner,controller,id,expires_at,json,epoch) values(?,?,?,?,?,?) on conflict(owner) do update set controller=excluded.controller,id=excluded.id,expires_at=excluded.expires_at,json=excluded.json,epoch=excluded.epoch').run(owner,controller,intent.id,intent.expiresAt,JSON.stringify(intent),processEpoch);return{changed:true,toast:'走到目标空地放下整树；成长和产物都会保留'};
  }
  const intent=this.state(owner,now,controller);if(!intent||intent.id!==m.intentId)return{toast:'移植已取消或超过5分钟，请重新到树旁选取'};const source=intent.kind==='wood'?this.woodland.row(owner,intent.sourceId):this.orchard.row(owner,intent.sourceId),t=intent.kind==='wood'?this.woodland.tappers.row(owner,'field',intent.sourceId):undefined;
  if(!source||source.revision!==intent.revision||source.c!==intent.fromC||source.r!==intent.fromR||farmCellSpace(source.c,source.r)!==intent.fromSpace||(t?.id??null)!==intent.tapperId||(t?.job_id??null)!==intent.jobId)return{toast:'源树或挂桶批次已变化，请重新选择移植'};
  if(!Number.isInteger(m.c)||!Number.isInteger(m.r)||farmCellSpace(m.c,m.r)!==space||!farmInSpace(pos.x,pos.y,space,.5))return{toast:'请在当前菜园内选择目标地面'};const at=farmCellCenter(m.c,m.r);if(Math.hypot(pos.x-at.x,pos.y-at.y)>FARM_TOOL_REACH)return{toast:'请走近目标空地再放下整树'};if(source.c===m.c&&source.r===m.r){this.clear(owner,controller);return{changed:true,toast:'树木留在原处'};}
  this.woodland.advance(owner,now);this.orchard.advance(owner,now);
  const before=this.snapshot(owner,space,now),placement=farmTreeMovePlacementProblem(before,intent,m.c,m.r);if(placement)return{toast:placement};const after=farmTreeMoveSnapshot(before,intent,m.c,m.r),occupants={field:this.occupants(owner,'field'),greenhouse:this.occupants(owner,'greenhouse')};occupants[space]=[...occupants[space],pos];const safety=farmTreeMoveSafetyProblem(before,after,intent.fromSpace,space,occupants);if(safety)return{toast:safety};
  if(intent.kind==='wood')this.woodland.move(this.woodland.row(owner,intent.sourceId)!,m.c,m.r);else this.orchard.move(this.orchard.row(owner,intent.sourceId)!,m.c,m.r);
  this.woodland.refreshBlocked(owner);this.orchard.refreshBlocked(owner);this.clear(owner,controller);return{changed:true,ownerChanged:owner,effect:{tool:'seed',cells:[[m.c,m.r]],treeMove:{id:intent.sourceId,kind:intent.kind,fromC:intent.fromC,fromR:intent.fromR,c:m.c,r:m.r}},toast:'整树已移好，树龄、成长与待领产物全部保留'};
 }
}
