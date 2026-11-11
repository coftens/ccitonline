import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {CHEST_COLORS,INVENTORY_RULES as R,ITEM_BY_ID,isInventoryTool,inventoryContainerKey,farmIsChest,type InventoryContainer,type InventoryContainerState,type InventoryMessage,type InventoryMsg,type InventorySlotRef,type InventoryStack,type InventoryState,type FarmSpace} from '@cziu/shared';
import type {Game,Pos} from './game';
import type {Farming} from './farming';
import {inventoryTransaction,inventoryTotals,chestInventorySlots,type InventoryChestRow} from './inventoryData';

export interface InventoryActor {owner:number;pos:Pos;farmOwner:number|null;farmSpace:FarmSpace;mounted:boolean}
interface Loaded extends InventoryContainerState {row?:InventoryChestRow}
class Rejected extends Error {}
const reject=(text:string):never=>{throw new Rejected(text);};
const sameStack=(a:InventoryStack|null,b:unknown)=>a===null?b===null:!!b&&typeof b==='object'&&a.stackId===(b as InventoryStack).stackId&&a.item===(b as InventoryStack).item&&a.count===(b as InventoryStack).count;
const knownContainer=(value:unknown):value is InventoryContainer=>{
 if(!value||typeof value!=='object')return false;const c=value as InventoryContainer;
 return c.kind==='bag'||c.kind==='chest'&&typeof c.id==='string'&&c.id.length>0&&c.id.length<=160&&Number.isSafeInteger(c.c)&&Number.isSafeInteger(c.r)&&(c.space==='field'||c.space==='greenhouse');
};
const totals=(states:Loaded[])=>inventoryTotals(states.flatMap(s=>s.slots));
const conserved=(a:Record<string,number>,b:Record<string,number>)=>[...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>(a[k]??0)===(b[k]??0));

/** Each gesture validates two precise slot snapshots before any write, in one savepoint. */
export class Inventory {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly farm:Farming,private readonly cleanText:(text:string)=>string=text=>text){
  db.exec('create table if not exists inventory_receipts(owner integer not null,rid text not null,fingerprint text not null,at integer not null,primary key(owner,rid))');
 }
 private load(actor:InventoryActor,container:InventoryContainer,cache:Map<string,Loaded>):Loaded{
  if(!knownContainer(container))return reject('储物位置无效');const key=inventoryContainerKey(container),cached=cache.get(key);if(cached)return cached;
  let state:Loaded;
  if(container.kind==='bag')state={container:{kind:'bag'},...this.game.inventory.state(actor.owner)};
  else{
   if(actor.farmOwner!==actor.owner||actor.farmSpace!==container.space||actor.mounted)reject('只能在自己的当前菜园空间打开箱子');
   const row=this.db.prepare('select * from farm_facilities where owner=? and id=?').get(actor.owner,container.id) as unknown as InventoryChestRow|undefined;
   if(!row||!farmIsChest(row.kind)||row.c!==container.c||row.r!==container.r)reject('箱子已移动或收回，请重新打开');
   const error=this.farm.inventoryAccess(actor.owner,actor.pos,container.space,container.c,container.r);if(error)reject(error);
   const slots=chestInventorySlots(this.db,row!);state={container:{...container},revision:row!.storage_revision,slots,name:row!.name,color:row!.chest_color,row:row!};
  }
  cache.set(key,state);return state;
 }
 private reference(actor:InventoryActor,ref:InventorySlotRef,cache:Map<string,Loaded>):Loaded{
  if(!ref||typeof ref!=='object'||!Number.isSafeInteger(ref.revision)||!Number.isSafeInteger(ref.index)||!knownContainer(ref.container))return reject('物品位置无效');
  const state=this.load(actor,ref.container,cache);
  if(state.revision!==ref.revision||ref.index<0||ref.index>=state.slots.length||!sameStack(state.slots[ref.index],ref.stack))reject('物品已经变化，已刷新背包与箱子，请重新选择');
  return state;
 }
 private save(actor:InventoryActor,states:Loaded[]){
  const ids=new Set<string>();for(const state of states)for(const s of state.slots)if(s){if(ids.has(s.stackId))throw Error('Duplicate stack identity');ids.add(s.stackId);}
  for(const state of states){if(state.container.kind==='bag')this.game.inventory.write(actor.owner,state.slots,state.revision+1);else this.db.prepare('update farm_facilities set slots=?,name=?,chest_color=? where owner=? and id=?').run(JSON.stringify(state.slots),state.name??'',state.color??'natural',actor.owner,state.container.id);}
  if(states.some(s=>s.container.kind==='chest'))this.farm.inventoryChanged(actor.owner);
 }
 private requested(m:InventoryMsg):InventoryContainer[]{
  if(m.op==='state')return Array.isArray(m.containers)?m.containers.filter(knownContainer).slice(0,3):[];
  if(m.op==='swap'||m.op==='transfer')return [m.source?.container,m.target?.container].filter(knownContainer);
  return [m.container].filter(knownContainer);
 }
 private reply(actor:InventoryActor,m:InventoryMsg,accepted:boolean,reason?:string):InventoryMessage{
  let bag:InventoryState|null=null;try{bag=this.game.inventory.state(actor.owner);}catch{/* Corrupt source stays untouched. */}
  const containers:InventoryContainerState[]=[],cache=new Map<string,Loaded>();
  for(const c of this.requested(m))if(c.kind==='chest'&&!cache.has(inventoryContainerKey(c)))try{const {row,...state}=this.load(actor,c,cache);containers.push(state);}catch{/* Unreachable or private chests are never disclosed. */}
  return {t:'inventory',rid:typeof m.rid==='string'?m.rid:'',accepted,...(reason?{reason}:{}),bag,containers};
 }
 handle(actor:InventoryActor,m:InventoryMsg):InventoryMessage{
  if(!Number.isSafeInteger(actor.owner)||actor.owner<=0||!this.db.prepare('select 1 from accounts where id=? and banned_until<=?').get(actor.owner,Date.now()))return {t:'inventory',rid:typeof m.rid==='string'?m.rid:'',accepted:false,reason:'请先登录有效账号',bag:null,containers:[]};
  try{return inventoryTransaction(this.db,()=>{
   if(typeof m.rid!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(m.rid))reject('物品操作编号无效');
   if(!['state','swap','transfer','sort','chest-style'].includes(m.op))reject('物品操作无效');
   if(m.op==='state'){
    if(m.containers!==undefined&&(!Array.isArray(m.containers)||m.containers.length>3||m.containers.some(c=>!knownContainer(c))))reject('一次最多打开三个储物位置');
    const cache=new Map<string,Loaded>();this.load(actor,{kind:'bag'},cache);for(const c of m.containers??[])this.load(actor,c,cache);return this.reply(actor,m,true);
   }
   const fingerprint=createHash('sha256').update(JSON.stringify(m)).digest('hex'),receipt=this.db.prepare('select fingerprint from inventory_receipts where owner=? and rid=?').get(actor.owner,m.rid);
   if(receipt){if(receipt.fingerprint!==fingerprint)reject('重复的操作编号，请重新选择');return this.reply(actor,m,true);}
   const cache=new Map<string,Loaded>();
   if(m.op==='swap'||m.op==='transfer'){
    const source=this.reference(actor,m.source,cache),target=this.reference(actor,m.target,cache),a=source.slots[m.source.index],b=target.slots[m.target.index];
    if(source===target&&m.source.index===m.target.index)reject('请选择另一个位置');
    if(!a)reject('来源位置没有物品');
    const before=totals([...cache.values()]);
    if(source!==target&&(a!.count===0||b?.count===0||isInventoryTool(a!.item)||b&&isInventoryTool(b.item)))reject('农具和用完的物品位置只能在背包内调整');
    if(m.op==='swap'){source.slots[m.source.index]=b;target.slots[m.target.index]=a;}
    else{
     if(isInventoryTool(a!.item)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>a!.count)reject('请选择这栈实际拥有的整数数量');
     if(b&&b.item!==a!.item)reject('拆出的物品只能放入空位或同种物品');
     if((b?.count??0)+m.quantity>R.stackMax)reject('目标物品栈放不下，本次没有移动');
     if(b)b.count+=m.quantity;else target.slots[m.target.index]={stackId:m.quantity===a!.count?a!.stackId:randomUUID(),item:a!.item,count:m.quantity};
     a!.count-=m.quantity;if(a!.count===0)source.slots[m.source.index]=null;
    }
    if(!conserved(before,totals([...cache.values()])))throw Error('Inventory conservation failed');
   }else{
    if(!knownContainer(m.container)||!Number.isSafeInteger(m.revision))reject('储物位置无效');
    const state=this.load(actor,m.container,cache);if(state.revision!==m.revision)reject('物品已经变化，已刷新后重新选择');
    if(m.op==='chest-style'){
     if(state.container.kind!=='chest'||!(CHEST_COLORS as readonly string[]).includes(m.color)||typeof m.name!=='string'||m.name.length>64||[...m.name.trim()].length>12||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(m.name))reject('请选择箱子颜色，名称最多12个字');
     if(this.cleanText(m.name.trim())!==m.name.trim())reject('箱名里有不合适的文字，请换一个');
     state.color=m.color;state.name=m.name.trim();
    }else{
     if(!['category','quantity','merge'].includes(m.mode)||m.protectHotbar!==undefined&&typeof m.protectHotbar!=='boolean')reject('整理方式无效');
     const before=totals([state]),length=state.slots.length,start=state.container.kind==='bag'&&m.protectHotbar!==false?R.protectedSlots:0,prefix=state.slots.slice(0,start),tail=state.slots.slice(start).filter((s):s is InventoryStack=>s!==null);
     if(m.mode==='merge'){
      for(let i=0;i<tail.length;i++){const a=tail[i];if(isInventoryTool(a.item))continue;for(let j=i+1;j<tail.length&&a.count<R.stackMax;j++){const b=tail[j];if(a.item!==b.item)continue;const n=Math.min(b.count,R.stackMax-a.count);a.count+=n;b.count-=n;if(b.count===0){tail.splice(j,1);j--;}}}
     }else tail.sort((a,b)=>m.mode==='quantity'?b.count-a.count||a.item.localeCompare(b.item):(ITEM_BY_ID[a.item]?.cat??'tool').localeCompare(ITEM_BY_ID[b.item]?.cat??'tool')||(ITEM_BY_ID[a.item]?.name??a.item).localeCompare(ITEM_BY_ID[b.item]?.name??b.item)||a.item.localeCompare(b.item));
     state.slots=[...prefix,...tail];while(state.slots.length<length)state.slots.push(null);
     if(!conserved(before,totals([state])))throw Error('Inventory sort conservation failed');
    }
   }
   this.save(actor,[...cache.values()]);
   this.db.prepare('insert into inventory_receipts(owner,rid,fingerprint,at) values(?,?,?,?)').run(actor.owner,m.rid,fingerprint,Date.now());
   return this.reply(actor,m,true);
  });}catch(error){return this.reply(actor,m,false,error instanceof Rejected?error.message:'背包操作没有完成，原物品已保留，请稍后重试');}
 }
}
