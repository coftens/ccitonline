// Breaks one rule at a time and expects the checks to notice. Always restores the file, including on failure.
//   node tools/qa-claude/farm-order-box-mutants.cjs server
//   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node tools/qa-claude/farm-order-box-mutants.cjs client
const fs=require('fs'),{spawnSync}=require('child_process');
const box='apps/server/src/farmOrderBox.ts',farming='apps/server/src/farming.ts',rules='packages/shared/src/farmOrderBox.ts';
const ui='apps/client/src/ui/FarmOrderBox.ts',layer='apps/client/src/world/FarmOrderBoxLayer.ts',scene='apps/client/src/WorldScene.ts';
const server=[
 ['refund skips give',box,"for (const [item, count] of Object.entries(box)) this.game.give(acct, item, count);",""],
 ['refund leaves the box full',box,"this.clear(acct, id);\n    return box;","return box;"],
 ['store skips take',box,"if (!this.game.take(acct, item, count)) throw Error('Order box ingredients changed');",""],
 ['store ignores a failed take',box,"if (!this.game.take(acct, item, count)) throw Error('Order box ingredients changed');","this.game.take(acct, item, count);"],
 ['picks not validated',box,"if (picks !== undefined) { const problem = farmOrderPickProblem(bag, order.input, box, picks); if (problem) return { toast: problem }; }",""],
 ['empty deposit not refused',box,"if (!stored && !farmOrderBoxComplete(order.input, box)) return { toast: '背包里没有这张单要的食材，已存的还在箱里' };",""],
 ['partial deposit settles',box,"if (Object.keys(missing).length) return { changed: true, toast: `已存入 ${names(items)}，还差 ${names(missing)}` };",""],
 ['deposit ignores the day quota',box,"if (!this.game.claimDailyCompletion(acct, `farm:${order.id}`, order.title, now)) return { changed: stored,","if (false) return { changed: stored,"],
 ['deliver ignores the day quota',box,"if (!this.game.claimDailyCompletion(acct, `farm:${order.id}`, order.title, now)) return { toast: '今天3个","if (false) return { toast: '今天3个"],
 ['deliver ignores the box',box,"farmOrderMissing(order.input, this.contents(acct, order.id))","order.input"],
 ['settle leaves the box full',box,"this.clear(acct, order.id);\n    const personal","const personal"],
 ['quality bonus dropped',box,"total = order.coins + plan.qualityBonus + professionBonus","total = order.coins + professionBonus"],
 ['profession bonus dropped',box,"total = order.coins + plan.qualityBonus + professionBonus","total = order.coins + plan.qualityBonus"],
 ['reputation dropped',box,"this.game.addRep(acct, order.rep, 'quest', order.title); ",""],
 ['quest total dropped',box," this.game.recordQuestTotal(acct);",""],
 ['order never marked done',box,"this.db.prepare('update farm_orders set status=?,completed_at=? where acct=? and id=?').run('done', now, acct, order.id);",""],
 ['box read across accounts',box,"where acct=? and order_id=?').all(acct, id)","where order_id=?').all(id)"],
 ['box cleared across accounts',box,"delete from farm_order_boxes where acct=? and order_id=?').run(acct, id)","delete from farm_order_boxes where order_id=?').run(id)"],
 ['cancel keeps the store',farming,"const refunded=this.orderBox.refund(acct,m.id);","const refunded={};"],
 ['no reach check',farming,"if(owner!==null||(!this.game.at(pos,order.place)&&!atCounter))return","if(false)return"],
 ['withdraw needs no order',farming,"if(!row||row.status!=='active')return {toast:'这张采购单不在进行中'};","if(!row)return {toast:'这张采购单不在进行中'};"],
 ['plan overfills',rules,"const take = Math.min(need, Math.max(0, bag[id] ?? 0));","const take = Math.max(0, bag[id] ?? 0);"],
 ['pick overfill allowed',rules,"if ((left[base] ?? 0) < (count as number)) return '这种食材已经够了，多的留在背包';",""],
 ['pick above the bag allowed',rules,"if (Math.max(0, bag[id] ?? 0) < (count as number)) return '背包里没有这么多了';",""],
 ['pick accepts a foreign item',rules,"if (!base) return '这张采购单不需要这种物品';","if (!base) return null;"],
 ['pick accepts fractions',rules,"if (!Number.isSafeInteger(count) || (count as number) <= 0) return '存入的数量无效';",""],
];
const client=[
 ['double tap not guarded',ui,"    if (this.busy) return;\n    this.pendingUntil","    this.pendingUntil"],
 ['out of reach opens',ui,"return !!point && Math.hypot(point.x - pos.x, point.y - pos.y) < REACH;","return !!point;"],
 ['popover survives a step or a line switch',ui,"!this.popover.holds(this.hooks.self()?.acct ?? null, line) || ",""],
 ['popover survives its order',ui," || !this.here(place).length) { this.close(); return; }",") { this.close(); return; }"],
 ['dismiss tap also walks',scene,"if(this.canteenShiftUI.takeDismissTap()||this.farmOrderBoxUI.takeDismissTap())return;","if(this.canteenShiftUI.takeDismissTap())return;"],
 ['tag never shown',layer,"stall.tag.setVisible(on && !!stall.tag.text)","stall.tag.setVisible(false)"],
 ['pile never shown',layer,"stall.pile.setVisible(on && stall.pieces > 0);","stall.pile.setVisible(false);"],
 ['nothing flies',layer,"if (delta > 0) { stored += delta; this.toss(item, delta, this.hand(pos), this.basket(stall)); }","if (delta > 0) { stored += delta; }"],
 ['no character reaction',scene,"if(this.me.sitting||this.riding)return;\n    const dx=at.x-this.pos.x,dy=at.y-1.6-this.pos.y,a=ACTIONS.indexOf('wave');","return;\n    const dx=at.x-this.pos.x,dy=at.y-1.6-this.pos.y,a=ACTIONS.indexOf('wave');"],
];
// An optional third argument runs just the mutants whose name contains it.
const kind=process.argv[2]==='client'?'client':'server',mutants=(kind==='client'?client:server).filter(([name])=>!process.argv[3]||name.includes(process.argv[3])),survived=[];
const tsx=['--import','tsx'];
const killedByServer=()=>{
  const db=spawnSync(process.execPath,[...tsx,'apps/server/scripts/check-farm-order-box.ts'],{encoding:'utf8',timeout:120000});
  return db.status!==0;
};
const served=async(file,text)=>{
  const url=`${process.env.BASE}/${file.replace('apps/client/','')}`,end=Date.now()+20000;
  while(Date.now()<end){const body=await fetch(url).then(r=>r.text()).catch(()=>'');if(!body.includes(text))return true;await new Promise(y=>setTimeout(y,400));}
  return false;
};
const killedByFlow=()=>{
  const tags='desk phone390 phone320 poor night edge quota other pair pair390 pair320'.split(' ');
  spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-order-box-fixture.ts',...tags],{encoding:'utf8',timeout:60000,env:process.env});
  const run=spawnSync(process.execPath,[...tsx,'tools/qa-claude/farm-order-box-flow.mts','desktop'],{encoding:'utf8',timeout:240000,env:process.env});
  const why=/AssertionError[^\n]*|timed out[^\n]*|Timeout[^\n]*/.exec(`${run.stderr}\n${run.stdout}`)?.[0]??'';
  return{killed:run.status!==0,why:why.slice(0,110)};
};
(async()=>{
 // A check that already fails would count every mutant as killed.
 const unbroken=kind==='client'?!killedByFlow().killed:!killedByServer();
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
   }else{const killed=killedByServer();console.log(killed?'killed  ':'SURVIVED',name);if(!killed)survived.push(name);}
  }finally{fs.writeFileSync(file,orig);}
 }
 console.log('survivors:',survived.length,JSON.stringify(survived));
})();
