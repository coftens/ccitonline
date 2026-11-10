import { FARM_FACILITIES,ITEM_BY_ID,farmIsMachine,farmMachineInputPlan,farmMachineInputItems,farmMachineRecipeForItem,
  type FarmFacility,type FarmFacilityKind,type FarmMachineInputPlan,type FarmMsg,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';

export const farmMachineInputHint=(kind:FarmFacilityKind)=>kind==='dehydrator'?'每批5份同种同品质水果或普通、羊肚、鸡油、紫蘑菇或熔岩菇；葡萄制葡萄干，不收红菇、松露、咖啡豆和宝石甜莓':kind==='oil_maker'?'每批1份玉米、向日葵花、向日葵种子或松露；松露单独榨成松露油':kind==='seed_maker'?'每批1份可制种收成；野山葵、香味浆果、普通蘑菇、冬根可制对应野生种，咖啡豆直接播种':kind==='preserves_jar'?'每批1份可腌制原料；采集花不作食材':'每批1份适用果蔬；咖啡需5颗同品质豆，不收普通蘑菇或非食用采集花';
const name=(item:string)=>ITEM_BY_ID[item]?.name??item;
export const farmMachineAcceptsItem=(kind:FarmFacilityKind,item:string)=>!!farmMachineRecipeForItem(kind,item);
const time=(ms:number)=>{const seconds=Math.ceil(Math.max(0,ms)/1000);return `${Math.floor(seconds/60)}分${String(seconds%60).padStart(2,'0')}秒`;};
export function farmHopperInputPlan(hopper:FarmFacility|undefined,machine:FarmFacility|undefined):FarmMachineInputPlan|null{
  if(hopper?.kind!=='hopper'||!machine||!farmIsMachine(machine.kind))return null;
  const stock:Record<string,number>={};for(const slot of hopper.slots??[])if(slot)stock[slot.item]=(stock[slot.item]??0)+slot.count;
  for(const slot of hopper.slots??[]){if(!slot)continue;const plan=farmMachineInputPlan(machine.kind,stock,undefined,slot.item);if(plan)return plan;}return null;
}
interface MachineHooks {
  facility():FarmFacility|undefined;
  hopper():FarmFacility|undefined;
  self():SelfState|null;
  mine():boolean;
  pending():boolean;
  mounted():boolean;
  now():number;
  processingMultiplier?():number;
  selectedItem():string|null;
  send(message:FarmMsg):void;
}

/** Direct scene input stays primary; this optional nearby panel explains one exact batch and its feeder. */
export function farmMachinePopup(initial:FarmFacility,hooks:MachineHooks):{root:HTMLElement;refresh:()=>void}{
  const def=FARM_FACILITIES[initial.kind],status=h('p.farm-machine-status',{'aria-live':'polite'}),stock=h('p.farm-machine-copy'),hint=h('p.farm-machine-copy'),supply=h('p.farm-machine-supply'),recovery=h('p.farm-machine-copy');
  const root=h('section.farm-device-popup.farm-machine-popup',{'aria-label':def.name},h('div.farm-device-heading',null,itemImg(def.item,true,1.5),h('b',null,def.name)),status);
  const select=h('select.farm-machine-input',{'aria-label':'选择本批原料和品质'}),preview=h('div.farm-machine-batch'),meter=h('progress',{max:1,value:0,'aria-label':'本批加工进度'});
  let selected=hooks.selectedItem()??'',optionShape='',previewShape='';
  const action=btn('',()=>{
    const facility=hooks.facility();if(!facility||!hooks.mine()||hooks.pending()||hooks.mounted())return;
    if(facility.job){if(facility.job.readyAt<=hooks.now())hooks.send({t:'farm',op:'machine-collect',c:initial.c,r:initial.r,rid:crypto.randomUUID()});}
    else {const plan=farmMachineInputPlan(facility.kind,hooks.self()?.bag??{},undefined,selected);if(plan)hooks.send({t:'farm',op:'machine-start',c:initial.c,r:initial.r,item:plan.input,rid:crypto.randomUUID()});}
  });action.classList.add('farm-primary');
  const pick=btn('收回设备',()=>{const facility=hooks.facility();if(facility&&!facility.job&&hooks.mine()&&!hooks.pending()&&!hooks.mounted())hooks.send({t:'farm',op:'facility-pick',c:initial.c,r:initial.r,rid:crypto.randomUUID()});});pick.classList.add('farm-text-button');
  const actions=h('div.farm-machine-actions',null,action,pick);root.append(select,preview,meter,stock,hint,supply,actions,recovery);
  select.addEventListener('change',()=>{selected=select.value;refresh();});
  const refresh=()=>{
    const facility=hooks.facility();if(!facility){root.hidden=true;return;}
    const mine=hooks.mine(),bag=hooks.self()?.bag??{},job=facility.job,now=hooks.now(),ready=!!job&&job.readyAt<=now,locked=hooks.pending()||hooks.mounted();
    const items=[...new Set(farmMachineInputItems(facility.kind))].filter(item=>(bag[item]??0)>0);
    // Keep an explicitly selected input visible when it runs out; never swap its quality silently.
    if(selected&&farmMachineRecipeForItem(facility.kind,selected)&&!items.includes(selected))items.unshift(selected);
    if(!items.includes(selected))selected=items.find(item=>farmMachineInputPlan(facility.kind,bag,undefined,item))??items[0]??'';
    const signature=JSON.stringify(items.map(item=>[item,bag[item]]));
    if(signature!==optionShape){optionShape=signature;select.replaceChildren(...items.map(item=>h('option',{value:item},`${name(item)} · ${bag[item]??0}份`)));}
    select.value=selected;select.hidden=!mine||!!job||!items.length;select.disabled=locked;
    const plan=!job&&selected?farmMachineInputPlan(facility.kind,bag,undefined,selected):null;
    const recipe=selected?farmMachineRecipeForItem(facility.kind,selected):null,output=job?{item:job.output,count:job.count}:recipe?{item:recipe.output,count:recipe.outputCount}:null;
    const input=job?.input??selected,inputCount=job?(job.inputCount??1):recipe?.inputCount??1,batchKey=mine&&output?`${input}:${inputCount}:${output.item}:${output.count}`:'';
    if(batchKey!==previewShape){previewShape=batchKey;preview.replaceChildren(...(batchKey&&output?[h('div',null,itemImg(input,true,2),h('span',null,`${name(input)} × ${inputCount}`)),h('span.farm-machine-arrow',{'aria-hidden':'true'},'→'),h('div',null,itemImg(output.item,true,2),h('span',null,`${name(output.item)} × ${output.count}`))]:[]));}
    preview.hidden=!batchKey;meter.hidden=!mine||!job;if(job)meter.value=Math.min(1,Math.max(0,(now-job.startedAt)/Math.max(1,job.readyAt-job.startedAt)));
    const plannedMs=recipe?recipe.minutes*60_000*(hooks.processingMultiplier?.()??1):0;
    status.textContent=!mine?'主人的加工设备':ready?'加工完成 · 点机器领取':job?`加工中 · ${time(job.readyAt-now)}`:recipe?`${recipe.label} · 约${time(plannedMs)}`:'空闲 · 可投入一批';
    stock.hidden=!mine||!!job;stock.textContent=selected?plan?`本次只消耗 ${name(plan.input)} × ${plan.inputCount}`:recipe?`${inputCount>1?'同种同品质':'本批'}需${inputCount}份，${name(selected)}只有${bag[selected]??0}份。`:'这台设备不支持所选原料。':'背包里没有可用原料。';
    hint.textContent=!mine?'原料与成品由主人管理。':job?`${job.source==='hopper'?'本批来自北侧料斗':'本批来自背包'}${job.blessing?' · 匠心祝福快15%':''} · ${ready?'成品需要手动领取':'离线继续加工'}`:`${farmMachineInputHint(facility.kind)}。也可选快捷栏原料后，直接点机器。`;
    const hopper=hooks.hopper(),next=farmHopperInputPlan(hopper,facility);supply.hidden=!mine||!hopper;
    supply.textContent=next?`${job?'领走成品后':'下次存入原料或摆放设备时'}，北侧料斗可补 ${name(next.input)} × ${next.inputCount}，本批约${time(next.minutes*60_000*(hooks.processingMultiplier?.()??1))}。`:hopper?'北侧料斗暂无足量兼容原料；成品未领时不会继续扣料。':'';
    actions.hidden=!mine;action.hidden=!!job&&!ready||!job&&!items.length;action.textContent=ready?'领取成品':`投入 ${inputCount} 份`;action.disabled=locked||(!ready&&!plan);
    const stopHint='先取回料斗余料，再领成品后收回设备';recovery.hidden=!mine||!job||!next;recovery.textContent=stopHint+'。';
    pick.disabled=locked||!!job;pick.title=job?next?stopHint:'先领取成品，再收回设备':'完整放回背包';
  };
  return {root,refresh};
}
