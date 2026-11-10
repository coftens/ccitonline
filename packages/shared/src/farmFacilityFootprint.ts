/** Anchor is the north-west occupied cell. Keep logical occupancy separate from the visual sprite bounds. */
export function farmFacilityCells(f:{kind?:string;c:number;r:number}):[number,number][]{return f.kind==='harvester_hut'?Array.from({length:6},(_,i)=>[f.c+i%3,f.r+Math.floor(i/3)]):f.kind==='truffle_shelter'?[[f.c,f.r],[f.c+1,f.r],[f.c,f.r+1],[f.c+1,f.r+1]]:[[f.c,f.r]];}
export const farmFacilityContains=(f:{kind?:string;c:number;r:number},c:number,r:number)=>farmFacilityCells(f).some(([x,y])=>x===c&&y===r);
