import {FARM_FACILITIES,ITEM_BY_ID,farmIsResourceFacility,type FarmFacility,type FarmMsg,type FarmResourceState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

export const farmResourceReady=(state:FarmResourceState|undefined,now:number)=>!!state&&(state.status==='ready'||state.readyAt!==null&&state.readyAt<=now);
export function farmResourceDisplayStatus(facility:FarmFacility,now:number){
 const state=facility.resource;if(!state)return facility.resourceAppearance?.status??'waiting';
 if(farmResourceReady(state,now))return 'ready';
 if(facility.kind==='solar_panel'&&state.status==='working'&&state.nextChangeAt!==null&&now>=state.nextChangeAt)return 'waiting';
 return state.status;
}
const time=(ms:number)=>{const minutes=Math.max(1,Math.ceil(Math.max(0,ms)/60000));return minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60?minutes%60+'分':''}`:`${minutes}分钟`;};
export function farmResourceProgress(state:FarmResourceState,now:number):number{
 if(state.status==='ready')return state.requiredMs;if(state.status!=='working')return state.progressMs;
 const through=Math.min(now,state.nextChangeAt??now);return Math.min(state.requiredMs,state.progressMs+Math.max(0,through-state.at));
}
export function farmResourceStatusText(facility:FarmFacility,now:number):string{
 const state=facility.resource,appearance=farmResourceDisplayStatus(facility,now);
 if(!state)return appearance==='ready'?'已完成 · 主人领取':appearance==='working'?'运作中':appearance==='empty'?'等待样本':'等待园内天气';
 if(farmResourceReady(state,now))return '点击领取';
 if(facility.kind==='crystalarium')return state.status==='empty'?'选石英点机放入样本':`约${time((state.readyAt??now)-now)}后可领`;
 if(facility.kind==='lightning_rod')return state.status==='working'?`集能中 · 约${time((state.readyAt??now)-now)}`:'等待本园雷雨';
 return appearance==='working'?`积累光照 · ${Math.min(180,Math.floor(farmResourceProgress(state,now)/60000))}/180分钟`:`等待本园晴日光照 · 已累计${Math.floor(farmResourceProgress(state,now)/60000)}分钟`;
}
interface ResourceHooks {facility():FarmFacility|undefined;mine():boolean;pending():boolean;mounted():boolean;now():number;count(item:string):number;send(message:FarmMsg):void}
/** Main actions stay on the machine. This nearby panel explains state and explicit recovery. */
export function farmResourcePopup(initial:FarmFacility,hooks:ResourceHooks):{root:HTMLElement;refresh:()=>void}{
 const def=FARM_FACILITIES[initial.kind],root=h('section.farm-device-popup.farm-resource-popup',{'aria-label':def.name}),status=h('p.farm-machine-status',{'aria-live':'polite'}),meter=h('progress',{max:1,value:0,'aria-label':'本批资源进度'}),sample=h('div.farm-resource-sample'),copy=h('p.farm-machine-copy'),help=h('p.farm-machine-copy'),warning=h('p.farm-machine-copy');
 let shownBatch='',shownReady=false,shownStatus='';
 let pressedRecovery:{batch:string;ready:boolean;status:string}|null=null;
 const current=()=>{const f=hooks.facility();return f?.id===initial.id&&f.c===initial.c&&f.r===initial.r&&farmIsResourceFacility(f.kind)?f:null;};
 const pick=btn('收回设备',()=>{const intent=pressedRecovery??{batch:shownBatch,ready:shownReady,status:shownStatus};pressedRecovery=null;const f=current(),state=f?.resource;if(!f||!state||!hooks.mine()||hooks.pending()||hooks.mounted())return;const ready=farmResourceReady(state,hooks.now());if(state.batchId!==intent.batch||ready!==intent.ready||state.status!==intent.status){refresh();return;}hooks.send({t:'farm',op:'resource-pick',id:f.id,c:f.c,r:f.r,expectedBatchId:intent.batch,mode:intent.ready?'collect':'discard',rid:crypto.randomUUID()});});pick.classList.add('farm-text-button');
 pick.addEventListener('pointerdown',()=>{pressedRecovery={batch:shownBatch,ready:shownReady,status:shownStatus};});
 pick.addEventListener('pointercancel',()=>{pressedRecovery=null;});
 pick.addEventListener('keydown',()=>{pressedRecovery=null;});
 root.append(h('div.farm-device-heading',null,itemImg(def.item,true,1.5),h('b',null,def.name)),status,meter,sample,copy,help,warning,h('div.farm-machine-actions',null,pick));
 const refresh=()=>{const f=current();if(!f){root.hidden=true;return;}const state=f.resource,mine=hooks.mine(),now=hooks.now(),ready=farmResourceReady(state,now);shownBatch=state?.batchId??'';shownReady=ready;shownStatus=state?.status??'';status.textContent=farmResourceStatusText(f,now);meter.hidden=!mine||!state||state.status==='empty';if(state)meter.value=farmResourceProgress(state,now)/Math.max(1,state.requiredMs);
  sample.hidden=!mine||!state;sample.replaceChildren();if(mine&&state){if(state.sample)sample.append(h('span',null,itemImg(state.sample,true,1.5),h('span',null,'机内石英样本 × 1')));if(ready)sample.append(h('span',null,itemImg(state.output,true,1.5),h('span',null,`${ITEM_BY_ID[state.output].name} × 1 · 待领`)));}
  copy.textContent=!mine?'这是主人的设备，资源由主人领取。':f.kind==='crystalarium'?state?.sample?'样本保留在机器内。每40分钟复制1份，领走后开始下一批。':`背包石英 ${hooks.count('farm_quartz')} 份。选物品栏里的石英，直接点机放入1份样本。`:f.kind==='solar_panel'?'按本园晴日的08:00–16:00累计光照，满180分钟得1蓄电池组；雨雪和夜晚保留进度。':'本园雨日12:00发生集能事件，之前摆好的空闲针可接收；60分钟后得1蓄电池组，不损伤田地。';
  help.textContent=!mine?'':ready?'直接点设备领取本批。':f.kind==='crystalarium'?'只接受普通石英；可食水晶果和精炼石英不能作样本。':'离线照常结算，只存这一批。这里使用园内农事历，独立于校园实况天气。';
  pick.hidden=!mine||!state;pick.disabled=hooks.pending()||hooks.mounted();pick.textContent=ready?'领取并收回':state?.status==='working'||state?.progressMs?'收回并放弃本批进度':'收回设备';
  warning.hidden=!mine||!state;warning.textContent=ready?`领取本批并退回设备${state?.sample?'和1枚原石英样本':''}。`:state?.sample?'收回会退还设备与原样本，本批未完成进度不保留。':state?.status==='working'||state?.progressMs?'收回保留设备，当前积累进度不保留。':'设备可完整收回背包，不返还装配材料。';
 };refresh();return{root,refresh};
}
