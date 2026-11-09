import type {DatabaseSync} from 'node:sqlite';
import {FARM_QI_TRIAL,FARM_SEED_TRADE_BY_ID,ITEM_BY_ID,farmInputPlan,farmSeedTradePlan,farmSeedTradeProblem,type FarmQiTrialState} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';

interface TrialRow {owner:number;delivered:number;started_at:number;completed_at:number}
/** Farming owns authorization, shop distance, begin/commit/rollback and request receipts. */
export class FarmingSeedTrades {
 constructor(private readonly db:DatabaseSync,private readonly game:Game){
  db.exec(`create table if not exists farm_qi_trials (
   owner integer primary key, delivered integer not null default 0 check(delivered between 0 and 30),
   started_at integer not null, completed_at integer not null default 0
  )`);
 }
 private row(owner:number){return this.db.prepare('select owner,delivered,started_at,completed_at from farm_qi_trials where owner=?').get(owner) as TrialRow|undefined;}
 /** Caller passes the authenticated account, never a visited owner's ID. No row is created by reading. */
 state(owner:number):FarmQiTrialState{
  const row=this.row(owner);return {status:!row?'unclaimed':row.delivered>=FARM_QI_TRIAL.target?'completed':'active',delivered:row?.delivered??0,target:FARM_QI_TRIAL.target};
 }
 private account(owner:number){return Number.isSafeInteger(owner)&&owner>0?this.db.prepare('select bag from accounts where id=?').get(owner) as {bag:string}|undefined:undefined;}
 private grant(owner:number,item:string,count:number){
  if(!Object.hasOwn(ITEM_BY_ID,item))throw Error('Unknown farming trade output');
  const before=this.game.count(owner,item);this.game.give(owner,item,count);
  if(this.game.count(owner,item)!==before+count)throw Error('Farming trade output was not granted');
 }
 exchange(owner:number,trade:string,quantity:number,expectedInputs:unknown,level:number):FarmResult{
  const account=this.account(owner);if(!account)return {toast:'先登录账号再交换种源'};
  if(typeof trade!=='string'||!Object.hasOwn(FARM_SEED_TRADE_BY_ID,trade))return {toast:'请选择有效育苗交换'};
  const plan=farmSeedTradePlan(trade,quantity);if(!plan)return {toast:`请选择1–${FARM_SEED_TRADE_BY_ID[trade].maxQuantity}的整数批数`};
  if(!Number.isSafeInteger(level)||level<0)return {toast:'农耕等级暂时不可用，请刷新后重试'};
  const problem=farmSeedTradeProblem(trade,level,this.state(owner));if(problem)return {toast:problem};
  const actual=farmInputPlan(JSON.parse(account.bag) as Record<string,number>,plan.input);
  if(!actual||!expectedInputs||typeof expectedInputs!=='object'||Array.isArray(expectedInputs)||Object.keys(expectedInputs).length!==Object.keys(actual.items).length||Object.entries(actual.items).some(([item,count])=>!Object.hasOwn(expectedInputs,item)||(expectedInputs as Record<string,unknown>)[item]!==count))return {toast:'实际交换材料或品质已变化，请刷新后重试'};
  if(plan.coins>0&&!this.game.spend(owner,plan.coins))return {toast:`本次交换需要${plan.coins}校园币`};
  for(const[item,count]of Object.entries(actual.items))if(!this.game.take(owner,item,count))throw Error('Farming seed trade input changed');
  this.grant(owner,plan.output,plan.count);
  return {changed:true,toast:`${FARM_SEED_TRADE_BY_ID[trade].name}×${plan.count}已放入背包`};
 }
 start(owner:number,level:number):FarmResult{
  if(!this.account(owner))return {toast:'先登录账号再领取奇趣试种'};
  if(!Number.isSafeInteger(level)||level<FARM_QI_TRIAL.level)return {toast:`农耕${FARM_QI_TRIAL.level}级可领取奇趣试种`};
  if(this.row(owner))return {toast:'奇趣试种已领取，齐豆补种可在育苗柜交换'};
  this.db.prepare('insert into farm_qi_trials(owner,delivered,started_at,completed_at) values(?,0,?,0)').run(owner,Date.now());
  this.grant(owner,FARM_QI_TRIAL.seed,FARM_QI_TRIAL.starterCount);
  return {changed:true,toast:`已领取${FARM_QI_TRIAL.starterCount}颗齐豆；种出${FARM_QI_TRIAL.target}份普通齐瓜即可分次交付，没有期限`};
 }
 deliver(owner:number,quantity:number):FarmResult{
  if(!this.account(owner))return {toast:'先登录账号再交付齐瓜'};
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>FARM_QI_TRIAL.target)return {toast:`每次请选择1–${FARM_QI_TRIAL.target}的整数交付数量`};
  const row=this.row(owner);if(!row)return {toast:'先在育苗柜领取奇趣试种'};
  if(row.delivered>=FARM_QI_TRIAL.target)return {toast:'奇趣试种已完成，剩余齐豆、齐瓜和植株继续保留'};
  const stock=this.game.count(owner,FARM_QI_TRIAL.item);
  if(!Number.isSafeInteger(stock)||stock<1)return {toast:'背包里还没有可交付的普通齐瓜'};
  const amount=Math.min(quantity,FARM_QI_TRIAL.target-row.delivered,stock),delivered=row.delivered+amount,done=delivered===FARM_QI_TRIAL.target;
  if(!this.game.take(owner,FARM_QI_TRIAL.item,amount))throw Error('Qi trial fruit changed');
  const saved=this.db.prepare('update farm_qi_trials set delivered=?,completed_at=? where owner=? and delivered=? and completed_at=0').run(delivered,done?Date.now():0,owner,row.delivered);
  if(saved.changes!==1)throw Error('Qi trial progress changed');
  if(done)for(const[item,count]of Object.entries(FARM_QI_TRIAL.rewards))this.grant(owner,item,count);
  return {changed:true,toast:done?`已交齐${FARM_QI_TRIAL.target}份，获得种植花盆1个和高级生长肥5份；剩余资源继续保留`:`已交${amount}份齐瓜，进度${delivered}/${FARM_QI_TRIAL.target}`};
 }
}
