import Phaser from 'phaser';
import {FARM_AREA,farmCellCenter,farmFenceMask,farmGateMaterial,farmGatePair,farmIsFenceKind,farmDecorationCellProblem,farmDecorationCapacityProblem,type FarmDecoration,type FarmDecorationKind,type FarmFloorKind,type FarmGateAxis,type FarmView} from '@cziu/shared';
import {farmConnectedFenceArt,farmGateArt,farmFloorArt,farmFloorVariant,farmLampArt,farmLampGlowArt} from '../art/farmDecorationArt';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';
import {farmObjectBounds} from './farmObjectBounds';

type Aim={c:number;r:number;kind:FarmDecorationKind|null;floor:FarmFloorKind|null;axis:FarmGateAxis};
type Display={d:FarmDecoration;image:Phaser.GameObjects.Image;glow:Phaser.GameObjects.Image|null};
const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
/** Private layout art. Floor chunks and a capped shared light pool keep large gardens bounded. */
export class FarmDecorationsLayer {
 private view:FarmView|null=null;
 private readonly objects=new Map<string,Display>();
 private readonly floors=new Map<string,{key:string;signature:string;image:Phaser.GameObjects.Image}>();
 private readonly keys=new Set<string>();
 private readonly pool:Phaser.GameObjects.Graphics;
 private readonly preview:Phaser.GameObjects.Graphics;
 private readonly ghost:Phaser.GameObjects.Image;
 private readonly label:Phaser.GameObjects.Text;
 private lightPixels:{x:number;y:number;alpha:number}[]=[];
 private lightLevel=-1;
 private lightShape='';
 private previewState:unknown=null;
 private inspection:string|null=null;
 constructor(private readonly scene:Phaser.Scene){
  this.pool=scene.add.graphics().setDepth(-408).setName('light');this.preview=scene.add.graphics().setDepth(-417);
  const key=this.texture('fence_wood:0',()=>farmConnectedFenceArt('wood',0));this.ghost=scene.add.image(0,0,key).setVisible(false).setAlpha(.6);
  this.label=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#4a3825',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
  scene.events.once('shutdown',()=>this.destroy());
 }
 private texture(id:string,draw:()=>HTMLCanvasElement){const key=`farm_decor_${id}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,draw());this.keys.add(key);}return key;}
 private appearance(d:FarmDecoration,list:readonly FarmDecoration[]){
  if(d.kind==='lamp_wood'||d.kind==='lamp_iron'){const kind=d.kind;return{key:this.texture(kind,()=>farmLampArt(kind)),origin:.9375,scale:1.5};}
  if(farmIsFenceKind(d.kind)){const material=d.kind.slice(6) as 'wood'|'stone'|'iron'|'hardwood',mask=farmFenceMask(d,list);return{key:this.texture(`${d.kind}:${mask}`,()=>farmConnectedFenceArt(material,mask)),origin:64/96,scale:1};}
  const material=farmGateMaterial(d,list),pair=farmGatePair(d,list),hinge=pair&&(d.axis==='h'?d.c>pair.c:d.r>pair.r)?'end':'start';
  return{key:this.texture(`gate:${material}:${d.axis}:${d.open}:${hinge}:${!!pair}`,()=>farmGateArt(material,d.axis,d.open,hinge,!!pair)),origin:64/96,scale:1};
 }
 setView(view:FarmView|null){
  this.view=view;const list=view?.decorations??[],ids=new Set(list.map(d=>d.id));
  for(const[id,o]of this.objects)if(!ids.has(id)){o.image.destroy();o.glow?.destroy();this.objects.delete(id);}
  for(const d of list){const at=farmCellCenter(d.c,d.r),art=this.appearance(d,list),old=this.objects.get(d.id),image=old?.image??this.scene.add.image(0,0,art.key);
   image.setTexture(art.key).setOrigin(.5,art.origin).setScale(art.scale).setPosition(at.x*S,at.y*S).setDepth(at.y*S).setName(view?.space==='greenhouse'?'in':'');
   let glow=old?.glow??null;if(d.kind==='lamp_wood'||d.kind==='lamp_iron'){const kind=d.kind,key=this.texture(`${kind}:glow`,()=>farmLampGlowArt(kind));glow??=this.scene.add.image(at.x*S,at.y*S,key).setOrigin(.5,.9375).setScale(1.5).setName('light').setVisible(false);glow.setDepth(at.y*S+.1);}else if(glow){glow.destroy();glow=null;}
   this.objects.set(d.id,{d,image,glow});
  }
  this.syncFloors();this.syncLights();this.preview.clear();this.ghost.setVisible(false);this.label.setVisible(false);
 }
 private syncFloors(){
  const list=this.view?.flooring??[],byCell=new Map(list.map(f=>[`${f.c},${f.r}`,f])),chunks=new Map<string,typeof list>();
  for(const f of list){const key=`${Math.floor(f.c/16)},${Math.floor(f.r/16)}`,group=chunks.get(key)??[];group.push(f);chunks.set(key,group);}
  for(const[id,chunk]of this.floors)if(!chunks.has(id)){chunk.image.destroy();removeStaticTexture(this.scene,chunk.key);this.floors.delete(id);}
  for(const[id,group]of chunks){const [cx,cy]=id.split(',').map(Number),cells=group.map(f=>{let mask=0;for(const[dc,dr,bit]of [[0,-1,1],[1,0,2],[0,1,4],[-1,0,8]])if(byCell.get(`${f.c+dc},${f.r+dr}`)?.kind===f.kind)mask|=bit;return{...f,mask};}),signature=JSON.stringify(cells.map(f=>[f.c,f.r,f.kind,f.mask])),old=this.floors.get(id);if(old?.signature===signature)continue;
   const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;
   for(const f of cells){const tile=farmFloorArt(f.kind,f.mask,farmFloorVariant(f.c,f.r));ctx.drawImage(tile,(f.c-cx*16)*32,(f.r-cy*16)*32);tile.width=tile.height=1;}
   const key=`farm_decor_floor_chunk_${id}`;if(old){old.image.destroy();removeStaticTexture(this.scene,key);}staticTexture(this.scene,key,canvas);
   const image=this.scene.add.image((FARM_AREA.x+cx*32)*S,(FARM_AREA.y+cy*32)*S,key).setOrigin(0).setDepth(-425).setName(this.view?.space==='greenhouse'?'in':'');this.floors.set(id,{key,signature,image});
  }
 }
 private syncLights(){
  const shape=JSON.stringify([this.view?.space,!!this.view?.tools.greenhouseOwned,[...this.objects.values()].filter(o=>o.glow).map(o=>[o.d.c,o.d.r,o.d.kind])]);if(shape===this.lightShape)return;this.lightShape=shape;
  const pixels=new Map<string,{x:number;y:number;alpha:number}>(),inside=this.view?.space==='greenhouse';
  for(const o of this.objects.values())if(o.glow){const at=farmCellCenter(o.d.c,o.d.r),x=Math.round(at.x*S/4)*4,y=Math.round(at.y*S/4)*4;
   for(let dx=-64;dx<=64;dx+=4)for(let dy=-36;dy<=36;dy+=4){const distance=(dx/64)**2+(dy/36)**2;if(distance>1)continue;const px=x+dx,py=y+dy,mx=px/S,my=py/S;
    if(inside?(mx<322||mx>=358||my<104||my>=136):(mx<128||mx>=316||my<110||my>=210||!!this.view?.tools.greenhouseOwned&&mx>=296&&mx<=310&&my>=194&&my<=206))continue;
    const alpha=distance<.18?.22:distance<.52?.14:.07,key=`${px},${py}`,old=pixels.get(key);if(!old||old.alpha<alpha)pixels.set(key,{x:px,y:py,alpha});
   }
  }this.lightPixels=[...pixels.values()];this.lightLevel=-1;
 }
 setLighting(dark:number){
  const level=this.view?Math.round(Math.max(0,Math.min(1,(dark-.25)/.5))*10)/10:0;
  if(level!==this.lightLevel){this.lightLevel=level;this.pool.clear();if(level)for(const p of this.lightPixels)this.pool.fillStyle(0xffd28b,p.alpha*level).fillRect(p.x,p.y,4,4);}
  for(const o of this.objects.values())o.glow?.setVisible(o.image.visible&&level>0).setAlpha(level);
 }
 at(c:number,r:number){return this.view?.decorations?.find(d=>d.c===c&&d.r===r);}
 bounds(c:number,r:number){const d=this.at(c,r);return d?farmObjectBounds(this.objects.get(d.id)?.image):null;}
 setInspection(id:string|null){this.inspection=id;}
 nearest(x:number,y:number,reach=3){return [...this.objects.values()].map(o=>({d:o.d,at:farmCellCenter(o.d.c,o.d.r)})).filter(o=>Math.hypot(o.at.x-x,o.at.y-y)<reach).sort((a,b)=>Math.hypot(a.at.x-x,a.at.y-y)-Math.hypot(b.at.x-x,b.at.y-y))[0]?.d;}
 pick(x:number,y:number){return [...this.objects.values()].filter(o=>{const image=o.image;if(!image.visible||!image.getBounds().contains(x,y))return false;const canvas=image.texture.source[0].image;if(!(canvas instanceof HTMLCanvasElement))return false;const px=Math.floor((x-image.x)/image.scaleX+image.originX*image.width),py=Math.floor((y-image.y)/image.scaleY+image.originY*image.height);return px>=0&&py>=0&&px<canvas.width&&py<canvas.height&&!!canvas.getContext('2d')?.getImageData(px,py,1,1).data[3];}).sort((a,b)=>b.image.depth-a.image.depth)[0]?.d;}
 update(pos:{x:number;y:number},aim:Aim|null){
  this.preview.clear();this.ghost.setVisible(false);this.label.setVisible(false);this.previewState=null;if(!this.view)return;
  const camera=this.scene.cameras.main,view=camera.worldView;
  for(const o of this.objects.values())o.image.setVisible(o.image.x>view.left-40&&o.image.x<view.right+40&&o.image.y>view.top-32&&o.image.y<view.bottom+96);
  for(const f of this.floors.values())f.image.setVisible(f.image.x<view.right&&f.image.x+512>view.left&&f.image.y<view.bottom&&f.image.y+512>view.top);
  if(!aim){const d=this.nearest(pos.x,pos.y);if(d?.kind==='gate'&&d.id!==this.inspection){const at=farmCellCenter(d.c,d.r);this.label.setText((d.open?'园门 · 已打开':'园门 · 点击打开')+(this.view.mine?'\n长按管理':'' )).setPosition(at.x*S,at.y*S-38).setScale(1/camera.zoom).setVisible(true);}return;}
  const at=farmCellCenter(aim.c,aim.r),existing=this.at(aim.c,aim.r),replacement=aim.kind==='gate'&&existing&&farmIsFenceKind(existing.kind)?existing:null;
  const error=farmDecorationCellProblem(this.view,aim.c,aim.r,aim.floor?'floor':'upper',replacement?.id)||(aim.kind?farmDecorationCapacityProblem(this.view,aim.kind,!!replacement):null),valid=this.view.mine&&!error&&Math.hypot(at.x-pos.x,at.y-pos.y)<=5;
  this.previewState={...aim,valid,error};this.preview.lineStyle(1,valid?0xe8d18b:0xc77667,.8).strokeRect(at.x*S-15,at.y*S-15,30,30);
  if(aim.floor){const kind=aim.floor,key=this.texture(`floor:${kind}:preview`,()=>farmFloorArt(kind));this.ghost.setTexture(key).setOrigin(.5,.5).setScale(1).setDepth(-424);}
  else if(aim.kind){const d:FarmDecoration={id:'preview',kind:aim.kind,c:aim.c,r:aim.r,axis:aim.axis,open:aim.kind==='gate',revision:0},list=[...(this.view.decorations??[]).filter(p=>p.id!==replacement?.id),d],art=this.appearance(d,list);this.ghost.setTexture(art.key).setOrigin(.5,art.origin).setScale(art.scale).setDepth(at.y*S);}
  this.ghost.setPosition(at.x*S,at.y*S).setTint(valid?0xffffff:0xc77667).setVisible(true);
 }
 inspect(){return{active:!!this.view,labelVisible:this.label.visible,objects:[...this.objects.values()].map(o=>({id:o.d.id,kind:o.d.kind,c:o.d.c,r:o.d.r,axis:o.d.axis,open:o.d.open,texture:o.image.texture.key,x:o.image.x,y:o.image.y,visible:o.image.visible,glow:o.glow?.visible??false})),floorChunks:this.floors.size,lightPixels:this.lightPixels.length,maxLightAlpha:this.lightPixels.length?.22*Math.max(0,this.lightLevel):0,preview:this.previewState};}
 destroy(){for(const o of this.objects.values()){o.image.destroy();o.glow?.destroy();}this.objects.clear();for(const f of this.floors.values()){f.image.destroy();removeStaticTexture(this.scene,f.key);}this.floors.clear();this.pool.destroy();this.preview.destroy();this.ghost.destroy();this.label.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();this.lightPixels=[];}
}
