import { Pix, drawText } from './pix';
import { hex } from './noise';
import type { Item } from '@cziu/shared';

/** Public washroom fixtures have low cutaway walls so their small fittings stay visible. */
export function publicWashroomArt(it: Pick<Item,'t'|'v'>): {cv:HTMLCanvasElement;ax:number;ay:number}|null {
  if(it.t.endsWith('_small')) {
    const base=publicWashroomArt({t:it.t.replace('_small',''),v:it.v});if(!base)return null;
    const sx=it.t.includes('stall')?.8/.95:.5/.85,sy=it.t.includes('stall')?1.05/1.25:.7;
    const cv=document.createElement('canvas');cv.width=Math.ceil(base.cv.width*sx);cv.height=Math.ceil(base.cv.height*sy);
    const ctx=cv.getContext('2d')!;ctx.imageSmoothingEnabled=false;ctx.drawImage(base.cv,0,0,cv.width,cv.height);
    return {cv,ax:Math.round(base.ax*sx),ay:Math.round(base.ay*sy)};
  }
  const t=it.t,v=it.v,north=v%2===1,women=v>=2;
  const porcelain=hex('#fbfcf3'),shadow=hex('#b6ccce'),water=hex('#688b92'),metal=hex('#879b9e');
  const panel=hex(women?'#b49f98':'#8ba9ad'),edge=hex(women?'#796660':'#527780'),cap=hex(women?'#dfcec0':'#c5dad7');
  if(t==='public_wc_stall'){
    const p=new Pix(20,31),x=2,y=2,W=15,D=20;
    p.rect(x,y,W,D,hex('#dce5df'));p.rect(x+1,y+1,W-2,D-2,hex('#e9eee5'));
    p.line(x+1,y+9,x+W-2,y+9,hex('#c8d6d0'));p.line(x+7,y+1,x+7,y+D-2,hex('#c8d6d0'));
    // Porcelain squat pan, foot ridges, recessed water trap and separate flush pipe.
    p.rect(6,8,8,12,shadow);p.rect(7,7,6,14,porcelain);p.rect(8,10,4,8,hex('#a8c3c6'));
    p.rect(9,11,2,6,water);p.set(10,16,hex('#a0cdd1'));
    for(const sx of [6,13])for(let sy=9;sy<19;sy+=2)p.set(sx,sy,hex('#8eaaa7'));
    const tank=north?21:4;p.rect(6,tank,8,3,porcelain);p.rect(7,tank+2,6,1,shadow);
    p.rect(9,north?19:6,1,3,metal);p.set(12,tank+1,hex('#5b7478'));
    // Side panels, cutaway cap, hinges, open door leaf and the occupied/free lock indicator.
    p.rect(x,y,2,D+4,edge);p.rect(x+W-2,y,2,D+4,edge);p.rect(x,y,1,D+3,cap);p.rect(x+W-2,y,1,D+3,panel);
    p.rect(x,north?y+D-1:y,W,2,cap);
    const door=north?y+1:y+D-8;p.rect(x+2,door,3,8,panel);p.rect(x+2,door,1,8,cap);
    p.set(x+4,door+5,hex('#d8bd80'));p.set(x+3,door+2,hex('#6f9980'));
    p.set(x+1,door+1,metal);p.set(x+1,door+6,metal);
    p.rect(x+W-5,11,2,3,porcelain);p.rect(x+W-5,14,1,2,hex('#ece7d8')); // tissue
    p.rect(x+W-6,18,3,3,edge);p.rect(x+W-6,17,3,1,metal); // lidded waste bin
    p.set(x+2,y+5,metal);p.set(x+2,y+6,metal); // hook
    p.rect(x,26,2,2,metal);p.rect(x+W-2,26,2,2,metal);
    p.outline(hex('#485a58'));return {cv:p.canvas(),ax:10,ay:28};
  }
  if(t==='public_wc_basin'){
    const p=new Pix(17,24),x=1,W=14;
    // Framed mirror, upper light and reflection; never an opaque box over the basin.
    if(!north){p.rect(x,1,W,9,metal);p.rect(x+1,2,W-2,7,hex('#b9d8d9'));p.line(3,6,7,2,hex('#effaf3'));p.line(9,8,13,4,hex('#d9efea'));p.rect(2,0,12,1,porcelain);}
    p.rect(x,10,W,8,porcelain);p.rect(x,18,W,3,shadow);p.rect(x+1,11,W-2,1,hex('#ffffff'));
    p.rect(4,12,8,5,shadow);p.rect(5,13,6,3,hex('#d9e8e5'));p.set(8,15,hex('#647f82'));
    p.rect(8,8,1,5,metal);p.rect(8,8,3,1,hex('#c5d7d5'));p.set(10,9,porcelain);
    p.rect(2,12,2,3,hex('#b8c18c'));p.rect(2,11,3,1,hex('#586d5b')); // soap
    p.rect(7,21,1,2,metal);p.rect(7,22,3,1,metal);p.rect(2,20,1,3,metal);p.rect(13,20,1,3,metal);
    if(north){p.rect(x,17,W,2,metal);p.rect(x+1,17,W-2,1,hex('#e0eae2'));}
    p.outline(hex('#536e6e'));return {cv:p.canvas(),ax:8.5,ay:23};
  }
  if(t==='public_wc_urinal_side'){
    const p=new Pix(11,20);
    p.rect(2,2,2,14,cap);p.rect(2,1,6,1,edge);p.rect(2,15,6,2,edge);
    p.rect(4,4,4,10,porcelain);p.rect(6,6,2,6,shadow);p.rect(7,7,1,4,water);
    p.rect(4,13,5,2,shadow);p.rect(4,12,5,1,porcelain);p.rect(4,1,1,4,metal);p.set(5,2,metal);
    p.outline(hex('#526c70'));const cv=p.canvas();
    if(north){const c=cv.getContext('2d')!,copy=p.canvas();c.clearRect(0,0,cv.width,cv.height);c.translate(cv.width,0);c.scale(-1,1);c.drawImage(copy,0,0);}
    return {cv,ax:5.5,ay:18};
  }
  if(t==='public_wc_urinal'){
    const p=new Pix(12,21);
    p.rect(1,2,1,15,edge);p.rect(2,2,1,14,cap);p.rect(10,2,1,15,edge); // privacy wings
    p.rect(4,2,5,11,porcelain);p.rect(4,12,5,4,shadow);p.rect(5,5,3,7,shadow);p.rect(6,6,1,6,water);
    p.rect(4,14,5,1,porcelain);p.set(6,13,hex('#57757d'));p.rect(6,0,1,3,metal);p.rect(5,0,3,1,hex('#c4d4d4'));
    p.rect(5,16,3,2,shadow);p.set(6,18,metal);
    if(north){p.rect(4,3,1,8,hex('#d2e1dc'));p.rect(8,3,1,8,hex('#d2e1dc'));}
    p.outline(hex('#526c70'));return {cv:p.canvas(),ax:6,ay:20};
  }
  if(t==='public_wc_sign'){
    const p=new Pix(19,22),color=hex(v===0?'#426b83':v===1?'#9e5f62':'#657d63');
    p.rect(1,1,17,19,hex('#ebdfc4'));p.rect(2,2,15,17,color);p.rect(3,3,13,1,hex('#ffffff'),.7);
    if(v<2)drawText(p,v===0?'男':'女',9.5,11.5,porcelain);
    else {
      const w=['10001','10001','10001','10101','10101','10101','01010'];
      const c=['01111','10000','10000','10000','10000','10000','01111'];
      for(let y=0;y<7;y++)[...w[y]+'0'+c[y]].forEach((bit,x)=>{if(bit==='1')p.set(x+4,y+8,porcelain);});
    }
    p.outline(hex('#4c5048'));return {cv:p.canvas(),ax:9.5,ay:20};
  }
  return null;
}
