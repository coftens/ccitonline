/** Agriculture regression checks: isolated file DB, injected clock, no production accounts or data. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FARM_AREA, FARM_ENTRANCE_WELL, FARM_CROPS, FARM_UPGRADES, farmCellCenter, farmWaterCapacity, type CampusMeta, type FarmMsg, type FarmTool } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-farming-')),file=join(dir,'test.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos);
let now=Date.UTC(2026,10,6,12),farm=new Farming(store.db,game,()=>now),seq=0,checks=0;
const rid=()=>`check_${++seq}`;
const gate:Pos={...FARM_AREA.gate,b:null};
const well:Pos={...FARM_ENTRANCE_WELL.stand,b:null};
const seeds:Pos={x:403,y:122,b:null},forge:Pos={x:355,y:122,b:null},kitchen:Pos={x:499,y:122,b:null};
const point=(c:number,r:number):Pos=>({...farmCellCenter(c,r),b:null});
const call=(acct:number,m:FarmMsg,pos=gate,owner:number|null=null)=>farm.handle(acct,m,pos,owner);
const command=(op:string,fields:Record<string,unknown>={}):FarmMsg=>({t:'farm',op,rid:rid(),...fields} as FarmMsg);
const act=(acct:number,owner:number,c:number,r:number,tool:FarmTool,crop?:string)=>{
  now+=300;return call(acct,command('act',{c,r,dir:0,tool,...(crop?{crop}:{})}),point(c,r),owner);
};
const coins=(acct:number)=>(store.db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const register=(index:number)=>{
  const result=store.register(`farm_test_${index}`,randomUUID(),`耕地测试${index}`,'');
  if(typeof result==='string')throw new Error(result);return result.account.id;
};
const check=(name:string,run:()=>void)=>{run();checks++;console.log(`PASS ${name}`);};
const mature=(owner:number,c:number,r:number,crop='cabbage')=>{
  assert(act(owner,owner,c,r,'hoe').changed);
  assert(act(owner,owner,c,r,'seed',crop).changed);
  assert(act(owner,owner,c,r,'water').changed);
  const p=farm.view(owner,owner).plots.find(p=>p.c===c&&p.r===r)!;
  now=p.readyAt+1;
};

try{
  const a=register(1),b=register(2),outsider=register(3),d=register(4),e=register(5),f=register(6);
  check('claims require a real nearby entrance; requests and starter grants are idempotent',()=>{
    const remote=command('claim');assert(!call(a,remote,{x:0,y:0,b:null}).changed);
    assert(!call(a,remote,gate).changed);assert(!farm.personal(a).claimed);
    const claim=command('claim');assert(call(a,claim).changed);
    assert.equal(game.count(a,'seed_cabbage'),8);assert.equal(game.count(a,'seed_tomato'),4);
    assert.equal(game.count(a,'screw'),2);assert.equal(farm.personal(a).waterLeft,40);
    assert(!call(a,claim).changed);assert(!call(a,command('claim')).changed);
    assert.equal(game.count(a,'seed_cabbage'),8);assert.equal(farm.view(a,a).plots.length,1);
    for(const id of [b,d,e,f])assert(call(id,command('claim')).changed);
    // Keep this legacy suite focused on farming transactions; phase3 covers actual debris clearing.
    store.db.exec('delete from farm_debris');
  });
  check('farm ownership, relationship and closed gates are enforced again on every access',()=>{
    assert.match(farm.canVisit(outsider,a)!,/关系/);assert.match(farm.canVisit(a,999999)!,/没有/);
    assert.equal(farm.message(outsider,a).farm,null);
    assert.equal(game.relate(a,b,'friend'),null);assert.equal(farm.canVisit(b,a),null);
    assert(call(a,command('open',{value:false}),point(51,48),a).changed);
    assert.match(farm.canVisit(b,a)!,/关门/);assert.equal(farm.message(b,a).farm,null);
    assert.equal(farm.canVisit(a,a),null);
    assert(call(a,command('open',{value:true}),point(51,48),a).changed);
    assert(!call(b,command('open',{value:false}),point(51,48),a).changed);
  });
  check('banned farm owners and banned visitors cannot access or transfer farm assets',()=>{
    assert.equal(farm.canVisit(b,a),null);
    store.db.prepare('update accounts set banned_until=? where id=?').run(now+60_000,a);
    assert(farm.canVisit(b,a));assert(farm.canVisit(a,a));assert.equal(farm.message(b,a).farm,null);
    const ownerCoins=coins(a);assert(!call(a,command('buy',{crop:'cabbage',quantity:1}),seeds).changed);assert.equal(coins(a),ownerCoins);
    store.db.prepare('update accounts set banned_until=0 where id=?').run(a);
    store.db.prepare('update accounts set banned_until=? where id=?').run(now+60_000,b);
    assert(farm.canVisit(b,a));assert.equal(farm.message(b,a).farm,null);
    assert(!act(b,a,51,48,'water').changed);
    store.db.prepare('update accounts set banned_until=? where id=?').run(now-1,b);
    assert.equal(farm.canVisit(b,a),null);
  });
  check('tutorial water starts 45-second growth; guests cannot take the first harvest',()=>{
    const sample=farm.view(a,a).plots[0];assert(sample.tutorial);assert.equal(sample.wateredAt,0);
    assert(!act(a,a,51,48,'harvest').changed);
    const before=now;assert(act(a,a,51,48,'water').changed);
    const growing=farm.view(a,a).plots[0];assert.equal(growing.readyAt,before+300+45_000);
    assert(!act(a,a,51,48,'harvest').changed);
    now=growing.readyAt+1;assert(!act(b,a,51,48,'harvest').changed);
    const harvest=command('act',{c:51,r:48,dir:0,tool:'harvest'});now+=300;
    assert(call(a,harvest,point(51,48),a).changed);assert.equal(game.count(a,'crop_cabbage'),6);
    assert(!call(a,harvest,point(51,48),a).changed);assert.equal(game.count(a,'crop_cabbage'),6);
    assert.equal(farm.personal(a).harvests,1);assert.equal(farm.view(a,a).plots[0].crop,null);
  });
  check('seed purchases require the seed shop and valid bounded counts, with no prototype keys',()=>{
    const start=coins(a),count=game.count(a,'seed_tomato');
    for(const quantity of [-1,0,1.5,21,NaN])assert(!call(a,command('buy',{crop:'tomato',quantity}),seeds).changed);
    assert(!call(a,command('buy',{crop:'__proto__',quantity:1}),seeds).changed);
    assert(!call(a,command('buy',{crop:'tomato',quantity:2}),gate).changed);
    assert(!call(a,command('buy',{crop:'tomato',quantity:2}),seeds,a).changed);
    const purchase=command('buy',{crop:'tomato',quantity:2});assert(call(a,purchase,seeds).changed);
    assert.equal(coins(a),start-6);assert.equal(game.count(a,'seed_tomato'),count+2);
    assert(!call(a,purchase,seeds).changed);assert.equal(coins(a),start-6);
  });
  check('upgrades are atomic, sequential, location-bound and protected against repeated expected levels',()=>{
    game.give(a,'farm_copper_bar',2);
    const before=coins(a);const upgrade=command('upgrade',{tool:'hoe',expected:0});
    assert(!call(a,command('upgrade',{tool:'hoe',expected:0}),gate).changed);
    assert(call(a,upgrade,forge).changed);assert.equal(farm.personal(a).hoe,1);
    assert.equal(coins(a),before-FARM_UPGRADES[0].coins);assert.equal(game.count(a,'farm_copper_bar'),0);
    assert(!call(a,upgrade,forge).changed);assert(!call(a,command('upgrade',{tool:'hoe',expected:0}),forge).changed);
    const cash=coins(a);assert(!call(a,command('upgrade',{tool:'hoe',expected:1}),forge).changed);assert.equal(coins(a),cash);
    game.addCoins(a,1000);game.give(a,'screw',100);game.give(a,'wire',100);
    for(const item of ['farm_copper_bar','farm_iron_bar','farm_gold_bar','farm_iridium_bar'])game.give(a,item,20);
    for(let level=1;level<4;level++)assert(call(a,command('upgrade',{tool:'hoe',expected:level}),forge).changed);
    assert.equal(farm.personal(a).hoe,4);assert(!call(a,command('upgrade',{tool:'hoe',expected:4}),forge).changed);
  });
  check('charged hoe uses actual server duration, clips at the boundary, and never destroys crops',()=>{
    now+=300;assert.deepEqual(call(a,{t:'farm',op:'start',tool:'hoe',c:10,r:10,dir:0},point(10,10),a),{});
    now+=4*380+10;
    const res=call(a,command('act',{tool:'hoe',c:10,r:10,dir:0}),point(10,10),a);
    assert.equal(res.effect!.cells.length,18);
    now+=300;call(a,{t:'farm',op:'start',tool:'hoe',c:93,r:49,dir:0},point(93,49),a);now+=1800;
    const edge=call(a,command('act',{tool:'hoe',c:93,r:49,dir:0}),point(93,49),a);assert.equal(edge.effect!.cells.length,2);
    assert(act(a,a,10,10,'seed','potato').changed);
    now+=300;call(a,{t:'farm',op:'start',tool:'hoe',c:10,r:10,dir:0},point(10,10),a);now+=1800;
    assert(!call(a,command('act',{tool:'hoe',c:10,r:10,dir:0}),point(10,10),a).changed);
    assert.equal(farm.view(a,a).plots.find(p=>p.c===10&&p.r===10)!.crop,'potato');
  });
  check('charge cannot be retargeted, spoofed via grade or used outside the farm',()=>{
    now+=300;call(a,{t:'farm',op:'start',tool:'hoe',c:20,r:20,dir:0},point(20,20),a);now+=1800;
    assert(!call(a,command('act',{tool:'hoe',c:21,r:20,dir:0}),point(21,20),a).changed);
    now+=300;const plain=call(a,command('act',{tool:'hoe',c:25,r:25,dir:0,grade:4}),point(25,25),a);assert.equal(plain.effect!.cells.length,1);
    now+=300;assert(!call(a,command('act',{tool:'hoe',c:26,r:25,dir:0}),point(26,25),null).changed);
    now+=300;assert(!call(a,command('act',{tool:'hoe',c:60,r:10,dir:0}),point(20,20),a).changed);
    assert(!act(b,a,26,26,'hoe').changed);assert(!act(b,a,26,26,'seed','tomato').changed);
    assert(!act(a,a,26.5,26,'hoe').changed);assert(!act(a,a,99,99,'hoe').changed);
  });
  check('normal growth is server-clock based, wet soil refuses duplicate watering, and only affected cells cost water',()=>{
    const water=farm.personal(a).waterLeft;
    assert(act(a,a,30,30,'hoe').changed);assert(act(a,a,30,30,'seed','cabbage').changed);
    assert(act(a,a,30,30,'water').changed);assert.equal(farm.personal(a).waterLeft,water-1);
    const plant=farm.view(a,a).plots.find(p=>p.c===30&&p.r===30)!;
    assert.equal(plant.readyAt-plant.wateredAt,20*60_000);
    assert(!act(a,a,30,30,'water').changed);assert.equal(farm.personal(a).waterLeft,water-1);
    now=plant.readyAt-1000;assert(!act(a,a,30,30,'harvest').changed);
    now=plant.readyAt+60_000;assert(act(a,a,30,30,'harvest').changed);
  });
  check('visitors may help water using their own supply, but relation removal blocks existing sessions',()=>{
    assert(act(a,a,31,30,'hoe').changed);assert(act(a,a,31,30,'seed','potato').changed);
    const own=farm.personal(a).waterLeft,visitor=farm.personal(b).waterLeft;
    assert(act(b,a,31,30,'water').changed);assert.equal(farm.personal(a).waterLeft,own);assert.equal(farm.personal(b).waterLeft,visitor-1);
    assert(game.unrelate(a,b));assert(!act(b,a,31,30,'harvest').changed);assert.equal(farm.message(b,a).farm,null);
    game.relate(a,b,'friend');
  });
  check('stealing transfers one real unit and preserves total yield under competing harvest attempts',()=>{
    mature(a,40,30);game.relate(a,outsider,'buddy');
    const beforeA=game.count(a,'crop_cabbage'),beforeB=game.count(b,'crop_cabbage');
    const sample=farm.view(b,a).plots.find(p=>p.c===40&&p.r===30)!;assert.equal(sample.stolen,0);
    assert(act(b,a,40,30,'harvest').changed);assert(!act(outsider,a,40,30,'harvest').changed);assert(!act(b,a,40,30,'harvest').changed);
    assert(act(a,a,40,30,'harvest').changed);assert(!act(a,a,40,30,'harvest').changed);
    assert.equal(game.count(a,'crop_cabbage')-beforeA,5);assert.equal(game.count(b,'crop_cabbage')-beforeB,1);
  });
  check('rolling pair and global stealing quotas are shared across all owner farms',()=>{
    now+=DAY_MS()+1;
    for(const owner of [a,d,e,f]){
      game.relate(owner,b,'friend');game.give(owner,'seed_cabbage',4);
      for(const c of [60,61,62]){
        assert(act(owner,owner,c,30,'hoe').changed);assert(act(owner,owner,c,30,'seed','cabbage').changed);
        if((farm.view(owner,owner).plots.find(p=>p.c===c&&p.r===30)!.moistUntil??0)<=now)assert(act(owner,owner,c,30,'water').changed);
      }
    }
    now+=20*60_000+1;
    assert(act(b,a,60,30,'harvest').changed);assert(act(b,a,61,30,'harvest').changed);assert(!act(b,a,62,30,'harvest').changed);
    for(const owner of [d,e]){assert(act(b,owner,60,30,'harvest').changed);assert(act(b,owner,61,30,'harvest').changed);}
    assert.equal(farm.view(b,f).visitorRemaining,0);assert(!act(b,f,60,30,'harvest').changed);
    now+=DAY_MS()+1;assert.equal(farm.view(b,f).visitorRemaining,2);assert(act(b,f,60,30,'harvest').changed);
  });
  check('refilling needs own entrance and upgrades increase water capacity',()=>{
    assert(!call(a,command('refill'),point(20,20),a).changed);
    assert(!call(b,command('refill'),gate,a).changed);
    assert(call(a,command('upgrade',{tool:'water',expected:0}),forge).changed);
    assert.equal(farm.personal(a).waterLeft,farmWaterCapacity(1));
    store.db.prepare('update farm_accounts set water_left=0 where acct=?').run(a);
    assert(!call(a,command('refill'),{x:234,y:211,b:null},a).changed);
    assert(call(a,command('refill'),well,a).changed);assert.equal(farm.personal(a).waterLeft,55);
  });
  check('a full can is a no-op after location/owner checks; 39 to 40 still changes exactly once',()=>{
    const owner=register(7);assert(call(owner,command('claim')).changed);game.relate(owner,b,'friend');
    const revision=()=> (store.db.prepare('select revision from farm_accounts where acct=?').get(owner) as {revision:number}).revision;
    const initial=revision();
    for(let i=0;i<2;i++){const full=call(owner,command('refill'),well,owner);assert.equal(full.toast,'水壶已满');assert(!full.changed&&!full.ownerChanged);assert.equal(revision(),initial);}
    const remote=call(owner,command('refill'),point(20,20),owner);assert(!remote.changed);assert.notEqual(remote.toast,'水壶已满');assert.equal(revision(),initial);
    const visitorWater=farm.personal(b).waterLeft;assert(!call(b,command('refill'),well,owner).changed);assert.equal(farm.personal(b).waterLeft,visitorWater);assert.equal(revision(),initial);
    store.db.prepare('update farm_accounts set water_left=39 where acct=?').run(owner);
    const request=command('refill'),filled=call(owner,request,well,owner);assert(filled.changed);assert.equal(filled.ownerChanged,owner);assert.equal(farm.personal(owner).waterLeft,40);assert.equal(revision(),initial+1);
    assert(!call(owner,request,well,owner).changed);assert.equal(revision(),initial+1);
    assert.equal(call(owner,command('refill'),well,owner).toast,'水壶已满');assert.equal(revision(),initial+1);
  });
  check('processing and seed-making consume exact ingredients and reject duplicate or remote operations',()=>{
    game.give(a,'crop_wheat',4);
    assert(!call(a,command('cook',{recipe:'flour'}),gate).changed);
    const recipe=command('cook',{recipe:'flour'});const before=game.count(a,'crop_wheat');
    assert(call(a,recipe,kitchen).changed);assert.equal(game.count(a,'crop_wheat'),before-2);assert.equal(game.count(a,'farm_flour'),1);
    assert(!call(a,recipe,kitchen).changed);
    assert(call(a,command('cook',{recipe:'bread'}),kitchen).changed);assert.equal(game.count(a,'farm_flour'),0);assert.equal(game.count(a,'farm_bread'),3);
    assert.match(game.use(a,'farm_bread'),/饱腹度/);assert.equal(game.count(a,'farm_bread'),2);
    const beforeSeeds=game.count(a,'seed_wheat');assert(call(a,command('seeds',{crop:'wheat'}),seeds).changed);assert.equal(game.count(a,'seed_wheat'),beforeSeeds+2);
  });
  check('empty-farm seed recovery is bounded by stock and standing crops',()=>{
    assert(!call(d,command('restock')).changed);
    for(const crop of FARM_CROPS){const seed=game.count(d,crop.seed),raw=game.count(d,crop.item);if(seed)game.take(d,crop.seed,seed);if(raw)game.take(d,crop.item,raw);}
    assert(!call(d,command('restock')).changed);
    store.db.prepare('delete from farm_plots where owner=?').run(d);
    assert(call(d,command('restock')).changed);assert.equal(game.count(d,'seed_cabbage'),2);
    assert(!call(d,command('restock')).changed);assert.equal(game.count(d,'seed_cabbage'),2);
  });
  check('SQL failure rolls back both account funds and inventory without marking the request complete',()=>{
    const beforeCoins=coins(a),beforeSeeds=game.count(a,'seed_cabbage');
    store.db.exec("create trigger farm_test_abort before update of bag on accounts begin select raise(abort,'test rollback'); end;");
    const request=command('buy',{crop:'cabbage',quantity:2});
    const warn=console.warn;console.warn=()=>{};
    try{assert(!call(a,request,seeds).changed);}finally{console.warn=warn;store.db.exec('drop trigger farm_test_abort');}
    assert.equal(coins(a),beforeCoins);assert.equal(game.count(a,'seed_cabbage'),beforeSeeds);
    assert(call(a,request,seeds).changed);assert.equal(coins(a),beforeCoins-2);
  });
  check('plots, permanent upgrades, request receipts and steal history survive actual database reopening',()=>{
    const beforePersonal=farm.personal(a),beforePlots=farm.view(a,a).plots;
    const receipt=command('buy',{crop:'cabbage',quantity:1});assert(call(a,receipt,seeds).changed);
    const balance=coins(a),stock=game.count(a,'seed_cabbage');
    store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);farm=new Farming(store.db,game,()=>now);
    assert.deepEqual(farm.personal(a),beforePersonal);assert.deepEqual(farm.view(a,a).plots,beforePlots);
    assert(!call(a,receipt,seeds).changed);assert.equal(coins(a),balance);assert.equal(game.count(a,'seed_cabbage'),stock);
    assert(farm.view(b,f).visitorRemaining<2);
  });
  console.log(`${checks} farming groups passed`);
}finally{
  store.db.close();
  for(const name of ['test.db','test.db-shm','test.db-wal']){const p=join(dir,name);if(existsSync(p))unlinkSync(p);}
  if(existsSync(photos))rmdirSync(photos);rmdirSync(dir);
}

function DAY_MS(){return 86_400_000;}
