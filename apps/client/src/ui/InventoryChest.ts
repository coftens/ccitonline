import {CHEST_COLORS,CHEST_COLOR_VALUES,FARM_FACILITIES,inventoryContainerKey,isInventoryTool,type ChestColor,type FarmFacility,type FarmMsg,type FarmPersonal,type InventoryContainer,type InventorySort,type InventoryStack,type SelfState} from '@cziu/shared';
import {InventoryController} from './InventoryController';
import {InventoryGrid,InventoryGestureGroup} from './InventoryGrid';
import {farmInventoryImage,farmInventoryName} from './FarmInventory';
import {btn,h} from './Sheet';
import {note} from './Card';

type Chest=Extract<InventoryContainer,{kind:'chest'}>;
interface Hooks {inventory:InventoryController;self():SelfState|null;personal():FarmPersonal;facility():FarmFacility|undefined;nearby():FarmFacility[];allowed():boolean;context():string;close():void;pending():boolean;send(m:FarmMsg):void}
const COLORS:Record<ChestColor,string>={natural:'原木',terracotta:'赤陶',orange:'橘',wheat:'麦黄',leaf:'叶绿',teal:'青',blue:'蓝',violet:'紫',rose:'玫红',silver:'浅灰',charcoal:'深灰'};
/** Two authoritative grids share the same gesture; nothing leaves a slot before server acceptance. */
export function inventoryChestPanel(container:Chest,hooks:Hooks){
 const root=h('div.farm-card-body.inventory-chest'),top=h('div.inventory-chest-section'),lower=h('div.inventory-chest-section'),detail=h('div.inventory-chest-detail',{'aria-live':'polite'},'选择物品查看详情。'),status=h('p.farm-caption',{'aria-live':'polite'}),name=h('strong'),count=h('span'),lowerTitle=h('select',{'aria-label':'下方储物容器'});
 let second:InventoryContainer={kind:'bag'},lowerGrid:InventoryGrid|null=null,choiceKey='',requestKey='',requestedAt=0,selected:InventoryStack|null=null,destroyed=false,frame=0,opened=false;
 const inventory=hooks.inventory,context=hooks.context(),canAct=()=>hooks.allowed()&&context===hooks.context()&&!hooks.pending()&&!inventory.busy;
 const group=new InventoryGestureGroup({allowed:canAct,context:hooks.context,submit:(source,target,quantity)=>{
  if(source.container.kind!==target.container.kind&&(isInventoryTool(source.stack?.item??'')||isInventoryTool(target.stack?.item??''))){note('农具留在背包中使用');return;}
  inventory.request(quantity===null?{t:'inventory',op:'swap',source,target}:{t:'inventory',op:'transfer',source,target,quantity});
 }});
 const show=(stack:InventoryStack|null)=>{selected=stack;detail.replaceChildren(...(stack?[farmInventoryImage(stack.item,32,hooks.personal()),h('span',null,`${farmInventoryName(stack.item,hooks.personal())} × ${stack.count}`)]:[h('span',null,'选择物品查看详情。')]));};
 const grid=(c:InventoryContainer,label:string)=>new InventoryGrid({container:c,label,state:()=>inventory.state(c),group,name:id=>farmInventoryName(id,hooks.personal()),image:(id,size)=>farmInventoryImage(id,size,hooks.personal()),onSelect:show});
 const sortMenu=(current:()=>InventoryContainer)=>{const menu=h('details.inventory-sort'),choices=h('div');menu.append(h('summary',null,'整理'),choices);for(const[mode,label]of [['category','按类别'],['quantity','按数量'],['merge','合并同类']] as [InventorySort,string][]){choices.append(btn(label,()=>{const c=current(),state=inventory.state(c);if(state&&canAct())inventory.request({t:'inventory',op:'sort',container:c,revision:state.revision,mode,protectHotbar:c.kind==='bag'});menu.open=false;}));}return menu;};
 const topGrid=grid(container,'箱内物品'),header=h('div.inventory-chest-heading',null,name,count,sortMenu(()=>container)),settings=h('details.inventory-chest-settings'),settingsBody=h('div.inventory-chest-settings-body'),nameInput=h('input',{type:'text',maxLength:24,placeholder:'箱子名称','aria-label':'箱子名称，最多12字'}),palette=h('div.inventory-chest-palette');
 const style=(color:ChestColor,value:string)=>{const state=inventory.snapshot(container);if(!state||!canAct())return;if([...value.trim()].length>12){note('箱名最多12个字');return;}inventory.request({t:'inventory',op:'chest-style',container,revision:state.revision,color,name:value.trim()});};
 settings.append(h('summary',{'aria-label':'箱子设置'},'⚙'),settingsBody);header.append(settings);
 for(const color of CHEST_COLORS){const chip=btn('',()=>style(color,inventory.snapshot(container)?.name??''),{title:COLORS[color]});chip.dataset.color=color;chip.style.setProperty('--chest-color',CHEST_COLOR_VALUES[color]);chip.setAttribute('aria-label',`${COLORS[color]}箱子`);palette.append(chip);}
 const save=btn('保存名称',()=>style(inventory.snapshot(container)?.color??'natural',nameInput.value)),upgrade=btn('用大箱扩容',()=>{if(canAct())hooks.send({t:'farm',op:'chest-upgrade',c:container.c,r:container.r,rid:crypto.randomUUID()});}),pick=btn('收回空箱',()=>{if(canAct())hooks.send({t:'farm',op:'facility-pick',c:container.c,r:container.r,rid:crypto.randomUUID()});});
 settingsBody.append(palette,h('div.inventory-chest-name',null,nameInput,save),h('div.inventory-chest-actions',null,upgrade,pick));
 top.append(header,topGrid.el);lower.append(h('div.inventory-chest-heading',null,lowerTitle,sortMenu(()=>second)));root.append(top,lower,detail,status);
 const mountSecond=()=>{group.cancel();lowerGrid?.destroy();lowerGrid?.el.remove();lowerGrid=grid(second,second.kind==='bag'?'背包物品':'附近箱内物品');lower.append(lowerGrid.el);requestKey='';};
 lowerTitle.addEventListener('change',()=>{const f=hooks.nearby().find(f=>f.id===lowerTitle.value);second=f?{kind:'chest',id:f.id,c:f.c,r:f.r,space:container.space}:{kind:'bag'};mountSecond();refresh();});
 mountSecond();
 const refresh=()=>{
  if(destroyed)return;const facility=hooks.facility();if(!facility||!hooks.allowed()||context!==hooks.context()){hooks.close();destroy();return;}
  const nearby=hooks.nearby().filter(f=>f.id!==container.id),key=JSON.stringify(nearby.map(f=>[f.id,f.name,f.kind,f.c,f.r]));
  if(second.kind==='chest'&&!nearby.some(f=>f.id===(second as Chest).id)){second={kind:'bag'};mountSecond();}
  if(choiceKey!==key){choiceKey=key;lowerTitle.replaceChildren(h('option',{value:'bag'},'背包'),...nearby.map(f=>h('option',{value:f.id},f.name||`${FARM_FACILITIES[f.kind].name} (${f.c+1},${f.r+1})`)));}lowerTitle.value=second.kind==='bag'?'bag':second.id;
  const addresses=[container,...(second.kind==='chest'?[second]:[])],live=[facility,...(second.kind==='chest'?[nearby.find(f=>f.id===(second as Chest).id)!]:[])],signature=addresses.map((c,i)=>`${inventoryContainerKey(c)}:${live[i]?.storageRevision??0}`).join('|');
  const stale=addresses.some((c,i)=>!inventory.state(c)||(inventory.state(c)?.revision??-1)<(live[i]?.storageRevision??0));
  if(stale&&!inventory.busy&&(signature!==requestKey||performance.now()-requestedAt>7000)){requestKey=signature;requestedAt=performance.now();inventory.request({t:'inventory',op:'state',containers:addresses});}
  const state=inventory.snapshot(container),busy=!canAct();name.textContent=state?.name||facility.name||FARM_FACILITIES[facility.kind].name;count.textContent=state?`${state.slots.filter(Boolean).length} / ${state.slots.length}`:'';
  topGrid.update();lowerGrid?.update();status.textContent=!state?'正在读取箱内物品…':second.kind==='chest'&&!inventory.state(second)?'另一只箱子暂不可操作，请走近并保持通路畅通。':inventory.busy?'正在整理物品…':'';status.hidden=!status.textContent;
  if(document.activeElement!==nameInput)nameInput.value=state?.name??'';nameInput.disabled=save.disabled=busy||!state;
  for(const chip of palette.children){const el=chip as HTMLButtonElement;el.disabled=busy||!state;el.setAttribute('aria-pressed',String(el.dataset.color===(state?.color??'natural')));}
  upgrade.hidden=facility.kind!=='chest';upgrade.disabled=busy||(hooks.self()?.bag.farm_big_chest??0)<1;pick.disabled=busy||!state||state.slots.some(Boolean);
  if(selected){const found=[...(inventory.state(container)?.slots??[]),...(inventory.state(second)?.slots??[])].find(s=>s?.stackId===selected!.stackId);if(!found||found.count!==selected.count)show(found??null);}
 };
 const destroy=()=>{if(destroyed)return;destroyed=true;cancelAnimationFrame(frame);window.removeEventListener('inventory-confirmed',refresh);topGrid.destroy();lowerGrid?.destroy();group.destroy();};
 const watch=()=>{if(destroyed)return;if(root.isConnected&&root.getClientRects().length){opened=true;if(!hooks.allowed()||context!==hooks.context()){hooks.close();destroy();return;}}else if(opened){destroy();return;}frame=requestAnimationFrame(watch);};
 window.addEventListener('inventory-confirmed',refresh);frame=requestAnimationFrame(watch);
 return{root,refresh,destroy};
}
