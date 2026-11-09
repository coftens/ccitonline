import type {FarmSeason} from '@cziu/shared';
import {REMAINING_PALETTES as P,remainingCanvas as cv,remainingObject as object,remainingCropPart as crop,remainingPart as part,remainingSlice as slice,remainingFit as fit,remainingShape as shape,remainingLeaf as leaf,remainingBlade as blade,remainingDot as dot,remainingLine as line,remainingRecolor as tint,remainingBounds as bounds} from './farmRemainingMaterials';

/** The supplied atlas has no native growth strips for these nine; every image is an explicit composition. */
export const FARM_REMAINING_CROP_IDS=['carrot','summersquash','broccoli','powdermelon','cactus','fiber','pineapple','taro','qifruit'] as const;
export type FarmRemainingCropKind=typeof FARM_REMAINING_CROP_IDS[number];
export const farmIsRemainingCrop=(kind:string):kind is FarmRemainingCropKind=>(FARM_REMAINING_CROP_IDS as readonly string[]).includes(kind);
const regrows=new Set<string>(['summersquash','broccoli','cactus','pineapple']);
const point=(x:number,y:number):readonly [number,number]=>[x,y];

export function farmRemainingProduceArt(kind:FarmRemainingCropKind|'banana'|'mango'):HTMLCanvasElement{
 const out=cv(16,16),c=out.getContext('2d')!;
 if(kind==='cactus')return object(90);
 if(kind==='fiber')return object(771);
 if(kind==='carrot'){
  c.drawImage(shape(9,13,[[2,0],[6,0],[8,3],[5,10],[3,12],[2,9],[0,3]],object(78),P.orange),4,3);
  c.drawImage(fit(slice(crop(0,5),2,12,12,10),9,6),3,0);
 }else if(kind==='summersquash'){
  c.drawImage(shape(14,12,[[0,2],[2,0],[5,0],[6,3],[7,5],[11,6],[13,9],[12,11],[7,11],[4,9],[3,6],[3,3]],slice(crop(7,6),4,19,10,10),P.yellow),1,3);dot(c,1,2,P.green[1],3,3);
 }else if(kind==='broccoli'){
  line(c,[[8,14],[8,7]],P.green[2],3);
  for(const[x,y,w,h]of [[2,3,7,7],[7,2,7,7],[4,1,7,8],[3,6,7,5]])c.drawImage(shape(w,h,[[0,2],[2,0],[w-3,0],[w-1,2],[w-1,h-3],[w-3,h-1],[2,h-1],[0,h-3]],slice(crop(2,6),3,18,10,9),P.green),x,y);
 }else if(kind==='powdermelon'){
  c.drawImage(shape(14,12,[[3,0],[10,0],[13,3],[13,8],[10,11],[3,11],[0,8],[0,3]],slice(crop(7,6),4,17,11,11),P.frost),1,3);line(c,[[7,2],[8,0],[11,0]],P.green[2]);for(const x of [5,9])line(c,[[x,5],[x-1,10],[x,13]],P.frost[2]);
 }else if(kind==='pineapple'){
  c.drawImage(shape(11,11,[[3,0],[7,0],[10,3],[9,8],[6,10],[2,9],[0,5],[1,2]],slice(crop(17,6),3,12,10,13),P.yellow),3,5);
  for(const[x,y]of [[5,7],[9,7],[4,10],[8,10],[7,13]]){line(c,[[x,y],[x+1,y+1]],P.yellow[0]);dot(c,x+1,y,P.yellow[4]);}
  c.drawImage(blade(6,7),3,0);c.drawImage(blade(5,7,true),8,0);
 }else if(kind==='taro'){
  c.drawImage(shape(12,10,[[3,0],[8,0],[11,3],[10,7],[7,9],[2,8],[0,4]],object(280),P.purple),2,5);for(const y of [8,11])line(c,[[4,y],[11,y-1]],P.purple[3]);line(c,[[7,6],[8,1]],P.green[2]);c.drawImage(leaf(6,4,P.green,true),8,0);
 }else if(kind==='qifruit'){
  c.drawImage(shape(13,12,[[3,0],[9,0],[12,3],[11,9],[8,11],[3,10],[0,7],[0,3]],slice(crop(7,6),2,16,12,12),P.cyan),1,4);
  dot(c,3,7,P.cyan[0],4,3);dot(c,8,7,P.cyan[0],4,3);line(c,[[6,7],[8,7]],P.cyan[0]);dot(c,4,7,P.cyan[3]);dot(c,9,7,P.cyan[3]);line(c,[[5,12],[8,13],[10,11]],P.cyan[1]);c.drawImage(fit(slice(crop(32,6),2,0,12,9),8,5),5,0);
 }else if(kind==='banana'){
  for(const[x,y]of [[2,3],[5,2],[8,4]])c.drawImage(shape(6,10,[[0,0],[2,1],[2,5],[4,7],[5,7],[4,9],[1,8],[0,5]],object(270),P.yellow),x,y);dot(c,3,1,P.green[1],7,3);
 }else if(kind==='mango'){
  c.drawImage(shape(12,14,[[4,0],[9,1],[11,5],[10,10],[6,13],[2,12],[0,8],[1,3]],object(636),P.orange),2,2);c.drawImage(leaf(7,4),7,0);line(c,[[6,4],[5,7]],P.yellow[4]);
 }
 return out;
}
function young(kind:FarmRemainingCropKind,stage:number){
 let out=cv(),c=out.getContext('2d')!;
 if(stage===1){
  c.drawImage(slice(crop(0,1),5,24,6,5),5,24);
  if(kind==='fiber')out=tint(out,P.green);else if(kind==='qifruit'||kind==='powdermelon')out=tint(out,kind==='qifruit'?P.cyan:P.frost);else if(kind==='summersquash'||kind==='pineapple')out=tint(out,P.yellow);
  else if(kind==='cactus'){out=cv();c=out.getContext('2d')!;line(c,[[5,27],[10,27]],P.green[2]);dot(c,7,26,P.green[4]);}
  else if(kind==='taro'){out=cv();out.getContext('2d')!.drawImage(fit(slice(farmRemainingProduceArt('taro'),2,5,12,10),6,4),5,25);}return out;
 }
 if(kind==='cactus'){c.drawImage(fit(part('desert',48,130,15,30),5,8),6,21);return out;}
 const palette=['powdermelon','qifruit','broccoli'].includes(kind)?P.bluegreen:P.green;
 line(c,[[8,28],[8,20]],palette[1]);c.drawImage(leaf(5,4,palette),3,20);c.drawImage(leaf(5,4,palette),8,19);return out;
}
function plant(kind:FarmRemainingCropKind,stage:number,regrowing:boolean){
 if(stage<=2)return young(kind,stage);let out=cv(),c=out.getContext('2d')!,mature=stage===4&&!regrowing;
 if(kind==='carrot'){
  for(const points of [[[8,28],[6,20],[3,16]],[[8,28],[8,19],[9,13]],[[8,28],[11,21],[14,18]]])line(c,points.map(([x,y])=>point(x,y)),P.green[2]);
  for(const[x,y,side]of [[5,20,-1],[6,22,-1],[8,17,1],[8,20,-1],[11,21,1],[12,19,1],[7,25,-1]]){line(c,[[x,y],[x+side*3,y-1]],P.green[1]);dot(c,x+side*3,y-2,P.green[3]);dot(c,x+side*2,y-1,P.green[4]);}
  if(mature)c.drawImage(fit(slice(farmRemainingProduceArt(kind),4,3,9,8),7,5),5,24);line(c,[[7,28],[7,18]],P.green[1]);
 }else if(kind==='summersquash'||kind==='powdermelon'){
  line(c,[[2,27],[8,25],[14,27]],P.green[0]);for(const[x,y]of [[0,19],[7,18],[3,14]])c.drawImage(leaf(8,8,kind==='powdermelon'?P.bluegreen:P.green),x,y);
  if(mature){c.drawImage(fit(farmRemainingProduceArt(kind),11,10),3,20);if(kind==='powdermelon')c.drawImage(leaf(6,4,P.bluegreen),2,26);}else if(kind==='summersquash')dot(c,10,24,P.yellow[3],2,2);
 }else if(kind==='broccoli'){
  line(c,[[8,28],[8,12]],P.green[2],2);for(const[x,y]of [[0,21],[7,18],[1,15]])c.drawImage(leaf(8,7,P.bluegreen),x,y);
  if(mature)c.drawImage(fit(farmRemainingProduceArt(kind),12,12),2,7);else c.drawImage(leaf(7,6,P.bluegreen),5,10);
 }else if(kind==='cactus'){
  const h=stage===3?17:23;c.drawImage(fit(part('desert',64,119,16,41),9,h),5,29-h);c.drawImage(fit(part('desert',48,130,15,30),6,12),1,15);
  if(mature)for(const[x,y]of [[6,6],[1,15],[11,13]])c.drawImage(fit(slice(object(90),3,0,9,5),4,3),x,y);
 }else if(kind==='fiber'){
  for(const[x,y,w,h]of [[0,13,8,15],[6,9,8,20],[10,16,6,12]])c.drawImage(fit(object(676),w,h),x,y);
  if(mature)for(const[x,y]of [[3,12],[8,8],[12,14]]){line(c,[[x,27],[x,y],[x+1,y-2]],P.green[3]);dot(c,x+1,y-1,P.green[4]);dot(c,x-1,y+1,P.green[2]);}
 }else if(kind==='pineapple'){
  for(const[x,y,flip]of [[0,16,0],[8,16,1],[3,13,0]])c.drawImage(blade(8,15,!!flip),x,y);
  if(mature)c.drawImage(fit(farmRemainingProduceArt(kind),11,15),3,10);else c.drawImage(blade(7,12),5,15);
 }else if(kind==='taro'){
  for(const[x,y,w,h,tx,ty]of [[0,9,10,12,6,27],[6,5,10,13,8,27],[2,18,9,10,8,28]]){line(c,[[tx,ty],[x+Math.floor(w/2),y+Math.floor(h/2)]],P.purple[2]);c.drawImage(leaf(w,h,P.green,true),x,y);}
  if(mature){line(c,[[6,28],[10,28]],P.purple[2]);dot(c,8,27,P.purple[3]);}
 }else if(kind==='qifruit'){
  for(const[x,y]of [[0,19],[7,19],[3,13]])c.drawImage(leaf(8,8,P.bluegreen),x,y);line(c,[[8,28],[8,16]],P.bluegreen[0]);if(mature){c.drawImage(fit(farmRemainingProduceArt(kind),12,13),2,15);c.drawImage(leaf(6,4,P.bluegreen),8,26);}
 }
 if(stage===3){const b=bounds(out),part=slice(out,b.left,b.top,b.right-b.left,b.bottom-b.top),w=Math.max(8,Math.floor(part.width*.8)),h=Math.max(9,Math.floor(part.height*.8));out=cv();out.getContext('2d')!.drawImage(fit(part,w,h),Math.floor((16-w)/2),29-h);}
 return out;
}
/** World canvas stays32x64/root59; the four regrowing plants reuse one complete fruitless plant. */
export function farmRemainingCropArt(kind:string,stage:number,regrowing=false,season:FarmSeason='summer',rootY=59):HTMLCanvasElement|null{
 if(!farmIsRemainingCrop(kind))return null;const at=Math.max(1,Math.min(4,Math.floor(stage))),empty=regrowing&&at<4&&regrows.has(kind);
 let raw=plant(kind,empty?4:at,empty);if(kind==='fiber'&&season==='autumn')raw=tint(raw,P.orange);else if(kind==='fiber'&&season==='winter')raw=tint(raw,P.cyan);
 const out=cv(32,64);out.getContext('2d')!.drawImage(raw,0,rootY-56,32,64);return out;
}
export function farmRemainingCropHarvestArt(kind:string):HTMLCanvasElement|null{
 if(!farmIsRemainingCrop(kind))return null;const out=cv(20,20);out.getContext('2d')!.drawImage(farmRemainingProduceArt(kind),2,2);return out;
}
/** Seed packets are disclosed local composites; taro is a loose planted tuber, Qi is a bean. */
export function farmRemainingSeedArt(kind:FarmRemainingCropKind){
 if(kind==='taro'){const out=cv(16,16);out.getContext('2d')!.drawImage(farmRemainingProduceArt('taro'),0,0);return out;}
 if(kind==='qifruit'){const out=cv(16,16),c=out.getContext('2d')!;const bean=tint(slice(object(431),1,3,12,11),P.cyan);c.drawImage(bean,2,2);return out;}
 const out=object(kind==='carrot'?472:kind==='powdermelon'?499:476),c=out.getContext('2d')!;c.fillStyle='#d2c18b';c.fillRect(4,4,9,9);c.drawImage(farmRemainingProduceArt(kind),4,4,8,8);return out;
}
export function farmRemainingCropItemArt(id:string):HTMLCanvasElement|null{
 if(id.startsWith('seed_')&&farmIsRemainingCrop(id.slice(5)))return farmRemainingSeedArt(id.slice(5) as FarmRemainingCropKind);
 if(id.startsWith('crop_')&&id!=='crop_fiber'&&farmIsRemainingCrop(id.slice(5)))return farmRemainingProduceArt(id.slice(5) as FarmRemainingCropKind);
 if(id==='fruit_banana'||id==='fruit_mango')return farmRemainingProduceArt(id.slice(6) as 'banana'|'mango');
 return null;
}
