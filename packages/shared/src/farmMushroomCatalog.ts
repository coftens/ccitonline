import type {ItemDef} from './play';
import type {FarmMachineRecipe} from './farmMachineRecipes';

export const FARM_MUSHROOM_BASES=['forage_commonmushroom','forage_redmushroom','forage_purplemushroom','forage_morel','forage_chanterelle'] as const;
export type FarmMushroomBase=typeof FARM_MUSHROOM_BASES[number];
/** These resource qualities are not plant/crop definitions or a new sowing source. */
export const FARM_RESOURCE_QUALITY_BASES=['forage_redmushroom','forage_purplemushroom','forage_morel','forage_chanterelle','forage_magmacap'] as const;
export const FARM_EDIBLE_MUSHROOM_BASES=['forage_commonmushroom','forage_purplemushroom','forage_morel','forage_chanterelle','forage_magmacap'] as const;
export const FARM_MUSHROOM_NAMES:Record<FarmMushroomBase|'forage_magmacap',string>={forage_commonmushroom:'普通蘑菇',forage_redmushroom:'红蘑菇',forage_purplemushroom:'紫蘑菇',forage_morel:'羊肚菌',forage_chanterelle:'鸡油菌',forage_magmacap:'熔岩菇'};
export const farmMushroomQualityItems=(base:string)=>[base,base+'_silver',base+'_gold',base+'_iridium'];
export function farmMushroomItems():ItemDef[]{
 const items:ItemDef[]=[];
 for(const base of FARM_RESOURCE_QUALITY_BASES)for(const [i,suffix]of ['','_silver','_gold','_iridium'].entries()){
  if(!i&&(base==='forage_redmushroom'||base==='forage_purplemushroom'))continue;
  const food=base==='forage_redmushroom'?0:base==='forage_morel'?12:16;
  items.push({id:base+suffix,name:['','银星','金星','铱星'][i]+FARM_MUSHROOM_NAMES[base],cat:food?'food':'mat',...(food?{food}:{}),desc:base==='forage_magmacap'?`温育菌床的幻想园艺产物，食用恢复16饱腹，可腌制或同品质干燥。${i?'品质兼容物品，当前菌床只产普通品质。':'当前来源只产普通品质。'}`:food?`蘑菇木收成，食用恢复${food}饱腹，可腌制、同品质干燥或做菌菇料理。`:'不可食用，不可腌制或干燥；可配制育林肥或四菌园艺肥。',how:base==='forage_magmacap'?'本人温室 · 温育菌床 · 120分钟一批':'本人蘑菇木 · 成熟时邻树与苔藓影响品质'});
 }
 items.push({id:'farm_fried_mushroom',name:'香煎双菇',cat:'food',food:30,desc:'自种蘑菇配食用油，食用恢复30饱腹，也可放入丰收分享篮。',how:'丰收加工坊 · 普通蘑菇、羊肚菌与食用油'});
 return items;
}
export const FARM_MUSHROOM_MACHINE_RECIPES:readonly FarmMachineRecipe[]=['morel','chanterelle','magmacap'].flatMap(kind=>[
 {id:`preserve_${kind}`,machine:'preserves_jar' as const,inputs:farmMushroomQualityItems('forage_'+kind),inputCount:1,output:`farm_pickle_${kind}`,outputCount:2,minutes:5,label:'腌制菌菇',product:{id:`farm_pickle_${kind}`,name:'腌'+FARM_MUSHROOM_NAMES[('forage_'+kind) as keyof typeof FARM_MUSHROOM_NAMES],cat:'food' as const,food:22,desc:'菌菇腌制小菜，食用恢复22饱腹，可丰收分享。',how:'腌制罐 · 任一单独品质菌菇'}},
 {id:`dehydrate_${kind}`,machine:'dehydrator' as const,inputs:farmMushroomQualityItems('forage_'+kind),inputCount:5,output:`farm_dried_${kind}`,outputCount:1,minutes:15,label:'同品质菌菇干燥',product:{id:`farm_dried_${kind}`,name:FARM_MUSHROOM_NAMES[('forage_'+kind) as keyof typeof FARM_MUSHROOM_NAMES]+'干',cat:'food' as const,food:35,desc:'5份同种同品质菌菇制成，食用恢复35饱腹，可做汤饭或丰收分享。',how:'干燥机 · 5份同种同品质菌菇'}},
]);
export const FARM_MUSHROOM_COOKING=[
 {id:'fried_mushroom',name:'香煎双菇',input:{forage_commonmushroom:1,forage_morel:1,farm_oil:1},output:'farm_fried_mushroom',count:2},
 {id:'chanterelle_rice',name:'鸡油菌菜饭',input:{forage_chanterelle:2,farm_rice:1},output:'farm_rice_bowl',count:2},
 ...Object.entries({wild_commonmushroom:'普通菇干汤饭',purplemushroom:'紫菇干汤饭',morel:'羊肚菌干汤饭',chanterelle:'鸡油菌干汤饭',magmacap:'熔岩菇干汤饭'}).map(([kind,name])=>({id:'dried_mushroom_rice_'+kind,name,input:{['farm_dried_'+kind]:1,farm_rice:1},output:'farm_rice_bowl',count:3})),
];
export const FARM_MUSHROOM_GARDEN_RECIPE={id:'four_mushroom_speed_gro',name:'四菌园艺配育',shop:'machines' as const,level:4,input:{forage_redmushroom:1,forage_purplemushroom:1,forage_morel:1,forage_chanterelle:1},output:'farm_deluxe_speed_gro',count:3};
