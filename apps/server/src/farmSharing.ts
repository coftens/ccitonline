/** Public harvest baskets escrow real inventory; all grants and receipts share one SQLite transaction. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_SHARE_RULES,farmShareItemAllowed,farmShareSlotPoint,
  type FarmShareAudience,type FarmShareBasket,type FarmShareEffect,type FarmShareMsg,type FarmShareState,type FarmShareStationId} from '@cziu/shared';
import type {Game,Pos} from './game';

interface BasketRow {
  id:string;owner:number;line:number;station:FarmShareStationId;slot:number;item:string;total:number;remaining:number;returned:number;
  audience:FarmShareAudience;created_at:number;expires_at:number;closed_at:number|null;status:'active'|'empty'|'reclaimed'|'expired';owner_name?:string;
}
export interface FarmSharingChanges {changedLines:number[];changedOwners:number[]}
export interface FarmSharingResult extends FarmSharingChanges {accepted:boolean;reason?:string;effect?:FarmShareEffect}
const requestId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(value);
const publicLine=(line:number)=>Number.isSafeInteger(line)&&line>=1&&line<FARM_SHARE_RULES.publicLineLimit;
const emptyChanges=():FarmSharingChanges=>({changedLines:[],changedOwners:[]});
const changed=(changes:FarmSharingChanges,line:number,owner:number)=>{if(!changes.changedLines.includes(line))changes.changedLines.push(line);if(!changes.changedOwners.includes(owner))changes.changedOwners.push(owner);};

export class FarmSharing {
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
    db.exec(`
      create table if not exists farm_share_baskets(
        id text primary key,owner integer not null,line integer not null,station text not null,slot integer not null,
        item text not null,total integer not null check(total between 1 and 12),remaining integer not null check(remaining between 0 and 12),
        returned integer not null default 0 check(returned between 0 and 12),audience text not null check(audience in ('everyone','relations')),
        created_at integer not null,expires_at integer not null,closed_at integer,
        status text not null default 'active' check(status in ('active','empty','reclaimed','expired')),
        check(remaining+returned<=total),
        check((status='active' and remaining>0 and closed_at is null) or (status<>'active' and remaining=0 and closed_at is not null))
      );
      create unique index if not exists farm_share_owner_active on farm_share_baskets(owner) where status='active';
      create unique index if not exists farm_share_slot_active on farm_share_baskets(line,station,slot) where status='active';
      create index if not exists farm_share_expiry on farm_share_baskets(expires_at) where status='active';
      create table if not exists farm_share_claims(basket text not null,acct integer not null,at integer not null,primary key(basket,acct));
      create table if not exists farm_share_requests(acct integer not null,rid text not null,op text not null,basket text not null,at integer not null,primary key(acct,rid));
    `);
  }
  private transaction<T>(run:()=>T):T{
    this.db.exec('begin immediate');
    try{const result=run();this.db.exec('commit');return result;}catch(error){this.db.exec('rollback');throw error;}
  }
  private account(acct:number|null,now:number){
    return Number.isSafeInteger(acct)&&acct!==null&&acct>0?
      this.db.prepare('select id,name from accounts where id=? and banned_until<=?').get(acct,now) as {id:number;name:string}|undefined:undefined;
  }
  private canReceive(acct:number,row:BasketRow){return acct!==row.owner&&(row.audience==='everyone'||!!this.game.relKind(acct,row.owner));}
  private basket(row:BasketRow,viewer:number|null):FarmShareBasket{
    const claimed=viewer!==null&&!!this.db.prepare('select 1 from farm_share_claims where basket=? and acct=?').get(row.id,viewer);
    return {id:row.id,owner:row.owner,ownerName:row.owner_name??'',line:row.line,station:row.station,slot:row.slot,item:row.item,total:row.total,remaining:row.remaining,
      audience:row.audience,createdAt:row.created_at,expiresAt:row.expires_at,mine:viewer===row.owner,claimed,canTake:viewer!==null&&!claimed&&this.canReceive(viewer,row)};
  }
  /** Read-only view; expiry is processed by expire() or before every handle(), retaining its push recipients. */
  state(acct:number|null,line:number):FarmShareState{
    const now=this.clock(),viewer=this.account(acct,now)?.id??null;
    const rows=publicLine(line)?this.db.prepare(`select b.*,a.name owner_name from farm_share_baskets b join accounts a on a.id=b.owner
      where b.line=? and b.status='active' and b.expires_at>? order by b.station,b.slot`).all(line,now) as unknown as BasketRow[]:[];
    const own=viewer===null?undefined:this.db.prepare(`select b.*,a.name owner_name from farm_share_baskets b join accounts a on a.id=b.owner
      where b.owner=? and b.status='active' and b.expires_at>?`).get(viewer,now) as BasketRow|undefined;
    return {t:'farmShare',at:now,line,baskets:rows.map(row=>this.basket(row,viewer)),mine:own?this.basket(own,viewer):null};
  }
  private give(acct:number,item:string,quantity:number){
    // Game.give intentionally ignores missing accounts/items; escrow must instead preserve the basket on failure.
    const before=this.game.count(acct,item);
    if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+quantity))throw Error('Invalid sharing inventory count');
    this.game.give(acct,item,quantity);
    if(this.game.count(acct,item)!==before+quantity)throw Error('Sharing inventory grant failed');
  }
  private refund(row:BasketRow,now:number,status:'reclaimed'|'expired'){
    this.give(row.owner,row.item,row.remaining);
    const result=this.db.prepare(`update farm_share_baskets set remaining=0,returned=returned+?,status=?,closed_at=? where id=? and status='active' and remaining=?`)
      .run(row.remaining,status,now,row.id,row.remaining);
    if(result.changes!==1)throw Error('Sharing refund state changed');
  }
  expire():FarmSharingChanges{
    const now=this.clock();
    if(!this.db.prepare("select 1 from farm_share_baskets where status='active' and expires_at<=? limit 1").get(now))return emptyChanges();
    try{return this.transaction(()=>{
      const changes=emptyChanges(),rows=this.db.prepare("select * from farm_share_baskets where status='active' and expires_at<=? order by expires_at,id").all(now) as unknown as BasketRow[];
      for(const row of rows){this.refund(row,now,'expired');changed(changes,row.line,row.owner);}return changes;
    });}catch(error){console.warn('[farmSharing] expiry rolled back',error);return emptyChanges();}
  }
  handle(acct:number|null,m:FarmShareMsg,pos:Pos,line:number,allowedPublic:boolean):FarmSharingResult{
    // Settle refunds even when the current request is invalid, so callers can still refresh affected bags and lines.
    const expired=this.expire(),now=this.clock(),reply=(accepted:boolean,reason?:string):FarmSharingResult=>({...expired,accepted,...(reason?{reason}:{})});
    if(!m||m.t!=='farmShare'||!['state','place','take','reclaim'].includes(m.op))return reply(false,'分享操作无效，请重新点击丰收桌');
    if(m.op==='state')return reply(true);
    if(!requestId(m.rid))return reply(false,'操作编号无效，请重新操作');
    const account=this.account(acct,now);if(!account)return reply(false,'登录有效账号后才能分享或领取');
    if(!allowedPublic||!publicLine(line)||!pos||pos.b!==null||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return reply(false,'请在公共校园室外使用丰收桌');
    const owner=account.id;
    try{return this.transaction(()=>{
      if(this.db.prepare('select 1 from farm_share_requests where acct=? and rid=?').get(owner,m.rid))return reply(false,'这次分享操作已处理');
      let row:BasketRow,quantity:number;
      if(m.op==='place'){
        const point=farmShareSlotPoint(m.station,m.slot);
        if(!point)return reply(false,'请选择有效的丰收桌空位');
        if(Math.hypot(pos.x-point.x,pos.y-point.y)>FARM_SHARE_RULES.reach)return reply(false,'走近这个篮位再放下分享篮');
        if(!farmShareItemAllowed(m.item)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>FARM_SHARE_RULES.maxPortions)return reply(false,'请选择1–12份同种、同品质的自种果品或农耕料理');
        if(m.audience!=='everyone'&&m.audience!=='relations')return reply(false,'请选择分享给所有同学或关系同学');
        if(this.db.prepare("select 1 from farm_share_baskets where owner=? and status='active'").get(owner))return reply(false,'你还有一个分享篮，请先收回或等大家领完');
        if(this.db.prepare("select 1 from farm_share_baskets where line=? and station=? and slot=? and status='active'").get(line,m.station,m.slot))return reply(false,'这个篮位已有分享篮，请换一个空位');
        const stock=this.game.count(owner,m.item);if(!Number.isSafeInteger(stock)||stock<m.quantity)return reply(false,'背包里的这种品质和数量不足');
        if(!this.game.take(owner,m.item,m.quantity))throw Error('Sharing inventory changed');
        row={id:randomUUID(),owner,line,station:m.station,slot:m.slot,item:m.item,total:m.quantity,remaining:m.quantity,returned:0,audience:m.audience,created_at:now,expires_at:now+FARM_SHARE_RULES.lifetimeMs,closed_at:null,status:'active'};
        this.db.prepare('insert into farm_share_baskets(id,owner,line,station,slot,item,total,remaining,audience,created_at,expires_at) values(?,?,?,?,?,?,?,?,?,?,?)')
          .run(row.id,owner,line,row.station,row.slot,row.item,row.total,row.remaining,row.audience,now,row.expires_at);quantity=row.total;
      }else{
        if(typeof m.id!=='string'||m.id.length>96)return reply(false,'分享篮编号无效');
        const found=this.db.prepare('select * from farm_share_baskets where id=?').get(m.id) as BasketRow|undefined;
        if(!found||found.status!=='active'||found.expires_at<=now||!found.remaining)return reply(false,'这个分享篮已领完、收回或到期');row=found;
        if(row.line!==line)return reply(false,'请回到分享篮所在的校园线路');
        const point=farmShareSlotPoint(row.station,row.slot);if(!point||Math.hypot(pos.x-point.x,pos.y-point.y)>FARM_SHARE_RULES.reach)return reply(false,'走近这个分享篮再操作');
        if(m.op==='reclaim'){
          if(row.owner!==owner)return reply(false,'只能收回自己的分享篮');quantity=row.remaining;this.refund(row,now,'reclaimed');
        }else{
          if(row.owner===owner)return reply(false,'这是你的分享篮，可收回剩余份数');
          if(!this.canReceive(owner,row))return reply(false,'这个分享篮只给已建立关系的同学');
          if(this.db.prepare('select 1 from farm_share_claims where basket=? and acct=?').get(row.id,owner))return reply(false,'你已经从这个篮子领过一份了');
          this.db.prepare('insert into farm_share_claims(basket,acct,at) values(?,?,?)').run(row.id,owner,now);
          this.give(owner,row.item,1);const result=this.db.prepare(`update farm_share_baskets set remaining=remaining-1,status=case when remaining=1 then 'empty' else 'active' end,
            closed_at=case when remaining=1 then ? else null end where id=? and status='active' and remaining>0`).run(now,row.id);
          if(result.changes!==1)throw Error('Sharing portion changed');quantity=1;
        }
      }
      this.db.prepare('insert into farm_share_requests(acct,rid,op,basket,at) values(?,?,?,?,?)').run(owner,m.rid,m.op,row.id,now);
      const changes={changedLines:[...expired.changedLines],changedOwners:[...expired.changedOwners]};changed(changes,row.line,owner);
      if(m.op==='take')changed(changes,row.line,row.owner);
      return {...changes,accepted:true,effect:{id:randomUUID(),kind:m.op,station:row.station,slot:row.slot,item:row.item,count:quantity,actor:owner,x:pos.x,y:pos.y}};
    });}catch(error){console.warn('[farmSharing] operation rolled back',error);return reply(false,'分享操作未完成，物品没有丢失，请重试');}
  }
}
