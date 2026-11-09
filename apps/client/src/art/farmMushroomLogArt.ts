import type {FarmSeason} from '@cziu/shared';
import {farmAtlas} from './farmAssets';
import {farmSpecialWoodMossArt} from './farmSpecialWoodlandArt';

export const FARM_MUSHROOM_LOG_ART={width:32,height:32,footY:31,top:6,scale:1} as const;
export const FARM_MUSHROOM_OBJECTS={forage_commonmushroom:404,forage_redmushroom:420,forage_purplemushroom:422,forage_morel:257,forage_chanterelle:281} as const;
export type FarmMushroomArtBase=keyof typeof FARM_MUSHROOM_OBJECTS;
export interface FarmMushroomLogArtState {status:'working'|'ready';growthStage?:0|1|2;output?:string;count?:number}
const blank=(w=32,h=32)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d',{willReadFrequently:true})!.imageSmoothingEnabled=false;return cv;};
export function farmMushroomArtBase(item:string):FarmMushroomArtBase|null{const base=item.replace(/_(silver|gold|iridium)$/,'');return Object.hasOwn(FARM_MUSHROOM_OBJECTS,base)?base as FarmMushroomArtBase:null;}
function object(index:number){const atlas=farmAtlas('objects');if(!atlas)throw Error('Mushroom object atlas is not loaded');const cv=blank(16,16);cv.getContext('2d')!.drawImage(atlas,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return cv;}
function neutralMushroom(){const cv=object(404),c=cv.getContext('2d')!,pixels=c.getImageData(0,0,16,16),palette=[[76,59,40],[171,164,124],[221,217,173],[245,234,197]];for(let i=0;i<pixels.data.length;i+=4)if(pixels.data[i+3]){const p=pixels.data,value=p[i]*.35+p[i+1]*.5+p[i+2]*.15,tone=palette[value<50?0:value<95?1:value<135?2:3];p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];}c.putImageData(pixels,0,0);return cv;}
const positions=[[17,21],[23,15],[25,26],[12,16],[27,20]] as const;

/** Separate accepted-harvest overlay; callers may shrink the cluster without shrinking its log. */
export function farmMushroomLogCropArt(output?:string,count=1,_season?:FarmSeason):HTMLCanvasElement{
 const cv=blank(),c=cv.getContext('2d')!,known=output?farmMushroomArtBase(output):null;
 if(known){
  const amount=Math.max(1,Math.min(5,Math.floor(Number.isFinite(count)?count:1))),sprite=object(FARM_MUSHROOM_OBJECTS[known]);
  for(let i=0;i<amount;i++){const[x,foot]=positions[i],w=known==='forage_morel'?7:9,h=known==='forage_morel'?12:known==='forage_chanterelle'?9:10;c.drawImage(sprite,x-Math.floor(w/2),foot-h,w,h);}
 }else{const sprite=neutralMushroom();for(const[x,y]of [[17,20],[23,16]])c.drawImage(sprite,x-4,y-9,8,9);}
 return cv;
}

/** Local composition from the supplied resource log, moss and mushroom pixels, not a native 1.6 log frame. */
export function farmMushroomLogArt(state:FarmMushroomLogArtState={status:'working',growthStage:0},season:FarmSeason='summer'):HTMLCanvasElement{
 const atlas=farmAtlas('objects');if(!atlas)throw Error('Mushroom log atlas is not loaded');
 const cv=blank(),c=cv.getContext('2d')!;
 // Original 32x32 resource log keeps the front cut rings, fork and rough bark.
 c.drawImage(atlas,32,400,32,32,2,11,28,20);
 const moss=farmSpecialWoodMossArt('oak',true);
 for(const[sx,sy,sw,sh,x,y,w,h]of [[17,79,7,7,13,23,6,4],[23,68,6,9,21,15,6,5],[18,88,8,5,18,27,6,3]])c.drawImage(moss,sx,sy,sw,sh,x,y,w,h);
 if(season==='winter'){
  // Sparse source snow sits on the upper bark; the fruiting bodies remain legible.
  const snow=farmAtlas('woodOakWinter');if(snow){c.drawImage(snow,18,15,6,3,18,12,6,2);c.drawImage(snow,10,22,4,2,11,18,4,1);}
 }
 if(state.status==='ready')c.drawImage(farmMushroomLogCropArt(state.output,state.count,season),0,0);
 else{
  // Unknown working/visitor state uses neutral native stems, not a private future mushroom or count.
  const sprite=neutralMushroom(),phase=state.growthStage??0;
  for(const[x,y]of [[14,24],[15,23],[16,23],[19,19],[20,18]])c.drawImage(sprite,8,11,1,1,x,y,1,1);
  for(const[x,y]of (phase===2?[[17,20],[23,16],[26,25]]:[[17,20],[23,16]])){
   if(phase===0)c.drawImage(sprite,7,10,3,4,x,y-1,2,2);
   else c.drawImage(sprite,x-2,y-(phase===1?6:8),phase===1?6:8,phase===1?7:9);
  }
 }
 return cv;
}

/** Resource icons only. Raw mushroom quality stars are appended by the existing item atlas path. */
export function farmMushroomLogItemArt(id:string):HTMLCanvasElement|null{
 if(id==='farm_mushroom_log')return farmMushroomLogArt({status:'working',growthStage:1});
 if(id==='farm_fried_mushroom')return object(205);
 const match=/^farm_(dried|pickle)_(morel|chanterelle)$/.exec(id);if(!match)return null;
 const cv=object(match[1]==='dried'?246:344),c=cv.getContext('2d')!,ingredient=object(match[2]==='morel'?257:281);c.drawImage(ingredient,5,6,8,8);return cv;
}
