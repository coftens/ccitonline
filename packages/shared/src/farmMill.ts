import type {ItemDef} from './play';
import {farmCropBase,type FarmStack} from './farmProgression';

/** One physical campus mill, separate input/output stores and one explicit mixed-input batch per account. */
export const FARM_MILL={name:'丰收磨坊',x:499,y:130,reach:5,inputSlots:36,outputSlots:36,stackMax:999,batchMs:15*60_000} as const;
export const FARM_MILL_RECIPES={
  crop_wheat:{name:'小麦磨粉',output:'farm_flour',ratio:1},
  crop_rice:{name:'稻谷碾米',output:'farm_rice',ratio:1},
  crop_beet:{name:'甜菜制糖',output:'farm_sugar',ratio:3},
} as const;
export const farmMillInputAllowed=(item:unknown):item is string=>typeof item==='string'&&Object.hasOwn(FARM_MILL_RECIPES,farmCropBase(item)??'');
export function farmMillPack(stacks:(FarmStack|null)[],capacity:number):(FarmStack|null)[]|null{
  const counts=new Map<string,number>();
  for(const s of stacks){if(!s)continue;if(typeof s.item!=='string'||!s.item||!Number.isSafeInteger(s.count)||s.count<=0)return null;const n=(counts.get(s.item)??0)+s.count;if(!Number.isSafeInteger(n))return null;counts.set(s.item,n);}
  const packed:(FarmStack|null)[]=[];
  for(const[item,total]of counts){let left=total;while(left>0){if(packed.length>=capacity)return null;const count=Math.min(left,FARM_MILL.stackMax);packed.push({item,count});left-=count;}}
  while(packed.length<capacity)packed.push(null);return packed;
}
export interface FarmMillPlan {inputs:FarmStack[];outputs:FarmStack[];fits:boolean;reason?:string}
/** Same preview and authoritative batch arithmetic; input quality is consumed exactly, products are ordinary. */
export function farmMillPlan(input:(FarmStack|null)[],output:(FarmStack|null)[]):FarmMillPlan{
  const packed=farmMillPack(input,FARM_MILL.inputSlots),empty:FarmMillPlan={inputs:[],outputs:[],fits:false,reason:'先投入小麦、稻谷或甜菜'};
  if(!packed)return {...empty,reason:'输入仓数据超出容量'};
  const inputs=packed.filter((s):s is FarmStack=>!!s);if(!inputs.length)return empty;
  if(inputs.some(s=>!farmMillInputAllowed(s.item)))return {...empty,reason:'磨坊只接受小麦、稻谷和甜菜'};
  const outputs=farmMillPack(inputs.map(s=>{const recipe=FARM_MILL_RECIPES[farmCropBase(s.item)! as keyof typeof FARM_MILL_RECIPES];return {item:recipe.output,count:s.count*recipe.ratio};}),FARM_MILL.outputSlots);
  if(!outputs)return {inputs,outputs:[],fits:false,reason:'这批成品超过36格，请减少输入数量'};
  const items=outputs.filter((s):s is FarmStack=>!!s),fits=!!farmMillPack([...output,...items],FARM_MILL.outputSlots);
  return {inputs,outputs:items,fits,...(!fits?{reason:'成品仓放不下本批全部产物，先领取成品或减少输入'}:{})};
}
export interface FarmMillBatch {id:string;inputs:FarmStack[];outputs:FarmStack[];startedAt:number;readyAt:number}
export type FarmMillMsg={t:'farmMill';op:'state';rid?:string}|{t:'farmMill';op:'deposit'|'withdraw-input'|'collect';item:string;quantity:number;rid:string}|{t:'farmMill';op:'start';rid:string};
export interface FarmMillEffect {kind:'deposit'|'withdraw-input'|'start'|'collect';item?:string;count?:number}
export interface FarmMillState {t:'farmMill';acct:number|null;at:number;input:(FarmStack|null)[];output:(FarmStack|null)[];batch:FarmMillBatch|null;rid?:string;accepted?:boolean;reason?:string;effect?:FarmMillEffect}
export function farmMillItems():ItemDef[]{return [
  {id:'farm_rice',name:'大米',cat:'mat',desc:'自种稻谷碾成的大米，可烹制田园菜饭。',how:'丰收磨坊 · 1稻谷碾1米'},
  {id:'farm_sugar',name:'砂糖',cat:'mat',desc:'甜菜制成的料理用糖，可制作甜面包。',how:'丰收磨坊 · 1甜菜制3糖'},
  {id:'farm_rice_bowl',name:'田园菜饭',cat:'food',food:24,desc:'米饭拌入自种四季豆，食用恢复24饱腹，也可丰收分享。',how:'丰收加工坊制作'},
  {id:'farm_sweet_bread',name:'甜面包',cat:'food',food:28,desc:'自磨面粉配甜菜糖烤成，食用恢复28饱腹，也可丰收分享。',how:'丰收加工坊制作'},
];}
