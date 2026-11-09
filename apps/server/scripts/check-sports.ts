import assert from 'node:assert/strict';
import { Store } from '../src/store';
import { Sports,type SportsPlayer } from '../src/sports';
import { SPORTS_BY_ID,footballGoalCrossing,footballGoals,basketballWindow,basketballDefended,type SportsMessage } from '@cziu/shared';

const store=new Store(':memory:'),db=store.db;let now=100_000,id=0,passed=0;
const players=new Map<number,SportsPlayer>();const messages=new Map<number,SportsMessage[]>();
const engine=new Sports(db,{players:()=>players.values(),player:id=>players.get(id),eligible:p=>!p.level&&p.bike<0,
  send:(p,m)=>{const all=messages.get(p.id)??[];all.push(m);messages.set(p.id,all);},place:(p,x,y)=>{p.x=x;p.y=y;}},()=>now);
const player=(court:string,acct=true,line=1)=>{const c=SPORTS_BY_ID[court],p:SportsPlayer={id:++id,name:'球员'+id,look:0,x:c.rack[0],y:c.rack[1],state:0,line,account:acct?{id}:null,level:null,bike:-1};players.set(id,p);if(acct)db.prepare('insert into accounts(id,user,salt,hash,name,title,created) values(?,?,?,?,?,?,?)').run(id,'sports'+id,Buffer.alloc(1),Buffer.alloc(1),p.name,'',now);return p;};
const tick=(ms:number)=>{for(let i=0;i<ms;i+=50){now+=50;engine.tick(now);}engine.sendNearby();};
const room=(p:SportsPlayer)=>engine.views(p).find(r=>r.members.some(m=>m.id===p.id))!;
const shoot=(p:SportsPlayer,held=816,dx=0,dy=-1)=>{const seq=now;engine.act(p,{t:'sports',op:'charge',seq});tick(held);engine.act(p,{t:'sports',op:'shoot',seq,held,dx,dy});};
const closeAll=()=>{for(const p of [...players.values()])engine.leave(p);players.clear();messages.clear();};
const test=(name:string,fn:()=>void)=>{closeAll();fn();passed++;console.log('PASS '+name);};
try{
 test('join requires proximity and public match requires login',()=>{const p=player('football-match',false);engine.act(p,{t:'sports',op:'join',court:'football-match',mode:'match',team:0});assert(!engine.active(p));p.x=0;p.y=0;engine.act(p,{t:'sports',op:'join',court:'football-drill',mode:'practice'});assert(!engine.active(p));});
 test('practice balls are private to participants and isolated across lines',()=>{const a=player('basketball-drill'),b=player('basketball-drill'),c=player('basketball-drill',true,2);for(const p of [a,b,c])engine.act(p,{t:'sports',op:'join',court:'basketball-drill',mode:'practice'});assert.notEqual(room(a).id,room(b).id);assert(engine.views(a).every(r=>r.members[0].id!==c.id));engine.act(b,{t:'sports',op:'steal'});assert.equal(room(a).ball.holder,a.id);});
 test('basketball green release scores, early release misses, duplicate release is ignored',()=>{const p=player('basketball-drill');engine.act(p,{t:'sports',op:'join',court:'basketball-drill',mode:'challenge'});tick(400);shoot(p);tick(1400);assert.equal(room(p).score[0],1);tick(1000);const n=room(p).attempts;engine.act(p,{t:'sports',op:'shoot',seq:now,held:816,dx:0,dy:1});assert.equal(room(p).attempts,n);shoot(p,100);tick(3000);assert.equal(room(p).score[0],1);});
 test('cancelled and malformed shots cannot release the ball',()=>{const p=player('football-drill');engine.act(p,{t:'sports',op:'join',court:'football-drill',mode:'practice'});engine.act(p,{t:'sports',op:'charge',seq:1});engine.act(p,{t:'sports',op:'cancel'});engine.act(p,{t:'sports',op:'shoot',seq:1,held:500,dx:NaN,dy:0});assert.equal(room(p).ball.holder,p.id);});
 test('football targets score on crossing and challenge finishes once',()=>{const p=player('football-drill');engine.act(p,{t:'sports',op:'join',court:'football-drill',mode:'challenge'});tick(300);shoot(p,1100,-2.4,-12);tick(1600);assert(room(p).score[0]>=2);tick(60_000);assert.equal(room(p).phase,'finished');assert.equal(engine.records(p.account!.id).records[0].best,room(p).score[0]);tick(200);assert.equal(db.prepare('select count(*) n from sports_results').get()?.n,1);});
 test('free football practice counts centre and either side without a hidden target',()=>{
   const p=player('football-drill');engine.act(p,{t:'sports',op:'join',court:'football-drill',mode:'practice'});
   for(const [i,dx]of [0,-2.4,2.4].entries()){tick(300);shoot(p,1100,dx,-12);tick(1800);assert.equal(room(p).score[0],i+1);assert.match(room(p).message,/进球！\+1/);assert(!room(p).message.includes('靶'));}
 });
 test('challenge keeps its visible target until the shot settles and cycles left centre right',()=>{
   const p=player('football-drill');engine.act(p,{t:'sports',op:'join',court:'football-drill',mode:'challenge'});
   let total=0;
   for(let i=0;i<3;i++){tick(300);assert.equal(room(p).target,i);shoot(p,1100,[-2.4,0,2.4][i],-12);assert.equal(room(p).target,i);tick(700);total+=2+i;assert.equal(room(p).score[0],total);assert.match(room(p).message,/命中靶心/);tick(1100);}
 });
 test('balanced readiness starts matches; other players cannot touch the ball',()=>{const a=player('football-match'),b=player('football-match'),spectator=player('football-match');for(const [p,team]of [[a,0],[b,1]]as const)engine.act(p,{t:'sports',op:'join',court:'football-match',mode:'match',team});engine.act(a,{t:'sports',op:'ready'});assert.equal(room(a).phase,'lobby');engine.act(b,{t:'sports',op:'ready'});assert.equal(room(a).phase,'countdown');tick(3100);assert.equal(room(a).phase,'playing');engine.act(spectator,{t:'sports',op:'steal'});assert.equal(room(a).ball.holder,a.id);});
 test('four players, team capacity, 15 second possession clock and departure cleanup',()=>{const ps=[player('basketball-match'),player('basketball-match'),player('basketball-match'),player('basketball-match'),player('basketball-match')];for(let i=0;i<4;i++)engine.act(ps[i],{t:'sports',op:'join',court:'basketball-match',mode:'match',team:(i%2)as 0|1});engine.act(ps[4],{t:'sports',op:'join',court:'basketball-match',mode:'match',team:0});assert(!engine.active(ps[4]));for(const p of ps.slice(0,4))engine.act(p,{t:'sports',op:'ready'});tick(3100);assert.equal(room(ps[0]).turn,0);tick(15100);assert.equal(room(ps[0]).turn,1);engine.leave(ps[0]);assert(!engine.active(ps[0]));});
 test('disconnect releases possession and authenticated reconnect restores within grace',()=>{const a=player('football-match'),b=player('football-match');engine.act(a,{t:'sports',op:'join',court:'football-match',mode:'match',team:0});engine.act(b,{t:'sports',op:'join',court:'football-match',mode:'match',team:1});engine.act(a,{t:'sports',op:'ready'});engine.act(b,{t:'sports',op:'ready'});tick(3100);engine.leave(a,true);players.delete(a.id);assert.equal(room(b).ball.holder,null);const resumed={...a,id:++id};players.set(resumed.id,resumed);engine.connect(resumed);assert(engine.active(resumed));assert.equal(room(resumed).members.find(m=>m.id===resumed.id)?.connected,true);});
 test('fifteen basketball shots finish and a repeated tick cannot duplicate awards',()=>{
   const p=player('basketball-drill');engine.act(p,{t:'sports',op:'join',court:'basketball-drill',mode:'challenge'});
   for(let i=0;i<15;i++){tick(300);assert.equal(room(p).ball.holder,p.id);shoot(p);tick(2300);}
   assert.equal(room(p).phase,'finished');assert.equal(room(p).attempts,15);assert.equal(room(p).score[0],15);
   const before=engine.records(p.account!.id).records[0];assert.equal(before.challenges,1);tick(500);assert.equal(engine.records(p.account!.id).records[0].challenges,1);
 });
 test('dribbling through the football goal scores and dribbling over sidelines concedes',()=>{
   const a=player('football-match'),b=player('football-match');for(const [p,team]of [[a,0],[b,1]]as const){engine.act(p,{t:'sports',op:'join',court:'football-match',mode:'match',team});engine.act(p,{t:'sports',op:'ready'});}tick(3100);
   a.x=204;a.y=533.7;a.state=3;tick(50);a.y=533.3;tick(50);assert.equal(room(a).score[0],1);tick(2200);
   b.x=189;b.state=1;tick(50);assert.equal(room(a).phase,'reset');tick(1600);assert.equal(room(a).ball.holder,a.id);
 });
 test('a defensive steal requires clearing the basketball arc before scoring',()=>{
   const a=player('basketball-match'),b=player('basketball-match');for(const [p,team]of [[a,0],[b,1]]as const){engine.act(p,{t:'sports',op:'join',court:'basketball-match',mode:'match',team});engine.act(p,{t:'sports',op:'ready'});}tick(3100);
   a.x=186.85;a.y=379;a.state=0;b.x=a.x;b.y=a.y+1;tick(1000);engine.act(b,{t:'sports',op:'steal'});assert.equal(room(b).ball.holder,b.id);assert.equal(room(b).cleared,false);
   b.y=383;tick(50);assert.equal(room(b).cleared,true);
 });
 test('same-account second tab cannot enter another sport; account changes clear ownership',()=>{
   const a=player('football-drill');engine.act(a,{t:'sports',op:'join',court:'football-drill',mode:'practice'});const other={...a,id:++id};players.set(other.id,other);engine.act(other,{t:'sports',op:'join',court:'football-drill',mode:'challenge'});assert(!engine.active(other));a.account=null;tick(50);assert(!engine.active(a));
 });
 test('match timeout grants one overtime then settles a draw',()=>{
   const a=player('football-match'),b=player('football-match');for(const [p,team]of [[a,0],[b,1]]as const){engine.act(p,{t:'sports',op:'join',court:'football-match',mode:'match',team});engine.act(p,{t:'sports',op:'ready'});}tick(3100);tick(180_000);assert.equal(room(a).overtime,true);tick(30_000);assert.equal(room(a).phase,'finished');assert.match(room(a).message,/平局/);
 });
 test('third goal settles match and cannot score again during celebration',()=>{
   const a=player('football-match'),b=player('football-match');for(const [p,team]of [[a,0],[b,1]]as const){engine.act(p,{t:'sports',op:'join',court:'football-match',mode:'match',team});engine.act(p,{t:'sports',op:'ready'});}tick(3100);
   for(let i=0;i<3;i++){const p=room(a).ball.holder===a.id?a:b;p.x=204;p.y=534;p.state=3;tick(400);shoot(p,1100,0,-1);tick(i<2?2400:600);}
   assert.equal(room(a).score[0],3);assert.equal(room(a).phase,'finished');tick(500);assert.equal(room(a).score[0],3);
 });
 test('redesigned goal mouths match scoring and side/back contacts cannot score',()=>{
   const c=SPORTS_BY_ID['football-match'],[north,south]=footballGoals(c);
   assert.equal(c.x1-c.x0,28);assert.equal(c.y1-c.y0,44);
   for(const g of [north,south]){
     const inside={x:g.x,y:g.y-g.back},outside={x:g.x,y:g.y+g.back};
     assert.equal(footballGoalCrossing(c,inside,outside),g.team);
     assert.equal(footballGoalCrossing(c,outside,inside),null);
     assert.equal(footballGoalCrossing(c,{...inside,x:g.x+3.1},{...outside,x:g.x+3.1}),null);
     assert.equal(footballGoalCrossing(c,{x:g.x-5,y:g.y+g.back},{x:g.x+5,y:g.y+g.back}),null);
   }
   const a=player('football-match'),b=player('football-match');for(const [p,team]of [[a,0],[b,1]]as const){engine.act(p,{t:'sports',op:'join',court:c.id,mode:'match',team});engine.act(p,{t:'sports',op:'ready'});}tick(3100);
   a.x=204;a.y=575.5;a.state=0;tick(400);shoot(a,800,0,1);tick(600);assert.deepEqual(room(a).score,[0,1]);
 });
 test('basketball distance smoothly narrows the window and accelerates the meter, with bounded extremes',()=>{
   let previous=basketballWindow(0,false);
   for(let d=.25;d<=20;d+=.25){const current=basketballWindow(d,false);assert(current.chargeMs<=previous.chargeMs);assert(current.half<=previous.half);assert(current.half>0);assert(current.center-current.half>0&&current.center+current.half<1);previous=current;}
   assert.deepEqual(basketballWindow(-1,false),basketballWindow(2,false));assert.deepEqual(basketballWindow(100,false),basketballWindow(12,false));
   for(const d of [2,6.4,12]){const w=basketballWindow(d,false),pressured=basketballWindow(d,true,true);assert(pressured.half<w.half);assert.equal(pressured.chargeMs,w.chargeMs);}
   console.log('Distance settings:',JSON.stringify([2,6.4,12].map(distance=>({distance,...basketballWindow(distance,false)}))));
 });
 test('near middle and far shots use the matching release duration; early late and held-through shots miss',()=>{
   const court=SPORTS_BY_ID['basketball-drill'];
   for(const d of [2,6.4,12])for(const offset of [0,-1.5,1.5,9]){
     const p=player(court.id);engine.act(p,{t:'sports',op:'join',court:court.id,mode:'practice'});p.x=court.goal[0];p.y=court.goal[1]+d;tick(300);
     const w=basketballWindow(d,false),held=offset===9?w.chargeMs:(w.center+offset*w.half)*w.chargeMs;
     shoot(p,held,0,-1);tick(1600);assert.equal(room(p).score[0],offset===0?1:0,`distance ${d} offset ${offset}`);engine.leave(p);players.delete(p.id);
   }
 });
 test('basketball defensive window only includes a connected opponent in front of the shooter',()=>{
   const shooter={x:0,y:8,team:0 as const},goal:[number,number]=[0,0];
   const front={x:0,y:6,team:1 as const,connected:true};
   assert(basketballDefended(shooter,goal,[front]));
   for(const p of [{...front,y:10},{...front,team:0 as const},{...front,connected:false},{...front,y:4}])assert(!basketballDefended(shooter,goal,[p]));
 });
 console.log(`${passed} sports groups passed`);
}finally{db.close();}
