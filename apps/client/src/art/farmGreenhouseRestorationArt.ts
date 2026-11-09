import { farmAtlas,farmAtlasCrop } from './farmAssets';
import type { FarmRestorationNode } from '@cziu/shared';

export type FarmGreenhouseRestorationStage='site'|'ruin'|'cleared'|'frame'|'ready';
const W=112,H=160;
const canvas=(w=W,h=H)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;return cv;};
const timber=new Set(['237,172,83','196,107,78','130,77,78','91,10,66','255,217,132']);

/** User-provided houses..png has a real damaged greenhouse directly above its repaired frame. */
export function farmGreenhouseRestorationArt(stage:Exclude<FarmGreenhouseRestorationStage,'site'>):HTMLCanvasElement{
  const ruin=farmAtlasCrop('greenhouseExterior',160,0,W,H);
  if(stage==='ruin')return opaque(ruin);
  const ready=farmAtlasCrop('greenhouseExterior',160,160,W,H);
  if(stage==='ready'){ruin.width=ruin.height=1;return opaque(ready);}
  const cv=canvas(),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(ruin,0,0);
  // Native, undamaged concrete strips replace loose inner rubble; the broken perimeter remains recognizable.
  for(let y=76;y<144;y+=16)for(let x=9;x<104;x+=16){const w=Math.min(16,104-x),h=Math.min(16,144-y);c.drawImage(ruin,44,76,w,h,x,y,w,h);}
  c.drawImage(ruin,46,78,16,14,37,144,16,14);c.drawImage(ruin,46,78,16,14,53,144,16,14);
  if(stage==='frame'){
    // Extract the five exact timber colours from the original complete building, leaving every glass bay open.
    const r=ready.getContext('2d')!.getImageData(0,0,W,H),pixels=r.data;
    for(let i=0;i<pixels.length;i+=4)if(!timber.has(`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`))pixels[i+3]=0;
    ready.getContext('2d')!.putImageData(r,0,0);c.drawImage(ready,0,0);
  }
  ruin.width=ruin.height=ready.width=ready.height=1;return opaque(cv);
}
function opaque(cv:HTMLCanvasElement){const ctx=cv.getContext('2d')!,pixels=ctx.getImageData(0,0,cv.width,cv.height);for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i])pixels.data[i]=255;ctx.putImageData(pixels,0,0);return cv;}

/** Cleared components are separate images, so each accepted hit visibly changes its own work site. */
export function farmGreenhouseRepairNodeArt(node:FarmRestorationNode,damaged=false):HTMLCanvasElement{
  const cv=canvas(48,48),c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  if(node.startsWith('vine')){
    const bushes=farmAtlas('bushes');if(!bushes)throw Error('Greenhouse vine atlas is not loaded');
    if(!damaged)c.drawImage(bushes,0,224,16,32,8,0,24,48);
    c.drawImage(bushes,0,0,32,32,damaged?7:15,16,32,32);
    if(node.endsWith('east')){const copy=canvas(48,48);copy.getContext('2d')!.drawImage(cv,0,0);c.clearRect(0,0,48,48);c.translate(48,0);c.scale(-1,1);c.drawImage(copy,0,0);copy.width=copy.height=1;}
  }else{
    const sheet=farmAtlas('greenhouseExterior');if(!sheet)throw Error('Greenhouse timber atlas is not loaded');
    // Keep the jagged long beam's real source pixels while discarding its flat concrete background.
    const piece=farmAtlasCrop('greenhouseExterior',180,111,46,25),ctx=piece.getContext('2d')!,p=ctx.getImageData(0,0,46,25);
    for(let i=0;i<p.data.length;i+=4)if(!timber.has(`${p.data[i]},${p.data[i+1]},${p.data[i+2]}`))p.data[i+3]=0;ctx.putImageData(p,0,0);
    if(node.endsWith('east')){c.translate(48,0);c.scale(-1,1);}
    if(damaged)c.drawImage(piece,8,4,30,18,10,25,30,18);else{c.drawImage(piece,1,16);c.save();c.translate(43,42);c.rotate(-.6);c.drawImage(piece,0,0,37,17,-36,-17,37,17);c.restore();}
    piece.width=piece.height=1;
  }
  return cv;
}

/** Reuse a native outdoor sign; the scene writes the short repair prompt next to it. */
export function farmGreenhouseRepairSignArt():HTMLCanvasElement{
  const objects=farmAtlas('craftables');if(!objects)throw Error('Greenhouse site sign atlas is not loaded');
  // The established wood-fence section supplies weathered timber, caps and fastenings at native resolution.
  const cv=canvas(32,48),c=cv.getContext('2d')!,fence=farmAtlas('fence');if(!fence)throw Error('Fence atlas is not loaded');c.imageSmoothingEnabled=false;
  c.drawImage(fence,0,32,16,32,8,14,16,32);
  const wood=farmAtlas('outdoors');if(!wood)throw Error('Wood atlas is not loaded');
  c.drawImage(wood,194,228,28,15,2,8,28,15);return cv;
}

/** Actual contributed material appears beside the workbench without implying inventory has changed locally. */
export function farmGreenhouseRepairStockArt(kind:'wood'|'stone'):HTMLCanvasElement{
  const cv=canvas(32,24),c=cv.getContext('2d')!,sheet=farmAtlas('objects');if(!sheet)throw Error('Materials atlas is not loaded');c.imageSmoothingEnabled=false;
  const id=kind==='wood'?388:390,sx=id%24*16,sy=Math.floor(id/24)*16;
  c.drawImage(sheet,sx,sy,16,16,2,8,16,16);c.drawImage(sheet,sx,sy,16,16,14,6,16,16);c.drawImage(sheet,sx,sy,16,16,8,0,16,16);return cv;
}
