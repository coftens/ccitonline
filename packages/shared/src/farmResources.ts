import type {ItemDef} from './play';

export type FarmResourceKind='solar_panel'|'lightning_rod'|'crystalarium';
export type FarmResourceStatus='empty'|'waiting'|'working'|'ready';
export const FARM_RESOURCE_KINDS:readonly FarmResourceKind[]=['solar_panel','lightning_rod','crystalarium'];
export const farmIsResourceFacility=(kind:unknown):kind is FarmResourceKind=>typeof kind==='string'&&FARM_RESOURCE_KINDS.includes(kind as FarmResourceKind);
export const FARM_RESOURCE_RULES={solarMs:180*60_000,solarStartHour:8,solarEndHour:16,lightningHour:12,lightningMs:60*60_000,crystalMs:40*60_000,quartzLevel:3,quartzPrice:6,maxQuantity:20} as const;
export interface FarmResourceState {
 status:FarmResourceStatus;batchId:string;sample:'farm_quartz'|null;output:'farm_quartz'|'farm_battery_pack';count:1;
 /** Solar includes all known night/rain pauses; nextChangeAt bounds any client-side progress interpolation. */
 progressMs:number;requiredMs:number;readyAt:number|null;nextChangeAt:number|null;at:number;
}
export interface FarmResourceAppearance {status:FarmResourceStatus}
export function farmResourcePlacementProblem(kind:unknown,space:'field'|'greenhouse'):string|null{if(kind==='harvester_hut'&&space!=='field')return '收获小站只能放在本人露天菜园';if(kind==='magma_bed'&&space!=='greenhouse')return '温育菌床只能放在本人已修复的温室内';return (kind==='solar_panel'||kind==='lightning_rod'||kind==='mushroom_log'||kind==='truffle_shelter')&&space!=='field'?kind==='truffle_shelter'?'采菌小棚只能放在自己的露天菜园':kind==='mushroom_log'?'蘑菇木只能放在自己的露天菜园':'太阳能板和避雷针只能放在自己的露天菜园':null;}

export type FarmResourceRecipeId='quartz_sprinkler'|'battery_sprinkler'|'hardwood_tapper'|'hardwood_oil_maker';
export interface FarmResourceRecipe {id:FarmResourceRecipeId;name:string;target:string;level:number;coins:number;input:Record<string,number>;output:string;count:1}
export const FARM_RESOURCE_RECIPES:readonly FarmResourceRecipe[]=[
 {id:'quartz_sprinkler',name:'精石英装配',target:'sprinkler_plus',level:6,coins:45,input:{farm_iron_bar:1,farm_gold_bar:1,farm_refined_quartz:1},output:'farm_sprinkler_plus',count:1},
 {id:'battery_sprinkler',name:'储能装配',target:'sprinkler_iridium',level:9,coins:90,input:{farm_gold_bar:1,farm_iridium_bar:1,farm_battery_pack:1},output:'farm_sprinkler_iridium',count:1},
 {id:'hardwood_tapper',name:'硬木装配',target:'heavy_tapper',level:9,coins:0,input:{farm_tapper:1,farm_hardwood:10,farm_iron_bar:2},output:'farm_heavy_tapper',count:1},
 {id:'hardwood_oil_maker',name:'硬木装配',target:'oil_maker',level:4,coins:50,input:{farm_wood:10,farm_hardwood:5,farm_iron_bar:1},output:'farm_oil_maker',count:1},
];
export const FARM_RESOURCE_RECIPE_BY_ID:Record<string,FarmResourceRecipe>=Object.fromEntries(FARM_RESOURCE_RECIPES.map(r=>[r.id,r]));
export const farmExactResourceInputs=(actual:Record<string,number>|null|undefined,expected:unknown):boolean=>!!actual&&!!expected&&typeof expected==='object'&&!Array.isArray(expected)&&Object.keys(actual).length===Object.keys(expected).length&&Object.entries(actual).every(([id,n])=>Object.hasOwn(expected,id)&&(expected as Record<string,unknown>)[id]===n);
export const FARM_QUARTZ_REFINING={id:'quartz',name:'精炼石英',level:3,input:{farm_quartz:1,farm_coal:1},output:'farm_refined_quartz',count:1,maxQuantity:20} as const;
export type FarmResourceMsg=
 | {t:'farm';op:'resource-craft';recipe:FarmResourceRecipeId;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'resource-insert';id:string;c:number;r:number;item:'farm_quartz';expectedBatchId:string;rid:string}
 | {t:'farm';op:'resource-collect';id:string;c:number;r:number;expectedBatchId:string;rid:string}
 | {t:'farm';op:'resource-pick';id:string;c:number;r:number;expectedBatchId:string;mode:'discard'|'collect';rid:string};
export function farmResourceItems():ItemDef[]{return [
 {id:'farm_hardwood',name:'硬木',cat:'mat',desc:'私人桃花心木修枝取得的坚韧木料，可装配重型采集器和榨油机。',how:'私人桃花心木 · 每次3份 · 60分钟恢复'},
 {id:'farm_quartz',name:'石英',cat:'mat',desc:'普通矿物样本，和煤一起精炼；也可放入晶种机持续复制。',how:'农具工坊3级6币 · 石英晶种机'},
 {id:'farm_refined_quartz',name:'精炼石英',cat:'mat',desc:'1份石英与1份煤精炼而成，可装配喷灌和园艺能源设备。',how:'农具工坊 · 3级 · 石英与煤'},
 {id:'farm_battery_pack',name:'蓄电池组',cat:'mat',desc:'园艺设备用储能电池组，可装配铱制喷灌器和晶种机；不同于超市5号电池。',how:'个人太阳能板 · 避雷针'},
 ];}
