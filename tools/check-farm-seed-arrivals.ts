import assert from 'node:assert/strict';
import {FarmSeedArrivals} from '../apps/client/src/world/farmSeedArrivals.ts';
import type {FarmView,FarmWoodTree} from '../packages/shared/src/index.ts';

const now=100000,checks:{name:string;passed:boolean}[]=[];
const tree=(id:string,extra:Partial<FarmWoodTree>={}):FarmWoodTree=>({id,kind:'oak',c:10,r:10,plantedAt:now,growthMs:0,lastAt:now,stage:0,fertilized:false,blocked:false,matureAt:null,matureExpectedAt:null,nextStageAt:null,...extra});
const view=(woodTrees:FarmWoodTree[],extra:Partial<FarmView>={}):FarmView=>({owner:1,mine:true,space:'field',now,woodTrees,...extra} as FarmView);
function check(name:string,run:()=>void){run();checks.push({name,passed:true});}
function loaded(at=now){const tracker=new FarmSeedArrivals();tracker.observe(view([],{now:at}));tracker.markRendered();return tracker;}
check('first snapshot and pre-render snapshot establish baseline',()=>{const t=new FarmSeedArrivals();assert.deepEqual(t.observe(view([tree('a')])),[]);assert.deepEqual(t.observe(view([tree('a'),tree('b')])),[]);t.markRendered();assert.deepEqual(t.observe(view([tree('a'),tree('b')])),[]);});
check('only seed-stage new IDs within the 65-second delivery window play',()=>{const t=loaded(now-66000);const found=t.observe(view([tree('fresh'),tree('edge',{plantedAt:now-65000}),tree('old',{plantedAt:now-65001}),tree('future',{plantedAt:now+1}),tree('young',{stage:1}),tree('mature',{matureAt:now})]));assert.deepEqual(found.map(v=>v.id),['fresh','edge']);});
check('18-second and full 60-second broadcast delay retain arrival feedback',()=>{for(const delay of [18000,60000]){const t=loaded(now-delay-1000);assert.equal(t.observe(view([tree('delayed',{plantedAt:now-delay})])).length,1);}});
check('a new ID older than the previous snapshot does not replay history',()=>{const t=loaded(now-18000);assert.equal(t.observe(view([tree('history',{plantedAt:now-18001})])).length,0);});
check('planting exactly at the previous snapshot remains eligible',()=>{const t=loaded(now-60000);assert.equal(t.observe(view([tree('boundary',{plantedAt:now-60000})])).length,1);});
check('65-second cap still rejects a long stale gap',()=>{const t=loaded(now-70000);assert.equal(t.observe(view([tree('expired',{plantedAt:now-65001})])).length,0);});
check('same snapshot and same ID transplant never replay',()=>{const t=loaded();assert.equal(t.observe(view([tree('a')])).length,1);assert.equal(t.observe(view([tree('a')])).length,0);assert.equal(t.observe(view([tree('a',{c:12})])).length,0);});
check('removed and reappearing recent ID stays seen',()=>{const t=loaded();t.observe(view([tree('a')]));t.observe(view([]));assert.equal(t.observe(view([tree('a')])).length,0);});
check('one snapshot is capped at two and overflow is not deferred',()=>{const t=loaded(),v=view([tree('a'),tree('b'),tree('c')]);assert.equal(t.observe(v).length,2);assert.equal(t.observe(v).length,0);});
check('different owner and owner/visitor identity establish baseline',()=>{const t=loaded();assert.equal(t.observe(view([tree('a')],{owner:2})).length,0);t.markRendered();assert.equal(t.observe(view([tree('a'),tree('b')],{owner:2,mine:false})).length,0);});
check('visitor continuity allows appearance only',()=>{const t=new FarmSeedArrivals();t.observe(view([],{mine:false}));t.markRendered();assert.deepEqual(t.observe(view([tree('a')],{mine:false})).map(v=>v.id),['a']);});
check('null, greenhouse, and explicit reconnect reset suppress first replay',()=>{for(const boundary of ['null','greenhouse','reconnect']){const t=loaded();if(boundary==='null')t.observe(null);else if(boundary==='greenhouse')t.observe(view([],{space:'greenhouse'}));else t.reset();assert.equal(t.observe(view([tree('a')])).length,0);}});
check('clock rollback suppresses replay',()=>{const t=loaded();assert.equal(t.observe(view([tree('a',{plantedAt:now-1})],{now:now-1})).length,0);});
console.log(JSON.stringify({passed:true,count:checks.length,checks},null,2));
