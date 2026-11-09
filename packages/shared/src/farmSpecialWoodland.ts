import type {FarmWoodTree} from './farmWoodland';
import type {FarmFruitTree} from './farmOrchard';
import type {FarmSpace} from './farmProgression';
import {FARM_SPECIAL_WOOD_RULES,FARM_MYSTIC_TRIAL_ITEMS,farmWoodCanShake,farmWoodCanSpread,farmWoodMossRequired,type FarmWoodKind,type FarmSpecialWoodKind,type FarmMysticTrialItem,type FarmWoodCycleMode} from './farmSpecialWoodlandCatalog';
export * from './farmSpecialWoodlandCatalog';

export interface FarmWoodMossState {cycleId:string;progressMs:number;lastAt:number;requiredMs:number;ready:boolean;count:2;rate:1|1.5;nextAt:number|null}
export interface FarmWoodSpecialCycle {cycleId:string;sequence:number;output:string;count:number;startedAt:number;readyAt:number;mode:FarmWoodCycleMode}
export interface FarmSpecialWoodlandState {
 trial:{delivered:Record<FarmMysticTrialItem,number>;startedAt:number|null;unlockedAt:number|null};
 naturalSeeding:{enabled:boolean;nextAt:number|null};
}
interface FarmTreeMoveBase {id:string;sourceId:string;fromC:number;fromR:number;fromSpace:FarmSpace;revision:number;expiresAt:number;tapperId:string|null;jobId:string|null}
export type FarmTreeMoveIntent=(FarmTreeMoveBase&{kind:'wood';wood:FarmWoodTree;fruit?:never})|(FarmTreeMoveBase&{kind:'fruit';fruit:FarmFruitTree;wood?:never});
export type FarmSpecialWoodlandMsg=
 | {t:'farm';op:'wood-special-buy';kind:FarmSpecialWoodKind;quantity:number;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'wood-special-craft';recipe:string;quantity:number;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'wood-trial-start';rid:string}
 | {t:'farm';op:'wood-trial-submit';item:FarmMysticTrialItem;quantity:number;expectedDelivered:number;rid:string}
 | {t:'farm';op:'wood-moss';id:string;expectedMossCycleId:string;rid:string}
 | {t:'farm';op:'wood-shake';id:string;expectedSeedCycleId:string;rid:string}
 | {t:'farm';op:'wood-seed-recover';id:string;expectedRevision:number;rid:string}
 | {t:'farm';op:'wood-natural-seeding';enabled:boolean;rid:string}
 | {t:'farm';op:'tree-move-begin';kind:'wood'|'fruit';id:string;expectedRevision:number;rid:string}
 | {t:'farm';op:'tree-move-cancel';intentId?:string;rid:string}
 | {t:'farm';op:'tree-move-commit';intentId:string;c:number;r:number;rid:string};

export const farmSpecialWoodlandInitial=():FarmSpecialWoodlandState=>({trial:{delivered:Object.fromEntries(FARM_MYSTIC_TRIAL_ITEMS.map(i=>[i,0])) as Record<FarmMysticTrialItem,number>,startedAt:null,unlockedAt:null},naturalSeeding:{enabled:false,nextAt:null}});
export const farmMysticTrialComplete=(state:FarmSpecialWoodlandState['trial'])=>state.unlockedAt!==null||FARM_MYSTIC_TRIAL_ITEMS.every(i=>state.delivered[i]>=3);
/** FNV1a only over stable identifiers; no random/time input and no client-generated rewards. */
export function farmWoodStableHash(value:string):number{let hash=2166136261;for(let n=0;n<value.length;n++){hash^=value.charCodeAt(n);hash=Math.imul(hash,16777619);}return hash>>>0;}
export const farmGreenRainVariant=(owner:number,c:number,r:number):1|2=>(1+(farmWoodStableHash(`${owner}:${c},${r}:green-rain`)%2)) as 1|2;
export function farmWoodMossRate(tree:Pick<FarmWoodTree,'id'|'kind'|'c'|'r'|'matureAt'>,trees:readonly FarmWoodTree[]):1|1.5{
 if(!tree.matureAt||farmWoodMossRequired(tree.kind)===null)return 1;
 return trees.some(other=>other.id!==tree.id&&other.kind==='green_rain'&&!!other.matureAt&&!!other.moss?.ready&&Math.abs(other.c-tree.c)<=FARM_SPECIAL_WOOD_RULES.mossRadius&&Math.abs(other.r-tree.r)<=FARM_SPECIAL_WOOD_RULES.mossRadius)?1.5:1;
}
/** A projection of one settled event segment only. Server must first settle changes to moss sources. */
export function farmWoodMossProgress(moss:FarmWoodMossState,now:number):number{return moss.ready?moss.requiredMs:Math.min(moss.requiredMs,Math.max(0,moss.progressMs)+Math.max(0,now-moss.lastAt)*moss.rate);}
export const farmWoodSeedReady=(tree:Pick<FarmWoodTree,'kind'|'matureAt'|'seedReady'|'seedReadyAt'>,now:number)=>farmWoodCanShake(tree.kind)&&!!tree.matureAt&&(tree.seedReady===true||tree.seedReadyAt!=null&&tree.seedReadyAt<=now);
/** Most recent due turn, then one future reservation: never replay every missed day. */
export function farmWoodSpreadTurn(nextAt:number|null,now:number):{at:number;nextAt:number}|null{
 if(nextAt===null||!Number.isFinite(nextAt)||!Number.isFinite(now)||now<nextAt)return null;const at=nextAt+Math.floor((now-nextAt)/FARM_SPECIAL_WOOD_RULES.spreadMs)*FARM_SPECIAL_WOOD_RULES.spreadMs;return {at,nextAt:at+FARM_SPECIAL_WOOD_RULES.spreadMs};
}
export function farmWoodSpreadParents(trees:readonly FarmWoodTree[],cursor:number):FarmWoodTree[]{
 const all=trees.filter(t=>!!t.matureAt&&farmWoodCanSpread(t.kind)).sort((a,b)=>a.id.localeCompare(b.id));if(!all.length)return [];const start=((Math.floor(cursor)%all.length)+all.length)%all.length;return [...all.slice(start),...all.slice(0,start)].slice(0,FARM_SPECIAL_WOOD_RULES.spreadParentMax);
}
export function farmWoodSpreadCells(owner:number,parent:Pick<FarmWoodTree,'id'|'c'|'r'>,turn:number):[number,number][]{
 const candidates:{c:number;r:number;hash:number}[]=[];for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){if(!dx&&!dy)continue;const c=parent.c+dx,r=parent.r+dy;candidates.push({c,r,hash:farmWoodStableHash(`${owner}:${parent.id}:${turn}:${c},${r}`)});}return candidates.sort((a,b)=>a.hash-b.hash||a.r-b.r||a.c-b.c).map(p=>[p.c,p.r]);
}
export const farmWoodKindAppearanceCount=(kind:FarmWoodKind)=>kind==='green_rain'?2:1;
