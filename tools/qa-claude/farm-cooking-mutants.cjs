// Breaks one rule at a time and expects the checks to notice. Always restores the file, including on failure.
//   node tools/qa-claude/farm-cooking-mutants.cjs server [name filter]
//   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node tools/qa-claude/farm-cooking-mutants.cjs client [name filter]
const fs=require('fs'),{spawnSync}=require('child_process');
const cook='apps/server/src/farmCooking.ts',rules='packages/shared/src/farmCooking.ts',main='apps/server/src/main.ts';
const server=[
 ['take skipped',cook,"for(const [item,count] of Object.entries(plan.items))if(!this.game.take(acct,item,count))throw Error('Farm cooking ingredients changed');",""],
 ['failed take ignored',cook,"if(!this.game.take(acct,item,count))throw Error('Farm cooking ingredients changed');","this.game.take(acct,item,count);"],
 ['materials taken at begin',cook,"if(!farmInputPlan(bag,input))return no(`材料还差：${missing(bag,input)}`);","{const plan=farmInputPlan(bag,input);if(!plan)return no(`材料还差：${missing(bag,input)}`);for(const [item,count] of Object.entries(plan.items))this.game.take(acct,item,count);}"],
 ['begin skips the material check',cook,"if(!farmInputPlan(bag,input))return no(`材料还差：${missing(bag,input)}`);",""],
 ['settle skips the recheck',cook,"    if(!plan){\n      this.end(acct);","    if(false){\n      this.end(acct);"],
 ['batch ignored in input',cook,"const input=farmCookInput(recipe,row.batch),bag=this.bag(acct),plan=","const input=farmCookInput(recipe,1),bag=this.bag(acct),plan="],
 ['batch ignored in output',cook,"count=recipe.count*row.batch+bonus","count=recipe.count+bonus"],
 ['bonus uncapped',cook,"flawless&&this.bonusToday(acct,now)<RULES.bonusPerDay?1:0","flawless?1:0"],
 ['bonus despite mistakes',cook,"const flawless=row.mistakes===0","const flawless=true"],
 ['bonus day not recorded',cook,"if(bonus)this.db.prepare('insert into farm_cook_days","if(false)this.db.prepare('insert into farm_cook_days"],
 ['bonus day shared by accounts',cook,"select bonus from farm_cook_days where acct=? and day=?').get(acct,day(now))","select sum(bonus) bonus from farm_cook_days where day=?').get(day(now))"],
 ['mastery not recorded',cook,"this.db.prepare('insert into farm_cook_mastery(acct,recipe,rounds) values(?,?,1) on conflict(acct,recipe) do update set rounds=rounds+1').run(acct,recipe.id);",""],
 ['mastery read across accounts',cook,"select rounds from farm_cook_mastery where acct=? and recipe=?').get(acct,recipe)","select max(rounds) rounds from farm_cook_mastery where recipe=?').get(recipe)"],
 ['batch not gated',cook,"if(!farmCookBatches(rounds).includes(batch)){","if(![1,3,5].includes(batch)){"],
 ['pot kept after plating',cook,"    this.end(acct);\n    const rounds=this.rounds","    const rounds=this.rounds"],
 ['wrong order not counted',cook,"this.db.prepare('update farm_cook_sessions set mistakes=mistakes+1 where acct=?').run(acct);\n          return no(error.reason,true,{kind:'wrong',item});","return no(error.reason,true,{kind:'wrong',item});"],
 ['wrong order goes in',cook,"        if(error){\n","        if(error&&!error.mistake){\n"],
 ['heat miss ignored',cook,"if(miss)return this.restart(acct,recipe,farmCookMissText(method,miss),no);\n        this.db.prepare(\"update farm_cook_sessions set step='plate'","this.db.prepare(\"update farm_cook_sessions set step='plate'"],
 ['plate miss ignored',cook,"if(miss)return this.restart(acct,recipe,farmCookMissText(method,miss),no);\n        return this.settle(","return this.settle("],
 ['restart keeps the pot contents',cook,"picked='[]',mistakes=mistakes+1","mistakes=mistakes+1"],
 ['restart keeps the zone',cook,"set attempt=attempt+1,step=?","set step=?"],
 ['restart not a mistake',cook,",mistakes=mistakes+1 where acct=?\").run(farmCookSteps"," where acct=?\").run(farmCookSteps"],
 ['no lag window',cook,"Math.max(elapsed,server-RULES.lagMs)","elapsed"],
 ['no lag forgiveness',cook,"Math.max(elapsed,server-RULES.lagMs)","server"],
 ['future claim accepted',cook,"||elapsed>server+RULES.earlyMs)return",")return"],
 ['hold longer than the step accepted',cook,"||hold>now-row.step_at+RULES.earlyMs)return",")return"],
 ['no reach check',cook,"if(!farmCookNear(pos))return","if(false)return"],
 ['tools not required',cook,"if(!farm?.claimed)return no('先到实践园入口或种子铺领取农具');",""],
 ['busy ignored',cook,"if(busy)return no(busy);",""],
 ['session id not checked',cook,"if(row.id!==m.session)return no('这一锅已在另一个窗口重新开始');",""],
 ['stale pot continues',cook,"if(this.stale(row,now)){this.end(acct);","if(false){this.end(acct);"],
 ['stale pot shown',cook,"active:row&&!this.stale(row,now)?this.view(row):null","active:row?this.view(row):null"],
 ['step type not checked',cook,"if(row.step!==need)return no(","if(false)return no("],
 ['cancel any pot',cook,"if(!row||row.id!==m.session)return no('这一锅已经结束了');","if(!row)return no('这一锅已经结束了');"],
 ['cancel keeps the pot',cook,"      this.end(acct);\n      return ok({kind:'cancel'","      return ok({kind:'cancel'"],
 ['request id not recorded',cook,"if(result.changed)this.db.prepare('insert into farm_cook_requests","if(false)this.db.prepare('insert into farm_cook_requests"],
 ['no transaction',cook,"this.db.exec('begin immediate');\n    try{const result=run();this.db.exec('commit');return result;}\n    catch(error){this.db.exec('rollback');throw error;}","return run();"],
 ['order rule ignored',rules,"  if(!first)return null;\n","  return null;\n"],
 ['aromatics count as produce',rules,"AROMA.has(item)?1:","AROMA.has(item)?3:"],
 ['zone never moves',rules,"`${session}:${attempt}:${step}`","`${session}:${step}`"],
 ['needle runs one way',rules,"return u<=1?u:2-u;","return u%1;"],
 ['grace widened',rules,"grace:.03,","grace:.2,"],
 ['pot never burns',rules,"if(elapsed>farmCookHeatLimit(method))return 'burnt';",""],
 ['never spills',rules,"return fill>1?'spill':","return fill>9?'spill':"],
 ['short plate accepted',rules,"fill<zone.from-g?'short':","false?'short':"],
 ['special-wood dishes allowed',rules,"!FARM_SPECIAL_WOOD_COOKING.some(s=>s.id===r.id)&&",""],
 ['×3 after one round',rules,"{size:3,rounds:3,rank:'熟手'}","{size:3,rounds:1,rank:'熟手'}"],
 ['order step everywhere',rules,"return new Set(Object.keys(recipe.input).map(farmCookStage)).size>1?['order','heat','plate']:['heat','plate'];","return ['order','heat','plate'];"],
 // Wiring: only the socket check sees these.
 ['throttle removed',main,"if(now-(farmCookAt.get(p)??0)<100)return send(p,{t:'farmCook'","if(false)return send(p,{t:'farmCook'"],
 ['other windows not refreshed',main,"activityBusy(p,p.account.id));\r\n      if(result.changed)for(const q of players.values())if(q.account?.id===p.account.id)sendSelf(q);\r\n      return send(p,result.message);\r\n    }\r\n    case 'farmScarecrows'","activityBusy(p,p.account.id));\r\n      if(result.changed)sendSelf(p);\r\n      return send(p,result.message);\r\n    }\r\n    case 'farmScarecrows'"],
 ['guest not refused',main,"if(!p.account)return send(p,{t:'farmCook',rid:String(m.rid??''),accepted:false,reason:'登录账号后才能上灶'});","if(!p.account)return;"],
];
const client=[];
// An optional third argument runs just the mutants whose name contains it.
const kind=process.argv[2]==='client'?'client':'server',mutants=(kind==='client'?client:server).filter(([name])=>!process.argv[3]||name.includes(process.argv[3])),survived=[];
const tsx=['--import','tsx'];
/** A mutant that no longer parses proves nothing about the checks, so it is reported apart from the kills. */
const run=script=>{
  const r=spawnSync(process.execPath,[...tsx,script],{encoding:'utf8',timeout:240000}),text=`${r.stderr}\n${r.stdout}`;
  return /SyntaxError|Transform failed|Expected ".*" but found/.test(text)?'broken':r.status===0?'pass':'fail';
};
/** The database check first; the socket check only for what it lets through and for the wiring. */
const killedByServer=file=>{
  if(file!==main){const db=run('apps/server/scripts/check-farm-cooking.ts');if(db!=='pass')return db==='broken'?'BROKEN':'db';}
  const ws=run('apps/server/scripts/check-farm-cooking-ws.ts');return ws==='pass'?'':ws==='broken'?'BROKEN':'ws';
};
const served=async(file,text)=>{
  const url=`${process.env.BASE}/${file.replace('apps/client/','')}`,end=Date.now()+20000;
  while(Date.now()<end){const body=await fetch(url).then(r=>r.text()).catch(()=>'');if(!body.includes(text))return true;await new Promise(y=>setTimeout(y,400));}
  return false;
};
const killedByFlow=()=>{
  spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-cooking-fixture.ts'],{encoding:'utf8',timeout:60000,env:process.env});
  const run=spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-cooking-flow.mts','desktop'],{encoding:'utf8',timeout:300000,env:process.env});
  const why=/AssertionError[^\n]*|timed out[^\n]*|Timeout[^\n]*/.exec(`${run.stderr}\n${run.stdout}`)?.[0]??'';
  return{killed:run.status!==0,why:why.slice(0,110)};
};
(async()=>{
 // A check that already fails would count every mutant as killed.
 const unbroken=kind==='client'?!killedByFlow().killed:!killedByServer(cook);
 if(!unbroken){console.log('BASELINE FAILED: nothing below would mean anything');process.exit(2);}
 console.log('baseline passes');
 for(const [name,file,a,b] of mutants){
  const orig=fs.readFileSync(file,'utf8');
  if(orig.split(a).length!==2){console.log('BADMUTANT',name);survived.push(name);continue;}
  try{
   fs.writeFileSync(file,orig.replace(a,()=>b));
   if(kind==='client'){
    if(!await served(file,a.split('\n')[0].trim())){console.log('NOTSERVED',name);survived.push(name);continue;}
    const {killed,why}=killedByFlow();console.log(killed?'killed  ':'SURVIVED',name,why);if(!killed)survived.push(name);
   }else{const by=killedByServer(file);console.log(by==='BROKEN'?'BROKEN  ':by?`killed ${by}`:'SURVIVED',name);if(!by||by==='BROKEN')survived.push(name);}
  }finally{fs.writeFileSync(file,orig);}
 }
 console.log('survivors:',survived.length,JSON.stringify(survived));
 process.exit(survived.length?1:0);
})();
