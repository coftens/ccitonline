import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {FARM_WOOD_TREES,type FarmWoodKind,type FarmWoodTree} from '@cziu/shared';
import {farmWoodVisual} from '../apps/client/src/world/farmWoodVisual';

const now=1_800_000_000_000,hour=3_600_000;
const tree=(kind:FarmWoodKind,patch:Partial<FarmWoodTree>={}):FarmWoodTree=>({id:kind,kind,c:20,r:10,plantedAt:now-12*hour,growthMs:FARM_WOOD_TREES[kind].growthMs,lastAt:now,stage:4,fertilized:false,blocked:false,matureAt:now-hour,matureExpectedAt:null,nextStageAt:null,...patch});
const moss=(progress=0,ready=false)=>({cycleId:'moss-1',progressMs:progress,lastAt:now,requiredMs:hour,ready,count:2 as const,rate:1 as const,nextAt:now+hour-progress});
const tapper={id:'bucket',kind:'heavy' as const,jobId:'job',output:'forage_purplemushroom',count:1,startedAt:now-hour,readyAt:now,status:'ready' as const};
const results:{name:string;passed:boolean}[]=[];
function check(name:string,run:()=>void){run();results.push({name,passed:true});}

check('mystic growth after six hours remains half-grown and shows six hours left',()=>{
 const view=farmWoodVisual(tree('mystic',{matureAt:null,stage:0,growthMs:6*hour}),now,true);
 assert.equal(view.stage,3);assert.equal(view.remainingMs,6*hour);assert.match(view.status,/360分钟/);
});
check('mushroom eight-hour progression differs from old six-hour trees',()=>{
 const view=farmWoodVisual(tree('mushroom',{matureAt:null,stage:0,growthMs:6*hour}),now,true);
 assert.equal(view.stage,3);assert.equal(view.remainingMs,2*hour);
 for(const kind of ['oak','maple','pine','mahogany'] as const)assert.equal(farmWoodVisual(tree(kind,{matureAt:null,growthMs:6*hour}),now,true).stage,4);
});
check('blocked and fertilized growth use the server-set progress rather than wall-clock age',()=>{
 const blocked=farmWoodVisual(tree('mystic',{matureAt:null,growthMs:hour,lastAt:now-hour,blocked:true}),now,true);
 assert.equal(blocked.growth,hour);assert.equal(blocked.status,'周围需留空');
 const fed=farmWoodVisual(tree('mystic',{matureAt:null,growthMs:hour,lastAt:now-hour,fertilized:true}),now,true);
 assert.equal(fed.growth,3*hour);assert.equal(fed.remainingMs,4.5*hour);
});
check('stored green-rain variant remains stable across a position change',()=>{
 const original=tree('green_rain',{variant:2});assert.equal(farmWoodVisual({...original,c:33,r:12},now,true).variant,2);
});
check('harvested moss clears, regrowth appears, and ready moss remains collectible',()=>{
 assert.equal(farmWoodVisual(tree('green_rain',{moss:moss()}),now,true).moss,'none');
 assert.equal(farmWoodVisual(tree('green_rain',{moss:moss(hour*.5)}),now,true).moss,'growing');
 const ready=farmWoodVisual(tree('green_rain',{moss:moss(hour,true)}),now,true);
 assert.equal(ready.moss,'ready');assert.match(ready.extra,/镰刀收苔/);
});
check('moss readiness projects the settled server multiplier without changing a batch',()=>{
 const view=farmWoodVisual(tree('oak',{moss:{...moss(hour*.5),lastAt:now-hour/3,rate:1.5}}),now,true);
 assert.equal(view.mossReady,true);
});
check('manual mushroom product uses the current purple batch and scythe instructions',()=>{
 const view=farmWoodVisual(tree('mushroom',{specialCycle:{cycleId:'cycle',sequence:4,output:'forage_purplemushroom',count:1,startedAt:now-hour,readyAt:now,mode:'manual'}}),now,true);
 assert.equal(view.product?.item,'forage_purplemushroom');assert.match(view.status,/镰刀采紫蘑菇/);assert.doesNotMatch(view.status,/斧头/);
});
check('a newly mounted fern bucket preserves its current manual two-unit output',()=>{
 const cycle={cycleId:'cycle',sequence:0,output:'forage_fiddlehead',count:2,startedAt:now-hour,readyAt:now,mode:'manual' as const};
 const view=farmWoodVisual(tree('fern',{tapper:{...tapper,output:cycle.output,count:2},specialCycle:cycle}),now,true);
 assert.equal(view.product?.count,2);assert.match(view.status,/采集器/);
});
check('working bucket does not show a ready product or allow the stored seed to imply shaking',()=>{
 const view=farmWoodVisual(tree('oak',{seedReady:true,seedReadyAt:now-hour,tapper:{...tapper,output:'farm_oak_resin',readyAt:now+hour,status:'working'}}),now,true);
 assert.equal(view.product,null);assert.doesNotMatch(view.extra,/轻摇/);
});
check('visitors see public appearances only, never products or countdowns from private fields',()=>{
 const view=farmWoodVisual(tree('mushroom',{tapper,tapperAppearance:{kind:'heavy',ready:true},specialCycle:{cycleId:'hidden',sequence:4,output:'forage_purplemushroom',count:1,startedAt:now-hour,readyAt:now,mode:'heavy'}}),now,false);
 assert.equal(view.product,null);assert.equal(view.status,'采集器已装满');assert.doesNotMatch(view.status,/紫|分钟/);
 assert.equal(farmWoodVisual(tree('green_rain',{moss:moss(hour,true),mossAppearance:{ready:false}}),now,false).moss,'none');
 assert.equal(farmWoodVisual(tree('green_rain',{mossAppearance:{ready:true}}),now,false).moss,'ready');
});
check('green-rain trees never render forbidden buckets even with a malformed stale job',()=>{
 const view=farmWoodVisual(tree('green_rain',{tapper,tapperAppearance:{kind:'heavy',ready:true}}),now,true);
 assert.equal(view.tapper,null);assert.equal(view.product,null);assert.doesNotMatch(view.status,/挂采集器/);
});
check('seed-ready hints require an eligible mature tree and preserve the exact seed identity',()=>{
 const view=farmWoodVisual(tree('fern',{seedReady:true,seedReadyAt:now}),now,true);assert.equal(view.product?.item,'farm_fern_tree_seed');assert.match(view.extra,/空手轻摇/);
 for(const kind of ['mushroom','mystic'] as const)assert.equal(farmWoodVisual(tree(kind,{seedReady:true,seedReadyAt:now}),now,true).product,null);
});

const dir=resolve('output/farming-special-woodland-20261109');mkdirSync(dir,{recursive:true});
const report={passed:true,groups:results.length,cases:results,limits:['Pure client presentation checks; does not validate Phaser placement, actual inventory transactions or real phones.']};
writeFileSync(resolve(dir,'wood-visual-logic.json'),`${JSON.stringify(report,null,2)}\n`);
console.log(JSON.stringify(report,null,2));
