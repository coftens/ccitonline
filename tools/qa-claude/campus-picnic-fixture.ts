/**
 * Disposable accounts for the C11 picnic flow. Only ever touches the test.db in OUT, and writes accounts.json next to it,
 * with a few legal lawns found on the real campus map.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/campus-picnic-fixture.ts
 */
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {inflateSync} from 'node:zlib';
import {CAMPUS_PICNIC_RULES as RULES,Interiors,World,blockFishingHut,campusPicnicDoors,campusPicnicSpotProblem,installFarmProcurement,installFarmSharing,installFarmWorks,
  type CampusMeta,type InteriorsData} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game} from '../../apps/server/src/game';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),store=new Store(join(OUT,'test.db'));store.db.exec('pragma busy_timeout=5000');
const C=resolve('apps/client/public/campus');
const meta=JSON.parse(readFileSync(join(C,'campus.json'),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(join(C,'campus.bin')))));
blockFishingHut(world);installFarmWorks(world);installFarmProcurement(world);installFarmSharing(world);
const doors=campusPicnicDoors(new Interiors(JSON.parse(readFileSync(join(C,'interiors.json'),'utf8')) as InteriorsData));
const plants=(JSON.parse(readFileSync(join(C,'plants.json'),'utf8')) as {plants:{t:string;x:number;y:number}[]}).plants;
const game=new Game(store.db,meta,join(OUT,'photos'));
// Lawns with room to stand west of them, so the player can face east and lay the mat ahead; spaced so each takes its own mat.
const lawns:{x:number;y:number}[]=[];
// Leftover mats from earlier runs (disposable accounts) would crowd these lawns; retire them first.
store.db.exec("update campus_picnic_mats set status='expired',closed_at=0,food_remaining=0,flowers='[]' where status='active'");
for(let y=180;y<700&&lawns.length<6;y+=9)for(let x=330;x<900&&lawns.length<6;x+=13){
  // Legal even if the player stops a little off the mark.
  const mats=lawns.map(l=>({x:l.x,y:l.y}));
  if([[0,0],[.4,0],[-.4,0],[0,.4],[0,-.4]].some(([dx,dy])=>campusPicnicSpotProblem(world,x+dx,y+dy,{doors,plants,mats})))continue;
  const stand={x:x-RULES.ahead,y};if(world.circleBlocked(stand.x,stand.y,.4)||world.circleBlocked(stand.x-2,stand.y,.4))continue;
  lawns.push({x,y});
}
if(lawns.length<6)throw Error('not enough legal lawns');
// A clear road point and a lawn right beside a doorway: places the lay prompt must never appear.
let road:{x:number;y:number}|null=null;
for(let y=200;y<700&&!road;y+=5)for(let x=330;x<900&&!road;x+=5)if(world.classAt(x,y)===2&&!world.circleBlocked(x,y,.5)&&!world.circleBlocked(x-RULES.ahead,y,.4))road={x:x-RULES.ahead,y};
const door=doors.flatMap(d=>[[d.x,d.y+3],[d.x,d.y-3],[d.x+3,d.y],[d.x-3,d.y]] as [number,number][])
  .find(([x,y])=>campusPicnicSpotProblem(world,x,y,{doors,plants,mats:[]})?.includes('楼门')&&!world.circleBlocked(x-RULES.ahead,y,.4));
// A lawn refused only for the flower bed on it: the client has no collision for tulips, so only the shared planting rule
// keeps the prompt away. Its samples stay clear of the one cell a soft planting blocks, and the walk to it is clear.
const SOFT=new Set(['tulips','border','grass_clump']),OFFS=[[0,0],[.4,0],[-.4,0],[0,.4],[0,-.4]];
let bed:{x:number;y:number}|null=null;
for(let y=120;y<740&&!bed;y+=1)for(let x=100;x<940&&!bed;x+=1){
  if(!OFFS.every(([dx,dy])=>campusPicnicSpotProblem(world,x+dx,y+dy,{doors,mats:[]})===null))continue;
  if(!OFFS.every(([dx,dy])=>/树、灌木/.test(campusPicnicSpotProblem(world,x+dx,y+dy,{doors,plants,mats:[]})??'')))continue;
  const near=plants.filter(p=>Math.abs(p.x-x)<6&&Math.abs(p.y-y)<6);
  if(near.some(p=>!SOFT.has(p.t)&&Math.abs(p.x-x)<4.5&&Math.abs(p.y-y)<4))continue;
  const samples=OFFS.flatMap(([dx,dy])=>[-1,0,1].flatMap(fx=>[-1,0,1].map(fy=>[x+dx+fx*RULES.half.x,y+dy+fy*RULES.half.y])));
  if(near.some(p=>samples.some(([sx,sy])=>Math.hypot(sx-p.x,sy-p.y)<1.1)))continue;
  const sx=x-RULES.ahead;if(near.some(p=>p.x>sx-2.6&&p.x<sx+.6&&Math.abs(p.y-y)<1.2))continue;
  if(world.circleBlocked(sx,y,.4)||world.circleBlocked(sx-1.2,y,.4))continue;
  bed={x,y};
}
if(!road||!door||!bed)throw Error('no road, doorway or flower-bed spot');
const plans:Record<string,Record<string,number>>={
  owner:{[RULES.mat]:1,farm_salad:4,fruit_apricot_gold:2,crop_poppy:2,crop_sunflower_gold:1,crop_cabbage:6,crop_tomato:6,crop_potato:4},
  visitor:{},friend:{},
  phone390:{[RULES.mat]:1,farm_salad:3,crop_poppy:1},phone320:{[RULES.mat]:1,farm_salad:3,crop_poppy:1},
  edge:{[RULES.mat]:1,farm_salad:4,crop_poppy:1},buyer:{},
};
const out:Record<string,unknown>={lawns,road,bed,door:{x:door[0],y:door[1]}};
for(const [tag,bag] of Object.entries(plans)){
  const user=`c11_${tag}_${randomUUID().slice(0,6)}`,pass=randomUUID();
  const r=store.register(user,pass,`野餐${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  store.db.prepare('update accounts set bag=?,coins=? where id=?').run(JSON.stringify(bag),tag==='buyer'?20:0,r.account.id);
  out[tag]={acct:r.account.id,token:r.token,user,pass};
}
const acct=(tag:string)=>(out[tag] as {acct:number}).acct;
const related=game.relate(acct('owner'),acct('friend'),'friend');if(related)throw Error(related);
const edgeFriend=game.relate(acct('edge'),acct('friend'),'friend');if(edgeFriend)throw Error(edgeFriend);
writeFileSync(join(OUT,'accounts.json'),JSON.stringify(out));
store.db.close();
console.log(`${Object.keys(plans).length} accounts and ${lawns.length} lawns written`);
