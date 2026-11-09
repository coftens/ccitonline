import type {ItemDef} from './play';
import type {FarmMachineRecipe} from './farmMachineRecipes';
export const FARM_TRUFFLE_ITEMS=['farm_truffle','farm_truffle_silver','farm_truffle_gold','farm_truffle_iridium'] as const;
export const FARM_TRUFFLE_FEED_RECIPES=[
 {id:'potato',name:'薯麦采菌粮',input:{crop_wheat:2,crop_potato:1},output:'farm_truffle_feed',count:1},
 {id:'corn',name:'玉麦采菌粮',input:{crop_wheat:2,crop_corn:1},output:'farm_truffle_feed',count:1},
] as const;
export const FARM_TRUFFLE_COOKING:readonly {id:string;name:string;input:Record<string,number>;output:string;count:number}[]=[
 {id:'truffle_rice',name:'松露菌菇饭',input:{farm_truffle_oil:1,forage_commonmushroom:2,farm_rice:2},output:'farm_truffle_rice',count:4},
 {id:'truffle_potato',name:'松露烤薯',input:{farm_truffle_oil:1,crop_potato:3},output:'farm_truffle_potato',count:3},
 {id:'truffle_toast',name:'松露脆面包',input:{farm_truffle_oil:1,farm_bread:2},output:'farm_truffle_toast',count:4},
];
export const FARM_TRUFFLE_MACHINE_RECIPES:readonly FarmMachineRecipe[]=[{id:'truffle_oil',machine:'oil_maker',inputs:FARM_TRUFFLE_ITEMS,inputCount:1,output:'farm_truffle_oil',outputCount:1,minutes:6,label:'松露榨油'}];
export const farmTruffleItems=():ItemDef[]=>[
 ...FARM_TRUFFLE_ITEMS.map((id,i)=>({id,name:['','银星','金星','铱星'][i]+'松露',cat:'food' as const,food:8,desc:'采菌伙伴找到的地下菌物，食用恢复8饱腹；1份可榨1份松露油，不可干燥或腌制。',how:'本人采菌伙伴 · 锄头挖取'})),
 {id:'farm_truffle_feed',name:'采菌粮包',cat:'mat',desc:'喂给本人采菌伙伴开启一次三点嗅探。每天最多两次、出发间隔两小时；没有可达空地不扣粮。',how:'园艺店 · 自种小麦配土豆或玉米'},
 {id:'farm_truffle_oil',name:'松露油',cat:'mat',desc:'1份任一品质松露榨成，供特色料理与食堂调味采购；不能直接喝，也不自动替代普通食用油。',how:'榨油机 · 6分钟一批'},
 ...[{id:'farm_truffle_rice',name:'松露菌菇饭',food:38},{id:'farm_truffle_potato',name:'松露烤薯',food:36},{id:'farm_truffle_toast',name:'松露脆面包',food:30}].map(d=>({...d,cat:'food' as const,desc:`校园新增松露油料理，食用恢复${d.food}饱腹，可放入丰收分享篮。`,how:'丰收加工坊 · 自制松露油'})),
];
