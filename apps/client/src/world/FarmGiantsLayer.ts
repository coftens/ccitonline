import Phaser from 'phaser';
import {FARM_CROP_BY_ID,FARM_GIANT_KINDS,farmGiantCenter,farmGiantContains,farmGiantDistance,type FarmView,type FarmGiantView,type FarmGiantEffect} from '@cziu/shared';
import {farmGiantArt,FARM_GIANT_ART} from '../art/farmGiantArt';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';
import {farmObjectBounds} from './farmObjectBounds';
const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
type Entry={data:FarmGiantView;image:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text;stage:number};
export class FarmGiantsLayer{
 private view:FarmView|null=null;
 private readonly entries=new Map<string,Entry>();
 private readonly keys=new Set<string>();
 private readonly masks=new Map<string,Uint8ClampedArray>();
 private readonly dust:Phaser.GameObjects.Graphics;
 private readonly events:{x:number;y:number;at:number;broken:boolean}[]=[];
 private readonly breaking=new Set<Phaser.GameObjects.Image>();
 private readonly timers=new Set<Phaser.Time.TimerEvent>();
 private readonly pendingStages=new Set<string>();
 private inspected:string|null=null;
 constructor(private readonly scene:Phaser.Scene){
  for(const kind of FARM_GIANT_KINDS)for(let hits=0;hits<3;hits++){const key=`farm_giant_${kind}_${hits}`,art=farmGiantArt(kind,hits);staticTexture(scene,key,art);this.keys.add(key);this.masks.set(key,art.getContext('2d',{willReadFrequently:true})!.getImageData(0,0,art.width,art.height).data);}
  this.dust=scene.add.graphics().setDepth(1e5-9).setVisible(false);scene.events.once('shutdown',()=>this.destroy());
 }
 setView(view:FarmView|null){
  const same=this.view?.owner===view?.owner&&this.view?.space===view?.space;this.view=view;const ids=new Set(view?.giants?.map(g=>g.id)??[]);
  for(const[id,e]of this.entries)if(!ids.has(id)){this.scene.tweens.killTweensOf(e.image);e.image.destroy();e.label.destroy();this.entries.delete(id);}
  for(const g of view?.giants??[]){const old=this.entries.get(g.id);if(old){old.data=g;continue;}
   const p=farmGiantCenter(g),image=this.scene.add.image(p.x*S,p.y*S,`farm_giant_${g.kind}_${g.hits}`).setOrigin(FARM_GIANT_ART.origin.x/96,FARM_GIANT_ART.origin.y/128).setDepth((p.y+3)*S),label=this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0bf',stroke:'#4c3627',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
   this.entries.set(g.id,{data:g,image,label,stage:g.hits});
   if(same&&view&&Math.abs(view.now-g.formedAt)<4000){image.setScale(.94);this.scene.tweens.add({targets:image,scale:1,duration:330,ease:'Back.easeOut'});this.events.push({x:p.x*S,y:(p.y+2)*S,at:performance.now(),broken:false});}
  }
  if(!view||!same){this.events.length=0;this.dust.clear();this.inspected=null;this.pendingStages.clear();for(const timer of this.timers)timer.remove(false);this.timers.clear();for(const image of this.breaking)image.destroy();this.breaking.clear();}
 }
 setInspection(id:string|null){this.inspected=id;}
 byId(id:string){return this.entries.get(id)?.data??null;}
 bounds(id:string){return farmObjectBounds(this.entries.get(id)?.image);}
 at(c:number,r:number){return [...this.entries.values()].find(e=>farmGiantContains(e.data,c,r))?.data??null;}
 pick(X:number,Y:number){return this.pickHit(X,Y)?.data??null;}
 pickHit(X:number,Y:number){const hit=[...this.entries.values()].filter(e=>{if(!e.image.visible)return false;const x=Math.floor(X-e.image.x+FARM_GIANT_ART.origin.x),y=Math.floor(Y-e.image.y+FARM_GIANT_ART.origin.y);return x>=0&&x<96&&y>=0&&y<128&&(this.masks.get(e.image.texture.key)?.[(y*96+x)*4+3]??0)>30;}).sort((a,b)=>b.image.depth-a.image.depth)[0];return hit?{data:hit.data,depth:hit.image.depth}:null;}
 nearest(pos:{x:number;y:number},reach=5){return [...this.entries.values()].map(e=>e.data).filter(g=>farmGiantDistance(g,pos)<=reach).sort((a,b)=>farmGiantDistance(a,pos)-farmGiantDistance(b,pos))[0]??null;}
 edge(g:FarmGiantView,pos:{x:number;y:number}){const p=farmGiantCenter(g),x=Math.max(p.x-3,Math.min(p.x+3,pos.x)),y=Math.max(p.y-3,Math.min(p.y+3,pos.y));return {x,y};}
 update(now:number,pos:{x:number;y:number}){
  this.dust.clear();if(!this.view)return;const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom,near=this.nearest(pos,7)?.id;
  for(const e of this.entries.values()){const p=farmGiantCenter(e.data),on=p.x*S+48>v.x&&p.x*S-48<v.right&&p.y*S+48>v.y&&p.y*S-80<v.bottom;
   if(e.stage!==e.data.hits&&!this.pendingStages.has(e.data.id)){e.image.setTexture(`farm_giant_${e.data.kind}_${Math.min(2,e.data.hits)}`);e.stage=e.data.hits;}e.image.setVisible(on);
   const behind=Math.abs(pos.x-p.x)<3.2&&pos.y<p.y+2.8&&pos.y>p.y-5.3;e.image.setAlpha(behind?.48:1);
   e.label.setVisible(on&&e.data.id===near&&e.data.id!==this.inspected).setScale(1/z).setPosition(p.x*S,p.y*S-84).setText(`巨型${FARM_CROP_BY_ID[e.data.kind].name}\n${this.view.mine?`斧头开采 · ${e.data.hits}/3`:'主人的收成'}`);
  }
  this.dust.setVisible(this.events.length>0);
  for(let n=this.events.length-1;n>=0;n--){const e=this.events[n],age=now-e.at;if(age>460){this.events.splice(n,1);continue;}const k=age/460;for(let i=0;i<(e.broken?16:7);i++){const angle=i*2.4,x=e.x+Math.sin(angle)*(10+k*48),y=e.y+Math.cos(angle)*12-Math.sin(k*Math.PI)*16;this.dust.fillStyle(i%2?0xc5a26a:0x8eaa59,1-k).fillRect(Math.round(x),Math.round(y),3,2);}}
 }
 effect(effect:FarmGiantEffect,delay=0){const p=farmGiantCenter(effect),e=this.entries.get(effect.id);let shell:Phaser.GameObjects.Image|undefined;
  this.pendingStages.add(effect.id);
  if(effect.broken&&e){shell=this.scene.add.image(e.image.x,e.image.y,e.image.texture.key).setOrigin(e.image.originX,e.image.originY).setDepth(e.image.depth).setAlpha(e.image.alpha).setTint(e.image.tintTopLeft);this.breaking.add(shell);}
  const timer=this.scene.time.delayedCall(delay,()=>{this.timers.delete(timer);this.pendingStages.delete(effect.id);if(shell){this.breaking.delete(shell);shell.destroy();}const current=this.entries.get(effect.id);if(current){this.scene.tweens.killTweensOf(current.image);current.image.setAngle(-2);this.scene.tweens.add({targets:current.image,angle:0,duration:240,ease:'Sine.easeOut'});}this.events.push({x:p.x*S,y:(p.y+2)*S,at:performance.now(),broken:effect.broken});if(this.events.length>8)this.events.shift();});this.timers.add(timer);
 }
 inspect(){return {active:!!this.view,giants:[...this.entries.values()].map(e=>({...e.data,alpha:e.image.alpha,visible:e.image.visible,texture:e.image.texture.key,label:e.label.text})),effects:this.events.length};}
 destroy(){for(const timer of this.timers)timer.remove(false);for(const shell of this.breaking)shell.destroy();this.timers.clear();this.breaking.clear();for(const e of this.entries.values()){this.scene.tweens.killTweensOf(e.image);e.image.destroy();e.label.destroy();}this.entries.clear();this.dust.destroy();this.masks.clear();for(const key of this.keys)removeStaticTexture(this.scene,key);}
}
