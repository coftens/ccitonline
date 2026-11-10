// Breaks one rule at a time and expects the checks to notice. Always restores the file, including on failure.
//   node tools/qa-claude/campus-picnic-mutants.cjs rules [name filter]
//   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node tools/qa-claude/campus-picnic-mutants.cjs client [name filter]
const fs=require('fs'),{spawnSync}=require('child_process');
const rules='packages/shared/src/campusPicnic.ts',server='apps/server/src/campusPicnic.ts',main='apps/server/src/main.ts';
const ui='apps/client/src/ui/CampusPicnic.ts',layer='apps/client/src/world/CampusPicnicLayer.ts',scene='apps/client/src/WorldScene.ts';
// The optional fifth field: 'ws' when only the WebSocket check (a real server and real sockets) can see it.
const shared=[
 ['mat on a road',rules,"if(world.classAt(sx,sy)!==grass)return","if(false)return"],
 ['only the centre checked',rules,"for(const fx of [-1,0,1])for(const fy of [-1,0,1])out.push","for(const fx of [0])for(const fy of [0])out.push"],
 ['plantings ignored',rules,"for(const p of context.plants??[])if(near(p)","for(const p of [] as {t:string;x:number;y:number}[])if(near(p)"],
 ['benches ignored',rules,"for(const p of world.meta.props??[])if(near(p)){","for(const p of [] as typeof world.meta.props&{}[])if(near(p)){"],
 ['blocks a doorway',rules,"if(context.doors.some(d=>Math.hypot(d.x-x,d.y-y)<R.doorClear))","if(false)"],
 ['on a stall apron',rules,"if(FARM_SHARE_STATIONS.some(s=>Math.hypot(s.x-x,s.y-y)<R.stallClear))","if(false)"],
 ['mats stacked',rules,"if(context.mats.some(m=>Math.hypot(m.x-x,m.y-y)<R.spacing))","if(false)"],
 ['in the field',rules,"if(x>A.x-2&&x<A.x+A.cols*A.cell+2&&y>A.y-2&&y<A.y+A.rows*A.cell+2)return","if(false)return"],
 ['any crop in the vase',rules,"FLOWER_BASES.flatMap(id=>farmCropVariants(id))","['crop_cabbage',...FLOWER_BASES.flatMap(id=>farmCropVariants(id))]"],
 ['lay from afar',server,"if(Math.hypot(m.x-pos.x,m.y-pos.y)>RULES.reach)return reply(false,'站到要铺的草地旁边再铺');",""],
 ['two mats at once',server,"if(this.db.prepare(\"select 1 from campus_picnic_mats where owner=? and status='active'\").get(me))return reply(false,'你已经铺着一块野餐垫，先收起它');",""],
 ['mat not taken from the bag',server,"        this.take(me,RULES.mat,1);\n",""],
 ['spot not checked',server,"if(problem)return reply(false,problem);",""],
 ['take twice',server,"if(this.claimed(me,row))return reply(false,'你已经从这个篮子领过一份了');",""],
 ['relations basket open to all',server,"if(row.food_audience==='relations'&&!this.game.relKind(me,row.owner))",'if(false)'],
 ['owner takes own food',server,"if(mine)return reply(false,'这是你的野餐垫，可以收回剩下的食物');",""],
 ['portion not counted down',server,"set food_remaining=food_remaining-1 where id=?","set food_remaining=food_remaining where id=?"],
 ['others arrange the mat',server,"if(!mine)return reply(false,'只有主人能整理这块野餐垫');",""],
 ['food not escrowed',server,"          this.take(me,m.item,m.quantity);\n",""],
 ['vase over full',server,"if(list.length>=RULES.maxFlowers)","if(list.length>=99)"],
 ['flowers not returned on folding',server,"    for(const flower of flowerList(row))this.give(row.owner,flower,1);\n",""],
 ['mat not returned on folding',server,"    this.give(row.owner,RULES.mat,1);\n",""],
 ['never expires',server,"if(!this.db.prepare(\"select 1 from campus_picnic_mats where status='active' and expires_at<=? limit 1\").get(now))return none();","return none();"],
 ['replayed request applied twice',server,"if(this.db.prepare('select 1 from campus_picnic_requests where acct=? and rid=?').get(me,m.rid))return reply(true);",""],
 ['other lines see the mat',server,"where m.line=? and m.status='active'","where (m.line=? or 1) and m.status='active'"],
 ['take from afar',server,"if(Math.hypot(pos.x-row.x,pos.y-row.y)>RULES.reach)return reply(false,'走近野餐垫再操作');",""],
 ['no throttle',main,"if(now-(campusPicnicAt.get(p)??0)<200)","if(false)",'ws'],
];
// The optional fifth field names the flow that should catch it; desktop otherwise.
const client=[
 ['lay offered while walking',ui,"|| performance.now() - this.stillSince < STILL_MS) return null;",") return null;"],
 ['walking slowly counts as still',ui,"if (!this.restAt || Math.hypot(p.x - this.restAt.x, p.y - this.restAt.y) > .05) { this.stillSince = performance.now(); this.restAt = { ...p }; }","if (!this.restAt || Math.hypot(p.x - this.restAt.x, p.y - this.restAt.y) > .03) this.stillSince = performance.now(); this.restAt = { ...p };"],
 ['lay offered on any spot',ui,"return this.layProblem() ? null : { kind: 'lay' };","return { kind: 'lay' };"],
 ['plantings not passed',scene,"plants:()=>this.plants.all,","plants:()=>[],"],
 ['take offered for own mat',ui,"if (!near.mine && near.canTake) return { kind: 'take', id: near.id };","if (near.canTake || near.mine) return { kind: 'take', id: near.id };"],
 ['relations basket offered to strangers',ui,"if (!near.mine && near.canTake)","if (!near.mine && near.food)",'edges'],
 ['popover kept on another line',ui,[
   ["if (acct !== this.acct || line !== this.line) { this.close(); this.pending = null; }","if (acct !== this.acct) { this.close(); this.pending = null; }"],
   ["!this.popover.holds(acct, line) || !this.matId || !this.mat(this.matId)?.mine","!this.matId"],
   ["    if (this.root && (!this.matId || !this.mat(this.matId)?.mine)) this.close();\n",""],
   ["  private mat(id: string) { return this.mats().find(m => m.id === id) ?? null; }","  private mat(id: string) { return this.mats().find(m => m.id === id) ?? (this.current?.mine?.id === id ? this.current.mine : null); }"],
  ],null,'edges'],
 ['no sitting on mats',ui,"      if (on && this.seat(near)) return { kind: 'sit', id: near.id };\n",""],
 ['owner tap sits down',ui,"return this.use(t.kind === 'sit' && this.mat(id)?.mine ? { kind: 'own', id } : t);","return this.use(t);"],
 ['no word of the portion taken',ui,"      if (got && state.effect?.item) note(","      if (false && got && state.effect?.item) note("],
 ['one cloth for everyone','apps/client/src/art/campusPicnic.ts',"export const campusPicnicVariant = (owner: number) => ((owner % CAMPUS_PICNIC_MAT_VARIANTS) + CAMPUS_PICNIC_MAT_VARIANTS) % CAMPUS_PICNIC_MAT_VARIANTS;","export const campusPicnicVariant = (owner: number) => ((owner % CAMPUS_PICNIC_MAT_VARIANTS) + 1) % CAMPUS_PICNIC_MAT_VARIANTS;"],
 ['mat never drawn',layer,"s.mat.setPosition(x0, y0).setTint(this.tint).setVisible(true);","s.mat.setPosition(x0, y0).setTint(this.tint).setVisible(false);"],
 ['mat above the players',layer,"const GROUND = -409.5,","const GROUND = 99999,"],
 ['cloth appears at once',layer,"if (e.kind === 'lay') { this.laying.set(e.id, { at: now, side: sideOf(e, actor) }); return; }","if (e.kind === 'lay') return;"],
 ['basket fills before the food lands',layer,"      s.holdUntil = toMat ? last + FLIGHT_MS : start;\n",""],
 ['nothing held up',layer,"    if (e.kind === 'take' && actor) this.holdUp(e.item, actor, start + FLIGHT_MS);\n",""],
 ['count not shown',layer,"s.count.setVisible(laid && !!label)","s.count.setVisible(false)"],
 ['vase never shown',layer,"const flowers = s.shown.flowers, show = laid && flowers.length > 0,","const flowers = s.shown.flowers, show = false,"],
 ['night not tinted',layer,"s.mat.setPosition(x0, y0).setTint(this.tint)","s.mat.setPosition(x0, y0).setTint(0xffffff)",'edges'],
 ['picnic states ignored',scene,"              this.campusPicnicUI.receive(m);this.campusPicnicLayer.receive(m);\n",""],
 ['picnic never offered',scene,"const picnic=this.sharingPublic()&&!this.me.sitting&&!this.fishing?.active?this.campusPicnicUI.target():null;","const picnic=null as ReturnType<CampusPicnicUI['target']>;"],
 ['no bend over the mat',scene,"if(!this.me.sitting&&!this.riding){this.facing=DIRS[dir];this.picnicPose={tool,dir,at:now,x:this.pos.x,y:this.pos.y};}","if(!this.me.sitting&&!this.riding){this.facing=DIRS[dir];}"],
 ['onlookers never see the bend',scene,"if(!this.remotes.forestActs().some(p=>p.id===id))this.picnicRemotePoses.set(id,{tool,dir,at:now,x:at.x,y:at.y});",""],
 ['sitter stays on a folded mat',scene,"if(this.me.sitting&&this.seat){this.getUp();this.syncPlayer();}",""],
 ['title cut off on phones','apps/client/src/ui/CampusPicnic.css',"  .campus-picnic-popup .canteen-title { flex-wrap:wrap;row-gap:0; }\n","",'320'],
];
const kind=process.argv[2]==='client'?'client':'rules',mutants=(kind==='client'?client:shared).filter(([name])=>!process.argv[3]||name.includes(process.argv[3])),survived=[];
const tsx=['--import','tsx'];
/** A mutant that no longer parses proves nothing about the checks, so it is reported apart from the kills. */
const run=(script,args=[])=>{
  const r=spawnSync(process.execPath,[...tsx,script,...args],{encoding:'utf8',timeout:600000,env:process.env}),text=`${r.stderr}\n${r.stdout}`;
  return {state:/SyntaxError|Transform failed|Expected ".*" but found|ERROR: /.test(text)?'broken':r.status===0?'pass':'fail',why:(/AssertionError[^\n]*|timed out[^\n]*|Timeout[^\n]*/.exec(text)?.[0]??'').slice(0,110)};
};
const byRules=()=>run('apps/server/scripts/check-campus-picnic.ts');
const byWs=()=>run('apps/server/scripts/check-campus-picnic-ws.ts');
const byFlow=(mode='desktop')=>{run('tools/qa-claude/campus-picnic-fixture.ts');return run('tools/qa-claude/campus-picnic-flow.mts',[mode]);};
/** Vite reprints modules, so "served" means: the module Vite sends now differs from the one it sent before the change. */
const fetchModule=file=>fetch(`${process.env.BASE}/${file.replace('apps/client/','')}${file.endsWith('.css')?'?direct':''}`).then(r=>r.text()).catch(()=>'');
const served=async(file,before)=>{const end=Date.now()+20000;while(Date.now()<end){const body=await fetchModule(file);if(body&&body!==before)return true;await new Promise(y=>setTimeout(y,400));}return false;};
(async()=>{
 // A check that already fails would count every mutant as killed.
 const modes=kind==='client'?[...new Set(mutants.map(m=>m[4]??'desktop'))]:[];
 const baseline=kind==='client'?modes.map(m=>({m,...byFlow(m)})):[{m:'rules',...byRules()},{m:'ws',...byWs()}];
 const failed=baseline.filter(b=>b.state!=='pass');
 if(failed.length){console.log('BASELINE FAILED: nothing below would mean anything',JSON.stringify(failed));process.exit(2);}
 console.log('baseline passes',kind==='client'?modes.join(' '):'rules ws');
 for(const [name,file,a,b,mode] of mutants){
  const orig=fs.readFileSync(file,'utf8'),pairs=Array.isArray(a)?a:[[a,b]];
  if(pairs.some(([from])=>orig.split(from).length!==2)){console.log('BADMUTANT',name);survived.push(name);continue;}
  const before=kind==='client'||file===rules&&process.env.BASE?await fetchModule(file):'';
  try{
   fs.writeFileSync(file,pairs.reduce((text,[from,to])=>text.replace(from,()=>to),orig));
   let result;
   if(kind==='client'){
    if(!await served(file,before)){console.log('NOTSERVED',name);survived.push(name);continue;}
    result=byFlow(mode);
   }else{
    result=mode==='ws'?byWs():byRules();
    // What the in-process check lets through, the real server and sockets may still catch.
    if(result.state==='pass'&&mode!=='ws')result=byWs();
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
