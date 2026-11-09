export type FarmSeedTradeId='carrot'|'summersquash'|'broccoli'|'powdermelon'|'pineapple'|'taro'|'qifruit'|'banana'|'mango';
export interface FarmSeedTradeDef {id:FarmSeedTradeId;name:string;level:number;input:Record<string,number>;coins:number;output:string;count:number;maxQuantity:number;requiresTrial?:boolean}
export const FARM_SEED_TRADES:readonly FarmSeedTradeDef[]=[
 {id:'carrot',name:'胡萝卜种',level:3,input:{farm_maple_seed:1},coins:0,output:'seed_carrot',count:6,maxQuantity:20},
 {id:'summersquash',name:'夏南瓜种',level:3,input:{farm_sap:5},coins:0,output:'seed_summersquash',count:2,maxQuantity:20},
 {id:'broccoli',name:'西兰花种',level:3,input:{farm_fiber:5},coins:0,output:'seed_broccoli',count:2,maxQuantity:20},
 {id:'powdermelon',name:'霜瓜种',level:3,input:{farm_pine_cone:1},coins:0,output:'seed_powdermelon',count:4,maxQuantity:20},
 {id:'pineapple',name:'菠萝种',level:4,input:{farm_maple_syrup:1,farm_sap:2},coins:0,output:'seed_pineapple',count:1,maxQuantity:20},
 {id:'taro',name:'芋头块茎',level:3,input:{farm_sap:2,farm_wood:1},coins:0,output:'seed_taro',count:2,maxQuantity:20},
 {id:'qifruit',name:'齐豆补种',level:4,input:{seed_mixed:1,farm_sap:2},coins:0,output:'seed_qifruit',count:3,maxQuantity:20,requiresTrial:true},
 {id:'banana',name:'香蕉树苗',level:4,input:{farm_maple_syrup:2,farm_wood:10},coins:60,output:'farm_sapling_banana',count:1,maxQuantity:5},
 {id:'mango',name:'芒果树苗',level:4,input:{farm_oak_resin:2,farm_wood:10},coins:60,output:'farm_sapling_mango',count:1,maxQuantity:5},
];
export const FARM_SEED_TRADE_BY_ID:Record<string,FarmSeedTradeDef>=Object.fromEntries(FARM_SEED_TRADES.map(d=>[d.id,d]));
export const FARM_QI_TRIAL={name:'奇趣试种',level:4,target:30,seed:'seed_qifruit',starterCount:9,item:'crop_qifruit',rewards:{farm_garden_pot:1,farm_deluxe_speed_gro:5}} as const;
export interface FarmQiTrialState {status:'unclaimed'|'active'|'completed';delivered:number;target:30}
export function farmSeedTradePlan(id:string,quantity:number){const d=Object.hasOwn(FARM_SEED_TRADE_BY_ID,id)?FARM_SEED_TRADE_BY_ID[id]:null;return d&&Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=d.maxQuantity?{input:Object.fromEntries(Object.entries(d.input).map(([item,n])=>[item,n*quantity])),coins:d.coins*quantity,output:d.output,count:d.count*quantity}:null;}
export const farmSeedTradeProblem=(id:string,level:number,trial?:FarmQiTrialState):string|null=>{const d=Object.hasOwn(FARM_SEED_TRADE_BY_ID,id)?FARM_SEED_TRADE_BY_ID[id]:null;return !d?'请选择有效育苗交换':level<d.level?`农耕${d.level}级解锁这种育苗交换`:d.requiresTrial&&(!trial||trial.status==='unclaimed')?'先在育苗柜领取奇趣试种':null;};
export type FarmSeedTradeMsg={t:'farm';op:'seed-trade';trade:FarmSeedTradeId;quantity:number;expectedInputs:Record<string,number>;rid:string}|{t:'farm';op:'qi-trial-start';rid:string}|{t:'farm';op:'qi-trial-deliver';quantity:number;rid:string};
