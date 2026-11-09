import {farmAtlas,type FarmAtlasName} from './farmAssets';

/** Audited old-source parts, with explicitly composed silhouettes for missing newer artwork. */
export type PixelColor=readonly [number,number,number];
export type PixelPoint=readonly [number,number];
export type PixelPalette=readonly PixelColor[];
export const REMAINING_PALETTES={
 green:[[22,55,29],[35,80,38],[54,112,47],[88,148,65],[142,183,90]],
 bluegreen:[[22,54,48],[34,83,66],[52,113,78],[90,147,105],[143,180,132]],
 orange:[[91,41,12],[143,66,18],[196,102,25],[234,148,42],[255,196,77]],
 yellow:[[94,66,17],[148,109,28],[198,157,45],[232,196,77],[255,224,132]],
 frost:[[49,85,104],[78,126,143],[126,175,189],[176,213,218],[224,237,221]],
 cyan:[[13,52,90],[20,82,132],[36,128,174],[79,178,213],[148,223,232]],
 purple:[[63,36,54],[97,53,74],[138,82,100],[175,119,127],[210,161,154]],
} as const satisfies Record<string,PixelPalette>;
export function remainingCanvas(w=16,h=32){const out=document.createElement('canvas');out.width=w;out.height=h;out.getContext('2d',{willReadFrequently:true})!.imageSmoothingEnabled=false;return out;}
export function remainingPart(atlas:FarmAtlasName,x:number,y:number,w:number,h:number){
 const image=farmAtlas(atlas);if(!image)throw Error(`Remaining crop source ${atlas} is not loaded`);
 const out=remainingCanvas(w,h);out.getContext('2d')!.drawImage(image,x,y,w,h,0,0,w,h);return out;
}
export const remainingObject=(i:number)=>remainingPart('objects',i%24*16,Math.floor(i/24)*16,16,16);
export const remainingCropPart=(i:number,frame:number)=>remainingPart('crops',i%2*128+frame*16,Math.floor(i/2)*32,16,32);
export function remainingSlice(image:HTMLCanvasElement,x:number,y:number,w:number,h:number){const out=remainingCanvas(w,h);out.getContext('2d')!.drawImage(image,x,y,w,h,0,0,w,h);return out;}
export function remainingFit(image:HTMLCanvasElement,w:number,h:number,flip=false){const out=remainingCanvas(w,h),c=out.getContext('2d')!;if(flip){c.translate(w,0);c.scale(-1,1);}c.drawImage(image,0,0,w,h);return out;}
export function remainingBounds(image:HTMLCanvasElement){const p=image.getContext('2d')!.getImageData(0,0,image.width,image.height).data;let left=image.width,top=image.height,right=0,bottom=0;for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++)if(p[(y*image.width+x)*4+3]){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);}return {left,top,right,bottom};}
export function remainingDot(c:CanvasRenderingContext2D,x:number,y:number,color:PixelColor,w=1,h=1){c.fillStyle=`rgb(${color.join(',')})`;c.fillRect(Math.round(x),Math.round(y),w,h);}
export function remainingLine(c:CanvasRenderingContext2D,points:readonly PixelPoint[],color:PixelColor,width=1){for(let n=1;n<points.length;n++){const[a,b]=points[n-1],[u,v]=points[n],steps=Math.max(Math.abs(u-a),Math.abs(v-b));for(let k=0;k<=steps;k++)remainingDot(c,a+(u-a)*k/Math.max(1,steps),b+(v-b)*k/Math.max(1,steps),color,width,width);}}
export function remainingRecolor(image:HTMLCanvasElement,palette:PixelPalette){
 const out=remainingFit(image,image.width,image.height),c=out.getContext('2d')!,im=c.getImageData(0,0,out.width,out.height),p=im.data;let lo=255,hi=0;
 for(let i=0;i<p.length;i+=4)if(p[i+3]){const v=p[i]*.24+p[i+1]*.55+p[i+2]*.21;lo=Math.min(lo,v);hi=Math.max(hi,v);}
 for(let i=0;i<p.length;i+=4)if(p[i+3]){const v=(p[i]*.24+p[i+1]*.55+p[i+2]*.21-lo)/Math.max(1,hi-lo),tone=palette[Math.min(palette.length-1,Math.floor(v*palette.length))];p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];}c.putImageData(im,0,0);return out;
}
/** Integer-pixel polygon; native texture detail is bounded by a deliberate new shape. */
export function remainingShape(w:number,h:number,points:readonly PixelPoint[],texture:HTMLCanvasElement,palette:PixelPalette){
 const inside=(x:number,y:number)=>{let on=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const[ax,ay]=points[i],[bx,by]=points[j];if((ay>y+.5)!==(by>y+.5)&&x+.5<(bx-ax)*(y+.5-ay)/(by-ay)+ax)on=!on;}return on;};
 const out=remainingCanvas(w,h),c=out.getContext('2d')!,im=c.createImageData(w,h),p=im.data,tex=remainingRecolor(texture,palette),t=tex.getContext('2d')!.getImageData(0,0,tex.width,tex.height).data;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!inside(x,y))continue;let tone=palette[0];
  if([[x-1,y],[x+1,y],[x,y-1],[x,y+1]].every(([a,b])=>inside(a,b))){const i=((y%tex.height)*tex.width+x%tex.width)*4,shade=Math.max(1,Math.min(palette.length-1,Math.round((.92-x/Math.max(1,w)*.34-y/Math.max(1,h)*.16)*(palette.length-1)))),detail=t[i+3]?palette.findIndex(q=>q[0]===t[i]&&q[1]===t[i+1]&&q[2]===t[i+2]):shade;tone=palette[Math.max(1,Math.min(palette.length-1,shade+(detail>shade+1?1:detail<shade-1?-1:0)))];}
  const i=(y*w+x)*4;p[i]=tone[0];p[i+1]=tone[1];p[i+2]=tone[2];p[i+3]=255;
 }c.putImageData(im,0,0);return out;
}
export function remainingLeaf(w=9,h=9,palette:PixelPalette=REMAINING_PALETTES.green,heart=false){
 const points:PixelPoint[]=heart?[[w/2,1],[w-2,0],[w-1,h/3],[w-2,h*2/3],[w/2,h-1],[1,h*2/3],[0,h/3],[1,0]]:[[0,h/2],[w/3,0],[w-1,h/3],[w-2,h-3],[w/2,h-1],[1,h-2]];
 const texture=remainingSlice(remainingCropPart(18,5),2,14,11,10),out=remainingShape(w,h,points,texture,palette);remainingLine(out.getContext('2d')!,[[Math.floor(w/2),2],[Math.floor(w/2),h-2]],palette[3]);return out;
}
export function remainingBlade(w:number,h:number,flip=false){
 const out=remainingShape(w,h,[[0,h-1],[1,h/2],[w/3,1],[w-2,0],[w-1,2],[w*2/3,h/2],[w/3,h-2]],remainingSlice(remainingCropPart(15,4),2,12,12,12),REMAINING_PALETTES.green);
 remainingLine(out.getContext('2d')!,[[1,h-2],[w-2,1]],REMAINING_PALETTES.green[3]);return flip?remainingFit(out,w,h,true):out;
}
