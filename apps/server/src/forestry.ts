import {farmToolDuration,farmToolPower,farmToolSpeed,type FarmToolEnchantment} from '@cziu/shared';
/** Renewable per-player campus tree resources. Tree art, geometry and collisions are never mutated. */
import type { DatabaseSync } from 'node:sqlite';
import { FORESTRY_RULES,campusTree,type CampusPlant,type CampusTree,type ForestryMessage,type ForestryMsg,type ForestryTreeState } from '@cziu/shared';
import type { Game,Pos } from './game';

interface TreeRow {progress:number;ready_at:number}
const requestId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(value);

export class Forestry {
 woodlandBonus:(owner:number,at:number)=>number=()=>0;
 axeState:(owner:number)=>FarmToolEnchantment=()=>({effect:null,revision:0});
  private readonly trees=new Map<string,CampusTree>();
  constructor(private readonly db:DatabaseSync,private readonly game:Game,plants:CampusPlant[],private readonly clock:()=>number=Date.now){
    this.setCatalog(plants);
    db.exec(`
      create table if not exists forestry_trees(acct integer not null,tree text not null,progress integer not null default 0,ready_at integer not null default 0,primary key(acct,tree));
      create table if not exists forestry_accounts(acct integer primary key,last_hit_at integer not null);
      create table if not exists forestry_requests(acct integer not null,rid text not null,tree text not null,at integer not null,primary key(acct,rid));
    `);
  }
  setCatalog(plants:CampusPlant[]){this.trees.clear();for(const plant of plants){const tree=campusTree(plant);if(tree)this.trees.set(tree.id,tree);}}
  private state(acct:number,tree:string,now:number):ForestryTreeState{
    const row=this.db.prepare('select progress,ready_at from forestry_trees where acct=? and tree=?').get(acct,tree) as TreeRow|undefined;
    return {id:tree,progress:row?.progress??0,readyAt:row&&row.ready_at>now?row.ready_at:0};
  }
  handle(acct:number|null,m:ForestryMsg,pos:Pos,allowed:boolean):ForestryMessage{
    const now=this.clock(),rid=m&&requestId(m.rid)?m.rid:'';
    let state:ForestryTreeState|null=null;
    const response=(accepted:boolean,reason?:string,effect?:ForestryMessage['effect']):ForestryMessage=>({t:'forestry',rid,tree:state,at:now,accepted,...(reason?{reason}:{}),...(effect?{effect}:{})});
    if(!m||m.t!=='forestry'||!['inspect','chop'].includes(m.op)||!rid)return response(false,'采集操作无效，请重新点击树木');
    if(!Number.isSafeInteger(acct)||!acct||acct<1)return response(false,'登录后才能采集校园树木');
    const account=this.db.prepare('select banned_until from accounts where id=?').get(acct) as {banned_until:number}|undefined;
    if(!account)return response(false,'请先登录账号');
    if(account.banned_until>now)return response(false,'当前账号暂时不能采集');
    if(!allowed||!pos||pos.b!==null||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return response(false,'请在校园地面下车后采集');
    const tree=typeof m.tree==='string'&&m.tree.length<=120?this.trees.get(m.tree):undefined;
    if(!tree)return response(false,'这不是可采集的校园树木');
    if(Math.hypot(pos.x-tree.x,pos.y-tree.y)>FORESTRY_RULES.reach)return response(false,'走近树干再采集');
    state=this.state(acct,tree.id,now);
    if(m.op==='inspect')return response(true);
    if(this.db.prepare("select 1 from sqlite_master where type='table' and name='farm_tappers'").get()&&this.db.prepare("select 1 from farm_tappers where owner=? and scope='campus' and tree_id=? and status='active'").get(acct,tree.id))return response(false,'先卸下自己的采集器，再采集树木');
    const tools=this.db.prepare('select claimed,axe from farm_accounts where acct=?').get(acct) as {claimed:number;axe:number}|undefined;
    if(!tools?.claimed||!Number.isInteger(tools.axe)||tools.axe<0||tools.axe>4)return response(false,'先到实践园领取斧头，再来采集木材');
    const grade=tools.axe,adjustment=this.axeState(acct);if(!(adjustment.revision===0&&m.toolRevision===undefined||m.toolRevision===adjustment.revision))return response(false,'斧头调校已变化，请重新点选树木');
    let began=false;
    try{
      this.db.exec('begin immediate');began=true;
      const finish=(result:ForestryMessage)=>{this.db.exec('commit');began=false;return result;};
      if(this.db.prepare('select 1 from forestry_requests where acct=? and rid=?').get(acct,rid))return finish(response(false,'这次采集已处理'));
      const last=this.db.prepare('select last_hit_at from forestry_accounts where acct=?').get(acct) as {last_hit_at:number}|undefined;
      if(last&&now-last.last_hit_at<farmToolDuration(FORESTRY_RULES.hitIntervalMs,adjustment.effect))return finish(response(false,'斧头还在收势，稍等一下'));
      state=this.state(acct,tree.id,now);
      if(state.readyAt>now)return finish(response(false,`这棵树正在恢复，约${Math.ceil((state.readyAt-now)/60000)}分钟后可再采集`));
      const work=state.progress+farmToolPower('axe',FORESTRY_RULES.power[grade],adjustment.effect),complete=work>=FORESTRY_RULES.work;
      state={id:tree.id,progress:complete?0:work,readyAt:complete?now+FORESTRY_RULES.regrowMs:0};
      this.db.prepare('insert into forestry_trees(acct,tree,progress,ready_at) values(?,?,?,?) on conflict(acct,tree) do update set progress=excluded.progress,ready_at=excluded.ready_at').run(acct,tree.id,state.progress,state.readyAt);
      this.db.prepare('insert into forestry_accounts(acct,last_hit_at) values(?,?) on conflict(acct) do update set last_hit_at=excluded.last_hit_at').run(acct,now);
      const drops=complete?[{item:'farm_wood',count:FORESTRY_RULES.wood+(adjustment.effect==='shaving'?1:0)+this.woodlandBonus(acct,now)},{item:'farm_sap',count:FORESTRY_RULES.sap}]:[];
      for(const drop of drops)this.game.give(acct,drop.item,drop.count);
      this.db.prepare('insert into forestry_requests(acct,rid,tree,at) values(?,?,?,?)').run(acct,rid,tree.id,now);
      return finish(response(true,undefined,{id:tree.id,x:tree.x,y:tree.y,grade,drops,durationScale:farmToolSpeed(adjustment.effect)}));
    }catch{
      if(began)this.db.exec('rollback');
      state=this.state(acct,tree.id,now);
      return response(false,'采集未完成，材料没有丢失，请重试');
    }
  }
}
