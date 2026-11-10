import {ITEM_BY_ID,FARM_MAGMA_BED_RULES,farmMagmaBedInputPlan,type FarmFacility,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';
import './FarmMagmaBed.css';

export const farmMagmaBedKey=(f:FarmFacility)=>JSON.stringify([f.id,f.c,f.r,f.magmaBed?.revision,f.magmaBed?.status,f.magmaBed?.batch?.id]);
export function farmMagmaBedStatus(f:FarmFacility,now:number){
 const state=f.magmaBed,status=state?.status??f.magmaBedAppearance?.status??'empty';
 if(status==='empty')return '空床 · 配一批菌料';
 if(status==='ready')return state?'菌菇长好了 · 点击采收':'菌菇长好了 · 主人采收';
 if(!state?.batch)return '温育中';const minutes=Math.ceil((state.batch.readyAt-Math.max(now,state.at))/60_000);
 return minutes<=0?'菌菇即将长好':`温育中 · 还需${minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60?minutes%60+'分':''}`:minutes+'分钟'}`;
}
interface Hooks {facility():FarmFacility|undefined;self():SelfState|null;mine():boolean;pending():boolean;mounted():boolean;online():boolean;now():number;selected():string|null;send(m:FarmMsg):void}
/** A second touch anywhere cancels this button press, including a finger on the scene or joystick. */
function singlePointerSnapshot(button:HTMLButtonElement,read:()=>string|null){
 let blocked=false,active:number|null=null;
 const other=(e:PointerEvent)=>{if(active!==null&&e.pointerId!==active)blocked=true;};
 const clear=()=>{active=null;document.removeEventListener('pointerdown',other,true);document.removeEventListener('pointerup',finish,true);document.removeEventListener('pointercancel',finish,true);window.removeEventListener('blur',blur);};
 const blur=()=>{blocked=true;clear();};
 const finish=(e:PointerEvent)=>{if(e.pointerId===active){if(e.type==='pointercancel')blocked=true;clear();}};
 button.addEventListener('pointerdown',e=>{if(active!==null&&active!==e.pointerId){blocked=true;return;}blocked=false;active=e.pointerId;document.addEventListener('pointerdown',other,true);document.addEventListener('pointerup',finish,true);document.addEventListener('pointercancel',finish,true);window.addEventListener('blur',blur);});
 button.addEventListener('keydown',()=>{blocked=false;});
 const take=farmActionSnapshot(button,()=>blocked?null:read());return Object.assign(()=>blocked?null:take(),{dispose:blur});
}
/** Four simultaneous materials need a visible exact-quality plan; harvesting remains a direct scene tap. */
export function farmMagmaBedPopup(initial:FarmFacility,hooks:Hooks){
 const account=hooks.self()?.acct,root=h('section.farm-device-popup.farm-machine-popup.farm-magma-popup',{'aria-label':'温育菌床'}),status=h('p.farm-machine-status'),stock=h('div.farm-magma-inputs'),meter=h('progress',{max:1,value:0,'aria-label':'菌床培育进度'}),hint=h('p.farm-machine-copy'),warning=h('p.farm-planter-warning');
 const selections:{red?:string;purple?:string}={};
 const initialSelected=hooks.selected();if(initialSelected?.startsWith('forage_redmushroom'))selections.red=initialSelected;if(initialSelected?.startsWith('forage_purplemushroom'))selections.purple=initialSelected;
 const selectRed=h('select.farm-machine-input',{'aria-label':'红菇品质'}),selectPurple=h('select.farm-machine-input',{'aria-label':'紫菇品质'}),selectors=h('div.farm-magma-selectors',null,selectRed,selectPurple);
 const current=()=>{const f=hooks.facility();return f?.kind==='magma_bed'&&f.id===initial.id&&f.c===initial.c&&f.r===initial.r?f:null;};
 const available=()=>hooks.self()?.acct===account&&hooks.mine()&&hooks.online()&&!hooks.pending()&&!hooks.mounted();
 const plan=()=>selections.red&&selections.purple?farmMagmaBedInputPlan(hooks.self()?.bag??{},{red:selections.red,purple:selections.purple}):null;
 const actionKey=()=>{const f=current();return f?.magmaBed&&available()?farmMagmaBedKey(f):null;};
 const startKey=()=>{const f=current(),p=plan();return f?.magmaBed?.status==='empty'&&available()&&p?JSON.stringify([farmMagmaBedKey(f),p]):null;};
 let confirming:string|null=null,shape='';
 const start=btn('开始温育',()=>{const held=takeStart(),f=current(),inputs=plan();if(held&&held===startKey()&&f?.magmaBed&&inputs)hooks.send({t:'farm',op:'magma-bed-start',id:f.id,c:f.c,r:f.r,expectedRevision:f.magmaBed.revision,expectedInputs:inputs,rid:crypto.randomUUID()});});const takeStart=singlePointerSnapshot(start,startKey);start.classList.add('farm-primary');
 const pick=btn('收回菌床',()=>{const held=takePick(),f=current();if(!held||held!==actionKey()||!f?.magmaBed||f.magmaBed.status==='ready')return;if(f.magmaBed.batch){confirming=held;refresh();}else hooks.send({t:'farm',op:'magma-bed-pick',id:f.id,c:f.c,r:f.r,expectedRevision:f.magmaBed.revision,rid:crypto.randomUUID()});});const takePick=singlePointerSnapshot(pick,actionKey);pick.classList.add('farm-text-button');
 const confirm=btn('放弃本批并收回',()=>{const held=takeConfirm(),f=current();if(held&&held===confirming&&held===actionKey()&&f?.magmaBed?.status==='working'&&f.magmaBed.batch){confirming=null;hooks.send({t:'farm',op:'magma-bed-pick',id:f.id,c:f.c,r:f.r,expectedRevision:f.magmaBed.revision,discardBatchId:f.magmaBed.batch.id,rid:crypto.randomUUID()});}});const takeConfirm=singlePointerSnapshot(confirm,actionKey);
 const cancel=btn('继续温育',()=>{confirming=null;refresh();});
 root.append(h('div.farm-device-heading',null,itemImg('farm_magma_bed',true,1),h('b',null,'温育菌床')),status,selectors,stock,meter,hint,warning,h('div.farm-machine-actions',null,start,pick,confirm,cancel));
 const fill=(select:HTMLSelectElement,key:'red'|'purple',base:string)=>{
  const bag=hooks.self()?.bag??{},ids=[base,...['silver','gold','iridium'].map(q=>base+'_'+q)];
  selections[key]??=ids.find(id=>(bag[id]??0)>0)??base;
  const next=JSON.stringify(ids.map(id=>[id,bag[id]??0]));if(select.dataset.shape!==next){select.dataset.shape=next;select.replaceChildren(...ids.filter(id=>(bag[id]??0)>0||id===selections[key]).map(id=>h('option',{value:id},`${ITEM_BY_ID[id].name} · ${bag[id]??0}`)));}select.value=selections[key]!;
 };
 const refresh=()=>{
  const f=current();root.hidden=!f;if(!f)return;const s=f.magmaBed,empty=s?.status==='empty',mine=hooks.mine(),ready=s?.status==='ready';root.classList.toggle('empty',!!empty&&!confirming);
  if(confirming!==actionKey())confirming=null;status.textContent=farmMagmaBedStatus(f,hooks.now());
  selectors.hidden=!mine||!empty||!!confirming;if(mine&&empty){fill(selectRed,'red','forage_redmushroom');fill(selectPurple,'purple','forage_purplemushroom');}selectRed.disabled=selectPurple.disabled=!available();
  const bag=hooks.self()?.bag??{},inputs=empty?{[selections.red??'forage_redmushroom']:1,[selections.purple??'forage_purplemushroom']:1,farm_wood:2,farm_coal:1}:s?.batch?.inputs;
  const next=mine&&!confirming?JSON.stringify([empty,inputs,empty&&Object.entries(inputs??{}).map(([id])=>bag[id]??0)]):'';
  stock.hidden=!next;if(next!==shape){shape=next;stock.replaceChildren(...Object.entries(inputs??{}).map(([id,n])=>h('div',null,itemImg(id,true,1.5),h('span',null,ITEM_BY_ID[id]?.name??id),h('small',null,empty?`${bag[id]??0} / ${n}`:`已投 ×${n}`))));}
  meter.hidden=!mine||!s?.batch||ready||!!confirming;if(s?.batch)meter.value=Math.max(0,Math.min(1,(Math.max(hooks.now(),s.at)-s.batch.startedAt)/FARM_MAGMA_BED_RULES.durationMs));
  hint.textContent=!mine?'这是主人的温育菌床。':ready?'直接点菌簇收取两份熔岩菇。':empty?'120分 → 普通熔岩菇×2 · 不升品':'离线继续温育；采收后空床，不自动续扣材料。';hint.hidden=!!confirming;
  warning.hidden=!confirming;warning.textContent='收回会放弃已投入材料和本批进度。';
  start.hidden=!mine||!empty||!!confirming;start.disabled=!startKey();pick.hidden=!mine||!!confirming;pick.disabled=!available()||ready;
  confirm.hidden=cancel.hidden=!confirming;confirm.disabled=!available();
 };
 selectRed.addEventListener('change',()=>{selections.red=selectRed.value;refresh();});selectPurple.addEventListener('change',()=>{selections.purple=selectPurple.value;refresh();});refresh();return{root,refresh,dispose:()=>{takeStart.dispose();takePick.dispose();takeConfirm.dispose();}};
}
