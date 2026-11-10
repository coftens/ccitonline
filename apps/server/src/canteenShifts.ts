/** 特色出餐: personal shifts. Materials, coins, quota and the request receipt commit in one transaction. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {CANTEEN_SHIFT_RULES as RULES,FARM_CROPS,ITEM_BY_ID,QUESTS_PER_DAY,canteenMissing,canteenShiftDishes,canteenShiftPlace,canteenShiftScore,canteenShiftTicket,canteenSideName,canteenStation,canteenWindowName,
  farmCalendar,farmCropSupplyEligible,farmInputPlan,farmLevel,farmProfessionBonus,
  type CanteenDish,type CanteenShiftEffect,type CanteenShiftMsg,type CanteenShiftPath,type CanteenShiftPhase,type CanteenShiftPlace,type CanteenShiftReply,type CanteenShiftState,type CanteenShiftStep,type CanteenShiftView,type CanteenStationKind,type FarmProfession} from '@cziu/shared';
import {day,type Game,type Pos} from './game';
import type {Semester} from './semester';

const REQUEST_KEEP_MS=7*24*3600_000;
export type CanteenShiftPos=Pos&{f:number};
export interface CanteenShiftOutcome {message:CanteenShiftReply;changed:boolean}
interface Row {id:string;acct:number;place:CanteenShiftPlace;dish:CanteenDish['id'];title:string;input:string;supply_coins:number;path:CanteenShiftPath;phase:CanteenShiftPhase;reserved:string;quality_bonus:number;ready_at:number;round:number;step:CanteenShiftStep;cut_at:number;mistakes:number;settled:number}

const items=(text:string)=>JSON.parse(text) as Record<string,number>;
const listItems=(list:Record<string,number>)=>Object.entries(list).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} ×${n}`).join('、');
const STATION_NAME:Record<CanteenStationKind,string>={board:'缺货看板',prep:'备料台',bench:'灶台',window:'出餐窗口'};

export class CanteenShifts {
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly sem:Semester,private readonly clock:()=>number=Date.now){
    db.exec(`
      create table if not exists canteen_shifts (
        id text primary key, acct integer not null, place text not null, dish text not null, title text not null, input text not null,
        supply_coins integer not null, path text not null, phase text not null, reserved text not null default '{}', quality_bonus integer not null default 0,
        ready_at integer not null default 0, round integer not null default 0, step text not null default 'cut', cut_at integer not null default 0,
        mistakes integer not null default 0, settled integer not null default 0, status text not null default 'active',
        created_at integer not null, finished_at integer, done_day text, score integer
      );
      create unique index if not exists canteen_shifts_one_active on canteen_shifts(acct) where status='active';
      create index if not exists canteen_shifts_done on canteen_shifts(acct,done_day) where status='done';
      create table if not exists canteen_shift_requests (acct integer not null, rid text not null, at integer not null, primary key(acct,rid));
    `);
    db.prepare('delete from canteen_shift_requests where at<?').run(this.clock()-REQUEST_KEEP_MS);
  }

  state(acct:number):CanteenShiftState{
    const now=this.clock(),row=this.active(acct);
    return {active:row?this.view(row):null,dishes:this.dishes(acct,now),doneToday:this.doneToday(acct,now),limit:RULES.perDay,questsLeft:this.questsLeft(acct,now),at:now};
  }

  handle(acct:number,m:CanteenShiftMsg,pos:CanteenShiftPos,busy:string|null):CanteenShiftOutcome{
    const rid=typeof m.rid==='string'?m.rid.slice(0,80):'';
    if(rid.length<8)return {message:{t:'canteenShift',rid,accepted:false,reason:'请求无效，请再试一次'},changed:false};
    try{
      return this.transaction(()=>{
        if(this.db.prepare('select 1 from canteen_shift_requests where acct=? and rid=?').get(acct,rid))return {message:{t:'canteenShift',rid,accepted:true,duplicate:true},changed:false};
        const result=this.run(acct,m,pos,busy,rid);
        if(result.changed)this.db.prepare('insert into canteen_shift_requests(acct,rid,at) values(?,?,?)').run(acct,rid,this.clock());
        return result;
      });
    }catch(error){
      console.error('[canteen-shift]',error);
      return {message:{t:'canteenShift',rid,accepted:false,reason:'操作没有完成，物品和报酬都没有变化'},changed:false};
    }
  }

  private run(acct:number,m:CanteenShiftMsg,pos:CanteenShiftPos,busy:string|null,rid:string):CanteenShiftOutcome{
    const now=this.clock();
    const ok=(effect?:CanteenShiftEffect):CanteenShiftOutcome=>({message:{t:'canteenShift',rid,accepted:true,...(effect?{effect}:{})},changed:true});
    const no=(reason:string,changed=false,effect?:CanteenShiftEffect):CanteenShiftOutcome=>({message:{t:'canteenShift',rid,accepted:false,reason,...(effect?{effect}:{})},changed});
    const row=this.active(acct);

    if(m.op==='cancel'){
      if(!row)return no('现在没有进行中的班次');
      const refunded=row.settled?{}:this.refund(acct,row);
      this.db.prepare("update canteen_shifts set status='cancelled',finished_at=? where id=?").run(now,row.id);
      const text=row.settled?'已放弃本班':'班次已取消';
      const sub=row.settled?'采购奖励保留，材料不退，这一班不发工资':Object.keys(refunded).length?`已退回：${listItems(refunded)}`:'没有扣除任何物品';
      return ok({kind:'refund',text,sub});
    }
    if(busy)return no(busy);

    if(m.op==='accept'){
      const place=canteenShiftPlace(m.place);
      if(!place)return no('这里没有出餐班次');
      if(!this.near(place,'board',pos))return no('走到缺货看板前再领班');
      if(row)return no('你已有一个班次在进行，先完成或取消它');
      if(this.doneToday(acct,now)>=RULES.perDay)return no(`今天的特色出餐已满 ${RULES.perDay} 班`,false,{kind:'wrong',sub:'可以换做已有工作，明天再来'});
      const path=this.path(m.path),dish=this.dishes(acct,now).find(d=>d.id===m.dish);
      if(!path||!dish)return no('今天的缺货单已更新，请重新查看');
      if(path==='own'&&!this.questsLeft(acct,now))return no(this.quotaFull());
      this.db.prepare('insert into canteen_shifts(id,acct,place,dish,title,input,supply_coins,path,phase,created_at) values(?,?,?,?,?,?,?,?,?,?)')
        .run(randomUUID(),acct,place,dish.id,dish.title,JSON.stringify(dish.input),dish.coins,path,'open',now);
      return ok({kind:'accept',text:`领到班次：${dish.title}`,sub:path==='own'?'备齐作物后交到备料台':'到备料台拆包核对'});
    }
    if(!row)return no('现在没有进行中的班次，先到缺货看板领班');

    switch(m.op){
      case 'path':{
        if(!this.near(row.place,'board',pos))return no('走到缺货看板前再更改');
        if(row.phase==='working')return no('已经开班，不能再换供货方式');
        const path=this.path(m.path);if(!path)return no('请选择供货方式');
        const dish=m.dish===row.dish?{title:row.title,input:items(row.input),coins:row.supply_coins}:this.dishes(acct,now).find(d=>d.id===m.dish);
        if(!dish)return no('今天的缺货单已更新，请重新查看');
        if(path==='own'&&!this.questsLeft(acct,now))return no(this.quotaFull());
        const refunded=this.refund(acct,row);
        this.db.prepare("update canteen_shifts set dish=?,title=?,input=?,supply_coins=?,path=?,phase='open',ready_at=0 where id=?").run(m.dish,dish.title,JSON.stringify(dish.input),dish.coins,path,row.id);
        return ok({kind:'accept',text:`已改为${path==='own'?'自产补货':'备用供货'}`,sub:Object.keys(refunded).length?`已退回：${listItems(refunded)}`:undefined});
      }
      case 'prep':{
        if(!this.near(row.place,'prep',pos))return no(this.far('prep'));
        if(row.phase==='working')return no('已经开班了');
        if(row.phase==='prepped')return no('材料已经备好，去灶台开班');
        if(row.phase==='unpacking')return no(now>=row.ready_at?'拆包核对已完成，去灶台开班':`还在拆包核对，还要 ${Math.ceil((row.ready_at-now)/1000)} 秒`);
        if(row.path==='backup'){
          this.db.prepare("update canteen_shifts set phase='unpacking',ready_at=? where id=?").run(now+RULES.unpackMs,row.id);
          return ok({kind:'unpack',text:'开始拆包核对',sub:'店方材料只用于本班，不进背包'});
        }
        if(!this.questsLeft(acct,now))return no(this.quotaFull());
        const bag=this.bag(acct),input=items(row.input),plan=farmInputPlan(bag,input);
        if(!plan)return no(`材料还差：${canteenMissing(bag,input).map(x=>`${ITEM_BY_ID[x.item]?.name??x.item} ${x.count-x.have}`).join('、')}。去菜园收，或回看板改用备用供货`);
        for(const [item,count] of Object.entries(plan.items))if(!this.game.take(acct,item,count))throw Error('Canteen shift materials changed');
        this.db.prepare("update canteen_shifts set phase='prepped',reserved=?,quality_bonus=? where id=?").run(JSON.stringify(plan.items),plan.qualityBonus,row.id);
        return ok({kind:'prep',text:'材料已交到备料台',sub:`${listItems(plan.items)} · 开班前取消可退回`});
      }
      case 'start':{
        if(!this.near(row.place,'bench',pos))return no(this.far('bench'));
        if(row.phase==='working')return no('已经开班了');
        if(row.phase==='open')return no('先到备料台备料');
        if(row.phase==='unpacking'&&now<row.ready_at)return no(`还在拆包核对，还要 ${Math.ceil((row.ready_at-now)/1000)} 秒`);
        let effect:CanteenShiftEffect={kind:'start',text:'开班了',sub:'先切配第一份'};
        if(row.path==='own'){
          if(!this.game.claimDailyCompletion(acct,`canteen:${row.id}`,row.title,now)){
            const refunded=this.refund(acct,row);
            this.db.prepare("update canteen_shifts set phase='open' where id=?").run(row.id);
            return no(`今天3个每日委托的奖励已领完，材料已退回：${listItems(refunded)}`,true,{kind:'refund',sub:'可以到看板改用备用供货或换岗'});
          }
          const farm=this.db.prepare('select xp,profession from farm_accounts where acct=?').get(acct) as {xp:number;profession:FarmProfession|null}|undefined;
          const total=row.supply_coins+row.quality_bonus+farmProfessionBonus(farm?.profession,farmLevel(farm?.xp??0),row.supply_coins);
          this.game.addCoins(acct,total);this.game.addRep(acct,RULES.supplyRep,'quest',row.title);this.game.recordQuestTotal(acct);
          effect={kind:'start',coins:total,text:`采购结算 +${total} 校园币`,sub:`声望 +${RULES.supplyRep} · 开班后材料不再退回`};
        }
        this.db.prepare("update canteen_shifts set phase='working',round=1,step='cut',cut_at=0,settled=? where id=?").run(row.path==='own'?1:0,row.id);
        return ok(effect);
      }
    }
    if(row.phase!=='working')return no('还没有开班，先到灶台开班');
    const ticket=canteenShiftTicket(row.id,row.round);
    switch(m.op){
      case 'cut-begin':
        if(row.step!=='cut')return no(row.step==='plate'?'这份切好了，按餐票配主食':`这份已装盘，送到${canteenWindowName(ticket.window)}`);
        if(!this.near(row.place,'bench',pos))return no(this.far('bench'));
        this.db.prepare('update canteen_shifts set cut_at=? where id=?').run(now,row.id);
        return ok();
      case 'cut-finish':
        if(row.step!=='cut')return no('这一步已经完成了');
        if(!this.near(row.place,'bench',pos))return no(this.far('bench'));
        if(!row.cut_at||now-row.cut_at<RULES.cutMs-RULES.cutToleranceMs)return no('还没切好，再切一会儿');
        this.db.prepare("update canteen_shifts set step='plate',cut_at=0 where id=?").run(row.id);
        return ok({kind:'cut',text:'切配完成'});
      case 'plate':{
        if(row.step!=='plate')return no(row.step==='cut'?'先切配这一份':`这份已装盘，送到${canteenWindowName(ticket.window)}`);
        if(!this.near(row.place,'bench',pos))return no(this.far('bench'));
        if(!['rice','bun','soup'].includes(m.side))return no('请选择主食');
        if(m.side!==ticket.side){
          this.db.prepare('update canteen_shifts set mistakes=mistakes+1 where id=?').run(row.id);
          return no(`配错了，这张餐票要${canteenSideName(ticket.side)}`,true,{kind:'wrong'});
        }
        this.db.prepare("update canteen_shifts set step='serve' where id=?").run(row.id);
        return ok({kind:'plate',text:`配好了，送到${canteenWindowName(ticket.window)}`});
      }
      case 'serve':{
        if(row.step!=='serve')return no(row.step==='cut'?'先切配这一份':'先按餐票配好主食');
        const at=[0,1].find(i=>this.near(row.place,'window',pos,i));
        if(at===undefined)return no(this.far('window'));
        if(at!==ticket.window){
          this.db.prepare('update canteen_shifts set mistakes=mistakes+1 where id=?').run(row.id);
          return no(`送错了，这张餐票在${canteenWindowName(ticket.window)}`,true,{kind:'wrong'});
        }
        if(row.round<RULES.rounds){
          this.db.prepare("update canteen_shifts set round=round+1,step='cut',cut_at=0 where id=?").run(row.id);
          return ok({kind:'serve',text:`第 ${row.round} 份已出餐`,sub:'回灶台切下一份'});
        }
        const score=canteenShiftScore(row.mistakes),pay=this.sem.settleWork(acct,'kitchen',score,`canteen:${row.id}`,now);
        this.db.prepare("update canteen_shifts set status='done',finished_at=?,done_day=?,score=? where id=?").run(now,day(now),score,row.id);
        return ok({kind:'finish',coins:pay.coins,text:`本班结束 · 得分 ${score}`,sub:pay.text});
      }
    }
    return no('请求无效，请再试一次');
  }

  private active(acct:number){return this.db.prepare("select * from canteen_shifts where acct=? and status='active'").get(acct) as unknown as Row|undefined;}
  private view(row:Row):CanteenShiftView{
    return {id:row.id,place:row.place,path:row.path,phase:row.phase,reserved:items(row.reserved),readyAt:row.ready_at,round:row.round,step:row.step,cutting:row.cut_at>0,mistakes:row.mistakes,settled:!!row.settled,
      dish:{id:row.dish,title:row.title,input:items(row.input),coins:row.supply_coins},ticket:row.phase==='working'?canteenShiftTicket(row.id,row.round):null};
  }
  private dishes(acct:number,now:number){
    const farm=this.db.prepare('select xp,greenhouse_owned from farm_accounts where acct=?').get(acct) as {xp:number;greenhouse_owned:number}|undefined;
    const level=farmLevel(farm?.xp??0),season=farmCalendar(now).season,context={level,greenhouseOwned:!!farm?.greenhouse_owned};
    return canteenShiftDishes(FARM_CROPS.filter(c=>c.produceType!=='flower'&&c.foodSupply!==false&&farmCropSupplyEligible(c,season,context)),level,`${day(now)}:${acct}`);
  }
  private doneToday(acct:number,now:number){return (this.db.prepare("select count(*) n from canteen_shifts where acct=? and status='done' and done_day=?").get(acct,day(now)) as {n:number}).n;}
  private questsLeft(acct:number,now:number){return Math.max(0,QUESTS_PER_DAY-this.game.dailyCompleted(acct,now));}
  private quotaFull(){return `今天${QUESTS_PER_DAY}个每日委托的奖励已领完，不再收你的菜；可以改用备用供货或换岗`;}
  private far(kind:CanteenStationKind){return `走到${STATION_NAME[kind]}再操作，进度还在`;}
  private path(value:unknown):CanteenShiftPath|null{return value==='own'||value==='backup'?value:null;}
  private near(place:CanteenShiftPlace,kind:CanteenStationKind,pos:CanteenShiftPos,index=0){
    const station=canteenStation(place,kind,index);
    return pos.b===place&&pos.f===0&&Math.hypot(pos.x-station.x,pos.y-station.y)<=RULES.reach;
  }
  private bag(acct:number){return JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;}
  /** Unsettled materials go back exactly as handed in, star quality included. */
  private refund(acct:number,row:Row){
    if(row.settled)return {};
    const reserved=items(row.reserved);
    for(const [item,count] of Object.entries(reserved))this.game.give(acct,item,count);
    this.db.prepare("update canteen_shifts set reserved='{}',quality_bonus=0 where id=?").run(row.id);
    return reserved;
  }
  private transaction<T>(run:()=>T):T{
    this.db.exec('begin immediate');
    try{const result=run();this.db.exec('commit');return result;}
    catch(error){this.db.exec('rollback');throw error;}
  }
}
