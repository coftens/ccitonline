import {farmCellSpace,farmTreePlacementProblem,type FarmTreePlacementView} from './farming';
import {farmWoodPlacementProblem} from './farmWoodland';
import {farmPlacementProblem,type FarmPlacementSnapshot} from './farmPlacement';
import type {FarmTreeMoveIntent} from './farmSpecialWoodland';
import type {FarmSpace} from './farmProgression';

/** Ownership-neutral geometry only. Server validates signed intent, source revision, both reaches and expiry. */
export function farmTreeMovePlacementProblem(view:FarmTreePlacementView,intent:FarmTreeMoveIntent,c:number,r:number):string|null{
 const space=farmCellSpace(c,r);if(!space||view.space&&view.space!==space)return '请在当前菜园空间选择目标';
 if(intent.kind==='wood'&&(space!=='field'||intent.fromSpace!=='field'))return '育林树只能在露天菜园内移植';
 if(space==='greenhouse'&&!view.tools?.greenhouseOwned)return '先修好自己的温室，再将果树移入';
 const next={...view,trees:(view.trees??[]).filter(t=>intent.kind!=='fruit'||t.id!==intent.sourceId),woodTrees:(view.woodTrees??[]).filter(t=>intent.kind!=='wood'||t.id!==intent.sourceId)};
 const mature=intent.kind==='wood'?!!(view.woodTrees?.find(t=>t.id===intent.sourceId)??intent.wood).matureAt:!!(view.trees?.find(t=>t.id===intent.sourceId)??intent.fruit).matureAt;
 return intent.kind==='wood'?farmWoodPlacementProblem(next,c,r,{moving:true,mature}):farmTreePlacementProblem(next,c,r,{mature});
}
/** Both spaces use the same final private snapshot. Moving does not create a second entity or consume capacity. */
export function farmTreeMoveSnapshot(view:FarmPlacementSnapshot,intent:FarmTreeMoveIntent,c:number,r:number):FarmPlacementSnapshot{
 return intent.kind==='wood'?{...view,woodTrees:[...(view.woodTrees??[]).filter(t=>t.id!==intent.sourceId),{...(view.woodTrees?.find(t=>t.id===intent.sourceId)??intent.wood),c,r}]}:{...view,trees:[...(view.trees??[]).filter(t=>t.id!==intent.sourceId),{...(view.trees?.find(t=>t.id===intent.sourceId)??intent.fruit),c,r}]};
}
export function farmTreeMoveSafetyProblem(before:FarmPlacementSnapshot,after:FarmPlacementSnapshot,fromSpace:FarmSpace,toSpace:FarmSpace,occupants:{field:readonly {x:number;y:number}[];greenhouse:readonly {x:number;y:number}[]}):string|null{
 for(const space of new Set([fromSpace,toSpace])){const problem=farmPlacementProblem({...before,space},{...after,space},occupants[space]);if(problem)return problem;}return null;
}
