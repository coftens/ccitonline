import '../inventory.css';

export interface InventoryGridOptions {
  ids:(string|null)[];
  count(id:string):number;
  name(id:string):string;
  image(id:string,size:number):HTMLElement;
  onSelect(id:string):void;
  onDeselect?():void;
  onReorder(ids:(string|null)[]):void;
  selected?:string|null;
}
interface Drag {
  pointer:number;sourceIndex:number;source:HTMLButtonElement;startX:number;startY:number;x:number;y:number;
  active:boolean;target:number|null;
}

/** Slot order and empty slots are preserved. Mouse drags; touch/keyboard picks then places. */
export class InventoryGrid {
  readonly el:HTMLElement;
  private ids:(string|null)[];
  private selected:string|null;
  private held:number|null=null;
  private readonly cells=new Map<number,HTMLButtonElement>();
  private drag:Drag|null=null;
  private ghost:HTMLElement|null=null;
  private destroyed=false;
  private lastPointer='mouse';
  private suppressClickUntil=0;
  private scrollFrame=0;
  private scrollParent:HTMLElement|null=null;
  private globalBound=false;

  constructor(private readonly opts:InventoryGridOptions){
    this.ids=[...opts.ids];
    this.selected=opts.selected&&this.ids.includes(opts.selected)?opts.selected:null;
    this.el=document.createElement('div');this.el.className='inventory-grid';
    this.el.setAttribute('role','group');this.el.setAttribute('aria-label','背包物品');
    this.el.addEventListener('pointerdown',this.pointerDown);
    this.el.addEventListener('click',this.click);
    this.el.addEventListener('keydown',this.keyDown);
    this.el.addEventListener('keyup',this.keyUp);
    this.el.addEventListener('contextmenu',this.contextMenu);
    this.el.addEventListener('dragstart',this.nativeDrag);
    this.render();
  }

  private count(id:string){const value=this.opts.count(id);return Number.isFinite(value)?Math.max(0,Math.floor(value)):0;}
  private name(id:string){return this.opts.name(id)||id;}
  private image(id:string,size:number){
    const image=this.opts.image(id,size);image.classList.add('inventory-icon');
    image.setAttribute('aria-hidden','true');image.setAttribute('draggable','false');
    if(image instanceof HTMLImageElement)image.alt='';
    return image;
  }

  private render(){
    if(this.destroyed)return;
    this.cells.clear();this.el.replaceChildren();
    this.ids.forEach((id,index)=>{
      const button=document.createElement('button');button.type='button';button.className='inventory-slot';
      button.dataset.inventoryIndex=String(index);
      if(id){
        button.dataset.inventoryId=id;button.append(this.image(id,32));
        const number=document.createElement('span');number.className='inventory-count';number.textContent=String(this.count(id));button.append(number);
        button.title=this.name(id);button.setAttribute('aria-label',`第${index+1}格，${this.name(id)}，数量${this.count(id)}`);
      }else{button.classList.add('inventory-empty-slot');button.title='空格';button.setAttribute('aria-label',`第${index+1}格，空`);}
      button.classList.toggle('inventory-selected',!!id&&id===this.selected);
      button.classList.toggle('inventory-held',index===this.held);
      button.setAttribute('aria-pressed',String(!!id&&id===this.selected));
      this.cells.set(index,button);this.el.append(button);
    });
  }
  private refreshSelection(){
    for(const [index,button]of this.cells){
      const id=this.ids[index],chosen=!!id&&id===this.selected;
      button.classList.toggle('inventory-selected',chosen);button.classList.toggle('inventory-held',index===this.held);
      button.setAttribute('aria-pressed',String(chosen));
    }
  }
  private select(index:number){
    const id=this.ids[index];if(!id)return;
    this.selected=id;this.refreshSelection();this.opts.onSelect(id);
  }
  private click=(event:MouseEvent)=>{
    if(this.destroyed)return;
    const cell=(event.target as Element)?.closest<HTMLButtonElement>('button[data-inventory-index]');
    if(!cell||!this.el.contains(cell))return;
    event.stopPropagation();
    if(performance.now()<this.suppressClickUntil){event.preventDefault();return;}
    const index=Number(cell.dataset.inventoryIndex);
    if(!Number.isInteger(index)||index<0||index>=this.ids.length)return;
    const pointerType=(event as PointerEvent).pointerType||this.lastPointer;
    const pickAndPlace=pointerType==='touch'||event.detail===0;
    if(pickAndPlace){
      if(this.held!==null){
        const source=this.held;this.held=null;
        if(source===index){this.selected=null;this.refreshSelection();this.opts.onDeselect?.();return;}
        this.swap(source,index);return;
      }
      if(this.ids[index]){this.held=index;this.select(index);}
      else{this.selected=null;this.refreshSelection();this.opts.onDeselect?.();}
      return;
    }
    this.held=null;
    if(this.ids[index])this.select(index);
    else{this.selected=null;this.refreshSelection();this.opts.onDeselect?.();}
  };

  private keyDown=(event:KeyboardEvent)=>{
    if(event.key==='Escape'){
      if(this.drag||this.held!==null){event.preventDefault();event.stopPropagation();this.endDrag(false);this.held=null;this.selected=null;this.refreshSelection();this.opts.onDeselect?.();}
      return;
    }
    event.stopPropagation();
    const cell=(event.target as Element)?.closest<HTMLButtonElement>('button[data-inventory-index]');
    if(!cell)return;
    const index=Number(cell.dataset.inventoryIndex),columns=Math.max(1,getComputedStyle(this.el).gridTemplateColumns.split(' ').filter(Boolean).length);
    let next:number|undefined;
    if(event.key==='ArrowRight')next=index+1;
    else if(event.key==='ArrowLeft')next=index-1;
    else if(event.key==='ArrowDown')next=index+columns;
    else if(event.key==='ArrowUp')next=index-columns;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=this.ids.length-1;
    if(next!==undefined){event.preventDefault();this.cells.get(Math.max(0,Math.min(this.ids.length-1,next)))?.focus();}
  };
  private keyUp=(event:KeyboardEvent)=>{if(event.key!=='Escape')event.stopPropagation();};
  private contextMenu=(event:Event)=>{if((event.target as Element)?.closest('[data-inventory-index]'))event.preventDefault();};
  private nativeDrag=(event:Event)=>event.preventDefault();

  private swap(source:number,target:number){
    if(this.destroyed||source<0||target<0||source>=this.ids.length||target>=this.ids.length||source===target)return;
    const first=this.ids[source];if(!first)return;
    [this.ids[source],this.ids[target]]=[this.ids[target],first];this.selected=first;this.held=null;
    this.render();this.cells.get(target)?.focus({preventScroll:true});
    this.opts.onSelect(first);this.opts.onReorder([...this.ids]);
  }

  private pointerDown=(event:PointerEvent)=>{
    this.lastPointer=event.pointerType||'mouse';
    // Native touch scrolling remains untouched; touch ordering is two taps.
    if(this.destroyed||this.drag||event.pointerType==='touch'||event.button!==0||!event.isPrimary)return;
    const source=(event.target as Element)?.closest<HTMLButtonElement>('button[data-inventory-index]');
    if(!source||!this.el.contains(source))return;
    const index=Number(source.dataset.inventoryIndex);if(!this.ids[index])return;
    this.drag={pointer:event.pointerId,sourceIndex:index,source,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,active:false,target:null};
    this.bindGlobals();
  };
  private bindGlobals(){
    if(this.globalBound)return;this.globalBound=true;
    document.addEventListener('pointermove',this.pointerMove,{capture:true,passive:false});
    document.addEventListener('pointerup',this.pointerUp,true);document.addEventListener('pointercancel',this.pointerCancel,true);
    document.addEventListener('lostpointercapture',this.pointerCancel,true);
    document.addEventListener('visibilitychange',this.visibility);window.addEventListener('blur',this.blur);
    document.addEventListener('keydown',this.dragKey,true);
  }
  private unbindGlobals(){
    if(!this.globalBound)return;this.globalBound=false;
    document.removeEventListener('pointermove',this.pointerMove,true);document.removeEventListener('pointerup',this.pointerUp,true);document.removeEventListener('pointercancel',this.pointerCancel,true);
    document.removeEventListener('lostpointercapture',this.pointerCancel,true);
    document.removeEventListener('visibilitychange',this.visibility);window.removeEventListener('blur',this.blur);document.removeEventListener('keydown',this.dragKey,true);
  }
  private pointerMove=(event:PointerEvent)=>{
    const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;
    drag.x=event.clientX;drag.y=event.clientY;
    if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>4)this.startDrag();
    if(!this.drag?.active)return;
    if(event.cancelable)event.preventDefault();event.stopPropagation();this.positionGhost();this.updateTarget();
  };
  private pointerUp=(event:PointerEvent)=>{
    const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;
    drag.x=event.clientX;drag.y=event.clientY;
    if(drag.active){if(event.cancelable)event.preventDefault();event.stopPropagation();this.updateTarget();}
    this.endDrag(true);
  };
  private pointerCancel=(event:PointerEvent)=>{if(this.drag?.pointer===event.pointerId)this.endDrag(false);};
  private visibility=()=>{if(document.hidden)this.endDrag(false);};
  private blur=()=>this.endDrag(false);
  private dragKey=(event:KeyboardEvent)=>{if(event.key==='Escape'&&this.drag?.active){event.preventDefault();event.stopPropagation();this.endDrag(false);}};

  private startDrag(){
    const drag=this.drag;if(!drag||drag.active||this.destroyed)return;
    if(!this.el.isConnected){this.endDrag(false);return;}
    const id=this.ids[drag.sourceIndex];if(!id)return;
    drag.active=true;this.held=null;this.selected=id;this.refreshSelection();
    drag.source.classList.add('inventory-drag-source');this.el.classList.add('inventory-dragging');
    this.ghost=document.createElement('div');this.ghost.className='inventory-drag-ghost';this.ghost.setAttribute('aria-hidden','true');this.ghost.append(this.image(id,32));
    const count=document.createElement('span');count.className='inventory-count';count.textContent=String(this.count(id));this.ghost.append(count);document.body.append(this.ghost);
    try{drag.source.setPointerCapture(drag.pointer);}catch{/* the pointer may already have ended */}
    this.scrollParent=this.findScrollParent();this.positionGhost();this.updateTarget();this.scrollFrame=requestAnimationFrame(this.autoScroll);
  }
  private positionGhost(){const drag=this.drag;if(!drag||!this.ghost)return;this.ghost.style.left=`${drag.x-27}px`;this.ghost.style.top=`${drag.y-27}px`;}
  private updateTarget(){
    const drag=this.drag;if(!drag?.active)return;
    const element=document.elementFromPoint(drag.x,drag.y)?.closest<HTMLButtonElement>('button[data-inventory-index]');
    const index=element&&this.el.contains(element)?Number(element.dataset.inventoryIndex):null;
    drag.target=index!==null&&Number.isInteger(index)&&index>=0&&index<this.ids.length?index:null;
    for(const [i,button]of this.cells)button.classList.toggle('inventory-drop-target',i===drag.target&&i!==drag.sourceIndex);
  }
  private findScrollParent():HTMLElement|null{
    const gridStyle=getComputedStyle(this.el);
    if(/auto|scroll/.test(gridStyle.overflowY)&&this.el.scrollHeight>this.el.clientHeight)return this.el;
    for(let parent=this.el.parentElement;parent;parent=parent.parentElement){const style=getComputedStyle(parent);if(/auto|scroll/.test(style.overflowY)&&parent.scrollHeight>parent.clientHeight)return parent;}
    return null;
  }
  private autoScroll=()=>{
    const drag=this.drag;if(!drag?.active||this.destroyed||!this.el.isConnected||!this.el.getClientRects().length){this.endDrag(false);return;}
    if(this.scrollParent){
      const rect=this.scrollParent.getBoundingClientRect(),edge=35;
      const dy=drag.y<rect.top+edge?-Math.min(10,(rect.top+edge-drag.y)/4):drag.y>rect.bottom-edge?Math.min(10,(drag.y-rect.bottom+edge)/4):0;
      if(dy){this.scrollParent.scrollTop+=dy;this.updateTarget();}
    }
    this.scrollFrame=requestAnimationFrame(this.autoScroll);
  };
  private endDrag(commit:boolean){
    const drag=this.drag;if(!drag)return;
    this.drag=null;cancelAnimationFrame(this.scrollFrame);this.scrollFrame=0;this.scrollParent=null;
    if(drag.active)this.suppressClickUntil=performance.now()+420;
    try{if(drag.source.hasPointerCapture(drag.pointer))drag.source.releasePointerCapture(drag.pointer);}catch{/* pointer already ended */}
    this.ghost?.remove();this.ghost=null;this.el.classList.remove('inventory-dragging');
    for(const button of this.cells.values())button.classList.remove('inventory-drag-source','inventory-drop-target');
    this.unbindGlobals();
    if(drag.active&&commit&&drag.target!==null&&drag.sourceIndex!==drag.target)this.swap(drag.sourceIndex,drag.target);
  }

  destroy(){
    if(this.destroyed)return;this.endDrag(false);this.destroyed=true;this.unbindGlobals();this.ghost?.remove();this.ghost=null;
    this.el.removeEventListener('pointerdown',this.pointerDown);this.el.removeEventListener('click',this.click);this.el.removeEventListener('keydown',this.keyDown);this.el.removeEventListener('keyup',this.keyUp);
    this.el.removeEventListener('contextmenu',this.contextMenu);this.el.removeEventListener('dragstart',this.nativeDrag);this.cells.clear();
  }
}
