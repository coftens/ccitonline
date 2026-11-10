import type {DatabaseSync} from 'node:sqlite';
import {FARM_FIRST_SUPPLY,FARM_DELIVERY_POINTS,farmInputPlan,type FarmFirstSupplyMsg,type FarmFirstSupplyState} from '@cziu/shared';
import type {Game,Pos} from './game';
import type {FarmResult} from './farming';

/** Farming owns the transaction and receipt; every ingredient uses Game's inventory mutation API. */
export class FarmFirstSupply {
 constructor(private readonly db:DatabaseSync,private readonly game:Game){
  db.exec(`create table if not exists farm_first_supply(acct integer primary key,delivered_at integer not null default 0,meal_at integer not null default 0);
   insert or ignore into farm_first_supply(acct,delivered_at) select acct,max(1,min(completed_at)) from farm_orders where status='done' group by acct;`);
 }
 state(acct:number):FarmFirstSupplyState{const row=this.db.prepare('select delivered_at,meal_at from farm_first_supply where acct=?').get(acct) as {delivered_at:number;meal_at:number}|undefined,claimed=!!(this.db.prepare('select claimed from farm_accounts where acct=?').get(acct) as {claimed:number}|undefined)?.claimed;return{claimed,delivered:!!row?.delivered_at,mealMade:!!row?.meal_at};}
 handle(acct:number,m:FarmFirstSupplyMsg,pos:Pos,owner:number|null,now:number):FarmResult{
  const point=FARM_DELIVERY_POINTS.find(p=>p.place===FARM_FIRST_SUPPLY.place)!;
  if(owner!==null||pos.b||!Number.isFinite(pos.x)||!Number.isFinite(pos.y)||Math.hypot(pos.x-point.x,pos.y-point.y)>4)return{toast:'到第一食堂采购台旁补菜或拌试吃餐'};
  const state=this.state(acct);if(!state.claimed)return{toast:'先到实践园领农具，浇入口旁的样田'};
  if(m.op==='first-supply-deliver'&&state.delivered)return{toast:'第一次备菜已经补齐，不会再扣白菜'};
  if(m.op==='first-supply-mix'&&(!state.delivered||state.mealMade))return{toast:state.mealMade?'试吃餐已经做过一次':'先把4份白菜补进备菜架'};
  const count=m.op==='first-supply-deliver'?FARM_FIRST_SUPPLY.supply:FARM_FIRST_SUPPLY.tasting,bag=this.game.state(acct)?.bag??{},plan=farmInputPlan(bag,{crop_cabbage:count});
  if(!plan)return{toast:`需要${count}份小白菜；样田收6份，补4份后留2份试拌`};
  for(const[item,n]of Object.entries(plan.items))if(!this.game.take(acct,item,n))throw Error('First supply ingredients changed');
  this.db.prepare('insert or ignore into farm_first_supply(acct) values(?)').run(acct);
  if(m.op==='first-supply-deliver'){this.db.prepare('update farm_first_supply set delivered_at=? where acct=? and delivered_at=0').run(now,acct);return{changed:true,ownerChanged:acct,toast:'备菜架补好了！留2份白菜，在台边拌一份试吃餐'};}
  this.game.give(acct,FARM_FIRST_SUPPLY.meal,FARM_FIRST_SUPPLY.mealCount);this.db.prepare('update farm_first_supply set meal_at=? where acct=? and meal_at=0').run(now,acct);
  return{changed:true,toast:'清爽拌菜做好了！食堂提供了这次的番茄和调味，尝一口吧'};
 }
}
