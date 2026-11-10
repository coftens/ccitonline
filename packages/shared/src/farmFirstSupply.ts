/** A one-time optional pantry lesson, independent of the daily commission quota. */
export const FARM_FIRST_SUPPLY={place:'canteen1',supply:4,tasting:2,meal:'farm_salad',mealCount:1} as const;
export interface FarmFirstSupplyState {claimed:boolean;delivered:boolean;mealMade:boolean}
export type FarmFirstSupplyMsg={t:'farm';op:'first-supply-deliver'|'first-supply-mix';rid:string};
