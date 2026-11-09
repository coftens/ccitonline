import { FARM_FERTILIZERS, FARM_SPRINKLER_ATTACHMENTS, FARM_HATS, farmDeviceCoverage,farmDeviceName,farmDeviceItem,farmCellSpace,
  type FarmDevice, type FarmMsg,type FarmPlot } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn, h } from './Sheet';

interface DeviceHooks {
  device():FarmDevice|undefined;
  mine():boolean;
  pending():boolean;
  mounted():boolean;
  plots?():readonly FarmPlot[];
  indoors?():boolean;
  send(message:FarmMsg):void;
}
const rid=()=>crypto.randomUUID();

/** A small, nonmodal label above the device. Installation happens directly in the field. */
export function farmDevicePopup(initial:FarmDevice,hooks:DeviceHooks):{root:HTMLElement;refresh:()=>void}{
  const range=h('span.farm-device-range'),attachment=h('span.farm-device-attachment'),stock=h('span.farm-device-stock'),feeding=h('span.farm-device-stock'),protection=h('span.farm-device-stock'),scared=h('span.farm-device-stock');
  const root=h('section.farm-device-popup',{'aria-label':farmDeviceName(initial)},
    h('div.farm-device-heading',null,itemImg(farmDeviceItem(initial),true,1.5),h('b',null,farmDeviceName(initial))),range,protection,scared,attachment,stock,feeding);
  if(initial.kind==='scarecrow')root.classList.add('farm-planter-popup','farm-scarecrow-popup');
  const owner=hooks.mine(),actions=h('div.farm-device-actions'),hat=h('span.farm-device-stock');root.append(hat);
  let shownHat=initial.hat??null,pressedHat:typeof shownHat|undefined;
  const unhat=btn('摘帽',()=>{const expected=pressedHat===undefined?shownHat:pressedHat;pressedHat=undefined;const d=hooks.device();if(available()&&expected&&d?.hat===expected)hooks.send({t:'farm',op:'scarecrow-hat',id:d.id,c:d.c,r:d.r,item:null,expectedHat:expected,rid:rid()});});
  unhat.addEventListener('pointerdown',()=>pressedHat=shownHat);unhat.addEventListener('pointercancel',()=>pressedHat=undefined);unhat.addEventListener('keydown',()=>pressedHat=undefined);
  const available=()=>hooks.mine()&&!hooks.pending()&&!hooks.mounted()&&hooks.device()?.id===initial.id;
  const unload=btn('取回余料',()=>{if(available())hooks.send({t:'farm',op:'device-unload',c:initial.c,r:initial.r,rid:rid()});});
  const detach=btn('拆下附件',()=>{if(available())hooks.send({t:'farm',op:'device-detach',c:initial.c,r:initial.r,rid:rid()});});
  const pick=btn('收回设备',()=>{if(available())hooks.send({t:'farm',op:'device-pick',expectedId:initial.id,c:initial.c,r:initial.r,rid:rid()});});pick.classList.add('farm-device-pick');
  if(owner){actions.append(unhat,unload,detach,pick);root.append(actions);}
  const refresh=()=>{
    const d=hooks.device(),mine=owner&&hooks.mine(),locked=!mine||!d||hooks.pending()||hooks.mounted();
    if(!d||d.id!==initial.id){root.hidden=true;return;}
    const coverage=farmDeviceCoverage(d),indoors=hooks.indoors?.()??farmCellSpace(d.c,d.r)==='greenhouse',crow=d.kind==='scarecrow';
    range.textContent=`${crow?'覆盖':'浇灌'} ${coverage.length} 格`;
    protection.hidden=scared.hidden=!crow;
    if(crow){const cells=new Set(coverage.map(([c,r])=>`${c},${r}`)),plants=(hooks.plots?.()??[]).filter(p=>p.crop&&!p.witheredAt&&!p.tutorial&&farmCellSpace(p.c,p.r)==='field'&&cells.has(`${p.c},${p.r}`)).length;protection.textContent=indoors?'室内无需防鸟，仅作展示':`当前保护 ${plants} 株露天作物 · 不含花盆`;scared.textContent=`本次摆放吓走 ${Math.max(0,d.scaredCount??0)} 次${indoors?' · 室内不增加':''}`;}
    attachment.hidden=d.kind==='scarecrow';attachment.textContent=d.attachment?FARM_SPRINKLER_ATTACHMENTS[d.attachment].name:'未装附件';
    stock.hidden=!mine||d.attachment!=='enricher';
    stock.textContent=mine&&d.attachment==='enricher'?(d.fertilizer&&d.fertilizerCount?`${FARM_FERTILIZERS[d.fertilizer].name} · 余 ${d.fertilizerCount} 份`:'料仓为空'):'';
    feeding.hidden=!mine||d.attachment!=='enricher';feeding.textContent=d.fertilizer==='retaining_deluxe'?'新播种的无肥耕地各用1份；长效保水仍需真实浇水激活。':'选任一种作物土肥点设备装料；仅新播种时用1份，盆栽不供肥。';
    shownHat=d.hat??null;hat.hidden=d.kind!=='scarecrow'||d.scarecrowVariant!=='rare_3';hat.textContent=d.hat?`戴着${FARM_HATS[d.hat].name} · 换戴自动返还原帽`:'选草帽或礼帽，直接点它换装';unhat.hidden=!mine||!d.hat;unhat.disabled=locked;
    actions.hidden=!mine;unload.hidden=d.attachment!=='enricher'||!(d.fertilizerCount??0);detach.hidden=!d.attachment;
    unload.disabled=locked;detach.disabled=locked;pick.disabled=locked;
    pick.title=crow?'收回原款式与帽子；本次吓鸦计数清零，永久收藏保留':'设备、附件和余料一并放回背包';detach.title='附件与余料一并放回背包';
  };
  return {root,refresh};
}
