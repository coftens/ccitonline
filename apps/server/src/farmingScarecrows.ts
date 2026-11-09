import type {DatabaseSync} from 'node:sqlite';
import {FARM_CROPS,FARM_RARECROW_VARIANTS,FARM_SCARECROWS,FARM_SCARECROW_RULES,farmCropVariants,type FarmRarecrowVariant,type FarmScarecrowEntry,type FarmScarecrowState,type FarmScarecrowStateMsg} from '@cziu/shared';
import type {Game} from './game';import type {FarmResult} from './farming';
const ridOk=(rid:unknown):rid is string=>typeof rid==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(rid);
/** Existing server-owned first-found item history is the durable collection; no client progress is accepted. */
export class FarmingScarecrows {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){}
 private facts(owner:number){
  const account=this.db.prepare('select found,banned_until from accounts where id=?').get(owner) as {found:string;banned_until:number}|undefined;
  const farm=this.db.prepare('select claimed,harvests,water from farm_accounts where acct=?').get(owner) as {claimed:number;harvests:number;water:number}|undefined;
  if(!account||account.banned_until>this.clock()||!farm?.claimed)return null;
  const raw:unknown=JSON.parse(account.found||'{}');if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid collection history');
  const found=raw as Record<string,unknown>,has=(item:string)=>Object.hasOwn(found,item)&&typeof found[item]==='number'&&Number.isFinite(found[item])&&(found[item] as number)>0;
  const orders=(this.db.prepare("select count(*) n from farm_orders where acct=? and status='done'").get(owner) as {n:number}).n;
  const shares=this.db.prepare("select 1 from sqlite_master where type='table' and name='farm_share_claims'").get()?(this.db.prepare('select count(*) n from farm_share_claims c join farm_share_baskets b on b.id=c.basket where b.owner=? and c.acct<>b.owner').get(owner) as {n:number}).n:0;
  const machines=['farm_seed_maker','farm_preserves_jar','farm_juicer','farm_dehydrator','farm_oil_maker'].filter(has).length;
  const flower=FARM_CROPS.some(c=>c.produceType==='flower'&&farmCropVariants(c.item).some(has));
  const crops=FARM_CROPS.filter(c=>c.produceType!=='material'&&farmCropVariants(c.item).some(has)).length;
  const water=farm.water>=1||['farm_basic_retaining_soil','farm_retaining_soil','farm_deluxe_retaining_soil'].some(has);
  return {has,farm,orders,shares,machines,flower,crops,water};
 }
 state(owner:number|null,rid:string,retryAfterMs=0):FarmScarecrowState{
  const base:FarmScarecrowState={t:'farmScarecrows',acct:owner,rid,at:this.clock(),available:false,entries:[],deluxeUnlocked:false,collected:0,total:8};
  if(!ridOk(rid))return {...base,reason:'收藏请求编号无效'};
  if(!Number.isSafeInteger(owner)||!owner||owner<1)return {...base,acct:null,reason:'登录后才能查看守田收藏'};
  if(retryAfterMs>0)return {...base,reason:'收藏正在更新，稍后再刷新',retryAfterMs:Math.ceil(retryAfterMs)};
  try{
   const f=this.facts(owner);if(!f)return {...base,reason:'先领取自己的农田与农具'};
   const checks:Record<FarmRarecrowVariant,{progress:number;target:number;progressText:string}>={
    rare_1:{progress:f.farm.harvests,target:16,progressText:`收获 ${Math.min(16,f.farm.harvests)}/16 株`},
    rare_2:{progress:f.orders,target:1,progressText:`采购交付 ${Math.min(1,f.orders)}/1 单`},
    rare_3:{progress:f.machines,target:2,progressText:`加工设备 ${Math.min(2,f.machines)}/2 类`},
    rare_4:{progress:Number(f.water),target:1,progressText:f.water?'已体验省水照料':'升级水壶，或获得保水土'},
    rare_5:{progress:Number(f.flower),target:1,progressText:f.flower?'已收集花作物':'收集任一种花作物'},
    rare_6:{progress:Number(f.has('farm_iron_bar')),target:1,progressText:f.has('farm_iron_bar')?'已获得铁锭':'获得1份铁锭'},
    rare_7:{progress:Number(f.shares>=1||f.orders>=3),target:1,progressText:`分享被领 ${Math.min(1,f.shares)}/1 份，或采购 ${Math.min(3,f.orders)}/3 单`},
    rare_8:{progress:f.crops,target:8,progressText:`田作图鉴 ${Math.min(8,f.crops)}/8 种`},
   };
   const entries:FarmScarecrowEntry[]=FARM_RARECROW_VARIANTS.map(variant=>{const d=FARM_SCARECROWS[variant],c=checks[variant];return {variant,item:d.item,name:d.name,owned:f.has(d.item),eligible:c.progress>=c.target,progress:Math.min(c.target,Math.max(0,c.progress)),target:c.target,progressText:c.progressText,description:d.description};});
   const collected=entries.filter(e=>e.owned).length;return {...base,available:true,entries,collected,deluxeUnlocked:collected===8};
  }catch{return {...base,reason:'收藏暂时无法读取，请稍后刷新'};}
 }
 read(owner:number|null,message:FarmScarecrowStateMsg,retryAfterMs=0){return !message||message.t!=='farmScarecrows'||message.op!=='state'?this.state(null,''):this.state(owner,message.rid,retryAfterMs);}
 unlocked(owner:number){return this.state(owner,'scarecrow-unlock').deluxeUnlocked;}
 claim(owner:number,variant:FarmRarecrowVariant):FarmResult{
  if(!FARM_RARECROW_VARIANTS.includes(variant))return {toast:'请选择有效收藏款'};const state=this.state(owner,'scarecrow-claim-check'),entry=state.entries.find(e=>e.variant===variant);
  if(!state.available||!entry)return {toast:state.reason??'收藏暂时不可领取'};if(entry.owned)return {toast:'这款已经领取过，想多摆一件可以补购'};if(!entry.eligible)return {toast:entry.description};
  this.game.give(owner,entry.item);return {changed:true,toast:state.collected===7?'八款已集齐，豪华稻草人图样已解锁':`${entry.name}已放入背包，永久收藏已登记`};
 }
 buy(owner:number,variant:FarmRarecrowVariant,quantity:number):FarmResult{
  if(!FARM_RARECROW_VARIANTS.includes(variant)||!Number.isSafeInteger(quantity)||quantity<1||quantity>FARM_SCARECROW_RULES.maxBuy)return {toast:'请选择已收藏款和1–5的整数数量'};
  const d=FARM_SCARECROWS[variant];if(!this.game.found(owner,d.item))return {toast:'先完成条件领取这款收藏，再补购复制品'};
  if(!this.game.spend(owner,FARM_SCARECROW_RULES.copyPrice*quantity))return {toast:'校园币不足'};this.game.give(owner,d.item,quantity);return {changed:true,toast:`${d.name}×${quantity}已收入背包`};
 }
}
