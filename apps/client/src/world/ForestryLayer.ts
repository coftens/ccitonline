import Phaser from 'phaser';
import { FORESTRY_RULES, unpackState, type CampusTree, type ForestryTreeState, type ForestryAnimation } from '@cziu/shared';
import { farmToolArt } from '../art/farming';
import { farmToolPose, farmActionDuration, type FarmPose } from '../art/farmPose';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture, removeStaticTexture } from '../rendering/texture';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const DROP_LAND_MS=380,DROP_PAUSE_MS=200,DROP_PICKUP_MS=360;
const DROP_TOTAL_MS=DROP_LAND_MS+DROP_PAUSE_MS+DROP_PICKUP_MS;
type Point={x:number;y:number};
type RemotePosition=Point&{state?:number};
interface Burst {at:number;x:number;y:number;side:number;gold:boolean;by?:number}
interface Drop {image:Phaser.GameObjects.Image;item:string;at:number;from:Point;land:Point;angle:number;by?:number}
interface RemoteAxe {image:Phaser.GameObjects.Image;at:number;origin:Point;dir:number;grade:number;tree:string;event:string}

/** Presentation only: material grants and tree progress are always confirmed by the server first. */
export class ForestryLayer {
  private readonly tool:Phaser.GameObjects.Image;
  private readonly particles:Phaser.GameObjects.Graphics;
  private readonly remoteParticles:Phaser.GameObjects.Graphics;
  private readonly progress:Phaser.GameObjects.Graphics;
  private readonly label:Phaser.GameObjects.Text;
  private readonly pickup:Phaser.GameObjects.Text;
  private readonly textures=new Set<string>();
  private readonly drops:Drop[]=[];
  private bursts:Burst[]=[];
  private readonly remoteAxes=new Map<number,RemoteAxe>();
  private readonly remoteDrops:Drop[]=[];
  private remoteBursts:Burst[]=[];
  private remotePosition:(id:number)=>Point|null=()=>null;
  private lastPos:Point={x:0,y:0};
  private targetId:string|null=null;
  private pickupAt=-Infinity;
  private pickupText='';
  private destroyed=false;

  constructor(private readonly scene:Phaser.Scene){
    this.tool=scene.add.image(0,0,'__WHITE').setOrigin(.5,28/40).setVisible(false);
    this.particles=scene.add.graphics().setDepth(1e5-8);
    this.remoteParticles=scene.add.graphics().setDepth(1e5-8);
    this.progress=scene.add.graphics().setDepth(1e6-20);
    this.label=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#f8edc7',stroke:'#3c3d25',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-19).setVisible(false);
    this.pickup=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#e8f3c8',stroke:'#3c3d25',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
    for(const item of ['farm_wood','farm_sap']){
      const cv=farmItemCanvas(item);if(cv)this.addTexture(`forestry_drop_${item}`,cv);
    }
    scene.events.once('shutdown',()=>this.destroy());
  }

  private addTexture(key:string,canvas:HTMLCanvasElement){
    if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,canvas);this.textures.add(key);}
  }

  private paintTool(image:Phaser.GameObjects.Image,pos:Point,pose:FarmPose){
    const grade=Math.max(0,Math.min(4,Math.floor(pose.grade))),dir=Math.max(0,Math.min(3,Math.floor(pose.dir))),anchor=farmToolPose({...pose,grade,dir}),key=`forestry_axe_${grade}_${dir}_${anchor.step}`;
    if(!this.scene.textures.exists(key))this.addTexture(key,farmToolArt('axe',grade,'cabbage',dir,anchor.step));
    image.setTexture(key).setPosition(Math.round(pos.x*S+anchor.x),Math.round(pos.y*S+anchor.y)).setDepth(pos.y*S+(anchor.behind?-1:2)).setRotation(anchor.rotation).setVisible(true);
  }

  /** The peer pose and this axe use the same local start time and interpolated actor position. */
  beginRemote(event:ForestryAnimation,now:number):boolean{
    if(this.destroyed||!Number.isSafeInteger(event.by)||event.by<=0||!Number.isFinite(now)||!Number.isFinite(event.actorX)||!Number.isFinite(event.actorY)||!Number.isInteger(event.grade)||event.grade<0||event.grade>4||!Number.isInteger(event.dir)||event.dir<0||event.dir>3)return false;
    const old=this.remoteAxes.get(event.by);if(old?.event===event.event)return false;
    if(!old&&this.remoteAxes.size>=24)return false;
    const image=old?.image??this.scene.add.image(0,0,'__WHITE').setOrigin(.5,28/40).setVisible(false);
    this.remoteAxes.set(event.by,{image,at:now,origin:{x:event.actorX,y:event.actorY},dir:event.dir,grade:event.grade,tree:event.tree,event:event.event});
    return true;
  }

  updateRemote(now:number,position:(id:number)=>RemotePosition|null){
    if(this.destroyed)return;
    this.remotePosition=position;
    for(const [id,axe]of this.remoteAxes){
      const pos=position(id);
      if(!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y)){this.cancelRemote(id);continue;}
      const state=pos.state===undefined?null:unpackState(pos.state);
      if(now-axe.at>=farmActionDuration('axe')||now<axe.at||Math.hypot(pos.x-axe.origin.x,pos.y-axe.origin.y)>.5||state&&(state.moving||state.pose!==0)){axe.image.destroy();this.remoteAxes.delete(id);continue;}
      this.paintTool(axe.image,pos,{tool:'axe',grade:axe.grade,dir:axe.dir,progress:(now-axe.at)/farmActionDuration('axe'),charging:false});
    }
    const owners=new Set([...this.remoteDrops.map(d=>d.by!),...this.remoteBursts.map(b=>b.by!)]);
    for(const id of owners)if(!position(id))this.cancelRemote(id);
    this.remoteBursts=this.animateBursts(now,this.remoteParticles,this.remoteBursts);
    this.animateDrops(now,this.remoteDrops,this.remoteParticles,by=>by===undefined?null:position(by));
  }

  /** Remote materials fly to their owner and never create the local inventory pickup notice. */
  hitRemote(tree:CampusTree,drops:{item:string;count:number}[],actorId:number,pos:Point):boolean{
    const axe=this.remoteAxes.get(actorId);
    if(this.destroyed||!axe||axe.tree!==tree.id||performance.now()-axe.at>=farmActionDuration('axe')||Math.hypot(pos.x-axe.origin.x,pos.y-axe.origin.y)>.5)return false;
    this.remoteBursts.push(this.burst(tree,pos,actorId));if(this.remoteBursts.length>24)this.remoteBursts.shift();
    this.spawnDrops(tree,drops,pos,this.remoteDrops,64,actorId);return true;
  }

  cancelRemote(id:number){
    this.remoteAxes.get(id)?.image.destroy();this.remoteAxes.delete(id);
    for(let i=this.remoteDrops.length-1;i>=0;i--)if(this.remoteDrops[i].by===id){this.remoteDrops[i].image.destroy();this.remoteDrops.splice(i,1);}
    this.remoteBursts=this.remoteBursts.filter(b=>b.by!==id);
  }
  clearRemote(){
    for(const axe of this.remoteAxes.values())axe.image.destroy();this.remoteAxes.clear();
    for(const drop of this.remoteDrops)drop.image.destroy();this.remoteDrops.length=0;
    this.remoteBursts=[];this.remoteParticles.clear();this.remotePosition=()=>null;
  }
  remoteWorkTrees(){return [...this.remoteAxes].map(([by,axe])=>({by,tree:axe.tree}));}

  update(nowMs:number,pos:Point,pose:FarmPose|null,target:CampusTree|null,state:ForestryTreeState|null){
    if(this.destroyed)return;
    this.lastPos={...pos};this.targetId=target?.id??null;
    const z=Math.max(.1,this.scene.cameras.main.zoom);
    this.progress.clear();
    if(target){
      const current=state?.id===target.id?state:null,left=Math.max(0,(current?.readyAt??0)-Date.now());
      const copy=left>0?(left<60_000?`${Math.ceil(left/1000)}秒后可采`:`${Math.ceil(left/60_000)}分钟后可采`):(current?.progress??0)>0?'继续采集':'点击树干采集';
      this.label.setVisible(true).setPosition(Math.round(target.x*S),Math.round(target.y*S-46/z)).setScale(1/z).setText(`${target.name}\n${copy}`);
      if(current&&current.progress>0&&!left){
        const width=40/z,height=3/z,x=target.x*S-width/2,y=target.y*S-39/z;
        this.progress.fillStyle(0x343a27,.85).fillRect(x-1/z,y-1/z,width+2/z,height+2/z);
        this.progress.fillStyle(0xead18c,1).fillRect(x,y,width*Math.min(1,current.progress/FORESTRY_RULES.work),height);
      }
    }else this.label.setVisible(false);
    if(pose?.tool==='axe'){
      this.paintTool(this.tool,pos,pose);
    }else this.tool.setVisible(false);
    this.bursts=this.animateBursts(nowMs,this.particles,this.bursts);
    this.animateDrops(nowMs,this.drops,this.particles,()=>this.lastPos);
    const noticeAge=nowMs-this.pickupAt;
    this.pickup.setVisible(noticeAge>=DROP_LAND_MS+DROP_PAUSE_MS&&noticeAge<DROP_TOTAL_MS+600);
    if(this.pickup.visible)this.pickup.setScale(1/z).setText(this.pickupText).setPosition(Math.round(pos.x*S),Math.round(pos.y*S-52/z-Math.max(0,noticeAge-DROP_TOTAL_MS)/45/z)).setAlpha(Math.min(1,(DROP_TOTAL_MS+600-noticeAge)/250));
  }

  /** Called at the accepted axe strike's contact frame, never merely on pointer-down. */
  hit(tree:CampusTree,drops:{item:string;count:number}[],pos:Point){
    if(this.destroyed)return;
    this.lastPos={...pos};
    this.bursts.push(this.burst(tree,pos));
    if(this.bursts.length>6)this.bursts.shift();
    const items=this.spawnDrops(tree,drops,pos,this.drops,20);
    if(items.length){this.pickupAt=performance.now();this.pickupText=items.map(d=>`${d.item==='farm_wood'?'木料':'树液'} +${d.count}`).join(' · ');}
  }

  private burst(tree:CampusTree,pos:Point,by?:number):Burst{return {at:performance.now(),x:tree.x*S,y:tree.y*S,side:pos.x<tree.x?-1:1,gold:tree.t.startsWith('ginkgo')||tree.t==='maple',by};}

  private spawnDrops(tree:CampusTree,drops:{item:string;count:number}[],pos:Point,list:Drop[],limit:number,by?:number){
    const at=performance.now(),side=pos.x<tree.x?-1:1;
    const items=drops.filter(d=>(d.item==='farm_wood'||d.item==='farm_sap')&&Number.isSafeInteger(d.count)&&d.count>0);
    let index=0;
    for(const item of items){
      const key=`forestry_drop_${item.item}`;if(!this.scene.textures.exists(key))continue;
      // A few separate pieces communicate quantity; large grants never create unbounded sprites.
      const pieces=Math.min(4,item.count);
      for(let n=0;n<pieces&&list.length<limit;n++,index++){
        const spread=(index%4-1.5)*8,from={x:tree.x*S+side*3,y:tree.y*S-17},land={x:tree.x*S+side*9+spread,y:tree.y*S+8+(index%2)*5};
        const image=this.scene.add.image(from.x,from.y,key).setDepth(1e5-7).setScale(.8).setVisible(true);
        list.push({image,item:item.item,at:at+index*35,from,land,angle:(index%2?1:-1)*.35,by});
      }
    }
    return items;
  }

  private animateBursts(now:number,graphics:Phaser.GameObjects.Graphics,bursts:Burst[]):Burst[]{
    const g=graphics.clear(),active=bursts.filter(b=>now-b.at<720);
    for(const b of active){
      const age=now-b.at,t=Math.min(1,Math.max(0,age/390));if(age<0)continue;
      if(age<390){
        for(let i=0;i<6;i++){
          const dx=b.side*(7+i*3)*t+(i%2?-1:1)*5*t,dy=-16-Math.sin(t*Math.PI)*(8+i*2)+t*20;
          g.fillStyle(i%2?0xd1aa73:0x8c6139,1-t).fillRect(Math.round(b.x+dx),Math.round(b.y+dy),i%2?3:2,2);
        }
        if(age<75)g.fillStyle(0xffe8b5,(1-age/75)*.65).fillRect(b.x+b.side*3-2,b.y-19,4,5);
      }
      const leafT=Math.min(1,age/720);
      for(let i=0;i<4;i++){
        const x=b.x+(i-1.5)*9+Math.sin(leafT*7+i)*5,y=b.y-40+leafT*(40+i*4);
        g.fillStyle(b.gold?(i%2?0xdbb958:0x9e8f45):(i%2?0x96ae62:0x59794c),(1-leafT)*.8).fillRect(Math.round(x),Math.round(y),3,2);
      }
    }
    return active;
  }

  private animateDrops(now:number,list:Drop[],graphics:Phaser.GameObjects.Graphics,position:(by:number|undefined)=>Point|null){
    for(let i=list.length-1;i>=0;i--){
      const d=list[i],age=now-d.at,target=position(d.by);
      if(age>=DROP_TOTAL_MS||!target){d.image.destroy();list.splice(i,1);continue;}
      if(age<0){d.image.setVisible(false);continue;}d.image.setVisible(true);
      if(age<DROP_LAND_MS){
        const t=age/DROP_LAND_MS;
        d.image.setPosition(Math.round(d.from.x+(d.land.x-d.from.x)*t),Math.round(d.from.y+(d.land.y-d.from.y)*t-Math.sin(t*Math.PI)*20)).setRotation(d.angle*Math.sin(t*Math.PI));
      }else if(age<DROP_LAND_MS+DROP_PAUSE_MS){
        const bounce=Math.sin((age-DROP_LAND_MS)/DROP_PAUSE_MS*Math.PI)*3;
        d.image.setPosition(Math.round(d.land.x),Math.round(d.land.y-bounce)).setRotation(0);
      }else{
        const t=(age-DROP_LAND_MS-DROP_PAUSE_MS)/DROP_PICKUP_MS,eased=t*t;
        d.image.setPosition(Math.round(d.land.x+(target.x*S-d.land.x)*eased),Math.round(d.land.y+(target.y*S-12-d.land.y)*eased)).setScale(.8*(1-.6*eased)).setAlpha(1-eased*.7);
      }
      if(age<DROP_LAND_MS+DROP_PAUSE_MS)graphics.fillStyle(0x34352a,.18).fillEllipse(d.land.x,d.land.y+5,8,3);
    }
  }

  clear(){
    this.bursts=[];for(const d of this.drops)d.image.destroy();this.drops.length=0;
    this.targetId=null;this.pickupAt=-Infinity;this.pickupText='';
    this.tool.setVisible(false);this.label.setVisible(false);this.pickup.setVisible(false);this.progress.clear();this.particles.clear();
  }

  inspect(){
    const now=performance.now();return {target:this.targetId,axeVisible:this.tool.visible,axeTexture:this.tool.visible?this.tool.texture.key:null,label:this.label.visible?this.label.text:null,bursts:this.bursts.length,
      drops:this.drops.map(d=>({item:d.item,phase:now-d.at<DROP_LAND_MS?'fall':now-d.at<DROP_LAND_MS+DROP_PAUSE_MS?'land':'pickup',x:d.image.x,y:d.image.y})),pickupVisible:this.pickup.visible,textures:this.textures.size,
      remoteActors:[...this.remoteAxes].map(([id,a])=>({id,tree:a.tree,grade:a.grade,dir:a.dir,visible:a.image.visible,texture:a.image.texture.key,x:a.image.x,y:a.image.y})),remoteAxes:this.remoteAxes.size,remoteBursts:this.remoteBursts.length,
      remoteDrops:this.remoteDrops.map(d=>({by:d.by,item:d.item,phase:now-d.at<DROP_LAND_MS?'fall':now-d.at<DROP_LAND_MS+DROP_PAUSE_MS?'land':'pickup',x:d.image.x,y:d.image.y,target:this.remotePosition(d.by!)}))};
  }

  destroy(){
    if(this.destroyed)return;this.clear();this.clearRemote();this.destroyed=true;
    for(const object of [this.tool,this.particles,this.remoteParticles,this.progress,this.label,this.pickup])object.destroy();
    for(const key of this.textures)removeStaticTexture(this.scene,key);this.textures.clear();
  }
}
