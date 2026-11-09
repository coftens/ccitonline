import {FARM_SEED_GROUP_BY_ID,FARM_PLANT_BY_ID,FARM_SEASON_NAMES,ITEM_BY_ID,farmSeedGroupPool,farmSeedGroupProblem,farmInputPlan,farmIngredientCount,type FarmSeedGroupId,type FarmSeason,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

interface SeedGroupHooks {self():SelfState|null;level():number;season():FarmSeason;pending():boolean;send(message:FarmMsg):void}
const signature=(items:Record<string,number>|null)=>items?JSON.stringify(Object.entries(items).sort(([a],[b])=>a.localeCompare(b))):'';
const name=(id:string)=>ITEM_BY_ID[id]?.name??id;
const chance=(weight:number,total:number)=>{const value=weight*100,whole=Math.floor(value/total),rest=value%total;return `${whole}${rest===0?'':rest*3===total?'⅓':rest*3===total*2?'⅔':rest*9===total?'⅑':`+${rest}/${total}`}%`;};

/** Voluntary shop detail. It never draws or chooses a random result for a world click. */
export function farmSeedGroupDetail(id:FarmSeedGroupId,hooks:SeedGroupHooks):{root:HTMLElement;refresh:()=>void}{
 const group=FARM_SEED_GROUP_BY_ID[id],account=hooks.self()?.acct;
 const root=h('div.farm-detail.farm-seed-group-detail'),status=h('p.farm-caption'),poolTitle=h('b'),pool=h('div.farm-seed-group-pool'),stock=h('div.farm-stock'),reason=h('div.farm-action-note',{'aria-live':'polite'}),price=h('b.farm-price');
 const modes=h('div.farm-tabs',{'aria-label':'种包取得方式'}),materials=h('div.farm-seed-group-materials'),preview=h('p.farm-caption'),quantity=h('div.farm-stepper');
 let mode:'buy'|'craft'='buy',displayedInputs:Record<string,number>|null=null,materialKey='',poolKey='',reviewNotice='';
 const input=h('input',{type:'number',min:1,max:20,step:1,value:1,'aria-label':`购买${group.name}数量`});
 const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));reviewNotice='';refresh();}),plus=btn('+',()=>{input.value=String(Math.min(20,(Number(input.value)||1)+1));reviewNotice='';refresh();});
 quantity.append(h('span',null,'袋数'),minus,input,plus);
 const locked=()=>!hooks.self()||hooks.self()?.acct!==account?'登录状态已变化，请重新打开':hooks.pending()?'正在处理，请稍候':hooks.level()<group.level?`需要农耕 ${group.level} 级`:'';
 const action=btn('购买种包',()=>{
  if(locked())return;
  if(mode==='buy'){const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>20||(hooks.self()?.coins??0)<n*group.price)return;hooks.send({t:'farm',op:'seed-group-buy',group:id,quantity:n,rid:crypto.randomUUID()});}
  else if(group.inputs){
   const actual=farmInputPlan(hooks.self()?.bag??{},group.inputs)?.items??null;
   if(!actual||signature(actual)!==signature(displayedInputs)){reviewNotice='材料或品质已变化，请确认更新后的实际扣料。';refresh();return;}
   hooks.send({t:'farm',op:'seed-group-craft',group:id,expectedInputs:{...displayedInputs!},rid:crypto.randomUUID()});
  }
 });action.classList.add('farm-primary');
 const selectMode=(next:'buy'|'craft')=>{mode=next;reviewNotice='';refresh();};
 const buy=btn('购买',()=>selectMode('buy')),craft=btn('整组配种',()=>selectMode('craft'));buy.setAttribute('role','tab');craft.setAttribute('role','tab');modes.append(buy,craft);modes.hidden=!group.inputs;
 root.append(h('div.farm-detail-hero',null,itemImg(group.item,true,4),h('div',null,h('h3.farm-section-title',null,group.name),h('p.farm-caption',null,group.wild?'100分钟 · 单熟1份 · 需水':group.id==='mixed'?'一袋抽取一株当季作物':'一袋抽取一株当季花卉'))),status,poolTitle,pool);
 root.append(h('p.farm-caption',null,'播下时就确定品种，再次进入菜园或搬动花盆都不会改变。'));
 root.append(h('p.farm-caption',null,group.wild?'每株3农耕经验，品质最高金星且品质肥无效；生长肥和保水土有效。小收成留给主人，好友可浇，不受乌鸦、不供花蜜。':'成长、收成与采收方式沿抽中的作物。冬季露天不可播，温室会从明确的跨季池抽取。'));
 root.append(h('p.farm-caption',null,group.wild?'四季野生包全年可买，温室土和盆全年可种，露天只在对应季节种。':'也可能在本人农田成功清除杂草后获得。'));
 root.append(modes,stock,materials,preview,quantity,price,h('div.farm-purchase',null,action,reason));
 const refresh=()=>{
  const self=hooks.self(),bag=self?.bag??{},season=hooks.season(),outside=farmSeedGroupProblem(id,season,false),outPool=farmSeedGroupPool(id,season,false),inside=farmSeedGroupPool(id,season,true),show=outPool.length?outPool:inside;
  status.textContent=`${FARM_SEASON_NAMES[season]}季 · ${outside?'露天暂不能播种':'当前露天可播'} · 农耕${group.level}级`;
  poolTitle.textContent=outPool.length?'可能长成':'温室里可能长成';const key=JSON.stringify([season,show]);
  if(poolKey!==key){poolKey=key;const total=show.reduce((n,p)=>n+p.weight,0);pool.replaceChildren(...show.map(p=>{const crop=FARM_PLANT_BY_ID[p.crop];return h('span.farm-seed-group-result',null,itemImg(crop.item,true,1.5),h('span',null,`${crop.name} · ${chance(p.weight,total)}`));}));}
  const making=mode==='craft';buy.classList.toggle('on',!making);craft.classList.toggle('on',making);buy.setAttribute('aria-selected',String(!making));craft.setAttribute('aria-selected',String(making));
  stock.textContent=`背包 ${bag[group.item]??0} 袋${making?'':` · 单价 ${group.price} 币`}`;materials.hidden=preview.hidden=!making;quantity.hidden=price.hidden=making;
  const plan=group.inputs?farmInputPlan(bag,group.inputs):null;displayedInputs=plan?{...plan.items}:null;
  const mk=JSON.stringify([making,displayedInputs,group.inputs?Object.keys(group.inputs).map(id=>[id,farmIngredientCount(bag,id)]):[]]);
  if(making&&materialKey!==mk){materialKey=mk;materials.replaceChildren(h('b',null,plan?'本次实际消耗':'还需要整组材料'),...Object.entries(plan?.items??group.inputs??{}).map(([item,n])=>h('div.farm-ingredient',null,itemImg(item,true,1.5),h('span',null,name(item)),h('b',null,plan?`× ${n}`:`${farmIngredientCount(bag,item)} / ${n}`))));}
  preview.textContent=plan?'按上方所示品质消耗材料，配成10袋。':'每种采集物各1份可配10袋；普通品质优先，实际扣料会在这里显示。';
  const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=20;price.textContent=valid?`共 ${n*group.price} 校园币`:'请输入1–20的整数';
  const problem=locked()||(making?!plan?'整组材料还没备齐':'':!valid?'请输入1–20的整数':(self?.coins??0)<n*group.price?'校园币不足':'');
  action.textContent=making?'配成10袋':'购买种包';action.disabled=!!problem;reason.textContent=problem||reviewNotice||(making?'只消耗上方实际材料，不扣校园币':'买好后选快捷栏种包，直接点土或空花盆。');
 };
 input.addEventListener('input',()=>{reviewNotice='';refresh();});refresh();return {root,refresh};
}
