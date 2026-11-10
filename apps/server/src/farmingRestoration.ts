/** Durable on-site greenhouse repair. Farming owns account checks, request receipts and the surrounding transaction. */
import type {DatabaseSync} from 'node:sqlite';
import {FARM_RESTORATION_RULES,FARM_RESTORATION_NODES,farmRestorationPoint,farmCellAt,farmSpaceWithDebris,PLAYER_RADIUS,
  type FarmRestorationState,type FarmRestorationNode,type FarmRestorationMsg,type FarmEffect} from '@cziu/shared';
import type {Game,Pos} from './game';
import type {FarmResult} from './farming';
interface RestorationRow {owner:number;reserved:number;hits:string;wood:number;stone:number;last_hit_at:number;completed_at:number|null}
const freshHits=():FarmRestorationState['hits']=>({vine_west:0,wood_west:0,wood_east:0,vine_east:0});
export const isFarmRestorationOp=(m:{op:string}):m is FarmRestorationMsg=>['greenhouse-prepare','greenhouse-clear','greenhouse-contribute','greenhouse-restore'].includes(m.op);

export class FarmingRestoration {
  firstSupplyComplete: (owner:number)=>boolean=()=>false;
  constructor(private readonly db:DatabaseSync,private readonly game:Game){
    db.exec(`create table if not exists farm_restoration(owner integer primary key,reserved integer not null default 0 check(reserved in (0,1)),
      hits text not null,wood integer not null default 0 check(wood between 0 and 40),stone integer not null default 0 check(stone between 0 and 30),
      last_hit_at integer not null default 0,completed_at integer)`);
  }
  private row(owner:number){return this.db.prepare('select * from farm_restoration where owner=?').get(owner) as RestorationRow|undefined;}
  private owned(owner:number){return !!(this.db.prepare('select greenhouse_owned from farm_accounts where acct=?').get(owner) as {greenhouse_owned:number}|undefined)?.greenhouse_owned;}
  /** Old unbuilt farms never acquire a new collider automatically, including currently empty legacy sites. */
  migrate(now:number){
    for(const r of this.db.prepare('select acct,greenhouse_owned from farm_accounts').all() as {acct:number;greenhouse_owned:number}[]){
      if(!this.row(r.acct))this.create(r.acct,false);
      if(r.greenhouse_owned)this.db.prepare('update farm_restoration set completed_at=coalesce(completed_at,?) where owner=?').run(now,r.acct);
    }
  }
  create(owner:number,reserved=true){this.db.prepare('insert or ignore into farm_restoration(owner,reserved,hits) values(?,?,?)').run(owner,Number(reserved),JSON.stringify(freshHits()));}
  reserved(owner:number){return !!this.row(owner)?.reserved;}
  obstructionCount(owner:number){
    let count=0;
    for(const table of ['farm_plots','farm_debris','farm_devices','farm_pots','farm_tea_bushes','farm_giant_cells'])count+=(this.db.prepare(`select count(*) n from ${table} where owner=? and c between 84 and 90 and r between 38 and 48${table==='farm_pots'?" and location_kind='farm'":""}`).get(owner) as {n:number}).n;
    count+=(this.db.prepare("select count(*) n from farm_facilities where owner=? and c<=90 and r<=48 and (c>=84 or kind='truffle_shelter' and c+1>=84 or kind='harvester_hut' and c+2>=84) and (r>=38 or kind in ('truffle_shelter','harvester_hut') and r+1>=38)").get(owner) as {n:number}).n;
    for(const table of ['farm_decorations','farm_flooring'])if(this.db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table))count+=(this.db.prepare(`select count(*) n from ${table} where owner=? and c between 84 and 90 and r between 38 and 48${table==='farm_pots'?" and location_kind='farm'":""}`).get(owner) as {n:number}).n;
    for(const table of ['farm_trees','farm_wood_trees'])count+=(this.db.prepare(`select count(*) n from ${table} where owner=? and c between 83 and 91 and r between 37 and 49`).get(owner) as {n:number}).n;
    return count;
  }
  state(owner:number):FarmRestorationState{
    const owned=this.owned(owner),row=this.row(owner),hits=row?JSON.parse(row.hits) as FarmRestorationState['hits']:freshHits();
    if(owned)return {reserved:!!row?.reserved,phase:'complete',hits:Object.fromEntries(Object.keys(freshHits()).map(k=>[k,FARM_RESTORATION_RULES.hits])) as FarmRestorationState['hits'],wood:FARM_RESTORATION_RULES.wood,stone:FARM_RESTORATION_RULES.stone,deliveryDone:true,obstructionCount:0};
    const reserved=!!row?.reserved,wood=row?.wood??0,stone=row?.stone??0,cleared=Object.values(hits).every(n=>n>=FARM_RESTORATION_RULES.hits);
    const deliveryDone=this.firstSupplyComplete(owner)||!!this.db.prepare("select 1 from farm_orders where acct=? and status='done' limit 1").get(owner);
    return {reserved,phase:!reserved?'site':!cleared?'clearing':wood<FARM_RESTORATION_RULES.wood||stone<FARM_RESTORATION_RULES.stone?'frame':'fixtures',hits,wood,stone,deliveryDone,obstructionCount:reserved?0:this.obstructionCount(owner)};
  }
  private effect(target:FarmRestorationNode|'bench',op:NonNullable<FarmEffect['repair']>['op'],tool:FarmEffect['tool'],item?:string,completed?:boolean):FarmEffect{
    const p=farmRestorationPoint(target),cell=farmCellAt(p.x,p.y);
    return {tool,cells:[[cell.c,cell.r]],repair:{target,op,...(completed!==undefined?{completed}:{})},...(item?{item}:{})};
  }
  handle(owner:number,m:FarmRestorationMsg,pos:Pos,now:number):FarmResult{
    if(pos.b!==null||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return {toast:'请回到本人菜园的温室旧址操作'};
    let target:FarmRestorationNode|'bench'='bench';
    if(m.op==='greenhouse-clear'){
      if(typeof m.target!=='string'||!Object.hasOwn(FARM_RESTORATION_NODES,m.target))return {toast:'请选择旧温室前实际的藤蔓或废木'};target=m.target;
    }
    const point=farmRestorationPoint(target);if(Math.hypot(pos.x-point.x,pos.y-point.y)>FARM_RESTORATION_RULES.reach)return {toast:'走近温室旧址的这个位置再操作'};
    if(this.owned(owner))return {toast:'温室已经修复，可以从正门进入'};
    const row=this.row(owner);if(!row)return {toast:'先领取农具，再来修复温室'};
    const state=this.state(owner);
    if(m.op==='greenhouse-prepare'){
      if(row.reserved)return {toast:'旧址已整理，可以继续修复'};
      if(state.obstructionCount)return {toast:'先收获或移开旧址物品；空耕地也请用镐还原'};
      if(farmSpaceWithDebris([],[],'field',false,[],true).circleBlocked(pos.x,pos.y,PLAYER_RADIUS))return {toast:'先走出旧温室的建筑位置，再整理旧址'};
      this.db.prepare('update farm_restoration set reserved=1 where owner=?').run(owner);
      return {changed:true,ownerChanged:owner,effect:this.effect('bench','prepare','seed'),toast:'旧址已留出，先用镰刀清藤蔓、斧头清废木'};
    }
    if(!row.reserved)return {toast:'先收获或移开旧址物品，再到门边整理旧址'};
    if(m.op==='greenhouse-clear'){
      const node=FARM_RESTORATION_NODES[m.target];if(m.tool!==node.tool)return {toast:`清理${node.name}需要${node.tool==='axe'?'斧头':'镰刀'}`};
      if(state.hits[m.target]>=FARM_RESTORATION_RULES.hits)return {toast:'这里已经清理好了'};
      if(row.last_hit_at&&now-row.last_hit_at<FARM_RESTORATION_RULES.hitCooldownMs)return {toast:'工具还在收势，稍等一下'};
      state.hits[m.target]++;this.db.prepare('update farm_restoration set hits=?,last_hit_at=? where owner=?').run(JSON.stringify(state.hits),now,owner);
      const complete=state.hits[m.target]===FARM_RESTORATION_RULES.hits;
      return {changed:true,ownerChanged:owner,effect:this.effect(m.target,'clear',m.tool,undefined,complete),toast:complete?`${node.name}已清理`:`${node.name}还需清理1次`};
    }
    if(state.phase==='clearing')return {toast:'先清完两处藤蔓和两处废木，再修复骨架'};
    if(m.op==='greenhouse-contribute'){
      if(m.material!==undefined&&m.material!=='wood'&&m.material!=='stone')return {toast:'请选择木材或石料'};
      let wood=0,stone=0;
      if(m.material===undefined||m.material==='wood')wood=Math.min(FARM_RESTORATION_RULES.wood-row.wood,this.game.count(owner,'farm_wood'));
      if(m.material===undefined||m.material==='stone')stone=Math.min(FARM_RESTORATION_RULES.stone-row.stone,this.game.count(owner,'farm_stone'));
      if(!Number.isSafeInteger(wood)||!Number.isSafeInteger(stone)||wood<0||stone<0)throw Error('Invalid restoration inventory');
      if(!wood&&!stone)return {toast:state.phase==='fixtures'?'骨架材料已经齐备，完成一次食堂供货后即可安装配件':'背包没有当前所需材料，可分次带来木材和石料'};
      if(wood&&!this.game.take(owner,'farm_wood',wood)||stone&&!this.game.take(owner,'farm_stone',stone))throw Error('Restoration inventory changed');
      this.db.prepare('update farm_restoration set wood=wood+?,stone=stone+? where owner=?').run(wood,stone,owner);
      const done=row.wood+wood===FARM_RESTORATION_RULES.wood&&row.stone+stone===FARM_RESTORATION_RULES.stone;
      return {changed:true,ownerChanged:owner,effect:this.effect('bench','contribute','seed',wood?'farm_wood':'farm_stone',done),toast:`已投入${[wood?`木材${wood}`:'',stone?`石料${stone}`:''].filter(Boolean).join('、')}${done?'，骨架已固定，下一步安装配件':''}`};
    }
    if(state.phase!=='fixtures')return {toast:`先补齐木材${FARM_RESTORATION_RULES.wood}份和石料${FARM_RESTORATION_RULES.stone}份`};
    if(!state.deliveryDone)return {toast:'完成首次补菜或一张食堂采购单，即可获得修复配件资格'};
    if(this.obstructionCount(owner))return {toast:'温室旧址仍有物品，请先收获或移开后再安装'};
    this.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(owner);
    this.db.prepare('update farm_restoration set completed_at=? where owner=?').run(now,owner);
    return {changed:true,ownerChanged:owner,effect:this.effect('bench','install','seed','farm_iron_bar',true),toast:'温室修复完成！从正门进入独立室内耕种'};
  }
}
