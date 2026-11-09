import {FARM_CROPS,type CropDef,type FarmSeason} from './farmCrops';
import {FARM_WILD_PLANTS} from './farmForage';
import type {ItemDef} from './play';
export type FarmSeedGroupId='mixed'|'mixedflower'|'wild_spring'|'wild_summer'|'wild_autumn'|'wild_winter';
export interface FarmSeedGroupDef {id:FarmSeedGroupId;item:string;name:string;price:number;level:number;season?:FarmSeason;wild:boolean;inputs?:Record<string,number>}
export const FARM_SEED_GROUPS:readonly FarmSeedGroupDef[]=[{id:'mixed',item:'seed_mixed',name:'混合种子',price:1,level:0,wild:false},{id:'mixedflower',item:'seed_mixedflower',name:'混合花种',price:2,level:2,wild:false},...(['spring','summer','autumn','winter'] as const).map((season,i)=>({id:`wild_${season}` as FarmSeedGroupId,item:`seed_wild_${season}`,name:['春季野生种','夏季野生种','秋季野生种','冬季野生种'][i],price:2,level:2,season,wild:true,inputs:Object.fromEntries(FARM_WILD_PLANTS.filter(c=>c.seasons.includes(season)).map(c=>[c.item,1]))}))];
export const FARM_SEED_GROUP_BY_ID:Record<string,FarmSeedGroupDef>=Object.fromEntries(FARM_SEED_GROUPS.map(g=>[g.id,g]));
export const FARM_PLANTS:readonly CropDef[]=[...FARM_CROPS,...FARM_WILD_PLANTS];
export const FARM_PLANT_BY_ID:Record<string,CropDef>=Object.fromEntries(FARM_PLANTS.map(c=>[c.id,c]));
export const farmSeedGroupForItem=(item:string)=>FARM_SEED_GROUPS.find(g=>g.item===item)??null;
export function farmSeedGroupProblem(group:string,season:FarmSeason,indoors:boolean):string|null{const g=Object.hasOwn(FARM_SEED_GROUP_BY_ID,group)?FARM_SEED_GROUP_BY_ID[group]:null;if(!g)return '请选择有效种包';if(g.wild&&!indoors&&g.season!==season)return '这袋野生种只适合对应露天季节，温室可全年种';if(!g.wild&&!indoors&&season==='winter')return '冬季露天不能播混合种，温室里可以种';return null;}
export function farmSeedGroupPool(group:string,season:FarmSeason,indoors:boolean):{crop:string;weight:number}[]{
 if(farmSeedGroupProblem(group,season,indoors))return [];const g=FARM_SEED_GROUP_BY_ID[group];if(g.wild)return FARM_WILD_PLANTS.filter(c=>c.seasons.includes(g.season!)).map(c=>({crop:c.id,weight:1}));
 const pools:Record<FarmSeason,string[]>=group==='mixed'?{spring:['cauliflower','parsnip','parsnip','potato'],summer:['corn','hotpepper','wheat'],autumn:['artichoke','corn','eggplant','pumpkin'],winter:['cauliflower','parsnip','potato','corn','hotpepper','wheat','artichoke','eggplant','pumpkin']}:{spring:['tulip','bluejazz'],summer:['sunflower','summerspangle','poppy'],autumn:['sunflower','fairyrose'],winter:['tulip','bluejazz','sunflower','summerspangle','poppy','fairyrose']};
 const counts=new Map<string,number>();for(const c of pools[season])counts.set(c,(counts.get(c)??0)+1);return [...counts].map(([crop,weight])=>({crop,weight}));
}
export function farmSeedGroupPick(group:string,season:FarmSeason,indoors:boolean,slot:number):string|null{const pool=farmSeedGroupPool(group,season,indoors),total=pool.reduce((n,p)=>n+p.weight,0);if(!Number.isInteger(slot)||slot<0||slot>=total)return null;for(const p of pool){if(slot<p.weight)return p.crop;slot-=p.weight;}return null;}
export type FarmSeedGroupMsg={t:'farm';op:'seed-group-buy';group:FarmSeedGroupId;quantity:number;rid:string}|{t:'farm';op:'seed-group-craft';group:FarmSeedGroupId;expectedInputs:Record<string,number>;rid:string};
export function farmSeedGroupItems():ItemDef[]{return FARM_SEED_GROUPS.map(g=>({id:g.item,name:g.name,cat:'mat',desc:g.wild?'播种时随机确定一株本组野生植物，基准100分钟成熟1份，需水；温室全年可种，品质肥无效。':'播种时随机确定当季池中的品种，冬季只可在温室播种；实际成长与产量沿抽中作物。',how:g.wild?'育苗铺 · 整组采集物制10袋 · 指定种子机':'育苗铺 · 本人除草偶得'}));}
