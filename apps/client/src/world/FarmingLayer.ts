import {farmEnchantedFootprint,type FarmEnchantment} from '@cziu/shared';
import Phaser from 'phaser';
import { FARM_AREA, FARM_PLANTS, FARM_PLANT_BY_ID, FARM_DEBRIS, FARM_TRACTOR, FARM_TOOL_REACH, farmGreenhouseCell, farmCellAt, farmCellCenter, farmCellValid, farmDeviceCellValid, farmDeviceCoverage, farmFootprint, farmMachineFootprint, farmScytheFootprint, farmStage,
  type FarmDebris, type FarmDevice, type FarmDeviceKind, type FarmSprinklerAttachment, type FarmEffect, type FarmPlot, type FarmTool, type FarmVehicle, type FarmView } from '@cziu/shared';
import { FARM_CROP_FOOT_Y, farmBasketArt, farmCropArt, farmHarvestArt, farmMeadowArt, farmSprinklerArt, farmToolArt, farmTractorArt, farmTractorShadowArt, paintFarmSoil, farmWitheredArt, farmScarecrowArt, farmDebrisArt, farmFenceArt } from '../art/farming';
import {farmScarecrowArtOrigin} from '../art/farmScarecrowArt';
import {farmDecorationOccupied,type FarmHatItem} from '@cziu/shared';
import { farmToolPose, farmActionDuration, farmImpactPoints, type FarmPose } from '../art/farmPose';
import { farmItemCanvas } from '../art/farmItemAtlas';
import {farmFertilizerTone} from '../art/farmFertilizerArt';
import {FARM_FERTILIZERS,FARM_SCARECROWS,farmScarecrowVariant,farmPlantableItemForCrop,farmSeedGroupForItem,farmSeedGroupProblem,farmPlantSowingProblem,farmPlantNaturallyIrrigated,farmPlantRequiresWater,type FarmSeason,type FarmSeedGroupId,type FarmScarecrowVariant} from '@cziu/shared';
import { farmTreeCellValid,farmRestorationCell,farmLiveTrellis,FARM_TRELLIS_HALF,farmCellSpace,farmGiantContains,farmScytheCanHarvest,farmSoilWet,farmSoilRetainsWater,farmFertilizerUseProblem,type FarmFertilizerKind } from '@cziu/shared';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture, removeStaticTexture } from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';

const TILE=FARM_AREA.cell*S,CHUNK=16,CHUNK_PX=CHUNK*TILE;
const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
type Aim={effect?:FarmEnchantment|null;c:number;r:number;dir:number;grade:number;toolGrade?:number;scytheGrade?:number;tool:FarmTool|null;bareHands?:boolean;heldItem?:string;seedItem?:string|null;seedSource?:FarmSeedGroupId|null;device?:FarmDeviceKind|'remove'|null;scarecrowVariant?:FarmScarecrowVariant|null;attachment?:FarmSprinklerAttachment|null;inspection?:{c:number;r:number}|null;crop?:string;progress?:number;charging?:boolean;fertilizer?:FarmFertilizerKind|null;refilling?:boolean};
interface Chunk { image:Phaser.GameObjects.Image;key:string }
interface Crop { image:Phaser.GameObjects.Image;stage:number;kind:string;regrowing:boolean }
interface DeviceImage {image:Phaser.GameObjects.Image;device:FarmDevice}
interface Burst {tool:FarmTool;cells:[number,number][];started:number;seed:number;grainCells?:Set<string>;fertilizer?:FarmFertilizerKind}

/** Sparse, server-driven plots over one continuous farm; never mutates inventories or crop clocks. */
export class FarmingLayer {
  private view:FarmView|null=null;
  private plots=new Map<string,FarmPlot>();
  private devices=new Map<string,FarmDevice>();
  private debris=new Map<string,FarmDebris>();
  private readonly debrisImages=new Map<string,Phaser.GameObjects.Image>();
  private readonly fences:Phaser.GameObjects.Image[]=[];
  private readonly deviceImages=new Map<string,DeviceImage>();
  private readonly chunks=new Map<string,Chunk>();
  private readonly crops=new Map<string,Crop>();
  private readonly cropHitMasks=new Map<string,{width:number;alpha:Uint8ClampedArray}>();
  private readonly textureKeys=new Set<string>();
  private readonly meadow:Phaser.GameObjects.TileSprite;
  private readonly edge:Phaser.GameObjects.Graphics;
  private readonly preview:Phaser.GameObjects.Graphics;
  private readonly particles:Phaser.GameObjects.Graphics;
  private readonly weather:Phaser.GameObjects.Graphics;
  private readonly tool:Phaser.GameObjects.Image;
  private readonly basket:Phaser.GameObjects.Image;
  private readonly deviceGhost:Phaser.GameObjects.Image;
  private readonly vehicleImage:Phaser.GameObjects.Image;
  private readonly vehicleShadow:Phaser.GameObjects.Image;
  private readonly vehicleLabel:Phaser.GameObjects.Text;
  private localVehicle:FarmVehicle|null|undefined=undefined;
  private vehiclePrevious:{x:number;y:number}|null=null;
  private vehicleMovingUntil=0;
  private vehicleTexture='';
  private previewInfo:{kind:string;valid:boolean;cells:number}|null=null;
  private readonly flying=new Set<Phaser.GameObjects.Image>();
  private readonly effectTimers=new Set<Phaser.Time.TimerEvent>();
  private effects:Burst[]=[];
  private lastPos={x:FARM_AREA.arrival.x as number,y:FARM_AREA.arrival.y as number};
  private serverOffset=0;
  private nextStageAt=0;
  private lastAim:Aim|null=null;
  private lastAimAt=0;
  private season='spring';
  private lastWetCheck=0;
  private destroyed=false;

  constructor(private readonly scene:Phaser.Scene){
    const add=(key:string,cv:HTMLCanvasElement)=>{if(!scene.textures.exists(key)){staticTexture(scene,key,cv);this.textureKeys.add(key);}};
    for(const season of ['spring','summer','autumn','winter'])add(`farm_meadow_${season}`,farmMeadowArt(season));add('farm_basket',farmBasketArt());
    for(const crop of FARM_PLANTS){
      for(let stage=1;stage<=4;stage++){
        add(`farm_crop_${crop.id}_${stage}`,farmCropArt(crop.id,stage));
        if(crop.id==='fiber')for(const season of ['spring','summer','autumn','winter'] as const)add(`farm_crop_${crop.id}_${stage}_${season}`,farmCropArt(crop.id,stage,false,season));
      }
      if(crop.regrowMinutes)for(let stage=1;stage<=3;stage++)add(`farm_crop_${crop.id}_${stage}_regrowing`,farmCropArt(crop.id,stage,true));
      add(`farm_yield_${crop.id}`,farmHarvestArt(crop.id));
      add(`farm_crop_${crop.id}_5`,farmWitheredArt(crop.id));
    }
    for(const kind of ['hoe','water','seed'] as const)add(`farm_tool_${kind}`,farmToolArt(kind));
    for(const kind of ['sprinkler','sprinkler_plus','sprinkler_iridium'] as const)add(`farm_device_${kind}`,farmSprinklerArt(kind));
    for(const variant of Object.keys(FARM_SCARECROWS) as FarmScarecrowVariant[])add(this.scarecrowTexture(variant),farmScarecrowArt(variant));
    add('farm_fence_h',farmFenceArt());add('farm_fence_v',farmFenceArt(true));
    for(const kind of ['weed','branch','stone','boulder','stump','ore'] as const)for(let damage=0;damage<3;damage++)add(`farm_debris_${kind}_${damage}`,farmDebrisArt(kind,damage));
    add('farm_tractor_shadow',farmTractorShadowArt());
    add('farm_tractor_0_hoe_0_0',farmTractorArt(0,'hoe',0,false));
    this.meadow=scene.add.tileSprite(FARM_AREA.x*S,FARM_AREA.y*S,FARM_AREA.cols*TILE,FARM_AREA.rows*TILE,'farm_meadow_spring').setOrigin(0).setDepth(-450).setVisible(false);
    this.edge=scene.add.graphics().setDepth(-440).setVisible(false);this.drawBoundary();
    this.preview=scene.add.graphics().setDepth(-418).setVisible(false);
    this.particles=scene.add.graphics().setDepth(1e5-10).setVisible(false);
    this.weather=scene.add.graphics().setDepth(1e5-9).setVisible(false);
    this.tool=scene.add.image(0,0,'farm_tool_hoe').setOrigin(.55,.9).setVisible(false);
    this.basket=scene.add.image(0,0,'farm_basket').setOrigin(.5,1).setVisible(false);
    this.deviceGhost=scene.add.image(0,0,'farm_device_sprinkler').setOrigin(.5,27/32).setAlpha(.62).setVisible(false);
    this.vehicleImage=scene.add.image(0,0,'farm_tractor_0_hoe_0_0').setOrigin(.5,54/72).setVisible(false);
    this.vehicleShadow=scene.add.image(0,0,'farm_tractor_shadow').setOrigin(.5,.5).setVisible(false);
    this.vehicleLabel=scene.add.text(0,0,'小型电动农机',{fontFamily:FONT,fontSize:'12px',color:'#f4e9bb',stroke:'#3f5040',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-20).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }

  private drawBoundary(){
    const g=this.edge,l=FARM_AREA.x*S,t=FARM_AREA.y*S,r=l+FARM_AREA.cols*TILE,b=t+FARM_AREA.rows*TILE;
    g.fillStyle(0x647a43,.2).fillRect(l-4,t-2,r-l+8,6).fillRect(l-4,b-2,r-l+8,6);
    const span=(x:number,y:number,v=false)=>this.fences.push(this.scene.add.image(x,y,v?'farm_fence_v':'farm_fence_h').setOrigin(.5,43/48).setDepth(y).setVisible(false));
    const gapL=226*S,gapR=236*S;
    for(let x=l+TILE/2;x<r;x+=TILE){span(x,t);if(x+TILE/2<=gapL||x-TILE/2>=gapR)span(x,b);}
    for(let y=t+TILE;y<=b;y+=TILE){span(l,y,true);span(r,y,true);}
  }

  setView(view:FarmView|null){
    if(this.destroyed)return;
    const ownerChanged=this.view?.owner!==view?.owner||this.view?.space!==view?.space;
    const weatherChanged=this.view?.calendar?.weather!==view?.calendar?.weather;
    if(ownerChanged)this.clearPlots();
    this.view=view;this.serverOffset=view?view.now-Date.now():0;
    const visible=!!view;
    const outside=visible&&view?.space!=='greenhouse';
    for(const object of [this.meadow,this.edge,this.weather,...this.fences])object.setVisible(outside);
    this.preview.setVisible(visible);this.particles.setVisible(visible);
    if(!view){this.hideVehicle();this.deviceGhost.setVisible(false);this.cancelEffects();return;}
    this.season=view.calendar?.season??'spring';this.meadow.setTexture(`farm_meadow_${this.season}`);
    const incoming=new Map(view.plots.filter(p=>farmCellValid(p.c,p.r)).map(p=>[`${p.c},${p.r}`,{...p}]));
    const dirty=new Set<string>();
    const mark=(c:number,r:number)=>{
      for(const [x,y] of [[c,r],[c-1,r],[c+1,r],[c,r-1],[c,r+1]])if(farmCellValid(x,y))dirty.add(`${Math.floor(x/CHUNK)},${Math.floor(y/CHUNK)}`);
    };
    for(const [key,p] of incoming){const old=this.plots.get(key);if(weatherChanged||!old||old.crop!==p.crop||this.wet(old,view.now)!==this.wet(p,view.now)||old.moistUntil!==p.moistUntil||old.fertilized!==p.fertilized||old.fertilizer!==p.fertilizer||old.retainsWater!==p.retainsWater)mark(p.c,p.r);}
    for(const [key,p] of this.plots)if(!incoming.has(key))mark(p.c,p.r);
    const nextDevices=new Map((view.devices??[]).filter(d=>farmDeviceCellValid(d.c,d.r)).map(d=>[`${d.c},${d.r}`,{...d}]));
    for(const [key,d] of nextDevices){const old=this.devices.get(key);if(!old||old.kind!==d.kind)mark(d.c,d.r);}
    for(const [key,d] of this.devices)if(!nextDevices.has(key))mark(d.c,d.r);
    this.devices=nextDevices;this.syncDevices();
    this.plots=incoming;
    this.debris=new Map((view.debris??[]).filter(d=>farmCellValid(d.c,d.r)).map(d=>[`${d.c},${d.r}`,{...d}]));this.syncDebris();
    for(const key of dirty)this.paintChunk(key);
    for(const row of this.deviceImages.values())row.image.setName(view.space==='greenhouse'?'in':'');
    this.nextStageAt=0;
  }

  private wet(p:FarmPlot,now:number){return (!p.witheredAt&&farmPlantNaturallyIrrigated(p.crop?FARM_PLANT_BY_ID[p.crop]:null,{space:this.view?.space??'field',medium:'ground',c:p.c,r:p.r}))||(this.view?.calendar?.weather==='rain'&&!(this.view.tools.greenhouseOwned&&farmGreenhouseCell(p.c,p.r)))||farmSoilWet(p,now)||(p.moistUntil===undefined&&!!p.wateredAt);}
  setLighting(tint:number){this.meadow.setTint(tint);}

  private paintChunk(chunkKey:string){
    const [cx,cy]=chunkKey.split(',').map(Number),left=cx*CHUNK,top=cy*CHUNK;
    const points=[...this.plots.values()].filter(p=>p.c>=left&&p.c<left+CHUNK&&p.r>=top&&p.r<top+CHUNK);
    const old=this.chunks.get(chunkKey);
    if(!points.length){if(old){old.image.destroy();removeStaticTexture(this.scene,old.key);this.chunks.delete(chunkKey);}return;}
    const cv=document.createElement('canvas');cv.width=CHUNK_PX;cv.height=CHUNK_PX;
    const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
    for(const p of points){
      let neighbors=0;
      const soilAt=(x:number,y:number)=>this.plots.has(`${x},${y}`);
      if(soilAt(p.c,p.r-1))neighbors|=1;
      if(soilAt(p.c+1,p.r))neighbors|=2;
      if(soilAt(p.c,p.r+1))neighbors|=4;
      if(soilAt(p.c-1,p.r))neighbors|=8;
      paintFarmSoil(c,(p.c-left)*TILE,(p.r-top)*TILE,this.wet(p,Date.now()+this.serverOffset),neighbors,p.c*13+p.r*7,p.fertilizer??(p.fertilized?'speed':null));
    }
    const key=`farm_soil_${chunkKey.replace(',','_')}`;
    if(old){old.image.setTexture('__WHITE');removeStaticTexture(this.scene,key);staticTexture(this.scene,key,cv);old.image.setTexture(key);}
    else {staticTexture(this.scene,key,cv);this.chunks.set(chunkKey,{key,image:this.scene.add.image(FARM_AREA.x*S+left*TILE,FARM_AREA.y*S+top*TILE,key).setOrigin(0).setDepth(-430).setName(this.view?.space==='greenhouse'?'in':'')});}
  }

  update(_nowMs:number,pos:{x:number;y:number},aim:Aim|null){
    if(!this.view||this.destroyed)return;
    this.lastPos={...pos};const now=performance.now(),serverNow=Date.now()+this.serverOffset;if(aim){this.lastAim={...aim};this.lastAimAt=now;}
    const camera=this.scene.cameras.main,view=camera.worldView;
    for(const chunk of this.chunks.values())chunk.image.setVisible(view.right>chunk.image.x&&view.x<chunk.image.x+CHUNK_PX&&view.bottom>chunk.image.y&&view.y<chunk.image.y+CHUNK_PX);
    if(now>=this.nextStageAt){this.nextStageAt=now+350;this.refreshCrops(serverNow);}
    for(const [key,crop]of this.crops){const plot=this.plots.get(key);if(!plot||!FARM_PLANT_BY_ID[crop.kind]?.trellis)continue;const behind=farmLiveTrellis(plot)&&pos.y*S<crop.image.y&&pos.y*S>crop.image.y-54&&Math.abs(pos.x*S-crop.image.x)<20;crop.image.setAlpha(behind?.5:1);}
    if(serverNow-this.lastWetCheck>1000){
      const dirty=new Set<string>();for(const p of this.plots.values())if(!farmSoilRetainsWater(p)&&p.moistUntil&&p.moistUntil>this.lastWetCheck&&p.moistUntil<=serverNow)dirty.add(`${Math.floor(p.c/CHUNK)},${Math.floor(p.r/CHUNK)}`);
      for(const key of dirty)this.paintChunk(key);this.lastWetCheck=serverNow;
    }
    for(const {image,device}of this.deviceImages.values()){
      image.setVisible(image.x>view.x-32&&image.x<view.right+32&&image.y+8>view.y&&image.y-image.displayHeight<view.bottom);
      const obscures=device.kind==='scarecrow'&&Math.abs(pos.x*S-image.x)<16&&pos.y*S<image.y&&pos.y*S>image.y-60;image.setAlpha(obscures?.45:1);
    }
    for(const image of [...this.debrisImages.values(),...this.fences])image.setVisible(this.view.space!=='greenhouse'&&image.x>view.x-48&&image.x<view.right+48&&image.y>view.y-48&&image.y<view.bottom+64);
    // Keep the existing field boundary, but lower its foreground rails at the greenhouse work apron.
    const targetCells=aim?.tool&&Math.hypot(farmCellCenter(aim.c,aim.r).x-pos.x,farmCellCenter(aim.c,aim.r).y-pos.y)<=FARM_TOOL_REACH?(aim.tool==='scythe'?farmScytheFootprint(aim.c,aim.r,aim.dir,true,aim.scytheGrade):aim.tool==='hoe'||aim.tool==='water'?farmEnchantedFootprint(aim.c,aim.r,aim.dir,aim.grade,aim.effect):[[aim.c,aim.r]]):[];
    for(const fence of this.fences){const apron=fence.y===(FARM_AREA.y+FARM_AREA.rows*2)*S&&fence.x>=296*S&&fence.x<=310*S&&(this.view.restoration?.reserved||this.view.tools.greenhouseOwned);if(apron)fence.setCrop(0,35,fence.width,13);else fence.setCrop();
      const obscures=pos.y*S<=fence.y+2&&pos.y*S>=fence.y-44&&Math.abs(pos.x*S-fence.x)<27;
      const target=targetCells.some(([c,r])=>{const at=farmCellCenter(c,r);return at.y*S<=fence.y+2&&at.y*S>=fence.y-58&&Math.abs(at.x*S-fence.x)<27;});
      fence.setAlpha(obscures?.36:target?.45:1);
    }
    this.updateVehicle(now,pos);
    this.preview.clear();this.deviceGhost.setVisible(false);this.previewInfo=null;
    const vehicle=this.currentVehicle(),giantTarget=!!aim&&!!this.view.giants?.some(g=>farmGiantContains(g,aim.c,aim.r));
    if(aim?.inspection){
      const device=this.devices.get(`${aim.inspection.c},${aim.inspection.r}`),coverage=device?farmDeviceCoverage(device):[];
      if(device?.kind==='scarecrow')this.drawScarecrowCoverage(coverage,true);
      else for(const [c,r]of coverage){const at=farmCellCenter(c,r);if(at.x*S+16<view.x||at.x*S-16>view.right||at.y*S+16<view.y||at.y*S-16>view.bottom)continue;this.preview.fillStyle(0x74b9c2,.16).fillRect(at.x*S-15,at.y*S-15,30,30);this.preview.lineStyle(1,0xaadbd9,.6).strokeRect(at.x*S-15,at.y*S-15,30,30);}
      this.previewInfo={kind:'inspection',valid:!!device,cells:coverage.length};
    }else if(aim?.attachment){
      const device=this.devices.get(`${aim.c},${aim.r}`),valid=!!this.view.mine&&!!device&&device.kind!=='scarecrow'&&!device.attachment;
      const coverage=device&&device.kind!=='scarecrow'?farmDeviceCoverage({...device,attachment:aim.attachment}):[];
      for(const [c,r]of coverage){const at=farmCellCenter(c,r);this.preview.fillStyle(valid?0x74b9c2:0xb77867,.18).fillRect(at.x*S-15,at.y*S-15,30,30);this.preview.lineStyle(1,valid?0xaadbd9:0xcb9d80,.65).strokeRect(at.x*S-15,at.y*S-15,30,30);}
      if(farmDeviceCellValid(aim.c,aim.r)){const at=farmCellCenter(aim.c,aim.r);this.preview.lineStyle(2,valid?0xffedaa:0xe28b76,.95).strokeRect(at.x*S-14,at.y*S-14,28,28);}
      this.previewInfo={kind:aim.attachment,valid,cells:coverage.length};
    }else if(aim?.fertilizer){
      const pot=this.view.pots?.find(q=>q.c===aim.c&&q.r===aim.r),p=this.plots.get(`${aim.c},${aim.r}`);
      const soil=pot?{...pot.crop,crop:pot.crop?.crop??null,fertilizer:pot.fertilizer,moistUntil:pot.moistUntil,retainsWater:pot.retainsWater}:p;
      const at=farmCellCenter(aim.c,aim.r),valid=!!this.view.mine&&!giantTarget&&Math.hypot(at.x-pos.x,at.y-pos.y)<=FARM_TOOL_REACH&&!!soil&&!farmFertilizerUseProblem(aim.fertilizer,soil,serverNow)&&(pot?!pot.tea:!this.devices.has(`${aim.c},${aim.r}`)&&!this.debris.has(`${aim.c},${aim.r}`)&&!this.view.facilities?.some(f=>f.c===aim.c&&f.r===aim.r)&&!this.view.trees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.woodTrees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.tea?.some(t=>t.c===aim.c&&t.r===aim.r)&&!(this.view.restoration?.reserved&&farmRestorationCell(aim.c,aim.r)));
      if(pot||farmCellValid(aim.c,aim.r)){const at=farmCellCenter(aim.c,aim.r);this.preview.fillStyle(valid?0xa4bc69:0xb77867,.2).fillRect(at.x*S-15,at.y*S-15,30,30);this.preview.lineStyle(1,valid?0xe5e5a5:0xcb9d80,.9).strokeRect(at.x*S-15,at.y*S-15,30,30);}
      this.previewInfo={kind:'fertilizer',valid,cells:1};
    }else if(aim?.device){
      const key=`${aim.c},${aim.r}`,existing=this.devices.get(key),inside=farmDeviceCellValid(aim.c,aim.r);
      const removing=aim.device==='remove';
      const kind:FarmDeviceKind|undefined=aim.device==='remove'?existing?.kind:aim.device;
      const target=farmCellCenter(aim.c,aim.r),valid=!!this.view.mine&&inside&&!farmDecorationOccupied(this.view,aim.c,aim.r,false)&&Math.hypot(target.x-pos.x,target.y-pos.y)<=FARM_TOOL_REACH&&!giantTarget&&!this.view.facilities?.some(f=>f.c===aim.c&&f.r===aim.r)&&!this.view.trees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.woodTrees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!(this.view.restoration?.reserved&&farmRestorationCell(aim.c,aim.r))&&(removing?!!existing:!existing&&!this.plots.get(key)?.crop&&!this.debris.has(key));
      const variant=removing&&existing?farmScarecrowVariant(existing):aim.scarecrowVariant??'normal';
      const coverage=kind&&inside?farmDeviceCoverage({kind,c:aim.c,r:aim.r,attachment:removing?existing?.attachment:null,scarecrowVariant:variant}):[];
      if(kind==='scarecrow')this.drawScarecrowCoverage(coverage,valid);
      else for(const [col,row] of coverage){
        const x=(FARM_AREA.x+col*2)*S,y=(FARM_AREA.y+row*2)*S;
        if(x+TILE<view.x||x>view.right||y+TILE<view.y||y>view.bottom)continue;
        this.preview.fillStyle(valid?0x74b9c2:0xb77867,.18).fillRect(x+1,y+1,TILE-2,TILE-2);
        this.preview.lineStyle(1,valid?0xaadbd9:0xcb9d80,.65).strokeRect(x+1,y+1,TILE-2,TILE-2);
      }
      if(inside){
        const at=farmCellCenter(aim.c,aim.r),x=at.x*S-TILE/2,y=at.y*S-TILE/2;
        this.preview.lineStyle(2,valid?0xffedaa:0xe28b76,.95).strokeRect(x+2,y+2,TILE-4,TILE-4);
        if(kind&&!removing)this.deviceGhost.setTexture(kind==='scarecrow'?this.scarecrowTexture(variant):`farm_device_${kind}`).setOrigin(.5,kind==='scarecrow'?59/64:27/32).setPosition(at.x*S,at.y*S+4).setDepth(at.y*S+4).setTint(valid?0xffffff:0xdb8d79).setVisible(true);
      }
      this.previewInfo={kind:aim.device,valid,cells:coverage.length};
    }else if(vehicle?.mounted&&this.view.mine){
      const cell=farmCellAt(vehicle.x,vehicle.y),cells=farmMachineFootprint(cell.c,cell.r,vehicle.dir);
      const valid=this.drawToolPreview(cells,vehicle.tool,serverNow,true);
      this.previewInfo={kind:'machine',valid,cells:cells.length};
    }else if(aim?.tool&&!aim.refilling&&!aim.bareHands&&!(aim.tool==='seed'&&aim.heldItem)){
      const cells=aim.tool==='scythe'?farmScytheFootprint(aim.c,aim.r,aim.dir,true,aim.scytheGrade).filter(([c,r])=>{const p=farmCellCenter(c,r);return Math.hypot(p.x-pos.x,p.y-pos.y)<=FARM_TOOL_REACH;}):aim.tool==='hoe'||aim.tool==='water'?farmEnchantedFootprint(aim.c,aim.r,aim.dir,aim.grade,aim.effect,aim.tool==='water'):farmFootprint(aim.c,aim.r,aim.dir,0,true);
      const valid=this.drawToolPreview(cells,aim.tool,serverNow,false);
      this.previewInfo={kind:aim.tool,valid,cells:cells.length};
    }
    this.animateEffects(now);
    this.animateWeather(now);
    const pose:FarmPose|null=aim?.tool&&aim.progress!==undefined?{tool:aim.tool,grade:aim.toolGrade??aim.grade,dir:aim.dir,progress:aim.progress,charging:!!aim.charging,refilling:aim.refilling}:null;
    if(pose&&!vehicle?.mounted){
      const anchor=farmToolPose(pose);
      if(pose.tool!=='harvest'&&!aim?.bareHands){
        const crop=aim?.crop??this.lastAim?.crop??'cabbage',sapling=pose.tool==='seed'?aim?.heldItem??aim?.seedItem??null:null;
        const key=sapling?`farm_held_${sapling}`:`farm_atlas_tool_${pose.tool}_${pose.grade}_${pose.dir}_${anchor.step}_${pose.tool==='seed'?crop:''}`;
        if(!this.scene.textures.exists(key)){
          const item=sapling?farmItemCanvas(sapling):null;
          let art:HTMLCanvasElement;
          if(item){
            art=document.createElement('canvas');art.width=art.height=40;
            const ctx=art.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(item,12,20,16,16);
          }else art=farmToolArt(pose.tool,pose.grade,crop,pose.dir,anchor.step);
          staticTexture(this.scene,key,art);this.textureKeys.add(key);
        }
        this.tool.setTexture(key).setOrigin(.5,28/this.tool.height).setVisible(true).setPosition(Math.round(pos.x*S+anchor.x),Math.round(pos.y*S+anchor.y)).setDepth(pos.y*S+(anchor.behind?-1:2)).setRotation(anchor.rotation);
      }else this.tool.setVisible(false);
      if(pose.tool==='water'&&!pose.refilling&&!pose.charging&&pose.progress>.18&&pose.progress<.84){
        // Continuous stream leaves the held can; ground splashes still follow confirmed server effects.
        const dx=pose.dir===1?-1:pose.dir===2?1:0,dy=pose.dir===3?-1:pose.dir===0?1:0;
        const sx=pos.x*S+anchor.x+dx*8,sy=pos.y*S+anchor.y+dy*4+4;
        for(let i=0;i<7;i++){
          const f=((now/130+i/7)%1),x=sx+dx*f*9,y=sy+f*12+dy*f*3;
          this.particles.fillStyle(i%2?0xc5e4ed:0x79b1cf,.85-f*.35).fillRect(Math.round(x),Math.round(y),1,2);
        }
      }
      this.basket.setVisible(pose.tool==='harvest'&&!aim?.bareHands).setPosition(pos.x*S+(pose.dir===1?-14:14),pos.y*S+2).setDepth(pos.y*S+3);
    }else {this.tool.setVisible(false);this.basket.setVisible(false);}
  }

  private drawToolPreview(cells:[number,number][],tool:FarmTool,serverNow:number,machine:boolean){
      let anyValid=false;
      for(const [col,row] of cells){
        const key=`${col},${row}`,pot=this.view?.pots?.find(q=>q.c===col&&q.r===row),p=pot?pot.crop??undefined:this.plots.get(key),d=pot?undefined:this.debris.get(key),crop=p?.crop?FARM_PLANT_BY_ID[p.crop]:undefined;
        const mature=!!p?.crop&&!p.witheredAt&&farmStage(p,serverNow)===4,at=farmCellCenter(col,row);
        const scythe=tool==='scythe'&&Math.hypot(at.x-this.lastPos.x,at.y-this.lastPos.y)<=FARM_TOOL_REACH&&(mature&&!!crop&&farmScytheCanHarvest(crop,this.lastAim?.scytheGrade??0)||!!this.view?.mine&&(d?.kind==='weed'||!!p?.witheredAt));
        const vehicle=machine?this.currentVehicle():null,seedCrop=FARM_PLANT_BY_ID[(machine?vehicle?.crop:this.lastAim?.crop)??''],seedItem=machine?vehicle?.seedItem:this.lastAim?.seedItem,seedSource=machine?vehicle?.seedSource:this.lastAim?.seedSource;
        const context={space:this.view?.space??'field',medium:pot?'pot' as const:'ground' as const,c:col,r:row};
        const sowable=seedSource?!!seedItem&&farmSeedGroupForItem(seedItem)?.id===seedSource&&!farmSeedGroupProblem(seedSource,this.view?.calendar?.season??'spring',this.view?.space==='greenhouse'):!!seedCrop&&(!seedItem||farmPlantableItemForCrop(seedCrop.id,seedItem))&&!farmPlantSowingProblem(seedCrop,this.view?.calendar?.season??'spring',context);
        const trellisSeed=tool==='seed'&&!!seedCrop?.trellis,underPlayer=Math.abs(at.x-this.lastPos.x)<FARM_TRELLIS_HALF+.3&&Math.abs(at.y-this.lastPos.y)<FARM_TRELLIS_HALF+.3;
        const valid=pot?!machine&&!pot.tea&&(tool==='water'?!p?.witheredAt&&!farmSoilWet(pot,serverNow):tool==='seed'?!p:tool==='harvest'?mature&&crop?.harvestMethod!=='scythe':tool==='scythe'?scythe:false):!this.devices.has(key)&&!this.view?.facilities?.some(f=>f.c===col&&f.r===row)&&!this.view?.trees?.some(t=>t.c===col&&t.r===row)&&!this.view?.woodTrees?.some(t=>t.c===col&&t.r===row)&&!this.view?.tea?.some(t=>t.c===col&&t.r===row)&&!(this.view?.restoration?.reserved&&farmRestorationCell(col,row))&&!(trellisSeed&&(machine||underPlayer||col>=49&&col<=53&&row>=47&&this.view?.space!=='greenhouse'))&&(tool==='scythe'?scythe:d?FARM_DEBRIS[d.kind].tool===tool:tool==='hoe'?!p?.crop:tool==='water'?!!p&&!p.witheredAt&&!this.wet(p,serverNow):tool==='seed'?!!p&&!p.crop:tool==='pickaxe'?!!p&&!p.crop:tool==='axe'?!!p&&farmLiveTrellis(p):tool==='harvest'?mature&&(machine||crop?.harvestMethod!=='scythe'):false);
        const finalValid=valid&&!farmDecorationOccupied(this.view??{},col,row)&&(tool!=='seed'||sowable)&&(tool!=='water'||farmPlantRequiresWater(crop,context))&&((tool!=='harvest'&&tool!=='scythe')||this.view?.mine||crop?.visitorHarvest!==false)&&!this.view?.giants?.some(g=>farmGiantContains(g,col,row));
        anyValid ||= finalValid;
        const x=(FARM_AREA.x+col*2)*S,y=(FARM_AREA.y+row*2)*S;
        this.preview.lineStyle(machine?2:1,finalValid?0xffedaa:0xba8273,.9).strokeRect(x+1,y+1,TILE-2,TILE-2);
        this.preview.fillStyle(finalValid?0xf4e5ab:0x855e58,.10).fillRect(x+2,y+2,TILE-4,TILE-4);
      }
      return anyValid;
  }

  /** Temporary union outline keeps large guard ranges from drawing a grid over the whole farm. */
  private drawScarecrowCoverage(cells:readonly [number,number][],valid:boolean){
    const covered=new Set(cells.map(([c,r])=>`${c},${r}`)),v=this.scene.cameras.main.worldView,g=this.preview;
    const line=valid?0xd7dca4:0xcb9d80,fill=valid?0x9fbd7d:0xb77867;
    for(const[c,r]of cells){const p=farmCellCenter(c,r),x=p.x*S-16,y=p.y*S-16;if(x+32<v.x||x>v.right||y+32<v.y||y>v.bottom)continue;
      g.fillStyle(fill,.055).fillRect(x,y,32,32);g.lineStyle(1,line,.7);
      if(!covered.has(`${c},${r-1}`))g.lineBetween(x,y,x+32,y);
      if(!covered.has(`${c+1},${r}`))g.lineBetween(x+32,y,x+32,y+32);
      if(!covered.has(`${c},${r+1}`))g.lineBetween(x,y+32,x+32,y+32);
      if(!covered.has(`${c-1},${r}`))g.lineBetween(x,y,x,y+32);
      const plant=this.plots.get(`${c},${r}`);if(plant?.crop&&!FARM_PLANT_BY_ID[plant.crop]?.birdImmune&&!plant.witheredAt&&!plant.tutorial&&this.view?.space!=='greenhouse')g.lineStyle(1,line,.45).strokeRect(x+3,y+3,26,26);
    }
  }
  pickDevice(x:number,y:number){return [...this.deviceImages.values()].filter(o=>o.device.kind==='scarecrow'&&o.image.visible&&o.image.getBounds().contains(x,y)).sort((a,b)=>b.image.depth-a.image.depth)[0]?.device;}
  bounds(c:number,r:number){const key=`${c},${r}`;return farmObjectBounds(this.deviceImages.get(key)?.image,this.crops.get(key)?.image);}
  /** Pick opaque crop pixels so tall leaves report their own plot, not the soil behind them. */
  pickCrop(X:number,Y:number):FarmPlot|null{return this.pickCropHit(X,Y)?.plot??null;}
  pickCropHit(X:number,Y:number):{plot:FarmPlot;depth:number}|null{
    const hits:[string,Crop][]=[];
    for(const [key,crop] of this.crops){
      const image=crop.image;if(!image.visible)continue;
      const x=Math.floor(X-image.x+image.displayOriginX),y=Math.floor(Y-image.y+image.displayOriginY);
      if(x<0||y<0||x>=image.width||y>=image.height)continue;
      let mask=this.cropHitMasks.get(image.texture.key);
      if(!mask){
        const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
        const context=canvas.getContext('2d',{willReadFrequently:true})!;
        context.drawImage(image.texture.getSourceImage() as HTMLImageElement|HTMLCanvasElement,0,0);
        mask={width:canvas.width,alpha:context.getImageData(0,0,canvas.width,canvas.height).data};this.cropHitMasks.set(image.texture.key,mask);
      }
      if(mask.alpha[(y*mask.width+x)*4+3]>30)hits.push([key,crop]);
    }
    hits.sort((a,b)=>b[1].image.depth-a[1].image.depth);
    const hit=hits[0],plot=hit&&this.plots.get(hit[0]);return plot?{plot,depth:hit[1].image.depth}:null;
  }
  private scarecrowTexture(variant:FarmScarecrowVariant,hat:FarmHatItem|null=null){return (variant==='normal'?'farm_device_scarecrow':`farm_device_scarecrow_${variant}`)+(variant==='rare_3'&&hat?`_${hat}`:'');}
  private syncDevices(){
    for(const [key,entry] of this.deviceImages)if(!this.devices.has(key)){entry.image.destroy();this.deviceImages.delete(key);}
    for(const [key,device] of this.devices){
      const at=farmCellCenter(device.c,device.r),old=this.deviceImages.get(key);
      const texture=device.kind==='scarecrow'?this.scarecrowTexture(farmScarecrowVariant(device),device.hat??null):`farm_device_${device.kind}${device.attachment?'_'+device.attachment:''}`;
      if(!this.scene.textures.exists(texture)&&device.kind==='scarecrow'){staticTexture(this.scene,texture,farmScarecrowArt(farmScarecrowVariant(device),device.hat??null));this.textureKeys.add(texture);}
      const origin=device.kind==='scarecrow'?farmScarecrowArtOrigin(farmScarecrowVariant(device),device.hat??null).y:27/32;
      if(!this.scene.textures.exists(texture)&&device.kind!=='scarecrow'){staticTexture(this.scene,texture,farmSprinklerArt(device.kind,device.attachment));this.textureKeys.add(texture);}
      if(old){old.image.setTexture(texture).setOrigin(.5,origin);old.device=device;}
      else this.deviceImages.set(key,{device,image:this.scene.add.image(at.x*S,at.y*S+4,texture).setOrigin(.5,origin).setDepth(at.y*S+4)});
    }
  }

  private syncDebris(){
    for(const [key,image]of this.debrisImages)if(!this.debris.has(key)){image.destroy();this.debrisImages.delete(key);}
    for(const [key,d]of this.debris){
      const at=farmCellCenter(d.c,d.r),damage=Math.min(2,Math.floor((1-d.hp/Math.max(1,d.maxHp))*3)),grade=Math.max(0,Math.min(3,d.grade??0)),texture=`farm_debris_${d.kind}_${damage}${d.kind==='ore'?'_'+grade:''}`;
      if(!this.scene.textures.exists(texture)){staticTexture(this.scene,texture,farmDebrisArt(d.kind,damage,grade));this.textureKeys.add(texture);}
      const old=this.debrisImages.get(key);if(old)old.setTexture(texture);else this.debrisImages.set(key,this.scene.add.image(at.x*S,at.y*S+4,texture).setOrigin(.5,43/48).setDepth(at.y*S+4));
    }
  }

  private animateWeather(now:number){
    const g=this.weather.clear(),weather=this.view?.calendar?.weather;if(!weather||weather==='sun'||this.view?.space==='greenhouse')return;
    const v=this.scene.cameras.main.worldView,fall=weather==='rain',n=fall?90:64;
    g.fillStyle(fall?0xb7d2da:0xf3f2dc,fall?.38:.75);
    for(let i=0;i<n;i++){
      const x=v.x+((i*137.6+now*(fall?.025:.009))%(v.width+50))-25,y=v.y+((i*83.7+now*(fall?.3:.025))%(v.height+45))-20;
      const cell=farmCellAt(x/S,y/S);
      if(this.view?.tools.greenhouseOwned&&farmGreenhouseCell(cell.c,cell.r))continue;
      g.fillRect(Math.round(x),Math.round(y),fall?1:2,fall?7:2);
    }
  }

  /** Local predicted pose only; a visitor always renders the farm owner's server view. */
  setVehicle(vehicle:FarmVehicle|null){
    if(this.destroyed||!this.view?.mine)return;
    this.localVehicle=vehicle?{...vehicle}:null;
  }
  private currentVehicle():FarmVehicle|null {
    if(!this.view||this.view.space==='greenhouse')return null;
    const candidate=this.view.mine&&this.localVehicle!==undefined?this.localVehicle:this.view.vehicle;
    if(candidate?.mounted)return candidate;
    if(!this.view.tools.tractorOwned)return null;
    return {mounted:false,working:false,tool:candidate?.tool??'hoe',crop:candidate?.crop??'cabbage',dir:0,...FARM_TRACTOR.parking};
  }
  private updateVehicle(now:number,pos:{x:number;y:number}){
    const vehicle=this.currentVehicle();if(!vehicle){this.hideVehicle();return;}
    const moved=this.vehiclePrevious&&Math.hypot(vehicle.x-this.vehiclePrevious.x,vehicle.y-this.vehiclePrevious.y)>.008;
    if(moved)this.vehicleMovingUntil=now+170;this.vehiclePrevious={x:vehicle.x,y:vehicle.y};
    const moving=vehicle.mounted&&now<this.vehicleMovingUntil,frame=moving?Math.floor(now/110)%2:0;
    const dir=[0,1,2,3].includes(vehicle.dir)?vehicle.dir:0;
    const key=`farm_tractor_${dir}_${vehicle.tool}_${frame}_${vehicle.mounted?1:0}`;
    if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmTractorArt(dir,vehicle.tool,frame,vehicle.mounted));this.textureKeys.add(key);}
    if(this.vehicleTexture!==key){this.vehicleImage.setTexture(key);this.vehicleTexture=key;}
    const x=vehicle.x*S,y=vehicle.y*S,view=this.scene.cameras.main.worldView,on=x>view.x-80&&x<view.right+80&&y>view.y-80&&y<view.bottom+80;
    this.vehicleImage.setPosition(x,y).setDepth(y+17).setVisible(on);
    this.vehicleShadow.setPosition(x,y-2).setDepth(y-30).setVisible(on).setScale(dir===1||dir===2?1: .86,1);
    this.vehicleLabel.setVisible(on&&!vehicle.mounted&&Math.hypot(pos.x-vehicle.x,pos.y-vehicle.y)<10).setPosition(x,y-48).setScale(1/Math.max(1,this.scene.cameras.main.zoom));
  }
  private hideVehicle(){this.vehicleImage.setVisible(false);this.vehicleShadow.setVisible(false);this.vehicleLabel.setVisible(false);this.vehiclePrevious=null;}

  private refreshCrops(now:number){
    const view=this.scene.cameras.main.worldView,wanted=new Set<string>();
    for(const [key,p] of this.plots){
      // The root collar sits inside the tilled cell, not on its southern edge like an item laid down.
      if(!p.crop||this.devices.has(key))continue;const at=farmCellCenter(p.c,p.r),x=at.x*S,y=at.y*S+4;
      if(x<view.x-40||x>view.right+40||y<view.y-30||y>view.bottom+70)continue;
      const stage=farmStage(p,now),regrowing=stage<4&&(p.harvestCount??0)>0&&!!FARM_PLANT_BY_ID[p.crop]?.regrowMinutes,season=this.view?.space==='greenhouse'?'summer':this.season as FarmSeason,texture=`farm_crop_${p.crop}_${stage}${regrowing?'_regrowing':p.crop==='fiber'&&stage<5?'_'+season:''}`;
      if(!this.scene.textures.exists(texture))continue;
      wanted.add(key);const old=this.crops.get(key);
      if(old){if(old.stage!==stage||old.kind!==p.crop||old.regrowing!==regrowing||old.image.texture.key!==texture){old.image.setTexture(texture);old.stage=stage;old.kind=p.crop;old.regrowing=regrowing;}}
      else this.crops.set(key,{image:this.scene.add.image(x,y,texture).setOrigin(.5,FARM_CROP_FOOT_Y/64).setDepth(y).setName(this.view?.space==='greenhouse'?'in':''),stage,kind:p.crop,regrowing});
    }
    for(const [key,crop] of this.crops)if(!wanted.has(key)){crop.image.destroy();this.crops.delete(key);}
  }

  effect(effect:FarmEffect){
    if(!this.view||this.destroyed)return;
    const cells=effect.cells.filter(([c,r])=>farmCellSpace(c,r)===(this.view?.space??'field')&&(this.view?.pots?.some(p=>p.c===c&&p.r===r)||this.view?.tea?.some(p=>p.c===c&&p.r===r)||(effect.item?farmDeviceCellValid(c,r)||farmTreeCellValid(c,r):farmCellValid(c,r)))).slice(0,48);if(!cells.length)return;
    const now=performance.now(),duration=farmActionDuration(effect.tool,effect.durationScale),contacts=farmImpactPoints(effect.tool);
    const progress=this.lastAim?.tool===effect.tool&&!this.lastAim.charging&&this.lastAim.progress!==undefined?this.lastAim.progress+(now-this.lastAimAt)/duration:0;
    const delays=this.currentVehicle()?.mounted?[0]:contacts.map(contact=>Math.max(0,(contact-progress)*duration));
    const delay=delays[0];
    const grainCells=effect.tool==='scythe'?new Set((effect.drops??[]).filter(drop=>/^crop_wheat(?:_(?:silver|gold|iridium))?$/.test(drop.item)&&drop.count>0).map(drop=>`${drop.c},${drop.r}`)):undefined;
    const fertilizer=effect.tool==='seed'?(Object.keys(FARM_FERTILIZERS) as FarmFertilizerKind[]).find(kind=>FARM_FERTILIZERS[kind].item===effect.item):undefined;
    for(const d of [...new Set(delays)])this.effects.push({tool:effect.tool,cells,started:now+d,seed:cells[0][0]*7+cells[0][1],grainCells,fertilizer});
    if(this.effects.length>8)this.effects.shift();
    if(effect.drops?.length&&(effect.tool==='scythe'||effect.tool==='harvest'||effect.tool==='axe'||effect.tool==='pickaxe'||effect.giant?.broken))this.flyScytheDrops(effect.drops,cells,delay);
    if(effect.tool==='harvest'&&!effect.drops?.length)for(const [c,r] of cells.slice(0,8)){
      if(this.flying.size>=24)break;
      const at=farmCellCenter(c,r),kind=this.crops.get(`${c},${r}`)?.kind??'cabbage';
      let texture=`farm_yield_${kind}`;
      if(effect.item){
        texture=`farm_item_drop_${effect.item}`;
        if(!this.scene.textures.exists(texture)){const art=farmItemCanvas(effect.item);if(!art)continue;staticTexture(this.scene,texture,art);this.textureKeys.add(texture);}
      }
      const fruit=effect.item?.startsWith('fruit_'),pieces=fruit?Math.max(1,Math.min(3,effect.count??1)):1;
      for(let piece=0;piece<pieces;piece++){
      if(this.flying.size>=24)break;
      const icon=this.scene.add.image(at.x*S+(fruit?(piece-1)*7:0),at.y*S-(fruit?55:effect.item?28:9),texture).setDepth(1e5-8).setScale(.85).setVisible(false);
      this.flying.add(icon);
      const timer=this.scene.time.delayedCall(delay+piece*65,()=>{
        this.effectTimers.delete(timer);if(!this.flying.has(icon))return;icon.setVisible(true);
        this.scene.tweens.add({targets:icon,y:at.y*S-(fruit?66:effect.item?48:29),duration:130,ease:'Sine.easeOut',onComplete:()=>{
          if(!this.flying.has(icon))return;
          this.scene.tweens.add({targets:icon,x:this.lastPos.x*S+14,y:this.lastPos.y*S-7,scaleX:.45,scaleY:.45,alpha:.1,duration:240,ease:'Sine.easeIn',onComplete:()=>{this.flying.delete(icon);icon.destroy();}});
        }});
      });this.effectTimers.add(timer);
      }
    }
  }

  private flyScytheDrops(drops:NonNullable<FarmEffect['drops']>,cells:[number,number][],delay:number){
    const accepted=new Set(cells.map(([c,r])=>`${c},${r}`)),cellPieces=new Map<string,number>(),shownItems=new Set<string>();
    for(const [dropIndex,drop] of drops.entries()){
      if(this.flying.size>=24)break;
      if(!accepted.has(`${drop.c},${drop.r}`)||!Number.isSafeInteger(drop.count)||drop.count<=0)continue;
      const texture=`farm_item_drop_${drop.item}`;
      if(!this.scene.textures.exists(texture)){const art=farmItemCanvas(drop.item);if(!art)continue;staticTexture(this.scene,texture,art);this.textureKeys.add(texture);}
      const reserved=new Set(drops.slice(dropIndex+1).filter(d=>d.count>0&&d.item!==drop.item&&!shownItems.has(d.item)&&accepted.has(`${d.c},${d.r}`)).map(d=>d.item)).size;
      const cellKey=`${drop.c},${drop.r}`,at=farmCellCenter(drop.c,drop.r),pieces=Math.min(drop.count,Math.max(shownItems.has(drop.item)?0:1,24-this.flying.size-reserved)),cellIndex=cells.findIndex(([c,r])=>c===drop.c&&r===drop.r),offset=cellPieces.get(cellKey)??0;
      if(!pieces)continue;
      shownItems.add(drop.item);
      cellPieces.set(cellKey,offset+pieces);
      for(let piece=0;piece<pieces;piece++){
        const lift=this.view?.pots?.some(p=>p.c===drop.c&&p.r===drop.r)?15:0;
        const order=offset+piece,icon=this.scene.add.image(Math.round(at.x*S+(order%3-1)*5),at.y*S-10-lift,texture).setDepth(at.y*S+8).setName(this.view?.space==='greenhouse'?'in':'').setVisible(false);
        this.flying.add(icon);
        const timer=this.scene.time.delayedCall(delay+cellIndex*32+order*18,()=>{
          this.effectTimers.delete(timer);if(!this.flying.has(icon))return;icon.setVisible(true);
          this.scene.tweens.add({targets:icon,y:at.y*S-27-lift-(order%2)*3,duration:130,ease:'Sine.easeOut',onComplete:()=>{
            if(!this.flying.has(icon))return;
            const end={x:this.lastPos.x*S+12,y:this.lastPos.y*S-7},startY=at.y*S,endY=this.lastPos.y*S;
            this.scene.tweens.add({targets:icon,x:end.x,y:end.y,scaleX:.5,scaleY:.5,alpha:.1,duration:240,ease:'Sine.easeIn',onUpdate:tween=>icon.setDepth(startY+(endY-startY)*tween.progress+8),onComplete:()=>{this.flying.delete(icon);icon.destroy();}});
          }});
        });this.effectTimers.add(timer);
      }
    }
  }

  private animateEffects(now:number){
    const g=this.particles;g.clear();this.effects=this.effects.filter(e=>now-e.started<400+(e.cells.length-1)*12);
    for(const effect of this.effects){
      effect.cells.forEach(([c,r],i)=>{
        const age=now-effect.started-i*12;if(age<0||age>400)return;
        const at=farmCellCenter(c,r),x=at.x*S,y=at.y*S-(this.view?.pots?.some(p=>p.c===c&&p.r===r)?15:0),k=age/400;
        if(effect.tool==='water'){
          for(let n=0;n<4;n++){g.fillStyle(n%2?0xa7d6d1:0x76acbb,(1-k)*.85).fillRect(x-11+n*7,y-16+k*21-(n%2)*4,2,4);}
          g.lineStyle(1,0xb6ded8,(1-k)*.6).strokeEllipse(x,y+7,8+k*18,3+k*5);
        }else if(effect.tool==='hoe'){
          for(let n=0;n<3;n++){const side=n-1;g.fillStyle(n%2?0xb78e58:0xd4b279,1-k).fillRect(x+side*(5+k*10),y-Math.sin(k*Math.PI)*12+4,3,3);}
        }else if(effect.tool==='seed'){
          const tone=effect.fertilizer?Number.parseInt(farmFertilizerTone(effect.fertilizer).slice(1),16):0xe5c88b;
          for(let n=0;n<3;n++)g.fillStyle(tone,1-k*.6).fillRect(x-5+n*5,y-13+k*19,2,2);
        }else if(effect.tool==='axe'||effect.tool==='pickaxe'||effect.tool==='scythe'){
          const colors=effect.tool==='pickaxe'?[0xc4cbb7,0x73877b]:effect.tool==='axe'?[0xc79c62,0x84603d]:effect.grainCells?.has(`${c},${r}`)?[0xe8c56f,0xb18a43]:[0xa4bb68,0x6c944b];
          for(let n=0;n<5;n++)g.fillStyle(colors[n%2],1-k).fillRect(x+(n-2)*(3+k*11),y-Math.sin(k*Math.PI)*(11+n*2)+5,2+n%2,2);
          if(age<70)g.fillStyle(0xf1ddb0,(1-age/70)*.7).fillRect(x-3,y-9,6,6);
        }else {
          g.lineStyle(1,0xe9d993,(1-k)*.7).strokeEllipse(x,y+5,8+k*16,4+k*7);
        }
      });
    }
  }

  private cancelEffects(){
    this.effects=[];this.particles.clear();this.preview.clear();this.previewInfo=null;this.tool.setVisible(false);this.basket.setVisible(false);
    for(const timer of this.effectTimers)timer.remove(false);this.effectTimers.clear();
    for(const image of this.flying){this.scene.tweens.killTweensOf(image);image.destroy();}this.flying.clear();
  }
  private clearPlots(){
    for(const chunk of this.chunks.values()){chunk.image.destroy();removeStaticTexture(this.scene,chunk.key);}this.chunks.clear();
    for(const crop of this.crops.values())crop.image.destroy();this.crops.clear();this.plots.clear();
    for(const entry of this.deviceImages.values())entry.image.destroy();this.deviceImages.clear();this.devices.clear();
    for(const image of this.debrisImages.values())image.destroy();this.debrisImages.clear();this.debris.clear();this.lastAim=null;this.weather.clear();
    this.localVehicle=undefined;this.hideVehicle();this.cancelEffects();
  }
  inspect(){return {active:!!this.view,owner:this.view?.owner??null,plots:this.plots.size,soilChunks:this.chunks.size,visibleCrops:this.crops.size,
    trellises:[...this.crops].filter(([,c])=>FARM_PLANT_BY_ID[c.kind]?.trellis).map(([cell,c])=>({cell,stage:c.stage,regrowing:c.regrowing,texture:c.image.texture.key,alpha:c.image.alpha})),
    regrowing:Object.fromEntries([...this.crops].filter(([,c])=>c.regrowing).map(([key,c])=>[key,{kind:c.kind,texture:c.image.texture.key}])),
    stages:Object.fromEntries([...this.crops].map(([key,c])=>[key,c.stage])),effects:this.effects.length,flying:this.flying.size,flyingItems:[...this.flying].map(i=>i.texture.key),textureCount:this.textureKeys.size,
    devices:this.devices.size,deviceImages:this.deviceImages.size,scarecrows:[...this.deviceImages.values()].filter(o=>o.device.kind==='scarecrow').map(o=>({id:o.device.id,c:o.device.c,r:o.device.r,variant:farmScarecrowVariant(o.device),texture:o.image.texture.key,alpha:o.image.alpha,visible:o.image.visible,scaredCount:o.device.scaredCount??0})),deviceGhost:this.deviceGhost.visible?this.deviceGhost.texture.key:null,debris:this.debris.size,debrisImages:this.debrisImages.size,season:this.season,weather:this.view?.calendar?.weather,preview:this.previewInfo,vehicle:this.currentVehicle(),vehicleVisible:this.vehicleImage.visible,vehicleTexture:this.vehicleTexture,handToolVisible:this.tool.visible,handToolTexture:this.tool.texture.key};}
  destroy(){
    if(this.destroyed)return;this.destroyed=true;this.clearPlots();this.cropHitMasks.clear();
    for(const object of [this.meadow,this.edge,this.preview,this.particles,this.weather,this.tool,this.basket,this.deviceGhost,this.vehicleImage,this.vehicleShadow,this.vehicleLabel,...this.fences])object.destroy();
    for(const key of this.textureKeys)removeStaticTexture(this.scene,key);this.textureKeys.clear();
  }
}
