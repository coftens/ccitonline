import {FARM_TRUFFLE_MACHINE_RECIPES} from './farmTruffleCatalog';
import {farmPlantQualityItems} from './farmPlantRules';
import {FARM_SPECIAL_WOOD_MACHINE_RECIPES} from './farmSpecialWoodlandCatalog';
import {FARM_MUSHROOM_MACHINE_RECIPES} from './farmMushroomCatalog';
import {FARM_TEA_PROCESSING_RECIPES} from './farmTeaProcessing';
import {FARM_WILD_PLANTS} from './farmForage';
import {FARM_CROPS,FARM_PROCESSING_CROPS,type FarmSeason} from './farmCrops';
import type {FarmFacilityKind} from './farmProgression';
import type {ItemDef} from './play';

/** Exact alternative input IDs, never a mixture. Each recipe owns its quantity, result and campus time. */
export interface FarmMachineRecipe {
 id:string;machine:FarmFacilityKind;cropAlias?:string;inputs:readonly string[];inputCount:number;
 output:string;outputCount:number;minutes:number;label:string;product?:ItemDef;
}
const qualities=(item:string)=>[item,`${item}_silver`,`${item}_gold`,`${item}_iridium`];
const food=(id:string,name:string,hunger:number,desc:string,how:string):ItemDef=>({id,name,cat:'food',food:hunger,desc,how});
function recipes():FarmMachineRecipe[]{
 const all:FarmMachineRecipe[]=[];
 for(const crop of [...FARM_PROCESSING_CROPS,...FARM_WILD_PLANTS.filter(c=>c.item!=='crop_grape'&&c.processingProfile!=='none')]){
  const inputs=farmPlantQualityItems(crop),add=(id:string,machine:FarmFacilityKind,inputCount:number,output:string,outputCount:number,minutes:number,label:string,product?:ItemDef)=>all.push({id,machine,cropAlias:crop.id,inputs,inputCount,output,outputCount,minutes,label,...(product?{product}:{})});
  if(crop.seed&&(crop.seedMakerYield??3)>0)add(`seed_${crop.id}`,'seed_maker',1,crop.seed,crop.seedMakerYield??3,1,'分装种子');
  const profile=crop.processingProfile;
  if(profile==='coffee')add('coffee_brew','juicer',5,'farm_coffee',1,5,'同品质咖啡冲煮',{...food('farm_coffee','自种咖啡',4,'5份同品质豆冲煮，恢复4饱腹；15分钟学识经验×1.5，再喝刷新时长，不加移动速度。','饮品加工机 · 自种咖啡'),buff:'int'});
  if(profile==='fruit'||profile==='vegetable'||profile==='hops'||profile==='mushroom'){
   const jam=profile==='fruit',id=`farm_${jam?'jam':'pickle'}_${crop.id}`,name=jam?crop.id==='hotpepper'?'辣椒酱':crop.name+'果酱':'腌'+crop.name;
   add(`preserve_${crop.id}`,'preserves_jar',1,id,2,5,jam?'熬制果酱':'腌制',food(id,name,22,'自种原料加工，可食用恢复22饱腹或完成加工供货。','腌制罐加工'));
   if(profile==='mushroom'){}
   else if(profile==='hops')add('hops_infusion','juicer',1,'farm_hops_infusion',2,10,'浸制无酒精饮品',food('farm_hops_infusion','啤酒花浸饮',20,'植物原料浸制的无酒精饮品，可食用恢复20饱腹，也可丰收分享。','饮品加工机 · 啤酒花浸制'));
   else{const id=`farm_juice_${crop.id}`;add(`juice_${crop.id}`,'juicer',1,id,2,10,'制作无酒精饮品',food(id,crop.item.startsWith('fruit_')?crop.name+'果饮':crop.name+'饮',26,'校园无酒精饮品，可食用恢复26饱腹或完成加工供货。','榨汁机加工'));}
  }
  if(profile==='fruit'||profile==='mushroom'){
   const raisins=crop.id==='grape',id=raisins?'farm_raisins':`farm_dried_${crop.id}`,name=raisins?'葡萄干':crop.id==='hotpepper'?'干辣椒':crop.name+'干';
   add(`dehydrate_${crop.id}`,'dehydrator',5,id,1,15,profile==='mushroom'?'同品质蘑菇干燥':'同品质水果干燥',food(id,name,35,(profile==='mushroom'?'5份同种同品质蘑菇':'5份同种同品质水果')+'制成1份，可食用恢复35饱腹，也可丰收分享。'+(raisins?'可制作葡萄干面包。':''),'干燥机制作'));
  }
  if(crop.id==='corn')add('oil_corn','oil_maker',1,'farm_oil',1,10,'玉米榨油');
  if(profile==='sunflower')add('oil_sunflower','oil_maker',1,'farm_oil',1,5,'向日葵花榨油');
 }
 for(const[key,group]of [['horseradish','spring'],['spiceberry','summer'],['commonmushroom','autumn'],['winterroot','winter']])all.push({id:'wild_seed_'+group,machine:'seed_maker',inputs:qualities('forage_'+key),inputCount:1,output:'seed_wild_'+group,outputCount:3,minutes:1,label:'分装野生种'});
 all.push({id:'oil_sunflower_seed',machine:'oil_maker',inputs:['seed_sunflower'],inputCount:1,output:'farm_oil',outputCount:1,minutes:15,label:'向日葵种子榨油'});
 return all;
}
export const FARM_MACHINE_RECIPES:readonly FarmMachineRecipe[]=[...recipes(),...FARM_SPECIAL_WOOD_MACHINE_RECIPES,...FARM_TEA_PROCESSING_RECIPES,...FARM_MUSHROOM_MACHINE_RECIPES,...FARM_TRUFFLE_MACHINE_RECIPES];
export const farmMachineRecipesFor=(kind:FarmFacilityKind)=>FARM_MACHINE_RECIPES.filter(r=>r.machine===kind);
export const farmMachineRecipeForItem=(kind:FarmFacilityKind,item:string)=>farmMachineRecipesFor(kind).find(r=>r.inputs.includes(item))??null;
export const farmMachineRecipeForCrop=(kind:FarmFacilityKind,crop:string)=>farmMachineRecipesFor(kind).find(r=>r.cropAlias===crop)??null;
export const farmMachineInputItems=(kind:FarmFacilityKind)=>farmMachineRecipesFor(kind).flatMap(r=>r.inputs);
export const farmMachineProductItems=():ItemDef[]=>[...new Map(FARM_MACHINE_RECIPES.filter(r=>r.product).map(r=>[r.output,r.product!])).values()];
export function farmProcessedSupplyCrops(season:FarmSeason,kind:FarmFacilityKind){return FARM_CROPS.filter(c=>c.processedSupply!==false&&c.seasons.includes(season)&&!!farmMachineRecipeForCrop(kind,c.id));}
