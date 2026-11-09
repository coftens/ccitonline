import { avatarLetters, avatarOf, avatarPalette } from './avatars';
import { CHAR_H, CHAR_W, paintFrames } from './character';

/** Keep the player's own head, clothes and bag; bring the forearms up to the reel. */
export function fishingPoseSheet(look: number) {
  const original=avatarLetters(avatarOf(look).avatar).walk;
  const frames:string[][]=[];
  for(let dir=0;dir<4;dir++)for(let turn=0;turn<2;turn++) {
    const rows=original[dir*4].map(row=>[...row]);
    const put=(x:number,y:number,c:string)=>{if(x>=0&&x<CHAR_W&&y>=0&&y<CHAR_H)rows[y][x]=c;};
    const segment=(ax:number,ay:number,bx:number,by:number,c:string)=>{
      const n=Math.max(Math.abs(bx-ax),Math.abs(by-ay));
      for(let i=0;i<=n;i++){const x=Math.round(ax+(bx-ax)*i/Math.max(1,n)),y=Math.round(ay+(by-ay)*i/Math.max(1,n));put(x,y,c);put(x,y+1,c);}
    };
    const left=dir===1,side=dir===1||dir===2,handX=left?2:14,handY=dir===3?13:16;
    // Only erase the visible forearm outside the torso, preserving hair, clothes and backpack.
    for(let y=15;y<=18;y++)for(let x=1;x<=14;x++) {
      if(side?(left?x<5:x>10):(x<4||x>11))put(x,y,'.');
    }
    const shoulderX=left?5:11,shoulderY=13;
    segment(shoulderX,shoulderY,left?3:13,15,'o');
    segment(shoulderX,shoulderY,left?3:13,14,'w');
    segment(left?3:13,15,handX,handY,'S');
    put(handX,handY,'s');put(handX+(left?1:-1),handY,'s');
    // The second hand rests lower, turning the little reel only during retrieval.
    if(!side){
      segment(4,14,5,17,'o');segment(4,14,5,16,'w');
      segment(5,17,10,17+turn,'S');segment(6,17,10,17+turn,'s');
    } else {
      segment(left?6:9,16,left?4:11,18,'W');
      put(left?4:11,17+turn,'s');put(left?5:10,17+turn,'s');
    }
    frames.push(rows.map(row=>row.join('')));
  }
  return paintFrames(frames,CHAR_W,CHAR_H,avatarPalette(look));
}
