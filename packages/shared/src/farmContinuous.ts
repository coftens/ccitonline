import {FARM_PLANT_BY_ID} from './farmSeedGroups';
import {farmFacilityContains} from './farmFacilityFootprint';
import {farmCellCenter,farmCellSpace,farmCellValid,farmStage,type FarmView} from './farming';
import {farmSceneBlocker} from './farmPlacement';
/** Continuous hand gestures only act on explicit ground cells, never pots or other harvest systems. */
export function farmContinuousCell(view:FarmView,tool:'seed'|'harvest',c:number,r:number,now:number):boolean{
 if(!view.mine||!farmCellValid(c,r)||farmCellSpace(c,r)!==(view.space??'field'))return false;
 if(view.facilities?.some(f=>farmFacilityContains(f,c,r))||view.devices?.some(f=>f.c===c&&f.r===r)||view.pots?.some(p=>p.c===c&&p.r===r)||view.tea?.some(p=>p.c===c&&p.r===r)||view.trees?.some(p=>p.c===c&&p.r===r)||view.woodTrees?.some(p=>p.c===c&&p.r===r)||view.debris?.some(p=>p.c===c&&p.r===r)||view.giants?.some(p=>c>=p.c&&c<p.c+3&&r>=p.r&&r<p.r+3))return false;
 const plot=view.plots.find(p=>p.c===c&&p.r===r);if(!plot)return false;if(tool==='seed')return !plot.crop;
 const plant=plot.crop?FARM_PLANT_BY_ID[plot.crop]:undefined;return !!plant&&plant.harvestMethod!=='scythe'&&!plot.witheredAt&&farmStage(plot,now)===4;
}
export function farmContinuousPath(view:FarmView,pos:{x:number;y:number},c:number,r:number):boolean{
 const target=farmCellCenter(c,r),block=farmSceneBlocker({...view,plots:view.plots.filter(p=>p.c!==c||p.r!==r)});
 return !block.circleBlocked(pos.x,pos.y,.3)&&block.cropInteractionFree(pos,target);
}
