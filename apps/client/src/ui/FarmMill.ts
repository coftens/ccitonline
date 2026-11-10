import { FARM_MILL,ITEM_BY_ID,farmMillInputAllowed,farmMillPlan,type FarmMillMsg,type FarmMillState,type FarmStack,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { Card,note } from './Card';
import { btn,h } from './Sheet';
import './FarmManagement.css';
import './FarmMill.css';

interface MillHooks {self():SelfState|null;card:Card;login():void;nearby():boolean;send(message:FarmMillMsg):void}
const name=(item:string)=>ITEM_BY_ID[item]?.name??item;
const totals=(slots:readonly (FarmStack|null)[])=>{const result:Record<string,number>={};for(const s of slots)if(s)result[s.item]=(result[s.item]??0)+s.count;return result;};
const entries=(slots:readonly (FarmStack|null)[])=>Object.entries(totals(slots)).map(([item,count])=>({item,count}));
const stockSize=(slots:readonly (FarmStack|null)[])=>slots.filter(Boolean).length;

/** One player's persistent mill stores, displayed only while they deliberately manage the public workbench. */
export class FarmMillUI {
  private state:FarmMillState|null=null;
  private account:number|null=null;
  private root:HTMLElement|null=null;
  private refreshPanel:(()=>void)|null=null;
  private pending:{rid:string;until:number}|null=null;
  private offset=0;
  private nextRefresh=0;
  private nextSync=0;
  private syncing=false;
  private syncFloor=0;
  private recovering=false;
  private readonly syncRequests=new Set<string>();
  private notice='';
  private noticeUntil=0;
  private destroyed=false;
  constructor(private readonly hooks:MillHooks){this.account=hooks.self()?.acct??null;document.addEventListener('keydown',this.escape,true);}
  private readonly escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&this.opened)this.close();};
  private get opened(){return !!this.root?.isConnected&&this.hooks.card.open;}
  private get now(){return Date.now()+this.offset;}
  private get busy(){return this.syncing||!!this.pending&&performance.now()<this.pending.until;}
  open():boolean{
    if(this.destroyed)return false;
    const acct=this.hooks.self()?.acct??null;if(acct===null){this.hooks.login();return true;}
    if(!this.hooks.nearby()){note('请走近磨坊工作台');return true;}
    if(acct!==this.account){this.reset();this.account=acct;}
    this.close();this.syncing=true;this.syncFloor=this.state?.at??0;this.recovering=false;this.notice='';this.noticeUntil=0;this.build();this.requestSnapshot();return true;
  }
  receive(state:FarmMillState){
    if(this.destroyed)return;const acct=this.hooks.self()?.acct??null;
    if(acct===null||state.acct!==acct)return;
    if(acct!==this.account){this.reset();this.account=acct;}
    if(!Number.isFinite(state.at)||this.state&&state.at<this.state.at)return;
    this.state=state;this.offset=state.at-Date.now();
    if(this.syncing&&state.rid&&this.syncRequests.has(state.rid)&&state.at>=this.syncFloor&&state.accepted!==false){this.syncing=false;this.syncRequests.clear();if(this.recovering){this.notice='库存已更新，请核对数量';this.noticeUntil=performance.now()+4000;}this.recovering=false;}
    if(this.pending&&this.pending.rid===state.rid){this.pending=null;if(state.reason){this.notice=state.reason;this.noticeUntil=performance.now()+6000;}else if(state.accepted&&state.effect){const e=state.effect;this.notice=e.kind==='start'?'开始加工 · 15分钟':`${e.kind==='deposit'?'已存入':e.kind==='collect'?'已领取':'已取回'}${e.item?name(e.item):''}${e.count?` × ${e.count}`:''}`;this.noticeUntil=performance.now()+4000;}}
    this.refreshPanel?.();
  }
  update(){
    if(this.destroyed)return;const acct=this.hooks.self()?.acct??null;
    if(acct!==this.account){this.reset();this.account=acct;}
    if(!this.root)return;
    if(!this.opened||!this.hooks.nearby()){this.close();return;}
    const now=performance.now();
    if(this.pending&&now>=this.pending.until){this.pending=null;this.syncing=true;this.syncFloor=this.state?.at??0;this.syncRequests.clear();this.recovering=true;this.notice='尚未收到本次回执，正在核对库存；暂不重复提交。';this.noticeUntil=Infinity;this.requestSnapshot();}
    if(now>=this.nextSync&&(this.syncing||this.state?.batch&&this.state.batch.readyAt<=this.now))this.requestSnapshot();
    if(now>=this.nextRefresh){this.nextRefresh=now+200;this.refreshPanel?.();}
  }
  reset(){this.close();this.state=null;this.pending=null;this.offset=0;this.notice='';this.noticeUntil=0;}
  private close(){const own=!!this.root?.isConnected;this.root?.remove();this.root=null;this.refreshPanel=null;this.syncing=false;this.recovering=false;this.syncRequests.clear();this.nextSync=0;if(own)this.hooks.card.hide();document.getElementById('card')?.classList.remove('farm-mill-card');}
  private requestSnapshot(){const rid=crypto.randomUUID();if(this.syncing){this.syncRequests.add(rid);if(this.syncRequests.size>8)this.syncRequests.delete(this.syncRequests.values().next().value!);}this.nextSync=performance.now()+2000;this.hooks.send({t:'farmMill',op:'state',rid});}
  private send(message:Exclude<FarmMillMsg,{op:'state'}>){
    if(this.busy||!this.hooks.nearby()||this.state?.acct!==this.hooks.self()?.acct)return;
    this.pending={rid:message.rid,until:performance.now()+5000};this.hooks.send(message);this.refreshPanel?.();
  }
  private build(){
    const root=h('div.farm-mill-panel'),notice=h('p.farm-mill-notice',{role:'status','aria-live':'polite','aria-atomic':'true'});
    root.append(notice);
    let mode:'deposit'|'withdraw-input'='deposit',selectedInput='',selectedOutput='',inputShape='',outputShape='',planShape='';
    const inputHeading=h('h3',null,'备料'),inputCapacity=h('span'),inputSection=h('section.farm-mill-section.farm-mill-input');
    const inputTitle=h('div.farm-mill-section-title',null,inputHeading,inputCapacity),tabs=h('div.farm-mill-tabs');
    const deposit=btn('背包原料',()=>{mode='deposit';selectedInput='';inputQty.value='1';refresh();}),withdraw=btn('待加工仓',()=>{mode='withdraw-input';selectedInput='';inputQty.value='1';refresh();});tabs.append(deposit,withdraw);
    const inputGrid=h('div.farm-mill-grid',{'aria-label':'原料物品'}),inputEmpty=h('p.farm-mill-copy'),inputName=h('p.farm-mill-selection'),inputQty=h('input',{type:'number',min:1,max:FARM_MILL.stackMax,step:1,value:1,inputMode:'numeric','aria-label':'原料存取数量'});
    const inputAction=btn('',()=>{const n=Number(inputQty.value);if(selectedInput&&Number.isSafeInteger(n)&&n>0&&n<=inputMaximum())this.send({t:'farmMill',op:mode,item:selectedInput,quantity:n,rid:crypto.randomUUID()});});inputAction.classList.add('farm-mill-primary');
    const inputMaximum=()=>{const state=this.state;if(!state)return 0;const available=mode==='deposit'?this.hooks.self()?.bag[selectedInput]??0:totals(state.input)[selectedInput]??0;if(mode!=='deposit')return Math.min(available,FARM_MILL.stackMax);const free=state.input.reduce((sum,s)=>sum+(!s?FARM_MILL.stackMax:s.item===selectedInput?FARM_MILL.stackMax-s.count:0),0);return Math.min(available,FARM_MILL.stackMax,free);};
    const inputControls=this.transferControls(inputQty,inputMaximum,()=>refresh());inputSection.append(inputTitle,tabs,inputGrid,inputEmpty,inputName,inputControls,inputAction);
    const batchSection=h('section.farm-mill-section.farm-mill-batch'),batchTitle=h('h3',null,'本批加工'),batchStatus=h('span'),batchPreview=h('div.farm-mill-preview'),progress=h('progress',{max:1,value:0,'aria-label':'磨坊本批进度'}),batchHint=h('p.farm-mill-copy');
    const start=btn('开始本批 · 15分钟',()=>{const state=this.state;if(state&&!state.batch&&farmMillPlan(state.input,state.output).fits)this.send({t:'farmMill',op:'start',rid:crypto.randomUUID()});});start.classList.add('farm-mill-primary');
    batchSection.append(h('div.farm-mill-section-title',null,batchTitle,batchStatus),batchPreview,progress,batchHint,start);
    const outputSection=h('section.farm-mill-section.farm-mill-output'),outputCapacity=h('span'),outputGrid=h('div.farm-mill-grid',{'aria-label':'成品仓'}),outputEmpty=h('p.farm-mill-copy'),outputName=h('p.farm-mill-selection'),outputQty=h('input',{type:'number',min:1,max:FARM_MILL.stackMax,step:1,value:1,inputMode:'numeric','aria-label':'成品领取数量'});
    const outputMaximum=()=>Math.min(FARM_MILL.stackMax,totals(this.state?.output??[])[selectedOutput]??0),collect=btn('领取成品',()=>{const n=Number(outputQty.value);if(selectedOutput&&Number.isSafeInteger(n)&&n>0&&n<=outputMaximum())this.send({t:'farmMill',op:'collect',item:selectedOutput,quantity:n,rid:crypto.randomUUID()});});collect.classList.add('farm-mill-primary');
    const outputControls=this.transferControls(outputQty,outputMaximum,()=>refresh());outputSection.append(h('div.farm-mill-section-title',null,h('h3',null,'成品'),outputCapacity),outputGrid,outputEmpty,outputName,outputControls,collect);
    root.append(inputSection,outputSection,batchSection);
    const refresh=()=>{
      const state=this.state,locked=this.busy||!state,bag=this.hooks.self()?.bag??{},nextInput=state?.input??[],output=state?.output??[],batch=state?.batch,plan=farmMillPlan(nextInput,output);
      const message=this.syncing&&!this.recovering?'正在同步磨坊…':performance.now()<this.noticeUntil?this.notice:'';notice.hidden=!message;notice.textContent=message;
      inputHeading.textContent=batch?'下一批备料':'备料';inputCapacity.textContent=`${stockSize(nextInput)} / ${FARM_MILL.inputSlots} 格`;outputCapacity.textContent=`${stockSize(output)} / ${FARM_MILL.outputSlots} 格`;
      const bagOrder=[...new Set([...(this.hooks.self()?.inventoryOrder??[]).filter((id):id is string=>!!id),...Object.keys(bag)])];
      const inputItems=mode==='deposit'?bagOrder.filter(id=>farmMillInputAllowed(id)&&bag[id]>0).map(item=>({item,count:bag[item]})):entries(nextInput);
      if(!inputItems.some(s=>s.item===selectedInput)){selectedInput=inputItems[0]?.item??'';inputQty.value='1';}
      const shape=JSON.stringify([mode,inputItems]);if(shape!==inputShape){inputShape=shape;this.drawItems(inputGrid,inputItems,item=>{selectedInput=item;inputQty.value='1';refresh();});}
      this.markSelected(inputGrid,selectedInput);deposit.classList.toggle('on',mode==='deposit');withdraw.classList.toggle('on',mode==='withdraw-input');deposit.setAttribute('aria-pressed',String(mode==='deposit'));withdraw.setAttribute('aria-pressed',String(mode==='withdraw-input'));
      inputEmpty.hidden=inputItems.length>0;inputEmpty.textContent=!state?'正在同步个人磨坊…':mode==='deposit'?'背包没有小麦、稻谷或甜菜。':'待加工仓为空';inputName.hidden=!selectedInput;inputName.textContent=selectedInput?`${name(selectedInput)} · ${mode==='deposit'?'背包':'待加工仓'} ${inputItems.find(s=>s.item===selectedInput)?.count??0} 份`:'';
      inputControls.hidden=!selectedInput;this.refreshControls(inputControls,inputQty,inputMaximum(),locked);inputAction.hidden=!selectedInput;inputAction.textContent=`${mode==='deposit'?'存入':'取回'} ${Number(inputQty.value)||1} 份`;inputAction.disabled=locked||!selectedInput||!this.quantityValid(inputQty,inputMaximum());
      const shownInputs=batch?.inputs??plan.inputs,shownOutputs=batch?.outputs??plan.outputs,newPlan=JSON.stringify([shownInputs,shownOutputs]);
      if(newPlan!==planShape){planShape=newPlan;batchPreview.replaceChildren();if(shownInputs.length){batchPreview.append(this.stackSummary(shownInputs),h('span.farm-mill-arrow',{'aria-hidden':'true'},'↓'),this.stackSummary(shownOutputs));}}
      batchPreview.hidden=!shownInputs.length;progress.hidden=!batch;
      if(batch){const left=Math.max(0,batch.readyAt-this.now),seconds=Math.ceil(left/1000);batchStatus.textContent=left?`${Math.floor(seconds/60)}分${String(seconds%60).padStart(2,'0')}秒`:'正在确认成品';progress.value=Math.min(1,Math.max(0,(this.now-batch.startedAt)/(batch.readyAt-batch.startedAt)));batchHint.textContent='本批原料不可撤回 · 不自动续批';}
      else{batchStatus.textContent=shownInputs.length?`${shownInputs.reduce((n,s)=>n+s.count,0)} 份原料`:'待备料';batchHint.textContent=!state?'等待个人仓库状态。':plan.fits?'加工仓内全部原料 · 15分钟 · 成品为普通品质':plan.reason??'请先备料。';}
      start.hidden=!!batch;start.disabled=locked||!plan.fits;
      const outputItems=entries(output);if(!outputItems.some(s=>s.item===selectedOutput)){selectedOutput=outputItems[0]?.item??'';outputQty.value='1';}
      const outputKey=JSON.stringify(outputItems);if(outputKey!==outputShape){outputShape=outputKey;this.drawItems(outputGrid,outputItems,item=>{selectedOutput=item;outputQty.value='1';refresh();});}
      this.markSelected(outputGrid,selectedOutput);outputEmpty.hidden=outputItems.length>0;outputEmpty.textContent=batch?'本批完成后入仓':'成品仓为空。';outputName.hidden=!selectedOutput;outputName.textContent=selectedOutput?`${name(selectedOutput)} · 可领取 ${totals(output)[selectedOutput]} 份`:'';
      outputControls.hidden=collect.hidden=!selectedOutput;this.refreshControls(outputControls,outputQty,outputMaximum(),locked);collect.textContent=`领取 ${Number(outputQty.value)||1} 份`;collect.disabled=locked||!this.quantityValid(outputQty,outputMaximum());
    };
    inputQty.addEventListener('input',refresh);outputQty.addEventListener('input',refresh);
    for(const type of ['pointerdown','pointerup','click','dblclick'])root.addEventListener(type,event=>event.stopPropagation());
    for(const type of ['keydown','keyup','keypress'])root.addEventListener(type,event=>{if((event as KeyboardEvent).key!=='Escape')event.stopPropagation();});
    this.root=root;this.refreshPanel=refresh;const card=document.getElementById('card');card?.classList.remove('farm-card');card?.classList.add('farm-mill-card');
    this.hooks.card.show({title:FARM_MILL.name,tag:'个人批次',pages:[[root]],actions:[{label:'×',run:()=>this.close()}]});document.querySelector('#card-actions button')?.setAttribute('aria-label','关闭磨坊');refresh();const body=document.getElementById('card-body');if(body)body.scrollTop=0;
  }
  private quantityValid(input:HTMLInputElement,max:number){const n=Number(input.value);return Number.isSafeInteger(n)&&n>0&&n<=max;}
  private transferControls(input:HTMLInputElement,max:()=>number,refresh:()=>void){
    const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),plus=btn('+',()=>{input.value=String(Math.min(Math.max(1,max()),(Number(input.value)||1)+1));refresh();}),all=btn('最多',()=>{input.value=String(Math.max(1,max()));refresh();});minus.setAttribute('aria-label','减少一份');plus.setAttribute('aria-label','增加一份');
    return h('div.farm-mill-quantity',null,h('span',null,'数量'),minus,input,plus,all);
  }
  private refreshControls(root:HTMLElement,input:HTMLInputElement,max:number,locked:boolean){
    if(document.activeElement!==input&&Number.isSafeInteger(Number(input.value)))input.value=String(Math.max(1,Math.min(Number(input.value),max)));input.max=String(Math.max(1,max));input.disabled=locked||max<=0;
    const buttons=root.querySelectorAll('button');buttons[0].disabled=locked||max<=0||Number(input.value)<=1;buttons[1].disabled=locked||max<=0||Number(input.value)>=max;buttons[2].disabled=locked||max<=0;
  }
  private drawItems(root:HTMLElement,items:FarmStack[],choose:(item:string)=>void){root.replaceChildren(...items.map(s=>{const button=btn('',()=>choose(s.item));button.classList.add('farm-mill-slot');button.dataset.item=s.item;button.setAttribute('aria-label',`${name(s.item)}，${s.count}份`);button.title=name(s.item);button.append(itemImg(s.item,true,2),h('small',null,String(s.count)));return button;}));}
  private markSelected(root:HTMLElement,selected:string){for(const child of root.children){const on=(child as HTMLElement).dataset.item===selected;child.classList.toggle('on',on);child.setAttribute('aria-pressed',String(on));}}
  private stackSummary(slots:FarmStack[]){return h('div.farm-mill-stack-summary',null,...entries(slots).map(s=>h('div',null,itemImg(s.item,true,1.5),h('span',null,`${name(s.item)} × ${s.count}`))));}
  inspect(){return {open:this.opened,acct:this.state?.acct??null,pending:this.busy,syncing:this.syncing,input:stockSize(this.state?.input??[]),output:stockSize(this.state?.output??[]),batch:this.state?.batch?.id??null};}
  destroy(){if(this.destroyed)return;this.reset();this.destroyed=true;document.removeEventListener('keydown',this.escape,true);}
}
