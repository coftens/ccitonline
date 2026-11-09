import type {FarmSeason,FarmTapperKind,FarmWoodKind} from '@cziu/shared';
import {farmAtlas,type FarmAtlasName} from './farmAssets';
import {farmMahoganyArt,farmMahoganySeedArt} from './farmMahoganyArt';
import {farmSpecialWoodTreeArt,farmSpecialWoodMossArt} from './farmSpecialWoodlandArt';

export const FARM_WOOD_TREE_ART={width:48,height:96,root:{x:24,y:95},crownBottom:64,tapper:{x:16,y:59,width:16,height:32},trunkHit:{left:12,top:61,right:36,bottom:96}} as const;
export const FARM_WOOD_TREE_WIDTH=48,FARM_WOOD_TREE_HEIGHT=96;
const seasons:Record<'oak'|'maple'|'pine',Record<FarmSeason,FarmAtlasName>>={
 oak:{spring:'woodOakSpring',summer:'woodOakSummer',autumn:'woodOakAutumn',winter:'woodOakWinter'},
 maple:{spring:'woodMapleSpring',summer:'woodMapleSummer',autumn:'woodMapleAutumn',winter:'woodMapleWinter'},
 // The supplied pine has no separate summer sheet; its original spring pixels are reused.
 pine:{spring:'woodPineSpring',summer:'woodPineSpring',autumn:'woodPineAutumn',winter:'woodPineWinter'},
};
const stages:readonly (readonly [number,number,number,number])[]=[[32,128,16,16],[0,128,16,16],[16,128,16,16],[0,96,16,32]];
const blank=(w:number,h:number)=>{const out=document.createElement('canvas');out.width=w;out.height=h;return out;};
const clampStage=(stage:number)=>Number.isFinite(stage)?Math.max(0,Math.min(4,Math.floor(stage))):0;
export const farmWoodTreeHeight=(stage:number,kind?:FarmWoodKind,_variant=1)=>kind==='mushroom'?[8,12,22,41,80][clampStage(stage)]:kind==='mystic'?[8,14,29,51,92][clampStage(stage)]:kind==='green_rain'?[8,15,28,45,92][clampStage(stage)]:kind==='fern'?[8,10,26,48,92][clampStage(stage)]:[8,16,20,32,96][clampStage(stage)];
export const farmWoodTreeAtlas=(kind:'oak'|'maple'|'pine',season:FarmSeason='summer'):FarmAtlasName=>{
 if(!Object.hasOwn(seasons,kind))throw Error('Unknown woodland tree');
 return seasons[kind][season]??seasons[kind].summer;
};
function bounds(source:HTMLCanvasElement){
 const pixels=source.getContext('2d')!.getImageData(0,0,source.width,source.height).data;
 let left=source.width,top=source.height,right=0,bottom=0;
 for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++)if(pixels[(y*source.width+x)*4+3]){left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);}
 return {left,top,right,bottom};
}
function object(index:number):HTMLCanvasElement|null{
 const source=farmAtlas('objects');if(!source)return null;const out=blank(16,16),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.drawImage(source,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return out;
}

/** Native young stages and mature canopy/root parts share the fixed (24,95) foot. */
export function farmWoodTreeArt(kind:FarmWoodKind,stage:number,season:FarmSeason='summer',fertilized=false,variant=1):HTMLCanvasElement{
 const special=farmSpecialWoodTreeArt(kind,stage,season,variant,fertilized);if(special)return special;
 if(kind==='mahogany')return farmMahoganyArt(stage,season,fertilized);
 const sheet=farmAtlas(farmWoodTreeAtlas(kind as 'oak'|'maple'|'pine',season));if(!sheet)throw Error('Woodland atlas is not loaded');
 const at=clampStage(stage),out=blank(48,96),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;
 if(at===4){
  c.drawImage(sheet,0,144,16,16,16,80,16,16);
  c.drawImage(sheet,0,0,48,96,0,0,48,96);
 }else{
  const[x,y,w,h]=stages[at],piece=blank(w,h),p=piece.getContext('2d')!;p.imageSmoothingEnabled=false;p.drawImage(sheet,x,y,w,h,0,0,w,h);
  const box=bounds(piece);c.drawImage(piece,16,96-box.bottom);piece.width=piece.height=1;
  if(fertilized){
   const image=c.getImageData(0,0,48,96),data=image.data;
   for(let i=0;i<data.length;i+=4){
    // Preserve the source contact shadow; tint only solid seed/plant pixels while young.
    if(data[i+3]<230)continue;data[i]=Math.min(255,Math.round(data[i]*.72+58));data[i+1]=Math.round(data[i+1]*.75);data[i+2]=Math.round(data[i+2]*.82+7);
   }
   c.putImageData(image,0,0);
  }
 }
 return out;
}

/** Moss is a separate removable overlay, never baked into the old tree pixels. */
export function farmWoodMossArt(kind:FarmWoodKind,stage=4,variant=1,ready=false):HTMLCanvasElement{
 return stage===4?farmSpecialWoodMossArt(kind,ready,variant):blank(48,96);
}
export function farmWoodArtMetrics(kind:FarmWoodKind,variant=1){
 const x=kind==='fern'?14:16,y=kind==='fern'?64:kind==='mushroom'||kind==='mystic'?62:59;
 return {width:48,height:96,root:{x:24,y:95},heightAboveRoot:farmWoodTreeHeight(4,kind,variant),crownBottom:kind==='mushroom'?55:64,
  tapper:{x,y,width:16,height:32,centerX:x+8,bottomY:y+32},trunkHit:{left:kind==='fern'?13:12,top:61,right:36,bottom:96}} as const;
}

/** Native ordinary tapper; the absent heavy frame is a hardwood-palette/band adaptation. */
export function farmTapperArt(kind:FarmTapperKind='normal'):HTMLCanvasElement{
 if(kind!=='normal'&&kind!=='heavy')throw Error('Unknown tapper artwork');
 const sheet=farmAtlas('craftables');if(!sheet)throw Error('Craftable atlas is not loaded');
 const out=blank(16,32),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(sheet,16,416,16,32,0,0,16,32);
 if(kind==='normal')return out;
 const original=c.getImageData(0,0,16,32),image=c.getImageData(0,0,16,32),p=image.data;
 const wood:Record<string,readonly [number,number,number]>={'75,18,1':[70,12,10],'90,5,0':[95,32,33],'127,42,15':[143,47,44],'211,123,29':[219,96,47],'175,85,21':[164,51,28],'154,66,17':[143,47,44]};
 for(let i=0;i<p.length;i+=4){const tone=wood[`${p[i]},${p[i+1]},${p[i+2]}`];if(p[i+3]&&tone){p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];}}
 c.putImageData(image,0,0);
 const band=blank(2,2);
 const b=band.getContext('2d')!,source=blank(16,32);source.getContext('2d')!.putImageData(original,0,0);b.drawImage(source,7,11,2,2,0,0,2,2);c.drawImage(band,0,0,2,2,3,19,10,2);
 const result=c.getImageData(0,0,16,32);for(let i=3;i<result.data.length;i+=4)result.data[i]=original.data[i];c.putImageData(result,0,0);band.width=band.height=source.width=source.height=1;
 return out;
}

const nativeItems:Record<string,number>={farm_acorn:309,farm_maple_seed:310,farm_pine_cone:311,farm_pine_tar:726,farm_oak_resin:725,farm_maple_syrup:724};
export function farmWoodlandItemArt(id:string):HTMLCanvasElement|null{
 if(id==='farm_mahogany_seed')return farmMahoganySeedArt();
 if(Object.hasOwn(nativeItems,id))return object(nativeItems[id]);
 if(id==='farm_tapper'||id==='farm_heavy_tapper'){
  if(!farmAtlas('craftables'))return null;const out=blank(32,32),source=farmTapperArt(id==='farm_tapper'?'normal':'heavy');out.getContext('2d')!.drawImage(source,8,0);source.width=source.height=1;return out;
 }
 if(id==='farm_tree_fertilizer'){
  const out=object(477),pine=farmAtlas('woodPineSpring');if(!out||!pine)return null;const c=out.getContext('2d')!,alpha=c.getImageData(0,0,16,16).data;
  const tree=blank(48,96),t=tree.getContext('2d')!;t.drawImage(pine,0,0,48,96,0,0,48,96);const b=bounds(tree);c.imageSmoothingEnabled=false;c.fillStyle='#5f7c32';c.fillRect(4,6,9,8);c.drawImage(tree,b.left,b.top,b.right-b.left,b.bottom-b.top,5,4,6,10);
  const data=c.getImageData(0,0,16,16);for(let i=3;i<data.data.length;i+=4)data.data[i]=alpha[i];c.putImageData(data,0,0);tree.width=tree.height=1;return out;
 }
 if(id==='farm_maple_bread'){
  const out=object(216),syrup=object(724);if(!out||!syrup)return null;const c=out.getContext('2d')!,image=c.getImageData(0,0,16,16),colors=syrup.getContext('2d')!.getImageData(0,0,16,16).data,palette=new Map<string,readonly [number,number,number]>();
  for(let i=0;i<colors.length;i+=4)if(colors[i+3]&&colors[i]>colors[i+1]&&colors[i+1]>colors[i+2]){const rgb=[colors[i],colors[i+1],colors[i+2]] as const;palette.set(rgb.join(','),rgb);}
  const tones=[...palette.values()].sort((a,b)=>a[0]+a[1]+a[2]-b[0]-b[1]-b[2]),glaze=[tones[Math.floor(tones.length/2)],tones[tones.length-1]];
  for(const[n,[x,y]]of [[8,6],[9,5],[10,4],[7,7],[6,8],[9,6]].entries()){const i=(y*16+x)*4;if(!image.data[i+3])continue;const tone=glaze[n%2];image.data[i]=tone[0];image.data[i+1]=tone[1];image.data[i+2]=tone[2];}
  c.putImageData(image,0,0);syrup.width=syrup.height=1;return out;
 }
 return null;
}
