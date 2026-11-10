import {buildAvatarSheet} from './avatars';
import {CHAR_H,CHAR_W,SIT_FRAME} from './character';
import {campusPicnicBasketArt,campusPicnicFlowerArt,campusPicnicMatArt,campusPicnicVariant} from './campusPicnic';
import type {CampusPicnicMat} from '@cziu/shared';

/** A labelled keepsake, not a pretend screenshot, when the live group is outside the player's camera. */
export function campusPicnicKeepsake(mat:CampusPicnicMat|null,people:{name:string;look:number|null}[]){
 const scene=document.createElement('canvas');scene.width=108;scene.height=70;const c=scene.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.fillStyle='#a9bb75';c.fillRect(0,0,108,70);for(let y=4;y<70;y+=11)for(let x=(y%3)*5;x<108;x+=17){c.fillStyle='#879c58';c.fillRect(x,y,2,1);c.fillStyle='#c3ce8d';c.fillRect(x+5,y+3,1,2);}
 c.drawImage(campusPicnicMatArt(campusPicnicVariant(mat?.owner??0)),32,32);
 people.slice(0,3).forEach((p,i)=>{const x=54+(i-(Math.min(3,people.length)-1)/2)*27;if(p.look!==null)c.drawImage(buildAvatarSheet(p.look),SIT_FRAME*CHAR_W,0,CHAR_W,CHAR_H,x-8,15,16,28);});
 c.drawImage(campusPicnicBasketArt(mat?.food?.item??null,mat?.food?.remaining??0,mat?.look==='harvest_basket'),38,42);
 if(mat?.flowers[0]){const f=campusPicnicFlowerArt(mat.flowers[0]);if(f)c.drawImage(f,64,36);}
 const out=document.createElement('canvas');out.width=324;out.height=243;const o=out.getContext('2d')!;o.imageSmoothingEnabled=false;o.fillStyle='#fff3d7';o.fillRect(0,0,324,243);o.drawImage(scene,0,0,324,210);o.fillStyle='#634829';o.font="12px 'Fusion Pixel 12px Proportional SC', sans-serif";o.textAlign='center';o.fillText('野餐纪念卡',162,226);let names=people.map(p=>p.name).join('、');while(o.measureText(names).width>308)names=names.slice(0,-2)+'…';o.fillText(names,162,240);return out.toDataURL('image/png');
}

/** Only crop if the complete intended group frame is visible; clamping would photograph unrelated scenery. */
export function campusPicnicPhotoCrop(cx:number,cy:number,width:number,screenWidth:number,screenHeight:number){
 const w=Math.round(width),h=Math.round(w*3/4),x=Math.round(cx-w/2),y=Math.round(cy-h/2);
 return w>0&&h>0&&x>=0&&y>=0&&x+w<=screenWidth&&y+h<=screenHeight?{x,y,w,h}:null;
}
