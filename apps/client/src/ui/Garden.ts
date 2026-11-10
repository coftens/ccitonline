import {FARM_AREA,FARM_PRIVATE_LINE,FARM_PLANT_BY_ID,FARM_FERTILIZERS,farmCropForSeedItem,farmSeedGroupForItem,farmStage,farmSoilWet,farmCellCenter,gardenLocationEqual,floorRoute,type GardenState,type GardenMessage,type GardenMsg,type GardenPotLocation,type FarmFertilizerKind,type GardenPotContents,type DormGardenAnchor,type DormGardenPotView,type FarmView,type FarmPotView,type SelfState,type Interiors,type GardenEffect} from '@cziu/shared';
import {h,btn} from './Sheet';
import {note} from './Card';
import {itemImg} from '../art/items';
import {farmPopupPlacement,type FarmPopupAnchor} from './FarmPopupPlacement';
import {farmActionSnapshot} from './FarmMaterialTrade';
type Room={b:string;f:number;room:number};
type Target={kind:'dorm';anchor:DormGardenAnchor}|{kind:'farm';c:number;r:number};
interface Hooks{self():SelfState|null;online():boolean;blocked():boolean;mounted():boolean;room():Room|null;level():{b:string;f:number}|null;line():number;position():{x:number;y:number};interiors():Interiors|null;view():FarmView|null;screen(anchor:DormGardenAnchor):FarmPopupAnchor|null;send(message:GardenMsg):void;effect(effect:GardenEffect):void;prepareMove():void}
const roomKey=(r:Room|null)=>r?`${r.b}:${r.f}:${r.room}`:'';
const contentsKey=(p:DormGardenPotView)=>JSON.stringify([p.id,p.revision,p.location,p.contents.plantId,p.contents.crop?.cycle,p.contents.tea?.id,p.contents.tea?.revision]);
export function gardenPlantStatus(c:GardenPotContents,now:number){const crop=c.crop?.crop?FARM_PLANT_BY_ID[c.crop.crop]:null;return c.tea?c.tea.leafCount?`嫩叶 ${c.tea.leafCount} · 点击采叶`:c.tea.stage<4?'茶苗生长中 · 不用浇水':'茶丛休养中 · 季末产叶':c.crop?.witheredAt?'枯株 · 长按整理':c.crop&&farmStage(c.crop,now)===4?'成熟 · 点击采收':!crop?'空盆 · 从背包选种子':crop.waterRequirement==='none'?'生长中 · 不用浇水':farmSoilWet(c,now)?'盆土湿润 · 生长中':'盆土干燥 · 点击浇水';}
export function gardenPlantName(c:GardenPotContents){return c.tea?'盆栽茶丛':c.crop?.crop?`${FARM_PLANT_BY_ID[c.crop.crop]?.name??'植物'}盆栽`:'种植花盆';}
export class GardenUI{
 state:GardenState|null=null;
 selected:string|null=null;
 private offset=0;
 private context='';
 private owner:number|null=null;
 private line:number|null=null;
 private nextPoll=0;
 private generation=0;
 private readonly requests=new Map<string,{owner:number;generation:number;mutation:boolean;op:GardenMsg['op'];line:number;context:string}>();
 private readonly cancelledStarts=new Set<string>();
 private readonly dismissed=new Set<string>();
 private pending:string|null=null;
 private pendingAt=0;
 private hold:{pointer:number;x:number;y:number;at:number;context:string;generation:number;target:Target;key:string;item:string|null}|null=null;
 private popup:{root:HTMLElement;anchor:DormGardenAnchor;refresh():void;position:{x:number;y:number}}|null=null;
 private readonly escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){this.cancelHold();this.selected=null;this.close();this.cancelMove();}};
 private readonly outside=(e:Event)=>{if(this.popup&&!this.popup.root.contains(e.target as Node))this.close();};
 constructor(private readonly hooks:Hooks){document.addEventListener('keydown',this.escape,true);document.addEventListener('pointerdown',this.outside,true);}
 get now(){return Date.now()+this.offset;}
 get intent(){const i=this.state?.intent;return i&&!this.dismissed.has(i.id)&&this.now<i.expiresAt&&this.state?.owner===this.hooks.self()?.acct&&this.hooks.online()?i:null;}
 get isPending(){return !!this.pending&&performance.now()-this.pendingAt<4500;}
 private send(message:GardenMsg){const owner=this.hooks.self()?.acct;if(owner===undefined||!this.hooks.online())return;const rid=message.rid??crypto.randomUUID();this.requests.set(rid,{owner,generation:this.generation,mutation:message.op!=='state',op:message.op,line:this.hooks.line(),context:this.context});if(this.requests.size>64)this.requests.delete(this.requests.keys().next().value!);if(message.op!=='state'){this.pending=rid;this.pendingAt=performance.now();}this.hooks.send({...message,rid});}
 receive(message:GardenMessage){const request=message.rid?this.requests.get(message.rid):null;if(!request||request.owner!==this.hooks.self()?.acct||request.generation!==this.generation||request.line!==this.hooks.line())return;this.requests.delete(message.rid!);if(this.pending===message.rid)this.pending=null;if(message.state&&message.state.owner!==request.owner)return;if(message.state&&this.state&&message.state.at<this.state.at)return;this.state=message.state;this.offset=message.state?message.state.at-Date.now():0;
  if(this.cancelledStarts.delete(message.rid!)){const intent=this.state?.intent;if(intent){this.dismissed.add(intent.id);this.send({t:'garden',op:'move-cancel',intentId:intent.id,rid:crypto.randomUUID()});this.state!.intent=null;}return;}
  if(message.toast&&request.mutation)note(message.toast);if(message.ok&&message.effect&&request.context===this.context)this.hooks.effect(message.effect);if(!this.intent&&this.state?.intent)this.state.intent=null;this.refreshPopup();
 }
 update(){const owner=this.hooks.self()?.acct??null,line=this.hooks.line(),level=this.hooks.level(),view=this.hooks.view(),context=`${owner}:${line}:${level?.b??''}:${level?.f??''}:${roomKey(this.hooks.room())}:${view?.owner??''}:${view?.space??''}`;
  // Entering/leaving one's own farm changes its transport line, while preserving a server-approved living-pot move.
  const farmTransit=owner!==null&&owner===this.owner&&(line===FARM_PRIVATE_LINE+owner&&view?.mine||this.line===FARM_PRIVATE_LINE+owner&&!view&&line<FARM_PRIVATE_LINE);
  if(owner!==this.owner||line!==this.line&&!farmTransit||!this.hooks.online()){if(this.state||this.owner!==owner||this.line!==line){this.generation++;this.state=null;this.selected=null;this.pending=null;this.hold=null;this.requests.clear();this.cancelledStarts.clear();this.dismissed.clear();this.close();}}
  this.owner=owner;this.line=line;
  if(context!==this.context){this.context=context;this.cancelHold();this.selected=null;this.close();this.nextPoll=0;}
  if(this.hooks.mounted()||view&&!view.mine){this.selected=null;this.cancelMove();}
  if(this.selected&&(this.hooks.self()?.bag[this.selected]??0)<1)this.selected=null;
  if(this.hold&&(this.hooks.blocked()||!this.reachable(this.hold.target)||this.key(this.hold.target)!==this.hold.key||this.hold.item!==this.selected))this.cancelHold();
  if(owner!==null&&this.hooks.online()&&(this.hooks.room()||this.intent||view?.mine||this.state===null)&&performance.now()>=this.nextPoll){this.nextPoll=performance.now()+3000;this.send({t:'garden',op:'state'});}
  if(this.pending&&!this.isPending)this.pending=null;this.refreshPopup();
 }
 anchors(){const room=this.hooks.room(),state=this.state;if(!room||!state||state.owner!==this.hooks.self()?.acct)return [];return (roomKey(state.binding)===roomKey(room)?state.anchors:roomKey(state.candidate)===roomKey(room)?state.candidate!.anchors:[]);}
 pot(anchor:DormGardenAnchor){return this.state?.pots.find(p=>gardenLocationEqual(p.location,{kind:'dorm',...anchor.ref}));}
 selectItem(id:string|null){if(!this.hooks.room()||!this.hooks.online())return;this.cancelHold();this.cancelMove();this.selected=id&&(farmCropForSeedItem(id)||farmSeedGroupForItem(id)||id==='farm_tea_sapling'||Object.values(FARM_FERTILIZERS).some(f=>f.item===id))&&(this.hooks.self()?.bag[id]??0)>0?id:null;}
 itemHint(id:string){return this.hooks.room()&&(farmCropForSeedItem(id)||farmSeedGroupForItem(id)||id==='farm_tea_sapling'||Object.values(FARM_FERTILIZERS).some(f=>f.item===id))?[h('p.dim',null,'选中后关闭背包，点击本人盆栽使用；Esc取消。')]:[];}
 private reachable(target:Target){if(this.hooks.mounted()||!this.hooks.online()||this.isPending)return false;const pos=this.hooks.position();if(target.kind==='farm'){const view=this.hooks.view(),p=farmCellCenter(target.c,target.r);return !!view?.mine&&Math.hypot(pos.x-p.x,pos.y-p.y)<=5;}const room=this.hooks.room(),interiors=this.hooks.interiors();if(!room||!interiors||roomKey(room)!==roomKey(target.anchor.ref))return false;const floor=interiors.floor(room.b,room.f),use=target.anchor.interactionPoint;if(!floor||floor.circleBlocked(pos.x,pos.y,.3)||Math.hypot(pos.x-use.x,pos.y-use.y)>3)return false;const route=floorRoute(floor,pos,[use],.4),end=route?.at(-1);return !!end&&Math.hypot(end[0]-use.x,end[1]-use.y)<=.4;}
 private key(target:Target){if(this.intent)return JSON.stringify([this.intent.id,this.intent.potId,this.intent.revision,this.intent.plantId,target.kind==='farm'?target:target.anchor.ref]);if(target.kind==='farm')return '';const p=this.pot(target.anchor);return p?contentsKey(p):JSON.stringify([target.anchor.ref,this.state?.binding?.revision??0]);}
 begin(target:Target,pointer:number,x:number,y:number){if(this.hold||this.hooks.blocked()||!this.reachable(target))return false;const key=this.key(target);if(!key)return false;this.close();this.hold={pointer,x,y,at:performance.now(),context:this.context,generation:this.generation,target,key,item:this.selected};return true;}
 release(pointer:number,x:number,y:number,cancelled=false){const held=this.hold;if(!held||held.pointer!==pointer)return false;this.hold=null;if(cancelled||Math.hypot(x-held.x,y-held.y)>12||held.context!==this.context||held.generation!==this.generation||this.hooks.blocked()||!this.reachable(held.target)||held.key!==this.key(held.target)||held.item!==this.selected)return true;
  const target=held.target,intent=this.intent;if(target.kind==='dorm'&&roomKey(this.state?.binding??null)!==roomKey(target.anchor.ref)){this.open(target.anchor);return true;}if(intent){const location:GardenPotLocation=target.kind==='farm'?{kind:'farm',space:this.hooks.view()?.space??'field',c:target.c,r:target.r}:{kind:'dorm',...target.anchor.ref};this.send({t:'garden',op:'move-commit',intentId:intent.id,target:location,rid:crypto.randomUUID()});return true;}if(target.kind==='dorm'){const pot=this.pot(target.anchor);if(!pot||performance.now()-held.at>=450)this.open(target.anchor);else this.use(pot,target.anchor);}return true;
 }
 cancelHold(){this.hold=null;}
 pointerMove(pointer:number,x:number,y:number){if(this.hold?.pointer===pointer&&Math.hypot(x-this.hold.x,y-this.hold.y)>12)this.cancelHold();}
 get heldPointer(){return this.hold?.pointer??null;}
 cancelMove(){const intent=this.intent;this.cancelHold();for(const[rid,request]of this.requests)if(request.op==='move-begin'||request.op==='recovery-begin')this.cancelledStarts.add(rid);if(intent){this.dismissed.add(intent.id);this.send({t:'garden',op:'move-cancel',intentId:intent.id,rid:crypto.randomUUID()});}}
 recoveryActions(){const pos=this.hooks.position();if(this.hooks.level()||Math.hypot(pos.x-FARM_AREA.gate.x,pos.y-FARM_AREA.gate.y)>9||this.state?.owner!==this.hooks.self()?.acct)return [];return (this.state?.pots??[]).filter(p=>p.access==='anchor-unavailable').map(p=>{const button=btn(`搬回${gardenPlantName(p.contents)}`,()=>{const key=take(),current=this.state?.pots.find(x=>x.id===p.id);if(!current||key!==contentsKey(current)||current.access!=='anchor-unavailable'||this.isPending)return;this.hooks.prepareMove();this.send({t:'garden',op:'recovery-begin',id:current.id,location:current.location,expectedRevision:current.revision,rid:crypto.randomUUID()});}),take=farmActionSnapshot(button,()=>contentsKey(p));return h('div',null,h('p.farm-caption',null,'宿舍盆位暂时不可用，整株仍然保留。'),button);});}
 beginFarmPot(pot:FarmPotView){const view=this.hooks.view();if(!view?.mine||view.owner!==this.hooks.self()?.acct||this.isPending||this.hooks.mounted())return false;this.hooks.prepareMove();this.selected=null;this.close();this.send({t:'garden',op:'move-begin',id:pot.id,location:{kind:'farm',space:view.space??'field',c:pot.c,r:pot.r},expectedRevision:pot.revision,rid:crypto.randomUUID()});return true;}
 private base(p:DormGardenPotView){return {t:'garden' as const,id:p.id,location:p.location,expectedRevision:p.revision,plantId:p.contents.plantId,rid:crypto.randomUUID()};}
 private use(p:DormGardenPotView,anchor:DormGardenAnchor){if(p.access!=='ready'){note('这个盆位暂时不可用，可到实践园入口恢复');return;}const c=p.contents,item=this.selected;if(item){const crop=farmCropForSeedItem(item),group=farmSeedGroupForItem(item),fertilizer=(Object.keys(FARM_FERTILIZERS) as FarmFertilizerKind[]).find(k=>FARM_FERTILIZERS[k].item===item);if(item==='farm_tea_sapling')this.send({...this.base(p),op:'tea-plant',item});else if(fertilizer)this.send({...this.base(p),op:'pot-fertilize',item,kind:fertilizer});else if(crop||group)this.send({...this.base(p),op:'pot-seed',item,...(crop?{crop:crop.id}:{}),...(group?{seedSource:group.id}:{})});return;}
  if(c.tea?.leafCount){this.send({...this.base(p),op:'tea-harvest',teaId:c.tea.id,expectedTeaRevision:c.tea.revision});return;}
  if(c.crop&&farmStage(c.crop,this.now)===4){const tool=FARM_PLANT_BY_ID[c.crop.crop??'']?.harvestMethod==='scythe'?'scythe':'hand';this.send({...this.base(p),op:'pot-harvest',tool});return;}
  const crop=c.crop?.crop?FARM_PLANT_BY_ID[c.crop.crop]:null;if(crop&&!c.crop?.witheredAt&&crop.waterRequirement!=='none'&&!farmSoilWet(c,this.now)){this.send({...this.base(p),op:'pot-water',toolRevision:this.state?.tools.enchantments?.water.revision??0});return;}this.open(anchor);
 }
 close(){this.popup?.root.remove();this.popup=null;}
 private open(anchor:DormGardenAnchor){this.close();const root=h('section.farm-device-popup.farm-planter-popup.garden-popup',{'aria-label':'私人盆栽'}),title=h('b'),status=h('p.farm-planter-status'),copy=h('p.farm-planter-copy'),warning=h('p.farm-planter-warning'),actions=h('div.farm-planter-actions');root.append(h('div.farm-device-heading',null,itemImg('farm_garden_pot',true,2),title),status,copy,warning,actions);let confirmation:string|null=null;
  const current=()=>this.pot(anchor),snap=()=>{const p=current();return this.reachable({kind:'dorm',anchor})&&!this.hooks.blocked()?(p?contentsKey(p):JSON.stringify([anchor.ref,this.state?.binding?.revision??0])):null;};
  const guarded=(label:string,run:()=>void)=>{const button=btn(label,()=>{const key=take();if(key&&key===snap())run();}),take=farmActionSnapshot(button,snap);return button;};
  const bind=guarded('设为我的盆栽角',()=>this.send({t:'garden',op:'bind',...anchor.ref,expectedRevision:this.state?.binding?.revision??0,rid:crypto.randomUUID()}));
  const move=guarded('移动花盆',()=>{const p=current();if(p){this.selected=null;this.send({t:'garden',op:'move-begin',id:p.id,location:p.location,expectedRevision:p.revision,rid:crypto.randomUUID()});this.close();}});
  const remove=guarded('整理盆栽',()=>{const p=current();if(!p)return;if(!p.contents.crop&&!p.contents.tea&&!p.contents.fertilizer){this.send({...this.base(p),op:'pot-pick'});return;}confirmation=contentsKey(p);refresh();});
  const confirm=guarded('确认移除',()=>{const p=current();if(!p||confirmation!==contentsKey(p))return;confirmation=null;if(p.contents.tea)this.send({...this.base(p),op:'tea-remove',teaId:p.contents.tea.id,expectedTeaRevision:p.contents.tea.revision,confirm:true});else if(p.contents.crop)this.send({...this.base(p),op:'pot-clear',confirm:true});else this.send({...this.base(p),op:'pot-pick',discardFertilizer:true});});
  const cancel=btn('取消',()=>{confirmation=null;refresh();});actions.append(bind,move,remove,confirm,cancel);
  const refresh=()=>{const p=current(),bound=roomKey(this.state?.binding??null)===roomKey(anchor.ref),c=p?.contents,ripe=!!c?.tea?.leafCount||!!c?.crop&&farmStage(c.crop,this.now)===4;title.textContent=c?gardenPlantName(c):bound?'桌沿盆位':'私人盆栽角';status.textContent=c?gardenPlantStatus(c,this.now):bound?'这里可以放一盆':'这两个桌沿可作为你的盆栽角';copy.textContent=c?'点击干盆自动用水壶，成熟后点击采收。种子、肥料和茶苗从背包选择。':bound?'在自己的农田长按花盆，选择移动；带到这里点桌沿放下。':'仅自己看见和照料，不改变房号或公共家具。';if(p&&confirmation!==contentsKey(p))confirmation=null;warning.textContent=confirmation?c?.crop||c?.tea?'移除整株不返种子或茶苗，花盆与盆肥保留。':'收回空盆会失去盆肥。':ripe?'可以整盆搬走；先采收才能移除。':c?'室内全年适种，盆土不会被雨或喷灌浇湿。':'';bind.hidden=!!p||bound;move.hidden=remove.hidden=!p||!!confirmation;confirm.hidden=cancel.hidden=!confirmation;remove.textContent=c?.crop||c?.tea?'移除植株':'收回空盆';confirm.textContent=c?.crop||c?.tea?'确认移除整株':'确认收回空盆';remove.disabled=confirm.disabled=ripe||this.isPending;bind.disabled=move.disabled=this.isPending;};
  for(const event of ['pointerdown','pointerup','touchstart','touchend','wheel'])root.addEventListener(event,e=>e.stopPropagation());document.body.append(root);this.popup={root,anchor,refresh,position:{...this.hooks.position()}};this.refreshPopup();
 }
 private refreshPopup(){const p=this.popup;if(!p)return;const pos=this.hooks.position();if(!this.hooks.online()||roomKey(this.hooks.room())!==roomKey(p.anchor.ref)||Math.hypot(pos.x-p.position.x,pos.y-p.position.y)>.18){this.close();return;}p.refresh();const at=this.hooks.screen(p.anchor),stick=document.getElementById('stick'),controls=stick&&!stick.hidden?[stick.getBoundingClientRect()]:[],placement=at?farmPopupPlacement(at,p.root.offsetWidth,p.root.scrollHeight,{left:8,right:innerWidth-8,top:60,bottom:innerHeight-76},controls):null;if(!placement){this.close();return;}Object.assign(p.root.style,{left:placement.left+'px',top:placement.top+'px',maxHeight:placement.maxHeight+'px'});}
 inspect(){return {state:this.state,intent:this.intent,selected:this.selected,held:this.hold,pending:this.pending,popup:!!this.popup};}
 destroy(){this.cancelMove();this.close();document.removeEventListener('keydown',this.escape,true);document.removeEventListener('pointerdown',this.outside,true);}
}
