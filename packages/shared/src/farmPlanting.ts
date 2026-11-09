/** One exact planting input. Coffee is a harvested seed, never a second seed_coffee inventory item. */
import {FARM_CROPS,FARM_CROP_BY_ID,type CropDef} from './farmCrops';
const variants=(base:string)=>[base,`${base}_silver`,`${base}_gold`,`${base}_iridium`];
export const FARM_ANCIENT_EXCHANGE={kind:'ancientfruit',level:7,input:'crop_sweetgemberry',inputCount:1,output:'seed_ancientfruit',count:1} as const;
export const farmSeedItemsForCrop=(cropId:string):string[]=>{const c=typeof cropId==='string'&&Object.hasOwn(FARM_CROP_BY_ID,cropId)?FARM_CROP_BY_ID[cropId]:null;return c?(c.seed===c.item?variants(c.seed):[c.seed]):[];};
export const farmPlantableItemForCrop=(cropId:string,item:string)=>typeof item==='string'&&farmSeedItemsForCrop(cropId).includes(item);
export const farmCropForSeedItem=(item:string):CropDef|null=>typeof item==='string'?FARM_CROPS.find(c=>farmPlantableItemForCrop(c.id,item))??null:null;
export function farmSeedInputPlan(cropId:string,bag:Readonly<Record<string,number>>,item?:string):{item:string;count:1}|null{
 if(item!==undefined&&!farmPlantableItemForCrop(cropId,item))return null;
 const input=(item===undefined?farmSeedItemsForCrop(cropId):[item]).find(id=>Number.isSafeInteger(bag[id])&&bag[id]>0);
 return input?{item:input,count:1}:null;
}
export function farmSeedShopProblem(cropId:string,level:number,found:Readonly<Record<string,unknown>>,greenhouseOwned=false):string|null{
 const c=typeof cropId==='string'&&Object.hasOwn(FARM_CROP_BY_ID,cropId)?FARM_CROP_BY_ID[cropId]:null;if(!c)return '请选择有效种源';
 if(c.seedSourceKind)return c.seedSourceKind==='craft'?'请用混合种、树液与木料配制纤维种':c.seedSourceKind==='trial'?'请到育苗柜领取奇趣试种或材料补种':'请到育苗柜用所需材料交换这种种源';
 if(c.indoorOnly&&!greenhouseOwned)return '先修复自己的温室，再购买这种室内种子';
 if(level<(c.shopLevel??0))return `农耕${c.shopLevel}级解锁这种种源`;
 if(c.shopUnlock==='ancient_seed_found'&&!(Object.hasOwn(found,c.seed)&&typeof found[c.seed]==='number'&&Number.isFinite(found[c.seed])&&(found[c.seed] as number)>0))return '先用1枚宝石甜莓换取古代种子，再永久开放补购';
 return null;
}
