import Phaser from 'phaser';
import { FARM_SHARE_RULES,FARM_SHARE_STATIONS,ITEM_BY_ID,farmShareSlotPoint,
  type FarmShareBasket,type FarmShareEffect,type FarmShareState,type FarmShareStationId } from '@cziu/shared';
import { FARM_SHARING_ART,farmSharingArt } from '../art/farmSharingArt';
import { farmItemCanvas } from '../art/farmItemAtlas';
import { itemIcon } from '../art/items';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture,removeStaticTexture } from '../rendering/texture';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
type Slot={station:FarmShareStationId;slot:number;x:number;y:number;basket:Phaser.GameObjects.Image;food:Phaser.GameObjects.Image;count:Phaser.GameObjects.Text;data:FarmShareBasket|null};
type Table={x:number;y:number;floor:Phaser.GameObjects.Image;body:Phaser.GameObjects.Image;signFace:Phaser.GameObjects.Image;wash:Phaser.GameObjects.Image;lamps:Phaser.GameObjects.Image;pool:Phaser.GameObjects.Image;sign:Phaser.GameObjects.Text;hint:Phaser.GameObjects.Text};

/** Restore warm material colour only within the two lanterns' light, with stepped pixel falloff. */
function lanternWash(body:HTMLCanvasElement,signFace:HTMLCanvasElement):HTMLCanvasElement{
  const cv=document.createElement('canvas');cv.width=body.width;cv.height=body.height;
  const c=cv.getContext('2d',{willReadFrequently:true})!;c.drawImage(body,0,0);c.drawImage(signFace,0,0);
  const data=c.getImageData(0,0,cv.width,cv.height),p=data.data;
  for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){
    const i=(y*cv.width+x)*4;if(!p[i+3])continue;
    const distance=Math.min(...FARM_SHARING_ART.lampCenters.map(l=>((x-l.x)/84)**2+((y-l.y)/62)**2));
    // Lamps are under the awning: their light must not draw large bright circles across its roof.
    const falloff=Math.max(0,1-distance),underAwning=Math.min(1,Math.max(0,(y-49)/7));
    const strength=Math.round(falloff*falloff*.68*underAwning*24)/24;
    p[i]=Math.min(255,Math.round(p[i]*1.08));p[i+1]=Math.round(p[i+1]*.91);p[i+2]=Math.round(p[i+2]*.64);p[i+3]=Math.round(p[i+3]*strength);
  }
  c.putImageData(data,0,0);return cv;
}
function lanternPool():HTMLCanvasElement{
  const cv=document.createElement('canvas');cv.width=136;cv.height=48;const c=cv.getContext('2d')!;
  for(let y=0;y<48;y+=2)for(let x=0;x<136;x+=2){const d=((x-68)/68)**2+((y-24)/24)**2;if(d>1)continue;c.fillStyle=`rgba(236,174,83,${d<.25?.19:d<.55?.12:.055})`;c.fillRect(x,y,2,2);}
  return cv;
}

/** Campus scenery and server-confirmed hand-offs; never reads or changes a private farm. */
export class FarmSharingLayer {
  private state:FarmShareState|null=null;
  private readonly tables:Table[]=[];
  private readonly slots:Slot[]=[];
  private readonly keys=new Set<string>();
  private readonly loading=new Map<string,HTMLImageElement>();
  private readonly flying=new Set<Phaser.GameObjects.Image>();
  private readonly waitingEffects=new Map<string,{effect:FarmShareEffect;at:number}>();
  private readonly seenEffects=new Set<string>();
  private active=false;
  private offset=0;
  private illumination=0;
  private worldTint=0xffffff;
  private destroyed=false;

  constructor(private readonly scene:Phaser.Scene){
    const art=farmSharingArt();this.texture('farm_share_floor',art.floor);this.texture('farm_share_body',art.body);this.texture('farm_share_basket',art.basket);
    this.texture('farm_share_sign',art.signFace);this.texture('farm_share_lanterns',art.lamps);this.texture('farm_share_wash',lanternWash(art.body,art.signFace));this.texture('farm_share_pool',lanternPool());
    for(const station of FARM_SHARE_STATIONS){
      const x=station.x*S,y=station.y*S;
      const floor=scene.add.image(x-FARM_SHARING_ART.ax,y-FARM_SHARING_ART.ay,'farm_share_floor').setOrigin(0).setDepth(-410).setVisible(false);
      const body=scene.add.image(x-FARM_SHARING_ART.ax,y-FARM_SHARING_ART.ay,'farm_share_body').setOrigin(0).setDepth(y).setVisible(false);
      const signFace=scene.add.image(body.x,body.y,'farm_share_sign').setOrigin(0).setDepth(y+.1).setVisible(false);
      const wash=scene.add.image(body.x,body.y,'farm_share_wash').setOrigin(0).setDepth(y+.2).setName('light').setVisible(false);
      const lamps=scene.add.image(body.x,body.y,'farm_share_lanterns').setOrigin(0).setDepth(y+.3).setName('light').setVisible(false);
      const pool=scene.add.image(x,y+5,'farm_share_pool').setOrigin(.5,.5).setDepth(-409).setName('light').setVisible(false);
      const sign=scene.add.text(x,y+FARM_SHARING_ART.signY,'丰收分享',{fontFamily:FONT,fontSize:'12px',color:'#fff0c7',stroke:'#352414',strokeThickness:1}).setResolution(1).setOrigin(0).setDepth(y+.5).setVisible(false);
      const hint=scene.add.text(x,y+FARM_SHARING_ART.hintY,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#54452e',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      this.tables.push({x:station.x,y:station.y,floor,body,signFace,wash,lamps,pool,sign,hint});
      for(let slot=0;slot<FARM_SHARE_RULES.slots;slot++){
        const p=farmShareSlotPoint(station.id,slot)!;
        this.slots.push({station:station.id,slot,...p,data:null,
          basket:scene.add.image(p.x*S,p.y*S+FARM_SHARING_ART.basketY,'farm_share_basket').setOrigin(.5,1).setDepth(y+1).setVisible(false),
          food:scene.add.image(p.x*S,p.y*S-39,'__WHITE').setOrigin(.5,.5).setDepth(y+2).setVisible(false),
          count:scene.add.text(p.x*S+10,p.y*S-21,'',{fontFamily:FONT,fontSize:'12px',color:'#fff4d1',backgroundColor:'#573b22',padding:{x:2,y:0}}).setResolution(1).setOrigin(1,1).setDepth(y+3).setVisible(false)});
      }
    }
    void document.fonts.load(`12px ${FONT}`,'丰收分享').catch(()=>undefined).then(()=>{if(!this.destroyed){for(const table of this.tables){table.sign.updateText();table.hint.updateText();}for(const slot of this.slots)slot.count.updateText();}});
    scene.events.once('shutdown',()=>this.destroy());
  }
  private texture(key:string,canvas:HTMLCanvasElement){if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,canvas);this.keys.add(key);}}
  private foodTexture(item:string):string|null{
    const key=`farm_share_food_${item}`;if(this.scene.textures.exists(key))return key;
    const art=farmItemCanvas(item);if(art){this.texture(key,art);return key;}
    if(!this.loading.has(key)){
      const image=new Image();this.loading.set(key,image);
      image.onload=()=>{this.loading.delete(key);if(this.destroyed)return;const cv=document.createElement('canvas');cv.width=image.naturalWidth;cv.height=image.naturalHeight;cv.getContext('2d')!.drawImage(image,0,0);this.texture(key,cv);};
      image.onerror=()=>this.loading.delete(key);image.src=itemIcon(item);
    }
    return null;
  }
  receive(state:FarmShareState|null){
    if(this.destroyed)return;
    if(!state||state.line!==this.state?.line)this.clearEffects();
    this.state=state;this.offset=state?state.at-Date.now():0;
    for(const slot of this.slots){slot.data=state?.baskets.find(b=>b.station===slot.station&&b.slot===slot.slot)??null;if(slot.data)this.foodTexture(slot.data.item);}
  }
  update(_now:number,pos:{x:number;y:number},active:boolean,dark=0,tint=0xffffff){
    if(this.destroyed)return;if(this.active&&!active)this.clearEffects();this.active=active;
    const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom,now=Date.now()+this.offset;
    // the canvas's CSS width as the scale manager knows it: reading it from the page would force a layout every frame
    const scale=this.scene.scale.width/Math.max(1,this.scene.scale.displaySize.width)/z;
    const light=Math.max(0,Math.min(1,(dark-.2)/.65));this.illumination=light*light*(3-2*light);this.worldTint=tint;
    const lit=(channel:number,warm:number)=>Math.round(channel+(warm-channel)*this.illumination*.7);
    const basketTint=(lit(tint>>16,250)<<16)|(lit((tint>>8)&255,223)<<8)|lit(tint&255,176);
    const nearest=active?this.nearest(pos.x,pos.y,5):null;
    for(const table of this.tables){
      const x=table.x*S,y=table.y*S,on=active&&x+80>v.x&&x-80<v.right&&y+12>v.y&&y-FARM_SHARING_ART.ay<v.bottom;
      table.floor.setVisible(on);table.body.setVisible(on);table.signFace.setVisible(on);table.sign.setVisible(on).setPosition(Math.round(x-table.sign.width/2),Math.round(y+FARM_SHARING_ART.signY-table.sign.height/2));
      for(const light of [table.wash,table.lamps,table.pool])light.setVisible(on&&this.illumination>0).setAlpha(this.illumination);
      const slot=nearest?this.slots.find(s=>s.station===nearest.station&&s.slot===nearest.slot&&s.y===table.y):undefined;
      const data=slot?.data&&slot.data.expiresAt>now?slot.data:null;
      table.hint.setVisible(on&&!!slot&&table.hint.y>=v.y+36*scale).setScale(scale).setText(data?`${ITEM_BY_ID[data.item]?.name??'食物'} · ${data.remaining}份\n${data.mine?'我的分享':data.claimed?'已领过一份':data.canTake?`${data.ownerName}请你尝尝`:data.audience==='relations'?'仅分享给关系同学':'点篮子领取一份'}`:'空篮位 · 放下你的收获');
    }
    for(const slot of this.slots){
      const p=slot.x*S,q=slot.y*S,data=slot.data,on=active&&p+18>v.x&&p-18<v.right&&q>v.y&&q-52<v.bottom&&!!data&&data.expiresAt>now&&data.remaining>0;
      slot.basket.setVisible(on);slot.count.setVisible(on).setScale(scale).setText(data?String(data.remaining):'');
      const texture=on&&data?this.foodTexture(data.item):null;slot.food.setVisible(on&&!!texture);if(texture)slot.food.setTexture(texture);
      // These objects sit directly on the lit counter; they still retain the surrounding night colour.
      if(on){slot.basket.setTint(basketTint);slot.food.setTint(basketTint);}
    }
    for(const [id,pending]of this.waitingEffects){
      if(!active||performance.now()-pending.at>1500){this.waitingEffects.delete(id);continue;}
      const texture=this.foodTexture(pending.effect.item);if(texture){this.waitingEffects.delete(id);this.playEffect(pending.effect,texture);}
    }
  }
  pick(X:number,Y:number):{station:FarmShareStationId;slot:number}|null{
    if(!this.active)return null;
    const target=this.slots.find(s=>Math.abs(X-s.x*S)<=16&&Y>=s.y*S-52&&Y<=s.y*S-15);
    return target?{station:target.station,slot:target.slot}:null;
  }
  nearest(x:number,y:number,radius=4):{station:FarmShareStationId;slot:number}|null{
    if(!this.active)return null;
    const slot=this.slots.filter(s=>Math.hypot(s.x-x,s.y-y)<=radius).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
    return slot?{station:slot.station,slot:slot.slot}:null;
  }
  effect(effect:FarmShareEffect){
    if(this.destroyed||!this.active||this.seenEffects.has(effect.id))return;
    this.seenEffects.add(effect.id);if(this.seenEffects.size>96)this.seenEffects.delete(this.seenEffects.values().next().value!);
    const texture=this.foodTexture(effect.item);if(!texture){if(this.waitingEffects.size<12)this.waitingEffects.set(effect.id,{effect,at:performance.now()});return;}this.playEffect(effect,texture);
  }
  private playEffect(effect:FarmShareEffect,texture:string){
    const slot=farmShareSlotPoint(effect.station,effect.slot);if(!slot||this.flying.size>=12)return;
    const from=effect.kind==='place'?{x:effect.x*S+8,y:effect.y*S-14}:{x:slot.x*S,y:slot.y*S-39};
    const to=effect.kind==='place'?{x:slot.x*S,y:slot.y*S-39}:{x:effect.x*S+8,y:effect.y*S-14};
    const fromDepth=(effect.kind==='place'?effect.y:slot.y)*S+4,toDepth=(effect.kind==='place'?slot.y:effect.y)*S+4;
    const icon=this.scene.add.image(from.x,from.y,texture).setDepth(fromDepth).setScale(1.1).setTint(this.worldTint);this.flying.add(icon);
    this.scene.tweens.add({targets:icon,y:from.y-12,duration:110,ease:'Sine.easeOut',onComplete:()=>{
      if(!this.flying.has(icon))return;
      this.scene.tweens.add({targets:icon,x:to.x,y:to.y,scaleX:.65,scaleY:.65,alpha:.2,duration:260,ease:'Sine.easeIn',onUpdate:tween=>icon.setDepth(Phaser.Math.Linear(fromDepth,toDepth,tween.progress)),onComplete:()=>{this.flying.delete(icon);icon.destroy();}});
    }});
  }
  private clearEffects(){for(const image of this.flying){this.scene.tweens.killTweensOf(image);image.destroy();}this.flying.clear();this.waitingEffects.clear();this.seenEffects.clear();}
  inspect(){return {active:this.active,line:this.state?.line??null,illumination:this.illumination,tables:this.tables.map(t=>({x:t.x,y:t.y,visible:t.body.visible,bodyTint:t.body.tintTopLeft,signColor:t.sign.style.color,lit:t.lamps.visible,lightDepth:t.lamps.depth,bodyDepth:t.body.depth})),slots:this.slots.map(s=>({station:s.station,slot:s.slot,id:s.data?.id??null,item:s.data?.item??null,remaining:s.data?.remaining??0,visible:s.basket.visible,foodVisible:s.food.visible,foodTexture:s.food.texture.key})),flying:this.flying.size,textures:this.keys.size};}
  destroy(){if(this.destroyed)return;this.destroyed=true;this.clearEffects();for(const image of this.loading.values())image.onload=image.onerror=null;this.loading.clear();for(const table of this.tables){for(const object of [table.floor,table.body,table.signFace,table.wash,table.lamps,table.pool,table.sign,table.hint])object.destroy();}for(const slot of this.slots){slot.basket.destroy();slot.food.destroy();slot.count.destroy();}for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
