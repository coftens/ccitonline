import type {FarmFruitKind,FarmSeason} from '@cziu/shared';
import {REMAINING_PALETTES as P,remainingCanvas as cv,remainingPart as part,remainingSlice as slice,remainingFit as fit,remainingShape as shape,remainingLine as line,remainingDot as dot,remainingRecolor as tint,remainingBounds as bounds} from './farmRemainingMaterials';

/** Independent tropical shapes, assembled from old palm leaf veins and orchard trunk/leaf parts. */
function bananaLeaf(w:number,h:number,flip=false,drop=0,split=false){
 const texture=part('treePalm',6,12,30,18),leaf=shape(w,h,[[0,h/3],[w/4,1],[w*2/3,0],[w-3,2],[w-1,h-2],[w*2/3,h-3],[w/3,h-2]],texture,P.green),c=leaf.getContext('2d')!;
 line(c,[[0,Math.floor(h/3)],[Math.floor(w/2),Math.floor(h/3)],[w-2,h-3]],P.green[3]);
 if(split){c.clearRect(w-5,h-5,1,3);c.clearRect(w-9,h-7,1,3);}
 const bent=cv(w,h+drop),b=bent.getContext('2d')!;for(let x=0;x<w;x++){const dy=Math.round(drop*(x/Math.max(1,w-1))**1.8);b.drawImage(leaf,x,0,1,h,x,dy,1,h);}
 return flip?fit(bent,bent.width,bent.height,true):bent;
}
function banana(stage:number,season:FarmSeason){
 const out=cv(48,80),c=out.getContext('2d')!,height=[15,26,39,54,66][stage],base=78,top=base-height,half=[2,3,4,5,6][stage],x=24;
 if(stage===4&&season==='winter'){
  const stalk=shape(15,33,[[1,31],[13,31],[12,20],[10,13],[9,3],[7,0],[6,15],[3,24]],part('treePalm',18,55,12,28),P.green);c.drawImage(stalk,17,46);line(c,[[23,74],[25,52]],P.green[3],2);for(const y of [61,67,73])line(c,[[21,y],[27,y-2]],[105,99,44]);return out;
 }
 const trunk=shape(half*2+2,height-8,[[0,height-10],[half*2+1,height-10],[half*2-1,13],[half,0],[2,14]],part('treePalm',18,55,12,28),P.green);c.drawImage(trunk,x-half-1,top+10);
 line(c,[[x+2,base-3],[x+3,top+22]],P.green[3],2);for(let y=top+25;y<base-2;y+=7)line(c,[[x-half+1,y],[x+half-1,y-3]],[105,99,44]);
 const w=[8,12,17,21,24][stage],h=Math.max(6,Math.floor(w/3)+4);
 // Unequal blades fan from separate points, two lower leaves droop and split.
 const leaves=[{w:w-4,h:h+1,left:true,y:top+7,drop:1},{w:w-1,h,left:false,y:top+12,drop:2},{w,h:h+2,left:true,y:top+21,drop:stage>1?6:2},{w:w-5,h:h+3,left:false,y:top+27,drop:stage>1?7:2}];
 for(const l of leaves){if(l.y>base-6)continue;const image=bananaLeaf(Math.max(6,l.w),l.h,l.left,l.drop,l.drop>2);c.drawImage(image,l.left?x-image.width+1:x-1,l.y);}
 // The newest leaf is curled and leans left instead of repeating a symmetrical tier.
 line(c,[[x,top+19],[x-3,top+8],[x-5,top+2],[x-2,top]],P.green[2],2);line(c,[[x-2,top],[x+1,top+2],[x,top+5]],P.green[3]);
 line(c,[[x-half-2,79],[x+half+2,79]],[85,66,39]);return out;
}
function mango(stage:number,season:FarmSeason){
 if(stage===4&&season==='winter')return part('fruitTrees',7*48,5*80,48,80);
 const out=cv(48,80),c=out.getContext('2d')!,height=[15,27,40,55,72][stage],top=78-height,w=[9,15,22,31,43][stage],h=Math.max(9,Math.floor(w*.85));
 const trunk=fit(part('fruitTrees',5*48+18,5*80+39,14,41),[4,5,7,9,13][stage],Math.floor(height*.65)+3);c.drawImage(trunk,24-Math.floor(trunk.width/2),80-trunk.height);
 const leaves=tint(part('fruitTrees',5*48,4*80,48,52),P.green);
 for(const[dx,dy,factor]of [[0,0,.85],[-Math.floor(w/5),Math.floor(h/4),.62],[Math.floor(w/5),Math.floor(h/4),.62],[0,Math.floor(h/3),.64]]){const ww=Math.max(4,Math.floor(w*factor)),hh=Math.max(4,Math.floor(h*factor));c.drawImage(fit(leaves,ww,hh),24-Math.floor(ww/2)+dx,top+dy);}
 return out;
}
export function farmTropicalTreeArt(kind:string,stage:number,season:FarmSeason='summer'):HTMLCanvasElement|null{
 if(kind!=='banana'&&kind!=='mango')return null;const at=Math.max(0,Math.min(4,Math.floor(stage)));return kind==='banana'?banana(at,season):mango(at,season);
}
export function farmTropicalSaplingArt(kind:'banana'|'mango'){
 const tree=farmTropicalTreeArt(kind,0)!,b=bounds(tree),out=cv(16,16),c=out.getContext('2d')!;c.drawImage(slice(tree,b.left,b.top,b.right-b.left,b.bottom-b.top),4,0,8,12);
 // A small native orchard bare-root base keeps saplings distinct from seed packets.
 const root=part('fruitTrees',18,70,12,10);c.drawImage(root,4,10,8,6);dot(c,8,11,P.green[1]);return out;
}
/** Existing six species retain their exact prior anchors; tropical fruit sits on its real new crown. */
export function farmFruitAnchors(kind:FarmFruitKind):readonly (readonly [number,number])[]{
 return kind==='banana'?[[6,-35],[-2,-31],[9,-25]]:kind==='mango'?[[-11,-45],[10,-53],[4,-45]]:[[-12,-49],[11,-59],[7,-37]];
}
