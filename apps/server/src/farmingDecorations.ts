import {farmFacilityCells} from '@cziu/shared';
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_DECORATIONS,FARM_FLOORING,FARM_HATS,FARM_DECORATION_RECIPES,FARM_DECORATION_RULES,ITEM_BY_ID,PLAYER_RADIUS,
 farmInputPlan,farmExactResourceInputs,farmDecorationCellProblem,farmDecorationRects,farmGatePair,farmPlacementProblem,
 type FarmDecoration,type FarmFlooring,type FarmHatItem,type FarmDecorationMsg,type FarmView} from '@cziu/shared';
import type {Game} from './game';import type {FarmResult} from './farming';

interface DecorationRow {owner:number;id:string;kind:FarmDecoration['kind'];c:number;r:number;axis:'h'|'v';open:number;revision:number}
interface FloorRow extends FarmFlooring {owner:number}
type Point={x:number;y:number};
const own=(value:object,key:unknown):key is string=>typeof key==='string'&&Object.hasOwn(value,key);
const axisValid=(axis:unknown):axis is 'h'|'v'=>axis==='h'||axis==='v';
/** Only this service mutates private layout assets. Farming owns auth, reach, occupants, transactions and rid. */
export class FarmingDecorations {
 constructor(private readonly db:DatabaseSync,private readonly game:Game){
  db.exec(`create table if not exists farm_decorations(owner integer not null,id text not null unique,kind text not null,c integer not null,r integer not null,axis text not null,open integer not null default 0,revision integer not null,primary key(owner,c,r));
   create table if not exists farm_flooring(owner integer not null,c integer not null,r integer not null,kind text not null,revision integer not null,primary key(owner,c,r));`);
  if(!(db.prepare('pragma table_info(farm_devices)').all() as {name:string}[]).some(c=>c.name==='hat_item'))db.exec('alter table farm_devices add column hat_item text');
 }
 list(owner:number):FarmDecoration[]{return (this.db.prepare('select * from farm_decorations where owner=? order by r,c').all(owner) as unknown as DecorationRow[]).map(p=>({id:p.id,kind:p.kind,c:p.c,r:p.r,axis:p.axis,open:!!p.open,revision:p.revision}));}
 floors(owner:number):FarmFlooring[]{return (this.db.prepare('select * from farm_flooring where owner=? order by r,c').all(owner) as unknown as FloorRow[]).map(p=>({c:p.c,r:p.r,kind:p.kind,revision:p.revision}));}
 at(owner:number,c:number,r:number):FarmDecoration|undefined{const p=this.db.prepare('select * from farm_decorations where owner=? and c=? and r=?').get(owner,c,r) as DecorationRow|undefined;return p?{id:p.id,kind:p.kind,c:p.c,r:p.r,axis:p.axis,open:!!p.open,revision:p.revision}:undefined;}
 floorAt(owner:number,c:number,r:number):FarmFlooring|undefined{const p=this.db.prepare('select * from farm_flooring where owner=? and c=? and r=?').get(owner,c,r) as FloorRow|undefined;return p?{c:p.c,r:p.r,kind:p.kind,revision:p.revision}:undefined;}
 occupied(owner:number,c:number,r:number,floor=true){return !!this.at(owner,c,r)||floor&&!!this.floorAt(owner,c,r);}
 private revision(owner:number){return ((this.db.prepare('select revision from farm_accounts where acct=?').get(owner) as {revision:number}|undefined)?.revision??0)+1;}
 private grant(owner:number,item:string,count=1){if(!Object.hasOwn(ITEM_BY_ID,item))throw Error('Unknown decoration item');const before=this.game.count(owner,item);this.game.give(owner,item,count);if(this.game.count(owner,item)!==before+count)throw Error('Decoration refund failed');}
 craft(owner:number,recipeId:unknown,qty:unknown,expected:unknown,level:number):FarmResult{
  const recipe=typeof recipeId==='string'?FARM_DECORATION_RECIPES.find(r=>r.id===recipeId):null;
  if(!recipe||!Number.isSafeInteger(qty)||(qty as number)<1||(qty as number)>FARM_DECORATION_RULES.maxCraftBatches)return {toast:'请选择有效布置配方和1–20批整数数量'};
  if(level<recipe.level)return {toast:`农耕${recipe.level}级解锁这件布置物`};
  const bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(owner) as {bag:string}).bag),input=Object.fromEntries(Object.entries(recipe.input).map(([item,count])=>[item,count*(qty as number)])),plan=farmInputPlan(bag,input);
  if(!farmExactResourceInputs(plan?.items,expected))return {toast:'实际制作材料已变化，请刷新配方后重试'};
  for(const[item,count]of Object.entries(plan!.items))if(!this.game.take(owner,item,count))throw Error('Decoration ingredients changed');
  this.grant(owner,recipe.output,recipe.count*(qty as number));return {changed:true,toast:`${recipe.name}×${recipe.count*(qty as number)}已放入背包`};
 }
 private matched(view:FarmView,m:{id:string;c:number;r:number;expectedRevision:number}){const p=(view.decorations??[]).find(d=>d.id===m.id&&d.c===m.c&&d.r===m.r);return p&&Number.isSafeInteger(m.expectedRevision)&&m.expectedRevision===p.revision?p:null;}
 private proposed(view:FarmView,decorations:FarmDecoration[],occupants:readonly Point[]){return farmPlacementProblem(view,{...view,decorations},occupants);}
 handle(actor:number,owner:number,m:Exclude<FarmDecorationMsg,{op:'decoration-craft'}>,view:FarmView,occupants:readonly Point[]):FarmResult{
  if(actor!==owner&&(m.op!=='gate-set'||m.open!==true))return {toast:'访客只能打开园门，其他布置由主人管理'};
  const list=view.decorations??[];
  if(m.op==='decoration-place'){
   if(!own(FARM_DECORATIONS,m.kind)||!axisValid(m.axis))return {toast:'请选择有效布置物和朝向'};
   const existing=this.at(owner,m.c,m.r);if(existing){if(m.kind!=='gate'||!existing.kind.startsWith('fence_')||m.expectedId!==existing.id||m.expectedRevision!==existing.revision)return {toast:'只有园门能替换当前栅栏，请重新选择'};}else if(m.expectedId!==null||m.expectedRevision!==null)return {toast:'目标位置已变化，请重新选择'};
   const error=farmDecorationCellProblem(view,m.c,m.r,'upper',existing?.id);if(error)return {toast:error};
   if(!existing&&this.list(owner).length>=FARM_DECORATION_RULES.maxDecorations)return {toast:'本园最多摆512件栅栏、门与灯'};
   if(m.kind.startsWith('lamp_')&&this.list(owner).filter(p=>p.kind.startsWith('lamp_')).length>=FARM_DECORATION_RULES.maxLamps)return {toast:'本园最多摆32盏庭院灯'};
   const d:FarmDecoration={id:randomUUID(),kind:m.kind,c:m.c,r:m.r,axis:m.axis,open:m.kind==='gate',revision:this.revision(owner)},after=[...list.filter(p=>p.id!==existing?.id),d],blocked=this.proposed(view,after,occupants);if(blocked)return {toast:blocked};
   if(!this.game.take(owner,FARM_DECORATIONS[m.kind].item))return {toast:'背包里没有这件布置物'};
   if(existing){this.db.prepare('delete from farm_decorations where owner=? and id=?').run(owner,existing.id);this.grant(owner,FARM_DECORATIONS[existing.kind].item);}
   this.db.prepare('insert into farm_decorations(owner,id,kind,c,r,axis,open,revision) values(?,?,?,?,?,?,?,?)').run(owner,d.id,d.kind,d.c,d.r,d.axis,Number(d.open),d.revision);
   return {changed:true,ownerChanged:owner,effect:{tool:'seed',cells:[[d.c,d.r]],item:FARM_DECORATIONS[d.kind].item},toast:d.kind==='gate'?'园门已放好，初始打开；直接点门开关':'已放好，可用镐完整收回'};
  }
  if(m.op==='decoration-pick'||m.op==='decoration-rotate'||m.op==='gate-set'){
   const d=this.matched(view,m);if(!d)return {toast:'布置物或状态已变化，请重新点击'};
   if(m.op==='decoration-pick'){const after=list.filter(p=>p.id!==d.id),blocked=this.proposed(view,after,occupants);if(blocked)return {toast:blocked};this.db.prepare('delete from farm_decorations where owner=? and id=? and revision=?').run(owner,d.id,d.revision);this.grant(owner,FARM_DECORATIONS[d.kind].item);return {changed:true,ownerChanged:owner,effect:{tool:'pickaxe',cells:[[d.c,d.r]],item:FARM_DECORATIONS[d.kind].item,count:1},toast:'布置物已完整收回'};}
   if(d.kind!=='gate')return {toast:'只有园门需要旋转或开关'};
   if(m.op==='decoration-rotate'){
    if(!axisValid(m.axis))return {toast:'园门朝向无效'};if(m.axis===d.axis)return {toast:'园门已经朝向这里'};
    const next={...d,axis:m.axis,revision:this.revision(owner)},after=list.map(p=>p.id===d.id?next:p),blocked=this.proposed(view,after,occupants);if(blocked)return {toast:blocked};
    this.db.prepare('update farm_decorations set axis=?,revision=? where owner=? and id=? and revision=?').run(next.axis,next.revision,owner,d.id,d.revision);return {changed:true,ownerChanged:owner,toast:'园门朝向已调整'};
   }
   if(typeof m.open!=='boolean')return {toast:'园门开关状态无效'};const pair=farmGatePair(d,list),expected=m.expectedPair;
   if(pair?(!expected||expected.id!==pair.id||expected.revision!==pair.revision):expected!==undefined&&expected!==null)return {toast:'双门连接已变化，请重新点击'};
   const targets=pair?[d,pair]:[d];if(targets.every(p=>p.open===m.open))return {toast:m.open?'门已经打开':'门已经关闭'};
   const ids=new Set(targets.map(p=>p.id)),revision=this.revision(owner),after=list.map(p=>ids.has(p.id)?{...p,open:m.open,revision}:p);
   if(!m.open){
    const rects=after.filter(p=>ids.has(p.id)).flatMap(p=>farmDecorationRects(p,after));
    if(occupants.some(p=>rects.some(r=>Math.abs(p.x-r.x)<r.hx+PLAYER_RADIUS&&Math.abs(p.y-r.y)<r.hy+PLAYER_RADIUS)))return {toast:'门口有人，请等人走开再关门'};
    const blocked=this.proposed(view,after,occupants);if(blocked)return {toast:blocked};
   }
   for(const p of targets){const changed=this.db.prepare('update farm_decorations set open=?,revision=? where owner=? and id=? and revision=?').run(Number(m.open),revision,owner,p.id,p.revision);if(changed.changes!==1)throw Error('Gate pair changed');}
   return {changed:true,ownerChanged:owner,toast:m.open?'园门已打开':'园门已关闭'};
  }
  if(m.op==='floor-place'||m.op==='floor-pick'){
   const old=this.floorAt(owner,m.c,m.r);if(old?(m.expectedKind!==old.kind||m.expectedRevision!==old.revision):(m.expectedKind!==null||m.expectedRevision!==null))return {toast:'地面款式已变化，请重新选择'};
   if(m.op==='floor-pick'){
    if(!old)return {toast:'这里没有可收回的路面'};
    if(list.some(p=>p.c===m.c&&p.r===m.r)||[...(view.devices??[]),...(view.facilities??[]).flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))),...(view.trees??[]),...(view.woodTrees??[]),...(view.pots??[]),...(view.tea??[])].some(p=>p.c===m.c&&p.r===m.r))return {toast:'先收回上层物品，再取下面的路面'};
    this.db.prepare('delete from farm_flooring where owner=? and c=? and r=? and revision=?').run(owner,m.c,m.r,old.revision);this.grant(owner,FARM_FLOORING[old.kind].item);return {changed:true,ownerChanged:owner,effect:{tool:'pickaxe',cells:[[m.c,m.r]],item:FARM_FLOORING[old.kind].item,count:1},toast:'路面已完整收回'};
   }
   if(!own(FARM_FLOORING,m.kind))return {toast:'请选择有效路面'};if(old?.kind===m.kind)return {toast:'这里已经铺着同款路面'};
   const error=farmDecorationCellProblem(view,m.c,m.r,'floor');if(error)return {toast:error};
   if(!this.game.take(owner,FARM_FLOORING[m.kind].item))return {toast:'背包里没有这款路面'};if(old)this.grant(owner,FARM_FLOORING[old.kind].item);
   this.db.prepare('insert into farm_flooring(owner,c,r,kind,revision) values(?,?,?,?,?) on conflict(owner,c,r) do update set kind=excluded.kind,revision=excluded.revision').run(owner,m.c,m.r,m.kind,this.revision(owner));
   return {changed:true,ownerChanged:owner,effect:{tool:'seed',cells:[[m.c,m.r]],item:FARM_FLOORING[m.kind].item},toast:old?'路面已换好，原来那块已放回背包':'路面已铺好，不改变行走速度'};
  }
  if(m.op==='scarecrow-hat'){
   const d=this.db.prepare('select id,kind,scarecrow_variant,hat_item from farm_devices where owner=? and c=? and r=?').get(owner,m.c,m.r) as {id:string;kind:string;scarecrow_variant:string|null;hat_item:FarmHatItem|null}|undefined;
   if(!d||d.id!==m.id||d.kind!=='scarecrow'||d.scarecrow_variant!=='rare_3')return {toast:'只有自己的外星稻草人可以戴帽'};
   if(m.expectedHat!==d.hat_item)return {toast:'稻草人的帽子已变化，请重新点击'};
   if(m.item!==null&&!own(FARM_HATS,m.item))return {toast:'请选择实际可用的草帽或礼帽'};if(m.item===d.hat_item)return {toast:m.item?'已经戴着这顶帽子':'稻草人没有戴帽子'};
   if(m.item&&!this.game.take(owner,m.item))return {toast:'背包里没有这顶帽子'};if(d.hat_item)this.grant(owner,d.hat_item);
   const changed=this.db.prepare('update farm_devices set hat_item=? where owner=? and id=? and hat_item is ?').run(m.item,owner,d.id,d.hat_item);if(changed.changes!==1)throw Error('Scarecrow hat changed');
   return {changed:true,ownerChanged:owner,...(m.item?{effect:{tool:'seed' as const,cells:[[m.c,m.r]] as [number,number][],item:m.item}}:{}),toast:m.item?'帽子已戴好，原帽子已返还':'帽子已完整收回'};
  }
  return {toast:'无法执行这个布置操作'};
 }
}
