import type {CropDef,FarmSeason} from './farmCrops';
import type {FarmQuality} from './farmProgression';
import {farmRiceIrrigated} from './farmPaddy';

/** Plant needs never mutate soil moisture or activate retaining soil. */
export interface FarmPlantContext {space:'field'|'greenhouse';medium:'ground'|'pot';c:number;r:number}
export const farmPlantQualityItems=(crop:Pick<CropDef,'item'|'fixedNormalQuality'>):string[]=>crop.fixedNormalQuality?[crop.item]:[crop.item,crop.item+'_silver',crop.item+'_gold',crop.item+'_iridium'];
export const farmPlantQualities=(crop:Pick<CropDef,'fixedNormalQuality'>):FarmQuality[]=>crop.fixedNormalQuality?['normal']:['normal','silver','gold','iridium'];
export function farmPlantLocationProblem(crop:Pick<CropDef,'indoorOnly'|'potAllowed'>,context:Pick<FarmPlantContext,'space'|'medium'>):string|null{
 if(crop.indoorOnly&&context.space!=='greenhouse')return '这种植株只能种在温室土或温室花盆中';
 if(crop.potAllowed===false&&context.medium==='pot')return '这种作物根系很深，请种在地面耕土，不能放入花盆';
 return null;
}
export function farmPlantSowingProblem(crop:Pick<CropDef,'indoorOnly'|'potAllowed'|'seasons'>,season:FarmSeason,context:Pick<FarmPlantContext,'space'|'medium'>):string|null{
 return farmPlantLocationProblem(crop,context)||(context.space==='field'&&!crop.seasons.includes(season)?'这种作物不适合当前露天季节':null);
}
export const farmPlantNaturallyIrrigated=(crop:Pick<CropDef,'id'>|null|undefined,context:FarmPlantContext)=>!!crop&&(crop.id==='rice'||crop.id==='taro')&&context.medium==='ground'&&context.space==='field'&&farmRiceIrrigated(context.c,context.r);
export const farmPlantRequiresWater=(crop:Pick<CropDef,'id'|'waterRequirement'>|null|undefined,context:FarmPlantContext)=>crop?.waterRequirement!=='none'&&!farmPlantNaturallyIrrigated(crop,context);
/** `wateredThrough` is the real soil's bounded water window, not a future timestamp to persist. */
export const farmPlantGrowthThrough=(crop:Pick<CropDef,'id'|'waterRequirement'>|null|undefined,wateredThrough:number,through:number,context:FarmPlantContext)=>farmPlantRequiresWater(crop,context)?wateredThrough:through;
export function farmPlantFertilizerProblem(crop:Pick<CropDef,'wild'|'fixedNormalQuality'|'waterRequirement'>|null|undefined,family:'quality'|'speed'|'retaining'):string|null{
 if(family==='quality'&&(crop?.wild||crop?.fixedNormalQuality))return crop.wild?'品质肥不增加野生物品质，请选择生长肥或保水土':'这种收成没有品质变化，品质肥不会生效';
 if(family==='retaining'&&crop?.waterRequirement==='none')return '这种植株不用浇水，保水土不会改善本株成长';
 return null;
}
export interface FarmCropSupplyContext {level:number;greenhouseOwned:boolean}
/** Old crop eligibility stays intact; these gates describe newly introduced seed sources. */
export function farmCropSupplyEligible(crop:CropDef,season:FarmSeason,context:FarmCropSupplyContext):boolean{
 if(crop.supplyLevel!==undefined&&context.level<crop.supplyLevel)return false;
 if(crop.indoorOnly)return context.greenhouseOwned;
 return crop.seasons.includes(season);
}
