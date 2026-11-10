import Phaser from 'phaser';
import {FARM_TRUFFLE_RULES,FARM_TRUFFLE_ITEMS,farmCellCenter,farmCalendar,type FarmView,type FarmTruffleState,type FarmTrufflePig,type FarmTruffleAnimation} from '@cziu/shared';
import {farmTrufflePigArt,farmTruffleSpotArt,FARM_TRUFFLE_PIG_ART} from '../art/farmTruffleArt';
import {farmTruffleCurrent,farmTruffleStatus} from '../ui/FarmTruffle';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {farmToolArt} from '../art/farming';
import {farmToolPose,farmActionDuration} from '../art/farmPose';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';
import {PX_PER_M as S} from '../art/ground';
type Point={x:number;y:number};
/** Follow only accepted route segments, never interpolate straight through obstacles or across a pause. */
export function farmTrufflePigPosition(pig:FarmTrufflePig,at:number,now:number,active:boolean){
 let x=pig.x,y=pig.y,dir=0,distance=active&&(pig.phase==='walking'||pig.phase==='waiting'&&pig.route.length>0)?Math.max(0,Math.min(now-at,pig.routeRemainingMs))/1000*FARM_TRUFFLE_RULES.walkSpeed:0;
 for(const[nx,ny]of pig.route){const dx=nx-x,dy=ny-y,len=Math.hypot(dx,dy);if(len<.0001)continue;dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3;if(distance<len){const t=distance/len;return{x:x+dx*t,y:y+dy*t,dir,moving:distance>0};}x=nx;y=ny;distance-=len;}
 return{x,y,dir,moving:false};
}
export class FarmTruffleLayer {
 private readonly pig:Phaser.GameObjects.Image;
 private readonly spot:Phaser.GameObjects.Image;
 private readonly shadow:Phaser.GameObjects.Ellipse;
 private readonly label:Phaser.GameObjects.Text;
 private readonly meter:Phaser.GameObjects.Graphics;
 private readonly keys=new Set<string>();
 private readonly seen=new Set<string>();
 private owner:number|null=null;
 private currentPig:Point|null=null;
 private target:{c:number;r:number;ready:boolean}|null=null;
 private lastDir=0;
 private effects:{durationScale?:number;image:Phaser.GameObjects.Image;tool:Phaser.GameObjects.Image|null;at:number;c:number;r:number;actor:Point;by?:number;dir:number;grade:number;item:string}[]=[];
 constructor(private readonly scene:Phaser.Scene){
  this.shadow=scene.add.ellipse(0,0,22,7,0x423425,.19).setVisible(false);
  this.pig=scene.add.image(0,0,'__WHITE').setOrigin(FARM_TRUFFLE_PIG_ART.footX/FARM_TRUFFLE_PIG_ART.width,FARM_TRUFFLE_PIG_ART.footY/FARM_TRUFFLE_PIG_ART.height).setScale(FARM_TRUFFLE_PIG_ART.scale).setVisible(false);
  this.spot=scene.add.image(0,0,'__WHITE').setOrigin(.5,.5).setVisible(false);
  this.label=scene.add.text(0,0,'',{fontFamily:"'Fusion Pixel 12px Proportional SC',sans-serif",fontSize:'12px',color:'#fff0c2',stroke:'#4a3825',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);this.meter=scene.add.graphics().setDepth(1e6-19);scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(id:string,paint:()=>HTMLCanvasElement){const key='farm_truffle_'+id;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,paint());this.keys.add(key);}return key;}
 pick(X:number,Y:number){if(this.pig.visible&&Math.abs(X-this.pig.x)<17&&Y<=this.pig.y+7&&Y>=this.pig.y-28)return{kind:'pig' as const,...this.currentPig!};if(this.spot.visible&&this.target&&Math.hypot(X-this.spot.x,Y-this.spot.y)<17)return{kind:'spot' as const,...this.target};return null;}
 point(){return this.target;}
 bounds(){return farmObjectBounds(this.pig);}
 update(view:FarmView|null,state:FarmTruffleState|undefined,now:number,pos:Point,online:boolean,remote:(id:number)=>Point|null,dig:{c:number;r:number}|null,sampledAt:number){
  if(this.owner!==view?.owner||view?.space==='greenhouse'){this.clearEffects();this.owner=view?.owner??null;}
  this.pig.setVisible(false);this.shadow.setVisible(false);this.spot.setVisible(false);this.label.setVisible(false);this.meter.clear();this.currentPig=null;this.target=null;
  if(!view||view.space==='greenhouse'){this.clearEffects();return;}
  const appearance=view.truffleAppearance,outing=view.mine?state?.outing:null,pig=outing?.pig??appearance?.pig;
  if(pig){
   const active=online&&(view.mine?state?.active??appearance?.active:appearance?.active),p=farmTrufflePigPosition(pig,view.mine&&state?.outing?state.at:sampledAt,now,!!active),calendar=view.calendar??farmCalendar(now),season=calendar.season,wet=calendar.weather==='rain';
   if(pig.route.length)this.lastDir=p.dir;this.currentPig={x:p.x,y:p.y};this.target=pig.target;const walking=!!active&&(pig.phase==='walking'||pig.phase==='waiting'&&pig.route.length>0),frame=Math.floor(now/(walking?140:220))%4,pose=walking?'walk':pig.phase==='sniffing'&&active?'sniff':dig?'dig':pig.phase==='ready'?'look':Math.floor(now/2000)%4===0?'look':'idle';
   const key=this.texture(`pig_${this.lastDir}_${pose}_${frame}_${season}_${wet}`,()=>farmTrufflePigArt({dir:this.lastDir as 0|1|2|3,pose,frame},season,wet));this.pig.setTexture(key).setPosition(Math.round(p.x*S),Math.round(p.y*S)).setDepth(p.y*S+2).setVisible(true);this.shadow.setPosition(p.x*S,p.y*S+1).setDepth(p.y*S-1).setVisible(true);
   if(pig.target){const target=farmCellCenter(pig.target.c,pig.target.r),digging=dig?.c===pig.target.c&&dig.r===pig.target.r,status=digging?'dig':pig.target.ready?'ready':'sniffing',key=this.texture(`spot_${status}_${frame}`,()=>farmTruffleSpotArt(status,frame));this.spot.setTexture(key).setPosition(target.x*S,target.y*S).setDepth(-410).setVisible(pig.target.ready||pig.phase==='sniffing'||digging);}
   if(Math.hypot(p.x-pos.x,p.y-pos.y)<7){const z=this.scene.cameras.main.zoom,v=this.scene.cameras.main.worldView;this.label.setText(view.mine?farmTruffleStatus(state,now):pig.target?.ready?'主人可以挖取':'采菌伙伴').setScale(1/z);const half=(this.label.width/2+8)/z;this.label.setPosition(Math.max(v.x+half,Math.min(v.right-half,p.x*S)),Math.max(v.y+(this.label.height+56)/z,p.y*S-31)).setVisible(true);const point=farmTruffleCurrent(state);if(view.mine&&point?.status==='sniffing'&&active){const progress=Math.min(1,(point.sniffMs+Math.max(0,now-state!.at))/FARM_TRUFFLE_RULES.sniffMs),x=p.x*S-20/z,y=p.y*S-27;this.meter.fillStyle(0x62482d,.9).fillRect(x,y,40/z,3/z);this.meter.fillStyle(0xc8dc8a,1).fillRect(x,y,40/z*progress,3/z);}}
  }
  for(let i=this.effects.length-1;i>=0;i--){const e=this.effects[i],age=performance.now()-e.at,actor=e.by===undefined?pos:remote(e.by);if(!online||!actor||age>1000){e.image.destroy();e.tool?.destroy();this.effects.splice(i,1);continue;}const origin=farmCellCenter(e.c,e.r),t=Math.min(1,age/380),landX=origin.x*S+9,landY=origin.y*S+8;
   if(age<380)e.image.setPosition(origin.x*S+9*t,origin.y*S+8*t-Math.sin(t*Math.PI)*22);else if(age<580)e.image.setPosition(landX,landY-Math.sin((age-380)/200*Math.PI)*3);else{const t=Math.min(1,(age-580)/360),q=t*t;e.image.setPosition(landX+(actor.x*S-landX)*q,landY+(actor.y*S-12-landY)*q).setScale(.8*(1-.6*q)).setAlpha(1-.7*q);}
   if(e.tool){if(age>=farmActionDuration('hoe',e.durationScale))e.tool.setVisible(false);else{const pose={tool:'hoe' as const,grade:e.grade,dir:e.dir,progress:age/farmActionDuration('hoe',e.durationScale),charging:false},p=farmToolPose(pose),key=this.texture(`remote_hoe_${e.grade}_${e.dir}_${p.step}`,()=>farmToolArt('hoe',e.grade,'cabbage',e.dir,p.step));e.tool.setTexture(key).setOrigin(.5,28/e.tool.height).setPosition(actor.x*S+p.x,actor.y*S+p.y).setRotation(p.rotation).setDepth(actor.y*S+(p.behind?-1:2)).setVisible(true);}}
  }
 }
 harvest(event:Pick<FarmTruffleAnimation,'event'|'c'|'r'|'actorX'|'actorY'|'dir'|'grade'|'item'|'durationScale'>&{by?:number}){if(this.seen.has(event.event)||!FARM_TRUFFLE_ITEMS.includes(event.item as typeof FARM_TRUFFLE_ITEMS[number]))return false;this.seen.add(event.event);if(this.seen.size>64)this.seen.delete(this.seen.values().next().value!);const art=farmItemCanvas(event.item);if(!art)return false;const key=this.texture(`drop_${event.item}`,()=>art),p=farmCellCenter(event.c,event.r);this.effects.push({durationScale:event.durationScale,image:this.scene.add.image(p.x*S,p.y*S,key).setScale(.8).setDepth(1e5-7),tool:event.by===undefined?null:this.scene.add.image(0,0,'__WHITE').setVisible(false),at:performance.now(),c:event.c,r:event.r,actor:{x:event.actorX,y:event.actorY},by:event.by,dir:event.dir,grade:event.grade,item:event.item});return true;}
 clearEffects(){for(const e of this.effects){e.image.destroy();e.tool?.destroy();}this.effects=[];this.seen.clear();}
 inspect(){return{pig:this.currentPig,pigTexture:this.pig.visible?this.pig.texture.key:null,target:this.target,spot:this.spot.visible?this.spot.texture.key:null,label:this.label.visible?this.label.text:null,effects:this.effects.map(e=>({by:e.by,item:e.item,x:e.image.x,y:e.image.y})),textures:this.keys.size};}
 destroy(){this.clearEffects();this.pig.destroy();this.spot.destroy();this.shadow.destroy();this.label.destroy();this.meter.destroy();for(const k of this.keys)removeStaticTexture(this.scene,k);this.keys.clear();}
}
