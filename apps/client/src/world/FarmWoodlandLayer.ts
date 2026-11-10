import Phaser from 'phaser';
import {FARM_WOOD_TREES,FARM_WOODLAND_RULES,farmWoodPlacementProblem,farmCalendar,farmCellCenter,farmTreeClearanceCells,farmGreenRainVariant,type FarmWoodTree,type FarmWoodKind,type FarmView,type FarmTapperKind,type FarmSeason} from '@cziu/shared';
import {farmWoodTreeArt,farmWoodTreeHeight,farmWoodMossArt,farmWoodArtMetrics,farmTapperArt} from '../art/farmWoodlandArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {farmWoodVisual} from './farmWoodVisual';
import {farmObjectBounds} from './farmObjectBounds';
import {FarmSeedArrivals,FARM_SEED_ARRIVAL_LIMIT} from './farmSeedArrivals';
import {PX_PER_M as S} from '../art/ground';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
type ObjectView={tree:FarmWoodTree;image:Phaser.GameObjects.Image;moss:Phaser.GameObjects.Image;tapper:Phaser.GameObjects.Image;product:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text;stage:number};
type Aim={c:number;r:number;kind:FarmWoodKind}|null;
type SeedFall={image:Phaser.GameObjects.Image;dust:Phaser.GameObjects.Graphics;at:number;c:number;r:number;x:number;y:number;item:string};
const SEED_FALL_MS=700;
/** Fixed root footprints, native seasonal crowns and owner-only production detail. */
export class FarmWoodlandLayer{
 private view:FarmView|null=null;
 private readonly objects=new Map<string,ObjectView>();
 private readonly keys=new Set<string>();
 private readonly hits=new Map<string,number>();
 private readonly seedArrivals=new FarmSeedArrivals();
 private readonly pendingSeeds=new Map<string,{c:number;r:number;at:number}>();
 private readonly seedFalls=new Map<string,SeedFall>();
 private readonly preview:Phaser.GameObjects.Graphics;
 private readonly ghost:Phaser.GameObjects.Image;
 private offset=0;
 private inspection:string|null=null;
 private previewInfo:{valid:boolean;reason:string|null;variant:number}|null=null;
 private destroyed=false;
 constructor(private readonly scene:Phaser.Scene){
  this.preview=scene.add.graphics().setDepth(-416).setVisible(false);
  this.ghost=scene.add.image(0,0,this.treeTexture('oak',0,'summer',false,1)).setOrigin(.5,95/96).setAlpha(.65).setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(key:string,draw:()=>HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,draw());this.keys.add(key);}return key;}
 private treeTexture(kind:FarmWoodKind,stage:number,season:FarmSeason,fed:boolean,variant:number){
  const key=`farm_wood_${kind}_${season}_${stage}_${fed?1:0}${kind==='green_rain'?`_${variant}`:''}`;
  return this.texture(key,()=>farmWoodTreeArt(kind,stage,season,fed,variant));
 }
 private mossTexture(tree:FarmWoodTree,ready:boolean){return this.texture(`farm_wood_moss_${tree.kind}_${tree.variant??1}_${Number(ready)}`,()=>farmWoodMossArt(tree.kind,4,tree.variant??1,ready));}
 private tapperTexture(kind:FarmTapperKind){return this.texture(`farm_wood_tapper_${kind}`,()=>farmTapperArt(kind));}
 private itemKey(item:string){const key=`farm_wood_product_${item}`;if(this.scene.textures.exists(key))return key;const source=farmItemCanvas(item);return source?this.texture(key,()=>source):null;}
 private removeObject(o:ObjectView){for(const part of [o.image,o.moss,o.tapper,o.product,o.label])part.destroy();}
 private clearSeedFalls(){for(const fall of this.seedFalls.values()){fall.image.destroy();fall.dust.destroy();}this.seedFalls.clear();this.pendingSeeds.clear();}
 /** Keep existing trees visible while a new connection establishes its first snapshot. */
 resetContinuity(){this.seedArrivals.reset();this.clearSeedFalls();}
 setView(view:FarmView|null){
  if(this.destroyed)return;
  if(this.view?.owner!==view?.owner||this.view?.space!==view?.space||this.view?.mine!==view?.mine||view&&this.view&&view.now<this.view.now){this.hits.clear();this.inspection=null;this.resetContinuity();}
  for(const tree of this.seedArrivals.observe(view))if(this.pendingSeeds.size+this.seedFalls.size<FARM_SEED_ARRIVAL_LIMIT)this.pendingSeeds.set(tree.id,{c:tree.c,r:tree.r,at:performance.now()});
  this.view=view;this.offset=view?view.now-Date.now():0;const trees=view?.space==='greenhouse'?[]:view?.woodTrees??[],ids=new Set(trees.map(t=>t.id));
  for(const[id,o]of this.objects)if(!ids.has(id)){this.removeObject(o);this.objects.delete(id);}
  for(const tree of trees){const o=this.objects.get(tree.id);if(o){o.tree=tree;continue;}
   const image=this.scene.add.image(0,0,'__WHITE').setOrigin(.5,95/96).setVisible(false),moss=this.scene.add.image(0,0,'__WHITE').setOrigin(.5,95/96).setVisible(false),tapper=this.scene.add.image(0,0,'__WHITE').setOrigin(.5,1).setVisible(false),product=this.scene.add.image(0,0,'__WHITE').setVisible(false),label=this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff1c6',stroke:'#3d4827',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
   this.objects.set(tree.id,{tree,image,moss,tapper,product,label,stage:tree.stage});
  }this.preview.clear().setVisible(false);this.ghost.setVisible(false);
 }
 private updateSeedFalls(now:number){
  // New images acquire their world coordinates in update, never at snapshot creation (0, 0).
  for(const[id,queued]of this.pendingSeeds){
   const o=this.objects.get(id);if(!o||!o.image.visible||o.stage!==0||o.tree.c!==queued.c||o.tree.r!==queued.r||now-queued.at>500)continue;
   const item=FARM_WOOD_TREES[o.tree.kind].seed,key=this.itemKey(item);if(!key)continue;
   const x=o.image.x,y=o.image.y-1,image=this.scene.add.image(x-6,y-22,key).setScale(.65).setDepth(y+1),dust=this.scene.add.graphics().setDepth(y+.5);
   this.seedFalls.set(id,{image,dust,at:now,c:queued.c,r:queued.r,x,y,item});
  }
  this.pendingSeeds.clear();
  for(const[id,fall]of this.seedFalls){
   const age=now-fall.at,o=this.objects.get(id);
   if(age<0||age>=SEED_FALL_MS||!o||o.stage!==0||o.tree.c!==fall.c||o.tree.r!==fall.r){fall.image.destroy();fall.dust.destroy();this.seedFalls.delete(id);continue;}
   const t=Math.min(1,age/320),bounce=age>320&&age<480?Math.sin((age-320)/160*Math.PI)*3:0;
   fall.image.setPosition(Math.round(fall.x-6*(1-t)),Math.round(fall.y-22*(1-t)*(1-t)-bounce)).setRotation(-.45*(1-t)).setAlpha(age>480?(SEED_FALL_MS-age)/220:1).setVisible(o.image.visible);
   fall.dust.clear().setVisible(o.image.visible);
   if(age>=320){const p=(age-320)/(SEED_FALL_MS-320);for(let i=0;i<4;i++){const side=i%2?1:-1;fall.dust.fillStyle(i%2?0xb79263:0x80613f,(1-p)*.65).fillRect(Math.round(fall.x+side*(2+p*(4+i))),Math.round(fall.y+2-Math.sin(p*Math.PI)*(2+i)),i%2+1,1);}}
  }
 }
 setInspection(id:string|null){this.inspection=id;}
 byId(id:string){return this.objects.get(id)?.tree;}
 bounds(id:string){const o=this.objects.get(id);if(!o)return null;const body=farmObjectBounds(o.image);if(body)body.top=Math.max(body.top,o.image.y-farmWoodTreeHeight(o.stage,o.tree.kind,o.tree.variant));const extra=farmObjectBounds(o.tapper,o.product);return body&&extra?{left:Math.min(body.left,extra.left),top:Math.min(body.top,extra.top),right:Math.max(body.right,extra.right),bottom:Math.max(body.bottom,extra.bottom)}:body??extra;}
 at(c:number,r:number){return [...this.objects.values()].find(o=>o.tree.c===c&&o.tree.r===r)?.tree;}
 pickTapper(X:number,Y:number){return [...this.objects.values()].sort((a,b)=>b.tree.r-a.tree.r).find(o=>o.tapper.visible&&X>=o.tapper.x-8&&X<=o.tapper.x+8&&Y>=o.tapper.y-32&&Y<=o.tapper.y)?.tree??null;}
 pick(X:number,Y:number){return [...this.objects.values()].sort((a,b)=>b.tree.r-a.tree.r).find(o=>o.image.visible&&Math.abs(X-o.image.x)<=14&&Y<=o.image.y+7&&Y>=o.image.y-Math.min(22,farmWoodTreeHeight(o.stage,o.tree.kind,o.tree.variant)))?.tree??null;}
 nearest(x:number,y:number,radius=3){return [...this.objects.values()].map(o=>o.tree).map(t=>({t,p:farmCellCenter(t.c,t.r)})).filter(o=>Math.hypot(o.p.x-x,o.p.y-y)<radius).sort((a,b)=>Math.hypot(a.p.x-x,a.p.y-y)-Math.hypot(b.p.x-x,b.p.y-y))[0]?.t;}
 hit(id:string){if(this.objects.has(id))this.hits.set(id,performance.now());}
 update(now:number,pos:{x:number;y:number},aim:Aim,companionFocus?:{x:number;y:number}|null){
  if(this.destroyed)return;
  this.preview.clear().setVisible(false);this.ghost.setVisible(false);this.previewInfo=null;if(!this.view)return;now+=this.offset;
  const camera=this.scene.cameras.main,v=camera.worldView,z=camera.zoom,season=farmCalendar(now).season,near=this.nearest(pos.x,pos.y,7)?.id;
  for(const[id,o]of this.objects){
   const t=o.tree,p=farmCellCenter(t.c,t.r),visual=farmWoodVisual(t,now,this.view.mine),{stage,variant}=visual,rootX=p.x*S,rootY=p.y*S+4,height=farmWoodTreeHeight(stage,t.kind,variant),on=rootX+26>v.x&&rootX-26<v.right&&rootY+8>v.y&&rootY-height<v.bottom;
   const key=this.treeTexture(t.kind,stage,season,t.fertilized&&stage<4,variant),age=performance.now()-(this.hits.get(id)??-Infinity),shake=age>=0&&age<520?Math.sin(age/43)*Math.exp(-age/170)*.028:0;if(age>=520)this.hits.delete(id);
   const coversCompanion=!!companionFocus&&Math.abs(companionFocus.x*S-rootX)<40&&companionFocus.y*S<rootY+8&&companionFocus.y*S>rootY-height-16;
   const behind=stage>=2&&(Math.abs(pos.x*S-rootX)<23&&pos.y*S<rootY&&pos.y*S>rootY-height||coversCompanion),alpha=behind?.45:1;
   o.stage=stage;o.image.setTexture(key).setPosition(rootX,rootY).setDepth(rootY).setRotation(shake).setAlpha(alpha).setVisible(on);
   o.moss.setVisible(on&&visual.moss!=='none');if(visual.moss!=='none')o.moss.setTexture(this.mossTexture(t,visual.mossReady)).setPosition(rootX,rootY).setDepth(rootY+.2).setRotation(shake).setAlpha(alpha);
   const mount=farmWoodArtMetrics(t.kind,variant),dx=mount.tapper.centerX-mount.root.x,dy=mount.tapper.bottomY-mount.root.y;
   o.tapper.setVisible(on&&!!visual.tapper);if(visual.tapper)o.tapper.setTexture(this.tapperTexture(visual.tapper.kind)).setPosition(rootX+dx*Math.cos(shake)-dy*Math.sin(shake),rootY+dx*Math.sin(shake)+dy*Math.cos(shake)).setDepth(rootY+1).setRotation(shake).setAlpha(behind?.7:1);
   const showProduct=visual.product&&(visual.product.kind!=='seed'||near===id),productKey=showProduct?this.itemKey(visual.product!.item):null;o.product.setVisible(on&&!!productKey);if(productKey)o.product.setTexture(productKey).setPosition(rootX+14,rootY-33+Math.sin(now/240)*1.4).setScale(.65).setAlpha(alpha).setDepth(rootY+2);
   o.label.setVisible(on&&near===id&&this.inspection!==id&&(!companionFocus||Math.hypot(companionFocus.x-pos.x,companionFocus.y-pos.y)>=7)).setScale(1/z).setText([FARM_WOOD_TREES[t.kind].name,visual.status,visual.extra].filter(Boolean).join('\n'));
   const half=o.label.displayWidth/2,margin=8/z;o.label.setPosition(Math.max(v.x+half+margin,Math.min(v.right-half-margin,rootX)),Math.max(v.y+o.label.displayHeight+margin,rootY-height-6/z));
  }
  this.updateSeedFalls(performance.now());this.seedArrivals.markRendered();
  if(aim){const at=farmCellCenter(aim.c,aim.r),reason=farmWoodPlacementProblem(this.view,aim.c,aim.r),valid=this.view.mine&&!reason&&Math.hypot(at.x-pos.x,at.y-pos.y)<=FARM_WOODLAND_RULES.reach,variant=aim.kind==='green_rain'?farmGreenRainVariant(this.view.owner,aim.c,aim.r):1;this.previewInfo={valid,reason,variant};this.preview.setVisible(true);
   for(const[c,r]of farmTreeClearanceCells(aim.c,aim.r)){const p=farmCellCenter(c,r);this.preview.fillStyle(valid?0x92b575:0xc08970,.12).fillRect(p.x*S-15,p.y*S-15,30,30);this.preview.lineStyle(1,valid?0xd5e1a3:0xdca18a,.75).strokeRect(p.x*S-15,p.y*S-15,30,30);}
   this.ghost.setTexture(this.treeTexture(aim.kind,0,season,false,variant)).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4).setTint(valid?0xffffff:0xc58d79).setVisible(true);
  }
 }
 inspect(){return {active:!!this.view,seedArrivals:{queued:this.pendingSeeds.size,active:[...this.seedFalls].map(([id,f])=>({id,item:f.item,x:f.image.x,y:f.image.y,rootX:f.x,rootY:f.y,at:f.at,visible:f.image.visible,alpha:f.image.alpha}))},trees:[...this.objects.values()].map(o=>({id:o.tree.id,kind:o.tree.kind,variant:o.tree.variant??1,c:o.tree.c,r:o.tree.r,stage:o.stage,texture:o.image.texture.key,x:o.image.x,y:o.image.y,visible:o.image.visible,alpha:o.image.alpha,moss:o.moss.visible?o.moss.texture.key:null,tapper:o.tapper.visible?tapperName(o.tapper.texture.key):null,tapperPosition:o.tapper.visible?{x:o.tapper.x,y:o.tapper.y}:null,product:o.product.visible?o.product.texture.key:null,label:o.label.visible?o.label.text:null})),preview:this.previewInfo,ghostVisible:this.ghost.visible,textures:this.keys.size,hits:this.hits.size};}
 destroy(){if(this.destroyed)return;this.destroyed=true;this.resetContinuity();for(const o of this.objects.values())this.removeObject(o);this.objects.clear();this.hits.clear();this.preview.destroy();this.ghost.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
const tapperName=(key:string)=>key.replace('farm_wood_tapper_','');
