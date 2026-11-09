import { FARM_ITEMS } from './farming';
import type { World } from './world';

/** Campus sharing consumes real produce; it grants no currencies, reputation or farming experience. */
export const FARM_SHARE_RULES={maxPortions:12,slots:4,lifetimeMs:2*60*60_000,reach:4,publicLineLimit:100_000} as const;
export const FARM_SHARE_STATIONS=[
  {id:'garden',name:'实践园东侧丰收摊',x:340,y:210},
  {id:'canteen1',name:'第一食堂丰收摊',x:620,y:588},
] as const;
export type FarmShareStationId=typeof FARM_SHARE_STATIONS[number]['id'];
export type FarmShareAudience='everyone'|'relations';
const shareItems=new Set(FARM_ITEMS.filter(i=>(i.food??0)>0).map(i=>i.id));
export const farmShareItemAllowed=(item:unknown):item is string=>typeof item==='string'&&shareItems.has(item);
export function farmShareSlotPoint(station:string,slot:number):{x:number;y:number}|null{
  const s=FARM_SHARE_STATIONS.find(s=>s.id===station);
  return s&&Number.isInteger(slot)&&slot>=0&&slot<FARM_SHARE_RULES.slots?{x:s.x+[-3,-1,1,3][slot],y:s.y}:null;
}
export function installFarmSharing(world:World){for(const s of FARM_SHARE_STATIONS)world.blockRect(s.x-4.4,s.y-1.15,s.x+4.4,s.y+.05);}
export interface FarmShareBasket {
  id:string;owner:number;ownerName:string;line:number;station:FarmShareStationId;slot:number;
  item:string;total:number;remaining:number;audience:FarmShareAudience;createdAt:number;expiresAt:number;
  mine:boolean;claimed:boolean;canTake:boolean;
}
export type FarmShareMsg=
  | {t:'farmShare';op:'state'}
  | {t:'farmShare';op:'place';station:FarmShareStationId;slot:number;item:string;quantity:number;audience:FarmShareAudience;rid:string}
  | {t:'farmShare';op:'take'|'reclaim';id:string;rid:string};
export interface FarmShareEffect {id:string;kind:'place'|'take'|'reclaim';station:FarmShareStationId;slot:number;item:string;count:number;actor:number;x:number;y:number}
export interface FarmShareState {
  t:'farmShare';at:number;line:number;baskets:FarmShareBasket[];mine:FarmShareBasket|null;
  rid?:string;accepted?:boolean;reason?:string;effect?:FarmShareEffect;
}
