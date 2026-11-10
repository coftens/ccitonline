/** Campus byproduct recipes: fixed campus minutes, independent of generic single-output machines. */
import type {ItemDef} from './play';
export type FarmByproductKind='soy_processor'|'compost_bin';
export interface FarmByproductRecipe {id:string;kind:FarmByproductKind;name:string;input:Record<string,number>;outputs:Record<string,number>;minutes:number}
export const FARM_BYPRODUCT_RECIPES:readonly FarmByproductRecipe[]=[
 {id:'soy_milk',kind:'soy_processor',name:'磨制豆浆',input:{crop_soybean:2},outputs:{farm_soymilk:2,farm_okara:1},minutes:10},
 {id:'soy_tofu',kind:'soy_processor',name:'压制豆腐',input:{farm_soymilk:2},outputs:{farm_tofu:2},minutes:5},
 {id:'compost',kind:'compost_bin',name:'发酵堆肥',input:{farm_straw:2,farm_okara:2},outputs:{farm_fertilizer:1},minutes:20},
 {id:'aquatic_compost',kind:'compost_bin',name:'水草堆肥',input:{junk_algae:2,farm_sap:1},outputs:{farm_fertilizer:1},minutes:20},
];
export const farmIsByproductFacility=(kind:unknown):kind is FarmByproductKind=>kind==='soy_processor'||kind==='compost_bin';
export const farmByproductRecipe=(id:unknown)=>typeof id==='string'?FARM_BYPRODUCT_RECIPES.find(r=>r.id===id)??null:null;
export const farmSoybeanItems=['crop_soybean','crop_soybean_silver','crop_soybean_gold','crop_soybean_iridium'] as const;
export function farmByproductInputPlan(recipe:FarmByproductRecipe,stock:Readonly<Record<string,number>>,selected?:string):Record<string,number>|null{
 const input={...recipe.input};
 if(recipe.id==='soy_milk'){
  const item=selected===undefined?farmSoybeanItems.find(i=>Number.isSafeInteger(stock[i])&&stock[i]>=2):farmSoybeanItems.find(i=>i===selected);
  if(!item)return null;delete input.crop_soybean;input[item]=2;
 }
 return Object.entries(input).every(([id,n])=>Number.isSafeInteger(stock[id])&&stock[id]>=n)?input:null;
}
export function farmByproductInputsValid(recipe:FarmByproductRecipe,value:unknown):value is Record<string,number>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const input=value as Record<string,number>,keys=Object.keys(input);
 if(recipe.id==='soy_milk')return keys.length===1&&(farmSoybeanItems as readonly string[]).includes(keys[0])&&input[keys[0]]===2;
 return keys.length===Object.keys(recipe.input).length&&Object.entries(recipe.input).every(([id,n])=>Object.hasOwn(input,id)&&input[id]===n);
}
export function farmByproductRecipeForItem(kind:FarmByproductKind,item:string){return FARM_BYPRODUCT_RECIPES.find(r=>r.kind===kind&&(Object.hasOwn(r.input,item)||r.id==='soy_milk'&&(farmSoybeanItems as readonly string[]).includes(item)))??null;}
export interface FarmByproductBatch {id:string;recipe:string;inputs:Record<string,number>;outputs:Record<string,number>;startedAt:number;readyAt:number}
export interface FarmByproductState {revision:number;at:number;status:'empty'|'working'|'ready';batch:FarmByproductBatch|null}
export type FarmByproductMsg=
 | {t:'farm';op:'byproduct-start';id:string;c:number;r:number;recipe:string;expectedInputs:Record<string,number>;expectedRevision:number;rid:string}
 | {t:'farm';op:'byproduct-collect';id:string;c:number;r:number;expectedBatchId:string;expectedRevision:number;rid:string}
 | {t:'farm';op:'byproduct-pick';id:string;c:number;r:number;expectedRevision:number;rid:string};
export const FARM_BYPRODUCT_ITEMS:ItemDef[]=[
 {id:'farm_soymilk',name:'自种豆浆',cat:'food',food:16,desc:'黄豆磨成的热豆浆；可饮用、分享或放回豆制机压成豆腐。',how:'豆制机 · 同品质黄豆2 → 豆浆2与豆渣1'},
 {id:'farm_tofu',name:'自制豆腐',cat:'mat',desc:'可制作豆腐菜饭，或交食堂豆制品补货单。',how:'豆制机 · 自种豆浆2 → 豆腐2'},
 {id:'farm_okara',name:'豆渣',cat:'mat',desc:'配面粉做豆渣饼，或与小麦秸秆放入堆肥箱回田。',how:'豆制机磨豆浆的副产物'},
 {id:'farm_straw',name:'小麦秸秆',cat:'mat',desc:'秸秆2和豆渣2放入堆肥箱，20分钟得现有生长堆肥1。',how:'主人每收一株小麦得1份；自动收获进小站仓'},
 {id:'farm_sunflower_material',name:'向日葵花材',cat:'mat',desc:'两份花材可在园艺店配成一份插花。',how:'主人每收一株向日葵得1份'},
 {id:'farm_flower_arrangement',name:'向日葵插花',cat:'mat',desc:'摆进校园野餐花瓶，点亮同学们的休息角；收起时原件退还。',how:'农机园艺店 · 向日葵花材2'},
 {id:'farm_tofu_rice',name:'豆腐菜饭',cat:'food',food:30,desc:'用自制豆腐与自磨米做成，恢复30饱腹，可丰收分享。',how:'丰收加工坊制作'},
 {id:'farm_okara_pancake',name:'豆渣饼',cat:'food',food:22,desc:'豆渣配面粉烤成，恢复22饱腹，可丰收分享。',how:'丰收加工坊制作'},
];
