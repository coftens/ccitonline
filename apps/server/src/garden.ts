import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  farmToolWaterCost,farmToolEnchantment,FARM_AREA, FARM_TOOL_REACH, FARM_PLANT_BY_ID, FARM_FERTILIZERS, GARDEN_MOVE_INTENT_MS, PLAYER_RADIUS,
  farmWaterCapacity, farmScytheCanHarvest, farmCellSpace, farmCellCenter, farmInSpace, farmPotCellValid,
  farmGreenhouseExteriorCell, farmRestorationCell, farmDecorationOccupied, farmGiantContains, farmFacilityCells,
  farmPlacementProblem, farmSceneBlocker, gardenLocationEqual, listDormGardenAnchors, dormGardenActorProblem,
  type GardenMsg, type GardenMessage, type GardenState, type GardenMoveIntent, type GardenPotLocation,
  type DormGardenBinding, type DormGardenPotView, type GardenEffect,
  type Interiors, type FarmSpace, type FarmView, type FarmPotView, type FarmPersonal,
} from '@cziu/shared';
import type { Pos } from './game';
import type { FarmingPots, AnyPotRow } from './farmingPots';
import type { FarmingTea } from './farmingTea';
import type { FarmingSeedGroups } from './farmingSeedGroups';
import { potLocation } from './gardenLocations';
import { soilWet } from './farmingSoil';

export interface GardenActor { owner: number; controller: string; playerId: number; pos: Pos; farmOwner: number | null; farmSpace: FarmSpace; mounted: boolean }
interface IntentRow { owner: number; controller: string; epoch: string; id: string; expires_at: number; json: string }
interface Mutation { changed?: boolean; ownerChanged?: number; toast?: string; effect?: GardenEffect }
const epoch = randomUUID();
const gardenOperations = new Set(['state','bind','move-begin','recovery-begin','move-commit','move-cancel','pot-water','pot-seed','pot-fertilize','pot-harvest','pot-clear','pot-pick','tea-plant','tea-harvest','tea-remove']);
const validRid = (rid: unknown): rid is string => typeof rid === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(rid);
const validLocation = (p: unknown): p is GardenPotLocation => {
 if (!p || typeof p !== 'object') return false;
 const a = p as Record<string, unknown>;
 if (a.kind === 'farm') return Number.isInteger(a.c) && Number.isInteger(a.r) && farmCellSpace(a.c as number,a.r as number) === a.space;
 return a.kind === 'dorm' && typeof a.b === 'string' && a.b.length < 80 && Number.isSafeInteger(a.f) && Number(a.f)>=0 && Number.isSafeInteger(a.room) && Number(a.room)>=0 && (a.anchor==='desk-a'||a.anchor==='desk-b');
};
/** Private account layer. Callers supply the current server Player, never message coordinates or owners. */
export class Garden {
 snapshot: (owner: number, space: FarmSpace, now: number) => FarmView = () => { throw Error('Garden farm snapshot not connected'); };
 occupants: (owner: number, space: FarmSpace) => {x:number;y:number}[] = () => [];
 personal: (owner: number) => FarmPersonal = () => { throw Error('Garden farm tools not connected'); };
 changed: (owner: number) => void = () => {};
 cancelLegacy: (owner: number) => void = () => {};
 private interiors?: Interiors;
 constructor(private readonly db: DatabaseSync, private readonly pots: FarmingPots, private readonly tea: FarmingTea, private readonly seeds: FarmingSeedGroups, private readonly clock: () => number = Date.now) {
  db.exec(`create table if not exists garden_move_intents(owner integer primary key,controller text not null,epoch text not null,id text not null unique,expires_at integer not null,json text not null);
   create table if not exists garden_requests(owner integer not null,rid text not null,op text not null,at integer not null,primary key(owner,rid));`);
  db.prepare('delete from garden_move_intents where epoch<>?').run(epoch);
 }
 setInteriors(interiors: Interiors) { this.interiors = interiors; this.pots.locations.interiors = interiors; }
 binding(owner: number): DormGardenBinding | null { return this.db.prepare('select b,f,room,revision from garden_dorm_bindings where owner=?').get(owner) as DormGardenBinding | undefined ?? null; }
 clear(owner: number, controller?: string) {
  if (controller === undefined) this.db.prepare('delete from garden_move_intents where owner=?').run(owner);
  else this.db.prepare('delete from garden_move_intents where owner=? and controller=?').run(owner, controller);
 }
 private intentRow(owner: number) { return this.db.prepare('select * from garden_move_intents where owner=?').get(owner) as IntentRow | undefined; }
 private matches(owner: number, intent: GardenMoveIntent) {
  const pot = this.pots.allRow(owner,intent.potId), tea = pot ? this.tea.inPot(owner,pot.id) : undefined;
  return !!pot && gardenLocationEqual(potLocation(pot),intent.source) && pot.revision===intent.revision && pot.plant_id===intent.plantId && (pot.crop?pot.cycle:null)===intent.cycle && (tea?.id??null)===intent.teaId && (tea?.revision??null)===intent.teaRevision;
 }
 intent(owner: number, controller?: string, now=this.clock()): GardenMoveIntent | null {
  const row=this.intentRow(owner);if(!row||controller!==undefined&&row.controller!==controller)return null;
  const intent=JSON.parse(row.json) as GardenMoveIntent;
  if(row.epoch!==epoch||row.expires_at<=now||!this.matches(owner,intent)){this.clear(owner,row.controller);return null;}
  return intent;
 }
 private candidate(actor: GardenActor): GardenState['candidate'] {
  const {b,f=0,x,y}=actor.pos;if(actor.farmOwner!==null||!b||!this.interiors)return null;
  const floor=this.interiors.floor(b,f),room=floor?.b.roomAt(x,y);if(!floor||!room||floor.circleBlocked(x,y,PLAYER_RADIUS))return null;
  const anchors=listDormGardenAnchors(this.interiors,{b,f,room:room.id});return anchors.length===2?{b,f,room:room.id,anchors}:null;
 }
 dormPots(owner: number, now=this.clock()): DormGardenPotView[] {
  return this.pots.allRows(owner).flatMap(p=>{const location=potLocation(p);if(location.kind!=='dorm')return [];const resolved=this.pots.locations.resolve(location);return [{id:p.id,revision:p.revision,location,contents:this.pots.contents(p,now),access:resolved.access}];});
 }
 state(actor: GardenActor, now=this.clock()): GardenState {
  const binding=this.binding(actor.owner),personal=this.personal(actor.owner);
  return {owner:actor.owner,at:now,binding,anchors:binding&&this.interiors?listDormGardenAnchors(this.interiors,binding):[],pots:this.dormPots(actor.owner,now),intent:this.intent(actor.owner,actor.controller,now),candidate:this.candidate(actor),tools:{claimed:personal.claimed,water:personal.water,waterLeft:personal.waterLeft,waterMax:farmWaterCapacity(personal.water),scythe:personal.scythe??0,enchantments:personal.enchantments}};
 }
 private actorProblem(actor: GardenActor, location: GardenPotLocation, ignorePot?: string): string | null {
  if(actor.mounted)return '请先下车再照料或搬运盆栽';
  if(location.kind==='dorm'){
   const binding=this.binding(actor.owner);
   if(!binding||binding.b!==location.b||binding.f!==location.f||binding.room!==location.room)return '这里只能操作本人已绑定房间的盆栽';
   if(actor.farmOwner!==null||!this.interiors)return '请进入绑定的宿舍';
   return dormGardenActorProblem(this.interiors,location,{...actor.pos,f:actor.pos.f??0});
  }
  if(actor.farmOwner!==actor.owner||actor.farmSpace!==location.space||!farmInSpace(actor.pos.x,actor.pos.y,location.space,.5))return '请在本人菜园的对应空间操作';
  if(location.space==='greenhouse'&&!this.personal(actor.owner).greenhouseOwned)return '温室尚未修好';
  const at=farmCellCenter(location.c,location.r);if(Math.hypot(at.x-actor.pos.x,at.y-actor.pos.y)>FARM_TOOL_REACH)return '走近目标盆栽或空地再操作';
  const snapshot=this.snapshot(actor.owner,location.space,this.clock()),block=farmSceneBlocker({...snapshot,pots:snapshot.pots?.filter(p=>p.id!==ignorePot)});
  return block.circleBlocked(actor.pos.x,actor.pos.y,PLAYER_RADIUS)||!block.cropInteractionFree(actor.pos,at)?'盆栽前的通道不通，请走近后再操作':null;
 }
 private farmPlacement(actor: GardenActor, p: AnyPotRow, target: Extract<GardenPotLocation,{kind:'farm'}>, now: number): string | null {
  const before=this.snapshot(actor.owner,target.space,now),{c,r}=target;
  if(!farmPotCellValid(c,r))return '这里不能摆放花盆';
  if(target.space==='field'&&(before.tools.greenhouseOwned&&farmGreenhouseExteriorCell(c,r)||before.restoration?.reserved&&farmRestorationCell(c,r)))return '这里是温室或修复保留区';
  if(farmDecorationOccupied(before,c,r,true)||before.giants?.some(g=>farmGiantContains(g,c,r)))return '目标有道路、布置或巨型作物';
  const occupied=(items:readonly {c:number;r:number}[]|undefined)=>items?.some(x=>x.c===c&&x.r===r);
  if(occupied(before.pots?.filter(x=>x.id!==p.id))||occupied(before.tea?.filter(t=>!t.potId))||occupied(before.devices)||occupied(before.facilities?.flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))))||occupied(before.trees)||occupied(before.woodTrees)||occupied(before.debris)||before.plots.some(x=>x.c===c&&x.r===r&&x.crop))return '目标位置已有植株或物品';
  const contents=this.pots.contents(p,now),pot:FarmPotView={id:p.id,revision:p.revision,c,r,...contents,crop:contents.crop?{...contents.crop,c,r}:null,tea:contents.tea?{...contents.tea,c,r}:null};
  const from=potLocation(p),spaces=new Set<FarmSpace>([target.space]);if(from.kind==='farm')spaces.add(from.space);
  for(const space of spaces){
   const source=this.snapshot(actor.owner,space,now),after={...source,pots:[...(source.pots??[]).filter(x=>x.id!==p.id),...(space===target.space?[pot]:[])]};
   const occupants=[...this.occupants(actor.owner,space),...(space===actor.farmSpace?[actor.pos]:[])];
   const problem=farmPlacementProblem(source,after,occupants);if(problem)return problem;
  }
  return null;
 }
 private effect(actor: GardenActor,potId:string,location:GardenPotLocation,tool:GardenEffect['tool'],now:number,drops?:GardenEffect['drops'],from?:GardenPotLocation):GardenEffect {
  const resolved=this.pots.locations.resolve(location),point=resolved.target.kind==='farm'?resolved.target:resolved.target.anchor;
  if(!point)throw Error('Cannot emit an effect for an unavailable anchor');
  const dx=point.x-actor.pos.x,dy=point.y-actor.pos.y,personal=this.personal(actor.owner);
  return {id:randomUUID(),by:actor.playerId,at:now,potId,location,tool,actorX:actor.pos.x,actorY:actor.pos.y,x:point.x,y:point.y,dir:Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3,grade:tool==='water'?personal.water:tool==='scythe'?personal.scythe??0:0,...(drops?.length?{drops}:{}),...(from?{from}:{})};
 }
 private begin(actor:GardenActor,m:Extract<GardenMsg,{op:'move-begin'|'recovery-begin'}>,now:number):Mutation {
  if(!validLocation(m.location)||!Number.isSafeInteger(m.expectedRevision))return {toast:'盆栽位置无效'};
  const p=this.pots.allRow(actor.owner,m.id);if(!p||p.revision!==m.expectedRevision||!gardenLocationEqual(potLocation(p),m.location))return {toast:'花盆身份或位置已变化，请重新选取'};
  const location=potLocation(p),recovery=m.op==='recovery-begin';
  if(recovery){if(location.kind!=='dorm'||this.pots.locations.resolve(location).access!=='anchor-unavailable')return {toast:'这个盆位可正常使用，请从原处搬运'};
   if(actor.pos.b||actor.farmOwner!==null&&actor.farmOwner!==actor.owner||Math.hypot(actor.pos.x-FARM_AREA.gate.x,actor.pos.y-FARM_AREA.gate.y)>9)return {toast:'请到本人农田入口恢复盆栽'};
  }else{const problem=this.actorProblem(actor,location,p.id);if(problem)return {toast:problem};}
  this.pots.settle(p,now);this.tea.advance(actor.owner,now);
  const tea=this.tea.inPot(actor.owner,p.id),intent:GardenMoveIntent={id:randomUUID(),potId:p.id,source:location,revision:p.revision,expiresAt:now+GARDEN_MOVE_INTENT_MS,plantId:p.plant_id,cycle:p.crop?p.cycle:null,teaId:tea?.id??null,teaRevision:tea?.revision??null,contents:this.pots.contents(p,now),recovery};
  this.db.prepare('insert into garden_move_intents(owner,controller,epoch,id,expires_at,json) values(?,?,?,?,?,?) on conflict(owner) do update set controller=excluded.controller,epoch=excluded.epoch,id=excluded.id,expires_at=excluded.expires_at,json=excluded.json').run(actor.owner,actor.controller,epoch,intent.id,intent.expiresAt,JSON.stringify(intent));
  this.cancelLegacy(actor.owner);return {changed:true,toast:recovery?'盆栽已保留，请走进本人农田选空地放下':'选取好了，走到本人农田、温室或绑定宿舍的桌沿放下'};
 }
 private commit(actor:GardenActor,m:Extract<GardenMsg,{op:'move-commit'}>,now:number):Mutation {
  const intent=this.intent(actor.owner,actor.controller,now);if(!intent||intent.id!==m.intentId)return {toast:'搬运已取消、植株已变化或超过5分钟'};
  if(!validLocation(m.target))return {toast:'请选择真实的目标位置'};
  if(intent.recovery&&m.target.kind!=='farm')return {toast:'失效盆位先恢复到本人农田'};
  const p=this.pots.allRow(actor.owner,intent.potId)!;const problem=this.actorProblem(actor,m.target,p.id);if(problem)return {toast:problem};
  if(gardenLocationEqual(intent.source,m.target)){this.clear(actor.owner,actor.controller);return {changed:true,toast:'盆栽留在原处'};}
  this.pots.settle(p,now);this.tea.advance(actor.owner,now);
  if(m.target.kind==='dorm'){
   if(this.db.prepare("select 1 from farm_pots where owner=? and location_kind='dorm' and dorm_b=? and dorm_f=? and dorm_room=? and dorm_anchor=? and id<>?").get(actor.owner,m.target.b,m.target.f,m.target.room,m.target.anchor,p.id))return {toast:'这个桌沿已有盆栽，请选择另一边'};
  }else {const error=this.farmPlacement(actor,p,m.target,now);if(error)return {toast:error};}
  const moved=this.pots.relocate(p,m.target);if(!moved.changed)return moved;
  this.pots.arrive(this.pots.allRow(actor.owner,p.id)!,now);this.clear(actor.owner,actor.controller);
  return {...moved,effect:this.effect(actor,p.id,m.target,'move',now,undefined,intent.source)};
 }
 private mutate(actor:GardenActor,m:Exclude<GardenMsg,{op:'state'}>,now:number):Mutation {
  if(m.op==='bind'){
   const candidate=this.candidate(actor),current=this.binding(actor.owner);
   if(!candidate||candidate.b!==m.b||candidate.f!==m.f||candidate.room!==m.room)return {toast:'请走进有两个可用桌沿盆位的学生宿舍再绑定'};
   if(!Number.isSafeInteger(m.expectedRevision)||m.expectedRevision!==(current?.revision??0))return {toast:'绑定信息已变化，请刷新'};
   if(current&&current.b===m.b&&current.f===m.f&&current.room===m.room)return {toast:'已绑定这个房间'};
   if(this.dormPots(actor.owner,now).length)return {toast:'先把原宿舍的盆栽完整搬出，再换房间'};
   this.db.prepare('insert into garden_dorm_bindings(owner,b,f,room,revision) values(?,?,?,?,1) on conflict(owner) do update set b=excluded.b,f=excluded.f,room=excluded.room,revision=garden_dorm_bindings.revision+1').run(actor.owner,m.b,m.f,m.room);
   return {changed:true,toast:'这间房的两个桌沿已设为你的私人盆栽角'};
  }
  if(m.op==='move-begin'||m.op==='recovery-begin')return this.begin(actor,m,now);
  if(m.op==='move-commit')return this.commit(actor,m,now);
  if(m.op==='move-cancel'){const intent=this.intent(actor.owner,actor.controller,now);if(!intent||intent.id!==m.intentId)return {toast:'搬运已经结束'};this.clear(actor.owner,actor.controller);return {changed:true,toast:'已取消搬运，盆栽留在原处'};}
  if(!validLocation(m.location)||m.location.kind!=='dorm')return {toast:'请选择本人宿舍的实际盆栽'};
  const p=this.pots.allRow(actor.owner,m.id);if(!p||p.revision!==m.expectedRevision||p.plant_id!==m.plantId||!gardenLocationEqual(potLocation(p),m.location))return {toast:'盆栽状态已变化，请重新点击'};
  const problem=this.actorProblem(actor,m.location,p.id);if(problem)return {toast:problem};
  this.pots.settle(p,now);this.tea.advance(actor.owner,now);
  let result:Mutation,tool:GardenEffect['tool']='seed',drops:GardenEffect['drops'];
  if(m.op==='pot-water'){
   tool='water';const tools=this.personal(actor.owner),water=tools.enchantments?.water,waterRevision=water?.revision??0;if(!(waterRevision===0&&m.toolRevision===undefined||m.toolRevision===waterRevision))return {toast:'水壶调校已变化，请重新选择工具'};const cost=farmToolWaterCost(0,1,farmToolEnchantment(tools.enchantments,'water'));if(tools.waterLeft<cost)return {toast:'水壶已空，请回实践园补水'};
   if(!this.pots.water(p,now))return {toast:p.crop&&FARM_PLANT_BY_ID[p.crop]?.waterRequirement==='none'||this.tea.inPot(actor.owner,p.id)?'这株不用浇水':p.withered_at?'先清理枯株':soilWet(p,now)?'盆土已经湿润':'暂时不能浇水'};
   this.db.prepare('update farm_accounts set water_left=water_left-? where acct=? and water_left>=?').run(cost,actor.owner,cost);result={changed:true};
  }else if(m.op==='pot-seed'){
   if(typeof m.item!=='string')return {toast:'请从背包选择真实种子'};result=this.pots.seedCore(p,{item:m.item,crop:m.crop,seedSource:m.seedSource},now,this.seeds);
  }else if(m.op==='pot-fertilize'){
   if(!Object.hasOwn(FARM_FERTILIZERS,m.kind)||FARM_FERTILIZERS[m.kind].item!==m.item)return {toast:'请从背包选择对应肥料'};result=this.pots.fertilizeCore(p,m.kind,now);
  }else if(m.op==='pot-harvest'){
   const crop=p.crop?FARM_PLANT_BY_ID[p.crop]:null;if(!crop||!this.pots.ready(p))return {toast:p.withered_at?'先清理枯株':'盆栽还未成熟'};
   if(m.tool!=='hand'&&m.tool!=='scythe')return {toast:'采收工具无效'};
   if(crop.harvestMethod==='scythe'&&m.tool!=='scythe')return {toast:'这株需要镰刀采收'};
   if(m.tool==='scythe'&&!farmScytheCanHarvest(crop,this.personal(actor.owner).scythe??0))return {toast:'这把镰刀还不能采收本株'};
   drops=this.pots.harvestCore(p,now);tool=m.tool==='scythe'?'scythe':'harvest';result={changed:true};
  }else if(m.op==='pot-clear'){
   if(m.confirm!==true||!p.crop)return {toast:'请确认要移除的整株'};if(this.pots.ready(p))return {toast:'先收获成熟作物，再移除整株'};
   tool=p.withered_at?'scythe':'axe';this.pots.clear(p);result={changed:true,toast:'整株已移除，盆土和肥料保留，不返种子'};
  }else if(m.op==='pot-pick'){
   if(m.discardFertilizer!==undefined&&typeof m.discardFertilizer!=='boolean')return {toast:'请确认是否放弃盆肥'};tool='pick';result=this.pots.pick(p,m.discardFertilizer);
  }else if(m.op==='tea-plant'){
   if(m.item!=='farm_tea_sapling'||p.crop||this.tea.inPot(actor.owner,p.id))return {toast:'请在空盆中种下背包里的茶苗'};const planted=this.tea.plant(actor.owner,null,null,p.id,now);result={changed:planted.changed,ownerChanged:planted.ownerChanged,toast:planted.toast};
  }else if(m.op==='tea-harvest'||m.op==='tea-remove'){
   const tea=this.tea.inPot(actor.owner,p.id);if(!tea||tea.id!==m.teaId||tea.revision!==m.expectedTeaRevision)return {toast:'盆中茶状态已变化，请重新点击'};
   if(m.op==='tea-remove'){if(m.confirm!==true)return {toast:'请确认移除整株茶丛，不返茶苗'};tool='axe';result=this.tea.uprootCore(tea,now);}
   else {tool='harvest';const harvested=this.tea.harvestCore(tea,now);result=harvested;drops=harvested.drops;}
  }else return {toast:'园艺操作无效，请重新选择'};
  return result.changed?{...result,ownerChanged:actor.owner,effect:this.effect(actor,p.id,m.location,tool,now,drops)}:result;
 }
 handle(actor:GardenActor,m:GardenMsg):GardenMessage {
  const now=this.clock(),rid='rid'in m&&validRid(m.rid)?m.rid:undefined;
  const account=this.db.prepare('select id from accounts where id=? and banned_until<=?').get(actor.owner,now);
  if(!account)return {t:'garden',state:null,rid,ok:false,toast:'登录后才能照料私人盆栽'};
  const reply=(result:Mutation={},ok=false):GardenMessage=>({t:'garden',state:this.state(actor,now),rid,ok,...(result.toast?{toast:result.toast}:{}),...(result.effect?{effect:result.effect}:{})});
  if(!gardenOperations.has(m.op))return reply({toast:'园艺操作无效，请重新选择'},false);
  if(m.op!=='state'&&!rid)return reply({toast:'操作编号无效'},false);
  if(actor.mounted||actor.farmOwner!==null&&actor.farmOwner!==actor.owner){this.clear(actor.owner,actor.controller);return reply({toast:actor.mounted?'请先下车再照料盆栽':'请离开他人的菜园再操作私人盆栽'});}
  const active=this.intentRow(actor.owner);if(m.op!=='state'&&active&&active.expires_at>now&&active.controller!==actor.controller)return reply({toast:'另一窗口正在搬运盆栽，请在那里完成或取消'});
  if(m.op!=='state'&&!this.personal(actor.owner).claimed)return reply({toast:'先到实践园领取基础农具'});
  this.db.exec('savepoint garden_action');
  try {
   if(m.op!=='state'&&this.db.prepare('select 1 from garden_requests where owner=? and rid=?').get(actor.owner,rid!)){this.db.exec('release garden_action');return reply({toast:'这个操作已处理，状态已刷新'});}
   const settled=this.pots.advance(actor.owner,now)||false,teaChanged=this.tea.advance(actor.owner,now);
   if(m.op==='state'){if(settled||teaChanged)this.changed(actor.owner);const result=reply({},true);this.db.exec('release garden_action');return result;}
   this.db.prepare('insert into garden_requests(owner,rid,op,at) values(?,?,?,?)').run(actor.owner,rid!,m.op,now);
   const result=this.mutate(actor,m,now);if(result.changed||settled||teaChanged)this.changed(actor.owner);
   const message=reply(result,!!result.changed);this.db.exec('release garden_action');return message;
  }catch(error){this.db.exec('rollback to garden_action; release garden_action');console.warn('[garden] operation rolled back',error);return reply({toast:'操作未完成，盆栽和材料已保留'});}
 }
}
