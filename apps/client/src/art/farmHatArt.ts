import type {FarmHatItem} from '@cziu/shared';
import {farmAtlas} from './farmAssets';

export const FARM_HAT_ART={sourceSize:20,sourceGroups:{farm_hat_straw:4,farm_hat_top:2},hattedWidth:48,hattedHeight:84,hattedRoot:{x:24,y:79},bodyOffset:{x:8,y:20}} as const;
const cache=new Map<string,ImageData>();
const blank=(w:number,h:number)=>{const out=document.createElement('canvas');out.width=w;out.height=h;out.getContext('2d',{willReadFrequently:true})!.imageSmoothingEnabled=false;return out;};
export function farmHatSprite(item:FarmHatItem,direction=0):HTMLCanvasElement{
 if(!Object.hasOwn(FARM_HAT_ART.sourceGroups,item))throw Error('Unknown farm hat');const dir=Number.isInteger(direction)?Math.abs(direction)%4:0,key=`${item}:${dir}`;let pixels=cache.get(key);
 if(!pixels){const sheet=farmAtlas('hats');if(!sheet)throw Error('Hat source atlas not loaded');const group=FARM_HAT_ART.sourceGroups[item],out=blank(20,20),c=out.getContext('2d')!;c.drawImage(sheet,group%12*20,Math.floor(group/12)*80+dir*20,20,20,0,0,20,20);pixels=c.getImageData(0,0,20,20);cache.set(key,pixels);}
 const out=blank(20,20);out.getContext('2d')!.putImageData(pixels,0,0);return out;
}
export function farmHatItemArt(item:string):HTMLCanvasElement|null{if(item!=='farm_hat_straw'&&item!=='farm_hat_top')return null;const out=blank(32,32);out.getContext('2d')!.drawImage(farmHatSprite(item),6,6);return out;}
/** Input is the unchanged32x64 world body; only transparent framing and the original front-facing hat are added. */
export function farmScarecrowWithHat(body:HTMLCanvasElement,item:FarmHatItem):HTMLCanvasElement{
 const out=blank(48,84),c=out.getContext('2d')!;c.drawImage(body,8,20);c.drawImage(farmHatSprite(item),4,2,40,40);return out;
}
