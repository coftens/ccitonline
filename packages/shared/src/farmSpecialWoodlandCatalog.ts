import {farmMushroomQualityItems,FARM_MUSHROOM_GARDEN_RECIPE} from './farmMushroomCatalog';
import type {ItemDef} from './play';
import type {FarmMachineRecipe} from './farmMachineRecipes';

export type FarmWoodKind='oak'|'maple'|'pine'|'mahogany'|'mushroom'|'mystic'|'green_rain'|'fern';
export type FarmSpecialWoodKind='mushroom'|'mystic'|'green_rain'|'fern';
export type FarmTapperKind='normal'|'heavy';
export type FarmWoodCycleMode='manual'|FarmTapperKind;
export interface FarmWoodDef {
 name:string;seed:string;price:number;level:number;output:string;minutes:number;
 growthMs:number;stagesMs:readonly number[];manualTool:'axe'|'scythe';tapperAllowed:boolean;tapperMode:'independent'|'shared_cycle'|'none';source:'coins'|'exchange';
 manualOutput:string;manualCount:number;manualSap:number;manualCooldownMs:number;
}
const hours=(...values:number[])=>values.map(n=>n*3_600_000);
const legacy={growthMs:21_600_000,stagesMs:hours(0,.5,1.5,3,6),manualTool:'axe' as const,tapperAllowed:true,tapperMode:'independent' as const,source:'coins' as const,manualOutput:'farm_wood',manualCount:3,manualSap:1,manualCooldownMs:20*60_000};
/** No runtime imports. Old four values are retained; new capabilities are explicit rather than inferred from a sprite. */
export const FARM_WOOD_TREES:Record<FarmWoodKind,FarmWoodDef>={
 oak:{...legacy,name:'橡树',seed:'farm_acorn',price:12,level:3,output:'farm_oak_resin',minutes:60},
 maple:{...legacy,name:'枫树',seed:'farm_maple_seed',price:12,level:3,output:'farm_maple_syrup',minutes:80},
 pine:{...legacy,name:'松树',seed:'farm_pine_cone',price:12,level:3,output:'farm_pine_tar',minutes:40},
 mahogany:{...legacy,name:'桃花心木',seed:'farm_mahogany_seed',price:20,level:4,output:'farm_sap',minutes:60,manualOutput:'farm_hardwood',manualCooldownMs:60*60_000},
 mushroom:{...legacy,name:'蘑菇树',seed:'farm_mushroom_tree_seed',price:0,level:5,output:'forage_commonmushroom',minutes:60,growthMs:28_800_000,stagesMs:hours(0,2/3,2,4,8),manualTool:'scythe',tapperMode:'shared_cycle',source:'exchange',manualOutput:'forage_commonmushroom',manualCount:1,manualSap:0,manualCooldownMs:60*60_000},
 mystic:{...legacy,name:'神秘树',seed:'farm_mystic_seed',price:0,level:9,output:'farm_mystic_syrup',minutes:120,growthMs:43_200_000,stagesMs:hours(0,1,3,6,12),source:'exchange',manualOutput:'farm_hardwood',manualCooldownMs:120*60_000},
 green_rain:{...legacy,name:'绿雨苔树',seed:'farm_green_rain_seed',price:0,level:5,output:'farm_sap',minutes:0,tapperAllowed:false,tapperMode:'none',source:'exchange',manualCooldownMs:30*60_000},
 fern:{...legacy,name:'蕨树',seed:'farm_fern_tree_seed',price:0,level:5,output:'forage_fiddlehead',minutes:40,manualTool:'scythe',tapperMode:'shared_cycle',source:'exchange',manualOutput:'forage_fiddlehead',manualCount:2,manualSap:0,manualCooldownMs:60*60_000},
};
export const FARM_SPECIAL_WOOD_KINDS:readonly FarmSpecialWoodKind[]=['mushroom','mystic','green_rain','fern'];
export const FARM_SPECIAL_WOOD_RULES={seedReadyMs:6*3_600_000,spreadMs:24*3_600_000,spreadMax:2,spreadParentMax:16,spreadRadius:3,mossRadius:3,mossBoost:1.5,mossCount:2,moveIntentMs:5*60_000,maxSeedQuantity:5,maxCraftQuantity:20} as const;
export const FARM_MYSTIC_TRIAL_ITEMS=['farm_oak_resin','farm_pine_tar','farm_maple_syrup','farm_hardwood'] as const;
export type FarmMysticTrialItem=typeof FARM_MYSTIC_TRIAL_ITEMS[number];
export const FARM_MYSTIC_TRIAL={level:9,perItem:3,items:FARM_MYSTIC_TRIAL_ITEMS} as const;
export interface FarmSpecialWoodSeed {kind:FarmSpecialWoodKind;id:string;name:string;level:number;input:Record<string,number>;output:string;count:1;requiresTrial?:boolean}
export const FARM_SPECIAL_WOOD_SEEDS:readonly FarmSpecialWoodSeed[]=[
 {kind:'mushroom',id:'farm_mushroom_tree_seed',name:'蘑菇树种',level:5,input:{forage_commonmushroom:5,farm_hardwood:2},output:'farm_mushroom_tree_seed',count:1},
 {kind:'green_rain',id:'farm_green_rain_seed',name:'绿雨苔树种',level:5,input:{farm_acorn:2,farm_maple_seed:2,farm_fiber:10,farm_sap:3},output:'farm_green_rain_seed',count:1},
 {kind:'fern',id:'farm_fern_tree_seed',name:'蕨树种',level:5,input:{farm_pine_cone:2,farm_fiber:10,farm_sap:3},output:'farm_fern_tree_seed',count:1},
 {kind:'mystic',id:'farm_mystic_seed',name:'神秘树种',level:9,input:{farm_acorn:5,farm_maple_seed:5,farm_pine_cone:5,farm_mahogany_seed:5},output:'farm_mystic_seed',count:1,requiresTrial:true},
];
export interface FarmSpecialWoodRecipe {id:string;name:string;shop:'machines'|'seeds'|'kitchen';level:number;input:Record<string,number>;output:string;count:number}
export const FARM_SPECIAL_WOOD_RECIPES:readonly FarmSpecialWoodRecipe[]=[FARM_MUSHROOM_GARDEN_RECIPE,
 {id:'red_mushroom_tree_fertilizer',name:'红菇育林肥',shop:'machines',level:5,input:{forage_redmushroom:2,farm_fiber:5},output:'farm_tree_fertilizer',count:2},
 {id:'moss_pine_speed_gro',name:'苔藓生长肥',shop:'machines',level:5,input:{farm_moss:5,farm_pine_tar:1},output:'farm_deluxe_speed_gro',count:5},
 {id:'mystic_hyper_speed_gro',name:'神秘糖浆强效肥',shop:'machines',level:9,input:{farm_mystic_syrup:1,farm_moss:5,farm_sap:6},output:'farm_hyper_speed_gro',count:5},
 {id:'moss_broccoli',name:'苔藓配育西兰花种',shop:'seeds',level:5,input:{farm_moss:5},output:'seed_broccoli',count:2},
 {id:'purple_mushroom_rice',name:'紫菇菜饭',shop:'kitchen',level:5,input:{forage_purplemushroom:1,forage_commonmushroom:1,farm_rice:1},output:'farm_rice_bowl',count:2},
 {id:'fiddlehead_garlic',name:'蒜香蕨菜',shop:'kitchen',level:5,input:{forage_fiddlehead:1,crop_garlic:1,farm_oil:1},output:'farm_garlic_greens',count:2},
 {id:'mystic_sweet_bread',name:'神秘糖浆甜面包',shop:'kitchen',level:9,input:{farm_mystic_syrup:1,farm_bread:1},output:'farm_sweet_bread',count:3},
];
export const FARM_SPECIAL_WOOD_COOKING=FARM_SPECIAL_WOOD_RECIPES.filter(r=>r.shop==='kitchen');
export const FARM_SPECIAL_WOOD_MACHINE_RECIPES:readonly FarmMachineRecipe[]=[
 {id:'dehydrate_purplemushroom',machine:'dehydrator',inputs:farmMushroomQualityItems('forage_purplemushroom'),inputCount:5,output:'farm_dried_purplemushroom',outputCount:1,minutes:15,label:'紫菇干燥',product:{id:'farm_dried_purplemushroom',name:'紫蘑菇干',cat:'food',food:35,desc:'5份同品质紫菇制成，恢复35饱腹，可丰收分享。',how:'干燥机 · 紫蘑菇'}},
 {id:'preserve_purplemushroom',machine:'preserves_jar',inputs:farmMushroomQualityItems('forage_purplemushroom'),inputCount:1,output:'farm_pickle_purplemushroom',outputCount:2,minutes:5,label:'腌紫蘑菇',product:{id:'farm_pickle_purplemushroom',name:'腌紫蘑菇',cat:'food',food:22,desc:'任一品质紫菇腌制，恢复22饱腹，可丰收分享。',how:'腌制罐 · 紫蘑菇'}},
 {id:'preserve_fiddlehead',machine:'preserves_jar',inputs:['forage_fiddlehead'],inputCount:1,output:'farm_pickle_fiddlehead',outputCount:2,minutes:5,label:'腌蕨菜',product:{id:'farm_pickle_fiddlehead',name:'腌蕨菜',cat:'food',food:22,desc:'树产蕨菜腌制，恢复22饱腹，可丰收分享。',how:'腌制罐 · 蕨菜'}},
 {id:'juice_fiddlehead',machine:'juicer',inputs:['forage_fiddlehead'],inputCount:1,output:'farm_juice_fiddlehead',outputCount:2,minutes:10,label:'蕨菜饮',product:{id:'farm_juice_fiddlehead',name:'蕨菜饮',cat:'food',food:26,desc:'树产蕨菜制成的无酒精饮品，恢复26饱腹，可丰收分享。',how:'饮品加工机 · 蕨菜'}},
];
export const farmWoodSharedCycle=(kind:FarmWoodKind)=>kind==='mushroom'||kind==='fern';
export const farmWoodCanShake=(kind:FarmWoodKind)=>kind!=='mushroom'&&kind!=='mystic';
export const farmWoodCanSpread=(kind:FarmWoodKind)=>kind!=='mystic';
export const farmWoodMossRequired=(kind:FarmWoodKind):number|null=>kind==='green_rain'?60*60_000:kind==='oak'||kind==='maple'||kind==='pine'?90*60_000:null;
export function farmSpecialCyclePlan(kind:FarmWoodKind,sequence:number,mode:FarmWoodCycleMode):{output:string;count:number;minutes:number}|null{
 if(kind==='mushroom'){const order=['forage_commonmushroom','forage_commonmushroom','forage_redmushroom','forage_commonmushroom','forage_purplemushroom'];return {output:order[((Math.floor(sequence)%5)+5)%5],count:1,minutes:60};}
 return kind==='fern'?{output:'forage_fiddlehead',count:mode==='manual'?2:1,minutes:mode==='manual'?60:mode==='normal'?40:20}:null;
}
export function farmSpecialWoodlandItems():ItemDef[]{return [
 ...FARM_SPECIAL_WOOD_SEEDS.map(s=>({id:s.output,name:s.name,cat:'mat' as const,desc:`种在本人露天菜园，${FARM_WOOD_TREES[s.kind].growthMs/3_600_000}小时成熟；原树可保状态移植。${s.requiresTrial?'需完成永久神秘育林试验。':''}`,how:`育苗柜 · 农耕${s.level}级材料交换`})),
 {id:'forage_redmushroom',name:'红蘑菇',cat:'mat',desc:'不可食用的育林材料；2份红菇与5份纤维制作2份育林肥。',how:'私人蘑菇树 · 第3批'},
 {id:'forage_purplemushroom',name:'紫蘑菇',cat:'food',food:16,desc:'普通品质树产紫菇，恢复16饱腹，可做菜饭、腌制与干燥。',how:'私人蘑菇树 · 第5批'},
 {id:'forage_fiddlehead',name:'蕨菜',cat:'food',food:8,desc:'私人蕨树产物，恢复8饱腹，可做蒜香时蔬、腌制与饮品；不是新田作种子。',how:'私人蕨树 · 镰刀或采集器'},
 {id:'farm_moss',name:'苔藓',cat:'mat',desc:'成熟橡枫松或绿雨苔树长出的园艺材料，可作生长肥和配育种源；不能食用。',how:'成熟合格育林树 · 镰刀收苔'},
 {id:'farm_mystic_syrup',name:'神秘糖浆',cat:'food',food:20,desc:'神秘树采集器产物，恢复20饱腹；可做强效肥或甜面包，不加移动速度。',how:'私人神秘树 · 普通120分钟或重型60分钟'},
];}
/** Static legacy inventory factory: importing geometry directly cannot execute an uninitialized catalogue. */
export function farmWoodlandItems():ItemDef[]{return [
 ...Object.values(FARM_WOOD_TREES).filter(d=>d.source==='coins').map(d=>({id:d.seed,name:d.name==='橡树'?'橡子':d.name==='松树'?'松果':d.name==='桃花心木'?'桃花心木种':'枫树种',cat:'mat' as const,desc:`种在本人菜园未耕空地，6小时长成${d.name}；不用浇水，幼树周围留空。`,how:`育苗铺 · 农耕${d.level}级 · ${d.price}币`})),
 {id:'farm_tree_fertilizer',name:'育林肥',cat:'mat',desc:'给自己已种且未成熟的育林幼树使用；之后剩余成长速度翻倍，不作用果树、茶丛或校园公共树。',how:'农机园艺店 · 农耕4级'},
 {id:'farm_tapper',name:'采集器',cat:'tool',desc:'挂在允许采集的成熟树上，存一批后手动领取；设备可完整卸回，特殊树按当前批次规则处理。',how:'农机园艺店 · 农耕4级合成'},
 {id:'farm_heavy_tapper',name:'重型采集器',cat:'tool',desc:'多数树产液时间减半；蘑菇树固定60分钟，蘑菇与蕨树装卸保当前批。',how:'农机园艺店 · 农耕9级合成'},
 {id:'farm_pine_tar',name:'松焦油',cat:'mat',desc:'私人松树采集器获得，不可食；可替代金属材料制作高级生长肥。',how:'私人松树 · 普通40分钟，重型20分钟'},
 {id:'farm_oak_resin',name:'橡树树脂',cat:'mat',desc:'私人橡树采集器获得，不可食；配树液制作品质肥。',how:'私人橡树 · 普通60分钟，重型30分钟'},
 {id:'farm_maple_syrup',name:'枫糖浆',cat:'food',food:16,desc:'私人枫树产的食用糖浆，恢复16饱腹，可做枫糖面包或分享。',how:'私人枫树 · 普通80分钟，重型40分钟'},
 {id:'farm_maple_bread',name:'枫糖面包',cat:'food',food:24,desc:'小面包配枫糖浆烤制，恢复24饱腹，可丰收分享。',how:'丰收加工坊 · 枫糖浆与小面包'},
];}
