/**
 * S05 豆与花材 (C4): soybeans and the soy machine (soy milk with okara on the side), straw from wheat and sunflower
 * stems from sunflowers (owner harvests only), the compost bin that turns either into growth compost, tofu at the
 * cooking table and flower arrangements from the stems. Rules: docs/校园黄豆秸秆与花材规则-20261110.md.
 */
import type {FarmMachineRecipe} from './farmMachineRecipes';
import type {FarmRecipe} from './farming';
import type {ItemDef} from './play';

const qualities=(item:string)=>[item,`${item}_silver`,`${item}_gold`,`${item}_iridium`];
export const FARM_SOY_IDS={
  bean:'crop_soybean',straw:'farm_straw',stems:'farm_sunflower_stems',soymilk:'farm_soymilk',okara:'farm_okara',tofu:'farm_tofu',
  arrangement:'farm_flower_arrangement',
} as const;
/** What an owner's harvest of these crops brings besides the crop, one per plant. */
export const FARM_HARVEST_BYPRODUCTS:Readonly<Record<string,{item:string;count:number}>>={wheat:{item:FARM_SOY_IDS.straw,count:1},sunflower:{item:FARM_SOY_IDS.stems,count:1}};

export const FARM_SOY_ITEMS:ItemDef[]=[
  {id:FARM_SOY_IDS.straw,name:'秸秆',cat:'mat',desc:'主人收小麦时每株另得1份。堆肥箱里同种4份沤成2份生长堆肥。',how:'主人收获小麦'},
  {id:FARM_SOY_IDS.stems,name:'向日葵花材',cat:'mat',desc:'主人收向日葵时每株另得1束。2束合成1份插花。',how:'主人收获向日葵'},
  {id:FARM_SOY_IDS.soymilk,name:'自磨豆浆',cat:'food',food:12,desc:'自种黄豆磨的豆浆，恢复12饱腹；2杯在料理桌点成1块豆腐，也可以分享。',how:'豆浆机：黄豆2份'},
  {id:FARM_SOY_IDS.okara,name:'豆渣',cat:'mat',desc:'磨豆浆剩下的渣。堆肥箱里同种4份沤成2份生长堆肥；不进入任何收购。',how:'豆浆机的副产物'},
  {id:FARM_SOY_IDS.tofu,name:'嫩豆腐',cat:'food',food:24,desc:'豆浆点成的豆腐，恢复24饱腹，可以分享。',how:'料理桌：豆浆2杯'},
  {id:FARM_SOY_IDS.arrangement,name:'插花',cat:'keep',desc:'向日葵花材扎成的一瓶花。可以插在野餐垫的花瓶里，或送给社团招新台。',how:'合成：向日葵花材2束'},
];

export const FARM_SOY_MACHINE_RECIPES:readonly FarmMachineRecipe[]=[
  {id:'soymilk',machine:'soymilk_maker',cropAlias:'soybean',inputs:qualities(FARM_SOY_IDS.bean),inputCount:2,output:FARM_SOY_IDS.soymilk,outputCount:2,
    byproduct:{item:FARM_SOY_IDS.okara,count:1},minutes:10,label:'磨豆浆（另得豆渣）'},
  {id:'compost_straw',machine:'compost_bin',inputs:[FARM_SOY_IDS.straw],inputCount:4,output:'farm_fertilizer',outputCount:2,minutes:20,label:'秸秆沤肥'},
  {id:'compost_okara',machine:'compost_bin',inputs:[FARM_SOY_IDS.okara],inputCount:4,output:'farm_fertilizer',outputCount:2,minutes:20,label:'豆渣沤肥'},
];
export const FARM_SOY_COOKING:FarmRecipe[]=[{id:'tofu',name:'嫩豆腐',input:{[FARM_SOY_IDS.soymilk]:2},output:FARM_SOY_IDS.tofu,count:1}];
export const FARM_SOY_CRAFTING:(FarmRecipe&{level:number})[]=[{id:'flower_arrangement',name:'插花',input:{[FARM_SOY_IDS.stems]:2},output:FARM_SOY_IDS.arrangement,count:1,level:1}];
