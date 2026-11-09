import { PX_PER_M } from './ground';

export interface FootballGoalShape {width:number;height:number;depth:number;back:-1|1}
type Point=[number,number];

/** A complete portable goal: an open front, sloping roof, recessed back net and two triangular sides. */
export function footballGoalArt(shape:FootballGoalShape) {
  const half=Math.round(shape.width*PX_PER_M/2),height=Math.round(shape.height*PX_PER_M);
  const depth=Math.round(shape.depth*PX_PER_M),rearHeight=Math.round(height*.78),back=shape.back;
  const minY=Math.min(-height,back*depth-rearHeight)-5,maxY=Math.max(0,back*depth)+7;
  const width=half*2+18,h=maxY-minY,ox=half+9,oy=-minY;
  const canvas=()=>{const cv=document.createElement('canvas');cv.width=width;cv.height=h;return cv;};
  const rear=canvas(),front=canvas(),shadow=canvas();
  const left:Point=[-half,0],right:Point=[half,0],lt:Point=[-half,-height],rt:Point=[half,-height];
  const bl:Point=[-half+6,back*depth],br:Point=[half-6,back*depth],blt:Point=[bl[0],bl[1]-rearHeight],brt:Point=[br[0],br[1]-rearHeight];
  const lerp=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const line=(ctx:CanvasRenderingContext2D,a:Point,b:Point,color:string,size=1)=>{
    let x=Math.round(a[0]+ox),y=Math.round(a[1]+oy);const tx=Math.round(b[0]+ox),ty=Math.round(b[1]+oy);
    const dx=Math.abs(tx-x),sx=x<tx?1:-1,dy=-Math.abs(ty-y),sy=y<ty?1:-1;let err=dx+dy;
    ctx.fillStyle=color;
    for(;;){ctx.fillRect(x-Math.floor(size/2),y-Math.floor(size/2),size,size);if(x===tx&&y===ty)break;const e=err*2;if(e>=dy){err+=dy;x+=sx;}if(e<=dx){err+=dx;y+=sy;}}
  };
  const fill=(ctx:CanvasRenderingContext2D,points:Point[],color:string)=>{
    ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(Math.round(x+ox),Math.round(y+oy)):ctx.moveTo(Math.round(x+ox),Math.round(y+oy)));ctx.closePath();ctx.fill();
  };
  const rc=rear.getContext('2d')!,fc=front.getContext('2d')!,sc=shadow.getContext('2d')!;
  // The open mouth deliberately has no plane or grille. Only the rear three faces carry mesh.
  fill(sc,[left,right,[br[0]+5,br[1]+4],[bl[0]+5,bl[1]+4]],'#20332325');
  fill(rc,[blt,brt,br,bl],'#36554320');
  fill(rc,[lt,blt,bl,left],'#2943311b');
  fill(rc,[rt,brt,br,right],'#29433124');
  const mesh=(a:Point,b:Point,c:Point,d:Point,cols:number,rows:number,color:string)=>{
    for(let i=1;i<cols;i++){const t=i/cols;line(rc,lerp(a,b,t),lerp(d,c,t),color);}
    for(let i=1;i<rows;i++){const t=i/rows;line(rc,lerp(a,d,t),lerp(b,c,t),color);}
  };
  mesh(blt,brt,br,bl,14,5,'#c6d6c080');
  mesh(lt,rt,brt,blt,14,4,'#dae2cb8c');
  mesh(lt,blt,bl,left,5,5,'#b9cbb574');
  mesh(rt,brt,br,right,5,5,'#cbd9c180');
  // Thin sage rear rails, stronger enamel front uprights, rubber feet and clamps.
  const tube=(ctx:CanvasRenderingContext2D,a:Point,b:Point,frontRail=false)=>{
    line(ctx,a,b,'#33493b',frontRail?5:3);
    line(ctx,a,b,frontRail?'#dedfc9':'#abbba9',frontRail?3:1);
    if(frontRail)line(ctx,[a[0]-1,a[1]-1],[b[0]-1,b[1]-1],'#fff7df');
  };
  for(const [a,b]of [[bl,br],[bl,blt],[br,brt],[blt,brt],[left,bl],[right,br],[lt,blt],[rt,brt]] as [Point,Point][])tube(rc,a,b);
  tube(fc,left,lt,true);tube(fc,lt,rt,true);tube(fc,rt,right,true);
  for(const p of [left,right]){
    line(fc,[p[0]-3,p[1]+1],[p[0]+3,p[1]+1],'#344333',3);
    line(fc,[p[0]-2,p[1]-5],[p[0]+2,p[1]-5],'#778f7b');
    line(fc,[p[0],p[1]-9],[p[0],p[1]-7],back<0?'#5e9cae':'#cc975d',3);
  }
  for(const p of [bl,br])line(rc,[p[0]-2,p[1]+1],[p[0]+2,p[1]+1],'#344333',2);
  return {rear,front,shadow,offsetX:-ox,offsetY:-oy};
}
