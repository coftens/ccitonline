import { FARM_CROP_BY_ID,farmLiveTrellis,farmStage,type FarmPlot,type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';

interface TrellisHooks {
  plot():FarmPlot|undefined;
  mine():boolean;
  pending():boolean;
  mounted():boolean;
  now():number;
  send(message:FarmMsg):void;
}

/** Removing a healthy trellis is optional and destructive, so confirm beside the actual plant. */
export function farmTrellisPopup(initial:FarmPlot,hooks:TrellisHooks):{root:HTMLElement;refresh:()=>void}{
  const crop=FARM_CROP_BY_ID[initial.crop!],status=h('p.farm-trellis-status'),detail=h('p.farm-trellis-copy'),warning=h('p.farm-trellis-warning');
  const root=h('section.farm-device-popup.farm-trellis-popup',{'aria-label':`${crop.name}棚架`},
    h('div.farm-device-heading',null,itemImg(crop.seed,true,1.5),h('b',null,`${crop.name}棚架`)),status,detail,warning);
  const owner=hooks.mine(),actions=h('div.farm-trellis-actions');let confirming=false;
  const remove=btn('拆架',()=>{confirming=true;refresh();});
  const confirm=btn('确认移除整株',()=>{
    const plot=hooks.plot();
    if(!plot||!farmLiveTrellis(plot)||!hooks.mine()||hooks.pending()||hooks.mounted()||farmStage(plot,hooks.now())===4)return;
    confirming=false;hooks.send({t:'farm',op:'trellis-uproot',c:initial.c,r:initial.r,rid:crypto.randomUUID()});
  });
  const cancel=btn('保留棚架',()=>{confirming=false;refresh();});
  if(owner){actions.append(remove,confirm,cancel);root.append(actions);}
  const refresh=()=>{
    const plot=hooks.plot();if(!plot||!farmLiveTrellis(plot)){root.hidden=true;return;}
    const mine=owner&&hooks.mine(),ready=farmStage(plot,hooks.now())===4,regrowing=(plot.harvestCount??0)>0;
    if(ready)confirming=false;
    status.textContent=ready?'果实已成熟':regrowing?'已采空 · 正在再生':'尚未成熟';
    detail.textContent=ready?'选收获篮点根部，先收获，再拆架。':regrowing?'棚架会继续长出新果实，保持土壤湿润。':'棚架会挡路，留一格通道方便采收。';
    warning.textContent=mine?(confirming?'确定移除整株和棚架？不返还种子，耕地与肥料保留。':'拆架会移除整株，不返种子；耕地与肥料保留。'):'这是主人的棚架，只能查看。';
    warning.classList.toggle('confirming',confirming);
    actions.hidden=!mine;remove.hidden=confirming;confirm.hidden=!confirming;cancel.hidden=!confirming;
    remove.disabled=confirm.disabled=!mine||ready||hooks.pending()||hooks.mounted();cancel.disabled=hooks.pending();
    remove.title=ready?'先收获，再拆架':hooks.mounted()?'先下车再拆架':'';
  };
  return {root,refresh};
}
