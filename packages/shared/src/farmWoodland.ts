import {farmFacilityCells} from './farmFacilityFootprint';
import {farmDecorationOccupied} from './farmDecorations';
import type {FarmView} from './farming';
import {FARM_WOOD_TREES,farmWoodSharedCycle,farmSpecialCyclePlan,type FarmWoodKind,type FarmTapperKind} from './farmSpecialWoodlandCatalog';
import type {FarmWoodMossState,FarmWoodSpecialCycle} from './farmSpecialWoodland';
export {FARM_WOOD_TREES,farmWoodlandItems} from './farmSpecialWoodlandCatalog';
export type {FarmWoodKind,FarmTapperKind,FarmWoodDef} from './farmSpecialWoodlandCatalog';
export const FARM_WOODLAND_RULES={maxTrees:16,maxCampusTappers:6,growthMs:21600000,stagesMs:[0,1800000,5400000,10800000,21600000],rootHalfX:.45,rootHalfY:.28,reach:5,campusReach:2.8,work:12,hitIntervalMs:650,power:[3,4,6,8,12],pruneCooldownMs:1200000,wood:3,sap:1,treeFertilizer:{item:'farm_tree_fertilizer',name:'育林肥',level:4,price:10},stateRequestMs:500} as const;
export const farmWoodPruneRecipe=(kind:FarmWoodKind)=>{const d=FARM_WOOD_TREES[kind];return {item:d.manualOutput,count:d.manualCount,sap:d.manualSap,cooldownMs:d.manualCooldownMs};};
export const FARM_TAPPERS:Record<FarmTapperKind,{name:string;item:string;level:number;multiplier:number}>={normal:{name:'采集器',item:'farm_tapper',level:4,multiplier:1},heavy:{name:'重型采集器',item:'farm_heavy_tapper',level:9,multiplier:.5}};
export interface FarmTapperView {id:string;kind:FarmTapperKind;jobId:string;output:string;count:number;startedAt:number;readyAt:number;status:'working'|'ready'}
export interface FarmWoodTree {revision?:number;variant?:1|2;moss?:FarmWoodMossState|null;mossAppearance?:{ready:boolean}|null;seedReady?:boolean;seedCycleId?:string|null;seedReadyAt?:number|null;specialCycle?:FarmWoodSpecialCycle|null;specialAppearance?:{ready:boolean}|null;id:string;kind:FarmWoodKind;c:number;r:number;plantedAt:number;growthMs:number;lastAt:number;stage:0|1|2|3|4;fertilized:boolean;blocked:boolean;matureAt:number|null;matureExpectedAt:number|null;nextStageAt:number|null;pruneProgress?:number;materialReadyAt?:number;tapper?:FarmTapperView|null;tapperAppearance?:{kind:FarmTapperKind;ready:boolean}|null}
export interface CampusTapperView {tree:string;x:number;y:number;sourceType:string;status:'active'|'orphaned';orphanedAt?:number;recoverableProduct?:boolean;tapper:FarmTapperView}
export interface ForestryTapperEffect {id:string;tree:string;x:number;y:number;kind:'attach'|'collect'|'detach'|'recover';item:string;count:number;drops?:{item:string;count:number}[]}
export type ForestryTapperMsg=
 | {t:'forestry-tappers';op:'state';rid:string}
 | {t:'forestry-tappers';op:'attach';tree:string;kind:FarmTapperKind;rid:string}
 | {t:'forestry-tappers';op:'collect';tree:string;tapperId:string;expectedJobId:string;rid:string}
 | {t:'forestry-tappers';op:'detach';tree:string;tapperId:string;expectedJobId:string;mode:'discard'|'collect';rid:string}
 | {t:'forestry-tappers';op:'recover';tapperId:string;rid:string};
export interface ForestryTapperMessage {t:'forestry-tappers';rid:string;acct:number|null;at:number;accepted:boolean;reason?:string;retryAfterMs?:number;tappers:CampusTapperView[];effect?:ForestryTapperEffect}
export interface ForestryTapperAnimation {t:'forestry-tapper-anim';event:string;by:number;tree:string;x:number;y:number;actorX:number;actorY:number;item:string;count:number;kind:'collect';at:number}
export interface FarmWoodAnimation {t:'farm-wood-anim';event:string;by:number;owner:number;woodId:string;x:number;y:number;actorX:number;actorY:number;dir:number;grade:number;durationScale?:number;tool?:'axe'|'scythe'|'harvest';drops:{c:number;r:number;item:string;count:number}[];at:number}
export type FarmWoodlandMsg=
 | {t:'farm';op:'wood-buy';kind:FarmWoodKind;quantity:number;rid:string}
 | {t:'farm';op:'wood-supply-buy';item:'farm_tree_fertilizer';quantity:number;rid:string}
 | {t:'farm';op:'wood-plant';kind:FarmWoodKind;c:number;r:number;rid:string}
 | {t:'farm';op:'wood-fertilize';id:string;rid:string}
 | {t:'farm';op:'wood-prune';toolRevision?:number;id:string;tool?:'axe'|'scythe';expectedCycleId?:string;rid:string}
 | {t:'farm';op:'wood-uproot';id:string;confirm:true;rid:string}
 | {t:'farm';op:'tapper-attach';treeId:string;kind:FarmTapperKind;rid:string}
 | {t:'farm';op:'tapper-collect';treeId:string;tapperId:string;expectedJobId:string;rid:string}
 | {t:'farm';op:'tapper-detach';treeId:string;tapperId:string;expectedJobId:string;mode:'discard'|'collect';rid:string};
export const farmWoodStage=(work:number,kind:FarmWoodKind='oak'):0|1|2|3|4=>Math.max(0,FARM_WOOD_TREES[kind].stagesMs.filter(n=>Number.isFinite(work)&&work>=n).length-1) as 0|1|2|3|4;
export const farmWoodGrowth=(tree:Pick<FarmWoodTree,'growthMs'|'lastAt'|'blocked'|'matureAt'|'fertilized'>&Partial<Pick<FarmWoodTree,'kind'>>,now:number)=>Math.min(FARM_WOOD_TREES[tree.kind??'oak'].growthMs,Math.max(0,tree.growthMs)+(tree.blocked||tree.matureAt?0:Math.max(0,now-tree.lastAt)*(tree.fertilized?2:1)));
export const farmWoodCellValid=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=1&&c<=92&&r>=1&&r<=48&&!(c>=49&&c<=53&&r>=47);
export function farmWoodPlacementProblem(view:Pick<FarmView,'plots'>&Partial<FarmView>,c:number,r:number,options:{moving?:boolean;mature?:boolean}={}):string|null{
 if(view.space==='greenhouse'||!farmWoodCellValid(c,r))return '育林树要种在露天菜园内侧空地';
 if(!options.moving&&(view.woodTrees?.length??0)>=FARM_WOODLAND_RULES.maxTrees)return '每个菜园最多16棵育林树';
 if((view.tools?.greenhouseOwned||view.restoration?.reserved)&&c>=83&&c<=91&&r>=41&&r<=48)return '树苗不能占用温室或旧址周围';
 if(view.plots.some(p=>p.c===c&&p.r===r))return '树种需要未开垦地面，空耕土可先用镐还原';
 const nearRadius=options.mature?0:1,nearby=(p:{c:number;r:number})=>Math.abs(p.c-c)<=nearRadius&&Math.abs(p.r-r)<=nearRadius;
 for(let y=r-nearRadius;y<=r+nearRadius;y++)for(let x=c-nearRadius;x<=c+nearRadius;x++)if(farmDecorationOccupied(view,x,y))return '幼苗周围八格请先清空路面和布置物';
 if([...view.plots.filter(p=>!!p.crop),...(view.devices??[]),...(view.facilities??[]).flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))),...(view.debris??[]),...(view.pots??[]),...(view.tea??[])].some(nearby))return '幼苗周围八格请留出成长空隙';
 if([...(view.trees??[]),...(view.woodTrees??[])].some(p=>Math.abs(p.c-c)<=2&&Math.abs(p.r-r)<=2))return '与其他树之间至少留两格空隙';
 if(view.giants?.some(p=>c>=p.c-nearRadius&&c<=p.c+2+nearRadius&&r>=p.r-nearRadius&&r<=p.r+2+nearRadius))return '幼苗不能紧贴巨型作物';
 return null;
}
export function farmTapperRecipe(scope:'field'|'campus',kind:FarmWoodKind|null,tapper:FarmTapperKind){const source=scope==='field'&&kind?FARM_WOOD_TREES[kind]:null;if(source&&!source.tapperAllowed)throw Error('This tree does not support tappers');if(scope==='field'&&kind&&farmWoodSharedCycle(kind))return farmSpecialCyclePlan(kind,0,tapper)!;return {output:source?.output??'farm_sap',count:1,minutes:(source?.minutes??60)*FARM_TAPPERS[tapper].multiplier};}
