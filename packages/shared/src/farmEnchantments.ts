import {FARM_CHARGE_MS,farmFootprint,farmCellSpace,farmCellValid,type FarmUpgradeTool,type FarmTool} from './farming';
export type FarmEnchantment='swift'|'powerful'|'shaving'|'reaching'|'bottomless';
export interface FarmToolEnchantment {effect:FarmEnchantment|null;revision:number}
export type FarmEnchantmentState=Record<FarmUpgradeTool,FarmToolEnchantment>;
export const FARM_ENCHANTMENT_COST={coins:30,materials:{farm_refined_quartz:2,farm_gold_bar:1}} as const;
export const FARM_ENCHANTMENTS:Record<FarmEnchantment,{name:string;points:1000|2500;tools:readonly FarmUpgradeTool[];desc:string}>={
 swift:{name:'轻快',points:1000,tools:['hoe','axe','pickaxe'],desc:'动作与收势缩短25%；锄头每档蓄力285毫秒。'},
 powerful:{name:'强力',points:1000,tools:['axe','pickaxe'],desc:'斧作业强度+2，镐+1；保留木石最低金属档要求，巨型仍需三斧。'},
 shaving:{name:'精采',points:1000,tools:['axe'],desc:'完成树木斧采多1份主材；巨型每有效斧击50%多1份普通主产，不影响挂桶、苔藓、摇种或镰采。'},
 reaching:{name:'广域',points:2500,tools:['hoe','water'],desc:'仅铱锄或铱壶，长按第五档增加5×5范围；广域水壶满覆盖最多耗6水。'},
 bottomless:{name:'活水',points:2500,tools:['water'],desc:'手持浇水不消耗原有水量，移除后保留原剩余量；不作用于农机。'},
};
export type FarmEnchantmentMsg={t:'farm';op:'tool-enchant';tool:FarmUpgradeTool;effect:FarmEnchantment|null;expectedRevision:number;expectedGrade:number;rid:string};
export const farmToolEnchantment=(state:FarmEnchantmentState|undefined,tool:FarmTool)=>tool==='hoe'||tool==='water'||tool==='axe'||tool==='pickaxe'?state?.[tool]?.effect??null:null;
export const farmToolSpeed=(effect:FarmEnchantment|null|undefined)=>effect==='swift'?.75:1;
export const farmToolDuration=(duration:number,effect:FarmEnchantment|null|undefined)=>Math.ceil(duration*farmToolSpeed(effect));
export const farmToolChargeMs=(effect:FarmEnchantment|null|undefined)=>effect==='swift'?285:FARM_CHARGE_MS;
export const farmToolChargeGrade=(grade:number,elapsed:number,effect:FarmEnchantment|null|undefined)=>Math.max(0,Math.min(grade===4&&effect==='reaching'?5:grade,Math.floor(elapsed/farmToolChargeMs(effect))));
export const farmToolPower=(tool:'axe'|'pickaxe',base:number,effect:FarmEnchantment|null|undefined)=>base+(effect==='powerful'?(tool==='axe'?2:1):0);
export const farmToolWaterCost=(grade:number,targets:number,effect:FarmEnchantment|null|undefined)=>{
 const count=Math.max(0,targets);
 // Ordinary watering spends one unit per dry surface; only the fifth wide enchantment has a six-water cap.
 return effect==='bottomless'?0:effect==='reaching'&&grade>=5?Math.min(6,count):count;
};
export function farmEnchantedFootprint(c:number,r:number,dir:number,chargeGrade:number,effect:FarmEnchantment|null|undefined,containers=false):[number,number][]{
 if(effect!=='reaching'||chargeGrade<5)return farmFootprint(c,r,dir,chargeGrade,containers);
 const space=farmCellSpace(c,r);if(!space||!Number.isInteger(dir)||dir<0||dir>3)return [];
 const [dx,dy]=dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1],cells:[number,number][]=[];
 for(let f=0;f<5;f++)for(let side=-2;side<=2;side++){const x=c+dx*f-dy*side,y=r+dy*f+dx*side;if(farmCellSpace(x,y)===space&&(containers||farmCellValid(x,y)))cells.push([x,y]);}return cells;
}
