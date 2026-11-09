/** The campus mill stores one bounded mixed-input batch, with separate persistent input and output bins per account. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_MILL,farmMillInputAllowed,farmMillPack,farmMillPlan,type FarmMillMsg,type FarmMillState,type FarmMillBatch,type FarmMillEffect,type FarmStack} from '@cziu/shared';
import type {Game,Pos} from './game';
interface MillRow {owner:number;input:string;output:string;batch:string|null}
export interface FarmMillResult {message:FarmMillState;changed:boolean;inventoryChanged:boolean}
const requestId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(x);
const empty=()=>Array<FarmStack|null>(FARM_MILL.inputSlots).fill(null);

export class FarmingMill {
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
    db.exec(`create table if not exists farm_mills(owner integer primary key,input text not null default '[]',output text not null default '[]',batch text);
      create table if not exists farm_mill_requests(acct integer not null,rid text not null,op text not null,at integer not null,primary key(acct,rid))`);
  }
  private transaction<T>(run:()=>T):T{this.db.exec('begin immediate');try{const result=run();this.db.exec('commit');return result;}catch(e){this.db.exec('rollback');throw e;}}
  private account(acct:number|null,now=this.clock()){return Number.isSafeInteger(acct)&&acct!==null&&acct>0?this.db.prepare('select id from accounts where id=? and banned_until<=?').get(acct,now) as {id:number}|undefined:undefined;}
  private row(acct:number){return this.db.prepare('select * from farm_mills where owner=?').get(acct) as MillRow|undefined;}
  private slots(json:string|undefined){const slots=json?JSON.parse(json) as (FarmStack|null)[]:[];return Array.from({length:36},(_,i)=>slots[i]??null);}
  private view(acct:number|null,now=this.clock()):FarmMillState{
    const valid=this.account(acct,now)?.id??null,row=valid===null?undefined:this.row(valid);
    return {t:'farmMill',acct:valid,at:now,input:this.slots(row?.input),output:this.slots(row?.output),batch:row?.batch?JSON.parse(row.batch) as FarmMillBatch:null};
  }
  state(acct:number|null,now=this.clock()):FarmMillState{const valid=this.account(acct,now);if(valid)this.advance(valid.id,now);return this.view(acct,now);}
  /** Capacity is reserved before starting. Any unexpected overflow keeps the original active batch intact. */
  advance(acct:number,now=this.clock()):boolean{
    const row=this.row(acct);if(!row?.batch)return false;const first=JSON.parse(row.batch) as FarmMillBatch;if(now<first.readyAt)return false;
    try{return this.transaction(()=>{const current=this.row(acct);if(!current?.batch)return false;const batch=JSON.parse(current.batch) as FarmMillBatch;if(now<batch.readyAt)return false;
      const output=farmMillPack([...this.slots(current.output),...batch.outputs],FARM_MILL.outputSlots);if(!output)return false;
      this.db.prepare('update farm_mills set output=?,batch=null where owner=?').run(JSON.stringify(output),acct);return true;
    });}catch(error){console.warn('[farmMill] completion rolled back',error);return false;}
  }
  handle(acct:number|null,m:FarmMillMsg,pos:Pos,allowedPublic:boolean):FarmMillResult{
    const valid=this.account(acct),finished=valid?this.advance(valid.id):false,now=this.clock();
    const response=(accepted:boolean,reason?:string,effect?:FarmMillEffect,changed=false,inventoryChanged=false):FarmMillResult=>({message:{...this.view(acct),...('rid'in(m??{})&&requestId(m.rid)?{rid:m.rid}:{}),accepted,...(reason?{reason}:{}),...(effect?{effect}:{})},changed:finished||changed,inventoryChanged});
    if(!m||m.t!=='farmMill'||!['state','deposit','withdraw-input','start','collect'].includes(m.op))return response(false,'磨坊操作无效');
    if(m.op==='state')return response(true);
    if(!valid)return response(false,'登录后才能使用自己的磨坊仓位');
    const owner=valid.id;if(!requestId(m.rid))return response(false,'操作编号无效，请重新操作');
    if(!allowedPublic||!pos||pos.b!==null||!Number.isFinite(pos.x)||!Number.isFinite(pos.y)||Math.hypot(pos.x-FARM_MILL.x,pos.y-FARM_MILL.y)>FARM_MILL.reach)return response(false,'请走到丰收加工坊磨坊前台，下车后操作');
    if(!(this.db.prepare('select claimed from farm_accounts where acct=?').get(owner) as {claimed:number}|undefined)?.claimed)return response(false,'先到实践园领取农具，再使用磨坊');
    try{return this.transaction(()=>{
      if(this.db.prepare('select 1 from farm_mill_requests where acct=? and rid=?').get(owner,m.rid))return response(false,'这次磨坊操作已处理');
      this.db.prepare('insert or ignore into farm_mills(owner) values(?)').run(owner);const row=this.row(owner)!,input=this.slots(row.input),output=this.slots(row.output);let effect:FarmMillEffect,inventoryChanged=false;
      if(m.op==='start'){
        if(row.batch)return response(false,'已有一批正在磨制，下一批原料可先暂存');
        const plan=farmMillPlan(input,output);if(!plan.fits)return response(false,plan.reason);
        const batch:FarmMillBatch={id:randomUUID(),inputs:plan.inputs,outputs:plan.outputs,startedAt:now,readyAt:now+FARM_MILL.batchMs};
        this.db.prepare('update farm_mills set input=?,batch=? where owner=?').run(JSON.stringify(empty()),JSON.stringify(batch),owner);effect={kind:'start',count:plan.inputs.reduce((n,s)=>n+s.count,0)};
      }else{
        if(typeof m.item!=='string'||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>FARM_MILL.stackMax)return response(false,'每次请选择1–999的整数数量');
        if(m.op==='deposit'){
          if(!farmMillInputAllowed(m.item))return response(false,'磨坊只接收小麦、稻谷和甜菜，同品质原料分别存放');
          const next=farmMillPack([...input,{item:m.item,count:m.quantity}],FARM_MILL.inputSlots);if(!next)return response(false,'输入仓已满，请减少数量或先处理现有原料');
          if(!this.game.take(owner,m.item,m.quantity))return response(false,'背包里这种品质的原料不足');
          this.db.prepare('update farm_mills set input=? where owner=?').run(JSON.stringify(next),owner);
        }else{
          const bins=m.op==='collect'?output:input;if(bins.reduce((n,s)=>n+(s?.item===m.item?s.count:0),0)<m.quantity)return response(false,m.op==='collect'?'成品仓里没有这么多物品':'待磨输入仓里没有这么多物品；已开批原料不能撤回');
          let left=m.quantity;for(let i=0;left&&i<bins.length;i++){const s=bins[i];if(s?.item===m.item){const n=Math.min(left,s.count);s.count-=n;left-=n;if(!s.count)bins[i]=null;}}
          const before=this.game.count(owner,m.item);this.game.give(owner,m.item,m.quantity);if(this.game.count(owner,m.item)!==before+m.quantity)throw Error('Mill output grant failed');
          this.db.prepare(`update farm_mills set ${m.op==='collect'?'output':'input'}=? where owner=?`).run(JSON.stringify(bins),owner);
        }
        effect={kind:m.op,item:m.item,count:m.quantity};inventoryChanged=true;
      }
      this.db.prepare('insert into farm_mill_requests(acct,rid,op,at) values(?,?,?,?)').run(owner,m.rid,m.op,now);
      return response(true,undefined,effect,true,inventoryChanged);
    });}catch(error){console.warn('[farmMill] operation rolled back',error);return response(false,'本次磨坊操作未完成，原料与成品保持原状，请重试');}
  }
}
