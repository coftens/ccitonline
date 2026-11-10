export const FARM_FURNACE_RULES={mastery:1000,coal:3,minOutput:5,maxOutput:6} as const;
export const FARM_FURNACE_RECIPES=[
 {id:'copper',name:'铜锭',input:'farm_copper_ore',inputCount:25,output:'farm_copper_bar',minutes:5},
 {id:'iron',name:'铁锭',input:'farm_iron_ore',inputCount:25,output:'farm_iron_bar',minutes:10},
 {id:'gold',name:'金锭',input:'farm_gold_ore',inputCount:25,output:'farm_gold_bar',minutes:15},
 {id:'iridium',name:'铱锭',input:'farm_iridium_ore',inputCount:25,output:'farm_iridium_bar',minutes:20},
 {id:'quartz',name:'精炼石英',input:'farm_quartz',inputCount:5,output:'farm_refined_quartz',minutes:8},
] as const;
export const farmFurnaceRecipe=(id:unknown)=>FARM_FURNACE_RECIPES.find(r=>r.id===id);
export const farmFurnaceForItem=(item:unknown)=>FARM_FURNACE_RECIPES.find(r=>r.input===item);
export const farmFurnaceInputs=(recipe:typeof FARM_FURNACE_RECIPES[number])=>({[recipe.input]:recipe.inputCount,farm_coal:FARM_FURNACE_RULES.coal});
export function farmFurnaceInputsValid(recipe:typeof FARM_FURNACE_RECIPES[number],value:unknown):value is Record<string,number>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===2&&Object.entries(farmFurnaceInputs(recipe)).every(([id,n])=>Object.hasOwn(value,id)&&(value as Record<string,unknown>)[id]===n);}
export interface FarmFurnaceBatch {version:1;id:string;recipe:string;inputs:Record<string,number>;output:string;count:5|6;startedAt:number;readyAt:number}
export interface FarmFurnaceState {revision:number;at:number;status:'empty'|'working'|'ready';batch:FarmFurnaceBatch|null}
export type FarmFurnaceMsg=
 |{t:'farm';op:'furnace-start';id:string;c:number;r:number;recipe:string;expectedInputs:Record<string,number>;expectedRevision:number;rid:string}
 |{t:'farm';op:'furnace-collect';id:string;c:number;r:number;expectedBatchId:string;expectedRevision:number;rid:string}
 |{t:'farm';op:'furnace-pick';id:string;c:number;r:number;expectedRevision:number;rid:string};
