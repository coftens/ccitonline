import { FARM_SHARE_RULES,FARM_SHARE_STATIONS,ITEM_BY_ID,farmShareItemAllowed,farmShareSlotPoint,
  type FarmShareAudience,type FarmShareBasket,type FarmShareMsg,type FarmShareState,type FarmShareStationId,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { farmBasketArt } from '../art/farming';
import { note } from './Card';
import { h,keepKeys } from './Sheet';
import './FarmSharing.css';

export interface FarmSharingHooks {
  self():SelfState|null;
  send(message:FarmShareMsg):void;
  screen(x:number,y:number):{x:number;y:number}|null;
  pos():{x:number;y:number};
  login():void;
}
type Popup={root:HTMLElement;station:FarmShareStationId;slot:number;basketId:string|null;acct:number;line:number;x:number;y:number;refresh():void};

/** A small table-side form. Taking someone else's portion is a direct scene action. */
export class FarmSharingUI {
  private current:FarmShareState|null=null;
  private popup:Popup|null=null;
  private available=false;
  private line=0;
  private offset=0;
  private openedAt=0;
  private pending:{rid:string;until:number}|null=null;
  private destroyed=false;
  constructor(private readonly hooks:FarmSharingHooks){document.addEventListener('pointerdown',this.outside);document.addEventListener('keydown',this.escape,true);window.addEventListener('blur',this.blur);}
  get state(){return this.current;}
  get active(){return !!this.popup;}
  private get now(){return Date.now()+this.offset;}
  private get busy(){return !!this.pending&&performance.now()<this.pending.until;}
  private basket(station:FarmShareStationId,slot:number){return this.current?.baskets.find(b=>b.station===station&&b.slot===slot&&b.expiresAt>this.now&&b.remaining>0);}
  private readonly outside=(event:PointerEvent)=>{if(this.popup&&!this.popup.root.contains(event.target as Node)&&event.timeStamp>this.openedAt+1)this.close();};
  private readonly escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&this.popup){event.preventDefault();this.close();}};
  private readonly blur=()=>this.close();
  receive(state:FarmShareState){
    if(this.destroyed)return;if(this.current&&this.current.line!==state.line)this.close();this.current=state;this.offset=state.at-Date.now();
    if(this.pending&&state.rid===this.pending.rid){this.pending=null;if(state.accepted)this.close();else if(state.reason)note(state.reason);}
    this.popup?.refresh();
  }
  update(active:boolean,line:number){
    if(this.destroyed)return;if(this.line!==line){this.close();this.pending=null;}this.line=line;this.available=active;
    const popup=this.popup;if(!popup)return;
    const self=this.hooks.self(),pos=this.hooks.pos(),point=farmShareSlotPoint(popup.station,popup.slot),current=this.basket(popup.station,popup.slot);
    if(!active||self?.acct!==popup.acct||popup.line!==line||this.current?.line!==line||!point||Math.hypot(pos.x-popup.x,pos.y-popup.y)>.12||Math.hypot(pos.x-point.x,pos.y-point.y)>FARM_SHARE_RULES.reach||popup.basketId!==null&&current?.id!==popup.basketId||popup.basketId===null&&!!current){this.close();return;}
    popup.refresh();this.position();
  }
  use(station:FarmShareStationId,slot:number):boolean{
    if(this.destroyed||!this.available)return false;
    const point=farmShareSlotPoint(station,slot);if(!point)return false;
    const pos=this.hooks.pos();if(Math.hypot(pos.x-point.x,pos.y-point.y)>FARM_SHARE_RULES.reach){note('走近这个篮位再操作');return true;}
    const self=this.hooks.self();if(!self){this.close();this.hooks.login();return true;}
    if(this.busy)return true;
    if(!this.current||this.current.line!==this.line){this.hooks.send({t:'farmShare',op:'state'});note('分享桌正在同步，请稍后再点');return true;}
    const basket=this.basket(station,slot);
    if(basket&&basket.owner!==self.acct){
      this.close();
      if(!basket.canTake){note(basket.claimed?'你已经从这个篮子领过一份了':basket.audience==='relations'?'这个分享篮只给已建立关系的同学':'这个分享篮暂时不能领取');return true;}
      this.send({t:'farmShare',op:'take',id:basket.id,rid:crypto.randomUUID()});return true;
    }
    if(!basket&&this.current.mine?.owner===self.acct&&this.current.mine.expiresAt>this.now){const mine=this.current.mine,name=FARM_SHARE_STATIONS.find(s=>s.id===mine.station)?.name??'丰收桌';note(`你在${name}已有分享篮`,mine.line===this.line?'先收回或等大家领完，再摆新篮。':`在${mine.line}号线路，先回去收回或等待领完。`);return true;}
    this.close();const root=h('section.farm-sharing-popup',{'aria-label':basket?'我的分享篮':'摆放分享篮'});
    const close=h('button.btn.farm-sharing-close',{type:'button','aria-label':'关闭'},'×');close.addEventListener('click',()=>this.close());
    const icon=farmBasketArt();icon.className='farm-sharing-basket-icon';icon.setAttribute('aria-hidden','true');
    root.append(h('div.farm-sharing-heading',null,icon,h('div.farm-sharing-title',null,h('b',null,basket?'我的分享篮':'丰收分享'),h('small',null,basket?'收获留在这里，与同学分享':'选好食物，摆进篮子里')),close));
    const refresh=basket?this.ownerForm(root,basket):this.placeForm(root,station,slot);
    this.popup={root,station,slot,basketId:basket?.id??null,acct:self.acct,line:this.line,...pos,refresh};this.openedAt=performance.now();
    for(const event of ['pointerdown','pointerup','click','dblclick','wheel'])root.addEventListener(event,e=>e.stopPropagation());keepKeys(root);document.body.append(root);refresh();this.position();return true;
  }
  private ownerForm(root:HTMLElement,initial:FarmShareBasket):()=>void{
    const name=h('b',null,ITEM_BY_ID[initial.item]?.name??'食物'),remaining=h('p'),audience=h('p.farm-sharing-caption'),expiry=h('p.farm-sharing-caption');
    root.append(h('div.farm-sharing-detail',null,itemImg(initial.item,true,2),h('div',null,name,remaining)),audience,expiry);
    const reclaim=h('button.btn.farm-primary.farm-sharing-submit',{type:'button'},'收回余下份数');reclaim.addEventListener('click',()=>{const b=this.basket(initial.station,initial.slot);if(b?.id===initial.id&&b.mine&&!this.busy)this.send({t:'farmShare',op:'reclaim',id:b.id,rid:crypto.randomUUID()});});root.append(reclaim);
    return ()=>{const basket=this.basket(initial.station,initial.slot);if(!basket){this.close();return;}remaining.textContent=`剩余 ${basket.remaining} / ${basket.total} 份`;audience.textContent=basket.audience==='everyone'?'分享给所有同学 · 每人一份':'分享给关系同学 · 每人一份';const minutes=Math.max(1,Math.ceil((basket.expiresAt-this.now)/60_000));expiry.textContent=`约${minutes}分钟后收摊，余量自动回背包。`;reclaim.disabled=this.busy;};
  }
  private placeForm(root:HTMLElement,station:FarmShareStationId,slot:number):()=>void{
    root.classList.add('farm-sharing-place');
    const self=this.hooks.self()!,items=Object.keys(self.bag).filter(id=>self.bag[id]>0&&farmShareItemAllowed(id));
    let selected=items[0]??'',quantity=1,audience:FarmShareAudience='everyone';
    const grid=h('div.farm-sharing-items',{'aria-label':'选择背包食物'}),summary=h('p.farm-sharing-selection');
    const buttons=items.map(id=>{const name=ITEM_BY_ID[id]?.name??id,b=h('button.farm-sharing-item',{type:'button',title:name,'aria-label':name,'aria-pressed':id===selected},itemImg(id,true,2),h('span',null,name),h('small',null,String(self.bag[id])));b.addEventListener('click',()=>{selected=id;quantity=Math.min(quantity,this.hooks.self()?.bag[id]??0);refresh();});grid.append(b);return {id,b};});
    const amount=h('input.farm-sharing-quantity',{type:'number',min:1,max:FARM_SHARE_RULES.maxPortions,value:'1','aria-label':'分享份数',inputMode:'numeric'});
    const minus=h('button.btn.farm-sharing-step',{type:'button','aria-label':'减少一份'},'−'),plus=h('button.btn.farm-sharing-step',{type:'button','aria-label':'增加一份'},'+');
    minus.addEventListener('click',()=>{quantity--;refresh();});plus.addEventListener('click',()=>{quantity++;refresh();});
    amount.addEventListener('change',()=>{quantity=Math.floor(Number(amount.value)||1);refresh();});
    const to=h('select.farm-sharing-audience',{'aria-label':'分享对象'},h('option',{value:'everyone'},'所有同学'),h('option',{value:'relations'},'关系同学'));to.addEventListener('change',()=>{audience=to.value==='relations'?'relations':'everyone';});
    const submit=h('button.btn.farm-primary.farm-sharing-submit',{type:'button'},'放下分享篮');
    submit.addEventListener('click',()=>{quantity=Math.floor(Number(amount.value)||1);refresh();if(!submit.disabled)this.send({t:'farmShare',op:'place',station,slot,item:selected,quantity,audience,rid:crypto.randomUUID()});});
    root.append(grid,summary,h('div.farm-sharing-row',null,h('label',null,'份数'),minus,amount,plus),h('div.farm-sharing-row',null,h('label',null,'分享给'),to),submit,h('p.farm-sharing-caption',null,'每人一份 · 2小时后余量自动回背包。'));
    const refresh=()=>{
      const stock=this.hooks.self()?.bag[selected]??0,max=Math.min(FARM_SHARE_RULES.maxPortions,stock);quantity=Math.min(Math.max(1,quantity),Math.max(1,max));
      if(document.activeElement!==amount)amount.value=String(quantity);amount.max=String(max||1);
      summary.textContent=selected?`${ITEM_BY_ID[selected]?.name??selected} · 背包${stock}份`:'背包里还没有可分享的自种果品或料理。';
      for(const {id,b}of buttons){const count=this.hooks.self()?.bag[id]??0;b.setAttribute('aria-pressed',String(id===selected));b.disabled=this.busy||count<=0;b.querySelector('small')!.textContent=String(count);}
      minus.disabled=this.busy||quantity<=1||!max;plus.disabled=this.busy||quantity>=max;amount.disabled=this.busy||!max;to.disabled=this.busy;submit.disabled=this.busy||!selected||max<1;submit.textContent=this.busy?'正在摆放…':`放下 ${quantity} 份`;
    };
    return refresh;
  }
  private send(message:Exclude<FarmShareMsg,{op:'state'}>){if(this.busy)return;this.pending={rid:message.rid,until:performance.now()+5000};this.hooks.send(message);this.popup?.refresh();}
  private position(){
    const popup=this.popup;if(!popup)return;const p=farmShareSlotPoint(popup.station,popup.slot);if(!p)return;
    const at=this.hooks.screen(p.x,p.y-3.2);if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y)||at.x<0||at.x>innerWidth||at.y<0||at.y>innerHeight){this.close();return;}
    const base=this.hooks.screen(p.x,p.y+.8),top=innerWidth>=760?190:72,bottom=innerHeight-64;
    popup.root.style.maxHeight=`${Math.max(220,bottom-top)}px`;
    const w=popup.root.offsetWidth,height=popup.root.offsetHeight,station=FARM_SHARE_STATIONS.find(s=>s.id===popup.station)!;
    const leftEdge=this.hooks.screen(station.x-5.2,station.y),rightEdge=this.hooks.screen(station.x+5.2,station.y);
    let x=at.x-w/2,y=(base?.y??at.y+80)+12;
    if(innerWidth>=760&&rightEdge&&rightEdge.x+w+12<innerWidth){x=rightEdge.x+8;y=at.y;}
    else if(innerWidth>=760&&leftEdge&&leftEdge.x-w-12>0){x=leftEdge.x-w-8;y=at.y;}
    else if(at.y-height-10>=top)y=at.y-height-10;
    popup.root.style.left=`${Math.round(Math.max(12,Math.min(x,innerWidth-w-12)))}px`;popup.root.style.top=`${Math.round(Math.max(top,Math.min(y,bottom-height)))}px`;
  }
  close(){this.popup?.root.remove();this.popup=null;}
  inspect(){return {active:this.active,available:this.available,line:this.line,stateLine:this.current?.line??null,pending:this.busy,slot:this.popup?{station:this.popup.station,slot:this.popup.slot,basketId:this.popup.basketId}:null,baskets:this.current?.baskets.length??0};}
  destroy(){if(this.destroyed)return;this.destroyed=true;this.close();document.removeEventListener('pointerdown',this.outside);document.removeEventListener('keydown',this.escape,true);window.removeEventListener('blur',this.blur);}
}
