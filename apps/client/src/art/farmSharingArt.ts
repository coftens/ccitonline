import { farmBasketArt } from './farming';
import { farmAtlas } from './farmAssets';
import { farmItemCanvas } from './farmItemAtlas';

export const FARM_SHARING_ART={
  width:160,height:128,ax:80,ay:116,basketY:-23,signY:-56,hintY:-112,
  lampCenters:[{x:22,y:61},{x:138,y:61}],
} as const;

/** Verified native material rectangles, not fragments of another generated stall. */
const MATERIALS={cloth:{x:144,y:200,w:48,h:40},boards:{x:144,y:1136,w:128,h:24},lamp:{x:432,y:400,w:16,h:16}} as const;
const canvas=(w:number=FARM_SHARING_ART.width,h:number=FARM_SHARING_ART.height)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;return cv;};

/** A pitched cloth awning over a solid timber counter; sign and light pixels retain independent world lighting. */
export function farmSharingArt():{floor:HTMLCanvasElement;body:HTMLCanvasElement;basket:HTMLCanvasElement;signFace:HTMLCanvasElement;lamps:HTMLCanvasElement}{
  const indoors=farmAtlas('townInterior'),outdoors=farmAtlas('outdoors');
  if(!indoors||!outdoors)throw Error('Sharing stall material atlases are not loaded');
  const floor=canvas(),body=canvas(),signFace=canvas(),lamps=canvas();
  const f=floor.getContext('2d')!,c=body.getContext('2d')!,s=signFace.getContext('2d')!,l=lamps.getContext('2d')!;
  for(const ctx of [f,c,s,l])ctx.imageSmoothingEnabled=false;
  const box=(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const source=(sheet:HTMLImageElement,r:{x:number;y:number;w:number;h:number})=>{const cv=canvas(r.w,r.h),ctx=cv.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(sheet,r.x,r.y,r.w,r.h,0,0,r.w,r.h);return cv;};
  const cloth=source(indoors,MATERIALS.cloth),cream=source(indoors,MATERIALS.cloth),creamCtx=cream.getContext('2d')!;
  const creamPixels=creamCtx.getImageData(0,0,48,40),palette:Record<string,number[]>={
    '251,153,109':[240,213,158],'235,132,94':[211,175,118],'187,87,66':[151,104,62],
    '255,207,204':[255,241,196],'255,183,135':[247,226,178],
  };
  for(let i=0;i<creamPixels.data.length;i+=4){const p=creamPixels.data,rgb=palette[`${p[i]},${p[i+1]},${p[i+2]}`];if(rgb){p[i]=rgb[0];p[i+1]=rgb[1];p[i+2]=rgb[2];}}
  creamCtx.putImageData(creamPixels,0,0);
  const boards=source(outdoors,MATERIALS.boards),boardsCtx=boards.getContext('2d')!;
  boardsCtx.globalCompositeOperation='source-atop';boardsCtx.fillStyle='rgba(73,37,20,.18)';boardsCtx.fillRect(0,0,128,24);boardsCtx.globalCompositeOperation='source-over';
  // Small stepped ground shadow; no paving or decorative collision outside the existing footprint.
  box(f,15,111,130,8,'rgba(44,32,23,.18)');box(f,22,118,116,3,'rgba(44,32,23,.11)');box(f,29,121,96,1,'rgba(44,32,23,.06)');
  // Native fence posts carry the awning. Their grain remains continuous down to the closed counter.
  for(const x of [7,135]){
    c.drawImage(outdoors,176,224,16,48,x,39,16,48);c.drawImage(outdoors,176,242,16,30,x,86,16,30);
    box(c,x+6,42,2,67,'#b1844b');box(c,x+7,44,1,62,'#dfb771');
  }
  // Compact interior shelf and diagonal knee braces, instead of a large noticeboard.
  box(c,20,69,120,15,'#603a26');c.drawImage(boards,0,2,120,5,20,69,120,5);
  box(c,22,74,116,8,'#79492d');box(c,22,80,116,3,'#3e281e');
  for(let i=0;i<14;i++){box(c,21+i,48+i,3,3,'#603c28');box(c,136-i,48+i,3,3,'#603c28');}
  // Continuous table, bevel and front apron. The filled backing prevents any grass showing through the face.
  box(c,10,84,140,32,'#4b2b20');
  c.drawImage(indoors,243,322,42,12,13,82,134,9);
  // A few native plank-grain marks keep the counter tactile without striping all four basket positions.
  c.drawImage(boards,26,7,23,1,52,84,23,1);c.drawImage(boards,71,12,12,1,122,87,12,1);
  c.drawImage(boards,4,16,9,1,27,86,9,1);c.drawImage(boards,105,5,18,1,81,88,18,1);
  c.drawImage(indoors,241,320,46,2,13,81,134,2);
  c.drawImage(indoors,240,336,48,4,8,90,144,4);
  c.drawImage(boards,16,92);box(c,12,94,3,20,'#78462c');box(c,145,94,3,20,'#79462c');
  box(c,14,113,132,3,'#603620');box(c,16,113,128,1,'#c38a48');
  // One off-centre native turnover crate and a folded cloth break the front silhouette without extra drawers.
  c.drawImage(outdoors,192,224,32,27,17,89,32,27);
  c.drawImage(cloth,31,25,12,12,106,88,12,12);box(c,110,89,1,7,'#ffe0b4');
  const fibre=farmItemCanvas('farm_fiber');
  box(c,139,62,1,8,'#c99a5e');box(c,138,64,3,1,'#8b6038');if(fibre)c.drawImage(fibre,131,67,14,14);
  // Sloping canopy: its rear ridge is narrower and higher than the front, with material folds on every row.
  box(c,24,12,112,2,'#724333');
  for(let row=0;row<29;row++){
    const left=Math.round(24-row*16/28),width=160-left*2,y=14+row,sy=2+Math.floor(row*25/28);
    box(c,left-1,y,width+2,1,'#754234');
    for(let band=0;band<8;band++){
      const x0=left+Math.round(width*band/8),x1=left+Math.round(width*(band+1)/8),fabric=band%2?cloth:cream;
      c.drawImage(fabric,2+(band%2)*5,sy,36,1,x0,y,x1-x0,1);
      if(row>5)box(c,x1-1,y,1,1,band%2?'rgba(124,55,37,.23)':'rgba(146,105,60,.24)');
    }
    if(row>17)box(c,left,y,width,1,`rgba(91,43,24,${(row-17)*.008})`);
  }
  box(c,8,43,144,7,'#603624');
  // Native scalloped fabric supplies the hanging thickness rather than a flat painted stripe.
  for(let band=0;band<8;band++)c.drawImage(band%2?cloth:cream,1+(band%2)*19,28,18,10,8+band*18,43,18,10);
  box(c,25,14,110,1,'#ffe7bb');box(c,9,42,142,1,'#f4c890');
  // The dark timber plaque and its ropes are an independent local surface; no letters are baked here.
  box(s,48,50,64,20,'#3b241b');s.drawImage(boards,31,2,60,16,50,52,60,16);
  box(s,50,52,60,16,'rgba(43,25,19,.63)');box(s,50,51,60,1,'#a87540');box(s,51,68,58,1,'#714625');
  for(const x of [57,103]){box(s,x,46,2,6,'#573823');box(s,x,46,1,5,'#cfaa70');box(s,x-1,52,3,2,'#b88949');}
  for(const x of [52,107])box(s,x,65,1,1,'#d2a160');
  // Separate the original wall-sconce glass from its frame. Only the core and nearby hard-edged halo emit light.
  const nativeLamp=source(indoors,MATERIALS.lamp),nativeData=nativeLamp.getContext('2d')!.getImageData(0,0,16,16);
  const frame=canvas(16,16),glow=canvas(16,16),frameData=new ImageData(new Uint8ClampedArray(nativeData.data),16,16),glowData=new ImageData(16,16);
  for(let i=0;i<nativeData.data.length;i+=4){const p=nativeData.data;if(p[i+3]&&p[i]>190&&p[i+1]>130&&p[i+2]<230){for(let k=0;k<4;k++)glowData.data[i+k]=p[i+k];frameData.data[i]=181;frameData.data[i+1]=153;frameData.data[i+2]=91;}}
  frame.getContext('2d')!.putImageData(frameData,0,0);glow.getContext('2d')!.putImageData(glowData,0,0);
  for(const lamp of FARM_SHARING_ART.lampCenters){
    box(c,lamp.x,48,1,6,'#503323');box(c,lamp.x-2,53,5,2,'#705033');c.drawImage(frame,lamp.x-8,lamp.y-8);
    box(l,lamp.x-7,lamp.y-4,14,9,'rgba(255,183,74,.055)');box(l,lamp.x-5,lamp.y-6,10,13,'rgba(255,193,87,.075)');box(l,lamp.x-4,lamp.y-4,8,9,'rgba(255,208,114,.11)');l.drawImage(glow,lamp.x-8,lamp.y-8);
  }
  for(const scratch of [cloth,cream,boards,nativeLamp,frame,glow,fibre])if(scratch){scratch.width=1;scratch.height=1;}
  return {floor,body,basket:farmBasketArt(),signFace,lamps};
}
