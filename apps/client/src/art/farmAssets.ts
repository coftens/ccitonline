/** Source sheets supplied by the project owner; load once before any farm texture is baked. */
export const FARM_ATLASES=['entrance','tools','weapons','crops','bushes','debris','craftables','fruitTrees','objects','grass','soil','soilSnow','fence','fenceStone','fenceIron','fenceHardwood','flooring','hats','outdoors','outdoorsSummer','outdoorsAutumn','outdoorsWinter','greenhouse','greenhouseExterior','townInterior','woodOakSpring','woodOakSummer','woodOakAutumn','woodOakWinter','woodMapleSpring','woodMapleSummer','woodMapleAutumn','woodMapleWinter','woodPineSpring','woodPineAutumn','woodPineWinter','desert','treePalm','mushroomTree','trufflePig','truffleShelterParts','harvesterHut','harvesterHelper','handCartParts'] as const;
export type FarmAtlasName=typeof FARM_ATLASES[number];
const images=new Map<FarmAtlasName,HTMLImageElement>();
const loading=new Map<FarmAtlasName,Promise<void>>();
const IMAGE_TIMEOUT_MS=12000;
let pending:Promise<void>|undefined,retryId=0;

function readAtlas(name:FarmAtlasName,retry:boolean):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{
    const image=new Image();let settled=false;
    const finish=(error?:Error)=>{
      if(settled)return;settled=true;
      clearTimeout(timer);image.onload=null;image.onerror=null;
      if(error){image.removeAttribute('src');reject(error);}else resolve(image);
    };
    const timer=setTimeout(()=>finish(new Error(`农田素材加载超时：${name}`)),IMAGE_TIMEOUT_MS);
    image.onload=()=>finish();
    image.onerror=()=>finish(new Error(`农田素材加载失败：${name}`));
    // A new URL gives a failed cached/CDN response one fresh attempt without changing the asset itself.
    const fresh=retry?`?retry=${Date.now()}-${++retryId}`:'';
    try{image.src=`${import.meta.env.BASE_URL}assets/farming/stardew/${name}.png${fresh}`;}
    catch(error){finish(error instanceof Error?error:new Error(`农田素材加载失败：${name}`));}
  });
}
function loadAtlas(name:FarmAtlasName):Promise<void>{
  if(images.has(name))return Promise.resolve();
  const existing=loading.get(name);if(existing)return existing;
  const task=readAtlas(name,false).catch(()=>readAtlas(name,true)).then(image=>{images.set(name,image);})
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
