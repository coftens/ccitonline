import {farmAtlas} from './farmAssets';

export type FarmResourceArtKind='solar_panel'|'lightning_rod'|'crystalarium';
export type FarmResourceArtStatus='empty'|'waiting'|'working'|'ready';
export const FARM_RESOURCE_ART={width:16,height:32,workingFrames:3,top:{solar_panel:2,lightning_rod:1,crystalarium:6}} as const;
export const FARM_RESOURCE_OBJECT_SPRITES:Readonly<Record<string,number>>={farm_hardwood:709,farm_quartz:80,farm_refined_quartz:338,farm_battery_pack:787};
const frames=new Map<string,ImageData>();
const canvas=(w:number,h:number)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d',{willReadFrequently:true})!.imageSmoothingEnabled=false;return cv;};
const dot=(c:CanvasRenderingContext2D,x:number,y:number,color:string,w=1,h=1)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
function nativeObject(index:number){const source=farmAtlas('objects');if(!source)return null;const out=canvas(16,16);out.getContext('2d')!.drawImage(source,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return out;}
function solar(c:CanvasRenderingContext2D,status:FarmResourceArtStatus,frame:number){
 // Missing original panel: a new compact silhouette with old blue-metal and iron-bar tones.
 dot(c,3,30,'#293340',10);dot(c,4,25,'#3c4859',2,6);dot(c,10,25,'#3c4859',2,6);
 dot(c,5,26,'#8497a8',1,4);dot(c,11,26,'#8497a8',1,3);dot(c,3,29,'#697d8b',10);dot(c,4,29,'#adbfbd',7);
 dot(c,1,2,'#23364d',14,24);dot(c,2,3,'#95c3da',12,1);dot(c,2,4,'#5684a1',1,20);dot(c,13,4,'#34516d',1,20);
 dot(c,3,4,'#1b375f',10,20);dot(c,2,24,'#7d94a6',12);dot(c,2,25,'#35445d',12);
 for(let row=0;row<5;row++)for(let col=0;col<3;col++){
  const x=3+col*3,y=4+row*4;
  dot(c,x,y,'#7ac5ec',3,1);dot(c,x,y+1,'#397ba9',3,2);dot(c,x+1,y+1,'#4d94c0',1,2);dot(c,x+2,y+2,'#275c93');
  if(status==='working'&&(row+col+frame)%5===0){dot(c,x,y+1,'#9bddee',2);dot(c,x+1,y+2,'#60b3d4');}
 }
 dot(c,3,3,'#d1e6dc');dot(c,12,24,'#9ca9ac');dot(c,7,25,'#b3a069',2);
 // A stepped right edge and lower ledge show panel thickness above the short stand.
 dot(c,14,5,'#344e6a',1,20);dot(c,13,25,'#1e344d',2);dot(c,3,26,'#263c51',11);dot(c,4,26,'#788a9c',7);
 dot(c,7,28,status==='ready'?'#bce87c':status==='working'?'#76cab2':'#445b62',2);
}
/** Fresh canvases protect the small immutable cache from Phaser texture disposal. */
export function farmResourceArt(kind:FarmResourceArtKind,status:FarmResourceArtStatus='empty',frame=0):HTMLCanvasElement{
 if(!['solar_panel','lightning_rod','crystalarium'].includes(kind))throw Error('Unknown resource facility artwork');
 const state=['empty','waiting','working','ready'].includes(status)?status:'empty',phase=state==='working'?Math.abs(Math.floor(Number.isFinite(frame)?frame:0))%3:0,key=`${kind}:${state}:${phase}`;
 let pixels=frames.get(key);if(!pixels){
  const out=canvas(16,32),c=out.getContext('2d')!;
  if(kind==='solar_panel')solar(c,state,phase);
  else{
   const source=farmAtlas('craftables');if(!source)throw Error('Resource facility atlas is not loaded');const index=kind==='lightning_rod'?9:21;
   c.drawImage(source,index%8*16,Math.floor(index/8)*32,16,32,0,0,16,32);
   if(kind==='lightning_rod'){
    if(state==='working'){dot(c,6+phase%2,2+phase,'#d7ecce');dot(c,phase===1?9:5,6+phase*3,'#91cbd2');dot(c,7,16-phase*2,'#9dd6cb');}
    if(state==='ready'){dot(c,6,2,'#d6e4a8',2);dot(c,6,25,'#bfdd8e',2);}
   }else if(state==='working'||state==='ready'){
    const sample=nativeObject(80);if(!sample)throw Error('Quartz sample artwork is not loaded');c.drawImage(sample,5,15,6,6);
    dot(c,5,27,state==='ready'?'#b8df78':'#58aeb6',2);dot(c,9,27,'#476c93',2);
    if(state==='working')dot(c,6+phase,14+phase,'#d2ece3');
   }
  }
  pixels=c.getImageData(0,0,16,32);frames.set(key,pixels);
 }
 const copy=canvas(16,32);copy.getContext('2d')!.putImageData(pixels,0,0);return copy;
}
export function farmResourceItemArt(id:string):HTMLCanvasElement|null{
 if(Object.hasOwn(FARM_RESOURCE_OBJECT_SPRITES,id))return nativeObject(FARM_RESOURCE_OBJECT_SPRITES[id]);
 const kind=id==='farm_solar_panel'?'solar_panel':id==='farm_lightning_rod'?'lightning_rod':id==='farm_crystalarium'?'crystalarium':null;if(!kind)return null;
 const out=canvas(32,32);out.getContext('2d')!.drawImage(farmResourceArt(kind),8,0);return out;
}
