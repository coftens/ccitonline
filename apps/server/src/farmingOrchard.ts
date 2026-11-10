import {farmFacilityCells} from '@cziu/shared';
/** Persistent orchard state. Farming owns transactions, reach, permissions and surrounding occupancy changes. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_FRUIT_TREES,FARM_ORCHARD_RULES,FARM_DAY_MS,FARM_SEASON_DAYS,FARM_EPOCH,FARM_SEASONS,
  farmCalendar,farmCellSpace,farmTreePlacementProblem,farmTreeClearanceCells,farmFruitQuality,farmQualityItem,farmSaplingIdentity,farmSaplingItem,farmSaplingMultiplier,farmFruitReturnQuality,
  type FarmFruitKind,type FarmFruitTree,type FarmTreePlacementView,type FarmSeason,type FarmQuality} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';

export interface OrchardRow {owner:number;id:string;kind:FarmFruitKind;c:number;r:number;growth_ms:number;last_at:number;mature_at:number;blocked:number;fruit_count:number;fruit_progress_ms:number;revision:number;sapling_quality:FarmQuality;quality_age_ms:number}
const seasonMs=FARM_DAY_MS*FARM_SEASON_DAYS,yearMs=seasonMs*4;
const integral=(at:number,season:FarmSeason)=>{
  const offset=at-FARM_EPOCH,index=FARM_SEASONS.indexOf(season);
  if(offset<0)return index===0?offset:0;
  return Math.floor(offset/yearMs)*seasonMs+Math.max(0,Math.min(seasonMs,offset%yearMs-index*seasonMs));
};
export const orchardSeasonElapsed=(from:number,to:number,season:FarmSeason)=>Math.max(0,integral(to,season)-integral(from,season));
const key=(c:number,r:number)=>`${c},${r}`;

export class FarmingOrchard {
  constructor(private readonly db:DatabaseSync,private readonly game:Game){
    db.exec(`create table if not exists farm_trees(owner integer not null,id text not null unique,kind text not null,c integer not null,r integer not null,
      growth_ms real not null default 0,last_at integer not null,mature_at integer not null default 0,blocked integer not null default 0,
      fruit_count integer not null default 0,fruit_progress_ms real not null default 0,primary key(owner,c,r))`);
    if(!(db.prepare('pragma table_info(farm_trees)').all() as {name:string}[]).some(c=>c.name==='revision'))db.exec('alter table farm_trees add column revision integer not null default 1');
    const columns=new Set((db.prepare('pragma table_info(farm_trees)').all() as {name:string}[]).map(c=>c.name));
    // Migrate only once, at the existing settlement timestamp; normal projection adds later elapsed age.
    db.exec('savepoint orchard_quality_migration');try{
      if(!columns.has('sapling_quality'))db.exec("alter table farm_trees add column sapling_quality text not null default 'normal'");
      if(!columns.has('quality_age_ms')){db.exec('alter table farm_trees add column quality_age_ms real not null default 0');db.exec('update farm_trees set quality_age_ms=case when mature_at>0 then max(0,last_at-mature_at) else 0 end');}
      db.exec('release orchard_quality_migration');
    }catch(error){db.exec('rollback to orchard_quality_migration');db.exec('release orchard_quality_migration');throw error;}
  }
  at(owner:number,c:number,r:number){return this.db.prepare('select * from farm_trees where owner=? and c=? and r=?').get(owner,c,r) as OrchardRow|undefined;}
  rows(owner:number){return this.db.prepare('select * from farm_trees where owner=? order by r,c').all(owner) as unknown as OrchardRow[];}
  row(owner:number,id:string){return this.db.prepare('select * from farm_trees where owner=? and id=?').get(owner,id) as OrchardRow|undefined;}
  settle(row:OrchardRow,now:number){Object.assign(row,this.projected(row,now));this.save(row);}
  move(row:OrchardRow,c:number,r:number){this.db.prepare('update farm_trees set c=?,r=?,revision=revision+1 where owner=? and id=?').run(c,r,row.owner,row.id);}
  private projected(row:OrchardRow,now:number):OrchardRow {
    const result={...row};if(now<=row.last_at)return result;
    let fruitFrom=row.last_at;const rate=farmSaplingMultiplier(row.sapling_quality);
    if(!row.mature_at){
      if(row.blocked){result.last_at=now;return result;}
      const need=Math.ceil(Math.max(0,FARM_ORCHARD_RULES.matureMs-row.growth_ms)/rate),elapsed=now-row.last_at;
      result.growth_ms=Math.min(FARM_ORCHARD_RULES.matureMs,row.growth_ms+elapsed*rate);
      if(elapsed<need){result.last_at=now;return result;}
      result.mature_at=row.last_at+need;result.blocked=0;fruitFrom=result.mature_at;
    }
    result.quality_age_ms=row.quality_age_ms+Math.max(0,now-fruitFrom)*rate;
    if(result.fruit_count<FARM_ORCHARD_RULES.maxFruit){
      const elapsed=farmCellSpace(row.c,row.r)==='greenhouse'?now-fruitFrom:orchardSeasonElapsed(fruitFrom,now,FARM_FRUIT_TREES[row.kind].season);
      const total=result.fruit_progress_ms+Math.max(0,elapsed),earned=Math.floor(total/FARM_ORCHARD_RULES.fruitMs);
      result.fruit_count=Math.min(FARM_ORCHARD_RULES.maxFruit,result.fruit_count+earned);
      result.fruit_progress_ms=result.fruit_count>=FARM_ORCHARD_RULES.maxFruit?0:total%FARM_ORCHARD_RULES.fruitMs;
    }else result.fruit_progress_ms=0;
    result.last_at=now;return result;
  }
  private save(row:OrchardRow){this.db.prepare('update farm_trees set growth_ms=?,last_at=?,mature_at=?,blocked=?,fruit_count=?,fruit_progress_ms=?,quality_age_ms=? where owner=? and id=?')
    .run(row.growth_ms,row.last_at,row.mature_at,row.blocked,row.fruit_count,row.fruit_progress_ms,row.quality_age_ms,row.owner,row.id);}
  private state(row:OrchardRow,now:number):FarmFruitTree {
    const r=this.projected(row,now),at=r.last_at,mature=!!r.mature_at,rate=farmSaplingMultiplier(r.sapling_quality),quality=farmFruitQuality(mature?r.quality_age_ms:0),returnQuality=farmFruitReturnQuality(r.sapling_quality,quality),season=FARM_FRUIT_TREES[r.kind].season,fruiting=farmCellSpace(r.c,r.r)==='greenhouse'||farmCalendar(at).season===season;
    let nextFruitAt:number|null=null;
    if(mature&&fruiting&&r.fruit_count<FARM_ORCHARD_RULES.maxFruit){
      const remaining=FARM_ORCHARD_RULES.fruitMs-r.fruit_progress_ms;
      nextFruitAt=at+remaining;
      if(farmCellSpace(r.c,r.r)==='field'){
        const boundary=farmCalendar(at).nextSeasonAt;
        if(nextFruitAt>boundary)nextFruitAt+=yearMs-seasonMs;
      }
    }
    return {id:r.id,kind:r.kind,c:r.c,r:r.r,revision:r.revision,growthMs:r.growth_ms,stage:mature?4:Math.max(0,Math.min(3,Math.floor(r.growth_ms/FARM_ORCHARD_RULES.matureMs*4))) as 0|1|2|3,
      blocked:!mature&&!!r.blocked,matureAt:mature?r.mature_at:null,fruitCount:r.fruit_count,fruitProgressMs:r.fruit_progress_ms,nextFruitAt,
      saplingQuality:r.sapling_quality,growthRate:rate,qualityAgeMs:r.quality_age_ms,returnQuality,returnSapling:farmSaplingItem(r.kind,returnQuality),matureExpectedAt:mature||r.blocked?null:at+Math.ceil((FARM_ORCHARD_RULES.matureMs-r.growth_ms)/rate),nextQualityAt:!mature||quality==='iridium'?null:at+Math.ceil((FARM_ORCHARD_RULES.qualityAgeMs*(Math.floor(r.quality_age_ms/FARM_ORCHARD_RULES.qualityAgeMs)+1)-r.quality_age_ms)/rate),
      quality,status:!mature?r.blocked?'blocked':'growing':r.fruit_count>=FARM_ORCHARD_RULES.maxFruit?'full':fruiting?'fruiting':'out_of_season'};
  }
  list(owner:number,now:number){return this.rows(owner).map(row=>this.state(row,now));}
  advance(owner:number,now:number){
    let changed=false;
    for(const row of this.rows(owner)){
      const before=this.state(row,row.last_at),next=this.projected(row,now),after=this.state(next,now);
      if(next.last_at!==row.last_at)this.save(next);
      if(before.stage!==after.stage||before.fruitCount!==after.fruitCount||before.quality!==after.quality||before.status!==after.status)changed=true;
    }
    return changed;
  }
  refreshBlocked(owner:number){
    const rows=this.rows(owner);if(!rows.length)return false;
    const occupied=new Set<string>();
    for(const f of this.db.prepare('select c,r,kind from farm_facilities where owner=?').all(owner) as {c:number;r:number;kind:string}[])for(const[c,r]of farmFacilityCells(f))occupied.add(key(c,r));
    for(const table of ['farm_devices','farm_debris','farm_giant_cells'])for(const p of this.db.prepare(`select c,r from ${table} where owner=?`).all(owner) as {c:number;r:number}[])occupied.add(key(p.c,p.r));
    for(const p of this.db.prepare('select c,r from farm_plots where owner=? and crop is not null').all(owner) as {c:number;r:number}[])occupied.add(key(p.c,p.r));
    for(const table of ['farm_decorations','farm_flooring'])if(this.db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table))for(const p of this.db.prepare(`select c,r from ${table} where owner=?`).all(owner) as {c:number;r:number}[])occupied.add(key(p.c,p.r));
    for(const table of ['farm_pots','farm_tea_bushes','farm_wood_trees'])for(const p of this.db.prepare(`select c,r from ${table} where owner=? and c is not null${table==='farm_pots'?" and location_kind='farm'":""}`).all(owner) as {c:number;r:number}[])occupied.add(key(p.c,p.r));
    let changed=false;
    for(const row of rows){
      const blocked=!row.mature_at&&(farmTreeClearanceCells(row.c,row.r).some(([c,r])=>occupied.has(key(c,r)))||rows.some(t=>t.id!==row.id&&farmCellSpace(t.c,t.r)===farmCellSpace(row.c,row.r)&&Math.abs(t.c-row.c)<=2&&Math.abs(t.r-row.r)<=2));
      if(Number(blocked)!==row.blocked){this.db.prepare('update farm_trees set blocked=? where owner=? and id=?').run(Number(blocked),owner,row.id);changed=true;}
    }
    return changed;
  }
  buy(acct:number,kind:FarmFruitKind,quantity:number,level:number):FarmResult {
    if(typeof kind!=='string'||!Object.hasOwn(FARM_FRUIT_TREES,kind)||!Number.isSafeInteger(quantity)||quantity<1||quantity>5)return {toast:'请选择有效树苗和1–5的整数数量'};
    const def=FARM_FRUIT_TREES[kind];if(def.exchangeOnly)return {toast:'这种树苗需要到育苗柜用材料交换'};if(level<def.level)return {toast:`农耕${def.level}级解锁果树苗`};
    if(!this.game.spend(acct,def.price*quantity))return {toast:`购买需要${def.price*quantity}校园币`};
    this.game.give(acct,def.sapling,quantity);return {changed:true,toast:`${def.treeName}苗×${quantity}已放入背包`};
  }
  plant(acct:number,kind:FarmFruitKind,c:number,r:number,view:FarmTreePlacementView,now:number,item:unknown):FarmResult {
    if(typeof kind!=='string'||!Object.hasOwn(FARM_FRUIT_TREES,kind))return {toast:'请选择有效果树苗'};
    const source=farmSaplingIdentity(item);if(!source||source.kind!==kind)return {toast:'请从背包选择这棵果树的准确品质树苗'};
    const error=farmTreePlacementProblem(view,c,r);if(error)return {toast:error};
    if(this.rows(acct).length>=FARM_ORCHARD_RULES.maxTrees)return {toast:`每个菜园最多${FARM_ORCHARD_RULES.maxTrees}棵果树`};
    const def=FARM_FRUIT_TREES[kind],exact=farmSaplingItem(kind,source.quality);if(!this.game.take(acct,exact))return {toast:'背包里没有所选品质的这种树苗'};
    this.db.prepare('insert into farm_trees(owner,id,kind,c,r,last_at,sapling_quality) values(?,?,?,?,?,?,?)').run(acct,randomUUID(),kind,c,r,now,source.quality);
    return {changed:true,ownerChanged:acct,effect:{tool:'seed',cells:[[c,r]],item:exact,count:1},toast:`${def.treeName}已种下，不用浇水；幼树周围八格请保持空旷`};
  }
  harvest(acct:number,row:OrchardRow,now:number):FarmResult {
    const state=this.state(row,now);if(!state.fruitCount)return {toast:!state.matureAt?'果树还在成长':state.status==='out_of_season'?'当前不是这棵树的结果季节':'果实还在生长'};
    this.settle(row,now);
    const def=FARM_FRUIT_TREES[row.kind],item=farmQualityItem(def.fruit,state.quality);
    this.game.give(acct,item,state.fruitCount);
    this.db.prepare('update farm_trees set fruit_count=0,fruit_progress_ms=0,last_at=?,revision=revision+1 where owner=? and id=?').run(Math.max(now,row.last_at),acct,row.id);
    return {changed:true,ownerChanged:acct,effect:{tool:'harvest',cells:[[row.c,row.r]],item,count:state.fruitCount},toast:`收得${def.name}×${state.fruitCount}，下批果实重新计时`};
  }
  uproot(acct:number,row:OrchardRow,now:number,id:unknown,revision:unknown,confirm:unknown):FarmResult {
    if(id!==row.id||revision!==row.revision||confirm!==true)return {toast:'请重新选择这棵树并确认收存；成长与果龄会重新开始'};
    const state=this.state(row,now);if(state.fruitCount)return {toast:'先收完树上的果实，再移回树苗'};
    const deleted=this.db.prepare('delete from farm_trees where owner=? and id=? and revision=?').run(acct,row.id,row.revision);if(deleted.changes!==1)throw Error('Fruit tree changed');this.game.give(acct,state.returnSapling);
    return {changed:true,ownerChanged:acct,toast:`已收回${state.returnQuality==='normal'?'普通':state.returnQuality==='silver'?'银星':state.returnQuality==='gold'?'金星':'铱星'}树苗，重新种植后成长和有效果龄从头开始`};
  }
}
