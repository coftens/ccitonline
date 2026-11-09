import {farmFacilityCells} from './farmFacilityFootprint';
import {farmCalendar,farmCellSpace} from './farming';
import {farmGiantContains} from './farmGiants';
import {farmGreenhouseExteriorCell,type FarmSpace} from './farmProgression';
import {farmRestorationCell} from './farmRestoration';
import {farmDecorationOccupied} from './farmDecorations';
import {farmPotCellValid,type FarmPotView} from './farmPots';
import {farmTeaCellValid,type FarmTeaView} from './farmTea';
import {FARM_PLANT_BY_ID} from './farmSeedGroups';
import {farmPlantLocationProblem} from './farmPlantRules';
import {farmPlacementProblem,type FarmPlacementSnapshot} from './farmPlacement';

export const FARM_PLANTER_MOVE_RULES={intentMs:300_000} as const;
interface PlanterMoveBase {
 id:string;kind:'pot'|'tea';sourceId:string;fromSpace:FarmSpace;fromC:number;fromR:number;
 revision:number;expiresAt:number;plantId:string|null;cycle:string|null;teaId:string|null;teaRevision:number|null;
}
export type FarmPlanterMoveIntent=(PlanterMoveBase&{kind:'pot';pot:FarmPotView;tea?:never})|(PlanterMoveBase&{kind:'tea';tea:FarmTeaView;pot?:never});
export type FarmPlanterMoveMsg=
 | {t:'farm';op:'planter-move-begin';kind:'pot'|'tea';id:string;expectedRevision:number;rid:string}
 | {t:'farm';op:'planter-move-commit';intentId:string;c:number;r:number;rid:string}
 | {t:'farm';op:'planter-move-cancel';intentId:string;rid:string};

/** Geometry/current ecology only; authority and stale source checks remain server-side. */
export function farmPlanterMovePlacementProblem(view:FarmPlacementSnapshot&{now?:number},intent:FarmPlanterMoveIntent,c:number,r:number):string|null{
 const space=farmCellSpace(c,r);
 if(!Number.isInteger(c)||!Number.isInteger(r)||!space||view.space&&view.space!==space)return '请在当前菜园空间选择目标';
 if(!(intent.kind==='pot'?farmPotCellValid(c,r):farmTeaCellValid(c,r)))return '这里不能摆放花盆或茶丛';
 if(space==='greenhouse'&&!view.tools?.greenhouseOwned)return '先修好自己的温室，再搬入植株';
 if(space==='field'&&(view.tools?.greenhouseOwned&&farmGreenhouseExteriorCell(c,r)||(view.restoration??view.tools?.restoration)?.reserved&&farmRestorationCell(c,r)))return '这里是温室或修复保留区';
 if(farmDecorationOccupied(view,c,r,true)||view.giants?.some(g=>farmGiantContains(g,c,r)))return '这里已有道路、布置或巨型作物';
 const occupied=(list:readonly {id?:string;c:number;r:number}[]|undefined,ownKind?:'pot'|'tea')=>list?.some(p=>p.c===c&&p.r===r&&!(ownKind===intent.kind&&p.id===intent.sourceId));
 if(occupied(view.pots,'pot')||occupied(view.tea?.filter(t=>!t.potId),'tea')||occupied(view.devices)||occupied(view.facilities?.flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))))||occupied(view.trees)||occupied(view.woodTrees)||occupied(view.debris))return '目标位置已有植株或物品';
 const plot=view.plots.find(p=>p.c===c&&p.r===r);if(intent.kind==='tea'?!!plot:!!plot?.crop)return intent.kind==='tea'?'茶丛要放在未翻耕的空地':'花盆下方已有作物';
 if(intent.kind==='pot'){
  const source=view.pots?.find(p=>p.id===intent.sourceId)??intent.pot,p=source.crop;
  if(p?.crop&&!p.witheredAt){const crop=FARM_PLANT_BY_ID[p.crop],error=farmPlantLocationProblem(crop,{space,medium:'pot'});if(error)return error;
   if(space==='field'&&!crop.seasons.includes(farmCalendar(view.now??Date.now()).season))return '这株不适合当前露天季节，请留在温室内';
  }
 }
 return null;
}
/** One source row is relocated; neither an inventory item nor a second crop is created. */
export function farmPlanterMoveSnapshot(view:FarmPlacementSnapshot,intent:FarmPlanterMoveIntent,c:number,r:number):FarmPlacementSnapshot{
 if(intent.kind==='tea'){const tea=view.tea?.find(t=>t.id===intent.sourceId)??intent.tea;return {...view,tea:[...(view.tea??[]).filter(t=>t.id!==intent.sourceId),{...tea,c,r}]};}
 const source=view.pots?.find(p=>p.id===intent.sourceId)??intent.pot,pot={...source,c,r,crop:source.crop?{...source.crop,c,r}:null,tea:source.tea?{...source.tea,c,r}:null};
 return {...view,pots:[...(view.pots??[]).filter(p=>p.id!==intent.sourceId),pot]};
}
export function farmPlanterMoveSafetyProblem(before:FarmPlacementSnapshot,after:FarmPlacementSnapshot,fromSpace:FarmSpace,toSpace:FarmSpace,occupants:{field:readonly {x:number;y:number}[];greenhouse:readonly {x:number;y:number}[]}):string|null{
 for(const space of new Set([fromSpace,toSpace])){const error=farmPlacementProblem({...before,space},{...after,space},occupants[space]);if(error)return error;}return null;
}
