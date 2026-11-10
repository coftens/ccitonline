/**
 * S03 手推丰收车 (C2): a push cart in the player's own field. It harvests the cell on each side of its path through the
 * ordinary hand-harvest request, one cell at a time, so it saves clicks and adds no power: the server still checks
 * reach, readiness, the action cooldown and the request id for every cell.
 */
import {FARM_AREA,farmCellAt,farmCellSpace,farmCellValid,farmStage,type FarmPlot} from './farming';
import {FARM_PLANT_BY_ID} from './farmSeedGroups';

export const FARM_CART_RULES={
  /** Legacy fallback for callers without claimed; current UI lends the cart immediately after tool claim. */
  unlockHarvests:10,
  /** Where the cart waits: on the stone apron right of the water barrel, clear of the gate and the machine's parking. */
  home:{x:237,y:213.2},
  /** Taking the cart: stand this close to it. */
  reach:1.6,
  /** How far in front of the player the cart rolls, by direction (down, left, right, up): pushed upward it has to clear the player's head. */
  ahead:[1,1.3,1.3,2],
  /** Between two harvest requests; the server's per-account action cooldown is 250 ms. */
  gapMs:320,
  /** A queued cell further than this from the player is dropped (the server's tool reach is 5 m). */
  sendReach:3.6,
  /** A cell already asked for is not asked again for this long. */
  retryMs:4000,
  /** One basket on the cart for every this many items harvested on this trip; at most `baskets` are drawn. */
  basketItems:6,baskets:4,
  unloadReach:2.2,
} as const;

export const farmCartUnlocked=(harvests:number,claimed=false)=>claimed||harvests>=FARM_CART_RULES.unlockHarvests;
export const farmCartBaskets=(items:number)=>Math.min(FARM_CART_RULES.baskets,Math.ceil(Math.max(0,items)/FARM_CART_RULES.basketItems));
export const farmCartAtHome=(x:number,y:number)=>Math.hypot(x-FARM_CART_RULES.home.x,y-FARM_CART_RULES.home.y)<=FARM_CART_RULES.unloadReach;

/** Farm direction codes as the server uses them: 0 down, 1 left, 2 right, 3 up. */
export const farmCartStep=(dir:number):[number,number]=>dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1];
/** The cart's centre for a player at (x,y) facing `dir`. */
export function farmCartPoint(x:number,y:number,dir:number){const [dx,dy]=farmCartStep(dir),ahead=FARM_CART_RULES.ahead[dir]??1;return {x:x+dx*ahead,y:y+dy*ahead};}
/** The two field cells beside the cart's cell, across its direction of travel. */
export function farmCartSideCells(x:number,y:number,dir:number):[number,number][]{
  const {c,r}=farmCellAt(x,y),[dx,dy]=farmCartStep(dir);
  return ([[c-dy,r+dx],[c+dy,r-dx]] as [number,number][]).filter(([cc,rr])=>farmCellValid(cc,rr)&&farmCellSpace(cc,rr)==='field');
}
/** What the cart will pick: a ripe, unwithered crop that a basket can take. Scythe crops stay with the scythe or the machine. */
export function farmCartPickable(plot:FarmPlot|undefined,now:number):boolean{
  // farmStage reports a withered crop as stage 5, so it never counts as ripe here.
  if(!plot?.crop||plot.tutorial)return false;
  const crop=FARM_PLANT_BY_ID[plot.crop];
  return !!crop&&crop.harvestMethod!=='scythe'&&farmStage(plot,now)===4;
}
/** Inside the field rectangle at all (the cart never leaves the player's own field). */
export const farmCartInField=(x:number,y:number)=>x>=FARM_AREA.x&&x<=FARM_AREA.x+FARM_AREA.cols*FARM_AREA.cell&&y>=FARM_AREA.y&&y<=FARM_AREA.y+FARM_AREA.rows*FARM_AREA.cell+4;
