import type {FarmQuality} from './farmProgression';
import {farmRollQuality} from './farmProgression';
export * from './farmTruffleCatalog';
export const FARM_TRUFFLE_RULES={level:6,maxShelters:1,cols:2,rows:2,points:3,sniffMs:20_000,digMs:650,dailyLimit:2,cooldownMs:120*60_000,searchRadius:8,treeRadius:3,walkSpeed:2.4,xp:7} as const;
/** Campus-specific iridium opportunity; the remaining probability retains the old unfertilized roll. */
export function farmTruffleQuality(level:number,u:number):FarmQuality{const lv=Math.max(0,Math.min(10,Number.isFinite(level)?level:0)),p=Math.max(0,lv-5)*.01,roll=Math.max(0,Math.min(1-Number.EPSILON,Number.isFinite(u)?u:1-Number.EPSILON));return roll<p?'iridium':farmRollQuality(lv,null,(roll-p)/(1-p));}
export const farmTruffleDoor=(c:number,r:number)=>({x:128+(c+1)*2,y:110+(r+2)*2+.8});
export type FarmTrufflePhase='idle'|'walking'|'sniffing'|'ready'|'waiting';
export interface FarmTrufflePoint {index:number;c:number;r:number;revision:number;status:'queued'|'walking'|'sniffing'|'ready'|'collected';sniffMs:number;item:string|null;quality:FarmQuality|null}
export interface FarmTrufflePig {x:number;y:number;phase:FarmTrufflePhase;route:[number,number][];routeRemainingMs:number;target:{c:number;r:number;ready:boolean}|null}
export interface FarmTruffleOuting {id:string;startedAt:number;index:number;points:FarmTrufflePoint[];pig:FarmTrufflePig}
export interface FarmTruffleState {revision:number;qualified:boolean;shelterId:string|null;at:number;active:boolean;usedToday:number;nextStartAt:number;outing:FarmTruffleOuting|null;dig:{outingId:string;index:number;pointRevision:number;readyAt:number}|null}
/** Visitors receive current physical appearance only, never quota, seed, output identity or all future points. */
export interface FarmTruffleAppearance {pig:FarmTrufflePig;active:boolean}
export type FarmTruffleMsg=
 | {t:'farm';op:'truffle-feed-craft';recipe:'potato'|'corn';quantity:number;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'truffle-start'|'truffle-shelter-pick';id:string;c:number;r:number;expectedRevision:number;rid:string}
 | {t:'farm';op:'truffle-dig-start'|'truffle-dig';toolRevision?:number;outingId:string;index:number;pointRevision:number;c:number;r:number;dir:number;rid:string};
export interface FarmTruffleMessage {t:'farmTruffle';owner:number;at:number;state?:FarmTruffleState;appearance:FarmTruffleAppearance|null}
export interface FarmTruffleAnimation {t:'farm-truffle-anim';event:string;by:number;owner:number;outingId:string;index:number;c:number;r:number;actorX:number;actorY:number;dir:number;grade:number;durationScale?:number;item:string;count:1;at:number}
