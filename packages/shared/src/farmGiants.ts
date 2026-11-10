import {farmCellCenter} from './farming';
export const FARM_GIANT_RULES={size:3,chance:.01,requiredHits:3,hitMs:620,bonusMin:9,bonusMax:18} as const;
export type FarmGiantKind='cauliflower'|'melon'|'pumpkin'|'powdermelon'|'qifruit';
export const FARM_GIANT_KINDS:readonly FarmGiantKind[]=['cauliflower','melon','pumpkin','powdermelon','qifruit'];
export const farmGiantKind=(kind:unknown):kind is FarmGiantKind=>typeof kind==='string'&&FARM_GIANT_KINDS.includes(kind as FarmGiantKind);
export interface FarmGiantView {id:string;kind:FarmGiantKind;c:number;r:number;cols:3;rows:3;formedAt:number;hits:number;requiredHits:3;yieldCount?:number}
export interface FarmGiantEffect {id:string;kind:FarmGiantKind;c:number;r:number;hits:number;broken:boolean}
export type FarmGiantMsg={t:'farm';op:'giant-hit';toolRevision?:number;id:string;rid:string};
export function farmGiantCells(g:Pick<FarmGiantView,'c'|'r'>):[number,number][]{return Array.from({length:9},(_,i)=>[g.c+i%3,g.r+Math.floor(i/3)]);}
export const farmGiantContains=(g:Pick<FarmGiantView,'c'|'r'>,c:number,r:number)=>c>=g.c&&c<g.c+3&&r>=g.r&&r<g.r+3;
export const farmGiantCenter=(g:Pick<FarmGiantView,'c'|'r'>)=>farmCellCenter(g.c+1,g.r+1);
export const farmGiantDistance=(g:Pick<FarmGiantView,'c'|'r'>,p:{x:number;y:number})=>{const at=farmGiantCenter(g);return Math.hypot(Math.max(0,Math.abs(p.x-at.x)-3),Math.max(0,Math.abs(p.y-at.y)-3));};
