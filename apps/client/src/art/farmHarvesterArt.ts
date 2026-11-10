import type { FarmSeason } from '@cziu/shared';
import { farmAtlasCrop } from './farmAssets';

export const FARM_HARVESTER_HUT_ART = { width:48, height:64, top:2, scale:2, footX:24, footY:64 } as const;
export const FARM_HARVESTER_HELPER_ART = { width:16, height:16, scale:1, footX:8, footY:15 } as const;
export type FarmHarvesterPose = 'idle' | 'walk' | 'harvest' | 'carry';
const frameIndex=(frame:number)=>((Math.floor(Number.isFinite(frame)?frame:0)%4)+4)%4;
const blank=(w:number,h:number)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d')!.imageSmoothingEnabled=false;return cv;};

/** Verified front/side/back native bounce rows; west mirrors the source's east-facing eye and arm. */
export function farmHarvesterHelperArt(dir:0|1|2|3,pose:FarmHarvesterPose,frame:number,helper=0){
 const step=pose==='idle'?0:frameIndex(frame),row=dir===0?0:dir===3?4:2;
 // Raised-arm front frames are a distinct harvest pose, not a guessed directional walk strip.
 const source=pose==='harvest'?farmAtlasCrop('harvesterHelper',64+step*16,48,16,16):farmAtlasCrop('harvesterHelper',step*16,row*16,16,16);
 const p=source.getContext('2d')!,pixels=p.getImageData(0,0,16,16),palettes=[[107,166,83],[209,158,66],[150,117,183]];
 const tone=palettes[((helper%3)+3)%3];
 for(let i=0;i<pixels.data.length;i+=4){const d=pixels.data,r=d[i],g=d[i+1],b=d[i+2];if(!d[i+3]||r<85||Math.max(r,g,b)-Math.min(r,g,b)>26||r>231)continue;const l=(r+g+b)/3/205;d[i]=Math.min(238,Math.round(tone[0]*l));d[i+1]=Math.min(241,Math.round(tone[1]*l));d[i+2]=Math.min(238,Math.round(tone[2]*l));}p.putImageData(pixels,0,0);
 const cv=blank(16,16),c=cv.getContext('2d')!;if(dir===1&&pose!=='harvest'){c.translate(16,0);c.scale(-1,1);}c.drawImage(source,0,0);c.setTransform(1,0,0,1,0,0);
 if(pose==='carry'){const bag=farmHarvesterBagArt();c.drawImage(bag,0,0,16,16,dir===1?0:dir===2?7:4,7,8,8);bag.width=bag.height=1;}
 source.width=source.height=1;return cv;
}

/** The original four seasonal roofs remain intact; working light uses the supplied lamp pixels. */
export function farmHarvesterHutArt(season:FarmSeason='summer',lit=false){
 const source=farmAtlasCrop('harvesterHut',['spring','summer','autumn','winter'].indexOf(season)*48,0,48,64);
 if(lit){const glow=farmAtlasCrop('harvesterHut',192,0,24,16),c=source.getContext('2d')!;c.drawImage(glow,0,0,24,16,12,47,24,16);glow.width=glow.height=1;}
 return source;
}

export function farmHarvesterBagArt(){return farmAtlasCrop('harvesterHut',208,48,16,16);}
export function farmHarvesterItemArt(id:string){
 if(id!=='farm_harvester_hut')return null;const cv=blank(32,32),c=cv.getContext('2d')!,source=farmHarvesterHutArt();c.drawImage(source,0,0,48,64,4,0,24,32);source.width=source.height=1;return cv;
}
