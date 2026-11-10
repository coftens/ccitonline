import {ITEM_BY_ID,type FarmFacility,type FarmMsg} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';

type LogState=NonNullable<FarmFacility['mushroomLog']>;
type Neighbors=LogState['neighbors'];
export const farmMushroomLogReady=(f:FarmFacility)=>f.mushroomLog?.status==='ready';
/** Project only the last known weather segment; completion and product selection stay authoritative. */
export function farmMushroomLogProgress(state:LogState,now:number){
 if(state.status==='ready')return state.requiredMs;
 const through=Math.min(now,state.nextChangeAt??now);
 return Math.min(state.requiredMs,state.progressMs+Math.max(0,through-state.at)*state.rate);
}
const duration=(ms:number)=>{const m=Math.max(1,Math.ceil(ms/60000));return m>=60?`${Math.floor(m/60)}小时${m%60?m%60+'分':''}`:`${m}分钟`;};
export function farmMushroomLogStatus(f:FarmFacility,now:number){
 const state=f.mushroomLog;if(!state)return f.mushroomLogAppearance?.status==='ready'?'菌簇长好了 · 主人领取':'菌丝生长中';
 if(state.status==='ready')return '菌簇长好了 · 点击领取';
 const left=state.requiredMs-farmMushroomLogProgress(state,now);
 return left<=0?'菌簇即将长好':`生长中 · 约${duration(left/state.rate)}${state.rate===2?' · 雨水加速':''}`;
}
export const farmMushroomLogKey=(f:FarmFacility)=>JSON.stringify([f.id,f.c,f.r,f.mushroomLog?.batchId,f.mushroomLog?.status,f.mushroomLog?.product?.item,f.mushroomLog?.product?.count]);
export function farmMushroomLogYield(neighbors:Neighbors){const n=Math.floor(neighbors.treeCount/2),low=Math.max(1,Math.min(5,n)),high=Math.max(1,Math.min(5,n*2));return low===high?`${low}份`:`${low}–${high}份`;}
export function farmMushroomLogTendency(neighbors:Neighbors){
 const kinds=neighbors.matureKinds,names:string[]=[];if(kinds.oak)names.push('羊肚菌');if(kinds.pine)names.push('鸡油菌');if(kinds.mystic)names.push('紫蘑菇');if(kinds.maple)names.push('红菇或紫菇');
 return names.length?`成熟邻树更偏向${names.join('、')}；仍可能长出其他菌。`:'成熟树种会改变菌种倾向；当前以普通、红、紫菇为主。';
}
const percent=(p:number)=>p>0&&p<.001?'<0.1%':`${Math.round(p*1000)/10}%`;
export function farmMushroomLogQuality(neighbors:Neighbors){const p=Math.max(0,Math.min(1,neighbors.qualityChance));return `普通 ${percent(1-p)} · 银 ${percent(p*(1-p))} · 金 ${percent(p*p*(1-p))} · 铱 ${percent(p*p*p)}`;}
interface Hooks {facility():FarmFacility|undefined;mine():boolean;pending():boolean;mounted():boolean;online():boolean;now():number;send(message:FarmMsg):void}
/** Harvest remains a direct click on the log. Recovery explicitly discards only a still-working batch. */
export function farmMushroomLogPopup(initial:FarmFacility,hooks:Hooks){
 const root=h('section.farm-device-popup.farm-machine-popup.farm-mushroom-log-popup',{'aria-label':'蘑菇木'}),status=h('p.farm-machine-status',{'aria-live':'polite'}),meter=h('progress',{max:1,value:0,'aria-label':'菌簇生长进度'}),product=h('div.farm-resource-sample'),neighbors=h('p.farm-machine-copy'),quality=h('p.farm-machine-copy'),tendency=h('p.farm-machine-copy'),hint=h('p.farm-machine-copy'),warning=h('p.farm-planter-warning');
 const current=()=>{const f=hooks.facility();return f?.kind==='mushroom_log'&&f.id===initial.id&&f.c===initial.c&&f.r===initial.r?f:null;};
 const locked=()=>!hooks.mine()||hooks.pending()||hooks.mounted()||!hooks.online();
 const key=()=>{const f=current();return f&&!locked()&&!farmMushroomLogReady(f)&&f.mushroomLog?farmMushroomLogKey(f):null;};let confirming:string|null=null,productKey='';
 const pick=btn('收回蘑菇木',()=>{const held=takePick();if(held&&held===key()){confirming=held;refresh();}});const takePick=farmActionSnapshot(pick,key);pick.classList.add('farm-text-button');
 const confirm=btn('放弃本批并收回',()=>{const held=takeConfirm(),f=current();if(!held||held!==key()||held!==confirming||!f?.mushroomLog){confirming=null;refresh();return;}confirming=null;hooks.send({t:'farm',op:'mushroom-log-pick',id:f.id,c:f.c,r:f.r,expectedBatchId:f.mushroomLog.batchId,discardProgress:true,rid:crypto.randomUUID()});});const takeConfirm=farmActionSnapshot(confirm,key);
 const cancel=btn('继续生长',()=>{confirming=null;refresh();}),actions=h('div.farm-machine-actions',null,pick,confirm,cancel);
 root.append(h('div.farm-device-heading',null,itemImg('farm_mushroom_log',true,1.5),h('b',null,'蘑菇木')),status,meter,product,neighbors,quality,tendency,hint,warning,actions);
 const refresh=()=>{
  const f=current();if(!f){root.hidden=true;return;}const state=f.mushroomLog,mine=hooks.mine(),ready=farmMushroomLogReady(f),now=hooks.now();if(confirming!==key())confirming=null;
  status.textContent=farmMushroomLogStatus(f,now);meter.hidden=!mine||!state||ready||!!confirming;if(state)meter.value=farmMushroomLogProgress(state,now)/state.requiredMs;
  product.hidden=!mine||!state?.product||!ready;const nextProduct=!product.hidden?JSON.stringify(state?.product):'';if(nextProduct!==productKey){productKey=nextProduct;product.replaceChildren();if(mine&&ready&&state?.product)product.append(itemImg(state.product.item,true,2),h('span',null,`${ITEM_BY_ID[state.product.item]?.name??'蘑菇'} × ${state.product.count}`));}
  neighbors.hidden=quality.hidden=tendency.hidden=!mine||!state||ready||!!confirming;hint.hidden=!!confirming;
  if(state){const n=state.neighbors;neighbors.textContent=`7×7内邻树 ${n.treeCount} · 留苔 ${n.mossCount} · 每批${farmMushroomLogYield(n)}`;quality.textContent=farmMushroomLogQuality(n);tendency.textContent=farmMushroomLogTendency(n);}
  hint.textContent=!mine?'这是主人的蘑菇木，产物由主人领取。':ready?'直接点菌簇领取，每批获得5农耕经验。':'成熟时决定结果，领走后再长下一批。';
  warning.hidden=!mine||!ready&&!confirming;warning.textContent=ready?'先领取菌簇，再收回设备。':'收回保留蘑菇木，本批生长进度会丢失。';warning.classList.toggle('confirming',!!confirming);
  actions.hidden=!mine;pick.hidden=!!confirming;confirm.hidden=cancel.hidden=!confirming;pick.disabled=locked()||!state||ready;confirm.disabled=locked()||!state||ready;cancel.disabled=hooks.pending();
 };refresh();return{root,refresh};
}
