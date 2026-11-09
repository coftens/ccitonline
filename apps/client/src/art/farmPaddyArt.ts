import { farmAtlas } from './farmAssets';

/** The supplied pre-rice atlas has no rice frames. These are campus composites of native grain, leaf and packet pixels. */
const cv=(w:number,h:number)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;};
function object(index:number){const sheet=farmAtlas('objects');if(!sheet)throw Error('Paddy item atlas is not loaded');const c=cv(16,16);c.getContext('2d')!.drawImage(sheet,index%24*16,Math.floor(index/24)*16,16,16,0,0,16,16);return c;}
function leafSource(){
  const sheet=farmAtlas('crops');if(!sheet)throw Error('Paddy crop atlas is not loaded');
  const c=cv(16,32),ctx=c.getContext('2d')!;ctx.drawImage(sheet,176,160,16,32,0,0,16,32);
  const im=ctx.getImageData(0,0,16,32);
  for(let i=0;i<im.data.length;i+=4){const p=im.data;if(!p[i+3])continue;const light=(p[i]+p[i+1]+p[i+2])/3;if(p[i+1]>p[i]*.9&&p[i+1]>p[i+2]){p[i]=Math.round(34+light*.22);p[i+1]=Math.round(67+light*.52);p[i+2]=Math.round(51+light*.23);}}
  ctx.putImageData(im,0,0);return c;
}

/** Thin wet-green blades and hanging panicles distinguish paddy rice from the upright yellow wheat stand. */
export function farmRiceArt(stage:number,rootY=59):HTMLCanvasElement{
  const s=Math.max(1,Math.min(4,stage)),raw=cv(16,32),c=raw.getContext('2d')!,leaves=leafSource();c.imageSmoothingEnabled=false;
  const line=(points:readonly (readonly [number,number])[],color:string)=>{c.fillStyle=color;for(let n=1;n<points.length;n++){const [x,y]=points[n-1],[u,v]=points[n],count=Math.max(Math.abs(u-x),Math.abs(v-y));for(let k=0;k<=count;k++)c.fillRect(Math.round(x+(u-x)*k/Math.max(1,count)),Math.round(y+(v-y)*k/Math.max(1,count)),1,1);}};
  if(s===1){
    c.drawImage(leaves,4,23,8,7,4,23,8,7);line([[7,28],[6,24],[4,23]],'#78a464');line([[8,28],[9,24],[10,22]],'#9bb66c');
  }else{
    const height=s===2?12:19;c.drawImage(leaves,2,14,12,16,2,30-height,12,height);
    const tip=s===2?20:12;
    line([[7,29],[5,25],[3,tip+2],[2,tip]],'#427b54');line([[7,28],[5,24],[4,tip+3]],'#8cbb68');
    line([[8,29],[9,23],[12,tip],[13,tip-1]],'#315d48');line([[9,28],[10,23],[12,tip+1]],'#74a95e');
    line([[7,29],[7,23],[6,tip-2]],'#9ab46a');line([[9,29],[10,25],[14,19]],'#6b9a52');
    if(s===4){
      const sheet=farmAtlas('crops')!;
      const grain=cv(3,3),g=grain.getContext('2d')!;g.drawImage(sheet,216,169,3,3,0,0,3,3);
      const grains=g.getImageData(0,0,3,3);for(let i=0;i<grains.data.length;i+=4){const p=grains.data;if(!p[i+3])continue;const light=(p[i]+p[i+1]+p[i+2])/3;p[i]=Math.round(148+light*.38);p[i+1]=Math.round(114+light*.42);p[i+2]=Math.round(51+light*.37);}g.putImageData(grains,0,0);
      // Crop-grain fragments hang from curved stalks; harvested inventory art is never used as a planted plant.
      for(const path of [[[6,28],[6,13],[5,9],[3,8],[2,10]],[[9,28],[9,10],[11,6],[13,8],[14,11]],[[8,28],[8,16],[10,12],[12,13],[13,16]]] as const){
        line(path,'#7b9152');line(path.map(([x,y])=>[x+1,y] as const),'#a9b76b');
      }
      for(const [x,y]of [[2,10],[3,12],[4,14],[12,9],[13,11],[14,13],[10,14],[11,16],[12,18]] as const){
        c.drawImage(grain,x-1,y-1);c.fillStyle='#d2b96b';c.fillRect(x,y,1,2);c.fillStyle='#f0daa0';c.fillRect(x,y,1,1);
      }
      grain.width=grain.height=1;
    }
  }
  const out=cv(32,64),ctx=out.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(raw,0,rootY-56,32,64);raw.width=raw.height=leaves.width=leaves.height=1;return out;
}

export function farmPaddyItemArt(id:string):HTMLCanvasElement|null{
  if(id==='crop_rice'){
    const canvas=cv(16,16),c=canvas.getContext('2d')!,rice=object(423);c.imageSmoothingEnabled=false;
    // Loose golden husked grains use the native rice sack's grain pixels, not its packaging silhouette.
    const positions=[[5,3],[8,2],[11,4],[3,6],[7,6],[10,7],[5,9],[8,10],[12,10],[3,11],[7,13]] as const;
    for(const [x,y]of positions){c.drawImage(rice,5,9,2,3,x,y,2,3);c.fillStyle='#8f6336';c.fillRect(x,y+1,1,2);c.fillStyle='#d8b975';c.fillRect(x,y,1,2);c.fillStyle='#f0d597';c.fillRect(x,y,1,1);}
    rice.width=rice.height=1;return canvas;
  }
  if(id==='seed_rice'){
    const packet=object(483),c=packet.getContext('2d')!;
    const pixels=c.getImageData(0,0,16,16);for(let i=0;i<pixels.data.length;i+=4){const p=pixels.data;if(p[i+3]&&p[i]>p[i+2]*1.2){const lum=(p[i]+p[i+1])*.5;p[i]=Math.round(88+lum*.25);p[i+1]=Math.round(102+lum*.39);p[i+2]=Math.round(66+lum*.25);}}c.putImageData(pixels,0,0);
    const sprout=leafSource();c.drawImage(sprout,4,19,8,10,5,5,7,8);sprout.width=sprout.height=1;return packet;
  }
  if(id==='farm_sweet_bread'){
    const bread=object(216),c=bread.getContext('2d')!;const sugar=object(245);c.imageSmoothingEnabled=false;
    for(const[x,y]of [[7,8],[9,6],[11,4],[5,10]] as const)c.drawImage(sugar,5,8,2,1,x,y,2,1);
    sugar.width=sugar.height=1;return bread;
  }
  return null;
}
