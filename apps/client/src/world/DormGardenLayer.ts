import Phaser from 'phaser';
import {FARM_PLANT_BY_ID,ITEM_BY_ID,farmStage,farmSoilWet,farmCellCenter,farmPotCellValid,farmSceneBlocker,type DormGardenAnchor,type GardenPotContents,type GardenEffect,type FarmView,type FarmTool} from '@cziu/shared';
import {dormGardenPotArt,DORM_GARDEN_ART,type DormGardenArtState} from '../art/dormGardenArt';
import {farmPotArt,farmPotFrontArt} from '../art/farmGardenArt';
import {farmCropArt,FARM_CROP_FOOT_Y,farmToolArt} from '../art/farming';
import {farmTeaArt} from '../art/farmGardenArt';
import {farmToolPose,farmActionDuration,type FarmPose} from '../art/farmPose';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';
import {gardenPlantStatus,type GardenUI} from '../ui/Garden';
import {PX_PER_M as S} from '../art/ground';
const anchorKey=(a:DormGardenAnchor)=>`${a.ref.b}:${a.ref.f}:${a.ref.room}:${a.ref.anchor}`;
export class DormGardenLayer{
 private entries=new Map<string,{anchor:DormGardenAnchor;image:Phaser.GameObjects.Image;hint:Phaser.GameObjects.Text;occupied:boolean}>();
 private readonly keys=new Set<string>();
 private readonly marks:Phaser.GameObjects.Graphics;
 private readonly preview:Phaser.GameObjects.Image;
 private readonly previewMark:Phaser.GameObjects.Graphics;
 private readonly tool:Phaser.GameObjects.Image;
 private readonly drop:Phaser.GameObjects.Image;
 private readonly feedback:Phaser.GameObjects.Graphics;
 private readonly moveHint:Phaser.GameObjects.Text;
 private action:{effect:GardenEffect;at:number;context:string}|null=null;
 private context='';
 constructor(private readonly scene:Phaser.Scene){
  this.marks=scene.add.graphics().setDepth(1e5);this.previewMark=scene.add.graphics().setDepth(-410);
  this.preview=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.65);
  this.tool=scene.add.image(0,0,'__WHITE').setVisible(false);this.drop=scene.add.image(0,0,'__WHITE').setVisible(false).setDepth(1e5-6);
  this.feedback=scene.add.graphics().setDepth(1e5-7);
  const style={fontFamily:"'Fusion Pixel 12px Proportional SC',sans-serif",fontSize:'12px',color:'#fff0c2',stroke:'#473526',strokeThickness:3,align:'center'};
  this.moveHint=scene.add.text(0,0,'',style).setDepth(1e6-18).setOrigin(.5,1).setVisible(false);scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(key:string,paint:()=>HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,paint());this.keys.add(key);}return key;}
 private art(c:GardenPotContents,now:number,lean:'left'|'right'):DormGardenArtState{const p=c.crop,crop=p?.crop?FARM_PLANT_BY_ID[p.crop]:null,stage=p?farmStage(p,now):0;return{wet:farmSoilWet(c,now),fertilizer:c.fertilizer,lean,plant:c.tea?{kind:'tea',stage:c.tea.stage,hasLeaves:c.tea.leafCount>0}:crop?{kind:'crop',crop:crop.id,stage,regrowing:!!p?.harvestCount&&!!crop.regrowMinutes&&stage<4,withered:!!p?.witheredAt}:null};}
 private plantKey(c:GardenPotContents,now:number,lean:'left'|'right'){const art=this.art(c,now,lean);return this.texture('dorm_garden_'+JSON.stringify(art),()=>dormGardenPotArt(art));}
 private fullPot(c:GardenPotContents,now:number){const art=this.art(c,now,'right'),key='garden_move_full_'+JSON.stringify(art);return this.texture(key,()=>{const canvas=document.createElement('canvas');canvas.width=64;canvas.height=80;const g=canvas.getContext('2d')!;g.imageSmoothingEnabled=false;g.drawImage(farmPotArt(!!art.wet,art.fertilizer),16,48);if(art.plant){const p=art.plant,plant=p.kind==='tea'?farmTeaArt(p.stage,p.hasLeaves):farmCropArt(p.crop,p.stage,p.regrowing);g.drawImage(plant,(64-plant.width)/2,64-FARM_CROP_FOOT_Y);}g.drawImage(farmPotFrontArt(),16,48);return canvas;});}
 pick(X:number,Y:number){const z=this.scene.cameras.main.zoom,radius=Math.max(10,22/z);return [...this.entries.values()].filter(e=>Math.abs(X-e.image.x)<radius&&Y>e.image.y-27&&Y<e.image.y+8).sort((a,b)=>Math.hypot(X-a.image.x,Y-a.image.y)-Math.hypot(X-b.image.x,Y-b.image.y))[0]?.anchor??null;}
 bounds(anchor:DormGardenAnchor){const entry=this.entries.get(anchorKey(anchor));return entry?farmObjectBounds(entry.image):null;}
 effect(effect:GardenEffect,context:string){this.action={effect,at:performance.now(),context};}
 pose(now:number):FarmPose|null{const a=this.action;if(!a)return null;const tool:FarmTool=a.effect.tool==='move'||a.effect.tool==='pick'?'harvest':a.effect.tool,duration=farmActionDuration(tool),age=now-a.at;return age<duration?{tool,grade:a.effect.grade,dir:a.effect.dir,progress:age/duration,charging:false}:null;}
 update(ui:GardenUI,pos:{x:number;y:number},view:FarmView|null,aim:{c:number;r:number}|null,context:string,online:boolean){
  const now=ui.now,z=this.scene.cameras.main.zoom,v=this.scene.cameras.main.worldView;if(context!==this.context||!online){this.action=null;this.context=context;}
  this.marks.clear();this.previewMark.clear();this.feedback.clear();this.preview.setVisible(false);this.moveHint.setVisible(false);this.tool.setVisible(false);this.drop.setVisible(false);
  const anchors=online?ui.anchors():[],ids=new Set(anchors.map(anchorKey)),nearest=[...anchors].sort((a,b)=>Math.hypot(pos.x-a.interactionPoint.x,pos.y-a.interactionPoint.y)-Math.hypot(pos.x-b.interactionPoint.x,pos.y-b.interactionPoint.y))[0];for(const[id,e]of this.entries)if(!ids.has(id)){e.image.destroy();e.hint.destroy();this.entries.delete(id);}
  for(const a of anchors){const id=anchorKey(a),p=ui.pot(a),near=Math.hypot(pos.x-a.interactionPoint.x,pos.y-a.interactionPoint.y)<=3,intent=ui.intent;let e=this.entries.get(id);if(!e){const image=this.scene.add.image(0,0,'__WHITE').setOrigin(DORM_GARDEN_ART.footX/DORM_GARDEN_ART.width,DORM_GARDEN_ART.footY/DORM_GARDEN_ART.height).setName('in'),hint=this.scene.add.text(0,0,'',{fontFamily:"'Fusion Pixel 12px Proportional SC',sans-serif",fontSize:'12px',color:'#fff0c2',stroke:'#473526',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18);e={anchor:a,image,hint,occupied:false};this.entries.set(id,e);}
   const preview=!p&&!!intent,contents=p?.contents??(preview?intent!.contents:{plantId:null,crop:null,tea:null,fertilizer:null,moistUntil:0,retainsWater:false}),key=this.plantKey(contents,now,a.ref.anchor==='desk-a'?'right':'left');
   e.anchor=a;e.occupied=!!p;e.image.setTexture(key).setPosition(Math.round(a.x*S),Math.round(a.y*S-a.surfaceLift)).setScale(a.renderScale/DORM_GARDEN_ART.sourceScale).setDepth(a.y*S+.35).setAlpha(p?1:preview?.6:.25).setVisible(!!p||near);e.hint.setVisible(near&&nearest===a).setScale(1/z);
   const text=p?ui.selected?`${ITEM_BY_ID[ui.selected]?.name??'物品'} · 点击使用`:gardenPlantStatus(p.contents,now):intent?'点桌沿放下整盆':ui.state?.binding&&ui.state.binding.b===a.ref.b&&ui.state.binding.f===a.ref.f&&ui.state.binding.room===a.ref.room?'空盆位 · 从农田搬入':'点击设置盆栽角';e.hint.setText(text);const half=e.hint.displayWidth/2;e.hint.setPosition(Math.max(v.x+half+8/z,Math.min(v.right-half-8/z,e.image.x)),e.image.y-28);
   if(near&&!p)this.marks.lineStyle(1/z,preview?0xeacb7c:0xc4b477,.8).strokeRect(e.image.x-7,e.image.y-5,14,6);
  }
  const intent=ui.intent;if(intent&&view?.mine&&aim){const p=farmCellCenter(aim.c,aim.r),occupied=[...(view.pots??[]),...(view.tea??[]),...(view.facilities??[]),...(view.devices??[]),...(view.trees??[]),...(view.woodTrees??[]),...(view.debris??[])].some(o=>o.c===aim.c&&o.r===aim.r),valid=farmPotCellValid(aim.c,aim.r)&&!occupied&&!farmSceneBlocker(view).circleBlocked(p.x,p.y,.3)&&Math.hypot(p.x-pos.x,p.y-pos.y)<=5;this.preview.setTexture(this.fullPot(intent.contents,now)).setOrigin(.5,79/80).setPosition(p.x*S,p.y*S).setScale(1).setDepth(p.y*S+.35).setTint(valid?0xffffff:0xc47b6b).setName(view.space==='greenhouse'?'in':'').setVisible(true);this.previewMark.lineStyle(1,valid?0xeacb7c:0xcb756c).strokeRect(p.x*S-15,p.y*S-15,30,30);this.moveHint.setText(valid?'点空地放下整盆 · Esc取消':'这里不能放下整盆').setScale(1/z).setPosition(p.x*S,p.y*S-82).setVisible(true);}
  const action=this.action;if(action){const age=performance.now()-action.at,pose=this.pose(performance.now()),e=action.effect;if(pose&&pose.tool!=='harvest'){const placement=farmToolPose(pose),key=this.texture(`garden_tool_${pose.tool}_${pose.grade}_${pose.dir}_${placement.step}`,()=>farmToolArt(pose.tool as Exclude<FarmTool,'harvest'>,pose.grade,'cabbage',pose.dir,placement.step));this.tool.setTexture(key).setOrigin(.5,28/this.tool.height).setPosition(pos.x*S+placement.x,pos.y*S+placement.y).setRotation(placement.rotation).setDepth(pos.y*S+(placement.behind?-1:2)).setName(e.location.kind==='dorm'?'in':'').setVisible(true);}
   const location=e.location,item=e.drops?.[0]?.item,art=item?farmItemCanvas(item):null,anchor=location.kind==='dorm'?anchors.find(a=>a.ref.anchor===location.anchor):null,from={x:e.x*S,y:e.y*S-(anchor?.surfaceLift??0)};
   if(e.tool==='water'&&age<780){for(let n=0;n<7;n++){const t=((age+n*71)%430)/430;this.feedback.fillStyle(n%2?0xc0ebf2:0x79b6d7,(1-t)*.85).fillRect(Math.round(from.x+(n%3-1)*4),Math.round(from.y-18+t*16),1,2);}this.feedback.fillStyle(0x95cbd1,.35*(1-age/780)).fillEllipse(from.x,from.y-2,12,4);}
   if((e.tool==='move'||e.tool==='seed')&&age<400){const t=age/400;for(let n=0;n<4;n++)this.feedback.fillStyle(n%2?0xc3a46b:0x8f6d42,(1-t)*.7).fillRect(Math.round(from.x+(n-1.5)*(3+t*5)),Math.round(from.y-Math.sin(t*Math.PI)*4),1,1);}
   if(art&&age<1000){const key=this.texture('garden_drop_'+item,()=>art),t=Math.min(1,Math.max(0,(age-400)/500)),q=t*t;this.drop.setTexture(key).setScale(.8*(1-.6*q)).setPosition(from.x+(pos.x*S-from.x)*q,from.y+(pos.y*S-12-from.y)*q-Math.sin(Math.min(1,age/400)*Math.PI)*14).setAlpha(1-.7*q).setVisible(true);}if(age>1100)this.action=null;
  }
 }
 inspect(){return{anchors:[...this.entries.values()].map(e=>({ref:e.anchor.ref,texture:e.image.texture.key,x:e.image.x,y:e.image.y,visible:e.image.visible,occupied:e.occupied,alpha:e.image.alpha,label:e.hint.visible?e.hint.text:null})),preview:this.preview.visible,action:this.action?.effect,drop:this.drop.visible};}
 destroy(){for(const e of this.entries.values()){e.image.destroy();e.hint.destroy();}this.entries.clear();for(const o of [this.marks,this.previewMark,this.preview,this.tool,this.drop,this.feedback,this.moveHint])o.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
