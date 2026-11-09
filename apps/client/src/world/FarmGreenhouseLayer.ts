import Phaser from 'phaser';
import { FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_RESTORATION_RULES,FARM_RESTORATION_NODES,FARM_RESTORATION_BENCH,farmRestorationPoint,
  type FarmView,type FarmRestorationState,type FarmRestorationTarget,type FarmRestorationNode,type FarmRestorationEffect } from '@cziu/shared';
import { farmAtlas,farmAtlasCrop } from '../art/farmAssets';
import { farmGreenhouseRestorationArt,farmGreenhouseRepairNodeArt,farmGreenhouseRepairSignArt,farmGreenhouseRepairStockArt,type FarmGreenhouseRestorationStage } from '../art/farmGreenhouseRestorationArt';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture,removeStaticTexture } from '../rendering/texture';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const TILE=32,WIDTH=18*TILE,HEIGHT=16*TILE,WALL_HEIGHT=112;
const FLOOR_X=(FARM_GREENHOUSE_AREA.x-6)*S,FLOOR_Y=(FARM_GREENHOUSE_AREA.y-6)*S;
const REFILL_FEEDBACK_MS=900;

function canvas(width:number,height:number){const cv=document.createElement('canvas');cv.width=width;cv.height=height;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;return {cv,c};}
function insideAtlas(){const source=farmAtlas('greenhouse');if(!source)throw new Error('Greenhouse interior atlas is not loaded');return source;}
function furnishingAtlas(){const source=farmAtlas('townInterior');if(!source)throw new Error('Greenhouse furnishing atlas is not loaded');return source;}

/** User source Buildings/houses..png: the complete repaired greenhouse, including roof and door. */
export function farmGreenhouseExteriorArt(){
  const cv=farmAtlasCrop('greenhouseExterior',160,160,112,160),c=cv.getContext('2d')!;
  // The source glass is translucent. A separate interior must not reveal outdoor debris through it.
  const pixels=c.getImageData(0,0,cv.width,cv.height);
  for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i]>0)pixels.data[i]=255;
  c.putImageData(pixels,0,0);return cv;
}

/** 12×10 planting cells, a one-cell wooden rim, then two cells of walkable wooden floor. */
export function farmGreenhouseFloorArt(){
  const {cv,c}=canvas(WIDTH,HEIGHT),source=insideAtlas();
  for(let r=0;r<16;r++)for(let col=0;col<18;col++)c.drawImage(source,16,320,64,64,col*TILE,r*TILE,TILE,TILE);
  // All bare dirt is part of the room; tilled cells and crops are rendered by FarmingLayer above it.
  for(let r=3;r<13;r++)for(let col=3;col<15;col++)c.drawImage(source,128,384,48,48,col*TILE,r*TILE,TILE,TILE);
  for(let col=3;col<15;col++){
    c.drawImage(source,112,344,64,32,col*TILE,2*TILE,TILE,TILE);
    c.drawImage(source,112,448,64,32,col*TILE,13*TILE,TILE,TILE);
  }
  for(let r=3;r<13;r++){
    c.drawImage(source,80,376,32,72,2*TILE,r*TILE,TILE,TILE);
    c.drawImage(source,208,376,32,72,15*TILE,r*TILE,TILE,TILE);
  }
  for(const [x,y,sx,sy]of [[2,2,80,336],[15,2,200,336],[2,13,80,448],[15,13,200,448]])c.drawImage(source,sx,sy,40,40,x*TILE,y*TILE,TILE,TILE);
  // The south exit is an open, dark doorway in the wall, beyond the walking floor.
  c.drawImage(source,112,448,64,24,8*TILE,HEIGHT-8,2*TILE,8);
  c.drawImage(source,80,448,40,32,8*TILE-8,HEIGHT-8,8,8);
  c.drawImage(source,200,448,40,32,10*TILE,HEIGHT-8,8,8);
  return cv;
}

/** Interior wall view only: whole original windows above the room, never a roof overlay. */
export function farmGreenhouseNorthWallArt(){
  const {cv,c}=canvas(WIDTH+32,WALL_HEIGHT),source=insideAtlas();
  for(let bay=0;bay<12;bay++)c.drawImage(source,0,32,96,192,16+bay*48,4,48,96);
  // A continuous sill with four structural joints, instead of an end-cap on every pane.
  for(let x=16;x<WIDTH+16;x+=32)c.drawImage(source,120,456,64,16,x,100,32,8);
  for(const x of [16,160,304,448,576])c.drawImage(source,80,336,40,40,x-8,96,16,16);
  c.drawImage(source,80,336,40,40,0,0,16,16);c.drawImage(source,200,336,40,40,WIDTH+16,0,16,16);
  for(let y=16;y<WALL_HEIGHT;y+=32){c.drawImage(source,80,376,24,72,0,y,16,32);c.drawImage(source,208,376,24,72,WIDTH+16,y,16,32);}
  return cv;
}

/** Low side walls lie outside the walkable 18×16 room; the doorway leaves the middle 64px clear. */
export function farmGreenhouseSideWallsArt(){
  const {cv,c}=canvas(WIDTH+32,HEIGHT+16),source=insideAtlas();
  for(let y=0;y<HEIGHT;y+=64){
    c.drawImage(source,8,48,80,72,2,y,12,48);c.drawImage(source,8,48,80,72,WIDTH+18,y,12,48);
    c.drawImage(source,80,336,40,40,0,y+48,16,16);c.drawImage(source,200,336,40,40,WIDTH+16,y+48,16,16);
  }
  for(let x=0;x<WIDTH+32;x+=32)if(x<272||x>=336)c.drawImage(source,112,448,64,32,x,HEIGHT,32,16);
  c.drawImage(source,80,336,40,40,256,HEIGHT-8,16,24);
  c.drawImage(source,200,336,40,40,336,HEIGHT-8,16,24);
  return cv;
}

export function farmGreenhouseTroughArt(frame=0){
  const {cv,c}=canvas(96,56),source=furnishingAtlas();
  // Two complete source basins retain their curved lip, recessed bowl and hot/cold taps at exactly 2x.
  // Pale cabinet fronts support the basin; the third narrow section is a wooden draining shelf.
  for(const x of [4,36]){
    c.drawImage(source,400,306,16,14,x,28,32,28);
    c.drawImage(source,400,292,16,14,x,8,32,28);
  }
  c.drawImage(source,256,224,32,16,68,18,26,20);
  c.drawImage(source,400,306,16,14,70,36,22,20);
  // Narrow wall-fed pipe, attachment collar and valve. The sink itself remains original artwork.
  const box=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  box(30,0,8,7,'#4e5c63');box(31,0,6,6,'#8e9fa5');box(32,0,2,5,'#c9d0c8');
  box(33,3,4,8,'#4b5862');box(34,3,2,8,'#aab7ba');
  box(18,7,37,3,'#526572');box(19,7,35,1,'#c1d0c9');
  box(29,3,10,3,'#665151');box(30,3,8,2,'#bd6d54');box(33,1,2,6,'#dd9f6b');
  // Blue-gray water stays below the original metallic lip; tiny moving glints and one droplet show flow.
  for(const x of [4,36]){
    box(x+8,22,16,4,'#648d9f');box(x+10,20,12,2,'#759baa');box(x+10,26,12,2,'#88a9b2');
    box(x+10+frame,22,5,1,'#c7e0db');box(x+19-frame,25,3,1,'#aecbd1');
  }
  box(20,15+frame,1,2,'#c5e3e2');box(18+frame%2,21,5,1,'#b4d6d8');
  for(let x=73;x<91;x+=4)box(x,22,1,10,'#b88741');
  return cv;
}

/** Wall-mounted originals: gardening shelf, a small seedling station and a hanging tool board. */
export function farmGreenhouseWallDecorArt(kind:'seedlings'|'tools'){
  const {cv,c}=canvas(96,64),source=furnishingAtlas();
  if(kind==='seedlings'){
    c.drawImage(source,288,296,32,24,16,28,64,36);
    c.drawImage(source,256,208,16,16,18,2,24,24);c.drawImage(source,272,208,16,16,43,1,24,24);c.drawImage(source,288,208,16,16,65,5,20,20);
    c.drawImage(source,256,224,32,16,10,23,80,8);
  }else{
    c.drawImage(insideAtlas(),16,320,64,64,16,18,64,38);
    c.drawImage(insideAtlas(),112,448,64,32,14,54,68,10);
    c.drawImage(source,288,208,16,16,8,0,24,24);
    const tools=farmAtlas('tools');if(!tools)throw new Error('Tool atlas is not loaded');
    c.drawImage(tools,32,16,16,32,32,0,16,32);c.drawImage(tools,32,80,16,32,51,0,16,32);
    c.drawImage(source,256,224,32,16,14,56,68,8);
  }
  return cv;
}

/** Closed field building and a separate indoor room. This never reveals an outdoor roof. */
export class FarmGreenhouseLayer {
  private view:FarmView|null=null;
  private destroyed=false;
  private readonly textures:string[]=[];
  private readonly exterior:Phaser.GameObjects.Image;
  private readonly backdrop:Phaser.GameObjects.Rectangle;
  private readonly floor:Phaser.GameObjects.Image;
  private readonly northWall:Phaser.GameObjects.Image;
  private readonly sideWalls:Phaser.GameObjects.Image;
  private readonly trough:Phaser.GameObjects.Image;
  private readonly refillWater:Phaser.GameObjects.Graphics;
  private refillStarted=-Infinity;
  private readonly wallDecor:Phaser.GameObjects.Image[]=[];
  private troughFrame=-1;
  private readonly label:Phaser.GameObjects.Text;
  private readonly exitLabel:Phaser.GameObjects.Text;
  private readonly troughLabel:Phaser.GameObjects.Text;
  private readonly repairNodes=new Map<FarmRestorationNode,Phaser.GameObjects.Image>();
  private readonly repairStock=new Map<'wood'|'stone',Phaser.GameObjects.Image>();
  private readonly repairSign:Phaser.GameObjects.Image;
  private readonly repairLabel:Phaser.GameObjects.Text;
  private readonly repairParticles:Phaser.GameObjects.Graphics;
  private readonly repairHits=new Map<FarmRestorationTarget,number>();
  private repairBursts:{effect:FarmRestorationEffect;at:number}[]=[];
  private repairStage:FarmGreenhouseRestorationStage='site';
  constructor(private readonly scene:Phaser.Scene){
    const add=(key:string,cv:HTMLCanvasElement)=>{staticTexture(scene,key,cv);this.textures.push(key);return key;};
    this.exterior=scene.add.image(FARM_GREENHOUSE.door.x*S,FARM_GREENHOUSE.door.y*S,add('farm_greenhouse_building',farmGreenhouseExteriorArt())).setOrigin(.5,1).setScale(2).setDepth((FARM_GREENHOUSE.door.y-1)*S).setVisible(false);
    for(const stage of ['ruin','cleared','frame'] as const)add(`farm_greenhouse_${stage}`,farmGreenhouseRestorationArt(stage));
    for(const node of Object.keys(FARM_RESTORATION_NODES) as FarmRestorationNode[]){
      for(const damaged of [false,true])add(`farm_greenhouse_node_${node}_${damaged?1:0}`,farmGreenhouseRepairNodeArt(node,damaged));
      const p=FARM_RESTORATION_NODES[node];this.repairNodes.set(node,scene.add.image(p.x*S,p.y*S,`farm_greenhouse_node_${node}_0`).setOrigin(.5,1).setDepth(p.y*S+1).setVisible(false));
    }
    this.repairSign=scene.add.image(FARM_RESTORATION_BENCH.x*S,FARM_RESTORATION_BENCH.y*S,add('farm_greenhouse_repair_sign',farmGreenhouseRepairSignArt())).setOrigin(.5,1).setDepth(FARM_RESTORATION_BENCH.y*S+1).setVisible(false);
    for(const [kind,offset]of [['wood',-1.8],['stone',1.8]] as const)this.repairStock.set(kind,scene.add.image((FARM_RESTORATION_BENCH.x+offset)*S,FARM_RESTORATION_BENCH.y*S-3,add(`farm_greenhouse_repair_stock_${kind}`,farmGreenhouseRepairStockArt(kind))).setOrigin(.5,1).setDepth(FARM_RESTORATION_BENCH.y*S).setVisible(false));
    this.repairParticles=scene.add.graphics().setDepth(1e5-14).setVisible(false);
    this.backdrop=scene.add.rectangle(0,0,80000,80000,0x171b19).setDepth(-449).setVisible(false);
    this.floor=scene.add.image(FLOOR_X,FLOOR_Y,add('farm_greenhouse_room_floor',farmGreenhouseFloorArt())).setOrigin(0).setDepth(-445).setVisible(false);
    this.northWall=scene.add.image(FLOOR_X-16,FLOOR_Y-WALL_HEIGHT,add('farm_greenhouse_room_north',farmGreenhouseNorthWallArt())).setOrigin(0).setDepth(FLOOR_Y-1).setVisible(false);
    this.sideWalls=scene.add.image(FLOOR_X-16,FLOOR_Y,add('farm_greenhouse_room_sides',farmGreenhouseSideWallsArt())).setOrigin(0).setDepth(FLOOR_Y+HEIGHT+1).setVisible(false);
    for(let frame=0;frame<4;frame++)add(`farm_greenhouse_room_trough_${frame}`,farmGreenhouseTroughArt(frame));
    this.trough=scene.add.image(FARM_GREENHOUSE_AREA.trough.x*S,FARM_GREENHOUSE_AREA.trough.y*S,'farm_greenhouse_room_trough_0').setOrigin(.5,.8).setDepth(FARM_GREENHOUSE_AREA.trough.y*S+8).setVisible(false);
    this.refillWater=scene.add.graphics().setPosition(this.trough.x-48,this.trough.y-56*.8).setDepth(this.trough.depth+.1).setName('in').setVisible(false);
    for(const [kind,x]of [['seedlings',FLOOR_X+56],['tools',FLOOR_X+WIDTH-56]] as const){
      const image=scene.add.image(x,FLOOR_Y,add(`farm_greenhouse_wall_${kind}`,farmGreenhouseWallDecorArt(kind))).setOrigin(.5,1).setDepth(FLOOR_Y).setName('in').setVisible(false);this.wallDecor.push(image);
    }
    const label=(x:number,y:number,text:string)=>scene.add.text(x,y,text,{fontFamily:FONT,fontSize:'12px',color:'#f5edca',stroke:'#3f4d3d',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
    this.label=label(FARM_GREENHOUSE.door.x*S,FARM_GREENHOUSE.door.y*S-328,FARM_GREENHOUSE.name);
    this.exitLabel=label(FARM_GREENHOUSE_AREA.exit.x*S,FARM_GREENHOUSE_AREA.exit.y*S+20,'返回农田');
    this.troughLabel=label(FARM_GREENHOUSE_AREA.trough.x*S,FARM_GREENHOUSE_AREA.trough.y*S-56,'取水槽');
    this.repairLabel=label(FARM_RESTORATION_BENCH.x*S,FARM_RESTORATION_BENCH.y*S-52,'');
    scene.events.once('shutdown',()=>this.destroy());
  }
  setView(view:FarmView|null){
    if(this.destroyed)return;
    if(!view||view.space!=='greenhouse'||this.view?.space!==view.space||this.view?.owner!==view.owner)this.cancelRefill();
    if(!view||this.view?.space!==view.space||this.view?.owner!==view.owner)this.cancelRepair();
    this.view=view;const inside=!!view&&view.space==='greenhouse';
    const restoration=this.restoration();this.repairStage=view?.tools.greenhouseOwned||restoration?.phase==='complete'?'ready':!restoration?.reserved?'site':restoration.phase==='clearing'?'ruin':restoration.phase==='fixtures'?'frame':'cleared';
    this.exterior.setTexture(this.repairStage==='ready'?'farm_greenhouse_building':this.repairStage==='site'?'farm_greenhouse_ruin':`farm_greenhouse_${this.repairStage}`).setVisible(!!view&&!inside&&this.repairStage!=='site');
    this.repairSign.setVisible(!!view&&!inside&&this.repairStage!=='ready');
    for(const [node,image]of this.repairNodes){const hits=restoration?.hits[node]??0;image.setTexture(`farm_greenhouse_node_${node}_${hits?1:0}`).setVisible(!!view&&!inside&&this.repairStage==='ruin'&&hits<FARM_RESTORATION_RULES.hits);}
    for(const [kind,image]of this.repairStock)image.setVisible(!!view&&!inside&&(this.repairStage==='cleared'||this.repairStage==='frame')&&(restoration?.[kind]??0)>0);
    for(const object of [this.backdrop,this.floor,this.northWall,this.sideWalls,this.trough,...this.wallDecor])object.setVisible(inside);
    for(const object of [this.floor,this.northWall,this.sideWalls,this.trough,...this.wallDecor])object.setName('in');
    for(const object of [this.label,this.exitLabel,this.troughLabel,this.repairLabel])object.setVisible(false);
  }
  private restoration():FarmRestorationState|undefined{return this.view?.restoration??this.view?.tools.restoration;}
  private repairTargets():FarmRestorationTarget[]{
    if(!this.view||this.view.space==='greenhouse'||this.repairStage==='ready')return [];
    const nodes=[...this.repairNodes].filter(([,image])=>image.visible).map(([node])=>node);return [...nodes,'bench'];
  }
  pickRepair(X:number,Y:number):FarmRestorationTarget|null{
    let target:FarmRestorationTarget|null=null,score=Infinity;
    for(const key of this.repairTargets()){
      const p=farmRestorationPoint(key),dx=X-p.x*S,dy=Y-p.y*S,half=key==='bench'?16:21,height=key==='bench'?45:48;
      if(Math.abs(dx)>half||dy>7||dy< -height)continue;const distance=Math.abs(dx)+Math.abs(dy+16)*.3;if(distance<score){score=distance;target=key;}
    }
    return target;
  }
  nearestRepair(x:number,y:number):FarmRestorationTarget|null{
    return this.repairTargets().map(target=>({target,p:farmRestorationPoint(target)})).filter(({p})=>Math.hypot(p.x-x,p.y-y)<=FARM_RESTORATION_RULES.reach).sort((a,b)=>Math.hypot(a.p.x-x,a.p.y-y)-Math.hypot(b.p.x-x,b.p.y-y))[0]?.target??null;
  }
  /** Repair particles and reaction begin only after an accepted server effect. */
  playRepair(effect:FarmRestorationEffect){
    if(this.destroyed||!this.view||this.view.space==='greenhouse')return;
    const at=performance.now();this.repairParticles.setDepth(farmRestorationPoint(effect.target).y*S+3);this.repairHits.set(effect.target,at);this.repairBursts.push({effect:{...effect},at});if(this.repairBursts.length>8)this.repairBursts.shift();
  }
  private cancelRepair(){this.repairHits.clear();this.repairBursts=[];this.repairParticles.clear().setVisible(false);this.repairSign.setRotation(0);for(const image of this.repairNodes.values())image.setRotation(0);}
  private drawRepair(pos:{x:number;y:number},z:number){
    const now=performance.now(),g=this.repairParticles.clear(),state=this.restoration();
    for(const [target,at]of this.repairHits){const age=now-at,image=target==='bench'?this.repairSign:this.repairNodes.get(target);if(age>420){image?.setRotation(0);this.repairHits.delete(target);}else image?.setRotation(Math.sin(age/35)*Math.exp(-age/130)*.055);}
    this.repairBursts=this.repairBursts.filter(b=>now-b.at<620);g.setVisible(this.repairBursts.length>0);
    for(const burst of this.repairBursts){
      const age=now-burst.at,k=Math.min(1,age/620),p=farmRestorationPoint(burst.effect.target),vine=burst.effect.target.startsWith('vine'),install=burst.effect.op==='install';
      const colors=vine?[0x719a4b,0xb1c56d]:install?[0xa7d4da,0xe4f2d5]:[0xb28650,0xd8bd80];
      for(let i=0;i<(install?12:7);i++){const side=i%2?-1:1,x=p.x*S+side*(3+i*1.4+k*(8+i)),y=p.y*S-12-Math.sin(k*Math.PI)*(12+i%3*5)+k*9;g.fillStyle(colors[i%2],(1-k)*.9).fillRect(Math.round(x),Math.round(y),vine?3:2,vine?2:3);}
      if(install&&k<.7)g.lineStyle(1,0xf0df9e,(.7-k)*.6).strokeEllipse(p.x*S,p.y*S-4,20+k*52,7+k*15);
    }
    const nearest=this.nearestRepair(pos.x,pos.y);if(!nearest){this.repairLabel.setVisible(false);return;}
    const p=farmRestorationPoint(nearest);let text:string;
    if(nearest!=='bench'){const node=FARM_RESTORATION_NODES[nearest];text=`${node.name} · ${node.tool==='axe'?'斧头':'镰刀'}\n${Math.min(FARM_RESTORATION_RULES.hits,state?.hits[nearest]??0)} / ${FARM_RESTORATION_RULES.hits}`;}
    else if(this.repairStage==='site')text=(state?.obstructionCount??0)>0?'温室旧址\n先移走这里的作物和设备':'温室旧址 · 准备清理';
    else if(this.repairStage==='ruin')text='修复温室\n先清理两侧藤蔓和废木';
    else if(this.repairStage==='cleared')text=`修复框架\n木材 ${state?.wood??0}/${FARM_RESTORATION_RULES.wood} · 石料 ${state?.stone??0}/${FARM_RESTORATION_RULES.stone}`;
    else text=state?.deliveryDone?'框架已就绪 · 安装启用':'框架已就绪\n完成一次食堂供货获取配件';
    this.repairLabel.setText(text).setPosition(p.x*S,p.y*S-53).setScale(1/z).setVisible(true);
  }
  /** Call only after the server confirms that refilling increased the water in the can. */
  playRefill():void {
    if(this.destroyed||this.view?.space!=='greenhouse')return;
    this.refillStarted=performance.now();this.refillWater.clear().setVisible(true);
  }
  private cancelRefill(){this.refillStarted=-Infinity;this.refillWater.clear().setVisible(false);}
  private drawRefill(now:number){
    const age=now-this.refillStarted,g=this.refillWater;
    if(age<0||age>=REFILL_FEEDBACK_MS){if(g.visible)this.cancelRefill();return;}
    g.clear().setVisible(true);
    for(const x of [20,52]){
      if(age<660){
        // Short streams stay within the original tap and recessed basin; no screen-space flash.
        g.fillStyle(0x83b7c6,.82).fillRect(x,14,2,9);
        const dash=Math.floor(age/55)%4;
        g.fillStyle(0xd0ebe5,.96).fillRect(x,14+dash*2,1,2).fillRect(x+1,15+((dash+2)%4)*2,1,2);
        g.fillStyle(0xb1d9dc,.8).fillRect(x-2,23,5,1);
      }else{
        // One last drop falls as the valve settles; both basins retain a fading ripple.
        const fall=Math.min(1,(age-660)/140);
        if(fall<1)g.fillStyle(0xd0ebe5,1-fall*.25).fillRect(x,15+Math.round(fall*8),1,2);
      }
      const cycle=(age%230)/230,width=4+Math.floor(cycle*10),left=x-Math.floor(width/2),fade=age<660?1:Math.max(0,(REFILL_FEEDBACK_MS-age)/240);
      g.fillStyle(0xb6dce0,(.66-cycle*.3)*fade);
      g.fillRect(left+2,22,width-4,1).fillRect(left,23,2,1).fillRect(left+width-2,23,2,1).fillRect(left+2,25,width-4,1);
    }
  }
  update(pos:{x:number;y:number}){
    if(!this.view||this.destroyed)return;const z=this.scene.cameras.main.zoom,inside=this.view.space==='greenhouse';
    this.label.setVisible(!inside&&!!this.view.tools.greenhouseOwned&&Math.hypot(pos.x-FARM_GREENHOUSE.door.x,pos.y-FARM_GREENHOUSE.door.y)<18).setScale(1/z);
    this.exitLabel.setVisible(inside&&Math.hypot(pos.x-FARM_GREENHOUSE_AREA.exit.x,pos.y-FARM_GREENHOUSE_AREA.exit.y)<7).setScale(1/z);
    this.troughLabel.setVisible(inside&&Math.hypot(pos.x-FARM_GREENHOUSE_AREA.trough.x,pos.y-FARM_GREENHOUSE_AREA.trough.y)<7).setScale(1/z);
    if(inside){
      const now=performance.now(),refillActive=now-this.refillStarted<REFILL_FEEDBACK_MS;
      const frame=Math.floor(now/(refillActive?65:260))%4;if(frame!==this.troughFrame){this.troughFrame=frame;this.trough.setTexture(`farm_greenhouse_room_trough_${frame}`);}
      this.drawRefill(now);
    }else this.drawRepair(pos,z);
  }
  inspect(){return {space:this.view?.space??'field',active:!!this.view,exteriorVisible:this.exterior.visible,interiorVisible:this.floor.visible,refillActive:this.view?.space==='greenhouse'&&performance.now()-this.refillStarted<REFILL_FEEDBACK_MS,refillWaterVisible:this.refillWater.visible,repair:{stage:this.repairStage,phase:this.restoration()?.phase??null,signVisible:this.repairSign.visible,targets:this.repairTargets(),nodes:[...this.repairNodes].map(([target,i])=>({target,visible:i.visible,texture:i.texture.key,x:i.x,y:i.y,rotation:i.rotation})),bursts:this.repairBursts.length,label:this.repairLabel.visible?this.repairLabel.text:null},exterior:{x:this.exterior.x,y:this.exterior.y,width:this.exterior.displayWidth,height:this.exterior.displayHeight},interior:{x:FLOOR_X,y:FLOOR_Y,width:WIDTH,height:HEIGHT,plantingCols:12,plantingRows:10},trough:{x:this.trough.x,y:this.trough.y,width:this.trough.width,height:this.trough.height,frame:this.troughFrame},wallDecor:this.wallDecor.map(i=>({x:i.x,y:i.y,width:i.width,height:i.height,visible:i.visible})),textureCount:this.textures.length};}
  destroy(){if(this.destroyed)return;this.cancelRefill();this.cancelRepair();this.destroyed=true;for(const object of [this.exterior,this.backdrop,this.floor,this.northWall,this.sideWalls,this.trough,this.refillWater,...this.wallDecor,this.label,this.exitLabel,this.troughLabel,this.repairLabel,this.repairSign,this.repairParticles,...this.repairNodes.values(),...this.repairStock.values()])object.destroy();for(const key of this.textures)removeStaticTexture(this.scene,key);this.textures.length=0;}
}
