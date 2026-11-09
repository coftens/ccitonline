import {farmCalendar,farmCellSpace} from './farming';
import type {FarmQuality} from './farmProgression';
import type {FarmWoodKind,FarmWoodTree} from './farmWoodland';
import type {FarmMushroomBase} from './farmMushroomCatalog';
export * from './farmMushroomCatalog';

export const FARM_MUSHROOM_LOG_RULES={level:4,workMs:240*60_000,rainRate:2,radius:3,maxLogs:8,xp:5} as const;
export interface FarmMushroomLogNeighbors {treeCount:number;mossCount:number;matureKinds:Partial<Record<FarmWoodKind,number>>;qualityChance:number}
export interface FarmMushroomLogProduct {item:string;base:FarmMushroomBase;quality:FarmQuality;count:number}
export interface FarmMushroomLogState {
 status:'working'|'ready';batchId:string;startedAt:number;at:number;progressMs:number;requiredMs:number;
 readyAt:number|null;nextChangeAt:number|null;rate:1|2;neighbors:FarmMushroomLogNeighbors;product:FarmMushroomLogProduct|null;
}
export interface FarmMushroomLogAppearance {status:'working'|'ready'}
export type FarmMushroomLogMsg=
 | {t:'farm';op:'mushroom-log-collect';id:string;c:number;r:number;expectedBatchId:string;rid:string}
 | {t:'farm';op:'mushroom-log-pick';id:string;c:number;r:number;expectedBatchId:string;discardProgress:true;rid:string};
export const farmMushroomLogInRange=(c:number,r:number,treeC:number,treeR:number)=>Math.max(Math.abs(c-treeC),Math.abs(r-treeR))<=FARM_MUSHROOM_LOG_RULES.radius;
export const farmMushroomLogCapacityProblem=(facilities:readonly {kind:string}[]):string|null=>facilities.filter(f=>f.kind==='mushroom_log').length>=FARM_MUSHROOM_LOG_RULES.maxLogs?'每个菜园最多摆放8根蘑菇木':null;
export function farmMushroomLogNeighbors(trees:readonly FarmWoodTree[],c:number,r:number,at:number):FarmMushroomLogNeighbors{
 const near=trees.filter(t=>farmCellSpace(t.c,t.r)==='field'&&t.plantedAt<=at&&farmMushroomLogInRange(c,r,t.c,t.r));
 const matureKinds:FarmMushroomLogNeighbors['matureKinds']={};let mossCount=0;
 for(const t of near)if(t.matureAt!==null&&t.matureAt<=at){matureKinds[t.kind]=(matureKinds[t.kind]??0)+1;if(t.moss?.ready)mossCount++;}
 return {treeCount:near.length,mossCount,matureKinds,qualityChance:Math.min(1,(near.length+mossCount)/40)};
}
/** Work integrates actual calendar segments and stops exactly at the first completed batch. */
export function farmMushroomLogProgress(from:number,to:number,needed:number):{earned:number;completedAt:number|null}{
 if(to<=from||needed<=0)return {earned:0,completedAt:needed<=0?from:null};
 let cursor=from,earned=0;
 while(cursor<to&&earned<needed){const cal=farmCalendar(cursor),end=Math.min(to,cal.nextDayAt),rate=cal.weather==='rain'?2:1,work=Math.min(needed-earned,(end-cursor)*rate);earned+=work;if(earned>=needed)return {earned,completedAt:Math.ceil(cursor+work/rate)};cursor=end;}
 return {earned,completedAt:null};
}
