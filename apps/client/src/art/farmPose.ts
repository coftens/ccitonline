import { AVATARS, avatarOf, avatarPalette } from './avatars';
import { paintFrames } from './character';
import type { FarmTool } from '@cziu/shared';

export interface FarmPose {tool:FarmTool;grade:number;dir:number;progress:number;charging:boolean;refilling?:boolean}
export const FARM_POSE_W=32,FARM_POSE_H=40,FARM_POSE_STEPS=15;
export const farmActionDuration=(tool:FarmTool,durationScale=1)=>Math.ceil(({hoe:520,pickaxe:560,axe:620,scythe:520,water:900,seed:620,harvest:620}[tool])*(durationScale===.75?.75:1));
/** One solid impact corresponds to one accepted operation; pouring remains continuous. */
export function farmImpactPoints(tool:FarmTool):number[]{return tool==='pickaxe'?[.42]:tool==='axe'?[.44]:tool==='water'?[.2,.35,.5,.65]:tool==='scythe'?[.36]:tool==='seed'||tool==='harvest'?[.42]:[.4];}
function strikePhase(t:number,contacts:number[]):number {
  for(const contact of contacts){if(t<contact-.13)return 1;if(t<contact-.02)return 2;if(t<contact+.08)return 3;if(t<contact+.16)return 5;}
  return 0;
}
/** Pose and held-tool coordinates share the same whole-pixel hand anchor. */
export function farmPoseStep(p:FarmPose):number {
  if(p.refilling)return p.progress<.84?0:5;
  if(p.charging)return p.tool==='scythe'?8:1;
  const t=Math.max(0,Math.min(1,p.progress));
  if(p.tool==='water')return t<.16?0:t<.84?4:5;
  if(p.tool==='seed'||p.tool==='harvest'){
    // Settle into and out of the ground contact in whole-pixel stages. The accepted
    // effect still lands at .42; these frames only remove the eight-pixel arm snap.
    const reach=t<.7?t:1-t;
    return reach<.08?5:reach<.14?12:reach<.20?13:reach<.26?14:p.tool==='seed'?10:11;
  }
  if(p.tool==='pickaxe')return strikePhase(t,[.42]);
  if(p.tool==='axe')return t<.32?6:t<.72?7:5;
  if(p.tool==='scythe')return t<.23?8:t<.68?9:5;
  return strikePhase(t,[.4]);
}
export function farmHandAnchor(dir:number,step:number):{x:number;y:number} {
  const side=dir===1?-1:dir===2?1:0;
  if(side)return {x:side*[6,4,9,12,10,8,-3,13,-4,13,10,11,9,9,10][step],y:[-14,-23,-17,-5,-10,-11,-14,-12,-13,-9,-3,-3,-9,-7,-5][step]};
  return {x:[5,4,6,6,7,6,-5,10,-6,11,6,7,6,6,7][step],y:(dir===3?(step===3?-12:-4):0)+[-14,-23,-17,-5,-10,-11,-16,-12,-13,-9,-3,-3,-9,-7,-5][step]};
}
export function farmToolPose(p:FarmPose):{x:number;y:number;rotation:number;behind:boolean;step:number} {
  const step=farmPoseStep(p),hand=farmHandAnchor(p.dir,step),side=p.dir===1?-1:1;
  let angle=[-.18,-.42,.4,1.7,.9,.8,-1.1,1.45,-1.5,1.8,.4,.4,.7,.6,.5][step];
  if(p.dir===1||p.dir===2)angle*=side;
  else if(p.dir===0)angle=[.2,.25,1.0,0,.65,1.2,-1.0,1.4,-1.5,1.6,.4,.4,.9,.7,.5][step];
  else angle=[.1,-.1,-.35,-.4,-.35,-.25,-.7,.8,-.9,1.0,-.3,-.3,-.25,-.25,-.3][step];
  if(p.tool==='water')angle=p.refilling?0:step===4?(p.dir===1?-.35:p.dir===3?-.15:.35):0;
  if(p.tool==='seed')angle=(step===10?.55:step===12?.14:step===13?.28:step===14?.42:0)*(p.dir===1?-1:1);
  return {...hand,rotation:angle,behind:p.dir===3,step};
}
export const farmPoseFrame=(p:FarmPose)=>Math.max(0,Math.min(3,p.dir))*FARM_POSE_STEPS+farmPoseStep(p);

/** Derive work poses from the player's own clothes, hair and palette, never a substitute farmer. */
export function buildFarmPoseSheet(look:number):HTMLCanvasElement {
  const design=AVATARS[avatarOf(look).avatar],fig=design.fig;
  const sleeve=fig?.sleeve??'w',skin=fig?.hand??'s',torso=fig?.torso??'w';
  const all:string[][]=[];
  for(let dir=0;dir<4;dir++)for(let pose=0;pose<FARM_POSE_STEPS;pose++){
    const source=dir===0?(fig?.ride?.front??design.front):dir===3?(fig?.ride?.back??design.back):(fig?.ride?.side??design.side);
    let base=source.map(row=>row.padEnd(16,'.').slice(0,16).split(''));
    // Remove the resting arms before drawing the reaching arm; the shirt and backpack remain.
    for(let y=12;y<=18;y++)for(let x=0;x<16;x++){
      if(dir===0||dir===3){if(x<3||x>12)base[y][x]='.';}
      else if(x>=4&&x<=10&&'sS'.includes(base[y][x]))base[y][x]=torso;
    }
    if(dir===2)base=base.map(row=>row.reverse());
    // Compress a crouch above this look's actual sole instead of pushing its shoes
    // into the transparent bottom row. Robes and trousers have different sole rows.
    const soleY=base.reduce((last,row,y)=>row.some(pixel=>pixel!=='.')?y:last,0);
    const grid=Array.from({length:FARM_POSE_H},()=>Array<string>(FARM_POSE_W).fill('.'));
    const put=(x:number,y:number,c:string)=>{x=Math.round(x);y=Math.round(y);if(x>=0&&x<32&&y>=0&&y<40)grid[y][x]=c;};
    const line=(x:number,y:number,u:number,v:number,c:string,w=2)=>{
      const n=Math.max(Math.abs(x-u),Math.abs(y-v),1);
      for(let i=0;i<=n;i++)for(let k=0;k<w;k++)put(x+(u-x)*i/n+k,y+(v-y)*i/n,c);
    };
    const bend=pose>=12?pose-10:pose===10?6:pose===11?5:pose===3?3:pose===4?2:pose===5||pose===7||pose===9?1:0,lean=(dir===1?-1:dir===2?1:0)*Math.min(4,bend);
    for(let y=0;y<28;y++)for(let x=0;x<16;x++)if(base[y][x]!=='.'){
      const yy=y<19?y+bend:Math.min(soleY,y+Math.max(0,bend-Math.floor((y-19)/2)));
      put(x+8+(y<19?lean:0),yy+12,base[y][x]);
    }
    const hand=farmHandAnchor(dir,pose),hx=16+hand.x,hy=40+hand.y;
    const sx=dir===1?12+lean:dir===2?19+lean:22,sy=26+bend;
    const ex=(sx+hx)/2+(pose===1?(dir===1?-2:2):0),ey=(sy+hy)/2+(pose===1?1:2);
    line(sx-1,sy,ex,ey,'o',3);line(ex,ey,hx,hy,'o',3);
    line(sx,sy,ex,ey,sleeve,2);line(ex+1,ey,hx+1,hy,sleeve,2);
    // The second hand joins long-handled tools; the fingers visibly wrap around the grip.
    if(pose===1||pose===2||pose===3||pose===6||pose===7){
      const otherX=dir===1?16+lean:dir===2?16+lean:10;
      line(otherX,27+bend,hx-2,hy+4,'o',3);line(otherX+1,27+bend,hx-1,hy+3,sleeve,2);
      put(hx,hy+3,skin);put(hx,hy+4,skin);
    }
    put(hx,hy,skin);put(hx+1,hy,skin);put(hx,hy+1,skin);put(hx+1,hy+1,skin);
    all.push(grid.map(row=>row.join('')));
  }
  return paintFrames(all,FARM_POSE_W,FARM_POSE_H,avatarPalette(look));
}
