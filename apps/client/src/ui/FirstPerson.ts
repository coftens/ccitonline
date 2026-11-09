/** Pixel raycast interiors: actual walls, themed surfaces, grounded props and wall-mounted mirrors. */
import type { InteriorFloor } from '@cziu/shared';
import type { WonderTheme } from '../world/wonderSceneLayout';
import { SURFACES,surfaceNoise,wallGrain } from './FirstPersonScene';

const H=180,FOV=1.3,MAX=18,EYE=1.45,WALL=2.8;
export interface FpSprite { x:number;y:number;image:HTMLCanvasElement;h:number;w?:number;base?:number;face?:number;flat?:boolean;glow?:boolean }
export interface FpStyle { theme:WonderTheme;other:boolean;view:number }
export class FirstPerson {
  on=false;yaw=0;
  private readonly cv:HTMLCanvasElement;
  private readonly g:CanvasRenderingContext2D;
  private depth=new Float32Array(320);
  private pixels:ImageData;
  private width=320;
  private lastDraw=0;
  private lastPos:{x:number;y:number}|null=null;
  private stride=0;
  private moving=false;
  private horizontalFov=FOV;
  private pointer:number|null=null;
  private pointerX=0;
  private readonly reduced=matchMedia('(prefers-reduced-motion: reduce)');
  private readonly floorPixels=new WeakMap<HTMLCanvasElement,ImageData>();
  private readonly shaded=new WeakMap<HTMLCanvasElement,Map<number,HTMLCanvasElement>>();
  constructor(parent:HTMLElement){
    this.cv=document.createElement('canvas');this.cv.id='w-fp';this.cv.width=this.width;this.cv.height=H;this.cv.hidden=true;parent.append(this.cv);
    this.g=this.cv.getContext('2d')!;this.g.imageSmoothingEnabled=false;this.pixels=this.g.createImageData(this.width,H);
    this.cv.addEventListener('pointerdown',e=>{if(!this.on||this.pointer!==null)return;this.pointer=e.pointerId;this.pointerX=e.clientX;this.cv.setPointerCapture(e.pointerId);});
    this.cv.addEventListener('pointermove',e=>{if(e.pointerId!==this.pointer||!this.on)return;this.yaw+=(e.clientX-this.pointerX)*.006;this.pointerX=e.clientX;});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])this.cv.addEventListener(type,e=>{if((e as PointerEvent).pointerId===this.pointer)this.pointer=null;});
  }
  set(on:boolean,yaw?:number){if(on===this.on)return;this.on=on;this.cv.hidden=!on;if(on&&yaw!==undefined)this.yaw=yaw;if(!on&&this.pointer!==null){if(this.cv.hasPointerCapture(this.pointer))this.cv.releasePointerCapture(this.pointer);this.pointer=null;}this.lastDraw=0;this.lastPos=null;this.stride=0;}
  steer(ix:number,iy:number,dt:number):[number,number]{this.yaw+=ix*dt*2.1;return[Math.cos(this.yaw)*-iy,Math.sin(this.yaw)*-iy];}
  sees(me:{x:number;y:number},point:{x:number;y:number},fl:InteriorFloor){
    const dx=point.x-me.x,dy=point.y-me.y,d=Math.hypot(dx,dy);let angle=Math.atan2(dy,dx)-this.yaw;
    angle=Math.atan2(Math.sin(angle),Math.cos(angle));if(d<.35||d>10||Math.abs(angle)>this.horizontalFov*.7)return false;
    for(let t=.1;t<d-.15;t+=.1)if(!fl.open(me.x+dx*t/d,me.y+dy*t/d))return false;return true;
  }
  draw(fl:InteriorFloor,me:{x:number;y:number},sprites:FpSprite[],now:number,style:FpStyle){
    if(now-this.lastDraw<32)return;this.lastDraw=now;
    // Preserve square pixels on phones as well as desktop; the old minimum width stretched faces vertically.
    const aspect=innerWidth/Math.max(1,innerHeight),width=Math.max(120,Math.min(480,Math.round(220*aspect/2)*2)),H=Math.round(width/aspect);
    if(width!==this.width||H!==this.cv.height){this.width=width;this.cv.width=width;this.cv.height=H;this.depth=new Float32Array(width);this.pixels=this.g.createImageData(width,H);this.g.imageSmoothingEnabled=false;}
    const g=this.g,W=this.width,pal=SURFACES[style.theme],reach=Math.min(MAX,Math.max(6,style.view*1.3)),focal=Math.max(W/(2*Math.tan(FOV/2)),H*.38);
    this.horizontalFov=2*Math.atan(W/(2*focal));
    const room=fl.b.roomAt(me.x,me.y),region=room&&fl.b.plan.regions.find(r=>r.id===room.id),wing=region?fl.b.wings[region.w]:null;
    const dist=this.lastPos?Math.hypot(me.x-this.lastPos.x,me.y-this.lastPos.y):0;this.lastPos={...me};this.moving=dist>.002;
    this.stride+=Math.min(.2,dist);const bob=this.reduced.matches?0:this.moving?Math.sin(this.stride*7)*.8:0,horizon=H*.47+bob;
    const pixels=this.pixels.data,cs=Math.cos(this.yaw),sn=Math.sin(this.yaw),red=style.other;
    // Perspective floor: tiles, seams, damp patches and ceiling grime provide room scale.
    for(let y=0;y<H;y++){
      const below=y>horizon,depth=Math.min(40,(below?EYE:WALL-EYE)*focal/Math.max(1,Math.abs(y-horizon)));
      for(let x=0;x<W;x++){
        const lateral=(x-W/2)/focal,wx=me.x+depth*(cs-sn*lateral),wy=me.y+depth*(sn+cs*lateral);
        const tile=style.theme==='archive'?.24:.65;
        const fx=wing?wing.u(wx,wy):wx,fy=wing?wing.v(wx,wy):wy;
        const u=(fx/tile%1+1)%1,v=(fy/(style.theme==='archive'?2.4:tile)%1+1)%1,n=surfaceNoise(Math.floor(wx*30),Math.floor(wy*30));
        const seam=below&&(u<.025||v<.016),wet=below&&style.theme!=='archive'&&surfaceNoise(Math.floor(wx*1.3),Math.floor(wy*1.3))>.83;
        const light=Math.max(.08,1-depth/reach)*(.66+.34*Math.max(0,1-Math.abs(lateral)));
        const factor=light*(seam?.45:.8+n*.25)*(wet?.7:1),col=below?pal.floor:pal.ceiling,o=(y*W+x)*4;
        pixels[o]=Math.min(255,col[0]*factor*(red?1.32:1));pixels[o+1]=col[1]*factor*(red?.55:1);pixels[o+2]=col[2]*factor*(red?.58:1);pixels[o+3]=255;
      }
    }
    // Wall strips retain per-pixel tile/metal/plaster details and correct surface depth.
    for(let x=0;x<W;x++){
      const a=this.yaw+Math.atan((x-W/2)/focal),dx=Math.cos(a),dy=Math.sin(a);let d=.06;
      while(d<reach&&fl.open(me.x+dx*d,me.y+dy*d))d+=.06;
      const corr=d*Math.cos(a-this.yaw);this.depth[x]=corr;if(d>=reach)continue;
      const top=horizon-(WALL-EYE)*focal/corr,bottom=horizon+EYE*focal/corr;
      const hx=me.x+dx*d,hy=me.y+dy*d;
      let u=Math.abs(dx)>Math.abs(dy)?hy:hx;
      if(wing&&region){const lu=wing.u(hx,hy),lv=wing.v(hx,hy),r=region.r;
        u=Math.min(Math.abs(lu-r[0]),Math.abs(lu-r[2]))<Math.min(Math.abs(lv-r[1]),Math.abs(lv-r[3]))?lv:lu;}
      const lit=Math.max(.13,1-d/reach)*(.65+.35*Math.cos(a-this.yaw));
      for(let y=Math.max(0,Math.ceil(top));y<Math.min(H,bottom);y++){
        const z=(bottom-y)*corr/focal,grain=wallGrain(style.theme,(u%100+100)%100,z),v=lit*grain,o=(y*W+x)*4;
        pixels[o]=pal.wall[0]*v*(red?1.2:1);pixels[o+1]=pal.wall[1]*v*(red?.52:1);pixels[o+2]=pal.wall[2]*v*(red?.55:1);
      }
    }
    // Decals are projected onto the ground plane, not standing camera-facing rectangles.
    for(const s of sprites.filter(s=>s.flat)){
      const d=Math.hypot(s.x-me.x,s.y-me.y);if(d>reach+2)continue;
      let source=this.floorPixels.get(s.image);if(!source){source=s.image.getContext('2d')!.getImageData(0,0,s.image.width,s.image.height);this.floorPixels.set(s.image,source);}
      const pw=s.w??Math.max(.35,s.h*source.width/source.height),pd=Math.max(.28,s.h),angle=s.face??0,ca=Math.cos(angle),sa=Math.sin(angle);
      const corners=[[-pw/2,-pd/2],[pw/2,-pd/2],[pw/2,pd/2],[-pw/2,pd/2]].map(([u,v])=>{const ex=s.x+u*ca-v*sa-me.x,ey=s.y+u*sa+v*ca-me.y,z=ex*cs+ey*sn;return{x:W/2+(-ex*sn+ey*cs)*focal/Math.max(.05,z),y:horizon+EYE*focal/Math.max(.05,z),z};});
      if(corners.every(p=>p.z<.1))continue;
      const x0=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x)))),x1=Math.min(W,Math.ceil(Math.max(...corners.map(p=>p.x))));
      const y0=Math.max(Math.ceil(horizon+1),Math.floor(Math.min(...corners.map(p=>p.y)))),y1=Math.min(H,Math.ceil(Math.max(...corners.map(p=>p.y))));
      const sourceRoom=fl.b.regionIdAt(s.x,s.y);
      for(let y=y0;y<y1;y++){
        const z=EYE*focal/(y-horizon),light=Math.max(.3,1-z/reach);
        for(let x=x0;x<x1;x++){
          if(z>this.depth[x]+.05)continue;
          const lateral=(x-W/2)/focal,wx=me.x+z*(cs-sn*lateral),wy=me.y+z*(sn+cs*lateral),dx=wx-s.x,dy=wy-s.y;
          const u=(dx*ca+dy*sa)/pw+.5,v=(-dx*sa+dy*ca)/pd+.5;if(u<0||u>=1||v<0||v>=1||fl.b.regionIdAt(wx,wy)!==sourceRoom)continue;
          const si=(Math.floor(v*source.height)*source.width+Math.floor(u*source.width))*4,a=source.data[si+3]/255;if(!a)continue;const o=(y*W+x)*4;
          for(let c=0;c<3;c++)pixels[o+c]=pixels[o+c]*(1-a)+source.data[si+c]*light*a;
        }
      }
    }
    g.putImageData(this.pixels,0,0);
    const sorted=[...sprites].sort((a,b)=>Math.hypot(b.x-me.x,b.y-me.y)-Math.hypot(a.x-me.x,a.y-me.y));
    for(const s of sorted){
      if(s.flat)continue;
      const ex=s.x-me.x,ey=s.y-me.y,d=Math.hypot(ex,ey);if(d<.18||d>reach)continue;
      const da=Math.atan2(Math.sin(Math.atan2(ey,ex)-this.yaw),Math.cos(Math.atan2(ey,ex)-this.yaw));if(Math.abs(da)>this.horizontalFov)continue;
      const corr=d*Math.cos(da);if(corr<.12)continue;
      const ww=focal*(s.w??s.h*s.image.width/s.image.height)/corr,hh=focal*s.h/corr,sx=W/2+Math.tan(da)*focal;
      const y0=horizon+(EYE-(s.base??0))*focal/corr-hh;
      const light=Math.round(Math.max(.55,1-d/reach*.55)*8),image=s.glow?s.image:this.shade(s.image,light);
      if(s.face!==undefined){
        const nx=Math.cos(s.face),ny=Math.sin(s.face),pw=s.w??s.h*s.image.width/s.image.height;
        for(let x=0;x<W;x++){
          const ray=this.yaw+Math.atan((x-W/2)/focal),rx=Math.cos(ray),ry=Math.sin(ray),den=rx*nx+ry*ny;
          if(Math.abs(den)<.001)continue;const t=(ex*nx+ey*ny)/den;if(t<.18)continue;
          const along=(me.x+rx*t-s.x)*-ny+(me.y+ry*t-s.y)*nx;if(Math.abs(along)>pw/2)continue;
          const z=t*Math.cos(ray-this.yaw);if(z>this.depth[x]+.18)continue;
          const height=s.h*focal/z,top=horizon+(EYE-(s.base??0))*focal/z-height;
          const u=Math.max(0,Math.min(s.image.width-1,Math.floor((.5-along/pw)*s.image.width)));
          g.drawImage(image,u,0,1,image.height,x,top,1,height);
        }
      }else{
        const drawH=s.flat?Math.max(2,hh*.24):hh,top=s.flat?horizon+EYE*focal/corr-drawH/2:y0;
        for(let x=Math.max(0,Math.round(sx-ww/2));x<Math.min(W,sx+ww/2);x++){
          if(this.depth[x]+.08<corr)continue;
          const u=Math.max(0,Math.min(s.image.width-1,Math.floor((x-sx+ww/2)*s.image.width/ww)));
          g.drawImage(image,u,0,1,image.height,x,top,1,drawH);
        }
      }
      g.globalAlpha=1;
    }
    // Low drifting vapour and a restrained flashlight edge; no full-screen red wash over every object.
    if(style.theme==='cold'){
      const fog=g.createLinearGradient(0,H*.6,0,H);fog.addColorStop(0,'#9caeb200');fog.addColorStop(1,'#9caeb21a');g.fillStyle=fog;g.fillRect(0,H*.6,W,H*.4);
    }
    if(!this.reduced.matches)for(let i=0;i<18;i++){
      const phase=now/18000,x=(surfaceNoise(i,73)*W+Math.sin(phase+i)*3)%W,y=(surfaceNoise(i,41)*H+phase*(2+i%3))%H;
      g.fillStyle=style.theme==='cold'?'#c8e1df28':'#d4c6a623';g.fillRect(x,y,1,1);
    }
    const v=g.createRadialGradient(W*.5,H*.48,H*.18,W*.5,H*.5,Math.max(W*.55,H*.62));v.addColorStop(0,'#0000');v.addColorStop(.65,'#0003');v.addColorStop(1,'#000e');g.fillStyle=v;g.fillRect(0,0,W,H);
    for(let i=0;i<16;i++){const x=surfaceNoise(i,Math.floor(now/90))*W,y=surfaceNoise(i+80,Math.floor(now/90))*H;g.fillStyle='#d7dcc009';g.fillRect(x,y,1,1);}
  }
  private shade(source:HTMLCanvasElement,light:number){
    if(light>=8)return source;let shades=this.shaded.get(source);if(!shades){shades=new Map();this.shaded.set(source,shades);}
    let cv=shades.get(light);if(cv)return cv;
    cv=document.createElement('canvas');cv.width=source.width;cv.height=source.height;const g=cv.getContext('2d')!;g.drawImage(source,0,0);g.globalCompositeOperation='source-atop';g.fillStyle=`rgba(3,12,10,${1-light/8})`;g.fillRect(0,0,cv.width,cv.height);shades.set(light,cv);return cv;
  }
}
