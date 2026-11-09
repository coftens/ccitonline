import { farmAtlas } from './farmAssets';
import type { FarmSprinklerAttachment } from '@cziu/shared';

/** The supplied objects atlas predates the attachment sprites. Reuse its metal heads and fertilizer hopper. */
export function farmAttachmentArt(kind:FarmSprinklerAttachment):HTMLCanvasElement|null {
  const atlas=farmAtlas('objects');if(!atlas)return null;
  const cv=document.createElement('canvas');cv.width=cv.height=16;
  const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  const part=(id:number,x:number,y:number,w:number,h:number,dx:number,dy:number)=>c.drawImage(atlas,id%24*16+x,Math.floor(id/24)*16+y,w,h,dx,dy,w,h);
  if(kind==='pressure_nozzle'){
    part(621,1,3,14,9,1,2);
    part(599,6,9,4,5,6,10);
  }else{
    part(368,3,2,10,12,3,3);
    part(621,4,3,8,4,4,0);
    part(599,6,12,4,3,6,13);
  }
  return cv;
}
