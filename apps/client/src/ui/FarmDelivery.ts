import {FARM_DELIVERY_RULES as R,FARM_DELIVERY_POINTS,FARM_PRIVATE_LINE,ITEM_BY_ID,farmOrderDepositPlan,farmOrderItemCount,type FarmDeliveryMessage,type FarmDeliveryState,type FarmDeliveryMsg,type SelfState} from '@cziu/shared';
import {ScenePopover} from './ScenePopover';import {btn,h} from './Sheet';import {note} from './Card';import {itemImg} from '../art/items';import type {Bike} from '../world/PropLayer';
import './CanteenShift.css';import './FarmOrderBox.css';import './FarmDelivery.css';
interface Hooks {self():SelfState|null;line():number;pos():{x:number;y:number};allowed():boolean;online():boolean;riding():boolean;bikes():readonly Bike[];screen(x:number,y:number):{x:number;y:number}|null;send(m:FarmDeliveryMsg):void;mount(b:Bike):void;sound(kind:'load'|'unload'|'return'|'recall'):void;cargoEffect?(kind:'load'|'unload'|'return',state:FarmDeliveryState):void}
export class FarmDeliveryUI{
 state:FarmDeliveryState|null=null;private readonly popover:ScenePopover;private account:number|null=null;private line=0;private wasOnline=false;private pending='';private until=0;private shown=false;
 constructor(private readonly hooks:Hooks){this.popover=new ScenePopover(hooks,()=>{this.shown=false;});}
 get active(){return this.popover.isOpen;}
 private bike(){return this.hooks.bikes().find(b=>b.delivery?.owner===this.hooks.self()?.acct);}
 private point(){const b=this.bike();return b&&b.delivery?.line===this.hooks.line()&&this.near(b)?{x:b.x,y:b.y}:R.home;}
 private near(p:{x:number;y:number},range:number=R.reach){const at=this.hooks.pos();return Math.hypot(at.x-p.x,at.y-p.y)<=range;}
 target(){if(!this.hooks.allowed()||this.hooks.riding())return false;const b=this.bike();return !!b&&!b.rider&&b.delivery?.line===this.hooks.line()&&this.near(b)||this.near(R.home,3);}
 pick(X:number,Y:number,scale:number){const p=this.point();return this.target()&&Math.abs(X-p.x*scale)<30&&Y>p.y*scale-48&&Y<p.y*scale+6;}
 prompt(){const cargo=this.state?.cargo;return cargo?`运货三轮 · ${farmOrderItemCount(cargo.items)}/32份`:'运货三轮 · 装箱 / 骑行';}
 open(){if(!this.target())return;this.shown=true;this.request({t:'farmDelivery',op:'state',rid:crypto.randomUUID()});this.render();}
 close(){this.popover.close();}
 takeDismissTap(){return this.popover.takeDismissTap();}
 private request(m:FarmDeliveryMsg){if(!this.hooks.online()||this.hooks.line()>=FARM_PRIVATE_LINE||this.pending&&performance.now()<this.until)return;this.pending=m.rid;this.until=performance.now()+2500;this.hooks.send(m);}
 receive(m:FarmDeliveryMessage){if(m.rid&&m.rid!==this.pending)return;if(m.state?.owner!==this.hooks.self()?.acct)return;const before=this.state;this.pending='';this.state=m.state;if(!m.accepted&&m.reason)note(m.reason);if(m.accepted&&m.effect){this.hooks.sound(m.effect);const cargoState=m.effect==='load'?m.state:before;if(m.effect!=='recall'&&cargoState?.cargo)this.hooks.cargoEffect?.(m.effect,cargoState);}if(this.shown)this.render();}
 update(){const a=this.hooks.self()?.acct??null,line=this.hooks.line(),online=this.hooks.online();if(a!==this.account||line!==this.line||online&&!this.wasOnline){this.account=a;this.line=line;this.state=null;this.pending='';this.close();if(a&&online)this.request({t:'farmDelivery',op:'state',rid:crypto.randomUUID()});}this.wasOnline=online;if(!online){this.pending='';this.close();}if(this.popover.isOpen){if(!this.hooks.allowed()||this.hooks.riding()||!this.popover.holds(a,line))this.close();else this.popover.position();}if(this.pending&&performance.now()>this.until){this.pending='';if(this.shown)this.render();}}
 private render(){
  const self=this.hooks.self();if(!self||!this.target()){this.close();return;}const point=this.point(),state=this.state;
  const root=this.popover.show('section.canteen-shift-popup.farm-box-popup.farm-delivery-popup','运货三轮',self.acct,this.hooks.line(),{ax:point.x,ay:point.y,width:56,height:48});this.shown=true;
  const close=btn('×',()=>this.close());close.classList.add('canteen-close');close.setAttribute('aria-label','关闭运货三轮');
  const body=h('div.scene-popover-body');root.append(h('div.canteen-heading',null,h('div.canteen-title',null,h('b',null,'运货三轮'),h('small',null,'装箱 · 骑行 · 送达采购台')),close),body);
  if(!state){body.append(h('p.canteen-caption',null,'正在查看车辆'));this.popover.position();return;}if(!state.unlocked){body.append(h('p.canteen-caption',null,`再手收${Math.max(0,R.unlockHarvests-state.harvests)}次解锁`));this.popover.position();return;}
  const locked=!!this.pending,cargo=state.cargo,bike=this.bike(),nearBike=!!bike&&bike.delivery?.line===this.hooks.line()&&this.near(bike)&&!bike.rider;
  const action=(op:'return'|'unload'|'recall')=>{this.request({t:'farmDelivery',op,revision:state.revision,rid:crypto.randomUUID()});};
  if(cargo){body.append(h('b',null,cargo.title),h('p.canteen-status',null,`${farmOrderItemCount(cargo.items)}/32份 · ${FARM_DELIVERY_POINTS.find(p=>p.place===cargo.place)?.name??'采购台'}`));const items=h('div.farm-delivery-materials');for(const[item,n]of Object.entries(cargo.items))items.append(h('span',null,itemImg(item,true,2),h('span',null,`${ITEM_BY_ID[item]?.name??item} ×${n}`)));body.append(items);const destination=FARM_DELIVERY_POINTS.find(p=>p.place===cargo.place);if(destination&&this.near(destination)&&nearBike)body.append(btn('卸入采购箱',()=>action('unload'),{disabled:locked}));body.append(btn('原样取回背包',()=>action('return'),{disabled:locked||!nearBike}));}
  else if(this.near(R.home)&&nearBike){
   const orders=self.farmOrders?.active??[];if(!orders.length)body.append(h('p.canteen-caption',null,'接到食堂采购单后，在这里装车。'));
   for(const order of orders){const plan=farmOrderDepositPlan(self.bag,order.input,order.box??{}),items:Record<string,number>={};let left=R.capacity;for(const[item,n]of Object.entries(plan)){const take=Math.min(left,n);if(take){items[item]=take;left-=take;}}
    const count=farmOrderItemCount(items);body.append(h('section.farm-delivery-order',null,h('b',null,order.title),h('span',null,Object.entries(items).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id}×${n}`).join('、')||'背包里暂时没有这张单所缺的食材'),btn(`装车 ${count}份`,()=>{this.request({t:'farmDelivery',op:'load',revision:state.revision,orderId:order.id,items,rid:crypto.randomUUID()});},{disabled:locked||!count})));
   }
  }else if(this.near(R.home))body.append(btn('调回空车',()=>action('recall'),{disabled:locked}));
  if(nearBike)body.append(btn('骑上三轮',()=>{this.close();this.hooks.mount(bike!);},{disabled:locked}));else body.append(h('p.canteen-caption',null,`车辆停在 ${Math.round(state.x)}, ${Math.round(state.y)}`));
  this.popover.position();
 }
 destroy(){this.popover.destroy();}
 inspect(){return {state:this.state,active:this.active,pending:!!this.pending};}
}
