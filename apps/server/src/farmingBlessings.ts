/** Caller owns the SQLite transaction: blessing uses and their resulting crop/material/job change commit together. */
import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_BLESSINGS,FARM_BLESSING_RULES,farmBlessingDay,farmBlessingExpires,type FarmBlessingKind,type FarmBlessingState,type FarmBlessingJob} from '@cziu/shared';
import type {FarmResult} from './farming';
interface BlessingRow {owner:number;day:number;kind:FarmBlessingKind;claimed:number;remaining:number}
export const farmingBlessingKind=(owner:number,day:number):FarmBlessingKind=>(['harvest','woodland','workshop'] as const)[createHash('sha256').update(`campus-blessing-v1:${owner}:${day}`).digest().readUInt32BE(0)%3];
export class FarmingBlessings {
 qualified:(owner:number)=>boolean=()=>false;
 constructor(private readonly db:DatabaseSync,private readonly clock:()=>number=Date.now){db.exec(`create table if not exists farm_blessings(owner integer primary key,day integer not null,kind text not null check(kind in ('harvest','woodland','workshop')),claimed integer not null default 0 check(claimed in (0,1)),remaining integer not null default 0 check(remaining>=0));`);}
 private ensure(owner:number,now:number):BlessingRow {
  const day=farmBlessingDay(now),row=this.db.prepare('select * from farm_blessings where owner=?').get(owner) as BlessingRow|undefined;
  if(row&&row.day>=day)return row;
  const kind=farmingBlessingKind(owner,day);this.db.prepare('insert into farm_blessings(owner,day,kind,claimed,remaining) values(?,?,?,0,0) on conflict(owner) do update set day=excluded.day,kind=excluded.kind,claimed=0,remaining=0').run(owner,day,kind);return {owner,day,kind,claimed:0,remaining:0};
 }
 state(owner:number,now=this.clock()):FarmBlessingState {const row=this.ensure(owner,now);return {qualified:this.qualified(owner),day:row.day,kind:row.kind,claimed:!!row.claimed,remaining:row.remaining,capacity:FARM_BLESSINGS[row.kind].uses,expiresAt:farmBlessingExpires(row.day),at:now};}
 touch(owner:number,expectedDay:unknown,now=this.clock()):FarmResult {
  if(!this.qualified(owner))return {toast:`达到${FARM_BLESSING_RULES.points}点精通后可使用祝福雕像`};
  const row=this.ensure(owner,now);if(!Number.isSafeInteger(expectedDay)||expectedDay!==row.day||row.day!==farmBlessingDay(now))return {toast:'祝福日界已变化，请重新点击雕像查看今日效果'};
  if(row.claimed)return {toast:row.remaining?`今日${FARM_BLESSINGS[row.kind].name}还可用${row.remaining}次`:'今日祝福次数已用完，明天再来'};
  this.db.prepare('update farm_blessings set claimed=1,remaining=? where owner=? and day=? and claimed=0').run(FARM_BLESSINGS[row.kind].uses,owner,row.day);
  return {changed:true,ownerChanged:owner,toast:`${FARM_BLESSINGS[row.kind].name}已生效 · ${FARM_BLESSINGS[row.kind].desc}`};
 }
 private consume(owner:number,kind:FarmBlessingKind,now:number):BlessingRow|null {
  const row=this.ensure(owner,now);if(row.day!==farmBlessingDay(now)||row.kind!==kind||!row.claimed||row.remaining<1||!this.qualified(owner))return null;
  const result=this.db.prepare('update farm_blessings set remaining=remaining-1 where owner=? and day=? and kind=? and claimed=1 and remaining>0').run(owner,row.day,kind);return result.changes===1?row:null;
 }
 harvestBonus(owner:number,crop:string,amount:number,now=this.clock()){return amount>0&&crop!=='qifruit'&&this.consume(owner,'harvest',now)?1:0;}
 woodlandBonus(owner:number,now=this.clock()){return this.consume(owner,'woodland',now)?1:0;}
 machineBonus(owner:number,now=this.clock()):FarmBlessingJob|undefined{const row=this.consume(owner,'workshop',now);return row?{day:row.day,kind:'workshop',durationScale:FARM_BLESSING_RULES.workshopScale}:undefined;}
}
