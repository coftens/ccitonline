import {farmMachineRecipeForItem} from '@cziu/shared';
import {remainingCanvas as cv,remainingObject as object} from './farmRemainingMaterials';
import {farmRemainingCropItemArt,farmRemainingProduceArt,FARM_REMAINING_CROP_IDS} from './farmRemainingCropArt';

const ids=[...FARM_REMAINING_CROP_IDS.filter(k=>k!=='fiber'),'banana','mango'];
const tone:Record<string,readonly [number,number,number]>={carrot:[225,132,48],summersquash:[228,191,72],broccoli:[96,151,77],powdermelon:[137,205,213],cactus:[178,65,93],pineapple:[222,179,60],taro:[172,133,166],qifruit:[48,147,202],banana:[230,204,106],mango:[236,151,61]};
/** Products only exist when the current shared recipe accepts that exact source. */
export function farmRemainingProductsArt(id:string):HTMLCanvasElement|null{
 const match=/^farm_(jam|pickle|juice|dried)_([a-z]+)$/.exec(id);if(!match||!ids.includes(match[2]))return null;
 const[type,kind]=match.slice(1),input=(kind==='banana'||kind==='mango'?'fruit_':'crop_')+kind,machine=type==='juice'?'juicer':type==='dried'?'dehydrator':'preserves_jar';
 if(farmMachineRecipeForItem(machine,input)?.output!==id)return null;
 const produce=farmRemainingCropItemArt(input);if(!produce)return null;
 const out=object(type==='juice'?612:type==='dried'?246:344),c=out.getContext('2d')!;c.imageSmoothingEnabled=false;
 if(type==='juice'){
  const image=c.getImageData(0,0,16,16),p=image.data,col=tone[kind];for(let i=0;i<p.length;i+=4){const r=p[i],g=p[i+1],b=p[i+2];if(!p[i+3]||r<=g*1.4||r<=b*1.4)continue;const light=(r+g+b)/375;for(let k=0;k<3;k++)p[i+k]=Math.min(255,Math.round(col[k]*light));}c.putImageData(image,0,0);c.drawImage(produce,5,6,6,6);
 }else c.drawImage(produce,type==='dried'?5:5,type==='dried'?6:7,type==='dried'?8:7,type==='dried'?8:6);
 return out;
}
/** A label helper for future recipe previews; callers receive a fresh16px image. */
export function farmRemainingFruitLabel(kind:'banana'|'mango'){const out=cv(16,16);out.getContext('2d')!.drawImage(farmRemainingProduceArt(kind),0,0);return out;}
