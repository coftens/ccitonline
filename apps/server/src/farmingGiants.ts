import {soilWateredThrough} from './farmingSoil';
/** Atomic 3×3 formation and three-hit owner harvest. Farming owns the surrounding write transaction. */
import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_GIANT_RULES,FARM_PLANT_BY_ID,farmGiantKind,farmGiantCells,farmGiantContains,farmCalendar,farmFieldCell,
 type FarmGiantKind,type FarmGiantView,type FarmStack,type FarmEffect} from '@cziu/shared';
import type {Game} from './game';
import type {PlotRow} from './farmingSimulation';
import type {FarmResult} from './farming';
import {farmPlotHarvestPlan} from './farmingHarvest';
export interface GiantRow {owner:number;id:string;kind:FarmGiantKind;c:number;r:number;formed_at:number;formed_day:number;source_cycles:string;base_loot:string;bonus_loot:string;reward_xp:number;source_harvests:number;hits:number;last_hit_at:number}
type Context={occupied:ReadonlySet<string>;validate:(plots:PlotRow[],candidate:FarmGiantView)=>string|null};
const key=(c:number,r:number)=>`${c},${r}`;
const seed=(owner:number,day:number,kind:FarmGiantKind,c:number,r:number,plots:readonly Pick<PlotRow,'c'|'r'|'cycle'>[])=>`${owner}:${day}:${kind}:${c}:${r}:${plots.map(p=>`${p.c},${p.r},${p.cycle}`).join('|')}`;
export const giantFormationRoll=(owner:number,day:number,kind:FarmGiantKind,c:number,r:number,plots:readonly Pick<PlotRow,'c'|'r'|'cycle'>[])=>createHash('sha256').update(seed(owner,day,kind,c,r,plots)).digest().readUInt32BE(0)/0x100000000;
export const giantShavingRoll=(owner:number,id:string,hit:number)=>createHash('sha256').update(`giant-shaving-v1:${owner}:${id}:${hit}`).digest().readUInt32BE(0)/0x100000000;
const merge=(stacks:FarmStack[])=>{const n=new Map<string,number>();for(const s of stacks)n.set(s.item,(n.get(s.item)??0)+s.count);return [...n].map(([item,count])=>({item,count}));};
export class FarmingGiants {
 awardXp:(owner:number,xp:number,harvests?:number)=>void=(owner,xp,harvests=0)=>{this.db.prepare('update farm_accounts set xp=xp+?,harvests=harvests+? where acct=?').run(xp,harvests,owner);};
 constructor(private readonly db:DatabaseSync,private readonly game:Game){
  db.exec(`create table if not exists farm_giants(owner integer not null,id text primary key,kind text not null,c integer not null,r integer not null,formed_at integer not null,formed_day integer not null,source_cycles text not null,base_loot text not null,bonus_loot text not null,reward_xp integer not null,source_harvests integer not null,hits integer not null default 0 check(hits between 0 and 2),last_hit_at integer not null default 0,unique(owner,c,r));
   create table if not exists farm_giant_cells(owner integer not null,c integer not null,r integer not null,giant_id text not null,primary key(owner,c,r));
   create index if not exists farm_giant_cells_id on farm_giant_cells(giant_id);`);
  const columns=new Set((db.prepare('pragma table_info(farm_accounts)').all() as {name:string}[]).map(c=>c.name));
  if(!columns.has('giant_checked_day'))db.exec('alter table farm_accounts add column giant_checked_day integer not null default -1');
 }
 initialize(now:number){this.db.prepare('update farm_accounts set giant_checked_day=? where giant_checked_day<0').run(farmCalendar(now).dayIndex);}
 row(owner:number,id:string){return this.db.prepare('select * from farm_giants where owner=? and id=?').get(owner,id) as GiantRow|undefined;}
 rows(owner:number){return this.db.prepare('select * from farm_giants where owner=? order by r,c').all(owner) as unknown as GiantRow[];}
 at(owner:number,c:number,r:number){return this.db.prepare('select g.* from farm_giant_cells c join farm_giants g on g.id=c.giant_id and g.owner=c.owner where c.owner=? and c.c=? and c.r=?').get(owner,c,r) as GiantRow|undefined;}
 cells(owner:number){return this.db.prepare('select c,r from farm_giant_cells where owner=?').all(owner) as {c:number;r:number}[];}
 list(owner:number,mine=false):FarmGiantView[]{return this.rows(owner).map(r=>this.view(r,mine));}
 view(row:GiantRow,mine=false):FarmGiantView{return {id:row.id,kind:row.kind,c:row.c,r:row.r,cols:3,rows:3,formedAt:row.formed_at,hits:row.hits,requiredHits:3,...(mine?{yieldCount:[...JSON.parse(row.base_loot) as FarmStack[],...JSON.parse(row.bonus_loot) as FarmStack[]].reduce((n,s)=>n+s.count,0)}:{})};}
 /** Invoked before season withering, on the simulation's actual in-memory mature rows. */
 boundary(owner:number,plots:PlotRow[],at:number,context:Context):boolean{
  const day=farmCalendar(at).dayIndex,personal=this.db.prepare('select giant_checked_day,xp from farm_accounts where acct=?').get(owner) as {giant_checked_day:number;xp:number}|undefined;
  if(!personal||personal.giant_checked_day>=day)return false;
  this.db.prepare('update farm_accounts set giant_checked_day=? where acct=? and giant_checked_day<?').run(day,owner,day);
  const occupied=new Set([...context.occupied,...this.cells(owner).map(p=>key(p.c,p.r))]),map=new Map(plots.map(p=>[key(p.c,p.r),p]));let changed=false;
  for(const anchor of [...plots].sort((a,b)=>a.r-b.r||a.c-b.c)){
   if(!farmGiantKind(anchor.crop)||!farmFieldCell(anchor.c,anchor.r)||!farmFieldCell(anchor.c+2,anchor.r+2))continue;
   const kind=anchor.crop,c=anchor.c,r=anchor.r,source:PlotRow[]=[];let valid=true;
   for(const[x,y]of farmGiantCells({c,r})){const p=map.get(key(x,y));if(!p||p.crop!==kind||p.tutorial||p.withered_at||p.planted_at>at||p.growth_target_ms<=0||p.growth_ms<p.growth_target_ms||soilWateredThrough(p,at)<at||FARM_PLANT_BY_ID[p.crop].regrowMinutes||occupied.has(key(x,y))){valid=false;break;}source.push(p);}
   if(!valid||giantFormationRoll(owner,day,kind,c,r,source)>=FARM_GIANT_RULES.chance)continue;
   const candidate:FarmGiantView={id:randomUUID(),kind,c,r,cols:3,rows:3,formedAt:at,hits:0,requiredHits:3};
   if(context.validate(plots,candidate))continue;
   let previewXp=personal.xp,rewardXp=0;const base:FarmStack[]=[];
   for(const p of source){const plan=farmPlotHarvestPlan(p,previewXp);base.push(...plan.drops.map(({item,count})=>({item,count})));previewXp+=plan.xp;rewardXp+=plan.xp;}
   const bonus=FARM_GIANT_RULES.bonusMin+createHash('sha256').update(`bonus:${seed(owner,day,kind,c,r,source)}`).digest().readUInt32BE(0)%(FARM_GIANT_RULES.bonusMax-FARM_GIANT_RULES.bonusMin+1);
   this.db.prepare('insert into farm_giants(owner,id,kind,c,r,formed_at,formed_day,source_cycles,base_loot,bonus_loot,reward_xp,source_harvests) values(?,?,?,?,?,?,?,?,?,?,?,?)').run(owner,candidate.id,kind,c,r,at,day,JSON.stringify(source.map(p=>({c:p.c,r:p.r,cycle:p.cycle}))),JSON.stringify(merge(base)),JSON.stringify([{item:FARM_PLANT_BY_ID[kind].item,count:bonus}]),rewardXp,9);
   for(const p of source){this.db.prepare('insert into farm_giant_cells(owner,c,r,giant_id) values(?,?,?,?)').run(owner,p.c,p.r,candidate.id);occupied.add(key(p.c,p.r));
    // The original soil, moisture, fertilizer and prior harvest count are independent of the plant.
    p.crop=null;p.seed_source=null;p.planted_at=0;p.watered_at=0;p.ready_at=0;p.cycle='';p.stolen=0;p.tutorial=0;p.growth_ms=0;p.growth_target_ms=0;p.growth_at=at;p.withered_at=0;p.bird_loss=0;p.migration_shield=0;
   }
   changed=true;
  }
  return changed;
 }
 hit(row:GiantRow,now:number,hitMs:number=FARM_GIANT_RULES.hitMs,shaving=false):FarmResult{
  if(now-row.last_hit_at<hitMs)return {toast:'等这次挥斧落稳，再砍下一下'};
  const hits=row.hits+1,c=row.c+1,r=row.r+1,giant={id:row.id,kind:row.kind,c:row.c,r:row.r,hits,broken:hits>=3};
  const bonus:FarmStack[]=shaving&&giantShavingRoll(row.owner,row.id,hits)<.5?[{item:FARM_PLANT_BY_ID[row.kind].item,count:1}]:[];
  if(hits<3){for(const drop of bonus)this.game.give(row.owner,drop.item,drop.count);this.db.prepare('update farm_giants set hits=?,last_hit_at=? where owner=? and id=?').run(hits,now,row.owner,row.id);return {changed:true,ownerChanged:row.owner,effect:{tool:'axe',cells:[[c,r]],giant,...(bonus.length?{drops:bonus.map(s=>({...s,c,r}))}:{})},toast:`巨型${FARM_PLANT_BY_ID[row.kind].name} · ${hits}/3`};}
  const stacks=merge([...JSON.parse(row.base_loot) as FarmStack[],...JSON.parse(row.bonus_loot) as FarmStack[],...bonus]),drops:NonNullable<FarmEffect['drops']>=stacks.map(s=>({...s,c,r}));
  for(const s of stacks)this.game.give(row.owner,s.item,s.count);
  this.awardXp(row.owner,row.reward_xp,row.source_harvests);
  for(const[x,y]of farmGiantCells(row))this.db.prepare('update farm_plots set harvest_count=harvest_count+1 where owner=? and c=? and r=?').run(row.owner,x,y);
  this.db.prepare('delete from farm_giant_cells where owner=? and giant_id=?').run(row.owner,row.id);this.db.prepare('delete from farm_giants where owner=? and id=?').run(row.owner,row.id);
  return {changed:true,ownerChanged:row.owner,effect:{tool:'axe',cells:[[c,r]],drops,giant},toast:`收得${FARM_PLANT_BY_ID[row.kind].name}×${stacks.reduce((n,s)=>n+s.count,0)}，农耕经验 +${row.reward_xp}`};
 }
 contains(owner:number,c:number,r:number){return this.rows(owner).some(g=>farmGiantContains(g,c,r));}
}
