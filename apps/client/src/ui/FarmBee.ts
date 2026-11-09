import { FARM_CROP_BY_ID, FARM_BEE_RULES, ITEM_BY_ID, type FarmFacility, type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn, h } from './Sheet';

interface BeeHooks {
  facility():FarmFacility|undefined;
  mine():boolean;
  pending():boolean;
  mounted():boolean;
  now():number;
  send(message:FarmMsg):void;
}

/** Honey is collected by clicking the hive; this label only exposes status and optional recovery. */
export function farmBeePopup(initial:FarmFacility,hooks:BeeHooks):{root:HTMLElement;refresh:()=>void}{
  const honey=h('span.farm-bee-honey'),status=h('span.farm-device-stock'),flower=h('span.farm-bee-flower');
  const hint=h('small.farm-bee-hint'),risk=h('small.farm-bee-hint');
  const root=h('section.farm-device-popup.farm-bee-popup',{'aria-label':'蜂箱'},
    h('div.farm-device-heading',null,itemImg('farm_bee_house',true,1.5),h('b',null,'蜂箱')),honey,status,flower,hint);
  const owner=hooks.mine(),actions=h('div.farm-device-actions');
  const pick=btn('收回蜂箱',()=>hooks.send({t:'farm',op:'facility-pick',c:initial.c,r:initial.r,rid:crypto.randomUUID()}));
  pick.classList.add('farm-device-pick');
  if(owner){actions.append(pick);root.append(actions,risk);}
  const refresh=()=>{
    const f=hooks.facility(),bee=f?.bee,mine=owner&&hooks.mine();
    if(!f){root.hidden=true;return;}
    const ready=bee?.status==='ready'||bee?.status==='working'&&bee.readyAt!==null&&bee.readyAt<=hooks.now();
    honey.textContent=bee?`${ITEM_BY_ID[bee.honey]?.name??'蜂蜜'} · 每批${FARM_BEE_RULES.amount}份`:'正在查看蜂箱…';
    if(!bee)status.textContent='等待状态更新';
    else if(ready)status.textContent=mine?'已酿好 · 再点蜂箱收取':'已酿好 · 由主人收取';
    else if(bee.status==='winter')status.textContent='冬季暂停 · 春季继续';
    else if(bee.status==='indoors')status.textContent='室内不产蜜';
    else {const left=Math.max(0,(bee.readyAt??hooks.now())-hooks.now()),seconds=Math.ceil(left/1000);status.textContent=`酿蜜中 · ${Math.floor(seconds/60)}分${String(seconds%60).padStart(2,'0')}秒`;}
    const plant=bee?.flower?FARM_CROP_BY_ID[bee.flower.crop]:null;
    flower.textContent=plant?`花源：${plant.name}`:'附近没有成熟鲜花';
    flower.hidden=!bee||bee.status==='indoors'||bee.status==='winter';
    hint.textContent=plant?'先摘花会变野蜜 · 收取时确定':bee?.status==='indoors'?'移到室外后再开始酿蜜':`附近${FARM_BEE_RULES.range}格内留成熟鲜花，可收对应花蜜`;
    hint.hidden=!bee||bee.status==='winter';
    actions.hidden=!mine;
    pick.disabled=!mine||!bee||hooks.pending()||hooks.mounted()||ready;
    pick.title=ready?'先取走蜂蜜，再收回蜂箱':'收回蜂箱将清空当前酿蜜进度';
    risk.textContent=ready?'先取走这批蜂蜜。':bee&&(bee.progressMs>0||bee.status==='working')?'收回会清空本批进度。':'';
    risk.hidden=!mine||!risk.textContent;
  };
  return {root,refresh};
}
