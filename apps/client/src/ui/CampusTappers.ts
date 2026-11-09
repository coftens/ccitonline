import {FARM_TAPPERS,FARM_WOODLAND_RULES,ITEM_BY_ID,type SelfState,type FarmTapperKind,type CampusTapperView,type ForestryTapperMsg,type ForestryTapperMessage,type ForestryTapperEffect} from '@cziu/shared';
import {itemImg} from '../art/items';
import {note} from './Card';
import {Sheet,btn,h} from './Sheet';
import {farmTapperManagement,farmTapperReady,farmTapperKey} from './FarmWoodTree';
import '../farming.css';

export interface CampusTappersHooks {
 self():SelfState|null;send(message:ForestryTapperMsg):void;online():boolean;available():boolean;closeBag():void;
 screen(treeId:string):{x:number;y:number}|null;machineShopNearby():boolean;onEffect?(effect:ForestryTapperEffect):void;
}
/** Own campus attachments only. World picking, pointer cancellation and animation stay in the Scene. */
export class CampusTappersUI {
 private account:number|null=null;private list:CampusTapperView[]=[];private sampledAt=0;private offset=0;private synced=false;
 private held:{acct:number;kind:FarmTapperKind;generation:number}|null=null;private generation=0;
 private pending:{rid:string;at:number;generation:number;recovering:boolean}|null=null;
 private readonly reads=new Map<string,{recoverFor:string|null;floor:number}>();private nextRead=0;private nextPaint=0;private destroyed=false;
 private popup:{tree:string;tapperId:string;root:HTMLElement;refresh:()=>void}|null=null;
 private readonly recovery:Sheet;private recoveryShape='';private readonly effects=new Set<string>();
 constructor(private readonly hooks:CampusTappersHooks){
  this.account=hooks.self()?.acct??null;this.recovery=new Sheet('campus-tappers','领回失效采集器',['待领回'],(_tab,body)=>this.renderRecovery(body));
  document.addEventListener('keydown',this.escape,true);document.addEventListener('pointerdown',this.outside,true);document.addEventListener('touchstart',this.outside,true);window.addEventListener('blur',this.blur);document.addEventListener('visibilitychange',this.hidden);
 }
 private readonly escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){this.close();this.cancelHeld();this.recovery.close();}};
 private readonly blur=()=>{this.close();this.cancelHeld();};
 private readonly hidden=()=>{if(document.hidden)this.blur();};
 private readonly outside=(event:Event)=>{if(this.popup&&event.target instanceof Node&&!this.popup.root.contains(event.target))this.close();};
 get heldKind():FarmTapperKind|null{return this.held?.kind??null;}
 get heldItem():string|null{return this.held?FARM_TAPPERS[this.held.kind].item:null;}
 get tappers():readonly CampusTapperView[]{return this.list;}
 get stateAt():number{return this.sampledAt;}
 get inspection():string|null{return this.popup?.tree??null;}
 private get now(){return Date.now()+this.offset;}
 private get busy(){return !!this.pending;}
 private current(tree:string){return this.list.find(t=>t.tree===tree&&t.status==='active');}
 /** Pure bag-detail extension; rendering or selecting an item never equips it. */
 itemActions(item:string):Node[]{
  const kind=(Object.keys(FARM_TAPPERS) as FarmTapperKind[]).find(k=>FARM_TAPPERS[k].item===item);if(!kind)return [];
  return [btn('拿起采集器',()=>{const self=this.hooks.self();if(!self||(self.bag[item]??0)<1)return;this.hooks.closeBag();if(!this.hooks.online()||!this.hooks.available()){note('回到校园室外后再拿起采集器');return;}this.close();this.held={acct:self.acct,kind,generation:++this.generation};this.requestState();note(`已拿起${FARM_TAPPERS[kind].name}`,'点附近树干安装；Esc取消。');})];
 }
 cancelHeld(){if(this.held){this.held=null;this.generation++;}}
 targetKey(tree:string):string|null{const current=this.current(tree);return current?`tap:${tree}:${farmTapperKey(current.tapper)}`:this.held?`hold:${tree}:${this.held.acct}:${this.held.kind}:${this.held.generation}`:null;}
 useTree(tree:string,expectedKey?:string):boolean{
  if(!this.held)return false;
  if(expectedKey!==undefined&&expectedKey!==this.targetKey(tree))return true;
  const self=this.hooks.self(),held=this.held;if(!self||self.acct!==held.acct||!this.hooks.available()||!this.hooks.online())return true;
  if((self.bag[FARM_TAPPERS[held.kind].item]??0)<1){this.cancelHeld();return true;}
  if(!this.synced){this.requestState();note('正在核对已安装的采集器，请稍候再点');return true;}
  if(this.current(tree)){this.open(tree);return true;}
  if(this.list.length>=FARM_WOODLAND_RULES.maxCampusTappers){note(`校园最多放${FARM_WOODLAND_RULES.maxCampusTappers}台采集器`,'先卸回设备；失效装置可到农机店领回。');return true;}
  this.write({t:'forestry-tappers',op:'attach',tree,kind:held.kind,rid:crypto.randomUUID()});return true;
 }
 useTapper(tree:string,expectedKey?:string):boolean{
  const current=this.current(tree);if(!current)return false;
  if(expectedKey!==undefined&&expectedKey!==this.targetKey(tree))return true;
  if(!this.hooks.available()||!this.hooks.online())return true;
  const t=current.tapper;if(farmTapperReady(t,this.now)){this.close();this.write({t:'forestry-tappers',op:'collect',tree,tapperId:t.id,expectedJobId:t.jobId,rid:crypto.randomUUID()});}
  else this.open(tree);return true;
 }
 open(tree:string):boolean{
  const initial=this.current(tree);if(!initial||!this.hooks.available())return false;this.close();
  const current=()=>{const item=this.current(tree);return item?.tapper.id===initial.tapper.id?item.tapper:null;};
  const panel=farmTapperManagement({tapper:current,now:()=>this.now,locked:()=>this.busy||!this.hooks.available()||!current(),detach:(t,mode)=>this.write({t:'forestry-tappers',op:'detach',tree,tapperId:t.id,expectedJobId:t.jobId,mode,rid:crypto.randomUUID()})});
  const root=h('section.farm-device-popup.farm-planter-popup.campus-tapper-popup',{'aria-label':'校园采集器'},h('div.farm-device-heading',null,itemImg(FARM_TAPPERS[initial.tapper.kind].item,true,2),h('b',null,'校园采集器')),h('p.farm-planter-copy',null,'园艺树液 · 设备与本批仅自己管理'),panel.root);
  for(const event of ['pointerdown','pointerup','click','dblclick'])root.addEventListener(event,e=>e.stopPropagation());
  root.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation();});
  this.popup={tree,tapperId:initial.tapper.id,root,refresh:panel.refresh};document.body.append(root);this.position();return true;
 }
 close(){this.popup?.root.remove();this.popup=null;}
 openRecovery():boolean{
  if(!this.hooks.self()||!this.hooks.online()||!this.hooks.machineShopNearby()){note('到农机灌溉店领回失效采集器');return false;}
  this.close();this.cancelHeld();this.recoveryShape='';this.recovery.open();this.requestState();return true;
 }
 private renderRecovery(body:HTMLElement){
  const list=this.list.filter(t=>t.status==='orphaned'),copy=h('p.farm-copy',null,this.synced?list.length?'原树木位置已更新，可在这里取回自己的装置。':'没有待领回的失效采集器。':'正在核对本人采集器…');
  const rows=h('div.farm-tapper-recovery-list');
  for(const entry of list){const t=entry.tapper,key=farmTapperKey(t),details=entry.recoverableProduct?`${ITEM_BY_ID[t.output]?.name??t.output} × ${t.count} 与装置一并取回`:'本批尚未完成，返还装置；不发未完成产物';
   const action=btn('领回采集器',()=>{const current=this.list.find(x=>x.status==='orphaned'&&farmTapperKey(x.tapper)===key);if(current&&this.hooks.machineShopNearby())this.write({t:'forestry-tappers',op:'recover',tapperId:t.id,rid:crypto.randomUUID()});});action.disabled=this.busy||!this.hooks.machineShopNearby()||!this.hooks.online();
   rows.append(h('div.farm-tapper-recovery-row',null,itemImg(FARM_TAPPERS[t.kind].item,true,2),h('div',null,h('b',null,FARM_TAPPERS[t.kind].name),h('p.farm-caption',null,details)),action));
  }
  body.replaceChildren(copy,rows);this.recovery.setTag(`${this.list.length} / ${FARM_WOODLAND_RULES.maxCampusTappers} 台校园装置`);
 }
 requestState(){
  if(this.destroyed||!this.hooks.self()||!this.hooks.online()||performance.now()<this.nextRead)return;
  const rid=crypto.randomUUID();this.reads.set(rid,{recoverFor:this.pending?.recovering?this.pending.rid:null,floor:this.sampledAt});if(this.reads.size>8)this.reads.delete(this.reads.keys().next().value!);this.nextRead=performance.now()+2000;this.hooks.send({t:'forestry-tappers',op:'state',rid});
 }
 receive(message:ForestryTapperMessage){
  const acct=this.hooks.self()?.acct??null;if(this.destroyed||acct===null||message.acct!==acct)return;
  if(this.account!==acct){this.reset();this.account=acct;}
  if(!Number.isFinite(message.at)||message.at<this.sampledAt)return;
  const read=this.reads.get(message.rid),pending=this.pending?.rid===message.rid?this.pending:null,push=message.rid===''&&message.accepted&&!message.effect;
  if(!read&&!pending&&!push)return;
  if(read&&this.pending&&(!this.pending.recovering||read.recoverFor!==this.pending.rid))return;
  if(read&&message.at<read.floor)return;
  if(message.accepted){this.list=message.tappers;this.sampledAt=message.at;this.offset=message.at-Date.now();if(push)this.synced=true;}
  if(read){this.reads.delete(message.rid);if(message.accepted){this.synced=true;if(this.pending?.recovering&&read.recoverFor===this.pending.rid){this.pending=null;this.cancelHeld();}}else this.nextRead=performance.now()+Math.max(500,message.retryAfterMs??2000);}
  if(pending){this.pending=null;this.reads.clear();if(message.accepted){this.synced=true;if(message.effect?.kind==='attach'&&this.held?.generation===pending.generation)this.cancelHeld();}else this.synced=false;if(message.reason)note(message.reason);}
  if(pending&&message.accepted&&message.effect&&!this.effects.has(message.effect.id)){this.effects.add(message.effect.id);if(this.effects.size>64)this.effects.delete(this.effects.values().next().value!);this.hooks.onEffect?.(message.effect);}
  this.popup?.refresh();this.position();if(this.recovery.isOpen)void this.recovery.refresh();
 }
 private write(message:Exclude<ForestryTapperMsg,{op:'state'}>){
  if(this.destroyed||this.busy||!this.hooks.online()||this.hooks.self()?.acct!==this.account)return;
  if(message.op==='recover'?!this.hooks.machineShopNearby():!this.hooks.available())return;
  this.pending={rid:message.rid,at:performance.now(),generation:this.held?.generation??-1,recovering:false};this.hooks.send(message);this.popup?.refresh();if(this.recovery.isOpen)void this.recovery.refresh();
 }
 update(now=performance.now()){
  if(this.destroyed)return;const acct=this.hooks.self()?.acct??null;
  if(acct!==this.account){this.reset();this.account=acct;}
  if(!this.hooks.online()){this.reset();return;}
  if(this.held&&(!this.hooks.available()||this.held.acct!==acct||(this.hooks.self()?.bag[this.heldItem!]??0)<1))this.cancelHeld();
  if(this.popup&&!this.hooks.available())this.close();
  if(this.recovery.isOpen&&!this.hooks.machineShopNearby())this.recovery.close();
  if(this.pending&&now-this.pending.at>=5000){this.pending.recovering=true;this.synced=false;this.requestState();}
  if(!this.synced&&acct!==null||this.recovery.isOpen&&this.reads.size)this.requestState();
  if(now>=this.nextPaint){this.nextPaint=now+200;this.popup?.refresh();this.position();if(this.recovery.isOpen){const shape=JSON.stringify([this.list,this.busy,this.synced]);if(shape!==this.recoveryShape){this.recoveryShape=shape;void this.recovery.refresh();}}}
 }
 private position(){const p=this.popup;if(!p)return;const current=this.current(p.tree),at=this.hooks.screen(p.tree);if(!current||current.tapper.id!==p.tapperId||!at||!Number.isFinite(at.x)||!Number.isFinite(at.y)){this.close();return;}
  p.root.style.maxHeight=`${Math.max(100,innerHeight-32)}px`;const w=p.root.offsetWidth,height=p.root.offsetHeight;p.root.style.left=`${Math.round(Math.min(Math.max(8,at.x-w/2),Math.max(8,innerWidth-w-8)))}px`;p.root.style.top=`${Math.round(Math.min(Math.max(8,at.y-height-20),Math.max(8,innerHeight-height-8)))}px`;
 }
 reset(){this.close();this.cancelHeld();this.recovery.close();this.list=[];this.pending=null;this.reads.clear();this.effects.clear();this.sampledAt=0;this.offset=0;this.synced=false;this.nextRead=0;this.recoveryShape='';}
 destroy(){if(this.destroyed)return;this.reset();this.destroyed=true;this.recovery.el.remove();document.removeEventListener('keydown',this.escape,true);document.removeEventListener('pointerdown',this.outside,true);document.removeEventListener('touchstart',this.outside,true);window.removeEventListener('blur',this.blur);document.removeEventListener('visibilitychange',this.hidden);}
}
