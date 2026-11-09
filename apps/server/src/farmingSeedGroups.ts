import {randomInt} from 'node:crypto';
import {FARM_SEED_GROUP_BY_ID,FARM_CROP_BY_ID,FARM_PLANT_BY_ID,farmPlantSowingProblem,farmSeedGroupPool,farmSeedGroupProblem,farmSeedGroupPick,farmSeedInputPlan,farmSeedItemsForCrop,type FarmSeedGroupId,type FarmSeason,type CropDef} from '@cziu/shared';
import type {Game} from './game';
export type FarmRandom=(max:number)=>number;
export interface SeedRequest {crop?:string;seedSource?:FarmSeedGroupId;item?:string}
export type SeedPlan={plant:CropDef;item:string;source:FarmSeedGroupId|null};
/** Validation does not draw; resolve is called only after target, space, stock and ownership are accepted. */
export class FarmingSeedGroups {
 constructor(private readonly game:Game,readonly random:FarmRandom=max=>randomInt(max)){}
 problem(acct:number,request:SeedRequest,season:FarmSeason,indoors:boolean):string|null{
  if(request.seedSource!==undefined){const g=typeof request.seedSource==='string'&&Object.hasOwn(FARM_SEED_GROUP_BY_ID,request.seedSource)?FARM_SEED_GROUP_BY_ID[request.seedSource]:null;
   if(!g||request.crop!==undefined||request.item!==g.item)return '请选择真实种包，不可指定随机结果';const e=farmSeedGroupProblem(g.id,season,indoors);if(e)return e;if(this.game.count(acct,g.item)<1)return '这袋种源用完了';return null;
  }
  const c=typeof request.crop==='string'&&Object.hasOwn(FARM_CROP_BY_ID,request.crop)?FARM_CROP_BY_ID[request.crop]:null;if(!c)return '请选择有效种子';
  const location=farmPlantSowingProblem(c,season,{space:indoors?'greenhouse':'field',medium:'ground'});if(location)return location;
  return farmSeedInputPlan(c.id,Object.fromEntries(farmSeedItemsForCrop(c.id).map(id=>[id,this.game.count(acct,id)])),request.item)?null:'所选种料不足或不匹配';
 }
 resolve(acct:number,request:SeedRequest,season:FarmSeason,indoors:boolean):SeedPlan{
  const error=this.problem(acct,request,season,indoors);if(error)throw Error(error);
  if(request.seedSource){const pool=farmSeedGroupPool(request.seedSource,season,indoors),total=pool.reduce((n,p)=>n+p.weight,0),crop=farmSeedGroupPick(request.seedSource,season,indoors,this.random(total));if(!crop)throw Error('Invalid seed random sample');return {plant:FARM_PLANT_BY_ID[crop],item:request.item!,source:request.seedSource};}
  const crop=FARM_CROP_BY_ID[request.crop!],input=farmSeedInputPlan(crop.id,Object.fromEntries(farmSeedItemsForCrop(crop.id).map(id=>[id,this.game.count(acct,id)])),request.item)!;return {plant:crop,item:input.item,source:null};
 }
 weedDrops(){const drops:{item:string;count:number}[]=[];if(this.random(100)<10)drops.push({item:'seed_mixed',count:1});if(this.random(100)<5)drops.push({item:'seed_mixedflower',count:1});return drops;}
}
