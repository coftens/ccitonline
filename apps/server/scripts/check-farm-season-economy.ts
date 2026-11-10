/** V03: controlled server-time economy model, with no injected assets, XP or mature crops. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {
  COINS,FARM_AREA,FARM_CROPS,FARM_DAY_MS,FARM_DEBRIS,FARM_DELIVERY_POINTS,FARM_EPOCH,
  FARM_MATERIAL_SHOP,FARM_SEASON_DAYS,FARM_SEASONS,FARM_SMELTING,FARM_STARTER_ITEMS,FARM_UPGRADES,
  FORESTRY_RULES,campusTree,farmCalendar,farmCellCenter,farmInputPlan,
  type CampusMeta,type CampusPlant,type FarmMsg,type FarmOrder,
} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';
import {inventoryTotals} from '../src/inventoryData';

const store=new Store(':memory:'),db=store.db,dir=mkdtempSync(join(tmpdir(),'cziu-season-economy-'));
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const plants=(JSON.parse(readFileSync(resolve('apps/client/public/campus/plants.json'),'utf8')) as {plants:CampusPlant[]}).plants;
const game=new Game(db,meta,dir);let now=FARM_EPOCH+60_000;
const farm=new Farming(db,game,()=>now),gate:Pos={...FARM_AREA.gate,b:null};
const seeds:Pos={x:403,y:122,b:null},forge:Pos={x:355,y:122,b:null};
type Wallet={coins:number;bag:Record<string,number>};
type Event={action:string;at:string;coins:number;items:Record<string,number>;note?:string};
const wallet=(acct:number):Wallet=>{
  const row=db.prepare('select coins,bag from accounts where id=?').get(acct)!;
  return{coins:Number(row.coins),bag:JSON.parse(String(row.bag))};
};
const consistent=(acct:number)=>assert.deepEqual({...inventoryTotals(game.inventory.state(acct).slots)},wallet(acct).bag);
const delta=(before:Record<string,number>,after:Record<string,number>)=>Object.fromEntries(
  [...new Set([...Object.keys(before),...Object.keys(after)])].map(id=>[id,(after[id]??0)-(before[id]??0)]).filter(([,n])=>n!==0),
) as Record<string,number>;
const reports:unknown[]=[];

try{
  for(const [seasonIndex,season] of FARM_SEASONS.entries()){
    now=FARM_EPOCH+seasonIndex*FARM_SEASON_DAYS*FARM_DAY_MS+60_000;
    const registered=store.register(`economy_${season}`,randomUUID(),`${season}经济`,'');
    assert(typeof registered!=='string',typeof registered==='string'?registered:'');const acct=registered.account.id,start=now,initial=wallet(acct),events:Event[]=[];
    assert.equal(initial.coins,COINS.start);assert.deepEqual(initial.bag,{});assert.equal(farmCalendar(now).season,season);
    let actionCount=0,controlledWaitMs=0;
    const call=(action:string,fields:Record<string,unknown>,pos:Pos,owner:number|null)=>{
      // Explicit model spacing, not animation, travel or elapsed wall-clock evidence.
      now+=800;actionCount++;
      const before=wallet(acct),result=farm.handle(acct,{t:'farm',rid:randomUUID(),...fields} as FarmMsg,pos,owner);
      assert(result.changed,`${season}: ${action}: ${result.toast??JSON.stringify(result)}`);
      const after=wallet(acct);consistent(acct);assert(after.coins>=0);
      events.push({action,at:new Date(now).toISOString(),coins:after.coins-before.coins,items:delta(before.bag,after.bag),note:result.toast});
      return result;
    };
    call('领取基础农具与初始种子',{op:'claim'},gate,null);
    assert.deepEqual(wallet(acct).bag,FARM_STARTER_ITEMS);assert.equal(wallet(acct).coins,COINS.start);
    const debris=farm.view(acct,acct).debris??[],stones=debris.filter(d=>d.kind==='stone');
    assert(stones.length>=10,`${season}: initial farm cannot supply 30 ordinary stone`);
    const orders=farm.orders(acct).offers.filter(o=>o.tpl==='greens'||o.tpl==='staples');assert.equal(orders.length,2);
    const needed:Record<string,number>={};
    for(const order of orders){
      call(`接取${order.title}`,{op:'order-accept',id:order.id},gate,null);
      for(const [item,n]of Object.entries(order.input))needed[item]=(needed[item]??0)+n;
    }
    const plantings:{crop:string;c:number;r:number;readyAt:number;minutes:number;drops?:Record<string,number>}[]=[];
    let seedCost=0;
    for(const[item,n]of Object.entries(needed)){
      const crop=FARM_CROPS.find(c=>c.item===item);assert(crop,`${season}: no crop source for ${item}`);
      assert(crop.seasons.includes(season));assert(!crop.seedSourceKind&&!crop.shopUnlock&&!crop.indoorOnly&&(crop.shopLevel??0)===0);
      const quantity=Math.ceil(n/crop.yield);seedCost+=crop.price*quantity;
      call(`购买${crop.name}种子×${quantity}`,{op:'buy',crop:crop.id,quantity},seeds,null);
      for(let i=0;i<quantity;i++){
        const c=51,r=45-plantings.length*2,center=farmCellCenter(c,r),pos={...center,y:center.y+2,b:null};
        assert(!farm.view(acct,acct).plots.some(p=>p.c===c&&p.r===r));assert(!debris.some(d=>d.c===c&&d.r===r));
        call(`开垦${c},${r}`,{op:'act',tool:'hoe',c,r,dir:0},pos,acct);
        call(`播种${crop.name}`,{op:'act',tool:'seed',crop:crop.id,item:crop.seed,c,r,dir:0},pos,acct);
        call(`浇水${crop.name}`,{op:'act',tool:'water',c,r,dir:0},pos,acct);
        const plot=farm.view(acct,acct).plots.find(p=>p.c===c&&p.r===r)!;assert(plot.readyAt>now);
        plantings.push({crop:crop.id,c,r,readyAt:plot.readyAt,minutes:crop.minutes});
      }
    }
    const copper=FARM_SMELTING.find(r=>r.id==='copper')!,upgrade=FARM_UPGRADES[0];
    const upgradeCost=upgrade.coins+2*Object.entries(copper.input).reduce((sum,[id,n])=>sum+FARM_MATERIAL_SHOP[id]*n,0);
    assert.equal(upgradeCost,26);let copperUpgradeAfterMs:number|null=null;
    const upgradeCopper=()=>{
      const before=wallet(acct);assert(before.coins>=upgradeCost);
      call('购买铜矿×10',{op:'material-buy',item:'farm_copper_ore',quantity:10},forge,null);
      call('购买煤×2',{op:'material-buy',item:'farm_coal',quantity:2},forge,null);
      for(let i=0;i<2;i++)call('熔炼铜锭',{op:'smelt',recipe:'copper'},forge,null);
      call('升级铜锄',{op:'upgrade',tool:'hoe',expected:0},forge,null);
      assert.equal(farm.personal(acct).hoe,1);assert.equal(before.coins-wallet(acct).coins,upgradeCost);
      for(const item of ['farm_copper_ore','farm_coal','farm_copper_bar'])assert.equal(game.count(acct,item),0);
      copperUpgradeAfterMs=now-start;
    };
    const delivered=new Set<string>(),deliveries:{id:string;input:Record<string,number>;consumed:Record<string,number>;baseCoins:number;qualityBonus:number;actualCoins:number;afterMs:number}[]=[];
    const deliver=(order:FarmOrder)=>{
      const plan=farmInputPlan(wallet(acct).bag,order.input);if(!plan)return;
      const point=FARM_DELIVERY_POINTS.find(p=>p.place===order.place)!;
      const before=wallet(acct);
      call(`交付${order.title}`,{op:'order-deliver',id:order.id},{x:point.x,y:point.y,b:null},null);
      assert.equal(wallet(acct).coins-before.coins,order.coins+plan.qualityBonus);
      assert.deepEqual(delta(before.bag,wallet(acct).bag),Object.fromEntries(Object.entries(plan.items).map(([id,n])=>[id,-n])));
      delivered.add(order.id);deliveries.push({id:order.id,input:order.input,consumed:plan.items,baseCoins:order.coins,qualityBonus:plan.qualityBonus,actualCoins:wallet(acct).coins-before.coins,afterMs:now-start});
      // The first normal procurement already funds copper; the slower second crop is not an upgrade prerequisite.
      if(copperUpgradeAfterMs===null)upgradeCopper();
    };
    for(const planting of [...plantings].sort((a,b)=>a.readyAt-b.readyAt)){
      const wait=Math.max(0,planting.readyAt-now);now+=wait;controlledWaitMs+=wait;
      const crop=FARM_CROPS.find(c=>c.id===planting.crop)!,center=farmCellCenter(planting.c,planting.r),before=wallet(acct);
      call(`收获${crop.name}`,{op:'act',tool:crop.harvestMethod==='scythe'?'scythe':'harvest',c:planting.c,r:planting.r,dir:0},{...center,y:center.y+2,b:null},acct);
      planting.drops=delta(before.bag,wallet(acct).bag);
      for(const order of orders)if(!delivered.has(order.id))deliver(order);
    }
    assert.equal(delivered.size,2);assert.equal(game.dailyCompleted(acct,now),2);assert.equal(farm.orders(acct).active.length,0);
    const cropXp=plantings.reduce((sum,p)=>sum+FARM_CROPS.find(c=>c.id===p.crop)!.xp,0);assert.equal(farm.personal(acct).xp,cropXp);
    const tutorial=farm.view(acct,acct).plots.find(p=>p.c===51&&p.r===48)!;
    assert(tutorial.tutorial&&tutorial.crop==='cabbage');assert.equal(tutorial.wateredAt,0);
    assert(copperUpgradeAfterMs!==null);assert.equal(farm.personal(acct).hoe,1);
    const final=wallet(acct),income=deliveries.reduce((sum,d)=>sum+d.actualCoins,0);
    assert.equal(final.coins,initial.coins-seedCost+income-upgradeCost);
    // Completed deliveries and a stale upgrade cannot duplicate rewards or charges.
    now+=800;
    assert(!farm.handle(acct,{t:'farm',op:'order-deliver',id:orders[0].id,rid:randomUUID()},{...FARM_DELIVERY_POINTS[0],b:null},null).changed);
    assert(!farm.handle(acct,{t:'farm',op:'upgrade',tool:'hoe',expected:0,rid:randomUUID()},forge,null).changed);
    assert.deepEqual(wallet(acct),final);consistent(acct);
    reports.push({season,model:'受控时间经济模型',startedAt:new Date(start).toISOString(),initial,starterItems:FARM_STARTER_ITEMS,
      seedCost,plantings,deliveries,income,upgradeCost,final,netCoinChange:final.coins-initial.coins,
      xp:cropXp,hoeGrade:farm.personal(acct).hoe,copperUpgradeAfterMs,actionCount,controlledWaitMs,modelElapsedMs:events.length?Date.parse(events.at(-1)!.at)-start:0,
      initialDebris:{total:debris.length,ordinaryStoneNodes:stones.length,ordinaryStoneYield:stones.length*FARM_DEBRIS.stone.drops.farm_stone},events});
    console.log(`PASS ${season}: ${plantings.map(p=>p.crop).join('+')}; seeds ${seedCost}, orders +${income}, copper -${upgradeCost}, final ${final.coins}; controlled wait ${controlledWaitMs/60_000} min`);
  }
  const trees=plants.map(campusTree).filter(t=>t!==null),distinctTrees=new Map(trees.map(t=>[t.id,t]));
  assert(distinctTrees.size>=14);
  const materialWork={
    requested:{farm_wood:40,farm_stone:30},publicTreeCatalogCount:distinctTrees.size,
    wood:{nodes:14,yield:{farm_wood:14*FORESTRY_RULES.wood,farm_sap:14*FORESTRY_RULES.sap},
      ordinaryHits:14*Math.ceil(FORESTRY_RULES.work/FORESTRY_RULES.power[0]),copperHits:14*Math.ceil(FORESTRY_RULES.work/FORESTRY_RULES.power[1]),
      sameTreePersonalRecoveryMs:FORESTRY_RULES.regrowMs,minHitSpacingMs:FORESTRY_RULES.hitIntervalMs},
    stone:{nodes:10,yield:{farm_stone:10*FARM_DEBRIS.stone.drops.farm_stone,farm_coal:10*FARM_DEBRIS.stone.drops.farm_coal},
      ordinaryHits:10*FARM_DEBRIS.stone.hp,copperHits:10*Math.ceil(FARM_DEBRIS.stone.hp/2),
      renewal:'Initial debris is finite; each season adds up to 12 mixed debris on eligible empty cells, capped at 240 total. Stone is not on the 20-minute tree timer.'},
    timing:'Action counts and server cooldowns only. No walking, client animation or elapsed wall-clock collection claim.',
  };
  const out=resolve('output/farm-season-economy');mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'report.json'),JSON.stringify({passed:true,baseHead:'3050611',scenarios:reports,materialWork,limits:[
    'Controlled server-time economy model: seasonal start and crop waiting are explicit clocks, not naturally elapsed waiting.',
    'Registration and real claim/buy/act/order-deliver/smelt/upgrade handlers only; no injected currency, inventory, XP, maturity, plot or debris state.',
    'Positions are supplied at valid service locations; this is not browser travel, handheld device, retention or production-load validation.',
    'Tutorial crop is left unwatered and unharvested; seasonal orders use normally grown seasonal crops. No login/errand/job gifts are needed.',
    'Harvest quality and possible crop extras use production identities; the ledger captures actual outputs rather than fixing random rewards.',
    'Net assets are final currency plus itemized inventory and copper hoe; unsold goods are not assigned an invented coin liquidation value.',
  ]},null,2));
  console.log(`4 seasonal routes passed; report ${join(out,'report.json')}`);
}finally{db.close();}
