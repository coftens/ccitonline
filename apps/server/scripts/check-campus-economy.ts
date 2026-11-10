/** Focused economy checks. Isolated SQLite; explicit clocks and job-duration fixtures. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  CAMPUS_REWARD_CATEGORIES, CANTEEN_SHIFT_RULES, FARM_AREA, FARM_CROPS, FARM_DEVICES, FARM_FERTILIZERS,
  FARM_MATERIAL_SHOP, FARM_RESOURCE_RECIPES, FARM_SEASONS, FARM_SMELTING, FARM_UPGRADES, Interiors, ITEM_BY_ID,
  QUEST_BY_ID, campusQuestReward, campusReward, canteenStation, farmCalendar, jobPay, questRewardItems,
  type CampusMeta, type CanteenShiftMsg, type CanteenStationKind, type FarmMsg, type Quest,
} from '@cziu/shared';
import { Store } from '../src/store';
import { Game, day } from '../src/game';
import { Semester } from '../src/semester';
import { Farming } from '../src/farming';
import { CanteenShifts } from '../src/canteenShifts';
import { inventoryTotals } from '../src/inventoryData';

const dir=mkdtempSync(join(tmpdir(),'cziu-economy-')),store=new Store(':memory:'),db=store.db;
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const interiors=new Interiors(JSON.parse(readFileSync(resolve('apps/client/public/campus/interiors.json'),'utf8')));
const game=new Game(db,meta,dir);let now=Date.now(),seq=0;
const farm=new Farming(db,game,()=>now),sem=new Semester(db,meta,interiors,game,()=>null,()=>now),shifts=new CanteenShifts(db,game,sem,()=>now);
game.semOf=a=>sem.state(a);
const cases:string[]=[],check=(name:string,fn:()=>void)=>{fn();cases.push(name);console.log('PASS '+name);};
const account=()=>{const r=store.register(`economy_${++seq}`,randomUUID(),`经济${seq}`,'');assert(typeof r!=='string');return r.account.id;};
const wallet=(a:number)=>{const r=db.prepare('select coins,bag,sem,quest_total,quests from accounts where id=?').get(a)!;return{coins:Number(r.coins),bag:JSON.parse(String(r.bag)) as Record<string,number>,sem:r.sem,total:r.quest_total,quests:r.quests};};
const consistent=(a:number)=>assert.deepEqual({...inventoryTotals(game.inventory.state(a).slots)},wallet(a).bag);
const receiptCount=(a:number)=>Number(db.prepare("select count(*) n from campus_work_rewards where acct=? and items<>'{}'").get(a)!.n);
const complete=(a:number,q:Quest)=>{game.quest(a,'take',q.slot,{x:0,y:0,b:null});game.quest(a,'act',q.slot,{x:0,y:0,b:q.from});return game.quest(a,'act',q.slot,{x:0,y:0,b:q.to});};
const station=(kind:CanteenStationKind,index=0)=>({...canteenStation('canteen1',kind,index),b:'canteen1',f:0});
const shift=(a:number,fields:Record<string,unknown>,kind:CanteenStationKind,index=0,rid=randomUUID())=>shifts.handle(a,{t:'canteenShift',rid,...fields} as CanteenShiftMsg,station(kind,index),null);

try {
  check('all reward categories obey crop seasons, source unlocks, fertilizer levels and small bundles',()=>{
    const seen=new Set<string>();
    for(const season of FARM_SEASONS)for(const level of [0,2,4,6,10]){
      const context={account:17,day:'2026-11-10',level,season};
      assert.equal(new Set([0,1,2].map(slot=>campusQuestReward(context,slot).category)).size,3);
      for(const category of CAMPUS_REWARD_CATEGORIES){
        const reward=campusReward(context,category,'config');
        assert(Object.keys(reward.items).length>=1&&Object.keys(reward.items).length<=2);
        for(const[id,n]of Object.entries(reward.items)){
          assert(ITEM_BY_ID[id],id);assert(Number.isSafeInteger(n)&&n>0&&n<=6);seen.add(id);
          const crop=FARM_CROPS.find(c=>c.seed===id);
          if(crop){assert(crop.seasons.includes(season));assert(!crop.seedSourceKind&&!crop.shopUnlock&&!crop.indoorOnly);assert((crop.shopLevel??0)<=level);assert(crop.price<=8);}
          const soil=Object.values(FARM_FERTILIZERS).find(f=>f.item===id);if(soil)assert(soil.level<=level&&soil.price*n<=8);
          assert(!/battery_pack|ancient|sweetgem|sapling/.test(id));
          if(id.includes('iridium'))assert(id==='farm_iridium_ore'&&level>=9&&n===1);
        }
      }
    }
    assert(seen.size>=20,`only ${seen.size} distinct rewards`);
  });
  check('offers survive cancellation and reload; legacy announced gifts remain unchanged',()=>{
    const a=account(),offers=game.quests(a),before=structuredClone(offers);
    game.quest(a,'take',0,{x:0,y:0,b:null});game.quest(a,'drop',0,{x:0,y:0,b:null});
    assert.deepEqual(game.quests(a),before);
    const reopened=new Game(db,meta,dir);assert.deepEqual(reopened.quests(a),before);
    const legacy:Quest={slot:0,tpl:'book',from:'dorm_1',to:'library',step:0,coins:8,gift:'cat_stick'};
    db.prepare('update accounts set quest_day=?,quests=? where id=?').run(day(),JSON.stringify([legacy]),a);
    assert.deepEqual(reopened.quests(a),[legacy]);assert(complete(a,legacy).done);assert.equal(game.count(a,'cat_stick'),1);consistent(a);
  });
  check('three real errands conserve items and coins; replay and a fourth completion grant nothing',()=>{
    const a=account(),offers=game.quests(a),before=wallet(a),expected={...before.bag};let coins=0;
    for(const q of offers){assert(complete(a,q).done);coins+=q.coins;for(const[id,n]of Object.entries(questRewardItems(q)))expected[id]=(expected[id]??0)+n;assert.equal(game.count(a,QUEST_BY_ID[q.tpl].item),0);}
    const after=wallet(a);assert.equal(after.coins,before.coins+coins);assert.deepEqual(after.bag,expected);assert.equal(after.total,3);consistent(a);
    for(const q of offers)assert(!game.quest(a,'act',q.slot,{x:0,y:0,b:q.to}).done);assert.deepEqual(wallet(a),after);
    const fourth:Quest={...offers[0],slot:3,step:2};game.give(a,QUEST_BY_ID[fourth.tpl].item);
    db.prepare('update accounts set quests=? where id=?').run(JSON.stringify([...game.quests(a),fourth]),a);const atCap=wallet(a);
    assert(!game.quest(a,'act',3,{x:0,y:0,b:fourth.to}).done);assert.deepEqual(wallet(a),atCap);
    const b=account(),q=game.quests(b)[0];game.quest(b,'take',q.slot,{x:0,y:0,b:null});game.quest(b,'act',q.slot,{x:0,y:0,b:q.from});
    const saved=wallet(b),original=game.give.bind(game);game.give=(acct,id,n)=>{original(acct,id,n);throw Error('injected errand grant failure');};
    try{assert.throws(()=>game.quest(b,'act',q.slot,{x:0,y:0,b:q.to}),/injected/);}finally{game.give=original;}
    assert.deepEqual(wallet(b),saved);assert.equal(game.dailyCompleted(b),0);consistent(b);
    assert(game.quest(b,'act',q.slot,{x:0,y:0,b:q.to}).done);assert.equal(game.dailyCompleted(b),1);
  });
  check('work supplies share two slots, persist denied keys, and roll back a failed bundle',()=>{
    const a=account();assert(Object.keys(game.grantWorkSupplies(a,'sf','work:1',now)).length);
    assert(Object.keys(game.grantWorkSupplies(a,'kitchen','canteen:2',now)).length);const before=wallet(a);
    assert.deepEqual(game.grantWorkSupplies(a,'lab','work:3',now),{});assert.equal(receiptCount(a),2);assert.deepEqual(wallet(a),before);
    assert.deepEqual(game.grantWorkSupplies(a,'sf','work:1',now+86400000),{});
    assert.deepEqual(game.grantWorkSupplies(a,'lab','work:3',now+86400000),{});
    assert(Object.keys(game.grantWorkSupplies(a,'lab','work:4',now+86400000)).length);consistent(a);
    const b=account(),original=game.give.bind(game),saved=wallet(b);let writes=0;
    game.give=(acct,id,n)=>{original(acct,id,n);if(++writes===2)throw Error('injected second grant failure');};
    try{assert.throws(()=>game.grantWorkSupplies(b,'sf','rollback',now),/injected/);}finally{game.give=original;}
    assert.deepEqual(wallet(b),saved);assert.equal(receiptCount(b),0);consistent(b);
    assert(Object.keys(game.grantWorkSupplies(b,'sf','rollback',now)).length);assert.equal(receiptCount(b),1);
  });
  check('ordinary work and canteen finish atomically use the same cap, with wages unaffected',()=>{
    const a=account(),pos={x:0,y:0,b:'sf_express',f:0,sat:0};
    const work=()=>{assert(sem.handle(a,{t:'sem',op:'job',job:'sf'},pos).job?.ok);(sem as unknown as {shifts:Map<number,{job:string;at:number}>}).shifts.get(a)!.at=Date.now()-40000;};
    work();const initial=wallet(a),original=game.give.bind(game);
    game.give=()=>{throw Error('injected wage grant failure');};
    try{assert.throws(()=>sem.handle(a,{t:'sem',op:'job',job:'sf',end:true,score:30},pos),/injected/);}finally{game.give=original;}
    assert.deepEqual(wallet(a),initial);assert.equal(receiptCount(a),0);
    assert(sem.handle(a,{t:'sem',op:'job',job:'sf',end:true,score:30},pos).changed);const first=wallet(a);
    assert.equal(first.coins,initial.coins+jobPay(30).coins);assert.equal(receiptCount(a),1);
    assert(!sem.handle(a,{t:'sem',op:'job',job:'sf',end:true,score:30},pos).changed);assert.deepEqual(wallet(a),first);
    assert(shift(a,{op:'accept',place:'canteen1',dish:'main',path:'backup'},'board').message.accepted);
    assert(shift(a,{op:'prep'},'prep').message.accepted);now+=CANTEEN_SHIFT_RULES.unpackMs;
    assert(shift(a,{op:'start'},'bench').message.accepted);let finalRid='';
    for(let round=0;round<3;round++){
      assert(shift(a,{op:'cut-begin'},'bench').message.accepted);now+=CANTEEN_SHIFT_RULES.cutMs;
      assert(shift(a,{op:'cut-finish'},'bench').message.accepted);const ticket=shifts.state(a).active!.ticket!;
      assert(shift(a,{op:'plate',side:ticket.side},'bench').message.accepted);finalRid=randomUUID();
      assert(shift(a,{op:'serve'},'window',ticket.window,finalRid).message.accepted);
    }
    assert.equal(receiptCount(a),2);assert.equal(wallet(a).coins,first.coins+jobPay(CANTEEN_SHIFT_RULES.fullScore).coins);const second=wallet(a);
    shift(a,{op:'serve'},'window',0,finalRid);assert.deepEqual(wallet(a),second);
    work();assert(sem.handle(a,{t:'sem',op:'job',job:'sf',end:true,score:30},pos).changed);
    assert.equal(receiptCount(a),2);assert.deepEqual(wallet(a).bag,second.bag);assert.equal(wallet(a).coins,second.coins+jobPay(30).coins);consistent(a);
  });
  check('tier prices improve coverage and initial coins buy, smelt and upgrade a copper hoe',()=>{
    const costs:Record<string,number>={...FARM_MATERIAL_SHOP};
    for(const r of FARM_SMELTING)costs[r.output]=Object.entries(r.input).reduce((n,[id,count])=>n+costs[id]*count,0)/r.count;
    const device=(key:keyof typeof FARM_DEVICES)=>{const d=FARM_DEVICES[key];return d.coins+Object.entries(d.materials).reduce((n,[id,count])=>n+costs[id]*count,0);};
    assert.equal(device('sprinkler'),43);assert.equal(device('sprinkler_plus'),81);assert(device('sprinkler_plus')<=2*device('sprinkler'));
    assert(device('sprinkler_iridium')/24<device('sprinkler_plus')/8);
    const alternate=FARM_RESOURCE_RECIPES.find(r=>r.id==='quartz_sprinkler')!;
    assert.equal(alternate.coins+Object.entries(alternate.input).reduce((n,[id,count])=>n+costs[id]*count,0),67);
    assert.equal(FARM_UPGRADES[0].coins+2*costs.farm_copper_bar,26);
    const a=account(),send=(fields:Record<string,unknown>,gate=false)=>{now+=700;return farm.handle(a,{t:'farm',rid:randomUUID(),...fields} as FarmMsg,gate?{...FARM_AREA.gate,b:null}:{x:355,y:122,b:null},null);};
    assert(send({op:'claim'},true).changed);const initial=wallet(a).coins;
    for(const[item,quantity]of [['farm_copper_ore',10],['farm_coal',2]])assert(send({op:'material-buy',item,quantity}).changed);
    for(let i=0;i<2;i++)assert(send({op:'smelt',recipe:'copper'}).changed);
    assert(send({op:'upgrade',tool:'hoe',expected:0}).changed);assert.equal(farm.personal(a).hoe,1);assert.equal(wallet(a).coins,initial-26);
    for(const id of ['farm_copper_ore','farm_coal','farm_copper_bar'])assert.equal(game.count(a,id),0);consistent(a);
  });
  mkdirSync(resolve('output/campus-economy'),{recursive:true});writeFileSync(resolve('output/campus-economy/db-report.json'),JSON.stringify({passed:true,cases,season:farmCalendar().season,limits:['Isolated database services. Canteen timers and old job duration are explicit fixtures; no UI or natural retention claim.','Copper route uses registration funds and production service operations without material/coin/XP grants.']},null,2));
  console.log(`${cases.length} economy groups passed`);
} finally { db.close(); }
