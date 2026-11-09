import {farmCellSpace,farmCellValid,farmLiveTrellis,type FarmView,type FarmPlot} from './farming';
import {farmGreenhouseCell,farmGreenhouseExteriorCell} from './farmProgression';
import {farmRestorationCell} from './farmRestoration';
import {farmPlacementProblem,farmSceneRoute,type FarmPlacementSnapshot} from './farmPlacement';

export type FarmTrellisPlacementView=FarmPlacementSnapshot;
/** Kept for old callers; all temporary farm blockers now share obstacle-edge navigation and swept segments. */
export const farmTrellisRoute=farmSceneRoute;
/** Crop-specific placement rules precede the shared no-trap mutation check. */
export function farmTrellisPlacementProblem(view:FarmTrellisPlacementView,c:number,r:number,occupants:{x:number;y:number}[]):string|null{
 const space=view.space??farmCellSpace(c,r);if(!space||!farmCellValid(c,r)||farmCellSpace(c,r)!==space)return '请在当前耕地内种植棚架作物';
 if(space==='field'&&c>=49&&c<=53&&r>=47)return '入口需要留出通道，请把棚架种在田里';
 if(space==='field'&&(view.tools?.greenhouseOwned&&farmGreenhouseExteriorCell(c,r)||(view.restoration??view.tools?.restoration)?.reserved&&farmRestorationCell(c,r)))return '棚架不能占用温室或修复区';
 if(space==='greenhouse'&&!farmGreenhouseCell(c,r))return '棚架种在温室土壤里，门口和木边留作通道';
 const p=view.plots.find(p=>p.c===c&&p.r===r);if(!p||p.crop)return '先选择已开垦、没有作物的土地';
 if(view.devices?.some(p=>p.c===c&&p.r===r)||view.facilities?.some(p=>p.c===c&&p.r===r)||view.trees?.some(p=>p.c===c&&p.r===r)||view.woodTrees?.some(p=>p.c===c&&p.r===r)||view.debris?.some(p=>p.c===c&&p.r===r)||view.pots?.some(p=>p.c===c&&p.r===r)||view.tea?.some(p=>p.c===c&&p.r===r))return '先清空这格的杂物或设备';
 const plots=[...view.plots.filter(p=>p.c!==c||p.r!==r),{c,r,crop:'greenbean',witheredAt:0} as FarmPlot];
 return farmPlacementProblem({...view,space},{...view,space,plots},occupants);
}
/** Any temporary root or furniture can require a detour, including a newly empty pot. */
export const farmHasWalkingObstacles=(view:Partial<Pick<FarmView,'plots'|'facilities'|'trees'|'pots'|'tea'|'debris'|'woodTrees'>>)=>!!(view.plots?.some(farmLiveTrellis)||view.facilities?.length||view.trees?.length||view.woodTrees?.length||view.pots?.length||view.tea?.length||view.debris?.some(d=>d.kind!=='weed'));
