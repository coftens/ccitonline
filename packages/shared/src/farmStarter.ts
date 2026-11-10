import {FARM_CROP_BY_ID,FARM_STARTER_CROP_IDS} from './farmCrops';
/** Existing first-claim contents. Shared presentation must never create another reward path. */
export const FARM_STARTER_ITEMS:Readonly<Record<string,number>>=Object.freeze(Object.fromEntries([...FARM_STARTER_CROP_IDS.map(id=>[FARM_CROP_BY_ID[id].seed,id==='cabbage'?8:4] as const),['screw',2],['wire',2]]));
export const FARM_STARTER_TOOLS=['farm_tool_hoe','farm_tool_water','farm_tool_harvest','farm_tool_pickaxe','farm_tool_axe','farm_tool_scythe'] as const;
export interface FarmClaimedMessage {t:'farmClaimed';acct:number;rid:string;at:number;items:Record<string,number>;tools:readonly string[]}
