/**
 * S06 社团鲜花 (C5): students give one of their own flowers to a club's recruitment booth. It stands in a vase at the
 * front right corner of the booth's table for a day, then wilts. One flower per student per booth per campus day; the
 * gift is the point, so it earns nothing. Rules and shapes here; the server judges them (apps/server/src/campusClubFlowers.ts).
 */
import {campusPicnicFlowerAllowed} from './campusPicnic';

export const CLUB_FLOWER_RULES={
  /** A flower stays this long, then wilts. */
  lifeMs:24*3600_000,
  /** The vase shows the latest few. */
  shown:3,
  /** Giving needs the student this close to the booth's front (metres), like joining. */
  near:6,
  /** Campus days begin at midnight China time. */
  dayOffsetMs:8*3600_000,
} as const;
export const clubFlowerAllowed=campusPicnicFlowerAllowed;
export const clubFlowerDay=(at:number)=>Math.floor((at+CLUB_FLOWER_RULES.dayOffsetMs)/86_400_000);
/** A separate low stand in the open front apron, clear of side props and neighbouring campus trees. */
export const clubFlowerSpot=(stall:{x:number;y:number})=>({x:stall.x-1,y:stall.y+2.4});

export interface ClubFlower {item:string;from:string;at:number}
export interface ClubFlowerStall {
  /** The latest flowers still fresh, newest first (at most `shown`). */
  flowers:ClubFlower[];
  /** Flowers given to this booth today, and whether the viewer has given one. */
  today:number;mine:boolean;
}
export interface ClubFlowerEffect {stall:string;item:string;actor:number;from:string}
export interface ClubFlowerState {
  t:'clubFlowers';at:number;stalls:Record<string,ClubFlowerStall>;
  rid?:string;accepted?:boolean;reason?:string;effect?:ClubFlowerEffect;
}
export type ClubFlowerMsg={t:'clubFlowers';op:'state'}|{t:'clubFlowers';op:'give';rid:string;stall:string;item:string};
