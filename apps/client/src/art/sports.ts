import { avatarLetters, avatarOf, avatarPalette } from './avatars';
import { paintFrames } from './character';
import type { Sport, SportsAction } from '@cziu/shared';

export const SPORT_W=24,SPORT_H=36;
export const SPORT_POSES=['dribble','dribbleLeft','dribbleRight','charge','kick','shoot','layup','pass','steal','jump','catch','call'] as const;
export function sportFrame(dir:number,pose:typeof SPORT_POSES[number]){return (dir&3)*SPORT_POSES.length+SPORT_POSES.indexOf(pose);}
/** Retains each avatar's actual head/clothes; arms and legs have separate compact sport poses. */
export function sportsSheet(look:number){
  const letters=avatarLetters(avatarOf(look).avatar).walk;
  const frames:string[][]=[];
  for(let dir=0;dir<4;dir++)for(const pose of SPORT_POSES){
    const base=letters[dir*4+(pose==='dribbleLeft'?1:pose==='dribbleRight'?3:0)],rows=Array.from({length:SPORT_H},()=>Array(SPORT_W).fill('.'));
    const put=(x:number,y:number,c:string)=>{if(x>=0&&x<SPORT_W&&y>=0&&y<SPORT_H)rows[y][x]=c;};
    base.forEach((row,y)=>[...row].forEach((c,x)=>put(x+4,y+8,c)));
    // Remove hanging arms, preserving the central torso and the player's distinctive hair/head.
    for(let y=21;y<28;y++)for(const x of [5,6,7,16,17,18])put(x,y,'.');
    const line=(ax:number,ay:number,bx:number,by:number,c:string)=>{const n=Math.max(Math.abs(ax-bx),Math.abs(ay-by));for(let i=0;i<=n;i++){const x=Math.round(ax+(bx-ax)*i/Math.max(1,n)),y=Math.round(ay+(by-ay)*i/Math.max(1,n));put(x,y,c);put(x+1,y,c);}};
    const raised=['charge','shoot','layup','jump','call'].includes(pose),reach=['pass','catch','steal'].includes(pose);
    const side=dir===1?-1:1;
    if(raised){line(7,22,7,18,'s');line(7,18,9,15,'s');line(15,22,16,18,'s');line(16,18,13,15,'s');}
    else if(reach){line(7,22,9+side*3,24,'s');line(15,22,12+side*6,24,'s');}
    else{line(7,22,6,26,'s');line(16,22,17,26,'s');}
    if(pose==='kick'||pose==='steal'||pose==='layup'){
      const right=dir!==1;for(let y=29;y<35;y++)for(let x=right?12:7;x<(right?17:12);x++)put(x,y,'.');
      line(right?14:9,29,right?18:5,31,'p');line(right?18:5,31,right?20:3,31,'b');
    }
    frames.push(rows.map(r=>r.join('')));
  }
  return paintFrames(frames,SPORT_W,SPORT_H,avatarPalette(look));
}
export function sportPose(sport:Sport,action:SportsAction|null,age:number,holder:boolean,charging:boolean):typeof SPORT_POSES[number]|null {
  if(charging&&sport==='basketball')return 'charge';
  if(action&&age>=0&&age<550)return action;
  return holder?'dribble':null;
}
export function ballCanvas(sport:Sport){
  const cv=document.createElement('canvas');cv.width=cv.height=12;const c=cv.getContext('2d')!;
  c.fillStyle='#29201a';c.fillRect(3,1,6,10);c.fillRect(1,3,10,6);
  c.fillStyle=sport==='football'?'#fff1d5':'#e88033';c.fillRect(3,2,6,8);c.fillRect(2,3,8,6);
  c.fillStyle=sport==='football'?'#393b35':'#6e3520';
  if(sport==='football'){c.fillRect(5,4,3,3);c.fillRect(2,3,2,2);c.fillRect(8,7,2,2);c.fillRect(3,9,2,1);}
  else{c.fillRect(5,2,1,8);c.fillRect(2,5,8,1);c.fillRect(3,3,1,2);c.fillRect(7,6,1,3);}
  c.fillStyle=sport==='football'?'#ffffff':'#ffba6a';c.fillRect(3,3,2,1);return cv;
}
