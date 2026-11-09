import {farmAtlas} from './farmAssets';

/** New products missing from the supplied older sheet use its paper, bread and glass parts. */
export const FARM_VINE_PRODUCT_MATERIALS={paper:246,grape:398,hops:304,bread:216,glass:612} as const;
const canvas=()=>{const cv=document.createElement('canvas');cv.width=cv.height=16;return cv;};
function object(index:number):HTMLCanvasElement|null{
  const source=farmAtlas('objects');if(!source)return null;const cv=canvas(),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return cv;
}
function glassDrink(ingredient:number,grape:boolean):HTMLCanvasElement|null{
  const cv=object(FARM_VINE_PRODUCT_MATERIALS.glass),label=object(ingredient);if(!cv||!label)return null;
  const c=cv.getContext('2d')!,pixels=c.getImageData(0,0,16,16);c.imageSmoothingEnabled=false;
  for(let i=0;i<pixels.data.length;i+=4){const p=pixels.data,r=p[i],g=p[i+1],b=p[i+2];
    // The red liquid is replaced; neutral glass highlights, rim and drinking straw stay unchanged.
    if(!p[i+3]||r<=g*1.4||r<=b*1.4)continue;const light=(r+g+b)/3;
    p[i]=Math.round(grape?55+light*.50:105+light*.80);p[i+1]=Math.round(grape?28+light*.25:101+light*.65);p[i+2]=Math.round(grape?91+light*.65:42+light*.30);
  }
  c.putImageData(pixels,0,0);c.drawImage(label,0,0,16,16,5,6,6,6);label.width=label.height=1;return cv;
}

export function farmVineProductsArt(id:string):HTMLCanvasElement|null{
  if(id==='farm_juice_grape')return glassDrink(FARM_VINE_PRODUCT_MATERIALS.grape,true);
  if(id==='farm_hops_infusion')return glassDrink(FARM_VINE_PRODUCT_MATERIALS.hops,false);
  if(id==='farm_raisins'){
    const cv=object(FARM_VINE_PRODUCT_MATERIALS.paper),grape=object(FARM_VINE_PRODUCT_MATERIALS.grape);if(!cv||!grape)return null;
    const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(grape,0,0,16,16,5,6,8,8);grape.width=grape.height=1;return cv;
  }
  if(id==='farm_raisin_bread'){
    const cv=object(FARM_VINE_PRODUCT_MATERIALS.bread),grape=object(FARM_VINE_PRODUCT_MATERIALS.grape);if(!cv||!grape)return null;
    const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
    // Tiny native grape fragments sit within the bread crust; the loaf's outline stays intact.
    const alpha=c.getImageData(0,0,16,16).data;
    const g=grape.getContext('2d')!.getImageData(0,0,16,16).data;
    for(const[x,y,sx,sy]of [[5,10,5,7],[7,8,6,6],[9,6,8,9],[11,4,9,6]] as const){
      for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){const target=((y+dy)*16+x+dx)*4,src=((sy+dy)*16+sx+dx)*4;if(!alpha[target+3]||!g[src+3])continue;c.fillStyle=`rgb(${g[src]},${g[src+1]},${g[src+2]})`;c.fillRect(x+dx,y+dy,1,1);}
    }
    grape.width=grape.height=1;return cv;
  }
  return null;
}
