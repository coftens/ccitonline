import type {ItemDef} from './play';
import {farmFieldCell} from './farming';
import {farmGreenhouseFloorCell} from './farmProgression';

export const FARM_TEA_RULES={matureMs:6*60*60_000,maxLeaves:3,price:12,level:2,half:.72,maxBushes:128} as const;
export const farmTeaCellValid=(c:number,r:number)=>farmFieldCell(c,r)||farmGreenhouseFloorCell(c,r);
export interface FarmTeaView {id:string;revision:number;c:number;r:number;potId?:string;plantedAt:number;matureAt:number;lastYieldDay:number;leafCount:number;stage:0|1|2|3|4;status:'growing'|'resting'|'producing'|'full';nextLeafAt:number|null}
export type FarmTeaMsg=
 | {t:'farm';op:'tea-buy';quantity:number;rid:string}
 | {t:'farm';op:'tea-plant';c:number;r:number;potId?:never;rid:string}
 | {t:'farm';op:'tea-plant';potId:string;c?:never;r?:never;rid:string}
 | {t:'farm';op:'tea-harvest'|'tea-uproot';id:string;rid:string}
 | {t:'farm';op:'tea-move';id:string;c:number;r:number;expectedRevision:number;rid:string};
export const FARM_TEA_ITEMS:ItemDef[]=[
 {id:'farm_tea_sapling',name:'茶苗',cat:'mat',desc:'免浇水，6小时成熟；每季最后两天各产1叶，最多保留3叶。茶丛全阶段挡路，移除不返苗。',how:'种子与育苗铺 · 农耕2级 · 12币'},
 {id:'farm_tea_leaf',name:'茶叶',cat:'mat',desc:'茶丛收取的普通茶叶，可在加工坊泡绿茶，也可投入腌制罐制作腌茶叶。',how:'本人茶丛采叶'},
 {id:'farm_green_tea',name:'绿茶',cat:'food',food:24,desc:'1份茶叶泡成，食用恢复24饱腹，可放入丰收分享篮。',how:'丰收加工坊制作'},
];
