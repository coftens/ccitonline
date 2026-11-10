import {farmFurnaceArt} from './farmFurnaceArt';
import {farmByproductItemArt} from './farmByproductArt';
import {farmBlessingArt} from './farmBlessingArt';
import { farmAtlas } from './farmAssets';
import { farmCropBase, farmCropQuality,farmSaplingIdentity,farmSaplingItem } from '@cziu/shared';
import { farmAttachmentArt } from './farmAttachmentArt';
import { farmDriedFruitArt,farmMachineArt } from './farmMachineArt';
import { farmPaddyItemArt } from './farmPaddyArt';
import { farmGardenItemArt } from './farmGardenArt';
import { farmVineProductsArt } from './farmVineProductsArt';
import { farmFertilizerItemArt } from './farmFertilizerArt';
import { farmWoodlandItemArt } from './farmWoodlandArt';
import { farmScarecrowItemArt } from './farmScarecrowArt';
import {farmCatalogueProductsArt} from './farmCatalogueProductsArt';
import {FARM_WILD_OBJECT_SPRITES,farmWildSeedPacketArt} from './farmWildSeedArt';
import {farmForageProductsArt} from './farmForageProductsArt';
import {farmRemainingCropItemArt} from './farmRemainingCropArt';
import {farmRemainingProductsArt} from './farmRemainingProductsArt';
import {farmTropicalSaplingArt} from './farmTropicalTreeArt';
import {farmResourceItemArt,FARM_RESOURCE_OBJECT_SPRITES} from './farmResourceArt';
import {farmDecorationItemArt} from './farmDecorationArt';
import {farmHatItemArt} from './farmHatArt';
import {farmTeaProcessingArt} from './farmTeaProcessingArt';
import {farmSpecialWoodItemArt} from './farmSpecialWoodlandArt';
import {FARM_MUSHROOM_OBJECTS,farmMushroomArtBase,farmMushroomLogItemArt} from './farmMushroomLogArt';
import {FARM_TRUFFLE_OBJECTS,farmTruffleItemArt} from './farmTruffleArt';
import {farmMagmaItemArt} from './farmMagmaBedArt';
import {farmHarvesterItemArt} from './farmHarvesterArt';
import type { FarmFacilityKind } from '@cziu/shared';

/** Verified against the supplied 24-column springobjects sheet; indices are source sprite IDs. */
export const FARM_OBJECT_SPRITES:Record<string,number>={
  ...FARM_RESOURCE_OBJECT_SPRITES,
  ...FARM_WILD_OBJECT_SPRITES,
  ...FARM_MUSHROOM_OBJECTS,
  ...FARM_TRUFFLE_OBJECTS,
  crop_cabbage:278,crop_tomato:256,crop_wheat:262,crop_potato:192,crop_radish:264,
  crop_corn:270,crop_strawberry:400,crop_pumpkin:276,crop_kale:250,crop_greenbean:188,
  crop_cauliflower:190,crop_melon:254,
  crop_hops:304,crop_grape:398,crop_sunflower:421,
  crop_bluejazz:597,crop_poppy:376,crop_fairyrose:595,crop_beet:284,
  crop_parsnip:24,crop_tulip:591,crop_garlic:248,crop_rhubarb:252,crop_blueberry:258,
  crop_hotpepper:260,crop_redcabbage:266,crop_starfruit:268,crop_summerspangle:593,crop_amaranth:300,
  crop_artichoke:274,crop_cranberries:282,crop_eggplant:272,crop_yam:280,crop_coffee:433,
  crop_ancientfruit:454,crop_sweetgemberry:417,
  seed_cabbage:491,seed_tomato:480,seed_wheat:483,seed_potato:475,seed_radish:484,
  seed_corn:487,seed_strawberry:745,seed_pumpkin:490,seed_kale:477,seed_greenbean:473,
  seed_cauliflower:474,seed_melon:479,
  seed_hops:302,seed_grape:301,seed_sunflower:431,
  seed_bluejazz:429,seed_poppy:453,seed_fairyrose:425,seed_beet:494,
  seed_parsnip:472,seed_tulip:427,seed_garlic:476,seed_rhubarb:478,seed_blueberry:481,
  seed_hotpepper:482,seed_redcabbage:485,seed_starfruit:486,seed_summerspangle:455,seed_amaranth:299,
  seed_artichoke:489,seed_cranberries:493,seed_eggplant:488,seed_yam:492,seed_ancientfruit:499,seed_sweetgemberry:347,
  farm_sprinkler:599,farm_sprinkler_plus:621,farm_sprinkler_iridium:645,
  farm_wood:388,farm_sap:92,farm_stone:390,farm_fiber:771,farm_coal:382,
  farm_copper_ore:378,farm_iron_ore:380,farm_gold_ore:384,farm_iridium_ore:386,
  farm_copper_bar:334,farm_iron_bar:335,farm_gold_bar:336,farm_iridium_bar:337,
  farm_flour:246,farm_bread:216,farm_salad:456,
  farm_corn_cup:229,farm_berry_bowl:610,farm_pumpkin_soup:236,
  farm_oil:247,farm_stir_fry:606,
  farm_rice:423,farm_sugar:245,farm_rice_bowl:649,
  farm_honey:340,farm_honey_bluejazz:340,farm_honey_poppy:340,farm_honey_fairyrose:340,farm_honey_sunflower:340,
  farm_honey_tulip:340,farm_honey_summerspangle:340,farm_coffee:395,
  fruit_apple:613,fruit_apricot:634,fruit_orange:635,fruit_peach:636,fruit_pomegranate:637,fruit_cherry:638,
  farm_sapling_cherry:628,farm_sapling_apricot:629,farm_sapling_orange:630,farm_sapling_peach:631,farm_sapling_pomegranate:632,farm_sapling_apple:633,
};
export const FARM_CRAFTABLE_SPRITES:Record<string,number>={farm_chest:130,farm_seed_maker:25,farm_preserves_jar:15,farm_juicer:12,farm_bee_house:10,farm_oil_maker:19};
export function farmItemCanvas(id:string):HTMLCanvasElement|null{
  if(id==='farm_heavy_furnace')return farmFurnaceArt();
  const byproduct=farmByproductItemArt(id);if(byproduct)return byproduct;
  if(id==='farm_blessing_statue')return farmBlessingArt();
  const harvester=farmHarvesterItemArt(id);if(harvester)return harvester;
  const magma=farmMagmaItemArt(id);if(magma)return magma;
  const sapling=farmSaplingIdentity(id);if(sapling&&sapling.quality!=='normal'){
    const source=farmItemCanvas(farmSaplingItem(sapling.kind));if(!source)return null;const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source,0,0);c.fillStyle=sapling.quality==='silver'?'#dae8e9':sapling.quality==='gold'?'#ffe271':'#d491ff';for(const[x,y,w,h]of [[12,9,1,6],[10,11,5,2],[11,13,3,1]] as const)c.fillRect(x,y,w,h);c.fillStyle='#6d4a46';c.fillRect(10,14,1,1);c.fillRect(14,14,1,1);return canvas;
  }
  const truffle=farmTruffleItemArt(id);if(truffle)return truffle;
  const mushroom=farmMushroomLogItemArt(id);if(mushroom)return mushroom;
  const specialWood=farmMushroomArtBase(id)?null:farmSpecialWoodItemArt(id);if(specialWood)return specialWood;
  const decoration=farmDecorationItemArt(id)??farmHatItemArt(id);if(decoration)return decoration;
  const resource=farmResourceItemArt(id);if(resource)return resource;
  const remainingProduct=farmRemainingProductsArt(id);if(remainingProduct)return remainingProduct;
  if(id==='farm_sapling_banana'||id==='farm_sapling_mango')return farmTropicalSaplingArt(id==='farm_sapling_banana'?'banana':'mango');
  const wildPacket=farmWildSeedPacketArt(id);if(wildPacket)return wildPacket;
  if(/^farm_(pickle|jam|juice|dried)_wild_/.test(id))return farmForageProductsArt(id);
  const catalogue=farmCatalogueProductsArt(id);if(catalogue)return catalogue;
  const scarecrow=farmScarecrowItemArt(id);if(scarecrow)return scarecrow;
  const woodland=farmWoodlandItemArt(id);if(woodland)return woodland;
  const fertilizer=farmFertilizerItemArt(id);if(fertilizer)return fertilizer;
  const vine=farmVineProductsArt(id);if(vine)return vine;
  const teaProduct=farmTeaProcessingArt(id);if(teaProduct)return teaProduct;
  const garden=farmGardenItemArt(id);if(garden)return garden;
  if(id==='farm_pressure_nozzle'||id==='farm_enricher')return farmAttachmentArt(id==='farm_pressure_nozzle'?'pressure_nozzle':'enricher');
  if(['farm_dehydrator','farm_hopper','farm_big_chest','farm_oil_maker'].includes(id)){
    const source=farmMachineArt(id.slice(5) as FarmFacilityKind);if(!source)return null;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
    const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(source,(32-source.width)/2,0);return canvas;
  }
  if(id.startsWith('farm_dried_')){
    const fruit=id.slice('farm_dried_'.length),index=FARM_OBJECT_SPRITES[`crop_${fruit}`]??FARM_OBJECT_SPRITES[`fruit_${fruit}`];
    return index===undefined?null:farmDriedFruitArt(index);
  }
  if(id==='farm_honey_bread'){
    const atlas=farmAtlas('objects');if(!atlas)return null;
    const cv=document.createElement('canvas');cv.width=cv.height=16;const ctx=cv.getContext('2d')!;ctx.imageSmoothingEnabled=false;
    ctx.drawImage(atlas,216%24*16,Math.floor(216/24)*16,16,16,0,0,16,16);
    ctx.drawImage(atlas,340%24*16,Math.floor(340/24)*16,16,16,7,6,9,9);return cv;
  }
  const mushroomBase=farmMushroomArtBase(id),base=mushroomBase??farmCropBase(id),quality=mushroomBase?(id===mushroomBase?'normal':id.slice(mushroomBase.length+1)):farmCropQuality(id);
  const paddy=farmRemainingCropItemArt(base??id)??farmPaddyItemArt(base??id);
  if(paddy){
    if(quality!=='normal'){
      const c=paddy.getContext('2d')!;c.fillStyle=quality==='silver'?'#dae8e9':quality==='gold'?'#ffe271':'#d491ff';
      for(const[x,y,w,h]of [[12,9,1,6],[10,11,5,2],[11,13,3,1]] as const)c.fillRect(x,y,w,h);c.fillStyle='#6d4a46';c.fillRect(10,14,1,1);c.fillRect(14,14,1,1);
    }
    return paddy;
  }
  const craftable=FARM_CRAFTABLE_SPRITES[id];
  if(craftable!==undefined){
    const atlas=farmAtlas('craftables');if(!atlas)return null;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
    const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(atlas,craftable%8*16,Math.floor(craftable/8)*32,16,32,8,0,16,32);return canvas;
  }
  const index=FARM_OBJECT_SPRITES[base??id]??(id.startsWith('farm_pickle_')||id.startsWith('farm_jam_')?344:id.startsWith('farm_juice_')?350:undefined);if(index===undefined)return null;
  const atlas=farmAtlas('objects');if(!atlas)return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
  const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;
  ctx.drawImage(atlas,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);
  if(id.startsWith('farm_honey_')){
    const flower=FARM_OBJECT_SPRITES[`crop_${id.slice('farm_honey_'.length)}`];
    if(flower!==undefined)ctx.drawImage(atlas,flower%24*16,Math.floor(flower/24)*16,16,16,8,6,8,8);
  }
  if(quality!=='normal'){
    ctx.fillStyle=quality==='silver'?'#dae8e9':quality==='gold'?'#ffe271':'#d491ff';
    for(const [x,y,w,h]of [[12,9,1,6],[10,11,5,2],[11,13,3,1]] as const)ctx.fillRect(x,y,w,h);
    ctx.fillStyle='#6d4a46';ctx.fillRect(10,14,1,1);ctx.fillRect(14,14,1,1);
  }
  return canvas;
}
