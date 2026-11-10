import Phaser from 'phaser';
import {FARM_HARVESTER_RULES,farmCellCenter,farmHarvesterDoor,type FarmHarvesterAppearance,type FarmHarvesterHelper,type FarmHarvesterEffect,type FarmView} from '@cziu/shared';
import {farmHarvesterBagArt,farmHarvesterHelperArt,FARM_HARVESTER_HELPER_ART} from '../art/farmHarvesterArt';
import {farmItemCanvas} from '../art/farmItemAtlas';
import {staticTexture,removeStaticTexture} from '../rendering/texture';
import {PX_PER_M as S} from '../art/ground';

/** Advance through the server's polyline; no straight interpolation across fences or stale/offline time. */
export function farmHarvesterHelperPosition(helper:FarmHarvesterHelper,at:number,now:number,active:boolean){
 let x=helper.x,y=helper.y,dir=0,distance=active&&(helper.phase==='walking'||helper.phase==='returning')?Math.max(0,Math.min(now-at,helper.routeRemainingMs))/1000*FARM_HARVESTER_RULES.walkSpeed:0;
 for(const[nx,ny]of helper.route){const dx=nx-x,dy=ny-y,len=Math.hypot(dx,dy);if(len<.0001)continue;dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3;if(distance<len){const t=distance/len;return{x:x+dx*t,y:y+dy*t,dir,moving:distance>0};}x=nx;y=ny;distance-=len;}return{x,y,dir,moving:false};
}
export const farmHarvesterBagPoint=(station:{c:number;r:number})=>{const p=farmCellCenter(station.c+1,station.r+1);return{x:p.x+1.65,y:p.y+1.4};};
type Render={image:Phaser.GameObjects.Image;shadow:Phaser.GameObjects.Ellipse;dir:number;x:number;y:number};
export class FarmHarvesterLayer {
 private readonly helpers=new Map<string,Render>();
 private readonly bags=new Map<string,{image:Phaser.GameObjects.Image;station:FarmHarvesterAppearance}>();
 private readonly keys=new Set<string>();
 private readonly seen=new Set<string>();
 private readonly carrying=new Map<string,{image:Phaser.GameObjects.Image;at:number;event:FarmHarvesterEffect;landing?:{at:number;x:number;y:number}}>();
 private owner:number|null=null;
 constructor(private readonly scene:Phaser.Scene){scene.events.once('shutdown',()=>this.destroy());}
 private texture(id:string,paint:()=>HTMLCanvasElement){const key='farm_harvester_'+id;if(!this.scene.textures.exists(key)){staticTexture(this.scene,key,paint());this.keys.add(key);}return key;}
 pick(X:number,Y:number){for(const{image,station}of this.bags.values())if(image.visible&&Math.abs(X-image.x)<=17&&Y>=image.y-30&&Y<=image.y+5)return{id:station.id,c:station.c,r:station.r,part:'bag' as const};return null;}
 update(view:FarmView|null,appearance:readonly FarmHarvesterAppearance[],sampledAt:number,now:number,online:boolean){
  const owner=view&&view.space!=='greenhouse'?view.owner:null;if(this.owner!==owner||!online){this.clear();this.owner=owner;}if(owner===null||!online)return;
  const stations=new Set<string>(),helperIds=new Set<string>(),renderNow=Math.min(now,sampledAt+1000);
  for(const station of appearance){stations.add(station.id);const p=farmHarvesterBagPoint(station);let bag=this.bags.get(station.id);if(!bag){bag={image:this.scene.add.image(0,0,this.texture('bag',farmHarvesterBagArt)).setOrigin(.5,1).setScale(2),station};this.bags.set(station.id,bag);}bag.station=station;bag.image.setPosition(Math.round(p.x*S),Math.round(p.y*S)).setDepth(p.y*S+1).setAlpha(station.hasOutput?1:.5).setScale(station.hasOutput?2:1.5).setVisible(true);
   for(const helper of station.helpers){const id=station.id+':'+helper.index;helperIds.add(id);let o=this.helpers.get(id);if(!o){o={image:this.scene.add.image(0,0,'__WHITE').setOrigin(.5,FARM_HARVESTER_HELPER_ART.footY/16).setScale(FARM_HARVESTER_HELPER_ART.scale),shadow:this.scene.add.ellipse(0,0,10,3,0x342b20,.18),dir:0,x:helper.x,y:helper.y};this.helpers.set(id,o);}const active=station.phase!=='off',at=farmHarvesterHelperPosition(helper,sampledAt,renderNow,active);if(helper.route.length)o.dir=at.dir;o.x=at.x;o.y=at.y;const carry=this.carrying.get(id),pose=helper.phase==='harvesting'&&active?'harvest':carry&&helper.phase==='returning'?'carry':at.moving?'walk':'idle',frame=Math.floor(renderNow/(pose==='harvest'?120:150))%4;
    const door=farmHarvesterDoor(station.c,station.r),atDoor=Math.hypot(at.x-door.x,at.y-door.y)<.15;
    o.image.setTexture(this.texture(`helper_${helper.index}_${o.dir}_${pose}_${frame}`,()=>farmHarvesterHelperArt(o!.dir as 0|1|2|3,pose,frame,helper.index))).setPosition(Math.round(at.x*S),Math.round(at.y*S)).setDepth(at.y*S+2).setVisible(helper.phase!=='idle'||!atDoor);o.shadow.setPosition(at.x*S,at.y*S+1).setDepth(at.y*S-1).setVisible(o.image.visible);
    if(carry){const age=performance.now()-carry.at,source=farmCellCenter(carry.event.c,carry.event.r);carry.image.setDepth(at.y*S+4);if(helper.phase==='idle'&&atDoor&&!carry.landing)carry.landing={at:performance.now(),x:carry.image.x,y:carry.image.y};
     if(carry.landing){const t=Math.min(1,(performance.now()-carry.landing.at)/320),q=t*t;carry.image.setPosition(carry.landing.x+(p.x*S-carry.landing.x)*q,carry.landing.y+(p.y*S-12-carry.landing.y)*q-Math.sin(t*Math.PI)*9).setScale(.8*(1-.65*q)).setAlpha(1-q).setVisible(true);if(t===1){carry.image.destroy();this.carrying.delete(id);}}
     else if(age<500){const t=age/500;carry.image.setPosition((source.x+(at.x-source.x)*t)*S,(source.y+(at.y-source.y)*t)*S-8-Math.sin(t*Math.PI)*18).setAlpha(1);}else carry.image.setPosition(at.x*S,at.y*S-13).setVisible(true);}
   }
  }
  for(const[id,o]of this.helpers)if(!helperIds.has(id)){o.image.destroy();o.shadow.destroy();this.helpers.delete(id);this.carrying.get(id)?.image.destroy();this.carrying.delete(id);}for(const[id,o]of this.bags)if(!stations.has(id)){o.image.destroy();this.bags.delete(id);}
 }
 harvest(event:FarmHarvesterEffect){if(this.owner!==event.owner||this.seen.has(event.id)||!this.bags.has(event.stationId))return false;this.seen.add(event.id);if(this.seen.size>128)this.seen.delete(this.seen.values().next().value!);const drop=event.drops[0],art=drop?farmItemCanvas(drop.item):null;if(!art)return false;const id=event.stationId+':'+event.helper;this.carrying.get(id)?.image.destroy();const p=farmCellCenter(event.c,event.r),image=this.scene.add.image(p.x*S,p.y*S,this.texture('drop_'+drop.item,()=>art)).setScale(.8).setDepth(1e5-8);this.carrying.set(id,{image,at:performance.now(),event});return true;}
 clear(){for(const o of this.helpers.values()){o.image.destroy();o.shadow.destroy();}for(const o of this.bags.values())o.image.destroy();for(const c of this.carrying.values())c.image.destroy();this.helpers.clear();this.bags.clear();this.carrying.clear();this.seen.clear();}
 inspect(){return{owner:this.owner,helpers:[...this.helpers].map(([id,o])=>({id,x:o.x,y:o.y,visible:o.image.visible,texture:o.image.texture.key})),bags:[...this.bags].map(([id,o])=>({id,x:o.image.x,y:o.image.y,hasOutput:o.station.hasOutput})),carrying:[...this.carrying].map(([id,c])=>({id,item:c.event.drops[0]?.item,x:c.image.x,y:c.image.y})),textures:this.keys.size};}
 destroy(){this.clear();for(const key of this.keys)removeStaticTexture(this.scene,key);this.keys.clear();}
}
