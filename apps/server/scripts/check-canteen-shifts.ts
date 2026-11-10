/** S02 canteen shifts: isolated SQLite fixtures and a controlled clock; no preview or player database access. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CANTEEN_SHIFT_RULES as RULES,CANTEEN_SHIFT_SITES,FARM_DAY_MS,FARM_EPOCH,Interiors,QUESTS_PER_DAY,canteenShiftTicket,canteenStation,farmInputPlan,floorRoute,jobPay,
  type CampusMeta,type CanteenDish,type CanteenShiftMsg,type CanteenShiftPlace,type CanteenSideId,type CanteenStationKind,type InteriorsData} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,day} from '../src/game';
import {Semester} from '../src/semester';
import {Farming} from '../src/farming';
import {CanteenShifts,type CanteenShiftPos} from '../src/canteenShifts';

const campus=join(dirname(fileURLToPath(import.meta.url)),'../../client/public/campus');
const meta=JSON.parse(readFileSync(join(campus,'campus.json'),'utf8')) as CampusMeta;
const interiors=new Interiors(JSON.parse(readFileSync(join(campus,'interiors.json'),'utf8')) as InteriorsData);
const dir=mkdtempSync(join(tmpdir(),'cziu-canteen-shifts-')),file=join(dir,'test.db');
let now=FARM_EPOCH+3*3_600_000,sequence=0;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos'));
let sem=new Semester(store.db,meta,interiors,game,()=>null,()=>now);
let shifts=new CanteenShifts(store.db,game,sem,()=>now);
new Farming(store.db,game,()=>now);

const cases:string[]=[];
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log(`PASS ${name}`);};
const account=()=>{const n=++sequence,r=store.register(`canteen_${n}`,randomUUID(),`出餐${n}`,'');if(typeof r==='string')throw Error(r);return r.account.id;};
const at=(kind:CanteenStationKind,index=0,place:CanteenShiftPlace='canteen1'):CanteenShiftPos=>{const s=canteenStation(place,kind,index);return{x:s.x,y:s.y,b:place,f:0};};
const send=(acct:number,fields:Record<string,unknown>,pos:CanteenShiftPos,rid=`cs_rid_${++sequence}`,busy:string|null=null)=>shifts.handle(acct,{t:'canteenShift',rid,...fields} as CanteenShiftMsg,pos,busy);
const wallet=(acct:number)=>{const r=store.db.prepare('select coins,bag,sem,rep,quest_total from accounts where id=?').get(acct) as {coins:number;bag:string;sem:string|null;rep:number;quest_total:number};return{coins:r.coins,bag:JSON.parse(r.bag) as Record<string,number>,sem:r.sem,rep:r.rep,questTotal:r.quest_total};};
const fill=(acct:number,dish:CanteenDish)=>{for(const[item,count]of Object.entries(dish.input))game.give(acct,item,count);};
const main=(acct:number)=>shifts.state(acct).dishes[0];
const accept=(acct:number,path:'own'|'backup',place:CanteenShiftPlace='canteen1')=>{const r=send(acct,{op:'accept',place,dish:'main',path},at('board',0,place));assert(r.message.accepted,r.message.reason);return shifts.state(acct).active!;};
const quests=(acct:number,count:number)=>{for(let i=0;i<count;i++)assert(game.claimDailyCompletion(acct,`fixture:${i}`,'测试委托',now));};
const open=(acct:number)=>{const r=send(acct,{op:'start'},at('bench'));assert(r.message.accepted,r.message.reason);};
const cut=(acct:number,place:CanteenShiftPlace='canteen1')=>{
  assert(send(acct,{op:'cut-begin'},at('bench',0,place)).message.accepted);now+=RULES.cutMs;
  const r=send(acct,{op:'cut-finish'},at('bench',0,place));assert(r.message.accepted,r.message.reason);
};
const wrongSide=(side:CanteenSideId):CanteenSideId=>side==='rice'?'bun':'rice';
/** Runs the remaining rounds without mistakes and returns the final reply. */
const work=(acct:number,place:CanteenShiftPlace='canteen1')=>{
  let last;
  for(;;){
    const s=shifts.state(acct).active;if(!s)return last!;
    cut(acct,place);
    const ticket=shifts.state(acct).active!.ticket!;
    assert(send(acct,{op:'plate',side:ticket.side},at('bench',0,place)).message.accepted);
    last=send(acct,{op:'serve'},at('window',ticket.window,place));assert(last.message.accepted,last.message.reason);
  }
};
const backupShift=(acct:number,place:CanteenShiftPlace='canteen1')=>{accept(acct,'backup',place);assert(send(acct,{op:'prep'},at('prep',0,place)).message.accepted);now+=RULES.unpackMs;assert(send(acct,{op:'start'},at('bench',0,place)).message.accepted);work(acct,place);};

try{
  check('every station stands on open floor, reaches its fixture and is reachable from every door',()=>{
    for(const place of Object.keys(CANTEEN_SHIFT_SITES) as CanteenShiftPlace[]){
      const building=interiors.get(place)!,fl=building.floor(0),site=CANTEEN_SHIFT_SITES[place];
      const stations=[site.board,site.prep,site.bench,...site.windows];
      assert.equal(new Set(stations.map(s=>`${s.x},${s.y}`)).size,stations.length,`${place} has distinct stations`);
      for(const station of stations){
        assert(!fl.circleBlocked(station.x,station.y,.3),`${place} stand point ${station.x},${station.y} is blocked`);
        assert(Math.hypot(station.x-station.ax,station.y-station.ay)<=RULES.reach,`${place} prop out of reach`);
        for(const door of building.plan.doors)assert(floorRoute(fl,{x:door.ix,y:door.iy},[station],.5),`${place} door ${door.ix},${door.iy} cannot reach ${station.x},${station.y}`);
      }
    }
  });
  check('own supply pays procurement once at start and wage once at the last window',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);const before=wallet(acct);
    accept(acct,'own');assert.deepEqual(wallet(acct).bag,before.bag,'accepting takes nothing');
    assert(send(acct,{op:'prep'},at('prep')).message.accepted);
    assert.equal(Object.keys(wallet(acct).bag).filter(k=>k in dish.input&&(wallet(acct).bag[k]??0)>0).length,0);
    assert.equal(game.dailyCompleted(acct,now),0,'reservation does not consume quota');
    const started=send(acct,{op:'start'},at('bench'));assert(started.message.accepted);
    assert.equal(started.message.effect?.coins,dish.coins);assert.equal(wallet(acct).coins,before.coins+dish.coins);
    assert.equal(wallet(acct).rep,before.rep+RULES.supplyRep);assert.equal(wallet(acct).questTotal,before.questTotal+1);assert.equal(game.dailyCompleted(acct,now),1);
    const final=work(acct);assert.equal(final.message.effect?.kind,'finish');
    assert.equal(wallet(acct).coins,before.coins+dish.coins+jobPay(RULES.fullScore).coins);
    assert.equal(jobPay(RULES.fullScore).coins,24,'a clean shift earns the old job maximum');
    const state=shifts.state(acct);assert.equal(state.active,null);assert.equal(state.doneToday,1);assert.equal(state.questsLeft,QUESTS_PER_DAY-1);
  });
  check('backup prep creates no procurement stock; finish pays wages and work supplies without using quest quota',()=>{
    const acct=account(),before=wallet(acct);accept(acct,'backup');
    assert(send(acct,{op:'prep'},at('prep')).message.accepted);
    assert.match(send(acct,{op:'start'},at('bench')).message.reason??'',/拆包/);
    now+=RULES.unpackMs-1;assert(!send(acct,{op:'start'},at('bench')).message.accepted);now+=1;
    assert.deepEqual(wallet(acct).bag,before.bag);
    assert(send(acct,{op:'start'},at('bench')).message.accepted);
    assert.equal(wallet(acct).coins,before.coins,'no procurement on the backup path');
    work(acct);
    const after=wallet(acct),supplies=JSON.parse(String(store.db.prepare('select items from campus_work_rewards where acct=?').get(acct)!.items));assert.equal(after.coins,before.coins+jobPay(RULES.fullScore).coins);assert.equal(after.rep,before.rep);assert.deepEqual(after.bag,{...before.bag,...supplies});assert.equal(after.questTotal,before.questTotal);assert.equal(game.dailyCompleted(acct,now),0);
  });
  check('refunds return the exact reserved items including star quality; quality bonus pays only on start',()=>{
    const acct=account(),dish=main(acct),[a,b]=Object.keys(dish.input);
    game.give(acct,`${a}_gold`,1);game.give(acct,a,dish.input[a]-1);game.give(acct,b,dish.input[b]);
    const bag=wallet(acct).bag,plan=farmInputPlan(bag,dish.input)!;assert(plan.qualityBonus>0);
    accept(acct,'own');assert(send(acct,{op:'prep'},at('prep')).message.accepted);
    assert.deepEqual(shifts.state(acct).active!.reserved,plan.items);assert.equal(wallet(acct).bag[`${a}_gold`]??0,0);
    const cancelled=send(acct,{op:'cancel'},{x:0,y:0,b:null,f:0});assert(cancelled.message.accepted);assert.equal(cancelled.message.effect?.kind,'refund');
    assert.deepEqual(wallet(acct).bag,bag);assert.equal(shifts.state(acct).active,null);assert.equal(game.dailyCompleted(acct,now),0);
    const coins=wallet(acct).coins;accept(acct,'own');assert(send(acct,{op:'prep'},at('prep')).message.accepted);
    const started=send(acct,{op:'start'},at('bench'));assert.equal(started.message.effect?.coins,dish.coins+plan.qualityBonus);assert.equal(wallet(acct).coins,coins+dish.coins+plan.qualityBonus);
  });
  check('changing dish or path at the board refunds and returns to open; a started shift refuses',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);const bag=wallet(acct).bag;
    accept(acct,'own');assert(send(acct,{op:'prep'},at('prep')).message.accepted);
    assert(!send(acct,{op:'path',dish:'main',path:'backup'},at('bench')).message.accepted,'must stand at the board');
    assert(send(acct,{op:'path',dish:'main',path:'backup'},at('board')).message.accepted);
    let s=shifts.state(acct).active!;assert.equal(s.phase,'open');assert.equal(s.path,'backup');assert.deepEqual(s.reserved,{});assert.deepEqual(wallet(acct).bag,bag);
    assert(send(acct,{op:'prep'},at('prep')).message.accepted);now+=RULES.unpackMs;
    const alt=shifts.state(acct).dishes[1];
    if(alt){assert(send(acct,{op:'path',dish:'alt',path:'own'},at('board')).message.accepted);s=shifts.state(acct).active!;assert.equal(s.dish.id,'alt');assert.equal(s.phase,'open');assert.equal(s.readyAt,0);}
    assert(send(acct,{op:'path',dish:'main',path:'backup'},at('board')).message.accepted);
    assert(send(acct,{op:'prep'},at('prep')).message.accepted);now+=RULES.unpackMs;open(acct);
    assert.match(send(acct,{op:'path',dish:'main',path:'own'},at('board')).message.reason??'',/已经开班/);
  });
  check('a full daily-commission quota refuses own supply before taking any material',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);const before=wallet(acct);quests(acct,QUESTS_PER_DAY);
    assert.equal(shifts.state(acct).questsLeft,0);
    const refused=send(acct,{op:'accept',place:'canteen1',dish:'main',path:'own'},at('board'));assert(!refused.message.accepted);assert.match(refused.message.reason??'',/已领完/);
    assert.equal(shifts.state(acct).active,null);assert.deepEqual(wallet(acct),before);
    accept(acct,'backup');assert(send(acct,{op:'prep'},at('prep')).message.accepted,'backup stays available');
  });
  check('quota used up after reserving refunds the items and leaves a recoverable open shift',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);const before=wallet(acct);
    accept(acct,'own');assert(send(acct,{op:'prep'},at('prep')).message.accepted);quests(acct,QUESTS_PER_DAY);
    const r=send(acct,{op:'start'},at('bench'));assert(!r.message.accepted);assert(r.changed);assert.match(r.message.reason??'',/材料已退回/);
    assert.deepEqual(wallet(acct),before);const s=shifts.state(acct).active!;assert.equal(s.phase,'open');assert.deepEqual(s.reserved,{});
    assert(!send(acct,{op:'prep'},at('prep')).message.accepted,'own preparation stays closed');
    assert(send(acct,{op:'path',dish:'main',path:'backup'},at('board')).message.accepted);
  });
  check('replaying one rid charges and pays once, including across a restart',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);
    assert(send(acct,{op:'accept',place:'canteen1',dish:'main',path:'own'},at('board'),'dup_accept').changed);
    assert.equal(send(acct,{op:'accept',place:'canteen1',dish:'main',path:'own'},at('board'),'dup_accept').message.duplicate,true);
    send(acct,{op:'prep'},at('prep'),'dup_prepare');const bag=wallet(acct).bag;
    assert.equal(send(acct,{op:'prep'},at('prep'),'dup_prepare').message.duplicate,true);assert.deepEqual(wallet(acct).bag,bag);
    send(acct,{op:'start'},at('bench'),'dup_start_');const paid=wallet(acct);
    store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));sem=new Semester(store.db,meta,interiors,game,()=>null,()=>now);shifts=new CanteenShifts(store.db,game,sem,()=>now);
    assert.equal(send(acct,{op:'start'},at('bench'),'dup_start_').message.duplicate,true);assert.deepEqual(wallet(acct),paid);
    assert.equal(shifts.state(acct).active?.phase,'working','an active shift survives the restart');
    assert(!send(acct,{op:'prep'},at('prep'),'short').message.accepted,'rids under 8 characters are refused');
  });
  check('cancelling after procurement keeps coins, returns nothing and pays no wage',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);accept(acct,'own');send(acct,{op:'prep'},at('prep'));open(acct);const paid=wallet(acct);
    const r=send(acct,{op:'cancel'},{x:0,y:0,b:null,f:0});assert(r.message.accepted);assert.match(r.message.effect?.sub??'',/材料不退/);
    assert.deepEqual(wallet(acct),paid);assert.equal(shifts.state(acct).doneToday,0,'an abandoned shift is not a completed one');
    assert.equal(game.dailyCompleted(acct,now),1,'procurement stays settled');
  });
  check('steps refuse out of order, too fast and out of reach while keeping progress',()=>{
    const acct=account();accept(acct,'backup');
    assert.match(send(acct,{op:'start'},at('bench')).message.reason??'',/备料台/);
    assert.match(send(acct,{op:'prep'},at('bench')).message.reason??'',/备料台/);
    assert(!send(acct,{op:'prep'},{...at('prep'),f:1}).message.accepted,'another floor is out of reach');
    assert(!send(acct,{op:'prep'},at('prep',0,'canteen2')).message.accepted,'another canteen is out of reach');
    assert(!send(acct,{op:'prep'},{...at('prep'),b:null}).message.accepted,'outdoors is out of reach');
    send(acct,{op:'prep'},at('prep'));now+=RULES.unpackMs;open(acct);
    assert.match(send(acct,{op:'serve'},at('window')).message.reason??'',/切配/);
    assert.match(send(acct,{op:'plate',side:'rice'},at('bench')).message.reason??'',/切配/);
    assert(!send(acct,{op:'cut-finish'},at('bench')).message.accepted,'no timer started');
    assert(send(acct,{op:'cut-begin'},at('bench')).message.accepted);assert.equal(shifts.state(acct).active!.cutting,true);
    now+=RULES.cutMs-RULES.cutToleranceMs-1;assert(!send(acct,{op:'cut-finish'},at('bench')).message.accepted,'too early');
    now+=1;assert.match(send(acct,{op:'cut-finish'},at('prep')).message.reason??'',/灶台/);
    const r=send(acct,{op:'cut-finish'},at('bench'));assert(r.message.accepted,r.message.reason);assert.equal(shifts.state(acct).active!.step,'plate');
    assert.match(send(acct,{op:'serve'},at('window')).message.reason??'',/主食/);
  });
  check('a wrong side or window costs score, repeats only that step and floors the wage',()=>{
    const acct=account();accept(acct,'backup');send(acct,{op:'prep'},at('prep'));now+=RULES.unpackMs;open(acct);cut(acct);
    const ticket=shifts.state(acct).active!.ticket!;
    const wrong=send(acct,{op:'plate',side:wrongSide(ticket.side)},at('bench'));assert(!wrong.message.accepted);assert(wrong.changed);assert.equal(wrong.message.effect?.kind,'wrong');
    assert.equal(shifts.state(acct).active!.mistakes,1);assert.equal(shifts.state(acct).active!.step,'plate');
    assert(send(acct,{op:'plate',side:ticket.side},at('bench')).message.accepted);
    const other=ticket.window===0?1:0,miss=send(acct,{op:'serve'},at('window',other));assert(!miss.message.accepted);assert.equal(shifts.state(acct).active!.mistakes,2);assert.equal(shifts.state(acct).active!.step,'serve');
    assert.match(send(acct,{op:'serve'},at('bench')).message.reason??'',/窗口/);
    const coins=wallet(acct).coins;store.db.prepare('update canteen_shifts set mistakes=99 where acct=?').run(acct);
    const s=shifts.state(acct).active!;assert(send(acct,{op:'serve'},at('window',s.ticket!.window)).message.accepted);work(acct);
    assert.equal(wallet(acct).coins,coins+jobPay(RULES.minScore).coins,'many mistakes still pay the floor');assert(jobPay(RULES.minScore).coins>0);
  });
  check('the ticket stays fixed for a round across a refresh',()=>{
    const acct=account();accept(acct,'backup');send(acct,{op:'prep'},at('prep'));now+=RULES.unpackMs;open(acct);
    const s=shifts.state(acct).active!;assert.deepEqual(s.ticket,canteenShiftTicket(s.id,1));assert.deepEqual(shifts.state(acct).active!.ticket,s.ticket);
  });
  check('a shift persists across days, counts on the finishing day and dishes hold within a day',()=>{
    const acct=account();assert.deepEqual(shifts.state(acct).dishes,main(acct)?shifts.state(acct).dishes:[]);
    const today=day(now),first=shifts.state(acct).dishes;now+=3600_000;assert.deepEqual(shifts.state(acct).dishes,first);
    accept(acct,'backup');send(acct,{op:'prep'},at('prep'));now+=FARM_DAY_MS;assert.notEqual(day(now),today);
    assert.equal(shifts.state(acct).active?.phase,'unpacking');open(acct);work(acct);
    assert.equal(shifts.state(acct).doneToday,1);
    assert.equal((store.db.prepare("select done_day d from canteen_shifts where acct=? and status='done'").get(acct) as {d:string}).d,day(now));
  });
  check('two shifts a day; the cap resets the next Beijing day and leaves the old job counter alone',()=>{
    const acct=account();backupShift(acct);backupShift(acct,'canteen2');const s=wallet(acct).sem;
    const refused=send(acct,{op:'accept',place:'canteen1',dish:'main',path:'backup'},at('board'));assert(!refused.message.accepted);assert.match(refused.message.reason??'',/已满/);
    assert(s,'the wage saved semester state');assert.equal(JSON.parse(s).today.jobs?.kitchen??0,0,'the old kitchen job cap is untouched');assert(Object.values(JSON.parse(s).xp as Record<string,number>).some(x=>x>0),'the wage raised the job stat');assert.equal(shifts.state(acct).doneToday,RULES.perDay);
    now+=FARM_DAY_MS;assert.equal(shifts.state(acct).doneToday,0);accept(acct,'backup');
  });
  check('only one active shift per account; accounts cannot touch each other',()=>{
    const a=account(),b=account();accept(a,'backup');
    assert.match(send(a,{op:'accept',place:'canteen2',dish:'main',path:'backup'},at('board',0,'canteen2')).message.reason??'',/进行/);
    assert.equal(shifts.state(b).active,null);assert(!send(b,{op:'prep'},at('prep')).message.accepted);assert(!send(b,{op:'cancel'},at('board')).message.accepted);
    assert.equal(shifts.state(a).active?.phase,'open');accept(b,'backup');assert.notEqual(shifts.state(a).active!.id,shifts.state(b).active!.id);
  });
  check('busy activities and bad input refuse with a reason; cancel still works while busy',()=>{
    const acct=account();
    assert.equal(send(acct,{op:'accept',place:'canteen1',dish:'main',path:'backup'},at('board'),undefined,'先从车上下来').message.reason,'先从车上下来');
    assert(!send(acct,{op:'accept',place:'library',dish:'main',path:'backup'},at('board')).message.accepted);
    assert(!send(acct,{op:'accept',place:'canteen1',dish:'gold',path:'backup'},at('board')).message.accepted);
    assert(!send(acct,{op:'accept',place:'canteen1',dish:'main',path:'gift'},at('board')).message.accepted);
    assert(!send(acct,{op:'accept',place:'canteen1',dish:'main',path:'backup'},at('prep')).message.accepted);
    assert.equal(shifts.state(acct).active,null);
    accept(acct,'backup');assert(send(acct,{op:'cancel'},at('board'),undefined,'先从车上下来').message.accepted);
  });
  check('a failure inside a transaction rolls back materials, quota and coins together',()=>{
    const acct=account(),dish=main(acct);fill(acct,dish);accept(acct,'own');send(acct,{op:'prep'},at('prep'));const before=wallet(acct);
    const addRep=game.addRep;game.addRep=(()=>{throw Error('injected')}) as typeof game.addRep;
    const log=console.error;console.error=()=>{};
    try{const r=send(acct,{op:'start'},at('bench'));assert(!r.message.accepted);assert(!r.changed);assert.match(r.message.reason??'',/没有变化/);}
    finally{game.addRep=addRep;console.error=log;}
    assert.deepEqual(wallet(acct),before);assert.equal(game.dailyCompleted(acct,now),0);assert.equal(shifts.state(acct).active?.phase,'prepped');
    assert(send(acct,{op:'start'},at('bench')).message.accepted,'the same shift can retry');
  });
  check('a missing item names the shortfall and takes nothing',()=>{
    const acct=account(),dish=main(acct),[a]=Object.keys(dish.input);
    game.give(acct,a,dish.input[a]-1);accept(acct,'own');const before=wallet(acct);
    assert.match(send(acct,{op:'prep'},at('prep')).message.reason??'',/还差/);assert.deepEqual(wallet(acct),before);
  });
  console.log(`${cases.length} canteen shift groups passed`);
}finally{
  store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-canteen-shifts-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
