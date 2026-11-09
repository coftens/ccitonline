import type { FarmSeason } from './farmCrops';
import type { FarmQuality } from './farmProgression';

export type FarmFruitKind='apricot'|'cherry'|'orange'|'peach'|'apple'|'pomegranate'|'banana'|'mango';
export const FARM_ORCHARD_RULES={matureMs:6*60*60_000,fruitMs:60*60_000,maxFruit:3,qualityAgeMs:28*86_400_000,maxTrees:64} as const;
export interface FarmFruitDef {name:string;treeName:string;sapling:string;fruit:string;season:FarmSeason;price:number;level:number;exchangeOnly?:boolean}
export const FARM_FRUIT_TREES:Record<FarmFruitKind,FarmFruitDef>={
  apricot:{name:'杏',treeName:'杏树',sapling:'farm_sapling_apricot',fruit:'fruit_apricot',season:'spring',price:60,level:2},
  cherry:{name:'樱桃',treeName:'樱桃树',sapling:'farm_sapling_cherry',fruit:'fruit_cherry',season:'spring',price:75,level:2},
  orange:{name:'橙子',treeName:'橙树',sapling:'farm_sapling_orange',fruit:'fruit_orange',season:'summer',price:80,level:2},
  peach:{name:'桃子',treeName:'桃树',sapling:'farm_sapling_peach',fruit:'fruit_peach',season:'summer',price:90,level:2},
  apple:{name:'苹果',treeName:'苹果树',sapling:'farm_sapling_apple',fruit:'fruit_apple',season:'autumn',price:100,level:2},
  pomegranate:{name:'石榴',treeName:'石榴树',sapling:'farm_sapling_pomegranate',fruit:'fruit_pomegranate',season:'autumn',price:110,level:2},
  banana:{name:'香蕉',treeName:'香蕉树',sapling:'farm_sapling_banana',fruit:'fruit_banana',season:'summer',price:60,level:4,exchangeOnly:true},
  mango:{name:'芒果',treeName:'芒果树',sapling:'farm_sapling_mango',fruit:'fruit_mango',season:'summer',price:60,level:4,exchangeOnly:true},
};
export const FARM_SAPLING_QUALITIES=['normal','silver','gold','iridium'] as const;
export const farmSaplingMultiplier=(quality:FarmQuality):1|2|3|5=>({normal:1,silver:2,gold:3,iridium:5} as const)[quality];
export const farmSaplingItem=(kind:FarmFruitKind,quality:FarmQuality='normal')=>FARM_FRUIT_TREES[kind].sapling+(quality==='normal'?'':'_'+quality);
/** Saplings are exact planting identities, never fungible crop ingredients. */
export function farmSaplingIdentity(item:unknown):{kind:FarmFruitKind;quality:FarmQuality;rate:1|2|3|5}|null{
 if(typeof item!=='string')return null;for(const kind of Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[])for(const quality of FARM_SAPLING_QUALITIES)if(item===farmSaplingItem(kind,quality))return {kind,quality,rate:farmSaplingMultiplier(quality)};return null;
}
export const farmFruitReturnQuality=(sapling:FarmQuality,fruit:FarmQuality):FarmQuality=>FARM_SAPLING_QUALITIES[Math.max(FARM_SAPLING_QUALITIES.indexOf(sapling),FARM_SAPLING_QUALITIES.indexOf(fruit))];
export interface FarmFruitTree {
  revision?:number;
  id:string;kind:FarmFruitKind;c:number;r:number;growthMs:number;stage:0|1|2|3|4;blocked:boolean;matureAt:number|null;
  fruitCount:number;fruitProgressMs:number;nextFruitAt:number|null;quality:FarmQuality;
  status:'growing'|'blocked'|'out_of_season'|'fruiting'|'full';
  saplingQuality:FarmQuality;growthRate:1|2|3|5;qualityAgeMs:number;
  returnSapling:string;returnQuality:FarmQuality;matureExpectedAt:number|null;nextQualityAt:number|null;
}
export function farmFruitQuality(ageMs:number):FarmQuality{return (['normal','silver','gold','iridium'] as const)[Math.max(0,Math.min(3,Math.floor(ageMs/FARM_ORCHARD_RULES.qualityAgeMs)))];}
export type FarmOrchardMsg=
  | {t:'farm';op:'tree-buy';kind:FarmFruitKind;quantity:number;rid:string}
  | {t:'farm';op:'tree-plant';kind:FarmFruitKind;item:string;c:number;r:number;rid:string}
  | {t:'farm';op:'tree-harvest';c:number;r:number;rid:string}
  | {t:'farm';op:'tree-uproot';id:string;expectedRevision:number;confirm:true;c:number;r:number;rid:string};
