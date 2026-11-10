/** 上灶: isolated SQLite, controlled clock, disposable accounts; never touches a preview or player database. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {FARM_AREA,FARM_COOK_METHODS,FARM_COOK_RULES,FARM_COOK_STATION,FARM_EPOCH,FARM_RECIPES,FARM_XP_LEVELS,ITEM_BY_ID,farmCookInput,farmCookMethod,farmCookOrder,farmCookPickError,farmCookRecipe,farmCookRecipes,farmCookStage,farmCookSteps,farmCookZone,farmCropVariants,farmInputPlan,
  type CampusMeta,type FarmCookMsg,type FarmCookView,type FarmMsg,type FarmRecipe} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,day,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {FarmCooking} from '../src/farmCooking';

const dir=mkdtempSync(join(tmpdir(),'cziu-cooking-')),file=join(dir,'test.db');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let now=FARM_EPOCH+3_600_000,sequence=0,groups=0;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),farm=new Farming(store.db,game,()=>now),cook=new FarmCooking(store.db,game,()=>now);
const gate:Pos={...FARM_AREA.gate,b:null},bench:Pos={x:FARM_COOK_STATION.x,y:FARM_COOK_STATION.y,b:null},counter:Pos={x:499,y:124,b:null};
const rid=()=>`cook_check_${++sequence}`;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const clean=(items:Record<string,number>)=>Object.fromEntries(Object.entries(items).filter(([,n])=>n>0));
const account=(claim=true)=>{
  const n=++sequence,result=store.register(`cook_${n}`,randomUUID(),`上灶${n}`,'');if(typeof result==='string')throw Error(result);
  const acct=result.account.id;
  if(claim)assert(farm.handle(acct,{t:'farm',op:'claim',rid:rid()} as FarmMsg,gate,null).changed);
  store.db.prepare('update accounts set bag=? where id=?').run('{}',acct);return acct;
};
const recipe=(id:string)=>{const r=farmCookRecipe(id);assert(r,id);return r;};
const stock=(acct:number,r:FarmRecipe,batch=1)=>{for(const[item,n]of Object.entries(farmCookInput(r,batch)))game.give(acct,item,n);};
const send=(acct:number,m:Record<string,unknown>,pos:Pos=bench,id=rid(),busy:string|null=null)=>cook.handle(acct,{t:'farmCook',rid:id,...m} as FarmCookMsg,pos,busy);
const active=(acct:number)=>cook.state(acct).active as FarmCookView;
const begin=(acct:number,r:FarmRecipe,batch=1)=>{const out=send(acct,{op:'begin',recipe:r.id,batch,expectedInputs:farmInputPlan(bag(acct),farmCookInput(r,batch))?.items});assert(out.message.accepted,out.message.reason);return active(acct);};
const zone=(s:FarmCookView,step:'heat'|'plate')=>farmCookZone(s.id,s.attempt,step,farmCookMethod(recipe(s.recipe)));
const pickAll=(acct:number,r:FarmRecipe)=>{if(active(acct).step!=='order')return;for(const item of farmCookOrder(r))assert(send(acct,{op:'pick',session:active(acct).id,item}).message.accepted);};
/** Taps the middle of the sweet spot on the needle's first pass. */
const heat=(acct:number,at?:number)=>{const s=active(acct),z=zone(s,'heat'),method=farmCookMethod(recipe(s.recipe));const e=at??(z.from+z.to)/2*FARM_COOK_METHODS[method].heat.sweepMs;now=s.stepAt+e;return send(acct,{op:'heat',session:s.id,elapsed:e});};
const plate=(acct:number,fill?:number)=>{const s=active(acct),z=zone(s,'plate'),method=farmCookMethod(recipe(s.recipe));const hold=(fill??(z.from+z.to)/2)*FARM_COOK_METHODS[method].plate.fillMs;now=s.stepAt+hold;return send(acct,{op:'plate',session:s.id,hold});};
const round=(acct:number,r:FarmRecipe,batch=1)=>{begin(acct,r,batch);pickAll(acct,r);assert(heat(acct).message.accepted);const out=plate(acct);assert(out.message.accepted,out.message.reason);return out.message.effect!;};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
const RICE=recipe('pineapple_rice'),SALAD=recipe('salad');

try{
  check('every food recipe including woodland and truffle dishes has a valid stove plan',()=>{
    const ok=farmCookRecipes();assert.equal(ok.length,FARM_RECIPES.filter(r=>ITEM_BY_ID[r.output]?.cat==='food').length);assert.equal(new Set(ok.map(r=>r.id)).size,ok.length);
    assert(!farmCookRecipe('flour'),'hand-milled flour stays on the quick path');
    for(const r of FARM_RECIPES.filter(r=>!ok.includes(r)))assert(ITEM_BY_ID[r.output]?.cat!=='food',r.id);
    for(const r of ok){
      assert.equal(ITEM_BY_ID[r.output]?.cat,'food',r.id);
      const steps=farmCookSteps(r);assert.deepEqual(steps.slice(-2),['heat','plate'],r.id);
      const order=farmCookOrder(r),picked:string[]=[];
      for(const item of order){assert.equal(farmCookPickError(r,picked,item),null,`${r.id} ${item}`);picked.push(item);}
      assert.equal(steps[0]==='order',new Set(order.map(farmCookStage)).size>1,r.id);
    }
    assert.deepEqual(farmCookOrder(recipe('broccoli_garlic')),['farm_oil','crop_garlic','crop_broccoli']);
    assert.equal(farmCookSteps(SALAD)[0],'heat','one-class salads skip the order step');
    assert.equal(farmCookStage('farm_truffle_oil'),0);
    assert.equal(farmCookStage('farm_mystic_syrup'),4);
    assert.equal(farmCookMethod(recipe('truffle_potato')),'bake');
    assert.equal(farmCookMethod(recipe('truffle_toast')),'bake');
    assert.equal(farmCookMethod(recipe('truffle_rice')),'fry');
    assert.equal(farmCookMethod(recipe('fiddlehead_garlic')),'fry');
    assert.deepEqual(farmCookOrder(recipe('mystic_sweet_bread')),['farm_bread','farm_mystic_syrup']);
  });

  check('all eligible recipes really plate and consume their own exact plan, including level-gated recipes',()=>{
    for(const r of farmCookRecipes()){
      const acct=account();store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS.at(-1)!,acct);stock(acct,r);
      const result=round(acct,r);assert.equal(result.item,r.output,r.id);assert.equal(result.count,r.count+1,r.id);
      assert.deepEqual(clean(bag(acct)),{[r.output]:r.count+1},r.id);
    }
  });

  check('quality previews are checked on begin and the pot cannot silently substitute a different quality at plating',()=>{
    const acct=account(),r=recipe('fried_mushroom');store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS.at(-1)!,acct);stock(acct,r);
    const wrong=send(acct,{op:'begin',recipe:r.id,batch:1,expectedInputs:{farm_oil:1}});assert.equal(wrong.message.accepted,false);assert.match(wrong.message.reason!,/材料已变化/);assert.equal(cook.state(acct).active,null);
    const other=account(),[plain,silver,gold]=farmCropVariants('crop_cabbage');game.give(other,plain,2);game.give(other,'crop_tomato',1);begin(other,SALAD);assert.deepEqual(active(other).inputs,SALAD.input);
    game.take(other,plain,2);game.give(other,gold,2);const before=bag(other);assert(heat(other).message.accepted);const result=plate(other);assert.equal(result.message.accepted,false);assert.match(result.message.reason!,/材料变了/);assert.deepEqual(bag(other),before);assert.equal(cook.state(other).active,null);
    begin(other,SALAD);const locked=active(other).inputs!;assert.equal(locked[gold],2);game.give(other,silver,2);game.give(other,plain,2);assert(heat(other).message.accepted);assert(plate(other).message.accepted);assert.equal(bag(other)[gold]??0,0);assert.equal(bag(other)[silver],2);assert.equal(bag(other)[plain],2);
  });

  check('legacy pending pots gain an exact-input column idempotently and expire without consuming ingredients',()=>{
    const legacy=new DatabaseSync(':memory:');
    try{
      legacy.exec("create table farm_cook_sessions(acct integer primary key,id text,recipe text,batch integer,attempt integer,step text,step_at integer,picked text,mistakes integer,touched_at integer)");
      legacy.prepare("insert into farm_cook_sessions values(1,'old','salad',1,0,'heat',?,'[]',0,?)").run(now,now);
      const before=bag(1),first=new FarmCooking(legacy,game,()=>now);assert.equal(first.state(1).active,null);
      assert.equal(legacy.prepare('select inputs from farm_cook_sessions where acct=1').get()!.inputs,null);
      const again=new FarmCooking(legacy,game,()=>now);assert.equal(again.state(1).active,null);assert.deepEqual(bag(1),before);
      assert.equal((legacy.prepare('pragma table_info(farm_cook_sessions)').all() as {name:string}[]).filter(c=>c.name==='inputs').length,1);
    }finally{legacy.close();}
  });

  check('a guest-free refusal set: unclaimed, far away, busy, unknown recipe and flour change nothing',()=>{
    const fresh=account(false);stock(fresh,RICE);
    assert.match(send(fresh,{op:'begin',recipe:RICE.id,batch:1}).message.reason!,/领取农具/);
    const acct=account();stock(acct,RICE);const before=bag(acct);
    assert.match(send(acct,{op:'begin',recipe:RICE.id,batch:1},counter).message.reason!,/料理桌/);
    assert.match(send(acct,{op:'begin',recipe:RICE.id,batch:1},bench,rid(),'先从车上下来').message.reason!,/车上/);
    assert.match(send(acct,{op:'begin',recipe:'nope',batch:1}).message.reason!,/快速制作/);
    assert.match(send(acct,{op:'begin',recipe:'flour',batch:1}).message.reason!,/快速制作/);
    assert.match(send(acct,{op:'begin',recipe:RICE.id,batch:2}).message.reason!,/份数/);
    assert.match(send(acct,{op:'begin',recipe:RICE.id,batch:3}).message.reason!,/做满 3 轮/);
    assert.equal(cook.state(acct).active,null);assert.deepEqual(bag(acct),before);
  });

  check('missing materials are listed by name and amount before the fire is lit',()=>{
    const acct=account();game.give(acct,'crop_pineapple',1);
    const out=send(acct,{op:'begin',recipe:RICE.id,batch:1});
    assert.equal(out.message.accepted,false);assert.match(out.message.reason!,/大米 1/);assert.match(out.message.reason!,/食用油 1/);
    assert.equal(cook.state(acct).active,null);assert.deepEqual(bag(acct),{crop_pineapple:1});
  });

  check('nothing leaves the bag until the plate lands, then exactly the recipe moves',()=>{
    const acct=account();stock(acct,RICE);const before=bag(acct);
    begin(acct,RICE);assert.deepEqual(bag(acct),before);
    pickAll(acct,RICE);assert.deepEqual(bag(acct),before);assert.equal(active(acct).step,'heat');
    assert(heat(acct).message.accepted);assert.deepEqual(bag(acct),before);assert.equal(active(acct).step,'plate');
    const out=plate(acct);assert(out.message.accepted);
    const e=out.message.effect!;assert.equal(e.kind,'done');assert.equal(e.grade,'优');assert.equal(e.bonus,1);assert.equal(e.count,RICE.count+1);
    assert.deepEqual(clean(bag(acct)),{[RICE.output]:RICE.count+1});
    const s=cook.state(acct);assert.equal(s.active,null);assert.equal(s.mastery[RICE.id],1);assert.equal(s.bonusToday,1);
  });

  check('a wrong order is a mistake that keeps what is already in the pot and costs the bonus only',()=>{
    const acct=account();stock(acct,RICE);begin(acct,RICE);const s=active(acct);
    const wrong=send(acct,{op:'pick',session:s.id,item:'crop_pineapple'});
    assert.equal(wrong.message.accepted,false);assert.equal(wrong.message.effect?.kind,'wrong');assert.match(wrong.message.reason!,/油（食用油）要在主料之前/);
    assert.deepEqual(active(acct).picked,[]);assert.equal(active(acct).mistakes,1);
    assert(send(acct,{op:'pick',session:s.id,item:'farm_oil'}).message.accepted);
    const again=send(acct,{op:'pick',session:s.id,item:'farm_oil'});assert.match(again.message.reason!,/已经放进去了/);
    const stray=send(acct,{op:'pick',session:s.id,item:'farm_sugar'});assert.match(stray.message.reason!,/不用这个/);
    assert.equal(active(acct).mistakes,1,'a repeat or a stray item is not a mistake');
    for(const item of ['farm_rice','crop_pineapple'])assert(send(acct,{op:'pick',session:s.id,item}).message.accepted);
    assert(heat(acct).message.accepted);const e=plate(acct).message.effect!;
    assert.equal(e.grade,'良');assert.equal(e.bonus,0);assert.equal(e.count,RICE.count);assert.equal(clean(bag(acct))[RICE.output],RICE.count);
  });

  check('a heat miss on either side or a burnt pot restarts the round with a new sweet spot and takes nothing',()=>{
    const acct=account();stock(acct,SALAD);const before=bag(acct);begin(acct,SALAD);
    const sweep=FARM_COOK_METHODS.mix.heat.sweepMs;
    for(const[at,pattern]of [[0,/太轻/],[sweep*.999,/太重/],[sweep*FARM_COOK_RULES.heatSweeps+50,/蔫/]] as [number,RegExp][]){
      const s=active(acct),z=zone(s,'heat');
      const e=at===0?Math.max(0,(z.from-.1))*sweep:at===sweep*.999?Math.min(1,z.to+.1)*sweep:at;
      const out=heat(acct,e);assert.equal(out.message.accepted,false);assert.equal(out.message.effect?.kind,'miss');assert.match(out.message.reason!,pattern);assert.match(out.message.reason!,/重做本轮/);
      const after=active(acct);assert.equal(after.attempt,s.attempt+1);assert.equal(after.step,'heat');assert.equal(after.stepAt,now);
      assert.deepEqual(bag(acct),before);
    }
    const s=active(acct);assert.equal(s.mistakes,3);assert.notDeepEqual(zone(s,'heat'),farmCookZone(s.id,0,'heat','mix'));
  });

  check('a plate miss short, overfull or spilled restarts the round; the order step comes back empty',()=>{
    const acct=account();stock(acct,RICE);const before=bag(acct);begin(acct,RICE);
    for(const[fill,pattern]of [['short',/太少/],['much',/太满/],[1.05,/洒/]] as [string|number,RegExp][]){
      pickAll(acct,RICE);assert(heat(acct).message.accepted);
      const z=zone(active(acct),'plate'),f=fill==='short'?z.from-.1:fill==='much'?Math.min(.99,z.to+.08):fill as number;
      const out=plate(acct,f);assert.equal(out.message.effect?.kind,'miss');assert.match(out.message.reason!,pattern);
      assert.equal(active(acct).step,'order');assert.deepEqual(active(acct).picked,[]);assert.deepEqual(bag(acct),before);
    }
  });

  check('a late tap is judged at most 450 ms back; a claim from the future is refused without a mistake',()=>{
    const acct=account();stock(acct,SALAD);begin(acct,SALAD);
    const s=active(acct),z=zone(s,'heat'),sweep=FARM_COOK_METHODS.mix.heat.sweepMs,centre=(z.from+z.to)/2*sweep;
    now=s.stepAt+centre;
    const future=send(acct,{op:'heat',session:s.id,elapsed:centre+FARM_COOK_RULES.earlyMs+20});
    assert.equal(future.message.accepted,false);assert.match(future.message.reason!,/计时/);assert.equal(active(acct).mistakes,0);
    now=s.stepAt+centre+300;assert(send(acct,{op:'heat',session:s.id,elapsed:centre}).message.accepted,'300 ms of lag is forgiven');
    const t=active(acct),pz=zone(t,'plate'),fill=FARM_COOK_METHODS.mix.plate.fillMs;
    now=t.stepAt+100;assert.match(send(acct,{op:'plate',session:t.id,hold:(pz.from+pz.to)/2*fill}).message.reason!,/计时/,'a hold longer than the step is refused');
    assert.equal(active(acct).mistakes,0);
    const u=active(acct);begin(acct,SALAD);const v=active(acct);assert.notEqual(u.id,v.id);
    // Judged at server − 450 ms, which here is on the third pass just below the zone, though the claim sat in its middle.
    const vz=zone(v,'heat'),judged=(2+vz.from-.1)*sweep;now=v.stepAt+judged+FARM_COOK_RULES.lagMs;
    const old=send(acct,{op:'heat',session:v.id,elapsed:(vz.from+vz.to)/2*sweep});
    assert.equal(old.message.effect?.kind,'miss');assert.match(old.message.reason!,/太轻/);
  });

  check('the needle comes back: the zone counts on the return pass, and only before the pot burns',()=>{
    const acct=account();stock(acct,SALAD);
    // A zone well off the middle, so the way back reads differently from the way out.
    const sweep=FARM_COOK_METHODS.mix.heat.sweepMs,off=(v:FarmCookView)=>{const z=zone(v,'heat');return Math.abs(1-(z.from+z.to))>(z.to-z.from)/2+.08;};
    let s=begin(acct,SALAD);for(let i=0;i<40&&!off(s);i++)s=begin(acct,SALAD);assert(off(s),'no off-centre zone in 40 pots');
    const z=zone(s,'heat'),centre=(z.from+z.to)/2;
    const out=heat(acct,(1+centre)*sweep);assert.equal(out.message.effect?.kind,'miss','on the way back the needle is at 1 − centre');
    s=active(acct);const back=zone(s,'heat'),c2=(back.from+back.to)/2;
    assert.equal(heat(acct,(2-c2)*sweep).message.accepted,true,'second pass, moving back towards low');
    const t=active(acct);begin(acct,SALAD);const u=active(acct),uz=zone(u,'heat');assert.notEqual(t.id,u.id);
    const late=heat(acct,(FARM_COOK_RULES.heatSweeps+(uz.from+uz.to)/2)*sweep);assert.match(late.message.reason!,/蔫/,'inside the zone but after four passes');
  });

  check('a duplicate request id replies once; a tap meant for the last step changes nothing',()=>{
    const acct=account();stock(acct,SALAD,2);begin(acct,SALAD);
    const s=active(acct),dup=rid();
    assert.match(send(acct,{op:'plate',session:s.id,hold:100}).message.reason!,/这一步已经过了，现在是火候/);
    const z=zone(s,'heat'),e=(z.from+z.to)/2*FARM_COOK_METHODS.mix.heat.sweepMs;now=s.stepAt+e;
    assert(send(acct,{op:'heat',session:s.id,elapsed:e},bench,dup).message.accepted);
    const again=send(acct,{op:'heat',session:s.id,elapsed:e},bench,dup);assert(again.message.duplicate);assert.equal(again.changed,false);
    const second=send(acct,{op:'heat',session:s.id,elapsed:e});assert.match(second.message.reason!,/这一步已经过了/);assert.equal(active(acct).mistakes,0);
    const t=active(acct),pz=zone(t,'plate'),hold=(pz.from+pz.to)/2*FARM_COOK_METHODS.mix.plate.fillMs,id=rid();now=t.stepAt+hold;
    assert(send(acct,{op:'plate',session:t.id,hold},bench,id).message.accepted);
    assert(send(acct,{op:'plate',session:t.id,hold},bench,id).message.duplicate);
    assert.deepEqual(clean(bag(acct)),{...farmCookInput(SALAD,1),[SALAD.output]:SALAD.count+1});
  });

  check('a second window starting over voids the first pot; the old window is told and nothing is taken',()=>{
    const acct=account();stock(acct,SALAD);const before=bag(acct);begin(acct,SALAD);const a=active(acct);
    const b=send(acct,{op:'begin',recipe:SALAD.id,batch:1});assert.match(b.message.effect!.sub!,/上一锅已作废/);
    const z=zone(a,'heat');now=a.stepAt+(z.from+z.to)/2*FARM_COOK_METHODS.mix.heat.sweepMs;
    assert.match(send(acct,{op:'heat',session:a.id,elapsed:now-a.stepAt}).message.reason!,/另一个窗口/);
    assert.match(send(acct,{op:'cancel',session:a.id}).message.reason!,/已经结束/);assert(cook.state(acct).active,'the stale window cannot cancel the new pot');
    assert(send(acct,{op:'cancel',session:active(acct).id}).message.accepted);assert.equal(cook.state(acct).active,null);assert.deepEqual(bag(acct),before);
  });

  check('stepping away refuses the step and keeps the pot; an idle pot is void after two minutes',()=>{
    const acct=account();stock(acct,RICE);begin(acct,RICE);const s=active(acct);
    assert.match(send(acct,{op:'pick',session:s.id,item:'farm_oil'},counter).message.reason!,/回到料理桌/);assert.deepEqual(active(acct).picked,[]);
    now+=FARM_COOK_RULES.idleMs+1;assert.equal(cook.state(acct).active,null);
    const out=send(acct,{op:'pick',session:s.id,item:'farm_oil'});assert.match(out.message.reason!,/放太久已作废/);assert.equal(out.message.effect?.kind,'cancel');
    assert.equal((store.db.prepare('select count(*) n from farm_cook_sessions where acct=?').get(acct) as {n:number}).n,0);
  });

  check('if the bag changed mid-round the plated pot is void with the shortfall named and nothing taken',()=>{
    const acct=account();stock(acct,RICE);begin(acct,RICE);pickAll(acct,RICE);assert(heat(acct).message.accepted);
    assert(game.take(acct,'farm_oil',1));const before=bag(acct);
    const out=plate(acct);assert.equal(out.message.accepted,false);assert.match(out.message.reason!,/材料变了.*食用油 1.*没有扣任何东西/);
    assert.deepEqual(bag(acct),before);assert.equal(cook.state(acct).active,null);assert.equal(cook.state(acct).mastery[RICE.id]??0,0);
  });

  check('three rounds unlock ×3, which takes and gives three times; ×5 waits for eight',()=>{
    const acct=account();for(let i=0;i<3;i++){stock(acct,SALAD);round(acct,SALAD);}
    assert.equal(cook.state(acct).mastery[SALAD.id],3);
    assert.match(send(acct,{op:'begin',recipe:SALAD.id,batch:5}).message.reason!,/做满 8 轮成为老手/);
    stock(acct,SALAD,3);const out=bag(acct)[SALAD.output];
    const e=round(acct,SALAD,3);assert.equal(e.count,SALAD.count*3+1);
    assert.equal(bag(acct)[SALAD.output],out+SALAD.count*3+1);for(const item of Object.keys(SALAD.input))assert.equal(bag(acct)[item]??0,0);
    stock(acct,SALAD,3);assert(game.take(acct,'crop_tomato',1));
    assert.match(send(acct,{op:'begin',recipe:SALAD.id,batch:3}).message.reason!,new RegExp(`${ITEM_BY_ID.crop_tomato.name} 1`));
    game.give(acct,'crop_tomato',1);round(acct,SALAD,3);
    for(let i=0;i<3;i++){stock(acct,SALAD,3);round(acct,SALAD,3);}
    assert.equal(cook.state(acct).mastery[SALAD.id],8);
    stock(acct,SALAD,5);assert.equal(round(acct,SALAD,5).count,SALAD.count*5,'eight flawless rounds already used the six bonuses');
    const other=account();stock(other,SALAD,3);assert.match(send(other,{op:'begin',recipe:SALAD.id,batch:3}).message.reason!,/做满 3 轮/,'mastery belongs to one account');
    assert.match(send(acct,{op:'begin',recipe:RICE.id,batch:3}).message.reason!,/做满 3 轮/,'and to one dish');
  });

  check('flawless bonuses stop at six a day and come back the next Beijing day',()=>{
    const acct=account();let bonus=0;
    for(let i=0;i<FARM_COOK_RULES.bonusPerDay+1;i++){stock(acct,SALAD);bonus+=round(acct,SALAD).bonus??0;}
    assert.equal(bonus,FARM_COOK_RULES.bonusPerDay);assert.equal(cook.state(acct).bonusToday,FARM_COOK_RULES.bonusPerDay);
    stock(acct,SALAD);const full=round(acct,SALAD);assert.equal(full.grade,'优');assert.equal(full.bonus,0);assert.match(full.sub!,/加份已满/);
    const today=day(now);now+=24*3600_000;assert.notEqual(day(now),today);
    assert.equal(cook.state(acct).bonusToday,0);stock(acct,SALAD);assert.equal(round(acct,SALAD).bonus,1);
  });

  check('star-quality ingredients are used low to high, the same as quick cooking',()=>{
    const acct=account(),[plain,silver,gold]=farmCropVariants('crop_cabbage');
    game.give(acct,gold,1);game.give(acct,silver,1);game.give(acct,plain,1);game.give(acct,'crop_tomato',1);
    round(acct,SALAD);assert.equal(bag(acct)[gold],1);assert.equal(bag(acct)[plain]??0,0);assert.equal(bag(acct)[silver]??0,0);
  });

  check('a failure while settling rolls back the bag, mastery, bonus and request id; the same request then succeeds',()=>{
    const acct=account();stock(acct,SALAD);begin(acct,SALAD);assert(heat(acct).message.accepted);
    const s=active(acct),z=zone(s,'plate'),hold=(z.from+z.to)/2*FARM_COOK_METHODS.mix.plate.fillMs,id=rid();now=s.stepAt+hold;
    const before=bag(acct),give=game.give.bind(game);
    game.give=(()=>{throw Error('injected');}) as typeof game.give;
    const failed=send(acct,{op:'plate',session:s.id,hold},bench,id);game.give=give;
    assert.equal(failed.message.accepted,false);assert.match(failed.message.reason!,/没有完成/);assert.equal(failed.changed,false);
    assert.deepEqual(bag(acct),before);assert.equal(active(acct).id,s.id);assert.equal(cook.state(acct).mastery[SALAD.id]??0,0);assert.equal(cook.state(acct).bonusToday,0);
    const retry=send(acct,{op:'plate',session:s.id,hold},bench,id);assert(retry.message.accepted);assert.equal(retry.message.duplicate,undefined);
    assert.equal(clean(bag(acct))[SALAD.output],SALAD.count+1);
    stock(acct,SALAD);begin(acct,SALAD);assert(heat(acct).message.accepted);
    const t=active(acct),tz=zone(t,'plate'),th=(tz.from+tz.to)/2*FARM_COOK_METHODS.mix.plate.fillMs;now=t.stepAt+th;
    const kept=bag(acct),takeOne=game.take.bind(game);game.take=(()=>false) as typeof game.take;
    const refused=send(acct,{op:'plate',session:t.id,hold:th});game.take=takeOne;
    assert.equal(refused.message.accepted,false,'an ingredient that cannot be taken stops the round');assert.deepEqual(bag(acct),kept);assert.equal(active(acct).id,t.id);
  });

  check('quick cooking is untouched: same output, no mastery, no session',()=>{
    const acct=account();stock(acct,SALAD);
    const out=farm.handle(acct,{t:'farm',op:'cook',recipe:SALAD.id,rid:rid()} as FarmMsg,counter,null);
    assert(out.changed);assert.match(out.toast!,/做好了/);
    assert.deepEqual(clean(bag(acct)),{[SALAD.output]:SALAD.count});assert.deepEqual(cook.state(acct).mastery,{});assert.equal(cook.state(acct).active,null);
  });

  check('a reopened database keeps mastery, today\'s bonus and a live pot; old saves get the tables',()=>{
    const acct=account();stock(acct,SALAD);round(acct,SALAD);stock(acct,RICE);begin(acct,RICE);pickAll(acct,RICE);
    const pot=active(acct);
    store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);cook=new FarmCooking(store.db,game,()=>now);
    const s=cook.state(acct);assert.equal(s.mastery[SALAD.id],1);assert.equal(s.bonusToday,1);assert.deepEqual(s.active,pot);
    assert(heat(acct).message.accepted);assert(plate(acct).message.accepted);
    store.db.exec('drop table farm_cook_sessions; drop table farm_cook_mastery; drop table farm_cook_days; drop table farm_cook_requests');
    cook=new FarmCooking(store.db,game,()=>now);assert.deepEqual(cook.state(acct).mastery,{});
    stock(acct,SALAD);assert.equal(round(acct,SALAD).kind,'done');
  });

  check('three hundred random steps never create or lose an ingredient outside a finished round',()=>{
    const acct=account();let seed=7;const rand=(n:number)=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;};
    const pool=[SALAD,RICE],size=(r:FarmRecipe)=>Object.values(r.input).reduce((a,b)=>a+b,0);
    const materials=()=>Object.entries(bag(acct)).filter(([id])=>!pool.some(r=>r.output===id)).reduce((n,[,c])=>n+c,0);
    let given=0,used=0,made=0,done=0,missed=0;
    for(let i=0;i<300;i++){
      if(materials()<size(SALAD)+size(RICE))for(const r of pool){stock(acct,r);given+=size(r);}
      const s=cook.state(acct).active,kind=rand(10);
      if(!s||kind===0){send(acct,{op:'begin',recipe:pool[rand(2)].id,batch:1});continue;}
      const rec=recipe(s.recipe),method=farmCookMethod(rec);
      if(kind===1){send(acct,{op:'cancel',session:s.id});continue;}
      if(s.step==='order'){const items=Object.keys(rec.input);send(acct,{op:'pick',session:s.id,item:items[rand(items.length)]});continue;}
      // Two taps in three aim at the middle of the zone, the rest land anywhere.
      const z=zone(s,s.step),good=rand(3)>0;
      if(s.step==='heat'){const e=(good?(z.from+z.to)/2:rand(1000)/1000)*FARM_COOK_METHODS[method].heat.sweepMs;now=s.stepAt+e;if(send(acct,{op:'heat',session:s.id,elapsed:e}).message.effect?.kind==='miss')missed++;continue;}
      const hold=(good?(z.from+z.to)/2:.05+rand(1100)/1000)*FARM_COOK_METHODS[method].plate.fillMs;now=s.stepAt+hold;
      const out=send(acct,{op:'plate',session:s.id,hold});
      if(out.message.effect?.kind==='done'){made+=out.message.effect.count!;used+=size(rec);done++;}
      if(out.message.effect?.kind==='miss')missed++;
    }
    assert.equal(materials(),given-used);
    assert.equal(pool.reduce((n,r)=>n+(bag(acct)[r.output]??0),0),made);
    assert(done>3&&missed>3,`rounds finished ${done}, missed ${missed}`);
  });

  console.log(`ALL PASS ${groups}`);
}finally{
  try{store.db.close();}catch{}
  rmSync(dir,{recursive:true,force:true});
}
