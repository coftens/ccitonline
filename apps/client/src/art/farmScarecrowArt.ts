import {farmScarecrowVariantForItem,type FarmScarecrowVariant,type FarmHatItem} from '@cziu/shared';
import {farmAtlas} from './farmAssets';
import {farmScarecrowWithHat,FARM_HAT_ART} from './farmHatArt';

/** The normal image loses only its old8px side padding; source pixels and foot stay unchanged. */
export const FARM_SCARECROW_ART={width:32,height:64,root:{x:16,y:59},inventoryWidth:32,inventoryHeight:32} as const;
export const FARM_SCARECROW_NATIVE_FRAMES:Record<Exclude<FarmScarecrowVariant,'deluxe'>,number>={normal:8,rare_1:110,rare_2:113,rare_3:126,rare_4:136,rare_5:137,rare_6:138,rare_7:139,rare_8:140};
export const farmScarecrowHeight=(variant:FarmScarecrowVariant='normal',item:FarmHatItem|null=null)=>variant==='rare_3'&&item?84:variant==='rare_6'?58:variant==='rare_7'?54:64;
export const farmScarecrowArtOrigin=(variant:FarmScarecrowVariant='normal',item:FarmHatItem|null=null)=>variant==='rare_3'&&item?{x:.5,y:FARM_HAT_ART.hattedRoot.y/FARM_HAT_ART.hattedHeight}:{x:.5,y:FARM_SCARECROW_ART.root.y/FARM_SCARECROW_ART.height};
type Color=readonly [number,number,number];
const hat:Record<string,Color>={'86,32,2':[27,40,44],'206,120,41':[96,96,96],'255,176,50':[158,158,158],'135,77,39':[59,63,64],'175,85,21':[59,63,64],'51,26,3':[0,7,12]};
const clothes:Record<string,Color>={'20,52,122':[56,33,107],'63,96,168':[91,69,129],'108,143,221':[158,122,181],'150,24,43':[56,33,107],'136,47,43':[91,69,129]};
const details:readonly (readonly [number,number,Color])[]=[
 [0,6,[27,40,44]],[1,6,[96,96,96]],[14,6,[96,96,96]],[15,6,[27,40,44]],[1,7,[27,40,44]],[14,7,[27,40,44]],
 [1,0,[56,33,107]],[2,0,[158,122,181]],[1,1,[91,69,129]],[2,1,[158,122,181]],
 [2,2,[91,69,129]],[3,2,[158,122,181]],[2,3,[56,33,107]],[3,3,[91,69,129]],[3,4,[56,33,107]],
 [6,12,[158,122,181]],[7,12,[91,69,129]],[8,12,[225,245,245]],[9,12,[91,69,129]],[10,12,[158,122,181]],
 [7,13,[56,33,107]],[8,13,[91,69,129]],[9,13,[56,33,107]],
];
const blank=(w:number,h:number)=>{const out=document.createElement('canvas');out.width=w;out.height=h;return out;};

/** Nine original16x32 frames; deluxe is an explicit old-source adaptation, not blank modern167. */
export function farmScarecrowSprite(variant:FarmScarecrowVariant='normal'):HTMLCanvasElement{
 if(variant!=='deluxe'&&!Object.hasOwn(FARM_SCARECROW_NATIVE_FRAMES,variant))throw Error('Unknown scarecrow artwork');
 const atlas=farmAtlas('craftables');if(!atlas)throw Error('Scarecrow atlas is not loaded');
 const index=variant==='deluxe'?8:FARM_SCARECROW_NATIVE_FRAMES[variant],out=blank(16,32),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.drawImage(atlas,index%8*16,Math.floor(index/8)*32,16,32,0,0,16,32);
 if(variant==='deluxe'){
  const image=c.getImageData(0,0,16,32),p=image.data;
  for(let y=0;y<24;y++)for(let x=0;x<16;x++){const i=(y*16+x)*4,tone=(y<10?hat:clothes)[`${p[i]},${p[i+1]},${p[i+2]}`];if(p[i+3]&&tone){p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];}}
  // Grey-purple palette and tiny feather/brim/tie refer to the native110 palette.
  // The support pole and contact-shadow rows24..31 remain exactly native8.
  for(const[x,y,tone]of details){const i=(y*16+x)*4;p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];p[i+3]=255;}
  c.putImageData(image,0,0);
 }
 return out;
}
export function farmScarecrowArt(variant:FarmScarecrowVariant='normal',item:FarmHatItem|null=null):HTMLCanvasElement{
 const source=farmScarecrowSprite(variant),out=blank(32,64),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source,0,0,32,64);source.width=source.height=1;return variant==='rare_3'&&item?farmScarecrowWithHat(out,item):out;
}
export function farmScarecrowItemArt(item:string):HTMLCanvasElement|null{
 const variant=farmScarecrowVariantForItem(item);if(!variant||!farmAtlas('craftables'))return null;
 const source=farmScarecrowSprite(variant),out=blank(32,32);out.getContext('2d')!.drawImage(source,8,0);source.width=source.height=1;return out;
}
