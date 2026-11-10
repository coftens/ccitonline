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
const ui='apps/client/src/ui/FarmCooking.ts',layer='apps/client/src/world/FarmCookLayer.ts',scene='apps/client/src/WorldScene.ts',card='apps/client/src/ui/Farming.ts';
// The optional fifth field names the flow that should catch it; desktop otherwise.
const client=[
 ['no 上灶 on the card',card,"const stove=this.hooks.stove&&farmCookRecipe(id)?","const stove=false&&farmCookRecipe(id)?"],
 ['no walk to the bench',ui,"    this.hooks.walk(STATION.x, STATION.y);\n","\n"],
 ['opens mid-walk',ui,"else if (!this.hooks.walking()) { if (this.dist() <= REACH)","else if (this.dist() <= REACH) { if (true)"],
 ['closing keeps the pot',ui,"if (pot) this.hooks.send({ t: 'farmCook', rid: crypto.randomUUID(), op: 'cancel', session: pot.id });\n    this.mine = null;","this.mine = null;"],
 ['popover survives a step',ui,"if (!available || !this.popover.holds(acct, line)) { this.close(); return; }","if (!available) { this.close(); return; }"],
 ['heat sends no time',ui,"elapsed: Math.max(0, Math.round(this.serverNow - pot.stepAt))","elapsed: 0"],
 ['plate sends no hold',ui,"hold: Math.max(1, Math.round(performance.now() - hold.start))","hold: 1"],
 ['E does not toss',ui,"if (pot.step === 'heat') this.tapHeat(); else this.startHold(null);","if (pot.step === 'heat') {} else this.startHold(null);"],
 ['result view closes',ui,"this.result = { text: m.effect.text ?? '做好了', sub: m.effect.sub };\n      this.refresh(); return;","this.result = null;\n      this.close(); return;"],
 ['dismiss tap also walks',scene,"||this.farmOrderBoxUI.takeDismissTap()||this.farmCookUI.takeDismissTap())return;","||this.farmOrderBoxUI.takeDismissTap())return;"],
 ['no pot drawn',layer,"o.y).setVisible(true);","o.y).setVisible(false);"],
 ['nothing flies',layer,"this.toss(item, 1, { x: pos.x * S","this.toss(item, 0, { x: pos.x * S"],
 ['no character reaction',scene,"if(!['pick','heat','done'].includes(e.kind)||this.me.sitting||this.riding)return;","return;"],
 // Two guards stop a double tap (the request in flight, and the chip disabled while it is); either alone is enough, so both go.
 ['double tap not guarded',ui,["  private send(fields: { op: string; [key: string]: unknown }) {\n    if (this.busy) return;\n","button.disabled = done || this.busy;"],["  private send(fields: { op: string; [key: string]: unknown }) {\n","button.disabled = done;"],"edges"],
 ['another window ignored',ui,"if (this.mine && active?.id !== this.mine) {","if (this.mine && !active) {","edges"],
];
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
/** Vite reprints modules, so "served" means: the module Vite sends now differs from the one it sent before the change. */
const moduleUrl=file=>`${process.env.BASE}/${file.replace('apps/client/','')}`;
const fetchModule=file=>fetch(moduleUrl(file)).then(r=>r.text()).catch(()=>'');
const served=async(file,before)=>{
  const end=Date.now()+20000;
  while(Date.now()<end){const body=await fetchModule(file);if(body&&body!==before)return true;await new Promise(y=>setTimeout(y,400));}
  return false;
};
const killedByFlow=(mode='desktop')=>{
  spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-cooking-fixture.ts'],{encoding:'utf8',timeout:60000,env:process.env});
  const run=spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-cooking-flow.mts',mode],{encoding:'utf8',timeout:420000,env:process.env});
  const why=/AssertionError[^\n]*|timed out[^\n]*|Timeout[^\n]*/.exec(`${run.stderr}\n${run.stdout}`)?.[0]??'';
  return{killed:run.status!==0,why:why.slice(0,110)};
};
(async()=>{
 // A check that already fails would count every mutant as killed.
 const modes=kind==='client'?[...new Set(mutants.map(m=>m[4]??'desktop'))]:[];
 const unbroken=kind==='client'?modes.every(m=>!killedByFlow(m).killed):!killedByServer(cook);
 if(!unbroken){console.log('BASELINE FAILED: nothing below would mean anything');process.exit(2);}
 console.log('baseline passes',modes.join(' '));
 for(const [name,file,a,b,mode] of mutants){
  const orig=fs.readFileSync(file,'utf8'),from=[a].flat(),to=[b].flat();
  if(from.some(s=>orig.split(s).length!==2)){console.log('BADMUTANT',name);survived.push(name);continue;}
  const before=kind==='client'?await fetchModule(file):'';
  try{
   fs.writeFileSync(file,from.reduce((text,s,i)=>text.replace(s,()=>to[i]),orig));
   if(kind==='client'){
    if(!await served(file,before)){console.log('NOTSERVED',name);survived.push(name);continue;}
    const {killed,why}=killedByFlow(mode);console.log(killed?'killed  ':'SURVIVED',name,why);if(!killed)survived.push(name);
   }else{const by=killedByServer(file);console.log(by==='BROKEN'?'BROKEN  ':by?`killed ${by}`:'SURVIVED',name);if(!by||by==='BROKEN')survived.push(name);}
  }finally{
   fs.writeFileSync(file,orig);
   // The next mutant compares against the restored module, so wait until Vite serves it again.
   if(kind==='client'){const end=Date.now()+20000;while(Date.now()<end&&await fetchModule(file)!==before)await new Promise(y=>setTimeout(y,300));}
  }
 }
 console.log('survivors:',survived.length,JSON.stringify(survived));
 process.exit(survived.length?1:0);
})();
