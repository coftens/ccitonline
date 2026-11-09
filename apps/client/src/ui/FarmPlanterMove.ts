import {farmPlanterMovePlacementProblem,type FarmPlanterMoveIntent,type FarmView,type FarmMsg} from '@cziu/shared';
import {note} from './Card';

interface Hooks {view():FarmView|null;account():number|null;now():number;intent():FarmPlanterMoveIntent|null;mounted():boolean;blocked():boolean;online():boolean;selected():string|null;send(message:FarmMsg):void;name(text:string|null):void}
type Hold={c:number;r:number;owner:number;acct:number;space:string;id:string;sourceId:string;revision:number;plantId:string|null;cycle:string|null;teaId:string|null;teaRevision:number|null};
/** A preview carries a server intent, never an inventory copy of a living plant. */
export class FarmPlanterMoveController {
 private accepted:FarmPlanterMoveIntent|null=null;
 private acceptedOwner:number|null=null;
 private readonly dismissed=new Map<string,number>();
 private hold:Hold|null=null;
 constructor(private readonly hooks:Hooks){}
 private sourceMatches(intent:FarmPlanterMoveIntent,view:FarmView){
  const space=view.space??'field';
  if(space==='greenhouse'&&!view.tools.greenhouseOwned)return false;
  // Only this owner's other private space may rely on the server-issued live-entity snapshot.
  if(space!==intent.fromSpace)return true;
  if(intent.kind==='pot'){
   const pot=view.pots?.find(p=>p.id===intent.sourceId);
   return !!pot&&pot.c===intent.fromC&&pot.r===intent.fromR&&pot.revision===intent.revision&&pot.plantId===intent.plantId&&(pot.crop?.cycle??null)===intent.cycle&&(pot.tea?.id??null)===intent.teaId&&(pot.tea?.revision??null)===intent.teaRevision;
  }
  const tea=view.tea?.find(t=>t.id===intent.sourceId);
  return !!tea&&!tea.potId&&tea.c===intent.fromC&&tea.r===intent.fromR&&tea.revision===intent.revision&&tea.id===intent.teaId&&tea.revision===intent.teaRevision;
 }
 get preview(){const intent=this.accepted,view=this.hooks.view();return intent&&this.hooks.intent()?.id===intent.id&&view?.mine&&this.acceptedOwner===view.owner&&this.hooks.account()===view.owner&&this.hooks.now()<intent.expiresAt&&this.hooks.online()&&!this.hooks.mounted()&&!this.hooks.selected()&&this.sourceMatches(intent,view)?intent:null;}
 get target(){return this.hold?{c:this.hold.c,r:this.hold.r,dir:0}:null;}
 get charging(){return !!this.hold;}
 refresh(){
  const incoming=this.hooks.intent(),view=this.hooks.view(),now=this.hooks.now();
  for(const[id,expires]of this.dismissed)if(expires<=now&&id!==incoming?.id)this.dismissed.delete(id);
  if(!incoming||this.dismissed.has(incoming.id)){if(this.accepted)this.hooks.name(null);this.accepted=null;this.acceptedOwner=null;this.hold=null;return;}
  if(!view?.mine||this.hooks.account()!==view.owner||this.acceptedOwner!==null&&this.acceptedOwner!==view.owner||now>=incoming.expiresAt||!this.hooks.online()||this.hooks.mounted()||this.hooks.selected()||!this.sourceMatches(incoming,view)){this.cancel();return;}
  if(this.accepted?.id!==incoming.id){this.accepted=incoming;this.acceptedOwner=view.owner;this.hold=null;this.hooks.name(`点空地放下${incoming.kind==='pot'?'整盆植株':'茶丛'} · 点工具或Esc取消`);}else this.accepted=incoming;
 }
 begin(c:number,r:number){
  const intent=this.preview,view=this.hooks.view(),acct=this.hooks.account();if(!intent||!view||acct===null||this.hold||this.hooks.blocked())return false;
  if(intent.fromC===c&&intent.fromR===r&&(view.space??'field')===intent.fromSpace){this.hooks.name('点另一处空地放下');return false;}
  const error=farmPlanterMovePlacementProblem(view,intent,c,r);if(error){note(error);return false;}
  this.hold={c,r,owner:view.owner,acct,space:view.space??'field',id:intent.id,sourceId:intent.sourceId,revision:intent.revision,plantId:intent.plantId,cycle:intent.cycle,teaId:intent.teaId,teaRevision:intent.teaRevision};return true;
 }
 release(){
  const held=this.hold;this.hold=null;if(!held)return false;const intent=this.preview,view=this.hooks.view();
  if(!intent||!view||this.hooks.blocked()||held.acct!==this.hooks.account()||held.owner!==view.owner||held.space!==(view.space??'field')||held.id!==intent.id||held.sourceId!==intent.sourceId||held.revision!==intent.revision||held.plantId!==intent.plantId||held.cycle!==intent.cycle||held.teaId!==intent.teaId||held.teaRevision!==intent.teaRevision)return false;
  const error=farmPlanterMovePlacementProblem(view,intent,held.c,held.r);if(error){note(error);return false;}
  this.hooks.send({t:'farm',op:'planter-move-commit',intentId:held.id,c:held.c,r:held.r,rid:crypto.randomUUID()});return true;
 }
 cancelHold(){this.hold=null;}
 cancel(){
  const intent=this.accepted??this.hooks.intent(),view=this.hooks.view(),owner=this.acceptedOwner,account=this.hooks.account();this.hold=null;this.accepted=null;this.acceptedOwner=null;
  if(intent&&!this.dismissed.has(intent.id)){
   this.dismissed.set(intent.id,intent.expiresAt);
   if(this.hooks.online()&&((owner!==null&&owner===account)||(owner===null&&view?.mine&&view.owner===account)))this.hooks.send({t:'farm',op:'planter-move-cancel',intentId:intent.id,rid:crypto.randomUUID()});
  }
  this.hooks.name(null);
 }
 reset(){this.hold=null;this.accepted=null;this.acceptedOwner=null;this.dismissed.clear();}
}
