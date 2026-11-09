import type {FarmSeason} from '@cziu/shared';
import {remainingCanvas as cv,remainingPart as part,remainingShape as shape,remainingFit as fit,remainingLine as line,remainingDot as dot,remainingRecolor as recolor,type PixelPalette} from './farmRemainingMaterials';

const bark:PixelPalette=[[61,28,15],[102,45,20],[146,65,24],[181,91,35],[220,130,58]];
const frostBark:PixelPalette=[[53,32,49],[82,46,66],[114,65,85],[148,91,114],[188,131,152]];
const summer:PixelPalette=[[18,46,18],[30,71,20],[49,102,25],[78,137,32],[120,169,46],[165,194,65]];
const spring:PixelPalette=[[19,49,25],[28,78,30],[47,111,35],[79,147,46],[122,176,66],[158,196,86]];
const autumn:PixelPalette=[[71,29,26],[107,44,25],[158,68,24],[201,106,27],[228,151,39],[251,194,75]];
function trunk(stage:number,winter=false){
 const palette=winter?frostBark:bark,height=[5,10,18,29,53][stage],width=[3,4,7,11,20][stage],texture=recolor(part(winter?'woodMapleWinter':'woodMapleSummer',17,54,16,30),palette);
 const mask=shape(width,height,[[0,height-1],[2,height-5],[width*.28,height-9],[width*.39,height*.32],[width*.1,1],[width*.27,0],[width*.56,height*.25],[width*.86,0],[width-1,1],[width*.67,height*.32],[width*.68,height-9],[width-1,height-2],[width*.78,height-1],[width*.52,height-5],[width*.3,height-1]],texture,palette),c=mask.getContext('2d')!,m=c.getImageData(0,0,width,height),tc=fit(texture,width,height).getContext('2d')!.getImageData(0,0,width,height).data;
 for(let i=0;i<m.data.length;i+=4)if(m.data[i+3]&&tc[i+3]){m.data[i]=tc[i];m.data[i+1]=tc[i+1];m.data[i+2]=tc[i+2];}c.putImageData(m,0,0);return mask;
}
function crown(stage:number,season:FarmSeason){
 const palette=season==='autumn'?autumn:season==='spring'?spring:summer,width=[0,13,22,30,46][stage],height=[0,9,18,29,59][stage],out=cv(width,height),c=out.getContext('2d')!;
 const native=recolor(part('woodOakSummer',1,3,46,62),palette);
 if(stage<4){c.drawImage(fit(native,width,height),0,0);return out;}
 // Keep native leaf pixels near their original size; new left/right/top clusters change the crown silhouette.
 c.drawImage(native,7,7,32,50,7,7,32,50);
 const top=recolor(part('woodMapleSummer',9,3,30,27),palette);c.drawImage(top,8,0);
 c.drawImage(native,0,14,24,35,0,14,24,35);c.drawImage(native,23,13,23,36,23,15,23,36);
 c.drawImage(native,8,34,30,28,8,31,30,28);
 // Break the flat lower crop edges and reveal two short native-toned forks into the crown.
 c.clearRect(0,41,4,18);c.clearRect(4,49,3,10);c.clearRect(40,43,6,16);c.clearRect(36,53,4,6);
 c.clearRect(8,55,4,4);c.clearRect(31,55,4,4);
 return out;
}
export function farmMahoganySeedArt(){
 const out=cv(16,16),c=out.getContext('2d')!,seed=part('woodMapleSummer',32,128,16,16),pixels=seed.getContext('2d')!.getImageData(0,0,16,16);
 // Only warm seed pixels from the supplied soil-stage frame; remove earth/shadow pixels.
 for(let i=0;i<pixels.data.length;i+=4){const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2];if(pixels.data[i+3]&&(r<g*1.12||r<50||g<b))pixels.data[i+3]=0;}
 seed.getContext('2d')!.putImageData(pixels,0,0);
 const data=pixels.data;let l=16,t=16,r=0,b=0;for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(data[(y*16+x)*4+3]){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1);}
 if(r>l)c.drawImage(seed,l,t,r-l,b-t,3,3,10,10);return out;
}
function buildMahogany(stage:number,season:FarmSeason='summer',fertilized=false){
 const n=Math.max(0,Math.min(4,Math.floor(stage))),out=cv(48,96),c=out.getContext('2d')!;
 if(n===0){const seed=farmMahoganySeedArt();c.drawImage(seed,19,88,8,8);dot(c,18,95,[68,61,36],12);}
 else if(n===4&&season==='winter'){
  const branches=part('woodMapleWinter',0,0,48,84),bc=branches.getContext('2d')!,data=bc.getImageData(0,0,48,84);
  for(let i=0;i<data.data.length;i+=4)if(Math.min(data.data[i],data.data[i+1],data.data[i+2])>165||data.data[i+2]>180&&data.data[i+2]>data.data[i]+24)data.data[i+3]=0;
  bc.putImageData(data,0,0);c.drawImage(recolor(branches,frostBark),0,7);const t=trunk(4,true);c.drawImage(t,14,43);

 }else{
  const t=trunk(n),height=[0,12,25,42,91][n],treeTop=95-height;
  c.drawImage(t,24-Math.floor(t.width/2),96-t.height);
  if(n===1){line(c,[[23,94],[24,87]],bark[2]);const leaf=shape(7,5,[[0,2],[2,0],[5,0],[6,2],[3,4]],part('woodMapleSummer',0,128,16,16),spring);c.drawImage(leaf,17,85);c.drawImage(fit(leaf,7,5,true),24,82);}
  else{const leaves=crown(n,season);c.drawImage(leaves,24-Math.floor(leaves.width/2),treeTop);if(n===4){line(c,[[23,64],[19,57]],bark[1],2);line(c,[[25,63],[29,56]],bark[2]);}if(n===3){const lower=crown(2,season);c.drawImage(fit(lower,18,14),14,treeTop+19);}}
 }
 if(fertilized&&n<4){const data=c.getImageData(0,0,48,96);for(let i=0;i<data.data.length;i+=4)if(data.data[i+3]>=230){data.data[i]=Math.min(255,Math.round(data.data[i]*.72+58));data.data[i+1]=Math.round(data.data[i+1]*.75);data.data[i+2]=Math.round(data.data[i+2]*.82+7);}c.putImageData(data,0,0);}
 return out;
}

const cache=new Map<string,ImageData>();
/** New silhouette from audited local parts; old oak/maple/pine sprites are never modified. */
export function farmMahoganyArt(stage:number,season:FarmSeason='summer',fertilized=false):HTMLCanvasElement{
 const at=Number.isFinite(stage)?Math.max(0,Math.min(4,Math.floor(stage))):0,validSeason=['spring','summer','autumn','winter'].includes(season)?season:'summer',key=`${validSeason}:${at}:${fertilized&&at<4?1:0}`;
 let pixels=cache.get(key);if(!pixels){const frame=buildMahogany(at,validSeason,fertilized);pixels=frame.getContext('2d')!.getImageData(0,0,48,96);cache.set(key,pixels);}
 const out=cv(48,96);out.getContext('2d')!.putImageData(pixels,0,0);return out;
}
