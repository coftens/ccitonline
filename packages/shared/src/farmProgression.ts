import type {FarmByproductState} from './farmByproducts';
import {FARM_BLESSING_RULES,type FarmBlessingJob} from './farmBlessings';
import {FARM_MAGMA_BED_RULES,type FarmMagmaBedState,type FarmMagmaBedAppearance} from './farmMagmaBed';
import {FARM_TRUFFLE_ITEMS} from './farmTruffleCatalog';
import {FARM_RESOURCE_QUALITY_BASES} from './farmMushroomCatalog';
import type {FarmMushroomLogState,FarmMushroomLogAppearance} from './farmMushrooms';
import {farmPlantQualityItems,farmPlantQualities} from './farmPlantRules';
import type {FarmResourceKind,FarmResourceState,FarmResourceAppearance} from './farmResources';
/** Campus farming progression; independent of farming.ts to avoid item-definition cycles. */
import {FARM_FORAGE_BASES} from './farmForage';
import type { ItemDef } from './play';
import {FARM_FERTILIZERS,farmFertilizerGrowthMultiplier,type FarmFertilizerKind} from './farmFertilizers';
export {FARM_FERTILIZERS,type FarmFertilizerKind} from './farmFertilizers';
import { FARM_CROP_BY_ID, type CropDef } from './farmCrops';
import {farmMachineRecipeForCrop,farmMachineRecipeForItem,farmMachineProductItems} from './farmMachineRecipes';
import { FARM_FRUIT_TREES,farmSaplingItem,farmSaplingMultiplier,type FarmFruitKind } from './farmOrchard';
import { farmHoneyVariants, type FarmBeeState } from './farmBees';

export type FarmQuality='normal'|'silver'|'gold'|'iridium';
export const FARM_QUALITIES:FarmQuality[]=['normal','silver','gold','iridium'];
export const FARM_QUALITY_NAMES:Record<FarmQuality,string>={normal:'普通',silver:'银星',gold:'金星',iridium:'铱星'};
export const FARM_QUALITY_BONUS:Record<FarmQuality,number>={normal:0,silver:1,gold:2,iridium:3};
export function farmCropBase(item:string):string|null{
  const forage=[...FARM_FORAGE_BASES,...FARM_RESOURCE_QUALITY_BASES,FARM_TRUFFLE_ITEMS[0]].find(base=>item===base||item===base+'_silver'||item===base+'_gold'||item===base+'_iridium');if(forage)return forage;
  const fruit=/^fruit_([a-z]+)(?:_(silver|gold|iridium))?$/.exec(item);
  if(fruit&&Object.hasOwn(FARM_FRUIT_TREES,fruit[1]))return FARM_FRUIT_TREES[fruit[1] as FarmFruitKind].fruit;
  const match=/^crop_([a-z]+)(?:_(silver|gold|iridium))?$/.exec(item);
  const crop=match&&Object.hasOwn(FARM_CROP_BY_ID,match[1])?FARM_CROP_BY_ID[match[1]]:null;
  return crop&&farmPlantQualityItems(crop).includes(item)?crop.item:null;
}
export function farmCropQuality(item:string):FarmQuality{
  const base=farmCropBase(item);if(!base)return 'normal';return item===base?'normal':item.slice(base.length+1) as FarmQuality;
}
export const farmQualityItem=(base:string,quality:FarmQuality)=>quality==='normal'?base:`${base}_${quality}`;
export const farmCropVariants=(item:string):string[]=>{const match=/^crop_([a-z]+)$/.exec(item),crop=match&&Object.hasOwn(FARM_CROP_BY_ID,match[1])?FARM_CROP_BY_ID[match[1]]:null;return crop&&crop.item===item?farmPlantQualityItems(crop):farmCropBase(item)===item?FARM_QUALITIES.map(q=>farmQualityItem(item,q)):[item];};
export const farmIngredientVariants=(item:string)=>item==='farm_honey'?farmHoneyVariants(item):farmCropVariants(item);
export const farmIngredientCount=(bag:Record<string,number>,item:string)=>farmIngredientVariants(item).reduce((n,id)=>n+Math.max(0,bag[id]??0),0);
/** Exact low-to-high plan shared by the client preview and authoritative server transaction. */
export function farmInputPlan(bag:Record<string,number>,input:Record<string,number>):{items:Record<string,number>;qualityBonus:number}|null{
  const available={...bag},items:Record<string,number>={};let qualityBonus=0;
  for(const [base,count]of Object.entries(input)){
    if(!Number.isSafeInteger(count)||count<=0)return null;
    let need=count;
    for(const id of farmIngredientVariants(base)){
      const take=Math.min(need,Math.max(0,available[id]??0));if(take){items[id]=(items[id]??0)+take;available[id]=(available[id]??0)-take;qualityBonus+=take*FARM_QUALITY_BONUS[farmCropQuality(id)];need-=take;}
    }
    if(need)return null;
  }
  return {items,qualityBonus};
}

export type FarmProfession='cultivator'|'producer';
export const FARM_PROFESSIONS={
  cultivator:{name:'栽培专精',desc:'5级起新种与再生时间缩短10%；10级缩短20%。'},
  producer:{name:'加工专精',desc:'5级起加工时间缩短20%；10级额外获得基础采购奖励的20%。'},
} as const;
export const farmGrowthMultiplier=(profession:FarmProfession|null|undefined,level:number,fertilizer:FarmFertilizerKind|null|undefined)=>
  farmFertilizerGrowthMultiplier(fertilizer)*(profession==='cultivator'?(level>=10?.8:level>=5?.9:1):1);
export const farmProcessingMultiplier=(profession:FarmProfession|null|undefined,level:number)=>profession==='producer'&&level>=5?.8:1;
export const farmProfessionBonus=(profession:FarmProfession|null|undefined,level:number,coins:number)=>profession==='producer'&&level>=10?Math.floor(coins*.2):0;
/** Harvest-only roll. One high-quality unit at most, never an extra yield. */
export function farmRollQuality(level:number,fertilizer:FarmFertilizerKind|null|undefined,roll:number):FarmQuality{
  const lv=Math.max(0,Math.min(10,Number.isFinite(level)?level:0)),bonus=fertilizer==='quality'?1:fertilizer==='deluxe'?2:fertilizer==='basic_quality'?.5:0;
  roll=Math.max(0,Math.min(1-Number.EPSILON,Number.isFinite(roll)?roll:1-Number.EPSILON));
  const iridium=bonus===2?.08+lv*.012:0,gold=lv*.015+bonus*.10,silver=lv*.025+bonus*.12;
  if(roll<iridium)return 'iridium';if(roll<iridium+gold)return 'gold';if(bonus===2||roll<Math.min(.95,iridium+gold+silver))return 'silver';return 'normal';
}

export const farmPlantHarvestQuality=(crop:Pick<CropDef,'fixedNormalQuality'|'wild'>,level:number,fertilizer:FarmFertilizerKind|null|undefined,roll:number):FarmQuality=>crop.fixedNormalQuality?'normal':farmRollQuality(level,crop.wild?null:fertilizer,roll);

export type FarmFacilityKind='heavy_furnace'|'soy_processor'|'compost_bin'|'chest'|'big_chest'|'hopper'|'seed_maker'|'preserves_jar'|'juicer'|'dehydrator'|'oil_maker'|'bee_house'|'mushroom_log'|'truffle_shelter'|'magma_bed'|'blessing_statue'|'harvester_hut'|FarmResourceKind;
export const FARM_CHEST_SLOTS=36,FARM_BIG_CHEST_SLOTS=70,FARM_HOPPER_SLOTS=36,FARM_STACK_MAX=999;
export const farmIsChest=(kind:FarmFacilityKind)=>kind==='chest'||kind==='big_chest';
export const farmStorageCapacity=(kind:FarmFacilityKind)=>kind==='big_chest'?FARM_BIG_CHEST_SLOTS:kind==='chest'?FARM_CHEST_SLOTS:kind==='hopper'?FARM_HOPPER_SLOTS:0;
export const farmIsMachine=(kind:FarmFacilityKind)=>['seed_maker','preserves_jar','juicer','dehydrator','oil_maker'].includes(kind);
export const FARM_FACILITIES={
  heavy_furnace:{name:'重型熔炉',item:'farm_heavy_furnace',level:10,coins:0,materials:{farm_stone:50,farm_iron_bar:3,farm_copper_bar:5},minutes:5},
  soy_processor:{name:'豆制机',item:'farm_soy_processor',level:2,coins:20,materials:{farm_wood:15,farm_copper_bar:2},minutes:10},
  compost_bin:{name:'堆肥箱',item:'farm_compost_bin',level:1,coins:8,materials:{farm_wood:12,farm_stone:4},minutes:20},
  blessing_statue:{name:'祝福雕像',item:'farm_blessing_statue',level:10,coins:0,materials:FARM_BLESSING_RULES.materials,minutes:0},
  harvester_hut:{name:'收获助手小站',item:'farm_harvester_hut',level:10,coins:180,materials:{farm_hardwood:20,farm_iron_bar:4,farm_refined_quartz:4,farm_battery_pack:1},minutes:0},
  magma_bed:{name:'温育菌床',item:'farm_magma_bed',level:8,coins:0,materials:FARM_MAGMA_BED_RULES.materials,minutes:120},
  truffle_shelter:{name:'采菌小棚',item:'farm_truffle_shelter',level:6,coins:60,materials:{farm_wood:20,farm_hardwood:10,farm_iron_bar:2},minutes:0},
  mushroom_log:{name:'蘑菇木',item:'farm_mushroom_log',level:4,coins:0,materials:{farm_hardwood:10,farm_moss:10},minutes:240},
  chest:{name:'储物箱',item:'farm_chest',level:0,coins:8,materials:{farm_wood:12},minutes:0},
  big_chest:{name:'大储物箱',item:'farm_big_chest',level:3,coins:35,materials:{farm_wood:30,farm_copper_bar:1},minutes:0},
  hopper:{name:'料斗',item:'farm_hopper',level:5,coins:85,materials:{farm_wood:25,farm_iron_bar:2,farm_gold_bar:1},minutes:0},
  seed_maker:{name:'种子机',item:'farm_seed_maker',level:2,coins:30,materials:{farm_wood:15,farm_copper_bar:2},minutes:1},
  preserves_jar:{name:'腌制罐',item:'farm_preserves_jar',level:3,coins:45,materials:{farm_wood:20,farm_stone:12,farm_coal:4},minutes:5},
  juicer:{name:'榨汁机',item:'farm_juicer',level:4,coins:65,materials:{farm_wood:20,farm_iron_bar:2},minutes:10},
  bee_house:{name:'蜂箱',item:'farm_bee_house',level:3,coins:50,materials:{farm_wood:20,farm_iron_bar:1,farm_coal:4},minutes:30},
  dehydrator:{name:'干燥机',item:'farm_dehydrator',level:4,coins:70,materials:{farm_wood:20,farm_stone:10,farm_copper_bar:2},minutes:15},
  oil_maker:{name:'榨油机',item:'farm_oil_maker',level:4,coins:65,materials:{farm_wood:20,farm_iron_bar:2},minutes:10},
  solar_panel:{name:'太阳能板',item:'farm_solar_panel',level:4,coins:50,materials:{farm_refined_quartz:6,farm_iron_bar:2,farm_gold_bar:1},minutes:180},
  lightning_rod:{name:'避雷针',item:'farm_lightning_rod',level:4,coins:20,materials:{farm_refined_quartz:1,farm_iron_bar:1,wire:2},minutes:60},
  crystalarium:{name:'石英晶种机',item:'farm_crystalarium',level:5,coins:50,materials:{farm_stone:20,farm_gold_bar:1,farm_refined_quartz:2,farm_battery_pack:1},minutes:40},
} as const;
export interface FarmStack {item:string;count:number;stackId?:string}
export interface FarmProductionJob {blessing?:FarmBlessingJob;recipeId?:string;input:string;inputCount?:number;source?:'bag'|'hopper';output:string;count:number;startedAt:number;readyAt:number}
export interface FarmFacility {furnace?:import('./farmFurnace').FarmFurnaceState;furnaceAppearance?:{status:import('./farmFurnace').FarmFurnaceState['status']};byproduct?:FarmByproductState;byproductAppearance?:{status:FarmByproductState['status']};storageRevision?:number;chestColor?:import('./inventory').ChestColor;magmaBed?:FarmMagmaBedState;magmaBedAppearance?:FarmMagmaBedAppearance;mushroomLog?:FarmMushroomLogState;mushroomLogAppearance?:FarmMushroomLogAppearance;id:string;kind:FarmFacilityKind;c:number;r:number;name?:string;slots?:(FarmStack|null)[];job?:FarmProductionJob|null;bee?:FarmBeeState;resource?:FarmResourceState;resourceAppearance?:FarmResourceAppearance}
export type FarmSpace='field'|'greenhouse';
export const FARM_GREENHOUSE_B='farm_greenhouse';
/** The field contains a closed building; its interior uses a disjoint cell namespace. */
/** level/coins retain old save/test metadata only; restoration is governed by FARM_RESTORATION_RULES. */
export const FARM_GREENHOUSE={name:'校园实验温室',c:84,r:42,cols:7,rows:6,door:{x:303,y:207},level:4,coins:100,materials:{farm_wood:40,farm_stone:30}} as const;
export const FARM_GREENHOUSE_AREA={c:100,r:0,x:328,y:110,cols:12,rows:10,cell:2,ground:{c:97,r:-3,cols:18,rows:16},arrival:{x:340,y:134},exit:{x:340,y:135},trough:{x:340,y:105}} as const;
export const farmGreenhouseCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=100&&c<=111&&r>=0&&r<=9;
export const farmGreenhouseFloorCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=97&&c<=114&&r>=-3&&r<=12;
export const farmGreenhouseDeviceCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=99&&c<=112&&r>=-1&&r<=10;
export const farmGreenhouseExteriorCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=84&&c<=90&&r>=42&&r<=47;
/** Legacy crop aliases refer only to the primary harvested ingredient, never its seed. */
export function farmProductionOutput(kind:FarmFacilityKind,crop:string):{item:string;count:number}|null{
  if(typeof kind!=='string'||typeof crop!=='string')return null;
  const recipe=farmMachineRecipeForCrop(kind,crop);return recipe?{item:recipe.output,count:recipe.outputCount}:null;
}
export const farmProductionInputCount=(kind:FarmFacilityKind)=>kind==='dehydrator'?5:1;
export interface FarmMachineInputPlan {recipeId:string;crop:string;input:string;inputCount:number;output:string;count:number;minutes:number}
/** Explicit item preserves exact identity, including seeds; crop-only calls choose one sufficient primary quality. */
export function farmMachineInputPlan(kind:FarmFacilityKind,stock:Record<string,number>,cropId?:string,item?:string):FarmMachineInputPlan|null{
  if(!farmIsMachine(kind)||cropId!==undefined&&typeof cropId!=='string'||item!==undefined&&typeof item!=='string')return null;
  const byItem=item===undefined?null:farmMachineRecipeForItem(kind,item),byCrop=cropId===undefined?null:farmMachineRecipeForCrop(kind,cropId);
  if(item!==undefined&&!byItem||cropId!==undefined&&!byCrop||byItem&&byCrop&&byItem.id!==byCrop.id)return null;
  const recipe=byItem??byCrop;if(!recipe)return null;
  const input=(item!==undefined?[item]:recipe.inputs).find(id=>Number.isSafeInteger(stock[id])&&stock[id]>=recipe.inputCount);
  return input?{recipeId:recipe.id,crop:recipe.cropAlias??'',input,inputCount:recipe.inputCount,output:recipe.output,count:recipe.outputCount,minutes:recipe.minutes}:null;
}
export function farmFacilityDescription(kind:FarmFacilityKind):string{
  if(kind==='soy_processor')return '选同品质黄豆2，10分钟得自种豆浆2和豆渣1；选豆浆2，5分钟得豆腐2。固定分钟、不接料斗，未领不续扣。';
  if(kind==='compost_bin')return '秸秆2与豆渣2一起投入，20分钟得生长堆肥1，沿用10%加速。固定分钟、不接料斗，未领不续扣。';
  if(kind==='heavy_furnace')return '1000点农耕精通解锁。25份同矿或5份普通石英加3煤，一批产5或6锭；选矿点炉投料，完成直接领取。固定校园分钟，不叠专精/匠心，不接料斗。';
  if(kind==='blessing_statue')return '2500点农耕精通解锁；每日近处触碰激活一种有限祝福，重复触碰不重洗，不累积离线次数。';
  if(kind==='harvester_hut')return '累计25000农耕经验解锁。露天3×2小站持续采收门口17×17范围；主人在线时工作，离线不补历史。每组电144株、最高288，36格收成仓，无自动收获经验。';
  if(kind==='magma_bed')return '本人已修复温室最多两台；红菇1、紫菇1、木材2、煤1培育120分钟，手收普通熔岩菇2份。校园幻想园艺，不接料斗，不自动续批。';
  if(kind==='truffle_shelter')return '仅本人露天，占2×2格，每号一座；喂一份采菌粮包，伙伴依次找三处松露。每日两次、间隔两小时，离园暂停并保留进度。';
  if(kind==='mushroom_log')return '仅本人露天；240有效分钟一批，雨段双速。成熟时7×7邻树与苔藓决定五菌与品质，待领只存一批。';
  if(kind==='solar_panel')return '仅露天；按本园晴日北京时间08–16点累计180分钟产1蓄电池组，夜间雨雪暂停，待领只存一批。';
  if(kind==='lightning_rod')return '仅露天；本园雨日12点前已摆好的空针接收一次集能，60分钟产1电池组，不伤田；待领不叠批。';
  if(kind==='crystalarium')return '另投1枚普通石英作样本，每40分钟复制1枚；未领不追加。回收返样本，待领可领取并收回。';
  if(farmIsChest(kind))return `个人${farmStorageCapacity(kind)}格储物箱，可命名整理。空箱可收回，访客不能存取。`;
  if(kind==='hopper')return '36格料仓，放在加工机正北一格，只向南侧机器补一批兼容原料。成品必须手领，未领不继续扣料。';
  if(kind==='dehydrator')return '投入5份同种同品质水果，15分钟后领取1份果干；葡萄产葡萄干。不混品质，未领取不追加。';
  if(kind==='oil_maker')return '每批1份原料得1份油：向日葵花5分钟、玉米10分钟、向日葵种子15分钟；松露6分钟得松露油。只消耗所选精确原料。';
  if(kind==='bee_house')return '室外非冬季每30分钟产1份蜜，只存一批。收蜜时五格范围内成熟未摘花决定花蜜，先收蜜再摘花。';
  return `投入1份作物，${FARM_FACILITIES[kind].minutes}分钟后领取，等待期间不自动追加。`;
}
export function farmProcessingItems():ItemDef[]{return [
  ...[{id:'farm_roasted_roots',name:'烤根菜',food:22},{id:'farm_garlic_greens',name:'蒜香时蔬',food:26},{id:'farm_fruit_compote',name:'糖煮果品',food:24},{id:'farm_fruit_bowl',name:'鲜果小碗',food:22},{id:'farm_pepper_rice',name:'香辣菜饭',food:26}].map(d=>({...d,cat:'food' as const,desc:`用自种食材制作，每份恢复${d.food}饱腹，可丰收分享。`,how:'丰收加工坊制作'})),
  ...farmMachineProductItems(),
  {id:'farm_raisin_bread',name:'葡萄干面包',cat:'food',food:22,desc:'葡萄干配自磨面粉烤成，每份恢复22饱腹，也可丰收分享。',how:'丰收加工坊制作'},
  {id:'farm_oil',name:'食用油',cat:'mat',desc:'玉米、向日葵花或向日葵种子分别榨成的料理用油，可制作田园炒蔬。',how:'榨油机 · 一次只消耗一种原料'},
  {id:'farm_stir_fry',name:'田园炒蔬',cat:'food',food:30,desc:'自种时蔬与自制食用油炒成，食用恢复30饱腹，可放入丰收分享篮。',how:'丰收加工坊制作'},
];}
export function farmOrchardItems():ItemDef[]{return Object.entries(FARM_FRUIT_TREES).flatMap(([kind,tree])=>[
  {id:tree.sapling,name:tree.treeName+'苗',cat:'mat' as const,desc:'种在未开垦空地，幼树周围八格需留空；六小时成熟，不需浇水。成熟后当季每小时结果，最多积三份。',how:tree.exchangeOnly?'农耕4级 · 育苗柜材料交换':`农耕${tree.level}级 · 种子与育苗铺`},
  ...(['silver','gold','iridium'] as const).map(q=>({id:farmSaplingItem(kind as FarmFruitKind,q),name:FARM_QUALITY_NAMES[q]+tree.treeName+'苗',cat:'mat' as const,desc:`成长与成熟后的有效果龄均按${farmSaplingMultiplier(q)}倍累积；空旷时${q==='silver'?'3小时':q==='gold'?'2小时':'72分钟'}成熟。初熟果仍为普通品质。收回不降苗品质，重种成长和果龄归零。`,how:'本人果树收存 · 商店不售高品质苗'})),
  ...FARM_QUALITIES.map(q=>({id:farmQualityItem(tree.fruit,q),name:(q==='normal'?'':FARM_QUALITY_NAMES[q])+tree.name,cat:'food' as const,food:12+FARM_QUALITY_BONUS[q]*4,desc:'果树收获，可直接食用、做果酱或无酒精果饮。品质随成熟树龄提升。',how:tree.treeName+'采摘'})),

]);}
export function farmProgressionItems(crops:Pick<CropDef,'id'|'name'|'item'|'produceType'|'fixedNormalQuality'>[]):ItemDef[]{
  return [
    ...Object.entries(FARM_FACILITIES).map(([kind,d])=>({id:d.item,name:d.name,cat:'tool' as const,desc:farmFacilityDescription(kind as FarmFacilityKind),how:'农机灌溉店装配'})),
    ...farmProcessingItems(),
    ...Object.entries(FARM_FERTILIZERS).filter(([kind])=>kind!=='speed').map(([,d])=>({id:d.item,name:d.name,cat:'mat' as const,desc:d.desc+'每格一种；露天适季活株跨季保留，温室保留。',how:`农耕${d.level}级 · 农机店合成`})),
    ...crops.flatMap(c=>[
      ...farmPlantQualities(c).filter(q=>q!=='normal').map(q=>({id: farmQualityItem(c.item,q),name:`${FARM_QUALITY_NAMES[q]}${c.name}`,cat:'mat' as const,desc:c.id==='coffee'?'可精确消耗这份品质的豆播种，或凑5份同品质冲咖啡；不能直接吃或放种子机。':c.id==='sweetgemberry'?'珍稀单果；可放种子机留种或在育苗柜换古代种子，不可食用或普通加工。':c.id==='ancientfruit'?'可制古代种、果酱、果饮或同品质果干；不出现在普通采购单。':`可用于原配方；食堂采购每份额外奖励${FARM_QUALITY_BONUS[q]}币。`,how:'个人农田优质收获'})),

    ]),
  ];
}
export type FarmProgressionMsg=
  | {t:'farm';op:'facility-buy';kind:FarmFacilityKind;rid:string}
  | {t:'farm';op:'facility-place';kind:FarmFacilityKind;c:number;r:number;rid:string}
  | {t:'farm';op:'facility-pick';quick?:boolean;expectedId?:string;c:number;r:number;rid:string}
  | {t:'farm';op:'chest-deposit'|'chest-withdraw';c:number;r:number;item:string;quantity:number;rid:string}
  | {t:'farm';op:'machine-start';c:number;r:number;crop?:string;item?:string;rid:string}
  | {t:'farm';op:'machine-collect';c:number;r:number;rid:string}
  | {t:'farm';op:'chest-upgrade'|'chest-sort';c:number;r:number;rid:string}
  | {t:'farm';op:'chest-rename';c:number;r:number;name:string;rid:string}
  | {t:'farm';op:'bee-collect';c:number;r:number;rid:string}
  | {t:'farm';op:'greenhouse-build';rid:string}
  | {t:'farm';op:'greenhouse-enter'|'greenhouse-leave';rid?:string}
  | {t:'farm';op:'profession-choose';profession:FarmProfession;rid:string};
