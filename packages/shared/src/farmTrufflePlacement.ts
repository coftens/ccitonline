import {farmCellSpace,farmDeviceCellValid,farmCellCenter,type FarmView} from './farming';
import {farmFacilityCells} from './farmFacilityFootprint';
import {farmTruffleDoor} from './farmTruffleForaging';
import {farmGiantContains} from './farmGiants';
import {farmRestorationCell} from './farmRestoration';
import {farmGreenhouseExteriorCell} from './farmProgression';
import {farmPlacementProblem,farmSceneRoute,type FarmPlacementSnapshot} from './farmPlacement';
/** Shared 2×2 preview; inventory, cross-space 128 capacity and exact authority remain server checks. */
export function farmTruffleShelterPlacementProblem(view:FarmPlacementSnapshot,c:number,r:number,occupants:readonly {x:number;y:number}[]=[]):string|null{
 if(view.space==='greenhouse'||farmCellSpace(c,r)!=='field')return '采菌小棚只能摆在本人露天菜园';
 if(view.facilities?.some(f=>f.kind==='truffle_shelter'))return '每个菜园只放一座采菌小棚';
 const cells=farmFacilityCells({kind:'truffle_shelter',c,r}),occupied=[...view.plots,...(view.devices??[]),...(view.facilities??[]).flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))),...(view.debris??[]),...(view.trees??[]),...(view.woodTrees??[]),...(view.pots??[]),...(view.tea??[]),...(view.decorations??[]),...(view.flooring??[])];
 for(const[x,y]of cells){if(!farmDeviceCellValid(x,y)||farmCellSpace(x,y)!=='field'||occupied.some(p=>p.c===x&&p.r===y)||view.giants?.some(g=>farmGiantContains(g,x,y))||view.tools?.greenhouseOwned&&farmGreenhouseExteriorCell(x,y)||(view.restoration??view.tools?.restoration)?.reserved&&farmRestorationCell(x,y))return '小棚的2×2格须是空旷未耕地，不能覆盖道路、植株或设施';}
 const after={...view,facilities:[...(view.facilities??[]),{id:'truffle-preview',kind:'truffle_shelter' as const,c,r}]},problem=farmPlacementProblem(view,after,occupants);if(problem)return problem;
 const door=farmTruffleDoor(c,r),route=farmSceneRoute(after,{x:231,y:212},door);if(!route)return '小棚南侧入口要留出能走到的步道';
 const root=farmCellCenter(c,r);if(!Number.isFinite(root.x+root.y))return '请选择有效小棚位置';return null;
}
export type FarmTrufflePlacementView=Pick<FarmView,'plots'> & FarmPlacementSnapshot;
