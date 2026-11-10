// Breaks one rule at a time and expects the checks to notice. Always restores the file, including on failure.
//   node tools/qa-claude/farm-cart-mutants.cjs rules [name filter]
//   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node tools/qa-claude/farm-cart-mutants.cjs client [name filter]
const fs=require('fs'),{spawnSync}=require('child_process');
const rules='packages/shared/src/farmCart.ts',ui='apps/client/src/ui/FarmCart.ts',layer='apps/client/src/world/FarmCartLayer.ts',scene='apps/client/src/WorldScene.ts';
const shared=[
 ['side cells ahead and behind',rules,"[[c-dy,r+dx],[c+dy,r-dx]]","[[c+dx,r+dy],[c-dx,r-dy]]"],
 ['one side only',rules,"[[c-dy,r+dx],[c+dy,r-dx]]","[[c-dy,r+dx]]"],
 ['scythe crops picked',rules,"crop.harvestMethod!=='scythe'&&",""],
 ['unripe picked',rules,"&&farmStage(plot,now)===4",""],
 ['withered picked',rules,"return !!crop&&crop.harvestMethod!=='scythe'&&farmStage(plot,now)===4;","return !!crop&&crop.harvestMethod!=='scythe'&&(farmStage(plot,now)===4||farmStage(plot,now)===5);"],
 ['cart over the head',rules,"ahead:[1,1.3,1.3,2]","ahead:[1,1.3,1.3,1.2]"],
 ['faster than the cooldown',rules,"gapMs:320","gapMs:200"],
 ['asks beyond the tool reach',rules,"sendReach:3.6","sendReach:6"],
 ['unlock one late',rules,"harvests>=FARM_CART_RULES.unlockHarvests","harvests>FARM_CART_RULES.unlockHarvests"],
 ['baskets uncapped',rules,"Math.min(FARM_CART_RULES.baskets,","Math.min(99,"],
 ['unloads anywhere',rules,"<=FARM_CART_RULES.unloadReach;","<=FARM_CART_RULES.unloadReach*20;"],
];
// The optional fifth field names the flow that should catch it; desktop otherwise.
const client=[
 ['no pacing',ui,"if (!this.queue.length || at - this.lastSent < RULES.gapMs) return;","if (!this.queue.length) return;"],
 ['asked cells not remembered',ui,"this.asked.set(`${c},${r}`, at); this.lastSent = at;","this.lastSent = at;"],
 ['heading stuck',ui,"    if (this.moving) {\n      const ax","    if (false) {\n      const ax"],
 ['never unloads',ui,"if (farmCartAtHome(at.x, at.y)) {","if (false) {"],
 ['baskets not counted',ui,"for (const d of drops) { this.items += d.count; this.crop = d.item; }","for (const d of drops) { this.crop = d.item; }"],
 ['locked cart pushable',ui,"return this.unlocked ? 'push' : 'locked';","return 'push';"],
 ['not reset on leaving',ui,"    if (owner !== this.owner) {\n","    if (false) {\n"],
 ['cart never drawn',layer,"this.cart.setPosition(x, y - bob).setDepth(y + .5).setVisible(true);","this.cart.setPosition(x, y - bob).setDepth(y + .5).setVisible(false);"],
 ['no unload show',layer,"const baskets = Math.max(1, farmCartBaskets(items));","const baskets = 0;"],
 ['farm states not observed',scene,"    this.farmCartUI.observe(message);\n",""],
 ['cart not offered',scene,"const cart=this.farmCartUI.target();if(cart)return {k:'farm-cart',kind:cart};",""],
 ['far cells still sent',ui,"return Math.hypot(m.x - p.x, m.y - p.y) <= RULES.sendReach && farmCartPickable","return farmCartPickable","edges"],
 ['keeps pushing offline',ui,"if (!this.here || this.hooks.mounted() || !this.hooks.online()) {","if (!this.here || this.hooks.mounted()) {","edges"],
 ['picked cell never asked again',ui,"for (const [c, r] of mine) this.asked.delete(`${c},${r}`);","for (const [c, r] of mine) this.asked.set(`${c},${r}`, Infinity);","edges"],
];
const kind=process.argv[2]==='client'?'client':'rules',mutants=(kind==='client'?client:shared).filter(([name])=>!process.argv[3]||name.includes(process.argv[3])),survived=[];
const tsx=['--import','tsx'];
/** A mutant that no longer parses proves nothing about the checks, so it is reported apart from the kills. */
const run=(script,args=[])=>{
  const r=spawnSync(process.execPath,[...tsx,script,...args],{encoding:'utf8',timeout:420000,env:process.env}),text=`${r.stderr}\n${r.stdout}`;
  return {state:/SyntaxError|Transform failed|Expected ".*" but found/.test(text)?'broken':r.status===0?'pass':'fail',why:(/AssertionError[^\n]*|timed out[^\n]*|Timeout[^\n]*/.exec(text)?.[0]??'').slice(0,110)};
};
const byRules=()=>run('apps/server/scripts/check-farm-cart.ts');
const byFlow=(mode='desktop')=>{run('tools/qa-claude/farm-cart-fixture.ts');return run('tools/qa-claude/farm-cart-flow.mts',[mode]);};
/** Vite reprints modules, so "served" means: the module Vite sends now differs from the one it sent before the change. */
const fetchModule=file=>fetch(`${process.env.BASE}/${file.replace('apps/client/','')}`).then(r=>r.text()).catch(()=>'');
const served=async(file,before)=>{const end=Date.now()+20000;while(Date.now()<end){const body=await fetchModule(file);if(body&&body!==before)return true;await new Promise(y=>setTimeout(y,400));}return false;};
(async()=>{
 // A check that already fails would count every mutant as killed.
 const modes=kind==='client'?[...new Set(mutants.map(m=>m[4]??'desktop'))]:[];
 const baseline=kind==='client'?modes.map(m=>({m,...byFlow(m)})):[{m:'rules',...byRules()}];
 const failed=baseline.filter(b=>b.state!=='pass');
 if(failed.length){console.log('BASELINE FAILED: nothing below would mean anything',JSON.stringify(failed));process.exit(2);}
 console.log('baseline passes',modes.join(' '));
 for(const [name,file,a,b,mode] of mutants){
  const orig=fs.readFileSync(file,'utf8');
  if(orig.split(a).length!==2){console.log('BADMUTANT',name);survived.push(name);continue;}
  const before=kind==='client'||file===rules?await fetchModule(file):'';
  try{
   fs.writeFileSync(file,orig.replace(a,()=>b));
   let result;
   if(kind==='client'){
    if(!await served(file,before)){console.log('NOTSERVED',name);survived.push(name);continue;}
    result=byFlow(mode);
   }else{
    result=byRules();
    // What the rules check lets through, the desktop flow may still catch through the client that uses the rule.
    if(result.state==='pass'&&process.env.BASE){await served(file,before);result=byFlow();}
   }
   const label=result.state==='broken'?'BROKEN  ':result.state==='fail'?'killed  ':'SURVIVED';
   console.log(label,name,result.why);if(result.state!=='fail')survived.push(name);
  }finally{
   fs.writeFileSync(file,orig);
   if(before){const end=Date.now()+20000;while(Date.now()<end&&await fetchModule(file)!==before)await new Promise(y=>setTimeout(y,300));}
  }
 }
 console.log('survivors:',survived.length,JSON.stringify(survived));
 process.exit(survived.length?1:0);
})();
