import {FARM_HARVESTER_RULES,ITEM_BY_ID,type FarmHarvesterStation,type FarmHarvesterAppearance,type FarmHarvesterMsg} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';
import './FarmHarvester.css';

export const farmHarvesterStatus=(s:FarmHarvesterAppearance|undefined)=>!s?'等待小站状态':({off:'已休息',idle:'等待成熟作物',working:'正在收获', 'no-energy':'需要补充电池',full:'收成仓已满',blocked:'门口或田间通路受阻'}[s.phase]);
export interface FarmHarvesterHooks {
 station():FarmHarvesterStation|undefined;appearance():FarmHarvesterAppearance|undefined;
 allowed():boolean;mine():boolean;pending():boolean;send(m:FarmHarvesterMsg):void;
}
const key=(s:FarmHarvesterStation|undefined)=>s?`${s.id}:${s.c}:${s.r}:${s.revision}`:null;
const canPick=(s:FarmHarvesterStation|undefined)=>!!s&&!s.enabled&&s.energy===0&&!s.raisinActive&&!s.raisinDaysLeft&&!s.slots.some(Boolean)&&s.helpers.every(h=>h.phase==='idle');
const request=(s:FarmHarvesterStation)=>({t:'farm' as const,id:s.id,c:s.c,r:s.r,expectedRevision:s.revision,rid:crypto.randomUUID()});

/** Optional management beside the hut; battery/raisins remain direct scene actions. */
export function farmHarvesterPopup(hooks:FarmHarvesterHooks){
 const root=h('section.farm-device-popup.farm-machine-popup.farm-harvester-popup',{'aria-label':'连续收获小站'}),status=h('p.farm-machine-status'),power=h('p.farm-machine-copy'),bonus=h('p.farm-machine-copy'),hint=h('p.farm-machine-copy');
 const read=()=>hooks.allowed()&&hooks.mine()&&!hooks.pending()?key(hooks.station()):null;
 const toggle=btn('',()=>{const held=takeToggle(),s=hooks.station();if(held&&held===read()&&s)hooks.send({...request(s),op:'harvester-configure',enabled:!s.enabled,flowers:s.flowers});});
 const takeToggle=farmActionSnapshot(toggle,read);toggle.classList.add('farm-primary');
 const flowers=btn('',()=>{const held=takeFlowers(),s=hooks.station();if(held&&held===read()&&s)hooks.send({...request(s),op:'harvester-configure',enabled:s.enabled,flowers:!s.flowers});});
 const takeFlowers=farmActionSnapshot(flowers,read);
 const pick=btn('收回空站',()=>{const held=takePick(),s=hooks.station();if(held&&held===read()&&s&&canPick(s))hooks.send({...request(s),op:'harvester-pick'});});
 const takePick=farmActionSnapshot(pick,read);pick.classList.add('farm-text-button');
 const actions=h('div.farm-machine-actions',null,toggle,flowers,pick);
 root.append(h('div.farm-device-heading',null,itemImg('farm_harvester_hut',true,1),h('b',null,'连续收获小站'),status),power,bonus,actions,hint);
 const refresh=()=>{const s=hooks.station(),mine=hooks.mine(),a=hooks.appearance();status.textContent=farmHarvesterStatus(mine?s:a);power.hidden=actions.hidden=!mine;bonus.hidden=!mine||!s?.raisinDaysLeft&&!s?.raisinActive;power.textContent=s?`电量 ${s.energy} / ${FARM_HARVESTER_RULES.energyMax} · 收成 ${s.slots.filter(Boolean).length} / 36格`:'等待本人小站状态';bonus.textContent=s?.raisinActive?`葡萄干生效中 · 剩余 ${s.raisinDaysLeft} 个收获日${s.raisinDaysLeft===0?'（今日仍生效）':''}`:s?.raisinDaysLeft?`葡萄干待用 · ${s.raisinDaysLeft} 个收获日`:'';toggle.textContent=s?.enabled?'暂停收获':'开始收获';flowers.textContent=s?.flowers?'摘花：开':'摘花：关';flowers.setAttribute('aria-pressed',String(!!s?.flowers));toggle.disabled=flowers.disabled=!read();pick.disabled=!read()||!canPick(s);pick.hidden=!canPick(s);hint.textContent=mine?'主人在线时工作 · 自动收获无经验':'收成由主人管理';};refresh();return{root,refresh};
}

/** Deliberately opened 36-slot output inventory, exact slot and quality survive every refresh/release. */
export function farmHarvesterStorage(hooks:FarmHarvesterHooks){
 const root=h('div.farm-card-body.farm-production.farm-storage-panel.farm-harvester-storage'),status=h('p.farm-storage-note',{'aria-live':'polite'}),capacity=h('p.farm-caption'),grid=h('div.farm-storage-grid',{'aria-label':'小站收成36格'}),detail=h('div.farm-storage-detail');
 let selected:number|null=null,selectedItem:string|null=null,shape='';
 const quantity=h('input',{type:'number',inputMode:'numeric',min:1,max:999,step:1,value:1,'aria-label':'领取数量'});
 const stack=()=>selected!==null?hooks.station()?.slots[selected]??null:null;
 const read=()=>{const s=hooks.station(),slot=stack(),n=Number(quantity.value);return hooks.allowed()&&hooks.mine()&&!hooks.pending()&&s&&slot&&slot.item===selectedItem&&selected!==null&&Number.isSafeInteger(n)&&n>0&&n<=slot.count?{key:key(s),slot:selected,item:slot.item,count:slot.count,quantity:n}:null;};
 const action=btn('取回背包',()=>{const held=take(),current=read(),s=hooks.station();if(held&&current&&s&&JSON.stringify(held)===JSON.stringify(current))hooks.send({...request(s),op:'harvester-take',slot:held.slot,item:held.item,expectedCount:held.count,quantity:held.quantity});});
 const take=farmActionSnapshot(action,read);action.classList.add('farm-primary');
 const minus=btn('−',()=>{quantity.value=String(Math.max(1,(Number(quantity.value)||1)-1));refresh();}),plus=btn('+',()=>{quantity.value=String(Math.min(stack()?.count??1,(Number(quantity.value)||1)+1));refresh();}),all=btn('全部',()=>{quantity.value=String(stack()?.count??1);refresh();});
 root.append(h('div.farm-detail-hero',null,itemImg('farm_harvester_hut',true,2),h('div',null,h('h3.farm-section-title',null,'小站收成'),capacity)),grid,h('div.farm-storage-controls',null,detail,h('div.farm-storage-transfer',null,h('span',null,'数量'),minus,quantity,plus,all),action,status));
 const cells=Array.from({length:36},(_,i)=>{const cell=btn('',()=>{const s=hooks.station()?.slots[i];if(!s||!hooks.mine())return;selected=i;selectedItem=s.item;quantity.value='1';refresh();});cell.classList.add('farm-storage-slot');cell.dataset.slot=String(i);return cell;});grid.append(...cells);
 const refresh=()=>{const s=hooks.station(),mine=hooks.mine(),slots=mine?s?.slots??[]:[],next=JSON.stringify(slots);root.hidden=!mine;if(selected!==null&&slots[selected]?.item!==selectedItem){selected=null;selectedItem=null;quantity.value='1';}capacity.textContent=`${slots.filter(Boolean).length} / 36 格 · 每格最多999份`;if(shape!==next){shape=next;for(let i=0;i<36;i++){const slot=slots[i],cell=cells[i];cell.replaceChildren(...slot?[itemImg(slot.item,true,2),h('small',null,String(slot.count))]:[]);cell.disabled=!slot;cell.title=slot?ITEM_BY_ID[slot.item]?.name??slot.item:'空';cell.setAttribute('aria-label',slot?`第${i+1}格，${ITEM_BY_ID[slot.item]?.name??slot.item}，${slot.count}份`:`第${i+1}格，空`);}}
  for(let i=0;i<36;i++){cells[i].classList.toggle('on',selected===i);cells[i].setAttribute('aria-pressed',String(selected===i));}const slot=stack();detail.replaceChildren(...slot?[itemImg(slot.item,true,2),h('div',null,h('b',null,ITEM_BY_ID[slot.item]?.name??slot.item),h('p.farm-caption',null,`现有 ${slot.count} 份`))]:[h('p.farm-caption',null,slots.some(Boolean)?'未选收成':'收成仓为空')]);quantity.max=String(slot?.count??1);quantity.disabled=minus.disabled=plus.disabled=all.disabled=!hooks.allowed()||hooks.pending()||!slot;action.disabled=!read();status.textContent=hooks.pending()?'正在领取…':!hooks.allowed()?'走近小站后领取':slot&&!read()?'数量超出库存':'';status.hidden=!status.textContent;};quantity.addEventListener('input',refresh);refresh();return{root,refresh};
}
