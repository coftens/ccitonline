import Phaser from 'phaser';
import {FARM_AREA,type FarmView} from '@cziu/shared';
import {farmAtlasCrop} from '../art/farmAssets';
import {PX_PER_M as S} from '../art/ground';
import {staticTexture,removeStaticTexture} from '../rendering/texture';

export const FARM_ENTRANCE_WELL={x:235.5,y:211,stand:{x:234,y:211.4}} as const;
export const FARM_ENTRANCE_SIGN={x:223,y:211,stand:{x:223,y:212}} as const;
const SIGN=FARM_ENTRANCE_SIGN,FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
export type FarmEntranceTarget='gate'|'water'|'sign';
/** Public wayfinding, private refill, no new collision or permanent screen buttons. */
export class FarmEntranceLayer {
 private readonly sign:Phaser.GameObjects.Image;
 private readonly well:Phaser.GameObjects.Image;
 private readonly water:Phaser.GameObjects.Graphics;
 private readonly marker:Phaser.GameObjects.Graphics;
 private readonly label:Phaser.GameObjects.Text;
 private visible=false;private field=false;private refillAt=-Infinity;
 constructor(private readonly scene:Phaser.Scene){
  staticTexture(scene,'farm_entrance_sign',farmAtlasCrop('entrance',0,0,112,82));staticTexture(scene,'farm_entrance_well',farmAtlasCrop('entrance',0,84,48,80));
  this.sign=scene.add.image(SIGN.x*S,SIGN.y*S,'farm_entrance_sign').setOrigin(.5,1).setDepth(SIGN.y*S);
  this.well=scene.add.image(FARM_ENTRANCE_WELL.x*S,FARM_ENTRANCE_WELL.y*S,'farm_entrance_well').setOrigin(.5,1).setDepth(FARM_ENTRANCE_WELL.y*S);
  this.water=scene.add.graphics().setDepth(FARM_ENTRANCE_WELL.y*S+.1);this.marker=scene.add.graphics().setDepth(-410);
  this.label=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c5',stroke:'#4b3525',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-20);
  scene.events.once('shutdown',()=>this.destroy());
 }
 update(visible:boolean,view:FarmView|null,pos:{x:number;y:number},tint:number,now:number){
  this.visible=visible;this.field=!!view&&view.space!=='greenhouse';this.sign.setVisible(visible).setTint(tint);this.well.setVisible(visible&&this.field).setTint(tint);this.water.clear();this.marker.clear();this.label.setVisible(false);
  if(!visible)return;const near=Math.hypot(pos.x-FARM_AREA.gate.x,pos.y-FARM_AREA.gate.y)<=5,zoom=this.scene.cameras.main.zoom;
  if(near){const x=FARM_AREA.gate.x*S,y=FARM_AREA.gate.y*S;this.marker.lineStyle(1,0xf2d69b,.55).lineBetween(x-7,y-5,x,y+1).lineBetween(x,y+1,x+7,y-5);this.label.setText(this.field?'返回校园':'进入菜园').setPosition(x,y+17).setScale(1/zoom).setVisible(true);}
  if(this.field){const x=FARM_ENTRANCE_WELL.x*S,y=FARM_ENTRANCE_WELL.y*S;this.water.lineStyle(1,0xadd6d9,.55).lineBetween(x-5,y-24,x+3,y-24).lineBetween(x-2,y-22,x+5,y-22);
   if(view?.mine&&Math.hypot(pos.x-FARM_ENTRANCE_WELL.x,pos.y-FARM_ENTRANCE_WELL.y)<=3)this.label.setText('补水').setPosition(x,y-81).setScale(1/zoom).setVisible(true);
   const t=(now-this.refillAt)/850;if(t>=0&&t<=1){for(let i=0;i<4;i++){const k=(t+i*.16)%1;this.water.fillStyle(0xa9e3e5,1-k).fillRect(x-5+i*3,y-23+Math.round(k*13),1,2);}this.water.lineStyle(1,0xd3f6eb,1-t).strokeEllipse(x,y-22,9+t*12,3+t*5);}
  }
 }
 pick(X:number,Y:number):FarmEntranceTarget|null{
  if(!this.visible)return null;
  if(this.field&&X>=this.well.x-24&&X<=this.well.x+24&&Y>=this.well.y-76&&Y<=this.well.y)return 'water';
  if(X>=this.sign.x-52&&X<=this.sign.x+52&&Y>=this.sign.y-82&&Y<=this.sign.y)return 'sign';
  return Math.abs(X-FARM_AREA.gate.x*S)<=2.5*S&&Y>=(FARM_AREA.gate.y-1.7)*S&&Y<=(FARM_AREA.gate.y+1.5)*S?'gate':null;
 }
 refill(){this.refillAt=performance.now();}
 inspect(){return{visible:this.visible,field:this.field,sign:{x:this.sign.x,y:this.sign.y,visible:this.sign.visible},well:{x:this.well.x,y:this.well.y,visible:this.well.visible},label:this.label.visible?this.label.text:null,refilling:performance.now()-this.refillAt<850};}
 destroy(){this.sign.destroy();this.well.destroy();this.water.destroy();this.marker.destroy();this.label.destroy();removeStaticTexture(this.scene,'farm_entrance_sign');removeStaticTexture(this.scene,'farm_entrance_well');}
}
