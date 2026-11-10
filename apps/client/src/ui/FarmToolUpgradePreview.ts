import {FARM_DEBRIS,FARM_ENCHANTMENTS,FARM_HOE_GRADES,FARM_TOOL_GRADE_NAMES,farmEnchantedFootprint,farmToolPower,farmWaterCapacity,type FarmEnchantment,type FarmUpgradeTool} from '@cziu/shared';
import {h} from './Sheet';
import './FarmToolUpgradePreview.css';

/** The forge compares existing tool rules; the upgrade transaction stays in FarmingUI. */
export function farmToolUpgradePreview(tool:FarmUpgradeTool,grade:number,effect:FarmEnchantment|null){
  const root=h('div.farm-upgrade-comparison',{'data-tool':tool}),area=tool==='hoe'||tool==='water';let shapeHeight=0;
  const sample=tool==='axe'?FARM_DEBRIS.branch:FARM_DEBRIS.stone;
  const tier=(level:number,next:boolean)=>{
    const block=h(`div.farm-upgrade-tier${next?'.farm-upgrade-next':''}`),name=FARM_TOOL_GRADE_NAMES[level];
    block.append(h('small',null,next?'升级后':'当前'));
    if(area){
      const charge=level===4&&effect==='reaching'?5:level,cells=farmEnchantedFootprint(24,24,3,charge,effect);
      const left=Math.min(...cells.map(p=>p[0])),right=Math.max(...cells.map(p=>p[0])),top=Math.min(...cells.map(p=>p[1])),bottom=Math.max(...cells.map(p=>p[1]));
      shapeHeight=Math.max(shapeHeight,(bottom-top+1)*16-2);
      const grid=h('div.farm-upgrade-grid',{role:'img','aria-label':`${name}最大蓄力范围，${cells.length}格`,style:`grid-template-columns:repeat(${right-left+1},14px)`});
      for(let r=top;r<=bottom;r++)for(let c=left;c<=right;c++)grid.append(h('i',{class:cells.some(([x,y])=>x===c&&y===r)?'on':'','aria-hidden':'true'}));
      block.append(h('div.farm-upgrade-shape',null,grid),h('b',null,`${cells.length} 格`));
      if(tool==='water')block.append(h('span',null,effect==='bottomless'?'活水 · 不耗水':`储水 ${farmWaterCapacity(level)}`));
    }else{
      const power=farmToolPower(tool,level+1,effect),meter=h('div.farm-upgrade-power',{'aria-hidden':'true'});
      for(let n=0;n<7;n++)meter.append(h('i',{class:n<power?'on':''}));
      block.append(meter,h('b',null,`${power} 点力度`),h('span',null,`${sample.name} ${Math.ceil(sample.hp/power)} 次`));
    }
    return block;
  };
  root.append(tier(grade,false));
  if(grade<FARM_HOE_GRADES.length-1)root.append(h('span.farm-upgrade-arrow',{'aria-hidden':'true'},'→'),tier(grade+1,true));
  if(effect&&!(tool==='water'&&effect==='bottomless'))root.append(h('small.farm-upgrade-effect',null,`已调校 · ${FARM_ENCHANTMENTS[effect].name}`));
  if(area)root.style.setProperty('--farm-upgrade-shape-height',`${shapeHeight}px`);
  return root;
}
