import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { INVENTORY_RULES as R, INVENTORY_TOOLS, isInventoryTool, farmStorageCapacity, type InventoryStack, type InventoryState, type FarmFacilityKind, type ChestColor } from '@cziu/shared';

export function inventoryTransaction<T>(db:DatabaseSync,fn:()=>T):T{db.exec('savepoint inventory_mutation');try{const value=fn();db.exec('release inventory_mutation');return value;}catch(error){db.exec('rollback to inventory_mutation; release inventory_mutation');throw error;}}
const validItem=(item:unknown):item is string=>typeof item==='string'&&item.length>0&&item.length<=160;
export function inventoryTotals(slots:readonly (InventoryStack|null)[]):Record<string,number>{const counts:Record<string,number>=Object.create(null);for(const s of slots)if(s&&!isInventoryTool(s.item)&&s.count){counts[s.item]=(counts[s.item]??0)+s.count;if(!Number.isSafeInteger(counts[s.item]))throw Error('Inventory total overflow');}return counts;}
function parseBag(raw:string):Record<string,number>{const bag=JSON.parse(raw);if(!bag||typeof bag!=='object'||Array.isArray(bag)||Object.entries(bag).some(([item,n])=>!validItem(item)||!Number.isSafeInteger(n)||Number(n)<0||isInventoryTool(item)))throw Error('Invalid inventory aggregate; original data preserved');return bag;}
function validate(slots:unknown,allowZero:boolean):asserts slots is (InventoryStack|null)[]{const ids=new Set<string>(),tools=new Set<string>();if(!Array.isArray(slots))throw Error('Invalid inventory slots');for(const s of slots){if(s===null)continue;if(!s||typeof s!=='object'||typeof s.stackId!=='string'||!s.stackId||ids.has(s.stackId)||!validItem(s.item)||!Number.isSafeInteger(s.count)||s.count<(allowZero?0:1)||s.count>R.stackMax)throw Error('Invalid inventory stack; original data preserved');ids.add(s.stackId);if(isInventoryTool(s.item)){if(s.count!==1||tools.has(s.item))throw Error('Invalid permanent tool stack');tools.add(s.item);}}}
const padding=(slots:(InventoryStack|null)[])=>{const n=Math.max(R.minimumSlots,Math.ceil((slots.length+(slots.every(Boolean)?R.rowSlots:0))/R.rowSlots)*R.rowSlots);while(slots.length<n)slots.push(null);};
const insert=(slots:(InventoryStack|null)[],s:InventoryStack)=>{const free=slots.indexOf(null);if(free>=0)slots[free]=s;else slots.push(s);};
function reconcile(slots:(InventoryStack|null)[],bag:Record<string,number>){const totals=inventoryTotals(slots);for(const item of new Set([...Object.keys(totals),...Object.keys(bag)])){let delta=(bag[item]??0)-(totals[item]??0);if(delta>0){for(const s of slots)if(s?.item===item&&s.count<R.stackMax){const n=Math.min(delta,R.stackMax-s.count);s.count+=n;delta-=n;if(!delta)break;}while(delta){const n=Math.min(delta,R.stackMax);insert(slots,{stackId:randomUUID(),item,count:n});delta-=n;}}else if(delta<0){for(let i=slots.length-1;i>=0&&delta<0;i--){const s=slots[i];if(s?.item!==item)continue;const n=Math.min(-delta,s.count);s.count-=n;delta+=n;}}}padding(slots);}
interface BagRow {bag:string;inventory_order:string;inventory_stacks:string;inventory_revision:number;inventory_version:number}

/** Aggregate compatibility and exact user stacks are one SQLite write boundary. */
export class BagInventory {
 constructor(private readonly db:DatabaseSync){const names=new Set((db.prepare('pragma table_info(accounts)').all() as {name:string}[]).map(c=>c.name));for(const[name,type]of [['inventory_stacks',"text not null default '[]'"],['inventory_revision','integer not null default 0'],['inventory_version','integer not null default 0']])if(!names.has(name))db.exec(`alter table accounts add column ${name} ${type}`);}
 state(owner:number):InventoryState{return inventoryTransaction(this.db,()=>this.load(owner));}
 private load(owner:number):InventoryState{
  const row=this.db.prepare('select bag,inventory_order,inventory_stacks,inventory_revision,inventory_version from accounts where id=?').get(owner) as BagRow|undefined;if(!row)throw Error('Inventory account missing');
  const bag=parseBag(row.bag),claimed=!!this.db.prepare("select 1 from sqlite_master where type='table' and name='farm_accounts'").get()&&!!this.db.prepare('select 1 from farm_accounts where acct=? and claimed=1').get(owner);
  let slots:(InventoryStack|null)[];
  if(row.inventory_version===0){
   const order:unknown=JSON.parse(row.inventory_order);if(!Array.isArray(order))throw Error('Invalid legacy inventory order');const seen=new Set<string>();
   slots=order.map(item=>{if(item===null)return null;if(!validItem(item))throw Error('Invalid legacy item');if(seen.has(item)||isInventoryTool(item)&&!claimed)return null;seen.add(item);return {stackId:randomUUID(),item,count:isInventoryTool(item)?1:0};});
   if(!slots.length&&claimed){const seed=Object.keys(bag).find(id=>id.startsWith('seed_'));slots=[...INVENTORY_TOOLS.slice(0,3),seed??null,...INVENTORY_TOOLS.slice(3)].map(item=>item?{stackId:randomUUID(),item,count:isInventoryTool(item)?1:0}:null);}
  }else{if(row.inventory_version!==1)throw Error('Unsupported inventory version; source preserved');slots=JSON.parse(row.inventory_stacks);validate(slots,true);}
  const before=JSON.stringify(slots);if(claimed)for(const item of INVENTORY_TOOLS)if(!slots.some(s=>s?.item===item))insert(slots,{stackId:randomUUID(),item,count:1});
  reconcile(slots,bag);
  if(row.inventory_version!==1||JSON.stringify(slots)!==before){this.write(owner,slots,row.inventory_revision+1);return {revision:row.inventory_revision+1,slots};}
  return {revision:row.inventory_revision,slots};
 }
 write(owner:number,slots:(InventoryStack|null)[],revision:number){validate(slots,true);padding(slots);const bag=inventoryTotals(slots);this.db.prepare('update accounts set bag=?,inventory_stacks=?,inventory_order=?,inventory_revision=?,inventory_version=1 where id=?').run(JSON.stringify(bag),JSON.stringify(slots),JSON.stringify(slots.map(s=>s?.item??null)),revision,owner);}
 change(owner:number,item:string,delta:number):boolean{return inventoryTransaction(this.db,()=>{if(!validItem(item)||!Number.isSafeInteger(delta)||delta===0||isInventoryTool(item))return false;const state=this.load(owner),bag=inventoryTotals(state.slots),next=(bag[item]??0)+delta;if(!Number.isSafeInteger(next)||next<0)return false;bag[item]=next;reconcile(state.slots,bag);this.write(owner,state.slots,state.revision+1);return true;});}
}

export interface InventoryChestRow {owner:number;id:string;kind:FarmFacilityKind;c:number;r:number;slots:string;name:string;storage_revision:number;chest_color:ChestColor}
export function initializeChestInventory(db:DatabaseSync){const columns=new Set((db.prepare('pragma table_info(farm_facilities)').all() as {name:string}[]).map(c=>c.name));if(!columns.has('storage_revision'))db.exec('alter table farm_facilities add column storage_revision integer not null default 1');if(!columns.has('chest_color'))db.exec("alter table farm_facilities add column chest_color text not null default 'natural'");db.exec(`create trigger if not exists inventory_chest_revision after update of slots,c,r,kind,name,chest_color on farm_facilities when new.slots<>old.slots or new.c<>old.c or new.r<>old.r or new.kind<>old.kind or new.name<>old.name or new.chest_color<>old.chest_color begin update farm_facilities set storage_revision=old.storage_revision+1 where id=new.id and owner=new.owner;end;`);}
export function chestInventorySlots(db:DatabaseSync,row:InventoryChestRow):(InventoryStack|null)[]{
 const raw:unknown=JSON.parse(row.slots);if(!Array.isArray(raw)||raw.length>farmStorageCapacity(row.kind))throw Error('Invalid chest slots; source preserved');const ids=new Set<string>();
 const slots=Array.from({length:farmStorageCapacity(row.kind)},(_,i)=>{const s=raw[i];if(s===null||s===undefined)return null;if(!s||!validItem(s.item)||isInventoryTool(s.item)||!Number.isSafeInteger(s.count)||s.count<1||s.count>R.stackMax)throw Error('Invalid chest quantity');if(s.stackId!==undefined&&(typeof s.stackId!=='string'||!s.stackId||ids.has(s.stackId)))throw Error('Invalid chest stack identity');const stackId=s.stackId??randomUUID();ids.add(stackId);return {stackId,item:s.item,count:s.count};});
 if(JSON.stringify(slots)!==row.slots){db.prepare('update farm_facilities set slots=? where owner=? and id=?').run(JSON.stringify(slots),row.owner,row.id);row.slots=JSON.stringify(slots);row.storage_revision=Number(db.prepare('select storage_revision from farm_facilities where owner=? and id=?').get(row.owner,row.id)!.storage_revision);}
 return slots;
}
