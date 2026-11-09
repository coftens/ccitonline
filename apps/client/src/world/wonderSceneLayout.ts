import {roomFrame,type InteriorFloor,type WRunView} from '@cziu/shared';

export type WonderTheme='mirror'|'cold'|'archive'|'classroom'|'workshop'|'gallery'|'campus';
export type VisualDecor=WRunView['decor'][number]&{face?:number};
export function wonderTheme(fl:InteriorFloor,decor:WRunView['decor'],other=false):WonderTheme {
  const kinds=new Set(decor.filter(d=>d.at.b===fl.b.id&&d.at.f===fl.f).map(d=>d.kind));
  if(kinds.has('mirror'))return 'mirror';
  if(kinds.has('hook'))return 'cold';
  if(decor.some(d=>d.at.b===fl.b.id&&d.at.f===fl.f&&d.id==='d_404'))return 'archive';
  if(fl.b.id==='sx_a')return 'workshop';
  if(kinds.has('portrait'))return 'gallery';
  return other||kinds.has('lecture_clock')?'classroom':'campus';
}

/** Stage narrow rooms along their real local axes, keeping the reveal legible from the entry. */
export function composeWonderRoom(fl:InteriorFloor,list:VisualDecor[]):VisualDecor[] {
 let out=[...list];
 for(const anchor of list.filter(d=>['mirror','frost_unit','missing_board'].includes(d.kind))){
  const room=fl.b.roomAt(anchor.at.x,anchor.at.y),rg=room&&fl.b.plan.regions.find(r=>r.id===room.id);if(!rg)continue;
  const F=roomFrame(fl.b,rg),origin=F.at(0,0),pu=F.at(1,0),pv=F.at(0,1),faceU=Math.atan2(pu[1]-origin[1],pu[0]-origin[0]),faceV=Math.atan2(pv[1]-origin[1],pv[0]-origin[0]);
  let shelf=0,poster=0,wrap=0;
  const place=(d:VisualDecor,u:number,v:number,face?:number):VisualDecor=>{
   const [x,y]=F.at(u,v);return fl.b.regionIdAt(x,y)===room!.id&&fl.open(x,y)?{...d,at:{...d.at,x,y},face}:d;
  };
  out=out.map(d=>{
   if(fl.b.regionIdAt(d.at.x,d.at.y)!==room!.id)return d;
   if(anchor.kind==='mirror'){
    if(d.kind==='mirror')return place(d,F.W*.5,Math.min(2.35,F.D*.23),faceV);
    if(d.kind==='closed_cubicle')return place(d,F.W-.38,.7,faceU+Math.PI);
    if(d.kind==='service_light')return place(d,F.W*.5,Math.min(2.35,F.D*.23),faceV);
    if(d.kind==='floor_drain')return place(d,F.W*.6,F.D*.42);
   }else if(anchor.kind==='missing_board'){
    if(d.kind==='missing_board')return place(d,F.W*.5,2.25,faceV);
    if(d.kind==='shelf_front')return shelf++===0?place(d,.3,3.9,faceU):place(d,F.W-.3,8.7,faceU+Math.PI);
    if(d.kind==='evidence_desk')return place(d,F.W-.85,4.5);
    if(d.kind==='archive_boxes')return place(d,.7,9.2);
    if(d.kind==='poster')return poster++%2?place(d,F.W-.3,3.1+poster*.7,faceU+Math.PI):place(d,.3,5.1+poster*.7,faceU);
    if(d.kind==='doll')return place(d,.6,2.6);
    if(d.kind==='candle')return place(d,F.W-.65,3.0);
   }else{
    if(d.kind==='frost_unit')return place(d,F.W*.5,.35,faceV);
    if(d.kind==='hanging_wrap')return wrap++?place(d,F.W*.5+1.0,1.1):place(d,F.W*.5-1.15,.75);
    if(d.id==='d_hook1')return place(d,1.1,1.25);
    if(d.id==='d_hook2')return place(d,F.W-1.1,1.8);
    if(d.kind==='pipe_valves')return place(d,F.W-.35,3.1,faceU+Math.PI);
    if(d.kind==='bodybag')return place(d,F.W-.9,F.D-1.1);
    if(d.id==='d_cold')return place(d,F.W*.5,2.15);
   }
   return d;
  });
  if(anchor.kind==='frost_unit')out.push(place({id:'visual_cold_rail',kind:'ceiling_rail',at:{...anchor.at}},F.W*.5,1.1,faceV));
 }
 return out.filter(d=>!(d.kind==='service_light'&&out.some(m=>m.kind==='mirror'&&fl.b.regionIdAt(m.at.x,m.at.y)===fl.b.regionIdAt(d.at.x,d.at.y))));
}

/** A standing prop is attached to usable floor beside a wall, never left floating at the interaction point. */
export function visualDecor(fl:InteriorFloor,d:WRunView['decor'][number],occupied:{x:number;y:number}[]=[]):VisualDecor {
  if(d.kind==='class_blackboard'){
    const room=fl.b.roomAt(d.at.x,d.at.y);if(room){const lectern=fl.items.find(i=>i.t==='lectern'&&fl.b.regionIdAt(i.x,i.y)===room.id);if(lectern){const at={...d.at,x:lectern.x,y:lectern.y-1.25};if(fl.b.regionIdAt(at.x,at.y)===room.id&&fl.open(at.x,at.y))return {...d,at};}}
  }
  if(!['mirror','portrait','missing_board','frost_unit','lecture_clock','roster_board','poster','shelf_front','closed_cubicle','class_blackboard','pipe_valves'].includes(d.kind))return d;
  const room=fl.b.roomAt(d.at.x,d.at.y);if(!room)return d;
  const rg=fl.b.plan.regions.find(r=>r.id===room.id);if(!rg)return d;
  const [x0,y0,x1,y1]=fl.b.wings[rg.w].bbox(rg.r),choices:{x:number;y:number;face:number;score:number}[]=[];
  for(let y=y0+.25;y<y1;y+=.25)for(let x=x0+.25;x<x1;x+=.25){
    if(fl.b.regionIdAt(x,y)!==room.id||!fl.open(x,y))continue;
    if(occupied.some(p=>Math.hypot(x-p.x,y-p.y)<1.35))continue;
    const dx=room.x-x,dy=room.y-y,dist=Math.hypot(dx,dy);if(dist<1.4)continue;
    const wing=fl.b.wings[rg.w];
    const normal=[{x:wing.c,y:wing.s},{x:-wing.c,y:-wing.s},{x:-wing.s,y:wing.c},{x:wing.s,y:-wing.c}]
      .filter(n=>dx*n.x+dy*n.y>0&&!fl.open(x-n.x*.6,y-n.y*.6))
      .sort((a,b)=>(dx*b.x+dy*b.y)-(dx*a.x+dy*a.y))[0];
    if(!normal)continue;
    const nx=normal.x,ny=normal.y;
    const halfWidth=d.kind==='mirror'?.82:d.kind==='missing_board'?.95:d.kind==='shelf_front'?.9:d.kind==='closed_cubicle'?.66:d.kind==='class_blackboard'?1.05:.45;
    if([-1,1].some(sign=>fl.b.regionIdAt(x+nx*.12-ny*halfWidth*sign,y+ny*.12+nx*halfWidth*sign)!==room.id))continue;
    if(fl.open(x-nx*.6,y-ny*.6))continue;
    // Keep a clear foreground for viewing; preserve the central story interaction radius.
    const vx=x+nx*1.3,vy=y+ny*1.3;
    if(fl.b.regionIdAt(vx,vy)!==room.id||fl.circleBlocked(vx,vy,.3))continue;
    const aim=d.kind==='missing_board'?3.0:d.kind==='frost_unit'?3.1:2.1;
    const facing=1-(dx*nx+dy*ny)/dist;
    choices.push({x,y,face:Math.atan2(ny,nx),score:Math.abs(dist-aim)+Math.abs(x-room.x)*.12+Math.hypot(x-d.at.x,y-d.at.y)*.06+facing*8});
  }
  choices.sort((a,b)=>a.score-b.score);const p=choices[0];
  return p?{...d,at:{...d.at,x:p.x,y:p.y},face:p.face}:d;
}

/** Match props to the established 16 px/m campus instead of importing front-view sizes unscaled. */
export function decorScale(kind:string):number {
  return ({class_blackboard:.55,tool_bench:.55,archive_boxes:.55,pipe_valves:.42,fourth_meal:.6,doll:.24,lecture_clock:.36,service_light:.46,empty_place:.42,evidence_desk:.46,missing_board:.5,roster_board:.36,
    mirror:.48,portrait:.65,hanging_wrap:.4,frost_unit:.55,shelf_front:.5,closed_cubicle:.48,ceiling_rail:.75,
    hook:.65,poster:.45,note:.65,papers:.7,glass:.65,handprints:.55,cobweb:.6,blood_pool:.65,blood_trail:.7,figure:.6,
    severed_cable:.45,chalk_body:.6,bodybag:.7,burnt_door:.65,torso:.65,gurney:.65} as Record<string,number>)[kind]??1;
}

/** Art-only transformations: keep the server's IDs, clues and interaction locations intact. */
export function stageWonderDecor(fl:InteriorFloor,list:VisualDecor[]):VisualDecor[]{
 const out=list.map(d=>({...d,kind:d.id==='d_board'?'class_blackboard':d.kind==='evidence_desk'&&fl.b.id==='sx_a'?'tool_bench':d.kind==='tray_rot'?'fourth_meal':d.kind}));
 const anchors=list.filter(d=>d.kind==='frost_unit'||d.kind==='missing_board');
 for(const a of anchors){
  const room=fl.b.roomAt(a.at.x,a.at.y);if(!room)continue;
  const kind=a.kind==='frost_unit'?'pipe_valves':'archive_boxes';
  const candidates:{x:number;y:number;score:number}[]=[];
  for(let y=room.y-5;y<room.y+5;y+=.4)for(let x=room.x-5;x<room.x+5;x+=.4){
   if(fl.b.regionIdAt(x,y)!==room.id||fl.circleBlocked(x,y,.35)||out.some(d=>Math.hypot(x-d.at.x,y-d.at.y)<1.15))continue;
   candidates.push({x,y,score:Math.abs(Math.hypot(x-room.x,y-room.y)-3)+Math.abs(y-a.at.y)*.2});
  }
  candidates.sort((a,b)=>a.score-b.score);const point=candidates[0];
  if(point)out.push({id:'visual_'+kind,kind,at:{...a.at,x:point.x,y:point.y}});
 }
 return out;
}
