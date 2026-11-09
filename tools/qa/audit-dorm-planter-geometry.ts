import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Interiors,isStudentDorm} from '@cziu/shared';
const data=JSON.parse(readFileSync('apps/client/public/campus/interiors.json','utf8')),interiors=new Interiors(data);
const samples=[];let total=0;
for(const[b,building]of interiors.buildings){
 for(let f=0;f<building.floors;f++)for(const room of building.at(f).plan.rooms)if(isStudentDorm(b,f,room))total++;
 const f=0,ib=building.at(f),room=ib.plan.rooms.find(r=>isStudentDorm(b,f,r));if(!room)continue;
 const floor=ib.floor(f),positions=[];
 for(let dx=-10;dx<=10;dx+=.5)for(let dy=-10;dy<=10;dy+=.5){
  const x=Math.round((room.x+dx)*4)/4,y=Math.round((room.y+dy)*4)/4;
  if(ib.roomAt(x,y)?.id!==room.id||floor.circleBlocked(x,y,.78))continue;
  if([[-.55,-.55],[.55,-.55],[.55,.55],[-.55,.55]].some(([a,b])=>ib.roomAt(x+a,y+b)?.id!==room.id))continue;
  positions.push({x,y});
 }
 samples.push({b,f,room:room.id,name:room.f[f][1],center:{x:room.x,y:room.y},area:room.area,items:floor.items.filter(it=>ib.roomAt(it.x,it.y)?.id===room.id).map(it=>it.t),candidateCount:positions.length,examples:positions.slice(0,3)});
}
const out=resolve('output/living-pot-contract-20261109');mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'dorm-geometry-report.json'),JSON.stringify({totalStudentRooms:total,samples,limits:['Read-only geometry; one ground-floor numeric student room per building sampled.','A 0.78m empty circle conservatively covers the 0.55m pot half-size; no post-placement connectivity or visual clearance is claimed.','No accounts or room ownership exist in this probe; potential floor points do not establish placement authorization.']},null,2));console.log(JSON.stringify({totalStudentRooms:total,samples:samples.map(s=>({b:s.b,room:s.room,candidates:s.candidateCount,center:s.center}))},null,2));
