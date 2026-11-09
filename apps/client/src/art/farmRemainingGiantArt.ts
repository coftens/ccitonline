import {REMAINING_PALETTES as P,remainingCanvas as cv,remainingPart as part,remainingCropPart as crop,remainingSlice as slice,remainingFit as fit,remainingShape as shape,remainingLeaf as leaf,remainingLine as line,remainingDot as dot} from './farmRemainingMaterials';

/** Missing original giants use native leaf/rind texture in separate new silhouettes. */
export function farmRemainingGiantArt(kind:string,hits=0):HTMLCanvasElement|null{
 if(kind!=='powdermelon'&&kind!=='qifruit')return null;const raw=cv(48,64),c=raw.getContext('2d')!;
 for(const[x,y]of [[0,35],[29,36],[5,48],[25,47]])c.drawImage(fit(leaf(10,9,P.bluegreen),18,14),x,y);
 if(kind==='powdermelon'){
  c.drawImage(shape(43,43,[[10,0],[32,0],[41,8],[42,29],[33,41],[12,42],[1,32],[0,12]],part('crops',160,536,48,40),P.frost),3,10);
  for(const x of [13,24,34])line(c,[[x,15],[x-3,28],[x-1,43],[x+2,50]],P.frost[2],2);
  for(const[x,y,w,h]of [[8,7,20,10],[23,6,19,10],[19,0,11,16]])c.drawImage(leaf(w,h,P.bluegreen),x,y);
 }else{
  c.drawImage(shape(41,43,[[9,0],[30,1],[39,10],[40,32],[30,42],[9,40],[0,29],[1,9]],part('crops',160,536,48,40),P.cyan),4,11);c.drawImage(fit(slice(crop(32,6),2,0,12,10),22,14),17,0);
  for(const x of [10,27]){c.drawImage(shape(14,11,[[0,0],[13,0],[12,7],[9,10],[3,9],[0,5]],part('objects',0,0,16,16),[P.cyan[0],P.cyan[0]]),x,26);line(c,[[x+2,28],[x+9,28]],P.cyan[2]);line(c,[[x+3,29],[x+6,29]],P.cyan[3]);}
  line(c,[[23,27],[28,27]],P.cyan[0],2);line(c,[[16,41],[22,44],[30,40]],P.cyan[1],2);
 }
 const damage=Math.max(0,Math.min(2,Math.floor(hits))),opaque=c.getImageData(0,0,48,64).data;
 const paths=[[[18,24],[21,28],[19,33],[22,37]],[[30,34],[27,39],[29,44]]] as const;
 for(let n=0;n<damage;n++)for(let k=1;k<paths[n].length;k++){
  const[a,b]=paths[n][k-1],[x,y]=paths[n][k],steps=Math.max(Math.abs(x-a),Math.abs(y-b));
  for(let j=0;j<=steps;j++){const u=Math.round(a+(x-a)*j/steps),v=Math.round(b+(y-b)*j/steps);if(opaque[(v*48+u)*4+3]>230){dot(c,u,v,[32,62,83]);if(opaque[(v*48+u+1)*4+3]>230)dot(c,u+1,v,kind==='powdermelon'?P.frost[4]:P.cyan[3]);}}
 }
 for(const[x,y]of [[4,49],[29,49]])c.drawImage(fit(leaf(10,7,P.bluegreen),15,11),x,y);
 const out=cv(96,128);out.getContext('2d')!.drawImage(raw,0,0,96,128);return out;
}
