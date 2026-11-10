import Phaser from 'phaser';
import { FARM_FRUIT_TREES,FARM_ORCHARD_RULES,FARM_SEASON_NAMES,farmCellCenter,farmCalendar,farmTreeClearanceCells,farmTreeCellValid,farmTreePlacementProblem,
  type FarmFruitKind,type FarmFruitTree,type FarmView,type FarmSeason } from '@cziu/shared';
import { farmFruitTreeArt,farmFruitTreeHeight,farmFruitAnchors } from '../art/farmFruitTreeArt';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture,removeStaticTexture } from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
type Cell={c:number;r:number};
type OrchardAim=Cell&{kind:FarmFruitKind};
interface TreeObject {tree:FarmFruitTree;image:Phaser.GameObjects.Image;fruit:Phaser.GameObjects.Image[];label:Phaser.GameObjects.Text;stage:number;season:FarmSeason}

/** Personal fruit trees retain a one-cell trunk; canopies, labels and fruit do not add collision. */
export class FarmOrchardLayer {
  private view:FarmView|null=null;
  private readonly objects=new Map<string,TreeObject>();
  private readonly keys=new Set<string>();
  private readonly preview:Phaser.GameObjects.Graphics;
  private readonly ghost:Phaser.GameObjects.Image;
  private readonly hits=new Map<string,number>();
  private inspection:Cell|null=null;
  private serverOffset=0;
  private previewInfo:{valid:boolean;reason:string|null;cells:number}|null=null;
  private destroyed=false;

  constructor(private readonly scene:Phaser.Scene){
    for(const kind of Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[]){
      for(let stage=0;stage<4;stage++)this.addTexture(`farm_tree_${kind}_${stage}`,farmFruitTreeArt(kind,stage));
      for(const season of ['spring','summer','autumn','winter'] as const)this.addTexture(`farm_tree_${kind}_4_${season}`,farmFruitTreeArt(kind,4,season));
      const fruit=farmItemCanvas(FARM_FRUIT_TREES[kind].fruit);if(fruit)this.addTexture(`farm_tree_fruit_${kind}`,fruit);
    }
    this.preview=scene.add.graphics().setDepth(-416).setVisible(false);
    this.ghost=scene.add.image(0,0,'farm_tree_apricot_0').setOrigin(.5,1).setAlpha(.6).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }
  private addTexture(key:string,cv:HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,cv);this.keys.add(key);}}
  private removeObject(o:TreeObject){o.image.destroy();o.label.destroy();for(const fruit of o.fruit)fruit.destroy();}
  setView(view:FarmView|null){
    if(this.destroyed)return;
    if(this.view?.owner!==view?.owner||this.view?.space!==view?.space){this.hits.clear();this.inspection=null;}
    this.view=view;if(view)this.serverOffset=view.now-Date.now();
    const trees=view?.trees??[],ids=new Set(trees.map(t=>t.id));
    for(const [id,o]of this.objects)if(!ids.has(id)){this.removeObject(o);this.objects.delete(id);this.hits.delete(id);}
    for(const tree of trees){
      const old=this.objects.get(tree.id);if(old){old.tree=tree;continue;}
      const p=farmCellCenter(tree.c,tree.r),image=this.scene.add.image(p.x*S,p.y*S+4,`farm_tree_${tree.kind}_0`).setOrigin(.5,1).setDepth(p.y*S+4).setVisible(false);
      const fruit=farmFruitAnchors(tree.kind).map(()=>this.scene.add.image(0,0,`farm_tree_fruit_${tree.kind}`).setScale(.65).setDepth(p.y*S+5).setVisible(false));
      const label=this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#3d4827',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      this.objects.set(tree.id,{tree,image,fruit,label,stage:-1,season:'spring'});
    }
    this.preview.clear().setVisible(false);this.ghost.setVisible(false);this.previewInfo=null;
  }
  setInspection(cell:Cell|null){this.inspection=cell?{...cell}:null;}
  at(c:number,r:number){return this.view?.trees?.find(t=>t.c===c&&t.r===r);}
  bounds(c:number,r:number){const tree=this.at(c,r),o=tree?this.objects.get(tree.id):null;if(!o)return null;const b=farmObjectBounds(o.image,...o.fruit);if(b)b.top=Math.max(b.top,o.image.y-farmFruitTreeHeight(Math.max(0,o.stage)));return b;}
  nearest(x:number,y:number,radius=3){return this.view?.trees?.filter(t=>{const p=farmCellCenter(t.c,t.r);return Math.hypot(p.x-x,p.y-y)<radius;}).sort((a,b)=>{const p=farmCellCenter(a.c,a.r),q=farmCellCenter(b.c,b.r);return Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y);})[0];}
  /** Target stays within the root cell, so the crown never steals taps on neighbouring soil. */
  pick(X:number,Y:number):FarmFruitTree|null{
    let best:TreeObject|undefined,score=Infinity;
    for(const o of this.objects.values()){
      if(!o.image.visible)continue;const dx=X-o.image.x,dy=Y-o.image.y;
      if(Math.abs(dx)>14||dy>8||dy< -Math.min(20,farmFruitTreeHeight(o.stage)))continue;
      const d=Math.abs(dx)+Math.abs(dy+10)*.3;if(d<score){score=d;best=o;}
    }
    return best?.tree??null;
  }
  hit(c:number,r:number){const tree=this.at(c,r);if(tree)this.hits.set(tree.id,performance.now());}
  update(now:number,pos:{x:number;y:number},aim:OrchardAim|null){
    if(this.destroyed)return;this.preview.clear().setVisible(false);this.ghost.setVisible(false);this.previewInfo=null;if(!this.view)return;
    const serverNow=now+this.serverOffset,inside=this.view.space==='greenhouse',v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom;
    for(const [id,o]of this.objects){
      const tree=o.tree,p=farmCellCenter(tree.c,tree.r),spec=FARM_FRUIT_TREES[tree.kind],rootX=p.x*S,rootY=p.y*S+4;
      const growth=Math.min(FARM_ORCHARD_RULES.matureMs,tree.growthMs+(tree.status==='growing'&&!tree.blocked?Math.max(0,serverNow-this.view.now)*(tree.growthRate??1):0));
      const stage=tree.stage===4?4:Math.min(3,Math.floor(growth/FARM_ORCHARD_RULES.matureMs*4)),season=inside?'summer':farmCalendar(serverNow).season;
      const key=`farm_tree_${tree.kind}_${stage}${stage===4?'_'+season:''}`;
      if(o.stage!==stage||o.season!==season){o.image.setTexture(key);o.stage=stage;o.season=season;}
      const on=rootX+24>v.x&&rootX-24<v.right&&rootY>v.y&&rootY-farmFruitTreeHeight(stage)<v.bottom;
      const hit=this.hits.get(id),age=hit===undefined?Infinity:performance.now()-hit;
      if(age>=480)this.hits.delete(id);
      const shake=age<480?Math.sin(age/44)*Math.exp(-age/155)*.025:0;
      const behind=stage>=2&&pos.y*S<rootY&&pos.y*S>rootY-farmFruitTreeHeight(stage)&&Math.abs(pos.x*S-rootX)<22,alpha=behind?.55:1;
      o.image.setVisible(on).setPosition(rootX,rootY).setDepth(rootY).setRotation(shake).setAlpha(alpha).setName(inside?'in':'');
      o.fruit.forEach((fruit,index)=>{
        const [dx,dy]=farmFruitAnchors(tree.kind)[index];fruit.setVisible(on&&stage===4&&index<tree.fruitCount).setPosition(Math.round(rootX+dx-dy*shake),Math.round(rootY+dy)).setDepth(rootY+1).setAlpha(alpha).setName(inside?'in':'');
      });
      const near=Math.hypot(p.x-pos.x,p.y-pos.y)<7,inspected=this.inspection?.c===tree.c&&this.inspection.r===tree.r;
      const growing=stage<4,remaining=Math.ceil(Math.max(0,FARM_ORCHARD_RULES.matureMs-growth)/(tree.growthRate??1)/60000),fruitTime=Math.ceil(Math.max(0,(tree.nextFruitAt??serverNow)-serverNow)/60000);
      const status=growing?(tree.blocked?'周围需留空':remaining>0?`成长中 · ${remaining}分钟`:'即将长成'):tree.fruitCount?`${spec.name} × ${tree.fruitCount}`:!inside&&farmCalendar(serverNow).season!==spec.season?`${FARM_SEASON_NAMES[spec.season]}季结果`:fruitTime>0?`${fruitTime}分钟后结果`:'即将结果';
      o.label.setVisible(on&&near&&!inspected).setScale(1/z).setPosition(rootX,rootY-farmFruitTreeHeight(stage)-6/z).setText(`${spec.treeName}\n${status}`);
    }
    const checked=this.inspection?this.at(this.inspection.c,this.inspection.r):null;
    const area=aim??(checked&&checked.stage<4?checked:null);
    if(area){
      const cells=farmTreeClearanceCells(area.c,area.r),reason=aim?farmTreePlacementProblem(this.view,area.c,area.r):checked?.blocked?'幼树周围需要留空':null,valid=!reason;
      this.preview.setVisible(true);
      for(const [c,r]of cells){const p=farmCellCenter(c,r),center=c===area.c&&r===area.r;this.preview.fillStyle(valid?0x94bc7b:0xc58a74,center?.22:.1).fillRect(p.x*S-15,p.y*S-15,30,30);this.preview.lineStyle(center?2:1,valid?0xd9e7aa:0xe6ac91,center?.95:.55).strokeRect(p.x*S-15,p.y*S-15,30,30);}
      this.previewInfo={valid,reason,cells:cells.length};
    }
    if(aim&&farmTreeCellValid(aim.c,aim.r)){
      const p=farmCellCenter(aim.c,aim.r),valid=!farmTreePlacementProblem(this.view,aim.c,aim.r);
      this.ghost.setTexture(`farm_tree_${aim.kind}_0`).setPosition(p.x*S,p.y*S+4).setDepth(p.y*S+4).setTint(valid?0xffffff:0xcf8974).setVisible(true);
    }
  }
  inspect(){return {active:!!this.view,trees:[...this.objects.values()].map(o=>({id:o.tree.id,kind:o.tree.kind,c:o.tree.c,r:o.tree.r,stage:o.stage,texture:o.image.texture.key,x:o.image.x,y:o.image.y,alpha:o.image.alpha,rotation:o.image.rotation,visible:o.image.visible,fruitCount:o.tree.fruitCount,visibleFruit:o.fruit.filter(f=>f.visible).length,label:o.label.visible?o.label.text:null})),preview:this.previewInfo,ghostVisible:this.ghost.visible,textures:this.keys.size,hits:this.hits.size};}
  destroy(){if(this.destroyed)return;this.destroyed=true;for(const o of this.objects.values())this.removeObject(o);this.objects.clear();this.hits.clear();this.preview.destroy();this.ghost.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
