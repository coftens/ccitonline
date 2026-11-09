import {randomUUID} from 'node:crypto';import type {DatabaseSync} from 'node:sqlite';
import {FARM_WOODLAND_RULES,campusTree,nearFarmWork,type CampusPlant,type CampusTree,type CampusTapperView,type ForestryTapperMsg,type ForestryTapperMessage} from '@cziu/shared';
import type {Game,Pos} from './game';import {FarmingTappers} from './farmingTappers';
const ridOk=(rid:unknown):rid is string=>typeof rid==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(rid);
export class ForestryTappers {
 private readonly catalog=new Map<string,CampusTree>();private readonly reads=new Map<number,number>();private readonly tappers:FarmingTappers;
 constructor(private readonly db:DatabaseSync,game:Game,plants:CampusPlant[],private readonly clock:()=>number=Date.now){this.tappers=new FarmingTappers(db,game);this.setCatalog(plants);db.exec('create table if not exists forestry_tapper_requests(owner integer not null,rid text not null,op text not null,at integer not null,primary key(owner,rid))');}
 setCatalog(plants:CampusPlant[]){this.catalog.clear();for(const p of plants){const t=campusTree(p);if(t)this.catalog.set(t.id,t);}const now=this.clock();for(const row of this.db.prepare("select distinct owner from farm_tappers where scope='campus' and status='active'").all() as {owner:number}[])this.reconcile(row.owner,now);}
 private reconcile(owner:number,now:number){for(const r of this.tappers.rows(owner,'campus'))if(!this.catalog.has(r.tree_id))this.tappers.orphan(r,now);}
 list(owner:number,now:number):CampusTapperView[]{return this.tappers.rows(owner,'campus').map(r=>({tree:r.tree_id,x:r.last_x,y:r.last_y,sourceType:r.source_type,status:r.status,...(r.status==='orphaned'?{orphanedAt:r.orphaned_at,recoverableProduct:!!r.orphaned_ready}:{}),tapper:this.tappers.view(r,now)}));}
 handle(owner:number|null,m:ForestryTapperMsg,pos:Pos,allowed:boolean):ForestryTapperMessage{
  const now=this.clock(),rid=m&&ridOk(m.rid)?m.rid:'',reply=(accepted:boolean,reason?:string,extra:Partial<ForestryTapperMessage>={}):ForestryTapperMessage=>({t:'forestry-tappers',rid,acct:owner,at:now,accepted,...(reason?{reason}:{}),tappers:owner?this.list(owner,now):[],...extra});
  if(!rid||!m||m.t!=='forestry-tappers'||!['state','attach','collect','detach','recover'].includes(m.op))return reply(false,'采集器操作无效',{tappers:[]});
  if(!Number.isSafeInteger(owner)||!owner||owner<1)return reply(false,'登录后才能管理采集器',{tappers:[]});
  const acct=this.db.prepare('select banned_until from accounts where id=?').get(owner) as {banned_until:number}|undefined;if(!acct||acct.banned_until>now)return reply(false,'账号暂时不可操作',{tappers:[]});
  if(m.op==='state'){const last=this.reads.get(owner);if(last!==undefined&&now-last<FARM_WOODLAND_RULES.stateRequestMs)return reply(false,'稍后再刷新',{tappers:[],retryAfterMs:FARM_WOODLAND_RULES.stateRequestMs-(now-last)});this.reads.set(owner,now);this.reconcile(owner,now);return reply(true);}
  if(!allowed||pos.b!==null||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return reply(false,'请在校园地面下车操作');
  const personal=this.db.prepare('select claimed from farm_accounts where acct=?').get(owner) as {claimed:number}|undefined;if(!personal?.claimed)return reply(false,'先领取农具再使用采集器');
  if(this.db.prepare('select 1 from forestry_tapper_requests where owner=? and rid=?').get(owner,rid))return reply(false,'这次操作已处理');
  let began=false;try{this.db.exec('begin immediate');began=true;this.reconcile(owner,now);let result:ForestryTapperMessage;
   if(m.op==='recover'){
    if(nearFarmWork(pos.x,pos.y)?.kind!=='machines')result=reply(false,'到农机园艺店领回失效位置的设备');
    else{const r=typeof m.tapperId==='string'?this.tappers.byId(owner,m.tapperId):undefined;if(!r||r.status!=='orphaned'||r.scope!=='campus')result=reply(false,'这台设备不需要回收');else{const recovered=this.tappers.recover(r);result='error'in recovered?reply(false,recovered.error):reply(true,undefined,{effect:{id:randomUUID(),tree:r.tree_id,x:pos.x,y:pos.y,kind:'recover',item:recovered.item,count:1,drops:recovered.drops}});}}
   }else{
    const tree=typeof m.tree==='string'?this.catalog.get(m.tree):undefined;
    if(!tree)result=reply(false,'当前树木位置已变化，请刷新采集器列表');
    else if(Math.hypot(pos.x-tree.x,pos.y-tree.y)>FARM_WOODLAND_RULES.campusReach)result=reply(false,'走近树干再操作采集器');
    else if(m.op==='attach'){
     if(this.tappers.rows(owner,'campus').length>=FARM_WOODLAND_RULES.maxCampusTappers)result=reply(false,'校园最多挂6台采集器，先卸回一台或领回失效设备');
     else{const attached=this.tappers.attach(owner,'campus',tree.id,m.kind,tree.t,tree.x,tree.y,now);result='error'in attached?reply(false,attached.error):reply(true,undefined,{effect:{id:randomUUID(),tree:tree.id,x:tree.x,y:tree.y,kind:'attach',item:m.kind==='heavy'?'farm_heavy_tapper':'farm_tapper',count:1}});}
    }else{const r=this.tappers.row(owner,'campus',tree.id),denied=this.tappers.validate(r,m.tapperId,m.expectedJobId);if(denied)result=reply(false,denied);else if(m.op==='collect'){const picked=this.tappers.collect(r!,now);result='error'in picked?reply(false,picked.error):reply(true,undefined,{effect:{id:randomUUID(),tree:tree.id,x:tree.x,y:tree.y,kind:'collect',item:r!.output,count:r!.count,drops:picked.drops}});}else{const detached=this.tappers.detach(r!,m.mode,now);result='error'in detached?reply(false,detached.error):reply(true,undefined,{effect:{id:randomUUID(),tree:tree.id,x:tree.x,y:tree.y,kind:'detach',item:detached.item,count:1,drops:detached.drops}});}}
   }
   if(result.accepted)this.db.prepare('insert into forestry_tapper_requests(owner,rid,op,at) values(?,?,?,?)').run(owner,rid,m.op,now);this.db.exec('commit');began=false;return {...result,tappers:this.list(owner,now)};
  }catch{if(began)this.db.exec('rollback');return reply(false,'操作未完成，物品没有丢失，请重试');}
 }
}
