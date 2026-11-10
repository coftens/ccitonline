import {randomUUID,randomInt} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {farmFurnaceRecipe,farmFurnaceInputsValid,type FarmFurnaceBatch,type FarmFurnaceState} from '@cziu/shared';
import type {Game} from './game';import type {FarmResult} from './farming';
interface Carrier {owner:number;id:string;kind:string;c:number;r:number}
interface Row extends Carrier {revision:number;at:number;batch_json:string|null}
/** Farming owns the transaction. Stored batch version/inputs/output remain authoritative across restarts. */
export class FarmingFurnace {
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now,private readonly extra:()=>number=()=>randomInt(2)){
  db.exec(`create table if not exists farm_furnace_batches(owner integer not null,id text primary key,revision integer not null default 0,at integer not null,batch_json text);
   create trigger if not exists farm_furnace_deleted after delete on farm_facilities begin delete from farm_furnace_batches where owner=old.owner and id=old.id;end;`);
 }
 private rows(owner:number){return this.db.prepare("select s.*,f.kind,f.c,f.r from farm_furnace_batches s join farm_facilities f on f.id=s.id and f.owner=s.owner where s.owner=? and f.kind='heavy_furnace'").all(owner) as unknown as Row[];}
 private row(f:Carrier){return f.kind==='heavy_furnace'?this.rows(f.owner).find(r=>r.id===f.id&&r.c===f.c&&r.r===f.r):undefined;}
 private batch(row:Row):FarmFurnaceBatch|null{
  if(row.batch_json===null)return null;const b=JSON.parse(row.batch_json) as FarmFurnaceBatch,r=farmFurnaceRecipe(b?.recipe);
  if(!r||b.version!==1||typeof b.id!=='string'||!b.id||!farmFurnaceInputsValid(r,b.inputs)||b.output!==r.output||![5,6].includes(b.count)||!Number.isSafeInteger(b.startedAt)||!Number.isSafeInteger(b.readyAt)||b.startedAt<0||b.readyAt<=b.startedAt||b.readyAt-b.startedAt>86400000)throw Error('Invalid furnace batch; original data preserved');
  return b;
 }
 initialize(f:Carrier,now=this.clock()){if(f.kind!=='heavy_furnace')throw Error('Invalid furnace');if(!this.row(f))this.db.prepare('insert into farm_furnace_batches(owner,id,at) values(?,?,?)').run(f.owner,f.id,now);}
 state(f:Carrier,now=this.clock()):FarmFurnaceState{const row=this.row(f);if(!row)throw Error('Furnace state missing');const at=Math.max(row.at,now),batch=this.batch(row);return{revision:row.revision,at,status:!batch?'empty':at>=batch.readyAt?'ready':'working',batch};}
 advance(owner:number,now=this.clock()){let changed=false;for(const row of this.rows(owner)){const b=this.batch(row),at=Math.max(row.at,now);if(at===row.at)continue;if(b&&row.at<b.readyAt&&at>=b.readyAt)changed=true;this.db.prepare('update farm_furnace_batches set at=? where owner=? and id=?').run(at,owner,row.id);}return changed;}
 private checked(f:Carrier,revision:unknown){const row=this.row(f);return row&&Number.isSafeInteger(revision)&&row.revision===revision?row:null;}
 start(f:Carrier,revision:unknown,recipeId:unknown,inputs:unknown,now=this.clock()):FarmResult{
  const row=this.checked(f,revision);if(!row)return{toast:'熔炉位置或状态已变化，请重新点击'};if(this.batch(row))return{toast:'先领取这一批金属，再投入下一批'};
  const recipe=farmFurnaceRecipe(recipeId);if(!recipe||!farmFurnaceInputsValid(recipe,inputs))return{toast:'请选实际矿石；一批同矿25份或石英5份，另需3煤'};
  if(Object.entries(inputs).some(([id,n])=>this.game.count(row.owner,id)<n))return{toast:'本批矿石或煤不足，没有投入材料'};
  const at=Math.max(row.at,now),roll=this.extra();if(roll!==0&&roll!==1)throw Error('Invalid furnace roll');const batch:FarmFurnaceBatch={version:1,id:randomUUID(),recipe:recipe.id,inputs:{...inputs},output:recipe.output,count:(5+roll) as 5|6,startedAt:at,readyAt:at+recipe.minutes*60000};
  for(const[id,n]of Object.entries(inputs))if(!this.game.take(row.owner,id,n))throw Error('Furnace inputs changed');
  if(this.db.prepare('update farm_furnace_batches set at=?,revision=revision+1,batch_json=? where owner=? and id=? and revision=? and batch_json is null').run(at,JSON.stringify(batch),row.owner,row.id,row.revision).changes!==1)throw Error('Furnace batch changed');
  return{changed:true,ownerChanged:row.owner,effect:{tool:'seed',cells:[[row.c,row.r]]},toast:`已开炉，${recipe.minutes}分钟后点击领取${recipe.name}`};
 }
 collect(f:Carrier,revision:unknown,batchId:unknown,now=this.clock()):FarmResult{
  const row=this.checked(f,revision);if(!row)return{toast:'熔炉状态已变化，请重新点击'};const b=this.batch(row),at=Math.max(row.at,now);
  if(!b||b.id!==batchId)return{toast:'这一批已变化，请重新点击'};if(at<b.readyAt)return{toast:'这一炉还没有完成'};
  const before=this.game.count(row.owner,b.output);this.game.give(row.owner,b.output,b.count);if(this.game.count(row.owner,b.output)!==before+b.count)throw Error('Furnace output changed');
  if(this.db.prepare('update farm_furnace_batches set at=?,revision=revision+1,batch_json=null where owner=? and id=? and revision=?').run(at,row.owner,row.id,row.revision).changes!==1)throw Error('Furnace collect changed');
  return{changed:true,ownerChanged:row.owner,effect:{tool:'harvest',cells:[[row.c,row.r]],item:b.output,count:b.count,drops:[{c:row.c,r:row.r,item:b.output,count:b.count}]},toast:`这一炉已收好，获得${farmFurnaceRecipe(b.recipe)!.name}×${b.count}`};
 }
 pick(f:Carrier,revision:unknown):FarmResult{const row=this.checked(f,revision);if(!row)return{toast:'熔炉状态已变化'};if(this.batch(row))return{toast:'先领完本批金属，再收回熔炉'};this.game.give(row.owner,'farm_heavy_furnace');if(this.db.prepare('delete from farm_facilities where owner=? and id=? and c=? and r=?').run(row.owner,row.id,row.c,row.r).changes!==1)throw Error('Furnace changed');return{changed:true,ownerChanged:row.owner,toast:'空熔炉已完整收回背包'};}
}
