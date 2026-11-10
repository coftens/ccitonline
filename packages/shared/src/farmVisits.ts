/** S07 records accepted visitor harvests only; never stores browsing routes or public social rankings. */
export const FARM_VISITS_RULES={retentionMs:7*86_400_000,maxRecords:200,pageSize:30,footprintMs:8000,waveWindowMs:8000,waveCooldownMs:3000} as const;
export type FarmVisitSpace='field'|'greenhouse';
export interface FarmVisitRecord {id:string;actorName:string;at:number;space:FarmVisitSpace;source:'plot'|'pot';c:number;r:number;cycle:string;item:string;count:number;mark:'footprint'|'wave'}
/** Listing always means the authenticated account's own log. No arbitrary owner parameter. */
export type FarmVisitsMsg={t:'farmVisits';op:'list';rid:string;before?:{at:number;id:string}}|{t:'farmVisits';op:'wave';rid:string;id:string};
export interface FarmVisitsReply {t:'farmVisits';op:'list'|'wave';rid:string;acct:number;at:number;accepted:boolean;reason?:string;records?:FarmVisitRecord[];next?:{at:number;id:string}|null;expiresAfterMs?:number}
/** Nearby physical feedback, stripped of item/amount/cycle/account/name and private log contents. */
export interface FarmVisitEffect {t:'farmVisitEffect';id:string;recordId:string;owner:number;by:number;space:FarmVisitSpace;mark:'footprint'|'wave';c:number;r:number;actorX:number;actorY:number;at:number}
