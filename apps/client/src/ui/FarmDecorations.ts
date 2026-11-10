import './FarmSpecialPopover.css';
import {FARM_DECORATION_RECIPES,FARM_DECORATIONS,FARM_FLOORING,FARM_HATS,ITEM_BY_ID,farmInputPlan,type FarmDecoration,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

interface RecipeHooks {self():SelfState|null;level():number;pending():boolean;send(message:FarmMsg):void}
const signature=(input:Record<string,number>|null)=>JSON.stringify(Object.entries(input??{}).sort(([a],[b])=>a.localeCompare(b)));
export function farmDecorationRecipe(id:string,hooks:RecipeHooks){
 const recipe=FARM_DECORATION_RECIPES.find(r=>r.id===id)!;
 const def=[...Object.values(FARM_DECORATIONS),...Object.values(FARM_FLOORING),...Object.values(FARM_HATS)].find(d=>d.item===id)!;
 const account=hooks.self()?.acct,root=h('div.farm-detail'),materials=h('div.farm-seed-group-materials'),output=h('div.farm-output'),reason=h('p.farm-action-note'),stock=h('p.farm-stock');
 const quantity=h('input',{type:'number',min:1,max:20,step:1,value:1,'aria-label':'布置物制作批数'});let shown:Record<string,number>|null=null,shape='';
 const current=()=>{const n=Number(quantity.value);return Number.isInteger(n)&&n>=1&&n<=20?{n,input:Object.fromEntries(Object.entries(recipe.input).map(([item,count])=>[item,count*n]))}:null;};
 const action=btn('制作',()=>{const p=current();if(!p||hooks.self()?.acct!==account||hooks.pending()||hooks.level()<recipe.level)return;const plan=farmInputPlan(hooks.self()?.bag??{},p.input);if(!plan||signature(plan.items)!==signature(shown)){refresh();return;}hooks.send({t:'farm',op:'decoration-craft',recipe:recipe.id,qty:p.n,expectedInputs:{...shown!},rid:crypto.randomUUID()});});action.classList.add('farm-primary');
 root.append(h('div.farm-detail-hero',null,itemImg(id,true,3),h('div',null,h('h3.farm-section-title',null,recipe.name),h('p.farm-caption',null,`农耕 ${recipe.level} 级 · 每批 ${recipe.count} 件`))),h('p.farm-copy',null,def.desc),
  h('div.farm-stepper',null,h('span',null,'批数'),btn('−',()=>{quantity.value=String(Math.max(1,(Number(quantity.value)||1)-1));refresh();}),quantity,btn('+',()=>{quantity.value=String(Math.min(20,(Number(quantity.value)||1)+1));refresh();})),materials,output,stock,h('div.farm-purchase',null,action,reason));
 const refresh=()=>{const p=current(),bag=hooks.self()?.bag??{},plan=p?farmInputPlan(bag,p.input):null;shown=plan?.items??null;
  const next=JSON.stringify([p,shown,bag]);if(next!==shape){shape=next;materials.replaceChildren(...Object.entries(shown??p?.input??{}).map(([item,count])=>h('div.farm-ingredient',null,itemImg(item,true,1.5),h('span',null,ITEM_BY_ID[item]?.name??item),h('b',null,`${bag[item]??0} / ${count}`))));}
  output.replaceChildren(itemImg(id,true,2),h('strong',null,`获得${recipe.name} × ${p?p.n*recipe.count:'—'}`));stock.textContent=`背包已有 ${bag[id]??0} 件`;
  const error=hooks.self()?.acct!==account?'账号已变化，请重新打开':hooks.pending()?'正在制作…':hooks.level()<recipe.level?`农耕 ${recipe.level} 级解锁`:!p?'请输入1–20的整数':!plan?'材料还没备齐':'';
  action.disabled=!!error;reason.textContent=error;reason.hidden=!reason.textContent;
 };quantity.addEventListener('input',refresh);refresh();return{root,refresh};
}

interface DecorationHooks {current():FarmDecoration|undefined;mine():boolean;pending():boolean;send(message:FarmMsg):void}
/** Secondary management only. Opening a gate is a direct scene action. */
export function farmDecorationPopup(initial:FarmDecoration,hooks:DecorationHooks){
 const def=FARM_DECORATIONS[initial.kind],root=h('section.farm-device-popup.farm-machine-popup.farm-decoration-popup',{'aria-label':def.name}),copy=h('p.farm-machine-copy'),status=h('p.farm-machine-status');
 let shown=initial.revision,pressed:number|null=null;
 const available=(expected:number)=>{const d=hooks.current();return hooks.mine()&&!hooks.pending()&&d?.id===initial.id&&d.revision===expected?d:null;};
 const bind=(button:HTMLButtonElement)=>{button.addEventListener('pointerdown',()=>pressed=shown);button.addEventListener('pointercancel',()=>pressed=null);button.addEventListener('keydown',()=>pressed=null);};
 const rotate=btn('转向',()=>{const expected=pressed??shown;pressed=null;const d=available(expected);if(d?.kind==='gate')hooks.send({t:'farm',op:'decoration-rotate',id:d.id,c:d.c,r:d.r,expectedRevision:expected,axis:d.axis==='h'?'v':'h',rid:crypto.randomUUID()});});
 const pick=btn('收回',()=>{const expected=pressed??shown;pressed=null;const d=available(expected);if(d)hooks.send({t:'farm',op:'decoration-pick',id:d.id,c:d.c,r:d.r,expectedRevision:expected,rid:crypto.randomUUID()});});bind(rotate);bind(pick);
 root.append(h('div.farm-device-heading',null,itemImg(def.item,true,1.5),h('b',null,def.name)),status,copy,h('div.farm-device-actions',null,rotate,pick));
 const refresh=()=>{const d=hooks.current();if(!d){root.hidden=true;return;}shown=d.revision;const mine=hooks.mine();status.textContent=d.kind==='gate'?`${d.axis==='h'?'横向':'纵向'} · ${d.open?'已打开':'已关闭'}`:d.kind.startsWith('lamp_')?'黄昏自动亮灯': '可连接相邻栅栏';copy.textContent=mine?d.kind==='gate'?'访客可开门 · 关门由主人操作':d.kind.startsWith('lamp_')?'夜间照明 · 可收回':'不腐朽 · 可收回':d.kind==='gate'?'可帮开门 · 关门由主人操作':'园主的布置';rotate.hidden=!mine||d.kind!=='gate';pick.hidden=!mine;rotate.disabled=pick.disabled=hooks.pending();};refresh();return{root,refresh};
}
