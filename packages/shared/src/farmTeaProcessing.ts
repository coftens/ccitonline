import type {FarmMachineRecipe} from './farmMachineRecipes';

/** Tea remains an ordinary leaf: no crop alias or invented quality variants. */
export const FARM_TEA_PROCESSING_RECIPES:readonly FarmMachineRecipe[]=[{
 id:'preserve_tea_leaf',machine:'preserves_jar',inputs:['farm_tea_leaf'],inputCount:1,
 output:'farm_pickle_tea_leaf',outputCount:2,minutes:5,label:'腌制茶叶',
 product:{id:'farm_pickle_tea_leaf',name:'腌茶叶',cat:'food',food:22,
  desc:'1份普通茶叶腌成2份小菜，食用恢复22饱腹，可放入丰收分享篮。',how:'腌制罐 · 普通茶叶'},
}];
