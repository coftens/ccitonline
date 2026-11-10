import {FARM_AREA,FARM_TRELLIS_HALF,farmCellCenter,farmCellSpace,farmLiveTrellis,farmSpaceWithDebris,type FarmView} from './farming';
import {farmHarvesterDoor} from './farmHarvester';
import {farmTruffleDoor} from './farmTruffleForaging';
import {FARM_GREENHOUSE,FARM_GREENHOUSE_AREA} from './farmProgression';
import {FARM_POT_RULES} from './farmPots';
import {FARM_TEA_RULES} from './farmTea';
import {PLAYER_RADIUS,type Blocker} from './movement';
import {farmDecorationRects,type FarmDecorationRect} from './farmDecorations';

export type FarmPlacementSnapshot=Pick<FarmView,'plots'>&Partial<Pick<FarmView,'space'|'tools'|'restoration'|'devices'|'facilities'|'debris'|'trees'|'pots'|'tea'|'giants'|'woodTrees'|'decorations'|'flooring'|'truffleAppearance'|'harvesterAppearance'>>;
type Point={x:number;y:number};
type Rect={x:number;y:number;hx:number;hy:number};
type Bounds={left:number;right:number;top:number;bottom:number};
interface SceneBlocker extends Blocker {segmentFree(from:Point,to:Point,radius?:number):boolean;cropInteractionFree(from:Point,to:Point):boolean;signature:string;walkAreas:Bounds[];solids:Bounds[]}
const bucket=(x:number,y:number)=>x*2048+y;
const reserved=(v:FarmPlacementSnapshot)=>!!(v.restoration??v.tools?.restoration)?.reserved;

/** Shared exact existing root shapes. Occupying a device cell does not turn old sprinklers into walls. */
export function farmSceneBlocker(view:FarmPlacementSnapshot,options:{gatesOpen?:boolean}={}):SceneBlocker{
  const space=view.space??'field',rects:Rect[]=[],bins=new Map<number,Rect[]>(),fenceRects=new Set<Rect>();
  const addRect=(rect:FarmDecorationRect)=>{const{x:cx,y:cy,hx,hy}=rect;rects.push(rect);for(let x=Math.floor((cx-hx)/2);x<=Math.floor((cx+hx)/2);x++)for(let y=Math.floor((cy-hy)/2);y<=Math.floor((cy+hy)/2);y++){const key=bucket(x,y),list=bins.get(key);if(list)list.push(rect);else bins.set(key,[rect]);}};
  const add=(p:{c:number;r:number},hx:number,hy=hx)=>{if(farmCellSpace(p.c,p.r)===space)addRect({...farmCellCenter(p.c,p.r),hx,hy});};
  for(const d of view.decorations??[])if(farmCellSpace(d.c,d.r)===space)for(const rect of farmDecorationRects(d,view.decorations??[],options)){addRect(rect);if(d.kind==='gate'||d.kind.startsWith('fence_'))fenceRects.add(rect);}
  for(const p of view.plots)if(farmLiveTrellis(p))add(p,FARM_TRELLIS_HALF);
  for(const p of view.facilities??[])if(p.kind==='harvester_hut'){if(farmCellSpace(p.c,p.r)===space){const a=farmCellCenter(p.c,p.r);addRect({x:a.x+2,y:a.y+1,hx:3,hy:2});}}else if(p.kind==='truffle_shelter'){if(farmCellSpace(p.c,p.r)===space){const a=farmCellCenter(p.c,p.r);addRect({x:a.x+1,y:a.y+1,hx:2,hy:2});}}else add(p,.65,.4);
  for(const p of view.trees??[])add(p,.45,.28);
  for(const p of view.woodTrees??[])add(p,.45,.28);
  for(const p of view.pots??[])add(p,FARM_POT_RULES.half);
  for(const p of view.tea??[])if(!p.potId)add(p,FARM_TEA_RULES.half);
  if(space==='field')for(const p of view.giants??[])add({c:p.c+1,r:p.r+1},3);
  for(const p of view.debris??[])if(p.kind!=='weed'){const half=p.kind==='boulder'||p.kind==='stump'?.68:.38;add(p,half,half*.6);}
  const base=farmSpaceWithDebris([],[],space,!!view.tools?.greenhouseOwned,[],reserved(view));
  const inset=(left:number,top:number,right:number,bottom:number):Bounds=>({left:left+PLAYER_RADIUS,top:top+PLAYER_RADIUS,right:right-PLAYER_RADIUS,bottom:bottom-PLAYER_RADIUS});
  const expand=(left:number,top:number,right:number,bottom:number):Bounds=>({left:left-PLAYER_RADIUS,top:top-PLAYER_RADIUS,right:right+PLAYER_RADIUS,bottom:bottom+PLAYER_RADIUS});
  const walkAreas=space==='field'?[inset(128,110,316,210),inset(226,208,236,214.5)]:[inset(322,104,358,136)];
  const solids=rects.map(r=>expand(r.x-r.hx,r.y-r.hy,r.x+r.hx,r.y+r.hy)),fixtures:Rect[]=[];
  if(space==='field'&&(view.tools?.greenhouseOwned||reserved(view)))fixtures.push({x:303,y:200,hx:7,hy:6});
  if(space==='greenhouse')fixtures.push({x:340,y:104.6,hx:4,hy:.6});
  solids.push(...fixtures.map(r=>expand(r.x-r.hx,r.y-r.hy,r.x+r.hx,r.y+r.hy)));
  const nearby=(x0:number,y0:number,x1:number,y1:number,radius:number,hit:(r:Rect)=>boolean)=>{
    const pad=radius;
    for(let x=Math.floor((Math.min(x0,x1)-pad)/2);x<=Math.floor((Math.max(x0,x1)+pad)/2);x++)for(let y=Math.floor((Math.min(y0,y1)-pad)/2);y<=Math.floor((Math.max(y0,y1)+pad)/2);y++){
      const list=bins.get(bucket(x,y));if(list)for(const rect of list)if(hit(rect))return true;
    }return false;
  };
  const intersection=(from:Point,to:Point,rect:Rect,radius:number):[number,number]|null=>{
    // Open intervals preserve the legacy collision rule: touching a root edge is allowed.
    let enter=0,leave=1;
    for(const[origin,delta,min,max]of [[from.x,to.x-from.x,rect.x-rect.hx-radius,rect.x+rect.hx+radius],[from.y,to.y-from.y,rect.y-rect.hy-radius,rect.y+rect.hy+radius]]){
      if(Math.abs(delta)<1e-10){if(origin<=min||origin>=max)return null;continue;}
      const a=(min-origin)/delta,b=(max-origin)/delta;enter=Math.max(enter,Math.min(a,b));leave=Math.min(leave,Math.max(a,b));if(enter>=leave)return null;
    }return leave>0&&enter<1?[enter,leave]:null;
  };
  const intersects=(from:Point,to:Point,rect:Rect,radius:number)=>intersection(from,to,rect,radius)!==null;
  const inside=(x:number,y:number)=>space==='field'?(x>=128&&x<=316&&y>=110&&y<=210)||(x>=226&&x<=236&&y>=208&&y<=214.5):x>=322&&x<=358&&y>=104&&y<=136;
  const withinBoundary=(from:Point,to:Point,radius:number)=>{
    // Boundary membership only changes at an axis edge. Check all intervals for all four foot corners.
    const xs=space==='field'?[128,316,226,236]:[322,358],ys=space==='field'?[110,210,208,214.5]:[104,136];
    for(const[ox,oy]of [[-radius,-radius],[radius,-radius],[-radius,radius],[radius,radius]]){
      const a={x:from.x+ox,y:from.y+oy},dx=to.x-from.x,dy=to.y-from.y,ts=[0,1];
      if(dx)for(const x of xs){const t=(x-a.x)/dx;if(t>0&&t<1)ts.push(t);}
      if(dy)for(const y of ys){const t=(y-a.y)/dy;if(t>0&&t<1)ts.push(t);}
      ts.sort((a,b)=>a-b);for(let i=0;i<ts.length;i++){const t=ts[i];if(!inside(a.x+dx*t,a.y+dy*t))return false;if(i){const mid=(ts[i-1]+t)/2;if(!inside(a.x+dx*mid,a.y+dy*mid))return false;}}
    }return true;
  };
  return {walkAreas,solids,
    signature:JSON.stringify([space,!!view.tools?.greenhouseOwned,reserved(view),rects.map(r=>[r.x,r.y,r.hx,r.hy]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3])]),
    circleBlocked(x,y,radius){return base.circleBlocked(x,y,radius)||nearby(x,y,x,y,radius,r=>Math.abs(x-r.x)<r.hx+radius&&Math.abs(y-r.y)<r.hy+radius);},
    segmentFree(from,to,radius=PLAYER_RADIUS){
      if(!Number.isFinite(from.x+from.y+to.x+to.y+radius))return false;
      if(!withinBoundary(from,to,radius)||fixtures.some(r=>intersects(from,to,r,radius)))return false;
      return !nearby(from.x,from.y,to.x,to.y,radius,r=>intersects(from,to,r,radius));
    },
    cropInteractionFree(from,to){
      if(!withinBoundary(from,to,0)||fixtures.some(r=>intersects(from,to,r,0)))return false;
      const crossings:[number,number][]=[],seen=new Set<Rect>();let solid=false;
      nearby(from.x,from.y,to.x,to.y,0,r=>{if(seen.has(r))return false;seen.add(r);const span=intersection(from,to,r,0);if(span){if(fenceRects.has(r))crossings.push(span);else solid=true;}return false;});
      if(solid)return false;crossings.sort((a,b)=>a[0]-b[0]);let groups=0,start=-1,end=-1,maxSpan=0;
      for(const[a,b]of crossings){if(a>end+1e-8){groups++;start=a;}end=Math.max(end,b);maxSpan=Math.max(maxSpan,end-start);}
      // A single thin rail/post can be reached over. Adjacent joined fences must not become one long transparent obstacle.
      return groups<=1&&maxSpan*Math.hypot(to.x-from.x,to.y-from.y)<=.5;
    },
  };
}

/** Exact rectangular free bands retain narrow passages that fixed grid centres can miss. */
class Navigation {
  private readonly cells:{box:Bounds;point:Point;edges:{to:number;portal:Point;left:number;right:number}[]}[]=[];
  private readonly bands:{top:number;bottom:number;ids:number[]}[]=[];
  private reached:Uint8Array|null=null;
  constructor(readonly block:SceneBlocker,private readonly space:'field'|'greenhouse'){
    const epsilon=1e-8,areas=block.walkAreas,low=Math.min(...areas.map(r=>r.top)),high=Math.max(...areas.map(r=>r.bottom));
    const ys=[...new Set([...areas,...block.solids].flatMap(r=>[r.top,r.bottom]).filter(y=>y>=low&&y<=high).map(y=>Math.round(y*1e8)/1e8))].sort((a,b)=>a-b);
    for(let n=1;n<ys.length;n++){
      const top=ys[n-1],bottom=ys[n],mid=(top+bottom)/2;if(bottom-top<epsilon)continue;
      const allowed=areas.filter(r=>r.top<=mid&&r.bottom>=mid).map(r=>[r.left,r.right] as [number,number]).sort((a,b)=>a[0]-b[0]);
      const merged:[number,number][]=[];for(const pair of allowed){const last=merged[merged.length-1];if(last&&pair[0]<=last[1]+epsilon)last[1]=Math.max(last[1],pair[1]);else merged.push([...pair]);}
      const obstacles=block.solids.filter(r=>r.top<mid&&r.bottom>mid).map(r=>[r.left,r.right] as [number,number]).sort((a,b)=>a[0]-b[0]);
      const free:[number,number][]=[];
      for(const [left,right]of merged){let at=left;for(const[l,r]of obstacles){if(r<=at||l>=right)continue;if(l>at+epsilon)free.push([at,Math.min(l,right)]);at=Math.max(at,r);if(at>=right)break;}if(at<right-epsilon)free.push([at,right]);}
      const band={top,bottom,ids:[] as number[]};
      for(const[left,right]of free){const point={x:(left+right)/2,y:mid};if(block.circleBlocked(point.x,point.y,PLAYER_RADIUS))continue;band.ids.push(this.cells.length);this.cells.push({box:{left,right,top,bottom},point,edges:[]});}
      const previous=this.bands[this.bands.length-1];
      if(previous&&Math.abs(previous.bottom-top)<epsilon){let a=0,b=0;while(a<previous.ids.length&&b<band.ids.length){
        const from=previous.ids[a],to=band.ids[b],A=this.cells[from],B=this.cells[to],left=Math.max(A.box.left,B.box.left),right=Math.min(A.box.right,B.box.right);
        if(right-left>epsilon){const portal={x:(left+right)/2,y:top};if(block.segmentFree(A.point,portal)&&block.segmentFree(portal,B.point)){A.edges.push({to,portal,left,right});B.edges.push({to:from,portal,left,right});}}
        if(A.box.right<B.box.right)a++;else b++;
      }}
      this.bands.push(band);
    }
  }
  private connections(p:Point):number[]{
    if(this.block.circleBlocked(p.x,p.y,PLAYER_RADIUS))return [];
    let lo=0,hi=this.bands.length;while(lo<hi){const mid=(lo+hi)>>1;if(this.bands[mid].bottom<p.y-1e-8)lo=mid+1;else hi=mid;}
    const out:number[]=[];
    for(let b=lo;b<this.bands.length&&this.bands[b].top<=p.y+1e-8;b++)for(const id of this.bands[b].ids){const cell=this.cells[id];if(p.x>=cell.box.left-1e-8&&p.x<=cell.box.right+1e-8&&this.block.segmentFree(p,cell.point))out.push(id);}
    return out;
  }
  private flood(){
    const reached=new Uint8Array(this.cells.length),queue:number[]=[];
    for(const id of this.connections(this.space==='field'?FARM_AREA.gate:FARM_GREENHOUSE_AREA.exit)){reached[id]=1;queue.push(id);}
    for(let n=0;n<queue.length;n++)for(const edge of this.cells[queue[n]].edges)if(!reached[edge.to]){reached[edge.to]=1;queue.push(edge.to);}return this.reached=reached;
  }
  reachable(p:Point){const reached=this.reached??this.flood();return this.connections(p).some(id=>reached[id]);}
  route(from:Point,to:Point):[number,number][]|null{
    if(this.block.circleBlocked(to.x,to.y,PLAYER_RADIUS))return null;
    if(this.block.segmentFree(from,to))return [[from.x,from.y],[to.x,to.y]];
    const starts=this.connections(from),ends=new Set(this.connections(to));if(!starts.length||!ends.size)return null;
    // A region hop is not a walking distance: a single wide west band may be hundreds of metres away.
    // Search explicit portal points by physical length, retaining each ingress separately within a free band.
    const nodes:{point:Point;cells:number[]}[]=[{point:from,cells:starts},{point:to,cells:[...ends]}],byCell:number[][]=this.cells.map(()=>[]);
    for(let id=0;id<this.cells.length;id++)for(const edge of this.cells[id].edges)if(id<edge.to){const pad=Math.min(.08,(edge.right-edge.left)/4);nodes.push({point:{x:Math.max(edge.left+pad,Math.min(edge.right-pad,(from.x+to.x)/2)),y:edge.portal.y},cells:[id,edge.to]});}
    nodes.forEach((node,id)=>{for(const cell of node.cells)byCell[cell].push(id);});
    const distance=new Float64Array(nodes.length);distance.fill(Infinity);distance[0]=0;const parent=new Int32Array(nodes.length);parent.fill(-1);
    const heap:{id:number;cost:number;score:number}[]=[],push=(entry:{id:number;cost:number;score:number})=>{let n=heap.length;heap.push(entry);while(n){const p=(n-1)>>1;if(heap[p].score<=entry.score)break;heap[n]=heap[p];n=p;}heap[n]=entry;};
    const pop=()=>{const first=heap[0],last=heap.pop()!;if(heap.length){let n=0;while(n*2+1<heap.length){let child=n*2+1;if(child+1<heap.length&&heap[child+1].score<heap[child].score)child++;if(heap[child].score>=last.score)break;heap[n]=heap[child];n=child;}heap[n]=last;}return first;};
    push({id:0,cost:0,score:Math.hypot(to.x-from.x,to.y-from.y)});let found=false;
    while(heap.length){const current=pop();if(current.cost>distance[current.id]+1e-8)continue;if(current.id===1){found=true;break;}const node=nodes[current.id];
      for(const cell of node.cells)for(const next of byCell[cell]){if(next===current.id)continue;const point=nodes[next].point,cost=current.cost+Math.hypot(point.x-node.point.x,point.y-node.point.y);if(cost>=distance[next]-1e-8||!this.block.segmentFree(node.point,point))continue;distance[next]=cost;parent[next]=current.id;push({id:next,cost,score:cost+Math.hypot(to.x-point.x,to.y-point.y)});}
    }
    if(!found)return null;const points:Point[]=[];for(let id=1;id!==-1;id=parent[id])points.push(nodes[id].point);points.reverse();
    const out:[number,number][]=[[from.x,from.y]];for(let i=0;i<points.length-1;){let next=points.length-1;while(next>i+1&&!this.block.segmentFree(points[i],points[next]))next--;if(!this.block.segmentFree(points[i],points[next]))return null;out.push([points[next].x,points[next].y]);i=next;}return out;
  }
}
const navigationCache=new Map<string,Navigation>();
function navigation(view:FarmPlacementSnapshot,block=farmSceneBlocker(view)){
  let cached=navigationCache.get(block.signature);if(!cached){cached=new Navigation(block,view.space??'field');navigationCache.set(block.signature,cached);while(navigationCache.size>4)navigationCache.delete(navigationCache.keys().next().value!);}return cached;
}
export const farmSceneRoute=(view:FarmPlacementSnapshot,from:Point,to:Point)=>navigation(view).route(from,to);

type Target={id:string;at:Point;distance:number;name:string;crop?:boolean};
function targets(view:FarmPlacementSnapshot):Target[]{
  const out:Target[]=[],space=view.space??'field';
  const add=(id:string,p:{c:number;r:number},distance:number,name:string)=>{if(farmCellSpace(p.c,p.r)===space)out.push({id,at:farmCellCenter(p.c,p.r),distance,name});};
  for(const p of view.plots)if(farmLiveTrellis(p))add(`plot:${p.c},${p.r}`,p,2,'棚架');else if(p.crop&&farmCellSpace(p.c,p.r)===space)out.push({id:`plot:${p.c},${p.r}`,at:farmCellCenter(p.c,p.r),distance:4.5,name:'作物',crop:true});
  for(const p of view.pots??[])add(`pot:${p.id}`,p,1,'花盆');
  for(const p of view.tea??[])if(!p.potId)add(`tea:${p.id}`,p,1.5,'茶丛');
  for(const p of view.facilities??[])if(p.kind==='harvester_hut'&&space==='field')out.push({id:'facility:'+p.id,at:farmHarvesterDoor(p.c,p.r),distance:.3,name:'收获小站入口'});else if(p.kind==='truffle_shelter'&&space==='field')out.push({id:`facility:${p.id}`,at:farmTruffleDoor(p.c,p.r),distance:.3,name:'采菌小棚入口'});else add(`facility:${p.id}`,p,1.5,'设施');
  for(const p of view.trees??[])add(`tree:${p.id}`,p,1.5,'果树');
  for(const p of view.woodTrees??[])add(`wood:${p.id}`,p,1.5,'育林树');
  for(const p of view.devices??[])add(`device:${p.id}`,p,1.5,'设备');
  for(const p of view.decorations??[])add(`decoration:${p.id}`,p,1.5,p.kind==='gate'?'园门':p.kind.startsWith('lamp_')?'庭院灯':'围栏');
  for(const p of view.giants??[])add(`giant:${p.id}`,{c:p.c+1,r:p.r+1},3.5,'巨型作物');
  return out;
}
const targetReachable=(target:Target,nav:Navigation)=>{
  if(target.crop){if(nav.reachable(target.at))return true;for(const distance of [1.5,3,4.5])for(let n=0;n<8;n++){const angle=n*Math.PI/4,point={x:target.at.x+Math.cos(angle)*distance,y:target.at.y+Math.sin(angle)*distance};if(nav.reachable(point)&&nav.block.cropInteractionFree(point,target.at))return true;}return false;}
  return [[0,1],[1,0],[0,-1],[-1,0]].some(([dx,dy])=>nav.reachable({x:target.at.x+dx*target.distance,y:target.at.y+dy*target.distance}));
};

/** Only a proposed mutation invokes this. Existing disconnected layouts remain recoverable. */
export function farmPlacementProblem(before:FarmPlacementSnapshot,after:FarmPlacementSnapshot,occupants:readonly Point[]):string|null{
  if((before.space??'field')!==(after.space??'field'))return '只能在当前空间内调整摆放';
  const oldActual=farmSceneBlocker(before),newActual=farmSceneBlocker(after),oldTargets=new Map(targets(before).map(t=>[t.id,t])),newTargets=targets(after);
  const pig=before.truffleAppearance?.pig;if((before.space??'field')==='field'&&pig&&newActual.circleBlocked(pig.x,pig.y,PLAYER_RADIUS)&&!oldActual.circleBlocked(pig.x,pig.y,PLAYER_RADIUS))return '伙伴正在这里，请等它走开再摆放实体物品';
  for(const h of before.harvesterAppearance??[])for(const w of h.helpers)if(w.phase!=='idle'&&newActual.circleBlocked(w.x,w.y,PLAYER_RADIUS)&&!oldActual.circleBlocked(w.x,w.y,PLAYER_RADIUS))return '收获助手正在这里，请等它走开再摆放';
  for(const p of occupants)if(newActual.circleBlocked(p.x,p.y,PLAYER_RADIUS)&&!oldActual.circleBlocked(p.x,p.y,PLAYER_RADIUS))return '这格有人站着，请移开后再摆放';
  // Every admitted visitor can open gates. Safe escape uses open gates; actual movement never does.
  const oldBlock=farmSceneBlocker(before,{gatesOpen:true}),newBlock=farmSceneBlocker(after,{gatesOpen:true});
  const changed=newTargets.filter(t=>{const old=oldTargets.get(t.id);return !old||old.at.x!==t.at.x||old.at.y!==t.at.y;});
  if(oldBlock.signature===newBlock.signature&&!changed.length)return null;
  const next=navigation(after,newBlock);let old:Navigation|undefined;const previous=()=>old??=navigation(before,oldBlock);
  for(const h of before.harvesterAppearance??[])for(const w of h.helpers)if(w.phase!=='idle'&&newActual.circleBlocked(w.x,w.y,PLAYER_RADIUS)&&!oldActual.circleBlocked(w.x,w.y,PLAYER_RADIUS))return '收获助手正在这里，请等它走开再摆放';
  for(const p of occupants)if(!next.reachable(p)&&previous().reachable(p))return '这里会堵住回入口的路，请留出通道';
  const services:Point[]=(after.space??'field')==='field'?[FARM_AREA.arrival,...(after.tools?.greenhouseOwned||reserved(after)?[FARM_GREENHOUSE.door]:[])]:[FARM_GREENHOUSE_AREA.arrival,{x:FARM_GREENHOUSE_AREA.trough.x,y:FARM_GREENHOUSE_AREA.trough.y+2}];
  for(const p of services)if(!next.reachable(p)&&previous().reachable(p))return '这里会挡住入口、温室或水槽的通道';
  // New or moved targets are checked first; pre-existing bad arrangements are not retroactively deleted.
  const changedIds=new Set(changed.map(t=>t.id));
  for(const t of [...changed,...newTargets.filter(t=>!changedIds.has(t.id))]){
    if(targetReachable(t,next))continue;const previousTarget=oldTargets.get(t.id);
    if(!previousTarget||changedIds.has(t.id)||targetReachable(previousTarget,previous()))return `${t.name}旁要留出能走到的${t.name==='棚架'?'采摘':'操作'}通道，请换个位置`;
  }
  return null;
}
