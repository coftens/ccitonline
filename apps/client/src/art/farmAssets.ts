import { assetImage } from '../net/staticAssets';

/** Source sheets supplied by the project owner; load once before any farm texture is baked. */
export const FARM_ATLASES=['entrance','tools','weapons','crops','bushes','debris','craftables','fruitTrees','objects','grass','soil','soilSnow','fence','fenceStone','fenceIron','fenceHardwood','flooring','hats','outdoors','outdoorsSummer','outdoorsAutumn','outdoorsWinter','greenhouse','greenhouseExterior','townInterior','woodOakSpring','woodOakSummer','woodOakAutumn','woodOakWinter','woodMapleSpring','woodMapleSummer','woodMapleAutumn','woodMapleWinter','woodPineSpring','woodPineAutumn','woodPineWinter','desert','treePalm','mushroomTree','trufflePig','truffleShelterParts','harvesterHut','harvesterHelper','handCartParts'] as const;
export type FarmAtlasName=typeof FARM_ATLASES[number];
const images=new Map<FarmAtlasName,HTMLImageElement>();
const loading=new Map<FarmAtlasName,Promise<void>>();
let pending:Promise<void>|undefined;
function loadAtlas(name:FarmAtlasName):Promise<void>{
  if(images.has(name))return Promise.resolve();
  const existing=loading.get(name);if(existing)return existing;
  const task=assetImage(`${import.meta.env.BASE_URL}assets/farming/stardew/${name}.png`).then(image=>{images.set(name,image);})
    .finally(()=>{loading.delete(name);});
  loading.set(name,task);return task;
}
export function loadFarmAssets():Promise<void>{
  // Keep successful images and share unfinished requests when the caller retries a failed batch.
  return pending??=Promise.all(FARM_ATLASES.map(loadAtlas)).then(()=>undefined).catch(error=>{pending=undefined;throw error;});
}
export const farmAtlas=(name:FarmAtlasName):HTMLImageElement|null=>images.get(name)??null;
export function farmAtlasCrop(name:FarmAtlasName,x:number,y:number,w:number,h:number):HTMLCanvasElement{
  const source=farmAtlas(name);if(!source)throw new Error(`Farm atlas ${name} is not loaded`);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(source,x,y,w,h,0,0,w,h);return canvas;
}
