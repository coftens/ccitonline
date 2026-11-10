import { FARM_PLANT_BY_ID,FARM_FERTILIZERS,farmStage,farmSoilWet,farmSoilRetainsWater,farmPlantRequiresWater,type FarmPotView,type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';
import { farmTeaSeason,farmTeaStatus } from './FarmTea';
import {farmActionSnapshot} from './FarmMaterialTrade';

interface PotHooks {
  pot():FarmPotView|undefined;
  mine():boolean;
  indoors():boolean;
  pending():boolean;
  mounted():boolean;
  online?():boolean;
  now():number;
  move():void;
  send(message:FarmMsg):void;
}

/** Container identity and planting identity keep an old confirmation away from a new crop. */
export function farmPotPopup(initial:FarmPotView,hooks:PotHooks):{root:HTMLElement;refresh:()=>void}{
  const title=h('b',null,'种植花盆'),status=h('p.farm-planter-status'),soil=h('p.farm-planter-soil'),detail=h('p.farm-planter-copy'),warning=h('p.farm-planter-warning');
  const root=h('section.farm-device-popup.farm-planter-popup',{'aria-label':'种植花盆'},
    h('div.farm-device-heading',null,itemImg('farm_garden_pot',true,2),title),status,soil,detail,warning);
  const actions=h('div.farm-planter-actions');let confirmation:string|null=null;
  const fingerprint=(p:FarmPotView)=>`${p.id}:${p.c}:${p.r}:${p.revision}:${p.plantId}:${p.crop?.cycle}:${p.crop?.witheredAt}:${p.crop?farmStage(p.crop,hooks.now()):''}:${p.tea?.id}:${p.tea?.revision}:${p.tea?.leafCount}:${p.fertilizer}`;
  const locked=()=>!hooks.mine()||hooks.pending()||hooks.mounted()||hooks.online?.()===false;
  const moveKey=()=>{const p=hooks.pot();return !p||locked()?null:JSON.stringify([p.id,p.c,p.r,p.revision,p.plantId,p.crop?.cycle,p.tea?.id,p.tea?.revision]);};
  const ready=(p:FarmPotView)=>!!p.tea?.leafCount||!!p.crop&&farmStage(p.crop,hooks.now())===4;
  const removeAllowed=(p:FarmPotView)=>!ready(p)&&!p.crop?.witheredAt;
  const pick=(p:FarmPotView)=>hooks.send({t:'farm',op:'pot-pick',id:p.id,...(p.fertilizer?{discardFertilizer:true}:{}),rid:crypto.randomUUID()});
  const move=btn('移动花盆',()=>{const expected=takeMove();if(expected&&expected===moveKey())hooks.move();});const takeMove=farmActionSnapshot(move,moveKey);
  const remove=btn('移除植株',()=>{
    const pot=hooks.pot();if(!pot||locked()||!removeAllowed(pot))return;
    if(!pot.crop&&!pot.tea&&!pot.fertilizer){pick(pot);return;}
    confirmation=fingerprint(pot);refresh();
  });
  const confirm=btn('确认移除',()=>{
    const pot=hooks.pot();
    if(!pot||locked()||!removeAllowed(pot)||confirmation!==fingerprint(pot)){confirmation=null;refresh();return;}
    confirmation=null;
    if(pot.tea)hooks.send({t:'farm',op:'tea-uproot',id:pot.tea.id,rid:crypto.randomUUID()});
    else if(pot.crop&&pot.plantId)hooks.send({t:'farm',op:'pot-uproot',id:pot.id,plantId:pot.plantId,rid:crypto.randomUUID()});
    else if(!pot.crop)pick(pot);
  });
  const cancel=btn('取消',()=>{confirmation=null;refresh();});
  actions.append(move,remove,confirm,cancel);root.append(actions);
  const refresh=()=>{
    const pot=hooks.pot();if(!pot||pot.id!==initial.id){root.hidden=true;return;}
    if(confirmation!==fingerprint(pot)||!removeAllowed(pot))confirmation=null;
    const mine=hooks.mine(),crop=pot.crop?.crop?FARM_PLANT_BY_ID[pot.crop.crop]:null,ripe=ready(pot),withered=!!pot.crop?.witheredAt,confirming=confirmation!==null,empty=!pot.crop&&!pot.tea;
    title.textContent=pot.tea?'盆栽茶丛':crop?`盆栽${crop.name}`:'种植花盆';
    status.textContent=pot.tea?farmTeaStatus(pot.tea,hooks.now()):withered?'植株已枯萎':ripe?'作物已成熟':crop?(pot.crop!.harvestCount??0)>0?'已采空 · 正在再生':'作物生长中':'空盆 · 可以播种';
    soil.hidden=!!pot.tea;
    const retained=farmSoilRetainsWater(pot),wet=farmSoilWet(pot,hooks.now());
    soil.textContent=`盆土${retained?'持续湿润':wet?'湿润':'干燥'}${pot.fertilizer?` · ${FARM_FERTILIZERS[pot.fertilizer].name}`:' · 未施肥'}`;
    const needsWater=farmPlantRequiresWater(crop,{space:hooks.indoors()?'greenhouse':'field',medium:'pot',c:pot.c,r:pot.r});
    const water=!needsWater?'本株不用浇水，干盆也会成长；盆土水分独立保留。':retained?'长效保水已激活，收获和搬盆后保持。':pot.fertilizer==='retaining_deluxe'&&!wet?'先浇一次水，激活长效保水。':crop?.id==='rice'?'盆稻基准120分钟，不受生态沟灌溉。':crop?.id==='taro'?'盆芋头基准140分钟，不受生态沟灌溉。':'喷灌器不浇盆栽。';
    detail.textContent=pot.tea?`无需浇水、肥料。${farmTeaSeason(hooks.indoors())}`:withered?'选镰刀点盆，清除枯株后可重新播种。':`${ripe?`选${crop?.harvestMethod==='scythe'?'镰刀':'收获篮'}点盆采收。`:empty?'选种子、种包或茶苗点盆种植。':wet||!needsWater?'正在成长。':'选水壶点盆浇水。'}${water}${crop?.wild?'野生种单熟1份，品质肥无效，生长肥和保水土有效；不供花蜜。':crop?.fixedNormalQuality?'收成没有品质变化，品质肥不会生效。':!pot.fertilizer?'可选肥料直接点盆，能否后施取决于肥料与植株阶段。':''}`;
    warning.textContent=!mine?(pot.tea?'茶叶只能由主人采收。':crop?.visitorHarvest===false?crop.waterRequirement==='none'?'材料由主人收割。':crop.wild?'野生小收成留给主人；可以帮忙浇水。':'单份收成留给主人；可以帮忙浇水。':'可帮浇水，成熟后按好友摘菜额度采收。'):confirming?empty?'收回花盆后，盆内肥料会丢失；只返还花盆。':'确定移除整株？不返种子或茶苗，保留花盆和盆土。':ripe?'成熟植株可以整盆搬走；先采收才能移除。':empty?'上古水果不能入盆，仙人掌只能种温室盆。':crop?.indoorOnly?'这株只能留在温室或宿舍，搬动保留成长。':'可带株搬到自己的农田、温室或绑定宿舍，保留成长和盆土；室外须适合当前季节。';
    warning.classList.toggle('confirming',confirming);actions.hidden=!mine;
    move.hidden=confirming;remove.hidden=confirming||withered;confirm.hidden=cancel.hidden=!confirming;
    remove.textContent=empty?'收回花盆':'移除植株';confirm.textContent=empty?'确认收回花盆':'确认移除整株';
    move.disabled=locked();remove.disabled=confirm.disabled=locked()||!removeAllowed(pot);cancel.disabled=hooks.pending();
  };
  refresh();return {root,refresh};
}
