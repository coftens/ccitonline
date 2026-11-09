import {FARM_CROP_BY_ID,type FarmGiantView} from '@cziu/shared';
import {itemImg} from '../art/items';
import {h} from './Sheet';

interface GiantHooks {giant():FarmGiantView|undefined;mine():boolean}

/** Inspection only; axe presses and their cancellable release are handled by the scene. */
export function farmGiantPopup(initial:FarmGiantView,hooks:GiantHooks):{root:HTMLElement;refresh:()=>void}{
  const crop=FARM_CROP_BY_ID[initial.kind],status=h('p.farm-giant-status'),yieldNote=h('p.farm-giant-yield'),copy=h('p.farm-giant-copy'),progress=h('div.farm-giant-hits',{'aria-label':'巨型作物开采进度'});
  const marks=Array.from({length:3},()=>h('i',{'aria-hidden':'true'}));progress.append(...marks);
  const root=h('section.farm-device-popup.farm-giant-popup',{'aria-label':`巨型${crop?.name??initial.kind}`},h('div.farm-device-heading',null,itemImg(crop?.item??'crop_pumpkin',true,2),h('b',null,`巨型${crop?.name??initial.kind}`)),status,progress,yieldNote,copy,h('p.farm-giant-copy',null,'跨季保留，无需浇水。'));
  const refresh=()=>{
    const giant=hooks.giant();if(!giant||giant.id!==initial.id){root.hidden=true;return;}
    const hits=Math.max(0,Math.min(giant.requiredHits,giant.hits));status.textContent=`开采进度 ${hits} / ${giant.requiredHits} 次斧击`;
    marks.forEach((mark,index)=>mark.classList.toggle('done',index<hits));progress.setAttribute('role','progressbar');progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax',String(giant.requiredHits));progress.setAttribute('aria-valuenow',String(hits));
    yieldNote.hidden=!hooks.mine()||giant.yieldCount===undefined;yieldNote.textContent=giant.yieldCount===undefined?'':`已确定收成 ${giant.yieldCount} 份，品质在形成时保留。`;
    copy.textContent=hooks.mine()?'选斧头直接点作物，第三次有效斧击收获；各级斧头均需三击。':'这是主人的巨型作物，可查看开采进度；只有主人能够采收。';
  };refresh();return {root,refresh};
}
