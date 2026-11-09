import {FARM_SPECIAL_WOOD_SEEDS,FARM_SPECIAL_WOOD_RECIPES,FARM_WOOD_TREES,FARM_MYSTIC_TRIAL_ITEMS,FARM_MYSTIC_TRIAL,farmSpecialWoodlandInitial,farmMysticTrialComplete,ITEM_BY_ID,type FarmSpecialWoodKind,type FarmSpecialWoodlandState,type FarmMsg,type SelfState} from '@cziu/shared';
import {farmMaterialTrade,farmActionSnapshot} from './FarmMaterialTrade';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

interface Hooks {self():SelfState|null;level():number;state():FarmSpecialWoodlandState|undefined;pending():boolean;online?():boolean;mine():boolean;now():number;send(message:FarmMsg):void}
const duration=(minutes:number)=>minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60?minutes%60+'分钟':''}`:`${minutes}分钟`;
export function farmSpecialWoodSeedDetail(kind:FarmSpecialWoodKind,hooks:Hooks){
 const seed=FARM_SPECIAL_WOOD_SEEDS.find(s=>s.kind===kind)!,tree=FARM_WOOD_TREES[kind];
 const descriptions:Record<FarmSpecialWoodKind,string>={mushroom:'镰刀采一份蘑菇，或挂桶领取；普通、普通、红菇、普通、紫菇依次循环，每批60分钟。重型桶也不会加快。',mystic:'采集器产神秘糖浆；不挂桶时可用斧头修枝采硬木。不摇种、不自行散种。',green_rain:'两种固定树形，成熟后长苔；保留成熟苔藓能促进附近合格树长苔。不能挂采集器。',fern:'镰刀采嫩芽，或挂桶收蕨菜；无桶60分钟2份、普通桶40分钟1份、重型20分钟1份。装卸只改变下一批。'};
 const trade=farmMaterialTrade({...seed,maxQuantity:5,description:`约${duration(tree.growthMs/60000)}长成。${descriptions[kind]} 不用浇水，冬季保留成株与产物。`},{...hooks,problem:()=>seed.requiresTrial&&!farmMysticTrialComplete((hooks.state()??farmSpecialWoodlandInitial()).trial)?'先完成下方的特殊育林试验':null,submit:(quantity,expectedInputs)=>hooks.send({t:'farm',op:'wood-special-buy',kind,quantity,expectedInputs,rid:crypto.randomUUID()})});
 if(kind!=='mystic')return trade;const trial=farmMysticTrialPanel(hooks);trade.root.append(trial.root);return{root:trade.root,refresh:()=>{trade.refresh();trial.refresh();}};
}
export function farmSpecialWoodRecipeDetail(id:string,hooks:Hooks){
 const recipe=FARM_SPECIAL_WOOD_RECIPES.find(r=>r.id===id)!;
 return farmMaterialTrade({...recipe,maxQuantity:20,description:recipe.shop==='kitchen'?'使用树上的收成做料理，成品可食用或丰收分享。':'使用园艺材料配制，原有制作路线仍可使用。'},{...hooks,submit:(quantity,expectedInputs)=>hooks.send({t:'farm',op:'wood-special-craft',recipe:id,quantity,expectedInputs,rid:crypto.randomUUID()})});
}
export function farmMysticTrialPanel(hooks:Hooks){
 const account=hooks.self()?.acct,root=h('section.farm-special-trial'),status=h('p.farm-copy'),notice=h('p.farm-action-note'),rows=h('div.farm-special-trial-rows');
 const locked=()=>account==null||hooks.self()?.acct!==account||hooks.online?.()===false||hooks.pending();
 const start=btn('开始特殊育林试验',()=>{const state=hooks.state()??farmSpecialWoodlandInitial();if(startTake()&&!locked()&&hooks.level()>=9&&!state.trial.startedAt)hooks.send({t:'farm',op:'wood-trial-start',rid:crypto.randomUUID()});});start.classList.add('farm-text-button');const startTake=farmActionSnapshot(start,()=>true);
 const nodes=FARM_MYSTIC_TRIAL_ITEMS.map(item=>{let shown={delivered:0,quantity:0};const progress=h('span.farm-special-trial-progress'),input=h('input',{type:'number',inputMode:'numeric',min:1,max:3,step:1,value:1,'aria-label':ITEM_BY_ID[item].name+'交付份数'}),button=btn('交付',()=>{const intent=take(),state=hooks.state()??farmSpecialWoodlandInitial(),n=Number(input.value);if(!intent||locked()||hooks.level()<9||!state.trial.startedAt||farmMysticTrialComplete(state.trial)||state.trial.delivered[item]!==intent.delivered||!Number.isInteger(n)||n!==intent.quantity||n<1||n>3||n>3-intent.delivered||(hooks.self()?.bag[item]??0)<n)return;hooks.send({t:'farm',op:'wood-trial-submit',item,quantity:n,expectedDelivered:intent.delivered,rid:crypto.randomUUID()});});
  const take=farmActionSnapshot(button,()=>({...shown}));
  const row=h('div.farm-special-trial-row',{'data-item':item},itemImg(item,true,1.5),h('span.farm-special-trial-name',null,ITEM_BY_ID[item].name),progress,input,button);rows.append(row);
  const refresh=(state:FarmSpecialWoodlandState)=>{const delivered=state.trial.delivered[item],left=3-delivered,n=Number(input.value),stock=hooks.self()?.bag[item]??0;shown={delivered,quantity:n};progress.textContent=`${delivered}/3 · 包内 ${stock}`;input.max=String(Math.max(1,left));input.hidden=button.hidden=left<=0;input.disabled=locked()||!state.trial.startedAt||hooks.level()<9;button.disabled=locked()||!state.trial.startedAt||hooks.level()<9||!Number.isInteger(n)||n<1||n>left||n>stock;row.classList.toggle('complete',left<=0);};
  input.addEventListener('input',()=>refresh(hooks.state()??farmSpecialWoodlandInitial()));return{item,row,refresh};
 });
 root.append(h('h3.farm-section-title',null,'特殊育林试验'),status,rows,start,notice);const refresh=()=>{const state=hooks.state()??farmSpecialWoodlandInitial(),done=farmMysticTrialComplete(state.trial);status.textContent=done?'神秘树种配方已永久开放。':'四种材料各交3份，可分次交，没有截止时间。';start.hidden=!!state.trial.startedAt||done;start.disabled=locked()||hooks.level()<FARM_MYSTIC_TRIAL.level;rows.hidden=done;notice.textContent=hooks.online?.()===false?'连接恢复后再交付。':done?'按上方材料继续培育，不赠送树种。':hooks.level()<9?'农耕9级开放。':'已交材料保留进度。';nodes.forEach(n=>n.refresh(state));};refresh();return{root,refresh};
}
export function farmNaturalSeedingPanel(hooks:Hooks){
 const account=hooks.self()?.acct,root=h('section.farm-special-seeding'),copy=h('p.farm-copy'),status=h('p.farm-caption');let shown=false;
 const locked=()=>!hooks.mine()||account==null||hooks.self()?.acct!==account||hooks.online?.()===false||hooks.pending();
 const toggle=btn('开启自然散种',()=>{const expected=take(),state=hooks.state()??farmSpecialWoodlandInitial();if(expected===undefined||locked()||state.naturalSeeding.enabled!==expected)return;hooks.send({t:'farm',op:'wood-natural-seeding',enabled:!expected,rid:crypto.randomUUID()});});toggle.classList.add('farm-text-button');const take=farmActionSnapshot(toggle,()=>shown);
 root.append(h('h3.farm-section-title',null,'自然散种'),copy,status,toggle);const refresh=()=>{const state=(hooks.state()??farmSpecialWoodlandInitial()).naturalSeeding;shown=state.enabled;copy.textContent='每天最多落种2棵，全园上限16棵；只在空地落种，离线不补多轮。';status.textContent=hooks.online?.()===false?'连接恢复后可调整。':state.enabled?state.nextAt?`已开启 · 下轮约${duration(Math.max(1,Math.ceil((state.nextAt-hooks.now())/60000)))}`:'已开启，等待下一轮':'开启24小时后开始；关闭保留已有树苗。';toggle.textContent=state.enabled?'关闭自然散种':'开启自然散种';toggle.disabled=locked();toggle.setAttribute('aria-pressed',String(state.enabled));};refresh();return{root,refresh};
}
