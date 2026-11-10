import type {DormGardenPotView} from './garden';
import {farmIsByproductFacility} from './farmByproducts';
import {farmFacilityCells} from './farmFacilityFootprint';
import type {FarmTruffleState} from './farmTruffleForaging';
import {farmPlantRequiresWater} from './farmPlantRules';
import {FARM_DECORATIONS,FARM_FLOORING,farmIsHatItem,type FarmDecoration,type FarmFlooring} from './farmDecorations';
import {farmIsResourceFacility} from './farmResources';
import {FARM_PLANT_BY_ID} from './farmSeedGroups';
import {farmScarecrowVariant} from './farmScarecrows';
import type {FarmWoodTree} from './farmWoodland';
import {FARM_WOOD_TREES,farmWoodSharedCycle} from './farmSpecialWoodlandCatalog';
import type {FarmSpecialWoodlandState} from './farmSpecialWoodland';
import {farmSoilWet} from './farmFertilizers';
import {FARM_FERTILIZERS,farmIsChest,farmIsMachine,farmMachineInputPlan,farmStorageCapacity,type FarmFacility,type FarmStack} from './farmProgression';
import {FARM_MILL,type FarmMillState} from './farmMill';
import {FARM_ORCHARD_RULES} from './farmOrchard';
import {farmCalendar,farmCellSpace,farmDeviceCoverage,farmLiveTrellis,farmStage,type FarmView,type FarmPlot} from './farming';
import {farmRiceIrrigated} from './farmPaddy';
import {farmRestorationCell} from './farmRestoration';
import {farmGreenhouseExteriorCell,type FarmSpace} from './farmProgression';
import type {FarmTeaView} from './farmTea';
import {farmGiantCells,type FarmGiantView} from './farmGiants';

export const FARM_STATS_RULES={minRequestMs:500,refreshMs:10_000} as const;
export type FarmStatsMsg={t:'farmStats';op:'state';rid:string};
export interface FarmSpaceStats {
 space:FarmSpace;
 protection:{normal:number;rare:number;deluxe:number;protectedCrops:number;unprotectedCrops:number;scaredCount:number};
 woodland:{total:number;growing:number;blocked:number;mature:number;fertilized:number;readyPrune:number;tappers:number;tappersReady:number;mossReadyTrees:number;mossUnits:number;seedReadyTrees:number;seedUnits:number;specialReadyTrees:number;specialYieldUnits:number;naturalSeedingEnabled:boolean;nextSeedingAt:number|null};
 giants:{total:number;occupiedCells:number;yieldUnits:number};
 plots:{tilled:number;empty:number;sowableEmpty:number;growing:number;ready:number;withered:number;dryGrowing:number;trellis:number};
 pots:{total:number;empty:number;growing:number;ready:number;withered:number;dryGrowing:number;teaHosts:number};
 trees:{total:number;growing:number;blocked:number;fruiting:number;outOfSeason:number;full:number;readyTrees:number;fruitUnits:number};
 tea:{total:number;ground:number;potted:number;growing:number;resting:number;producing:number;full:number;readyBushes:number;leafUnits:number};
 machines:{total:number;idle:number;working:number;ready:number};
 resources:{total:number;empty:number;waiting:number;working:number;ready:number;samples:number};
 decorations:{total:number;fences:number;gates:number;openGates:number;lamps:number;flooring:number;hats:number};
 bees:{total:number;working:number;ready:number;winter:number;indoors:number};
 storage:{chests:number;usedSlots:number;totalSlots:number};
 hoppers:{total:number;usedSlots:number;totalSlots:number;noMachine:number;waitingOutput:number;machineWorking:number;readyToFeed:number;needsInput:number};
 devices:{sprinklers:number;scarecrows:number;enrichers:number;emptyEnrichers:number;enricherUnits:number};
}
export interface FarmMillStats {
 inputUsedSlots:number;inputSlots:number;outputUsedSlots:number;outputSlots:number;
 state:'idle'|'working'|'awaitingOutputSpace';readyAt:number|null;
 inputUnits:number;outputUnits:number;batchInputUnits:number;batchOutputUnits:number;
}
export const FARM_STOCK_LOCATIONS=['bag','chests','hoppers','enrichers','machineReady','millInput','millOutput','processingInput','plannedOutput','deviceSamples','decorations','treeReady','harvesterOutput'] as const;
export type FarmStockLocation=typeof FARM_STOCK_LOCATIONS[number];
/** processingInput is already committed; plannedOutput is not stock. Never sum these into usable inventory. */
export type FarmStockRow={item:string}&Record<FarmStockLocation,number>;
export interface FarmStatsState {
 harvesters?:{stations:number;enabled:number;energy:number;outputSlots:number;outputUnits:number};
 t:'farmStats';scope:'own';acct:number|null;rid:string;at:number;available:boolean;reason?:string;retryAfterMs?:number;
 revision:number|null;greenhouseOwned:boolean;spaces:{field:FarmSpaceStats|null;greenhouse:FarmSpaceStats|null};
 dorm?:{pots:number;empty:number;growing:number;ready:number;withered:number;dryGrowing:number;teaHosts:number;leafUnits:number;unavailable:number;readySources:{potId:string;kind:'crop'|'tea';item:string;count?:number}[]};
 mill:FarmMillStats|null;stock:FarmStockRow[];nextChangeAt:number|null;
}
/** Server-internal owner snapshot. No client packet can provide one of these. */
export type FarmStatsFarmSnapshot=Required<Pick<FarmView,'plots'|'devices'|'facilities'|'debris'|'trees'|'pots'|'tea'>>&{
 harvester?:import('./farmHarvester').FarmHarvesterState;dormPots?:DormGardenPotView[];revision:number;greenhouseOwned:boolean;restorationReserved:boolean;giants?:FarmGiantView[];woodTrees?:FarmWoodTree[];decorations?:FarmDecoration[];flooring?:FarmFlooring[];specialWoodland?:FarmSpecialWoodlandState;truffle?:FarmTruffleState;
};
export interface FarmStatsSource extends FarmStatsFarmSnapshot {bag:Record<string,number>;mill:FarmMillState}
const count=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0?n:0;
const used=(slots:readonly (FarmStack|null)[])=>slots.filter(s=>s&&count(s.count)>0).length;
const units=(slots:readonly (FarmStack|null)[])=>slots.reduce((n,s)=>n+(s?count(s.count):0),0);
const at=(p:{c:number;r:number})=>`${p.c},${p.r}`;
function emptySpace(space:FarmSpace):FarmSpaceStats{return {
 space,protection:{normal:0,rare:0,deluxe:0,protectedCrops:0,unprotectedCrops:0,scaredCount:0},woodland:{total:0,growing:0,blocked:0,mature:0,fertilized:0,readyPrune:0,tappers:0,tappersReady:0,mossReadyTrees:0,mossUnits:0,seedReadyTrees:0,seedUnits:0,specialReadyTrees:0,specialYieldUnits:0,naturalSeedingEnabled:false,nextSeedingAt:null},giants:{total:0,occupiedCells:0,yieldUnits:0},plots:{tilled:0,empty:0,sowableEmpty:0,growing:0,ready:0,withered:0,dryGrowing:0,trellis:0},
 pots:{total:0,empty:0,growing:0,ready:0,withered:0,dryGrowing:0,teaHosts:0},
 trees:{total:0,growing:0,blocked:0,fruiting:0,outOfSeason:0,full:0,readyTrees:0,fruitUnits:0},
 tea:{total:0,ground:0,potted:0,growing:0,resting:0,producing:0,full:0,readyBushes:0,leafUnits:0},
 machines:{total:0,idle:0,working:0,ready:0},resources:{total:0,empty:0,waiting:0,working:0,ready:0,samples:0},decorations:{total:0,fences:0,gates:0,openGates:0,lamps:0,flooring:0,hats:0},bees:{total:0,working:0,ready:0,winter:0,indoors:0},
 storage:{chests:0,usedSlots:0,totalSlots:0},hoppers:{total:0,usedSlots:0,totalSlots:0,noMachine:0,waitingOutput:0,machineWorking:0,readyToFeed:0,needsInput:0},
 devices:{sprinklers:0,scarecrows:0,enrichers:0,emptyEnrichers:0,enricherUnits:0},
};}
export function farmStatsUnavailable(acct:number|null,rid:string,now:number,reason:string,retryAfterMs?:number):FarmStatsState{
 return {t:'farmStats',scope:'own',acct,rid,at:now,available:false,reason,...(retryAfterMs!==undefined?{retryAfterMs}:{}),revision:null,greenhouseOwned:false,spaces:{field:null,greenhouse:null},mill:null,stock:[],nextChangeAt:null};
}
export function farmStatsHopperStatus(hopper:FarmFacility,facilities:readonly FarmFacility[],now:number):keyof Pick<FarmSpaceStats['hoppers'],'noMachine'|'waitingOutput'|'machineWorking'|'readyToFeed'|'needsInput'>{
 const machine=facilities.find(f=>f.c===hopper.c&&f.r===hopper.r+1&&farmCellSpace(f.c,f.r)===farmCellSpace(hopper.c,hopper.r));
 if(!machine||!farmIsMachine(machine.kind))return 'noMachine';
 if(machine.job)return machine.job.readyAt<=now?'waitingOutput':'machineWorking';
 const stock:Record<string,number>={};for(const slot of hopper.slots??[])if(slot)stock[slot.item]=(stock[slot.item]??0)+count(slot.count);
 for(const slot of hopper.slots??[])if(slot&&farmMachineInputPlan(machine.kind,stock,undefined,slot.item))return 'readyToFeed';
 return 'needsInput';
}

/** Pure aggregation over one settled snapshot: no inventory, production or gameplay mutations. */
export function farmStatsSummary(source:FarmStatsSource,acct:number,rid:string,now:number):FarmStatsState{
 const spaces={field:emptySpace('field'),greenhouse:source.greenhouseOwned?emptySpace('greenhouse'):null},rows=new Map<string,FarmStockRow>();
 const calendar=farmCalendar(now);let nextChangeAt:number|null=calendar.nextDayAt;
 const next=(value:number|null|undefined)=>{if(value&&Number.isFinite(value)&&value>now&&(nextChangeAt===null||value<nextChangeAt))nextChangeAt=value;};
 const spaceFor=(p:{c:number;r:number})=>{const key=farmCellSpace(p.c,p.r);return key?spaces[key]:null;};
 const add=(item:string,n:number,where:FarmStockLocation)=>{if(!count(n)||typeof item!=='string'||!item)return;let row=rows.get(item);if(!row){row={item,...Object.fromEntries(FARM_STOCK_LOCATIONS.map(k=>[k,0]))} as FarmStockRow;rows.set(item,row);}row[where]+=n;};
 const addSlots=(slots:readonly (FarmStack|null)[],where:FarmStockLocation)=>{for(const s of slots)if(s)add(s.item,s.count,where);};
 const occupied=new Set([...source.devices,...source.facilities.flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))),...source.trees,...source.pots,...source.tea,...source.debris,...(source.woodTrees??[]),...(source.decorations??[]),...(source.flooring??[])].map(at));
 for(const g of source.giants??[]){spaces.field.giants.total++;spaces.field.giants.occupiedCells+=9;spaces.field.giants.yieldUnits+=g.yieldCount??0;for(const[c,r]of farmGiantCells(g))occupied.add(`${c},${r}`);}
 const cropState=(p:FarmPlot)=>p.witheredAt?'withered':farmStage(p,now)===4?'ready':'growing';
 const wet=(p:FarmPlot,space:FarmSpace,pot:boolean)=>farmSoilWet(p,now)||space==='field'&&calendar.weather==='rain'||!pot&&p.crop==='rice'&&farmRiceIrrigated(p.c,p.r);
 for(const p of source.plots){const s=spaceFor(p);if(!s)continue;s.plots.tilled++;
  if(!p.crop){s.plots.empty++;if(!occupied.has(at(p))&&!(s.space==='field'&&((source.greenhouseOwned&&farmGreenhouseExteriorCell(p.c,p.r))||(source.restorationReserved&&farmRestorationCell(p.c,p.r)))))s.plots.sowableEmpty++;continue;}
  const status=cropState(p);s.plots[status]++;if(status==='growing'&&farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop],{space:s.space,medium:'ground',c:p.c,r:p.r})&&!wet(p,s.space,false))s.plots.dryGrowing++;if(farmLiveTrellis(p))s.plots.trellis++;next(p.readyAt);if(status==='growing')next(p.moistUntil);
 }
 const addTea=(t:FarmTeaView,potted:boolean)=>{const s=spaceFor(t);if(!s)return;s.tea.total++;s.tea[potted?'potted':'ground']++;s.tea[t.status]++;if(t.leafCount>0){s.tea.readyBushes++;s.tea.leafUnits+=count(t.leafCount);}if(t.stage<4)next(t.matureAt);next(t.nextLeafAt);};
 for(const p of source.pots){const s=spaceFor(p);if(!s)continue;s.pots.total++;if(p.tea){s.pots.teaHosts++;addTea(p.tea,true);continue;}if(!p.crop?.crop){s.pots.empty++;continue;}
  const status=cropState(p.crop);s.pots[status]++;if(status==='growing'&&farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop.crop],{space:s.space,medium:'pot',c:p.c,r:p.r})&&!wet({...p.crop,moistUntil:p.moistUntil,retainsWater:p.retainsWater},s.space,true))s.pots.dryGrowing++;next(p.crop.readyAt);if(status==='growing')next(p.moistUntil);
 }
 for(const t of source.tea)if(!t.potId)addTea(t,false);
 for(const t of source.trees){const s=spaceFor(t);if(!s)continue;s.trees.total++;s.trees[t.status==='out_of_season'?'outOfSeason':t.status]++;if(t.fruitCount>0){s.trees.readyTrees++;s.trees.fruitUnits+=count(t.fruitCount);}next(t.nextFruitAt);next(t.nextQualityAt);if(t.status==='growing')next(t.matureExpectedAt??now+Math.max(1,(FARM_ORCHARD_RULES.matureMs-t.growthMs)/(t.growthRate??1)));}
 if(source.specialWoodland){spaces.field.woodland.naturalSeedingEnabled=source.specialWoodland.naturalSeeding.enabled;spaces.field.woodland.nextSeedingAt=source.specialWoodland.naturalSeeding.nextAt;next(source.specialWoodland.naturalSeeding.nextAt);}
 for(const t of source.woodTrees??[]){
  const s=spaceFor(t);if(!s)continue;s.woodland.total++;
  if(t.matureAt){s.woodland.mature++;if(FARM_WOOD_TREES[t.kind].manualTool==='axe'&&!t.tapper&&(t.materialReadyAt??0)<=now)s.woodland.readyPrune++;}else{s.woodland.growing++;if(t.blocked)s.woodland.blocked++;}
  if(t.fertilized)s.woodland.fertilized++;next(t.nextStageAt);next(t.materialReadyAt);
  if(t.moss?.ready){s.woodland.mossReadyTrees++;s.woodland.mossUnits+=t.moss.count;add('farm_moss',t.moss.count,'treeReady');}else if(t.moss){add('farm_moss',t.moss.count,'plannedOutput');next(t.moss.nextAt);}
  if(t.seedReady){s.woodland.seedReadyTrees++;s.woodland.seedUnits++;add(FARM_WOOD_TREES[t.kind].seed,1,'treeReady');}else if(t.seedCycleId){add(FARM_WOOD_TREES[t.kind].seed,1,'plannedOutput');next(t.seedReadyAt);}
  if(farmWoodSharedCycle(t.kind)&&t.specialCycle){const cycle=t.specialCycle,ready=cycle.readyAt<=now;if(ready){s.woodland.specialReadyTrees++;s.woodland.specialYieldUnits+=cycle.count;}add(cycle.output,cycle.count,ready?t.tapper?'machineReady':'treeReady':'plannedOutput');next(cycle.readyAt);if(t.tapper){s.woodland.tappers++;if(ready)s.woodland.tappersReady++;}}
  else if(t.tapper){s.woodland.tappers++;if(t.tapper.readyAt<=now){s.woodland.tappersReady++;add(t.tapper.output,t.tapper.count,'machineReady');}else{add(t.tapper.output,t.tapper.count,'plannedOutput');next(t.tapper.readyAt);}}
 }
 const protectedCells=new Set<string>();for(const d of source.devices)if(d.kind==='scarecrow'){const s=spaceFor(d);if(!s)continue;const v=farmScarecrowVariant(d);s.protection[v==='normal'?'normal':v==='deluxe'?'deluxe':'rare']++;s.protection.scaredCount+=count(d.scaredCount);if(s.space==='field')for(const[c,r]of farmDeviceCoverage(d))protectedCells.add(`${c},${r}`);}
 for(const p of source.plots)if(p.crop&&!FARM_PLANT_BY_ID[p.crop]?.birdImmune&&!p.witheredAt&&!p.tutorial&&farmCellSpace(p.c,p.r)==='field'){const s=spaces.field;s.protection[protectedCells.has(at(p))?'protectedCrops':'unprotectedCrops']++;}
 for(const d of source.decorations??[]){const s=spaceFor(d);if(!s)continue;s.decorations.total++;if(d.kind==='gate'){s.decorations.gates++;if(d.open)s.decorations.openGates++;}else if(d.kind.startsWith('lamp_'))s.decorations.lamps++;else s.decorations.fences++;add(FARM_DECORATIONS[d.kind].item,1,'decorations');}
 for(const f of source.flooring??[]){const s=spaceFor(f);if(!s)continue;s.decorations.flooring++;add(FARM_FLOORING[f.kind].item,1,'decorations');}
 for(const d of source.devices){const s=spaceFor(d);if(!s)continue;s.devices[d.kind==='scarecrow'?'scarecrows':'sprinklers']++;if(d.kind==='scarecrow'&&farmScarecrowVariant(d)==='rare_3'&&d.hat&&farmIsHatItem(d.hat)){s.decorations.hats++;add(d.hat,1,'decorations');}if(d.attachment==='enricher'){
  const n=count(d.fertilizerCount);s.devices.enrichers++;s.devices.enricherUnits+=n;if(!n)s.devices.emptyEnrichers++;if(d.fertilizer)add(FARM_FERTILIZERS[d.fertilizer].item,n,'enrichers');
 }}
 for(const f of source.facilities){const s=spaceFor(f);if(!s)continue;
  if(farmIsByproductFacility(f.kind)){const state=f.byproduct,b=state?.batch;s.machines.total++;if(!b)s.machines.idle++;else if(state?.status==='ready'){s.machines.ready++;for(const[item,n]of Object.entries(b.outputs))add(item,n,'machineReady');}else{s.machines.working++;for(const[item,n]of Object.entries(b.inputs))add(item,n,'processingInput');for(const[item,n]of Object.entries(b.outputs))add(item,n,'plannedOutput');next(b.readyAt);}
  }else if(f.kind==='heavy_furnace'){const state=f.furnace,b=state?.batch;s.machines.total++;if(!b)s.machines.idle++;else if(state?.status==='ready'){s.machines.ready++;add(b.output,b.count,'machineReady');}else{s.machines.working++;for(const[item,n]of Object.entries(b.inputs))add(item,n,'processingInput');add(b.output,b.count,'plannedOutput');next(b.readyAt);}
  }else if(f.kind==='magma_bed'){
   s.resources.total++;const bed=f.magmaBed;if(bed){s.resources[bed.status]++;const batch=bed.batch;if(batch){if(bed.status!=='ready')for(const[item,n]of Object.entries(batch.inputs))add(item,n,'processingInput');add(batch.output,batch.count,bed.status==='ready'?'machineReady':'plannedOutput');next(batch.readyAt);}}
  }else if(f.kind==='truffle_shelter'){
   s.resources.total++;const phase=source.truffle?.outing?.pig.phase;s.resources[!phase?'empty':phase==='ready'?'ready':phase==='waiting'?'waiting':'working']++;
  }else if(f.kind==='mushroom_log'){
   s.resources.total++;const log=f.mushroomLog;if(log){s.resources[log.status]++;if(log.status==='ready'&&log.product)add(log.product.item,log.product.count,'machineReady');next(log.nextChangeAt);next(log.readyAt);}
  }else if(farmIsResourceFacility(f.kind)){
   s.resources.total++;const resource=f.resource;if(resource){s.resources[resource.status]++;if(resource.sample){s.resources.samples++;add(resource.sample,1,'deviceSamples');}if(resource.status==='ready')add(resource.output,resource.count,'machineReady');else if(resource.status!=='empty')add(resource.output,resource.count,'plannedOutput');next(resource.nextChangeAt);next(resource.readyAt);}
  }else if(farmIsMachine(f.kind)){
   s.machines.total++;if(!f.job)s.machines.idle++;else if(f.job.readyAt<=now){s.machines.ready++;add(f.job.output,f.job.count,'machineReady');}
   else{s.machines.working++;add(f.job.input,f.job.inputCount??1,'processingInput');add(f.job.output,f.job.count,'plannedOutput');next(f.job.readyAt);}
  }else if(f.kind==='bee_house'){
   s.bees.total++;const bee=f.bee;if(bee){s.bees[bee.status]++;next(bee.readyAt);}else s.bees[s.space==='greenhouse'?'indoors':calendar.season==='winter'?'winter':'working']++;
  }else if(farmIsChest(f.kind)){s.storage.chests++;s.storage.usedSlots+=used(f.slots??[]);s.storage.totalSlots+=farmStorageCapacity(f.kind);addSlots(f.slots??[],'chests');}
  else if(f.kind==='hopper'){s.hoppers.total++;s.hoppers.usedSlots+=used(f.slots??[]);s.hoppers.totalSlots+=farmStorageCapacity(f.kind);s.hoppers[farmStatsHopperStatus(f,source.facilities,now)]++;addSlots(f.slots??[],'hoppers');}
 }
 for(const[item,n]of Object.entries(source.bag))add(item,n,'bag');
 const truffle=source.truffle?.outing,point=truffle?.points[truffle.index];if(point?.item&&point.status!=='collected')add(point.item,1,'treeReady');
 const mill=source.mill,batch=mill.batch;addSlots(mill.input,'millInput');addSlots(mill.output,'millOutput');
 if(batch){addSlots(batch.inputs,'processingInput');addSlots(batch.outputs,'plannedOutput');next(batch.readyAt);}
 const harvesters={stations:0,enabled:0,energy:0,outputSlots:0,outputUnits:0};
 for(const station of source.harvester?.stations??[]){harvesters.stations++;if(station.enabled)harvesters.enabled++;harvesters.energy+=station.energy;harvesters.outputSlots+=used(station.slots);harvesters.outputUnits+=units(station.slots);addSlots(station.slots,'harvesterOutput');}
 const dorm={pots:0,empty:0,growing:0,ready:0,withered:0,dryGrowing:0,teaHosts:0,leafUnits:0,unavailable:0,readySources:[] as {potId:string;kind:'crop'|'tea';item:string;count?:number}[]};
 for(const p of source.dormPots??[]){dorm.pots++;if(p.access==='anchor-unavailable')dorm.unavailable++;const crop=p.contents.crop,tea=p.contents.tea;
  if(tea){dorm.teaHosts++;dorm.leafUnits+=tea.leafCount;if(tea.leafCount)dorm.readySources.push({potId:p.id,kind:'tea',item:'farm_tea_leaf',count:tea.leafCount});next(tea.nextLeafAt);if(tea.stage<4)next(tea.matureAt);}
  else if(!crop?.crop)dorm.empty++;else{const ready=(crop.growthTargetMs??0)>0&&(crop.growthMs??0)>=(crop.growthTargetMs??0);if(crop.witheredAt)dorm.withered++;else if(ready){dorm.ready++;dorm.readySources.push({potId:p.id,kind:'crop',item:FARM_PLANT_BY_ID[crop.crop].item});}else{dorm.growing++;if(FARM_PLANT_BY_ID[crop.crop].waterRequirement!=='none'&&!farmSoilWet(crop,now))dorm.dryGrowing++;next(crop.readyAt);next(crop.moistUntil);}}
 }
 return {t:'farmStats',scope:'own',acct,rid,at:now,available:true,dorm,harvesters,revision:source.revision,greenhouseOwned:source.greenhouseOwned,spaces,
  mill:{inputUsedSlots:used(mill.input),inputSlots:FARM_MILL.inputSlots,outputUsedSlots:used(mill.output),outputSlots:FARM_MILL.outputSlots,state:!batch?'idle':batch.readyAt>now?'working':'awaitingOutputSpace',readyAt:batch?.readyAt??null,inputUnits:units(mill.input),outputUnits:units(mill.output),batchInputUnits:units(batch?.inputs??[]),batchOutputUnits:units(batch?.outputs??[])},
  stock:[...rows.values()].sort((a,b)=>a.item.localeCompare(b.item)),nextChangeAt};
}
