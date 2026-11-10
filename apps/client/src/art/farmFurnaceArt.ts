import {farmAtlasCrop} from './farmAssets';
/** Reuse the supplied furnace's brickwork, iron rim and open door; widen its shoulders for a batch furnace. */
export function farmFurnaceArt(status='empty',frame=0){
 const src=farmAtlasCrop('craftables',5*16,32,16,32),cv=document.createElement('canvas');cv.width=20;cv.height=32;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
 c.drawImage(src,0,0,3,32,0,0,3,32);c.drawImage(src,0,0,16,32,2,0,16,32);c.drawImage(src,13,0,3,32,17,0,3,32);
 if(status==='working'){const glow=frame%2?'#ffd76b':'#ffad45';c.fillStyle='#8d351d';c.fillRect(6,21,8,7);c.fillStyle='#e8672b';c.fillRect(7,22,6,5);c.fillStyle=glow;c.fillRect(8,22+(frame%2),4,4-(frame%2));c.fillStyle='#cdc0aa';c.fillRect(8+frame%2,1,2,2);c.fillRect(11-frame%2,4,1,2);}
 if(status==='ready'){c.fillStyle='#f2d38a';c.fillRect(6,25,8,1);c.fillStyle='#a29685';c.fillRect(7,26,6,2);}
 return cv;
}
