import {FARM_CROP_BY_ID} from './farmCrops';
import {farmPlantFertilizerProblem} from './farmPlantRules';
import {FARM_WILD_PLANT_BY_ID} from './farmForage';
/** Campus soil rules. No imports from scene, item or farming modules. */
export type FarmFertilizerKind='speed'|'quality'|'retaining'|'deluxe'|'basic_quality'|'speed_deluxe'|'speed_hyper'|'retaining_basic'|'retaining_deluxe';
export interface FarmFertilizerDef {name:string;item:string;level:number;price:number;family:'quality'|'speed'|'retaining';tier:1|2|3;growth:number;waterHours:number;desc:string}
export const FARM_FERTILIZERS:Record<FarmFertilizerKind,FarmFertilizerDef>={
 speed:{name:'生长堆肥',item:'farm_fertilizer',level:1,price:3,family:'speed',tier:1,growth:.9,waterHours:24,desc:'首熟和再生时间缩短10%；种后施肥只缩短剩余成长。'},
 quality:{name:'品质肥',item:'farm_quality_fertilizer',level:2,price:6,family:'quality',tier:2,growth:1,waterHours:24,desc:'提高首份收获的银星、金星概率；萌发前施入。'},
 retaining:{name:'保水土',item:'farm_retaining_soil',level:3,price:5,family:'retaining',tier:2,growth:1,waterHours:48,desc:'手动浇水保湿48小时；已种作物也可施入。'},
 deluxe:{name:'高级品质肥',item:'farm_deluxe_fertilizer',level:9,price:18,family:'quality',tier:3,growth:1,waterHours:24,desc:'每株首份至少银星，可出铱星；成熟前后均可施入。'},
 basic_quality:{name:'基础品质肥',item:'farm_basic_fertilizer',level:1,price:3,family:'quality',tier:1,growth:1,waterHours:24,desc:'小幅提高首份银星、金星概率；萌发前施入。'},
 speed_deluxe:{name:'高级生长肥',item:'farm_deluxe_speed_gro',level:5,price:8,family:'speed',tier:2,growth:.75,waterHours:24,desc:'首熟和再生时间缩短25%；种后只缩短剩余成长。'},
 speed_hyper:{name:'强效生长肥',item:'farm_hyper_speed_gro',level:9,price:15,family:'speed',tier:3,growth:.67,waterHours:24,desc:'首熟和再生时间缩短33%；种后只缩短剩余成长。'},
 retaining_basic:{name:'基础保水土',item:'farm_basic_retaining_soil',level:2,price:3,family:'retaining',tier:1,growth:1,waterHours:36,desc:'手动浇水保湿36小时；已种作物也可施入。'},
 retaining_deluxe:{name:'长效保水土',item:'farm_deluxe_retaining_soil',level:8,price:18,family:'retaining',tier:3,growth:1,waterHours:24,desc:'首次浇水后持续湿润；干土施入仍需浇水。'},
};
export interface FarmSoilState {fertilizer?:FarmFertilizerKind|null;moistUntil?:number;retainsWater?:boolean}
export interface FarmFertilizerTarget extends FarmSoilState {crop:string|null;fertilized?:boolean;growthMs?:number;growthTargetMs?:number;readyAt?:number;harvestCount?:number;witheredAt?:number}
export const farmFertilizerGrowthMultiplier=(kind:FarmFertilizerKind|null|undefined)=>kind&&Object.hasOwn(FARM_FERTILIZERS,kind)?FARM_FERTILIZERS[kind].growth:1;
export const farmWaterDurationMs=(kind:FarmFertilizerKind|null|undefined)=>(kind&&Object.hasOwn(FARM_FERTILIZERS,kind)?FARM_FERTILIZERS[kind].waterHours:24)*3600000;
export const farmSoilRetainsWater=(soil:FarmSoilState)=>soil.fertilizer==='retaining_deluxe'&&soil.retainsWater===true;
export const farmSoilWet=(soil:FarmSoilState,now:number)=>farmSoilRetainsWater(soil)||(soil.moistUntil??0)>now;
/** Finite integration limit; no infinite timestamp ever enters storage or the protocol. */
export const farmSoilWateredThrough=(soil:FarmSoilState,through:number)=>farmSoilRetainsWater(soil)?through:Math.min(through,soil.moistUntil??0);
export function farmFertilizerUseProblem(kind:FarmFertilizerKind,target:FarmFertilizerTarget,now:number):string|null{
 if(typeof kind!=='string'||!Object.hasOwn(FARM_FERTILIZERS,kind))return '请选择有效肥料';
 const crop=target.crop?(Object.hasOwn(FARM_WILD_PLANT_BY_ID,target.crop)?FARM_WILD_PLANT_BY_ID[target.crop]:Object.hasOwn(FARM_CROP_BY_ID,target.crop)?FARM_CROP_BY_ID[target.crop]:null):null;
 const ineffective=farmPlantFertilizerProblem(crop,FARM_FERTILIZERS[kind].family);if(ineffective)return ineffective;
 if(target.fertilizer||target.fertilized)return '这份土已有肥料，不能叠加或覆盖';
 if(target.witheredAt)return '先清理枯株，再施肥';
 if(target.crop&&(kind==='basic_quality'||kind==='quality')){
  const total=Math.max(1,target.growthTargetMs??1),grown=target.readyAt&&target.readyAt>0?Math.max(target.growthMs??0,total-Math.max(0,target.readyAt-now)):target.growthMs??0;
  if((target.harvestCount??0)>0||grown>=total/3)return '这种品质肥要在首次萌发前施入';
 }
 return null;
}
