import {ITEM_BY_ID,farmInputPlan,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

export interface FarmMaterialTradeDefinition {id:string;name:string;level:number;input:Record<string,number>;output:string;count:number;maxQuantity:number;description:string}
interface Hooks {self():SelfState|null;level():number;pending():boolean;online?():boolean;problem?():string|null;submit(quantity:number,inputs:Record<string,number>):void}
const signature=(input:Record<string,number>|null)=>JSON.stringify(Object.entries(input??{}).sort(([a],[b])=>a.localeCompare(b)));
/** Keep the displayed intent through release; a cancelled/dragged pointer cannot fall back to a newer plan. */
export function farmActionSnapshot<T>(button:HTMLButtonElement,read:()=>T):()=>T|undefined{
 let held:{id:number;x:number;y:number;value:T;released:boolean}|null=null,keyHeld:{value:T}|null=null,cancelled=false;
 const cancel=()=>{held=null;keyHeld=null;cancelled=true;};
 button.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary){cancel();return;}keyHeld=null;held={id:e.pointerId,x:e.clientX,y:e.clientY,value:read(),released:false};cancelled=false;});
 button.addEventListener('pointermove',e=>{if(held&&e.pointerId===held.id&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>12)cancel();});
 button.addEventListener('pointerup',e=>{if(!held||held.id!==e.pointerId)return;if(Math.hypot(e.clientX-held.x,e.clientY-held.y)>12)cancel();else held.released=true;});
 button.addEventListener('pointercancel',cancel);
 button.addEventListener('blur',cancel);
 button.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){if(e.repeat){e.preventDefault();return;}held=null;keyHeld={value:read()};cancelled=false;}});
 button.addEventListener('click',e=>{const pointer=e as PointerEvent;if(cancelled||held&&(!held.released||pointer.pointerId>0&&pointer.pointerId!==held.id)){e.preventDefault();e.stopImmediatePropagation();cancel();}},true);
 return()=>{if(cancelled||!button.isConnected)return;const value=held?.value??keyHeld?.value??read();held=null;keyHeld=null;return value;};
}
/** A displayed exact material plan is the action, even when stock changes while the pointer is held. */
export function farmMaterialTrade(def:FarmMaterialTradeDefinition,hooks:Hooks){
 const account=hooks.self()?.acct,root=h('section.farm-material-trade'),materials=h('div.farm-seed-group-materials'),stock=h('p.farm-stock'),output=h('div.farm-output'),reason=h('p.farm-action-note',{'aria-live':'polite'});
 const input=h('input',{type:'number',inputMode:'numeric',min:1,max:def.maxQuantity,step:1,value:1,'aria-label':def.name+'批数'});let shown:{quantity:number;inputs:Record<string,number>|null}={quantity:1,inputs:null},shape='';
 const plan=()=>{const n=Number(input.value);return Number.isInteger(n)&&n>=1&&n<=def.maxQuantity?{quantity:n,input:Object.fromEntries(Object.entries(def.input).map(([id,count])=>[id,count*n]))}:null;};
 const problem=()=>account==null||hooks.self()?.acct!==account?'登录状态已变化，请重新打开':hooks.online?.()===false?'连接恢复后再制作':hooks.pending()?'正在处理…':hooks.level()<def.level?`农耕 ${def.level} 级解锁`:hooks.problem?.()??'';
 const action=btn('按材料制作',()=>{const intent=take();if(!intent||problem())return;const p=plan(),current=p?farmInputPlan(hooks.self()?.bag??{},p.input):null;if(!p||!intent.inputs||!current||p.quantity!==intent.quantity||signature(current.items)!==signature(intent.inputs)){refresh();return;}hooks.submit(p.quantity,{...intent.inputs});});action.classList.add('farm-primary');
 const take=farmActionSnapshot(action,()=>({quantity:shown.quantity,inputs:shown.inputs?{...shown.inputs}:null}));
 const quantity=h('div.farm-stepper',null,h('span',null,'批数'),btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),input,btn('+',()=>{input.value=String(Math.min(def.maxQuantity,(Number(input.value)||1)+1));refresh();}));
 root.append(h('div.farm-detail-hero',null,itemImg(def.output,true,3),h('div',null,h('h3.farm-section-title',null,def.name),h('p.farm-caption',null,`农耕 ${def.level} 级`))),h('p.farm-copy',null,def.description),quantity,materials,output,stock,h('div.farm-purchase',null,action,reason));
 const refresh=()=>{const p=plan(),bag=hooks.self()?.bag??{},actual=p?farmInputPlan(bag,p.input):null;shown={quantity:p?.quantity??0,inputs:actual?{...actual.items}:null};const next=JSON.stringify([shown,p?.input]);if(next!==shape){shape=next;materials.replaceChildren(...Object.entries(shown.inputs??p?.input??{}).map(([id,count])=>h('div.farm-ingredient',null,itemImg(id,true,1.5),h('span',null,ITEM_BY_ID[id]?.name??id),h('b',null,actual?`× ${count}`:`${bag[id]??0} / ${count}`))));}stock.textContent=`背包已有 ${bag[def.output]??0} 份`;output.replaceChildren(itemImg(def.output,true,2),h('strong',null,`${ITEM_BY_ID[def.output]?.name??def.name} × ${p?p.quantity*def.count:'—'}`));const error=problem()||(!p?`请输入1–${def.maxQuantity}的整数`:!actual?'材料还没备齐':'');action.disabled=!!error;reason.textContent=error;reason.hidden=!reason.textContent;};input.addEventListener('input',refresh);refresh();return{root,refresh};
}
