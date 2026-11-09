import type { WonderTheme } from '../world/wonderSceneLayout';
export interface SurfacePalette { wall:[number,number,number]; floor:[number,number,number]; ceiling:[number,number,number] }
export const SURFACES:Record<WonderTheme,SurfacePalette>={
 mirror:{wall:[110,137,128],floor:[58,77,73],ceiling:[24,35,34]},
 cold:{wall:[112,139,142],floor:[42,59,64],ceiling:[22,32,37]},
 archive:{wall:[116,104,79],floor:[61,48,35],ceiling:[29,26,20]},
 classroom:{wall:[111,99,82],floor:[63,50,34],ceiling:[23,23,23]},
 workshop:{wall:[91,99,90],floor:[45,45,40],ceiling:[17,21,22]},
 gallery:{wall:[106,98,81],floor:[49,42,33],ceiling:[22,24,21]},
 campus:{wall:[101,108,98],floor:[48,47,38],ceiling:[17,23,24]},
};
export const surfaceNoise=(x:number,y:number)=>{let k=Math.imul(x|0,374761393)^Math.imul(y|0,668265263);k=Math.imul(k^(k>>>13),1274126177);return(k>>>0)/4294967295;};
const frac=(n:number)=>n-Math.floor(n);
/** Large material shapes first, sparse fine wear second. Noise never changes while the viewer stands still. */
export function wallGrain(theme:WonderTheme,u:number,z:number):number {
 const n=surfaceNoise(Math.floor(u*45),Math.floor(z*45)),stain=surfaceNoise(Math.floor(u*6),Math.floor(z*3));
 if(theme==='mirror'){
  const seam=frac(u/.48)<.018||frac(z/.32)<.022;
  const aged=stain>.82&&n>.42?.8:1;
  return z<.14?.36:z>2.53?.43:seam?.48:(.94+n*.07)*aged;
 }
 if(theme==='cold'){
  const joint=frac(u/1.1)<.016,bolt=frac(u/1.1)<.052&&frac(z/.68)<.035;
  return z<.16?.4:z>2.56?.55:bolt?1.25:joint?.44:.93+n*.06+(z<.38&&stain>.6?.16:0);
 }
 if(theme==='archive'){
  if(z<.12)return .34;if(z<.18||z>2.57)return .52;
  if(z<.75)return frac(u/.17)<.04?.42:.57+n*.06;
  return (.91+n*.06)*(stain>.89?.84:1);
 }
 return z<.2?.52:.91+n*.08;
}
