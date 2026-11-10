/** Campus adaptation: three usable personal daily benefits, not the original seven blessings. */
export type FarmBlessingKind='harvest'|'woodland'|'workshop';
export const FARM_BLESSING_RULES={points:2500,capacity:1,materials:{farm_wood:20,farm_stone:30,farm_sap:20,farm_fiber:30,farm_moss:12},workshopScale:.85} as const;
export const FARM_BLESSINGS:Record<FarmBlessingKind,{name:string;uses:number;desc:string}>={
 harvest:{name:'丰收祝福',uses:12,desc:'今日前12株主动收成各多1份普通主产；群收逐株计，奇趣试种、副产和自动收获不加。'},
 woodland:{name:'育林祝福',uses:6,desc:'今日前6次成功完成校园或私人树木斧采各多1份原主材；每次完成才计数。'},
 workshop:{name:'匠心祝福',uses:3,desc:'今日前3批普通加工新开工快15%；可与原加工专精叠加一次，旧批次不变。'},
};
export interface FarmBlessingState {qualified:boolean;day:number;kind:FarmBlessingKind;claimed:boolean;remaining:number;capacity:number;expiresAt:number;at:number}
export interface FarmBlessingJob {day:number;kind:'workshop';durationScale:number}
export type FarmBlessingMsg={t:'farm';op:'blessing-touch';id:string;c:number;r:number;expectedDay:number;rid:string};
export const farmBlessingDay=(at:number)=>Math.floor((at+8*3600000)/86400000);
export const farmBlessingExpires=(day:number)=>(day+1)*86400000-8*3600000;
