import type {DatabaseSync} from 'node:sqlite';
import {FARM_SPECIAL_WOOD_SEEDS,FARM_SPECIAL_WOOD_RECIPES,FARM_MYSTIC_TRIAL_ITEMS,FARM_MYSTIC_TRIAL,FARM_SPECIAL_WOOD_RULES,FARM_WOODLAND_RULES,farmSpecialWoodlandInitial,farmInputPlan,farmExactResourceInputs,farmWoodSpreadTurn,farmWoodSpreadParents,farmWoodSpreadCells,farmWoodPlacementProblem,farmPlacementProblem,type FarmSpecialWoodlandState,type FarmSpecialWoodlandMsg,type FarmView,type FarmSpace} from '@cziu/shared';
import type {Game} from './game';import type {FarmResult} from './farming';import type {FarmingWoodland} from './farmingWoodland';
interface StateRow {owner:number;json:string;cursor:number}
/** Permanent qualification and optional one-turn seeding; called only inside Farming transactions. */
export class FarmingSpecialWoodland {
 snapshot:(owner:number,space:FarmSpace,now:number)=>FarmView=()=>{throw Error('Woodland snapshot not connected');};
 occupants:(owner:number)=>{x:number;y:number}[]=()=>[];
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly woodland:FarmingWoodland){db.exec('create table if not exists farm_special_woodland(owner integer primary key,json text not null,cursor integer not null default 0)');}
 private row(owner:number){return this.db.prepare('select * from farm_special_woodland where owner=?').get(owner) as StateRow|undefined;}
 state(owner:number):FarmSpecialWoodlandState{const r=this.row(owner);return r?JSON.parse(r.json) as FarmSpecialWoodlandState:farmSpecialWoodlandInitial();}
 private save(owner:number,s:FarmSpecialWoodlandState,cursor=this.row(owner)?.cursor??0){this.db.prepare('insert into farm_special_woodland(owner,json,cursor) values(?,?,?) on conflict(owner) do update set json=excluded.json,cursor=excluded.cursor').run(owner,JSON.stringify(s),cursor);}
 private exchange(owner:number,input:Record<string,number>,output:string,count:number,quantity:number,expected:unknown):FarmResult{
  const bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(owner) as {bag:string}).bag),plan=farmInputPlan(bag,Object.fromEntries(Object.entries(input).map(([id,n])=>[id,n*quantity])));
  if(!farmExactResourceInputs(plan?.items,expected))return{toast:'实际投入材料已变化，请刷新后重试'};for(const[id,n]of Object.entries(plan!.items))if(!this.game.take(owner,id,n))throw Error('Special woodland input changed');this.game.give(owner,output,count*quantity);return{changed:true,toast:'材料已配好，产物已收入背包'};
 }
 handle(owner:number,m:FarmSpecialWoodlandMsg,level:number,now:number,shop:(kind:'machines'|'seeds'|'kitchen')=>boolean):FarmResult{
  if(m.op==='wood-special-buy'){
   const d=FARM_SPECIAL_WOOD_SEEDS.find(d=>d.kind===m.kind);if(!d||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>5)return{toast:'请选择特殊树种和1–5批整数数量'};
   if(!shop('seeds'))return{toast:'请到育苗柜交换树种'};if(level<d.level)return{toast:`农耕${d.level}级解锁这种树种`};if(d.requiresTrial&&!this.state(owner).trial.unlockedAt)return{toast:'先完成神秘育林试验，再配育神秘种'};return this.exchange(owner,d.input,d.output,d.count,m.quantity,m.expectedInputs);
  }
  if(m.op==='wood-special-craft'){
   const d=FARM_SPECIAL_WOOD_RECIPES.find(d=>d.id===m.recipe);if(!d||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>20)return{toast:'请选择有效配方和1–20批整数数量'};if(!shop(d.shop))return{toast:d.shop==='kitchen'?'请到丰收加工坊制作料理':d.shop==='seeds'?'请到育苗柜配育种源':'请到园艺店配制材料'};if(level<d.level)return{toast:`农耕${d.level}级解锁这个配方`};return this.exchange(owner,d.input,d.output,d.count,m.quantity,m.expectedInputs);
  }
  if(m.op==='wood-trial-start'||m.op==='wood-trial-submit'){
   if(!shop('seeds'))return{toast:'请到育苗柜参加神秘育林试验'};if(level<FARM_MYSTIC_TRIAL.level)return{toast:'农耕9级可以参加神秘育林试验'};const s=this.state(owner);if(s.trial.unlockedAt!==null)return{toast:'神秘育林资格已永久取得'};
   if(m.op==='wood-trial-start'){if(s.trial.startedAt!==null)return{toast:'试验已经开始，材料可分次提交'};s.trial.startedAt=now;this.save(owner,s);return{changed:true,toast:'试验已开始，材料可分次提交，没有期限'};}
   if(s.trial.startedAt===null)return{toast:'请先领取神秘育林试验'};if(!FARM_MYSTIC_TRIAL_ITEMS.includes(m.item)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>3)return{toast:'请选择试验材料和1–3份整数数量'};
   const have=s.trial.delivered[m.item];if(m.expectedDelivered!==have||m.quantity>3-have)return{toast:'这项材料的提交进度已变化'};if(!this.game.take(owner,m.item,m.quantity))return{toast:'背包里的材料不足'};s.trial.delivered[m.item]+=m.quantity;if(FARM_MYSTIC_TRIAL_ITEMS.every(i=>s.trial.delivered[i]===3))s.trial.unlockedAt=now;this.save(owner,s);return{changed:true,toast:s.trial.unlockedAt?'神秘育林资格已取得，可以永久配育神秘种':'材料已提交，剩余材料随时补交'};
  }
  if(m.op==='wood-natural-seeding'){if(typeof m.enabled!=='boolean')return{toast:'自然散种开关无效'};const s=this.state(owner);if(s.naturalSeeding.enabled===m.enabled)return{toast:m.enabled?'自然散种已开启':'自然散种已关闭'};s.naturalSeeding={enabled:m.enabled,nextAt:m.enabled?now+FARM_SPECIAL_WOOD_RULES.spreadMs:null};this.save(owner,s);return{changed:true,ownerChanged:owner,toast:m.enabled?'自然散种已开启，24小时后尝试落种':'自然散种已关闭，现有树木保留'};}
  return{toast:'育林操作无效'};
 }
 advance(owner:number,now:number){const s=this.state(owner),turn=s.naturalSeeding.enabled?farmWoodSpreadTurn(s.naturalSeeding.nextAt,now):null;if(!turn)return false;this.woodland.advance(owner,turn.at);const cursor=this.row(owner)?.cursor??0,before=this.snapshot(owner,'field',turn.at),parents=farmWoodSpreadParents(before.woodTrees??[],cursor);let grown=0,attempted=0;
  for(const parent of parents){if(grown>=FARM_SPECIAL_WOOD_RULES.spreadMax||this.woodland.rows(owner).length>=FARM_WOODLAND_RULES.maxTrees)break;if(!parent.matureAt||parent.matureAt>turn.at)continue;attempted++;
   for(const[c,r]of farmWoodSpreadCells(owner,parent,turn.at)){const current=this.snapshot(owner,'field',now);if(farmWoodPlacementProblem(current,c,r))continue;const candidate={...parent,id:'spread-candidate',c,r,plantedAt:turn.at,growthMs:0,lastAt:turn.at,matureAt:null,stage:0 as const,fertilized:false,blocked:false,tapper:null,specialCycle:null,moss:null,seedReady:false,seedReadyAt:null},after={...current,woodTrees:[...(current.woodTrees??[]),candidate]};if(farmPlacementProblem(current,after,this.occupants(owner)))continue;this.woodland.spawn(owner,parent.kind,c,r,turn.at);grown++;break;}
  }
  s.naturalSeeding.nextAt=turn.nextAt;this.save(owner,s,cursor+Math.max(1,attempted));this.woodland.advance(owner,now);this.woodland.refreshBlocked(owner);return true;
 }
}
