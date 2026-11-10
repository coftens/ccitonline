import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_MUSHROOM_LOG_RULES,FARM_MUSHROOM_BASES,FARM_WOOD_TREES,ITEM_BY_ID,farmCalendar,farmCellSpace,farmMushroomLogNeighbors,farmMushroomLogProgress,
 type FarmMushroomBase,type FarmMushroomLogProduct,type FarmMushroomLogNeighbors,type FarmMushroomLogState,type FarmWoodTree} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';
export interface MushroomCarrier {owner:number;id:string;kind:string;c:number;r:number}
interface MushroomRow extends MushroomCarrier {started_at:number;at:number;batch_id:string;progress_ms:number;ready_at:number;product_json:string|null;neighbors_json:string|null}
const MINUTE=60_000;
/** A stable keyed stream: input order and read frequency never reroll a batch. */
export function farmMushroomLogRoll(owner:number,id:string,batch:string,neighbors:FarmMushroomLogNeighbors):FarmMushroomLogProduct{
 let draw=0;const random=()=>createHash('sha256').update(`${owner}:${id}:${batch}:${draw++}`).digest().readUInt32BE(0)/0x1_0000_0000;
 const base=():FarmMushroomBase=>{const n=random();return n<.8075?'forage_commonmushroom':n<.95?'forage_redmushroom':'forage_purplemushroom';};
 const count=Math.min(5,Math.max(1,Math.floor(neighbors.treeCount/2)*(random()<.5?1:2))),pool:FarmMushroomBase[]=[];
 for(let n=0;n<Math.max(1,Math.floor(3*neighbors.treeCount/4));n++)pool.push(base());
 for(const kind of Object.keys(FARM_WOOD_TREES))for(let n=0;n<(neighbors.matureKinds[kind as keyof typeof FARM_WOOD_TREES]??0);n++)pool.push(kind==='oak'?'forage_morel':kind==='pine'?'forage_chanterelle':kind==='mystic'?'forage_purplemushroom':kind==='maple'?(random()<.9?'forage_redmushroom':'forage_purplemushroom'):base());
 const selected=pool[Math.floor(random()*pool.length)];let grade=0;while(grade<3&&random()<neighbors.qualityChance)grade++;
 const quality=(['normal','silver','gold','iridium'] as const)[grade];return {item:selected+(grade?'_'+quality:''),base:selected,quality,count};
}
/** Every tree advance calls this before mutating old topology/ecology; ready snapshots are frozen at completion. */
export class FarmingMushrooms {
 awardXp:(owner:number,xp:number,harvests?:number)=>void=(owner,xp,harvests=0)=>{this.db.prepare('update farm_accounts set xp=xp+?,harvests=harvests+? where acct=?').run(xp,harvests,owner);};
 treesAt:(owner:number,at:number)=>FarmWoodTree[]=()=>[];
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
  db.exec(`create table if not exists farm_mushroom_logs(owner integer not null,id text primary key,started_at integer not null,at integer not null,batch_id text not null,progress_ms real not null default 0,ready_at integer not null default 0,product_json text,neighbors_json text);
   create trigger if not exists farm_mushroom_log_deleted after delete on farm_facilities begin delete from farm_mushroom_logs where owner=old.owner and id=old.id;end;`);
 }
 private rows(owner:number){return this.db.prepare("select s.*,f.kind,f.c,f.r from farm_mushroom_logs s join farm_facilities f on f.owner=s.owner and f.id=s.id where s.owner=? and f.kind='mushroom_log'").all(owner) as unknown as MushroomRow[];}
 private row(carrier:MushroomCarrier){return this.rows(carrier.owner).find(r=>r.id===carrier.id&&r.c===carrier.c&&r.r===carrier.r&&carrier.kind==='mushroom_log');}
 private neighbors(row:MushroomCarrier,at:number){return farmMushroomLogNeighbors(this.treesAt(row.owner,at),row.c,row.r,at);}
 private project(row:MushroomRow,at:number):MushroomRow{
  const now=Math.max(row.at,at),next={...row,at:now};if(row.ready_at)return next;
  const work=farmMushroomLogProgress(row.at,now,FARM_MUSHROOM_LOG_RULES.workMs-row.progress_ms);next.progress_ms=Math.min(FARM_MUSHROOM_LOG_RULES.workMs,row.progress_ms+work.earned);
  if(work.completedAt!==null){const neighbors=this.neighbors(row,work.completedAt);next.ready_at=work.completedAt;next.neighbors_json=JSON.stringify(neighbors);next.product_json=JSON.stringify(farmMushroomLogRoll(row.owner,row.id,row.batch_id,neighbors));}
  return next;
 }
 private save(row:MushroomRow,expectedBatch=row.batch_id){const result=this.db.prepare('update farm_mushroom_logs set started_at=?,at=?,batch_id=?,progress_ms=?,ready_at=?,product_json=?,neighbors_json=? where owner=? and id=? and batch_id=?').run(row.started_at,row.at,row.batch_id,row.progress_ms,row.ready_at,row.product_json,row.neighbors_json,row.owner,row.id,expectedBatch);if(result.changes!==1)throw Error('Mushroom batch changed');}
 initialize(carrier:MushroomCarrier,at=this.clock()){
  if(carrier.kind!=='mushroom_log'||farmCellSpace(carrier.c,carrier.r)!=='field')throw Error('Mushroom log requires field');
  if(this.row(carrier))return;this.db.prepare('insert into farm_mushroom_logs(owner,id,started_at,at,batch_id) values(?,?,?,?,?)').run(carrier.owner,carrier.id,at,at,randomUUID());
 }
 advance(owner:number,at=this.clock()):boolean{
  let changed=false;for(const row of this.rows(owner)){const next=this.project(row,at),ready=next.ready_at!==row.ready_at;
   // Save every elapsed segment before woodland clocks advance, making later historical reads unnecessary.
   if(next.at!==row.at||ready){this.save(next);changed ||= ready||Math.floor(next.progress_ms/MINUTE)!==Math.floor(row.progress_ms/MINUTE);}
  }return changed;
 }
 state(carrier:MushroomCarrier,at=this.clock()):FarmMushroomLogState{
  const row=this.row(carrier);if(!row)throw Error('Mushroom log state missing');const next=this.project(row,at),ready=!!next.ready_at,cal=farmCalendar(next.at),remaining=FARM_MUSHROOM_LOG_RULES.workMs-next.progress_ms;
  const readyAt=ready?next.ready_at:farmMushroomLogProgress(next.at,next.at+FARM_MUSHROOM_LOG_RULES.workMs,remaining).completedAt;
  return {status:ready?'ready':'working',batchId:next.batch_id,startedAt:next.started_at,at:next.at,progressMs:next.progress_ms,requiredMs:FARM_MUSHROOM_LOG_RULES.workMs,readyAt,nextChangeAt:ready?null:Math.min(readyAt??cal.nextDayAt,cal.nextDayAt),rate:cal.weather==='rain'?2:1,neighbors:ready?JSON.parse(next.neighbors_json!):this.neighbors(row,next.at),product:ready?JSON.parse(next.product_json!):null};
 }
 private checked(carrier:MushroomCarrier,batch:unknown){const row=this.row(carrier);return row&&typeof batch==='string'&&row.batch_id===batch?row:null;}
 collect(carrier:MushroomCarrier,batch:unknown,at=this.clock()):FarmResult{
  const current=this.checked(carrier,batch);if(!current)return {toast:'蘑菇木或批次已变化，请重新点击'};const row=this.project(current,at);if(!row.ready_at)return {toast:'这批菌菇还在生长'};
  const product=JSON.parse(row.product_json!) as FarmMushroomLogProduct;assertProduct(product);const before=this.game.count(row.owner,product.item);this.game.give(row.owner,product.item,product.count);if(this.game.count(row.owner,product.item)!==before+product.count)throw Error('Mushroom yield missing');
  this.awardXp(row.owner,FARM_MUSHROOM_LOG_RULES.xp);
  this.save({...row,started_at:row.at,batch_id:randomUUID(),progress_ms:0,ready_at:0,product_json:null,neighbors_json:null},current.batch_id);
  return {changed:true,ownerChanged:row.owner,effect:{tool:'harvest',cells:[[row.c,row.r]],item:product.item,count:product.count,drops:[{c:row.c,r:row.r,item:product.item,count:product.count}]},toast:`收得${ITEM_BY_ID[product.item].name}×${product.count}，农耕经验+5；下一批从现在开始`};
 }
 pick(carrier:MushroomCarrier,batch:unknown,discardProgress:unknown,at=this.clock()):FarmResult{
  const current=this.checked(carrier,batch);if(!current)return {toast:'蘑菇木或批次已变化，请重新点击'};const row=this.project(current,at);
  if(row.ready_at)return {toast:'先领取这批菌菇，再确认收回蘑菇木'};if(discardProgress!==true)return {toast:'收回会丢失本批未完成进度，请明确确认'};
  this.game.give(row.owner,'farm_mushroom_log');const deleted=this.db.prepare("delete from farm_facilities where owner=? and id=? and kind='mushroom_log' and c=? and r=?").run(row.owner,row.id,row.c,row.r);if(deleted.changes!==1)throw Error('Mushroom log changed');
  return {changed:true,ownerChanged:row.owner,toast:'蘑菇木已收回，本批未完成进度已放弃'};
 }
}
function assertProduct(product:FarmMushroomLogProduct){if(!FARM_MUSHROOM_BASES.includes(product.base)||!Object.hasOwn(ITEM_BY_ID,product.item)||!Number.isInteger(product.count)||product.count<1||product.count>5)throw Error('Invalid mushroom batch');}
