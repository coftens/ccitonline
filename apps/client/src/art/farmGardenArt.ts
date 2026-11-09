import { farmAtlas,type FarmAtlasName } from './farmAssets';
import type { FarmFertilizerKind } from '@cziu/shared';
import {farmFertilizerArt,farmFertilizerShape,farmFertilizerTone} from './farmFertilizerArt';

/** Native parts are verified in the supplied older sheets; tea and a working garden pot are campus composites. */
export const FARM_GARDEN_ART={
  potWidth:32,potHeight:32,potOrigin:{x:16,y:31},soilOrigin:{x:16,y:16},plantLift:15,
  teaWidth:32,teaHeight:64,teaOrigin:{x:16,y:59},teaCrownTop:[44,40,34,28,24],
} as const;
export const FARM_GARDEN_MATERIALS={
  leaves:{atlas:'bushes',x:0,y:96,w:32,h:32},root:{atlas:'fruitTrees',x:20,y:149,w:9,h:10},
  pot:{atlas:'townInterior',x:256,y:216,w:16,h:8},rim:{atlas:'townInterior',x:259,y:216,w:10,h:2},
  leafItem:251,cupItem:395,
} as const;
const blank=(w:number,h:number)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;};
function patch(atlas:FarmAtlasName,x:number,y:number,w:number,h:number):HTMLCanvasElement{
  const source=farmAtlas(atlas);if(!source)throw Error(`Garden material ${atlas} is not loaded`);
  const canvas=blank(w,h),c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source,x,y,w,h,0,0,w,h);return canvas;
}
const material=(part:typeof FARM_GARDEN_MATERIALS.leaves|typeof FARM_GARDEN_MATERIALS.root|typeof FARM_GARDEN_MATERIALS.pot|typeof FARM_GARDEN_MATERIALS.rim)=>patch(part.atlas,part.x,part.y,part.w,part.h);
const object=(index:number)=>patch('objects',index%24*16,Math.floor(index/24)*16,16,16);
function leaves(){
  const leaf=material(FARM_GARDEN_MATERIALS.leaves),c=leaf.getContext('2d')!,pixels=c.getImageData(0,0,32,32);
  // Retain each original light/shadow pixel; move its blue evergreen palette to tea-green foliage.
  for(let i=0;i<pixels.data.length;i+=4){const p=pixels.data;if(!p[i+3])continue;const g=p[i+1];p[i]=Math.round(20+g*.30);p[i+1]=Math.round(36+g*.64);p[i+2]=Math.round(16+g*.20);}
  c.putImageData(pixels,0,0);return leaf;
}

/** All tea stages use the fixed root collar (16,59); taking leaves changes only the mature bud overlay. */
export function farmTeaArt(stage:number,hasLeaves:boolean):HTMLCanvasElement{
  const at=Math.max(0,Math.min(4,Math.floor(stage))),canvas=blank(32,64),c=canvas.getContext('2d')!,leaf=leaves(),root=material(FARM_GARDEN_MATERIALS.root);
  c.imageSmoothingEnabled=false;c.drawImage(root,11,50);
  const [w,h]=[[10,11],[14,15],[20,21],[27,27],[32,32]][at],x=Math.floor((32-w)/2),y=56-h;
  c.drawImage(leaf,0,0,32,32,x,y,w,h);
  if(at===4&&hasLeaves){
    const bud=blank(5,5),b=bud.getContext('2d')!;b.drawImage(leaf,13,3,5,5,0,0,5,5);
    const pixels=b.getImageData(0,0,5,5);for(let i=0;i<pixels.data.length;i+=4){const p=pixels.data;if(!p[i+3])continue;p[i]=Math.min(225,p[i]+74);p[i+1]=Math.min(235,p[i+1]+65);p[i+2]=Math.min(155,p[i+2]+41);}b.putImageData(pixels,0,0);
    for(const[bx,by]of [[5,28],[14,25],[22,32]] as const)c.drawImage(bud,bx,by);
    bud.width=bud.height=1;
  }
  root.width=root.height=leaf.width=leaf.height=1;return canvas;
}

/** Pot body and soil only. Reuse the actual plant texture above this; redraw farmPotFrontArt after the plant. */
export function farmPotArt(wet:boolean,fertilizer?:FarmFertilizerKind|null):HTMLCanvasElement{
  const canvas=blank(32,32),c=canvas.getContext('2d')!,vessel=material(FARM_GARDEN_MATERIALS.pot);c.imageSmoothingEnabled=false;
  c.drawImage(vessel,0,16,32,16);
  c.fillStyle=wet?'#473929':'#86613c';c.fillRect(9,13,14,1);c.fillRect(6,14,20,4);c.fillRect(8,18,16,2);
  c.fillStyle=wet?'#715435':'#b98a50';for(const[x,y]of [[10,15],[15,14],[20,16],[12,17],[23,15]] as const)c.fillRect(x,y,1,1);
  if(wet){c.fillStyle='#8fae9c';c.fillRect(8,16,3,1);c.fillStyle='#9bbda6';c.fillRect(21,15,1,1);}
  if(fertilizer){
    c.save();c.globalAlpha=wet?.85:.7;c.fillStyle=farmFertilizerTone(fertilizer);
    // Keep the root collar and the front lip clear; use the same tiny grain shapes as field soil.
    for(const[x,y]of [[8,15],[22,15]] as const)for(const[dx,dy,w,h]of farmFertilizerShape(fertilizer))c.fillRect(x+dx,y+dy,w,h);
    c.restore();
  }
  const rim=farmPotFrontArt();c.drawImage(rim,0,0);vessel.width=vessel.height=rim.width=rim.height=1;return canvas;
}

/** Narrow original front lip hides the root's lowest pixels; neither leaves nor the entire pot are redrawn. */
export function farmPotFrontArt():HTMLCanvasElement{
  const canvas=blank(32,32),c=canvas.getContext('2d')!,rim=material(FARM_GARDEN_MATERIALS.rim);c.imageSmoothingEnabled=false;c.drawImage(rim,6,18,20,4);rim.width=rim.height=1;return canvas;
}

/** Optional inspection mark; callers show it only for the selected pot, never as a permanent large UI badge. */
export function farmPotFertilizerMarkArt(fertilizer:FarmFertilizerKind):HTMLCanvasElement{
  const source=farmFertilizerArt(fertilizer),canvas=blank(8,8),c=canvas.getContext('2d')!;
  c.imageSmoothingEnabled=false;if(source){c.drawImage(source,0,0,8,8);source.width=source.height=1;}return canvas;
}

export function farmGardenItemArt(id:string):HTMLCanvasElement|null{
  if(id==='farm_garden_pot'){
    const pot=farmPotArt(false),canvas=blank(16,16),c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(pot,2,12,28,20,1,4,14,10);pot.width=pot.height=1;return canvas;
  }
  if(id==='farm_tea_sapling'){
    const plant=farmTeaArt(1,false),canvas=blank(16,16),c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(plant,8,39,16,22,2,0,12,16);plant.width=plant.height=1;return canvas;
  }
  if(id==='farm_tea_leaf'){
    const leaf=object(FARM_GARDEN_MATERIALS.leafItem),canvas=blank(16,16),c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
    c.drawImage(leaf,4,2,9,7,4,2,9,7);c.drawImage(leaf,3,9,10,6,3,8,10,6);
    c.fillStyle='#769a42';for(const[x,y]of [[6,12],[7,11],[7,10],[8,9],[8,8],[9,7],[9,6],[9,5]] as const)c.fillRect(x,y,1,1);
    c.fillStyle='#a9bc66';c.fillRect(9,10,3,1);leaf.width=leaf.height=1;return canvas;
  }
  if(id==='farm_green_tea'){
    const cup=object(FARM_GARDEN_MATERIALS.cupItem),c=cup.getContext('2d')!,pixels=c.getImageData(0,0,16,16);
    for(let y=3;y<8;y++)for(let x=6;x<12;x++){const i=(y*16+x)*4,p=pixels.data;if(p[i+3]&&p[i]<155&&p[i+1]<125){p[i]=73;p[i+1]=116;p[i+2]=54;}}
    c.putImageData(pixels,0,0);c.fillStyle='#a6ba6b';c.fillRect(8,5,3,1);return cup;
  }
  return null;
}
