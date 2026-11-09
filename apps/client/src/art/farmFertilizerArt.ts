import {FARM_FERTILIZERS,type FarmFertilizerKind} from '@cziu/shared';
import {farmAtlas} from './farmAssets';

type Color=readonly [number,number,number];
type Recolor=readonly [Color,Color][];
type Grain=readonly [number,number,number,number];
export type FarmFertilizerArtInput=FarmFertilizerKind|null|undefined|boolean;

// The supplied old sheet contains six complete bags. Third tiers reuse their
// exact shapes and source-sheet palettes; no absent modern sprite is indexed.
const deluxeQuality:Recolor=[
 [[225,91,0],[193,51,28]],[[78,21,0],[81,17,43]],[[252,106,0],[231,96,84]],
 [[183,71,1],[137,35,54]],[[142,50,0],[77,0,0]],[[252,170,0],[247,64,64]],[[166,62,2],[191,0,0]],
];
const hyperSpeed:Recolor=[
 [[212,8,255],[0,134,243]],[[68,8,97],[0,49,142]],[[233,8,255],[0,158,255]],
 [[159,8,196],[0,90,163]],[[128,8,167],[0,69,169]],[[230,101,255],[40,191,255]],
 [[235,197,124],[91,255,28]],[[244,224,186],[217,255,170]],[[228,135,98],[63,196,3]],
];
const deluxeWater:Recolor=[
 [[0,134,243],[116,0,219]],[[0,49,142],[30,0,77]],[[0,158,255],[135,0,249]],
 [[0,90,163],[85,0,165]],[[0,69,169],[65,0,139]],[[40,191,255],[158,66,247]],[[17,82,113],[147,83,255]],
];
const grains={
 quality:[[[0,0,1,1]],[[0,0,2,1]],[[1,0,1,1],[0,1,3,1]]],
 speed:[[[0,1,1,1],[1,0,1,1]],[[0,1,1,1],[1,0,1,1],[2,1,1,1]],[[1,0,1,1],[0,1,1,1],[2,1,1,1],[1,2,1,1]]],
 retaining:[[[0,0,1,2]],[[1,0,1,1],[0,1,2,1]],[[1,0,1,1],[0,1,3,1],[1,2,1,1]]],
} as const;
interface FertilizerVisual {frame:number;tone:string;tint?:Recolor}
const visuals:Record<FarmFertilizerKind,FertilizerVisual>={
 basic_quality:{frame:368,tone:'#c6b89b'},
 quality:{frame:369,tone:'#dbc47c'},
 deluxe:{frame:369,tone:'#d3b4e7',tint:deluxeQuality},
 speed:{frame:465,tone:'#b8a069'},
 speed_deluxe:{frame:466,tone:'#d3ad83'},
 speed_hyper:{frame:466,tone:'#b9ca88',tint:hyperSpeed},
 retaining_basic:{frame:370,tone:'#8db8bb'},
 retaining:{frame:371,tone:'#99c9d1'},
 retaining_deluxe:{frame:371,tone:'#b7c8e8',tint:deluxeWater},
};
const visualKind=(kind:FarmFertilizerArtInput):FarmFertilizerKind|null=>{
 const key=kind===true?'speed':kind;return typeof key==='string'&&Object.hasOwn(visuals,key)?key:null;
};
const visual=(kind:FarmFertilizerArtInput)=>{const key=visualKind(kind);return key?visuals[key]:undefined;};
/** A few low-contrast grains on soil, never a full-cell badge or a root overlay. */
export const farmFertilizerTone=(kind:FarmFertilizerArtInput):string=>visual(kind)?.tone??'#b8a069';
export const farmFertilizerShape=(kind:FarmFertilizerArtInput):readonly Grain[]=>{
 const key=visualKind(kind),def=key?FARM_FERTILIZERS[key]:null;return def?grains[def.family][def.tier-1]:[];
};

/** Fresh canvases let inventory and pot callers resize without corrupting another caller. */
export function farmFertilizerArt(kind:FarmFertilizerArtInput):HTMLCanvasElement|null{
 const def=visual(kind),atlas=farmAtlas('objects');if(!def||!atlas)return null;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
 const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.drawImage(atlas,def.frame%24*16,Math.floor(def.frame/24)*16,16,16,0,0,16,16);
 if(def.tint){
  const image=c.getImageData(0,0,16,16),pixels=image.data;
  for(let i=0;i<pixels.length;i+=4){
   if(!pixels[i+3])continue;
   const match=def.tint.find(([from])=>from[0]===pixels[i]&&from[1]===pixels[i+1]&&from[2]===pixels[i+2]);
   if(match){pixels[i]=match[1][0];pixels[i+1]=match[1][1];pixels[i+2]=match[1][2];}
  }
  c.putImageData(image,0,0);
 }
 return canvas;
}
export function farmFertilizerItemArt(item:string):HTMLCanvasElement|null{
 const kind=Object.entries(FARM_FERTILIZERS).find(([,def])=>def.item===item)?.[0] as FarmFertilizerKind|undefined;
 return kind?farmFertilizerArt(kind):null;
}
