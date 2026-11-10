/** 上灶: one pot per account. The bag, mastery, daily bonus and request receipt change together when a round is plated. */
import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {FARM_COOK_BATCHES,FARM_COOK_RULES as RULES,FARM_COOK_STATION,FARM_COOK_STEP_NAMES,ITEM_BY_ID,farmCookBatches,farmCookHeat,farmCookInput,farmCookMethod,farmCookMissText,farmCookNear,
  farmCookNextRank,farmCookPickError,farmCookPlate,farmCookRank,farmCookRecipe,farmCookSteps,farmCookZone,farmIngredientCount,farmInputPlan,farmLevel,farmExactResourceInputs,
  type FarmCookEffect,type FarmCookMsg,type FarmCookReply,type FarmCookState,type FarmCookStep,type FarmCookView,type FarmRecipe} from '@cziu/shared';
import {day,type Game,type Pos} from './game';

const REQUEST_KEEP_MS=7*24*3600_000;
export interface FarmCookOutcome {message:FarmCookReply;changed:boolean}
interface Row {acct:number;id:string;recipe:string;batch:number;attempt:number;step:FarmCookStep;step_at:number;picked:string;mistakes:number;touched_at:number;inputs:string|null}

const missing=(bag:Record<string,number>,input:Record<string,number>)=>Object.entries(input)
  .map(([id,n])=>({id,short:n-farmIngredientCount(bag,id)})).filter(x=>x.short>0)
  .map(x=>`${ITEM_BY_ID[x.id]?.name??x.id} ${x.short}`).join('、');

export class FarmCooking {
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now){
    db.exec(`
      create table if not exists farm_cook_sessions (
        acct integer primary key, id text not null, recipe text not null, batch integer not null, attempt integer not null default 0,
        step text not null, step_at integer not null, picked text not null default '[]', mistakes integer not null default 0, touched_at integer not null
      );
      create table if not exists farm_cook_mastery (acct integer not null, recipe text not null, rounds integer not null default 0, primary key(acct,recipe));
      create table if not exists farm_cook_days (acct integer not null, day text not null, bonus integer not null default 0, primary key(acct,day));
      create table if not exists farm_cook_requests (acct integer not null, rid text not null, at integer not null, primary key(acct,rid));
    `);
    if(!(db.prepare('pragma table_info(farm_cook_sessions)').all() as {name:string}[]).some(c=>c.name==='inputs'))db.exec('alter table farm_cook_sessions add column inputs text');
    db.prepare('delete from farm_cook_requests where at<?').run(this.clock()-REQUEST_KEEP_MS);
  }

  state(acct:number):FarmCookState{
    const now=this.clock(),row=this.row(acct);
    return {active:row&&!this.stale(row,now)?this.view(row):null,mastery:this.mastery(acct),bonusToday:this.bonusToday(acct,now),bonusLimit:RULES.bonusPerDay,at:now};
  }

  handle(acct:number,m:FarmCookMsg,pos:Pos,busy:string|null):FarmCookOutcome{
    const rid=typeof m.rid==='string'?m.rid.slice(0,80):'';
    if(rid.length<8)return {message:{t:'farmCook',rid,accepted:false,reason:'请求无效，请再试一次'},changed:false};
    try{
      return this.transaction(()=>{
        if(this.db.prepare('select 1 from farm_cook_requests where acct=? and rid=?').get(acct,rid))return {message:{t:'farmCook',rid,accepted:true,duplicate:true},changed:false};
        const result=this.run(acct,m,pos,busy,rid);
        if(result.changed)this.db.prepare('insert into farm_cook_requests(acct,rid,at) values(?,?,?)').run(acct,rid,this.clock());
        return result;
      });
    }catch(error){
      console.error('[farm-cook]',error);
      return {message:{t:'farmCook',rid,accepted:false,reason:'操作没有完成，物品没有变化，请稍后重试'},changed:false};
    }
  }

  private run(acct:number,m:FarmCookMsg,pos:Pos,busy:string|null,rid:string):FarmCookOutcome{
    const now=this.clock();
    const ok=(effect?:FarmCookEffect):FarmCookOutcome=>({message:{t:'farmCook',rid,accepted:true,...(effect?{effect}:{})},changed:true});
    const no=(reason:string,changed=false,effect?:FarmCookEffect):FarmCookOutcome=>({message:{t:'farmCook',rid,accepted:false,reason,...(effect?{effect}:{})},changed});
    const row=this.row(acct);

    if(m.op==='cancel'){
      if(!row||row.id!==m.session)return no('这一锅已经结束了');
      this.end(acct);
      return ok({kind:'cancel',text:'已关火',sub:'没有扣任何材料'});
    }
    if(busy)return no(busy);
    const farm=this.db.prepare('select claimed,xp from farm_accounts where acct=?').get(acct) as {claimed:number;xp:number}|undefined;
    if(!farm?.claimed)return no('先到实践园入口或种子铺领取农具');
    if(!farmCookNear(pos))return no(m.op==='begin'?`走到加工坊的${FARM_COOK_STATION.name}旁再上灶`:`回到${FARM_COOK_STATION.name}旁再继续，这一锅还在`);

    if(m.op==='begin'){
      const recipe=farmCookRecipe(m.recipe);
      if(!recipe)return no('这道菜不能上灶，可以用快速制作');
      if(farmLevel(farm.xp)<(recipe.level??0))return no(`农耕${recipe.level}级解锁这个配方`);
      const rounds=this.rounds(acct,recipe.id),batch=Number(m.batch);
      if(!farmCookBatches(rounds).includes(batch)){
        const need=FARM_COOK_BATCHES.find(b=>b.size===batch);
        return no(need?`${recipe.name}做满 ${need.rounds} 轮成为${need.rank}后，才能一次做 ×${batch}`:'请选择份数');
      }
      const input=farmCookInput(recipe,batch),bag=this.bag(acct),plan=farmInputPlan(bag,input);
      if(!plan)return no(`材料还差：${missing(bag,input)}`);
      if((recipe.level!==undefined||m.expectedInputs!==undefined)&&!farmExactResourceInputs(plan.items,m.expectedInputs))return no('实际料理材料已变化，请刷新后重试');
      const replaced=!!row&&!this.stale(row,now);
      this.db.prepare('insert or replace into farm_cook_sessions(acct,id,recipe,batch,attempt,step,step_at,picked,mistakes,touched_at,inputs) values(?,?,?,?,0,?,?,\'[]\',0,?,?)')
        .run(acct,randomUUID(),recipe.id,batch,farmCookSteps(recipe)[0],now,now,JSON.stringify(plan.items));
      return ok({kind:'begin',text:`上灶：${recipe.name}${batch>1?` ×${batch}`:''}`,sub:replaced?'上一锅已作废，没有扣材料':'装盘成功才扣材料'});
    }

    if(!row)return no('这一锅已经结束了，重新上灶');
    if(row.id!==m.session)return no('这一锅已在另一个窗口重新开始');
    if(this.stale(row,now)){this.end(acct);return no('这一锅放太久已作废，没有扣材料，重新上灶',true,{kind:'cancel'});}
    const recipe=farmCookRecipe(row.recipe);
    if(!recipe){this.end(acct);return no('这道菜已经不能上灶，没有扣材料',true,{kind:'cancel'});}
    const method=farmCookMethod(recipe),need:FarmCookStep=m.op==='pick'?'order':m.op;
    if(row.step!==need)return no(`这一步已经过了，现在是${FARM_COOK_STEP_NAMES[row.step]}`);
    this.db.prepare('update farm_cook_sessions set touched_at=? where acct=?').run(now,acct);

    switch(m.op){
      case 'pick':{
        const picked=JSON.parse(row.picked) as string[],item=String(m.item),error=farmCookPickError(recipe,picked,item);
        if(error){
          if(!error.mistake)return no(error.reason);
          this.db.prepare('update farm_cook_sessions set mistakes=mistakes+1 where acct=?').run(acct);
          return no(error.reason,true,{kind:'wrong',item});
        }
        picked.push(item);
        const done=picked.length===Object.keys(recipe.input).length;
        this.db.prepare('update farm_cook_sessions set picked=?,step=?,step_at=? where acct=?').run(JSON.stringify(picked),done?'heat':'order',done?now:row.step_at,acct);
        return ok({kind:'pick',item,text:done?'料下齐了':undefined});
      }
      case 'heat':{
        const elapsed=Number(m.elapsed),server=now-row.step_at;
        if(!Number.isFinite(elapsed)||elapsed<0||elapsed>server+RULES.earlyMs)return no('计时对不上，请再按一次');
        const miss=farmCookHeat(method,farmCookZone(row.id,row.attempt,'heat',method),Math.max(elapsed,server-RULES.lagMs));
        if(miss)return this.restart(acct,recipe,farmCookMissText(method,miss),no);
        this.db.prepare("update farm_cook_sessions set step='plate',step_at=? where acct=?").run(now,acct);
        return ok({kind:'heat',text:'火候正好'});
      }
      case 'plate':{
        const hold=Number(m.hold);
        if(!Number.isFinite(hold)||hold<=0||hold>now-row.step_at+RULES.earlyMs)return no('计时对不上，请再按一次');
        const miss=farmCookPlate(method,farmCookZone(row.id,row.attempt,'plate',method),hold);
        if(miss)return this.restart(acct,recipe,farmCookMissText(method,miss),no);
        return this.settle(acct,row,recipe,now,ok,no);
      }
    }
    return no('请求无效，请再试一次');
  }

  /** A miss redoes this round from its first step; the zones move and nothing has left the bag. */
  private restart(acct:number,recipe:FarmRecipe,text:string,no:(reason:string,changed?:boolean,effect?:FarmCookEffect)=>FarmCookOutcome){
    this.db.prepare("update farm_cook_sessions set attempt=attempt+1,step=?,step_at=?,picked='[]',mistakes=mistakes+1 where acct=?").run(farmCookSteps(recipe)[0],this.clock(),acct);
    return no(`${text}，重做本轮`,true,{kind:'miss',text,sub:'材料还没扣'});
  }

  private settle(acct:number,row:Row,recipe:FarmRecipe,now:number,ok:(effect?:FarmCookEffect)=>FarmCookOutcome,no:(reason:string,changed?:boolean,effect?:FarmCookEffect)=>FarmCookOutcome){
    const bag=this.bag(acct),inputs=JSON.parse(row.inputs!) as Record<string,number>;
    const short=Object.entries(inputs).filter(([id,n])=>(bag[id]??0)<n).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} ${n-(bag[id]??0)}`).join('、');
    if(short){
      this.end(acct);
      return no(`背包里的材料变了，还差：${short}。这一锅作废，没有扣任何东西`,true,{kind:'cancel'});
    }
    for(const [item,count] of Object.entries(inputs))if(!this.game.take(acct,item,count))throw Error('Farm cooking ingredients changed');
    const flawless=row.mistakes===0,bonus=flawless&&this.bonusToday(acct,now)<RULES.bonusPerDay?1:0,count=recipe.count*row.batch+bonus;
    this.game.give(acct,recipe.output,count);
    this.db.prepare('insert into farm_cook_mastery(acct,recipe,rounds) values(?,?,1) on conflict(acct,recipe) do update set rounds=rounds+1').run(acct,recipe.id);
    if(bonus)this.db.prepare('insert into farm_cook_days(acct,day,bonus) values(?,?,1) on conflict(acct,day) do update set bonus=bonus+1').run(acct,day(now));
    this.end(acct);
    const rounds=this.rounds(acct,recipe.id),rank=farmCookRank(rounds),promoted=FARM_COOK_BATCHES.find(b=>b.rounds===rounds&&b.size>1);
    const grade=flawless?bonus?'评优，多出 1 份':`评优 · 今天的 ${RULES.bonusPerDay} 份加份已满`:`评良 · 失误 ${row.mistakes} 次`;
    const next=farmCookNextRank(rounds);
    return ok({kind:'done',item:recipe.output,count,bonus,grade:flawless?'优':'良',rank,text:`做好了${recipe.name}×${count}`,
      sub:promoted?`${grade} · 成为${rank}，可以一次做 ×${promoted.size}`:next?`${grade} · 再做 ${next.left} 轮成为${next.rank}`:grade});
  }

  private row(acct:number){return this.db.prepare('select * from farm_cook_sessions where acct=?').get(acct) as unknown as Row|undefined;}
  private stale(row:Row,now:number){return !row.inputs||now-row.touched_at>RULES.idleMs;}
  private end(acct:number){this.db.prepare('delete from farm_cook_sessions where acct=?').run(acct);}
  private view(row:Row):FarmCookView{
    return {id:row.id,recipe:row.recipe,batch:row.batch,attempt:row.attempt,step:row.step,stepAt:row.step_at,picked:JSON.parse(row.picked) as string[],mistakes:row.mistakes,...(row.inputs?{inputs:JSON.parse(row.inputs) as Record<string,number>}:{})};
  }
  private rounds(acct:number,recipe:string){return (this.db.prepare('select rounds from farm_cook_mastery where acct=? and recipe=?').get(acct,recipe) as {rounds:number}|undefined)?.rounds??0;}
  private mastery(acct:number){
    return Object.fromEntries((this.db.prepare('select recipe,rounds from farm_cook_mastery where acct=?').all(acct) as {recipe:string;rounds:number}[]).map(r=>[r.recipe,r.rounds]));
  }
  private bonusToday(acct:number,now:number){return (this.db.prepare('select bonus from farm_cook_days where acct=? and day=?').get(acct,day(now)) as {bonus:number}|undefined)?.bonus??0;}
  private bag(acct:number){return JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;}
  private transaction<T>(run:()=>T):T{
    this.db.exec('begin immediate');
    try{const result=run();this.db.exec('commit');return result;}
    catch(error){this.db.exec('rollback');throw error;}
  }
}
