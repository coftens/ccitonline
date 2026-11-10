/** Campus fantasy horticulture, not a Stardew Valley machine or real mushroom-growing recipe. */
export const FARM_MAGMA_BED_RULES={level:8,maxBeds:2,minutes:120,durationMs:120*60_000,output:'forage_magmacap',count:2,materials:{farm_hardwood:8,farm_stone:10,farm_iron_bar:2,farm_refined_quartz:2}} as const;
export const FARM_MAGMA_CAP='forage_magmacap' as const;
export const FARM_MAGMA_CAP_QUALITIES=[FARM_MAGMA_CAP,FARM_MAGMA_CAP+'_silver',FARM_MAGMA_CAP+'_gold',FARM_MAGMA_CAP+'_iridium'] as const;
export interface FarmMagmaBedBatch {id:string;inputs:Record<string,number>;startedAt:number;readyAt:number;output:typeof FARM_MAGMA_CAP;count:2}
export interface FarmMagmaBedState {revision:number;status:'empty'|'working'|'ready';at:number;batch:FarmMagmaBedBatch|null}
export interface FarmMagmaBedAppearance {status:FarmMagmaBedState['status']}
export type FarmMagmaBedMsg=
 | {t:'farm';op:'magma-bed-start';id:string;c:number;r:number;expectedRevision:number;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'magma-bed-collect';id:string;c:number;r:number;expectedRevision:number;expectedBatchId:string;rid:string}
 | {t:'farm';op:'magma-bed-pick';id:string;c:number;r:number;expectedRevision:number;discardBatchId?:string;rid:string};
const variants=(base:string)=>[base,base+'_silver',base+'_gold',base+'_iridium'];
/** Default preview consumes ordinary first; explicit selection never silently falls back to a different quality. */
export function farmMagmaBedInputPlan(stock:Readonly<Record<string,number>>,selection?:{red:string;purple:string}):Record<string,number>|null{
 const choose=(base:string,selected?:string)=>{const ids=variants(base);return selected!==undefined?ids.includes(selected)&&(stock[selected]??0)>=1?selected:null:ids.find(id=>(stock[id]??0)>=1)??null;};
 const red=choose('forage_redmushroom',selection?.red),purple=choose('forage_purplemushroom',selection?.purple);
 return red&&purple&&(stock.farm_wood??0)>=2&&(stock.farm_coal??0)>=1?{[red]:1,[purple]:1,farm_wood:2,farm_coal:1}:null;
}
/** Four exact stacks and fixed counts; inputs are simultaneous ingredients, never machine alternatives. */
export function farmMagmaBedInputsValid(value:unknown):value is Record<string,number>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;const inputs=value as Record<string,unknown>,keys=Object.keys(inputs);
 return keys.length===4&&inputs.farm_wood===2&&inputs.farm_coal===1&&keys.filter(id=>variants('forage_redmushroom').includes(id)&&inputs[id]===1).length===1&&keys.filter(id=>variants('forage_purplemushroom').includes(id)&&inputs[id]===1).length===1;
}
export const farmMagmaBedCapacityProblem=(facilities:readonly {kind:string}[])=>facilities.filter(f=>f.kind==='magma_bed').length>=FARM_MAGMA_BED_RULES.maxBeds?'本人温室最多放两台温育菌床':null;
