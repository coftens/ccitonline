import Phaser from 'phaser';
import { farmDecorationOccupied,farmRestorationCell,farmIsMachine,farmIsResourceFacility,farmResourcePlacementProblem,farmStorageCapacity,farmPotFlowerSources,farmGiantContains,type FarmFlowerSource } from '@cziu/shared';
import { FARM_FACILITIES,FARM_CROP_BY_ID,ITEM_BY_ID,farmBeeCoverage,farmBeeFlower,farmHoneyItem,farmCalendar,farmCellCenter,farmDeviceCellValid,type FarmView,type FarmFacility,type FarmFacilityKind,type FarmPlot,type FarmBeeFlower } from '@cziu/shared';
import { farmAtlasCrop } from '../art/farmAssets';
import { FARM_CRAFTABLE_SPRITES,farmItemCanvas } from '../art/farmItemAtlas';
import { farmMachineArt } from '../art/farmMachineArt';
import {farmResourceArt,FARM_RESOURCE_ART} from '../art/farmResourceArt';
import {farmResourceDisplayStatus,farmResourceStatusText} from '../ui/FarmResources';
import { PX_PER_M as S } from '../art/ground';
import { staticTexture,removeStaticTexture } from '../rendering/texture';
import {farmObjectBounds} from './farmObjectBounds';

const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const FACILITY_SCALE=1.5;
/** Transparent source rows above each original 16×32 craftable sprite. */
const FACILITY_TOP:Record<FarmFacilityKind,number>={chest:7,big_chest:7,seed_maker:7,preserves_jar:5,juicer:3,bee_house:0,dehydrator:0,oil_maker:3,hopper:4,...FARM_RESOURCE_ART.top};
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
    staticTexture(scene,'farm_facility_bee_house_ready',farmAtlasCrop('craftables',3*16,32,16,32));this.keys.push('farm_facility_bee_house_ready');
    this.itemTexture('farm_honey');
    this.preview=scene.add.graphics().setDepth(-417).setVisible(false);
    this.ghost=scene.add.image(0,0,'farm_facility_chest').setScale(FACILITY_SCALE).setOrigin(.5,1).setAlpha(.6).setVisible(false);
    this.bees=scene.add.graphics().setDepth(1e5-11);
    this.sourceLabel=scene.add.text(0,0,'花源',{fontFamily:FONT,fontSize:'12px',color:'#e5f2b2',stroke:'#405233',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
    scene.events.once('shutdown',()=>this.destroy());
  }
  setView(view:FarmView|null){
    this.view=view;if(view)this.serverOffset=view.now-Date.now();const list=view?.facilities??[],ids=new Set(list.map(f=>f.id));
    this.flowers=(view?.plots??[]).filter(p=>p.crop&&FARM_CROP_BY_ID[p.crop]?.produceType==='flower');this.flowerCache.clear();
    this.potFlowers=[];this.potFlowersAt=Number.NEGATIVE_INFINITY;
    for(const [id,o]of this.objects)if(!ids.has(id)){o.image.destroy();o.label.destroy();o.readyIcon?.destroy();this.objects.delete(id);}
    for(const f of list){
      const p=farmCellCenter(f.c,f.r),old=this.objects.get(f.id);
      if(old){old.image.setTexture(`farm_facility_${f.kind}`).setPosition(p.x*S,p.y*S+8).setDepth(p.y*S+8).setName(view?.space==='greenhouse'?'in':'');old.facility=f;continue;}
      const image=this.scene.add.image(p.x*S,p.y*S+8,`farm_facility_${f.kind}`).setOrigin(.5,1).setScale(FACILITY_SCALE).setDepth(p.y*S+8).setName(view?.space==='greenhouse'?'in':'');
      const label=this.scene.add.text(p.x*S,p.y*S-58,'',{fontFamily:FONT,fontSize:'12px',color:'#fff0c2',stroke:'#4a3825',strokeThickness:3,align:'center',lineSpacing:2}).setOrigin(.5,1).setDepth(1e6-18).setVisible(false);
      const readyIcon=this.scene.add.image(p.x*S,p.y*S-52,'farm_facility_farm_honey').setScale(.7).setDepth(1e6-17).setVisible(false);
      this.objects.set(f.id,{image,label,readyIcon,facility:f});
    }
    if(this.inspection&&!list.some(f=>f.c===this.inspection!.c&&f.r===this.inspection!.r))this.inspection=null;
    this.preview.clear();this.ghost.setVisible(false);this.bees.clear();this.sourceLabel.setVisible(false);
  }
  setInspection(cell:{c:number;r:number}|null){this.inspection=cell?{...cell}:null;}
  private itemTexture(item:string){
    const key=`farm_facility_${item}`;if(this.scene.textures.exists(key))return key;
    const source=farmItemCanvas(item);if(!source)return null;
    staticTexture(this.scene,key,source);this.keys.push(key);return key;
  }
  private flowerAt(c:number,r:number,now:number){
    const key=`${c},${r}`,cached=this.flowerCache.get(key);
    if(cached&&now-cached.at>=0&&now-cached.at<350)return cached.flower;
    if(now<this.potFlowersAt||now-this.potFlowersAt>=350){this.potFlowers=farmPotFlowerSources(this.view?.pots??[],now);this.potFlowersAt=now;}
    const flower=farmBeeFlower(this.flowers,c,r,now,this.potFlowers);
    if(this.flowerCache.size>256)this.flowerCache.clear();
    this.flowerCache.set(key,{at:now,flower});return flower;
  }
  at(c:number,r:number){return this.view?.facilities?.find(f=>f.c===c&&f.r===r);}
  bounds(c:number,r:number){const f=this.at(c,r),o=f?this.objects.get(f.id):null;return o?farmObjectBounds(o.image,o.readyIcon):null;}
  nearest(x:number,y:number,radius=3){return this.view?.facilities?.filter(f=>{const p=farmCellCenter(f.c,f.r);return Math.hypot(p.x-x,p.y-y)<radius;}).sort((a,b)=>{const p=farmCellCenter(a.c,a.r),q=farmCellCenter(b.c,b.r);return Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y);})[0];}
  update(now:number,pos:{x:number;y:number},aim:{c:number;r:number;kind:FarmFacilityKind}|null){
    now+=this.serverOffset;
    this.preview.clear();this.ghost.setVisible(false);this.bees.clear();this.sourceLabel.setVisible(false);this.animatedBees=0;this.coverageCells=0;if(!this.view)return;
    const v=this.scene.cameras.main.worldView,z=this.scene.cameras.main.zoom;
    const closest=this.nearest(pos.x,pos.y,7)?.id;
    for(const o of this.objects.values()){
      const f=o.facility,p=farmCellCenter(f.c,f.r),height=(32-FACILITY_TOP[f.kind])*FACILITY_SCALE,on=p.x*S>v.x-20&&p.x*S<v.right+20&&p.y*S+8>v.y&&p.y*S+8-height<v.bottom;
      o.image.setVisible(on);const job=f.job,near=Math.hypot(p.x-pos.x,p.y-pos.y)<7;
      const seconds=job?Math.max(0,Math.ceil((job.readyAt-now)/1000)):0,ready=!!job&&seconds===0;
      let status=job?ready?'点击领取':`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'',name=f.name||FARM_FACILITIES[f.kind].name as string,done=ready;
      o.readyIcon?.setVisible(false);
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
      o.label.setVisible(on&&near&&f.id===closest&&!inspected).setScale(1/z).setPosition(p.x*S,p.y*S+8-height-5/z).setColor(done?'#e6f0b1':'#fff0c2').setText(name+(status?'\n'+status:''));
    }
    const inspected=this.inspection?this.at(this.inspection.c,this.inspection.r):null;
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
    }else this.sourceLabel.setText('花源');
    if(!aim)return;
    const p=farmCellCenter(aim.c,aim.r),valid=!farmDecorationOccupied(this.view,aim.c,aim.r,false)&&!farmResourcePlacementProblem(aim.kind,this.view.space??'field')&&farmDeviceCellValid(aim.c,aim.r)&&!this.view.giants?.some(g=>farmGiantContains(g,aim.c,aim.r))&&this.view.mine&&!this.at(aim.c,aim.r)&&!this.view.devices?.some(d=>d.c===aim.c&&d.r===aim.r)&&!this.view.debris?.some(d=>d.c===aim.c&&d.r===aim.r)&&!this.view.trees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.woodTrees?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.pots?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.tea?.some(t=>t.c===aim.c&&t.r===aim.r)&&!this.view.plots.some(d=>d.c===aim.c&&d.r===aim.r&&d.crop)&&!(this.view.restoration?.reserved&&farmRestorationCell(aim.c,aim.r));
    this.preview.setVisible(true).lineStyle(2,valid?0xf6d889:0xcb6d60).strokeRect(p.x*S-15,p.y*S-15,30,30);
    this.ghost.setTexture(`farm_facility_${aim.kind}`).setPosition(p.x*S,p.y*S+8).setDepth(p.y*S+8).setTint(valid?0xffffff:0xc97768).setVisible(true);
  }
  inspect(){return {active:!!this.view,facilities:[...this.objects.values()].map(o=>({kind:o.facility.kind,c:o.facility.c,r:o.facility.r,x:o.image.x,y:o.image.y,width:o.image.displayWidth,height:(32-FACILITY_TOP[o.facility.kind])*FACILITY_SCALE,label:o.label.text,labelX:o.label.x,labelY:o.label.y,labelVisible:o.label.visible,texture:o.image.texture.key,readyVisible:o.readyIcon?.visible??false,bee:o.facility.bee})),ghostVisible:this.ghost.visible,beeCoverage:this.coverageCells,animatedBees:this.animatedBees,flowerSourceVisible:this.sourceLabel.visible};}
  destroy(){for(const o of this.objects.values()){o.image.destroy();o.label.destroy();o.readyIcon?.destroy();}this.objects.clear();this.preview.destroy();this.ghost.destroy();this.bees.destroy();this.sourceLabel.destroy();for(const key of this.keys)removeStaticTexture(this.scene,key);}
}
