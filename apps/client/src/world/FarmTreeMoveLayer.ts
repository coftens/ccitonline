import Phaser from 'phaser';
import {farmTreeMovePlacementProblem,farmCellCenter,farmCalendar,farmWoodGrowth,farmWoodStage,FARM_FRUIT_TREES,FARM_WOOD_TREES,type FarmTreeMoveIntent,type FarmView} from '@cziu/shared';
import {farmFruitTreeArt,farmFruitAnchors} from '../art/farmFruitTreeArt';
import {farmWoodTreeArt,farmTapperArt} from '../art/farmWoodlandArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
/** Preview only: the old tree remains rendered until an authoritative move snapshot arrives. */
export class FarmTreeMoveLayer {
 private readonly ghost:Phaser.GameObjects.Image;
 private readonly tapper:Phaser.GameObjects.Image;
 private readonly fruits:Phaser.GameObjects.Image[]=[];
 private readonly cells:Phaser.GameObjects.Graphics;
 private readonly label:Phaser.GameObjects.Text;
 private readonly keys=new Set<string>();
 private shown:{id:string;c:number;r:number;valid:boolean;reason:string|null}|null=null;
 constructor(private readonly scene:Phaser.Scene){
  this.ghost=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58);
  this.tapper=scene.add.image(0,0,'__WHITE').setVisible(false).setAlpha(.58).setOrigin(.5,1);
  for(let n=0;n<3;n++)this.fruits.push(scene.add.image(0,0,'__WHITE').setVisible(false).setScale(.65).setAlpha(.58));
  this.cells=scene.add.graphics().setDepth(-415);this.label=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#3d4827',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(id:string,draw:()=>HTMLCanvasElement){const key=`farm_tree_move_${id}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,draw());this.keys.add(key);}return key;}
 update(view:FarmView|null,intent:FarmTreeMoveIntent|null,aim:{c:number;r:number}|null,pos:{x:number;y:number},now:number){
  this.ghost.setVisible(false);this.tapper.setVisible(false);this.label.setVisible(false);this.fruits.forEach(f=>f.setVisible(false));this.cells.clear();this.shown=null;if(!view?.mine||!intent||!aim||now>=intent.expiresAt)return;
  const at=farmCellCenter(aim.c,aim.r),reason=farmTreeMovePlacementProblem(view,intent,aim.c,aim.r),valid=!reason&&Math.hypot(at.x-pos.x,at.y-pos.y)<=5,color=valid?0xffffff:0xca8b7c,season=view.space==='greenhouse'?'summer':farmCalendar(now).season;let key:string,height=96;
  if(intent.kind==='wood'){
   const tree=view.woodTrees?.find(t=>t.id===intent.sourceId)??intent.wood,stage=farmWoodStage(farmWoodGrowth(tree,now),tree.kind),variant=tree.variant??1;
   key=this.texture(`wood_${tree.kind}_${stage}_${season}_${tree.fertilized}_${variant}`,()=>farmWoodTreeArt(tree.kind,stage,season,tree.fertilized,variant));this.ghost.setOrigin(.5,95/96);
   if(tree.tapper){const kind=tree.tapper.kind,tapperKey=this.texture(`tapper_${kind}`,()=>farmTapperArt(kind));this.tapper.setTexture(tapperKey).setPosition(at.x*S,at.y*S).setDepth(at.y*S+5).setTint(color).setVisible(true);}
   height=[8,16,20,32,96][stage];
  }else{
   const tree=view.trees?.find(t=>t.id===intent.sourceId)??intent.fruit,stage=tree.stage;key=this.texture(`fruit_${tree.kind}_${stage}_${season}`,()=>farmFruitTreeArt(tree.kind,stage,season));this.ghost.setOrigin(.5,1);height=[16,20,28,38,80][stage];
   const item=FARM_FRUIT_TREES[tree.kind].fruit,fruitKey=this.texture(item,()=>farmItemCanvas(item)!);this.fruits.forEach((image,index)=>{const[dx,dy]=farmFruitAnchors(tree.kind)[index];image.setTexture(fruitKey).setPosition(at.x*S+dx,at.y*S+4+dy).setDepth(at.y*S+5).setTint(color).setVisible(index<tree.fruitCount);});
  }
  this.ghost.setTexture(key).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4).setTint(color).setVisible(true).setName(view.space==='greenhouse'?'in':'');
  const name=intent.kind==='wood'?FARM_WOOD_TREES[intent.wood.kind].name:FARM_FRUIT_TREES[intent.fruit.kind].treeName;
  this.cells.lineStyle(1,valid?0xd4dda5:0xd38c73,.9).strokeRect(at.x*S-15,at.y*S-15,30,30);
  this.label.setText(reason??(valid?`${name} · 点此移植`:'走近一点再放下')).setScale(1/this.scene.cameras.main.zoom).setPosition(at.x*S,at.y*S+4-height-7/this.scene.cameras.main.zoom).setVisible(true);this.shown={id:intent.id,c:aim.c,r:aim.r,valid,reason};
 }
 inspect(){return{preview:this.shown,ghost:this.ghost.visible,tapper:this.tapper.visible,fruits:this.fruits.filter(f=>f.visible).length,label:this.label.visible?this.label.text:null};}
 destroy(){this.ghost.destroy();this.tapper.destroy();this.fruits.forEach(f=>f.destroy());this.cells.destroy();this.label.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
