import {farmTreeMovePlacementProblem,FARM_WOOD_TREES,FARM_FRUIT_TREES,type FarmTreeMoveIntent,type FarmView,type FarmMsg} from '@cziu/shared';
import {note} from './Card';

interface Hooks {view():FarmView|null;account():number|null;now():number;intent():FarmTreeMoveIntent|null;mounted():boolean;blocked():boolean;selected():string|null;send(message:FarmMsg):void;name(text:string|null):void}
type Hold={c:number;r:number;owner:number;acct:number;space:string;id:string;sourceId:string;revision:number};
/** Only the server owns the moving tree. Canceling this controller never grants a sapling or deletes a tree. */
export class FarmTreeMoveController {
 private accepted:FarmTreeMoveIntent|null=null;
 private acceptedOwner:number|null=null;
 private readonly dismissed=new Map<string,number>();
 private hold:Hold|null=null;
 constructor(private readonly hooks:Hooks){}
 private sourceMatches(intent:FarmTreeMoveIntent,view:FarmView){
  const space=view.space??'field';if(intent.kind==='wood'&&space!=='field')return false;
  // The other private space does not carry this source tree. Its server-issued snapshot remains the preview.
  if(space!==intent.fromSpace)return intent.kind==='fruit';
  const tree=intent.kind==='wood'?view.woodTrees?.find(t=>t.id===intent.sourceId):view.trees?.find(t=>t.id===intent.sourceId);
  if(!tree||tree.c!==intent.fromC||tree.r!==intent.fromR||(tree.revision??0)!==intent.revision)return false;
  if(intent.kind==='wood'){
   const wood=view.woodTrees!.find(t=>t.id===intent.sourceId)!;
   return wood.kind===intent.wood.kind&&(wood.tapper?.id??null)===intent.tapperId&&(wood.tapper?.jobId??null)===intent.jobId;
  }
  return tree.kind===intent.fruit.kind;
 }
 get preview(){const intent=this.accepted,view=this.hooks.view();return intent&&this.hooks.intent()?.id===intent.id&&view?.mine&&this.acceptedOwner===view.owner&&this.hooks.account()===view.owner&&this.hooks.now()<intent.expiresAt&&!this.hooks.mounted()&&!this.hooks.selected()&&this.sourceMatches(intent,view)?intent:null;}
 get target(){return this.hold?{c:this.hold.c,r:this.hold.r,dir:0}:null;}
 get charging(){return !!this.hold;}
 refresh(){
  const incoming=this.hooks.intent(),view=this.hooks.view(),now=this.hooks.now();
  // Keep the current expired ID dismissed until its snapshot clears, avoiding repeat cancel messages.
  for(const[id,expires]of this.dismissed)if(expires<=now&&id!==incoming?.id)this.dismissed.delete(id);
  if(!incoming){if(this.accepted)this.hooks.name(null);this.accepted=null;this.acceptedOwner=null;this.hold=null;return;}
  if(this.dismissed.has(incoming.id)){if(this.accepted)this.hooks.name(null);this.accepted=null;this.acceptedOwner=null;this.hold=null;return;}
  if(!view?.mine||this.hooks.account()!==view.owner||this.acceptedOwner!==null&&this.acceptedOwner!==view.owner||now>=incoming.expiresAt||this.hooks.mounted()||this.hooks.selected()||!this.sourceMatches(incoming,view)){this.cancel();return;}
  if(this.accepted?.id!==incoming.id){this.accepted=incoming;this.acceptedOwner=view.owner;this.hold=null;const name=incoming.kind==='wood'?FARM_WOOD_TREES[incoming.wood.kind].name:FARM_FRUIT_TREES[incoming.fruit.kind].treeName;this.hooks.name(`点空地移植${name} · 点工具或Esc取消`);}else this.accepted=incoming;
 }
 begin(c:number,r:number){
  const intent=this.preview,view=this.hooks.view(),acct=this.hooks.account();if(!intent||!view||acct===null||this.hold||this.hooks.blocked()||this.hooks.selected())return false;
  if(intent.fromC===c&&intent.fromR===r&&(view.space??'field')===intent.fromSpace){this.hooks.name('点另一处空地移植');return false;}
  const error=farmTreeMovePlacementProblem(view,intent,c,r);if(error){note(error);return false;}
  this.hold={c,r,owner:view.owner,acct,space:view.space??'field',id:intent.id,sourceId:intent.sourceId,revision:intent.revision};return true;
 }
 release(){
  const held=this.hold;this.hold=null;if(!held)return false;const intent=this.preview,view=this.hooks.view();
  if(!intent||!view||this.hooks.blocked()||this.hooks.selected()||held.acct!==this.hooks.account()||held.owner!==view.owner||held.space!==(view.space??'field')||held.id!==intent.id||held.sourceId!==intent.sourceId||held.revision!==intent.revision)return false;
  const error=farmTreeMovePlacementProblem(view,intent,held.c,held.r);if(error){note(error);return false;}
  this.hooks.send({t:'farm',op:'tree-move-commit',intentId:held.id,c:held.c,r:held.r,rid:crypto.randomUUID()});return true;
 }
 cancelHold(){this.hold=null;}
 cancel(){
  const intent=this.accepted??this.hooks.intent(),view=this.hooks.view(),owner=this.acceptedOwner,account=this.hooks.account();
  this.hold=null;this.accepted=null;this.acceptedOwner=null;
  if(intent&&!this.dismissed.has(intent.id)){
   this.dismissed.set(intent.id,intent.expiresAt);
   if((owner!==null&&owner===account)||(owner===null&&view?.mine&&view.owner===account))this.hooks.send({t:'farm',op:'tree-move-cancel',intentId:intent.id,rid:crypto.randomUUID()});
  }
  this.hooks.name(null);
 }
 reset(){this.hold=null;this.accepted=null;this.acceptedOwner=null;this.dismissed.clear();}
}
