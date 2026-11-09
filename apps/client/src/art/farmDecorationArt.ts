import type {FarmFenceMaterial,FarmFloorKind,FarmGateAxis} from '@cziu/shared';
import {farmAtlas,type FarmAtlasName} from './farmAssets';

/** Fence/gate root is the centre of its32px cell; extra transparent rows hold north/south arms. */
export const FARM_DECORATION_ART={width:32,height:96,root:{x:16,y:64},floorWidth:32,floorHeight:32,floorRoot:{x:16,y:16},lampWidth:16,lampHeight:32,lampRoot:{x:8,y:30}} as const;
const atlasByMaterial:Record<FarmFenceMaterial,FarmAtlasName>={wood:'fence',stone:'fenceStone',iron:'fenceIron',hardwood:'fenceHardwood'};
const objectIds:Record<string,number>={farm_fence_wood:322,farm_fence_stone:323,farm_fence_iron:324,farm_fence_hardwood:298,farm_gate:325,farm_floor_wood:328,farm_floor_stone:329,farm_path_stepping:415};
const cache=new Map<string,ImageData>();
const blank=(w:number,h:number)=>{const out=document.createElement('canvas');out.width=w;out.height=h;out.getContext('2d',{willReadFrequently:true})!.imageSmoothingEnabled=false;return out;};
function cached(key:string,w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){let pixels=cache.get(key);if(!pixels){const out=blank(w,h),c=out.getContext('2d')!;draw(c);pixels=c.getImageData(0,0,w,h);cache.set(key,pixels);}const out=blank(w,h);out.getContext('2d')!.putImageData(pixels,0,0);return out;}
function source(material:FarmFenceMaterial){const sheet=farmAtlas(atlasByMaterial[material]);if(!sheet)throw Error('Fence source atlas not loaded');return sheet;}
function worldFrame(key:string,draw:(c:CanvasRenderingContext2D)=>void){return cached(key,32,96,c=>{const small=blank(16,48);draw(small.getContext('2d')!);c.drawImage(small,0,0,32,96);});}
/** N1/E2/S4/W8. Original rail/post fragments are composed; source damage frames are never used. */
export function farmConnectedFenceArt(material:FarmFenceMaterial,mask=0):HTMLCanvasElement{
 if(!Object.hasOwn(atlasByMaterial,material))throw Error('Unknown fence material');const m=Number.isInteger(mask)?mask&15:0;
 return worldFrame(`fence:${material}:${m}`,c=>{
  const sheet=source(material),stone=material==='stone';
  // Raised depth arms overlap the next cell's arm at a16-source-pixel spacing.
  // Their full N/S span remains32px in world space even though the post is shorter.
  if(m&1)c.drawImage(sheet,stone?38:39,43,stone?4:3,15,stone?6:7,7,stone?4:3,16);
  if(m&4)c.drawImage(sheet,stone?38:39,43,stone?4:3,15,stone?6:7,23,stone?4:3,16);
  if(m&8)c.drawImage(sheet,16,76,5,14,0,23,8,8);
  if(m&2)c.drawImage(sheet,28,76,4,14,8,23,8,8);
  // Preserve the original cap and grounded base; shorten only the repeated trunk section.
  // The cell still spans32px horizontally and root(16,64) is unchanged.
  c.drawImage(sheet,32,35,16,6,0,18,16,4);
  c.drawImage(sheet,32,41,16,16,0,22,16,7);
  c.drawImage(sheet,32,57,16,7,0,29,16,5);
 });
}
export type FarmGateHinge='start'|'end';
/** Paired leaves omit their middle post; each leaf hinges at its own outer end. */
export function farmGateArt(material:FarmFenceMaterial,axis:FarmGateAxis,open:boolean,hinge:FarmGateHinge='start',paired=false):HTMLCanvasElement{
 if(!Object.hasOwn(atlasByMaterial,material)||!['h','v'].includes(axis))throw Error('Unknown gate artwork');const end=hinge==='end';
 return worldFrame(`gate:${material}:${axis}:${Number(open)}:${hinge}:${Number(paired)}`,c=>{
  const sheet=source(material),post=(x:number,foot:number)=>{
   c.drawImage(sheet,35,35,9,6,x-3,foot-15,7,4);
   c.drawImage(sheet,35,41,9,16,x-3,foot-11,7,7);
   c.drawImage(sheet,35,57,9,7,x-3,foot-4,7,4);
  };
  if(axis==='h'){
   const hx=end?14:1;
   if(open){
    // Source vertical gate leaf; keep it upright, with the hinge fixed at the outer post.
    c.drawImage(sheet,0,160,8,32,hx-1,12,3,22);
   }else{
    // Two native horizontal gate-rail bands, including their small metal hinge.
    c.drawImage(sheet,0,140,16,5,0,23,16,3);c.drawImage(sheet,0,140,16,5,0,29,16,3);
   }
   post(hx,34);if(!paired)post(end?1:14,34);
  }else{
   const hy=end?39:25;
   const depthPost=(foot:number)=>{
    c.drawImage(sheet,37,36,7,8,6,foot-8,4,5);
    c.drawImage(sheet,37,54,7,7,6,foot-3,4,3);
   };
   if(!paired||!end)depthPost(25);
   if(open){
    // Horizontal source leaf folds east of the corresponding north/south hinge.
    c.drawImage(sheet,16,160,16,6,8,hy-6,8,3);
    c.drawImage(sheet,16,184,16,6,8,hy-2,8,2);
   }else{
    // Thin vertical leaf is a native gate strip, not an image rotation.
    c.drawImage(sheet,0,160,5,32,7,20,2,19);
   }
   if(!paired||end)depthPost(39);
  }
 });
}
/** Per-cell stable variants for stepping stones; never reroll when the camera or menu refreshes. */
export function farmFloorVariant(c:number,r:number):number{let n=(Math.imul(c|0,73856093)^Math.imul(r|0,19349663))>>>0;n=Math.imul(n^(n>>>16),0x45d9f3b)>>>0;return n%16;}
export function farmFloorArt(kind:FarmFloorKind,mask=0,variant=0):HTMLCanvasElement{
 if(!['wood','stone','stepping'].includes(kind))throw Error('Unknown floor artwork');const m=Number.isInteger(mask)?mask&15:0,v=Number.isInteger(variant)?Math.abs(variant)%16:0;
 return cached(`floor:${kind}:${kind==='stepping'?0:m}:${kind==='stepping'?v:0}`,32,32,c=>{
  const sheet=farmAtlas('flooring');if(!sheet)throw Error('Flooring atlas not loaded');
  if(kind==='stepping'){const x=64+v%4*16,y=128+Math.floor(v/4)*16;c.drawImage(sheet,x,y,16,16,0,0,32,32);return;}
  const bx=kind==='wood'?0:64;
  if(m===0){c.drawImage(sheet,bx,0,16,16,0,0,32,32);return;}
  // Every quadrant selects the audited outer edge/corner or interior subregion of the native4x4 block.
  for(let qy=0;qy<2;qy++)for(let qx=0;qx<2;qx++){
   const vertical=!!(m&(qy?4:1)),horizontal=!!(m&(qx?2:8));
   const col=horizontal?2:qx?3:1,row=vertical?1:qy?2:0;
   const sx=bx+col*16+(qx?8:0),sy=row*16+(qy?8:0);
   c.drawImage(sheet,sx,sy,8,8,qx*16,qy*16,16,16);
  }
 });
}
export function farmLampArt(kind:'lamp_wood'|'lamp_iron'):HTMLCanvasElement{
 const index=kind==='lamp_wood'?152:kind==='lamp_iron'?153:-1;if(index<0)throw Error('Unknown garden lamp');
 return cached(kind,16,32,c=>{const sheet=farmAtlas('craftables');if(!sheet)throw Error('Lamp source atlas not loaded');c.drawImage(sheet,index%8*16,Math.floor(index/8)*32,16,32,0,0,16,32);});
}
/** Only the bright glass is emitted; the scene tints the post normally at night. */
export function farmLampGlowArt(kind:'lamp_wood'|'lamp_iron'):HTMLCanvasElement{
 return cached(`${kind}:glass`,16,32,c=>{const lamp=farmLampArt(kind),p=lamp.getContext('2d')!.getImageData(0,0,16,32);for(let y=0;y<32;y++)for(let x=0;x<16;x++){const i=(y*16+x)*4;if(y>11||p.data[i]<185||p.data[i+1]<145||p.data[i+2]<60)p.data[i+3]=0;}c.putImageData(p,0,0);});
}
export function farmDecorationItemArt(item:string):HTMLCanvasElement|null{
 if(Object.hasOwn(objectIds,item)){const index=objectIds[item];return cached(`item:${item}`,16,16,c=>{const sheet=farmAtlas('objects');if(!sheet)throw Error('Decoration objects atlas not loaded');c.drawImage(sheet,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);});}
 if(item==='farm_lamp_wood'||item==='farm_lamp_iron'){const out=blank(32,32);out.getContext('2d')!.drawImage(farmLampArt(item==='farm_lamp_wood'?'lamp_wood':'lamp_iron'),8,0);return out;}
 return null;
}
