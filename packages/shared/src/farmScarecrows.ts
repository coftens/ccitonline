import type {ItemDef} from './play';
export type FarmRarecrowVariant='rare_1'|'rare_2'|'rare_3'|'rare_4'|'rare_5'|'rare_6'|'rare_7'|'rare_8';
export type FarmScarecrowVariant='normal'|FarmRarecrowVariant|'deluxe';
export const FARM_RARECROW_VARIANTS:readonly FarmRarecrowVariant[]=['rare_1','rare_2','rare_3','rare_4','rare_5','rare_6','rare_7','rare_8'];
export const FARM_SCARECROW_RULES={stateRequestMs:500,copyPrice:24,maxBuy:5,total:8} as const;
export const FARM_SCARECROWS:Record<FarmScarecrowVariant,{name:string;item:string;reach:8|16;coverage:248|888;description:string}>={
 normal:{name:'园艺稻草人',item:'farm_scarecrow',reach:8,coverage:248,description:'基础防鸟，保护周围248格。'},
 rare_1:{name:'礼帽稻草人',item:'farm_rarecrow_1',reach:8,coverage:248,description:'本人累计收获16株，留下第一片田的纪念。'},
 rare_2:{name:'女巫稻草人',item:'farm_rarecrow_2',reach:8,coverage:248,description:'完成1张农事采购单。'},
 rare_3:{name:'外星稻草人',item:'farm_rarecrow_3',reach:8,coverage:248,description:'曾拥有2类加工机，试试不同收成用途。'},
 rare_4:{name:'雪人稻草人',item:'farm_rarecrow_4',reach:8,coverage:248,description:'升级水壶到铜级，或获得任一种保水土。'},
 rare_5:{name:'草帽少女稻草人',item:'farm_rarecrow_5',reach:8,coverage:248,description:'收集过任一种花作物。'},
 rare_6:{name:'矮人稻草人',item:'farm_rarecrow_6',reach:8,coverage:248,description:'曾获得铁锭，可在工坊买矿熔炼。'},
 rare_7:{name:'狸形稻草人',item:'farm_rarecrow_7',reach:8,coverage:248,description:'分享篮有1份被同学领走，或完成3张采购单。'},
 rare_8:{name:'面具稻草人',item:'farm_rarecrow_8',reach:8,coverage:248,description:'收集过8种不同田作产物，同种不同品质只算一种。'},
 deluxe:{name:'豪华稻草人',item:'farm_deluxe_scarecrow',reach:16,coverage:888,description:'集齐八款后解锁制作，保护周围888格；收藏物不被消耗。'},
};
export interface FarmScarecrowLike {kind:string;scarecrowVariant?:FarmScarecrowVariant|null}
export const farmScarecrowVariant=(device:FarmScarecrowLike):FarmScarecrowVariant=>device.kind==='scarecrow'&&device.scarecrowVariant&&Object.hasOwn(FARM_SCARECROWS,device.scarecrowVariant)?device.scarecrowVariant:'normal';
export const farmScarecrowVariantForItem=(item:string):FarmScarecrowVariant|null=>(Object.keys(FARM_SCARECROWS) as FarmScarecrowVariant[]).find(k=>FARM_SCARECROWS[k].item===item)??null;
/** Original pictured lattice: exclude own cell; cardinal reaches8/16 mean Euclidean distance<9/17. */
export function farmScarecrowOffsets(variant:FarmScarecrowVariant):[number,number][]{const radius=FARM_SCARECROWS[variant].reach,cells:[number,number][]=[];for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++)if((x||y)&&x*x+y*y<(radius+1)*(radius+1))cells.push([x,y]);return cells;}
export interface FarmScarecrowEntry {variant:FarmRarecrowVariant;item:string;name:string;owned:boolean;eligible:boolean;progress:number;target:number;progressText:string;description:string}
export type FarmScarecrowStateMsg={t:'farmScarecrows';op:'state';rid:string};
export interface FarmScarecrowState {t:'farmScarecrows';acct:number|null;rid:string;at:number;available:boolean;reason?:string;retryAfterMs?:number;entries:FarmScarecrowEntry[];deluxeUnlocked:boolean;collected:number;total:8;mutation?:{op:'claim'|'buy'|'craft';accepted:boolean;reason?:string}}
export type FarmScarecrowMsg={t:'farm';op:'scarecrow-claim';variant:FarmRarecrowVariant;rid:string}|{t:'farm';op:'scarecrow-buy';variant:FarmRarecrowVariant;quantity:number;rid:string};
export function farmScarecrowItems():ItemDef[]{return [...FARM_RARECROW_VARIANTS,'deluxe' as const].map(v=>{const d=FARM_SCARECROWS[v];return {id:d.item,name:d.name,cat:'tool',desc:d.description+`保护${d.coverage}格，田边按实际范围裁剪；可完整收回。`,how:v==='deluxe'?'农机园艺店 · 八款永久收藏后制作':'农机园艺店 · 守田收藏'};});}
