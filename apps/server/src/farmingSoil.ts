/** Shared DB-row adapters for field soil and independent pot soil. Callers own transactions. */
import {FARM_PLANT_BY_ID,farmCellSpace,farmPlantGrowthThrough,farmFertilizerGrowthMultiplier,farmSoilRetainsWater,farmSoilWateredThrough,farmSoilWet,type FarmFertilizerKind,type FarmFertilizerTarget} from '@cziu/shared';
export interface SoilRow {fertilizer:FarmFertilizerKind|null;retained_water?:number;moist_until:number;crop:string|null;fertilized?:number;growth_ms:number;growth_target_ms:number;ready_at:number;harvest_count:number;withered_at:number}
export const soilView=(p:SoilRow):FarmFertilizerTarget=>({fertilizer:p.fertilizer,retainsWater:p.retained_water===1,moistUntil:p.moist_until,crop:p.crop,fertilized:!!p.fertilized,growthMs:p.growth_ms,growthTargetMs:p.growth_target_ms,readyAt:p.ready_at,harvestCount:p.harvest_count,witheredAt:p.withered_at});
export const soilRetains=(p:SoilRow)=>farmSoilRetainsWater(soilView(p));
export const soilWet=(p:SoilRow,now:number)=>farmSoilWet(soilView(p),now);
export const soilWateredThrough=(p:SoilRow,through:number)=>farmSoilWateredThrough(soilView(p),through);
/** Growth availability is independent of the soil state saved after a harvest. */
export const soilGrowthThrough=(p:SoilRow&{c:number;r:number},through:number,medium:'ground'|'pot'='ground')=>farmPlantGrowthThrough(p.crop?FARM_PLANT_BY_ID[p.crop]:null,soilWateredThrough(p,through),through,{space:farmCellSpace(p.c,p.r)??'field',medium,c:p.c,r:p.r});
export function activateSoilWater(p:SoilRow,now:number){if(p.fertilizer==='retaining_deluxe'&&p.moist_until>now)p.retained_water=1;}
export function applySoilFertilizer(p:SoilRow,kind:FarmFertilizerKind,now:number){
 const multiplier=farmFertilizerGrowthMultiplier(kind);
 if(p.crop&&!p.withered_at&&p.growth_ms<p.growth_target_ms&&multiplier<1){p.growth_target_ms=p.growth_ms+Math.max(1,Math.ceil((p.growth_target_ms-p.growth_ms)*multiplier));p.ready_at=0;}
 p.fertilizer=kind;p.retained_water=0;if('fertilized'in p)p.fertilized=1;activateSoilWater(p,now);
}
export function clearSoilFertilizer(p:SoilRow){
 const multiplier=farmFertilizerGrowthMultiplier(p.fertilizer);
 if(p.crop&&!p.withered_at&&p.growth_ms<p.growth_target_ms&&multiplier<1){p.growth_target_ms=p.growth_ms+Math.max(1,Math.ceil((p.growth_target_ms-p.growth_ms)/multiplier));p.ready_at=0;}
 p.fertilizer=null;p.retained_water=0;if('fertilized'in p)p.fertilized=0;
}

/** Pots never receive ground paddy irrigation and need no synthetic c/r address. */
export const soilPotGrowthThrough=(p:SoilRow,through:number)=>p.crop&&FARM_PLANT_BY_ID[p.crop]?.waterRequirement==='none'?through:soilWateredThrough(p,through);
