import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
import {SPORTS_BY_ID,encodeMove,type SportsMessage,type SportsMsg,type SportsView} from '@cziu/shared';
const base='http://127.0.0.1:8796/campus/api/';
const sleep=(n:number)=>new Promise(r=>setTimeout(r,n));
async function until(fn:()=>boolean,ms=7000){const at=Date.now();while(!fn()){assert(Date.now()-at<ms,'Timed out');await sleep(25);}}
class Client {
 id=0;rooms:SportsView[]=[];mine:string|null=null;errors:string[]=[];ws:WebSocket;positions:{x:number;y:number}[]=[];
 constructor(readonly token:string,x:number,y:number){this.ws=new WebSocket('ws://127.0.0.1:8796/campus/ws');this.ws.on('open',()=>this.ws.send(JSON.stringify({t:'hello',token,x,y,look:0})));this.ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data));if(m.t==='welcome')this.id=m.me.id;if(m.t==='sports-state'){this.rooms=m.rooms;this.mine=m.mine;}if(m.t==='sports-error')this.errors.push(m.message);if(m.t==='fix')this.positions.push({x:m.x,y:m.y});});}
 get room(){return this.rooms.find(r=>r.id===this.mine)!;}
 send(m:SportsMsg){this.ws.send(JSON.stringify(m));}
 close(){this.ws.close();}
}
const clients:Client[]=[];
async function create(court:string){const key=randomBytes(4).toString('hex');const r=await fetch(base+'register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:'sp_'+key,pass:randomBytes(16).toString('hex'),name:'球'+key.slice(0,5),gender:'undisclosed'})});assert(r.ok);const data=await r.json() as {token:string};const c=SPORTS_BY_ID[court],client=new Client(data.token,...c.rack);clients.push(client);await until(()=>client.id>0);return client;}
const result:Record<string,unknown>={};
try{
 const [a,b,c,d]=await Promise.all([create('football-match'),create('football-match'),create('football-match'),create('football-match')]);
 for(const [p,team]of [[a,0],[b,1],[c,0],[d,1]]as const)p.send({t:'sports',op:'join',court:'football-match',mode:'match',team});
 await until(()=>!!a.room&&a.room.members.length===4);
 for(const p of [a,b,c,d])p.send({t:'sports',op:'ready'});
 await until(()=>a.room?.phase==='playing'&&b.room?.phase==='playing');assert.equal(a.room.id,b.room.id);assert.equal(a.room.ball.holder,a.id);
 // Move teammate into an unobstructed passing lane using the game's binary movement protocol.
 const own=a.room.members.find(m=>m.id===a.id)!,mate=a.room.members.find(m=>m.id===c.id)!;
 let x=mate.x,y=mate.y;const goal={x:own.x-4,y:own.y+3};
 for(let i=0;i<25;i++){x+=(goal.x-x)*.25;y+=(goal.y-y)*.25;c.ws.send(encodeMove(x,y,4));await sleep(25);}
 a.send({t:'sports',op:'pass',dx:-4,dy:3});await until(()=>a.room?.ball.holder===c.id);
 assert.equal(b.room.id,c.room.id);result.fourPlayerPass=true;
 const roomId=a.room.id;c.close();await until(()=>a.room.members.find(m=>m.id===c.id)?.connected===false);assert.notEqual(a.room.ball.holder,c.id);
 const restored=new Client(c.token,x,y);clients.push(restored);await until(()=>restored.id>0&&restored.mine===roomId);result.reconnect=true;
 for(const p of [a,b,d,restored])p.send({t:'sports',op:'leave'});
 await until(()=>a.mine===null&&b.mine===null);result.exitCleanup=true;
 const latencies=[];
 for(const delay of [60,150,300]){
   const p=await create('basketball-drill');p.send({t:'sports',op:'join',court:'basketball-drill',mode:'challenge'});await until(()=>!!p.room&&p.room.ball.holder===p.id);await sleep(300);
   const seq=Date.now();const charge=setTimeout(()=>p.send({t:'sports',op:'charge',seq}),delay);await sleep(816);await sleep(delay+(delay===300?90:0));p.send({t:'sports',op:'shoot',seq,held:816,dx:0,dy:-1});clearTimeout(charge);
   await until(()=>p.room?.score[0]===1);latencies.push({oneWayDelayMs:delay,jitterMs:delay===300?90:0,score:p.room.score[0]});p.send({t:'sports',op:'leave'});
 }
 result.delayedShots=latencies;
 const invalid=await create('football-match');invalid.send({t:'sports',op:'join',court:'__proto__',mode:'match',team:0});await sleep(100);assert(invalid.ws.readyState===WebSocket.OPEN);assert.equal(invalid.mine,null);
 result.invalidCourtRejected=true;
 console.log(JSON.stringify(result));
}finally{for(const c of clients)c.close();}
