import {farmAtlasCrop} from './farmAssets';

export const FARM_MAGMA_BED_ART={width:32,height:40,top:3,footY:39,scale:1,frames:3} as const;
export type MagmaBedArtState='empty'|'working'|'ready';
const blank=(w:number,h:number)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d')!.imageSmoothingEnabled=false;return cv;};
const object=(id:number)=>farmAtlasCrop('objects',id%24*16,Math.floor(id/24)*16,16,16);
const craft=(id:number)=>farmAtlasCrop('craftables',id%8*16,Math.floor(id/8)*32,16,32);

/** Supplied purple mushroom silhouette, recoloured for the newer cap missing from this older sheet. */
export function farmMagmaCapArt():HTMLCanvasElement{
 const cv=object(422),c=cv.getContext('2d')!,im=c.getImageData(0,0,16,16),p=im.data;
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){
  const i=(y*16+x)*4;if(!p[i+3])continue;const light=p[i]*.3+p[i+1]*.5+p[i+2]*.2;
  const tone=y>=11?(light<65?[70,39,53]:light<130?[146,99,112]:[239,204,169]):light<55?[53,15,54]:light<110?[105,18,70]:light<165?[172,25,95]:[225,49,117];
  p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];
 }
 c.putImageData(im,0,0);c.save();c.globalCompositeOperation='source-atop';
 c.fillStyle='#fb4b91';for(const[x,y]of [[4,4],[9,3],[11,6],[6,7]])c.fillRect(x,y,2,2);
 c.fillStyle='#ff97b2';for(const[x,y]of [[4,4],[9,3],[11,6]])c.fillRect(x,y,1,1);c.restore();return cv;
}

export function farmMagmaBedCropArt():HTMLCanvasElement{
 const cv=blank(32,40),c=cv.getContext('2d')!,cap=farmMagmaCapArt();c.drawImage(cap,4,12,14,14);c.drawImage(cap,15,16,13,13);c.clearRect(0,27,32,13);return cv;
}

/** Original mushroom tray, chest timber, metal drawer and glass colours compose a compact campus culture bed. */
export function farmMagmaBedArt(status:MagmaBedArtState='empty',frame=0):HTMLCanvasElement{
 const cv=blank(32,40),c=cv.getContext('2d')!,tray=craft(128),chest=craft(130),metal=craft(168),phase=Math.abs(Math.floor(frame))%3;
 c.fillStyle='#241e2460';c.fillRect(3,37,26,3);
 // Rear tray wall and two original timber legs; keep every join on integer pixels.
 c.drawImage(chest,2,23,4,8,4,30,5,9);c.drawImage(chest,10,23,4,8,23,30,5,9);
 c.drawImage(tray,1,10,14,15,2,13,28,21);
 c.drawImage(metal,2,21,12,6,4,30,24,6);
 c.fillStyle='#3a292f';c.fillRect(4,14,24,14);c.fillStyle='#684a3f';c.fillRect(5,15,22,11);
 c.fillStyle='#ad8260';for(const[x,y]of [[7,18],[12,22],[20,17],[24,23],[17,19],[9,25]])c.fillRect(x,y,2,1);
 // An open hinged glazed lid behind the substrate, with a visible wooden edge and two brass hinges.
 c.fillStyle='#503a32';c.fillRect(4,3,24,2);c.fillRect(3,5,2,10);c.fillRect(27,5,2,10);
 c.fillStyle='#8ea995';c.fillRect(5,5,22,9);c.fillStyle='#bed1b0';c.fillRect(6,5,20,1);
 c.fillStyle='#617d72';c.fillRect(5,12,22,2);c.fillStyle='#dce5c4';c.fillRect(8,7,7,1);c.fillRect(19,9,5,1);
 c.fillStyle='#b28c43';c.fillRect(6,14,3,2);c.fillRect(23,14,3,2);
 if(status!=='empty'){
  if(status==='ready')c.drawImage(farmMagmaBedCropArt(),0,0);
  else {for(const[x,y]of [[11,23],[20,21],[23,25]]){c.fillStyle='#ddcaa2';c.fillRect(x,y,2,3);c.fillStyle='#9e285f';c.fillRect(x-1,y-1,4,2);}}
 }
 // The front lip occludes the stems so crops grow in substrate rather than float on the box.
 c.drawImage(tray,1,25,14,4,2,27,28,5);
 c.fillStyle='#3b3133';c.fillRect(10,32,12,4);c.fillStyle=status==='working'?'#e58f4d':status==='ready'?'#a7b965':'#786d5e';c.fillRect(12,33,3,2);
 c.fillStyle='#9f9783';for(const x of [18,20])c.fillRect(x,33,1,2);
 if(status==='working'){c.fillStyle='#e1dfc6aa';c.fillRect(7+phase*2,10-phase,1,2);c.fillRect(22-phase,12-phase,1,2);}
 return cv;
}

export function farmMagmaItemArt(id:string):HTMLCanvasElement|null{
 if(id==='farm_magma_bed')return farmMagmaBedArt();
 if(/^forage_magmacap(?:_(silver|gold|iridium))?$/.test(id)){
  const cv=farmMagmaCapArt(),quality=id.slice('forage_magmacap'.length+1);if(quality){const c=cv.getContext('2d')!;c.fillStyle=quality==='silver'?'#dae8e9':quality==='gold'?'#ffe271':'#d491ff';for(const[x,y,w,h]of [[12,9,1,6],[10,11,5,2],[11,13,3,1]])c.fillRect(x,y,w,h);c.fillStyle='#6d4a46';c.fillRect(10,14,1,1);c.fillRect(14,14,1,1);}return cv;
 }
 if(id==='farm_dried_magmacap'||id==='farm_pickle_magmacap'){const cv=object(id==='farm_dried_magmacap'?246:344),c=cv.getContext('2d')!;c.drawImage(farmMagmaCapArt(),4,6,9,9);return cv;}
 return null;
}
