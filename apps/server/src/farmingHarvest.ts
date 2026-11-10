/** Pure ordinary-field harvest accounting, reused when a giant freezes nine source crops. */
import {createHash} from 'node:crypto';
import {FARM_PLANT_BY_ID,farmPlantHarvestQuality,farmQualityItem,farmLevel,type FarmEffect} from '@cziu/shared';
import type {PlotRow} from './farmingSimulation';
import {farmHarvestExtras,farmHarvestYield} from './farmingHarvestExtras';
export function farmPlotHarvestPlan(p:PlotRow,xp:number):{amount:number;drops:NonNullable<FarmEffect['drops']>;xp:number;primaryDropCount:number}{
 const crop=FARM_PLANT_BY_ID[p.crop!],identity={owner:p.owner,medium:'plot' as const,target:`${p.c},${p.r}`,cycle:p.cycle,crop:crop.id},amount=Math.max(0,farmHarvestYield(identity,crop.yield)-p.stolen-p.bird_loss),roll=createHash('sha256').update(`${p.owner}:${p.c}:${p.r}:${p.cycle}`).digest().readUInt32BE(0)/0x100000000;
 const quality=p.tutorial?'normal':farmPlantHarvestQuality(crop,farmLevel(xp),p.fertilizer,roll),drops:NonNullable<FarmEffect['drops']>=[];
 if(amount){drops.push({c:p.c,r:p.r,item:farmQualityItem(crop.item,quality),count:quality==='normal'?amount:1});if(amount>1&&quality!=='normal')drops.push({c:p.c,r:p.r,item:crop.item,count:amount-1});}
 const primaryDropCount=drops.length;
 for(const extra of farmHarvestExtras({owner:p.owner,medium:'plot',target:`${p.c},${p.r}`,cycle:p.cycle,crop:crop.id}))drops.push({...extra,c:p.c,r:p.r});
 return {amount,drops,xp:crop.xp,primaryDropCount};
}
