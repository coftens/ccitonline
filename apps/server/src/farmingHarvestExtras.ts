import {createHash} from 'node:crypto';
import type {FarmStack} from '@cziu/shared';
export interface FarmHarvestIdentity {owner:number;medium:'plot'|'pot';target:string;cycle:string;crop:string}
/** Stable source-local draws; target identity persists through pot moves and request retries. */
function fiberSlot(identity:FarmHarvestIdentity,label:string,size:number):number{
 const source=`fiber:${label}:${identity.owner}:${identity.medium}:${identity.target}:${identity.cycle}`;
 const limit=256-256%size;
 for(let salt=0;;salt++)for(const byte of createHash('sha256').update(`${source}:${salt}`).digest())if(byte<limit)return byte%size;
}
export const farmHarvestYield=(identity:FarmHarvestIdentity,defaultYield:number)=>identity.crop==='fiber'?4+fiberSlot(identity,'yield',4):defaultYield;
export function farmHarvestExtras(identity:FarmHarvestIdentity):FarmStack[]{
 if(identity.crop==='fiber')return fiberSlot(identity,'mixed-seed',100)<10?[{item:'seed_mixed',count:1}]:[];
 if(identity.crop==='wheat')return [{item:'farm_straw',count:1}];
 if(identity.crop!=='sunflower')return [];
 const source=`sunflower:${identity.owner}:${identity.medium}:${identity.target}:${identity.cycle}`;
 // Reject 255 so 0,1,2 are exactly equiprobable within the accepted SHA byte domain.
 for(let salt=0;;salt++)for(const byte of createHash('sha256').update(`${source}:${salt}`).digest())if(byte<255){const count=byte%3;return [{item:'farm_sunflower_material',count:1},...(count?[{item:'seed_sunflower',count}]:[])];}
}
