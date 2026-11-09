import Phaser from 'phaser';
import { FARM_DELIVERY_POINTS } from '@cziu/shared';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture, removeStaticTexture } from '../rendering/texture';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const WIDTH=128,HEIGHT=112,AX=64,AY=106;
interface Stall {floor:Phaser.GameObjects.Image;body:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text;x:number;y:number;keys:string[]}

function canvas(){const cv=document.createElement('canvas');cv.width=WIDTH;cv.height=HEIGHT;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;return{cv,c};}

/** A compact wooden receiving desk; the interaction point is the clear apron in front. */
export function farmProcurementArt():{floor:HTMLCanvasElement;body:HTMLCanvasElement;ax:number;ay:number}{
  const a=canvas(),b=canvas(),f=a.c,c=b.c;
  const box=(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const frame=(x:number,y:number,w:number,h:number,fill:string)=>{box(c,x,y,w,h,'#5e4633');box(c,x+2,y+2,w-4,h-4,fill);};
  const line=(x:number,y:number,u:number,v:number,color:string)=>{const n=Math.max(1,Math.abs(u-x),Math.abs(v-y));for(let i=0;i<=n;i++)box(c,Math.round(x+(u-x)*i/n),Math.round(y+(v-y)*i/n),1,1,color);};
  // Separate shadow and paved unloading apron stay under visitors' feet.
  box(f,6,72,116,30,'#a99974');box(f,8,74,112,26,'#d3c6a0');
  for(let y=76;y<101;y+=8)for(let x=10+(y%3)*4;x<117;x+=18){box(f,x,y,16,6,'#e0d4b0');box(f,x,y+6,16,1,'#b7a989');}
  box(f,13,81,104,7,'rgba(68,50,31,.18)');
  // Back board, striped shade and stout posts.
  frame(18,17,91,45,'#b9915c');
  for(let y=22;y<60;y+=9){box(c,20,y,87,1,'#d5b37a');box(c,20,y+7,87,1,'#927045');}
  for(const x of [15,108]){box(c,x,13,6,72,'#664c35');box(c,x+1,13,2,71,'#c39c65');box(c,x-1,13,8,4,'#dfc38e');}
  box(c,11,9,106,9,'#426d5a');
  for(let x=13;x<115;x+=14)box(c,x,9,7,8,'#e3d09a');
  box(c,10,17,108,3,'#75613e');
  frame(34,22,61,21,'#eee1b9');box(c,38,25,53,1,'#fff1cc');
  c.font=`12px ${FONT}`;c.textBaseline='middle';c.textAlign='center';c.fillStyle='#4e633f';c.fillText('食堂采购',64,33);
  // Pinned order sheets, handwritten tally marks and a produce sketch.
  frame(24,46,20,18,'#e9dbb1');box(c,27,49,14,1,'#9a835d');box(c,27,52,10,1,'#9a835d');box(c,27,56,12,1,'#9a835d');box(c,32,45,4,2,'#ad6842');
  frame(81,46,20,18,'#e9dbb1');box(c,85,50,11,7,'#89a565');box(c,88,48,3,3,'#587b40');box(c,89,58,7,1,'#ad8b56');
  // Counter, edge wear, drawers, iron pulls and sturdy legs.
  box(c,24,68,6,20,'#68503a');box(c,99,68,6,20,'#68503a');
  frame(20,63,89,19,'#b58d55');box(c,20,63,89,3,'#e5c78e');box(c,22,67,85,1,'#805f3c');
  for(const x of [25,52,79]){frame(x,70,24,9,'#a17b4c');box(c,x+9,73,7,2,'#d7cf9e');box(c,x+3,71,3,1,'#caa46b');}
  line(31,64,39,65,'#f2d49a');line(72,64,80,65,'#8c6840');
  // Bench scale with a metal tray and its small dial.
  box(c,50,58,23,5,'#466c64');box(c,54,49,15,11,'#8caaa0');box(c,56,51,11,7,'#d9d8b3');
  line(61,56,63,52,'#635e42');box(c,47,46,29,4,'#c6d2ba');box(c,48,50,27,1,'#67867a');
  // Clipboard and pencil occupy the opposite side, never the walking apron.
  frame(80,56,20,8,'#e6d8a8');box(c,86,55,8,2,'#7c8a71');box(c,84,59,11,1,'#ad976d');line(98,54,104,61,'#b06e42');
  const crate=(x:number,y:number,color:string)=>{
    frame(x,y,25,20,'#a77f4c');for(let yy=y+6;yy<y+18;yy+=6)box(c,x+2,yy,21,2,'#d3ad70');
    box(c,x+4,y+2,3,16,'#dab77e');box(c,x+18,y+2,3,16,'#b89158');
    for(let n=0;n<3;n++){box(c,x+5+n*6,y-4+(n%2),6,6,color);box(c,x+7+n*6,y-6,2,3,'#537741');box(c,x+6+n*6,y-3,2,1,'#e3c885');}
  };
  crate(4,67,'#9bb763');crate(99,69,'#c77d51');
  // Empty delivery basket beneath the shelf and a neatly folded cloth.
  frame(42,83,40,10,'#9c7848');for(let x=45;x<79;x+=8)box(c,x,85,2,6,'#d5b071');box(c,44,83,36,2,'#dfbc82');
  box(c,28,57,15,7,'#acc0aa');box(c,29,58,3,6,'#e1e0ba');
  // Brass fittings anchor the scenery to the timber instead of floating labels.
  for(const [x,y] of [[17,22],[110,22],[17,74],[110,74]]){box(c,x,y,2,2,'#d7be7c');box(c,x+1,y+1,1,1,'#705f41');}
  return {floor:a.cv,body:b.cv,ax:AX,ay:AY};
}

export class FarmProcurementLayer {
  private readonly stalls:Stall[]=[];
  private alive=true;
  constructor(private readonly scene:Phaser.Scene){
    for(const point of FARM_DELIVERY_POINTS){
      const art=farmProcurementArt(),keys=[`farm_procurement_${point.place}_floor`,`farm_procurement_${point.place}_body`];
      staticTexture(scene,keys[0],art.floor);staticTexture(scene,keys[1],art.body);
      const x=point.x*S-art.ax,y=point.y*S-art.ay;
      const floor=scene.add.image(x,y,keys[0]).setOrigin(0).setDepth(-410);
      const body=scene.add.image(x,y,keys[1]).setOrigin(0).setDepth(point.y*S-16);
      const label=scene.add.text(point.x*S,point.y*S-110,point.name,{fontFamily:FONT,fontSize:'12px',color:'#fff0bd',stroke:'#58482f',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      this.stalls.push({floor,body,label,x:point.x,y:point.y,keys});
    }
    scene.events.once('shutdown',()=>this.destroy());
    void document.fonts.load(`12px ${FONT}`,'食堂采购第一第二').catch(()=>undefined).then(()=>{
      if(!this.alive)return;
      for(const stall of this.stalls){const art=farmProcurementArt();stall.body.setTexture('__WHITE');removeStaticTexture(scene,stall.keys[1]);staticTexture(scene,stall.keys[1],art.body);stall.body.setTexture(stall.keys[1]);art.floor.width=art.floor.height=1;}
    });
  }
  update(pos:{x:number;y:number},visible:boolean){
    if(!this.alive)return;const camera=this.scene.cameras.main,v=camera.worldView;
    for(const stall of this.stalls){const x=stall.x*S,y=stall.y*S,on=visible&&x>v.x-100&&x<v.right+100&&y>v.y-20&&y<v.bottom+130;
      stall.floor.setVisible(on);stall.body.setVisible(on);stall.label.setVisible(on&&Math.hypot(pos.x-stall.x,pos.y-stall.y)<15).setScale(1/Math.max(1,camera.zoom));
    }
  }
  destroy(){if(!this.alive)return;this.alive=false;for(const stall of this.stalls){stall.floor.destroy();stall.body.destroy();stall.label.destroy();for(const key of stall.keys)removeStaticTexture(this.scene,key);}this.stalls.length=0;}
}
