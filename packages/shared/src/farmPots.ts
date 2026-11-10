import type {FarmSeedGroupId} from './farmSeedGroups';
import type {ItemDef} from './play';
import type {FarmPlot} from './farming';
import type {FarmFertilizerKind} from './farmProgression';
import type {FarmTeaView} from './farmTea';
import {farmFieldCell} from './farming';
import {farmGreenhouseFloorCell} from './farmProgression';
export const FARM_POT_RULES={price:8,materials:{farm_stone:10,farm_fiber:3},level:0,half:.55,maxPots:128} as const;
export interface FarmPotView {id:string;revision:number;c:number;r:number;plantId:string|null;crop:FarmPlot|null;fertilizer:FarmFertilizerKind|null;moistUntil:number;retainsWater?:boolean;tea:FarmTeaView|null}
export const farmPotCellValid=(c:number,r:number)=>farmFieldCell(c,r)||farmGreenhouseFloorCell(c,r);
export type FarmPotMsg=
 | {t:'farm';op:'pot-buy';quantity:number;rid:string}
 | {t:'farm';op:'pot-place';c:number;r:number;rid:string}
 | {t:'farm';op:'pot-seed';id:string;crop?:string;seedSource?:FarmSeedGroupId;item?:string;rid:string}
 | {t:'farm';op:'pot-act';toolRevision?:number;id:string;plantId:string|null;c:number;r:number;tool:'water'|'harvest'|'scythe';dir:number;rid:string}
 | {t:'farm';op:'pot-fertilize';id:string;plantId?:string|null;kind:FarmFertilizerKind;rid:string}
 | {t:'farm';op:'pot-uproot';id:string;plantId:string;rid:string}
 | {t:'farm';op:'pot-move';id:string;c:number;r:number;expectedRevision:number;rid:string}
 | {t:'farm';op:'pot-pick';id:string;discardFertilizer?:boolean;rid:string};
export const FARM_POT_ITEMS:ItemDef[]=[{id:'farm_garden_pot',name:'种植花盆',cat:'tool',desc:'无需锄地，盆栽与下方土壤独立；不受喷灌与生态沟灌溉。室内全年可种，带株可搬往本人农田或温室，露天需适季；空盆才能收回。',how:'农机灌溉店 · 8币、石料10、纤维3'}];
