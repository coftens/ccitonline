import Phaser from 'phaser';
import {FARM_WOOD_TREES,FARM_WOODLAND_RULES,ITEM_BY_ID,farmWoodGrowth,farmWoodStage,farmWoodPlacementProblem,farmCalendar,farmCellCenter,farmTreeClearanceCells,type FarmWoodTree,type FarmWoodKind,type FarmView,type FarmTapperKind,type FarmSeason} from '@cziu/shared';
import {farmWoodTreeArt,farmWoodTreeHeight,farmTapperArt} from '../art/farmWoodlandArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
type ObjectView={tree:FarmWoodTree;image:Phaser.GameObjects.Image;tapper:Phaser.GameObjects.Image;product:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text};
type Aim={c:number;r:number;kind:FarmWoodKind}|null;
/** Fixed root footprints, native seasonal crowns and owner-only production detail. */
export class FarmWoodlandLayer{
 private view:FarmView|null=null;
 private readonly objects=new Map<string,ObjectView>();
 private readonly keys=new Set<string>();
 private readonly hits=new Map<string,number>();
 private readonly preview:Phaser.GameObjects.Graphics;
 private readonly ghost:Phaser.GameObjects.Image;
 private offset=0;
 private inspection:string|null=null;
 private previewInfo:{valid:boolean;reason:string|null}|null=null;
 constructor(private readonly scene:Phaser.Scene){
  for(const kind of Object.keys(FARM_WOOD_TREES) as FarmWoodKind[])for(const season of ['spring','summer','autumn','winter'] as FarmSeason[])for(let stage=0;stage<=4;stage++)for(const fed of stage===4?[false]:[false,true])this.texture(`farm_wood_${kind}_${season}_${stage}_${fed?1:0}`,farmWoodTreeArt(kind,stage,season,fed));
  for(const kind of ['normal','heavy'] as FarmTapperKind[])this.texture(`farm_wood_tapper_${kind}`,farmTapperArt(kind));
  this.preview=scene.add.graphics().setDepth(-416).setVisible(false);
  this.ghost=scene.add.image(0,0,'farm_wood_oak_summer_0_0').setOrigin(.5,95/96).setAlpha(.65).setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(key:string,source:HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,source);this.keys.add(key);}return key;}
 private itemKey(item:string){const key=`farm_wood_product_${item}`;if(this.scene.textures.exists(key))return key;const source=farmItemCanvas(item);return source?this.texture(key,source):null;}
 setView(view:FarmView|null){
  if(this.view?.owner!==view?.owner||this.view?.space!==view?.space){this.hits.clear();this.inspection=null;}
  this.view=view;this.offset=view?view.now-Date.now():0;const trees=view?.space==='greenhouse'?[]:view?.woodTrees??[],ids=new Set(trees.map(t=>t.id));
  for(const[id,o]of this.objects)if(!ids.has(id)){for(const part of [o.image,o.tapper,o.product,o.label])part.destroy();this.objects.delete(id);}
  for(const tree of trees){const o=this.objects.get(tree.id);if(o){o.tree=tree;continue;}
   const image=this.scene.add.image(0,0,'farm_wood_oak_summer_0_0').setOrigin(.5,95/96),tapper=this.scene.add.image(0,0,'farm_wood_tapper_normal').setOrigin(.5,1).setVisible(false),product=this.scene.add.image(0,0,'__WHITE').setVisible(false),label=this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff1c6',stroke:'#3d4827',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
   this.objects.set(tree.id,{tree,image,tapper,product,label});
  }this.preview.clear().setVisible(false);this.ghost.setVisible(false);
 }
 setInspection(id:string|null){this.inspection=id;}
 byId(id:string){return this.objects.get(id)?.tree;}
 at(c:number,r:number){return [...this.objects.values()].find(o=>o.tree.c===c&&o.tree.r===r)?.tree;}
 pickTapper(X:number,Y:number){return [...this.objects.values()].sort((a,b)=>b.tree.r-a.tree.r).find(o=>o.tapper.visible&&X>=o.tapper.x-6&&X<=o.tapper.x+6&&Y>=o.tapper.y-28&&Y<=o.tapper.y-3)?.tree??null;}
 pick(X:number,Y:number){return [...this.objects.values()].sort((a,b)=>b.tree.r-a.tree.r).find(o=>o.image.visible&&Math.abs(X-o.image.x)<=14&&Y<=o.image.y+7&&Y>=o.image.y-22)?.tree??null;}
 nearest(x:number,y:number,radius=3){return [...this.objects.values()].map(o=>o.tree).map(t=>({t,p:farmCellCenter(t.c,t.r)})).filter(o=>Math.hypot(o.p.x-x,o.p.y-y)<radius).sort((a,b)=>Math.hypot(a.p.x-x,a.p.y-y)-Math.hypot(b.p.x-x,b.p.y-y))[0]?.t;}
 hit(id:string){if(this.objects.has(id))this.hits.set(id,performance.now());}
 update(now:number,pos:{x:number;y:number},aim:Aim){
  this.preview.clear().setVisible(false);this.ghost.setVisible(false);this.previewInfo=null;if(!this.view)return;now+=this.offset;
  const camera=this.scene.cameras.main,v=camera.worldView,z=camera.zoom,season=farmCalendar(now).season,near=this.nearest(pos.x,pos.y,7)?.id;
  for(const[id,o]of this.objects){
   const t=o.tree,p=farmCellCenter(t.c,t.r),growth=farmWoodGrowth(t,now),stage=t.matureAt?4:farmWoodStage(growth),rootX=p.x*S,rootY=p.y*S+4,height=farmWoodTreeHeight(stage),on=rootX+26>v.x&&rootX-26<v.right&&rootY>v.y&&rootY-height<v.bottom;
   const fed=t.fertilized&&stage<4,key=`farm_wood_${t.kind}_${season}_${stage}_${fed?1:0}`,age=performance.now()-(this.hits.get(id)??-Infinity),shake=age>=0&&age<520?Math.sin(age/43)*Math.exp(-age/170)*.028:0;if(age>=520)this.hits.delete(id);
   const behind=stage>=2&&Math.abs(pos.x*S-rootX)<23&&pos.y*S<rootY&&pos.y*S>rootY-height,alpha=behind?.45:1;
   o.image.setTexture(key).setPosition(rootX,rootY).setDepth(rootY).setRotation(shake).setAlpha(alpha).setVisible(on);
   const job=t.tapper,appearance=job?{kind:job.kind,ready:job.readyAt<=now}:t.tapperAppearance;
   o.tapper.setVisible(on&&!!appearance);if(appearance)o.tapper.setTexture(`farm_wood_tapper_${appearance.kind}`).setPosition(rootX,rootY-4).setDepth(rootY+1).setAlpha(behind?.7:1);
   const productKey=job&&job.readyAt<=now?this.itemKey(job.output):null;o.product.setVisible(on&&!!productKey);if(productKey)o.product.setTexture(productKey).setPosition(rootX+14,rootY-33+Math.sin(now/240)*1.4).setScale(.65).setDepth(rootY+2);
   const left=Math.max(0,(FARM_WOODLAND_RULES.growthMs-growth)/(t.fertilized?2:1)),cool=Math.max(0,(t.materialReadyAt??0)-now);
   const status=stage<4?t.blocked?'周围需留空':`${Math.max(1,Math.ceil(left/60000))}分钟后长成${fed?' · 已施肥':''}`:job?job.readyAt<=now?'点采集器领取':`${ITEM_BY_ID[job.output]?.name??'产物'} · ${Math.max(1,Math.ceil((job.readyAt-now)/60000))}分钟`:appearance?'已挂采集器':!this.view.mine?'主人的林木':cool?`${Math.ceil(cool/60000)}分钟后可修枝`:(t.pruneProgress??0)>0?`修枝 ${t.pruneProgress}/${FARM_WOODLAND_RULES.work}`:'斧头修枝 · 可挂采集器';
   o.label.setVisible(on&&near===id&&this.inspection!==id).setScale(1/z).setPosition(rootX,rootY-height-6/z).setText(`${FARM_WOOD_TREES[t.kind].name}\n${status}`);
  }
  if(aim){const at=farmCellCenter(aim.c,aim.r),reason=farmWoodPlacementProblem(this.view,aim.c,aim.r),valid=this.view.mine&&!reason&&Math.hypot(at.x-pos.x,at.y-pos.y)<=FARM_WOODLAND_RULES.reach;this.previewInfo={valid,reason};this.preview.setVisible(true);
   for(const[c,r]of farmTreeClearanceCells(aim.c,aim.r)){const p=farmCellCenter(c,r);this.preview.fillStyle(valid?0x92b575:0xc08970,.12).fillRect(p.x*S-15,p.y*S-15,30,30);this.preview.lineStyle(1,valid?0xd5e1a3:0xdca18a,.75).strokeRect(p.x*S-15,p.y*S-15,30,30);}
   this.ghost.setTexture(`farm_wood_${aim.kind}_${season}_0_0`).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4).setTint(valid?0xffffff:0xc58d79).setVisible(true);
  }
 }
 inspect(){return {active:!!this.view,trees:[...this.objects.values()].map(o=>({id:o.tree.id,kind:o.tree.kind,c:o.tree.c,r:o.tree.r,texture:o.image.texture.key,visible:o.image.visible,alpha:o.image.alpha,tapper:o.tapper.visible?tapperName(o.tapper.texture.key):null,product:o.product.visible?o.product.texture.key:null,label:o.label.visible?o.label.text:null})),preview:this.previewInfo,textures:this.keys.size};}
 destroy(){for(const o of this.objects.values())for(const part of [o.image,o.tapper,o.product,o.label])part.destroy();this.objects.clear();this.preview.destroy();this.ghost.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
const tapperName=(key:string)=>key.replace('farm_wood_tapper_','');
