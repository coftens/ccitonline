import {farmSoybeanCropArt,farmByproductItemArt} from './farmByproductArt';
import { farmHeldToolArt } from './farmToolAtlas';
import { farmAtlas, type FarmAtlasName } from './farmAssets';
import { farmAttachmentArt } from './farmAttachmentArt';
import { farmRiceArt,farmPaddyItemArt } from './farmPaddyArt';
import {farmFertilizerShape,farmFertilizerTone,type FarmFertilizerArtInput} from './farmFertilizerArt';
import type { FarmSprinklerAttachment,FarmSeason } from '@cziu/shared';
import {farmWildCropArt,farmWildHarvestArt} from './farmWildSeedArt';
import {farmRemainingCropArt,farmRemainingCropHarvestArt} from './farmRemainingCropArt';
export {farmScarecrowArt} from './farmScarecrowArt';
/** Farm environment is cropped from the supplied source atlases; no replacement crop drawings. */
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** Every growing plant shares one root collar, not the bottom of a floating item icon. */
export const FARM_CROP_FOOT_Y = 59;

function canvas(w:number,h:number){
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;
  const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;return {cv,c};
}

function source(name:FarmAtlasName):HTMLImageElement {
  const image=farmAtlas(name);if(!image)throw new Error(`Farm atlas ${name} is not loaded`);return image;
}
/** Each crop occupies 128×32, with eight 16×32 phase cells. No inventory produce is used here. */
export const FARM_CROP_SPRITES:Record<string,{index:number;frames:readonly number[];produce:number;regrowFrame?:number;flowerColor?:readonly [number,number,number]}>={
  cabbage:{index:19,frames:[1,2,4,5],produce:278},
  cauliflower:{index:2,frames:[1,2,4,6],produce:190},
  melon:{index:7,frames:[1,2,4,6],produce:254},
  tomato:{index:8,frames:[1,2,4,6],produce:256,regrowFrame:7},
  wheat:{index:11,frames:[1,2,4,5],produce:262},
  kale:{index:5,frames:[1,2,4,5],produce:250},
  greenbean:{index:1,frames:[1,2,4,6],produce:188,regrowFrame:7},
  hops:{index:37,frames:[1,2,4,6],produce:304,regrowFrame:7},
  grape:{index:38,frames:[1,2,4,6],produce:398,regrowFrame:7},
  sunflower:{index:30,frames:[1,2,4,5],produce:421},
  beet:{index:22,frames:[1,2,4,5],produce:284},
  potato:{index:3,frames:[1,2,4,6],produce:192},
  radish:{index:12,frames:[1,2,4,5],produce:264},
  corn:{index:15,frames:[1,2,4,6],produce:270,regrowFrame:7},
  strawberry:{index:36,frames:[1,2,4,6],produce:400,regrowFrame:7},
  pumpkin:{index:18,frames:[1,2,4,6],produce:276},
  bluejazz:{index:27,frames:[1,2,4,5],produce:597,flowerColor:[88,132,238]},
  poppy:{index:28,frames:[1,2,4,5],produce:376,flowerColor:[248,144,55]},
  fairyrose:{index:31,frames:[1,2,4,5],produce:595,flowerColor:[232,108,152]},
  parsnip:{index:0,frames:[1,2,4,5],produce:24},
  tulip:{index:26,frames:[1,2,4,5],produce:591,flowerColor:[255,124,143]},
  garlic:{index:4,frames:[1,2,4,5],produce:248},
  rhubarb:{index:6,frames:[1,2,4,6],produce:252},
  blueberry:{index:9,frames:[1,2,4,6],produce:258,regrowFrame:7},
  hotpepper:{index:10,frames:[1,2,4,6],produce:260,regrowFrame:7},
  redcabbage:{index:13,frames:[1,2,4,6],produce:266},
  starfruit:{index:14,frames:[1,2,4,6],produce:268},
  summerspangle:{index:29,frames:[1,2,4,5],produce:593,flowerColor:[255,194,119]},
  amaranth:{index:39,frames:[1,2,4,5],produce:300},
  artichoke:{index:17,frames:[1,2,4,6],produce:274},
  cranberries:{index:21,frames:[1,2,4,6],produce:282,regrowFrame:7},
  eggplant:{index:16,frames:[1,2,4,6],produce:272,regrowFrame:7},
  yam:{index:20,frames:[1,2,4,5],produce:280},
  coffee:{index:40,frames:[1,2,4,6],produce:433,regrowFrame:7},
  ancientfruit:{index:24,frames:[1,2,4,6],produce:454,regrowFrame:7},
  sweetgemberry:{index:32,frames:[1,2,4,6],produce:417},
};
const objectRect=(id:number):[number,number,number,number]=>[(id%24)*16,Math.floor(id/24)*16,16,16];

class Pen {
  constructor(readonly c:CanvasRenderingContext2D){}
  box(x:number,y:number,w:number,h:number,color:string){this.c.fillStyle=color;this.c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
  line(x:number,y:number,u:number,v:number,color:string,w=1){const n=Math.max(Math.abs(u-x),Math.abs(v-y),1);for(let i=0;i<=n;i++)this.box(x+(u-x)*i/n,y+(v-y)*i/n,w,w,color);}
  oval(x:number,y:number,w:number,h:number,color:string){
    for(let iy=0;iy<h;iy++)for(let ix=0;ix<w;ix++)if(((ix+.5-w/2)/(w/2))**2+((iy+.5-h/2)/(h/2))**2<=1)this.box(x+ix,y+iy,1,1,color);
  }
  poly(points:[number,number][],color:string){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    for(let y=Math.floor(Math.min(...ys));y<Math.ceil(Math.max(...ys));y++)for(let x=Math.floor(Math.min(...xs));x<Math.ceil(Math.max(...xs));x++){
      let inside=false;
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [ax,ay]=points[i],[bx,by]=points[j];
        if((ay>y+.5)!==(by>y+.5)&&x+.5<(bx-ax)*(y+.5-ay)/(by-ay)+ax)inside=!inside;
      }
      if(inside)this.box(x,y,1,1,color);
    }
  }
  leaf(x:number,y:number,side:number,color:string){
    this.box(x,y,2,5,'#426338');this.box(x+side*2-(side<0?5:0),y-2,6,4,color);
    this.box(x+side*3-(side<0?3:0),y-3,4,2,color);
    this.box(x+side*2-(side<0?3:0),y,4,1,'#bdd27b');
  }
}

/** Repeated at world scale: no checkerboard or pre-cut plot outlines. */
export function farmMeadowArt(season='spring'):HTMLCanvasElement {
  const sheet:FarmAtlasName=season==='summer'?'outdoorsSummer':season==='autumn'?'outdoorsAutumn':season==='winter'?'outdoorsWinter':'outdoors';
  const {cv,c}=canvas(128,128),image=source(sheet);
  // Open farm ground, not the dense meadow/grass blades used for weeds.
  // Both source tiles are full interior ground tiles, so repetition has no cut grass borders.
  for(let y=0;y<128;y+=32)for(let x=0;x<128;x+=32)c.drawImage(image,16+((x/32+y/32)%2)*16,144,16,16,x,y,32,32);
  return cv;
}

/** Growing forms are rooted at (16,59); whole harvested produce uses farmHarvestArt instead. */
export function farmCropArt(kind:string,stage:number,regrowing=false,season:FarmSeason='summer'):HTMLCanvasElement {
  if(kind==='soybean')return farmSoybeanCropArt(stage,FARM_CROP_FOOT_Y);
  const remaining=farmRemainingCropArt(kind,stage,regrowing,season,FARM_CROP_FOOT_Y);if(remaining)return remaining;
  const wild=farmWildCropArt(kind,stage,FARM_CROP_FOOT_Y);if(wild)return wild;
  if(kind==='rice')return farmRiceArt(stage,FARM_CROP_FOOT_Y);
  const def=FARM_CROP_SPRITES[kind];if(!def)throw new Error(`Unknown crop sprite: ${kind}`);
  // Regrowing stems remain full-size and fruitless until mature; never shrink them back into seeds.
  const {cv,c}=canvas(32,64),frame=regrowing&&stage<4&&def.regrowFrame!==undefined?def.regrowFrame:def.frames[Math.max(0,Math.min(3,stage-1))];
  // Original crop roots cluster near source y=28. Position that row at the shared earth anchor.
  const x=(def.index%2)*128+frame*16,y=Math.floor(def.index/2)*32;
  c.drawImage(source('crops'),x,y,16,32,0,FARM_CROP_FOOT_Y-56,32,64);
  if(stage>=4&&def.flowerColor){
    // Original mature flowers keep their green stem in frame 5 and tint only the frame-6 petal mask.
    const bloom=canvas(16,32);bloom.c.drawImage(source('crops'),def.index%2*128+6*16,y,16,32,0,0,16,32);
    const pixels=bloom.c.getImageData(0,0,16,32),tint=def.flowerColor;
    for(let i=0;i<pixels.data.length;i+=4)if(pixels.data[i+3])for(let channel=0;channel<3;channel++)pixels.data[i+channel]=Math.round(pixels.data[i+channel]*tint[channel]/255);
    bloom.c.putImageData(pixels,0,0);c.drawImage(bloom.cv,0,FARM_CROP_FOOT_Y-56,32,64);
  }
  return cv;
}

export function farmHarvestArt(kind:string):HTMLCanvasElement {
  if(kind==='soybean'){const {cv,c}=canvas(20,20);c.drawImage(farmByproductItemArt('crop_soybean')!,2,2);return cv;}
  const remaining=farmRemainingCropHarvestArt(kind);if(remaining)return remaining;
  const wild=farmWildHarvestArt(kind);if(wild)return wild;
  if(kind==='rice'){const {cv,c}=canvas(20,20),grain=farmPaddyItemArt('crop_rice');if(grain)c.drawImage(grain,2,2);return cv;}
  const def=FARM_CROP_SPRITES[kind];if(!def)throw new Error(`Unknown crop produce: ${kind}`);
  const {cv,c}=canvas(20,20);c.drawImage(source('objects'),...objectRect(def.produce),2,2,16,16);return cv;
}

export function farmWaterStationArt():{canvas:HTMLCanvasElement;ax:number;ay:number}{
  const {cv,c}=canvas(68,66),p=new Pen(c);
  p.oval(3,50,59,10,'rgba(52,43,27,.22)');
  p.box(5,50,56,5,'#97744b');p.box(7,49,52,2,'#d1b77b');
  p.box(14,17,29,33,'#577e83');p.oval(13,12,31,11,'#aac5b7');p.oval(16,14,25,7,'#477982');
  p.box(16,22,3,23,'#86aeaa');p.box(38,22,3,23,'#365e66');p.box(14,28,29,3,'#b8b990');p.box(14,43,29,3,'#afb78f');
  p.box(40,33,12,4,'#c3c6a2');p.box(49,34,4,8,'#9ba99a');p.box(44,28,3,6,'#d8d2ac');p.box(41,27,9,2,'#b56e48');
  p.box(48,44,3,5,'#91ccd2');p.box(45,51,12,2,'#80b8c1');
  p.box(3,22,3,30,'#70533b');p.box(1,17,17,12,'#4e4434');p.box(3,19,13,8,'#e0c88e');
  c.font=`10px ${FONT}`;c.textAlign='center';c.textBaseline='middle';c.fillStyle='#4b6554';c.fillText('水',9,23);
  return {canvas:cv,ax:30,ay:54};
}

export function farmBasketArt():HTMLCanvasElement {
  const {cv,c}=canvas(28,24),p=new Pen(c);
  p.box(3,8,22,13,'#65492e');p.box(5,9,18,11,'#b48a4d');
  for(let y=11;y<20;y+=4)p.box(4,y,20,1,'#ddbb79');p.box(3,7,22,3,'#ddbb79');
  p.line(6,8,9,2,'#785536',2);p.line(9,2,19,2,'#785536',2);p.line(19,2,22,8,'#785536',2);
  return cv;
}

export function farmToolArt(tool:'hoe'|'water'|'seed'|'pickaxe'|'axe'|'scythe',grade=0,crop='cabbage',dir=0,step=0):HTMLCanvasElement {
  return farmHeldToolArt(tool,grade,crop,dir,step);
}
/** A unified dirt surface; adjacency bits are N/E/S/W, and only exposed edges form a soil rim. */
export function paintFarmSoil(c:CanvasRenderingContext2D,x:number,y:number,wet:boolean,neighbors:number,seed:number,fertilized:FarmFertilizerArtInput=false){
  // The sheet contains one connected 16-mask terrain set, followed by its watered counterpart.
  const tiles:[number,number][]=[[0,0],[0,2],[1,3],[1,2],[0,1],[0,3],[1,0],[1,1],[3,3],[3,2],[2,3],[2,2],[3,0],[3,1],[2,0],[2,1]];
  const [tx,ty]=tiles[neighbors&15];c.imageSmoothingEnabled=false;
  c.drawImage(source('soil'),tx*16+(wet?64:0),ty*16,16,16,x,y,32,32);
  if(fertilized){
    c.save();c.globalAlpha=wet?.82:.66;c.fillStyle=farmFertilizerTone(fertilized);
    const jitter=((seed%3)+3)%3;
    // Three sparse deposits stay beside the plant collar; family, tier and tint remain readable.
    for(const[gx,gy]of [[5+jitter,8],[23,6+jitter],[6+jitter,23]])
      for(const[dx,dy,w,h]of farmFertilizerShape(fertilized))c.fillRect(x+gx+dx,y+gy+dy,w,h);
    c.restore();
  }
}

/** Original sprinkler inventory sprites also represent the placed machines. */
export function farmSprinklerArt(kind:'sprinkler'|'sprinkler_plus'|'sprinkler_iridium',attachment?:FarmSprinklerAttachment|null):HTMLCanvasElement {
  const id={sprinkler:599,sprinkler_plus:621,sprinkler_iridium:645}[kind],{cv,c}=canvas(32,32);
  c.drawImage(source('objects'),...objectRect(id),0,-1,32,32);
  const extra=attachment?farmAttachmentArt(attachment):null;
  if(extra)c.drawImage(extra,attachment==='enricher'?16:8,attachment==='enricher'?12:0);
  return cv;
}

export function farmWitheredArt(_kind:string):HTMLCanvasElement {
  const {cv,c}=canvas(32,64);
  // Native dead-crop variants occupy crop row 25, rather than a recolored living plant.
  c.drawImage(source('crops'),192,384,16,32,0,FARM_CROP_FOOT_Y-56,32,64);return cv;
}

export function farmDebrisArt(kind:'weed'|'branch'|'stone'|'boulder'|'stump'|'ore',_damage=0,grade=0):HTMLCanvasElement {
  const {cv,c}=canvas(32,48),image=source('objects');
  if(kind==='stump'||kind==='boulder'){
    // Resource clumps occupy a 2×2 source block. Preserve the complete silhouette in one gameplay cell.
    c.drawImage(image,0,kind==='stump'?400:448,32,32,0,13,32,32);
  }else {
    const id=kind==='weed'?674:kind==='branch'?294:kind==='stone'?450:[751,290,764,765][Math.max(0,Math.min(3,grade))];
    c.drawImage(image,...objectRect(id),0,13,32,32);
  }
  return cv;
}

/** Original connected wood fence: full-height sprites retain the post caps. */
export function farmFenceArt(vertical=false):HTMLCanvasElement {
  const {cv,c}=canvas(32,64);
  c.drawImage(source('fence'),vertical?0:16,vertical?32:64,16,32,0,-1,32,64);return cv;
}

const TRACTOR_GREEN='#6f9677',TRACTOR_LIGHT='#a9c19a',TRACTOR_DARK='#385a4c';

function tractorWheel(p:Pen,x:number,y:number,w:number,h:number,frame:number){
  p.oval(x,y,w,h,'#2f3a32');p.oval(x+2,y+1,w-4,h-2,'#435348');
  const vertical=h>w;
  if(vertical){
    for(let yy=y+3+frame*3;yy<y+h-2;yy+=6){p.line(x+1,yy,x+4,yy+2,'#788375');p.line(x+w-5,yy+2,x+w-2,yy,'#788375');}
  }else{
    for(let xx=x+3+frame*3;xx<x+w-2;xx+=6){p.line(xx,y+1,xx+2,y+4,'#788375');p.line(xx+2,y+h-5,xx,y+h-2,'#788375');}
  }
  p.oval(x+w/2-3,y+h/2-3,6,6,'#b9c3a0');p.box(x+w/2-1,y+h/2-1,2,2,'#586c5c');
}

/** Generic, unidentifiable operator only while mounted; seated body is behind the controls. */
function tractorDriver(p:Pen,x:number,y:number,dir:number){
  p.box(x-5,y+1,11,10,'#647c62');p.box(x-3,y+3,7,9,'#9fb188');
  p.oval(x-5,y-8,11,11,'#d3a378');p.box(x-6,y-9,12,4,'#5b6150');
  p.box(x-4,y-11,8,3,'#b6b890');
  if(dir===0){p.box(x-3,y-3,1,1,'#534839');p.box(x+3,y-3,1,1,'#534839');p.box(x-1,y,3,1,'#986c4b');}
  else if(dir===1){p.box(x-4,y-3,1,1,'#534839');p.box(x-6,y-1,2,2,'#d3a378');}
  else if(dir===2){p.box(x+3,y-3,1,1,'#534839');p.box(x+5,y-1,2,2,'#d3a378');}
  else {p.box(x-5,y-6,10,6,'#655d48');p.box(x-3,y-1,6,2,'#8a8569');}
  p.box(x-8,y+3,4,7,'#c99e71');p.box(x+6,y+3,4,7,'#c99e71');
}

/** Attachment is projected ahead of the chassis, never used as a replacement for the growing plants. */
function tractorAttachment(p:Pen,tool:'hoe'|'water'|'seed'|'harvest',dir:number,working:boolean){
  const side=dir===1||dir===2;
  const forward=dir===1?9:dir===2?55:32;
  if(side){
    const x=dir===1?2:52,y=39;
    p.box(dir===1?9:47,y+5,9,3,'#7b8e7b');
    if(tool==='hoe'){
      p.box(x,y+2,9,14,'#688274');p.box(x,y+1,10,3,'#b0bda4');
      for(let k=0;k<3;k++)p.line(x+(dir===1?1:8),y+5+k*5,x+(dir===1?-1:10),y+8+k*5,'#d4d6bd',2);
    }else if(tool==='water'){
      p.box(x+2,y-2,5,23,'#5b8d93');p.box(x+2,y-2,2,23,'#b5d4cf');
      for(let k=0;k<3;k++)p.box(x+(dir===1?0:6),y+k*8,4,3,working?'#8fc8cb':'#c1cbb2');
    }else if(tool==='seed'){
      p.box(x,y+1,10,15,'#6e663c');p.box(x+1,y-2,8,15,'#cbb06b');
      p.box(x+2,y-3,6,3,'#edcf83');p.box(x+3,y+4,4,4,'#7f944f');p.box(x+3,y+14,4,5,'#576a4f');
    }else{
      p.box(x,y-2,10,24,'#6b7f68');p.box(x+2,y-1,5,22,'#c4b875');
      for(let yy=y;yy<y+21;yy+=4)p.box(x+(dir===1?0:7),yy,4,2,'#d9d3a7');
    }
    return;
  }
  const y=dir===3?9:58;
  p.box(30,y+(dir===3?8:-5),4,8,'#7e947d');
  if(tool==='hoe'){
    p.box(forward-19,y,38,5,'#556e61');p.box(forward-18,y,36,2,'#b5c5aa');
    for(let x=forward-16;x<=forward+16;x+=8)p.line(x,y+2,x+(dir===3?-1:1),y+(dir===3?-4:9),'#c3c9b4',2);
  }else if(tool==='water'){
    p.box(forward-23,y+1,46,3,'#82b4b6');p.box(forward-21,y,42,1,'#d0e0cd');
    for(const x of [forward-19,forward-6,forward+6,forward+19])p.box(x,y+(dir===3?-2:3),3,4,working?'#8bc5ce':'#bdcdb8');
  }else if(tool==='seed'){
    p.box(forward-14,y-5,28,10,'#816a3e');p.box(forward-12,y-6,24,8,'#d7b76d');
    p.box(forward-9,y-7,18,3,'#f0d58b');p.box(forward-5,y-4,10,4,'#809653');
    for(const x of [forward-9,forward,forward+9])p.box(x,y+4,3,5,'#5b6b4f');
  }else{
    p.box(forward-23,y-3,46,9,'#557462');p.box(forward-21,y-3,42,3,'#c3b672');
    for(let x=forward-20;x<forward+22;x+=5)p.box(x,y+(dir===3?-6:5),3,6,'#d6d4ae');
    p.box(forward-17,y+1,34,2,'#7c8d66');
  }
}

/** Four-view electric farm machine. 64×72 frame, ground centre/feet anchor (32,54). */
export function farmTractorArt(dir:number,tool:'hoe'|'water'|'seed'|'harvest',wheelFrame:number,mounted:boolean):HTMLCanvasElement {
  const {cv,c}=canvas(64,72),p=new Pen(c),frame=wheelFrame%2;
  const side=dir===1||dir===2;
  if(dir===3)tractorAttachment(p,tool,dir,false);
  if(side){
    const facingLeft=dir===1;
    // Mirroring just the chassis keeps projection and the steering position legible in both side views.
    c.save();if(facingLeft){c.translate(64,0);c.scale(-1,1);}
    tractorWheel(p,9,38,19,20,frame);tractorWheel(p,41,40,15,17,frame);
    p.box(14,32,36,16,TRACTOR_DARK);p.box(17,29,34,14,TRACTOR_GREEN);p.box(18,29,32,3,TRACTOR_LIGHT);
    p.box(32,23,20,16,'#83a587');p.box(34,22,17,3,'#b4c8a1');
    p.box(48,28,5,13,'#38594d');for(let y=30;y<40;y+=3)p.box(48,y,4,1,'#abbda2');
    p.box(50,26,4,3,'#f0d794');p.box(19,21,11,11,'#4a5140');p.box(18,20,12,4,'#8b8c64');
    p.line(29,24,34,31,'#4e5b4b',2);p.oval(27,20,10,5,'#a9b79e');p.oval(29,21,6,3,'#40594c');
    p.box(12,36,17,4,'#9eb891');p.box(39,38,16,3,'#a6bc93');
    p.box(26,44,15,3,'#c7bd85');p.box(32,35,4,4,'#e1c975');p.box(34,36,2,1,'#f5e9a7');
    if(tool==='water'){p.oval(10,16,13,15,'#7eaaa8');p.box(12,18,3,10,'#bbd0c3');p.box(13,14,7,3,'#c9d5bb');}
    if(mounted){c.restore();tractorDriver(p,dir===1?42:22,19,dir);}
    else c.restore();
    tractorAttachment(p,tool,dir,false);
  }else{
    tractorWheel(p,7,32,12,26,frame);tractorWheel(p,45,32,12,26,frame);
    tractorWheel(p,11,12,10,17,frame);tractorWheel(p,43,12,10,17,frame);
    p.box(18,13,28,40,TRACTOR_DARK);p.box(20,12,24,39,TRACTOR_GREEN);p.box(21,12,22,3,TRACTOR_LIGHT);
    if(dir===0){
      p.box(22,32,20,18,'#83a587');p.box(23,31,18,3,'#b8caa3');
      p.box(23,43,18,7,'#36584a');for(let x=25;x<40;x+=3)p.box(x,44,1,5,'#a9b89e');
      p.box(20,39,4,4,'#efdb99');p.box(40,39,4,4,'#efdb99');
      p.box(25,15,14,11,'#454b3c');p.box(25,14,14,4,'#92916b');
      if(mounted)tractorDriver(p,32,17,dir);
      p.oval(25,26,14,6,'#b3c1aa');p.oval(28,27,8,3,'#3d584a');p.box(31,29,2,5,'#536b58');
    }else{
      p.box(22,10,20,18,'#91ae8b');p.box(23,10,18,3,'#c1cea7');
      for(let x=25;x<40;x+=3)p.box(x,16,1,8,'#51705a');
      p.box(20,10,4,3,'#e9d59a');p.box(40,10,4,3,'#e9d59a');
      p.oval(26,28,12,5,'#9eaf98');p.oval(29,29,6,2,'#3e5548');
      if(mounted)tractorDriver(p,32,31,dir);
      p.box(25,39,14,8,'#4a5140');p.box(25,39,14,3,'#92916b');
    }
    p.box(14,31,6,5,'#a4bc95');p.box(44,31,6,5,'#a4bc95');
    p.box(20,51,24,3,'#c4b37c');p.box(20,50,3,3,'#bd7150');p.box(41,50,3,3,'#bd7150');
    if(tool==='water'){
      const tankY=dir===0?18:34;
      p.oval(44,tankY,11,15,'#78a5a6');p.box(45,tankY+3,2,10,'#bdd0bd');
      p.box(46,tankY-1,7,3,'#c4d6c2');p.box(45,tankY+10,9,2,'#4d7e83');
    }
    if(dir===0)tractorAttachment(p,tool,dir,false);
  }
  return cv;
}

export function farmTractorShadowArt():HTMLCanvasElement {
  const {cv,c}=canvas(64,40),p=new Pen(c);p.oval(6,6,52,29,'rgba(37,44,28,.20)');p.oval(12,12,41,20,'rgba(37,44,28,.11)');return cv;
}
