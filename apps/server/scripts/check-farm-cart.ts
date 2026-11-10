/**
 * 手推丰收车 against the real farm handler: isolated SQLite, controlled clock, disposable accounts. The cart adds no
 * server code; these checks pin down that the requests it sends are exactly ordinary hand harvests and nothing more.
 */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FARM_AREA,FARM_CART_RULES as RULES,FARM_CROP_BY_ID,FARM_EPOCH,farmCartAtHome,farmCartBaskets,farmCartPickable,farmCartPoint,farmCartSideCells,farmCartUnlocked,farmCellAt,farmCellCenter,farmCropVariants,
  type CampusMeta,type FarmMsg,type FarmPlot} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-cart-')),file=join(dir,'test.db');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let now=FARM_EPOCH+3_600_000,sequence=0,groups=0;
const store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),farm=new Farming(store.db,game,()=>now);
const gate:Pos={...FARM_AREA.gate,b:null};
const rid=()=>`cart_check_${++sequence}`;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const cabbages=(acct:number)=>farmCropVariants('crop_cabbage').reduce((n,id)=>n+(bag(acct)[id]??0),0);
const plotRow=(acct:number,c:number,r:number)=>store.db.prepare('select crop from farm_plots where owner=? and c=? and r=?').get(acct,c,r) as {crop:string|null}|undefined;
const account=()=>{
  const n=++sequence,result=store.register(`cart_${n}`,randomUUID(),`推车${n}`,'');if(typeof result==='string')throw Error(result);
  const acct=result.account.id;assert(farm.handle(acct,{t:'farm',op:'claim',rid:rid()} as FarmMsg,gate,null).changed);
  store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);
  store.db.prepare('update accounts set bag=? where id=?').run('{}',acct);return acct;
};
const plant=(acct:number,c:number,r:number,crop:string,ripe:boolean)=>store.db.prepare(
  'insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,growth_at,moist_until) values(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(acct,c,r,crop,now-3_600_000,now-3_600_000,ripe?now-1:now+3_600_000,randomUUID(),ripe?60_000:1_000,60_000,now-1,now+6*3_600_000);
/** The request the cart sends for one cell, from where the player stands. */
const pick=(acct:number,c:number,r:number,at:Pos,dirCode=3,id=rid())=>farm.handle(acct,{t:'farm',op:'act',tool:'harvest',c,r,dir:dirCode,rid:id} as FarmMsg,at,acct);
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
const PATH=47,ROWS=[46,48];

try{
  check('the side cells are the two across the direction of travel, never ahead or behind, never outside the field',()=>{
    const at=farmCellCenter(PATH,42);
    for(const d of [0,3])assert.deepEqual(farmCartSideCells(at.x,at.y,d).map(([c,r])=>`${c},${r}`).sort(),['46,42','48,42']);
    for(const d of [1,2])assert.deepEqual(farmCartSideCells(at.x,at.y,d).map(([c,r])=>`${c},${r}`).sort(),['47,41','47,43']);
    const corner=farmCellCenter(0,0),edge=farmCartSideCells(corner.x,corner.y,0);assert(edge.length<=1&&edge.every(([c,r])=>c>=0&&r>=0),'nothing outside the field');
    const point=farmCartPoint(200,190,3);assert.equal(point.y,190-RULES.ahead[3]);assert.equal(farmCartPoint(200,190,0).y,190+RULES.ahead[0]);
    assert(RULES.ahead[3]*16>=28,'pushed upward the cart clears a 28 px player');
  });

  check('only ripe, unwithered basket crops are pickable; scythe crops and growing ones are not',()=>{
    const base:FarmPlot={c:0,r:0,crop:'cabbage',plantedAt:0,wateredAt:0,readyAt:now-1,cycle:'x',stolen:0,growthMs:60_000,growthTargetMs:60_000};
    assert(farmCartPickable(base,now));
    assert(!farmCartPickable({...base,witheredAt:now-5},now));
    assert(!farmCartPickable({...base,readyAt:now+60_000,growthMs:1_000},now));
    assert(!farmCartPickable({...base,crop:'wheat'},now),'wheat is the scythe’s');assert.equal(FARM_CROP_BY_ID.wheat.harvestMethod,'scythe');
    assert(!farmCartPickable({...base,crop:null},now));assert(!farmCartPickable(undefined,now));
  });

  check('baskets, home and the unlock count are what the cart shows',()=>{
    assert.deepEqual([0,1,6,7,24,999].map(farmCartBaskets),[0,1,1,2,4,4]);
    assert(farmCartAtHome(RULES.home.x,RULES.home.y));assert(!farmCartAtHome(RULES.home.x-RULES.unloadReach-.1,RULES.home.y));
    assert(!farmCartUnlocked(RULES.unlockHarvests-1));assert(farmCartUnlocked(RULES.unlockHarvests));
    assert(RULES.gapMs>250,'slower than the server’s action cooldown');assert(RULES.sendReach<5,'inside the server’s tool reach');
  });

  check('pushed up a path at the cart’s pace, the real handler harvests every ripe side cell once and nothing else',()=>{
    const acct=account();
    for(const c of ROWS)for(let r=40;r<=45;r++)plant(acct,c,r,'cabbage',true);
    plant(acct,46,39,'cabbage',false);plant(acct,48,39,'wheat',true);plant(acct,PATH,43,'cabbage',true);
    const sent:string[]=[];
    for(let r=46;r>=38;r--){
      const me={...farmCellCenter(PATH,r),b:null as null},cart=farmCartPoint(me.x,me.y,3);
      for(const [c,row] of farmCartSideCells(cart.x,cart.y,3)){
        const p=(store.db.prepare('select crop,ready_at,growth_ms,growth_target_ms,withered_at from farm_plots where owner=? and c=? and r=?').get(acct,c,row) as {crop:string|null;ready_at:number;growth_ms:number;growth_target_ms:number;withered_at:number}|undefined);
        const fp:FarmPlot|undefined=p?{c,r:row,crop:p.crop,plantedAt:0,wateredAt:0,readyAt:p.ready_at,cycle:'',stolen:0,growthMs:p.growth_ms,growthTargetMs:p.growth_target_ms,witheredAt:p.withered_at}:undefined;
        if(!farmCartPickable(fp,now))continue;
        now+=RULES.gapMs;const result=pick(acct,c,row,me);assert(result.changed,`${c},${row}: ${result.toast}`);assert.match(result.toast??'',/收获/);sent.push(`${c},${row}`);
      }
      now+=200;
    }
    assert.equal(sent.length,12);assert.equal(new Set(sent).size,12);
    assert.equal(cabbages(acct),12*FARM_CROP_BY_ID.cabbage.yield);
    assert(plotRow(acct,46,39)?.crop,'unripe left');assert(plotRow(acct,48,39)?.crop,'wheat left');assert(plotRow(acct,PATH,43)?.crop,'the cell under the path is not a side cell');
  });

  check('asked too soon the server says so and changes nothing, which is why the cart waits longer than the cooldown',()=>{
    const acct=account();plant(acct,46,42,'cabbage',true);plant(acct,48,42,'cabbage',true);
    const me={...farmCellCenter(PATH,42),b:null as null};
    assert(pick(acct,46,42,me).changed);
    now+=100;const early=pick(acct,48,42,me);assert.equal(early.changed,undefined);assert.match(early.toast??'',/动作太快/);assert(plotRow(acct,48,42)?.crop);
    now+=RULES.gapMs;assert(pick(acct,48,42,me).changed);
  });

  check('the same request id twice harvests once; a cell already taken is refused without taking anything',()=>{
    const acct=account();plant(acct,46,42,'cabbage',true);const me={...farmCellCenter(PATH,42),b:null as null},id=rid();
    now+=RULES.gapMs;assert(pick(acct,46,42,me,3,id).changed);const once=cabbages(acct);
    now+=RULES.gapMs;const again=pick(acct,46,42,me,3,id);assert(!again.changed);assert.equal(cabbages(acct),once);
    now+=RULES.gapMs;const taken=pick(acct,46,42,me);assert(!taken.changed);assert.match(taken.toast??'',/还没有可收获/);assert.equal(cabbages(acct),once);
  });

  check('beyond the tool reach the server refuses, so the cart drops queued cells well before that',()=>{
    const acct=account();plant(acct,46,42,'cabbage',true);const far={...farmCellCenter(PATH,46),b:null as null},target=farmCellCenter(46,42);
    assert(Math.hypot(far.x-target.x,far.y-target.y)>5);
    now+=RULES.gapMs;const refused=pick(acct,46,42,far);assert(!refused.changed);assert.match(refused.toast??'',/走近一点/);assert(plotRow(acct,46,42)?.crop);
    const near={...farmCellCenter(PATH,43),b:null as null};assert(Math.hypot(near.x-target.x,near.y-target.y)<=RULES.sendReach);
  });

  check('in a stranger’s field the same request is refused and nothing moves; the cart only rolls in the owner’s field',()=>{
    const owner=account(),stranger=account();plant(owner,46,42,'cabbage',true);
    now+=RULES.gapMs;const result=farm.handle(stranger,{t:'farm',op:'act',tool:'harvest',c:46,r:42,dir:3,rid:rid()} as FarmMsg,{...farmCellCenter(PATH,42),b:null},owner);
    assert(!result.changed,result.toast);assert.equal(cabbages(stranger),0);assert(plotRow(owner,46,42)?.crop);
  });

  check('the home and the field it serves are where the scene puts them',()=>{
    const home=farmCellAt(RULES.home.x,RULES.home.y);assert(home.r>=50,'home is on the apron south of the field rows, not on a plot');
    assert(Math.hypot(RULES.home.x-FARM_AREA.gate.x,RULES.home.y-FARM_AREA.gate.y)>RULES.reach+1,'clear of the gate prompt');
  });

  console.log(`ALL PASS ${groups}`);
}finally{
  try{store.db.close();}catch{}
  rmSync(dir,{recursive:true,force:true});
}
