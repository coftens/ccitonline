import {createHash,randomUUID} from 'node:crypto';import type {DatabaseSync} from 'node:sqlite';
import {FARM_DELIVERY_RULES as R,FARM_DELIVERY_POINTS,ITEM_BY_ID,farmDeliveryBikeId,farmOrderItemCount,farmOrderPickProblem,type FarmDeliveryState,type FarmDeliveryCargo,type FarmDeliveryMsg,type FarmDeliveryMessage,type DeliveryBikeAppearance} from '@cziu/shared';
import type {Game} from './game';import type {Farming} from './farming';
interface Row {owner:number;revision:number;x:number;y:number;line:number;cargo:string|null}
export interface DeliveryActor {owner:number;x:number;y:number;line:number;allowed:boolean;riding:boolean;occupied:boolean}
class Denied extends Error{}
const deny=(text:string):never=>{throw new Denied(text);};
export class FarmDelivery {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly farming:Farming){db.exec(`create table if not exists farm_delivery(owner integer primary key,revision integer not null default 1,x real not null,y real not null,line integer not null default 1,cargo text);create table if not exists farm_delivery_receipts(owner integer not null,rid text not null,fingerprint text not null,primary key(owner,rid))`);}
 private transaction<T>(fn:()=>T):T{this.db.exec('savepoint delivery_action');try{const result=fn();this.db.exec('release delivery_action');return result;}catch(error){this.db.exec('rollback to delivery_action;release delivery_action');throw error;}}
 private row(owner:number){return this.db.prepare('select * from farm_delivery where owner=?').get(owner) as Row|undefined;}
 state(owner:number):FarmDeliveryState{
  const row=this.row(owner),harvests=this.farming.personal(owner).harvests,cargo=row?.cargo?JSON.parse(row.cargo) as FarmDeliveryCargo:null;
  if(cargo&&(!cargo.items||Object.entries(cargo.items).some(([item,n])=>!Object.hasOwn(ITEM_BY_ID,item)||!Number.isSafeInteger(n)||n<=0)||farmOrderItemCount(cargo.items)>R.capacity))throw Error('Invalid delivery cargo; source preserved');
  return {owner,unlocked:harvests>=R.unlockHarvests,harvests,revision:row?.revision??0,bikeId:farmDeliveryBikeId(owner),x:row?.x??R.home.x,y:row?.y??R.home.y,line:row?.line??1,cargo};
 }
 appearance(owner:number):DeliveryBikeAppearance{const s=this.state(owner),count=s.cargo?farmOrderItemCount(s.cargo.items):0;return {kind:'delivery',owner,count,crates:Math.ceil(count/R.perCrate),line:s.line};}
 position(owner:number,x:number,y:number,line:number){if(!Number.isFinite(x+y)||!Number.isSafeInteger(line)||line<1)return;this.db.prepare('update farm_delivery set x=?,y=?,line=? where owner=?').run(x,y,line,owner);}
 private ensure(owner:number,line:number){const s=this.state(owner);if(!s.unlocked)deny(`再手收${R.unlockHarvests-s.harvests}次解锁运货三轮`);this.db.prepare('insert or ignore into farm_delivery(owner,x,y,line) values(?,?,?,?)').run(owner,R.home.x,R.home.y,line);}
 handle(actor:DeliveryActor,m:FarmDeliveryMsg):FarmDeliveryMessage{
  const reply=(accepted:boolean,reason?:string,effect?:FarmDeliveryMessage['effect']):FarmDeliveryMessage=>{let state:FarmDeliveryState|null=null;try{state=this.state(actor.owner);}catch{}return {t:'farmDelivery',rid:typeof m.rid==='string'?m.rid:'',accepted,...(reason?{reason}:{}),...(effect?{effect}:{}),state};};
  if(!Number.isSafeInteger(actor.owner)||!this.db.prepare('select 1 from accounts where id=? and banned_until<=?').get(actor.owner,Date.now()))return {t:'farmDelivery',rid:typeof m.rid==='string'?m.rid:'',accepted:false,reason:'请先登录有效账号',state:null};
  try{return this.transaction(()=>{
   if(typeof m.rid!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(m.rid)||!['state','load','unload','return','recall'].includes(m.op))deny('运货操作无效');
   if(m.op==='state'){if(this.state(actor.owner).unlocked){this.ensure(actor.owner,actor.line);if(actor.allowed&&!actor.occupied)this.db.prepare('update farm_delivery set line=? where owner=?').run(actor.line,actor.owner);}return reply(true);}
   this.ensure(actor.owner,actor.line);const fingerprint=createHash('sha256').update(JSON.stringify(m)).digest('hex'),old=this.db.prepare('select fingerprint from farm_delivery_receipts where owner=? and rid=?').get(actor.owner,m.rid);if(old){if(old.fingerprint!==fingerprint)deny('操作编号已使用，请重新选择');return reply(true);}
   const state=this.state(actor.owner);if(!Number.isSafeInteger(m.revision)||m.revision!==state.revision)deny('车上货物已变化，已刷新后请重新选择');
   if(!actor.allowed||actor.riding||actor.occupied)deny('先在室外停车下车，再操作自己的货车');
   const atHome=Math.hypot(actor.x-R.home.x,actor.y-R.home.y)<=R.reach,near=actor.line===state.line&&Math.hypot(actor.x-state.x,actor.y-state.y)<=R.reach;
   if(m.op==='recall'){
    if(!atHome)deny('请到实践园门外装车位调回空车');if(state.cargo)deny('车上还有货，请先到原停放位置取回或送达');this.db.prepare('update farm_delivery set x=?,y=?,line=?,revision=revision+1 where owner=?').run(R.home.x,R.home.y,actor.line,actor.owner);
   }else{
    if(!near)deny('请到同一分线的本人货车旁操作');
    if(m.op==='load'){
     if(!atHome||Math.hypot(state.x-R.home.x,state.y-R.home.y)>R.reach)deny('请把空车停到实践园门外装车位');if(state.cargo)deny('本车已有一张采购单的货物，先送达或取回');
     const order=this.farming.orders(actor.owner).active.find(o=>o.id===m.orderId);if(!order)deny('这张采购单不在进行中');
     const raw=this.db.prepare('select bag from accounts where id=?').get(actor.owner)!,bag=JSON.parse(String(raw.bag)) as Record<string,number>,problem=farmOrderPickProblem(bag,order!.input,order!.box??{},m.items);if(problem)deny(problem);if(farmOrderItemCount(m.items)>R.capacity)deny('一车最多装32份，多的可继续用背包交付');
     for(const[item,n]of Object.entries(m.items))if(!this.game.take(actor.owner,item,n))throw Error('Delivery load stock changed');
     const cargo:FarmDeliveryCargo={tripId:randomUUID(),orderId:order!.id,title:order!.title,place:order!.place,items:{...m.items}};this.db.prepare('update farm_delivery set cargo=?,revision=revision+1 where owner=?').run(JSON.stringify(cargo),actor.owner);
    }else{
     const cargo=state.cargo;if(!cargo)deny('车上没有待处理的货物');
     if(m.op==='return'){for(const[item,n]of Object.entries(cargo!.items))this.game.give(actor.owner,item,n);}
     else{
      const point=FARM_DELIVERY_POINTS.find(p=>p.place===cargo!.place);if(!point||Math.hypot(actor.x-point.x,actor.y-point.y)>R.reach||Math.hypot(state.x-point.x,state.y-point.y)>R.reach+1)deny('请骑到这张单对应的食堂采购台，再停车卸货');
      const order=this.farming.orders(actor.owner).active.find(o=>o.id===cargo!.orderId);if(!order)deny('采购单已取消或完成，请在车旁取回原货物');const error=this.farming.receiveDeliveryCargo(actor.owner,order!,cargo!.items);if(error)deny(error+'，可先在车旁取回原货物');
     }
     this.db.prepare('update farm_delivery set cargo=null,revision=revision+1 where owner=?').run(actor.owner);
    }
   }
   this.db.prepare('insert into farm_delivery_receipts(owner,rid,fingerprint) values(?,?,?)').run(actor.owner,m.rid,fingerprint);return reply(true,undefined,m.op);
  });}catch(error){return reply(false,error instanceof Denied?error.message:'运货操作未完成，原物品已保留');}
 }
}
