const fs=require('fs'),{spawnSync}=require('child_process');
const f='apps/server/src/canteenShifts.ts',orig=fs.readFileSync(f,'utf8');
const mutants=[
 ['refund skips give',"for(const [item,count] of Object.entries(reserved))this.game.give(acct,item,count);",""],
 ['cancel refunds after settlement',"const refunded=row.settled?{}:this.refund(acct,row);","this.db.prepare('update canteen_shifts set settled=0 where id=?').run(row.id);const refunded=this.refund(acct,{...row,settled:0});"],
 ['no rid dedupe',"if(this.db.prepare('select 1 from canteen_shift_requests where acct=? and rid=?').get(acct,rid))return {message:{t:'canteenShift',rid,accepted:true,duplicate:true},changed:false};",""],
 ['quota not rechecked at prep',"if(!this.questsLeft(acct,now))return no(this.quotaFull());\n        const bag=","const bag="],
 ['start ignores failed claim',"if(!this.game.claimDailyCompletion(acct,`canteen:${row.id}`,row.title,now)){","if(false){"],
 ['cut timer skipped',"if(!row.cut_at||now-row.cut_at<RULES.cutMs-RULES.cutToleranceMs)return no('还没切好，再切一会儿');",""],
 ['wrong side accepted',"if(m.side!==ticket.side){","if(false){"],
 ['wrong window accepted',"if(at!==ticket.window){","if(false){"],
 ['daily cap off',"if(this.doneToday(acct,now)>=RULES.perDay)","if(false)"],
 ['floor ignored',"return pos.b===place&&pos.f===0&&","return pos.b===place&&"],
 ['building ignored',"return pos.b===place&&pos.f===0&&","return pos.f===0&&"],
 ['no reach check',"Math.hypot(pos.x-station.x,pos.y-station.y)<=RULES.reach","true"],
 ['wage paid on every serve',"if(row.round<RULES.rounds){","this.sem.settleWork(acct,'kitchen',1);if(row.round<RULES.rounds){"],
 ['rollback removed',"catch(error){this.db.exec('rollback');throw error;}","catch(error){this.db.exec('commit');throw error;}"],
 ['unpack timer off',"if(row.phase==='unpacking'&&now<row.ready_at)return no(`还在拆包核对，还要 ${Math.ceil((row.ready_at-now)/1000)} 秒`);",""],
 ['procurement counted for backup',"if(row.path==='own'){\n          if(!this.game.claim","if(true){\n          if(!this.game.claim"],
 ['quality bonus dropped',"row.supply_coins+row.quality_bonus+","row.supply_coins+"],
 ['busy ignored',"if(busy)return no(busy);",""],
];
let survived=[];
try{
 for(const [name,a,b] of mutants){
  if(orig.split(a).length!==2){console.log('BADMUTANT',name);survived.push(name);continue;}
  fs.writeFileSync(f,orig.replace(a,()=>b));
  const r=spawnSync(process.execPath,['--import','tsx','apps/server/scripts/check-canteen-shifts.ts'],{encoding:'utf8',timeout:90000});
  const killed=r.status!==0;
  console.log(killed?'killed  ':'SURVIVED',name);
  if(!killed)survived.push(name);
 }
}finally{fs.writeFileSync(f,orig);}
console.log('survivors:',survived.length,JSON.stringify(survived));
