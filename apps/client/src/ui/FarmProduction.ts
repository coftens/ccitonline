import { FARM_FACILITIES,FARM_STACK_MAX,ITEM_BY_ID,farmIsMachine,farmStorageCapacity,farmMachineInputPlan,
  type FarmFacility,type FarmMsg,type FarmStack,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';
import { farmHopperInputPlan,farmMachineAcceptsItem } from './FarmMachine';
import './FarmProduction.css';

interface ProductionHooks {
  facility():FarmFacility|undefined;
  below():FarmFacility|undefined;
  self():SelfState|null;
  pending():boolean;
  now():number;
  send(message:FarmMsg):void;
}
const name=(id:string)=>ITEM_BY_ID[id]?.name??id;
const rid=()=>crypto.randomUUID();
const text=(value:string)=>h('p.farm-caption',null,value);
const bagItems=(self:SelfState|null)=>[...new Set([...(self?.inventoryOrder??[]).filter((id):id is string=>!!id),...Object.keys(self?.bag??{})])].filter(id=>!!ITEM_BY_ID[id]&&(self?.bag[id]??0)>0);

/** Players open storage deliberately; all content, capacities and transfers come back from the server. */
export function farmProductionPanel(initial:FarmFacility,hooks:ProductionHooks):{root:HTMLElement;refresh:()=>void}{
  const hopper=initial.kind==='hopper',root=h('div.farm-card-body.farm-production.farm-storage-panel'),status=h('p.farm-storage-note',{'aria-live':'polite'});
  const title=h('h3.farm-section-title'),capacityText=text(''),heroIcon=h('span.farm-storage-hero-icon');
  root.append(h('div.farm-detail-hero',null,heroIcon,h('div',null,title,capacityText)));
  const feed=h('div.farm-hopper-flow'),feedTarget=h('strong'),feedState=h('p');
  if(hopper)feed.append(h('div',null,itemImg('farm_hopper',true,2),h('span',{'aria-hidden':'true'},'↓'),feedTarget),feedState);
  let mode:'deposit'|'withdraw'='deposit',selected='',shape='',heroKind='',detailKey='',nameTouched=false;
  const tabs=h('div.farm-tabs'),deposit=btn('从背包存入',()=>{mode='deposit';selected='';quantity.value='1';refresh();}),withdraw=btn(hopper?'从料斗取出':'从箱内取出',()=>{mode='withdraw';selected='';quantity.value='1';refresh();});
  deposit.classList.add('farm-tab');withdraw.classList.add('farm-tab');tabs.append(deposit,withdraw);
  const grid=h('div.farm-storage-grid',{'aria-label':'选择存取物品'}),empty=text(''),detail=h('div.farm-storage-detail');
  const quantity=h('input',{type:'number',min:1,max:FARM_STACK_MAX,step:1,value:1,'aria-label':'存取数量',inputMode:'numeric'});
  const available=()=>mode==='deposit'?hooks.self()?.bag[selected]??0:(hooks.facility()?.slots??[]).reduce((sum,s)=>sum+(s?.item===selected?s.count:0),0);
  const slotsFor=(facility:FarmFacility|undefined)=>(Array.from({length:farmStorageCapacity(facility?.kind??initial.kind)},(_,i)=>facility?.slots?.[i]??null));
  const freeSpace=()=>slotsFor(hooks.facility()).reduce((sum,s)=>sum+(!s?FARM_STACK_MAX:s.item===selected?FARM_STACK_MAX-s.count:0),0);
  const maxTransfer=()=>Math.min(FARM_STACK_MAX,available(),mode==='deposit'?freeSpace():Infinity);
  const minus=btn('−',()=>{quantity.value=String(Math.max(1,(Number(quantity.value)||1)-1));refresh();}),plus=btn('+',()=>{quantity.value=String(Math.min(Math.max(1,maxTransfer()),(Number(quantity.value)||1)+1));refresh();}),all=btn('全部',()=>{quantity.value=String(Math.max(1,maxTransfer()));refresh();});
  minus.setAttribute('aria-label','减少一份');plus.setAttribute('aria-label','增加一份');
  const action=btn('',()=>{const count=Number(quantity.value);if(selected&&Number.isSafeInteger(count)&&count>0&&count<=maxTransfer()&&!hooks.pending())hooks.send({t:'farm',op:mode==='deposit'?'chest-deposit':'chest-withdraw',c:initial.c,r:initial.r,item:selected,quantity:count,rid:rid()});});action.classList.add('farm-primary');
  quantity.addEventListener('input',()=>refresh());
  const controls=h('div.farm-storage-controls',null,h('div.farm-storage-transfer',null,h('span',null,'数量'),minus,quantity,plus,all),action,status);
  const detailScroll=h('div.farm-production-detail-scroll',{tabIndex:0,'aria-label':hopper?'料斗与物品详情':'储物与物品详情'},detail,...(hopper?[feed]:[]));
  root.append(h('div.farm-production-workspace',null,h('div.farm-production-items',null,tabs,h('div.farm-production-grid-scroll',null,grid,empty)),h('div.farm-production-inspector',null,detailScroll,controls)));
  const management=h('details.farm-storage-management'),summary=h('summary',null,hopper?'料斗管理':'箱子管理'),tools=h('div.farm-storage-tools');management.append(summary,tools);
  const nameInput=h('input',{type:'text',maxLength:24,'aria-label':'箱子名称，最多12字',placeholder:'给箱子起个名字'}),nameCount=h('span.farm-storage-name-count'),nameNote=text('');
  const saveName=btn('保存名称',()=>{const value=nameInput.value.trim();if([...value].length<=12&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)&&!hooks.pending())hooks.send({t:'farm',op:'chest-rename',c:initial.c,r:initial.r,name:value,rid:rid()});});
  nameInput.addEventListener('input',()=>{nameTouched=true;refresh();});
  const sort=btn('整理箱内物品',()=>hooks.send({t:'farm',op:'chest-sort',c:initial.c,r:initial.r,rid:rid()}));
  const upgrade=btn('用大箱扩至70格',()=>{if((hooks.self()?.bag.farm_big_chest??0)>0&&hooks.facility()?.kind==='chest'&&!hooks.pending())hooks.send({t:'farm',op:'chest-upgrade',c:initial.c,r:initial.r,rid:rid()});});
  const upgradeHint=text('消耗大储物箱 ×1 · 保留物品与箱名 · 返还普通箱');
  const pick=btn(hopper?'收回料斗':'收回空箱',()=>{if(hooks.facility()&&!hooks.pending()&&!slotsFor(hooks.facility()).some(Boolean))hooks.send({t:'farm',op:'facility-pick',c:initial.c,r:initial.r,rid:rid()});});
  if(!hopper)tools.append(h('div.farm-storage-name',null,nameInput,nameCount,saveName),nameNote,h('div.farm-storage-manage-actions',null,sort,upgrade),upgradeHint);
  tools.append(pick,text(hopper?'空料斗可收回':'空箱可收回'));detailScroll.append(management);
  const refresh=()=>{
    const facility=hooks.facility(),kind=facility?.kind??initial.kind,capacity=farmStorageCapacity(kind),slots=slotsFor(facility),self=hooks.self(),bag=self?.bag??{},pending=hooks.pending();
    title.textContent=facility?.name||FARM_FACILITIES[kind].name;capacityText.textContent=`${slots.filter(Boolean).length} / ${capacity} 格已用 · 每格最多 ${FARM_STACK_MAX} 份`;
    if(heroKind!==kind){heroKind=kind;heroIcon.replaceChildren(itemImg(FARM_FACILITIES[kind].item,true,3));}
    const below=hopper?hooks.below():undefined,machine=below&&farmIsMachine(below.kind)?below:undefined;
    if(hopper){
      const plan=farmHopperInputPlan(facility,machine);
      feedTarget.textContent=machine?`南侧：${FARM_FACILITIES[machine.kind].name}`:'南侧一格未连接加工机';
      feedState.textContent=!machine?'':machine.job?machine.job.readyAt<=hooks.now()?`成品待领 · ${plan?'领取后续批':'下批原料不足'}`:'加工中 · 领取后续批':plan?`${name(plan.input)} ×${plan.inputCount} → ${name(plan.output)} ×${plan.count} · ${plan.minutes}分钟`:'原料不足或不兼容';
    }
    const items=bagItems(self),selectionPresent=mode==='deposit'?items.includes(selected):slots.some(s=>s?.item===selected);
    if(!selectionPresent){
      const preferred=machine?items.find(item=>farmMachineInputPlan(machine.kind,bag,undefined,item))??items.find(item=>farmMachineAcceptsItem(machine.kind,item)):undefined;
      selected=mode==='deposit'?preferred??items[0]??'':slots.find(Boolean)?.item??'';quantity.value='1';
    }
    const signature=JSON.stringify([kind,mode,mode==='deposit'?items.map(id=>[id,bag[id]]):slots]);
    if(signature!==shape){
      shape=signature;const entries:(FarmStack|null)[]=mode==='deposit'?items.map(item=>({item,count:bag[item]})):slots;
      grid.replaceChildren(...entries.map((stack,index)=>{
        const cell=btn('',()=>{if(!stack)return;selected=stack.item;quantity.value='1';refresh();});cell.classList.add('farm-storage-slot');cell.disabled=!stack;cell.setAttribute('aria-pressed',String(stack?.item===selected));
        cell.setAttribute('aria-label',stack?`${mode==='deposit'?'背包':'箱内'}第${index+1}格，${name(stack.item)}，${stack.count}份`:`第${index+1}格，空`);
        if(stack){cell.dataset.item=stack.item;cell.title=name(stack.item);cell.classList.toggle('on',stack.item===selected);cell.append(itemImg(stack.item,true,2),h('small',null,String(stack.count)));}return cell;
      }));
    }
    for(const cell of grid.children){const on=(cell as HTMLElement).dataset.item===selected;cell.classList.toggle('on',on);cell.setAttribute('aria-pressed',String(on));}
    deposit.classList.toggle('on',mode==='deposit');withdraw.classList.toggle('on',mode==='withdraw');deposit.setAttribute('aria-pressed',String(mode==='deposit'));withdraw.setAttribute('aria-pressed',String(mode==='withdraw'));
    grid.setAttribute('aria-label',mode==='deposit'?'背包物品':`${hopper?'料斗':'储物箱'}${capacity}格`);empty.hidden=mode!=='deposit'||items.length>0;empty.textContent='暂无可存入物品';
    const count=available(),max=maxTransfer();
    if(document.activeElement!==quantity&&Number.isSafeInteger(Number(quantity.value)))quantity.value=String(Math.max(1,Math.min(Number(quantity.value),max)));
    const n=Number(quantity.value),valid=Number.isSafeInteger(n)&&n>0&&n<=max,newDetail=JSON.stringify([selected,mode,count]);
    if(newDetail!==detailKey){detailKey=newDetail;detail.replaceChildren(...(selected?[itemImg(selected,true,2),h('div',null,h('b',null,name(selected)),text(`${mode==='deposit'?'背包':hopper?'料斗':'箱内'}可用 ${count} 份`))]:[text(mode==='deposit'?'未选物品':hopper?'料斗为空':'箱子为空')]));}
    quantity.max=String(Math.max(1,max));quantity.disabled=pending||!selected||max<1;minus.disabled=pending||!selected||n<=1;plus.disabled=pending||!selected||n>=max;all.disabled=pending||max<1;all.textContent=count>FARM_STACK_MAX?'最多999':'全部';
    action.textContent=`${mode==='deposit'?'存入':'取回'}${valid?` ${n} 份`:''}`;action.disabled=!facility||pending||!valid;
    const feedHint=machine&&!farmMachineAcceptsItem(machine.kind,selected)?`此物品不适用于${FARM_FACILITIES[machine.kind].name}`:'';
    status.textContent=!facility?'设施已收回。':pending?'正在处理…':!selected?'':mode==='deposit'&&max<1?'储物空间不足':!valid?`数量应为1–${max}的整数。`:hopper&&mode==='deposit'?feedHint:'';
    status.hidden=!status.textContent;
    pick.disabled=!facility||pending||slots.some(Boolean);
    if(!hopper){
      const saved=facility?.name??'';if(!nameTouched||nameInput.value.trim()===saved){nameInput.value=saved;nameTouched=false;}
      const value=nameInput.value.trim(),validName=[...value].length<=12&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
      nameCount.textContent=`${[...value].length}/12`;nameInput.disabled=pending;saveName.disabled=!facility||pending||!validName||value===saved;nameNote.textContent=validName?'留空恢复默认箱名':'箱名限12字，不含控制字符';
      sort.disabled=!facility||pending||!slots.some(Boolean);upgrade.hidden=upgradeHint.hidden=kind!=='chest';upgrade.disabled=!facility||pending||(bag.farm_big_chest??0)<1;
      upgrade.title=(bag.farm_big_chest??0)>0?'保留物品与名称，普通箱返还':'需要大储物箱 ×1';
    }
  };
  return {root,refresh};
}
