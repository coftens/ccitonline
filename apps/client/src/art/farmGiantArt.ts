import {farmAtlas} from './farmAssets';
import {farmRemainingGiantArt} from './farmRemainingGiantArt';

type FarmNativeGiantArtKind='cauliflower'|'melon'|'pumpkin';
export type FarmGiantArtKind=FarmNativeGiantArtKind|'powdermelon'|'qifruit';
/** Anchor at the middle of the 3×3 footprint. The last 96 image rows cover its ground rectangle. */
export const FARM_GIANT_ART={width:96,height:128,origin:{x:48,y:80},soilRect:{x:0,y:32,w:96,h:96},source:{cauliflower:[112,512,48,64],melon:[160,512,48,64],pumpkin:[208,512,48,64]}} as const;
type Point=readonly [number,number];
const scars:Record<FarmNativeGiantArtKind,{dark:string;edge:string;first:readonly Point[];second:readonly Point[];branches:readonly (readonly Point[])[]}>= {
  cauliflower:{dark:'#9c9162',edge:'#e9db9b',first:[[21,25],[23,27],[22,30],[24,32],[23,35],[25,37]],second:[[31,29],[29,32],[30,35],[28,38],[29,41]],branches:[[[22,30],[19,31],[18,33]],[[28,38],[25,39],[24,42]]]},
  melon:{dark:'#864451',edge:'#e99c98',first:[[18,35],[20,37],[19,40],[22,42],[21,45],[23,47]],second:[[31,32],[29,35],[30,38],[28,42],[29,45]],branches:[[[19,40],[16,40],[14,42]],[[28,42],[25,44],[24,46]]]},
  pumpkin:{dark:'#793516',edge:'#d99525',first:[[20,23],[22,26],[21,29],[23,32],[22,36],[24,39]],second:[[33,30],[31,33],[32,37],[30,40],[31,44]],branches:[[[21,29],[18,30],[17,32]],[[30,40],[27,41],[25,44]]]},
};

/** Native giant crop, plus small persistent axe scars. Damage never changes its outline, roots or footprint. */
export function farmGiantArt(kind:FarmGiantArtKind,hits=0):HTMLCanvasElement{
  const remaining=farmRemainingGiantArt(kind,hits);if(remaining)return remaining;
  const atlas=farmAtlas('crops');if(!atlas)throw Error('Giant crop source is not loaded');
  const native=kind as FarmNativeGiantArtKind,rect=FARM_GIANT_ART.source[native];if(!rect)throw Error(`Unknown giant crop ${kind}`);
  const raw=document.createElement('canvas');raw.width=48;raw.height=64;const c=raw.getContext('2d')!;c.imageSmoothingEnabled=false;c.drawImage(atlas,rect[0],rect[1],rect[2],rect[3],0,0,48,64);
  const damage=Math.max(0,Math.min(2,Math.floor(hits))),scar=scars[native];
  if(damage){
    const opaque=c.getImageData(0,0,48,64).data;
    const dot=(x:number,y:number,color:string)=>{if(x<0||y<0||x>=48||y>=64||opaque[(y*48+x)*4+3]<240)return;c.fillStyle=color;c.fillRect(x,y,1,1);};
    const trace=(points:readonly Point[])=>{for(let n=1;n<points.length;n++){const[a,b]=points[n-1],[u,v]=points[n],steps=Math.max(Math.abs(u-a),Math.abs(v-b));for(let j=0;j<=steps;j++){const x=Math.round(a+(u-a)*j/steps),y=Math.round(b+(v-b)*j/steps);dot(x+1,y,scar.edge);dot(x,y,scar.dark);}}};
    trace(scar.first);trace(scar.branches[0]);if(damage===2){trace(scar.second);trace(scar.branches[1]);}
    // A thin exposed rind/floret lip catches light on the real impact face; leaves and shadow stay native.
    const[x,y]=scar.first[2];dot(x-1,y-1,scar.edge);if(damage===2){const[u,v]=scar.second[2];dot(u+1,v+1,scar.edge);}
  }
  const canvas=document.createElement('canvas');canvas.width=FARM_GIANT_ART.width;canvas.height=FARM_GIANT_ART.height;const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(raw,0,0,96,128);raw.width=raw.height=1;return canvas;
}
