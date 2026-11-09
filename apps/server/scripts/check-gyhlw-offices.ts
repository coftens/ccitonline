import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { Interiors, PLAYER_RADIUS, type Item, type InteriorsData } from '@cziu/shared';
import { seatsOf } from '../../client/src/world/Seats';

const data=JSON.parse(readFileSync('apps/client/public/campus/interiors.json','utf8')) as InteriorsData;
const building=new Interiors(data).get('gyhlw')!;
const failures:string[]=[],floors:unknown[]=[];
for(let f=0;f<building.floors;f++){
 const fl=building.floor(f),b=fl.b,p=b.plan,q=b.res,{W,H}=b.cells;
 const free=new Uint8Array(W*H),seen=new Uint8Array(W*H),queue=new Int32Array(W*H);
 for(let j=0;j<H;j++)for(let i=0;i<W;i++)free[j*W+i]=+!fl.circleBlocked(p.x0+(i+.5)*q,p.y0+(j+.5)*q,PLAYER_RADIUS);
 const at=(x:number,y:number)=>Math.floor((y-p.y0)/q)*W+Math.floor((x-p.x0)/q);
 const spawn=b.liftDoor(p.stairs.find(s=>s.lift)!)!;let head=0,tail=0;queue[tail++]=at(spawn.x,spawn.y);seen[queue[0]]=1;
 while(head<tail){const k=queue[head++],i=k%W;for(const n of [i?k-1:-1,i<W-1?k+1:-1,k-W,k+W])if(n>=0&&n<free.length&&free[n]&&!seen[n]){seen[n]=1;queue[tail++]=n;}}
 const desks=fl.items.filter(it=>['office_desk_e','pc_e','stool_e'].includes(it.t));
 let accessible=0;
 for(const it of desks){
  const seat=seatsOf(it)[0];assert(seat);assert.equal(seat.facing,'right');
  if(!fl.open(seat.x,seat.y))failures.push(`${f+1}F ${it.t} ${it.x},${it.y}: seat in wall`);
  let reachable=false;
  for(let dy=-.9;dy<=.91;dy+=.15)for(let dx=-.9;dx<=.91;dx+=.15){
   const x=seat.x+dx,y=seat.y+dy,k=at(x,y);
   if(Math.hypot(dx,dy)>=1.19||fl.circleBlocked(x,y,PLAYER_RADIUS)||!seen[k])continue;
   let clear=true;for(let t=0;t<=1;t+=.1)if(!fl.open(x+(seat.x-x)*t,y+(seat.y-y)*t))clear=false;
   if(clear)reachable=true;
  }
  if(reachable)accessible++;else failures.push(`${f+1}F ${it.t} ${it.x},${it.y}: no reachable chair approach`);
 }
 if(fl.items.some(it=>it.t==='office_desk'||it.t==='pc'||it.t==='stool'))failures.push(`${f+1}F old desk/chair direction remains`);
 floors.push({floor:f+1,desks:desks.length,accessible});
 if(f===9){
  const room=(it:Item)=>b.regionIdAt(it.x,it.y)===32;
  assert.equal(desks.filter(it=>it.t==='office_desk_e'&&room(it)).length,12);
  assert(desks.some(it=>it.t==='office_desk_e'&&it.x===157.75&&it.y===244.15));
  assert.equal(fl.items.filter(it=>it.t==='office_long_table_e'&&room(it)).length,4);
  assert.equal(desks.filter(it=>it.t==='stool_e'&&room(it)).length,4);
  for(const x of [149.85,162.1])for(let y=241.5;y<=245;y+=.1){
   if(fl.circleBlocked(x,y,PLAYER_RADIUS))failures.push(`1010 north door blocked at ${x},${y.toFixed(1)}`);
  }
  // The small balcony west of 1010 has its own passage; neither desks nor side table may block it.
  assert(seen[at(148.6,251.8)],'1010 west balcony approach reachable');
 }
}
const report={floors,failures};if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));assert.equal(failures.length,0);
