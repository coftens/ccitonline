import {FARM_RARECROW_VARIANTS,FARM_SCARECROWS,FARM_SCARECROW_RULES,type FarmRarecrowVariant,type FarmScarecrowState,type FarmScarecrowStateMsg,type FarmMsg,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {note} from './Card';
import {btn,h} from './Sheet';
import './FarmScarecrows.css';

interface Hooks {self():SelfState|null;online():boolean;nearby():boolean;sendState(message:FarmScarecrowStateMsg):void;send(message:FarmMsg):void;showDeluxe():void}
type Mutation='claim'|'buy'|'craft';
/** Server-owned collection facts, embedded in the existing machine-shop catalogue. */
export class FarmScarecrowsUI {
 private account:number|null;private state:FarmScarecrowState|null=null;private synced=false;private dirty=true;private nextRead=0;private watchUntil=0;
 private readonly reads=new Map<string,{floor:number;recoverFor:string|null}>();
 private pending:{rid:string;op:Mutation;at:number;recovering:boolean}|null=null;
 private root:HTMLElement|null=null;private paint:(()=>void)|null=null;private selected:FarmRarecrowVariant='rare_1';private issue='';private nextPaint=0;private disposed=false;
 constructor(private readonly hooks:Hooks){this.account=hooks.self()?.acct??null;}
 get deluxeUnlocked(){return !!this.state?.deluxeUnlocked&&this.synced;}
 get busy(){return !!this.pending||!this.synced;}
 get notice(){return this.issue;}
 markDirty(){this.dirty=true;this.nextRead=Math.min(this.nextRead,performance.now()+550);}
 ensureState(){this.watchUntil=performance.now()+1000;if((!this.synced||this.dirty)&&!this.pending)this.requestState();}
 private requestState(){
  const acct=this.hooks.self()?.acct??null;if(this.disposed||acct===null||!this.hooks.online()||performance.now()<this.nextRead)return;
  const rid=crypto.randomUUID();this.reads.set(rid,{floor:this.state?.at??0,recoverFor:this.pending?.recovering?this.pending.rid:null});if(this.reads.size>8)this.reads.delete(this.reads.keys().next().value!);
  this.nextRead=performance.now()+2000;this.hooks.sendState({t:'farmScarecrows',op:'state',rid});
 }
 receive(message:FarmScarecrowState){
  const acct=this.hooks.self()?.acct??null;if(this.disposed||acct===null||message.acct!==acct||message.acct!==this.account||!Number.isFinite(message.at)||message.at<(this.state?.at??0))return;
  const read=this.reads.get(message.rid),pending=message.rid===this.pending?.rid&&message.mutation?.op===this.pending.op?this.pending:null;
  if(!read&&!pending)return;
  if(read&&(message.mutation||message.at<read.floor||this.pending&&(!this.pending.recovering||read.recoverFor!==this.pending.rid)))return;
  const wasUnlocked=this.state?.deluxeUnlocked===true,known=!!this.state;
  if(message.available){this.state=message;this.synced=true;this.dirty=false;this.nextRead=performance.now()+10000;}
  if(read){this.reads.delete(message.rid);if(message.available&&this.pending?.recovering&&read.recoverFor===this.pending.rid){this.pending=null;this.issue='已重新核对收藏与库存，请确认后继续。';}else if(!message.available){this.issue=message.reason??'暂时无法核对收藏';this.nextRead=performance.now()+Math.max(500,message.retryAfterMs??2000);}}
  if(pending){this.pending=null;this.reads.clear();this.issue=message.mutation?.reason??message.reason??(message.mutation?.accepted?'已完成，物品已放入背包。':'本次操作未完成。');if(!message.available){this.synced=false;this.dirty=true;this.nextRead=0;}}
  if(known&&!wasUnlocked&&message.available&&message.deluxeUnlocked)note('豪华稻草人图样已解锁');
  this.paint?.();
 }
 craftDeluxe(){
  this.ensureState();if(!this.deluxeUnlocked)return false;
  return this.write('craft',{t:'farm',op:'craft',recipe:'deluxe_scarecrow',rid:crypto.randomUUID()});
 }
 private write(op:Mutation,message:FarmMsg&{rid:string}){
  if(this.disposed||this.busy||!this.hooks.online()||!this.hooks.nearby()||this.hooks.self()?.acct!==this.account)return false;
  this.pending={rid:message.rid,op,at:performance.now(),recovering:false};this.reads.clear();this.issue='正在处理，请稍候…';this.hooks.send(message);this.paint?.();return true;
 }
 mount():{root:HTMLElement;refresh:()=>void}{
  const root=h('section.farm-scarecrow-collection'),summary=h('p.farm-copy'),notice=h('p.farm-action-note',{'aria-live':'polite'}),grid=h('div.farm-scarecrow-grid',{'aria-label':'八款守田收藏'}),detail=h('div.farm-scarecrow-detail');
  const cards=new Map<FarmRarecrowVariant,{button:HTMLButtonElement;status:HTMLElement}>();
  for(const variant of FARM_RARECROW_VARIANTS){const d=FARM_SCARECROWS[variant],status=h('small'),button=btn('',()=>{this.selected=variant;quantity.value='1';renderDetail();refresh();});button.classList.add('farm-scarecrow-card');button.setAttribute('aria-label',d.name);button.append(itemImg(d.item,true,2),h('span',null,d.name.replace('稻草人','')),status);grid.append(button);cards.set(variant,{button,status});}
  const hero=h('div.farm-detail-hero'),condition=h('p.farm-copy'),progress=h('p.farm-scarecrow-progress'),stock=h('p.farm-stock'),quantity=h('input',{type:'number',min:1,max:FARM_SCARECROW_RULES.maxBuy,step:1,value:1,'aria-label':'复制稻草人数量'}),price=h('b.farm-price');
  const minus=btn('−',()=>{quantity.value=String(Math.max(1,(Number(quantity.value)||1)-1));refresh();}),plus=btn('+',()=>{quantity.value=String(Math.min(FARM_SCARECROW_RULES.maxBuy,(Number(quantity.value)||1)+1));refresh();});
  minus.setAttribute('aria-label','减少一件');plus.setAttribute('aria-label','增加一件');
  const copies=h('div.farm-stepper',null,h('span',null,'件数'),minus,quantity,plus),reason=h('p.farm-action-note');
  const action=btn('首次免费领取',()=>{const entry=this.state?.entries.find(e=>e.variant===this.selected);if(!entry)return;refresh();if(action.disabled)return;if(entry.owned){const n=Number(quantity.value);if(Number.isInteger(n)&&n>=1&&n<=FARM_SCARECROW_RULES.maxBuy)this.write('buy',{t:'farm',op:'scarecrow-buy',variant:entry.variant,quantity:n,rid:crypto.randomUUID()});}else if(entry.eligible)this.write('claim',{t:'farm',op:'scarecrow-claim',variant:entry.variant,rid:crypto.randomUUID()});});action.classList.add('farm-primary');
  const scroll=h('div.farm-scarecrow-detail-scroll',{tabIndex:0,'aria-label':'收藏详情'},hero,condition,progress),dock=h('div.farm-scarecrow-dock',null,stock,copies,price,action,reason);
  detail.append(scroll,dock);const deluxe=h('div.farm-scarecrow-deluxe'),deluxeText=h('p.farm-caption'),deluxeAction=btn('查看豪华制作',()=>this.hooks.showDeluxe());deluxe.append(itemImg(FARM_SCARECROWS.deluxe.item,true,2),deluxeText,deluxeAction);scroll.append(deluxe,notice);root.append(summary,h('div.farm-scarecrow-workspace',null,grid,detail));
  let heroVariant='';const renderDetail=()=>{if(heroVariant===this.selected)return;heroVariant=this.selected;const d=FARM_SCARECROWS[this.selected];hero.replaceChildren(itemImg(d.item,true,3),h('div',null,h('h3.farm-section-title',null,d.name),h('p.farm-caption',null,'保护周围248格 · 收藏款效果相同')));};
  const refresh=()=>{
   renderDetail();const self=this.hooks.self(),entry=this.state?.entries.find(e=>e.variant===this.selected),owned=!!entry?.owned,n=Number(quantity.value),valid=Number.isInteger(n)&&n>=1&&n<=FARM_SCARECROW_RULES.maxBuy;
   summary.textContent=`守田收藏 ${this.state?.collected??0} / ${FARM_SCARECROW_RULES.total} · 永久登记`;
   notice.textContent=this.issue||(!this.synced?'正在读取本人收藏…':'');notice.hidden=!notice.textContent;
   for(const[variant,card]of cards){const e=this.state?.entries.find(e=>e.variant===variant);card.button.classList.toggle('on',variant===this.selected);card.button.setAttribute('aria-pressed',String(variant===this.selected));card.status.textContent=e?e.owned?'已获得':e.eligible?'可领取':`${e.progress} / ${e.target}`:'核对中';}
   condition.textContent=entry?.description??FARM_SCARECROWS[this.selected].description;progress.textContent=entry?.progressText??'收藏资格以本人实际农事记录为准。';stock.textContent=`背包 ${self?.bag[FARM_SCARECROWS[this.selected].item]??0} 件${owned?' · 收藏已登记':''}`;
   copies.hidden=price.hidden=!owned;price.textContent=valid?`共 ${n*FARM_SCARECROW_RULES.copyPrice} 校园币`:'件数应为1–5';action.textContent=owned?'购买复制品':'首次免费领取';
   const why=this.busy?'正在核对，请稍候':!this.hooks.online()?'连接恢复后再操作':!this.hooks.nearby()?'请到农机灌溉店领取':!entry?'正在核对本人收藏':owned?!valid?'请输入1–5的整数':(self?.coins??0)<n*FARM_SCARECROW_RULES.copyPrice?'校园币不足':'':!entry.eligible?'条件尚未满足，之后随时可来领取':'';
   action.disabled=!!why;reason.textContent=why||(owned?`每件 ${FARM_SCARECROW_RULES.copyPrice} 币`:'每款首次免费，之后可付费复制。');
   deluxeText.textContent=this.deluxeUnlocked?'八款已集齐，豪华图样已解锁；制作不会消耗收藏物。':'集齐八款后可制作豪华稻草人，不要求把八款同时摆出来。';deluxeAction.disabled=!this.deluxeUnlocked||this.busy;
  };
  quantity.addEventListener('input',refresh);this.root=root;this.paint=refresh;this.ensureState();refresh();return {root,refresh};
 }
 update(){
  if(this.disposed)return;const acct=this.hooks.self()?.acct??null;if(acct!==this.account){this.reset();this.account=acct;}
  const mounted=!!this.root?.isConnected&&!!this.root.getClientRects().length;if(this.root&&!this.root.isConnected){this.root=null;this.paint=null;}
  if(!this.hooks.online()){if(this.pending)this.pending.recovering=true;this.synced=false;this.dirty=true;this.issue='连接中断，恢复后核对结果。';if(performance.now()>=this.nextPaint){this.nextPaint=performance.now()+200;this.paint?.();}return;}
  if(this.pending&&performance.now()-this.pending.at>=5000){this.pending.recovering=true;this.synced=false;this.issue='回执尚未到达，正在核对结果；不会重复提交。';this.requestState();}
  else if(!this.pending&&(mounted||performance.now()<this.watchUntil)&&(!this.synced||this.dirty||performance.now()>=this.nextRead))this.requestState();
  if(performance.now()>=this.nextPaint){this.nextPaint=performance.now()+200;this.paint?.();}
 }
 reset(){this.state=null;this.synced=false;this.dirty=true;this.pending=null;this.reads.clear();this.nextRead=0;this.watchUntil=0;this.issue='';this.paint?.();}
 destroy(){this.reset();this.disposed=true;this.root=null;this.paint=null;}
}
