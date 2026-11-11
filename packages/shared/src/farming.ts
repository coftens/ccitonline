import {FARM_BYPRODUCT_ITEMS,type FarmByproductMsg} from './farmByproducts';
import type {FarmBlessingState,FarmBlessingMsg} from './farmBlessings';
import type {FarmMasteryState,FarmMasteryMsg} from './farmMastery';
import type {FarmEnchantmentState,FarmEnchantmentMsg,FarmEnchantment} from './farmEnchantments';
import type {FarmMagmaBedMsg} from './farmMagmaBed';
import {farmFacilityContains} from './farmFacilityFootprint';
import {farmTruffleItems,FARM_TRUFFLE_COOKING} from './farmTruffleCatalog';
import type {FarmTruffleState,FarmTruffleAppearance,FarmTruffleMsg} from './farmTruffleForaging';
import {farmMushroomItems,FARM_MUSHROOM_COOKING} from './farmMushroomCatalog';
import type {FarmMushroomLogMsg} from './farmMushrooms';
import type {FarmPlanterMoveIntent,FarmPlanterMoveMsg} from './farmPlanterMove';
import {farmDecorationItems} from './farmDecorationCatalog';
import {farmWoodlandItems,farmSpecialWoodlandItems,FARM_SPECIAL_WOOD_COOKING} from './farmSpecialWoodlandCatalog';
import type {FarmSpecialWoodlandState,FarmSpecialWoodlandMsg,FarmTreeMoveIntent} from './farmSpecialWoodland';
import {farmDecorationOccupied,type FarmDecoration,type FarmFlooring,type FarmHatItem,type FarmDecorationMsg} from './farmDecorations';
import type {FarmSeedTradeMsg,FarmQiTrialState} from './farmSeedTrades';
import {farmResourceItems,FARM_QUARTZ_REFINING,type FarmResourceMsg} from './farmResources';
import {FARM_PLANT_BY_ID,farmSeedGroupItems,type FarmSeedGroupId,type FarmSeedGroupMsg} from './farmSeedGroups';
import {farmForageItems} from './farmForage';
import {FARM_SCARECROWS,farmScarecrowVariant,farmScarecrowItems,type FarmScarecrowVariant,type FarmScarecrowMsg} from './farmScarecrows';
import type {FarmWoodTree,FarmWoodlandMsg} from './farmWoodland';
/** First playable farming loop. All durations and costs are game balance values, not real agriculture. */
import type { ItemDef } from './play';
import { FARM_HOE_GRADES } from './farmWorks';
import type { World } from './world';
import { FARM_CROPS, FARM_CROP_BY_ID, type FarmSeason } from './farmCrops';
import { FARM_BEE_RULES, FARM_HONEY_ITEMS, type FarmBeeFlower } from './farmBees';
import { type FarmFruitTree,type FarmOrchardMsg } from './farmOrchard';
import { farmRestorationCell,type FarmRestorationState,type FarmRestorationMsg,type FarmRestorationEffect } from './farmRestoration';
import {farmMillItems} from './farmMill';
import {FARM_TEA_ITEMS,type FarmTeaView,type FarmTeaMsg} from './farmTea';
import {FARM_POT_ITEMS,type FarmPotView,type FarmPotMsg} from './farmPots';
import type {FarmFlowerSource} from './farmBees';
import {farmScytheGrade,type FarmScytheGrade,type FarmScytheMsg} from './farmScythe';
import {farmGiantContains,type FarmGiantView,type FarmGiantEffect,type FarmGiantMsg} from './farmGiants';
export { FARM_CROPS, FARM_CROP_BY_ID, FARM_STARTER_CROP_IDS, FARM_PROCESSING_CROPS, FARM_PROCESSING_BY_ID, farmFreshSupplyCrops, type FarmProcessingProfile, type FarmProcessingCrop, type CropDef, type FarmSeason } from './farmCrops';
import { FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,farmGreenhouseCell,farmGreenhouseFloorCell,farmGreenhouseDeviceCell,farmGreenhouseExteriorCell,farmProgressionItems,farmOrchardItems, type FarmFacility, type FarmFertilizerKind, type FarmProfession, type FarmProgressionMsg,type FarmSpace } from './farmProgression';

export const FARM_AREA = { x:128, y:110, cols:94, rows:50, cell:2, gate:{x:231,y:212}, arrival:{x:231,y:208} } as const;
/** Keep the well south of the planting view, with a reachable stand inside the entrance. */
export const FARM_ENTRANCE_WELL = {x:235.5,y:216,stand:{x:235,y:214}} as const;
export const FARM_PRIVATE_LINE = 1_000_000;
export const FARM_CHARGE_MS = 380;
export const FARM_TOOL_REACH = 5;
export type FarmMachineTool = 'hoe' | 'water' | 'seed' | 'harvest';
export type FarmTool = FarmMachineTool | 'axe' | 'pickaxe' | 'scythe';
export type FarmUpgradeTool = 'hoe'|'water'|'axe'|'pickaxe';
export type FarmDeviceKind='sprinkler'|'sprinkler_plus'|'sprinkler_iridium'|'scarecrow';
export type FarmSprinklerAttachment='pressure_nozzle'|'enricher';
export const FARM_SPRINKLER_ATTACHMENTS={
  pressure_nozzle:{name:'加压喷头',item:'farm_pressure_nozzle',level:8,coins:90,materials:{farm_gold_bar:1,farm_iridium_bar:1},desc:'扩大喷灌覆盖：十字4→8格、环形8→24格、铱制24→48格。'},
  enricher:{name:'自动施肥器',item:'farm_enricher',level:5,coins:45,materials:{farm_copper_bar:2,farm_iron_bar:2},desc:'装入一种肥料后，覆盖内成功播种的无肥耕土自动消耗1份施肥。'},
} as const;
export const FARM_ENRICHER_CAPACITY=999;
export const FARM_DEVICES={
  sprinkler:{name:'十字喷灌器',item:'farm_sprinkler',coins:24,materials:{farm_copper_bar:1,farm_iron_bar:1},range:'四邻格',level:2},
  sprinkler_plus:{name:'环形喷灌器',item:'farm_sprinkler_plus',coins:35,materials:{farm_iron_bar:2,farm_gold_bar:1},range:'周围八格',level:6},
  sprinkler_iridium:{name:'铱制喷灌器',item:'farm_sprinkler_iridium',coins:120,materials:{farm_gold_bar:2,farm_iridium_bar:1},range:'周围二十四格',level:9},
  scarecrow:{name:'园艺稻草人',item:'farm_scarecrow',coins:8,materials:{farm_wood:10,farm_fiber:6,farm_coal:1},range:'半径八格',level:1},
} as const;
export const FARM_TRACTOR={name:'小型电动农机',coins:120,materials:{screw:6,wire:4},speed:4.2,parking:{x:228,y:212},near:6} as const;
export interface FarmDevice {hat?:FarmHatItem|null;scarecrowVariant?:FarmScarecrowVariant;scaredCount?:number;id:string;kind:FarmDeviceKind;c:number;r:number;attachment?:FarmSprinklerAttachment|null;fertilizer?:FarmFertilizerKind|null;fertilizerCount?:number}
export interface FarmVehicle {mounted:boolean;working:boolean;tool:FarmMachineTool;crop:string;seedItem?:string;seedSource?:FarmSeedGroupId;x:number;y:number;dir:number}
export const FARM_SEASONS:FarmSeason[]=['spring','summer','autumn','winter'];
export const FARM_SEASON_NAMES:Record<FarmSeason,string>={spring:'春',summer:'夏',autumn:'秋',winter:'冬'};
export const FARM_DAY_MS=86_400_000,FARM_SEASON_DAYS=7;
export const FARM_EPOCH=Date.parse('2026-11-06T06:00:00+08:00');
export interface FarmCalendar {season:FarmSeason;seasonName:string;day:number;dayIndex:number;year:number;daysPerSeason:number;nextDayAt:number;nextSeasonAt:number;weather:'sun'|'rain'|'snow';tomorrow:'sun'|'rain'|'snow'}
export function farmCalendar(now:number):FarmCalendar {
  const dayIndex=Math.max(0,Math.floor((now-FARM_EPOCH)/FARM_DAY_MS)),season=FARM_SEASONS[Math.floor(dayIndex/FARM_SEASON_DAYS)%4];
  const weather=(d:number):'sun'|'rain'|'snow'=>((d*17+5)%7<2)?(FARM_SEASONS[Math.floor(d/FARM_SEASON_DAYS)%4]==='winter'?'snow':'rain'):'sun';
  return {season,seasonName:FARM_SEASON_NAMES[season],day:dayIndex%FARM_SEASON_DAYS+1,dayIndex,year:Math.floor(dayIndex/(FARM_SEASON_DAYS*4))+1,daysPerSeason:FARM_SEASON_DAYS,nextDayAt:FARM_EPOCH+(dayIndex+1)*FARM_DAY_MS,nextSeasonAt:FARM_EPOCH+(Math.floor(dayIndex/FARM_SEASON_DAYS)+1)*FARM_SEASON_DAYS*FARM_DAY_MS,weather:weather(dayIndex),tomorrow:weather(dayIndex+1)};
}
export const FARM_XP_LEVELS=[0,100,380,770,1300,2150,3300,4800,6900,10000,15000];
export const farmLevel=(xp:number)=>FARM_XP_LEVELS.reduce((level,n,index)=>xp>=n?index:level,0);
export type FarmDebrisKind='weed'|'branch'|'stone'|'boulder'|'stump'|'ore';
export interface FarmDebris {kind:FarmDebrisKind;c:number;r:number;hp:number;maxHp:number;grade?:number}
export const FARM_DEBRIS:Record<FarmDebrisKind,{name:string;tool:FarmTool;hp:number;grade:number;drops:Record<string,number>} >={
  weed:{name:'杂草',tool:'scythe',hp:1,grade:0,drops:{farm_fiber:2}},branch:{name:'枯枝',tool:'axe',hp:2,grade:0,drops:{farm_wood:3}},
  stone:{name:'碎石',tool:'pickaxe',hp:3,grade:0,drops:{farm_stone:3,farm_coal:1}},boulder:{name:'硬石',tool:'pickaxe',hp:8,grade:1,drops:{farm_stone:8,farm_iron_ore:3}},
  stump:{name:'树桩',tool:'axe',hp:8,grade:2,drops:{farm_wood:12}},ore:{name:'矿石',tool:'pickaxe',hp:4,grade:0,drops:{farm_copper_ore:4}},
};
export interface FarmOrder {id:string;tpl:string;title:string;input:Record<string,number>;coins:number;rep:number;place:string;acceptedAt?:number;status:'offer'|'active'|'done';box?:Record<string,number>}
export interface FarmOrderState {offers:FarmOrder[];active:FarmOrder[];completedToday:number;limit:number;firstSupply?:import('./farmFirstSupply').FarmFirstSupplyState}
export const FARM_ORDER_TEMPLATES=[
  {id:'greens',title:'午餐鲜蔬采购',input:{crop_cabbage:4,crop_tomato:2},coins:16,rep:2,place:'canteen1'},
  {id:'staples',title:'后厨主食补货',input:{crop_wheat:4,crop_potato:2},coins:20,rep:2,place:'canteen2'},
  {id:'tea',title:'社团茶歇备餐',input:{farm_bread:3,farm_salad:2},coins:24,rep:2,place:'canteen1'},
] as const;
export const FARM_DELIVERY_POINTS=[{place:'canteen1',name:'第一食堂采购台',x:608,y:582},{place:'canteen2',name:'第二食堂采购台',x:539,y:557}] as const;
export const farmProcurementClearing=(x:number,y:number)=>FARM_DELIVERY_POINTS.some(p=>Math.abs(x-p.x)<4&&y>p.y-6&&y<p.y-.5);
/** Only the desk and crate feet are solid; the delivery apron remains walkable. */
export function installFarmProcurement(world:World){
  for(const p of FARM_DELIVERY_POINTS){
    world.blockRect(p.x-2.8,p.y-2.7,p.x+2.8,p.y-1.2);
    world.blockRect(p.x-3.7,p.y-2.4,p.x-2.2,p.y-1.1);
    world.blockRect(p.x+2.2,p.y-2.3,p.x+3.7,p.y-1);
  }
}
export const FARM_UPGRADES=[
  {coins:12,materials:{farm_copper_bar:2}},{coins:35,materials:{farm_iron_bar:3}},
  {coins:80,materials:{farm_gold_bar:3}},{coins:160,materials:{farm_iridium_bar:3}},
];
export const FARM_TOOL_GRADE_NAMES=['普通','铜制','钢制','金制','铱制'];
export const farmWaterCapacity=(level:number)=>40+Math.max(0,Math.min(4,level))*15;
export const farmWaterCost=(grade:number)=>Math.max(1,Math.min(5,grade+1));
export interface FarmRecipe { id:string; name:string; input:Record<string,number>; output:string; count:number; level?:number }
export const FARM_RECIPES:FarmRecipe[]=[
 {id:'tofu_rice',name:'豆腐菜饭',input:{farm_tofu:2,farm_rice:1},output:'farm_tofu_rice',count:3,level:2},
 {id:'okara_pancake',name:'豆渣饼',input:{farm_okara:1,farm_flour:1},output:'farm_okara_pancake',count:2,level:2},...FARM_TRUFFLE_COOKING,...FARM_MUSHROOM_COOKING,
 ...FARM_SPECIAL_WOOD_COOKING,
 {id:'carrot_roast',name:'烤胡萝卜',input:{crop_carrot:2},output:'farm_roasted_roots',count:2},
 {id:'squash_stir_fry',name:'清炒夏南瓜',input:{crop_summersquash:2,farm_oil:1},output:'farm_stir_fry',count:2},
 {id:'broccoli_garlic',name:'蒜香西兰花',input:{crop_broccoli:2,crop_garlic:1,farm_oil:1},output:'farm_garlic_greens',count:3},
 {id:'powdermelon_bowl',name:'霜瓜果碗',input:{crop_powdermelon:2},output:'farm_fruit_bowl',count:2},
 {id:'pineapple_rice',name:'菠萝菜饭',input:{crop_pineapple:1,farm_rice:1,farm_oil:1},output:'farm_rice_bowl',count:2},
 {id:'taro_rice',name:'芋头菜饭',input:{crop_taro:2,farm_rice:1},output:'farm_rice_bowl',count:2},
 {id:'cactus_bowl',name:'仙人掌果碗',input:{crop_cactus:2},output:'farm_fruit_bowl',count:2},
 {id:'banana_bread',name:'香蕉小面包',input:{fruit_banana:1,farm_flour:1},output:'farm_bread',count:2},
 {id:'mango_bowl',name:'芒果果碗',input:{fruit_mango:2},output:'farm_fruit_bowl',count:2},
 {id:'wild_spring_salad',name:'春野拌菜',input:{forage_horseradish:1,forage_leek:1,forage_dandelion:1},output:'farm_salad',count:3},
 {id:'wild_root_roast',name:'冬根烤蔬',input:{forage_winterroot:1,forage_snowyam:1},output:'farm_roasted_roots',count:2},
 {id:'wild_mushroom_stir_fry',name:'清炒野蘑菇',input:{forage_commonmushroom:2,farm_oil:1},output:'farm_stir_fry',count:2},
 {id:'wild_hazelnut_bread',name:'榛子面包',input:{forage_hazelnut:1,farm_flour:1},output:'farm_bread',count:2},
 {id:'wild_plum_compote',name:'糖煮野梅',input:{forage_plum:2,farm_sugar:1},output:'farm_fruit_compote',count:3},
  {"id":"parsnip_roast","name":"烤防风草","input":{"crop_parsnip":2},"output":"farm_roasted_roots","count":2},
  {"id":"yam_roast","name":"烤山药","input":{"crop_yam":2},"output":"farm_roasted_roots","count":2},
  {"id":"garlic_greens","name":"蒜香时蔬","input":{"crop_garlic":1,"crop_cabbage":2,"farm_oil":1},"output":"farm_garlic_greens","count":3},
  {"id":"redcabbage_salad","name":"红甘蓝拌菜","input":{"crop_redcabbage":2},"output":"farm_salad","count":2},
  {"id":"amaranth_rice","name":"苋菜菜饭","input":{"crop_amaranth":2,"farm_rice":1},"output":"farm_rice_bowl","count":2},
  {"id":"artichoke_stir_fry","name":"清炒洋蓟","input":{"crop_artichoke":2,"farm_oil":1},"output":"farm_stir_fry","count":2},
  {"id":"eggplant_stir_fry","name":"清炒茄子","input":{"crop_eggplant":2,"farm_oil":1},"output":"farm_stir_fry","count":2},
  {"id":"rhubarb_compote","name":"糖煮大黄","input":{"crop_rhubarb":2,"farm_sugar":1},"output":"farm_fruit_compote","count":3},
  {"id":"blueberry_compote","name":"糖煮蓝莓","input":{"crop_blueberry":2,"farm_sugar":1},"output":"farm_fruit_compote","count":3},
  {"id":"cranberry_compote","name":"糖煮蔓越莓","input":{"crop_cranberries":2,"farm_sugar":1},"output":"farm_fruit_compote","count":3},
  {"id":"starfruit_bowl","name":"杨桃果碗","input":{"crop_starfruit":2},"output":"farm_fruit_bowl","count":2},
  {"id":"pepper_rice","name":"香辣菜饭","input":{"crop_hotpepper":1,"farm_rice":1,"farm_oil":1},"output":"farm_pepper_rice","count":2},
  {id:'maple_bread',name:'枫糖面包',input:{farm_maple_syrup:1,farm_bread:1},output:'farm_maple_bread',count:2},
  {id:'salad',name:'清爽拌菜',input:{crop_cabbage:2,crop_tomato:1},output:'farm_salad',count:2},
  {id:'kale_salad',name:'羽衣甘蓝拌菜',input:{crop_kale:2},output:'farm_salad',count:2},
  {id:'bean_salad',name:'四季豆拌菜',input:{crop_greenbean:2},output:'farm_salad',count:2},
  {id:'stir_fry',name:'田园炒蔬',input:{farm_oil:1,crop_greenbean:2},output:'farm_stir_fry',count:2},
  {id:'baked_potato',name:'烤土豆',input:{crop_potato:2},output:'farm_baked_potato',count:2},
  {id:'flour',name:'手工磨粉',input:{crop_wheat:2},output:'farm_flour',count:1},
  {id:'bread',name:'小面包',input:{farm_flour:1},output:'farm_bread',count:3},
  {id:'corn_cup',name:'玉米饼',input:{crop_corn:2},output:'farm_corn_cup',count:2},
  {id:'berry_bowl',name:'草莓果碗',input:{crop_strawberry:2},output:'farm_berry_bowl',count:2},
  {id:'pumpkin_soup',name:'南瓜浓汤',input:{crop_pumpkin:2,crop_potato:1},output:'farm_pumpkin_soup',count:3},
  {id:'honey_bread',name:'蜂蜜面包',input:{farm_honey:1,farm_bread:1},output:'farm_honey_bread',count:2},
  {id:'rice_bowl',name:'田园菜饭',input:{farm_rice:1,crop_greenbean:1},output:'farm_rice_bowl',count:2},
  {id:'sweet_bread',name:'甜面包',input:{farm_sugar:1,farm_flour:1},output:'farm_sweet_bread',count:2},
  {id:'green_tea',name:'绿茶',input:{farm_tea_leaf:1},output:'farm_green_tea',count:1},
  {id:'cauliflower_salad',name:'花椰菜拌菜',input:{crop_cauliflower:2},output:'farm_salad',count:2},
  {id:'melon_bowl',name:'甜瓜果碗',input:{crop_melon:2},output:'farm_berry_bowl',count:2},
  {id:'raisin_bread',name:'葡萄干面包',input:{farm_raisins:1,farm_flour:1},output:'farm_raisin_bread',count:3},
];
export const FARM_SMELTING:FarmRecipe[]=[...['copper','iron','gold','iridium'].map((metal,i)=>({id:metal,name:['铜锭','铁锭','金锭','铱锭'][i],input:{['farm_'+metal+'_ore']:5,farm_coal:1},output:'farm_'+metal+'_bar',count:1})),FARM_QUARTZ_REFINING];
export const FARM_CRAFTING:(FarmRecipe&{level:number})[]=[
  {id:'recycle_iron',name:'废铁罐回收',input:{junk_can:2},output:'farm_iron_ore',count:1,level:0},
  {id:'recycle_cloth',name:'旧靴拆布',input:{junk_boot:2},output:'cloth',count:1,level:0},
  {id:'flower_arrangement',name:'向日葵插花',input:{farm_sunflower_material:2},output:'farm_flower_arrangement',count:1,level:1},
  {id:'fiber_seed',name:'纤维种',input:{seed_mixed:1,farm_sap:5,farm_wood:1},output:'seed_fiber',count:4,level:2},
  {id:'deluxe_scarecrow',name:'豪华稻草人',input:{farm_wood:50,farm_fiber:40,farm_iridium_ore:1},output:'farm_deluxe_scarecrow',count:1,level:0},
  {id:'tree_fertilizer',name:'育林肥',input:{farm_fiber:5,farm_stone:5},output:'farm_tree_fertilizer',count:1,level:4},
  {id:'tapper',name:'采集器',input:{farm_wood:10,farm_copper_bar:1,farm_iron_bar:1},output:'farm_tapper',count:1,level:4},
  {id:'heavy_tapper',name:'重型采集器',input:{farm_tapper:1,farm_wood:20,farm_iron_bar:2,farm_iridium_bar:1},output:'farm_heavy_tapper',count:1,level:9},
  {id:'pine_speed_gro',name:'松焦油生长肥',input:{farm_pine_tar:1,farm_fiber:5},output:'farm_deluxe_speed_gro',count:5,level:5},
  {id:'resin_quality_fertilizer',name:'树脂品质肥',input:{farm_oak_resin:1,farm_sap:4},output:'farm_quality_fertilizer',count:3,level:4},
  {id:'sap_compost',name:'树液堆肥',input:{farm_sap:2,farm_fiber:2},output:'farm_fertilizer',count:3,level:1},
  {id:'fertilizer',name:'堆肥',input:{farm_fiber:4,farm_wood:1},output:'farm_fertilizer',count:3,level:1},
  {id:'coal',name:'木炭',input:{farm_wood:6},output:'farm_coal',count:2,level:0},
  {id:'quality_fertilizer',name:'品质肥',input:{farm_fiber:6,farm_stone:2},output:'farm_quality_fertilizer',count:3,level:2},
  {id:'retaining_soil',name:'保水土',input:{farm_fiber:4,farm_stone:5},output:'farm_retaining_soil',count:3,level:3},
  {id:'deluxe_fertilizer',name:'高级品质肥',input:{farm_fiber:8,farm_gold_bar:1},output:'farm_deluxe_fertilizer',count:3,level:9},
  {id:'basic_fertilizer',name:'基础品质肥',input:{farm_sap:2,farm_fiber:1},output:'farm_basic_fertilizer',count:3,level:1},
  {id:'deluxe_speed_gro',name:'高级生长肥',input:{farm_sap:4,farm_fiber:4,farm_iron_bar:1},output:'farm_deluxe_speed_gro',count:5,level:5},
  {id:'hyper_speed_gro',name:'强效生长肥',input:{farm_sap:6,farm_fiber:6,farm_iridium_bar:1},output:'farm_hyper_speed_gro',count:5,level:9},
  {id:'basic_retaining_soil',name:'基础保水土',input:{farm_stone:3,farm_fiber:2},output:'farm_basic_retaining_soil',count:3,level:2},
  {id:'deluxe_retaining_soil',name:'长效保水土',input:{farm_stone:8,farm_fiber:6,farm_iron_bar:1},output:'farm_deluxe_retaining_soil',count:3,level:8},
];
/** Store minerals supplement finite debris so equipment progression cannot dead-end. */
export const FARM_MATERIAL_SHOP:Record<string,number>={farm_copper_ore:1,farm_iron_ore:2,farm_gold_ore:4,farm_iridium_ore:7,farm_coal:2,farm_quartz:6};
export const FARM_MATERIAL_SOURCES:Record<string,string>={
  wood:'校园树木 · 私人育林 · 开荒',stone:'开荒石块 · 校园补给',fiber:'除草 · 纤维种 · 校园补给',
  coal:'木料制炭 · 开荒 · 工坊 · 校园补给',copper_ore:'开荒矿点 · 工坊 · 校园补给',
  iron_ore:'开荒硬石 · 废铁罐回收 · 工坊 · 校园补给',gold_ore:'工坊补购 · 高阶校园补给',
  iridium_ore:'工坊补购 · 农耕9级校园补给',
};
export const FARM_ITEMS:ItemDef[]=[...FARM_BYPRODUCT_ITEMS,...farmTruffleItems(),...farmMushroomItems(),
  ...farmDecorationItems(),
  ...farmResourceItems(),
  ...farmSeedGroupItems(),...farmForageItems(),
  ...farmScarecrowItems(),
  ...farmWoodlandItems(),
  ...farmSpecialWoodlandItems(),
  ...FARM_HONEY_ITEMS,
  {id:'farm_sap',name:'树液',cat:'mat',desc:'校园树木采集得到的园艺材料，2份树液与2份植物纤维可制成3份生长堆肥。',how:'携带斧头靠近校园树木，点击树干采集'},
  ...farmProgressionItems(FARM_CROPS),
  ...farmOrchardItems(),
  ...farmMillItems(),
  ...FARM_TEA_ITEMS,...FARM_POT_ITEMS,
  ...Object.values(FARM_SPRINKLER_ATTACHMENTS).map(d=>({id:d.item,name:d.name,cat:'tool' as const,desc:d.desc+'每台喷灌器限装一种附件；可完整拆回。',how:`农耕${d.level}级 · 农机灌溉店装配`})),
  {id:'farm_sprinkler',name:'十字喷灌器',cat:'tool',desc:'放在本人空田格，自动浇灌四邻格新播种作物；可完整收回。',how:'农机灌溉店购买'},
  {id:'farm_sprinkler_plus',name:'环形喷灌器',cat:'tool',desc:'放在本人空田格，自动浇灌周围八格新播种作物；可完整收回。',how:'农机灌溉店购买'},
  {id:'farm_sprinkler_iridium',name:'铱制喷灌器',cat:'tool',desc:'每天浇灌周围二十四格。',how:'农耕9级 · 农机灌溉店'},
  {id:'farm_scarecrow',name:'园艺稻草人',cat:'tool',desc:'保护八格半径内的作物，避免乌鸦啄食。',how:'农耕1级 · 农机灌溉店'},
  {id:'farm_fertilizer',name:'堆肥',cat:'mat',desc:'首熟和再生时间缩短10%；种后只缩剩余成长。每格一种，露天适季活株跨季保留。',how:'园艺配制 · 堆肥箱 · 园艺店 · 校园补给'},
  ...Object.entries({wood:'木料',stone:'石料',fiber:'植物纤维',coal:'煤炭',copper_ore:'铜矿石',iron_ore:'铁矿石',gold_ore:'金矿石',iridium_ore:'铱矿石',copper_bar:'铜锭',iron_bar:'铁锭',gold_bar:'金锭',iridium_bar:'铱锭'}).map(([id,name]):ItemDef=>({id:'farm_'+id,name,cat:'mat',desc:`农具与园艺配制材料：${name}。`,how:id.endsWith('bar')?'农具工坊熔炼':FARM_MATERIAL_SOURCES[id]})),
  ...FARM_CROPS.flatMap(c=>[
    ...(c.seed===c.item?[]:[{id:c.seed,name:c.id==='sweetgemberry'?'稀有种子':c.id==='ancientfruit'?'古代种子':c.id==='qifruit'?'齐豆':c.id==='taro'?'芋头块茎':c.id==='cactus'?'仙人掌种子':c.id==='fiber'?'纤维种子':c.name+'种子',cat:'mat' as const,desc:c.id==='rice'?'春季播种，校园生态沟边三格内免浇、基准90分钟成熟；远处需浇水、基准120分钟。取水桶和温室水槽不算灌溉源。':c.waterRequirement==='none'?`四季播种，无需浇水，约${c.minutes}分钟成熟；用镰刀收取植物纤维。`:c.indoorOnly?`只可种在温室土或温室盆，浇水后约${c.minutes}分钟成熟，留株再生。`:c.id==='taro'?'夏季播种，生态沟三格内免浇且98分钟成熟；其他位置浇水后140分钟，盆栽不蹭沟水。':c.id==='qifruit'?'四季试种，浇水后60分钟结1枚普通齐瓜；无任务截止和物品过期。':`在个人农田播种，浇水后约${c.minutes}分钟成熟。`,how:c.seedSourceKind==='craft'?'农机园艺店 · 混合种、树液与木料配制':c.seedSourceKind==='trial'?'育苗柜 · 奇趣试种与材料补种':c.seedSourceKind==='exchange'?'育苗柜 · 材料交换与留种':c.id==='ancientfruit'?'育苗柜样本交换 · 获得后永久补购':c.id==='sweetgemberry'?'育苗铺6级 · 种子机留种':'种子与育苗铺购买 · 留种'}]),
    ...(c.existingProduce?[]:[{id:c.item,name:c.name,cat:'mat' as const,desc:`实践园收获的${c.name}。${c.use}${(c.manualSeedYield??2)>0?'；也可手工留种。':'。'}`,how:c.seed===c.item?'育苗铺购豆 · 本人田地或花盆收获':c.visitorHarvest===false?'本人田地或花盆收获':'个人农田收获 · 关系同学菜园'}]),
  ]),
  {id:'farm_flour',name:'自磨面粉',cat:'mat',desc:'料理用面粉。磨坊批量加工1份小麦得1份；即时手工磨粉2份小麦得1份。',how:'丰收加工坊 · 批量磨坊或手工磨粉'},
  {id:'farm_salad',name:'清爽拌菜',cat:'food',food:18,desc:'用自种时蔬拌成，清脆爽口，食用恢复18饱腹。',how:'丰收加工坊制作'},
  {id:'farm_baked_potato',name:'烤土豆',cat:'food',food:25,desc:'热乎乎的烤土豆，饱腹度+25。',how:'丰收加工坊制作'},
  {id:'farm_bread',name:'自烤小面包',cat:'food',food:15,desc:'用自磨面粉烤成的小面包。',how:'丰收加工坊制作'},
  {id:'farm_corn_cup',name:'玉米饼',cat:'food',food:25,desc:'自种玉米烘成的金黄薄饼，食用恢复25饱腹。',how:'丰收加工坊制作'},
  {id:'farm_berry_bowl',name:'草莓果碗',cat:'food',food:22,desc:'自种草莓做成的鲜果小碗，食用恢复22饱腹。',how:'丰收加工坊制作'},
  {id:'farm_pumpkin_soup',name:'南瓜浓汤',cat:'food',food:30,desc:'南瓜与土豆熬成的浓汤，食用恢复30饱腹。',how:'丰收加工坊制作'},
  {id:'farm_honey_bread',name:'蜂蜜面包',cat:'food',food:24,desc:'蜂蜜抹在自烤面包上，食用恢复24饱腹。野蜂蜜和花蜜均可制作。',how:'丰收加工坊制作'},
];
export interface FarmPlot {seedSource?:FarmSeedGroupId|null; c:number;r:number;crop:string|null;plantedAt:number;wateredAt:number;readyAt:number;cycle:string;stolen:number;tutorial?:boolean;growthMs?:number;growthTargetMs?:number;moistUntil?:number;witheredAt?:number;harvestCount?:number;birdLoss?:number;fertilized?:boolean;fertilizer?:FarmFertilizerKind|null;retainsWater?:boolean }
export interface FarmPersonal {blessing?:FarmBlessingState;mastery?:FarmMasteryState;enchantments?:FarmEnchantmentState;truffle?:FarmTruffleState; planterMove?:FarmPlanterMoveIntent|null;specialWoodland?:FarmSpecialWoodlandState;treeMove?:FarmTreeMoveIntent|null;qiTrial?:FarmQiTrialState; claimed:boolean;hoe:number;water:number;waterLeft:number;harvests:number;tractorOwned?:boolean;xp?:number;level?:number;axe?:number;pickaxe?:number;scythe?:FarmScytheGrade;greenhouseOwned?:boolean;profession?:FarmProfession|null;restoration?:FarmRestorationState }
export interface FarmView {harvesterAppearance?:import('./farmHarvester').FarmHarvesterAppearance[];truffleAppearance?:FarmTruffleAppearance|null;decorations?:FarmDecoration[];decorationCapacity?:{total:number;lamps:number};flooring?:FarmFlooring[];woodTrees?:FarmWoodTree[]; owner:number;ownerName:string;mine:boolean;now:number;revision:number;plots:FarmPlot[];tools:FarmPersonal;open:boolean;visitorRemaining:number;devices?:FarmDevice[];vehicle?:FarmVehicle|null;calendar?:FarmCalendar;debris?:FarmDebris[];facilities?:FarmFacility[];trees?:FarmFruitTree[];pots?:FarmPotView[];tea?:FarmTeaView[];giants?:FarmGiantView[];restoration?:FarmRestorationState;space?:FarmSpace;area?:{x:number;y:number;cols:number;rows:number;cell:number;c?:number;r?:number} }
export interface FarmEffect {toolEffect?:FarmEnchantment|null;toolRevision?:number;durationScale?:number;truffle?:{outingId:string;index:number;dir:number};planterMove?:{kind:'pot'|'tea';id:string;fromSpace:FarmSpace;fromC:number;fromR:number;toSpace:FarmSpace;c:number;r:number};treeMove?:{id:string;kind:'wood'|'fruit';fromC:number;fromR:number;c:number;r:number};wood?:{id:string;op:'plant'|'fertilize'|'prune'|'attach'|'collect'|'detach'|'uproot'|'moss'|'shake'|'seed-recover'|'move'|'spread'}; tool:FarmTool;cells:[number,number][];item?:string;count?:number;drops?:{c:number;r:number;item:string;count:number}[];repair?:FarmRestorationEffect;giant?:FarmGiantEffect }
export interface FarmMessage {t:'farm';farm:FarmView|null;personal:FarmPersonal;at:number;effect?:FarmEffect;orders?:FarmOrderState;vehicle?:FarmVehicle|null;calendar?:FarmCalendar;space?:FarmSpace}
export type FarmMsg=import('./farmFurnace').FarmFurnaceMsg|import('./farmFirstSupply').FarmFirstSupplyMsg|FarmByproductMsg|import('./farmHarvester').FarmHarvesterMsg|FarmBlessingMsg|FarmMasteryMsg|FarmEnchantmentMsg|FarmMagmaBedMsg|FarmTruffleMsg|FarmMushroomLogMsg|FarmPlanterMoveMsg|FarmSpecialWoodlandMsg|FarmDecorationMsg|FarmResourceMsg|FarmSeedTradeMsg|FarmSeedGroupMsg|FarmScarecrowMsg|FarmWoodlandMsg|{t:'farm';op:'fertilizer-buy';kind:FarmFertilizerKind;quantity:number;rid:string}|FarmProgressionMsg|FarmOrchardMsg|FarmRestorationMsg|FarmTeaMsg|FarmPotMsg|FarmGiantMsg|FarmScytheMsg
  | {t:'farm';op:'claim'|'leave'|'state'|'cancel'|'refill'|'restock';rid?:string}
  | {t:'farm';op:'enter';owner?:number;rid?:string}
  | {t:'farm';op:'start';toolRevision?:number;tool:'hoe'|'water';c:number;r:number;dir:number}
  | {t:'farm';op:'act';continuous?:boolean;toolRevision?:number;tool:FarmTool;c:number;r:number;dir:number;crop?:string;item?:string;seedSource?:FarmSeedGroupId;rid:string}
  | {t:'farm';op:'seed-exchange';kind:'ancientfruit';item?:string;rid:string}
  | {t:'farm';op:'buy';crop:string;quantity:number;rid:string}
  | {t:'farm';op:'upgrade';tool:FarmUpgradeTool;expected:number;rid:string}
  | {t:'farm';op:'cook';recipe:string;expectedInputs?:Record<string,number>;rid:string}
  | {t:'farm';op:'seeds';crop:string;rid:string}
  | {t:'farm';op:'smelt'|'craft';recipe:string;quantity?:number;expectedInputs?:Record<string,number>;rid:string}
  | {t:'farm';op:'material-buy';item:string;quantity:number;rid:string}
  | {t:'farm';op:'fertilize';expectedCycle?:string|null;c:number;r:number;kind?:FarmFertilizerKind;rid:string}
  | {t:'farm';op:'device-buy';kind:FarmDeviceKind;rid:string}
  | {t:'farm';op:'device-place';kind:FarmDeviceKind;scarecrowVariant?:FarmScarecrowVariant;c:number;r:number;rid:string}
  | {t:'farm';op:'device-pick';quick?:boolean;expectedId?:string;c:number;r:number;rid:string}
  | {t:'farm';op:'attachment-buy';kind:FarmSprinklerAttachment;rid:string}
  | {t:'farm';op:'device-attach';c:number;r:number;kind:FarmSprinklerAttachment;rid:string}
  | {t:'farm';op:'device-detach'|'device-unload';c:number;r:number;rid:string}
  | {t:'farm';op:'device-load';c:number;r:number;kind:FarmFertilizerKind;quantity:number;rid:string}
  | {t:'farm';op:'tractor-buy'|'tractor-mount'|'tractor-dismount';rid:string}
  | {t:'farm';op:'tractor-mode';tool:FarmMachineTool;crop?:string;item?:string;seedSource?:FarmSeedGroupId;working:boolean;rid:string}
  | {t:'farm';op:'order-accept'|'order-cancel'|'order-deliver'|'order-withdraw';id:string;rid:string}
  | {t:'farm';op:'order-deposit';id:string;rid:string;items?:Record<string,number>}
  | {t:'farm';op:'trellis-uproot';c:number;r:number;rid:string}
  | {t:'farm';op:'open';value:boolean;rid:string};

export const farmDeviceItem=(device:Pick<FarmDevice,'kind'|'scarecrowVariant'>)=>device.kind==='scarecrow'?FARM_SCARECROWS[farmScarecrowVariant(device)].item:FARM_DEVICES[device.kind].item;
export const farmDeviceName=(device:Pick<FarmDevice,'kind'|'scarecrowVariant'>)=>device.kind==='scarecrow'?FARM_SCARECROWS[farmScarecrowVariant(device)].name:FARM_DEVICES[device.kind].name;
export function farmScarecrowProtects(device:Pick<FarmDevice,'kind'|'c'|'r'|'scarecrowVariant'>,c:number,r:number):boolean{
  if(device.kind!=='scarecrow'||!farmCellValid(c,r)||farmCellSpace(c,r)!==farmCellSpace(device.c,device.r))return false;
  const dx=c-device.c,dy=r-device.r,reach=FARM_SCARECROWS[farmScarecrowVariant(device)].reach;
  return !!(dx||dy)&&dx*dx+dy*dy<(reach+1)*(reach+1);
}
/** Nominal area on open land; actual coverage is clipped to the device's own room. */
export function farmDeviceCoverageSize(device:Pick<FarmDevice,'kind'|'attachment'|'scarecrowVariant'>):number{
  if(device.kind==='scarecrow')return FARM_SCARECROWS[farmScarecrowVariant(device)].coverage;
  const boosted=device.attachment==='pressure_nozzle';
  return device.kind==='sprinkler'?(boosted?8:4):device.kind==='sprinkler_plus'?(boosted?24:8):(boosted?48:24);
}
export function farmDeviceCoverage(device:Pick<FarmDevice,'kind'|'c'|'r'|'attachment'|'scarecrowVariant'>):[number,number][] {
  const out:[number,number][]=[];
  const space=farmCellSpace(device.c,device.r);if(!space)return out;
  const boosted=device.attachment==='pressure_nozzle'&&device.kind!=='scarecrow';
  const radius=device.kind==='scarecrow'?FARM_SCARECROWS[farmScarecrowVariant(device)].reach:(device.kind==='sprinkler_iridium'?2:1)+(boosted&&device.kind!=='sprinkler'?1:0);
  for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
    const c=device.c+x,r=device.r+y;
    if((x||y)&&(device.kind==='scarecrow'?x*x+y*y<(radius+1)*(radius+1):device.kind!=='sprinkler'||boosted||Math.abs(x)+Math.abs(y)===1)&&farmCellValid(c,r)&&farmCellSpace(c,r)===space)out.push([c,r]);
  }
  return out;
}
export function farmMachineFootprint(c:number,r:number,dir:number):[number,number][] {
  const [dx,dy]=dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1];
  return [-1,0,1].map((s):[number,number]=>[c+dx-dy*s,r+dy+dx*s]).filter(([x,y])=>farmCellValid(x,y));
}

export const farmFieldCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=0&&r>=0&&c<FARM_AREA.cols&&r<FARM_AREA.rows;
export function farmBeeCoverage(c:number,r:number):[number,number][]{
  if(!farmFieldCell(c,r))return [];
  const cells:[number,number][]=[];
  for(let y=-FARM_BEE_RULES.range;y<=FARM_BEE_RULES.range;y++)for(let x=-FARM_BEE_RULES.range;x<=FARM_BEE_RULES.range;x++)if((x||y)&&Math.abs(x)+Math.abs(y)<=FARM_BEE_RULES.range&&farmFieldCell(c+x,r+y))cells.push([c+x,r+y]);
  return cells;
}
/** Flower source is chosen when honey is collected; nearest Manhattan distance, then row and column. */
export function farmBeeFlower(plots:readonly FarmPlot[],c:number,r:number,now:number,potFlowers:readonly FarmFlowerSource[]=[]):FarmBeeFlower|null{
  if(!farmFieldCell(c,r))return null;
  const flowers=plots.filter(p=>farmFieldCell(p.c,p.r)&&p.crop&&Object.hasOwn(FARM_CROP_BY_ID,p.crop)&&FARM_CROP_BY_ID[p.crop].produceType==='flower'&&!p.witheredAt&&farmStage(p,now)===4&&Math.abs(p.c-c)+Math.abs(p.r-r)<=FARM_BEE_RULES.range&&(p.c!==c||p.r!==r));
  flowers.sort((a,b)=>(Math.abs(a.c-c)+Math.abs(a.r-r))-(Math.abs(b.c-c)+Math.abs(b.r-r))||a.r-b.r||a.c-b.c);
  const sources:FarmBeeFlower[]=[...flowers.map(p=>({c:p.c,r:p.r,crop:p.crop!})),...potFlowers.filter(p=>FARM_CROP_BY_ID[p.crop]?.produceType==='flower'&&p.ready&&!p.withered&&farmFieldCell(p.c,p.r)&&Math.abs(p.c-c)+Math.abs(p.r-r)<=FARM_BEE_RULES.range&&(p.c!==c||p.r!==r)).map(p=>({c:p.c,r:p.r,crop:p.crop,source:p.source,id:p.id}))];
  sources.sort((a,b)=>(Math.abs(a.c-c)+Math.abs(a.r-r))-(Math.abs(b.c-c)+Math.abs(b.r-r))||a.r-b.r||a.c-b.c||(a.source??'plot').localeCompare(b.source??'plot')||(a.id??'').localeCompare(b.id??''));
  return sources[0]??null;
}
export function farmPotFlowerSources(pots:readonly FarmPotView[],now:number):FarmFlowerSource[]{return pots.flatMap(p=>p.crop?.crop&&FARM_CROP_BY_ID[p.crop.crop]?.produceType==='flower'?[{source:'pot' as const,id:p.id,c:p.c,r:p.r,crop:p.crop.crop,ready:farmStage(p.crop,now)===4,withered:!!p.crop.witheredAt}]:[]);}
export const farmCellValid=(c:number,r:number)=>farmFieldCell(c,r)||farmGreenhouseCell(c,r);
export const farmDeviceCellValid=(c:number,r:number)=>farmFieldCell(c,r)||farmGreenhouseDeviceCell(c,r);
export const farmCellSpace=(c:number,r:number):FarmSpace|null=>farmFieldCell(c,r)?'field':farmGreenhouseFloorCell(c,r)?'greenhouse':null;
/** Orchard strips retain the greenhouse's 120 soil cells, equipment rim, sink and entrance. */
export function farmTreeCellValid(c:number,r:number):boolean{
  if(!Number.isInteger(c)||!Number.isInteger(r))return false;
  if(farmFieldCell(c,r))return c>=1&&c<FARM_AREA.cols-1&&r>=1&&r<FARM_AREA.rows-1&&!(c>=49&&c<=53&&r>=47);
  return (c===98||c===113)&&r>=0&&r<=9;
}
export function farmTreeClearanceCells(c:number,r:number):[number,number][]{
  const cells:[number,number][]=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)cells.push([c+x,r+y]);return cells;
}
export type FarmTreePlacementView=Pick<FarmView,'plots'>&Partial<Pick<FarmView,'devices'|'facilities'|'debris'|'trees'|'space'|'tools'|'restoration'|'pots'|'tea'|'giants'|'woodTrees'|'decorations'|'flooring'>>;
export function farmTreePlacementProblem(view:FarmTreePlacementView,c:number,r:number,options:{mature?:boolean}={}):string|null{
  if(!farmTreeCellValid(c,r))return '请选农田内侧空地，或温室左右两侧的种树步道';
  const space=farmCellSpace(c,r);
  if(view.space&&space!==view.space)return '不能跨农田空间种树';
  if([...(view.trees??[]),...(view.woodTrees??[])].some(t=>farmCellSpace(t.c,t.r)===space&&Math.abs(t.c-c)<=2&&Math.abs(t.r-r)<=2))return '与其他果树之间至少留两格空隙';
  const clearance: [number,number][]=options.mature?[[c,r]]:farmTreeClearanceCells(c,r);
  if(space==='field'&&view.tools?.greenhouseOwned&&clearance.some(([x,y])=>farmGreenhouseExteriorCell(x,y)))return '果树不能占用温室房屋或紧贴外墙';
  if(space==='field'&&(view.restoration??view.tools?.restoration)?.reserved&&clearance.some(([x,y])=>farmRestorationCell(x,y)))return '这里是旧温室修复区，请在其他空地种树';
  if(view.plots.some(p=>p.c===c&&p.r===r))return '树苗需要未开垦地面；空耕地可先用镐还原';
  if(clearance.some(([x,y])=>farmDecorationOccupied(view,x,y)))return options.mature?'树根不能覆盖路面或布置物':'幼树周围八格请先清空路面和布置物';
  if(clearance.some(([x,y])=>view.giants?.some(g=>farmGiantContains(g,x,y))||view.plots.some(p=>p.c===x&&p.r===y&&!!p.crop)||view.devices?.some(d=>d.c===x&&d.r===y)||view.facilities?.some(f=>farmFacilityContains(f,x,y))||view.debris?.some(d=>d.c===x&&d.r===y)||view.pots?.some(p=>p.c===x&&p.r===y)||view.tea?.some(t=>t.c===x&&t.r===y)))return options.mature?'树根位置已有作物、杂物、花盆或设备':'幼树周围八格需要清空作物、杂物、花盆和设备';
  return null;
}
export const farmAreaForSpace=(space:FarmSpace)=>space==='greenhouse'?FARM_GREENHOUSE_AREA:{...FARM_AREA,c:0,r:0};
export const farmCellCenter=(c:number,r:number)=>({x:FARM_AREA.x+(c+.5)*FARM_AREA.cell,y:FARM_AREA.y+(r+.5)*FARM_AREA.cell});
export const farmCellAt=(x:number,y:number)=>({c:Math.floor((x-FARM_AREA.x)/FARM_AREA.cell),r:Math.floor((y-FARM_AREA.y)/FARM_AREA.cell)});
export const inFarmArea=(x:number,y:number,pad=0)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=FARM_AREA.x-pad&&x<=FARM_AREA.x+FARM_AREA.cols*2+pad&&y>=FARM_AREA.y-pad&&y<=FARM_AREA.y+FARM_AREA.rows*2+pad;
export const farmInSpace=(x:number,y:number,space:FarmSpace,pad=0)=>space==='field'?inFarmArea(x,y,pad):Number.isFinite(x)&&Number.isFinite(y)&&x>=322-pad&&x<=358+pad&&y>=104-pad&&y<=136+pad;
/** A private farm has its own walkable field and a short south entrance; no campus-tree collisions. */
export const farmSpaceBlocker={circleBlocked(x:number,y:number,radius:number):boolean{
  const inside=(px:number,py:number)=>inFarmArea(px,py)||(px>=226&&px<=236&&py>=208&&py<=214.5);
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius))return true;
  return [[x-radius,y-radius],[x+radius,y-radius],[x-radius,y+radius],[x+radius,y+radius]].some(([px,py])=>!inside(px,py));
}};
/** Debris occupies only its base; foliage and crop leaves never block walking. */
export const farmLiveTrellis=(p:Pick<FarmPlot,'crop'|'witheredAt'>)=>!!p.crop&&!!FARM_PLANT_BY_ID[p.crop]?.trellis&&!p.witheredAt;
export const FARM_TRELLIS_HALF=.72;
export const farmSpaceWithDebris=(debris:FarmDebris[],facilities:(Pick<FarmFacility,'c'|'r'>&{kind?:FarmFacility['kind']})[]=[],space:FarmSpace='field',greenhouseOwned=false,trees:Pick<FarmFruitTree,'c'|'r'>[]=[],restorationReserved=false,plots:Pick<FarmPlot,'c'|'r'|'crop'|'witheredAt'>[]=[])=>{
 const trellises=new Set(plots.filter(p=>farmLiveTrellis(p)&&farmCellSpace(p.c,p.r)===space).map(p=>`${p.c},${p.r}`));
 return {circleBlocked(x:number,y:number,radius:number):boolean{
  if(space==='field'?farmSpaceBlocker.circleBlocked(x,y,radius):!farmInSpace(x,y,space,-radius))return true;
  if(space==='field'&&(greenhouseOwned||restorationReserved)){const left=128+FARM_GREENHOUSE.c*2,top=110+FARM_GREENHOUSE.r*2;if(x+radius>left&&x-radius<left+FARM_GREENHOUSE.cols*2&&y+radius>top&&y-radius<top+FARM_GREENHOUSE.rows*2)return true;}
  // The trough along the north wall is a solid fixture; the southern exit stays clear.
  if(space==='greenhouse'&&x+radius>336&&x-radius<344&&y-radius<105.2)return true;
  const cell=farmCellAt(x,y),span=Math.ceil((FARM_TRELLIS_HALF+radius)/FARM_AREA.cell);
  for(let r=cell.r-span;r<=cell.r+span;r++)for(let c=cell.c-span;c<=cell.c+span;c++)if(trellises.has(`${c},${r}`)){const at=farmCellCenter(c,r);if(Math.abs(x-at.x)<FARM_TRELLIS_HALF+radius&&Math.abs(y-at.y)<FARM_TRELLIS_HALF+radius)return true;}
  if(trees.some(t=>{if(farmCellSpace(t.c,t.r)!==space)return false;const at=farmCellCenter(t.c,t.r);return Math.abs(x-at.x)<.45+radius&&Math.abs(y-at.y)<.28+radius;}))return true;
  if(facilities.some(f=>{if(farmCellSpace(f.c,f.r)!==space)return false;const at=farmCellCenter(f.c,f.r);return f.kind==='harvester_hut'?Math.abs(x-at.x-2)<3+radius&&Math.abs(y-at.y-1)<2+radius:f.kind==='truffle_shelter'?Math.abs(x-at.x-1)<2+radius&&Math.abs(y-at.y-1)<2+radius:Math.abs(x-at.x)<.65+radius&&Math.abs(y-at.y)<.4+radius;}))return true;
  return debris.some(d=>{
    if(farmCellSpace(d.c,d.r)!==space)return false;
    if(d.kind==='weed')return false;
    const at=farmCellCenter(d.c,d.r),half=d.kind==='boulder'||d.kind==='stump'?.68:.38;
    return Math.abs(x-at.x)<half+radius&&Math.abs(y-at.y)<half*.6+radius;
  });
}};};
export function farmFootprint(c:number,r:number,dir:number,grade:number,containers=false):[number,number][] {
  const g=FARM_HOE_GRADES[Math.max(0,Math.min(4,grade))];
  const [dx,dy]=dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1];
  const result:[number,number][]=[];
  for(let forward=0;forward<g.h;forward++)for(let side=-Math.floor(g.w/2);side<=Math.floor(g.w/2);side++){
    const x=c+dx*forward-dy*side,y=r+dy*forward+dx*side;if(containers?farmCellSpace(x,y)===farmCellSpace(c,r):farmCellValid(x,y))result.push([x,y]);
  }
  return result;
}
/** One deliberate sweep: target first, then its two sides; each server target still needs its own reach check. */
export function farmScytheFootprint(c:number,r:number,dir:number,containers=false,grade=0):[number,number][] {
  const space=farmCellSpace(c,r);if(!space||!Number.isInteger(dir)||dir<0||dir>3)return [];
  const [dx,dy]=dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1];
  const tier=farmScytheGrade(grade),cells:[number,number][]=tier===2?[[c,r],...Array.from({length:9},(_,i):[number,number]=>[c+i%3-1,r+Math.floor(i/3)-1]).filter(([x,y])=>x!==c||y!==r)]:[0,-1,1,...(tier===1?[-2,2]:[])].map((offset):[number,number]=>[c-dy*offset,r+dx*offset]);
  return cells.filter(([x,y])=>(containers||farmCellValid(x,y))&&farmCellSpace(x,y)===space);
}
export function farmStage(p:Omit<FarmPlot,'c'|'r'>,now:number):number{
  if(!p.crop)return 0;if(p.witheredAt)return 5;
  if(p.readyAt>0&&now>=p.readyAt)return 4;
  if(p.growthMs!==undefined){
    const target=Math.max(1,p.growthTargetMs??1),grown=p.readyAt>0?Math.max(p.growthMs,target-Math.max(0,p.readyAt-now)):p.growthMs;
    return Math.min(4,1+Math.floor(grown/target*3));
  }
  return !p.wateredAt?1:Math.min(3,1+Math.floor((now-p.wateredAt)/Math.max(1,p.readyAt-p.wateredAt)*3));
}
