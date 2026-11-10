import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_AREA,FARM_GREENHOUSE_B,FARM_VISITS_RULES as R,farmCellCenter,farmCellSpace,type FarmVisitsMsg,type FarmVisitsReply,type FarmVisitRecord,type FarmVisitEffect,type FarmVisitSpace} from '@cziu/shared';
import type {Pos} from './game';

interface Row {seq:number;id:string;owner:number;actor:number;actor_name:string;at:number;space:FarmVisitSpace;source:'plot'|'pot';target_id:string|null;c:number;r:number;cycle:string;item:string;count:number;wave_at:number|null}
export interface VisitActor {acct:number|null;owner:number|null;space:FarmVisitSpace;pos:Pos;mounted:boolean}
export class FarmingVisits {
 canVisit:(acct:number,owner:number)=>string|null=()=> '访问权限尚未准备';
 constructor(private readonly db:DatabaseSync){db.exec(`create table if not exists farm_visit_log(seq integer primary key autoincrement,id text not null unique,owner integer not null,actor integer not null,actor_name text not null,at integer not null,space text not null,source text not null,target_id text,c integer not null,r integer not null,cycle text not null,item text not null,count integer not null check(count>0),wave_at integer);create index if not exists farm_visit_log_owner on farm_visit_log(owner,at desc,id desc);create index if not exists farm_visit_log_actor_wave on farm_visit_log(actor,wave_at);`);}
 prune(now:number,owner?:number){this.db.prepare('delete from farm_visit_log where at<=?').run(now-R.retentionMs);if(owner!==undefined)this.db.prepare('delete from farm_visit_log where owner=? and id not in (select id from farm_visit_log where owner=? order by at desc,id desc limit ?)').run(owner,owner,R.maxRecords);}
 sequence(){return Number((this.db.prepare('select coalesce(max(seq),0) n from farm_visit_log').get() as {n:number}).n);}
 record(actor:number,source:{owner:number;c:number;r:number;cycle:string;id?:string},item:string,count:number,at:number){
  if(actor===source.owner)return;const name=(this.db.prepare('select name from accounts where id=?').get(actor) as {name:string}|undefined)?.name??'离校同学';
  this.db.prepare('insert into farm_visit_log(id,owner,actor,actor_name,at,space,source,target_id,c,r,cycle,item,count) values(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),source.owner,actor,name.slice(0,80),at,farmCellSpace(source.c,source.r)??'field',source.id?'pot':'plot',source.id??null,source.c,source.r,source.cycle,item,count);this.prune(at,source.owner);
 }
 private effect(row:Row,mark:'footprint'|'wave',at:number):FarmVisitEffect{return{t:'farmVisitEffect',id:row.id+':'+mark,recordId:row.id,owner:row.owner,by:0,space:row.space,mark,c:row.c,r:row.r,actorX:0,actorY:0,at};}
 effectsAfter(seq:number,actor:number,owner:number){return(this.db.prepare('select * from farm_visit_log where seq>? and actor=? and owner=? order by seq').all(seq,actor,owner) as unknown as Row[]).map(r=>this.effect(r,'footprint',r.at));}
 handle(actor:VisitActor,m:FarmVisitsMsg,now:number):{message:FarmVisitsReply;effect?:FarmVisitEffect}{
  const {acct,owner,pos,space}=actor,rid=typeof m.rid==='string'?m.rid:'',op=m.op==='wave'?'wave' as const:'list' as const,base={t:'farmVisits' as const,op,rid,acct:acct??0,at:now};
  const reject=(reason:string)=>({message:{...base,accepted:false,reason}});
  if(!acct)return reject('登录后查看本人记录');if(!/^[A-Za-z0-9_.:-]{1,96}$/.test(rid))return reject('操作编号无效');
  if((pos.b!==null&&pos.b!==FARM_GREENHOUSE_B)||actor.mounted||![pos.x,pos.y].every(Number.isFinite))return reject('下车并回到菜园后操作');
  if(m.op==='list'){
   if(owner!==acct||pos.b!==null||space!=='field'||Math.hypot(pos.x-FARM_AREA.gate.x,pos.y-FARM_AREA.gate.y)>6)return reject('到本人菜园入口查看记录');
   const before=m.before;if(before&&(!Number.isSafeInteger(before.at)||typeof before.id!=='string'||!/^[a-f0-9-]{36}$/.test(before.id)))return reject('记录页码已失效，请刷新');
   this.prune(now,acct);const rows=(before?this.db.prepare('select * from farm_visit_log where owner=? and (at<? or (at=? and id<?)) order by at desc,id desc limit ?').all(acct,before.at,before.at,before.id,R.pageSize+1):this.db.prepare('select * from farm_visit_log where owner=? order by at desc,id desc limit ?').all(acct,R.pageSize+1)) as unknown as Row[];
   const more=rows.length>R.pageSize,shown=rows.slice(0,R.pageSize),last=shown.at(-1);const records:FarmVisitRecord[]=shown.map(r=>({id:r.id,actorName:r.actor_name,at:r.at,space:r.space,source:r.source,c:r.c,r:r.r,cycle:r.cycle,item:r.item,count:r.count,mark:r.wave_at===null?'footprint':'wave'}));
   return{message:{...base,accepted:true,records,next:more&&last?{at:last.at,id:last.id}:null,expiresAfterMs:R.retentionMs}};
  }
  if(m.op!=='wave'||!owner||owner===acct||typeof m.id!=='string'||m.id.length>64)return reject('这枚脚印现在不能回应');
  const row=this.db.prepare('select * from farm_visit_log where id=? and owner=? and actor=?').get(m.id,owner,acct) as unknown as Row|undefined;
  if(!row||row.space!==space||(space==='greenhouse')!==(pos.b===FARM_GREENHOUSE_B)||row.wave_at!==null||now<row.at||now-row.at>R.waveWindowMs||this.canVisit(acct,owner))return reject('这枚脚印现在不能回应');
  const at=farmCellCenter(row.c,row.r);if(Math.hypot(pos.x-at.x,pos.y-at.y)>5)return reject('走近自己的脚印再挥手');
  if(this.db.prepare('select 1 from farm_visit_log where actor=? and wave_at>? limit 1').get(acct,now-R.waveCooldownMs))return reject('稍等片刻再挥手');
  if(this.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(acct,rid))return reject('这次挥手已处理');
  this.db.prepare('insert into farm_requests(acct,rid,op,at) values(?,?,?,?)').run(acct,rid,'visit-wave',now);
  this.db.prepare('update farm_visit_log set wave_at=? where id=? and wave_at is null').run(now,row.id);
  return{message:{...base,accepted:true},effect:this.effect(row,'wave',now)};
 }
}
