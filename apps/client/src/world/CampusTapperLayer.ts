import Phaser from 'phaser';
import {ITEM_BY_ID,FARM_TAPPERS,type CampusTapperView,type CampusTree,type FarmTapperKind,type ForestryTapperEffect} from '@cziu/shared';
import {farmTapperArt} from '../art/farmWoodlandArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';
import {farmToolPose,type FarmPose} from '../art/farmPose';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
type Point={x:number;y:number};
type Display={value:CampusTapperView;image:Phaser.GameObjects.Image;product:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text};
type Drop={image:Phaser.GameObjects.Image;at:number;from:Point;actor:number|null};
/** Personal public-tree attachments do not change the campus tree or claim it for other players. */
export class CampusTapperLayer{
 private readonly objects=new Map<string,Display>();
 private readonly keys=new Set<string>();
 private readonly drops:Drop[]=[];
 private readonly ghost:Phaser.GameObjects.Image;
 private readonly hint:Phaser.GameObjects.Text;
 private readonly hand:Phaser.GameObjects.Image;
 private snapshot:readonly CampusTapperView[]|null=null;
 private active=false;
 private offset=0;
 constructor(private readonly scene:Phaser.Scene){
  for(const kind of ['normal','heavy'] as FarmTapperKind[])this.texture(`campus_tapper_${kind}`,farmTapperArt(kind));
  this.ghost=scene.add.image(0,0,'campus_tapper_normal').setOrigin(.5,1).setAlpha(.6).setVisible(false);
  this.hint=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#f9edc7',stroke:'#3f4829',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
  this.hand=scene.add.image(0,0,'__WHITE').setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(key:string,canvas:HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,canvas);this.keys.add(key);}return key;}
 private item(item:string){const key=`campus_tapper_product_${item}`;if(this.scene.textures.exists(key))return key;const cv=farmItemCanvas(item);return cv?this.texture(key,cv):null;}
 setTappers(list:readonly CampusTapperView[],at=Date.now()){
  if(this.snapshot===list)return;this.snapshot=list;
  this.offset=at-Date.now();const current=list.filter(t=>t.status==='active'),ids=new Set(current.map(t=>t.tree));
  for(const[id,o]of this.objects)if(!ids.has(id)){o.image.destroy();o.product.destroy();o.label.destroy();this.objects.delete(id);}
  for(const value of current){const existing=this.objects.get(value.tree);if(existing){existing.value=value;continue;}
   this.objects.set(value.tree,{value,image:this.scene.add.image(value.x*S,value.y*S-4,`campus_tapper_${value.tapper.kind}`).setOrigin(.5,1).setDepth(value.y*S+1).setVisible(false),product:this.scene.add.image(0,0,'__WHITE').setVisible(false),label:this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff1c6',stroke:'#3d4827',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false)});
  }
 }
 pick(X:number,Y:number){if(!this.active)return null;return [...this.objects.values()].filter(o=>o.image.visible&&Math.abs(X-o.image.x)<=8&&Y>=o.image.y-29&&Y<=o.image.y-2).sort((a,b)=>b.value.y-a.value.y)[0]?.value??null;}
 point(tree:string){const o=this.objects.get(tree);return o?{x:o.value.x,y:o.value.y}:null;}
 update(now:number,pos:Point,active:boolean,held:FarmTapperKind|null,target:CampusTree|null,inspection:string|null,actor:(id:number)=>Point|null=()=>null,pose?:FarmPose|null,item?:string){
  this.active=active;this.ghost.setVisible(false);this.hint.setVisible(false);const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom,serverNow=now+this.offset;
  this.hand.setVisible(false);if(active&&pose?.tool==='seed'&&item){const key=this.item(item);if(key){const anchor=farmToolPose(pose);this.hand.setTexture(key).setPosition(Math.round(pos.x*S+anchor.x),Math.round(pos.y*S+anchor.y)).setScale(.8).setRotation(anchor.rotation).setDepth(pos.y*S+(anchor.behind?-1:2)).setVisible(true);}}
  const nearest=[...this.objects.values()].filter(o=>Math.hypot(o.value.x-pos.x,o.value.y-pos.y)<5).sort((a,b)=>Math.hypot(a.value.x-pos.x,a.value.y-pos.y)-Math.hypot(b.value.x-pos.x,b.value.y-pos.y))[0];
  for(const o of this.objects.values()){
   const t=o.value,rootX=t.x*S,rootY=t.y*S,on=active&&rootX>v.x-20&&rootX<v.right+20&&rootY>v.y&&rootY-34<v.bottom,ready=t.tapper.readyAt<=serverNow;
   o.image.setTexture(`campus_tapper_${t.tapper.kind}`).setPosition(rootX,rootY-4).setDepth(rootY+1).setVisible(on);
   const key=ready?this.item(t.tapper.output):null;o.product.setVisible(on&&!!key);if(key)o.product.setTexture(key).setPosition(rootX+12,rootY-35+Math.sin(serverNow/250)*1.3).setScale(.65).setDepth(rootY+2);
   o.label.setVisible(on&&o===nearest&&inspection!==t.tree&&!held).setScale(1/z).setPosition(rootX,rootY-44).setText(`校园${FARM_TAPPERS[t.tapper.kind].name}\n${ready?'点击领取':`${Math.max(1,Math.ceil((t.tapper.readyAt-serverNow)/60000))}分钟 · 园艺树液`}`);
  }
  if(active&&held&&target){const owned=this.objects.has(target.id);this.ghost.setTexture(`campus_tapper_${held}`).setPosition(target.x*S,target.y*S-4).setDepth(target.y*S+2).setTint(owned?0xc78d76:0xffffff).setVisible(!owned);this.hint.setPosition(target.x*S,target.y*S-43).setScale(1/z).setText(owned?'先卸下现有采集器':'点树干挂采集器 · Esc取消').setVisible(true);}
  for(let i=this.drops.length-1;i>=0;i--){const d=this.drops[i],age=performance.now()-d.at,to=d.actor===null?pos:actor(d.actor);if(!active||!to||age>750){d.image.destroy();this.drops.splice(i,1);continue;}const t=Math.min(1,Math.max(0,(age-180)/570));d.image.setPosition(d.from.x+(to.x*S-d.from.x)*t,d.from.y+(to.y*S-12-d.from.y)*t-Math.sin(Math.min(1,age/360)*Math.PI)*12).setAlpha(1-t*.8).setScale(.8-t*.35);}
 }
 effect(effect:ForestryTapperEffect,_pos:Point,actor:number|null=null){
  if(effect.kind!=='collect'&&effect.kind!=='detach')return;
  for(const drop of effect.drops??(effect.kind==='collect'?[{item:effect.item,count:effect.count}]:[])){
   if(this.drops.length>=12||!ITEM_BY_ID[drop.item]||drop.count<1)break;const key=this.item(drop.item);if(!key)continue;
   this.drops.push({image:this.scene.add.image(effect.x*S,effect.y*S-28,key).setDepth(1e5-8).setScale(.8),at:performance.now(),from:{x:effect.x*S,y:effect.y*S-28},actor});
  }
 }
 clearEffects(){for(const d of this.drops)d.image.destroy();this.drops.length=0;}
 inspect(){return {active:this.active,tappers:[...this.objects.values()].map(o=>({tree:o.value.tree,kind:o.value.tapper.kind,visible:o.image.visible,ready:o.product.visible,label:o.label.visible?o.label.text:null})),ghost:this.ghost.visible,drops:this.drops.length};}
 destroy(){for(const o of this.objects.values()){o.image.destroy();o.product.destroy();o.label.destroy();}this.objects.clear();this.clearEffects();this.ghost.destroy();this.hint.destroy();this.hand.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
