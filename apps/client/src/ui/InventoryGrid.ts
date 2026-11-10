import {inventoryContainerKey,isInventoryTool,type InventoryContainer,type InventorySlotRef,type InventoryStack,type InventoryState} from '@cziu/shared';
import '../inventory.css';

export interface InventoryGridOptions {
 container:InventoryContainer;state():InventoryState|undefined;group:InventoryGestureGroup;label?:string;
 name(item:string):string;image(item:string,size:number):HTMLElement;onSelect(stack:InventoryStack|null):void;
}
type Intent={grid:InventoryGrid;ref:InventorySlotRef};
type Press={pointer:number;type:string;startX:number;startY:number;x:number;y:number;at:number;target:Intent;dragging:boolean;shift:boolean;cancelled:boolean;timer:number};
/** A single bag or two-container view shares one held stack, with exact immutable source and target references. */
export class InventoryGestureGroup {
 private grids=new Set<InventoryGrid>();private held:Intent|null=null;private selected:string|null=null;private press:Press|null=null;private quantity:number|null=null;private ghost:HTMLElement|null=null;private bar:HTMLElement|null=null;private frame=0;private destroyed=false;private suppressed=0;private context:string;
 private scrollEdge:{el:HTMLElement;direction:number;since:number}|null=null;
 constructor(private readonly hooks:{allowed():boolean;context():string;submit(source:InventorySlotRef,target:InventorySlotRef,quantity:number|null):void}){
  this.context=hooks.context();document.addEventListener('pointerdown',this.other,true);document.addEventListener('pointermove',this.move,{capture:true,passive:false});document.addEventListener('pointerup',this.up,true);document.addEventListener('pointercancel',this.cancelPointer,true);document.addEventListener('keydown',this.key,true);window.addEventListener('blur',this.blur);document.addEventListener('visibilitychange',this.visibility);this.frame=requestAnimationFrame(this.watch);
 }
 add(grid:InventoryGrid){this.grids.add(grid);}
 remove(grid:InventoryGrid){if(this.held?.grid===grid||this.press?.target.grid===grid)this.cancel();this.grids.delete(grid);}
 chosen(id:string){return this.selected===id;}
 holding(id:string){return this.held?.ref.stack?.stackId===id;}
 private valid(i:Intent){return this.hooks.allowed()&&this.context===this.hooks.context()&&i.grid.visible()&&JSON.stringify(i.ref)===JSON.stringify(i.grid.ref(i.ref.index));}
 private pick(i:Intent,hold:boolean){this.selected=i.ref.stack?.stackId??null;if(hold)this.held=i;i.grid.options.onSelect(i.ref.stack);this.refresh();}
 private same(a:Intent,b:Intent){return inventoryContainerKey(a.ref.container)===inventoryContainerKey(b.ref.container)&&a.ref.index===b.ref.index;}
 private refresh(){for(const g of this.grids)g.selection();}
 private commit(target:Intent){const source=this.held;if(!source||!this.valid(source)||!this.valid(target)){this.cancel();return;}if(this.same(source,target)){this.cancel();source.grid.options.onSelect(null);return;}const quantity=this.quantity;if(quantity!==null&&(!Number.isSafeInteger(quantity)||quantity<1||quantity>(source.ref.stack?.count??0)))return;this.cancel(false);this.hooks.submit(source.ref,target.ref,quantity);}
 down(grid:InventoryGrid,index:number,e:PointerEvent){
  if(this.destroyed||!this.hooks.allowed()||this.press||!e.isPrimary||e.button!==0)return;const ref=grid.ref(index);if(!ref)return;
  this.press={pointer:e.pointerId,type:e.pointerType||'mouse',startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,at:performance.now(),target:{grid,ref},dragging:false,shift:e.shiftKey,cancelled:false,timer:0};
  if(e.pointerType==='touch'&&ref.stack&&ref.stack.count>0&&!isInventoryTool(ref.stack.item)&&!this.held){const p=this.press;p.timer=window.setTimeout(()=>{if(this.press===p&&!p.cancelled){this.pick(p.target,true);this.quantity=Math.max(1,Math.floor(ref.stack!.count/2));this.quantityBar(p.target);this.suppressed=performance.now()+600;}},450);}
 }
 keyboard(grid:InventoryGrid,index:number){const ref=grid.ref(index);if(!ref||!this.hooks.allowed())return;const i={grid,ref};if(this.held)this.commit(i);else if(ref.stack)this.pick(i,true);else{this.cancel();grid.options.onSelect(null);}}
 contextMenu(grid:InventoryGrid,index:number){const ref=grid.ref(index);if(!ref?.stack||ref.stack.count<1||isInventoryTool(ref.stack.item)||!this.hooks.allowed())return;this.cancel();this.pick({grid,ref},true);this.quantity=Math.max(1,Math.floor(ref.stack.count/2));this.quantityBar({grid,ref});}
 private other=(e:PointerEvent)=>{
  if(this.press&&e.pointerId!==this.press.pointer){this.press.cancelled=true;this.cancel();this.suppressed=performance.now()+600;return;}
  if((this.held||this.bar)&&!this.bar?.contains(e.target as Node)&&![...this.grids].some(g=>g.el.contains(e.target as Node)))this.cancel();
 };
 private move=(e:PointerEvent)=>{const p=this.press;if(!p||e.pointerId!==p.pointer)return;p.x=e.clientX;p.y=e.clientY;const distance=Math.hypot(p.x-p.startX,p.y-p.startY);
  if(p.type==='touch'){if(distance>10){p.cancelled=true;window.clearTimeout(p.timer);this.cancel();this.suppressed=performance.now()+600;}return;}
  if(distance>4&&!p.dragging&&performance.now()-p.at>=160&&p.target.ref.stack){this.pick(p.target,true);if(p.shift&&!isInventoryTool(p.target.ref.stack.item)){this.quantity=Math.max(1,Math.floor(p.target.ref.stack.count/2));}p.dragging=true;this.makeGhost(p.target);}
  if(p.dragging){if(e.cancelable)e.preventDefault();e.stopPropagation();this.positionGhost(p.x,p.y);this.highlight(p.x,p.y);}
 };
 private target(x:number,y:number){const node=document.elementFromPoint(x,y)?.closest<HTMLButtonElement>('button[data-inventory-index]');if(!node)return null;for(const grid of this.grids)if(grid.el.contains(node)){const ref=grid.ref(Number(node.dataset.inventoryIndex));return ref?{grid,ref}:null;}return null;}
 private up=(e:PointerEvent)=>{const p=this.press;if(!p||e.pointerId!==p.pointer)return;window.clearTimeout(p.timer);this.press=null;this.suppressed=performance.now()+450;
  if(p.cancelled||!this.valid(p.target)){this.cancel();return;}if(p.dragging){e.preventDefault();e.stopPropagation();const target=this.target(e.clientX,e.clientY);this.removeGhost();if(target)this.commit(target);else this.cancel();return;}
  if(Math.hypot(e.clientX-p.startX,e.clientY-p.startY)>10){this.cancel();return;}
  if(this.bar&&this.held&&this.same(this.held,p.target)&&p.type==='touch'&&performance.now()-p.at>=450)return;
  if(this.held&&(p.type==='touch'||this.quantity!==null)){this.commit(p.target);return;}
  if(p.target.ref.stack){this.pick(p.target,p.type==='touch');}else{this.cancel();p.target.grid.options.onSelect(null);}
 };
 private cancelPointer=(e:PointerEvent)=>{if(this.press?.pointer===e.pointerId){this.cancel();this.suppressed=performance.now()+600;}};
 private key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&(this.press||this.held||this.bar)){this.cancel();e.preventDefault();}};
 private blur=()=>this.cancel();private visibility=()=>{if(document.hidden)this.cancel();};
 private watch=()=>{if(this.destroyed)return;if(this.context!==this.hooks.context()||!this.hooks.allowed()||this.held&&!this.valid(this.held)||this.press&&!this.valid(this.press.target)||![...this.grids].some(g=>g.visible()))this.cancel();
  if(this.press?.dragging){const p=this.press,node=document.elementFromPoint(p.x,p.y);let el=node instanceof HTMLElement?node:null,zone=false;while(el){const style=getComputedStyle(el);if(/auto|scroll/.test(style.overflowY)&&el.scrollHeight>el.clientHeight){const box=el.getBoundingClientRect(),edge=20,direction=p.y<box.top+edge?-1:p.y>box.bottom-edge?1:0;if(direction){zone=true;if(this.scrollEdge?.el!==el||this.scrollEdge.direction!==direction)this.scrollEdge={el,direction,since:performance.now()};else if(performance.now()-this.scrollEdge.since>220)el.scrollTop+=direction*6;}break;}el=el.parentElement;}if(!zone)this.scrollEdge=null;}else this.scrollEdge=null;this.frame=requestAnimationFrame(this.watch);
 };
 private makeGhost(i:Intent){this.removeGhost();this.ghost=document.createElement('div');this.ghost.className='inventory-drag-ghost';this.ghost.append(i.grid.options.image(i.ref.stack!.item,32));const count=document.createElement('span');count.className='inventory-count';count.textContent=String(this.quantity??i.ref.stack!.count);this.ghost.append(count);document.body.append(this.ghost);}
 private positionGhost(x:number,y:number){if(this.ghost){this.ghost.style.left=(x-27)+'px';this.ghost.style.top=(y-27)+'px';}}
 private highlight(x:number,y:number){const target=this.target(x,y);for(const grid of this.grids)grid.highlight(target?.grid===grid?target.ref.index:null);}
 private removeGhost(){this.ghost?.remove();this.ghost=null;for(const g of this.grids)g.highlight(null);}
 private quantityBar(i:Intent){this.bar?.remove();const source=i.grid.cell(i.ref.index),box=source?.getBoundingClientRect();if(!box)return;const bar=document.createElement('div');bar.className='inventory-quantity-bar';bar.setAttribute('aria-label','本次移动数量');const label=document.createElement('span');label.textContent='数量';const input=document.createElement('input');input.type='number';input.inputMode='numeric';input.min='1';input.max=String(i.ref.stack!.count);input.value=String(this.quantity);input.setAttribute('aria-label','移动数量');input.addEventListener('input',()=>{const n=Number(input.value);this.quantity=Number.isSafeInteger(n)&&n>0&&n<=i.ref.stack!.count?n:0;});bar.append(label,input);for(const[text,n]of [['1',1],['半数',Math.max(1,Math.floor(i.ref.stack!.count/2))],['全部',i.ref.stack!.count]] as const){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=text;b.addEventListener('click',()=>{this.quantity=n;input.value=String(n);});bar.append(b);}for(const type of ['pointerdown','pointerup','click','keydown'])bar.addEventListener(type,e=>e.stopPropagation());document.body.append(bar);this.bar=bar;const rect=bar.getBoundingClientRect();bar.style.left=Math.max(8,Math.min(innerWidth-rect.width-8,box.left))+'px';bar.style.top=(box.bottom+rect.height+8<innerHeight?box.bottom+5:Math.max(8,box.top-rect.height-5))+'px';}
 cancel(clearSelection=true){if(this.press)window.clearTimeout(this.press.timer);this.press=null;this.held=null;this.quantity=null;this.bar?.remove();this.bar=null;this.removeGhost();if(clearSelection)this.selected=null;this.refresh();}
 ignoreClick(){return performance.now()<this.suppressed;}
 destroy(){if(this.destroyed)return;this.cancel();this.destroyed=true;cancelAnimationFrame(this.frame);document.removeEventListener('pointerdown',this.other,true);document.removeEventListener('pointermove',this.move,true);document.removeEventListener('pointerup',this.up,true);document.removeEventListener('pointercancel',this.cancelPointer,true);document.removeEventListener('keydown',this.key,true);window.removeEventListener('blur',this.blur);document.removeEventListener('visibilitychange',this.visibility);this.grids.clear();}
}

export class InventoryGrid {
 readonly el:HTMLElement;private shape='';private readonly cells=new Map<number,HTMLButtonElement>();private destroyed=false;
 constructor(readonly options:InventoryGridOptions){this.el=document.createElement('div');this.el.className='inventory-grid';this.el.setAttribute('role','group');this.el.setAttribute('aria-label',options.label??'背包物品');options.group.add(this);this.el.addEventListener('pointerdown',this.down);this.el.addEventListener('click',this.click);this.el.addEventListener('contextmenu',this.context);this.el.addEventListener('keydown',this.key);this.el.addEventListener('dragstart',e=>e.preventDefault());this.update();}
 ref(index:number):InventorySlotRef|null{const state=this.options.state();if(!state||!Number.isSafeInteger(index)||index<0||index>=state.slots.length)return null;return{container:{...this.options.container},revision:state.revision,index,stack:state.slots[index]?{...state.slots[index]!}:null};}
 visible(){return !this.destroyed&&this.el.isConnected&&!!this.el.getClientRects().length;}
 cell(index:number){return this.cells.get(index);}
 update(){const state=this.options.state(),shape=JSON.stringify(state);if(this.destroyed||shape===this.shape)return;this.shape=shape;this.cells.clear();this.el.replaceChildren();for(const[s,index]of(state?.slots??[]).map((s,i)=>[s,i] as const)){const b=document.createElement('button');b.type='button';b.className='inventory-slot';b.dataset.inventoryIndex=String(index);if(s){b.dataset.inventoryId=s.item;b.dataset.stackId=s.stackId;const image=this.options.image(s.item,32);image.classList.add('inventory-icon');image.setAttribute('draggable','false');b.append(image);const count=document.createElement('span');count.className='inventory-count';count.textContent=String(s.count);b.append(count);b.title=this.options.name(s.item);b.setAttribute('aria-label',`第${index+1}格，${this.options.name(s.item)}，数量${s.count}`);}else{b.classList.add('inventory-empty-slot');b.setAttribute('aria-label',`第${index+1}格，空`);}this.cells.set(index,b);this.el.append(b);}this.selection();}
 selection(){for(const[i,b]of this.cells){const s=this.options.state()?.slots[i];b.classList.toggle('inventory-selected',!!s&&this.options.group.chosen(s.stackId));b.classList.toggle('inventory-held',!!s&&this.options.group.holding(s.stackId));b.setAttribute('aria-pressed',String(!!s&&this.options.group.chosen(s.stackId)));}}
 highlight(index:number|null){for(const[i,b]of this.cells)b.classList.toggle('inventory-drop-target',i===index);}
 private index(event:Event){const b=(event.target as Element)?.closest<HTMLButtonElement>('button[data-inventory-index]');return b&&this.el.contains(b)?Number(b.dataset.inventoryIndex):null;}
 private down=(e:PointerEvent)=>{const i=this.index(e);if(i!==null)this.options.group.down(this,i,e);};
 private click=(e:MouseEvent)=>{e.stopPropagation();if(this.options.group.ignoreClick()){e.preventDefault();return;}const i=this.index(e);if(i!==null&&e.detail===0)this.options.group.keyboard(this,i);};
 private context=(e:MouseEvent)=>{e.preventDefault();e.stopPropagation();const i=this.index(e);if(i!==null)this.options.group.contextMenu(this,i);};
 private key=(e:KeyboardEvent)=>{if(e.key==='Escape')return;e.stopPropagation();const i=this.index(e);if(i===null)return;const cols=Math.max(1,getComputedStyle(this.el).gridTemplateColumns.split(' ').length),delta=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?cols:e.key==='ArrowUp'?-cols:null;if(delta!==null){e.preventDefault();this.cells.get(Math.max(0,Math.min(this.cells.size-1,i+delta)))?.focus();}};
 destroy(){if(this.destroyed)return;this.options.group.remove(this);this.destroyed=true;this.el.removeEventListener('pointerdown',this.down);this.el.removeEventListener('click',this.click);this.el.removeEventListener('contextmenu',this.context);this.el.removeEventListener('keydown',this.key);this.cells.clear();}
}
