import {FARM_SEED_TRADE_BY_ID,FARM_QI_TRIAL,FARM_CRAFTING,ITEM_BY_ID,farmSeedTradePlan,farmSeedTradeProblem,farmInputPlan,type FarmSeedTradeId,type FarmQiTrialState,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

interface TradeHooks {self():SelfState|null;level():number;trial():FarmQiTrialState|undefined;pending():boolean;send(message:FarmMsg):void}
type Detail={root:HTMLElement;refresh:()=>void};
const signature=(items:Record<string,number>|null)=>items?JSON.stringify(Object.entries(items).sort(([a],[b])=>a.localeCompare(b))):'';
const label=(id:string)=>ITEM_BY_ID[id]?.name??id;

/** Reuse the chosen seed/tree detail instead of opening another shop or confirmation. */
export function farmSeedTradeDetail(id:FarmSeedTradeId,hooks:TradeHooks):Detail{
 const def=FARM_SEED_TRADE_BY_ID[id],account=hooks.self()?.acct,root=h('section.farm-seed-trade',{'aria-label':def.name+'交换'}),materials=h('div.farm-seed-group-materials'),stock=h('p.farm-caption'),cost=h('b.farm-price'),output=h('div.farm-output'),reason=h('p.farm-action-note',{'aria-live':'polite'});
 let displayed:Record<string,number>|null=null,shape='',notice='';
 const input=h('input',{type:'number',min:1,max:def.maxQuantity,step:1,value:1,'aria-label':'交换批数'});
 const quantity=h('div.farm-stepper',null,h('span',null,'批数'),btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),input,btn('+',()=>{input.value=String(Math.min(def.maxQuantity,(Number(input.value)||1)+1));refresh();}));
 const unavailable=()=>hooks.self()?.acct!==account?'登录状态已变化，请重新打开':hooks.pending()?'正在交换…':farmSeedTradeProblem(id,hooks.level(),hooks.trial());
 const action=btn('交换种源',()=>{
  if(unavailable())return;const plan=farmSeedTradePlan(id,Number(input.value));if(!plan||((hooks.self()?.coins??0)<plan.coins))return;
  const actual=farmInputPlan(hooks.self()?.bag??{},plan.input)?.items??null;
  if(!actual||signature(actual)!==signature(displayed)){notice='材料有变化，已更新本次所需材料。';refresh();return;}
  hooks.send({t:'farm',op:'seed-trade',trade:id,quantity:Number(input.value),expectedInputs:{...displayed!},rid:crypto.randomUUID()});
 });action.classList.add('farm-primary');
 root.append(h('h3.farm-section-title',null,'育苗交换'),quantity,materials,stock,cost,output,h('div.farm-purchase',null,action,reason));
 const refresh=()=>{
  const bag=hooks.self()?.bag??{},plan=farmSeedTradePlan(id,Number(input.value)),actual=plan?farmInputPlan(bag,plan.input):null;displayed=actual?{...actual.items}:null;
  const key=JSON.stringify([plan?.input,displayed]);if(shape!==key){shape=key;materials.replaceChildren(h('b',null,actual?'本次消耗':'所需材料'),...Object.entries(actual?.items??plan?.input??{}).map(([item,n])=>h('div.farm-ingredient',null,itemImg(item,true,1.5),h('span',null,label(item)),h('b',null,actual?`× ${n}`:`${bag[item]??0} / ${n}`))));}
  stock.textContent=`背包已有 ${bag[def.output]??0} ${id==='banana'||id==='mango'?'株':'份'}`;cost.hidden=!plan?.coins;cost.textContent=`另需 ${plan?.coins??0} 校园币`;
  output.replaceChildren(itemImg(def.output,true,2),h('strong',null,`获得 ${label(def.output)} × ${plan?.count??'—'}`));
  const problem=unavailable()||(!plan?`请输入1–${def.maxQuantity}的整数`:!actual?'材料还没备齐':(hooks.self()?.coins??0)<plan.coins?'校园币不足':'');action.disabled=!!problem;action.textContent=id==='banana'||id==='mango'?'交换树苗':id==='qifruit'?'交换齐豆':'交换种源';reason.textContent=problem||notice||'按上方材料交换，收入背包。';
 };
 input.addEventListener('input',()=>{notice='';refresh();});refresh();return{root,refresh};
}

export function farmQiTrialDetail(hooks:TradeHooks):Detail{
 const rule=FARM_QI_TRIAL,account=hooks.self()?.acct,root=h('section.farm-qi-trial',{'aria-label':rule.name}),status=h('b'),progress=h('progress',{max:rule.target,value:0,'aria-label':'奇趣试种交付进度'}),copy=h('p.farm-caption'),reason=h('p.farm-action-note',{'aria-live':'polite'}),count=h('input',{type:'number',min:1,max:30,step:1,value:1,'aria-label':'交付齐瓜数量'}),preview=h('p.farm-caption');
 let shownStatus:FarmQiTrialState['status']='unclaimed',shownDelivered=0,shownAmount=0;
 const quantity=h('div.farm-stepper',null,h('span',null,'交付份数'),btn('−',()=>{count.value=String(Math.max(1,(Number(count.value)||1)-1));refresh();}),count,btn('+',()=>{count.value=String(Math.min(30,(Number(count.value)||1)+1));refresh();}));
 const action=btn('领取试种',()=>{const state=hooks.trial()??{status:'unclaimed',delivered:0,target:30};if(hooks.pending()||hooks.self()?.acct!==account||hooks.level()<rule.level)return;if(state.status!==shownStatus||state.delivered!==shownDelivered){refresh();return;}if(state.status==='unclaimed')hooks.send({t:'farm',op:'qi-trial-start',rid:crypto.randomUUID()});else if(state.status==='active'){const n=Number(count.value),amount=Math.min(n,hooks.self()?.bag[rule.item]??0,Math.max(0,rule.target-state.delivered));if(!Number.isInteger(n)||n<1||n>30||amount<1)return;if(amount!==shownAmount){refresh();return;}hooks.send({t:'farm',op:'qi-trial-deliver',quantity:shownAmount,rid:crypto.randomUUID()});}});action.classList.add('farm-primary');
 const trade=farmSeedTradeDetail('qifruit',hooks),toggle=btn('材料补种',()=>{trade.root.hidden=!trade.root.hidden;toggle.setAttribute('aria-expanded',String(!trade.root.hidden));});toggle.classList.add('farm-text-button');toggle.setAttribute('aria-expanded','false');trade.root.hidden=true;
 root.append(h('h3.farm-section-title',null,rule.name),status,progress,copy,h('div.farm-output',null,...Object.entries(rule.rewards).map(([id,n])=>h('span.farm-trial-reward',null,itemImg(id,true,2),h('span',null,`${label(id)} × ${n}`)))),quantity,preview,h('div.farm-purchase',null,action,reason),h('p.farm-caption',null,'没有截止时间，种子、作物和加工品都会保留。'),toggle,trade.root);
 const refresh=()=>{
  const state=hooks.trial()??{status:'unclaimed',delivered:0,target:30},started=state.status!=='unclaimed',done=state.status==='completed',bag=hooks.self()?.bag[rule.item]??0,n=Number(count.value),valid=Number.isInteger(n)&&n>=1&&n<=30;
  status.textContent=done?'试种已完成':started?`已交付 ${state.delivered} / ${rule.target} 份`:`农耕${rule.level}级 · 首次领取${rule.starterCount}颗齐豆`;progress.value=state.delivered;progress.hidden=!started;
  copy.textContent=done?'园艺奖励已收入背包，仍可继续种植、制种与加工。':started?'齐瓜可以先制种扩大种植，也可以分次交来。':'种出并交付30份普通齐瓜，完成后获得下方奖励。';quantity.hidden=preview.hidden=!started||done;
  shownStatus=state.status;shownDelivered=state.delivered;shownAmount=valid?Math.min(n,bag,Math.max(0,rule.target-state.delivered)):0;
  preview.textContent=`背包 ${bag} 份 · 本次交 ${shownAmount} 份`;
  const problem=hooks.self()?.acct!==account?'登录状态已变化，请重新打开':hooks.pending()?'正在处理…':hooks.level()<rule.level?`农耕${rule.level}级开放试种`:started&&!done?(!valid?'请输入1–30的整数':!bag?'先收获齐瓜，再来交付。':''):'';
  action.hidden=done;action.disabled=!!problem;action.textContent=started?'交付齐瓜':'领取试种齐豆';reason.textContent=problem||(done?'奖励仅领取一次。':started?'只扣本次实际交付的果实。':`首次领取${rule.starterCount}颗齐豆，不扣材料。`);toggle.hidden=!started;if(!started)trade.root.hidden=true;trade.refresh();
 };count.addEventListener('input',refresh);refresh();return{root,refresh};
}

export function farmFiberSeedDetail(hooks:TradeHooks):Detail{
 const recipe=FARM_CRAFTING.find(r=>r.id==='fiber_seed')!,account=hooks.self()?.acct,root=h('section.farm-seed-trade'),materials=h('div.farm-seed-group-materials'),reason=h('p.farm-action-note'),output=h('div.farm-output');let displayed:Record<string,number>|null=null,key='';
 const input=h('input',{type:'number',min:1,max:20,step:1,value:1,'aria-label':'纤维种制作批数'}),quantity=h('div.farm-stepper',null,h('span',null,'批数'),btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),input,btn('+',()=>{input.value=String(Math.min(20,(Number(input.value)||1)+1));refresh();}));
 const plan=()=>{const n=Number(input.value);return Number.isInteger(n)&&n>=1&&n<=20?{quantity:n,input:Object.fromEntries(Object.entries(recipe.input).map(([id,count])=>[id,count*n]))}:null;};
 const action=btn('配制纤维种',()=>{const p=plan();if(!p||hooks.pending()||hooks.self()?.acct!==account||hooks.level()<recipe.level)return;const current=farmInputPlan(hooks.self()?.bag??{},p.input)?.items??null;if(!current||signature(current)!==signature(displayed)){refresh();return;}hooks.send({t:'farm',op:'craft',recipe:recipe.id,quantity:p.quantity,expectedInputs:{...displayed!},rid:crypto.randomUUID()});});action.classList.add('farm-primary');
 root.append(h('h3.farm-section-title',null,'园艺配种'),h('p.farm-caption',null,'混合种、树液与木料配成纤维种；成熟后用镰刀收材料。'),quantity,materials,output,h('div.farm-purchase',null,action,reason));
 const refresh=()=>{const p=plan(),bag=hooks.self()?.bag??{},actual=p?farmInputPlan(bag,p.input):null;displayed=actual?.items??null;const next=JSON.stringify([p?.input,displayed]);if(next!==key){key=next;materials.replaceChildren(...Object.entries(displayed??p?.input??{}).map(([id,n])=>h('div.farm-ingredient',null,itemImg(id,true,1.5),h('span',null,label(id)),h('b',null,displayed?`× ${n}`:`${bag[id]??0} / ${n}`))));}output.replaceChildren(itemImg(recipe.output,true,2),h('strong',null,`获得 ${label(recipe.output)} × ${p?p.quantity*recipe.count:'—'}`));const problem=hooks.self()?.acct!==account?'登录状态已变化，请重新打开':hooks.pending()?'正在配制…':hooks.level()<recipe.level?`农耕${recipe.level}级开放`:!p?'请输入1–20的整数':!actual?'材料还没备齐':'';action.disabled=!!problem;reason.textContent=problem||'只消耗所列材料，不扣校园币。';};input.addEventListener('input',refresh);refresh();return{root,refresh};
}
