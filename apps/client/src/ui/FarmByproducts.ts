import './FarmDevicePopover.css';
import {FARM_FACILITIES,FARM_BYPRODUCT_RECIPES,ITEM_BY_ID,farmByproductInputPlan,farmIsByproductFacility,type FarmFacility,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {h,btn} from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';
import './FarmByproducts.css';
export const farmByproductPhase=(f:FarmFacility,now:number)=>f.byproduct?.batch&&Math.max(now,f.byproduct.at)>=f.byproduct.batch.readyAt?'ready':f.byproduct?.status??f.byproductAppearance?.status??'empty';
export function farmByproductStatus(f:FarmFacility,now:number){
 const s=f.byproduct,phase=farmByproductPhase(f,now);
 if(phase==='empty')return f.kind==='compost_bin'?'空箱 · 等待园艺废料':'空机 · 黄豆磨浆，豆浆压豆腐';
 if(phase==='ready')return s?'加工完成':'完成了 · 等主人领取';
 const left=s?.batch?Math.ceil((s.batch.readyAt-Math.max(now,s.at))/60000):0;return left>0?`加工中 · 还需${left}分钟`:'加工中';
}
interface Hooks {facility():FarmFacility|undefined;self():SelfState|null;mine():boolean;available():boolean;now():number;send(m:FarmMsg):void}
export function farmByproductPopup(initial:FarmFacility,hooks:Hooks){
 const root=h('section.farm-device-popup.farm-machine-popup.farm-byproduct-popup',{'aria-label':FARM_FACILITIES[initial.kind].name}),status=h('p.farm-machine-status'),recipes=h('div.farm-byproduct-recipes'),hint=h('p.farm-machine-copy');let shape='';
 const current=()=>{const f=hooks.facility();return f?.id===initial.id&&f.c===initial.c&&f.r===initial.r&&farmIsByproductFacility(f.kind)?f:null;};
 const key=()=>{const f=current();return f?.byproduct?.status==='empty'&&hooks.mine()&&hooks.available()?JSON.stringify([hooks.self()?.acct,f.id,f.c,f.r,f.byproduct.revision]):null;};
 const pick=btn('收回空设备',()=>{const held=take(),f=current();if(held&&held===key()&&f?.byproduct)hooks.send({t:'farm',op:'byproduct-pick',id:f.id,c:f.c,r:f.r,expectedRevision:f.byproduct.revision,rid:crypto.randomUUID()});});const take=farmActionSnapshot(pick,key);pick.classList.add('farm-text-button');
 root.append(h('div.farm-device-heading',null,itemImg(FARM_FACILITIES[initial.kind].item,true,1),h('b',null,FARM_FACILITIES[initial.kind].name)),status,recipes,hint,pick);
 const refresh=()=>{const f=current();root.hidden=!f;if(!f)return;status.textContent=farmByproductStatus(f,hooks.now());const s=f.byproduct,bag=hooks.self()?.bag??{},next=JSON.stringify([s?.revision,s?.status,hooks.mine(),bag]);if(next!==shape){shape=next;recipes.replaceChildren();if(hooks.mine())for(const r of FARM_BYPRODUCT_RECIPES.filter(r=>r.kind===f.kind&&(!s?.batch||s.batch.recipe===r.id))){const line=h('div.farm-byproduct-recipe'),inputs=s?.batch?.inputs??farmByproductInputPlan(r,bag)??r.input,outputs=s?.batch?.outputs??r.outputs;line.append(h('b',null,r.name),h('span.farm-byproduct-time',null,r.minutes+'分钟'));for(const[id,n]of Object.entries(inputs))line.append(h('span.farm-byproduct-item',null,itemImg(id,true,1),h('span',null,(ITEM_BY_ID[id]?.name??id)+' ×'+n),h('small',null,s?.batch?'已投':`有${bag[id]??0}`)));line.append(h('span.farm-byproduct-arrow',null,'↓'));for(const[id,n]of Object.entries(outputs))line.append(h('span.farm-byproduct-item',null,itemImg(id,true,1),h('span',null,(ITEM_BY_ID[id]?.name??id)+' ×'+n)));recipes.append(line);}}
 hint.textContent=!hooks.mine()?'仅主人可加工、领取':farmByproductPhase(f,hooks.now())==='ready'?'本批产物已完成':s?.status==='working'?'完成后可收回 · 不自动续批 · 不受专精、匠心加速':f.kind==='soy_processor'?'黄豆需同品质2份':'';hint.hidden=!hint.textContent;pick.hidden=!hooks.mine();pick.disabled=!key();};refresh();return{root,refresh};
}
