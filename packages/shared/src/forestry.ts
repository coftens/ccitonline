import { inFarmArea, farmProcurementClearing } from './farming';
import { farmWorksClearing } from './farmWorks';

export interface CampusPlant {t:string;x:number;y:number}
export interface CampusTree extends CampusPlant {id:string;name:string}
export const FORESTRY_TREE_NAMES:Record<string,string>={wutong:'梧桐',camphor:'香樟',ginkgo:'银杏',cherry:'樱花',metasequoia:'水杉',osmanthus:'桂花',cedar:'雪松',magnolia:'广玉兰',crape:'紫薇',maple:'红枫',cypress:'龙柏',willow:'垂柳',ginkgo_pit:'银杏',camphor_pit:'香樟'};
export const FORESTRY_RULES={reach:2.8,hitIntervalMs:650,work:12,power:[3,4,6,8,12],regrowMs:20*60_000,wood:3,sap:1} as const;
export const campusTreeId=(p:CampusPlant)=>`${p.t}:${Math.round(p.x*100)}:${Math.round(p.y*100)}`;
export function campusTree(p:CampusPlant):CampusTree|null{
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Object.hasOwn(FORESTRY_TREE_NAMES,p.t)||inFarmArea(p.x,p.y,2)||farmWorksClearing(p.x,p.y)||farmProcurementClearing(p.x,p.y))return null;
  return {...p,id:campusTreeId(p),name:FORESTRY_TREE_NAMES[p.t]};
}
export interface ForestryTreeState {id:string;progress:number;readyAt:number}
export type ForestryMsg={t:'forestry';op:'inspect'|'chop';toolRevision?:number;tree:string;rid:string};
export interface ForestryMessage {t:'forestry';rid:string;tree:ForestryTreeState|null;at:number;accepted:boolean;reason?:string;effect?:{id:string;x:number;y:number;grade:number;durationScale?:number;drops:{item:string;count:number}[]}}
/** Public presentation only. Personal progress, recovery times and inventory remain in the private reply. */
export interface ForestryAnimation {t:'forestry-anim';event:string;by:number;tree:string;x:number;y:number;actorX:number;actorY:number;dir:number;grade:number;durationScale?:number;drops:{item:string;count:number}[];at:number}
export const FORESTRY_VIEW_RANGE=30;
