import {farmAtlas,farmAtlasCrop} from './farmAssets';
import type {FarmByproductKind} from '@cziu/shared';
const make=(w=16,h=16)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;return{cv,c};};
const object=(id:number)=>farmAtlasCrop('objects',id%24*16,Math.floor(id/24)*16,16,16);
/** Reuse the supplied bean's shading, with the dry soybean palette instead of a coffee label. */
function soyBeans(){const cv=object(433),c=cv.getContext('2d')!,p=c.getImageData(0,0,16,16);for(let i=0;i<p.data.length;i+=4)if(p.data[i+3]){const v=(p.data[i]+p.data[i+1]+p.data[i+2])/3;p.data[i]=Math.min(245,85+v*.9);p.data[i+1]=Math.min(226,57+v*.8);p.data[i+2]=Math.min(159,26+v*.5);}c.putImageData(p,0,0);return cv;}
/** Low bush, original rooted leaves, with golden pods; no pole or trellis silhouette. */
export function farmSoybeanCropArt(stage:number,foot=59){
 const {cv,c}=make(32,64),source=farmAtlas('crops');if(!source)return cv;
 const frame=[1,2,4,5][Math.max(0,Math.min(3,stage-1))];c.drawImage(source,128+frame*16,4*32,16,32,0,foot-56,32,64);
 if(stage>=4){const bean=soyBeans();for(const[x,y]of [[7,foot-21],[16,foot-26],[19,foot-15]])c.drawImage(bean,0,0,16,16,x,y,9,9);}
 return cv;
}
export function farmByproductMachineArt(kind:FarmByproductKind,status='empty',frame=0){
 const {cv,c}=make(16,32),atlas=farmAtlas('craftables');if(!atlas)return cv;
 const part=(id:number,x:number,y:number,w:number,h:number,dx:number,dy:number)=>c.drawImage(atlas,id%8*16+x,Math.floor(id/8)*32+y,w,h,dx,dy,w,h);
 if(kind==='soy_processor'){
  // Original cheese-press feet/timber and churn barrel, silver strainer and milk receiving bowl.
  part(16,0,0,16,32,0,0);part(19,3,6,10,12,3,8);c.drawImage(object(184),2,20,10,10);
  if(status==='working'){c.fillStyle='#f4e9ca';c.fillRect(6+(frame%2),5,1,3);c.fillRect(10-(frame%2),2,1,2);}
  if(status==='ready')c.drawImage(object(184),6,19,10,10);
 }else{
  // Preserve the supplied slatted wooden chest, with a lifted lid and visibly layered plant matter.
  part(130,0,13,16,19,0,13);part(130,0,13,16,5,0,8);c.drawImage(object(771),2,12,12,12);c.drawImage(object(178),3,15,11,11);part(130,0,22,16,10,0,22);
  if(status==='working'){c.fillStyle='#d7d4b2';c.fillRect(4+frame%2,7,1,2);c.fillRect(9-frame%2,4,1,2);}
  if(status==='ready'){c.drawImage(object(368),5,16,10,10);}
 }
 return cv;
}
export function farmByproductItemArt(item:string):HTMLCanvasElement|null{
 const base=item.replace(/_(silver|gold|iridium)$/,''),quality=item.slice(base.length+1);
 if(base==='farm_soy_processor'||base==='farm_compost_bin')return farmByproductMachineArt(base.slice(5) as FarmByproductKind);
 const supported=['seed_soybean','crop_soybean','farm_soymilk','farm_tofu','farm_okara','farm_straw','farm_sunflower_material','farm_flower_arrangement','farm_tofu_rice','farm_okara_pancake'];if(!supported.includes(base))return null;
 const {cv,c}=make();
 if(base==='crop_soybean')c.drawImage(soyBeans(),0,0);
 else if(base==='seed_soybean'){c.drawImage(object(483),0,0);c.drawImage(soyBeans(),3,4,10,10);}
 else if(base==='farm_soymilk'){c.drawImage(object(184),0,0);c.drawImage(soyBeans(),4,6,7,7);}
 else if(base==='farm_tofu'){c.drawImage(object(424),0,0);const p=c.getImageData(0,0,16,16);for(let i=0;i<p.data.length;i+=4)if(p.data[i+3]&&p.data[i]>90){p.data[i]=Math.min(250,p.data[i]+35);p.data[i+1]=Math.min(242,p.data[i+1]+54);p.data[i+2]=Math.min(211,p.data[i+2]+70);}c.putImageData(p,0,0);}
 else if(base==='farm_okara'){c.drawImage(object(246),0,0);c.drawImage(soyBeans(),4,6,9,9);}
 else if(base==='farm_straw')c.drawImage(object(178),0,0);
 else if(base==='farm_sunflower_material')c.drawImage(object(421),0,0);
 else if(base==='farm_flower_arrangement'){c.drawImage(object(421),-3,-1,14,14);c.drawImage(object(421),5,0,13,13);c.drawImage(object(421),2,-3,14,14);c.fillStyle='#b65f56';c.fillRect(6,11,5,2);c.fillStyle='#e5b078';c.fillRect(7,11,3,1);}
 else if(base==='farm_tofu_rice'){c.drawImage(object(649),0,0);c.drawImage(farmByproductItemArt('farm_tofu')!,4,1,9,9);}
 else if(base==='farm_okara_pancake')c.drawImage(object(211),0,0);
 if(quality){c.fillStyle=quality==='silver'?'#dae8e9':quality==='gold'?'#ffe271':'#d491ff';for(const[x,y,w,h]of [[12,9,1,6],[10,11,5,2],[11,13,3,1]])c.fillRect(x,y,w,h);}
 return cv;
}
