/** S02 特色出餐: a shortage belongs to one player's shift and never touches public canteen stock. */
import type {CropDef} from './farmCrops';
import {farmIngredientCount} from './farmProgression';
import {ITEM_BY_ID} from './play';

export const CANTEEN_SHIFT_RULES={
  perDay:2,rounds:3,reach:2.2,cutMs:2400,cutToleranceMs:200,unpackMs:20_000,
  /** The old 40-second shift's best score, so jobPay stays the only wage formula. */
  fullScore:92,mistakeScore:12,minScore:44,supplyRep:2,
} as const;

export type CanteenShiftPlace='canteen1'|'canteen2';
export type CanteenShiftPath='own'|'backup';
export type CanteenShiftDishId='main'|'alt';
export type CanteenShiftPhase='open'|'prepped'|'unpacking'|'working';
export type CanteenShiftStep='cut'|'plate'|'serve';
export type CanteenSideId='rice'|'bun'|'soup';
export type CanteenStationKind='board'|'prep'|'bench'|'window';

export const CANTEEN_SIDES:{id:CanteenSideId;name:string}[]=[{id:'rice',name:'米饭'},{id:'bun',name:'馒头'},{id:'soup',name:'例汤'}];
export const canteenSideName=(id:CanteenSideId)=>CANTEEN_SIDES.find(s=>s.id===id)?.name??id;

/** Where the player stands (x,y) and the existing solid fixture its prop sits on (ax,ay). */
export interface CanteenStation {x:number;y:number;ax:number;ay:number}
export interface CanteenSite {name:string;board:CanteenStation;prep:CanteenStation;bench:CanteenStation;windows:[CanteenStation,CanteenStation]}
export const CANTEEN_SHIFT_SITES:Record<CanteenShiftPlace,CanteenSite>={
  canteen1:{name:'第一食堂',
    board:{x:645.8,y:521.4,ax:644.6,ay:521.4},prep:{x:663.3,y:523.4,ax:663.3,ay:525.4},bench:{x:666.8,y:523.2,ax:666.8,ay:521.2},
    windows:[{x:633.3,y:521.4,ax:631.6,ay:521.4},{x:643.1,y:523.4,ax:642.2,ay:521.4}]},
  canteen2:{name:'第二食堂',
    board:{x:486.9,y:547.4,ax:486.9,ay:549.4},prep:{x:467.2,y:540.4,ax:465.2,ay:540.4},bench:{x:467.2,y:545,ax:465.2,ay:545},
    windows:[{x:477.3,y:547.4,ax:477.3,ay:549.4},{x:491.7,y:547.4,ax:491.7,ay:549.4}]},
};
export const canteenShiftPlace=(id:string|null|undefined):CanteenShiftPlace|null=>id==='canteen1'||id==='canteen2'?id:null;
export const canteenWindowName=(index:number)=>index===0?'一号窗':'二号窗';

export interface CanteenDish {id:CanteenShiftDishId;title:string;input:Record<string,number>;coins:number}
export interface CanteenTicket {side:CanteenSideId;window:0|1}
export interface CanteenShiftView {
  id:string;place:CanteenShiftPlace;dish:CanteenDish;path:CanteenShiftPath;phase:CanteenShiftPhase;
  reserved:Record<string,number>;readyAt:number;round:number;step:CanteenShiftStep;ticket:CanteenTicket|null;
  /** The player has started chopping this round. */
  cutting:boolean;mistakes:number;settled:boolean;
}
export interface CanteenShiftState {
  active:CanteenShiftView|null;dishes:CanteenDish[];doneToday:number;limit:number;
  /** Daily-quest completions left; zero hides the own-supply choice. */
  questsLeft:number;at:number;
}

export type CanteenShiftMsg={t:'canteenShift';rid:string}&(
  {op:'accept';place:string;dish:CanteenShiftDishId;path:CanteenShiftPath}
  |{op:'path';dish:CanteenShiftDishId;path:CanteenShiftPath}
  |{op:'plate';side:CanteenSideId}
  |{op:'prep'|'start'|'cut-begin'|'cut-finish'|'serve'|'cancel'}
);
export interface CanteenShiftEffect {kind:'accept'|'prep'|'unpack'|'start'|'cut'|'plate'|'serve'|'wrong'|'finish'|'refund';text?:string;sub?:string;coins?:number}
export interface CanteenShiftReply {t:'canteenShift';rid:string;accepted:boolean;reason?:string;duplicate?:boolean;effect?:CanteenShiftEffect}

const hash=(text:string)=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
export const canteenSupplyCoins=(input:Record<string,number>)=>10+2*Object.values(input).reduce((n,c)=>n+c,0);

/** Same-day dishes stay fixed so cancelling cannot reroll a shortage; novices keep the easiest crops. */
export function canteenShiftDishes(crops:Pick<CropDef,'item'|'name'>[],level:number,seed:string):CanteenDish[]{
  if(!crops.length)return[];
  const start=level>=2?hash(seed)%crops.length:0,a=crops[start%crops.length],b=crops[(start+1)%crops.length],c=crops[(start+2)%crops.length];
  const single=(crop:typeof a,id:CanteenShiftDishId):CanteenDish=>{const input={[crop.item]:5};return{id,title:id==='main'?`${crop.name}套餐`:`${crop.name}替代套餐`,input,coins:canteenSupplyCoins(input)};};
  if(a.item===b.item)return[single(a,'main')];
  const input={[a.item]:3,[b.item]:2};
  return[{id:'main',title:`${a.name}${b.name}套餐`,input,coins:canteenSupplyCoins(input)},single(c.item===a.item?b:c,'alt')];
}
export function canteenShiftTicket(id:string,round:number):CanteenTicket{
  const h=hash(`${id}:${round}`);
  return{side:CANTEEN_SIDES[h%CANTEEN_SIDES.length].id,window:(h>>>8)%2 as 0|1};
}
export const canteenShiftScore=(mistakes:number)=>Math.max(CANTEEN_SHIFT_RULES.minScore,CANTEEN_SHIFT_RULES.fullScore-Math.max(0,mistakes)*CANTEEN_SHIFT_RULES.mistakeScore);

/** The station this shift needs next; null while the choice is still at the board. */
export function canteenNextStation(shift:CanteenShiftView,at:number):{kind:CanteenStationKind;index?:number}|null{
  if(shift.phase==='open')return{kind:'prep'};
  if(shift.phase==='prepped')return{kind:'bench'};
  if(shift.phase==='unpacking')return at>=shift.readyAt?{kind:'bench'}:{kind:'prep'};
  if(shift.step==='serve')return{kind:'window',index:shift.ticket?.window??0};
  return{kind:'bench'};
}
export function canteenStation(place:CanteenShiftPlace,kind:CanteenStationKind,index=0):CanteenStation{
  const site=CANTEEN_SHIFT_SITES[place];
  return kind==='window'?site.windows[index===1?1:0]:site[kind];
}
export const canteenMissing=(bag:Record<string,number>,input:Record<string,number>)=>Object.entries(input)
  .map(([item,count])=>({item,count,have:farmIngredientCount(bag,item)})).filter(row=>row.have<row.count);

/** One line for the task list: what to do next, with live bag counts while gathering. */
export function canteenShiftObjective(shift:CanteenShiftView,bag:Record<string,number>,at:number):string{
  const site=CANTEEN_SHIFT_SITES[shift.place];
  if(shift.phase==='open'){
    if(shift.path==='backup')return`到${site.name}备料台拆包核对`;
    const stock=Object.entries(shift.dish.input).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} ${Math.min(farmIngredientCount(bag,id),n)}/${n}`).join(' · ');
    return canteenMissing(bag,shift.dish.input).length?stock:`已备齐，交到${site.name}备料台`;
  }
  if(shift.phase==='unpacking'&&at<shift.readyAt)return`${site.name}备料台拆包核对中`;
  if(shift.phase!=='working')return`到${site.name}灶台开班`;
  const round=`第 ${shift.round}/${CANTEEN_SHIFT_RULES.rounds} 轮`;
  if(shift.step==='cut')return`${round} · 到灶台切配`;
  if(shift.step==='plate')return`${round} · 配${shift.ticket?canteenSideName(shift.ticket.side):'主食'}`;
  return`${round} · 送到${shift.ticket?canteenWindowName(shift.ticket.window):'窗口'}`;
}
