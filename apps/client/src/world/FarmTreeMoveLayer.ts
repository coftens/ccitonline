import Phaser from 'phaser';
import {farmTreeMovePlacementProblem,farmCellCenter,farmCalendar,FARM_FRUIT_TREES,FARM_WOOD_TREES,type FarmTreeMoveIntent,type FarmView} from '@cziu/shared';
import {farmFruitTreeArt,farmFruitTreeHeight,farmFruitAnchors} from '../art/farmFruitTreeArt';
import {farmWoodTreeArt,farmWoodTreeHeight,farmWoodMossArt,farmWoodArtMetrics,farmTapperArt} from '../art/farmWoodlandArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {farmWoodVisual} from './farmWoodVisual';
import {PX_PER_M as S} from '../art/ground';
import {avoidMoveHintClock} from './farmMoveHintPlacement';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
/** Preview only: the old tree remains rendered until an authoritative move snapshot arrives. */
export class FarmTreeMoveLayer {
 private readonly ghost:Phaser.GameObjects.Image;
 private readonly moss:Phaser.GameObjects.Image;
 private readonly product:Phaser.GameObjects.Image;
 private readonly tapper:Phaser.GameObjects.Image;
 private readonly fruits:Phaser.GameObjects.Image[]=[];
 private readonly cells:Phaser.GameObjects.Graphics;
 private readonly label:Phaser.GameObjects.Text;
 private readonly keys=new Set<string>();
 private shown:{id:string;c:number;r:number;valid:boolean;reason:string|null}|null=null;
 private destroyed=false;
 constructor(private readonly scene:Phaser.Scene){
  this.ghost=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58);
  this.moss=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58).setOrigin(.5,95/96);
  this.product=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58).setScale(.65);
  this.tapper=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58).setOrigin(.5,1);
  for(let n=0;n<3;n++)this.fruits.push(scene.add.image(0,0,'__WHITE').setVisible(false).setScale(.65).setAlpha(.58));
  this.cells=scene.add.graphics().setDepth(-415);this.label=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#3d4827',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(id:string,draw:()=>HTMLCanvasElement){const key=`farm_tree_move_${id}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,draw());this.keys.add(key);}return key;}
 private itemTexture(item:string){const key=`farm_tree_move_${item}`;if(this.scene.textures.exists(key))return key;const source=farmItemCanvas(item);return source?this.texture(item,()=>source):null;}
 update(view:FarmView|null,intent:FarmTreeMoveIntent|null,aim:{c:number;r:number}|null,pos:{x:number;y:number},now:number){
  if(this.destroyed)return;
  this.ghost.setVisible(false);this.moss.setVisible(false);this.product.setVisible(false);this.tapper.setVisible(false);this.label.setVisible(false);this.fruits.forEach(f=>f.setVisible(false));this.cells.clear();this.shown=null;if(!view?.mine||!intent||!aim||now>=intent.expiresAt)return;
  const at=farmCellCenter(aim.c,aim.r),samePlace=(view.space??'field')===intent.fromSpace&&aim.c===intent.fromC&&aim.r===intent.fromR,reason=samePlace?'选择另一处空地移植':farmTreeMovePlacementProblem(view,intent,aim.c,aim.r),valid=!reason&&Math.hypot(at.x-pos.x,at.y-pos.y)<=5,color=valid?0xffffff:0xca8b7c,season=view.space==='greenhouse'?'summer':farmCalendar(now).season;let key:string,height=96;
  if(intent.kind==='wood'){
   const tree=view.woodTrees?.find(t=>t.id===intent.sourceId)??intent.wood,visual=farmWoodVisual(tree,now,true),{stage,variant}=visual;
   key=this.texture(`wood_${tree.kind}_${stage}_${season}_${tree.fertilized}_${variant}`,()=>farmWoodTreeArt(tree.kind,stage,season,tree.fertilized,variant));this.ghost.setOrigin(.5,95/96);
   if(visual.moss!=='none'){const mossKey=this.texture(`moss_${tree.kind}_${variant}_${Number(visual.mossReady)}`,()=>farmWoodMossArt(tree.kind,stage,variant,visual.mossReady));this.moss.setTexture(mossKey).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4.2).setTint(color).setVisible(true);}
   if(visual.tapper){const kind=visual.tapper.kind,tapperKey=this.texture(`tapper_${kind}`,()=>farmTapperArt(kind)),metrics=farmWoodArtMetrics(tree.kind,variant);this.tapper.setTexture(tapperKey).setPosition(at.x*S+metrics.tapper.centerX-metrics.root.x,at.y*S+4+metrics.tapper.bottomY-metrics.root.y).setDepth(at.y*S+5).setTint(color).setVisible(true);}
   if(visual.product){const product=this.itemTexture(visual.product.item);if(product)this.product.setTexture(product).setPosition(at.x*S+14,at.y*S-29).setDepth(at.y*S+6).setTint(color).setVisible(true);}
   height=farmWoodTreeHeight(stage,tree.kind,variant);
  }else{
   const tree=view.trees?.find(t=>t.id===intent.sourceId)??intent.fruit,stage=tree.stage;key=this.texture(`fruit_${tree.kind}_${stage}_${season}`,()=>farmFruitTreeArt(tree.kind,stage,season));this.ghost.setOrigin(.5,1);height=farmFruitTreeHeight(stage);
   const fruitKey=this.itemTexture(FARM_FRUIT_TREES[tree.kind].fruit);if(fruitKey)this.fruits.forEach((image,index)=>{const[dx,dy]=farmFruitAnchors(tree.kind)[index];image.setTexture(fruitKey).setPosition(at.x*S+dx,at.y*S+4+dy).setDepth(at.y*S+5).setTint(color).setVisible(index<tree.fruitCount).setName(view.space==='greenhouse'?'in':'');});
  }
  this.ghost.setTexture(key).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4).setTint(color).setVisible(true).setName(view.space==='greenhouse'?'in':'');
  const name=intent.kind==='wood'?FARM_WOOD_TREES[intent.wood.kind].name:FARM_FRUIT_TREES[intent.fruit.kind].treeName;
  this.cells.lineStyle(1,valid?0xd4dda5:0xd38c73,.9).strokeRect(at.x*S-15,at.y*S-15,30,30);
  const camera=this.scene.cameras.main,z=camera.zoom,screen=camera.worldView,margin=8/z;
  this.label.setWordWrapWidth(Math.max(120,Math.min(240,screen.width*z-16))).setText(reason??(valid?`${name} · 点此移植`:'走近一点再放下')).setScale(1/z).setVisible(true);
  const half=this.label.displayWidth/2;this.label.setPosition(Math.max(screen.x+half+margin,Math.min(screen.right-half-margin,at.x*S)),Math.max(screen.y+this.label.displayHeight+margin,at.y*S+4-height-7/z));
  avoidMoveHintClock(this.scene,this.label);
  this.shown={id:intent.id,c:aim.c,r:aim.r,valid,reason};
 }
 inspect(){return{preview:this.shown,ghost:this.ghost.visible,texture:this.ghost.visible?this.ghost.texture.key:null,moss:this.moss.visible?this.moss.texture.key:null,product:this.product.visible?this.product.texture.key:null,tapper:this.tapper.visible,tapperPosition:this.tapper.visible?{x:this.tapper.x,y:this.tapper.y}:null,fruits:this.fruits.filter(f=>f.visible).length,label:this.label.visible?this.label.text:null};}
 destroy(){if(this.destroyed)return;this.destroyed=true;this.ghost.destroy();this.moss.destroy();this.product.destroy();this.tapper.destroy();this.fruits.forEach(f=>f.destroy());this.cells.destroy();this.label.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
