import {farmFacilityCells} from '@cziu/shared';
/** Bounded calendar advancement. The caller owns the surrounding SQLite transaction. */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import {
  FARM_AREA, FARM_PLANT_BY_ID, FARM_DAY_MS, FARM_DEBRIS, FARM_SEASON_DAYS,
  farmCalendar, farmDeviceCoverage,farmScarecrowProtects, farmGreenhouseCell,farmGreenhouseExteriorCell,farmTreeClearanceCells,farmRestorationCell,farmPlantNaturallyIrrigated, type FarmDebris, type FarmDebrisKind, type FarmDevice, type FarmFertilizerKind, type FarmProfession,
} from '@cziu/shared';
import {activateSoilWater,clearSoilFertilizer,soilGrowthThrough} from './farmingSoil';
import { relocateGreenhouse } from './farmingGreenhouse';

export interface FarmRow {
  acct:number;claimed:number;hoe:number;water:number;water_left:number;harvests:number;open:number;revision:number;tractor_owned:number;
  xp:number;axe:number;pickaxe:number;scythe_grade:number;giant_checked_day:number;last_simulated_at:number;rules_version:number;greenhouse_owned:number;profession:FarmProfession|null;greenhouse_version:number;
}
export interface PlotRow {
  owner:number;c:number;r:number;crop:string|null;planted_at:number;watered_at:number;ready_at:number;cycle:string;stolen:number;tutorial:number;
  growth_ms:number;growth_target_ms:number;moist_until:number;withered_at:number;harvest_count:number;bird_loss:number;fertilized:number;migration_shield:number;growth_at:number;fertilizer:FarmFertilizerKind|null;retained_water?:number;seed_source?:string|null;
}
interface DebrisRow {owner:number;c:number;r:number;kind:FarmDebrisKind;hp:number}
const key=(c:number,r:number)=>`${c},${r}`;
const hash=(value:number)=>{let n=value|0;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return (n^(n>>>16))>>>0;};

export class FarmSimulation {
  companionCells:(owner:number)=>{c:number;r:number}[]=()=>[];
  private updatePlot:StatementSync|undefined;
  onDayBoundary:(owner:number,plots:PlotRow[],at:number)=>boolean=()=>false;
  constructor(private readonly db:DatabaseSync){}

  migrate(now:number){
    const add=(table:string,definitions:Record<string,string>)=>{
      const names=new Set((this.db.prepare(`pragma table_info(${table})`).all() as {name:string}[]).map(x=>x.name));
      for(const [name,type]of Object.entries(definitions))if(!names.has(name))this.db.exec(`alter table ${table} add column ${name} ${type}`);
    };
    add('farm_accounts',{xp:'integer not null default 0',axe:'integer not null default 0',pickaxe:'integer not null default 0',last_simulated_at:'integer not null default 0',rules_version:'integer not null default 0',greenhouse_owned:'integer not null default 0',profession:'text'});
    add('farm_accounts',{greenhouse_version:'integer not null default 0',scythe_grade:'integer not null default 0'});
    add('farm_plots',{growth_ms:'real not null default 0',growth_target_ms:'real not null default 0',moist_until:'integer not null default 0',withered_at:'integer not null default 0',harvest_count:'integer not null default 0',bird_loss:'integer not null default 0',fertilized:'integer not null default 0',migration_shield:'integer not null default 0',growth_at:'integer not null default 0'});
    add('farm_plots',{fertilizer:'text',seed_source:'text',retained_water:'integer not null default 0'});
    add('farm_devices',{attachment:'text',fertilizer:'text',fertilizer_count:'integer not null default 0',scarecrow_variant:'text',scared_count:'integer not null default 0'});
    this.db.exec("update farm_plots set fertilizer='speed' where fertilized=1 and fertilizer is null");
    this.db.exec('create table if not exists farm_debris(owner integer not null,c integer not null,r integer not null,kind text not null,hp integer not null,primary key(owner,c,r))');
    for(const row of this.db.prepare('select acct from farm_accounts where rules_version<3').all() as {acct:number}[]){
      for(const p of this.plots(row.acct)){
        const crop=p.crop?FARM_PLANT_BY_ID[p.crop]:null;if(!crop)continue;
        const target=p.tutorial?45_000:crop.minutes*60_000;
        // Preserve every old minute of permanent-water growth; grant a full wet day after migration.
        const growth=p.watered_at?Math.min(target,Math.max(0,now-p.watered_at)):0;
        this.db.prepare('update farm_plots set growth_ms=?,growth_target_ms=?,moist_until=?,growth_at=?,migration_shield=1 where owner=? and c=? and r=?')
          .run(growth,target,p.watered_at?now+FARM_DAY_MS:0,now,row.acct,p.c,p.r);
      }
      this.seedDebris(row.acct,0,160);
      this.db.prepare('update farm_accounts set last_simulated_at=?,rules_version=3 where acct=?').run(now,row.acct);
    }
    for(const row of this.db.prepare('select acct from farm_accounts where greenhouse_owned=1 and greenhouse_version<1').all() as {acct:number}[]){
      relocateGreenhouse(this.db,row.acct);this.db.prepare('update farm_accounts set greenhouse_version=1,revision=revision+1 where acct=?').run(row.acct);
    }
  }

  plots(owner:number):PlotRow[]{return this.db.prepare('select * from farm_plots where owner=? order by r,c').all(owner) as unknown as PlotRow[];}
  debris(owner:number):FarmDebris[]{
    return (this.db.prepare('select * from farm_debris where owner=? order by r,c').all(owner) as unknown as DebrisRow[])
      .filter(d=>Object.hasOwn(FARM_DEBRIS,d.kind)).map(d=>({c:d.c,r:d.r,kind:d.kind,hp:d.hp,maxHp:FARM_DEBRIS[d.kind].hp,grade:FARM_DEBRIS[d.kind].grade}));
  }
  debrisAt(owner:number,c:number,r:number):FarmDebris|undefined{
    const d=this.db.prepare('select * from farm_debris where owner=? and c=? and r=?').get(owner,c,r) as DebrisRow|undefined;
    if(!d||!Object.hasOwn(FARM_DEBRIS,d.kind))return undefined;
    return {c:d.c,r:d.r,kind:d.kind,hp:d.hp,maxHp:FARM_DEBRIS[d.kind].hp,grade:FARM_DEBRIS[d.kind].grade};
  }
  seedDebris(owner:number,season:number,count:number){
    const occupied=new Set(this.plots(owner).map(p=>key(p.c,p.r)));
    for(const p of this.companionCells(owner))occupied.add(key(p.c,p.r));
    for(const p of this.db.prepare('select c,r from farm_giant_cells where owner=?').all(owner) as {c:number;r:number}[])occupied.add(key(p.c,p.r));
    for(const d of this.db.prepare('select c,r from farm_devices where owner=?').all(owner) as {c:number;r:number}[])occupied.add(key(d.c,d.r));
    for(const d of this.db.prepare('select c,r,kind from farm_facilities where owner=?').all(owner) as {c:number;r:number;kind:string}[])for(const[c,r]of farmFacilityCells(d))occupied.add(key(c,r));
    for(const table of ['farm_pots','farm_tea_bushes','farm_wood_trees','farm_decorations','farm_flooring'])if(this.db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table))for(const d of this.db.prepare(`select c,r from ${table} where owner=? and c is not null${table==='farm_pots'?" and location_kind='farm'":""}`).all(owner) as {c:number;r:number}[])occupied.add(key(d.c,d.r));
    for(const table of ['farm_trees','farm_wood_trees'])if(this.db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table))for(const t of this.db.prepare(`select c,r,mature_at from ${table} where owner=?`).all(owner) as {c:number;r:number;mature_at:number}[]){
      for(const [c,r]of t.mature_at?[[t.c,t.r]]:farmTreeClearanceCells(t.c,t.r))occupied.add(key(c,r));
    }
    const greenhouse=!!(this.db.prepare('select greenhouse_owned from farm_accounts where acct=?').get(owner) as {greenhouse_owned:number}|undefined)?.greenhouse_owned;
    const reserved=!!(this.db.prepare("select 1 from sqlite_master where type='table' and name='farm_restoration'").get()&&(this.db.prepare('select reserved from farm_restoration where owner=?').get(owner) as {reserved:number}|undefined)?.reserved);
    const existing=this.debris(owner);for(const d of existing)occupied.add(key(d.c,d.r));
    const kinds:FarmDebrisKind[]=['weed','weed','branch','branch','stone','stone','ore','ore','boulder','stump'];
    let added=0;
    for(let i=0;i<2000&&added<Math.min(count,240-existing.length);i++){
      const h=hash(owner*997+season*7919+i*101+71),c=2+h%(FARM_AREA.cols-4),r=2+hash(h)%(FARM_AREA.rows-4);
      if(occupied.has(key(c,r))||reserved&&farmRestorationCell(c,r)||greenhouse&&farmGreenhouseExteriorCell(c,r)||Math.hypot(c-51,r-48)<7||c>=49&&c<=53)continue;
      const kind=kinds[hash(h+13)%kinds.length];
      this.db.prepare('insert into farm_debris(owner,c,r,kind,hp) values(?,?,?,?,?)').run(owner,c,r,kind,FARM_DEBRIS[kind].hp);
      occupied.add(key(c,r));added++;
    }
  }
  save(p:PlotRow){
    (this.updatePlot??=this.db.prepare(`update farm_plots set crop=?,planted_at=?,watered_at=?,ready_at=?,cycle=?,stolen=?,tutorial=?,growth_ms=?,growth_target_ms=?,moist_until=?,withered_at=?,harvest_count=?,bird_loss=?,fertilized=?,migration_shield=?,growth_at=?,fertilizer=?,retained_water=?,seed_source=? where owner=? and c=? and r=?`))
      .run(p.crop,p.planted_at,p.watered_at,p.ready_at,p.cycle,p.stolen,p.tutorial,p.growth_ms,p.growth_target_ms,p.moist_until,p.withered_at,p.harvest_count,p.bird_loss,p.fertilized,p.migration_shield,p.growth_at,p.fertilizer,p.retained_water??0,p.seed_source??null,p.owner,p.c,p.r);
  }
  /** Exact in-day advancement of only a touched cell. Global advancement handles day/season events first. */
  settle(p:PlotRow,at:number,globalCursor:number){
    if(!p.crop||p.withered_at||p.growth_ms>=p.growth_target_ms)return;
    const from=Math.max(globalCursor,p.growth_at,p.planted_at,p.watered_at),wet=Math.max(0,soilGrowthThrough(p,at)-from);
    const remaining=Math.max(0,p.growth_target_ms-p.growth_ms);
    if(wet>=remaining&&remaining>0)p.ready_at=from+remaining;
    p.growth_ms=Math.min(p.growth_target_ms,p.growth_ms+wet);p.growth_at=at;this.predict(p,at);this.save(p);
  }
  predict(p:PlotRow,at:number){
    if(!p.crop||p.withered_at){p.ready_at=0;return;}
    const remaining=Math.max(0,p.growth_target_ms-p.growth_ms);
    if(!remaining){if(!p.ready_at||p.ready_at>at)p.ready_at=at;return;}
    p.ready_at=soilGrowthThrough(p,at+remaining)-at>=remaining?at+remaining:0;
  }

  advance(owner:number,now:number):boolean{
    const row=this.db.prepare('select * from farm_accounts where acct=?').get(owner) as FarmRow|undefined;
    if(!row||now<=row.last_simulated_at)return false;
    const plots=this.plots(owner),devices=this.db.prepare('select id,kind,c,r,attachment,scarecrow_variant as scarecrowVariant,scared_count as scaredCount from farm_devices where owner=?').all(owner) as unknown as FarmDevice[];
    const covered=(p:PlotRow)=>!!row.greenhouse_owned&&farmGreenhouseCell(p.c,p.r);
    const irrigated=new Set<string>(),scarecrows=devices.filter(d=>d.kind==='scarecrow');
    for(const d of devices)if(d.kind!=='scarecrow')for(const[c,r]of farmDeviceCoverage(d))irrigated.add(key(c,r));
    let cursor=row.last_simulated_at,changed=false,steps=0;
    const snapshot=new Map(plots.map(p=>[key(p.c,p.r),JSON.stringify(p)]));
    const water=(at:number)=>{
      const cal=farmCalendar(at);
      for(const p of plots)if(!p.withered_at&&(!p.crop||FARM_PLANT_BY_ID[p.crop]?.waterRequirement!=='none')&&(farmPlantNaturallyIrrigated(p.crop?FARM_PLANT_BY_ID[p.crop]:null,{space:covered(p)?'greenhouse':'field',medium:'ground',c:p.c,r:p.r})||cal.weather==='rain'&&!covered(p)||irrigated.has(key(p.c,p.r)))){
        p.moist_until=Math.max(p.moist_until,cal.nextDayAt);
        activateSoilWater(p,at);if(p.crop&&!p.watered_at)p.watered_at=at;
      }
    };
    while(cursor<now&&steps++<FARM_SEASON_DAYS*8){
      const cal=farmCalendar(cursor),end=Math.min(now,cal.nextDayAt);
      water(cursor);
      for(const p of plots){
        if(!p.crop||p.withered_at)continue;
        const from=Math.max(cursor,p.growth_at,p.planted_at,p.watered_at),wet=Math.max(0,soilGrowthThrough(p,end)-from),remaining=Math.max(0,p.growth_target_ms-p.growth_ms);
        if(wet>=remaining&&remaining>0)p.ready_at=from+remaining;
        p.growth_ms=Math.min(p.growth_target_ms,p.growth_ms+wet);
        if(wet>0&&remaining>0)p.growth_at=Math.max(p.growth_at,end);
      }
      cursor=end;
      if(end===cal.nextDayAt){
        changed=this.onDayBoundary(owner,plots,end)||changed;
        const next=farmCalendar(end);
        if(next.season!==cal.season){
          for(const p of plots){
            if(!covered(p)&&!(p.crop&&!p.withered_at&&FARM_PLANT_BY_ID[p.crop]?.seasons.includes(next.season)))clearSoilFertilizer(p);
            if(p.migration_shield){p.migration_shield=0;continue;}
            if(p.crop&&!p.withered_at&&!p.tutorial&&!covered(p)&&!FARM_PLANT_BY_ID[p.crop]?.seasons.includes(next.season)){p.withered_at=end;p.ready_at=0;}
          }
          this.seedDebris(owner,Math.floor(next.dayIndex/FARM_SEASON_DAYS),12);changed=true;
        }
        const living=plots.filter(p=>p.crop&&!FARM_PLANT_BY_ID[p.crop]?.birdImmune&&!p.withered_at&&!p.tutorial&&!covered(p));
        if(living.length>=16){
          const candidates=living.filter(p=>p.bird_loss<1&&p.stolen+p.bird_loss<Math.floor(FARM_PLANT_BY_ID[p.crop!].yield*.2));
          if(candidates.length){const p=candidates[hash(owner*997+next.dayIndex*11)%candidates.length],guards=scarecrows.filter(d=>farmScarecrowProtects(d,p.c,p.r));if(guards.length){const winner=[...guards].sort((a,b)=>((a.c-p.c)**2+(a.r-p.r)**2)-((b.c-p.c)**2+(b.r-p.r)**2)||(a.id<b.id?-1:a.id>b.id?1:0))[0];winner.scaredCount=(winner.scaredCount??0)+1;this.db.prepare('update farm_devices set scared_count=scared_count+1 where owner=? and id=?').run(owner,winner.id);changed=true;}else p.bird_loss++;}
        }
        water(cursor);
      }
    }
    // Two bounded cycles handle every seasonal crop. All-season plants keep only their current batch.
    if(cursor<now){
      for(const p of plots){
        const survives=covered(p)||!!p.crop&&FARM_PLANT_BY_ID[p.crop]?.seasons.length===4;
        if(survives&&p.crop&&!p.withered_at){const from=Math.max(cursor,p.growth_at,p.planted_at,p.watered_at),wet=Math.max(0,soilGrowthThrough(p,now)-from),remaining=Math.max(0,p.growth_target_ms-p.growth_ms);if(wet>=remaining&&remaining>0)p.ready_at=from+remaining;p.growth_ms=Math.min(p.growth_target_ms,p.growth_ms+wet);p.growth_at=now;}
        if(!covered(p)&&!survives)clearSoilFertilizer(p);p.migration_shield=0;
        if(p.crop&&!p.tutorial&&!survives&&!p.withered_at){p.withered_at=cursor;p.ready_at=0;}
      }
      this.seedDebris(owner,Math.floor(farmCalendar(now).dayIndex/FARM_SEASON_DAYS),12);cursor=now;water(now);changed=true;
    }
    for(const p of plots){
      this.predict(p,now);
      if(snapshot.get(key(p.c,p.r))!==JSON.stringify(p)){this.save(p);changed=true;}
    }
    this.db.prepare('update farm_accounts set last_simulated_at=?,revision=revision+? where acct=?').run(now,changed?1:0,owner);
    return changed;
  }
}
