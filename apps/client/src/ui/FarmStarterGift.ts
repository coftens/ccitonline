import type {FarmClaimedMessage,FarmPersonal} from '@cziu/shared';
import {farmInventoryImage,farmInventoryName} from './FarmInventory';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {h,btn,keepKeys} from './Sheet';
import './FarmStarterGift.css';
interface Hooks {account():number|null;line():number;personal():FarmPersonal;canEnter():boolean;enter():void;revealSound():void;storeSound():void}
/** Only a matching successful claim receipt opens this presentation. Inventory is already authoritative. */
export class FarmStarterGift {
 private pending:{acct:number;rid:string;line:number}|null=null;
 private root:HTMLElement|null=null;private account:number|null=null;private line=0;private readonly shown=new Set<number>();private readonly timers=new Set<ReturnType<typeof setTimeout>>();
 constructor(private readonly hooks:Hooks){document.addEventListener('keydown',this.escape,true);}
 expect(acct:number,rid:string){this.pending={acct,rid,line:this.hooks.line()};}
 private later(run:()=>void,ms:number){const id=setTimeout(()=>{this.timers.delete(id);run();},ms);this.timers.add(id);}
 receive(m:FarmClaimedMessage){
  const p=this.pending;if(!p||p.acct!==m.acct||p.rid!==m.rid||p.acct!==this.hooks.account()||p.line!==this.hooks.line()||this.shown.has(m.acct))return false;
  this.pending=null;this.shown.add(m.acct);this.close();this.account=m.acct;this.line=p.line;
  const root=h('section.farm-starter-gift',{'aria-label':'新手园艺礼包',role:'dialog'}),close=btn('×',()=>this.stow(false));close.className='farm-starter-close';close.setAttribute('aria-label','收好新手礼包');
  const parcel=h('div.farm-starter-parcel'),source=farmItemCanvas('farm_chest');if(source){const image=h('img',{src:source.toDataURL(),alt:'园艺工具箱'});parcel.append(image);}
  const name=h('div.farm-starter-name',null,'农具和种子已备好'),tools=h('div.farm-starter-tools'),supplies=h('div.farm-starter-supplies');
  const item=(id:string,count:number,index:number)=>{const label=farmInventoryName(id,this.hooks.personal()),slot=h('button.farm-starter-slot',{type:'button',title:label,'aria-label':label+' ×'+count,style:`--i:${index}`},farmInventoryImage(id,32,this.hooks.personal()),h('small',null,id.startsWith('farm_tool_')?'':String(count)));slot.addEventListener('click',()=>{name.textContent=label;});return slot;};
  m.tools.forEach((id,i)=>tools.append(item(id,1,i)));Object.entries(m.items).forEach(([id,n],i)=>supplies.append(item(id,n,i+m.tools.length)));
  const proceed=btn(this.hooks.canEnter()?'开始耕种':'收好',()=>this.stow(this.hooks.canEnter()));proceed.classList.add('farm-starter-start');
  root.append(close,h('span.farm-starter-kicker',null,'校园实践园'),h('h2',null,'新手园艺包'),parcel,name,tools,supplies,proceed);for(const event of ['pointerdown','pointerup','click','dblclick','wheel'])root.addEventListener(event,e=>e.stopPropagation());keepKeys(root);document.body.append(root);this.root=root;this.hooks.revealSound();this.later(()=>{if(this.root===root)root.classList.add('opened');},450);return true;
 }
 update(){if(this.account!==null&&(this.account!==this.hooks.account()||this.line!==this.hooks.line()))this.close();if(this.pending&&(this.pending.acct!==this.hooks.account()||this.pending.line!==this.hooks.line()))this.pending=null;}
 private readonly escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&this.root){e.preventDefault();e.stopImmediatePropagation();this.stow(false);}};
 private stow(enter:boolean){const root=this.root;if(!root||root.classList.contains('storing'))return;root.classList.add('storing');this.hooks.storeSound();const target=document.querySelector<HTMLElement>('.farm-hud:not([hidden]) [aria-label*="背包"],#tb-bag,#toolbar button[title*="背包"]'),box=target?.getBoundingClientRect(),to={x:box?box.left+box.width/2:innerWidth/2,y:box?box.top+box.height/2:innerHeight-24};for(const slot of root.querySelectorAll<HTMLElement>('.farm-starter-slot')){const rect=slot.getBoundingClientRect();slot.style.setProperty('--tx',Math.round(to.x-rect.left-rect.width/2)+'px');slot.style.setProperty('--ty',Math.round(to.y-rect.top-rect.height/2)+'px');}
  this.later(()=>{if(this.root!==root)return;this.close();if(enter&&this.hooks.canEnter())this.hooks.enter();},500);
 }
 close(){this.root?.remove();this.root=null;this.account=null;for(const t of this.timers)clearTimeout(t);this.timers.clear();}
 inspect(){return{open:!!this.root,phase:this.root?.classList.contains('storing')?'storing':this.root?.classList.contains('opened')?'opened':'opening',items:this.root?.querySelectorAll('.farm-starter-slot').length??0};}
 destroy(){this.pending=null;this.close();document.removeEventListener('keydown',this.escape,true);}
}
