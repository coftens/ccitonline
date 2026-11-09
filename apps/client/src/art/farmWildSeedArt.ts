import {farmAtlas} from './farmAssets';

type WildShape='root'|'flower'|'berry'|'mushroom';
type Rect=readonly [number,number,number,number];
interface WildArt {object:number;shape:WildShape;bounds:Rect;fruitSize?:readonly [number,number];shoulder?:Rect;leaves?:Rect}
/** Native inventory identities. Mature plants below are explicitly local-part composites, not native full strips. */
export const FARM_WILD_PLANT_ART:Record<string,WildArt>={
 wild_horseradish:{object:16,shape:'root',bounds:[0,0,16,16],shoulder:[3,9,10,3],leaves:[0,0,16,9]},
 wild_daffodil:{object:18,shape:'flower',bounds:[0,0,16,16]},
 wild_leek:{object:20,shape:'root',bounds:[0,0,16,16],shoulder:[5,10,7,2],leaves:[0,0,16,10]},
 wild_dandelion:{object:22,shape:'flower',bounds:[2,0,14,16]},
 wild_grape:{object:398,shape:'berry',bounds:[1,0,15,16],fruitSize:[8,9]},
 wild_spiceberry:{object:396,shape:'berry',bounds:[0,0,15,15],fruitSize:[8,8]},
 wild_sweetpea:{object:402,shape:'flower',bounds:[0,1,14,14]},
 wild_commonmushroom:{object:404,shape:'mushroom',bounds:[2,3,12,12]},
 wild_plum:{object:406,shape:'berry',bounds:[2,4,11,11],fruitSize:[7,7]},
 wild_hazelnut:{object:408,shape:'berry',bounds:[2,2,12,13],fruitSize:[7,8]},
 wild_blackberry:{object:410,shape:'berry',bounds:[0,0,16,16],fruitSize:[8,8]},
 wild_winterroot:{object:412,shape:'root',bounds:[3,2,8,14],shoulder:[5,8,6,3]},
 wild_crystalfruit:{object:414,shape:'berry',bounds:[1,0,15,15],fruitSize:[8,8]},
 wild_snowyam:{object:416,shape:'root',bounds:[2,0,12,15],shoulder:[4,3,8,3]},
 wild_crocus:{object:418,shape:'flower',bounds:[1,1,15,14]},
};
export const FARM_WILD_OBJECT_SPRITES:Record<string,number>={
 seed_mixed:770,seed_wild_spring:495,seed_wild_summer:496,seed_wild_autumn:497,seed_wild_winter:498,
 ...Object.fromEntries(Object.entries(FARM_WILD_PLANT_ART).filter(([id])=>id!=='wild_grape').map(([id,d])=>['forage_'+id.slice(5),d.object])),
};
const blank=(w:number,h:number)=>{const out=document.createElement('canvas');out.width=w;out.height=h;out.getContext('2d')!.imageSmoothingEnabled=false;return out;};
function part(c:CanvasRenderingContext2D,index:number,rect:Rect,x:number,y:number,w=rect[2],h=rect[3]){
 const image=farmAtlas('objects');if(!image)throw Error('Farm objects atlas is not loaded');
 c.drawImage(image,index%24*16+rect[0],Math.floor(index/24)*16+rect[1],rect[2],rect[3],x,y,w,h);
}
function wildFrame(c:CanvasRenderingContext2D,frame:number,x=0,y=0,rect:Rect=[0,0,16,32]){
 const image=farmAtlas('crops');if(!image)throw Error('Farm crops atlas is not loaded');
 c.drawImage(image,128+frame*16+rect[0],352+rect[1],rect[2],rect[3],x,y,rect[2],rect[3]);
}
/** Generic source23 cells are repositioned only; actual root collar stays at source y28. */
export function farmWildCropArt(kind:string,stage:number,footY=59):HTMLCanvasElement|null{
 if(!Object.hasOwn(FARM_WILD_PLANT_ART,kind))return null;
 const d=FARM_WILD_PLANT_ART[kind],native=blank(16,32),c=native.getContext('2d')!;
 if(stage<4){const s=Math.max(0,Math.min(2,Math.floor(stage)-1));wildFrame(c,[1,4,2][s],0,[-1,2,1][s]);}
 else if(d.shape==='root'){
  // Roots remain underground. Preserve only the native 2–3 pixel shoulder and the identifying leaf crown.
  if(d.leaves)part(c,d.object,d.leaves,0,26-d.leaves[3]);else wildFrame(c,2,0,1);
  const shoulder=d.shoulder!;part(c,d.object,shoulder,Math.floor((16-shoulder[2])/2),29-shoulder[3]);
  wildFrame(c,4,2,26,[2,24,3,3]);wildFrame(c,4,11,26,[10,24,3,3]);
 }else if(d.shape==='berry'){
  wildFrame(c,2,0,1);const [w,h]=d.fruitSize!;
  part(c,d.object,d.bounds,Math.floor((16-w)/2),27-h,w,h);
  // Front original leaves cover the fruit's lower edge so it grows on the plant, not on the soil.
  wildFrame(c,2,0,26,[0,25,16,3]);
 }else{
  const [x,y,w,h]=d.bounds;part(c,d.object,[x,y,w,h],x,29-h);
  if(d.shape==='flower')wildFrame(c,4,0,27,[0,25,16,2]);
 }
 const out=blank(32,64);out.getContext('2d')!.drawImage(native,0,footY-56,32,64);return out;
}
/** Harvested items stay complete native frames; source provenance never creates a second grape item. */
export function farmWildHarvestArt(kind:string):HTMLCanvasElement|null{
 if(!Object.hasOwn(FARM_WILD_PLANT_ART,kind))return null;
 const out=blank(20,20);part(out.getContext('2d')!,FARM_WILD_PLANT_ART[kind].object,[0,0,16,16],2,2);return out;
}
/** The modern mixed-flower icon is absent from the supplied atlas: original496 packet + three original flowers. */
export function farmWildSeedPacketArt(id:string):HTMLCanvasElement|null{
 if(id!=='seed_mixedflower')return null;if(!farmAtlas('objects'))return null;
 const out=blank(16,16),c=out.getContext('2d')!;part(c,496,[0,0,16,16],0,0);
 part(c,496,[3,5,1,1],3,6,10,9);
 for(const [index,x,y]of [[591,3,6],[597,8,6],[595,6,10]] as const)part(c,index,[0,0,16,10],x,y,5,4);
 return out;
}
