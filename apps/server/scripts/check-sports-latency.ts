import assert from 'node:assert/strict';
import WebSocket,{WebSocketServer} from 'ws';
import {randomBytes} from 'node:crypto';
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let delay=60,seq=0;
const relay=new WebSocketServer({port:8797,host:'127.0.0.1'}),sockets=new Set<WebSocket>(),timers=new Set<ReturnType<typeof setTimeout>>();
relay.on('connection',down=>{
 const up=new WebSocket('ws://127.0.0.1:8796/campus/ws');sockets.add(down);sockets.add(up);const pending:(()=>void)[]=[];
 const deliver=(socket:WebSocket,data:WebSocket.RawData,binary:boolean)=>{
  const ms=delay+(seq++%3===0?40:0);const t=setTimeout(()=>{timers.delete(t);if(socket.readyState===WebSocket.OPEN)socket.send(data,{binary});},ms);timers.add(t);
 };
 down.on('message',(data,binary)=>{const fn=()=>deliver(up,data,binary);if(up.readyState===WebSocket.OPEN)fn();else pending.push(fn);});
 up.on('open',()=>pending.splice(0).forEach(fn=>fn()));up.on('message',(data,binary)=>deliver(down,data,binary));
 down.on('close',()=>{up.close();sockets.delete(down);});up.on('close',()=>{down.close();sockets.delete(up);});
});
const results=[];
try{
 for(delay of [60,150,300]){
  const key=randomBytes(5).toString('hex'),r=await fetch('http://127.0.0.1:8796/campus/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:'lag_'+key,pass:randomBytes(16).toString('hex'),name:'延迟'+key.slice(0,4),gender:'undisclosed'})});assert(r.ok);const {token}=await r.json()as{token:string};
  const ws=new WebSocket('ws://127.0.0.1:8797');let id=0,state:any=null;const errors:string[]=[];
  ws.on('open',()=>ws.send(JSON.stringify({t:'hello',token,x:214,y:388,look:0})));
  ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(String(data));if(m.t==='welcome')id=m.me.id;if(m.t==='sports-state')state=m.rooms.find((r:any)=>r.id===m.mine);if(m.t==='sports-error')errors.push(m.message);});
  const until=async(f:()=>boolean)=>{const start=Date.now();while(!f()){assert(Date.now()-start<8000,JSON.stringify({delay,errors}));await sleep(20);}};
  await until(()=>id>0);ws.send(JSON.stringify({t:'sports',op:'join',court:'basketball-drill',mode:'challenge'}));await until(()=>state?.ball.holder===id);
  const action=Date.now();ws.send(JSON.stringify({t:'sports',op:'charge',seq:action}));await sleep(816);ws.send(JSON.stringify({t:'sports',op:'shoot',seq:action,held:816,dx:0,dy:-1}));
  await until(()=>state?.score[0]===1);assert.equal(errors.length,0);results.push({roundTripMs:delay*2,jitterMs:40,score:state.score[0],errors:errors.length});
  ws.send(JSON.stringify({t:'sports',op:'leave'}));await sleep(delay+150);ws.close();
 }
 console.log(JSON.stringify({delayedBothDirections:results}));
}finally{for(const t of timers)clearTimeout(t);for(const s of sockets)s.terminate();await new Promise<void>(r=>relay.close(()=>r()));}
