/**
 * S01 自由选址野餐 (C11): a picnic mat a student lays on any free patch of campus lawn. It holds one basket of home-grown
 * food (the same claim-once rules as the fixed harvest stalls) and a small vase of their own flowers. Everything on it is
 * escrowed from the owner's bag and comes back when it is folded or after two hours; it grants no coins or experience.
 */
import {FARM_AREA,farmProcurementClearing} from './farming';
import {farmWorksClearing} from './farmWorks';
import {farmCropVariants,farmInputPlan} from './farmProgression';
import {CAMPUS_PICNIC_MAT,CAMPUS_PICNIC_MAT_PRICE} from './campusPicnicItems';
import {FARM_SHARE_RULES,FARM_SHARE_STATIONS,farmShareItemAllowed,type FarmShareAudience} from './farmSharing';
import {CLASS_BY_KEY,PROP_SOLID,type World} from './world';
export {CAMPUS_PICNIC_ITEMS} from './campusPicnicItems';

/**
 * S06 外观 (C5): looks a student unlocks for good with their own harvest. The harvest basket ties a red ribbon on the mat's
 * basket with their cabbage, tomatoes and potatoes in it, and shows on their name card.
 */
export const CAMPUS_PICNIC_LOOKS={
  harvest_basket:{name:'丰收筐',cost:{crop_cabbage:6,crop_tomato:6,crop_potato:4} as Record<string,number>},
} as const;
export type CampusPicnicLook=keyof typeof CAMPUS_PICNIC_LOOKS;
export const campusPicnicLookAllowed=(look:unknown):look is CampusPicnicLook=>typeof look==='string'&&Object.hasOwn(CAMPUS_PICNIC_LOOKS,look);
/** Which items (lowest quality first) a look would take from this bag, or null if the bag is short. */
export const campusPicnicLookPlan=(bag:Record<string,number>,look:CampusPicnicLook)=>farmInputPlan(bag,CAMPUS_PICNIC_LOOKS[look].cost)?.items??null;

export const CAMPUS_PICNIC_RULES={
  mat:CAMPUS_PICNIC_MAT,price:CAMPUS_PICNIC_MAT_PRICE,
  /** The same life as a harvest basket; an unattended mat folds itself. */
  lifetimeMs:FARM_SHARE_RULES.lifetimeMs,
  maxPortions:FARM_SHARE_RULES.maxPortions,maxFlowers:3,
  /** Half the mat's size: 2.6 m × 1.6 m of lawn, laid in front of the player. */
  half:{x:1.3,y:.8},ahead:1.7,
  /** Using a mat, taking from it or laying one: this close to its centre. */
  reach:2.6,
  /** Kept clear so a mat never sits in a doorway, on a stall's apron, at the field gate or on another mat. */
  doorClear:4,stallClear:6.5,gateClear:8,spacing:3.4,
  /**
   * S06 聚餐 on a mat (C5): eating and raising a cup need the student to be sitting within `seatReach` of the mat's
   * centre. Two or more students raising cups on one mat within `toastWindowMs` make a group photo, at most one per
   * mat every `photoGapMs`; one student raises a cup at most every `toastGapMs`.
   */
  seatReach:1.8,toastGapMs:2500,toastWindowMs:4000,photoGapMs:60_000,photoPeople:3,
} as const;

/** Three seats clear of the basket and flowers, relative to a mat centre in metres. */
export type CampusPicnicSeat = { x:number; y:number; facing:'down'|'left'|'right' };
export const CAMPUS_PICNIC_SEATS:readonly CampusPicnicSeat[]=[
  {x:0,y:-.45,facing:'down'}, {x:-1.45,y:.1,facing:'right'}, {x:1.45,y:.1,facing:'left'},
];

const FLOWER_BASES=['crop_bluejazz','crop_poppy','crop_fairyrose','crop_sunflower'];
let flowers:Set<string>|null=null;
/** Four original flower crops in any quality, plus the crafted S05 arrangement. */
export const campusPicnicFlowerAllowed=(item:unknown):item is string=>typeof item==='string'&&(flowers??=new Set([...FLOWER_BASES.flatMap(id=>farmCropVariants(id)),'farm_flower_arrangement'])).has(item);
export const campusPicnicFoodAllowed=farmShareItemAllowed;

/** Every enterable building's outdoor door, for the doorway clearance. */
export const campusPicnicDoors=(interiors:{buildings:ReadonlyMap<string,{plan:{doors:readonly {x:number;y:number}[]}}>})=>
  [...interiors.buildings.values()].flatMap(b=>b.plan.doors.map(d=>({x:d.x,y:d.y})));
/** Where a mat goes for a player at (x,y) facing (dx,dy): just in front, so they stand at its edge. */
export function campusPicnicPoint(x:number,y:number,dx:number,dy:number){
  const n=Math.hypot(dx,dy)||1;return{x:x+dx/n*CAMPUS_PICNIC_RULES.ahead,y:y+dy/n*CAMPUS_PICNIC_RULES.ahead};
}
/** The lawn under the mat: its corners, edge midpoints and centre. */
export function campusPicnicFootprint(x:number,y:number):[number,number][]{
  const {x:hx,y:hy}=CAMPUS_PICNIC_RULES.half,out:[number,number][]=[];
  for(const fx of [-1,0,1])for(const fy of [-1,0,1])out.push([x+fx*hx,y+fy*hy]);
  return out;
}
/**
 * The ground a planting covers as drawn (w × h metres, its base on the bottom edge). The server's world has no plants,
 * so a mat keeps off them by these sizes; they are a little wider than the walking collision on purpose, so a mat never
 * covers a flower bed, a tulip field or a shrub's leaves either. Trees count only their trunk: a picnic in the shade is fine.
 */
const PLANT_SPAN:Record<string,readonly [number,number]>={
  hedge:[3,.8],hedge_red:[3,.8],flowerbed:[3,1.4],tulips:[4,2.5],border:[3,1],grass_clump:[.9,.7],bamboo:[2.2,1.1],
  boxwood:[1.3,1],privet:[1.2,.9],photinia:[1.6,1.3],azalea:[1.5,.8],rose:[1.1,.9],
};
const TRUNK_SPAN=[1,.6] as const,PIT_SPAN=[1.4,.8] as const;
const plantSpan=(t:string)=>PLANT_SPAN[t]??(t.endsWith('_pit')?PIT_SPAN:TRUNK_SPAN);
const overlaps=(a:readonly number[],b:readonly number[])=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];
/** Why a mat cannot go here, or null. Shared by the server's check and the client's prompt, so they never disagree. */
export function campusPicnicSpotProblem(world:World,x:number,y:number,context:{doors:readonly {x:number;y:number}[];mats:readonly {x:number;y:number}[];plants?:readonly {t:string;x:number;y:number}[]}):string|null{
  if(!Number.isFinite(x)||!Number.isFinite(y))return '这里不能铺野餐垫';
  const R=CAMPUS_PICNIC_RULES,grass=CLASS_BY_KEY.grass.id,A=FARM_AREA;
  if(x>A.x-2&&x<A.x+A.cols*A.cell+2&&y>A.y-2&&y<A.y+A.rows*A.cell+2)return '这里是实践园的田地，换一块校园草坪';
  for(const [sx,sy] of campusPicnicFootprint(x,y)){
    if(world.classAt(sx,sy)!==grass)return '野餐垫只能铺在草坪上，不压路面';
    if(world.circleBlocked(sx,sy,.3))return '这里有树、灌木或设施，换一块空草地';
  }
  const mat=[x-R.half.x,y-R.half.y,x+R.half.x,y+R.half.y],near=(p:{x:number;y:number})=>Math.abs(p.x-x)<6&&Math.abs(p.y-y)<6;
  // Plantings cleared for the farm buildings are not drawn, so they do not count (as on the client).
  for(const p of context.plants??[])if(near(p)&&!farmWorksClearing(p.x,p.y)&&!farmProcurementClearing(p.x,p.y)){const [w,h]=plantSpan(p.t);if(overlaps(mat,[p.x-w/2,p.y-h,p.x+w/2,p.y]))return '这里有树、灌木或设施，换一块空草地';}
  // Street furniture: its PROP_SOLID footprint at the sprite's base (as the client blocks it), with a step's margin so a
  // bench keeps its legroom.
  for(const p of world.meta.props??[])if(near(p)){
    const s=PROP_SOLID[p.t];if(!s)continue;
    const [w,h]=(p.t==='bench'||p.t==='car')&&p.o==='v'?[s.h,s.w]:[s.w,s.h];
    if(overlaps(mat,[p.x-w/2-.4,p.y-h-.4,p.x+w/2+.4,p.y+.4]))return '这里有树、灌木或设施，换一块空草地';
  }
  if(context.doors.some(d=>Math.hypot(d.x-x,d.y-y)<R.doorClear))return '离楼门太近，会挡住进出';
  if(FARM_SHARE_STATIONS.some(s=>Math.hypot(s.x-x,s.y-y)<R.stallClear))return '离丰收摊太近，换个地方';
  if(Math.hypot(FARM_AREA.gate.x-x,FARM_AREA.gate.y-y)<R.gateClear)return '离实践园入口太近';
  if(context.mats.some(m=>Math.hypot(m.x-x,m.y-y)<R.spacing))return '旁边已经有一块野餐垫';
  return null;
}

export interface CampusPicnicFood {item:string;total:number;remaining:number;audience:FarmShareAudience}
export interface CampusPicnicMat {
  id:string;owner:number;ownerName:string;line:number;x:number;y:number;createdAt:number;expiresAt:number;
  food:CampusPicnicFood|null;flowers:string[];
  mine:boolean;claimed:boolean;canTake:boolean;
  /** The latest group photo taken on this mat: when, and who was in it. */
  photo:CampusPicnicPhoto|null;
  /** The owner's harvest basket, if they have unlocked it. */
  look:CampusPicnicLook|null;
}
export interface CampusPicnicPhoto {at:number;people:{acct:number;name:string}[]}
export interface CampusPicnicEffect {
  kind:'lay'|'food'|'unfood'|'flower'|'unflower'|'take'|'fold'|'eat'|'toast'|'photo'|'unlock';id:string;item?:string;count?:number;actor:number;x:number;y:number;
  /** photo: who raised a cup together, in the order they did. */
  people?:{acct:number;name:string}[];
}
export interface CampusPicnicState {
  t:'campusPicnic';at:number;line:number;mats:CampusPicnicMat[];mine:CampusPicnicMat|null;
  /** The viewer's own unlocked looks. */
  looks:CampusPicnicLook[];
  rid?:string;accepted?:boolean;reason?:string;effect?:CampusPicnicEffect;
}
export type CampusPicnicMsg=
  | {t:'campusPicnic';op:'state'}
  | ({t:'campusPicnic';rid:string}&(
    | {op:'lay';x:number;y:number}
    | {op:'food';id:string;item:string;quantity:number;audience:FarmShareAudience}
    | {op:'flower';id:string;item:string}
    | {op:'unflower';id:string;index:number}
    | {op:'unfood'|'take'|'fold'|'toast';id:string}
    | {op:'eat';id:string;item:string}
    | {op:'unlock';look:CampusPicnicLook}
  ));
