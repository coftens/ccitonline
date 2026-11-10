import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,writeFileSync} from 'node:fs';
import {FarmingOrchard} from '../../apps/server/src/farmingOrchard';
import {FARM_EPOCH,FARM_DAY_MS,FARM_FRUIT_TREES,FARM_SAPLING_QUALITIES,farmSaplingMultiplier} from '../../packages/shared/src/index';
const HOUR=3600000,DAY=FARM_DAY_MS,db=new DatabaseSync(':memory:');
// The independent probe calls only orchard projection/advance. Inventory methods are deliberately absent.
const orchard=new FarmingOrchard(db,{} as never);
const insert=db.prepare('insert into farm_trees(owner,id,kind,c,r,growth_ms,last_at,mature_at,blocked,fruit_count,fruit_progress_ms,sapling_quality,quality_age_ms) values(?,?,?,?,?,?,?,?,?,?,?,?,?)');
let seq=0;const results:{kind:string;quality:string;space:string;scenario:string}[]=[];
try{
 for(const kind of Object.keys(FARM_FRUIT_TREES))for(const quality of FARM_SAPLING_QUALITIES)for(const space of ['field','greenhouse'])for(const scenario of ['young','partial','blocked','mature','full']){
  const c=space==='field'?20:98,r=space==='field'?20:3,rate=farmSaplingMultiplier(quality),start=FARM_EPOCH+7*DAY-2*HOUR+1,owner=++seq;
  const mature=scenario==='mature'||scenario==='full',growth=mature?6*HOUR:scenario==='partial'?HOUR+7:0,matureAt=mature?start-HOUR:0,count=scenario==='full'?3:mature?1:0,fruitProgress=mature&&count<3?HOUR-13:0,age=mature?28*DAY-17:0;
  for(const [id,n]of [['one',0],['parts',1]] as const)insert.run(owner+n*1000,id+seq,kind,c,r,growth,start,matureAt,scenario==='blocked'?1:0,count,fruitProgress,quality,age);
  const duration=43*DAY+3*HOUR+11,end=start+duration;
  orchard.advance(owner,end);
  let cursor=start,seed=owner;
  while(cursor<end){seed=(Math.imul(seed,1664525)+1013904223)>>>0;cursor=Math.min(end,cursor+1+seed%(9*HOUR));orchard.advance(owner+1000,cursor);}
  const one=orchard.list(owner,end)[0],parts=orchard.list(owner+1000,end)[0];
  assert.deepEqual({...parts,id:one.id},one,`${kind}/${quality}/${space}/${scenario}: repeated reads alter result`);
  assert.equal(one.qualityAgeMs,scenario==='blocked'?0:mature?age+duration*rate:(duration-Math.ceil((6*HOUR-growth)/rate))*rate);
  const before=orchard.list(owner,end)[0];orchard.advance(owner,end-DAY);assert.deepEqual(orchard.list(owner,end-DAY)[0],before,'backward read regresses state');
  orchard.advance(owner,end);assert.deepEqual(orchard.list(owner,end)[0],before,'same timestamp repeats growth');
  results.push({kind,quality,space,scenario});
 }
 mkdirSync('output/farming-special-woodland-20261109',{recursive:true});
 writeFileSync('output/farming-special-woodland-20261109/quality-sapling-partition-audit.json',JSON.stringify({passed:true,matrices:results.length,results,limitations:['Independent in-memory SQLite projection audit using explicit fixture rows and elapsed clock, not real UI, inventory or natural waiting.','Compares one late settlement with many irregular settlements across seasonal and maturity boundaries; current combined production source.']},null,2));
 console.log(`PASS ${results.length} independently partitioned quality-sapling scenarios`);
}finally{db.close();}
