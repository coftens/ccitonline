import Phaser from 'phaser';
import {avoidMoveHintClock} from './farmMoveHintPlacement';
import {FARM_PLANT_BY_ID,FARM_POT_RULES,FARM_TEA_RULES,FARM_FERTILIZERS,farmDecorationOccupied,farmCellCenter,farmPotCellValid,farmTeaCellValid,farmSceneBlocker,farmStage,farmSoilWet,farmPlantRequiresWater,farmPlanterMovePlacementProblem,type FarmPlanterMoveIntent,type FarmFertilizerKind,type FarmPotView,type FarmTeaView,type FarmView} from '@cziu/shared';
import {farmPotArt,farmPotFrontArt,farmTeaArt,FARM_GARDEN_ART} from '../art/farmGardenArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';
import {farmObjectBounds} from './farmObjectBounds';

type Entity={kind:'pot';data:FarmPotView}|{kind:'tea';data:FarmTeaView};
type Sprite={entity:Entity;body:Phaser.GameObjects.Image;plant:Phaser.GameObjects.Image;rim:Phaser.GameObjects.Image;ready:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text;plantTexture:string};
type Inspection={id:string;c:number;r:number}|null;
type Preview={c:number;r:number;kind:'pot'|'tea';move?:FarmPlanterMoveIntent}|null;
const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
export class FarmGardenLayer{
  private view:FarmView|null=null;
  private readonly entries=new Map<string,Sprite>();
  private readonly keys=new Set<string>();
  private readonly hitMasks=new Map<string,{width:number;height:number;top:number;alpha:Uint8ClampedArray}>();
  private readonly preview:Phaser.GameObjects.Graphics;
  private readonly ghost:Phaser.GameObjects.Image;
  private readonly ghostPlant:Phaser.GameObjects.Image;
  private readonly ghostRim:Phaser.GameObjects.Image;
  private readonly landing:Phaser.GameObjects.Graphics;
  private readonly hint:Phaser.GameObjects.Text;
  private offset=0;
  private inspection:Inspection=null;
  private blocker:ReturnType<typeof farmSceneBlocker>|null=null;
  private previewState:{valid:boolean;kind:string;c:number;r:number}|null=null;
  private landings:{c:number;r:number;at:number}[]=[];
  constructor(private readonly scene:Phaser.Scene){
    for(const wet of [false,true])for(const fertilizer of [null,...Object.keys(FARM_FERTILIZERS) as FarmFertilizerKind[]])this.texture(`farm_pot_${wet?'wet':'dry'}_${fertilizer??'none'}`,farmPotArt(wet,fertilizer));
    this.texture('farm_pot_rim',farmPotFrontArt());
    for(let stage=0;stage<=4;stage++)for(const leaves of [false,true])this.texture(`farm_tea_${stage}_${leaves?'leaf':'bare'}`,farmTeaArt(stage,leaves));
    this.preview=scene.add.graphics().setDepth(-417).setVisible(false);
    this.ghost=scene.add.image(0,0,'farm_pot_dry_none').setOrigin(.5,31/32).setAlpha(.65).setName('light').setVisible(false);
    this.ghostPlant=scene.add.image(0,0,'farm_tea_0_bare').setOrigin(.5,59/64).setAlpha(.6).setName('light').setVisible(false);
    this.ghostRim=scene.add.image(0,0,'farm_pot_rim').setOrigin(.5,31/32).setAlpha(.6).setName('light').setVisible(false);
    this.landing=scene.add.graphics().setDepth(1e5-8);
    this.hint=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0be',stroke:'#4a3825',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }
  private texture(key:string,source:HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,source);this.keys.add(key);}return key;}
  private itemKey(item:string){const key=`farm_garden_item_${item}`;if(this.scene.textures.exists(key))return key;const source=farmItemCanvas(item);return source?this.texture(key,source):null;}
  private mask(image:Phaser.GameObjects.Image){
    const key=image.texture.key;let mask=this.hitMasks.get(key);if(mask)return mask;
    const source=image.texture.getSourceImage() as HTMLImageElement|HTMLCanvasElement,canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d',{willReadFrequently:true})!;c.drawImage(source,0,0);const alpha=c.getImageData(0,0,canvas.width,canvas.height).data;let top=canvas.height;
    for(let y=0;y<canvas.height&&top===canvas.height;y++)for(let x=0;x<canvas.width;x++)if(alpha[(y*canvas.width+x)*4+3]>30){top=y;break;}
    mask={width:canvas.width,height:canvas.height,top,alpha};this.hitMasks.set(key,mask);return mask;
  }
  setView(view:FarmView|null){
    if(!view||view.owner!==this.view?.owner||view.space!==this.view?.space){this.landings=[];this.landing.clear();}
    this.view=view;this.offset=view?view.now-Date.now():0;this.blocker=view?farmSceneBlocker(view):null;
    const entities:Entity[]=[...(view?.pots??[]).map(data=>({kind:'pot' as const,data})),...(view?.tea??[]).filter(t=>!t.potId).map(data=>({kind:'tea' as const,data}))],ids=new Set(entities.map(e=>e.data.id));
    for(const[id,sprite]of this.entries)if(!ids.has(id)){this.drop(sprite);this.entries.delete(id);}
    for(const entity of entities){const old=this.entries.get(entity.data.id);if(old){old.entity=entity;continue;}
      const body=this.scene.add.image(0,0,'farm_pot_dry_none').setOrigin(.5,31/32),plant=this.scene.add.image(0,0,'farm_tea_0_bare').setOrigin(.5,59/64),rim=this.scene.add.image(0,0,'farm_pot_rim').setOrigin(.5,31/32),ready=this.scene.add.image(0,0,'__WHITE').setVisible(false);
      const label=this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0be',stroke:'#4a3825',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      for(const image of [body,plant,rim])image.setName(view?.space==='greenhouse'?'in':'');this.entries.set(entity.data.id,{entity,body,plant,rim,ready,label,plantTexture:''});
    }
    this.preview.clear();this.previewState=null;this.ghost.setVisible(false);this.ghostPlant.setVisible(false);this.ghostRim.setVisible(false);this.hint.setVisible(false);
  }
  setInspection(value:Inspection){this.inspection=value;}
  at(c:number,r:number){return [...this.entries.values()].find(s=>s.entity.data.c===c&&s.entity.data.r===r)?.entity??null;}
  bounds(c:number,r:number){const e=this.at(c,r),o=e?this.entries.get(e.data.id):null;return o?farmObjectBounds(o.body,o.plant,o.rim,o.ready):null;}
  pick(X:number,Y:number):Entity|null{return this.pickHit(X,Y)?.entity??null;}
  pickHit(X:number,Y:number):{entity:Entity;depth:number}|null{
    const opaque=(image:Phaser.GameObjects.Image)=>{
      if(!image.visible)return false;const x=Math.floor(X-image.x+image.displayOriginX),y=Math.floor(Y-image.y+image.displayOriginY),key=image.texture.key;
      if(x<0||y<0||x>=image.width||y>=image.height)return false;
      const mask=this.hitMasks.get(key)??this.mask(image);
      return mask.alpha[(y*mask.width+x)*4+3]>30;
    };
    const hits=[...this.entries.values()].map(s=>({entity:s.entity,depth:Math.max(...[s.body,s.plant,s.rim].map(image=>opaque(image)?image.depth:-Infinity))})).filter(hit=>Number.isFinite(hit.depth));
    hits.sort((a,b)=>b.depth-a.depth);return hits[0]??null;
  }
  nearest(x:number,y:number,radius=3){return [...this.entries.values()].map(s=>s.entity).filter(e=>{const p=farmCellCenter(e.data.c,e.data.r);return Math.hypot(p.x-x,p.y-y)<radius;}).sort((a,b)=>{const p=farmCellCenter(a.data.c,a.data.r),q=farmCellCenter(b.data.c,b.data.r);return Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y);})[0]??null;}
  private display(entity:Entity,now:number,space=this.view?.space??'field'){
    const pot=entity.kind==='pot'?entity.data:null,tea=entity.kind==='tea'?entity.data:entity.data.tea,plot=pot?.crop,crop=plot?.crop?FARM_PLANT_BY_ID[plot.crop]:undefined,stage=plot?farmStage(plot,now):0;
    const mature=stage===4,leaves=(tea?.leafCount??0)>0,regrowing=!!plot?.harvestCount&&!!crop?.regrowMinutes&&stage<4&&!plot?.witheredAt;
    const season=space==='greenhouse'?'summer':this.view?.calendar?.season??'spring';
    const plant=tea?`farm_tea_${tea.stage}_${leaves?'leaf':'bare'}`:crop?`farm_crop_${crop.id}_${stage}${regrowing?'_regrowing':crop.id==='fiber'&&stage<5?'_'+season:''}`:'';
    const name=tea?'茶丛':crop?crop.name+'盆栽':'种植花盆';
    const needsWater=farmPlantRequiresWater(crop,{space:this.view?.space??'field',medium:'pot',c:entity.data.c,r:entity.data.r});
    const status=tea?leaves?`嫩叶 ${tea.leafCount} · ${this.view?.mine?'点击采叶':'主人可采'}`:tea.status==='growing'?`成株还需 ${Math.max(1,Math.ceil((tea.matureAt-now)/60000))} 分钟`:'休养中 · 季末产叶':plot?.witheredAt?'已枯萎 · 镰刀清理':mature?!this.view?.mine&&crop?.visitorHarvest===false?crop.waterRequirement==='none'?'成熟材料 · 主人收割':crop.wild?'野生小收成 · 留给主人':'单份收成 · 留给主人':crop?.harvestMethod==='scythe'?'成熟 · 镰刀收割':'成熟 · 收获篮采摘':crop?(!needsWater?'免浇生长':farmSoilWet(pot!,now)?'生长中':'需要浇水'):'可直接种植';
    return {pot,tea,plot,plant,name,status,ready:leaves?'farm_tea_leaf':mature?crop?.item??null:null};
  }
  update(now:number,pos:{x:number;y:number},aim:Preview,tint=0xffffff){
    now+=this.offset;this.preview.clear();this.ghost.setVisible(false);this.ghostPlant.setVisible(false);this.ghostRim.setVisible(false);this.hint.setVisible(false);this.previewState=null;if(!this.view)return;
    const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom,closest=this.nearest(pos.x,pos.y,6)?.data.id;
    for(const s of this.entries.values()){
      const e=s.entity,p=farmCellCenter(e.data.c,e.data.r),d=this.display(e,now),on=p.x*S>v.x-32&&p.x*S<v.right+32&&p.y*S>v.y&&p.y*S-85<v.bottom;
      s.body.setPosition(p.x*S,p.y*S).setDepth(p.y*S).setVisible(on&&e.kind==='pot');s.rim.setPosition(p.x*S,p.y*S).setDepth(p.y*S+.2).setVisible(on&&e.kind==='pot');
      if(d.pot)s.body.setTexture(`farm_pot_${farmSoilWet(d.pot,now)?'wet':'dry'}_${d.pot.fertilizer??'none'}`);
      s.plant.setVisible(on&&!!d.plant);if(d.plant){if(s.plantTexture!==d.plant){s.plant.setTexture(d.plant);s.plantTexture=d.plant;}s.plant.setPosition(p.x*S,p.y*S-(d.pot?FARM_GARDEN_ART.plantLift:0)).setDepth(p.y*S+.1);}
      const obscures=Math.abs(pos.x*S-p.x*S)<21&&pos.y*S<p.y*S+2&&pos.y*S>p.y*S-(d.pot?63:46);s.plant.setAlpha(obscures?.45:1);
      const visualTop=d.plant?s.plant.y-s.plant.displayOriginY+this.mask(s.plant).top:s.body.y-s.body.displayOriginY+this.mask(s.body).top;
      const key=d.ready?this.itemKey(d.ready):null;s.ready.setVisible(on&&!!key);if(key)s.ready.setTexture(key).setPosition(p.x*S+18,visualTop-4+Math.sin(now/280)*1.3).setScale(.7).setDepth(p.y*S+.3).setName(this.view.space==='greenhouse'?'in':'');
      s.label.setVisible(on&&e.data.id===closest&&e.data.id!==this.inspection?.id&&e.data.id!==aim?.move?.sourceId).setText(d.name+'\n'+d.status).setPosition(p.x*S,visualTop-8/z).setScale(1/z);
    }
    this.landing.clear();this.landings=this.landings.filter(e=>performance.now()-e.at<360);
    for(const e of this.landings){const p=farmCellCenter(e.c,e.r),k=(performance.now()-e.at)/360;for(let n=0;n<4;n++)this.landing.fillStyle(n%2?0xb99560:0xe1c596,(1-k)*.7).fillRect(Math.round(p.x*S+(n-1.5)*(4+k*8)),Math.round(p.y*S+2-Math.sin(k*Math.PI)*5),2,2);}
    if(!aim)return;
    const p=farmCellCenter(aim.c,aim.r),intent=aim.move,moving:Entity|undefined=intent?(this.entries.get(intent.sourceId)?.entity??(intent.kind==='pot'?{kind:'pot',data:intent.pot}:{kind:'tea',data:intent.tea})):undefined;
    const teaPot=aim.kind==='tea'&&!moving?this.view.pots?.find(pot=>pot.c===aim.c&&pot.r===aim.r):undefined;
    if(teaPot){const valid=this.view.mine&&!teaPot.crop&&!teaPot.tea;this.previewState={valid,kind:'potted-tea',c:aim.c,r:aim.r};this.preview.setVisible(true).lineStyle(2,valid?0xe9d594:0xd27a67,.9).strokeRect(p.x*S-14,p.y*S-14,28,28);this.ghostPlant.setTexture('farm_tea_0_bare').setPosition(p.x*S,p.y*S-15).setDepth(p.y*S+.1).setTint(valid?tint:0xb77d76).setVisible(true);return;}
    const occupied=(list:readonly {id?:string;c:number;r:number}[])=>list.some(x=>x.id!==intent?.sourceId&&x.c===aim.c&&x.r===aim.r);
    const atPlot=this.view.plots.find(x=>x.c===aim.c&&x.r===aim.r),staticBlock=this.blocker?.circleBlocked(p.x,p.y,.3)??true;
    const targetNear=Math.hypot(p.x-pos.x,p.y-pos.y)<=5,samePlace=!!intent&&intent.fromSpace===(this.view.space??'field')&&intent.fromC===aim.c&&intent.fromR===aim.r;
    const reason=intent?(samePlace?'点另一处空地放下':farmPlanterMovePlacementProblem({...this.view,now},intent,aim.c,aim.r)):null;
    const overlapsActor=Math.abs(p.x-pos.x)<(aim.kind==='tea'?FARM_TEA_RULES.half:FARM_POT_RULES.half)+.3&&Math.abs(p.y-pos.y)<(aim.kind==='tea'?FARM_TEA_RULES.half:FARM_POT_RULES.half)+.3;
    const valid=!!this.view.mine&&targetNear&&!overlapsActor&&(intent?!reason&&!staticBlock:!farmDecorationOccupied(this.view,aim.c,aim.r)&&(aim.kind==='pot'?farmPotCellValid(aim.c,aim.r):farmTeaCellValid(aim.c,aim.r))&&!occupied(this.view.pots??[])&&!occupied(this.view.tea??[])&&!occupied(this.view.devices??[])&&!occupied(this.view.facilities??[])&&!occupied(this.view.trees??[])&&!occupied(this.view.woodTrees??[])&&!occupied(this.view.debris??[])&&!(aim.kind==='tea'?atPlot:atPlot?.crop)&&!staticBlock);
    this.previewState={valid,kind:aim.kind,c:aim.c,r:aim.r};this.preview.setVisible(true).lineStyle(2,valid?0xe9d594:0xd27a67,.9).strokeRect(p.x*S-15,p.y*S-15,30,30);
    const display=moving?this.display(moving,now,intent?.fromSpace):null,colour=valid?tint:0xb77d76;
    if(aim.kind==='pot'){this.ghost.setTexture(display?.pot?`farm_pot_${farmSoilWet(display.pot,now)?'wet':'dry'}_${display.pot.fertilizer??'none'}`:'farm_pot_dry_none').setPosition(p.x*S,p.y*S).setDepth(p.y*S).setTint(colour).setVisible(true);this.ghostRim.setPosition(p.x*S,p.y*S).setDepth(p.y*S+.2).setTint(colour).setVisible(true);}
    const plant=display?.plant||(aim.kind==='tea'?'farm_tea_0_bare':null);if(plant)this.ghostPlant.setTexture(plant).setPosition(p.x*S,p.y*S-(aim.kind==='pot'?15:0)).setDepth(p.y*S+.1).setTint(colour).setVisible(true);
    if(moving){
      const camera=this.scene.cameras.main,v=camera.worldView,margin=8/z,object=this.ghostPlant.visible?this.ghostPlant:this.ghost,top=object.y-object.displayOriginY+this.mask(object).top;
      this.hint.setWordWrapWidth(Math.max(120,Math.min(240,v.width*z-16))).setText(reason??(!targetNear?'走近目标位置':valid?'点这里放下 · 保留植株':'这里无法摆放')).setScale(1/z).setVisible(true);
      const half=this.hint.displayWidth/2;this.hint.setPosition(Math.max(v.left+half+margin,Math.min(v.right-half-margin,p.x*S)),Math.max(v.top+this.hint.displayHeight+margin,top-8/z));
      avoidMoveHintClock(this.scene,this.hint);
    }
  }
  placed(c:number,r:number){this.hit(c,r);this.landings.push({c,r,at:performance.now()});}
  hit(c:number,r:number){const s=[...this.entries.values()].find(s=>s.entity.data.c===c&&s.entity.data.r===r);if(!s)return;this.scene.tweens.killTweensOf(s.plant);s.plant.setAngle(-3);this.scene.tweens.add({targets:s.plant,angle:0,duration:230,ease:'Sine.easeOut'});}
  inspect(){return {active:!!this.view,entities:[...this.entries.values()].map(s=>({id:s.entity.data.id,kind:s.entity.kind,c:s.entity.data.c,r:s.entity.data.r,plant:s.plantTexture,bodyVisible:s.body.visible,plantVisible:s.plant.visible,plantAlpha:s.plant.alpha,label:s.label.text,ready:s.ready.visible})),preview:this.previewState,ghost:this.ghost.visible?this.ghost.texture.key:null,ghostPlant:this.ghostPlant.visible?this.ghostPlant.texture.key:null,ghostRim:this.ghostRim.visible,hint:this.hint.visible?this.hint.text:null,landings:this.landings.length};}
  private drop(s:Sprite){this.scene.tweens.killTweensOf(s.plant);for(const e of [s.body,s.plant,s.rim,s.ready,s.label])e.destroy();}
  destroy(){for(const s of this.entries.values())this.drop(s);this.entries.clear();this.hitMasks.clear();this.preview.destroy();this.ghost.destroy();this.ghostPlant.destroy();this.ghostRim.destroy();this.landing.destroy();this.landings=[];this.hint.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);}
}
