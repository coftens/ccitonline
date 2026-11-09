import type {InteriorFloor} from '@cziu/shared';
import type {VisualDecor} from '../world/wonderSceneLayout';
import {PX_PER_M} from './ground';
import {hash2} from './noise';

/** Room-local wear and contact shadows. One disposable canvas per dressed room, never a whole-floor texture. */
export function storyGround(fl:InteriorFloor,roomId:number,decor:VisualDecor[],standing:Set<string>,other:boolean){
 const room=fl.b.roomById.get(roomId),region=fl.b.plan.regions.find(r=>r.id===roomId);if(!room||!region)return null;
 const wing=fl.b.wings[region.w],[x0,y0,x1,y1]=wing.bbox(region.r),S=PX_PER_M;
 const w=Math.ceil((x1-x0)*S),h=Math.ceil((y1-y0)*S);if(w*h>700000)return null;
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d')!,img=g.createImageData(w,h);
 const workshop=fl.b.id==='sx_a',cold=decor.some(d=>d.kind==='hook'),wet=cold||decor.some(d=>d.kind==='mirror'),archive=decor.some(d=>d.kind==='missing_board'),classroom=decor.some(d=>d.kind==='class_blackboard');
 const r=region.r;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const wx=x0+(x+.5)/S,wy=y0+(y+.5)/S;if(fl.b.regionIdAt(wx,wy)!==roomId||!fl.open(wx,wy))continue;
  const u=wing.u(wx,wy),v=wing.v(wx,wy),edge=Math.min(u-r[0],r[2]-u,v-r[1],r[3]-v),n=hash2(x,y,roomId),patch=hash2(Math.floor(u*2),Math.floor(v*2),roomId),i=(y*w+x)*4;
  let alpha=0;
  // Dirt accumulates at the edges; the walking centre stays readable.
  if(edge<.55)alpha=(1-edge/.55)*(32+patch*45);
  if(workshop&&patch>.63)alpha=Math.max(alpha,18+n*24);
  if(wet&&patch>.78)alpha=Math.max(alpha,15+n*22);
  if(archive&&n>.94)alpha=Math.max(alpha,18);
  if(classroom&&n>.99)alpha=Math.max(alpha,30);
  img.data[i]=other?42:workshop?25:wet?21:45;img.data[i+1]=other?21:wet?41:38;img.data[i+2]=wet?40:27;img.data[i+3]=alpha;
 }
 g.putImageData(img,0,0);
 for(const d of decor){
  if(!standing.has(d.kind)||['poster','portrait','lecture_clock','service_light','class_blackboard','pipe_valves','ceiling_rail'].includes(d.kind))continue;
  const x=(d.at.x-x0)*S,y=(d.at.y-y0)*S,large=['tool_bench','evidence_desk','empty_place','shelf_front','mirror','gurney'].includes(d.kind),width=large?16:8;
  g.fillStyle='#0a14133d';g.beginPath();g.ellipse(x+3,y+1,width,4,0,0,Math.PI*2);g.fill();
  if(large){g.strokeStyle='#242d2540';g.lineWidth=1;for(let k=0;k<4;k++){g.beginPath();g.moveTo(x-width+4*k,y+4);g.lineTo(x-width+4*k-2,y+11+k%2*3);g.stroke();}}
 }
 // Chipped skirting, scraps and small reflective damp edges, placed deterministically.
 for(let i=0;i<Math.min(110,room.area*1.1);i++){
  const x=Math.floor(hash2(i,8,roomId)*w),y=Math.floor(hash2(i,9,roomId)*h),wx=x0+x/S,wy=y0+y/S;
  if(fl.b.regionIdAt(wx,wy)!==roomId||!fl.open(wx,wy))continue;
  const u=wing.u(wx,wy),v=wing.v(wx,wy),edge=Math.min(u-r[0],r[2]-u,v-r[1],r[3]-v);if(edge>1.1)continue;
  g.fillStyle=wet?'#9cbbb233':workshop?'#95896d55':'#b6ab8355';g.fillRect(x,y,1+i%3,1);
 }
 // Clip every shadow and scrap at the room boundary, including diagonal walls.
 const out=g.getImageData(0,0,w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(fl.b.regionIdAt(x0+(x+.5)/S,y0+(y+.5)/S)!==roomId)out.data[(y*w+x)*4+3]=0;g.putImageData(out,0,0);
 return{cv,x:x0*S,y:y0*S};
}
