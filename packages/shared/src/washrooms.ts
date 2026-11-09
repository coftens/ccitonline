import type { InteriorFloor, InteriorRegion, Item } from './interior';

export type WashroomKind = 'men' | 'women' | 'single';
export function washroomKind(building: string, room: number, name: string): WashroomKind {
  if (name.includes('男')) return 'men';
  if (name.includes('女')) return 'women';
  // The paired rooms get explicit game signage; the old survey did not identify their genders.
  if (building === 'gyhlw') return room === 11 ? 'men' : 'women';
  return 'single';
}
export const washroomTitle = (kind: WashroomKind) => kind === 'men' ? '男卫生间' : kind === 'women' ? '女卫生间' : '独立卫生间';
export const WASHROOM_SIZES: Record<string,[number,number,boolean?,boolean?]> = {
  public_wc_stall: [.95,1.25,true], public_wc_basin: [.85,.5,true], public_wc_urinal: [.5,.45,true],
  public_wc_stall_small: [.8,1.05,true], public_wc_basin_small: [.5,.35,true],
  public_wc_urinal_side: [.35,.4,true],
  public_wc_sign: [.7,.12,true,true],
};
export function washroomApproach(it: Item) {
  const north = it.v % 2 === 1;
  if(it.t==='public_wc_urinal_side')return {x:it.x+(north?-1:1)*(it.w/2+.43),y:it.y};
  return {x:it.x,y:it.y+(north?-1:1)*(it.d/2+.43)};
}

/** Fit fixtures to actual walkable room cells, including angled wings and irregular shared entrances. */
export function furnishWashroom(fl: InteriorFloor, region: InteriorRegion, kind: WashroomKind): Item[] {
  const b=fl.b,[x0,y0,x1,y1]=b.wings[region.w].bbox(region.r),step=.25;
  const minX=b.plan.x0+(Math.floor((x0-1-b.plan.x0)/step)+.5)*step;
  const minY=b.plan.y0+(Math.floor((y0-1-b.plan.y0)/step)+.5)*step;
  const width=Math.ceil((x1-x0+2)/step)+1,height=Math.ceil((y1-y0+2)/step)+1;
  const count=width*height,base=new Uint8Array(count),inside=new Uint8Array(count),parent=new Int32Array(count).fill(-1);
  const px=(i:number)=>minX+(i%width)*step,py=(i:number)=>minY+Math.floor(i/width)*step;
  const idx=(x:number,y:number)=>Math.round((y-minY)/step)*width+Math.round((x-minX)/step);
  const inRoom=(x:number,y:number)=>b.regionIdAt(x,y)===region.id&&fl.open(x,y);
  // At furnishing time the floor's furniture buckets are not populated yet: this is the exact wall-circle test.
  const clearWalls=(x:number,y:number)=>!fl.circleBlocked(x,y,.3);
  const seeds:number[]=[];
  for(let i=0;i<count;i++){
    const x=px(i),y=py(i);inside[i]=+inRoom(x,y);base[i]=+clearWalls(x,y);
    if(base[i]&&!inside[i]&&[[step,0],[-step,0],[0,step],[0,-step]].some(([dx,dy])=>inRoom(x+dx,y+dy)))seeds.push(i);
  }
  const neighbours=(i:number)=>[i%width?i-1:-1,i%width<width-1?i+1:-1,i-width,i+width];
  const queue=new Int32Array(count),reached=new Uint8Array(count);let head=0,tail=0;
  for(const i of seeds){reached[i]=1;queue[tail++]=i;}
  while(head<tail){const i=queue[head++];for(const j of neighbours(i))if(j>=0&&j<count&&base[j]&&!reached[j]){reached[j]=1;parent[j]=i;queue[tail++]=j;}}
  const room=b.roomById.get(region.id)!;
  let center=-1,best=Infinity;
  for(let i=0;i<count;i++)if(inside[i]&&reached[i]){const d=Math.hypot(px(i)-room.x,py(i)-room.y);if(d<best){best=d;center=i;}}
  if(center<0)return [];
  const aisle:{x:number;y:number}[]=[];
  for(let i=center;i>=0;i=parent[i]){aisle.push({x:px(i),y:py(i)});if(!inside[i])break;}
  const entry=aisle[aisle.length-1],placed:Item[]=[],approaches:{x:number;y:number}[]=[];
  const area=inside.reduce((n,v)=>n+v,0)*step*step;
  const stallType=area<7.5?'public_wc_stall_small':'public_wc_stall';
  const basinType=area<7.5?'public_wc_basin_small':'public_wc_basin';
  const urinalType=area<7.5?'public_wc_urinal_side':'public_wc_urinal';
  const north=entry.y<(y0+y1)/2;
  const intersects=(x:number,y:number,r:number,it:Item)=>Math.hypot(Math.max(0,Math.abs(x-it.x)-it.w/2),Math.max(0,Math.abs(y-it.y)-it.d/2))<r;
  const fits=(it:Item)=>{
    for(let y=it.y-it.d/2-.16;y<=it.y+it.d/2+.16+.01;y+=.16)for(let x=it.x-it.w/2-.16;x<=it.x+it.w/2+.16+.01;x+=.16)if(!inRoom(x,y))return false;
    // Reserve the top-down height projection, too, so caps and mirrors do not stick through the north wall.
    if(!inRoom(it.x-it.w/2,it.y-it.d/2-.35)||!inRoom(it.x+it.w/2,it.y-it.d/2-.35))return false;
    if(placed.some(p=>Math.abs(p.x-it.x)<(p.w+it.w)/2+.12&&Math.abs(p.y-it.y)<(p.d+it.d)/2+.12))return false;
    if(area>15&&aisle.some(p=>intersects(p.x,p.y,.6,it)))return false;
    if(approaches.some(p=>intersects(p.x,p.y,.33,it)))return false;
    const a=washroomApproach(it);if(!inRoom(a.x,a.y)||!clearWalls(a.x,a.y)||placed.some(p=>intersects(a.x,a.y,.3,p)))return false;
    // Keep every previously placed fixture reachable, not just the newest one.
    const seen=new Uint8Array(count);head=0;tail=0;
    for(const i of seeds){seen[i]=1;queue[tail++]=i;}
    while(head<tail){const i=queue[head++];for(const j of neighbours(i)){
      if(j<0||j>=count||!base[j]||seen[j])continue;
      const x=px(j),y=py(j);if(intersects(x,y,.3,it)||placed.some(p=>intersects(x,y,.3,p)))continue;
      seen[j]=1;queue[tail++]=j;
    }}
    return [a,...approaches].every(p=>!!seen[idx(p.x,p.y)]);
  };
  const candidates=(type:string,preferDoor:boolean)=>{
    const [w,d,tall]=WASHROOM_SIZES[type];const result:{it:Item;score:number}[]=[];
    const pitch=area<7.5?.125:step;
    for(let y=Math.ceil((y0+d/2+.35)/pitch)*pitch;y<y1-d/2-.16;y+=pitch)for(let x=Math.ceil((x0+w/2+.16)/pitch)*pitch;x<x1-w/2-.16;x+=pitch){
      if(!inRoom(x,y))continue;
      for(const faceNorth of [north,!north]){
        const it:Item={t:type,x,y,w,d,tall,v:(kind==='women'?2:0)+(faceNorth?1:0)};
        const wall=Math.min(x-x0-w/2,x1-x-w/2,y-y0-d/2,y1-y-d/2);
        const doorDistance=Math.hypot(x-entry.x,y-entry.y);
        const score=wall*3+(preferDoor?doorDistance:-doorDistance*.4)+(faceNorth===north?0:1.5);
        result.push({it,score});
      }
    }
    return result.sort((a,b)=>a.score-b.score);
  };
  const add=(type:string,preferDoor=false)=>{
    for(const {it} of candidates(type,preferDoor))if(fits(it)){placed.push(it);approaches.push(washroomApproach(it));return true;}return false;
  };
  // Washing is mandatory and gets space before the cubicle bank is filled.
  add(basinType,true);
  if(!add(stallType)) {
    // In a compact room the first basin candidate may occupy the only cubicle recess.
    placed.length=0;approaches.length=0;
    add(stallType);add(basinType,true);
  }
  if(kind==='men')add(urinalType);
  const required=[stallType,basinType,...(kind==='men'?[urinalType]:[])];
  if(required.some(t=>!placed.some(it=>it.t===t))) {
    const previous=placed.slice(),previousApproaches=approaches.slice();
    const lists=required.map(t=>candidates(t,t===basinType));
    placed.length=0;approaches.length=0;let attempts=0;
    const arrange=(n:number):boolean=>{
      if(n===required.length)return true;
      for(const {it} of lists[n]){
        if(++attempts>160000)return false;
        if(!fits(it))continue;
        placed.push(it);approaches.push(washroomApproach(it));
        if(arrange(n+1))return true;
        placed.pop();approaches.pop();
      }
      return false;
    };
    if(!arrange(0)){placed.splice(0,placed.length,...previous);approaches.splice(0,approaches.length,...previousApproaches);}
  }
  const stalls=Math.min(kind==='women'?7:5,Math.max(1,Math.floor(area/(kind==='women'?7:12))));
  for(let n=1;n<stalls;n++)if(!add(stallType))break;
  if(kind==='men'&&area>22)for(let n=1;n<Math.min(4,Math.floor(area/15));n++)if(!add(urinalType))break;
  if(area>35)add(basinType,true);
  // The small plaque is nonblocking and sits just inside the detected entrance.
  const plaque=aisle[Math.max(0,aisle.length-3)]??entry;
  placed.push({t:'public_wc_sign',x:plaque.x,y:plaque.y,w:.7,d:.12,tall:true,v:kind==='men'?0:kind==='women'?1:2});
  return placed;
}
