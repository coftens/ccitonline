import {
  FARM_FERTILIZERS, FARM_PLANT_BY_ID, farmCellSpace, farmCellValid,
  farmDecorationOccupied, farmFacilityContains, farmGreenhouseExteriorCell,
  farmPlantNaturallyIrrigated, farmPlantRequiresWater, farmSoilWet, farmStage,
  type FarmPlot, type FarmPotView, type FarmTeaView, type FarmView,
} from '@cziu/shared';

function soilWet(view:FarmView,plot:FarmPlot,now:number,pot?:FarmPotView){
  const context={space:view.space??'field',medium:pot?'pot':'ground',c:plot.c,r:plot.r} as const;
  return !plot.witheredAt&&farmPlantNaturallyIrrigated(plot.crop?FARM_PLANT_BY_ID[plot.crop]:null,context)
    ||view.space!=='greenhouse'&&view.calendar?.weather==='rain'
    ||farmSoilWet(pot??plot,now)||!pot&&plot.moistUntil===undefined&&!!plot.wateredAt;
}

/** Use the same accumulated growth and server prediction as the crop renderer. */
export function farmCropHoverText(plot:FarmPlot,view:FarmView,now:number,pot?:FarmPotView):string|null{
  const crop=plot.crop?FARM_PLANT_BY_ID[plot.crop]:null;if(!crop)return null;
  const name=crop.name+(pot?'盆栽':'');
  if(plot.witheredAt)return `${name}\n已枯萎`;
  const stage=farmStage(plot,now),target=Math.max(1,plot.growthTargetMs??(plot.readyAt-plot.wateredAt));
  const grown=plot.growthMs!==undefined
    ?plot.readyAt>0?Math.max(plot.growthMs,target-Math.max(0,plot.readyAt-now)):plot.growthMs
    :plot.readyAt>0?target-Math.max(0,plot.readyAt-now):0;
  const percent=stage===4?100:Math.max(0,Math.min(99,Math.floor(grown/target*100)));
  const context={space:view.space??'field',medium:pot?'pot':'ground',c:plot.c,r:plot.r} as const;
  const paused=farmPlantRequiresWater(crop,context)&&!soilWet(view,plot,now,pot);
  const status=stage===4?'可采收':paused?'缺水 · 生长暂停'
    :`${plot.harvestCount&&crop.regrowMinutes?'再生中':'生长中'} · 约 ${Math.max(1,Math.ceil((target-grown)/60000))} 分钟`;
  return `${name} · 成熟度 ${percent}%\n${status}`;
}

export function farmTeaHoverText(tea:FarmTeaView,now:number):string{
  const percent=tea.status==='growing'?Math.max(0,Math.min(99,Math.floor((now-tea.plantedAt)/Math.max(1,tea.matureAt-tea.plantedAt)*100))):100;
  return `茶丛 · 成熟度 ${percent}%\n${tea.leafCount>0?`嫩叶 ${tea.leafCount}`:tea.status==='growing'?'生长中 · 免浇水':'已成株 · 休养中'}`;
}

export function farmPotHoverText(pot:FarmPotView,view:FarmView,now:number):string|null{
  if(pot.tea)return farmTeaHoverText(pot.tea,now);
  if(pot.crop)return farmCropHoverText(pot.crop,view,now,pot);
  return `盆土 · ${farmSoilWet(pot,now)?'湿润':'干燥'}\n${pot.fertilizer?FARM_FERTILIZERS[pot.fertilizer].name:'未施肥'}`;
}

export function farmSoilHoverText(view:FarmView,c:number,r:number,now:number):string|null{
  if(!farmCellValid(c,r)||farmCellSpace(c,r)!==(view.space??'field'))return null;
  if(view.space!=='greenhouse'&&(view.tools.greenhouseOwned||view.restoration?.reserved)&&farmGreenhouseExteriorCell(c,r))return null;
  if(view.facilities?.some(f=>farmFacilityContains(f,c,r))||view.devices?.some(d=>d.c===c&&d.r===r)
    ||view.trees?.some(t=>t.c===c&&t.r===r)||view.woodTrees?.some(t=>t.c===c&&t.r===r)
    ||view.pots?.some(p=>p.c===c&&p.r===r)||view.tea?.some(t=>t.c===c&&t.r===r)
    ||view.debris?.some(d=>d.c===c&&d.r===r)||farmDecorationOccupied(view,c,r))return null;
  const plot=view.plots.find(p=>p.c===c&&p.r===r);if(!plot)return '未开垦土地';
  const fertilizer=plot.fertilizer??(plot.fertilized?'speed':null);
  return `耕地 · ${soilWet(view,plot,now)?'湿润':'干燥'}\n${fertilizer?FARM_FERTILIZERS[fertilizer].name:'未施肥'}`;
}
