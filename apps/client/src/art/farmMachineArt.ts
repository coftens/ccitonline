import {farmFurnaceArt} from './farmFurnaceArt';
import {farmByproductMachineArt} from './farmByproductArt';
import {farmBlessingArt} from './farmBlessingArt';
import { farmAtlas, farmAtlasCrop } from './farmAssets';
import type { FarmFacilityKind } from '@cziu/shared';
import {farmMushroomLogArt} from './farmMushroomLogArt';
import {farmTruffleShelterArt} from './farmTruffleArt';
import {farmHarvesterHutArt} from './farmHarvesterArt';
import {farmMagmaBedArt} from './farmMagmaBedArt';

/** The supplied sheet predates these machines. Reuse its timber, trays and metalwork. */
export function farmMachineArt(kind:FarmFacilityKind|'mushroom_log'):HTMLCanvasElement|null{
  if(kind==='soy_processor'||kind==='compost_bin')return farmByproductMachineArt(kind);
  if(kind==='blessing_statue')return farmBlessingArt();
  if(kind==='heavy_furnace')return farmFurnaceArt();
  if(kind==='harvester_hut')return farmHarvesterHutArt();
  if(kind==='magma_bed')return farmMagmaBedArt();
  if(kind==='mushroom_log')return farmMushroomLogArt();
  if(kind==='truffle_shelter')return farmTruffleShelterArt();
  if(kind==='oil_maker')return farmAtlasCrop('craftables',3*16,2*32,16,32);
  if(kind!=='dehydrator'&&kind!=='hopper'&&kind!=='big_chest')return null;
  const atlas=farmAtlas('craftables');if(!atlas)return null;
  const canvas=document.createElement('canvas');canvas.width=kind==='big_chest'?20:16;canvas.height=32;
  const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
  const part=(index:number,x:number,y:number,w:number,h:number,dx:number,dy:number,dw=w,dh=h)=>c.drawImage(atlas,index%8*16+x,Math.floor(index/8)*32+y,w,h,dx,dy,dw,dh);
  if(kind==='big_chest'){
    // Slice the original chest: preserve its corners, latch and one-pixel rivets.
    part(130,0,0,2,32,0,0);part(130,0,0,16,32,2,0);part(130,14,0,2,32,18,0);
    part(168,1,22,2,7,2,22);part(168,13,22,2,7,16,22);
  }else if(kind==='dehydrator'){
    part(64,0,0,16,32,0,0);
    // Three original drawer trays nested inside the existing cabinet frame.
    for(const y of [10,16,22])part(119,2,13,12,6,2,y);
    part(20,3,26,10,4,3,27);
    part(20,5,12,6,4,5,4);
  }else{
    // Metal chest base, original silver trophy funnel, south-facing outlet.
    part(168,1,17,14,14,1,18);
    part(144,1,0,14,15,1,4);
    part(19,6,16,5,7,6,16);
    part(168,6,27,5,4,6,28);
  }
  return canvas;
}

export function farmDriedFruitArt(fruitIndex:number):HTMLCanvasElement|null{
  const atlas=farmAtlas('objects');if(!atlas)return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
  const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
  // Original paper bag with the actual fruit on its label, consistent with seed packets.
  c.drawImage(atlas,246%24*16,Math.floor(246/24)*16,16,16,0,0,16,16);
  c.drawImage(atlas,fruitIndex%24*16,Math.floor(fruitIndex/24)*16,16,16,5,6,8,8);
  return canvas;
}
