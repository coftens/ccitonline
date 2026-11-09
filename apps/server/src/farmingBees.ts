/** Passive, one-batch honey production. Called inside Farming's transaction and authoritative clock. */
import type { DatabaseSync } from 'node:sqlite';
import { FARM_DAY_MS,FARM_EPOCH,FARM_SEASON_DAYS,FARM_BEE_RULES,farmCalendar,farmCellSpace,farmBeeFlower,farmHoneyItem,
  type FarmBeeState,type FarmPlot,type FarmFlowerSource } from '@cziu/shared';

export interface BeeRow {owner:number;id:string;c:number;r:number;bee_progress_ms:number;bee_at:number}
const cycleMs=FARM_DAY_MS*FARM_SEASON_DAYS*4,activeMs=FARM_DAY_MS*FARM_SEASON_DAYS*3;
/** All pre-epoch time is spring in farmCalendar; later years have exactly three productive seasons. */
const activeIntegral=(at:number)=>{const offset=at-FARM_EPOCH;if(offset<0)return offset;return Math.floor(offset/cycleMs)*activeMs+Math.min(offset%cycleMs,activeMs);};
export const beeActiveElapsed=(from:number,to:number)=>Math.max(0,activeIntegral(to)-activeIntegral(from));

export class FarmingBees {
  constructor(private readonly db:DatabaseSync){
    const columns=new Set((db.prepare('pragma table_info(farm_facilities)').all() as {name:string}[]).map(c=>c.name));
    if(!columns.has('bee_progress_ms'))db.exec('alter table farm_facilities add column bee_progress_ms integer not null default 0');
    if(!columns.has('bee_at'))db.exec('alter table farm_facilities add column bee_at integer not null default 0');
  }
  duration(){return FARM_BEE_RULES.cycleMs;}
  private projected(row:BeeRow,now:number):BeeRow {
    const limit=this.duration(),old=Math.max(0,Math.min(limit,row.bee_progress_ms??0)),from=row.bee_at||now;
    const elapsed=farmCellSpace(row.c,row.r)==='field'?beeActiveElapsed(from,now):0;
    const progress=Math.min(limit,old+elapsed),at=Math.max(from,now);
    return {...row,bee_progress_ms:progress,bee_at:at};
  }
  settle(row:BeeRow,now:number):BeeRow {
    const result=this.projected(row,now);
    if(result.bee_progress_ms!==row.bee_progress_ms||result.bee_at!==row.bee_at)this.db.prepare('update farm_facilities set bee_progress_ms=?,bee_at=? where owner=? and id=?').run(result.bee_progress_ms,result.bee_at,row.owner,row.id);
    return result;
  }
  advance(owner:number,now:number):boolean{
    let changed=false;
    for(const row of this.db.prepare("select owner,id,c,r,bee_progress_ms,bee_at from farm_facilities where owner=? and kind='bee_house'").all(owner) as unknown as BeeRow[]){
      const before=this.status(row,row.bee_at||now),after=this.settle(row,now);
      if(before!==this.status(after,now))changed=true;
    }
    return changed;
  }
  private status(row:BeeRow,now:number):FarmBeeState['status']{
    if(row.bee_progress_ms>=this.duration())return 'ready';
    if(farmCellSpace(row.c,row.r)!=='field')return 'indoors';
    return farmCalendar(now).season==='winter'?'winter':'working';
  }
  state(row:BeeRow,plots:FarmPlot[],now:number,potFlowers:readonly FarmFlowerSource[]=[]):FarmBeeState{
    const settled=this.projected(row,now),status=this.status(settled,now),flower=farmCellSpace(row.c,row.r)==='field'?farmBeeFlower(plots,row.c,row.r,now,potFlowers):null;
    const remaining=Math.max(0,this.duration()-settled.bee_progress_ms);
    return {status,progressMs:settled.bee_progress_ms,readyAt:status==='ready'?now:status==='working'?this.predictReady(now,remaining):null,
      honey:farmHoneyItem(flower?.crop??null),flower};
  }
  /** At most one winter lies between now and a thirty-minute batch completion. */
  private predictReady(now:number,remaining:number):number{
    const offset=now-FARM_EPOCH;
    if(offset<0)return now+remaining;
    const cycleStart=FARM_EPOCH+Math.floor(offset/cycleMs)*cycleMs,winterStart=cycleStart+activeMs;
    return now+remaining<=winterStart?now+remaining:now+remaining+(cycleMs-activeMs);
  }
  reset(owner:number,id:string,now:number){this.db.prepare('update farm_facilities set bee_progress_ms=0,bee_at=? where owner=? and id=?').run(now,owner,id);}
}
