/** Deterministic giant crop formation and metal scythes on a controlled, disposable farm. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,FARM_EPOCH,FARM_DAY_MS,FARM_XP_LEVELS,FARM_CROPS,FARM_RECIPES,FARM_CROP_BY_ID,FARM_GREENHOUSE_B,FARM_GIANT_RULES,FARM_SCYTHE_UPGRADES,farmScytheFootprint,farmGiantCells,farmGiantCenter,farmCellCenter,farmScytheCanHarvest,type CampusMeta,type FarmMsg,type FarmGiantKind,type FarmStack} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {FarmingMill} from '../src/farmingMill';
import {FarmingStats} from '../src/farmingStats';
import {giantFormationRoll,type GiantRow} from '../src/farmingGiants';
import {farmPlotHarvestPlan} from '../src/farmingHarvest';
import type {PlotRow} from '../src/farmingSimulation';
const dir=mkdtempSync(join(tmpdir(),'cziu-giant-scythe-')),file=join(dir,'test.db'),out=resolve('output/farming-giant-scythe-20261107'),meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let now=FARM_EPOCH+3600000,store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),farm=new Farming(store.db,game,()=>now),seq=0;
const cases:string[]=[],gate:Pos={...FARM_AREA.gate,b:null},req=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:`giant_${++seq}`,...fields} as FarmMsg);
const account=(day=0)=>{now=FARM_EPOCH+day*FARM_DAY_MS+3600000;const n=++seq,r=store.register(`giant_${n}`,randomUUID(),`巨型${n}`,'');if(typeof r==='string')throw Error(r);assert(farm.handle(r.account.id,req('claim'),gate,null).changed);store.db.prepare('delete from farm_debris where owner=?').run(r.account.id);store.db.prepare('delete from farm_plots where owner=?').run(r.account.id);return r.account.id;};
const row=(a:number,c:number,r:number)=>store.db.prepare('select * from farm_plots where owner=? and c=? and r=?').get(a,c,r) as unknown as PlotRow;
const giants=(a:number)=>store.db.prepare('select * from farm_giants where owner=? order by r,c').all(a) as unknown as GiantRow[];
const bag=(a:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as {bag:string}).bag) as Record<string,number>;
const xp=(a:number)=>({...store.db.prepare('select xp,harvests from farm_accounts where acct=?').get(a) as {xp:number;harvests:number}});
const sum=(a:number,base:string)=>Object.entries(bag(a)).reduce((n,[id,count])=>n+(id===base||id.startsWith(base+'_')?count:0),0);
const at=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:c>=97?FARM_GREENHOUSE_B:null});
const near=(g:{c:number;r:number}):Pos=>{const p=farmGiantCenter(g);return {x:p.x,y:p.y+3.6,b:null};};
const makePlot=(a:number,c:number,r:number,kind='pumpkin',fertilizer:string|null=null)=>{const def=FARM_CROP_BY_ID[kind];store.db.prepare(`insert or replace into farm_plots(owner,c,r,crop,cycle,planted_at,watered_at,ready_at,growth_ms,growth_target_ms,growth_at,moist_until,fertilizer,fertilized) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(a,c,r,kind,randomUUID(),now-180*60000,now-180*60000,now-1,def.minutes*60000,def.minutes*60000,now,now+2*FARM_DAY_MS,fertilizer,Number(!!fertilizer));};
const forceCandidate=(a:number,kind:FarmGiantKind,day:number,c=20,r=20,success=true)=>{for(const[x,y]of farmGiantCells({c,r}))makePlot(a,x,y,kind,'quality');
 const rows=farmGiantCells({c,r}).map(([x,y])=>row(a,x,y));for(let n=0;n<100000;n++){for(const p of rows)p.cycle=`giant-cycle-${n}-${p.c}-${p.r}`;if((giantFormationRoll(a,day,kind,c,r,rows)<FARM_GIANT_RULES.chance)===success){for(const p of rows)store.db.prepare('update farm_plots set cycle=? where owner=? and c=? and r=?').run(p.cycle,a,p.c,p.r);return rows;}}throw Error('No deterministic candidate found');};
const tick=(a:number,day:number)=>{const t=FARM_EPOCH+day*FARM_DAY_MS;store.db.prepare('update farm_accounts set last_simulated_at=?,giant_checked_day=? where acct=?').run(t-1000,day-1,a);now=t;farm.advance(a,now,true);};
const create=(kind:FarmGiantKind='pumpkin',day=15)=>{const a=account(day-1),rows=forceCandidate(a,kind,day);tick(a,day);assert.equal(giants(a).length,1);return {a,g:giants(a)[0],rows};};
const hit=(a:number,g:GiantRow,delta=620)=>{now+=delta;return farm.handle(a,req('giant-hit',{id:g.id}),near(g),a);};
const check=(name:string,run:()=>void)=>{run();cases.push(name);console.log('PASS',name);};
const quiet=<T>(run:()=>T)=>{const old=console.warn;console.warn=()=>{};try{return run();}finally{console.warn=old;}};
try{
 check('the current crop catalogue retains giant source definitions and both giant-capable additions keep their actual processing recipes',()=>{
  assert.equal(new Set(FARM_CROPS.map(c=>c.id)).size,FARM_CROPS.length);assert.deepEqual(FARM_RECIPES.find(r=>r.id==='cauliflower_salad')?.input,{crop_cauliflower:2});assert.deepEqual(FARM_RECIPES.find(r=>r.id==='melon_bowl')?.input,{crop_melon:2});for(const id of ['cauliflower','melon']){const d=FARM_CROP_BY_ID[id];assert.equal(d.minutes,180);assert.equal(d.yield,5);assert.equal(d.price,4);assert.equal(d.xp,18);}assert.equal(FARM_CROP_BY_ID.cauliflower.produceType,'vegetable');assert.equal(FARM_CROP_BY_ID.melon.produceType,'fruit');assert.equal(FARM_SCYTHE_UPGRADES[0].level,5);
 });
 check('each supported field crop forms exactly one giant at its eligible day with nine plants replaced but soil preserved',()=>{
  for(const[kind,day]of [['cauliflower',1],['melon',8],['pumpkin',15]] as const){const{a,g}=create(kind,day);assert.equal(g.kind,kind);assert.equal(g.hits,0);assert.equal(farm.view(a,a).giants!.length,1);assert.equal(farm.view(a,a,'field').plots.filter(p=>p.crop).length,0);for(const[c,r]of farmGiantCells(g)){assert.equal(row(a,c,r).crop,null);assert.equal(row(a,c,r).fertilizer,'quality');assert(row(a,c,r).moist_until>now);}assert.deepEqual(xp(a),{xp:0,harvests:0});}
 });
 check('all nine plants must be same healthy mature wet single-harvest field crops',()=>{
  for(const fault of ['missing','other','withered','dry','unripe','tutorial']){const a=account(14);forceCandidate(a,'pumpkin',15);if(fault==='missing')store.db.prepare('delete from farm_plots where owner=? and c=22 and r=22').run(a);else{const update={other:"crop='corn'",withered:'withered_at=1',dry:'moist_until=0',unripe:'growth_ms=0,ready_at=0,growth_at=9999999999999',tutorial:'tutorial=1'}[fault]!;store.db.exec(`update farm_plots set ${update} where owner=${a} and c=22 and r=22`);}tick(a,15);assert.equal(giants(a).length,0,fault);}
 });
 check('unsupported regrowing crops and greenhouse ground plots never enter formation',()=>{
  const a=account(14);for(const[c,r]of farmGiantCells({c:20,r:20}))makePlot(a,c,r,'corn');for(const[c,r]of farmGiantCells({c:102,r:2}))makePlot(a,c,r,'pumpkin');store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);tick(a,15);assert.equal(giants(a).length,0);
 });
 check('day hashes are stable and failed daily chances cannot be rerolled by state or a new crop cycle that day',()=>{
  const a=account(14),rows=forceCandidate(a,'pumpkin',15,20,20,false),roll=giantFormationRoll(a,15,'pumpkin',20,20,rows);assert(roll>=.01);assert.equal(roll,giantFormationRoll(a,15,'pumpkin',20,20,rows));tick(a,15);assert.equal(giants(a).length,0);forceCandidate(a,'pumpkin',15);for(let i=0;i<3;i++)farm.view(a,a);assert.equal(giants(a).length,0);
 });
 check('same-time live occupant coverage blocks passive formation without clearing the original nine crops',()=>{
  const a=account(14);forceCandidate(a,'pumpkin',15);farm.occupantsFor=owner=>owner===a?[farmCellCenter(21,21)]:[];tick(a,15);assert.equal(giants(a).length,0);assert.equal(farm.view(a,a).plots.filter(p=>p.crop==='pumpkin').length,9);farm.occupantsFor=()=>[];farm.view(a,a);assert.equal(giants(a).length,0);
 });
 check('formation cannot seal a previously reachable entrance route for an online visitor',()=>{
  const a=account(14),c=50,r=30;forceCandidate(a,'pumpkin',15,c,r);for(let x=0;x<94;x++)if(x<c||x>c+2)makePlot(a,x,r+1,'greenbean');farm.occupantsFor=owner=>owner===a?[farmCellCenter(51,25)]:[];tick(a,15);assert.equal(giants(a).length,0);farm.occupantsFor=()=>[];
 });
 check('overlapping eligible candidates never share any claimed cell',()=>{
  const a=account(14);forceCandidate(a,'pumpkin',15,20,20);for(let r=20;r<=22;r++)makePlot(a,23,r);tick(a,15);const gs=giants(a);assert.equal(gs.length,1);const cells=store.db.prepare('select c,r from farm_giant_cells where owner=?').all(a);assert.equal(cells.length,9);assert.equal(new Set(cells.map(p=>JSON.stringify(p))).size,9);
 });
 check('a final-season morning forms before normal withering and the resulting giant survives future seasons',()=>{
  const{a,g}=create('pumpkin',21);assert.equal(g.kind,'pumpkin');now+=100*FARM_DAY_MS;farm.advance(a,now,true);assert.equal(giants(a)[0].id,g.id);assert.equal(giants(a)[0].base_loot,g.base_loot);assert(farm.blocker(a).circleBlocked(farmGiantCenter(g).x,farmGiantCenter(g).y,.3));
 });
 check('quality and remaining yields freeze as nine consecutive normal harvests without recovering already stolen or eaten units',()=>{
  const a=account(14);store.db.prepare('update farm_accounts set xp=? where acct=?').run(90,a);forceCandidate(a,'pumpkin',15);store.db.prepare('update farm_plots set stolen=1 where owner=? and c=20 and r=20').run(a);store.db.prepare('update farm_plots set bird_loss=1 where owner=? and c=21 and r=20').run(a);let simulatedXp=90;const expected:Record<string,number>={};for(const[c,r]of farmGiantCells({c:20,r:20})){const p=farmPlotHarvestPlan(row(a,c,r),simulatedXp);simulatedXp+=p.xp;for(const d of p.drops)expected[d.item]=(expected[d.item]??0)+d.count;}
  tick(a,15);const g=giants(a)[0],base=JSON.parse(g.base_loot) as FarmStack[],bonus=JSON.parse(g.bonus_loot) as FarmStack[];assert.deepEqual(Object.fromEntries(base.map(s=>[s.item,s.count])),expected);assert.equal(base.reduce((n,s)=>n+s.count,0),43);assert.equal(bonus[0].item,'crop_pumpkin');assert(bonus[0].count>=9&&bonus[0].count<=18);assert.deepEqual(xp(a),{xp:90,harvests:0});
 });
 check('three axe hits respect a persistent 620ms interval and award exact loot XP and nine harvests only once',()=>{
  const{a,g}=create(),before=bag(a);const one=hit(a,g);assert(one.changed);assert.equal(one.effect!.giant!.hits,1);assert.deepEqual(bag(a),before);assert(!hit(a,g,100).changed);const two=hit(a,g);assert.equal(two.effect!.giant!.hits,2);assert.deepEqual(xp(a),{xp:0,harvests:0});const m=req('giant-hit',{id:g.id});now+=620;const three=farm.handle(a,m,near(g),a);assert(three.changed);assert(three.effect!.giant!.broken);assert.equal(sum(a,'crop_pumpkin'),JSON.parse(g.base_loot).reduce((n:number,s:FarmStack)=>n+s.count,0)+JSON.parse(g.bonus_loot)[0].count);assert.deepEqual(xp(a),{xp:162,harvests:9});assert.equal(giants(a).length,0);assert(!farm.handle(a,m,near(g),a).changed);assert(!hit(a,g).changed);
 });
 check('visitors remote positions and greenhouse context cannot damage a giant or see its private yield estimate',()=>{
  const{a,g}=create(),b=account(14);game.relate(a,b,'friend');const before=giants(a)[0];assert(!farm.handle(b,req('giant-hit',{id:g.id}),near(g),a).changed);assert(!farm.handle(a,req('giant-hit',{id:g.id}),gate,a).changed);store.db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);assert(!farm.handle(a,req('giant-hit',{id:g.id}),{...near(g),b:FARM_GREENHOUSE_B},a,'greenhouse').changed);assert.deepEqual(giants(a)[0],before);assert.equal(farm.view(b,a).giants![0].yieldCount,undefined);assert(farm.view(a,a).giants![0].yieldCount!>=54);
 });
 check('giants block all nine planting fertilizer pickup and placed-object slots without consuming supplies',()=>{
  const{a,g}=create();for(const id of ['farm_garden_pot','farm_chest','farm_sprinkler','farm_tea_sapling','seed_cabbage','farm_fertilizer'])game.give(a,id,5);const before=bag(a),p=near(g),c=g.c+1,r=g.r+2;
  for(const[op,fields]of [['pot-place',{c,r}],['tea-plant',{c,r}],['facility-place',{kind:'chest',c,r}],['device-place',{kind:'sprinkler',c,r}],['fertilize',{c,r,kind:'speed'}],['act',{tool:'seed',crop:'cabbage',c,r,dir:3}],['act',{tool:'pickaxe',c,r,dir:3}]] as const){now+=300;assert(!farm.handle(a,req(op,fields),p,a).changed,op);}assert.deepEqual(bag(a),before);assert.equal(giants(a).length,1);
 });
 check('failed formation transaction preserves all plants and its daily receipt for a successful retry',()=>{
  const a=account(14);forceCandidate(a,'pumpkin',15);const t=FARM_EPOCH+15*FARM_DAY_MS;store.db.prepare('update farm_accounts set last_simulated_at=?,giant_checked_day=14 where acct=?').run(t-1000,a);store.db.exec("create trigger fail_giant before insert on farm_giant_cells begin select raise(abort,'fixture');end");now=t;assert.throws(()=>farm.advance(a,now,true));assert.equal(giants(a).length,0);assert.equal((store.db.prepare('select giant_checked_day d from farm_accounts where acct=?').get(a) as {d:number}).d,14);store.db.exec('drop trigger fail_giant');farm.advance(a,now,true);assert.equal(giants(a).length,1);
 });
 check('failed final loot grant rolls back inventory hits XP entity and request receipt',()=>{
  const{a,g}=create();hit(a,g);hit(a,g);const before=bag(a),m=req('giant-hit',{id:g.id});store.db.exec(`create trigger fail_giant_loot before update of bag on accounts when new.id=${a} begin select raise(abort,'fixture');end`);now+=620;assert(!quiet(()=>farm.handle(a,m,near(g),a)).changed);assert.deepEqual(bag(a),before);assert.equal(giants(a)[0].hits,2);assert.deepEqual(xp(a),{xp:0,harvests:0});store.db.exec('drop trigger fail_giant_loot');assert(farm.handle(a,m,near(g),a).changed);
 });
 check('P07 reports one nine-cell giant and its promised units without converting them into inventory stock',()=>{
  const{a,g}=create(),mill=new FarmingMill(store.db,game,()=>now),stats=new FarmingStats(store.db,farm,mill,()=>now),s=stats.handle(a,{t:'farmStats',op:'state',rid:'giant-stats'});assert.equal(s.spaces.field!.giants.total,1);assert.equal(s.spaces.field!.giants.occupiedCells,9);assert.equal(s.spaces.field!.plots.ready,0);assert.equal(s.spaces.field!.plots.sowableEmpty,0);assert.equal(s.stock.find(s=>s.item==='crop_pumpkin'),undefined);assert.equal(s.spaces.field!.giants.yieldUnits,farm.view(a,a).giants![0].yieldCount);assert.equal(giants(a)[0].id,g.id);
 });
 check('scythe footprints preserve four-direction ordinary and gold lines and iridium nine cells',()=>{
  for(let dir=0;dir<4;dir++){assert.equal(farmScytheFootprint(20,20,dir,true,0).length,3);assert.equal(farmScytheFootprint(20,20,dir,true,1).length,5);assert.equal(farmScytheFootprint(20,20,dir,true,2).length,9);}assert.equal(farmScytheFootprint(0,0,0,false,2).length,4);assert(farmScytheCanHarvest(FARM_CROP_BY_ID.wheat,0));assert(!farmScytheCanHarvest(FARM_CROP_BY_ID.tomato,1));assert(farmScytheCanHarvest(FARM_CROP_BY_ID.tomato,2));
 });
 check('gold and iridium upgrades require their own expected grade level coins and bars once',()=>{
  const a=account(),forge={x:355,y:130,b:null};game.addCoins(a,300);game.give(a,'farm_gold_bar',3);game.give(a,'farm_iridium_bar',3);assert(!farm.handle(a,req('scythe-upgrade',{expected:0}),forge,null).changed);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[5],a);const m=req('scythe-upgrade',{expected:0});assert(farm.handle(a,m,forge,null).changed);assert.equal(farm.personal(a).scythe,1);assert.equal(game.count(a,'farm_gold_bar'),0);assert(!farm.handle(a,m,forge,null).changed);assert(!farm.handle(a,req('scythe-upgrade',{expected:1}),forge,null).changed);store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10],a);assert(farm.handle(a,req('scythe-upgrade',{expected:1}),forge,null).changed);assert.equal(farm.personal(a).scythe,2);assert.equal(game.count(a,'farm_iridium_bar'),0);assert(!farm.handle(a,req('scythe-upgrade',{expected:2}),forge,null).changed);
 });
 check('gold scythe harvests five dedicated plants while leaving healthy ordinary vegetables intact',()=>{
  const a=account(7);store.db.prepare('update farm_accounts set scythe_grade=1 where acct=?').run(a);for(let c=18;c<=22;c++)makePlot(a,c,20,'wheat');makePlot(a,20,21,'tomato');now+=300;const r=farm.handle(a,req('act',{tool:'scythe',c:20,r:20,dir:3}),{...at(20,20),y:at(20,20).y+1},a);assert.equal(r.effect!.cells.length,5);assert.equal(sum(a,'crop_wheat'),40);assert.equal(row(a,20,21).crop,'tomato');
 });
 check('iridium scythe preserves real regrowth with ordinary quality accounting',()=>{
  const a=account(7);store.db.prepare('update farm_accounts set scythe_grade=2,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);for(const[c,r]of [[104,4],[105,4],[106,4],[104,5],[105,5],[106,5],[104,6],[105,6],[106,6]])makePlot(a,c,r,'tomato');const old=row(a,105,5).cycle,personal=xp(a);now+=300;const res=farm.handle(a,req('act',{tool:'scythe',c:105,r:5,dir:3}),{...at(105,5),y:at(105,5).y+2},a,'greenhouse');assert.equal(res.effect!.cells.length,9);assert.equal(sum(a,'crop_tomato'),72);assert.equal(xp(a).xp-personal.xp,108);assert.equal(row(a,105,5).crop,'tomato');assert.notEqual(row(a,105,5).cycle,old);assert.equal(row(a,105,5).growth_target_ms,60*60000);
 });
 check('iridium sweep harvests a real ordinary crop pot while preserving its body and planted identity',()=>{
  const a=account(7);store.db.prepare('update farm_accounts set scythe_grade=2,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);game.give(a,'farm_garden_pot');game.give(a,'seed_tomato');const pos={...at(105,5),y:at(105,5).y+2};assert(farm.handle(a,req('pot-place',{c:105,r:5}),pos,a,'greenhouse').changed);const p=farm.view(a,a,'greenhouse').pots![0];assert(farm.handle(a,req('pot-seed',{id:p.id,crop:'tomato'}),pos,a,'greenhouse').changed);const plantId=farm.view(a,a,'greenhouse').pots![0].plantId;store.db.prepare('update farm_pots set growth_ms=growth_target_ms,ready_at=?,moist_until=? where owner=?').run(now-1,now+FARM_DAY_MS,a);makePlot(a,104,5,'tomato');now+=300;const res=farm.handle(a,req('act',{tool:'scythe',c:105,r:5,dir:3}),pos,a,'greenhouse');assert.equal(res.effect!.cells.length,2);assert.equal(sum(a,'crop_tomato'),16);assert.equal(farm.view(a,a,'greenhouse').pots![0].id,p.id);assert.equal(farm.view(a,a,'greenhouse').pots![0].plantId,plantId);
 });
 check('iridium footprint still clips every actual harvest to five metres instead of granting all displayed nominal cells',()=>{
  const a=account(7);store.db.prepare('update farm_accounts set scythe_grade=2,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(a);for(let r=4;r<=6;r++)for(let c=104;c<=106;c++)makePlot(a,c,r,'tomato');now+=300;const res=farm.handle(a,req('act',{tool:'scythe',c:105,r:5,dir:3}),{...at(105,5),y:at(105,5).y+2.8},a,'greenhouse');assert.equal(res.effect!.cells.length,7);assert.equal(sum(a,'crop_tomato'),56);assert.equal(row(a,104,4).harvest_count,0);assert.equal(row(a,106,4).harvest_count,0);
 });
 check('new food recipes consume actual cauliflower and melon qualities into existing usable meals',()=>{
  const a=account();game.give(a,'crop_cauliflower_gold',2);game.give(a,'crop_melon_silver',2);assert(farm.handle(a,req('cook',{recipe:'cauliflower_salad'}),{x:499,y:130,b:null},null).changed);assert(farm.handle(a,req('cook',{recipe:'melon_bowl'}),{x:499,y:130,b:null},null).changed);assert.equal(game.count(a,'farm_salad'),2);assert.equal(game.count(a,'farm_berry_bowl'),2);assert.equal(game.count(a,'crop_cauliflower_gold'),0);assert.equal(game.count(a,'crop_melon_silver'),0);
 });
 check('holding an unbroken current-season giant prevents free starter-seed restocking',()=>{
  const{a}=create();store.db.prepare("update accounts set bag='{}' where id=?").run(a);assert(!farm.handle(a,req('restock'),gate,a).changed);assert.deepEqual(bag(a),{});
 });
 check('legacy installation initializes its daily cursor today and never retroactively converts old ripe plots',()=>{
  const a=account(14);forceCandidate(a,'pumpkin',15);now=FARM_EPOCH+15*FARM_DAY_MS;store.db.prepare('update farm_accounts set last_simulated_at=? where acct=?').run(now-FARM_DAY_MS,a);store.db.exec('alter table farm_accounts drop column giant_checked_day');store.db.exec('alter table farm_accounts drop column scythe_grade');farm=new Farming(store.db,game,()=>now);assert.equal(farm.personal(a).scythe,0);assert.equal((store.db.prepare('select giant_checked_day d from farm_accounts where acct=?').get(a) as {d:number}).d,15);farm.view(a,a);assert.equal(giants(a).length,0);
 });
 check('visitor uses their own scythe tier and shared quotas with no XP',()=>{
  const a=account(7),b=account(7);game.relate(a,b,'friend');store.db.prepare('update farm_accounts set scythe_grade=2 where acct=?').run(a);for(let c=18;c<=22;c++)makePlot(a,c,20,'tomato');now+=300;const m=()=>req('act',{tool:'scythe',c:20,r:20,dir:3}),pos={...at(20,20),y:at(20,20).y+1};assert(!farm.handle(b,m(),pos,a).changed);store.db.prepare('update farm_accounts set scythe_grade=2 where acct=?').run(b);now+=300;const res=farm.handle(b,m(),pos,a);assert.equal(res.effect!.drops!.reduce((n,d)=>n+d.count,0),2);assert.equal(sum(b,'crop_tomato'),2);assert.deepEqual(xp(b),{xp:0,harvests:0});
 });
 check('real reopen preserves partial giant hits frozen loot daily cursor and upgraded scythe',()=>{
  const{a,g}=create();hit(a,g);store.db.prepare('update farm_accounts set scythe_grade=2 where acct=?').run(a);const before=giants(a)[0];store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);assert.deepEqual(giants(a)[0],before);assert.equal(farm.personal(a).scythe,2);assert.equal(giants(a).length,1);assert(!hit(a,g,100).changed);hit(a,g);assert(hit(a,g).changed);assert.equal(giants(a).length,0);
 });
 mkdirSync(out,{recursive:true});writeFileSync(join(out,'giant-scythe-db-report.json'),JSON.stringify({passed:true,groups:cases.length,cases,limits:['Isolated SQLite state with controlled day boundaries, ripe crops and deterministic winning source cycles; not natural one-percent occurrence or real waiting.','No browser art or tool-animation claim follows from these DB assertions.','Future powdermelon/Qi fruit and complete mastery/enchantments remain separate incomplete requirements.']},null,2));
}catch(error){mkdirSync(out,{recursive:true});writeFileSync(join(out,'giant-scythe-db-report.json'),JSON.stringify({passed:false,groups:cases.length,cases,error:error instanceof Error?error.message:String(error)},null,2));throw error;}
finally{store.db.close();assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-giant-scythe-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});}
