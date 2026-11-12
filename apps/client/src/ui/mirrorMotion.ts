/** The reflection follows recorded movement, then keeps its own pose. No gameplay state is predicted here. */
export interface MirrorPose { at: number; x: number; y: number; yaw: number; frame: number }
export interface MirrorState { stage: 'following'|'frozen'|'wrong'; frame: number; shift: number; age: number; /** where the one in the mirror stands and faces */ pose?: { x: number; y: number; yaw: number } }
export class MirrorMotion {
  private history:MirrorPose[]=[];
  private lastAt=0;
  private viewed=0;
  private frozen:MirrorPose|null=null;
  private anchor:MirrorPose|null=null;
  private forceAt:number|null=null;
  reset(){this.history=[];this.lastAt=0;this.viewed=0;this.frozen=null;this.anchor=null;this.forceAt=null;}
  reveal(now:number){this.forceAt=now;}
  sample(p:MirrorPose,visible:boolean):MirrorState {
    const dt=this.lastAt?Math.max(0,Math.min(100,p.at-this.lastAt)):0;this.lastAt=p.at;
    if(visible)this.viewed+=dt;
    this.history.push({...p});while(this.history.length>2&&this.history[1].at<p.at-900)this.history.shift();
    this.anchor??={...p};
    const delayed=[...this.history].reverse().find(s=>s.at<=p.at-360)??this.history[0];
    const forced=this.forceAt===null?0:Math.max(0,p.at-this.forceAt);
    const age=this.forceAt===null?this.viewed:Math.max(this.viewed,3200+forced*1.6);
    if(age>=3200&&!this.frozen)this.frozen={...delayed};
    const pose=this.frozen??delayed;
    const lateral=(pose.x-this.anchor.x)*-Math.sin(this.anchor.yaw)+(pose.y-this.anchor.y)*Math.cos(this.anchor.yaw);
    const turn=Math.atan2(Math.sin(pose.yaw-this.anchor.yaw),Math.cos(pose.yaw-this.anchor.yaw));
    return {stage:age>=4600?'wrong':age>=3200?'frozen':'following',frame:pose.frame,shift:Math.max(-7,Math.min(7,-lateral*4-turn*3)),age,pose:{x:pose.x,y:pose.y,yaw:pose.yaw}};
  }
}
