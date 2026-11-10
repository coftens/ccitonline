/** Tea has a bounded daily calendar, independent of watered plot growth and orchard fruit quality. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_TEA_RULES,FARM_DAY_MS,FARM_EPOCH,farmCalendar,type GardenTeaContents,type FarmTeaView} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';
export interface TeaRow {owner:number;id:string;revision:number;c:number|null;r:number|null;pot_id:string|null;planted_at:number;mature_at:number;last_at:number;last_yield_day:number;leaf_count:number}
const day=(at:number)=>Math.max(0,Math.floor((at-FARM_EPOCH)/FARM_DAY_MS));
export const teaYieldDay=(index:number,indoor:boolean)=>index%7>=5&&(indoor||Math.floor(index%28/7)<3);
const integral=(end:number,indoor:boolean)=>{if(end<0)return 0;const n=end+1,year=indoor?8:6;let count=Math.floor(n/28)*year;for(let d=0;d<n%28;d++)if(teaYieldDay(d,indoor))count++;return count;};
export const teaYieldDays=(from:number,to:number,indoor:boolean)=>to<from?0:integral(to,indoor)-integral(from-1,indoor);
import {GardenLocationResolver} from './gardenLocations';
export class FarmingTea {
 locations!:GardenLocationResolver;
 constructor(private readonly db:DatabaseSync,private readonly game:Game){db.exec(`create table if not exists farm_tea_bushes(owner integer not null,id text not null primary key,c integer,r integer,pot_id text unique,planted_at integer not null,mature_at integer not null,last_at integer not null,last_yield_day integer not null,leaf_count integer not null default 0 check(leaf_count between 0 and 3),check((pot_id is null and c is not null and r is not null) or (pot_id is not null and c is null and r is null)));create unique index if not exists farm_tea_ground on farm_tea_bushes(owner,c,r) where pot_id is null;`);if(!(db.prepare('pragma table_info(farm_tea_bushes)').all() as {name:string}[]).some(c=>c.name==='revision'))db.exec('alter table farm_tea_bushes add column revision integer not null default 0');}
 private touchPot(owner:number,id:string){this.db.prepare('update farm_pots set revision=revision+1 where owner=? and id=?').run(owner,id);}
 row(owner:number,id:string){return this.db.prepare('select * from farm_tea_bushes where owner=? and id=?').get(owner,id) as TeaRow|undefined;}
 at(owner:number,c:number,r:number){return this.db.prepare('select * from farm_tea_bushes where owner=? and c=? and r=? and pot_id is null').get(owner,c,r) as TeaRow|undefined;}
 inPot(owner:number,id:string){return this.db.prepare('select * from farm_tea_bushes where owner=? and pot_id=?').get(owner,id) as TeaRow|undefined;}
 rows(owner:number){return this.db.prepare('select * from farm_tea_bushes where owner=? order by id').all(owner) as unknown as TeaRow[];}
 location(row:TeaRow):{c:number;r:number}{const resolved=this.locations.resolveTea(row.owner,row.id);if(!resolved||resolved.location.kind!=='farm')throw Error('Dorm tea has no farm coordinates');return {c:resolved.location.c,r:resolved.location.r};}
 private indoors(row:TeaRow){const resolved=this.locations.resolveTea(row.owner,row.id);if(!resolved)throw Error('Tea location missing');return resolved.environment==='indoor';}
 private projected(row:TeaRow,now:number){const next={...row};if(now<=row.last_at)return next;next.last_at=now;if(now<row.mature_at)return next;const start=Math.max(row.last_yield_day+1,day(row.mature_at)),today=day(now);next.leaf_count=Math.min(FARM_TEA_RULES.maxLeaves,row.leaf_count+teaYieldDays(start,today,this.indoors(row)));next.last_yield_day=Math.max(row.last_yield_day,today);return next;}
 contents(row:TeaRow,now:number):GardenTeaContents{now=Math.max(now,row.last_at);const r=this.projected(row,now),mature=now>=r.mature_at,indoor=this.indoors(r);let nextLeafAt:number|null=null;
  if(r.leaf_count<FARM_TEA_RULES.maxLeaves){if(!mature&&teaYieldDay(day(r.mature_at),indoor))nextLeafAt=r.mature_at;else{const start=mature?Math.max(day(now)+1,r.last_yield_day+1):day(r.mature_at)+1;for(let d=start;d<start+29;d++)if(teaYieldDay(d,indoor)){nextLeafAt=FARM_EPOCH+d*FARM_DAY_MS;break;}}}
  return {id:r.id,revision:r.revision,...(r.pot_id?{potId:r.pot_id}:{}),plantedAt:r.planted_at,matureAt:r.mature_at,lastYieldDay:r.last_yield_day,leafCount:r.leaf_count,stage:mature?4:Math.max(0,Math.min(3,Math.floor((now-r.planted_at)/FARM_TEA_RULES.matureMs*4))) as 0|1|2|3,status:!mature?'growing':r.leaf_count>=3?'full':teaYieldDay(farmCalendar(now).dayIndex,indoor)?'producing':'resting',nextLeafAt};
 }
 view(row:TeaRow,now:number):FarmTeaView{return {...this.contents(row,now),...this.location(row)};}
 list(owner:number,now:number){return this.rows(owner).filter(r=>!r.pot_id).map(r=>this.view(r,now));}
 advance(owner:number,now:number){let changed=false;for(const row of this.rows(owner)){const before=this.contents(row,row.last_at),next=this.projected(row,now),after=this.contents(next,now);if(next.last_at!==row.last_at)this.db.prepare('update farm_tea_bushes set last_at=?,last_yield_day=?,leaf_count=? where owner=? and id=?').run(next.last_at,next.last_yield_day,next.leaf_count,owner,row.id);changed ||= before.stage!==after.stage||before.status!==after.status||before.leafCount!==after.leafCount;}return changed;}
 plant(owner:number,c:number|null,r:number|null,potId:string|null,now:number):FarmResult{
  if(this.rows(owner).length>=FARM_TEA_RULES.maxBushes)return {toast:'本园最多128株茶丛（含盆茶）'};
  if(!this.game.take(owner,'farm_tea_sapling'))return {toast:'背包里没有茶苗'};const mature=now+FARM_TEA_RULES.matureMs;
  this.db.prepare('insert into farm_tea_bushes(owner,id,c,r,pot_id,planted_at,mature_at,last_at,last_yield_day) values(?,?,?,?,?,?,?,?,?)').run(owner,randomUUID(),c,r,potId,now,mature,now,day(mature)-1);
  if(potId)this.touchPot(owner,potId);return {changed:true,ownerChanged:owner,toast:'茶苗种下了，免浇水；6小时成熟，每季最后两天产叶'};
 }
 harvestInto(row:TeaRow,now:number,accept:(drops:{item:string;count:number}[])=>void){const next=this.projected(row,now),tea=this.contents(next,now);if(!tea.leafCount)return {toast:tea.stage<4?'茶丛还在成长':'今天没有待收茶叶；每季最后两天产叶'};accept([{item:'farm_tea_leaf',count:tea.leafCount}]);this.db.prepare('update farm_tea_bushes set last_at=?,last_yield_day=?,leaf_count=0,revision=revision+1 where owner=? and id=?').run(next.last_at,next.last_yield_day,row.owner,row.id);if(row.pot_id)this.touchPot(row.owner,row.pot_id);return {changed:true,ownerChanged:row.owner,drops:[{item:'farm_tea_leaf',count:tea.leafCount}],toast:`收得茶叶×${tea.leafCount}`};}
 harvestCore(row:TeaRow,now:number){return this.harvestInto(row,now,drops=>{for(const drop of drops)this.game.give(row.owner,drop.item,drop.count);});}
 harvest(row:TeaRow,now:number):FarmResult{const p=this.location(row),result=this.harvestCore(row,now);return {...result,...(result.changed?{effect:{tool:'harvest' as const,cells:[[p.c,p.r]] as [number,number][],item:'farm_tea_leaf',count:result.drops![0].count}}:{})};}
 move(row:TeaRow,c:number,r:number):FarmResult{if(row.pot_id)return {toast:'盆中茶请连同花盆移动'};this.db.prepare('update farm_tea_bushes set c=?,r=?,revision=revision+1 where owner=? and id=?').run(c,r,row.owner,row.id);return {changed:true,ownerChanged:row.owner,toast:'茶丛已移到新位置，成长和当日产叶记录保留'};}
 uprootCore(row:TeaRow,now:number){if(this.contents(row,now).leafCount)return {toast:'先收完茶叶，再确认移除茶丛'};this.db.prepare('delete from farm_tea_bushes where owner=? and id=?').run(row.owner,row.id);if(row.pot_id)this.touchPot(row.owner,row.pot_id);return {changed:true,ownerChanged:row.owner,toast:'茶丛已移除，不返茶苗或木材'};}
 uproot(row:TeaRow,now:number):FarmResult{const p=this.location(row),result=this.uprootCore(row,now);return {...result,...(result.changed?{effect:{tool:'axe' as const,cells:[[p.c,p.r]] as [number,number][]}}:{})};}
}
