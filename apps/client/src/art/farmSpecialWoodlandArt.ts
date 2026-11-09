import type {FarmSeason} from '@cziu/shared';
import {remainingCanvas as cv,remainingPart as part,remainingObject as object,remainingFit as fit,remainingShape as shape,remainingLine as line,remainingDot as dot,remainingRecolor as tint,type PixelPalette} from './farmRemainingMaterials';
import {farmAtlas} from './farmAssets';
export type SpecialWoodArtKind='mushroom'|'mystic'|'green_rain'|'fern';
const blue:PixelPalette=[[20,24,61],[28,40,100],[32,67,135],[44,99,172],[63,146,203],[113,190,222]];
const green:PixelPalette=[[12,39,22],[17,68,26],[33,96,31],[52,129,37],[93,159,48],[136,184,66]];
const fall:PixelPalette=[[45,47,12],[62,75,18],[84,101,26],[113,125,36],[145,151,58],[177,172,85]];
const cold:PixelPalette=[[27,57,43],[44,84,61],[64,112,79],[87,136,99],[126,166,127],[178,197,164]];
const bark:PixelPalette=[[62,27,12],[91,43,18],[129,61,24],[164,88,32],[199,126,52]];
const winterBark:PixelPalette=[[49,33,48],[77,49,69],[112,69,93],[151,99,127],[197,144,169]];
function mushroomPart(x:number,y:number,w:number,h:number){const image=farmAtlas('mushroomTree');if(!image)throw Error('Mushroom tree atlas is not loaded');const out=cv(w,h);out.getContext('2d')!.drawImage(image,x,y,w,h,0,0,w,h);return out;}
function plantPalette(season:FarmSeason){return season==='autumn'?fall:season==='winter'?cold:green;}
function leaf(w:number,h:number,p:PixelPalette,tilt=0){
 const out=shape(w,h,[[0,h-2],[Math.max(1,w*.18),h*.4],[w*.55,0],[w-1,h*.2],[w*.74,h*.7],[w*.35,h-1]],part('woodOakSummer',8,14,12,17),p),c=out.getContext('2d')!;
 line(c,[[1,h-3],[Math.round(w*.5),Math.round(h*.35)],[Math.round(w*.55),2]],p[4]);return tilt?fit(out,w,h,true):out;
}
function trunk(w:number,h:number,p=bark){
 return shape(w,h,[[0,h-1],[w*.25,h-5],[w*.38,h*.26],[w*.1,1],[w*.28,0],[w*.53,h*.2],[w*.84,0],[w-1,2],[w*.64,h*.3],[w*.73,h-5],[w-1,h-1],[w*.62,h-2],[w*.48,h-5],[w*.25,h-1]],part('woodMapleSummer',17,54,16,30),p);
}
function spiral(c:CanvasRenderingContext2D,x:number,y:number,r:number,p:PixelPalette,stemTo?:number){
 const points:readonly [number,number][]=[[0,0],[-1,-2],[0,-4],[3,-5],[6,-4],[8,-1],[8,3],[5,6],[1,6],[-3,3],[-4,-2],[-2,-7],[3,-9],[9,-8],[13,-4],[14,2],[12,9],[7,13],[1,13]];
 const scale=r/14,scaled=points.map(([a,b])=>[Math.round(x+a*scale),Math.round(y+b*scale)]as const);line(c,scaled,p[0],Math.max(1,Math.round(r/3)));line(c,scaled,p[2],Math.max(1,Math.round(r/4)));line(c,scaled,p[4]);if(stemTo!==undefined){line(c,[[scaled.at(-1)![0],scaled.at(-1)![1]],[x,stemTo]],p[1],Math.max(2,Math.round(r/2)));line(c,[[x+1,y+r],[x+1,stemTo]],p[3]);}
}
function mushroom(stage:number,season:FarmSeason){
 const out=cv(48,96),c=out.getContext('2d')!;
 if(stage===0)c.drawImage(mushroomPart(32,128,16,16),16,84);
 else if(stage===4){c.drawImage(mushroomPart(0,144,16,16),16,80);c.drawImage(mushroomPart(0,0,48,96),0,0);}
 else{
  const width=[0,9,14,23][stage],height=[0,10,20,39][stage],capH=[0,6,9,15][stage],stemW=[0,3,4,5][stage];
  const stem=mushroomPart(21,59,8,25),cap=mushroomPart(0,16,48,41);
  c.drawImage(stem,24-Math.floor(stemW/2),95-height+capH-2,stemW,height-capH+2);
  c.drawImage(cap,24-Math.floor(width/2),95-height,width,capH);dot(c,22,94,[85,79,72],5);
 }
 if(stage===4&&season==='winter'){dot(c,11,27,[220,220,207],4);dot(c,14,26,[220,220,207],6);dot(c,33,27,[220,220,207],4);}
 return out;
}
function texturedCrown(w:number,h:number,p:PixelPalette,form:'oval'|'wide'|'drape'){
 const points=form==='wide'?[[0,h*.27],[w*.12,h*.15],[w*.08,h*.02],[w*.26,h*.1],[w*.4,0],[w*.49,h*.12],[w*.69,h*.02],[w*.72,h*.14],[w*.95,h*.1],[w*.88,h*.3],[w,h*.42],[w*.91,h*.69],[w*.76,h*.66],[w*.71,h],[w*.55,h*.8],[w*.4,h*.96],[w*.28,h*.74],[w*.12,h*.85],[w*.16,h*.59],[0,h*.63]]:form==='drape'?[[0,h*.12],[w*.2,h*.09],[w*.17,0],[w*.45,h*.06],[w*.62,0],[w*.8,h*.07],[w*.97,h*.05],[w*.94,h*.21],[w,h*.39],[w*.9,h*.5],[w*.98,h*.66],[w*.82,h*.72],[w*.8,h*.9],[w*.63,h*.86],[w*.5,h],[w*.36,h*.88],[w*.23,h*.97],[w*.2,h*.8],[w*.02,h*.86],[w*.09,h*.66],[0,h*.48],[w*.07,h*.3]]:[[0,h*.28],[w*.08,h*.16],[w*.18,h*.12],[w*.16,h*.04],[w*.3,h*.07],[w*.43,0],[w*.51,h*.07],[w*.65,h*.02],[w*.7,h*.1],[w*.88,h*.08],[w*.91,h*.24],[w,h*.38],[w*.9,h*.52],[w*.97,h*.65],[w*.82,h*.79],[w*.81,h*.9],[w*.65,h*.93],[w*.5,h],[w*.35,h*.92],[w*.2,h*.93],[w*.13,h*.8],[0,h*.69],[w*.06,h*.51]];
 const native=tint(part('woodOakSummer',0,4,48,64),p),out=shape(w,h,points as[number,number][],native,p),c=out.getContext('2d')!,data=c.getImageData(0,0,w,h),texture=fit(native,w,h).getContext('2d')!.getImageData(0,0,w,h).data;
 for(let i=0;i<data.data.length;i+=4)if(data.data[i+3]&&texture[i+3]){data.data[i]=texture[i];data.data[i+1]=texture[i+1];data.data[i+2]=texture[i+2];}c.putImageData(data,0,0);if(w>30){c.clearRect(0,h-15,2,15);c.clearRect(w-2,h-12,2,12);c.clearRect(5,h-3,3,3);c.clearRect(w-8,h-4,2,4);}return out;
}
function mystic(stage:number){
 const out=cv(48,96),c=out.getContext('2d')!;
 if(stage===0){c.drawImage(farmSpecialWoodItemArt('farm_mystic_seed')!,20,88,8,8);return out;}
 const heights=[0,12,27,49,89],stemH=[0,7,13,27,50][stage],stemW=[0,3,5,9,17][stage],top=95-heights[stage];c.drawImage(trunk(stemW,stemH),24-Math.floor(stemW/2),96-stemH);
 if(stage===1){c.drawImage(leaf(5,6,blue),18,84);c.drawImage(leaf(5,6,blue,1),24,83);line(c,[[23,93],[23,88]],bark[2]);return out;}
 const w=[0,0,16,25,41][stage],h=[0,0,18,33,64][stage],crown=texturedCrown(w,h,blue,'oval');c.drawImage(crown,24-Math.floor(w/2),top);
 if(stage===4){for(const[x,y,flip]of [[6,13,0],[12,7,0],[25,8,1],[33,18,1],[4,28,0],[31,38,1],[8,44,0],[18,55,0],[26,51,1]])c.drawImage(leaf(7,11,blue,flip),x,top+y);}
 return out;
}
function greenRain(stage:number,season:FarmSeason,variant:number){
 const out=cv(48,96),c=out.getContext('2d')!,p=plantPalette(season);
 if(stage===0){c.drawImage(farmSpecialWoodItemArt('farm_green_rain_seed')!,20,89,8,8);return out;}
 const heights=[0,13,26,43,90],height=heights[stage],top=95-height,stemH=[0,7,14,25,66][stage],stemW=[0,3,5,7,15][stage],t=trunk(stemW,stemH,season==='winter'?winterBark:bark);c.drawImage(t,24-Math.floor(stemW/2),96-stemH);
 if(stage===1){c.drawImage(leaf(6,6,p),18,83);c.drawImage(leaf(6,6,p,1),24,82);line(c,[[23,94],[23,88]],bark[2]);return out;}
 if(stage===4&&(season==='autumn'||season==='winter')){
  const bp=season==='winter'?winterBark:bark;for(const pts of [[[23,69],[15,54],[8,47]],[[26,63],[35,48],[41,45]],[[23,53],[15,36],[10,25]],[[27,45],[34,32],[39,19]],[[23,36],[21,20],[24,8]]]){line(c,pts as[number,number][],bp[0],3);line(c,pts as[number,number][],bp[3]);}
  if(variant===1){line(c,[[21,67],[9,67]],bp[1],3);line(c,[[27,68],[36,68]],bp[1],3);spiral(c,7,66,6,bp);spiral(c,35,65,5,bp);}
  if(season==='winter')for(const[x,y]of [[10,25],[24,8],[39,19]])dot(c,x,y,[207,220,217],3);
  return out;
 }
 if(stage<4){const w=stage===2?18:26,h=stage===2?17:29;c.drawImage(texturedCrown(w,h,p,'oval'),24-Math.floor(w/2),top);return out;}
 const crown=texturedCrown(47,variant===1?43:70,p,variant===1?'wide':'drape');c.drawImage(crown,1,top);
 if(variant===1){
  line(c,[[23,66],[12,64]],bark[2],3);line(c,[[26,66],[35,66]],bark[2],3);spiral(c,7,66,6,bark);spiral(c,35,65,5,bark);
  c.drawImage(texturedCrown(15,13,p,'wide'),0,53);c.drawImage(texturedCrown(15,13,p,'wide'),33,53);
 }
 return out;
}
function fern(stage:number,season:FarmSeason){
 const out=cv(48,96),c=out.getContext('2d')!,p=plantPalette(season);
 if(stage===0){c.drawImage(farmSpecialWoodItemArt('farm_fern_tree_seed')!,20,89,8,8);return out;}
 if(stage===1){const bulb=shape(7,9,[[1,8],[0,4],[2,1],[4,0],[6,4],[6,7],[3,9]],object(259),p);c.drawImage(bulb,21,87);return out;}
 const height=[0,0,24,46,88][stage],top=95-height,stemW=[0,0,5,7,10][stage],stem=shape(stemW,height-2,[[0,height-6],[1,8],[stemW*.35,0],[stemW-2,1],[stemW-1,height-5],[stemW*.65,height-2],[stemW*.25,height-2]],part('treePalm',18,55,12,28),p);c.drawImage(stem,22-Math.floor(stemW/2),97-stem.height);
 const base=shape(stemW+5,12,[[2,0],[stemW+2,0],[stemW+4,7],[stemW+2,11],[3,12],[0,9]],part('treePalm',18,70,12,13),p);c.drawImage(base,22-Math.floor((stemW+5)/2),84);
 spiral(c,22,top+12,stage===4?13:stage===3?9:5,p);
 if(stage===4){line(c,[[21,56],[17,52]],p[1],2);line(c,[[25,74],[29,70]],p[1],2);spiral(c,16,51,4,p);spiral(c,28,69,4,p);for(const[y,x]of [[39,21],[62,22],[80,21]])dot(c,x,y,p[4],2,4);}
 return out;
}
export function farmSpecialWoodMossArt(kind:string,ready=true,variant=1){
 const out=cv(48,96),c=out.getContext('2d')!,tex=part('woodOakSummer',8,14,12,17),points=ready?[[18,68],[23,65],[27,69],[30,73],[27,77],[30,83],[26,89],[19,91],[17,85],[20,79],[16,73]]:[[21,77],[25,75],[27,79],[24,83],[20,82]];
 if(!['oak','maple','pine','green_rain'].includes(kind))return out;const w=14,h=ready?27:11,baseY=ready?65:74;const patch=shape(w,h,points.map(([x,y])=>[x-16,y-baseY])as[number,number][],tex,green);c.drawImage(patch,16,baseY);
 if(ready){for(const[x,y]of [[17,84],[20,89],[27,82],[28,72]])dot(c,x,y,green[4],2,2);if(kind==='green_rain'&&variant===1)dot(c,10,67,green[3],5,3);}return out;
}
function buildSpecialTree(kind:SpecialWoodArtKind,stage:number,season:FarmSeason='summer',variant=1,fertilized=false,moss:'none'|'growing'|'ready'='none'){
 const at=Math.max(0,Math.min(4,Math.floor(stage))),out=kind==='mushroom'?mushroom(at,season):kind==='mystic'?mystic(at):kind==='fern'?fern(at,season):greenRain(at,season,variant),c=out.getContext('2d')!;
 if(at<4&&fertilized){const data=c.getImageData(0,0,48,96);for(let i=0;i<data.data.length;i+=4)if(data.data[i+3]){data.data[i]=Math.min(255,Math.round(data.data[i]*.72+58));data.data[i+1]=Math.round(data.data[i+1]*.75);data.data[i+2]=Math.round(data.data[i+2]*.82+7);}c.putImageData(data,0,0);}
 if(at===4&&moss!=='none')c.drawImage(farmSpecialWoodMossArt(kind,moss==='ready',variant),0,0);return out;
}
export function farmSpecialWoodItemArt(id:string):HTMLCanvasElement|null{
 const native:Record<string,number>={forage_redmushroom:420,forage_purplemushroom:422,forage_fiddlehead:259};if(native[id])return object(native[id]);const out=cv(16,16),c=out.getContext('2d')!;
 if(id==='farm_moss'){const tuft=shape(12,11,[[0,5],[2,2],[5,3],[7,0],[11,3],[12,7],[9,9],[8,11],[4,10],[2,8]],part('woodOakSummer',8,14,12,17),green);c.drawImage(tuft,2,3);return out;}
 if(id==='farm_mystic_syrup'){
  const bottle=shape(11,12,[[1,10],[0,6],[2,3],[4,2],[4,0],[7,0],[7,2],[10,5],[11,9],[8,12],[3,12]],object(724),blue);c.drawImage(bottle,2,3);dot(c,6,2,[145,83,38],4,2);dot(c,4,8,[114,222,235],3,3);return out;
 }
 if(id==='farm_mushroom_tree_seed'){const seed=shape(10,13,[[3,0],[7,0],[9,3],[10,7],[7,12],[4,13],[1,9],[0,4]],object(420),[[87,18,21],[148,22,31],[196,37,46],[234,70,63],[255,151,92]]);c.drawImage(seed,3,1);dot(c,5,4,[255,185,110],2);dot(c,9,7,[255,185,110],2);return out;}
 if(id==='farm_mystic_seed'){c.drawImage(object(310),1,3,13,13);c.drawImage(leaf(5,5,blue),3,0);c.drawImage(leaf(5,5,blue,1),8,0);return out;}
 if(id==='farm_green_rain_seed'){c.drawImage(tint(object(309),green),2,2,12,12);c.drawImage(leaf(5,7,green),6,0);return out;}
 if(id==='farm_fern_tree_seed'){spiral(c,6,7,5,green);dot(c,7,11,green[2],3,4);return out;}
 if(id==='farm_dried_purplemushroom'){c.drawImage(object(246),0,0);c.drawImage(object(422),5,6,8,8);return out;}
 if(id==='farm_pickle_purplemushroom'||id==='farm_pickle_fiddlehead'){c.drawImage(object(344),0,0);c.drawImage(object(id.includes('purple')?422:259),4,6,8,8);return out;}
 if(id==='farm_juice_fiddlehead'){c.drawImage(object(612),0,0);const data=c.getImageData(0,0,16,16);for(let i=0;i<data.data.length;i+=4){const p=data.data;if(p[i+3]&&p[i]>p[i+1]*1.4&&p[i]>p[i+2]*1.4){p[i]=74;p[i+1]=133;p[i+2]=57;}}c.putImageData(data,0,0);c.drawImage(object(259),5,6,6,6);return out;}
 return null;
}

const treeCache=new Map<string,ImageData>();
export function farmSpecialWoodTreeArt(kind:string,stage:number,season:FarmSeason='summer',variant=1,fertilized=false):HTMLCanvasElement|null{
 if(!['mushroom','mystic','green_rain','fern'].includes(kind))return null;
 const at=Number.isFinite(stage)?Math.max(0,Math.min(4,Math.floor(stage))):0,v=variant===2?2:1,validSeason=['spring','summer','autumn','winter'].includes(season)?season:'summer',fed=fertilized&&at<4,key=`${kind}:${at}:${validSeason}:${v}:${Number(fed)}`;
 let pixels=treeCache.get(key);if(!pixels){const image=buildSpecialTree(kind as SpecialWoodArtKind,at,validSeason,v,fed);pixels=image.getContext('2d')!.getImageData(0,0,48,96);treeCache.set(key,pixels);}
 const out=cv(48,96);out.getContext('2d')!.putImageData(pixels,0,0);return out;
}
