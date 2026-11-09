import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_TAPPERS,farmTapperRecipe,type FarmTapperKind,type FarmTapperView,type FarmWoodKind} from '@cziu/shared';
import type {Game} from './game';
export interface TapperRow {owner:number;id:string;scope:'field'|'campus';tree_id:string;kind:FarmTapperKind;job_id:string;output:string;count:number;started_at:number;ready_at:number;source_type:string;last_x:number;last_y:number;status:'active'|'orphaned';orphaned_at:number;orphaned_ready:number}
/** Both private trees and public per-owner fixtures use one exact single-batch store. Caller owns transaction. */
export class FarmingTappers {
 constructor(private readonly db:DatabaseSync,private readonly game:Game){db.exec(`create table if not exists farm_tappers(owner integer not null,id text not null unique,scope text not null,tree_id text not null,kind text not null,job_id text not null,output text not null,count integer not null,started_at integer not null,ready_at integer not null,source_type text not null,last_x real not null,last_y real not null,status text not null default 'active',orphaned_at integer not null default 0,orphaned_ready integer not null default 0,unique(owner,scope,tree_id))`);}
 row(owner:number,scope:'field'|'campus',tree:string){return this.db.prepare('select * from farm_tappers where owner=? and scope=? and tree_id=?').get(owner,scope,tree) as TapperRow|undefined;}
 byId(owner:number,id:string){return this.db.prepare('select * from farm_tappers where owner=? and id=?').get(owner,id) as TapperRow|undefined;}
 rows(owner:number,scope:'field'|'campus'){return this.db.prepare('select * from farm_tappers where owner=? and scope=? order by id').all(owner,scope) as unknown as TapperRow[];}
 view(row:TapperRow,now:number):FarmTapperView{return {id:row.id,kind:row.kind,jobId:row.job_id,output:row.output,count:row.count,startedAt:row.started_at,readyAt:row.ready_at,status:row.status==='orphaned'?(row.orphaned_ready?'ready':'working'):now>=row.ready_at?'ready':'working'};}
 attach(owner:number,scope:'field'|'campus',tree:string,kind:FarmTapperKind,source:FarmWoodKind|string,x:number,y:number,now:number){
  if(typeof kind!=='string'||!Object.hasOwn(FARM_TAPPERS,kind))return {error:'请选择有效采集器'};
  if(this.row(owner,scope,tree))return {error:'这棵树已经挂着你的采集器'};
  if(!this.game.take(owner,FARM_TAPPERS[kind].item))return {error:'背包里没有这台采集器'};
  const plan=farmTapperRecipe(scope,scope==='field'?source as FarmWoodKind:null,kind),id=randomUUID();
  this.db.prepare('insert into farm_tappers(owner,id,scope,tree_id,kind,job_id,output,count,started_at,ready_at,source_type,last_x,last_y) values(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(owner,id,scope,tree,kind,randomUUID(),plan.output,plan.count,now,now+plan.minutes*60000,source,x,y);
  return {row:this.row(owner,scope,tree)!};
 }
 validate(row:TapperRow|undefined,id:unknown,job:unknown){return !row||row.status!=='active'||row.id!==id||row.job_id!==job?'这台采集器或批次已变化，请重新点击':null;}
 collect(row:TapperRow,now:number){if(now<row.ready_at)return {error:'这一批还没装满'};this.game.give(row.owner,row.output,row.count);const plan=farmTapperRecipe(row.scope,row.scope==='field'?row.source_type as FarmWoodKind:null,row.kind);this.db.prepare('update farm_tappers set job_id=?,output=?,count=?,started_at=?,ready_at=? where owner=? and id=?').run(randomUUID(),plan.output,plan.count,now,now+plan.minutes*60000,row.owner,row.id);return {drops:[{item:row.output,count:row.count}]};}
 detach(row:TapperRow,mode:unknown,now:number){
  if(mode!=='discard'&&mode!=='collect')return {error:'请明确领取并卸下，或放弃未完成进度'};
  if(now>=row.ready_at&&mode!=='collect')return {error:'这一批已装满，请领取并卸下'};
  if(now<row.ready_at&&mode!=='discard')return {error:'尚未装满，确认放弃本批后可卸回设备'};
  const drops=mode==='collect'?[{item:row.output,count:row.count}]:[];for(const d of drops)this.game.give(row.owner,d.item,d.count);
  const item=FARM_TAPPERS[row.kind].item;this.game.give(row.owner,item);this.db.prepare('delete from farm_tappers where owner=? and id=?').run(row.owner,row.id);return {item,drops};
 }
 orphan(row:TapperRow,now:number){if(row.status==='orphaned')return;this.db.prepare("update farm_tappers set status='orphaned',orphaned_at=?,orphaned_ready=? where owner=? and id=?").run(now,Number(now>=row.ready_at),row.owner,row.id);}
 recover(row:TapperRow){if(row.scope!=='campus'||row.status!=='orphaned')return {error:'这台设备不需要异常回收'};const drops=row.orphaned_ready?[{item:row.output,count:row.count}]:[];for(const d of drops)this.game.give(row.owner,d.item,d.count);const item=FARM_TAPPERS[row.kind].item;this.game.give(row.owner,item);this.db.prepare('delete from farm_tappers where owner=? and id=?').run(row.owner,row.id);return {item,drops};}
}
