import {farmToolDuration,type FarmToolEnchantment} from '@cziu/shared';
import {createHash,randomUUID} from 'node:crypto';import type {DatabaseSync} from 'node:sqlite';
import {FARM_TRUFFLE_RULES,FARM_TRUFFLE_FEED_RECIPES,FARM_TOOL_REACH,farmTruffleDoor,farmTruffleQuality,farmQualityItem,farmLevel,farmInputPlan,farmExactResourceInputs,farmCellCenter,farmCellValid,farmSceneRoute,farmSceneBlocker,farmFacilityCells,farmGiantContains,farmRestorationCell,farmGreenhouseExteriorCell,type FarmView,type FarmTruffleState,type FarmTruffleAppearance,type FarmTruffleOuting,type FarmTruffleMsg} from '@cziu/shared';
import type {Game,Pos} from './game';import type {FarmResult} from './farming';
interface Stored {qualified:boolean;revision:number;day:string;used:number;lastStartAt:number;outing:FarmTruffleOuting|null;routeVersion?:number}
interface Shelter {owner:number;id:string;kind:'truffle_shelter';c:number;r:number}
interface Dig {toolRevision:number;controller:string;outingId:string;index:number;pointRevision:number;readyAt:number;expiresAt:number}
const today=(at:number)=>new Date(at+8*3600000).toISOString().slice(0,10),key=(c:number,r:number)=>`${c},${r}`;
export class FarmingTruffleForaging {
 hoeState:(owner:number)=>FarmToolEnchantment=()=>({effect:null,revision:0});
 awardXp:(owner:number,xp:number,harvests?:number)=>void=(owner,xp,harvests=0)=>{this.db.prepare('update farm_accounts set xp=xp+?,harvests=harvests+? where acct=?').run(xp,harvests,owner);};
 snapshot:(owner:number,at:number)=>FarmView=()=>{throw Error('Truffle snapshot not connected');};
 private readonly online=new Map<number,{controller:string;at:number}>();private readonly digs=new Map<number,Dig>();
 /** Ephemeral action state must follow the outer SQLite transaction, including failures after this service returns. */
 runtimeCheckpoint(owner:number){const online=this.online.get(owner),dig=this.digs.get(owner);return {online:online?{...online}:undefined,dig:dig?{...dig}:undefined};}
 restoreRuntime(owner:number,checkpoint:ReturnType<FarmingTruffleForaging['runtimeCheckpoint']>){if(checkpoint.online)this.online.set(owner,checkpoint.online);else this.online.delete(owner);if(checkpoint.dig)this.digs.set(owner,checkpoint.dig);else this.digs.delete(owner);}
 constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){db.exec('create table if not exists farm_truffle_accounts(owner integer primary key,json text not null)');}
 private load(owner:number):Stored{const row=this.db.prepare('select json from farm_truffle_accounts where owner=?').get(owner) as {json:string}|undefined;return row?JSON.parse(row.json):{qualified:false,revision:1,day:'',used:0,lastStartAt:0,outing:null};}
 private save(owner:number,s:Stored){this.db.prepare('insert into farm_truffle_accounts(owner,json) values(?,?) on conflict(owner) do update set json=excluded.json').run(owner,JSON.stringify(s));}
 shelter(owner:number){return this.db.prepare("select owner,id,kind,c,r from farm_facilities where owner=? and kind='truffle_shelter'").get(owner) as Shelter|undefined;}
 qualify(owner:number){const s=this.load(owner);s.qualified=true;s.revision++;this.save(owner,s);}
 cancelDig(owner:number,controller?:string){if(controller===undefined||this.digs.get(owner)?.controller===controller)this.digs.delete(owner);}
 position(owner:number,pos:Pos,controller:string){const d=this.digs.get(owner);if(!d||d.controller!==controller)return;const p=this.load(owner).outing?.points[d.index];if(!p||pos.b||Math.hypot(pos.x-farmCellCenter(p.c,p.r).x,pos.y-farmCellCenter(p.c,p.r).y)>FARM_TOOL_REACH)this.digs.delete(owner);}
 state(owner:number,now=this.clock()):FarmTruffleState{const s=this.load(owner),dig=this.digs.get(owner);return {revision:s.revision,qualified:s.qualified,shelterId:this.shelter(owner)?.id??null,at:now,active:this.online.has(owner),usedToday:s.day===today(now)?s.used:0,nextStartAt:s.lastStartAt?s.lastStartAt+FARM_TRUFFLE_RULES.cooldownMs:0,outing:s.outing,dig:dig&&dig.expiresAt>=now?{outingId:dig.outingId,index:dig.index,pointRevision:dig.pointRevision,readyAt:dig.readyAt}:null};}
 appearance(owner:number):FarmTruffleAppearance|null{const shelter=this.shelter(owner);if(!shelter)return null;const s=this.load(owner);return {pig:s.outing?.pig??{...farmTruffleDoor(shelter.c,shelter.r),phase:'idle',route:[],routeRemainingMs:0,target:null},active:this.online.has(owner)};}
 private eligible(view:FarmView,shelter:Shelter){
  const used=new Set([...view.plots,...(view.devices??[]),...(view.debris??[]),...(view.pots??[]),...(view.tea??[]),...(view.trees??[]),...(view.woodTrees??[]),...(view.decorations??[]),...(view.flooring??[])].map(p=>key(p.c,p.r)));for(const f of view.facilities??[])for(const[c,r]of farmFacilityCells(f))used.add(key(c,r));
  const trees=(view.woodTrees??[]).filter(t=>['oak','maple','pine','mahogany'].includes(t.kind)&&!!t.matureAt),cells:{c:number;r:number}[]=[],door=farmTruffleDoor(shelter.c,shelter.r);
  for(let r=shelter.r-7;r<=shelter.r+10;r++)for(let c=shelter.c-8;c<=shelter.c+9;c++){
   const p=farmCellCenter(c,r);if(!farmCellValid(c,r)||used.has(key(c,r))||Math.max(Math.abs(p.x-door.x),Math.abs(p.y-door.y))>FARM_TRUFFLE_RULES.searchRadius*2)continue;
   if(view.tools.greenhouseOwned&&farmGreenhouseExteriorCell(c,r)||view.restoration?.reserved&&farmRestorationCell(c,r)||(view.giants??[]).some(g=>farmGiantContains(g,c,r)))continue;
   if(!trees.some(t=>Math.max(Math.abs(t.c-c),Math.abs(t.r-r))<=FARM_TRUFFLE_RULES.treeRadius))continue;
   cells.push({c,r});
  }return cells;
 }
 private route(out:FarmTruffleOuting,view:FarmView,to:{x:number;y:number}):boolean{
  const route=farmSceneRoute(view,out.pig,to);if(!route)return false;out.pig.route=route.slice(1);out.pig.routeRemainingMs=route.slice(1).reduce((n,p,i)=>n+Math.hypot(p[0]-route[i][0],p[1]-route[i][1])/FARM_TRUFFLE_RULES.walkSpeed*1000,0);out.pig.phase='walking';return true;
 }
 private repair(owner:number,s:Stored,now:number):boolean{
  const shelter=this.shelter(owner),out=s.outing;if(!shelter||!out)return false;const view=this.snapshot(owner,now),block=farmSceneBlocker(view),door=farmTruffleDoor(shelter.c,shelter.r);let changed=s.routeVersion!==2;s.routeVersion=2;
  if(block.circleBlocked(out.pig.x,out.pig.y,.28)){out.pig={...out.pig,...door,phase:'waiting',route:[],routeRemainingMs:0};changed=true;}
  if(out.index>=FARM_TRUFFLE_RULES.points){if(!out.pig.route.length&&Math.hypot(out.pig.x-door.x,out.pig.y-door.y)<.01){s.outing=null;return true;}if(changed||out.pig.phase!=='walking'||!this.validRoute(out,block))return this.route(out,view,door)||changed;return changed;}
  const point=out.points[out.index],valid=this.eligible(view,shelter),available=valid.some(p=>p.c===point.c&&p.r===point.r)&&!!farmSceneRoute(view,door,farmCellCenter(point.c,point.r));
  if(!available){const other=new Set(out.points.filter(p=>p.index!==point.index).map(p=>key(p.c,p.r))),replacement=valid.find(p=>!other.has(key(p.c,p.r))&&!!farmSceneRoute(view,out.pig,farmCellCenter(p.c,p.r)));
   if(!replacement){out.pig.target=null;if(Math.hypot(out.pig.x-door.x,out.pig.y-door.y)>.01){if(out.pig.phase!=='waiting'||!this.validRoute(out,block)){if(!this.route(out,view,door)){out.pig.route=[];out.pig.routeRemainingMs=0;}changed=true;}}else if(out.pig.phase!=='waiting'||out.pig.route.length){out.pig.route=[];out.pig.routeRemainingMs=0;changed=true;}out.pig.phase='waiting';return changed;}
   point.c=replacement.c;point.r=replacement.r;point.revision++;this.digs.delete(owner);changed=true;
  }
  out.pig.target={c:point.c,r:point.r,ready:!!point.item};const target=farmCellCenter(point.c,point.r);
  if(Math.hypot(out.pig.x-target.x,out.pig.y-target.y)<.01){const phase=point.item?'ready':'sniffing';if(out.pig.phase!==phase){out.pig.phase=phase;point.status=phase;out.pig.route=[];out.pig.routeRemainingMs=0;changed=true;}}
  else if(changed||out.pig.phase!=='walking'||!this.validRoute(out,block)){if(this.route(out,view,target))point.status='walking';else{out.pig.phase='waiting';out.pig.route=[];out.pig.routeRemainingMs=0;}changed=true;}
  return changed;
 }
 private validRoute(out:FarmTruffleOuting,block:ReturnType<typeof farmSceneBlocker>){let from={x:out.pig.x,y:out.pig.y};for(const[x,y]of out.pig.route){if(!block.segmentFree(from,{x,y}))return false;from={x,y};}return out.pig.route.length>0;}
 /** Only main's authoritative presence tick supplies active time. A state read or reconnect cannot create elapsed credit. */
 tick(owner:number,active:boolean,controller:string,now=this.clock()):boolean{
  const previous=this.online.get(owner),elapsed=previous&&previous.controller===controller&&now>=previous.at&&now-previous.at<=2000?now-previous.at:0;
  if(active)this.online.set(owner,{controller,at:previous?.controller===controller?Math.max(previous.at,now):now});else{this.online.delete(owner);this.digs.delete(owner);}
  const s=this.load(owner);if(!s.outing)return !!previous!==active;let changed=this.repair(owner,s,now),remaining=elapsed;
  const out=s.outing;if(out){if((out.pig.phase==='walking'||out.pig.phase==='waiting'&&out.pig.route.length>0)&&remaining>0){while(out.pig.route.length&&remaining>0){const[x,y]=out.pig.route[0],dist=Math.hypot(x-out.pig.x,y-out.pig.y),needed=dist/FARM_TRUFFLE_RULES.walkSpeed*1000;if(remaining>=needed){out.pig.x=x;out.pig.y=y;out.pig.route.shift();remaining-=needed;}else{const k=remaining/needed;out.pig.x+=(x-out.pig.x)*k;out.pig.y+=(y-out.pig.y)*k;remaining=0;}}out.pig.routeRemainingMs=Math.max(0,out.pig.routeRemainingMs-(elapsed-remaining));changed=true;if(!out.pig.route.length)this.repair(owner,s,now);}
   if(s.outing&&out.pig.phase==='sniffing'&&remaining>0){const p=out.points[out.index];p.sniffMs=Math.min(FARM_TRUFFLE_RULES.sniffMs,p.sniffMs+remaining);changed=true;if(p.sniffMs>=FARM_TRUFFLE_RULES.sniffMs){const row=this.db.prepare('select xp from farm_accounts where acct=?').get(owner) as {xp:number},u=createHash('sha256').update(`${owner}:${out.id}:${p.index}`).digest().readUInt32BE(0)/0x1_0000_0000;p.quality=farmTruffleQuality(farmLevel(row.xp),u);p.item=farmQualityItem('farm_truffle',p.quality);p.status='ready';out.pig.phase='ready';out.pig.target!.ready=true;}}
  }
  if(changed){s.revision++;this.save(owner,s);}return changed||!!previous!==active;
 }
 handle(owner:number,m:FarmTruffleMsg,pos:Pos,controller:string,now=this.clock()):FarmResult{
  if(m.op==='truffle-feed-craft'){
   const recipe=FARM_TRUFFLE_FEED_RECIPES.find(r=>r.id===m.recipe);if(!recipe||!Number.isInteger(m.quantity)||m.quantity<1||m.quantity>20)return{toast:'请选择1–20份采菌粮配方'};const input=Object.fromEntries(Object.entries(recipe.input).map(([id,n])=>[id,n*m.quantity])),bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(owner) as {bag:string}).bag),plan=farmInputPlan(bag,input);if(!farmExactResourceInputs(plan?.items,m.expectedInputs))return{toast:'粮包实际材料已变化，请刷新后重试'};for(const[id,n]of Object.entries(plan!.items))if(!this.game.take(owner,id,n))throw Error('Truffle feed changed');this.game.give(owner,'farm_truffle_feed',m.quantity);return{changed:true,toast:'采菌粮包已收入背包'};
  }
  const s=this.load(owner),shelter=this.shelter(owner);if(!shelter)return{toast:'先在本人菜园放好采菌小棚'};if(this.repair(owner,s,now)){s.revision++;this.save(owner,s);}
  if(m.op==='truffle-start'||m.op==='truffle-shelter-pick'){
   if(m.id!==shelter.id||m.c!==shelter.c||m.r!==shelter.r||m.expectedRevision!==s.revision)return{toast:'采菌伙伴状态已变化，请重新点击'};const door=farmTruffleDoor(shelter.c,shelter.r);if(Math.hypot(pos.x-door.x,pos.y-door.y)>FARM_TOOL_REACH)return{toast:'走近小棚入口再操作'};
   if(s.outing)return{toast:'先完成这趟采菌，伙伴和未挖松露都会保留'};
   if(m.op==='truffle-shelter-pick'){const result=this.db.prepare("delete from farm_facilities where owner=? and id=? and kind='truffle_shelter'").run(owner,shelter.id);if(result.changes!==1)throw Error('Truffle shelter changed');this.game.give(owner,'farm_truffle_shelter');s.revision++;this.save(owner,s);return{changed:true,ownerChanged:owner,toast:'小棚已收回；伙伴资格、今日次数和出发间隔保留'};}
   const used=s.day===today(now)?s.used:0;if(used>=FARM_TRUFFLE_RULES.dailyLimit)return{toast:'今天已出发两次，明天再来采菌'};if(now<s.lastStartAt+FARM_TRUFFLE_RULES.cooldownMs)return{toast:'两趟出发至少间隔两小时'};
   const view=this.snapshot(owner,now),points=this.eligible(view,shelter).filter(p=>!!farmSceneRoute(view,door,farmCellCenter(p.c,p.r))).slice(0,3);if(points.length<3)return{toast:'树旁留3块能走到的未耕空地，再喂采菌粮'};if(!this.game.take(owner,'farm_truffle_feed'))return{toast:'选择一份采菌粮包再点伙伴出发'};
   s.outing={id:randomUUID(),startedAt:now,index:0,points:points.map((p,index)=>({...p,index,revision:1,status:'queued',sniffMs:0,item:null,quality:null})),pig:{...door,phase:'walking',route:[],routeRemainingMs:0,target:null}};s.day=today(now);s.used=used+1;s.lastStartAt=now;s.revision++;this.repair(owner,s,now);this.save(owner,s);const online=this.online.get(owner);if(online)online.at=Math.max(online.at,now);return{changed:true,ownerChanged:owner,toast:'伙伴出发了，跟着它找土里的松露痕迹'};
  }
  if(m.op!=='truffle-dig-start'&&m.op!=='truffle-dig')return {toast:'采菌操作无效'};
  const adjustment=this.hoeState(owner);if(!(adjustment.revision===0&&m.toolRevision===undefined||m.toolRevision===adjustment.revision))return {toast:'锄头调校已变化，请重新点击痕迹'};
  const out=s.outing,point=out?.points[out.index];if(!out||!point||m.outingId!==out.id||m.index!==out.index||m.pointRevision!==point.revision||m.c!==point.c||m.r!==point.r||!point.item||out.pig.phase!=='ready')return{toast:'请重新点击当前已经发现的松露痕迹'};
  if(!Number.isInteger(m.dir)||m.dir<0||m.dir>3)return{toast:'锄头方向无效'};const target=farmCellCenter(point.c,point.r);if(Math.hypot(pos.x-target.x,pos.y-target.y)>FARM_TOOL_REACH){this.digs.delete(owner);return{toast:'走近痕迹再挖取，松露会留在原处'};}
  if(m.op==='truffle-dig-start'){this.digs.set(owner,{toolRevision:adjustment.revision,controller,outingId:out.id,index:out.index,pointRevision:point.revision,readyAt:now+farmToolDuration(FARM_TRUFFLE_RULES.digMs,adjustment.effect),expiresAt:now+3000});return{changed:true};}
  const dig=this.digs.get(owner);if(!dig||dig.toolRevision!==adjustment.revision||dig.controller!==controller||dig.outingId!==out.id||dig.index!==out.index||dig.pointRevision!==point.revision||now<dig.readyAt||now>dig.expiresAt)return{toast:'锄头还未完成这次挖掘，请重新点击痕迹'};
  const item=point.item;this.game.give(owner,item);this.awardXp(owner,FARM_TRUFFLE_RULES.xp);point.status='collected';out.index++;out.pig.phase='waiting';out.pig.target=null;out.pig.route=[];out.pig.routeRemainingMs=0;s.revision++;this.repair(owner,s,now);this.save(owner,s);this.digs.delete(owner);const online=this.online.get(owner);if(online)online.at=Math.max(online.at,now);
  return{changed:true,ownerChanged:owner,effect:{tool:'hoe',cells:[[point.c,point.r]],item,count:1,drops:[{c:point.c,r:point.r,item,count:1}],truffle:{outingId:out.id,index:point.index,dir:m.dir}},toast:'挖到松露，农耕经验+7'};
 }
}
