import {farmCartAtHome,farmCartBaskets,farmCartInField,type FarmCartMotion,type FarmCartPeerView,type FarmEffect} from '@cziu/shared';

export interface CartPeerActor {id:number;acct:number|null;owner:number|null;field:boolean;mounted:boolean;claimed:boolean;x:number;y:number}
type Run={actor:number;owner:number;motion:FarmCartMotion;at:number;items:number;crop:string|null;unload:number};
/** No item writes; counts only harvest effects already accepted and committed by Farming. */
export class FarmCartPeers {
 private readonly runs=new Map<number,Run>();
 receive(actor:CartPeerActor,value:FarmCartMotion|null,now:number){
  const own=actor.acct===actor.owner&&actor.acct!==null,old=actor.acct===null?undefined:this.runs.get(actor.acct);
  if(value===null){if(old?.actor===actor.id)this.runs.delete(old.owner);return;}
  if(!own||!actor.field||actor.mounted||!actor.claimed||!value||typeof value!=='object'||![value.x,value.y].every(Number.isFinite)||!Number.isInteger(value.dir)||value.dir<0||value.dir>3||typeof value.pushing!=='boolean'||typeof value.moving!=='boolean'||!farmCartInField(value.x,value.y))return;
  if(old&&old.actor!==actor.id&&now-old.at<1500&&(old.motion.pushing||!value.pushing))return;
  if(value.pushing&&Math.hypot(value.x-actor.x,value.y-actor.y)>3.1)return;
  if(!old&&Math.hypot(value.x-actor.x,value.y-actor.y)>3.1)return;
  if(old&&!value.pushing&&Math.hypot(value.x-old.motion.x,value.y-old.motion.y)>3.1&&!farmCartAtHome(value.x,value.y))return;
  const run:Run=old&&old.actor===actor.id?old:{actor:actor.id,owner:actor.acct!,motion:value,at:now,items:0,crop:null,unload:0};
  if(run.motion.pushing&&!value.pushing&&farmCartAtHome(value.x,value.y)){if(run.items)run.unload++;run.items=0;run.crop=null;}
  run.motion={x:value.x,y:value.y,dir:value.dir,pushing:value.pushing,moving:value.pushing&&value.moving};run.at=now;this.runs.set(run.owner,run);
 }
 harvested(actor:CartPeerActor,effect:FarmEffect|undefined){const run=actor.acct===null?undefined:this.runs.get(actor.acct);if(!run||run.actor!==actor.id||!run.motion.pushing||actor.owner!==run.owner||!actor.field||effect?.tool!=='harvest'||effect.truffle||effect.planterMove||effect.wood)return;const drops=effect.drops??[];if(!drops.length)return;run.items+=drops.reduce((n,d)=>n+d.count,0);run.crop=drops.at(-1)!.item;}
 state(owner:number,actors:readonly CartPeerActor[],now:number):FarmCartPeerView|null{
  const r=this.runs.get(owner);if(!r)return null;const actor=actors.find(a=>a.id===r.actor);
  if(!actor||actor.acct!==owner||actor.owner!==owner||!actor.field||actor.mounted||now-r.at>1500){this.runs.delete(owner);return null;}
  return {...r.motion,actor:r.actor,baskets:farmCartBaskets(r.items),crop:r.crop,unload:r.unload};
 }
}
