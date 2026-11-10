import {CHEST_COLOR_VALUES,type ChestColor} from '@cziu/shared';
import {farmAtlasCrop} from './farmAssets';
import {farmMachineArt} from './farmMachineArt';

/** Tint only the original chest's warm wooden pixels; keep its outline, grain and metal latch. */
export function farmChestArt(kind:'chest'|'big_chest',color:ChestColor='natural'){
 const source=kind==='big_chest'?farmMachineArt(kind):farmAtlasCrop('craftables',2*16,16*32,16,32);
 if(!source||color==='natural')return source;
 const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;const c=canvas.getContext('2d')!;c.drawImage(source,0,0);
 const pixels=c.getImageData(0,0,canvas.width,canvas.height),target=CHEST_COLOR_VALUES[color].slice(1).match(/../g)!.map(v=>parseInt(v,16));
 for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
  const i=(y*canvas.width+x)*4,[r,g,b,a]=pixels.data.slice(i,i+4),latch=x>=canvas.width/2-2&&x<=canvas.width/2+1&&y>=19&&y<=26;
  if(!a||latch||r<68||r<g*1.12||g<b*1.15)continue;
  const light=(r*.299+g*.587+b*.114)/145;
  for(let channel=0;channel<3;channel++)pixels.data[i+channel]=Math.round(Math.max(0,Math.min(255,target[channel]*light+(light>1?(light-1)*28:0))));
 }
 c.putImageData(pixels,0,0);return canvas;
}
