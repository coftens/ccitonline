import { farmAtlas } from './farmAssets';
import { farmItemCanvas } from './farmItemAtlas';
import { FARM_PLANT_BY_ID,FARM_SEED_GROUP_BY_ID } from '@cziu/shared';

export type AtlasFarmTool='hoe'|'pickaxe'|'axe'|'water'|'scythe'|'seed';
/** Source: user-provided Stardew valley/TileSheets/tools..png, 336×384.
 * Each grade block is 112×32. Inventory images are 16×16; held images start
 * sixteen pixels earlier and are 16×32, otherwise the blade gets clipped. */
export const FARM_TOOL_ATLAS={
  grades:[[0,0],[112,0],[224,0],[0,32],[112,32]] as const,
  rows:{hoe:32,pickaxe:96,axe:160,water:224},
  inventoryX:80,heldColumns:[0,16,32,48,64] as const,
  scythe:{atlas:'weapons' as const,x:112,y:80,w:16,h:16},
  scytheGrades:{native:[112,80,16,16],goldPaletteWeapon:3,iridiumPaletteWeapon:4,grip:{x:2,y:14}} as const,
};
function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function source(name:'tools'|'weapons'){const image=farmAtlas(name);if(!image)throw new Error(`Farm tool atlas ${name} is not loaded`);return image;}

/** This old sheet contains only the ordinary scythe. Upgrade blades reuse its shaft and native metal palettes. */
export function farmScytheBladeArt(grade=0):HTMLCanvasElement{
  const cv=canvas(16,16),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source('weapons'),112,80,16,16,0,0,16,16);
  const tier=Math.max(0,Math.min(2,Math.floor(grade)));if(!tier)return cv;
  const pixels=c.getImageData(0,0,16,16),gold=[[111,72,40],[169,113,43],[230,174,0],[255,230,124],[255,255,210]],iridium=[[36,26,62],[54,0,101],[92,1,188],[138,83,239],[224,204,249]];
  const palette=tier===1?gold:iridium;
  for(let y=0;y<11;y++)for(let x=6;x<16;x++){
    if(x<8&&y>=7)continue;
    const i=(y*16+x)*4,p=pixels.data;if(!p[i+3])continue;
    // Wooden shaft and grip are deliberately untouched, including their warm light/shadow pixels.
    if(Math.max(p[i],p[i+1],p[i+2])-Math.min(p[i],p[i+1],p[i+2])>28)continue;
    const brightness=(p[i]+p[i+1]+p[i+2])/3,index=brightness<120?0:brightness<166?1:brightness<215?2:brightness<250?3:4;
    for(let k=0;k<3;k++)p[i+k]=palette[index][k];
  }
  c.putImageData(pixels,0,0);
  const pixel=(x:number,y:number,color:readonly number[])=>{c.fillStyle=`rgb(${color.join(',')})`;c.fillRect(x,y,1,1);};
  // The socket uses a riveted band; the upgraded cutting edge and its tip have distinct silhouettes.
  pixel(5,6,palette[1]);pixel(6,5,palette[2]);pixel(6,6,palette[4]);
  if(tier===1){pixel(12,10,palette[0]);pixel(13,10,palette[2]);pixel(7,2,palette[4]);}
  else {pixel(12,9,palette[0]);pixel(12,10,palette[2]);pixel(11,11,palette[1]);pixel(12,11,palette[4]);pixel(8,3,palette[3]);pixel(9,4,palette[4]);pixel(10,5,palette[3]);}
  return cv;
}

/** Inventory retains the complete diagonal original sprite at native resolution. */
export function farmToolIconArt(tool:AtlasFarmTool,grade=0,crop='cabbage'):HTMLCanvasElement {
  if(tool==='seed'){const image=farmItemCanvas(FARM_SEED_GROUP_BY_ID[crop]?.item??FARM_PLANT_BY_ID[crop]?.seed??`seed_${crop}`);if(!image)throw new Error(`Seed ${crop} has no loaded atlas sprite`);return image;}
  const cv=canvas(16,16),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  if(tool==='scythe'){c.drawImage(farmScytheBladeArt(grade),0,0);return cv;}
  const [x,y]=FARM_TOOL_ATLAS.grades[Math.max(0,Math.min(4,grade))];
  c.drawImage(source('tools'),x+(tool==='water'?0:80),y+FARM_TOOL_ATLAS.rows[tool],16,16,0,0,16,16);return cv;
}

/** Handheld views use the source's vertical/front/side tool frames, with a fixed grip at (16,28). */
export function farmHeldToolArt(tool:AtlasFarmTool,grade=0,crop='cabbage',dir=0,step=0):HTMLCanvasElement {
  // The downward strike places the native 32px frame thirteen pixels lower.
  // Keep its complete tip below the hand instead of cropping the last five rows.
  const downStrike=(tool==='hoe'||tool==='pickaxe'||tool==='axe')&&step===3&&dir===0;
  const cv=canvas(32,downStrike?48:40),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  if(tool==='seed'){c.drawImage(farmToolIconArt(tool,grade,crop),10,22,12,12);return cv;}
  if(tool==='scythe'){
    // Mirror around the common hand grip, not the sprite centre. Both side views stay attached to the fingers.
    const sprite=farmScytheBladeArt(grade);c.translate(16,28);if(dir===1)c.scale(-1,1);c.drawImage(sprite,-2,-14);return cv;
  }
  const [gx,gy]=FARM_TOOL_ATLAS.grades[Math.max(0,Math.min(4,grade))];
  let column=dir===1||dir===2?2:dir===3?0:4;
  let gripY=28;
  if(tool==='water'){column=dir===1||dir===2?2:dir===3?1:0;gripY=22;}
  else if(step===3&&dir===0){column=1;gripY=15;}
  const tx=8,ty=28-gripY;
  if(dir===1){c.translate(32,0);c.scale(-1,1);}
  c.drawImage(source('tools'),gx+column*16,gy+FARM_TOOL_ATLAS.rows[tool]-16,16,32,tx,ty,16,32);
  return cv;
}
