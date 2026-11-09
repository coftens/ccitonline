import type {CropDef,FarmSeason,FarmProcessingProfile} from './farmCrops';
import type {ItemDef} from './play';
const rows:[string,string,FarmSeason,Exclude<FarmProcessingProfile,'hops'|'sunflower'|'coffee'>,number][]=[
 ['horseradish','野山葵','spring','vegetable',8],['daffodil','黄水仙','spring','none',0],['leek','韭葱','spring','vegetable',8],['dandelion','蒲公英','spring','vegetable',6],
 ['grape','野葡萄','summer','fruit',0],['spiceberry','香味浆果','summer','fruit',8],['sweetpea','甜豌豆','summer','none',0],
 ['commonmushroom','普通蘑菇','autumn','mushroom',8],['plum','野梅','autumn','fruit',8],['hazelnut','榛子','autumn','vegetable',8],['blackberry','黑莓','autumn','fruit',8],
 ['winterroot','冬根','winter','vegetable',6],['crystalfruit','水晶果','winter','fruit',10],['snowyam','雪山药','winter','vegetable',8],['crocus','番红花','winter','none',0],
];
export const FARM_WILD_PLANTS:CropDef[]=rows.map(([id,name,season,profile])=>({id:`wild_${id}`,name,seed:`seed_wild_${season}`,item:id==='grape'?'crop_grape':`forage_${id}`,minutes:100,yield:1,price:0,color:profile==='fruit'?'#ac78ad':profile==='none'?'#c3a4cd':'#93aa6b',seasons:[season],xp:3,produceType:profile==='fruit'?'fruit':profile==='none'?'flower':'vegetable',processingProfile:profile,foodSupply:false,processedSupply:false,visitorHarvest:false,manualSeedYield:0,seedMakerYield:0,wild:true,birdImmune:true,beeSource:false,use:'季节野生种长成，一株一份留给主人；需浇水，品质肥不加成，不受乌鸦，不供花蜜'}));
export const FARM_WILD_PLANT_BY_ID:Record<string,CropDef>=Object.fromEntries(FARM_WILD_PLANTS.map(c=>[c.id,c]));
export const FARM_FORAGE_BASES:readonly string[]=FARM_WILD_PLANTS.filter(c=>c.item!=='crop_grape').map(c=>c.item);
export function farmForageItems():ItemDef[]{return rows.filter(([id])=>id!=='grape').flatMap(([id,name,,profile,food])=>['','_silver','_gold','_iridium'].map((suffix,i)=>({id:`forage_${id}${suffix}`,name:['','银星','金星','铱星'][i]+name,cat:food?'food' as const:'mat' as const,...(food?{food}:{}),desc:food?`野生种收成，食用恢复${food}饱腹；可制整组种包${profile==='mushroom'?'、腌制或同品质干燥':'或对应加工食品'}。`:'非食用采集花，可参与整组野生种制作，不提供花蜜。',how:'种植对应季节野生种；品质不受品质肥加成'})));}
