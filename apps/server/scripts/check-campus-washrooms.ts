import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {IC,Interiors,PLAYER_RADIUS,washroomKind,washroomApproach,ITEM_SIZE} from '@cziu/shared';
const data=JSON.parse(readFileSync('apps/client/public/campus/interiors.json','utf8'));
const ints=new Interiors(data),summary:unknown[]=[],errors:string[]=[];
let stalls=0,basins=0,urinals=0;
for(const [bid,building] of ints.buildings){
 if(bid.startsWith('dorm_'))continue;
 for(let f=0;f<building.floors;f++){
  const fl=building.floor(f),b=fl.b,{W,H,kind}=b.cells,p=b.plan,q=b.res;
  const open=new Uint8Array(W*H),seen=new Uint8Array(W*H),queue=new Int32Array(W*H);let head=0,tail=0;
  for(let i=0;i<W*H;i++){
   const x=p.x0+(i%W+.5)*q,y=p.y0+(Math.floor(i/W)+.5)*q;
   open[i]=+!fl.circleBlocked(x,y,PLAYER_RADIUS);
   if(open[i]&&[IC.CORR,IC.LOBBY,IC.LANDING].includes(kind[i] as 2|3|9)){seen[i]=1;queue[tail++]=i;}
  }
  while(head<tail){const i=queue[head++],x=i%W;for(const j of [x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<open.length&&open[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}}
  const reached=(x:number,y:number)=>{const i=Math.floor((x-p.x0)/q),j=Math.floor((y-p.y0)/q);return i>=0&&j>=0&&i<W&&j<H&&!!seen[j*W+i]&&!fl.circleBlocked(x,y,PLAYER_RADIUS);};
  for(const room of p.rooms){
   const [type,name]=room.f[Math.min(f,room.f.length-1)];if(type!=='toilet')continue;
   const where=`${bid} ${f+1}F ${room.id}`,gender=washroomKind(bid,room.id,name),items=fl.items.filter(it=>b.regionIdAt(it.x,it.y)===room.id);
   const sc=items.filter(i=>i.t.startsWith('public_wc_stall')).length,bc=items.filter(i=>i.t.startsWith('public_wc_basin')).length,uc=items.filter(i=>i.t.startsWith('public_wc_urinal')).length;
   if(sc<1||bc<1||gender==='men'&&uc<1||gender!=='men'&&uc>0)errors.push(`${where}: missing/wrong gender fixture ${sc}/${bc}/${uc}`);
   for(const it of items){
    if(!it.t.startsWith('public_wc'))errors.push(`${where}: old fixture ${it.t}`);
    if(ITEM_SIZE[it.t]?.[3])continue;
    for(let y=it.y-it.d/2;y<=it.y+it.d/2+.001;y+=.1)for(let x=it.x-it.w/2;x<=it.x+it.w/2+.001;x+=.1)if(!fl.open(x,y)||b.regionIdAt(x,y)!==room.id)errors.push(`${where}: fixture crosses wall`);
    const a=washroomApproach(it);
    if(!reached(a.x,a.y))errors.push(`${where} ${it.t} at ${it.x},${it.y}: blocked approach ${a.x},${a.y}`);
    for(const other of items){if(it===other||ITEM_SIZE[other.t]?.[3])continue;if(Math.abs(it.x-other.x)<(it.w+other.w)/2-.001&&Math.abs(it.y-other.y)<(it.d+other.d)/2-.001)errors.push(`${where}: fixture overlap`);}
   }
   stalls+=sc;basins+=bc;urinals+=uc;summary.push({building:bid,floor:f+1,room:room.id,name,gender,stalls:sc,basins:bc,urinals:uc});
  }
 }
}
const result={rooms:summary.length,stalls,basins,urinals,errors:[...new Set(errors)],summary};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2));
console.log(JSON.stringify({...result,summary:undefined},null,2));assert.equal(result.rooms,159);assert.equal(result.errors.length,0);
