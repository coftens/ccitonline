import type { ItemDef } from './play';

export const FARM_BEE_RULES={range:5,cycleMs:30*60_000,amount:1} as const;
export const FARM_FLOWER_HONEYS={bluejazz:'蓝爵花蜜',poppy:'虞美人花蜜',fairyrose:'玫瑰仙子花蜜',sunflower:'向日葵蜜',tulip:'郁金香蜜',summerspangle:'夏季亮片蜜'} as const;
export interface FarmBeeFlower {c:number;r:number;crop:string;source?:'plot'|'pot';id?:string}
export interface FarmFlowerSource extends FarmBeeFlower {source:'plot'|'pot';id:string;ready:boolean;withered:boolean}
export interface FarmBeeState {status:'working'|'ready'|'winter'|'indoors';progressMs:number;readyAt:number|null;honey:string;flower:FarmBeeFlower|null}
export const farmHoneyItem=(flower:string|null)=>flower&&Object.hasOwn(FARM_FLOWER_HONEYS,flower)?`farm_honey_${flower}`:'farm_honey';
export const farmHoneyVariants=(item:string)=>item==='farm_honey'?['farm_honey',...Object.keys(FARM_FLOWER_HONEYS).map(c=>`farm_honey_${c}`)]:[item];
export const FARM_HONEY_ITEMS:ItemDef[]=[
  {id:'farm_honey',name:'野蜂蜜',cat:'food',food:12,desc:'蜂箱附近没有成熟未摘花时获得。可食用恢复12饱腹、制作蜂蜜面包或交付蜂蜜订单。',how:'室外非冬季蜂箱收取'},
  ...Object.entries(FARM_FLOWER_HONEYS).map(([id,name]):ItemDef=>({id:`farm_honey_${id}`,name,cat:'food',food:16,desc:'收蜜时附近成熟未摘花赋予的花蜜。可食用恢复16饱腹，也可作蜂蜜配方与订单原料。',how:'在蜂箱五格范围内保留成熟花卉，先收蜜再摘花'})),
];
