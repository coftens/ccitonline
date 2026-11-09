import type {ItemDef} from './play';
import type {FarmDecorationKind,FarmFloorKind,FarmHatItem,FarmFenceKind} from './farmDecorations';

interface DecorationDefinition {name:string;item:string;level:number;input:Record<string,number>;count:number;desc:string}
export const FARM_DECORATIONS:Record<FarmDecorationKind,DecorationDefinition>={
 fence_wood:{name:'木栅栏',item:'farm_fence_wood',level:0,input:{farm_wood:2},count:1,desc:'自动连接相邻围栏；不腐朽，可完整收回。'},
 fence_stone:{name:'石栅栏',item:'farm_fence_stone',level:2,input:{farm_stone:2},count:1,desc:'石砌围边，自动连接；不改变摘菜规则。'},
 fence_iron:{name:'铁栅栏',item:'farm_fence_iron',level:4,input:{farm_iron_bar:1},count:10,desc:'一批制作10根；连接与回收规则和其他围栏相同。'},
 fence_hardwood:{name:'硬木栅栏',item:'farm_fence_hardwood',level:6,input:{farm_hardwood:1},count:1,desc:'使用可再生硬木的围栏，不腐朽，可完整收回。'},
 gate:{name:'园门',item:'farm_gate',level:0,input:{farm_wood:10},count:1,desc:'自带门柱，可横竖摆放或替换栅栏；相邻同轴两扇组成双门。访客可开，主人可关。'},
 lamp_wood:{name:'木庭院灯',item:'farm_lamp_wood',level:4,input:{farm_wood:10,farm_battery_pack:1},count:1,desc:'夜间照亮附近小径，无运行电费；可完整收回灯柱。'},
 lamp_iron:{name:'铁庭院灯',item:'farm_lamp_iron',level:4,input:{farm_iron_bar:1,farm_battery_pack:1},count:1,desc:'紧凑金属庭院灯，夜间局部照明；不影响作物生长。'},
};
export const FARM_FLOORING:Record<FarmFloorKind,DecorationDefinition>={
 wood:{name:'木地板',item:'farm_floor_wood',level:0,input:{farm_wood:1},count:1,desc:'可在设备脚下铺设，阻止该格新杂物；不增加走速。'},
 stone:{name:'石地板',item:'farm_floor_stone',level:0,input:{farm_stone:1},count:1,desc:'整洁的石质小径；可换材或完整收回，不覆盖耕土。'},
 stepping:{name:'踏脚石',item:'farm_path_stepping',level:0,input:{farm_stone:1},count:1,desc:'保留草地观感的小径；不挡路、不增加走速。'},
};
export const FARM_HATS:Record<FarmHatItem,DecorationDefinition>={
 farm_hat_straw:{name:'草帽',item:'farm_hat_straw',level:1,input:{farm_fiber:8,cloth:1},count:1,desc:'给外星稻草人装扮；当前不是角色可穿戴装备。换戴或收回稻草人时返还。'},
 farm_hat_top:{name:'礼帽',item:'farm_hat_top',level:3,input:{cloth:2,tape:1,farm_coal:1},count:1,desc:'给外星稻草人装扮；当前不是角色可穿戴装备。不改变守田范围。'},
};
export interface FarmDecorationRecipe {id:string;name:string;level:number;input:Record<string,number>;output:string;count:number}
export const FARM_DECORATION_RECIPES:readonly FarmDecorationRecipe[]=[...Object.values(FARM_DECORATIONS),...Object.values(FARM_FLOORING),...Object.values(FARM_HATS)].map(d=>({id:d.item,name:d.name,level:d.level,input:d.input,output:d.item,count:d.count}));
export const farmIsFenceKind=(kind:string):kind is FarmFenceKind=>Object.hasOwn(FARM_DECORATIONS,kind)&&kind.startsWith('fence_');
export const farmIsLampKind=(kind:string)=>kind==='lamp_wood'||kind==='lamp_iron';
export const farmIsHatItem=(item:string):item is FarmHatItem=>Object.hasOwn(FARM_HATS,item);
export const farmDecorationFromItem=(item:string):FarmDecorationKind|null=>(Object.keys(FARM_DECORATIONS) as FarmDecorationKind[]).find(k=>FARM_DECORATIONS[k].item===item)??null;
export const farmFloorFromItem=(item:string):FarmFloorKind|null=>(Object.keys(FARM_FLOORING) as FarmFloorKind[]).find(k=>FARM_FLOORING[k].item===item)??null;
export function farmDecorationItems():ItemDef[]{return FARM_DECORATION_RECIPES.map(d=>({id:d.output,name:d.name,cat:'tool',desc:[...Object.values(FARM_DECORATIONS),...Object.values(FARM_FLOORING),...Object.values(FARM_HATS)].find(x=>x.item===d.output)!.desc,how:`农机园艺店 · 布置 · 农耕${d.level}级制作`}));}

