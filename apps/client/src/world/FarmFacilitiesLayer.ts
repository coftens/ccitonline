import {farmFurnaceArt} from '../art/farmFurnaceArt';
import {farmFurnacePhase,farmFurnaceStatus} from '../ui/FarmFurnace';
import {farmIsByproductFacility} from '@cziu/shared';
import {farmByproductMachineArt} from '../art/farmByproductArt';
import {farmByproductStatus,farmByproductPhase} from '../ui/FarmByproducts';
import {FARM_BLESSINGS} from '@cziu/shared';
import {farmBlessingArt} from '../art/farmBlessingArt';
import Phaser from 'phaser';
import { farmDecorationOccupied,farmRestorationCell,farmIsMachine,farmIsResourceFacility,farmResourcePlacementProblem,farmStorageCapacity,farmPotFlowerSources,farmGiantContains,type FarmFlowerSource } from '@cziu/shared';
import { FARM_FACILITIES,FARM_CROP_BY_ID,ITEM_BY_ID,farmBeeCoverage,farmBeeFlower,farmHoneyItem,farmCalendar,farmCellCenter,farmDeviceCellValid,type FarmView,type FarmFacility,type FarmFacilityKind,type FarmPlot,type FarmBeeFlower } from '@cziu/shared';
import { farmAtlasCrop } from '../art/farmAssets';
import { FARM_CRAFTABLE_SPRITES,farmItemCanvas } from '../art/farmItemAtlas';
import { farmMachineArt } from '../art/farmMachineArt';
import {farmChestArt} from '../art/farmChestArt';
import {farmResourceArt,FARM_RESOURCE_ART} from '../art/farmResourceArt';
import {farmResourceDisplayStatus,farmResourceStatusText} from '../ui/FarmResources';
import {farmMushroomLogProgress,farmMushroomLogStatus,farmMushroomLogYield} from '../ui/FarmMushroomLog';
import {farmMushroomLogArt,farmMushroomLogCropArt,FARM_MUSHROOM_LOG_ART} from '../art/farmMushroomLogArt';
import {farmTruffleShelterArt,FARM_TRUFFLE_SHELTER_ART} from '../art/farmTruffleArt';
import {farmHarvesterHutArt,FARM_HARVESTER_HUT_ART} from '../art/farmHarvesterArt';
import {farmHarvesterCoverage,farmHarvesterPlacementProblem,farmHarvesterDoor} from '@cziu/shared';
import {farmHarvesterStatus} from '../ui/FarmHarvester';
import {farmMagmaBedArt,farmMagmaBedCropArt,FARM_MAGMA_BED_ART} from '../art/farmMagmaBedArt';
import {farmMagmaBedStatus} from '../ui/FarmMagmaBed';
import {farmMagmaBedCapacityProblem} from '@cziu/shared';
import {farmFacilityCells,farmFacilityContains,farmTruffleShelterPlacementProblem} from '@cziu/shared';
import {farmMushroomLogNeighbors,farmMushroomLogInRange,farmMushroomLogCapacityProblem} from '@cziu/shared';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture,removeStaticTexture } from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const FACILITY_SCALE=1.5;
/** Transparent source rows above each original 16×32 craftable sprite. */
const FACILITY_TOP:Record<FarmFacilityKind,number>={heavy_furnace:4,soy_processor:4,compost_bin:8,blessing_statue:4,chest:7,big_chest:7,seed_maker:7,preserves_jar:5,juicer:3,bee_house:0,dehydrator:0,oil_maker:3,hopper:4,harvester_hut:FARM_HARVESTER_HUT_ART.top,magma_bed:FARM_MAGMA_BED_ART.top,mushroom_log:FARM_MUSHROOM_LOG_ART.top,truffle_shelter:FARM_TRUFFLE_SHELTER_ART.top,...FARM_RESOURCE_ART.top};
const facilityScale=(kind:FarmFacilityKind)=>kind==='harvester_hut'?FARM_HARVESTER_HUT_ART.scale:kind==='magma_bed'?FARM_MAGMA_BED_ART.scale:kind==='mushroom_log'?FARM_MUSHROOM_LOG_ART.scale:kind==='truffle_shelter'?FARM_TRUFFLE_SHELTER_ART.scale:FACILITY_SCALE;
const facilityHeight=(kind:FarmFacilityKind)=>((kind==='harvester_hut'?FARM_HARVESTER_HUT_ART.height:kind==='truffle_shelter'?FARM_TRUFFLE_SHELTER_ART.height:kind==='magma_bed'?FARM_MAGMA_BED_ART.height:32)-FACILITY_TOP[kind])*facilityScale(kind);
const facilityPosition=(f:{kind:FarmFacilityKind;c:number;r:number})=>{const p=farmCellCenter(f.c,f.r);return{x:p.x*S+(f.kind==='harvester_hut'?32:f.kind==='truffle_shelter'?16:0),y:p.y*S+(f.kind==='truffle_shelter'||f.kind==='harvester_hut'?48:8)};};
export class FarmFacilitiesLayer {
  private view:FarmView|null=null;
  private readonly objects=new Map<string,{image:Phaser.GameObjects.Image;label:Phaser.GameObjects.Text;readyIcon:Phaser.GameObjects.Image|null;facility:FarmFacility}>();
  private readonly keys:string[]=[];
  private readonly preview:Phaser.GameObjects.Graphics;
  private readonly ghost:Phaser.GameObjects.Image;
  private readonly bees:Phaser.GameObjects.Graphics;
  private readonly sourceLabel:Phaser.GameObjects.Text;
  private inspection:{c:number;r:number}|null=null;
  private coverageCells=0;
  private mushroomCoverageKey='';
  private mushroomCoverageUntil=0;
  private mushroomCoverageCells=0;
  private readonly mushroomHarvests=new Set<Phaser.GameObjects.Image>();
  private shelterPreview:{key:string;at:number;problem:string|null}|null=null;
  private harvesterPreview:{key:string;at:number;problem:string|null}|null=null;
  private harvesterCoverageKey='';
  private harvesterCoverageUntil=0;
  private animatedBees=0;
  private serverOffset=0;
  private flowers:FarmPlot[]=[];
  private potFlowers:FarmFlowerSource[]=[];
  private potFlowersAt=Number.NEGATIVE_INFINITY;
  private flowerCache=new Map<string,{at:number;flower:FarmBeeFlower|null}>();
  constructor(private readonly scene:Phaser.Scene){
    for(const [kind,def] of Object.entries(FARM_FACILITIES)){
      const index=FARM_CRAFTABLE_SPRITES[def.item],key=`farm_facility_${kind}`;
      staticTexture(scene,key,farmIsResourceFacility(kind)?farmResourceArt(kind):farmMachineArt(kind as FarmFacilityKind)??farmAtlasCrop('craftables',index%8*16,Math.floor(index/8)*32,16,32));this.keys.push(key);
      if(farmIsResourceFacility(kind))for(const status of ['empty','waiting','working','ready'] as const)for(let frame=0;frame<(status==='working'?FARM_RESOURCE_ART.workingFrames:1);frame++){
        const texture=`farm_resource_${kind}_${status}_${frame}`;staticTexture(scene,texture,farmResourceArt(kind,status,frame));this.keys.push(texture);
      }
    }
    staticTexture(scene,'farm_blessing_statue_active',farmBlessingArt(true));this.keys.push('farm_blessing_statue_active');
    staticTexture(scene,'farm_facility_bee_house_ready',farmAtlasCrop('craftables',3*16,32,16,32));this.keys.push('farm_facility_bee_house_ready');
    this.itemTexture('farm_honey');
    this.preview=scene.add.graphics().setDepth(-417).setVisible(false);
    this.ghost=scene.add.image(0,0,'farm_facility_chest').setScale(FACILITY_SCALE).setOrigin(.5,1).setAlpha(.6).setVisible(false);
    this.bees=scene.add.graphics().setDepth(1e5-11);
    this.sourceLabel=scene.add.text(0,0,'花源',{fontFamily:FONT,fontSize:'12px',color:'#e5f2b2',stroke:'#405233',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }
  setView(view:FarmView|null){
    if(!view||this.view?.owner!==view.owner||this.view?.space!==view.space){for(const image of this.mushroomHarvests){this.scene.tweens.killTweensOf(image);image.destroy();}this.mushroomHarvests.clear();this.mushroomCoverageKey='';this.harvesterCoverageKey='';}
    this.view=view;if(view)this.serverOffset=view.now-Date.now();const list=view?.facilities??[],ids=new Set(list.map(f=>f.id));
    this.flowers=(view?.plots??[]).filter(p=>p.crop&&FARM_CROP_BY_ID[p.crop]?.produceType==='flower');this.flowerCache.clear();
    this.potFlowers=[];this.potFlowersAt=Number.NEGATIVE_INFINITY;
    for(const [id,o]of this.objects)if(!ids.has(id)){o.image.destroy();o.label.destroy();o.readyIcon?.destroy();this.objects.delete(id);}
    for(const f of list){
      const p=farmCellCenter(f.c,f.r),position=facilityPosition(f),old=this.objects.get(f.id);
      const texture=this.chestTexture(f);
      if(old){old.image.setTexture(texture).setScale(facilityScale(f.kind)).setPosition(position.x,position.y).setDepth(position.y).setName(view?.space==='greenhouse'?'in':'');old.facility=f;continue;}
      const image=this.scene.add.image(position.x,position.y,texture).setOrigin(.5,1).setScale(facilityScale(f.kind)).setDepth(position.y).setName(view?.space==='greenhouse'?'in':'');
      const label=this.scene.add.text(p.x*S,p.y*S-58,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#4a3825',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      const readyIcon=this.scene.add.image(p.x*S,p.y*S-52,'farm_facility_farm_honey').setScale(.7).setDepth(1e6-17).setVisible(false);
      this.objects.set(f.id,{image,label,readyIcon,facility:f});
    }
    if(this.inspection&&!list.some(f=>f.c===this.inspection!.c&&f.r===this.inspection!.r))this.inspection=null;
    this.preview.clear();this.ghost.setVisible(false);this.bees.clear();this.sourceLabel.setVisible(false);
  }
  setInspection(cell:{c:number;r:number}|null){this.inspection=cell?{...cell}:null;}
  private chestTexture(f:FarmFacility){
    if((f.kind!=='chest'&&f.kind!=='big_chest')||!f.chestColor||f.chestColor==='natural')return `farm_facility_${f.kind}`;
    const key=`farm_facility_${f.kind}_${f.chestColor}`;if(!this.scene.textures.exists(key)){const source=farmChestArt(f.kind,f.chestColor);if(source){staticTexture(this.scene,key,source);this.keys.push(key);}}return key;
  }
  /** Only called after an accepted harvest; the wooden body remains on the ground. */
  harvestMushroom(c:number,r:number){
    const facility=this.at(c,r),product=facility?.mushroomLog?.product;if(!this.view?.mine||facility?.kind!=='mushroom_log'||!product||facility.mushroomLog?.status!=='ready')return;
    const key=`farm_mushroom_harvest_${product.item}_${product.count}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmMushroomLogCropArt(product.item,product.count));this.keys.push(key);}
    const p=farmCellCenter(c,r),image=this.scene.add.image(p.x*S,p.y*S+8,key).setOrigin(.5,1).setScale(FARM_MUSHROOM_LOG_ART.scale).setDepth(p.y*S+9);this.mushroomHarvests.add(image);
    this.scene.tweens.add({targets:image,scaleX:.45,scaleY:.2,alpha:0,duration:260,ease:'Quad.easeIn',onComplete:()=>{this.mushroomHarvests.delete(image);image.destroy();}});
  }
  harvestMagma(c:number,r:number){
    const f=this.at(c,r);if(!this.view?.mine||f?.kind!=='magma_bed'||f.magmaBed?.status!=='ready')return;
    const key='farm_magma_harvest';if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmMagmaBedCropArt());this.keys.push(key);}
    const p=facilityPosition(f),image=this.scene.add.image(p.x,p.y,key).setOrigin(.5,1).setScale(1).setDepth(p.y+1);this.mushroomHarvests.add(image);
    this.scene.tweens.add({targets:image,scaleX:.45,scaleY:.35,alpha:0,duration:260,ease:'Quad.easeIn',onComplete:()=>{this.mushroomHarvests.delete(image);image.destroy();}});
  }
  private itemTexture(item:string){
    const key=`farm_facility_${item}`;if(this.scene.textures.exists(key))return key;
    const source=farmItemCanvas(item);if(!source)return null;
    staticTexture(this.scene,key,source);this.keys.push(key);return key;
  }
  private mushroomTexture(f:FarmFacility,now:number){
    const state=f.mushroomLog,status=state?.status??f.mushroomLogAppearance?.status??'working',progress=state?farmMushroomLogProgress(state,now)/state.requiredMs:0,stage=(progress>=.75?2:progress>=.35?1:0) as 0|1|2,product=status==='ready'?state?.product:null,season=this.view?.calendar?.season??farmCalendar(now).season;
    const key=`farm_mushroom_log_${status}_${stage}_${product?.item??'public'}_${product?.count??0}_${season}`;
    if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmMushroomLogArt({status,growthStage:stage,...(product?{output:product.item,count:product.count}:{})},season));this.keys.push(key);}return key;
  }
  private flowerAt(c:number,r:number,now:number){
    const key=`${c},${r}`,cached=this.flowerCache.get(key);
    if(cached&&now-cached.at>=0&&now-cached.at<350)return cached.flower;
    if(now<this.potFlowersAt||now-this.potFlowersAt>=350){this.potFlowers=farmPotFlowerSources(this.view?.pots??[],now);this.potFlowersAt=now;}
    const flower=farmBeeFlower(this.flowers,c,r,now,this.potFlowers);
    if(this.flowerCache.size>256)this.flowerCache.clear();
    this.flowerCache.set(key,{at:now,flower});return flower;
  }
  at(c:number,r:number){return this.view?.facilities?.find(f=>farmFacilityContains(f,c,r));}
  pickBlessing(x:number,y:number){for(const o of this.objects.values()){if(o.facility.kind!=='blessing_statue'||!o.image.visible)continue;const b=farmObjectBounds(o.image);if(b&&x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)return o.facility;}return null;}
  pickHarvester(x:number,y:number){for(const o of this.objects.values()){if(o.facility.kind!=='harvester_hut'||!o.image.visible)continue;const b=farmObjectBounds(o.image);if(b&&x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)return o.facility;}return null;}
  bounds(c:number,r:number){const f=this.at(c,r),o=f?this.objects.get(f.id):null;return o?farmObjectBounds(o.image,o.readyIcon):null;}
  nearest(x:number,y:number,radius=3){return this.view?.facilities?.filter(f=>{const p=f.kind==='harvester_hut'?farmHarvesterDoor(f.c,f.r):farmCellCenter(f.c,f.r);return Math.hypot(p.x-x,p.y-y)<radius;}).sort((a,b)=>{const p=a.kind==='harvester_hut'?farmHarvesterDoor(a.c,a.r):farmCellCenter(a.c,a.r),q=b.kind==='harvester_hut'?farmHarvesterDoor(b.c,b.r):farmCellCenter(b.c,b.r);return Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y);})[0];}
  update(now:number,pos:{x:number;y:number},aim:{c:number;r:number;kind:FarmFacilityKind}|null){
    now+=this.serverOffset;
    this.preview.clear();this.ghost.setVisible(false);this.bees.clear();this.sourceLabel.setVisible(false);this.animatedBees=0;this.coverageCells=0;this.mushroomCoverageCells=0;if(!this.view){this.mushroomCoverageKey='';return;}
    const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom;
    const closest=this.nearest(pos.x,pos.y,7)?.id;
    for(const o of this.objects.values()){
      const f=o.facility,p=farmCellCenter(f.c,f.r),position=facilityPosition(f),height=facilityHeight(f.kind),on=position.x>v.x-40&&position.x<v.right+40&&position.y>v.y&&position.y-height<v.bottom;
      o.image.setVisible(on);const job=f.job,near=Math.hypot(p.x-pos.x,p.y-pos.y)<7;
      const seconds=job?Math.max(0,Math.ceil((job.readyAt-now)/1000)):0,ready=!!job&&seconds===0;
      let status=job?ready?'点击领取':`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'',name=f.name||FARM_FACILITIES[f.kind].name as string,done=ready;
      o.readyIcon?.setVisible(false);
      if(f.kind==='harvester_hut'){const state=this.view.harvesterAppearance?.find(h=>h.id===f.id),season=(this.view.calendar??farmCalendar(now)).season,lit=state?.phase==='working',key=`farm_harvester_hut_${season}_${lit}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmHarvesterHutArt(season,lit));this.keys.push(key);}o.image.setTexture(key);status=farmHarvesterStatus(state);done=!!state?.hasOutput;}
      if(f.kind==='truffle_shelter'){const calendar=this.view.calendar??farmCalendar(now),wet=calendar.weather==='rain',key=`farm_truffle_shelter_${calendar.season}_${wet}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmTruffleShelterArt(calendar.season,wet));this.keys.push(key);}o.image.setTexture(key);status='选粮包点棚门出发';}
      if(f.kind==='mushroom_log'){
        done=f.mushroomLog?.status==='ready'||f.mushroomLogAppearance?.status==='ready';status=farmMushroomLogStatus(f,now);o.image.setTexture(this.mushroomTexture(f,now));
        const product=f.mushroomLog?.product;if(done&&product&&this.view.mine){const key=this.itemTexture(product.item);if(key)o.readyIcon?.setTexture(key).setVisible(on).setScale(.7).setPosition(p.x*S+22,p.y*S+8-height*.6+Math.sin(now/290)*1.2);}
      }
      if(f.kind==='blessing_statue'){const blessing=this.view.mine?this.view.tools.blessing:undefined,active=!!blessing?.claimed&&blessing.remaining>0;o.image.setTexture(active?'farm_blessing_statue_active':'farm_facility_blessing_statue');status=blessing?.claimed?`${FARM_BLESSINGS[blessing.kind].name} · ${blessing.remaining}/${blessing.capacity}`:this.view.mine?'轻触领取今日祝福':'园主的祝福雕像';}
      if(f.kind==='heavy_furnace'){const phase=farmFurnacePhase(f,now),frame=phase==='working'?Math.floor(now/450)%2:0,key=`farm_heavy_furnace_${phase}_${frame}`;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmFurnaceArt(phase,frame));this.keys.push(key);}o.image.setTexture(key);done=phase==='ready';status=farmFurnaceStatus(f,now);const b=f.furnace?.batch;if(done&&b&&this.view.mine){const item=this.itemTexture(b.output);if(item)o.readyIcon?.setTexture(item).setVisible(on).setScale(.7).setPosition(p.x*S+18,p.y*S-28);}}
      if(farmIsByproductFacility(f.kind)){
        const phase=farmByproductPhase(f,now),frame=phase==='working'?Math.floor(now/550)%2:0,key=`farm_byproduct_${f.kind}_${phase}_${frame}`;
        if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmByproductMachineArt(f.kind,phase,frame));this.keys.push(key);}o.image.setTexture(key);done=phase==='ready';status=farmByproductStatus(f,now);
      }
      if(f.kind==='magma_bed'){
        const phase=f.magmaBed?.status??f.magmaBedAppearance?.status??'empty',frame=phase==='working'?Math.floor(now/650)%FARM_MAGMA_BED_ART.frames:0,key=`farm_magma_${phase}_${frame}`;
        if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,farmMagmaBedArt(phase,frame));this.keys.push(key);}o.image.setTexture(key);done=phase==='ready';status=farmMagmaBedStatus(f,now);
      }
      if(farmIsResourceFacility(f.kind)){
        const resource=f.resource,phase=farmResourceDisplayStatus(f,now),frame=phase==='working'?Math.floor(now/600)%FARM_RESOURCE_ART.workingFrames:0;
        done=phase==='ready';status=farmResourceStatusText(f,now);o.image.setTexture(`farm_resource_${f.kind}_${phase}_${frame}`);
        if(done){const output=resource?.output??(f.kind==='crystalarium'?'farm_quartz':'farm_battery_pack'),key=this.itemTexture(output);if(key)o.readyIcon?.setTexture(key).setVisible(on).setScale(.8).setPosition(p.x*S+18,p.y*S+8-height+12+Math.sin(now/290)*1.2);}
      }
      if(job&&ready){const key=this.itemTexture(job.output);if(key)o.readyIcon?.setTexture(key).setVisible(on).setScale(.9).setPosition(p.x*S+12,p.y*S-height-4+Math.sin(now/260)*1.5);}
      if(f.kind==='hopper'&&this.view.mine){
        const target=this.at(f.c,f.r+1),filled=(f.slots??[]).filter(Boolean).length;
        status=!target||!farmIsMachine(target.kind)?'南侧放加工机':target.job?(target.job.readyAt<=now?'成品待领取':filled?'等待下一批':'空仓 · 加工中'):filled?'补足兼容原料':'点击存入原料';
      }else if(farmStorageCapacity(f.kind)>0&&this.view.mine)status=`${(f.slots??[]).filter(Boolean).length} / ${farmStorageCapacity(f.kind)} 格`;
      if(f.kind==='bee_house'){
        const bee=f.bee;done=bee?.status==='ready'||bee?.status==='working'&&bee.readyAt!==null&&bee.readyAt<=now;
        const remaining=bee?.readyAt?Math.max(0,Math.ceil((bee.readyAt-now)/1000)):0;
        status=bee?.status==='indoors'?'室内不产蜜':bee?.status==='winter'?'冬季暂停':done?'点击收蜜':bee?`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`:'蜂箱';
        const flower=on?this.flowerAt(f.c,f.r,now):bee?.flower??null,honey=farmHoneyItem(flower?.crop??null);
        name=bee?.status==='winter'||bee?.status==='indoors'?'蜂箱':ITEM_BY_ID[honey]?.name??'蜂箱';
        o.image.setTexture(done?'farm_facility_bee_house_ready':'farm_facility_bee_house');
        if(on&&done){const key=this.itemTexture(honey);if(key)o.readyIcon?.setTexture(key).setVisible(true).setScale(.7).setPosition(p.x*S+13,p.y*S-height+2+Math.sin(now/230)*1.5);}
        if(on&&near&&!done&&bee?.status==='working'&&this.view.space!=='greenhouse'&&farmCalendar(now).season!=='winter'){
          for(let i=0;i<2&&this.animatedBees<24;i++){
            const phase=now/650+i*2.7+f.c*.31+f.r*.19,bx=Math.round(p.x*S+Math.sin(phase)*18),by=Math.round(p.y*S-height*.65+Math.cos(phase*.73)*9),wing=Math.floor(now/75+i)%2;
            this.bees.fillStyle(0xdbe7e6,.8).fillRect(bx-1,by-(wing?2:1),2,1).fillRect(bx+2,by-(wing?1:2),2,1);
            this.bees.fillStyle(0x493a22,1).fillRect(bx-1,by,5,2);this.bees.fillStyle(0xe8bb4e,1).fillRect(bx,by,1,2).fillRect(bx+2,by,1,2);this.animatedBees++;
          }
        }
      }
      const inspected=this.inspection?.c===f.c&&this.inspection?.r===f.r;
      o.label.setVisible(on&&near&&f.id===closest&&!inspected&&f.kind!=='truffle_shelter').setScale(1/z).setPosition(position.x,position.y-height-5/z).setColor(done?'#e6f0b1':'#fff0c2').setText(name+(status?'\n'+status:''));
      if(f.kind==='harvester_hut'){o.label.setText(name+(status?' · '+status:''));const half=(o.label.width/2+8)/z;o.label.setPosition(Math.max(v.x+half,Math.min(v.right-half,position.x)),Math.max(v.y+(o.label.height+56)/z,position.y-height-5/z));}
    }
    const inspected=this.inspection?this.at(this.inspection.c,this.inspection.r):null;
    const harvester=aim?.kind==='harvester_hut'?aim:inspected?.kind==='harvester_hut'?inspected:null;
    const harvesterKey=harvester&&this.view.mine?`${this.view.owner}:${aim?.kind==='harvester_hut'?'placing':'inspection'}:${harvester.c}:${harvester.r}`:'';
    if(harvesterKey!==this.harvesterCoverageKey){this.harvesterCoverageKey=harvesterKey;this.harvesterCoverageUntil=performance.now()+4500;}
    if(harvester&&harvesterKey&&performance.now()<this.harvesterCoverageUntil){this.preview.setVisible(true);for(const[c,r]of farmHarvesterCoverage(harvester.c,harvester.r)){const p=farmCellCenter(c,r);this.preview.fillStyle(0xb5c879,.055).fillRect(p.x*S-15,p.y*S-15,30,30).lineStyle(1,0xc7d78c,.22).strokeRect(p.x*S-15,p.y*S-15,30,30);}const door=farmHarvesterDoor(harvester.c,harvester.r);this.preview.lineStyle(2,0xf3d88b,.9).strokeRect(door.x*S-11,door.y*S-6,22,12);}
    const mushroom=aim?.kind==='mushroom_log'?aim:inspected?.kind==='mushroom_log'?inspected:null;
    const mushroomKey=mushroom&&this.view.mine?`${this.view.owner}:${aim?.kind==='mushroom_log'?'placing':'inspection'}:${mushroom.c}:${mushroom.r}`:'';
    if(mushroomKey!==this.mushroomCoverageKey){this.mushroomCoverageKey=mushroomKey;this.mushroomCoverageUntil=performance.now()+4500;}
    if(mushroom&&mushroomKey&&performance.now()<this.mushroomCoverageUntil){
      const n=farmMushroomLogNeighbors(this.view.woodTrees??[],mushroom.c,mushroom.r,now);this.preview.setVisible(true);
      for(let c=mushroom.c-3;c<=mushroom.c+3;c++)for(let r=mushroom.r-3;r<=mushroom.r+3;r++)if(farmDeviceCellValid(c,r)){const p=farmCellCenter(c,r);this.preview.fillStyle(0xb0b96c,.08).fillRect(p.x*S-15,p.y*S-15,30,30);this.preview.lineStyle(1,0xc8d487,.35).strokeRect(p.x*S-15,p.y*S-15,30,30);this.mushroomCoverageCells++;}
      for(const tree of this.view.woodTrees??[])if(farmMushroomLogInRange(mushroom.c,mushroom.r,tree.c,tree.r)){const p=farmCellCenter(tree.c,tree.r);this.preview.lineStyle(1,tree.moss?.ready?0xbce29a:0xe3c68a,.9).strokeRect(p.x*S-13,p.y*S-13,26,26);}
      if(aim?.kind==='mushroom_log'){const p=farmCellCenter(mushroom.c,mushroom.r);this.sourceLabel.setText(`邻树 ${n.treeCount} · 留苔 ${n.mossCount} · 每批${farmMushroomLogYield(n)}\n升品 ${Math.round(n.qualityChance*1000)/10}% · 成熟时决定`).setScale(1/z);const half=(this.sourceLabel.width/2+8)/z;this.sourceLabel.setPosition(Math.max(v.x+half,Math.min(v.right-half,p.x*S)),Math.max(v.y+(this.sourceLabel.height+56)/z,p.y*S-36)).setVisible(true);}
    }
    const range=aim?.kind==='bee_house'?aim:inspected?.kind==='bee_house'?inspected:null;
    if(range){
      const coverage=farmBeeCoverage(range.c,range.r);this.coverageCells=coverage.length;this.preview.setVisible(true);
      for(const [c,r]of coverage){const at=farmCellCenter(c,r);this.preview.fillStyle(0xd8bc69,.10).fillRect(at.x*S-15,at.y*S-15,30,30);this.preview.lineStyle(1,0xe9ce80,.42).strokeRect(at.x*S-15,at.y*S-15,30,30);}
      const flower=this.flowerAt(range.c,range.r,now);
      if(flower){const at=farmCellCenter(flower.c,flower.r);this.preview.lineStyle(2,0xbde695,.9).strokeRect(at.x*S-14,at.y*S-14,28,28);this.sourceLabel.setPosition(at.x*S,at.y*S-58).setScale(1/z).setVisible(true);}
    }
    const hopper=aim?.kind==='hopper'?aim:inspected?.kind==='hopper'?inspected:null;
    if(hopper){
      const from=farmCellCenter(hopper.c,hopper.r),to=farmCellCenter(hopper.c,hopper.r+1),target=this.at(hopper.c,hopper.r+1),connected=!!target&&farmIsMachine(target.kind);
      const colour=connected?0xbde695:0xe9ce80;
      this.preview.setVisible(true).lineStyle(2,colour,.9).strokeRect(to.x*S-14,to.y*S-14,28,28).lineBetween(from.x*S,from.y*S+6,to.x*S,to.y*S-5);
      this.preview.lineBetween(to.x*S-4,to.y*S-9,to.x*S,to.y*S-5).lineBetween(to.x*S+4,to.y*S-9,to.x*S,to.y*S-5);
      this.sourceLabel.setText(connected?`连接${FARM_FACILITIES[target!.kind].name}`:'此处放加工机').setPosition(to.x*S,to.y*S+32/z).setScale(1/z).setVisible(true);
    }else if(!mushroomKey)this.sourceLabel.setText('花源');
    if(!aim)return;
    if(aim.kind==='harvester_hut'){
      const key=`${this.view.owner}:${this.view.revision}:${aim.c}:${aim.r}:${Math.round(pos.x*4)}:${Math.round(pos.y*4)}`;if(!this.harvesterPreview||this.harvesterPreview.key!==key||performance.now()-this.harvesterPreview.at>200)this.harvesterPreview={key,at:performance.now(),problem:farmHarvesterPlacementProblem(this.view,aim.c,aim.r,[pos])};
      const valid=this.view.mine&&!this.harvesterPreview.problem;for(const[c,r]of farmFacilityCells(aim)){const p=farmCellCenter(c,r);this.preview.setVisible(true).fillStyle(valid?0xe9ce80:0xcf8974,.12).fillRect(p.x*S-15,p.y*S-15,30,30).lineStyle(1,valid?0xf6d889:0xcb6d60).strokeRect(p.x*S-15,p.y*S-15,30,30);}const p=facilityPosition(aim);this.ghost.setTexture('farm_facility_harvester_hut').setScale(facilityScale(aim.kind)).setPosition(p.x,p.y).setDepth(p.y).setTint(valid?0xffffff:0xc97768).setVisible(true);return;
    }
    if(aim.kind==='truffle_shelter'){
      const key=`${this.view.owner}:${this.view.revision}:${aim.c}:${aim.r}:${Math.round(pos.x*4)}:${Math.round(pos.y*4)}`;if(!this.shelterPreview||this.shelterPreview.key!==key||performance.now()-this.shelterPreview.at>200)this.shelterPreview={key,at:performance.now(),problem:farmTruffleShelterPlacementProblem(this.view,aim.c,aim.r,[pos])};
      const valid=this.view.mine&&!this.shelterPreview.problem;for(const[c,r]of farmFacilityCells(aim)){const p=farmCellCenter(c,r);this.preview.setVisible(true).fillStyle(valid?0xe9ce80:0xcf8974,.12).fillRect(p.x*S-15,p.y*S-15,30,30).lineStyle(1,valid?0xf6d889:0xcb6d60).strokeRect(p.x*S-15,p.y*S-15,30,30);}const p=facilityPosition(aim);this.ghost.setTexture('farm_facility_truffle_shelter').setScale(facilityScale(aim.kind)).setPosition(p.x,p.y).setDepth(p.y).setTint(valid?0xffffff:0xc97768).setVisible(true);return;
    }
    const p=farmCellCenter(aim.c,aim.r),valid=!(aim.kind==='magma_bed'&&(this.view.space!=='greenhouse'||farmMagmaBedCapacityProblem(this.view.facilities??[])))&&!(aim.kind==='mushroom_log'&&farmMushroomLogCapacityProblem(this.view.facilities??[]))&&!farmDecorationOccupied(this.view,aim.c,aim.r,false)&&!farmResourcePlacementProblem(aim.kind,this.view.space??'field')&&farmDeviceCellValid(aim.c,aim.r)&&!this.view.giants?.some(g=>farmGiantContains(g,aim.c,aim.r))&&this.view.mine&&!this.at(aim.c,aim.r)&&!this.view.devices?.some(d=>d.c===aim.c&&d.r===aim.r)&&!this.view.debris?.some(d=>d.c===aim.c&&d.r===aim.r)&&!this.view.trees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.woodTrees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.pots?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.tea?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.plots.some(d=>d.c===aim.c&&d.r===aim.r&&d.crop)&&!(this.view.restoration?.reserved&&farmRestorationCell(aim.c,aim.r));
    this.preview.setVisible(true).lineStyle(2,valid?0xf6d889:0xcb6d60).strokeRect(p.x*S-15,p.y*S-15,30,30);
    this.ghost.setTexture(`farm_facility_${aim.kind}`).setScale(facilityScale(aim.kind)).setPosition(p.x*S,p.y*S+8).setDepth(p.y*S+8).setTint(valid?0xffffff:0xc97768).setVisible(true);
  }
  inspect(){return {active:!!this.view,facilities:[...this.objects.values()].map(o=>({kind:o.facility.kind,c:o.facility.c,r:o.facility.r,x:o.image.x,y:o.image.y,width:o.image.displayWidth,height:facilityHeight(o.facility.kind),label:o.label.text,labelX:o.label.x,labelY:o.label.y,labelVisible:o.label.visible,texture:o.image.texture.key,readyVisible:o.readyIcon?.visible??false,bee:o.facility.bee})),ghostVisible:this.ghost.visible,beeCoverage:this.coverageCells,mushroomCoverage:this.mushroomCoverageCells,mushroomHarvests:this.mushroomHarvests.size,shelterPreview:this.shelterPreview,animatedBees:this.animatedBees,flowerSourceVisible:this.sourceLabel.visible};}
  destroy(){for(const image of this.mushroomHarvests){this.scene.tweens.killTweensOf(image);image.destroy();}this.mushroomHarvests.clear();for(const o of this.objects.values()){o.image.destroy();o.label.destroy();o.readyIcon?.destroy();}this.objects.clear();this.preview.destroy();this.ghost.destroy();this.bees.destroy();this.sourceLabel.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);}
}
