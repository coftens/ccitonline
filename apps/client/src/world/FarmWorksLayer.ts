import Phaser from 'phaser';
import { FARM_WORKS, FARM_WORK_PATHS, farmWorkBounds, type FarmWork,type FarmMillState } from '@cziu/shared';
import { farmWorksArt } from '../art/farmWorks';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture, removeStaticTexture } from '../rendering/texture';
import { farmItemCanvas } from '../art/farmItemAtlas';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
interface ShopImages {
  shop:FarmWork; floor:Phaser.GameObjects.Image; roof:Phaser.GameObjects.Image;
  interior:Phaser.GameObjects.Image[]; keys:string[];
  staff:Phaser.GameObjects.Image; staffKeys:string[]; staffFrame:number; ownerTag:Phaser.GameObjects.Text;
}

/** Walk-in shops: each counter and machine sorts at its own feet, separately from the roof. */
export class FarmWorksLayer {
  private readonly shops:ShopImages[]=[];
  private readonly forecourt:Phaser.GameObjects.Graphics;
  private readonly sign:Phaser.GameObjects.Text;
  private readonly millPlaque:Phaser.GameObjects.Image;
  private readonly millReady:Phaser.GameObjects.Image;
  private readonly millLabel:Phaser.GameObjects.Text;
  private millState:FarmMillState|null=null;
  private millOffset=0;
  private readonly millDrops=new Set<Phaser.GameObjects.Image>();
  private readonly millDropKeys=new Set<string>();
  private alive=true;
  private updatedAt=0;

  constructor(private readonly scene:Phaser.Scene) {
    this.forecourt=scene.add.graphics().setDepth(-405);
    for(const [l,t,r,b] of FARM_WORK_PATHS){
      this.forecourt.fillStyle(0x8d7351).fillRect(l*S,t*S,(r-l)*S,(b-t)*S);
      this.forecourt.fillStyle(0xc6ad78).fillRect(l*S+3,t*S+3,(r-l)*S-6,(b-t)*S-6);
      this.forecourt.lineStyle(1,0x9b835d,.5);
      for(let y=t*S+10,row=0;y<b*S;y+=12,row++){
        this.forecourt.lineBetween(l*S+4,y,r*S-4,y);
        for(let x=l*S+12+(row%2)*12;x<r*S-3;x+=24)this.forecourt.lineBetween(x,y-10,x,y);
      }
    }
    this.sign=scene.add.text(337*S,127*S,'← 实践园\n北门 →',{fontFamily:FONT,fontSize:'12px',color:'#fff0bf',backgroundColor:'#695237',padding:{x:7,y:5},align:'center'})
      .setOrigin(.5,1).setDepth(127*S);
    for(const shop of FARM_WORKS)this.shops.push(this.paint(shop));
    const board=document.createElement('canvas');board.width=32;board.height=28;const c=board.getContext('2d')!;c.imageSmoothingEnabled=false;
    c.fillStyle='#60452e';c.fillRect(1,2,30,24);c.fillStyle='#cfa469';c.fillRect(3,4,26,20);c.fillStyle='#f1d9a4';c.fillRect(5,6,22,16);c.drawImage(farmItemCanvas('crop_wheat')!,9,6,14,14);
    c.fillStyle='#6b755e';c.fillRect(3,2,3,2);c.fillRect(26,2,3,2);c.fillStyle='#f1d9a4';c.fillRect(4,2,1,1);c.fillRect(27,2,1,1);
    staticTexture(scene,'farm_mill_wheat_sign',board);
    this.millPlaque=scene.add.image(496*S,127.7*S,'farm_mill_wheat_sign').setDepth(128*S+6);
    this.millReady=scene.add.image(496*S+17,127.7*S-17,'__WHITE').setScale(.85).setDepth(128*S+7).setVisible(false);
    this.millLabel=scene.add.text(496*S,127.7*S-19,'磨坊',{fontFamily:FONT,fontSize:'12px',color:'#fff1c6',stroke:'#403b2c',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-15).setVisible(false);
    scene.events.once('shutdown',()=>{this.setMillState(null);this.millPlaque.destroy();this.millReady.destroy();this.millLabel.destroy();removeStaticTexture(scene,'farm_mill_wheat_sign');for(const key of this.millDropKeys)removeStaticTexture(scene,key);});
    scene.events.once('shutdown',()=>{this.alive=false;for(const entry of this.shops)this.drop(entry);});
    void document.fonts.load(`16px ${FONT}`,FARM_WORKS.map(s=>s.name).join('')).catch(()=>undefined).then(()=>{
      if(!this.alive)return;
      for(let i=0;i<this.shops.length;i++){
        const old=this.shops[i],alpha=old.roof.alpha;this.drop(old);this.shops[i]=this.paint(old.shop);this.shops[i].roof.setAlpha(alpha);
      }
    });
  }
  private paint(shop:FarmWork):ShopImages {
    const art=farmWorksArt(shop.kind,shop.width,shop.depth,shop.name);
    const x=shop.x*S-art.ax,y=shop.y*S-art.ay,keys:string[]=[];
    const image=(suffix:string,canvas:HTMLCanvasElement,depth:number)=>{
      const key=`${shop.id}_${suffix}`;keys.push(key);staticTexture(this.scene,key,canvas);
      return this.scene.add.image(x,y,key).setOrigin(0).setDepth(depth);
    };
    const floor=image('floor',art.floor,-400),roof=image('roof',art.roof,shop.y*S+4);
    const interior=art.interiorParts.map((part,i)=>image(`inside_${i}`,part.canvas,y+part.depthY));
    const staffKeys=art.staff.frames.map((canvas,i)=>{const key=`${shop.id}_staff_${i}`;keys.push(key);staticTexture(this.scene,key,canvas);return key;});
    const staff=this.scene.add.image(x+art.staff.x,y+art.staff.y,staffKeys[0]).setOrigin(.5,1).setDepth(y+art.staff.depthY);
    const ownerTag=this.scene.add.text(x+art.staff.x,y+art.staff.y-43,shop.owner.name,{fontFamily:FONT,fontSize:'12px',color:'#fff1c6',stroke:'#403b2c',strokeThickness:3})
      .setOrigin(.5,1).setDepth(1e6-15).setVisible(false);
    art.body.width=art.body.height=1;
    return {shop,floor,roof,interior,keys,staff,staffKeys,staffFrame:0,ownerTag};
  }
  private drop(entry:ShopImages){
    for(const image of [entry.floor,entry.roof,entry.staff,entry.ownerTag,...entry.interior])image.destroy();
    for(const key of entry.keys)removeStaticTexture(this.scene,key);
  }
  setMillState(state:FarmMillState|null,pos?:{x:number;y:number}){
    this.millState=state;this.millOffset=state?state.at-Date.now():0;
    const ready=state?.output.find(Boolean);if(ready){const key=this.millItemKey(ready.item);if(key)this.millReady.setTexture(key);}
    if(!state){this.millReady.setVisible(false);for(const drop of this.millDrops){this.scene.tweens.killTweensOf(drop);drop.destroy();}this.millDrops.clear();return;}
    const effect=state.accepted?state.effect:undefined;
    if(!pos||!effect?.item||!effect.count||!['collect','deposit','withdraw-input'].includes(effect.kind))return;
    const key=this.millItemKey(effect.item);if(!key)return;
    const entering=effect.kind==='deposit',from=entering?{x:pos.x*S,y:pos.y*S-14}:{x:496*S,y:127.7*S-14},to=entering?{x:496*S,y:127.7*S-14}:{x:pos.x*S,y:pos.y*S-14};
    const drop=this.scene.add.image(from.x,from.y,key).setDepth(1e6-14).setScale(.9);this.millDrops.add(drop);
    this.scene.tweens.add({targets:drop,x:(from.x+to.x)/2,y:Math.min(from.y,to.y)-18,duration:180,ease:'Sine.easeOut',onComplete:()=>this.scene.tweens.add({targets:drop,x:to.x,y:to.y,alpha:.25,scale:.5,duration:220,ease:'Sine.easeIn',onComplete:()=>{this.millDrops.delete(drop);drop.destroy();}})});
  }
  private millItemKey(item:string){const key=`farm_mill_drop_${item}`;if(this.scene.textures.exists(key))return key;const source=farmItemCanvas(item);if(!source)return null;staticTexture(this.scene,key,source);this.millDropKeys.add(key);return key;}
  update(now:number,x:number,y:number,visible:boolean){
    const blend=this.updatedAt?1-Math.exp(-Math.min(1000,now-this.updatedAt)/85):1;
    this.updatedAt=now;
    const view=this.scene.cameras.main.worldView;
    this.forecourt.setVisible(visible);this.sign.setVisible(visible);
    const millNear=visible&&Math.hypot(x-496,y-130)<8;
    this.millPlaque.setVisible(visible);const ready=this.millState?.output.some(Boolean),left=this.millState?.batch?Math.ceil(Math.max(0,this.millState.batch.readyAt-now-this.millOffset)/60000):0;
    this.millLabel.setVisible(millNear).setText(ready?'磨坊 · 有成品':this.millState?.batch?`磨坊 · ${left?`${left}分钟`:'待入仓'}`:'磨坊').setColor(ready?'#e5f0b3':'#fff1c6').setScale(1/Math.max(1,this.scene.cameras.main.zoom));
    this.millReady.setVisible(millNear&&!!ready).setY(127.7*S-17+Math.sin(now/300)*1.2);
    if(!visible&&this.millDrops.size){for(const drop of this.millDrops){this.scene.tweens.killTweensOf(drop);drop.destroy();}this.millDrops.clear();}
    for(const e of this.shops){
      const s=e.shop;
      const on=visible && view.right>(s.x-s.width/2-3)*S && view.x<(s.x+s.width/2+3)*S && view.bottom>(s.y-s.depth-5)*S && view.y<(s.y+3)*S;
      for(const part of [e.floor,e.roof,e.staff,...e.interior])part.setVisible(on);
      if(!on){e.ownerTag.setVisible(false);continue;}
      const open=x>s.x-s.width/2-1 && x<s.x+s.width/2+1 && y>s.y-s.depth-1 && y<s.y+3;
      const target=open?0:1;
      e.roof.setAlpha(Phaser.Math.Linear(e.roof.alpha,target,blend));
      if(Math.abs(e.roof.alpha-target)<.01)e.roof.setAlpha(target);
      e.ownerTag.setVisible(open).setScale(1/Math.max(1,this.scene.cameras.main.zoom));
      const frame=Math.floor((now+s.x*17)/650)%e.staffKeys.length;
      if(frame!==e.staffFrame){e.staff.setTexture(e.staffKeys[frame]);e.staffFrame=frame;}
    }
  }
  inspect(){return this.shops.map(e=>({id:e.shop.id,roofAlpha:e.roof.alpha,visible:e.floor.visible,interiorParts:e.interior.length,depths:e.interior.map(p=>p.depth),
    owner:e.shop.owner.name,ownerFrame:e.staffFrame,ownerDepth:e.staff.depth,ownerVisible:e.staff.visible&&e.roof.alpha<.1}));}
  inspectMill(){return {plaqueVisible:this.millPlaque.visible,plaqueTint:this.millPlaque.tintTopLeft,label:this.millLabel.text,labelVisible:this.millLabel.visible,readyVisible:this.millReady.visible,readyTexture:this.millReady.texture.key,drops:this.millDrops.size};}
}

export function drawFarmWorksOverview(canvas:HTMLCanvasElement,scale:number){
  const c=canvas.getContext('2d')!;
  for(const [l,t,r,b] of FARM_WORK_PATHS){c.fillStyle='#c6ad78';c.fillRect(l*scale,t*scale,(r-l)*scale,(b-t)*scale);}
  for(const s of FARM_WORKS){
    const [l,t,r,b]=farmWorkBounds(s);c.fillStyle='#65533e';c.fillRect(l*scale,t*scale,(r-l)*scale,(b-t)*scale);
    c.fillStyle=s.color;c.fillRect(l*scale,(t-1)*scale,(r-l)*scale,(b-t)*scale);
    c.fillStyle='#ddc69b';c.fillRect(l*scale,(b-1)*scale,(r-l)*scale,scale);
    c.fillStyle='#493d2e';c.fillRect((s.x-1.8)*scale,(b-1)*scale,3.6*scale,scale);
    c.fillStyle='rgba(255,240,197,.4)';c.fillRect(l*scale,(t+(b-t)*.4)*scale,(r-l)*scale,Math.max(1,scale*.3));
  }
}
