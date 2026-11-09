/** Local QA relay only. Never points at production. */
import WebSocket,{WebSocketServer} from 'ws';
const delay=Number(process.env.FISHING_DELAY_MS??150),port=Number(process.env.FISHING_PROXY_PORT??8803),target=Number(process.env.FISHING_TEST_PORT??8802);
if(target===8787||![delay,port,target].every(Number.isFinite))throw new Error('Use an isolated test server');
const server=new WebSocketServer({host:'127.0.0.1',port});
server.on('connection',down=>{
 const up=new WebSocket(`ws://127.0.0.1:${target}/campus/ws`),pending:(()=>void)[]=[];
 const deliver=(to:WebSocket,data:WebSocket.RawData,binary:boolean)=>setTimeout(()=>{if(to.readyState===WebSocket.OPEN)to.send(data,{binary});},delay);
 down.on('message',(data,binary)=>{const fn=()=>deliver(up,data,binary);if(up.readyState===WebSocket.OPEN)fn();else pending.push(fn);});
 up.on('open',()=>pending.splice(0).forEach(fn=>fn()));up.on('message',(data,binary)=>deliver(down,data,binary));
 down.on('close',()=>up.close());up.on('close',()=>down.close());down.on('error',()=>up.close());up.on('error',()=>down.close());
});
console.log(`Fishing local relay ${port} -> ${target}: ${delay} ms each way`);
