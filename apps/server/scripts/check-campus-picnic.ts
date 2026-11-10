/** Campus picnic mats: the real campus ground, isolated SQLite, controlled clock, disposable accounts. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inflateSync} from 'node:zlib';
import {CAMPUS_PICNIC_RULES as RULES,FARM_AREA,FARM_SHARE_STATIONS,Interiors,ITEM_BY_ID,SHOPS,World,blockFishingHut,campusPicnicDoors,campusPicnicFlowerAllowed,campusPicnicSpotProblem,
  installFarmProcurement,installFarmSharing,installFarmWorks,type CampusMeta,type CampusPicnicMsg,type InteriorsData} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {CampusPicnic} from '../src/campusPicnic';

const C=new URL('../../client/public/campus/',import.meta.url);
const meta=JSON.parse(readFileSync(new URL('campus.json',C),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(new URL('campus.bin',C)))));
blockFishingHut(world);installFarmWorks(world);installFarmProcurement(world);installFarmSharing(world);
const doors=campusPicnicDoors(new Interiors(JSON.parse(readFileSync(new URL('interiors.json',C),'utf8')) as InteriorsData));
const plants=(JSON.parse(readFileSync(new URL('plants.json',C),'utf8')) as {plants:{t:string;x:number;y:number}[]}).plants;

const dir=mkdtempSync(join(tmpdir(),'cziu-picnic-')),file=join(dir,'test.db');
let now=Date.parse('2026-11-09T10:00:00+08:00'),sequence=0,groups=0;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),picnic=new CampusPicnic(store.db,game,world,{doors,plants},()=>now);
const rid=()=>`picnic_check_${++sequence}`;
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const clean=(b:Record<string,number>)=>Object.fromEntries(Object.entries(b).filter(([,n])=>n>0));
const account=(items:Record<string,number>={})=>{
  const n=++sequence,r=store.register(`picnic_${n}`,randomUUID(),`野餐${n}`,'');if(typeof r==='string')throw Error(r);
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(items),r.account.id);return r.account.id;
};
/** Legal lawn spots on the real map, each far enough from the others to take its own mat. */
const LAWNS:[number,number][]=[];
for(let y=180;y<700&&LAWNS.length<10;y+=7)for(let x=150;x<900&&LAWNS.length<10;x+=11)
  if(!campusPicnicSpotProblem(world,x,y,{doors,plants,mats:LAWNS.map(([a,b])=>({x:a,y:b}))}))LAWNS.push([x,y]);
assert(LAWNS.length>=10,'ten legal lawns on the campus map');
let lawnAt=0;const lawn=()=>{const [x,y]=LAWNS[lawnAt++%LAWNS.length];return{x,y};};
const standBy=(spot:{x:number;y:number}):Pos=>({x:spot.x-RULES.ahead,y:spot.y,b:null});
const send=(acct:number|null,m:Record<string,unknown>,pos:Pos,line=1,allowed=true,id=rid(),seated=false)=>picnic.handle(acct,{t:'campusPicnic',rid:id,...m} as CampusPicnicMsg,pos,line,allowed,seated);
/** Sitting on a mat: what eating and raising a cup need. */
const sat=(acct:number,m:Record<string,unknown>,at:{x:number;y:number},id=rid())=>send(acct,m,{x:at.x,y:at.y-.45,b:null},1,true,id,true);
const hunger=(acct:number)=>(store.db.prepare('select hunger from accounts where id=?').get(acct) as {hunger:number}).hunger;
const lay=(acct:number,spot=lawn(),line=1)=>{const r=send(acct,{op:'lay',x:spot.x,y:spot.y},standBy(spot),line);assert(r.accepted,r.reason);return {spot,id:picnic.state(acct,line).mine!.id};};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
const MAT=RULES.mat,FOOD='farm_salad',GOLD_FLOWER='crop_sunflower_gold',FLOWER='crop_poppy';

try{
  check('the mat is a real shop item at the dorm supermarket for 8 coins',()=>{
    assert.equal(ITEM_BY_ID[MAT]?.price,8);assert(SHOPS.mart.items.includes(MAT));
    assert(campusPicnicFlowerAllowed(GOLD_FLOWER));assert(!campusPicnicFlowerAllowed('crop_cabbage'));
  });

  check('a legal lawn passes; roads, doorways, stalls, the field gate, the field and a neighbour’s mat do not',()=>{
    const ok=LAWNS[0];assert.equal(campusPicnicSpotProblem(world,ok[0],ok[1],{doors,plants,mats:[]}),null);
    let road:[number,number]|null=null;for(let y=100;y<700&&!road;y+=5)for(let x=100;x<900&&!road;x+=5)if(world.classAt(x,y)===2&&!world.circleBlocked(x,y,.5))road=[x,y];
    assert.match(campusPicnicSpotProblem(world,road![0],road![1],{doors,plants,mats:[]})!,/草坪/);
    // The whole mat must be on lawn, not just the spot under its middle: a corner over a road edge is refused.
    const edges:[number,number][]=[],PAVED=[2,3,4,6,7];// asphalt, sidewalk, plaza, path, concrete
    for(let y=150;y<720&&edges.length<30;y+=4)for(let x=120;x<920&&edges.length<30;x+=4)
      if(world.classAt(x,y)===1&&PAVED.includes(world.classAt(x+RULES.half.x,y+RULES.half.y)))edges.push([x,y]);
    assert(edges.length>=30,'lawn edges along paths and roads');
    const atEdges=edges.map(([x,y])=>campusPicnicSpotProblem(world,x,y,{doors,plants,mats:[]}));
    assert(atEdges.every(p=>p!==null),'no mat hangs over a road');assert(atEdges.some(p=>/草坪/.test(p!)));
    const door=doors.flatMap(d=>[[d.x,d.y+3],[d.x,d.y-3],[d.x+3,d.y],[d.x-3,d.y]] as [number,number][]).map(([x,y])=>campusPicnicSpotProblem(world,x,y,{doors,plants,mats:[]})).find(p=>p?.includes('楼门'));
    assert(door,'some lawn right beside a door is refused for the doorway');
    const stall=FARM_SHARE_STATIONS[0];assert.notEqual(campusPicnicSpotProblem(world,stall.x+2,stall.y+2,{doors,plants,mats:[]}),null);
    assert.match(campusPicnicSpotProblem(world,FARM_AREA.x+40,FARM_AREA.y+20,{doors,plants,mats:[]})!,/实践园/);
    assert.match(campusPicnicSpotProblem(world,ok[0]+1,ok[1],{doors,plants,mats:[{x:ok[0],y:ok[1]}]})!,/旁边已经有/);
  });

  check('shrubs, flower beds, tree trunks and benches keep a mat off, though the server’s world has no plantings',()=>{
    // Lawn spots the bare ground would allow, refused only because of what is planted or placed there.
    const bare=new World({...meta,props:[]},world.grid),hits={plant:new Set<string>(),prop:new Set<string>()},refused:{x:number;y:number}[]=[];
    for(let y=150;y<720;y+=3)for(let x=120;x<920;x+=3){
      if(campusPicnicSpotProblem(bare,x,y,{doors,mats:[]})!==null)continue;
      const withPlants=campusPicnicSpotProblem(bare,x,y,{doors,plants,mats:[]}),withProps=campusPicnicSpotProblem(world,x,y,{doors,mats:[]});
      if(withPlants){assert.match(withPlants,/树、灌木/);refused.push({x,y});
        for(const p of plants)if(Math.abs(p.x-x)<3&&p.y>y-1.5&&p.y<y+3)hits.plant.add(p.t);}
      if(withProps){assert.match(withProps,/树、灌木/);for(const p of meta.props??[])if(Math.abs(p.x-x)<3&&Math.abs(p.y-y)<3)hits.prop.add(p.t);}
    }
    assert(refused.length>20,'many otherwise-legal lawn spots sit on plantings');
    assert(['rose','photinia','boxwood','hedge','flowerbed','tulips','border'].some(t=>hits.plant.has(t)),`shrubs or beds among ${[...hits.plant]}`);
    assert(hits.prop.has('bench')||hits.prop.has('lamp'),`benches or lamps among ${[...hits.prop]}`);
    // The server refuses such a spot outright: the mat stays in the bag.
    const a=account({[MAT]:1}),spot=refused[0],r=send(a,{op:'lay',x:spot.x,y:spot.y},standBy(spot));
    assert(!r.accepted);assert.match(r.reason!,/树、灌木/);assert.equal(bag(a)[MAT],1);assert.equal(picnic.state(a,1).mine,null);
  });

  check('laying takes the mat out of the bag; a second mat, no mat, too far or an illegal spot change nothing',()=>{
    const a=account({[MAT]:2}),{spot}=lay(a);assert.equal(bag(a)[MAT],1);
    const second=lawn();assert.match(send(a,{op:'lay',...second},standBy(second)).reason!,/已经铺着/);
    const b=account();const s=lawn();assert.match(send(b,{op:'lay',x:s.x,y:s.y},standBy(s)).reason!,/没有野餐垫/);
    const c=account({[MAT]:1}),t=lawn();assert.match(send(c,{op:'lay',x:t.x,y:t.y},{x:t.x-8,y:t.y,b:null}).reason!,/站到/);
    assert.match(send(c,{op:'lay',x:FARM_AREA.x+40,y:FARM_AREA.y+20},{x:FARM_AREA.x+40-RULES.ahead,y:FARM_AREA.y+20,b:null}).reason!,/实践园/);
    assert.equal(bag(c)[MAT],1);
    assert.match(send(c,{op:'lay',x:spot.x+1,y:spot.y},standBy({x:spot.x+1,y:spot.y})).reason!,/旁边已经有/);
    assert.match(send(c,{op:'lay',...t},standBy(t),1,false).reason!,/公共校园室外/);
    assert.match(send(c,{op:'lay',...t},{...standBy(t),b:'library'}).reason!,/公共校园室外/);
    assert.match(send(c,{op:'lay',...t},standBy(t),2_000_000).reason!,/公共校园室外/,'a private line');
  });

  check('food goes in from the bag with its quality; anyone may take one; the owner and a second helping may not',()=>{
    const owner=account({[MAT]:1,[`${FOOD}`]:3,fruit_apricot_gold:2}),{spot,id}=lay(owner),near=standBy(spot);
    assert.match(send(owner,{op:'food',id,item:'crop_cabbage',quantity:1,audience:'everyone'},near).reason!,/自种果品或农耕料理/);
    assert.match(send(owner,{op:'food',id,item:FOOD,quantity:4,audience:'everyone'},near).reason!,/数量不足/);
    assert.match(send(owner,{op:'food',id,item:FOOD,quantity:13,audience:'everyone'},near).reason!,/1–12/);
    assert(send(owner,{op:'food',id,item:FOOD,quantity:3,audience:'everyone'},near).accepted);assert.equal(bag(owner)[FOOD]??0,0);
    assert.match(send(owner,{op:'food',id,item:'fruit_apricot_gold',quantity:1,audience:'everyone'},near).reason!,/先收回/);
    const x=account(),y=account();
    assert.match(send(owner,{op:'take',id},near).reason!,/你的野餐垫/);
    assert(send(x,{op:'take',id},near).accepted);assert.equal(bag(x)[FOOD],1);
    assert.match(send(x,{op:'take',id},near).reason!,/领过一份/);assert.equal(bag(x)[FOOD],1);
    assert.match(send(y,{op:'take',id},{x:spot.x+8,y:spot.y,b:null}).reason!,/走近/);
    assert(send(y,{op:'take',id},near).accepted);
    const state=picnic.state(owner,1).mine!;assert.equal(state.food?.remaining,1);assert.equal(state.food?.total,3);
    assert.match(send(null,{op:'take',id},near).reason!,/登录/);
  });

  check('refilling starts a new round: the same student may take from the new basket',()=>{
    const owner=account({[MAT]:1,[FOOD]:2,fruit_apricot_gold:2}),{spot,id}=lay(owner),near=standBy(spot),x=account();
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'everyone'},near).accepted);
    assert(send(x,{op:'take',id},near).accepted);
    assert(send(owner,{op:'unfood',id},near).accepted);assert.equal(bag(owner)[FOOD],1,'only the one left comes back');
    assert(send(owner,{op:'food',id,item:'fruit_apricot_gold',quantity:2,audience:'everyone'},near).accepted);
    assert(send(x,{op:'take',id},near).accepted);assert.equal(bag(x).fruit_apricot_gold,1,'the quality arrives as it was put out');
  });

  check('a relations-only basket is closed to strangers and opens once they are related',()=>{
    const owner=account({[MAT]:1,[FOOD]:2}),{spot,id}=lay(owner),near=standBy(spot),friend=account();
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'relations'},near).accepted);
    assert.match(send(friend,{op:'take',id},near).reason!,/关系/);
    assert.equal(game.relate(owner,friend,'friend'),null);assert(send(friend,{op:'take',id},near).accepted);
  });

  check('flowers: up to three of the four flower crops in any quality, each taken back by its place',()=>{
    const owner=account({[MAT]:1,[GOLD_FLOWER]:1,[FLOWER]:3,crop_cabbage:1}),{spot,id}=lay(owner),near=standBy(spot);
    assert.match(send(owner,{op:'flower',id,item:'crop_cabbage'},near).reason!,/自种的花/);
    for(const item of [GOLD_FLOWER,FLOWER,FLOWER])assert(send(owner,{op:'flower',id,item},near).accepted);
    assert.match(send(owner,{op:'flower',id,item:FLOWER},near).reason!,/最多插3枝/);
    assert.deepEqual(picnic.state(owner,1).mine!.flowers,[GOLD_FLOWER,FLOWER,FLOWER]);
    assert(send(owner,{op:'unflower',id,index:0},near).accepted);assert.equal(bag(owner)[GOLD_FLOWER],1);
    assert.match(send(owner,{op:'unflower',id,index:5},near).reason!,/不在了/);
    const other=account();assert.match(send(other,{op:'unflower',id,index:0},near).reason!,/只有主人/);assert.match(send(other,{op:'fold',id},near).reason!,/只有主人/);
  });

  check('folding returns the mat, the food left and every flower; the owner can lay again',()=>{
    const owner=account({[MAT]:1,[FOOD]:3,[FLOWER]:2}),{spot,id}=lay(owner),near=standBy(spot);
    assert(send(owner,{op:'food',id,item:FOOD,quantity:3,audience:'everyone'},near).accepted);
    for(let i=0;i<2;i++)assert(send(owner,{op:'flower',id,item:FLOWER},near).accepted);
    assert(send(account(),{op:'take',id},near).accepted);
    assert(send(owner,{op:'fold',id},near).accepted);
    assert.deepEqual(clean(bag(owner)),{[MAT]:1,[FOOD]:2,[FLOWER]:2});assert.equal(picnic.state(owner,1).mine,null);
    assert.match(send(account(),{op:'take',id},near).reason!,/收起/);
    lay(owner,spot);
  });

  check('after two hours the mat folds itself and everything goes home, even with the owner away',()=>{
    const owner=account({[MAT]:1,[FOOD]:4,[FLOWER]:1}),{spot,id}=lay(owner),near=standBy(spot);
    assert(send(owner,{op:'food',id,item:FOOD,quantity:4,audience:'everyone'},near).accepted);assert(send(owner,{op:'flower',id,item:FLOWER},near).accepted);
    now+=RULES.lifetimeMs-1;assert.equal(picnic.expire().changedOwners.length,0);
    now+=2;const changes=picnic.expire();assert(changes.changedOwners.includes(owner));assert(changes.changedLines.includes(1));
    assert.deepEqual(clean(bag(owner)),{[MAT]:1,[FOOD]:4,[FLOWER]:1});assert.equal(picnic.state(null,1).mats.some(m=>m.id===id),false);
  });

  check('lines are separate: another line neither sees nor reaches the mat; the owner sees theirs from anywhere',()=>{
    const owner=account({[MAT]:1,[FOOD]:1}),{spot,id}=lay(owner,lawn(),3),near=standBy(spot);
    assert(send(owner,{op:'food',id,item:FOOD,quantity:1,audience:'everyone'},near,3).accepted);
    assert.equal(picnic.state(account(),4).mats.length,0);assert.equal(picnic.state(owner,4).mine?.id,id);
    assert.match(send(account(),{op:'take',id},near,4).reason!,/线路/);
  });

  check('the same request id runs once',()=>{
    const owner=account({[MAT]:1,[FOOD]:2}),{spot,id}=lay(owner),near=standBy(spot),once=rid();
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'everyone'},near).accepted);
    const x=account(),r=rid();assert(send(x,{op:'take',id},near,1,true,r).accepted);
    assert(send(x,{op:'take',id},near,1,true,r).accepted,'a replay is acknowledged');assert.equal(bag(x)[FOOD],1);
    void once;
  });

  check('a failure while folding rolls back the mat, the bag and the request id',()=>{
    const owner=account({[MAT]:1,[FOOD]:2}),{spot,id}=lay(owner),near=standBy(spot),again=rid();
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'everyone'},near).accepted);
    const give=game.give.bind(game);let calls=0;game.give=((a:number,i:string,n=1)=>{if(++calls===2)throw Error('injected');give(a,i,n);}) as typeof game.give;
    const failed=send(owner,{op:'fold',id},near,1,true,again);game.give=give;
    assert.equal(failed.accepted,false);assert.match(failed.reason!,/没有丢失/);
    assert.equal(picnic.state(owner,1).mine?.food?.remaining,2);assert.equal(bag(owner)[MAT]??0,0);
    assert(send(owner,{op:'fold',id},near,1,true,again).accepted);assert.deepEqual(clean(bag(owner)),{[MAT]:1,[FOOD]:2});
  });

  check('a reopened database keeps the mats, the food and the claims',()=>{
    const owner=account({[MAT]:1,[FOOD]:2}),{spot,id}=lay(owner),near=standBy(spot),x=account();
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'everyone'},near).accepted);assert(send(x,{op:'take',id},near).accepted);
    store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));picnic=new CampusPicnic(store.db,game,world,{doors,plants},()=>now);
    assert.equal(picnic.state(owner,1).mine?.food?.remaining,1);assert.match(send(x,{op:'take',id},near).reason!,/领过一份/);
  });

  check('聚餐: eating on a mat needs a seat on it, takes one portion from the bag and fills the eater up',()=>{
    const owner=account({[MAT]:1,[FOOD]:3}),guest=account(),{spot,id}=lay(owner);
    assert(send(owner,{op:'food',id,item:FOOD,quantity:2,audience:'everyone'},standBy(spot)).accepted);
    // Standing beside the mat, or sitting too far from it, is not dining at it.
    const take=sat(guest,{op:'take',id},spot);assert(take.accepted,take.reason);assert.equal(bag(guest)[FOOD],1,'a seated student takes a portion');
    assert.match(send(guest,{op:'eat',id,item:FOOD},standBy(spot)).reason!,/坐到野餐垫上再吃/);
    assert.match(send(guest,{op:'eat',id,item:FOOD},{x:spot.x+2.4,y:spot.y,b:null},1,true,rid(),true).reason!,/坐到野餐垫上再吃/);
    store.db.prepare('update accounts set hunger=20 where id=?').run(guest);
    const ate=sat(guest,{op:'eat',id,item:FOOD},spot);assert(ate.accepted,ate.reason);
    assert.equal(ate.effect?.kind,'eat');assert.equal(ate.effect?.actor,guest);assert.equal(bag(guest)[FOOD]??0,0,'the portion is eaten');
    assert(hunger(guest)>20,'and fills them up');
    // Nothing left, something not grown, or a replayed request: no change.
    assert.match(sat(guest,{op:'eat',id,item:FOOD},spot).reason!,/没有这份/);
    const other=account({crop_cabbage:2});assert.match(sat(other,{op:'eat',id,item:'crop_cabbage'},spot).reason!,/自种的果品和料理/);
    const same=rid(),again=account({[FOOD]:2});store.db.prepare('update accounts set hunger=10 where id=?').run(again);
    assert(sat(again,{op:'eat',id,item:FOOD},spot,same).accepted);assert(sat(again,{op:'eat',id,item:FOOD},spot,same).accepted);
    assert.equal(bag(again)[FOOD],1,'the same request id eats once');
  });

  check('聚餐: two students raising cups on one mat within four seconds make one group photo; a lone cup does not',()=>{
    const owner=account({[MAT]:1}),a=account(),b=account(),c=account(),{spot,id}=lay(owner);
    assert.match(send(a,{op:'toast',id},standBy(spot)).reason!,/坐到野餐垫上再举杯/);
    const first=sat(a,{op:'toast',id},spot);assert(first.accepted,first.reason);assert.equal(first.effect?.kind,'toast');
    assert.match(sat(a,{op:'toast',id},spot).reason!,/刚举过杯/,'one cup at a time');
    now+=1500;const second=sat(b,{op:'toast',id},spot);assert(second.accepted,second.reason);
    assert.equal(second.effect?.kind,'photo');assert.deepEqual(second.effect?.people?.map(p=>p.acct),[a,b]);
    const mat=picnic.state(c,1).mats.find(m=>m.id===id)!;assert.deepEqual(mat.photo?.people.map(p=>p.acct),[a,b]);
    assert.equal(picnic.photosOf(a),1);assert.equal(picnic.photosOf(c),0);
    // Within a minute of that photo, cups are only cups.
    now+=3000;assert.equal(sat(c,{op:'toast',id},spot).effect?.kind,'toast');now+=1000;assert.equal(sat(a,{op:'toast',id},spot).effect?.kind,'toast');
    // Cups raised too far apart do not count together.
    now+=60_000;assert.equal(sat(b,{op:'toast',id},spot).effect?.kind,'toast');now+=5000;assert.equal(sat(c,{op:'toast',id},spot).effect?.kind,'toast');
    now+=1000;const third=sat(a,{op:'toast',id},spot);assert.equal(third.effect?.kind,'photo');assert.deepEqual(third.effect?.people?.map(p=>p.acct),[c,a]);
    assert.equal(picnic.photosOf(a),2);assert.equal(picnic.photosOf(c),1);
    // A folded mat takes no more cups.
    assert(send(owner,{op:'fold',id},standBy(spot)).accepted);assert.match(sat(b,{op:'toast',id},spot).reason!,/收起/);
  });

  check('外观: the harvest basket takes 6 cabbages, 6 tomatoes and 4 potatoes (lowest quality first), once, for good',()=>{
    const a=account({crop_cabbage:4,crop_cabbage_silver:3,crop_tomato:6,crop_potato:3});
    const at={x:LAWNS[0][0],y:LAWNS[0][1],b:null};
    assert.match(send(a,{op:'unlock',look:'harvest_basket'},at).reason!,/还不够/);assert.equal(bag(a).crop_potato,3,'short: nothing taken');
    store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({crop_cabbage:4,crop_cabbage_silver:3,crop_tomato:6,crop_potato:5}),a);
    const same=rid(),r=send(a,{op:'unlock',look:'harvest_basket'},at,1,true,same);assert(r.accepted,r.reason);assert.equal(r.effect?.kind,'unlock');
    assert.deepEqual(Object.fromEntries(Object.entries(bag(a)).filter(([,n])=>n>0)),{crop_cabbage_silver:1,crop_potato:1},'four plain and two silver cabbages, six tomatoes, four potatoes');
    assert(send(a,{op:'unlock',look:'harvest_basket'},at,1,true,same).accepted,'a replay is acknowledged');
    assert.equal(bag(a).crop_potato,1,'and takes nothing');
    store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({crop_cabbage:6,crop_tomato:6,crop_potato:4}),a);
    assert.match(send(a,{op:'unlock',look:'harvest_basket'},at).reason!,/已经有丰收筐/);assert.equal(bag(a).crop_potato,4);
    assert.match(send(a,{op:'unlock',look:'gold_mat'},at).reason!,/没有这种外观/);
    assert.deepEqual(picnic.state(a,1).looks,['harvest_basket']);assert.deepEqual(picnic.marks(a),['丰收筐']);
    // Everyone sees it on the owner's mat; a group photo adds to the card.
    const b=account();store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({[MAT]:1}),a);const {spot,id}=lay(a);
    assert.equal(picnic.state(b,1).mats.find(m=>m.id===id)?.look,'harvest_basket');
    sat(a,{op:'toast',id},spot);now+=1000;assert.equal(sat(b,{op:'toast',id},spot).effect?.kind,'photo');
    assert.deepEqual(picnic.marks(a),['丰收筐','野餐合照 1 张']);assert.deepEqual(picnic.marks(b),['野餐合照 1 张']);
    assert(send(a,{op:'fold',id},standBy(spot)).accepted);
  });

  check('two hundred random actions by four students never create or lose an item',()=>{
    const owner=account({[MAT]:1,[FOOD]:12,[FLOWER]:4}),others=[account(),account(),account()],{spot}=lay(owner),near=standBy(spot);
    const total=()=>[owner,...others].reduce((n,a)=>{const b=bag(a);return n+(b[FOOD]??0)+(b[FLOWER]??0)+(b[MAT]??0);},0)+
      (()=>{const m=picnic.state(owner,1).mine;return m?(m.food?.remaining??0)+m.flowers.length+1:0;})();
    const start=total();let seed=11;const rand=(n:number)=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;};
    for(let i=0;i<200;i++){
      const m=picnic.state(owner,1).mine,id=m?.id??'',k=rand(8);
      if(!m){send(owner,{op:'lay',...spot},near);continue;}
      if(k===0)send(owner,{op:'food',id,item:FOOD,quantity:1+rand(5),audience:'everyone'},near);
      else if(k===1)send(owner,{op:'unfood',id},near);
      else if(k===2)send(owner,{op:'flower',id,item:FLOWER},near);
      else if(k===3)send(owner,{op:'unflower',id,index:rand(3)},near);
      else if(k===4&&rand(4)===0)send(owner,{op:'fold',id},near);
      else send(others[rand(3)],{op:'take',id},near);
    }
    assert.equal(total(),start);
  });

  console.log(`ALL PASS ${groups}`);
}finally{
  try{store.db.close();}catch{}
  rmSync(dir,{recursive:true,force:true});
}
