/** Campus picnic over real sockets: its own server and temporary SQLite, disposable accounts, positions held by the server. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {inflateSync} from 'node:zlib';
import WebSocket from 'ws';
import {CAMPUS_PICNIC_RULES as RULES,Interiors,World,blockFishingHut,campusPicnicDoors,campusPicnicSpotProblem,installFarmProcurement,installFarmSharing,installFarmWorks,
  type CampusMeta,type CampusPicnicState,type InteriorsData,type ServerMsg} from '@cziu/shared';
import {Store} from '../src/store';

const C=new URL('../../client/public/campus/',import.meta.url);
const meta=JSON.parse(readFileSync(new URL('campus.json',C),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(new URL('campus.bin',C)))));
blockFishingHut(world);installFarmWorks(world);installFarmProcurement(world);installFarmSharing(world);
const doors=campusPicnicDoors(new Interiors(JSON.parse(readFileSync(new URL('interiors.json',C),'utf8')) as InteriorsData));
const plants=(JSON.parse(readFileSync(new URL('plants.json',C),'utf8')) as {plants:{t:string;x:number;y:number}[]}).plants;
const LAWNS:{x:number;y:number}[]=[];
for(let y=180;y<700&&LAWNS.length<8;y+=7)for(let x=150;x<900&&LAWNS.length<8;x+=11)if(!campusPicnicSpotProblem(world,x,y,{doors,plants,mats:LAWNS}))LAWNS.push({x,y});
let lawnAt=0;const lawn=()=>LAWNS[lawnAt++];

const dir=mkdtempSync(join(tmpdir(),'cziu-picnic-ws-')),file=join(dir,'test.db'),nonce=randomUUID().slice(0,7);
const port=await new Promise<number>((yes,no)=>{const probe=createServer();probe.on('error',no);probe.listen(0,'127.0.0.1',()=>{const a=probe.address();assert(a&&typeof a!=='string');probe.close(()=>yes(a.port));});});
const store=new Store(file);store.db.exec('pragma busy_timeout=5000');
let log='',failure:Error|undefined,seq=0,groups=0;const clients:Client[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),rid=()=>`pkw_${nonce}_${++seq}`;
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{log+=String(d);});server.stderr.on('data',d=>{log+=String(d);});server.on('error',e=>{failure=e;});

class Client{
  ws!:WebSocket;events:ServerMsg[]=[];last=0;
  constructor(readonly acct:number|null,readonly token:string|null){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.events=[];
    this.ws.on('message',(data,binary)=>{if(!binary)this.events.push(JSON.parse(String(data)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',...(this.token?{token:this.token}:{}),x:LAWNS[0].x-3,y:LAWNS[0].y,line:1});
    await this.wait(m=>m.t==='campusPicnic',0);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length){
    const end=Date.now()+8000;
    while(Date.now()<end){const hit=this.events.slice(from).find(test);if(hit)return hit;await pause(10);}
    const last=[...this.events].reverse().find(e=>e.t==='campusPicnic') as CampusPicnicState|undefined;
    throw Error(`timeout on ${this.acct}; recent ${this.events.slice(-6).map(m=>m.t==='toast'?m.text:m.t).join(',')}; picnic line ${last?.line} mats ${JSON.stringify(last?.mats.map(m=>[m.owner,m.line]))}`);
  }
  get picnic():CampusPicnicState{const m=[...this.events].reverse().find(e=>e.t==='campusPicnic');assert(m&&m.t==='campusPicnic');return m;}
  /** One request, no faster than a person taps (the server takes one per 200 ms), and the reply that echoes its id. */
  async op(fields:Record<string,unknown>,id=rid()){
    while(Date.now()-this.last<220)await pause(5);
    this.last=Date.now();this.send({t:'campusPicnic',rid:id,...fields});
    return await this.wait(m=>m.t==='campusPicnic'&&m.rid===id) as CampusPicnicState;
  }
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(350);}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});}
}
const register=(tag:string,items:Record<string,number>={})=>{
  const r=store.register(`pkw_${tag}_${nonce}`,randomUUID(),`野餐${tag}${nonce.slice(0,3)}`,'');if(typeof r==='string')throw Error(r);
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(items),r.account.id);return r;
};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const join_=async(tag:string,items:Record<string,number>={})=>{const r=register(tag,items),c=await new Client(r.account.id,r.token).connect();clients.push(c);return {r,c,acct:r.account.id};};
const check=async(name:string,run:()=>Promise<void>)=>{await run();groups++;console.log(`PASS ${name}`);};
const FOOD='farm_salad',MAT=RULES.mat;

try{
  const end=Date.now()+15000;while(!log.includes('[server] ')&&Date.now()<end&&!failure&&server.exitCode===null)await pause(30);assert(!failure);assert(log.includes('[server] '),log);

  await check('a mat laid on the lawn appears for everyone on the line, food and all, and the owner’s other window follows',async()=>{
    const spot=lawn(),{r,c:owner,acct}=await join_('owner',{[MAT]:1,[FOOD]:3}),{c:other}=await join_('other');
    const twin=await new Client(acct,r.token).connect();clients.push(twin);
    await owner.tp(spot.x-RULES.ahead,spot.y);await other.tp(spot.x-RULES.ahead,spot.y+1);
    const from=other.events.length,laid=await owner.op({op:'lay',x:spot.x,y:spot.y});assert(laid.accepted,laid.reason);
    const seen=await other.wait(m=>m.t==='campusPicnic'&&m.mats.some(x=>x.owner===acct),from) as CampusPicnicState,mat=seen.mats.find(x=>x.owner===acct)!;
    assert.equal(mat.x,spot.x);assert.equal(bag(acct)[MAT]??0,0);
    // Each wait starts from before the request that triggers it: the broadcast can land before the requester's own reply.
    const seenFood=other.events.length;
    const fed=await owner.op({op:'food',id:mat.id,item:FOOD,quantity:3,audience:'everyone'});assert(fed.accepted);
    await other.wait(m=>m.t==='campusPicnic'&&m.mats.some(x=>x.id===mat.id&&x.food?.remaining===3),seenFood);
    await twin.wait(m=>m.t==='campusPicnic'&&m.mine?.food?.remaining===3,0);
    const seenTake=owner.events.length;
    const took=await other.op({op:'take',id:mat.id});assert(took.accepted);assert.equal(took.effect?.kind,'take');
    await owner.wait(m=>m.t==='campusPicnic'&&m.mine?.food?.remaining===2,seenTake);
    await twin.close();
  });

  await check('another line sees nothing; the owner on another line still sees their own mat',async()=>{
    const spot=lawn(),{c:owner,acct}=await join_('liner',{[MAT]:1}),{c:far}=await join_('far');
    await owner.tp(spot.x-RULES.ahead,spot.y);assert((await owner.op({op:'lay',x:spot.x,y:spot.y})).accepted);
    const from=far.events.length;far.send({t:'line',n:2});await far.wait(m=>m.t==='campusPicnic'&&m.line===2,from);
    assert(!far.picnic.mats.some(m=>m.owner===acct));
    const f2=owner.events.length;owner.send({t:'line',n:2});const there=await owner.wait(m=>m.t==='campusPicnic'&&m.line===2,f2) as CampusPicnicState;
    assert.equal(there.mine?.owner,acct);assert.equal(there.mats.length,0);
  });

  await check('two students taking the last portion at once: exactly one gets it',async()=>{
    const spot=lawn(),{c:owner,acct}=await join_('racer',{[MAT]:1,[FOOD]:1}),{c:a,acct:aa}=await join_('ra'),{c:b,acct:bb}=await join_('rb');
    for(const c of [owner,a,b])await c.tp(spot.x-RULES.ahead,spot.y);
    assert((await owner.op({op:'lay',x:spot.x,y:spot.y})).accepted);const id=owner.picnic.mine!.id;
    assert((await owner.op({op:'food',id,item:FOOD,quantity:1,audience:'everyone'})).accepted);
    const [ra,rb]=await Promise.all([a.op({op:'take',id}),b.op({op:'take',id})]);
    assert.equal([ra,rb].filter(r=>r.accepted).length,1);assert.equal((bag(aa)[FOOD]??0)+(bag(bb)[FOOD]??0),1);
    void acct;
  });

  await check('reach and position come from the server, not the request',async()=>{
    const spot=lawn(),{c:owner}=await join_('reach',{[MAT]:1});
    await owner.tp(spot.x-12,spot.y);const r=await owner.op({op:'lay',x:spot.x,y:spot.y});assert.match(r.reason!,/站到/);
  });

  await check('a guest sees the mats but cannot lay or take',async()=>{
    const guest=await new Client(null,null).connect();clients.push(guest);
    assert(guest.picnic.mats.length>0,'the mats on line 1 are public');
    const id=guest.picnic.mats[0].id;const r=await guest.op({op:'take',id});assert.match(r.reason!,/登录/);
  });

  await check('a socket dropped right after taking loses nothing, and the claim holds after reconnecting',async()=>{
    const spot=lawn(),{c:owner}=await join_('dropper',{[MAT]:1,[FOOD]:2}),{r,c:taker,acct}=await join_('taker');
    for(const c of [owner,taker])await c.tp(spot.x-RULES.ahead,spot.y);
    assert((await owner.op({op:'lay',x:spot.x,y:spot.y})).accepted);const id=owner.picnic.mine!.id;
    assert((await owner.op({op:'food',id,item:FOOD,quantity:2,audience:'everyone'})).accepted);
    taker.send({t:'campusPicnic',op:'take',id,rid:rid()});await taker.close();await pause(400);
    const back=await new Client(acct,r.token).connect();clients.push(back);await back.tp(spot.x-RULES.ahead,spot.y);
    const got=bag(acct)[FOOD]??0;const again=await back.op({op:'take',id});
    if(got===1)assert.match(again.reason!,/领过一份/);else assert(again.accepted);
    assert.equal(bag(acct)[FOOD],1);
  });

  await check('requests faster than a person taps are refused with a reason and change nothing',async()=>{
    const spot=lawn(),{c:owner,acct}=await join_('flood',{[MAT]:1,[FOOD]:4});await owner.tp(spot.x-RULES.ahead,spot.y);
    assert((await owner.op({op:'lay',x:spot.x,y:spot.y})).accepted);const id=owner.picnic.mine!.id;
    await pause(260);const ids=Array.from({length:6},()=>rid());for(const r of ids)owner.send({t:'campusPicnic',rid:r,op:'food',id,item:FOOD,quantity:1,audience:'everyone'});
    await pause(600);
    const replies=owner.events.filter(m=>m.t==='campusPicnic'&&ids.includes(m.rid??'')) as CampusPicnicState[];
    assert(replies.some(m=>/太快/.test(m.reason??'')));assert.equal(replies.filter(m=>m.accepted).length,1);assert.equal(bag(acct)[FOOD],3);
  });

  console.log(`${groups} campus picnic WebSocket groups passed`);
}finally{
  for(const c of clients)await c.close();
  const stopped=new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});server.kill();await stopped;store.db.close();
  assert(resolve(dir).startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('cziu-picnic-ws-'));rmSync(dir,{recursive:true,maxRetries:20,retryDelay:100});
}
