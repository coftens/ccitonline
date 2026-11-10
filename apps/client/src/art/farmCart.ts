import { farmAtlas } from './farmAssets';
import { farmItemCanvas } from './farmItemAtlas';

/** Campus handcart composed from original minecart timber, wooden baskets and the merchant's wheel. */
export const FARM_CART_W=44,FARM_CART_H=40,FARM_CART_FOOT_Y=33;
const PARTS={body:[0,0,30,20],crate:[32,0,30,22],wheel:[0,24,24,24],rail:[28,24,20,3],cloth:[28,32,36,16]} as const;
function canvas(w=FARM_CART_W,h=FARM_CART_H){const cv=document.createElement('canvas');cv.width=w;cv.height=h;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;return{cv,c};}
function part(c:CanvasRenderingContext2D,name:keyof typeof PARTS,x:number,y:number,w:number,h:number){const image=farmAtlas('handCartParts');if(!image)throw Error('Handcart original parts are not loaded');const [sx,sy,sw,sh]=PARTS[name];c.drawImage(image,sx,sy,sw,sh,x,y,w,h);}
function wheel(c:CanvasRenderingContext2D,x:number,y:number,frame:number,size=12){c.save();c.translate(x+size/2,y+size/2);c.rotate((frame&1)*Math.PI/2);part(c,'wheel',-size/2,-size/2,size,size);c.restore();}
function basket(c:CanvasRenderingContext2D,x:number,y:number,item:string|null){
  part(c,'crate',x,y,15,11);const art=item?farmItemCanvas(item):null;
  if(art)c.drawImage(art,x,y-7);
  const source=farmAtlas('handCartParts')!;c.drawImage(source,32,11,30,11,x,y+6,15,6);
}
/** dir: down, left, right, up. The two wheel phases are cosmetic and share the server-confirmed load. */
export function farmCartArt(dir:number,baskets:number,item:string|null,locked:boolean,wheelFrame=0):HTMLCanvasElement{
  const {cv,c}=canvas(FARM_CART_W,dir===3?56:FARM_CART_H),side=dir===1||dir===2,count=Math.max(0,Math.min(4,baskets));
  if(side){
    wheel(c,29,27,wheelFrame,10);part(c,'rail',1,16,17,3);part(c,'rail',1,14,5,3);
    part(c,'body',13,14,30,20);part(c,'crate',13,10,30,22);
    for(let i=0;i<count;i++)basket(c,14+(i%2)*13,10-Math.floor(i/2)*3,item);
    const source=farmAtlas('handCartParts')!;c.drawImage(source,32,11,30,11,13,21,30,11);
    wheel(c,25,27,wheelFrame);part(c,'rail',1,18,14,3);
  }else{
    const handleY=dir===0?0:27;part(c,'rail',10,handleY,3,dir===3?26:13);part(c,'rail',30,handleY,3,dir===3?26:13);
    wheel(c,2,26,wheelFrame,10);wheel(c,32,26,wheelFrame,10);
    part(c,'body',7,12,30,20);part(c,'crate',7,9,30,22);
    for(let i=0;i<count;i++)basket(c,8+(i%2)*14,8+Math.floor(i/2)*5,item);
    const source=farmAtlas('handCartParts')!;c.drawImage(source,32,11,30,11,7,20,30,11);
    if(dir===3){part(c,'rail',9,53,5,3);part(c,'rail',29,53,5,3);}
  }
  if(locked)part(c,'cloth',side?12:6,side?9:8,30,20);
  if(dir===1){const mirrored=canvas();mirrored.c.translate(FARM_CART_W,0);mirrored.c.scale(-1,1);mirrored.c.drawImage(cv,0,0);return mirrored.cv;}
  return cv;
}
export function farmCartBasketArt(item:string|null):HTMLCanvasElement{const{cv,c}=canvas(18,20);basket(c,1,8,item);return cv;}
