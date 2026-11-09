import assert from 'node:assert/strict';
import WebSocket,{WebSocketServer} from 'ws';
import {basketballWindow,encodeMove,type SportsView} from '@cziu/shared';
const port=Number(process.env.SPORTS_TEST_PORT??8800),proxyPort=Number(process.env.SPORTS_PROXY_PORT??8801);
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let delay=60,sequence=0;
const relay=new WebSocketServer({port:proxyPort,host:'127.0.0.1'}),sockets=new Set<WebSocket>(),timers=new Set<ReturnType<typeof setTimeout>>();
relay.on('connection',down=>{
 const up=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);sockets.add(down);sockets.add(up);const pending:(()=>void)[]=[];
 const deliver=(socket:WebSocket,data:WebSocket.RawData,binary:boolean)=>{
  const timer=setTimeout(()=>{timers.delete(timer);if(socket.readyState===WebSocket.OPEN)socket.send(data,{binary});},delay+(sequence++%3===0?40:0));timers.add(timer);
 };
 down.on('message',(data,binary)=>{const fn=()=>deliver(up,data,binary);if(up.readyState===WebSocket.OPEN)fn();else pending.push(fn);});
 up.on('open',()=>pending.splice(0).forEach(fn=>fn()));up.on('message',(data,binary)=>deliver(down,data,binary));
 down.on('close',()=>{up.close();sockets.delete(down);});up.on('close',()=>{down.close();sockets.delete(up);});
});
const results:unknown[]=[];
try{
 for(delay of [60,150,300]){
  const ws=new WebSocket(`ws://127.0.0.1:${proxyPort}`);let id=0,state:SportsView|undefined;const errors:string[]=[];
  ws.on('open',()=>ws.send(JSON.stringify({t:'hello',name:'距离测试',x:214,y:388,look:0})));
  ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data));if(m.t==='welcome')id=m.me.id;if(m.t==='sports-state')state=m.rooms.find((r:SportsView)=>r.id===m.mine);if(m.t==='sports-error')errors.push(m.message);});
  const until=async(f:()=>boolean)=>{const start=Date.now();while(!f()){assert(Date.now()-start<10_000,JSON.stringify({delay,errors,state}));await sleep(20);}};
  await until(()=>id>0);ws.send(JSON.stringify({t:'sports',op:'join',court:'basketball-drill',mode:'practice'}));
  const shots=[];
  for(const distance of [2,6.4,12]){
   await until(()=>state?.ball.holder===id);await sleep(200);
   const from=state!.members.find(m=>m.id===id)!,x=204.51,y=375.22+distance,steps=Math.ceil(Math.hypot(x-from.x,y-from.y)/.25);
   for(let i=1;i<=steps;i++){ws.send(encodeMove(from.x+(x-from.x)*i/steps,from.y+(y-from.y)*i/steps,4));await sleep(70);}
   ws.send(encodeMove(x,y,0));await until(()=>Math.abs(state!.members.find(m=>m.id===id)!.y-y)<.03);await sleep(delay*2+350);
   const profile=basketballWindow(distance,false),held=Math.round(profile.center*profile.chargeMs),score=state!.score[0];
   const seq=Date.now();ws.send(JSON.stringify({t:'sports',op:'charge',seq}));await sleep(held);ws.send(JSON.stringify({t:'sports',op:'shoot',seq,held,dx:0,dy:-1}));
   await until(()=>state!.score[0]===score+1);shots.push({distance,held,score:state!.score[0]});
  }
  assert.equal(errors.length,0);results.push({roundTripMs:delay*2,jitterMs:40,shots});
  ws.send(JSON.stringify({t:'sports',op:'leave'}));await sleep(delay+150);ws.close();
 }
 console.log(JSON.stringify(results));
}finally{for(const t of timers)clearTimeout(t);for(const s of sockets)s.terminate();await new Promise<void>(r=>relay.close(()=>r()));}
