import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { AVATARS, avatarLetters, avatarPalette, lookOf, checkAvatars } from '../../apps/client/src/art/avatars';
import { bikePalette } from '../../apps/client/src/art/character';
import { writePng } from './canvas';

const out = resolve(process.argv[2] ?? 'docs/玩家形象');
mkdirSync(out, { recursive: true });
const errors = checkAvatars();
if (errors.length) throw new Error(errors.join('\n'));
for (let avatar=0; avatar<AVATARS.length; avatar++) {
  const frames=avatarLetters(avatar);
  if(frames.walk.length!==20 || frames.ride.length!==8) throw new Error(`Wrong frame count: ${avatar}`);
  for(let colorway=0;colorway<3;colorway++) for(let skin=0;skin<4;skin++) {
    const palette={...avatarPalette(lookOf({avatar,colorway,skin})),...bikePalette(0)};
    for(const [group,list,w,h] of [['walk',frames.walk,16,28],['ride',frames.ride,32,34]] as const) {
      list.forEach((grid,i)=>{
        if(grid.length!==h || grid.some(r=>r.length!==w)) throw new Error(`${avatar}.${group}[${i}]: wrong dimensions`);
        for(const r of grid) for(const c of r) if(c!=='.' && !palette[c]) throw new Error(`${avatar}.${group}[${i}]: unknown ${c}`);
      });
    }
  }
}
// Five cards per row, front/back/side/wave/sit/ride in each card. Pixels scale by nearest neighbour.
const width = 5 * 180, height = 4 * 60, rgba = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const i = (y * width + x) * 4;
  const band = ((x / 180 | 0) + (y / 60 | 0)) % 2;
  rgba.set(band ? [218, 213, 194, 255] : [235, 230, 209, 255], i);
}
const digits = ['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001001001001','111101111101111','111101111001111'];
function number(n: number, ox: number, oy: number) {
  for (const c of String(n).padStart(2, '0')) {
    const d=digits[Number(c)];
    for (let y=0;y<5;y++) for(let x=0;x<3;x++) if(d[y*3+x]==='1') rgba.set([71,58,49,255],((oy+y)*width+ox+x)*4);
    ox+=4;
  }
}
AVATARS.forEach((d, i) => {
  const ox=(i%5)*180, oy=(i/5|0)*60;
  number(i+1, ox+5, oy+4);
  const {walk,ride}=avatarLetters(i);
  const pal={...avatarPalette(lookOf({avatar:i,colorway:0,skin:0})),...bikePalette(0)};
  let dx=ox+4;
  const views=[walk[0],walk[12],walk[4],walk[16],walk[18],ride[2]];
  for(const g of views){
    const fw=g[0].length;
    for(let y=0;y<g.length;y++)for(let x=0;x<fw;x++){
      const c=pal[g[y][x]];
      if(c) rgba.set([c[0],c[1],c[2],255],((oy+18+y)*width+dx+x)*4);
    }
    dx+=fw+5;
  }
  const view=avatarLetters(i).walk;
  const sheet=new Uint8ClampedArray(16*view.length*28*4);
  view.forEach((g,k)=>g.forEach((r,y)=>{for(let x=0;x<16;x++) {const c=pal[r[x]];if(c)sheet.set([c[0],c[1],c[2],255],(y*16*view.length+k*16+x)*4);}}));
  writePng(resolve(out,`${String(i+1).padStart(2,'0')}-${d.id}.png`),320,28,sheet,4);
});
writePng(resolve(out,'20款形象总览.png'),width,height,rgba,3);
console.log(`Validated ${AVATARS.length} designs; wrote 20 sheets + contact sheet to ${out}`);
