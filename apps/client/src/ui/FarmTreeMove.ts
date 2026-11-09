import {farmTreeMovePlacementProblem,FARM_WOOD_TREES,FARM_FRUIT_TREES,type FarmTreeMoveIntent,type FarmView,type FarmMsg} from '@cziu/shared';
import {note} from './Card';

interface Hooks {view():FarmView|null;account():number|null;now():number;intent():FarmTreeMoveIntent|null;mounted():boolean;blocked():boolean;selected():string|null;send(message:FarmMsg):void;name(text:string|null):void}
type Hold={c:number;r:number;owner:number;acct:number;space:string;id:string;sourceId:string;revision:number};
/** Only the server owns the moving tree. Canceling this controller never grants a sapling or deletes a tree. */
export class FarmTreeMoveController {
 private accepted:FarmTreeMoveIntent|null=null;
 private dismissed:string|null=null;
 private hold:Hold|null=null;
 constructor(private readonly hooks:Hooks){}
 get preview(){const intent=this.accepted,view=this.hooks.view();return intent&&view?.mine&&this.hooks.account()===view.owner&&this.hooks.now()<intent.expiresAt&&!this.hooks.mounted()?intent:null;}
 get target(){return this.hold?{c:this.hold.c,r:this.hold.r,dir:0}:null;}
 get charging(){return !!this.hold;}
 refresh(){
  const incoming=this.hooks.intent(),view=this.hooks.view();if(!incoming){this.accepted=null;this.hold=null;this.dismissed=null;return;}
  if(incoming.id===this.dismissed)return;
  if(!view?.mine||this.hooks.account()!==view.owner||this.hooks.now()>=incoming.expiresAt||this.hooks.mounted()){this.cancel();return;}
  if(incoming.kind==='wood'&&(view.space??'field')!==incoming.fromSpace){this.cancel();return;}
  if(this.accepted?.id!==incoming.id){this.accepted=incoming;const name=incoming.kind==='wood'?FARM_WOOD_TREES[incoming.wood.kind].name:FARM_FRUIT_TREES[incoming.fruit.kind].treeName;this.hooks.name(`点空地移植${name} · 点工具或Esc取消`);}else this.accepted=incoming;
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
 cancel(){const intent=this.accepted??this.hooks.intent();this.hold=null;this.accepted=null;if(intent&&this.dismissed!==intent.id){this.dismissed=intent.id;this.hooks.send({t:'farm',op:'tree-move-cancel',intentId:intent.id,rid:crypto.randomUUID()});}this.hooks.name(null);}
 reset(){this.hold=null;this.accepted=null;this.dismissed=null;}
}
