/** Read-only hover presentation: accumulated growth, stopped water clocks and separate pot soil. */
import assert from 'node:assert/strict';
import {farmCalendar,FARM_ENTRANCE_WELL,FARM_AREA,farmSceneBlocker,farmSceneRoute,type FarmPlot,type FarmView,type FarmPotView} from '@cziu/shared';
import {farmCropHoverText,farmPotHoverText,farmSoilHoverText} from '../../apps/client/src/ui/FarmHover';

const now=Date.UTC(2026,10,6,12),plot:FarmPlot={c:50,r:47,crop:'cabbage',plantedAt:now-1800000,wateredAt:now-300000,readyAt:now+600000,cycle:'fixture',stolen:0,growthMs:600000,growthTargetMs:1200000,moistUntil:now+3600000};
const view:FarmView={owner:1,ownerName:'悬停检查',mine:true,now,revision:1,space:'field',plots:[plot],tools:{claimed:true,hoe:0,water:0,waterLeft:40,harvests:0},open:false,visitorRemaining:0,calendar:{...farmCalendar(now),weather:'sun'}};
const check=(name:string,test:()=>void)=>{test();console.log('PASS '+name);};
check('wet server prediction advances percentage without using plantedAt',()=>{
  assert.match(farmCropHoverText(plot,view,now)!,/成熟度 50%/);
  assert.match(farmCropHoverText(plot,view,now+300000)!,/成熟度 75%/);
  assert.match(farmCropHoverText({...plot,readyAt:now-1},view,now)!,/成熟度 100%\n可采收/);
});
check('dry growth stays frozen and never shows a ticking completion estimate',()=>{
  const dry={...plot,readyAt:0,moistUntil:now-1};
  assert.match(farmCropHoverText(dry,view,now)!,/成熟度 50%\n缺水 · 生长暂停/);
  assert.equal(farmCropHoverText(dry,view,now+1800000),farmCropHoverText(dry,view,now));
});
check('regrowth, withering and naturally watered plants keep distinct states',()=>{
  assert.match(farmCropHoverText({...plot,crop:'tomato',harvestCount:1},view,now)!,/再生中/);
  assert.match(farmCropHoverText({...plot,witheredAt:now-1},view,now)!,/已枯萎/);
  assert.match(farmCropHoverText({...plot,crop:'fiber',readyAt:0,moistUntil:0},view,now)!,/生长中/);
  assert.match(farmCropHoverText({...plot,crop:'rice',c:8,r:49,readyAt:0,moistUntil:0},view,now)!,/生长中/);
});
check('soil has short wet/dry/fertilizer information and does not expose private facilities',()=>{
  assert.equal(farmSoilHoverText({...view,plots:[]},50,47,now),'未开垦土地');
  assert.equal(farmSoilHoverText({...view,plots:[{...plot,crop:null,fertilizer:'quality'}]},50,47,now),'耕地 · 湿润\n品质肥');
  assert.equal(farmSoilHoverText({...view,plots:[{...plot,crop:null,moistUntil:0}]},50,47,now),'耕地 · 干燥\n未施肥');
  assert.equal(farmSoilHoverText({...view,devices:[{id:'device',kind:'sprinkler',c:50,r:47}]},50,47,now),null);
  assert.equal(farmSoilHoverText(view,50,50,now),null);
});
check('pot water remains independent of field channel and underlying soil',()=>{
  const pot:FarmPotView={id:'pot',revision:1,c:8,r:49,plantId:'plant',crop:{...plot,crop:'rice',c:8,r:49,readyAt:0},fertilizer:null,moistUntil:0,tea:null};
  assert.match(farmPotHoverText(pot,view,now)!,/盆栽 · 成熟度 50%\n缺水/);
  assert.equal(farmPotHoverText({...pot,crop:null},view,now),'盆土 · 干燥\n未施肥');
  assert.match(farmPotHoverText({...pot,fertilizer:'retaining_deluxe',retainsWater:true},view,now)!,/生长中/);
});
check('moved well art clears crops and its stand remains reachable on existing collision geometry',()=>{
  assert(FARM_ENTRANCE_WELL.y-80/16>FARM_AREA.y+FARM_AREA.rows*FARM_AREA.cell);
  const geometry={...view,plots:[]},blocker=farmSceneBlocker(geometry),route=farmSceneRoute(geometry,FARM_AREA.arrival,FARM_ENTRANCE_WELL.stand);
  assert(!blocker.circleBlocked(FARM_ENTRANCE_WELL.stand.x,FARM_ENTRANCE_WELL.stand.y,.3));assert(route);
  for(let i=1;i<route.length;i++)assert(blocker.segmentFree({x:route[i-1][0],y:route[i-1][1]},{x:route[i][0],y:route[i][1]}));
});
console.log('6 farm hover and well groups passed');
