/** 社团鲜花 (S06/C5): a flower from a student's bag stands at a club booth for a day. One transaction per gift. */
import type {DatabaseSync} from 'node:sqlite';
import {CLUB_FLOWER_RULES as RULES,clubFlowerAllowed,clubFlowerDay,type ClubFlowerEffect,type ClubFlowerMsg,type ClubFlowerState} from '@cziu/shared';
import type {Game} from './game';

const REQUEST_KEEP_MS=7*24*3600_000;
const requestId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_.:-]{8,96}$/.test(value);
export interface ClubFlowerResult {accepted:boolean;reason?:string;effect?:ClubFlowerEffect;changed:boolean}

export class ClubFlowers {
  constructor(
    private readonly db:DatabaseSync,private readonly game:Game,
    /** booth id → its spot (the front edge of its table, metres) */
    private readonly spots:ReadonlyMap<string,{x:number;y:number}>,
    /** whether a booth is claimed and approved right now */
    private readonly active:(stall:string)=>boolean,
    private readonly clock:()=>number=Date.now,
  ){
    db.exec(`
      create table if not exists club_flowers(id integer primary key,stall text not null,acct integer not null,name text not null,item text not null,at integer not null,day integer not null);
      create index if not exists club_flowers_stall on club_flowers(stall,at);
      create unique index if not exists club_flowers_daily on club_flowers(stall,acct,day);
      create table if not exists club_flower_requests(acct integer not null,rid text not null,at integer not null,primary key(acct,rid));
    `);
    db.prepare('delete from club_flower_requests where at<?').run(this.clock()-REQUEST_KEEP_MS);
  }

  /** Every booth with something to show or count today; flowers older than a day are gone. */
  state(acct:number|null):ClubFlowerState{
    const now=this.clock(),day=clubFlowerDay(now),stalls:ClubFlowerState['stalls']={};
    const rows=this.db.prepare('select stall,acct,name,item,at,day from club_flowers where at>? or day=? order by at desc').all(now-RULES.lifeMs,day) as {stall:string;acct:number;name:string;item:string;at:number;day:number}[];
    for(const r of rows){
      const s=stalls[r.stall]??={flowers:[],today:0,mine:false};
      if(r.at>now-RULES.lifeMs&&s.flowers.length<RULES.shown)s.flowers.push({item:r.item,from:r.name,at:r.at});
      if(r.day===day){s.today++;if(r.acct===acct)s.mine=true;}
    }
    return {t:'clubFlowers',at:now,stalls};
  }

  handle(acct:number|null,m:ClubFlowerMsg,pos:{x:number;y:number;b:unknown}):ClubFlowerResult{
    const no=(reason:string):ClubFlowerResult=>({accepted:false,reason,changed:false});
    if(!m||m.t!=='clubFlowers')return no('送花操作无效');
    if(m.op==='state')return {accepted:true,changed:false};
    if(!requestId(m.rid))return no('操作编号无效，请重新操作');
    const now=this.clock(),account=acct!==null&&Number.isSafeInteger(acct)&&acct>0?this.db.prepare('select id,name from accounts where id=? and banned_until<=?').get(acct,now) as {id:number;name:string}|undefined:undefined;
    if(!account)return no('登录账号后才能给社团送花');
    const me=account.id;
    if(this.db.prepare('select 1 from club_flower_requests where acct=? and rid=?').get(me,m.rid))return {accepted:true,changed:false};
    const spot=typeof m.stall==='string'?this.spots.get(m.stall):undefined;
    if(!spot||!this.active(m.stall))return no('这个展位还没有社团');
    if(pos.b||Math.hypot(pos.x-spot.x,pos.y-spot.y)>RULES.near)return no('走到展位跟前再送花');
    if(!clubFlowerAllowed(m.item))return no('只能送自己种的花');
    const day=clubFlowerDay(now);
    if(this.db.prepare('select 1 from club_flowers where stall=? and acct=? and day=?').get(m.stall,me,day))return no('今天已经给这个社团送过花了');
    if(this.game.count(me,m.item)<1)return no('背包里没有这枝花了');
    this.db.exec('begin immediate');
    try{
      if(!this.game.take(me,m.item,1))throw Error('Club flower inventory changed');
      this.db.prepare('insert into club_flowers(stall,acct,name,item,at,day) values(?,?,?,?,?,?)').run(m.stall,me,account.name,m.item,now,day);
      this.db.prepare('insert into club_flower_requests(acct,rid,at) values(?,?,?)').run(me,m.rid,now);
      this.db.exec('commit');
    }catch(error){this.db.exec('rollback');console.warn('[club-flowers] gift rolled back',error);return no('操作没有完成，花没有送出，请重试');}
    return {accepted:true,changed:true,effect:{stall:m.stall,item:m.item,actor:me,from:account.name}};
  }
}
