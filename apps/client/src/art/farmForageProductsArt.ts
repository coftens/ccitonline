import {farmAtlas} from './farmAssets';
import {farmDriedFruitArt} from './farmMachineArt';
import {FARM_WILD_PLANT_ART} from './farmWildSeedArt';

/** Only the eleven registered new processing ingredients; ordinary grapes keep all existing icons. */
const ingredients:Record<string,{kind:'fruit'|'vegetable'|'mushroom';tone:readonly [number,number,number]}>= {
 wild_horseradish:{kind:'vegetable',tone:[157,161,69]},wild_leek:{kind:'vegetable',tone:[103,164,86]},
 wild_dandelion:{kind:'vegetable',tone:[194,177,68]},wild_spiceberry:{kind:'fruit',tone:[218,111,47]},
 wild_commonmushroom:{kind:'mushroom',tone:[157,105,57]},wild_plum:{kind:'fruit',tone:[162,66,146]},
 wild_hazelnut:{kind:'vegetable',tone:[173,108,46]},wild_blackberry:{kind:'fruit',tone:[85,68,152]},
 wild_winterroot:{kind:'vegetable',tone:[211,135,62]},wild_crystalfruit:{kind:'fruit',tone:[59,167,209]},
 wild_snowyam:{kind:'vegetable',tone:[142,203,210]},
};
function object(index:number):HTMLCanvasElement|null{
 const atlas=farmAtlas('objects');if(!atlas)return null;const out=document.createElement('canvas');out.width=out.height=16;
 const c=out.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(atlas,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return out;
}
export function farmForageProductsArt(id:string):HTMLCanvasElement|null{
 const match=/^farm_(pickle|jam|juice|dried)_(wild_[a-z]+)$/.exec(id);if(!match)return null;
 const [,process,kind]=match;if(!Object.hasOwn(ingredients,kind))return null;const d=ingredients[kind],index=FARM_WILD_PLANT_ART[kind].object;
 if(process==='dried')return d.kind==='fruit'||d.kind==='mushroom'?farmDriedFruitArt(index):null;
 if(process==='juice'&&d.kind==='mushroom'||process==='jam'&&d.kind!=='fruit'||process==='pickle'&&d.kind==='fruit')return null;
 const out=object(process==='juice'?612:344);if(!out)return null;const c=out.getContext('2d')!;
 if(process==='juice'){
  // Change only native red liquid; grey glass, rim and straw retain their source pixels.
  const image=c.getImageData(0,0,16,16),p=image.data;
  for(let i=0;i<p.length;i+=4){const r=p[i],g=p[i+1],b=p[i+2];if(!p[i+3]||r<=g*1.4||r<=b*1.4)continue;const light=(r+g+b)/3/125;for(let k=0;k<3;k++)p[i+k]=Math.min(255,Math.round(d.tone[k]*light));}
  c.putImageData(image,0,0);
 }
 // A real ingredient label distinguishes identical native jars/cups without inventing unrelated fruit.
 c.drawImage(farmAtlas('objects')!,index%24*16,Math.floor(index/24)*16,16,16,process==='juice'?5:4,6,process==='juice'?6:8,process==='juice'?6:8);
 return out;
}
