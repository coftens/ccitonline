import {farmAtlas} from './farmAssets';
import {farmGardenItemArt} from './farmGardenArt';

/** Reuse the supplied jar silhouette and tea-leaf pixels; keep its glass rim and highlights. */
export function farmTeaProcessingArt(id:string):HTMLCanvasElement|null{
 if(id!=='farm_pickle_tea_leaf')return null;
 const atlas=farmAtlas('objects');if(!atlas)return null;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
 const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.drawImage(atlas,344%24*16,Math.floor(344/24)*16,16,16,0,0,16,16);
 const pixels=c.getImageData(0,0,16,16),p=pixels.data;
 // Retain the native light/shadow values while tinting only the jar's contents.
 for(let y=7;y<14;y++)for(let x=4;x<12;x++){
  const i=(y*16+x)*4;if(!p[i+3]||p[i]<70||p[i+1]>p[i]||p[i+2]>p[i]*.8)continue;
  const light=p[i];p[i]=Math.round(light*.59);p[i+1]=Math.round(light*.72);p[i+2]=Math.round(light*.28);
 }
 c.putImageData(pixels,0,0);
 const leaf=farmGardenItemArt('farm_tea_leaf');
 if(leaf){c.drawImage(leaf,3,2,10,12,5,7,6,6);leaf.width=leaf.height=1;}
 return canvas;
}
