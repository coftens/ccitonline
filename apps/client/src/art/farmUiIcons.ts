/** Tiny original pixel silhouettes for the farming toolbar and machine catalogue. */
import { farmSprinklerArt, farmScarecrowArt } from './farming';
import { farmToolIconArt } from './farmToolAtlas';
export type FarmUiIcon = 'hoe'|'water'|'seed'|'harvest'|'pickaxe'|'axe'|'scythe'|'sprinkler'|'sprinkler_plus'|'sprinkler_iridium'|'scarecrow'|'fertilizer'|'smelt'|'tractor'|'menu'|'orders'|'walk'|'remove';
const cache = new Map<string,string>();

function iconData(kind:FarmUiIcon,grade=0):string {
  const cacheKey=`${kind}:${grade}`,old=cache.get(cacheKey);if(old)return old;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=20;
  const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
  const box=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const line=(x0:number,y0:number,x1:number,y1:number,color:string,width=1)=>{
    const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);
    for(let i=0;i<=n;i++)box(Math.round(x0+(x1-x0)*i/n),Math.round(y0+(y1-y0)*i/n),width,width,color);
  };
  const outline='#49372a',wood='#ba8b50',metal='#91aaa5',shine='#e3e3c8',green='#6c9651';
  if(kind==='hoe'||kind==='pickaxe'||kind==='axe'||kind==='scythe'||kind==='water'||kind==='seed'){
    c.drawImage(farmToolIconArt(kind,grade),2,2,16,16);  }else if(kind==='harvest'){
    box(3,10,14,8,outline);box(4,11,12,6,wood);box(4,13,12,1,'#e0b675');box(4,16,12,1,'#805535');
    line(5,10,7,5,outline,2);line(7,5,12,5,outline,2);line(12,5,15,10,outline,2);box(5,8,4,4,'#82a859');box(10,8,4,4,'#d96b48');box(11,7,2,2,green);
  }else if(kind==='sprinkler'||kind==='sprinkler_plus'||kind==='sprinkler_iridium'){
    c.drawImage(farmSprinklerArt(kind),2,2,16,16);
  }else if(kind==='scarecrow'){
    c.drawImage(farmScarecrowArt(),5,0,10,20);
  }else if(kind==='fertilizer'){
    box(5,3,10,3,'#bd9961');box(6,6,8,2,'#7a603b');box(3,8,14,9,outline);box(4,8,12,8,'#bc9861');box(5,10,10,5,'#77613e');box(8,10,4,4,'#8ea65b');box(10,9,3,2,'#bdd080');
  }else if(kind==='smelt'){
    box(4,3,12,14,'#56615c');box(5,4,10,11,'#8a9180');box(3,15,14,3,'#4c574f');box(7,8,6,7,'#3d3e33');box(8,11,4,4,'#b96536');box(9,10,2,4,'#efb45b');box(7,3,6,2,'#bdc1a7');
  }else if(kind==='tractor'){
    box(2,12,5,6,outline);box(12,11,6,7,outline);box(3,14,3,3,'#899780');box(14,13,3,3,'#8b9c87');
    box(5,9,10,7,'#618960');box(3,8,9,5,'#83a66d');box(3,8,9,1,'#bfd09b');box(9,5,2,5,outline);box(9,3,7,3,'#7c9d73');
    box(12,6,4,4,'#bee0c7');box(15,6,1,6,outline);box(4,5,2,3,outline);box(3,10,2,2,'#f5dc9b');
  }else if(kind==='menu'||kind==='orders'){
    box(4,3,12,15,outline);box(5,4,10,13,'#e4c48c');box(7,2,6,3,'#8e9a8b');
    for(const y of [7,10,13]){box(7,y,2,2,kind==='orders'?green:'#a37d48');box(10,y,3,1,'#876b42');}
  }else if(kind==='walk'){
    box(5,3,4,6,outline);box(6,3,3,5,'#9e7147');box(4,8,6,4,outline);box(5,8,4,2,'#b89566');
    box(12,8,4,6,outline);box(13,8,3,5,'#9e7147');box(11,13,6,4,outline);box(12,13,4,2,'#b89566');
  }else{
    line(5,15,15,5,outline,4);line(6,15,16,5,metal,2);box(12,2,2,6,shine);box(17,2,2,5,metal);box(13,7,5,2,metal);
  }
  const result=canvas.toDataURL();cache.set(cacheKey,result);return result;
}

export function farmUiIcon(kind:FarmUiIcon,size=28,grade=0):HTMLImageElement {
  const image=new Image(size,size);image.src=iconData(kind,grade);image.alt='';image.className='farm-ui-icon';image.draggable=false;return image;
}
