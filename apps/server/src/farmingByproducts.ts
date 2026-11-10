/** Every caller is inside Farming's request transaction, including all Game inventory writes. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_FACILITIES,ITEM_BY_ID,farmByproductRecipe,farmByproductInputsValid,farmIsByproductFacility,type FarmByproductBatch,type FarmByproductState} from '@cziu/shared';
import type {Game} from './game';
import type {FarmResult} from './farming';
interface Carrier {owner:number;id:string;kind:string;c:number;r:number}
interface Row extends Carrier {revision:number;at:number;batch_json:string|null}
export class FarmingByproducts {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
  db.exec(`create table if not exists farm_byproduct_batches(owner integer not null,id text primary key,revision integer not null default 0,at integer not null,batch_json text);
   create trigger if not exists farm_byproduct_deleted after delete on farm_facilities begin delete from farm_byproduct_batches where owner=old.owner and id=old.id;end;`);
 }
 private rows(owner:number){return this.db.prepare("select s.*,f.kind,f.c,f.r from farm_byproduct_batches s join farm_facilities f on f.id=s.id and f.owner=s.owner where s.owner=? and f.kind in ('soy_processor','compost_bin')").all(owner) as unknown as Row[];}
 private row(f:Carrier){return this.rows(f.owner).find(r=>r.id===f.id&&r.kind===f.kind&&r.c===f.c&&r.r===f.r);}
 private batch(row:Row):FarmByproductBatch|null{
  if(row.batch_json===null)return null;const b=JSON.parse(row.batch_json) as FarmByproductBatch,recipe=farmByproductRecipe(b?.recipe);
  if(!recipe||recipe.kind!==row.kind||typeof b.id!=='string'||!b.id||!farmByproductInputsValid(recipe,b.inputs)||!b.outputs||typeof b.outputs!=='object'||Array.isArray(b.outputs)||Object.keys(b.outputs).length!==Object.keys(recipe.outputs).length||Object.entries(recipe.outputs).some(([id,n])=>b.outputs[id]!==n)||!Number.isSafeInteger(b.startedAt)||!Number.isSafeInteger(b.readyAt)||b.readyAt-b.startedAt!==recipe.minutes*60_000)throw Error('Invalid byproduct batch; preserve original data');
  return b;
 }
 initialize(f:Carrier,now=this.clock()){
  if(!farmIsByproductFacility(f.kind))throw Error('Invalid byproduct facility');
  if(!this.row(f))this.db.prepare('insert into farm_byproduct_batches(owner,id,at) values(?,?,?)').run(f.owner,f.id,now);
 }
 state(f:Carrier,now=this.clock()):FarmByproductState{
  const row=this.row(f);if(!row)throw Error('Byproduct facility state missing');const at=Math.max(row.at,now),batch=this.batch(row);
  return{revision:row.revision,at,status:!batch?'empty':at>=batch.readyAt?'ready':'working',batch};
 }
 advance(owner:number,now=this.clock()){
  let changed=false;for(const row of this.rows(owner)){const b=this.batch(row),at=Math.max(row.at,now);if(row.at===at)continue;if(b&&row.at<b.readyAt&&at>=b.readyAt)changed=true;this.db.prepare('update farm_byproduct_batches set at=? where owner=? and id=?').run(at,owner,row.id);}return changed;
 }
 private checked(f:Carrier,revision:unknown){const row=this.row(f);return row&&Number.isSafeInteger(revision)&&row.revision===revision?row:null;}
 start(f:Carrier,revision:unknown,recipeId:unknown,inputs:unknown,now=this.clock()):FarmResult{
  const row=this.checked(f,revision);if(!row)return{toast:'设备位置或状态已变化，请重新点击'};
  if(this.batch(row))return{toast:'先领取这一批成品，再投下一批'};
  const recipe=farmByproductRecipe(recipeId);if(!recipe||recipe.kind!==row.kind||!farmByproductInputsValid(recipe,inputs))return{toast:'配方或所选材料不匹配，请重新查看'};
  if(Object.entries(inputs).some(([id,n])=>this.game.count(row.owner,id)<n))return{toast:recipe.id==='soy_milk'?'黄豆须同品质2份':'所选原料数量不足'};
  const at=Math.max(row.at,now),batch:FarmByproductBatch={id:randomUUID(),recipe:recipe.id,inputs:{...inputs},outputs:{...recipe.outputs},startedAt:at,readyAt:at+recipe.minutes*60_000};
  for(const[id,n]of Object.entries(inputs))if(!this.game.take(row.owner,id,n))throw Error('Byproduct inputs changed');
  const result=this.db.prepare('update farm_byproduct_batches set at=?,revision=revision+1,batch_json=? where owner=? and id=? and revision=? and batch_json is null').run(at,JSON.stringify(batch),row.owner,row.id,row.revision);if(result.changes!==1)throw Error('Byproduct batch changed');
  return{changed:true,ownerChanged:row.owner,effect:{tool:'seed',cells:[[row.c,row.r]]},toast:`${recipe.name}已开始，${recipe.minutes}分钟后直接点击设备领取`};
 }
 collect(f:Carrier,revision:unknown,batchId:unknown,now=this.clock()):FarmResult{
  const row=this.checked(f,revision);if(!row)return{toast:'设备状态已变化，请重新点击'};const b=this.batch(row),at=Math.max(row.at,now);
  if(!b||typeof batchId!=='string'||b.id!==batchId)return{toast:'这一批已经变化，请重新点击'};
  if(at<b.readyAt)return{toast:'这批还没有完成'};
  for(const[id,n]of Object.entries(b.outputs)){const before=this.game.count(row.owner,id);this.game.give(row.owner,id,n);if(this.game.count(row.owner,id)!==before+n)throw Error('Byproduct output inventory changed');}
  const result=this.db.prepare('update farm_byproduct_batches set at=?,revision=revision+1,batch_json=null where owner=? and id=? and revision=?').run(at,row.owner,row.id,row.revision);if(result.changes!==1)throw Error('Byproduct batch changed');
  const drops=Object.entries(b.outputs).map(([item,count])=>({c:row.c,r:row.r,item,count}));
  return{changed:true,ownerChanged:row.owner,effect:{tool:'harvest',cells:[[row.c,row.r]],item:drops[0].item,count:drops[0].count,drops},toast:'收得'+drops.map(d=>`${ITEM_BY_ID[d.item].name}×${d.count}`).join('、')};
 }
 pick(f:Carrier,revision:unknown):FarmResult{
  const row=this.checked(f,revision);if(!row||!farmIsByproductFacility(row.kind))return{toast:'设备状态已变化，请重新点击'};
  if(this.batch(row))return{toast:'先完成并领取本批产物，再收回设备'};
  this.game.give(row.owner,FARM_FACILITIES[row.kind].item);
  if(this.db.prepare('delete from farm_facilities where owner=? and id=? and c=? and r=?').run(row.owner,row.id,row.c,row.r).changes!==1)throw Error('Byproduct facility changed');
  return{changed:true,ownerChanged:row.owner,toast:'空设备已完整收回背包'};
 }
}
