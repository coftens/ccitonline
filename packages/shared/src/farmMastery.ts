/** Campus single-skill progression. Half-points retain odd XP without per-harvest rounding loss. */
export const FARM_MASTERY_RULES={levelTenXp:15000,milestones:[1000,2500,5000],harvesterXp:25000,migrationVersion:1} as const;
export type FarmMasteryMilestone=1000|2500|5000;
export interface FarmMasteryState {version:1;halfPoints:number;legacyHalfPoints:number;points:number;totalXp:number;claimed:FarmMasteryMilestone[];available:FarmMasteryMilestone[];harvesterUnlocked:boolean}
export type FarmMasteryMsg={t:'farm';op:'mastery-claim';milestone:FarmMasteryMilestone;rid:string};
export const farmMasteryHalfGain=(beforeXp:number,gainedXp:number)=>Math.max(0,beforeXp+gainedXp-FARM_MASTERY_RULES.levelTenXp)-Math.max(0,beforeXp-FARM_MASTERY_RULES.levelTenXp);
