import type {CropDef} from './farmCrops';
export type FarmScytheGrade=0|1|2;
export const FARM_SCYTHE_GRADES=[{name:'普通镰刀',cells:3,shape:'横向三格',allRipe:false},{name:'金镰刀',cells:5,shape:'横向五格',allRipe:false},{name:'铱镰刀',cells:9,shape:'三乘三格',allRipe:true}] as const;
export const FARM_SCYTHE_UPGRADES=[{level:5,coins:80,materials:{farm_gold_bar:3}},{level:10,coins:160,materials:{farm_iridium_bar:3}}] as const;
export const farmScytheGrade=(value:number|undefined):FarmScytheGrade=>Math.max(0,Math.min(2,Math.floor(value??0))) as FarmScytheGrade;
export const farmScytheCanHarvest=(crop:Pick<CropDef,'harvestMethod'>,grade:number)=>crop.harvestMethod==='scythe'||farmScytheGrade(grade)===2;
export type FarmScytheMsg={t:'farm';op:'scythe-upgrade';expected:FarmScytheGrade;rid:string};
