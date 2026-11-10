/** Campus picnic mats: the mat, its food and its flowers are escrowed from the owner's bag; every change is one transaction. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {CAMPUS_PICNIC_LOOKS,CAMPUS_PICNIC_RULES as RULES,CAMPUS_PICNIC_SEATS,FARM_SHARE_RULES,ITEM_BY_ID,campusPicnicFlowerAllowed,campusPicnicLookAllowed,campusPicnicLookPlan,campusPicnicFoodAllowed,campusPicnicSpotProblem,
  type CampusPicnicEffect,type CampusPicnicLook,type CampusPicnicMat,type CampusPicnicPhoto,type CampusPicnicMsg,type CampusPicnicState,type CampusPlant,type FarmShareAudience,type World} from '@cziu/shared';
import {farmCropVariants} from '@cziu/shared';
import type {Game,Pos} from './game';

interface MatRow {
  id:string;owner:number;line:number;x:number;y:number;food_item:string|null;food_total:number;food_remaining:number;food_audience:FarmShareAudience|null;
  food_round:number;flowers:string;created_at:number;expires_at:number;closed_at:number|null;status:'active'|'folded'|'expired';owner_name?:string;
}
export interface CampusPicnicChanges {changedLines:number[];changedOwners:number[]}
export interface CampusPicnicResult extends CampusPicnicChanges {accepted:boolean;reason?:string;effect?:CampusPicnicEffect}
const REQUEST_KEEP_MS=7*24*3600_000;
const requestId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_.:-]{8,96}$/.test(value);
const publicLine=(line:number)=>Number.isSafeInteger(line)&&line>=1&&line<FARM_SHARE_RULES.publicLineLimit;
const none=():CampusPicnicChanges=>({changedLines:[],changedOwners:[]});
const touch=(changes:CampusPicnicChanges,line:number,...owners:number[])=>{
  if(!changes.changedLines.includes(line))changes.changedLines.push(line);
  for(const o of owners)if(!changes.changedOwners.includes(o))changes.changedOwners.push(o);
};
const flowerList=(row:MatRow)=>JSON.parse(row.flowers) as string[];

export class CampusPicnic {
  /** Cups raised on each mat in the last few seconds (who, when): two or more together make a group photo. */
  private readonly toasts=new Map<string,{acct:number;name:string;at:number}[]>();
  private readonly lastToast=new Map<number,number>();
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly world:World,private readonly site:{doors:readonly {x:number;y:number}[];plants:readonly CampusPlant[]},private readonly clock:()=>number=Date.now){
    db.exec(`
      create table if not exists campus_picnic_mats(
        id text primary key,owner integer not null,line integer not null,x real not null,y real not null,
        food_item text,food_total integer not null default 0,food_remaining integer not null default 0 check(food_remaining between 0 and 12),
        food_audience text check(food_audience is null or food_audience in ('everyone','relations')),food_round integer not null default 0,
        flowers text not null default '[]',created_at integer not null,expires_at integer not null,closed_at integer,
        status text not null default 'active' check(status in ('active','folded','expired')),
        check((status='active' and closed_at is null) or (status<>'active' and closed_at is not null and food_remaining=0 and flowers='[]'))
      );
      create unique index if not exists campus_picnic_owner_active on campus_picnic_mats(owner) where status='active';
      create index if not exists campus_picnic_line_active on campus_picnic_mats(line) where status='active';
      create index if not exists campus_picnic_expiry on campus_picnic_mats(expires_at) where status='active';
      create table if not exists campus_picnic_claims(mat text not null,round integer not null,acct integer not null,at integer not null,primary key(mat,round,acct));
      create table if not exists campus_picnic_requests(acct integer not null,rid text not null,at integer not null,primary key(acct,rid));
      create table if not exists campus_picnic_photos(id text primary key,mat text not null,owner integer not null,line integer not null,x real not null,y real not null,at integer not null,people text not null);
      create index if not exists campus_picnic_photos_mat on campus_picnic_photos(mat,at);
      create table if not exists campus_picnic_photo_people(photo text not null,acct integer not null,primary key(photo,acct));
      create table if not exists campus_picnic_looks(acct integer not null,look text not null,at integer not null,primary key(acct,look));
    `);
    db.prepare('delete from campus_picnic_requests where at<?').run(this.clock()-REQUEST_KEEP_MS);
  }

  private transaction<T>(run:()=>T):T{
    this.db.exec('begin immediate');
    try{const result=run();this.db.exec('commit');return result;}catch(error){this.db.exec('rollback');throw error;}
  }
  private account(acct:number|null,now:number){
    return acct!==null&&Number.isSafeInteger(acct)&&acct>0?this.db.prepare('select id,name from accounts where id=? and banned_until<=?').get(acct,now) as {id:number;name:string}|undefined:undefined;
  }
  private canReceive(viewer:number,row:MatRow){return viewer!==row.owner&&row.food_remaining>0&&(row.food_audience==='everyone'||!!this.game.relKind(viewer,row.owner));}
  private claimed(viewer:number,row:MatRow){return !!this.db.prepare('select 1 from campus_picnic_claims where mat=? and round=? and acct=?').get(row.id,row.food_round,viewer);}
  private view(row:MatRow,viewer:number|null):CampusPicnicMat{
    const claimed=viewer!==null&&row.food_remaining>0&&this.claimed(viewer,row);
    return {id:row.id,owner:row.owner,ownerName:row.owner_name??'',line:row.line,x:row.x,y:row.y,createdAt:row.created_at,expiresAt:row.expires_at,
      food:row.food_item&&row.food_remaining>0?{item:row.food_item,total:row.food_total,remaining:row.food_remaining,audience:row.food_audience??'everyone'}:null,
      flowers:flowerList(row),mine:viewer===row.owner,claimed,canTake:viewer!==null&&!claimed&&this.canReceive(viewer,row),photo:this.lastPhoto(row.id),look:this.looks(row.owner)[0]??null};
  }
  private lastPhoto(mat:string):CampusPicnicPhoto|null{
    const photo=this.db.prepare('select at,people from campus_picnic_photos where mat=? order by at desc limit 1').get(mat) as {at:number;people:string}|undefined;
    return photo?{at:photo.at,people:JSON.parse(photo.people)}:null;
  }
  looks(acct:number):CampusPicnicLook[]{
    return (this.db.prepare('select look from campus_picnic_looks where acct=? order by at').all(acct) as {look:string}[]).map(r=>r.look).filter(campusPicnicLookAllowed);
  }
  /** What a student's name card shows from picnics: their looks, and how many group photos they are in. */
  marks(acct:number):string[]{
    const photos=this.photosOf(acct);
    return [...this.looks(acct).map(l=>CAMPUS_PICNIC_LOOKS[l].name),...(photos?[`野餐合照 ${photos} 张`]:[])];
  }
  /** How many group photos a student has been in, on any mat. */
  photosOf(acct:number){return (this.db.prepare('select count(*) n from campus_picnic_photo_people where acct=?').get(acct) as {n:number}).n;}

  /** Read-only: the mats of one public line, and the viewer's own mat wherever it is. */
  state(acct:number|null,line:number):CampusPicnicState{
    const now=this.clock(),viewer=this.account(acct,now)?.id??null;
    const rows=publicLine(line)?this.db.prepare(`select m.*,a.name owner_name from campus_picnic_mats m join accounts a on a.id=m.owner
      where m.line=? and m.status='active' and m.expires_at>? order by m.created_at`).all(line,now) as unknown as MatRow[]:[];
    const own=viewer===null?undefined:this.db.prepare(`select m.*,a.name owner_name from campus_picnic_mats m join accounts a on a.id=m.owner
      where m.owner=? and m.status='active' and m.expires_at>?`).get(viewer,now) as MatRow|undefined;
    return {t:'campusPicnic',at:now,line,mats:rows.map(r=>this.view(r,viewer)),mine:own?this.view(own,viewer):null,looks:viewer===null?[]:this.looks(viewer)};
  }

  /** A live seat at this position; onMove owns the in-memory player occupancy atomically. */
  seatAt(line:number,x:number,y:number){
    if(!publicLine(line)||!Number.isFinite(x)||!Number.isFinite(y))return null;
    const reach=RULES.seatReach+.45;
    const rows=this.db.prepare("select x,y from campus_picnic_mats where line=? and status='active' and expires_at>? and x between ? and ? and y between ? and ?")
      .all(line,this.clock(),x-reach,x+reach,y-reach,y+reach) as unknown as {x:number;y:number}[];
    for(const mat of rows)for(const seat of CAMPUS_PICNIC_SEATS){
      const at={x:mat.x+seat.x,y:mat.y+seat.y};
      if(Math.hypot(x-at.x,y-at.y)<.45)return at;
    }
    return null;
  }

  /** Game.give ignores bad ids silently; escrow must not, or a refund could vanish. */
  private give(acct:number,item:string,n:number){
    if(n<=0)return;
    const before=this.game.count(acct,item);this.game.give(acct,item,n);
    if(this.game.count(acct,item)!==before+n)throw Error('Picnic refund failed');
  }
  private take(acct:number,item:string,n:number){if(!this.game.take(acct,item,n))throw Error('Picnic inventory changed');}
  /** Everything on the mat, and the mat itself, back to its owner. */
  private close(row:MatRow,now:number,status:'folded'|'expired'){
    this.give(row.owner,RULES.mat,1);
    if(row.food_item&&row.food_remaining>0)this.give(row.owner,row.food_item,row.food_remaining);
    for(const flower of flowerList(row))this.give(row.owner,flower,1);
    const done=this.db.prepare("update campus_picnic_mats set status=?,closed_at=?,food_remaining=0,flowers='[]' where id=? and status='active'").run(status,now,row.id);
    if(done.changes!==1)throw Error('Picnic mat state changed');
  }

  expire():CampusPicnicChanges{
    const now=this.clock();
    if(!this.db.prepare("select 1 from campus_picnic_mats where status='active' and expires_at<=? limit 1").get(now))return none();
    try{return this.transaction(()=>{
      const changes=none();
      for(const row of this.db.prepare("select * from campus_picnic_mats where status='active' and expires_at<=? order by expires_at,id").all(now) as unknown as MatRow[]){
        this.close(row,now,'expired');touch(changes,row.line,row.owner);
      }
      return changes;
    });}catch(error){console.warn('[campus-picnic] expiry rolled back',error);return none();}
  }

  /** seated: the student sits (the scene's own sitting); eating and raising a cup need it. */
  handle(acct:number|null,m:CampusPicnicMsg,pos:Pos,line:number,allowedPublic:boolean,seated=false):CampusPicnicResult{
    const expired=this.expire(),now=this.clock(),reply=(accepted:boolean,reason?:string):CampusPicnicResult=>({...expired,accepted,...(reason?{reason}:{})});
    if(!m||m.t!=='campusPicnic')return reply(false,'野餐操作无效');
    if(m.op==='state')return reply(true);
    if(!requestId(m.rid))return reply(false,'操作编号无效，请重新操作');
    const account=this.account(acct,now);if(!account)return reply(false,'登录账号后才能铺野餐垫或领取');
    if(!allowedPublic||!publicLine(line)||!pos||pos.b||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return reply(false,'请在公共校园室外使用野餐垫');
    const me=account.id;
    try{return this.transaction(()=>{
      if(this.db.prepare('select 1 from campus_picnic_requests where acct=? and rid=?').get(me,m.rid))return reply(true);
      const done=(row:{id:string;line:number;owner:number;x:number;y:number},kind:CampusPicnicEffect['kind'],item?:string,count?:number):CampusPicnicResult=>{
        this.db.prepare('insert into campus_picnic_requests(acct,rid,at) values(?,?,?)').run(me,m.rid,now);
        const changes:CampusPicnicChanges={changedLines:[...expired.changedLines],changedOwners:[...expired.changedOwners]};touch(changes,row.line,me,row.owner);
        return {...changes,accepted:true,effect:{kind,id:row.id,...(item?{item}:{}),...(count?{count}:{}),actor:me,x:row.x,y:row.y}};
      };

      if(m.op==='lay'){
        if(Math.hypot(m.x-pos.x,m.y-pos.y)>RULES.reach)return reply(false,'站到要铺的草地旁边再铺');
        if(this.db.prepare("select 1 from campus_picnic_mats where owner=? and status='active'").get(me))return reply(false,'你已经铺着一块野餐垫，先收起它');
        if(this.game.count(me,RULES.mat)<1)return reply(false,'背包里没有野餐垫，可以去宿舍区超市买一块');
        const mats=this.db.prepare("select x,y from campus_picnic_mats where line=? and status='active'").all(line) as unknown as {x:number;y:number}[];
        const problem=campusPicnicSpotProblem(this.world,m.x,m.y,{...this.site,mats});if(problem)return reply(false,problem);
        this.take(me,RULES.mat,1);
        const row={id:randomUUID(),line,owner:me,x:Math.round(m.x*100)/100,y:Math.round(m.y*100)/100};
        this.db.prepare('insert into campus_picnic_mats(id,owner,line,x,y,created_at,expires_at) values(?,?,?,?,?,?,?)').run(row.id,me,line,row.x,row.y,now,now+RULES.lifetimeMs);
        return done(row,'lay');
      }

      if(m.op==='unlock'){
        if(!campusPicnicLookAllowed(m.look))return reply(false,'没有这种外观');
        if(this.looks(me).includes(m.look))return reply(false,`已经有${CAMPUS_PICNIC_LOOKS[m.look].name}了`);
        const bag:Record<string,number>={};for(const item of Object.keys(CAMPUS_PICNIC_LOOKS[m.look].cost).flatMap(id=>farmCropVariants(id)))bag[item]=this.game.count(me,item);
        const plan=campusPicnicLookPlan(bag,m.look);if(!plan)return reply(false,'自种的收成还不够');
        for(const [item,n] of Object.entries(plan))if(n>0)this.take(me,item,n);
        this.db.prepare('insert into campus_picnic_looks(acct,look,at) values(?,?,?)').run(me,m.look,now);
        this.db.prepare('insert into campus_picnic_requests(acct,rid,at) values(?,?,?)').run(me,m.rid,now);
        const changes:CampusPicnicChanges={changedLines:[...expired.changedLines],changedOwners:[...expired.changedOwners]};touch(changes,line,me);
        return {...changes,accepted:true,effect:{kind:'unlock',id:m.look,actor:me,x:pos.x,y:pos.y}};
      }
      if(typeof m.id!=='string'||m.id.length>96)return reply(false,'野餐垫编号无效');
      const row=this.db.prepare('select * from campus_picnic_mats where id=?').get(m.id) as MatRow|undefined;
      if(!row||row.status!=='active'||row.expires_at<=now)return reply(false,'这块野餐垫已经收起了');
      if(row.line!==line)return reply(false,'请回到野餐垫所在的线路');
      if(Math.hypot(pos.x-row.x,pos.y-row.y)>RULES.reach)return reply(false,'走近野餐垫再操作');
      const mine=row.owner===me;

      if(m.op==='eat'||m.op==='toast'){
        if(!seated||Math.hypot(pos.x-row.x,pos.y-row.y)>RULES.seatReach)return reply(false,m.op==='eat'?'坐到野餐垫上再吃':'坐到野餐垫上再举杯');
        if(m.op==='eat'){
          const item=m.item;
          if(!campusPicnicFoodAllowed(item)||!(ITEM_BY_ID[item]?.food??0))return reply(false,'野餐垫上只吃自种的果品和料理');
          const before=this.game.count(me,item);if(before<1)return reply(false,'背包里没有这份了');
          const said=this.game.use(me,item);
          if(this.game.count(me,item)!==before-1)return reply(false,said);
          return done(row,'eat',item,1);
        }
        const last=this.lastToast.get(me)??-Infinity;
        if(now-last<RULES.toastGapMs)return reply(false,'刚举过杯，稍等一下');
        this.lastToast.set(me,now);
        const raised=(this.toasts.get(row.id)??[]).filter(t=>now-t.at<RULES.toastWindowMs&&t.acct!==me);
        raised.push({acct:me,name:account.name,at:now});
        const photo=this.lastPhoto(row.id);
        if(raised.length>=2&&(!photo||now-photo.at>=RULES.photoGapMs)){
          const people=raised.slice(-RULES.photoPeople).map(({acct:a,name})=>({acct:a,name})),id=randomUUID();
          this.db.prepare('insert into campus_picnic_photos(id,mat,owner,line,x,y,at,people) values(?,?,?,?,?,?,?,?)').run(id,row.id,row.owner,row.line,row.x,row.y,now,JSON.stringify(people));
          for(const p of people)this.db.prepare('insert into campus_picnic_photo_people(photo,acct) values(?,?)').run(id,p.acct);
          this.toasts.delete(row.id);
          const result=done(row,'photo');return {...result,effect:{...result.effect!,people}};
        }
        this.toasts.set(row.id,raised);
        return done(row,'toast');
      }

      if(m.op==='take'){
        if(mine)return reply(false,'这是你的野餐垫，可以收回剩下的食物');
        if(!row.food_item||row.food_remaining<1)return reply(false,'篮子里已经领完了');
        if(row.food_audience==='relations'&&!this.game.relKind(me,row.owner))return reply(false,'这篮食物只给已建立关系的同学');
        if(this.claimed(me,row))return reply(false,'你已经从这个篮子领过一份了');
        this.db.prepare('insert into campus_picnic_claims(mat,round,acct,at) values(?,?,?,?)').run(row.id,row.food_round,me,now);
        this.give(me,row.food_item,1);
        const left=this.db.prepare('update campus_picnic_mats set food_remaining=food_remaining-1 where id=? and status=\'active\' and food_remaining>0').run(row.id);
        if(left.changes!==1)throw Error('Picnic portion changed');
        return done(row,'take',row.food_item,1);
      }
      if(!mine)return reply(false,'只有主人能整理这块野餐垫');

      switch(m.op){
        case 'food':{
          if(row.food_remaining>0)return reply(false,'篮子里还有食物，先收回再换');
          if(!campusPicnicFoodAllowed(m.item)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>RULES.maxPortions)return reply(false,`请选择1–${RULES.maxPortions}份同种、同品质的自种果品或农耕料理`);
          if(m.audience!=='everyone'&&m.audience!=='relations')return reply(false,'请选择给所有同学还是关系同学');
          if(this.game.count(me,m.item)<m.quantity)return reply(false,'背包里的这种品质和数量不足');
          this.take(me,m.item,m.quantity);
          this.db.prepare('update campus_picnic_mats set food_item=?,food_total=?,food_remaining=?,food_audience=?,food_round=food_round+1 where id=?').run(m.item,m.quantity,m.quantity,m.audience,row.id);
          return done(row,'food',m.item,m.quantity);
        }
        case 'unfood':{
          if(!row.food_item||row.food_remaining<1)return reply(false,'篮子是空的');
          const n=row.food_remaining;this.give(me,row.food_item,n);
          this.db.prepare('update campus_picnic_mats set food_remaining=0 where id=?').run(row.id);
          return done(row,'unfood',row.food_item,n);
        }
        case 'flower':{
          const list=flowerList(row);
          if(list.length>=RULES.maxFlowers)return reply(false,`花瓶最多插${RULES.maxFlowers}枝`);
          if(!campusPicnicFlowerAllowed(m.item))return reply(false,'花瓶里只插自种的花');
          if(this.game.count(me,m.item)<1)return reply(false,'背包里没有这枝花了');
          this.take(me,m.item,1);list.push(m.item);
          this.db.prepare('update campus_picnic_mats set flowers=? where id=?').run(JSON.stringify(list),row.id);
          return done(row,'flower',m.item,1);
        }
        case 'unflower':{
          const list=flowerList(row);
          if(!Number.isSafeInteger(m.index)||m.index<0||m.index>=list.length)return reply(false,'这枝花已经不在了');
          const [item]=list.splice(m.index,1);this.give(me,item,1);
          this.db.prepare('update campus_picnic_mats set flowers=? where id=?').run(JSON.stringify(list),row.id);
          return done(row,'unflower',item,1);
        }
        case 'fold':{
          const n=row.food_remaining;this.close(row,now,'folded');
          return done(row,'fold',row.food_item??undefined,n||undefined);
        }
      }
      return reply(false,'野餐操作无效');
    });}catch(error){console.warn('[campus-picnic] operation rolled back',error);return reply(false,'操作没有完成，物品没有丢失，请重试');}
  }
}
