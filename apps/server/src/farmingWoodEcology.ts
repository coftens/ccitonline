import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {farmWoodMossRequired,farmWoodCanShake,farmWoodSharedCycle,farmSpecialCyclePlan,FARM_SPECIAL_WOOD_RULES,type FarmWoodKind,type FarmWoodMossState,type FarmWoodSpecialCycle} from '@cziu/shared';
import type {WoodRow} from './farmingWoodland';

export interface WoodEcologyRow {owner:number;tree_id:string;last_at:number;moss_work:number;moss_cycle:string;seed_ready_at:number;seed_cycle:string;special_cycle:string|null}
const MINUTE=60_000,SEED_MS=FARM_SPECIAL_WOOD_RULES.seedReadyMs;
export const woodMossRequired=(kind:FarmWoodKind)=>farmWoodMossRequired(kind)??0;
export const woodCanShake=farmWoodCanShake,woodSharedCycle=farmWoodSharedCycle;
interface MossProjectionEntry {p:WoodRow;e:WoodEcologyRow;required:number}
/** Pure event integration reused by ecology persistence and historical mushroom-ready snapshots. */
function projectMoss(entries:MossProjectionEntry[],now:number):boolean{
 let changed=false;
 const valid=entries.filter(x=>x.required&&x.e.last_at<now),starts=valid.map(x=>x.e.last_at);let cursor=starts.length?Math.min(...starts):now;
  const rate=(p:WoodRow,at:number):1|1.5=>entries.some(x=>x.p.id!==p.id&&x.p.kind==='green_rain'&&x.p.mature_at>0&&x.p.mature_at<=at&&x.e.last_at<=at&&x.e.moss_work>=x.required&&Math.max(Math.abs(x.p.c-p.c),Math.abs(x.p.r-p.r))<=3)?1.5:1;
  for(let steps=0;cursor<now&&steps<entries.length*4+4;steps++){
   let end=now;for(const x of valid){if(x.e.last_at>cursor)end=Math.min(end,x.e.last_at);if(x.p.mature_at>cursor)end=Math.min(end,x.p.mature_at);if(x.e.last_at<=cursor&&x.p.mature_at&&x.p.mature_at<=cursor&&x.e.moss_work<x.required)end=Math.min(end,cursor+(x.required-x.e.moss_work)/rate(x.p,cursor));}
   if(end<=cursor)break;
   const rates=new Map(valid.map(x=>[x.p.id,rate(x.p,cursor)]));
   for(const x of valid)if(x.e.last_at<=cursor&&x.p.mature_at&&x.p.mature_at<=cursor){const old=x.e.moss_work;x.e.moss_work=Math.min(x.required,old+(end-cursor)*rates.get(x.p.id)!);if(old<x.required&&x.e.moss_work>=x.required)changed=true;}
   cursor=end;
  }
 return changed;
}
/** Single-batch tree ecology. Event integration uses the old topology until the caller commits a mutation. */
export class FarmingWoodEcology {
 constructor(private readonly db:DatabaseSync){db.exec(`create table if not exists farm_wood_ecology(owner integer not null,tree_id text not null primary key,last_at integer not null,moss_work real not null default 0,moss_cycle text not null,seed_ready_at integer not null default 0,seed_cycle text not null,special_cycle text);`);}
 row(owner:number,id:string){return this.db.prepare('select * from farm_wood_ecology where owner=? and tree_id=?').get(owner,id) as WoodEcologyRow|undefined;}
 ensure(p:WoodRow,at=p.last_at){let e=this.row(p.owner,p.id);if(!e){this.db.prepare('insert into farm_wood_ecology(owner,tree_id,last_at,moss_cycle,seed_cycle) values(?,?,?,?,?)').run(p.owner,p.id,at,randomUUID(),randomUUID());e=this.row(p.owner,p.id)!;}return e;}
 save(e:WoodEcologyRow){this.db.prepare('update farm_wood_ecology set last_at=?,moss_work=?,moss_cycle=?,seed_ready_at=?,seed_cycle=?,special_cycle=? where owner=? and tree_id=?').run(e.last_at,e.moss_work,e.moss_cycle,e.seed_ready_at,e.seed_cycle,e.special_cycle,e.owner,e.tree_id);}
 cycle(e:WoodEcologyRow):FarmWoodSpecialCycle|null{return e.special_cycle?JSON.parse(e.special_cycle) as FarmWoodSpecialCycle:null;}
 newCycle(e:WoodEcologyRow,kind:FarmWoodKind,sequence:number,mode:'manual'|'normal'|'heavy',now:number){const plan=farmSpecialCyclePlan(kind,sequence,mode);if(!plan)throw Error('Tree has no shared production cycle');const cycle:FarmWoodSpecialCycle={cycleId:randomUUID(),sequence,output:plan.output,count:plan.count,startedAt:now,readyAt:now+plan.minutes*MINUTE,mode};e.special_cycle=JSON.stringify(cycle);this.save(e);return cycle;}
 /** Every rate-changing event (maturity / first moss-ready) splits elapsed time; at most two per tree. */
 advance(trees:WoodRow[],now:number):boolean{
  if(!trees.length)return false;const entries=trees.map(p=>({p,e:this.ensure(p),required:woodMossRequired(p.kind)}));let changed=false;
  for(const{p,e}of entries)if(p.mature_at&&p.mature_at<=now){
   if(woodCanShake(p.kind)&&!e.seed_ready_at){e.seed_ready_at=p.mature_at+SEED_MS;changed=true;}
   if(woodSharedCycle(p.kind)&&!e.special_cycle){this.newCycle(e,p.kind,0,'manual',p.mature_at);changed=true;}
  }
  changed=projectMoss(entries,now)||changed;
  for(const {e}of entries){if(e.last_at<now)e.last_at=now;this.save(e);}return changed;
 }
 projectedMoss(trees:WoodRow[],now:number):Map<string,FarmWoodMossState>{
  const entries=trees.map(p=>({p,e:{...this.ensure(p)},required:woodMossRequired(p.kind)}));projectMoss(entries,now);
  return new Map(entries.filter(x=>x.required&&x.p.mature_at&&x.p.mature_at<=now).map(x=>[x.p.id,{cycleId:x.e.moss_cycle,progressMs:x.e.moss_work,lastAt:now,requiredMs:x.required,ready:x.e.moss_work>=x.required,count:2 as const,rate:1 as const,nextAt:null}]));
 }
 moss(p:WoodRow,trees:WoodRow[],now:number):FarmWoodMossState|undefined{
  const required=woodMossRequired(p.kind);if(!required||!p.mature_at)return;const e=this.ensure(p),ready=e.moss_work>=required,rate:1|1.5=trees.some(q=>q.id!==p.id&&q.kind==='green_rain'&&q.mature_at>0&&Math.max(Math.abs(q.c-p.c),Math.abs(q.r-p.r))<=3&&(this.row(q.owner,q.id)?.moss_work??0)>=woodMossRequired(q.kind))?1.5:1;
  return {cycleId:e.moss_cycle,progressMs:e.moss_work,lastAt:e.last_at,requiredMs:required,ready,count:2,rate,nextAt:!p.mature_at||ready?null:Math.ceil(now+(required-e.moss_work)/rate)};
 }
 collectMoss(e:WoodEcologyRow){e.moss_work=0;e.moss_cycle=randomUUID();this.save(e);}
 collectSeed(e:WoodEcologyRow,now:number){e.seed_cycle=randomUUID();e.seed_ready_at=now+SEED_MS;this.save(e);}
 remove(owner:number,id:string){this.db.prepare('delete from farm_wood_ecology where owner=? and tree_id=?').run(owner,id);}
}
