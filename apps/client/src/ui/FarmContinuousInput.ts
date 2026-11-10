/** One held canvas pointer. No inventory mutation and no queued work survives release/cancel. */
export interface FarmSweepPoint {c:number;r:number;dir:number}
interface Hooks {key():string|null;allowed(point:FarmSweepPoint):boolean;within(point:FarmSweepPoint):boolean;perform(point:FarmSweepPoint):boolean;now():number}
interface Held {pointer:number;key:string;at:number;lastAt:number;x:number;y:number;last:FarmSweepPoint;origin:FarmSweepPoint;queue:FarmSweepPoint[];seen:Set<string>;started:boolean}
export class FarmContinuousInput {
 private held:Held|null=null;
 constructor(private readonly hooks:Hooks){}
 get pointer(){return this.held?.pointer??null;}
 get active(){return !!this.held;}
 inspect(){const h=this.held;return h?{pointer:h.pointer,queued:h.queue.length,sent:h.seen.size,started:h.started,key:h.key}:null;}
 begin(pointer:number,point:FarmSweepPoint,x:number,y:number):boolean{
  const key=this.hooks.key();if(!key||this.held||!this.hooks.within(point)||!this.hooks.allowed(point))return false;
  const now=this.hooks.now();this.held={pointer,key,at:now,lastAt:-Infinity,x,y,last:point,origin:point,queue:[point],seen:new Set(),started:false};return true;
 }
 private valid(){const h=this.held;if(!h||h.key!==this.hooks.key()){this.cancel();return false;}return true;}
 move(pointer:number,point:FarmSweepPoint){
  if(this.held?.pointer!==pointer||!this.valid())return;const h=this.held!;
  if(!this.hooks.within(point)){this.cancel();return;}
  const from=h.last;h.last=point;const distance=Math.max(Math.abs(point.c-from.c),Math.abs(point.r-from.r));
  const count=distance>6?1:Math.max(1,distance);
  for(let i=1;i<=count;i++){
   const p=count===1?point:{c:Math.round(from.c+(point.c-from.c)*i/count),r:Math.round(from.r+(point.r-from.r)*i/count),dir:point.dir},key=`${p.c},${p.r}`;
   if(h.queue.length>=12)break;if(h.seen.has(key)||h.queue.some(q=>q.c===p.c&&q.r===p.r)||!this.hooks.within(p)||!this.hooks.allowed(p))continue;h.queue.push(p);
  }
 }
 update(){if(!this.valid())return;const h=this.held!;if(this.hooks.now()-h.at<220)return;h.started=true;this.step();}
 private step(){
  const h=this.held;if(!h||this.hooks.now()-h.lastAt<320)return;
  while(h.queue.length){const point=h.queue[0];if(!this.hooks.within(point)||!this.hooks.allowed(point)){h.queue.shift();continue;}
   if(!this.hooks.perform(point))return;h.queue.shift();h.seen.add(`${point.c},${point.r}`);h.lastAt=this.hooks.now();return;
  }
 }
 release(pointer:number,x:number,y:number,canceled=false):boolean{
  if(this.held?.pointer!==pointer)return false;
  if(!canceled&&this.valid()){
   const h=this.held!;
   if(!h.started&&Math.hypot(x-h.x,y-h.y)<=12&&this.hooks.within(h.origin)&&this.hooks.allowed(h.origin))this.hooks.perform(h.origin);
  }
  this.cancel();return true;
 }
 cancel(){this.held=null;}
}
