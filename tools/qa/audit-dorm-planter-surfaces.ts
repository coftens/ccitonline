/** Read-only surface inventory for the approved private dorm planter corner; not a placement catalogue. */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {Interiors,isStudentDorm,floorRoute} from '@cziu/shared';
const interiors=new Interiors(JSON.parse(readFileSync('apps/client/public/campus/interiors.json','utf8'))),samples:unknown[]=[],counts=new Map<string,number>();
let rooms=0,twoSurfaces=0,missing=0;
for(const[b,building]of interiors.buildings){
 if(!b.startsWith('dorm_'))continue;
 let sampled=false;
 for(let f=0;f<building.floors;f++){
  const layout=building.at(f),floor=building.floor(f);
  for(const room of layout.plan.rooms){
   if(!isStudentDorm(b,f,room))continue;rooms++;
   const furniture=floor.items.filter(i=>layout.roomAt(i.x,i.y)?.id===room.id),desks=furniture.filter(i=>i.t==='dorm_desk').sort((a,z)=>a.y-z.y||a.x-z.x);
   for(const item of furniture)counts.set(item.t,(counts.get(item.t)??0)+1);
   if(desks.length>=2)twoSurfaces++;else missing++;
   if(sampled||desks.length<2)continue;sampled=true;
   const start=floor.nearestFree(room.x,room.y,.3,3),anchors=desks.slice(0,2).map((desk,index)=>{
    const use=floor.nearestFree(desk.x,desk.y,.3,2),route=start&&use?floorRoute(floor,start,[use]):null;
    return{candidate:index,desk:{x:desk.x,y:desk.y,w:desk.w,d:desk.d,v:desk.v},use,reachable:!!route&&!!use&&layout.roomAt(use.x,use.y)?.id===room.id,routePoints:route?.length??0};
   });
   samples.push({b,f,room:room.id,displayName:room.f[Math.min(f,room.f.length-1)][1],center:{x:room.x,y:room.y},furniture:furniture.map(i=>({t:i.t,x:i.x,y:i.y,w:i.w,d:i.d})),anchors});
  }
 }
}
const out='output/dorm-planter-surfaces-20261109';mkdirSync(out,{recursive:true});writeFileSync(out+'/report.json',JSON.stringify({rooms,twoSurfaces,missing,furnitureCounts:Object.fromEntries(counts),samples,limits:['Read-only furniture inventory of every numeric student dorm; only one room per building has a sampled walking route.','Desk anchors are candidates, not enabled production placements. Pixel pot footprint, light, window/bed overlap and all-room access still need review.','Personal garden ownership has not been implemented; room numbers and roommate relationships confer no authority.']},null,2));
console.log(JSON.stringify({rooms,twoSurfaces,missing,furnitureCounts:Object.fromEntries(counts),samples:samples.length},null,2));
