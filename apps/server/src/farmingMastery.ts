/** Tool adjustments and single-skill half-point mastery; callers own gameplay transactions. */
import type {DatabaseSync} from 'node:sqlite';
import {FARM_MASTERY_RULES,FARM_ENCHANTMENTS,FARM_ENCHANTMENT_COST,farmMasteryHalfGain,type FarmMasteryState,type FarmMasteryMilestone,type FarmEnchantmentState,type FarmEnchantment,type FarmUpgradeTool} from '@cziu/shared';
import type {Game} from './game';import type {FarmResult} from './farming';
interface MasteryRow {owner:number;version:number;half_points:number;legacy_half_points:number;claimed:string}
export class FarmingMastery {
 constructor(private readonly db:DatabaseSync,private readonly game:Game){db.exec(`create table if not exists farm_mastery(owner integer primary key,version integer not null,half_points integer not null check(half_points>=0),legacy_half_points integer not null check(legacy_half_points>=0),claimed text not null default '[]');
 create table if not exists farm_tool_enchantments(owner integer not null,tool text not null check(tool in ('hoe','water','axe','pickaxe')),effect text check(effect in ('swift','powerful','shaving','reaching','bottomless')),revision integer not null default 0 check(revision>=0),primary key(owner,tool));`);}
 private xp(owner:number){return (this.db.prepare('select xp from farm_accounts where acct=?').get(owner) as {xp:number}|undefined)?.xp??0;}
 private ensure(owner:number):MasteryRow {
  const row=this.db.prepare('select * from farm_mastery where owner=?').get(owner) as MasteryRow|undefined;if(row){if(row.version!==1)throw Error('Unknown mastery schema version');return row;}
  const xp=this.xp(owner);if(!Number.isSafeInteger(xp)||xp<0)throw Error('Invalid stored farming XP');const legacy=Math.max(0,xp-FARM_MASTERY_RULES.levelTenXp);
  this.db.prepare("insert into farm_mastery(owner,version,half_points,legacy_half_points,claimed) values(?,1,?,?, '[]')").run(owner,legacy,legacy);return {owner,version:1,half_points:legacy,legacy_half_points:legacy,claimed:'[]'};
 }
 state(owner:number):FarmMasteryState {const row=this.ensure(owner),points=row.half_points/2,totalXp=this.xp(owner),claimed=JSON.parse(row.claimed) as FarmMasteryMilestone[];return {version:1,halfPoints:row.half_points,legacyHalfPoints:row.legacy_half_points,points,totalXp,claimed,available:FARM_MASTERY_RULES.milestones.filter(p=>points>=p&&!claimed.includes(p)),harvesterUnlocked:totalXp>=FARM_MASTERY_RULES.harvesterXp};}
 /** All five genuine owner XP sources call before their original XP mutation; automatic sinks never call this. */
 award(owner:number,xp:number,harvests=0){
  if(!Number.isSafeInteger(xp)||xp<0||!Number.isSafeInteger(harvests)||harvests<0)throw Error('Invalid farming XP award');this.ensure(owner);const before=this.xp(owner),gain=farmMasteryHalfGain(before,xp);
  if(!Number.isSafeInteger(before+xp))throw Error('Farming XP overflow');
  const changed=this.db.prepare('update farm_accounts set xp=xp+?,harvests=harvests+? where acct=?').run(xp,harvests,owner);if(changed.changes!==1)throw Error('Farming account missing');
  this.db.prepare('update farm_mastery set half_points=half_points+? where owner=?').run(gain,owner);
 }
 claim(owner:number,milestone:unknown):FarmResult{if(!FARM_MASTERY_RULES.milestones.includes(milestone as FarmMasteryMilestone))return {toast:'请选择有效精通里程碑'};const value=milestone as FarmMasteryMilestone,state=this.state(owner);if(state.points<value)return {toast:'精通进度尚未达到这个里程碑'};if(state.claimed.includes(value))return {toast:'这个里程碑已经领取'};this.db.prepare('update farm_mastery set claimed=? where owner=?').run(JSON.stringify([...state.claimed,value].sort((a,b)=>a-b)),owner);return {changed:true,ownerChanged:owner,toast:value===5000?'收获助手资格已记录，达到门槛时已可装配':`已记录${value}点精通，工具效果可在工坊直接选择`};}
 tools(owner:number):FarmEnchantmentState{
  const state:FarmEnchantmentState={hoe:{effect:null,revision:0},water:{effect:null,revision:0},axe:{effect:null,revision:0},pickaxe:{effect:null,revision:0}};
  const rows=this.db.prepare('select tool,effect,revision from farm_tool_enchantments where owner=?').all(owner) as unknown as {tool:FarmUpgradeTool;effect:FarmEnchantment|null;revision:number}[];
  for(const row of rows){if(!Object.hasOwn(state,row.tool)||row.effect&&!FARM_ENCHANTMENTS[row.effect]?.tools.includes(row.tool))throw Error('Invalid persisted tool adjustment');state[row.tool]={effect:row.effect,revision:row.revision};}return state;
 }
 effect(owner:number,tool:FarmUpgradeTool){return this.tools(owner)[tool].effect;}
 revisionProblem(owner:number,tool:FarmUpgradeTool,revision:unknown):string|null{const current=this.tools(owner)[tool].revision;return current===0&&revision===undefined||Number.isSafeInteger(revision)&&revision===current?null:'农具调校已变化，请重新选择工具再操作';}
 upgrade(owner:number,tool:FarmUpgradeTool){this.db.prepare('update farm_tool_enchantments set revision=revision+1 where owner=? and tool=?').run(owner,tool);}
 install(owner:number,tool:unknown,effect:unknown,expectedRevision:unknown,expectedGrade:unknown,grade:number):FarmResult{
  if(typeof tool!=='string'||!['hoe','water','axe','pickaxe'].includes(tool))return {toast:'只有锄头、水壶、斧头和镐可以调校'};const selected=tool as FarmUpgradeTool;
  if(!Number.isSafeInteger(expectedGrade)||expectedGrade!==grade)return {toast:'工具金属档已变化，请刷新'};const current=this.tools(owner)[selected];
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision!==current.revision)return {toast:'工具效果已变化，请刷新'};
  if(effect!==null&&(typeof effect!=='string'||!Object.hasOwn(FARM_ENCHANTMENTS,effect)))return {toast:'请选择有效工具效果'};
  const chosen=effect as FarmEnchantment|null;if(chosen===current.effect)return {toast:'这把工具已经是这个效果'};
  if(chosen){const definition=FARM_ENCHANTMENTS[chosen];if(!definition.tools.includes(selected))return {toast:'这种效果不适用于这件工具'};
   if(this.state(owner).points<definition.points)return {toast:`达到${definition.points}点精通后可以选择${definition.name}`};if(chosen==='reaching'&&grade!==4)return {toast:'广域只可装在铱制锄头或水壶上'};
   for(const[item,count]of Object.entries(FARM_ENCHANTMENT_COST.materials))if(this.game.count(owner,item)<count)return {toast:'调校材料不足，需要精炼石英2、金锭1'};
   if(!this.game.spend(owner,FARM_ENCHANTMENT_COST.coins))return {toast:'调校需要30校园币'};for(const[item,count]of Object.entries(FARM_ENCHANTMENT_COST.materials))if(!this.game.take(owner,item,count))throw Error('Tool adjustment materials changed');
  }
  this.db.prepare('insert into farm_tool_enchantments(owner,tool,effect,revision) values(?,?,?,?) on conflict(owner,tool) do update set effect=excluded.effect,revision=excluded.revision').run(owner,selected,chosen,current.revision+1);
  return {changed:true,ownerChanged:owner,toast:chosen?`${FARM_ENCHANTMENTS[chosen].name}已装配，金属档和剩余水量保留`:'效果已移除，没有返还调校材料'};
 }
}
