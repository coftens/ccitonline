import {farmAtlas} from './farmAssets';

/** C07 foods reuse native dishes; new nonalcoholic drinks use the supplied glass612. */
export const FARM_CATALOGUE_FOOD_MATERIALS={roots:244,greens:606,garlic:248,compoteBowl:218,berries:282,blueberry:258,fruitBowl:610,starfruit:268,rice:649,pepper:260} as const;
const drinks:Record<string,{ingredient:number;tone:readonly [number,number,number]}>= {
 parsnip:{ingredient:24,tone:[215,180,107]},garlic:{ingredient:248,tone:[214,203,153]},
 rhubarb:{ingredient:252,tone:[191,69,93]},blueberry:{ingredient:258,tone:[91,87,184]},
 hotpepper:{ingredient:260,tone:[217,72,42]},redcabbage:{ingredient:266,tone:[166,66,160]},
 starfruit:{ingredient:268,tone:[232,190,65]},amaranth:{ingredient:300,tone:[170,79,151]},
 artichoke:{ingredient:274,tone:[109,154,70]},cranberries:{ingredient:282,tone:[178,54,74]},
 eggplant:{ingredient:272,tone:[109,78,149]},yam:{ingredient:280,tone:[197,135,65]},
 ancientfruit:{ingredient:454,tone:[65,156,185]},
};
function object(index:number):HTMLCanvasElement|null{
 const atlas=farmAtlas('objects');if(!atlas)return null;const out=document.createElement('canvas');out.width=out.height=16;
 const c=out.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(atlas,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return out;
}
function part(c:CanvasRenderingContext2D,index:number,sx:number,sy:number,w:number,h:number,x:number,y:number,dw=w,dh=h){
 const atlas=farmAtlas('objects');if(atlas)c.drawImage(atlas,index%24*16+sx,Math.floor(index/24)*16+sy,w,h,x,y,dw,dh);
}
function drink(kind:string):HTMLCanvasElement|null{
 if(!Object.hasOwn(drinks,kind))return null;const def=drinks[kind],out=object(612);if(!out)return null;
 const c=out.getContext('2d')!,image=c.getImageData(0,0,16,16),p=image.data;
 // Only replace the source red liquid. Keep the grey rim, glass shading and straw.
 for(let i=0;i<p.length;i+=4){const r=p[i],g=p[i+1],b=p[i+2];if(!p[i+3]||r<=g*1.4||r<=b*1.4)continue;const light=(r+g+b)/3/125;for(let k=0;k<3;k++)p[i+k]=Math.min(255,Math.round(def.tone[k]*light));}
 c.putImageData(image,0,0);part(c,def.ingredient,0,0,16,16,5,6,6,6);return out;
}

/** Unknown items return null; no generated image pretends to be an absent native dish. */
export function farmCatalogueProductsArt(id:string):HTMLCanvasElement|null{
 if(id.startsWith('farm_juice_'))return drink(id.slice('farm_juice_'.length));
 if(id==='farm_roasted_roots')return object(FARM_CATALOGUE_FOOD_MATERIALS.roots);
 if(id==='farm_garlic_greens'){
  const out=object(606);if(!out)return null;const c=out.getContext('2d')!;
  // Small original clove interiors sit among the existing sauteed greens.
  for(const[x,y]of [[4,7],[8,5],[10,8]])part(c,248,6,7,3,4,x,y,2,3);return out;
 }
 if(id==='farm_fruit_compote'){
  const out=object(218);if(!out)return null;const c=out.getContext('2d')!;
  // Keep the original wooden bowl/rim, replace its centre with cooked-fruit pieces.
  part(c,282,3,7,5,4,4,6,5,3);part(c,258,5,6,6,5,8,6,4,3);part(c,282,7,8,4,4,6,8,4,2);return out;
 }
 if(id==='farm_fruit_bowl'){
  const out=object(610);if(!out)return null;const c=out.getContext('2d')!;
  // Original bowl and spoon stay visible; starfruit slices replace the central topping.
  part(c,268,2,3,12,11,3,4,10,7);part(c,268,5,6,6,6,3,8,5,3);return out;
 }
 if(id==='farm_pepper_rice'){
  const out=object(649);if(!out)return null;const c=out.getContext('2d')!;
  part(c,260,3,8,6,4,4,5,4,3);part(c,260,7,5,5,5,8,7,4,3);return out;
 }
 return null;
}
