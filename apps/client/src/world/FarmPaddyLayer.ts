import Phaser from 'phaser';
import {FARM_ECO_CHANNEL,FARM_PADDY_RULES,FARM_AREA,FARM_PLANT_BY_ID,farmRiceIrrigated,farmPlantNaturallyIrrigated,farmPaddyGrowthMultiplier,farmCellCenter,type FarmView} from '@cziu/shared';
import {PX_PER_M as S} from '../art/ground';
import {staticTexture,removeStaticTexture} from '../rendering/texture';

const FONT="'Fusion Pixel 12px Proportional SC',sans-serif";
/** A shallow garden channel outside the continuous field, never a public-map collision change. */
export class FarmPaddyLayer{
  private view:FarmView|null=null;
  private readonly bed:Phaser.GameObjects.Image;
  private readonly surface:Phaser.GameObjects.Graphics;
  private readonly hint:Phaser.GameObjects.Text;
  private readonly keys:string[]=[];
  private activeRice=0;
  private surfaceTint=0xffffff;
  private rice:{c:number;r:number}[]=[];
  constructor(private readonly scene:Phaser.Scene){
    const channel=FARM_ECO_CHANNEL,cv=document.createElement('canvas');cv.width=channel.width*S;cv.height=channel.height*S;
    const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
    c.fillStyle='#596756';c.fillRect(0,0,cv.width,cv.height);c.fillStyle='#94a188';c.fillRect(1,0,cv.width-2,2);c.fillStyle='#3f727c';c.fillRect(3,3,cv.width-6,10);c.fillStyle='#68a1a6';c.fillRect(4,4,cv.width-8,2);c.fillStyle='#38575b';c.fillRect(3,12,cv.width-6,1);c.fillStyle='#b4b89a';c.fillRect(1,14,cv.width-2,1);
    for(let x=0;x<cv.width;x+=13){c.fillStyle=x%2?'#546b55':'#788c70';c.fillRect(x,0,1,3);c.fillRect(x+7,13,1,3);c.fillStyle='#b2b799';c.fillRect(x+3,0,5,1);}
    // Small inlet grilles and reeds, all confined to the existing channel's one-metre strip.
    for(const x of [8,cv.width-20]){c.fillStyle='#596867';c.fillRect(x,4,10,8);c.fillStyle='#abc1b1';for(let k=1;k<9;k+=3)c.fillRect(x+k,5,1,6);}
    const key='farm_eco_channel';staticTexture(scene,key,cv);this.keys.push(key);
    this.bed=scene.add.image(channel.x*S,channel.y*S,key).setOrigin(0).setDepth(-411).setVisible(false);
    this.surface=scene.add.graphics().setDepth(-410).setVisible(false);
    this.hint=scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#e2f1cd',stroke:'#365559',strokeThickness:3,align:'center'}).setOrigin(.5,1).setDepth(1e6-19).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }
  setView(view:FarmView|null){this.view=view;const on=!!view&&view.space!=='greenhouse';this.rice=on?view!.plots.filter(p=>!p.witheredAt&&farmPlantNaturallyIrrigated(p.crop?FARM_PLANT_BY_ID[p.crop]:null,{space:'field',medium:'ground',c:p.c,r:p.r})):[];this.bed.setVisible(on);this.surface.setVisible(on);this.hint.setVisible(false);}
  update(now:number,pos:{x:number;y:number},aim:{c:number;r:number;crop:string;tool:string|null}|null,tint=0xffffff){
    this.surfaceTint=tint;
    this.surface.clear();this.hint.setVisible(false);this.activeRice=0;if(!this.view||this.view.space==='greenhouse')return;
    const channel=FARM_ECO_CHANNEL,v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom,phase=Math.floor(now/350)%8;
    const colour=(rgb:number)=>((Math.round((rgb>>16)*(tint>>16)/255))<<16)|(Math.round(((rgb>>8)&255)*((tint>>8)&255)/255)<<8)|Math.round((rgb&255)*(tint&255)/255);
    if(v.bottom>=channel.y*S&&v.y<=(channel.y+channel.height)*S){
      const l=Math.max(channel.x*S+24,Math.floor(v.x/40)*40),r=Math.min((channel.x+channel.width)*S-24,v.right);
      for(let x=l;x<r;x+=40)this.surface.fillStyle(colour(0xa3d1ca),.38).fillRect(x+phase,channel.y*S+7+(x%3),8,1);
    }
    for(const p of this.rice){
      const at=farmCellCenter(p.c,p.r);if(at.x*S<v.x-32||at.x*S>v.right+32||at.y*S<v.y-32||at.y*S>v.bottom+32)continue;
      this.activeRice++;this.surface.fillStyle(colour(0x8db6b0),.18).fillRect(at.x*S-12,at.y*S-10,24,20);
      this.surface.fillStyle(colour(0xc2dace),.55).fillRect(at.x*S-9+(p.c+phase)%4,at.y*S+5,6,1).fillRect(at.x*S+3,at.y*S-7,4,1);
    }
    if(aim?.tool==='seed'&&(aim.crop==='rice'||aim.crop==='taro')&&Math.hypot(farmCellCenter(aim.c,aim.r).x-pos.x,farmCellCenter(aim.c,aim.r).y-pos.y)<=5){
      const at=farmCellCenter(aim.c,aim.r),pot=!!this.view.pots?.some(p=>p.c===aim.c&&p.r===aim.r),irrigated=!pot&&farmRiceIrrigated(aim.c,aim.r),base=FARM_PLANT_BY_ID[aim.crop].minutes,minutes=Math.round(base*(irrigated?farmPaddyGrowthMultiplier(aim.crop,aim.c,aim.r):1));
      const src=channel.sourceCells,range=FARM_PADDY_RULES.range,first=farmCellCenter(Math.max(0,src.c-range),Math.max(0,src.r-range)),last=farmCellCenter(Math.min(FARM_AREA.cols-1,src.c+src.cols-1+range),FARM_AREA.rows-1);
      this.surface.lineStyle(1,colour(0xb1d7cd),.6).strokeRect((first.x-1)*S,(first.y-1)*S,(last.x-first.x+2)*S,(last.y-first.y+2)*S);
      this.hint.setText(`${irrigated?'生态沟灌溉 · 免浇水':pot?'盆栽 · 需要浇水':aim.crop==='rice'?'普通稻田 · 需要浇水':'普通芋田 · 需要浇水'}\n基础${minutes}分钟`).setPosition(at.x*S,at.y*S-42).setScale(1/z).setVisible(true);
    }else{
      const x=Math.max(channel.x+2,Math.min(channel.x+channel.width-2,pos.x));
      if(Math.hypot(pos.x-x,pos.y-channel.y)<8)this.hint.setText('生态沟 · 三格内灌溉稻谷和芋头').setPosition(x*S,(channel.y+channel.height)*S+17/z).setScale(1/z).setVisible(true);
    }
  }
  inspect(){return {visible:this.bed.visible,channel:{...FARM_ECO_CHANNEL},visibleIrrigatedRice:this.activeRice,hint:this.hint.visible?this.hint.text:null,bedTint:this.bed.tintTopLeft,surfaceTint:this.surfaceTint};}
  destroy(){this.bed.destroy();this.surface.destroy();this.hint.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);}
}
