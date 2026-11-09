/** Real WebSocket farming integration on the explicitly isolated farming-live database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import WebSocket from 'ws';
import { ACTIONS, decodeSnap, encodeMove, FARM_AREA, FARM_PRIVATE_LINE, type FarmMessage, type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

const testDir=resolve(process.cwd(),'output/farming-live-20261106');
const dbPath=resolve(process.env.FARM_TEST_DB ?? join(testDir,'test.db'));
assert.equal(dbPath.toLowerCase(),join(testDir,'test.db').toLowerCase(),'Only the isolated farming-live test.db is permitted');
assert(existsSync(dbPath),'Start the isolated server before running this test');
const port=Number(process.env.FARM_TEST_PORT??8796);
assert(Number.isSafeInteger(port)&&port>1024&&port<65536);
const store=new Store(dbPath),nonce=randomUUID().replaceAll('-','').slice(0,7),created:number[]=[];
let sequence=0;
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
const rid=()=>`ws_${nonce}_${++sequence}`;
type Msg=ServerMsg;
class Client {
  ws!:WebSocket;events:Msg[]=[];snaps:{ids:number[];at:number}[]=[];id=0;line=0;
  constructor(readonly acct:number,private readonly token:string){}
  async connect(farm?:number){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.binaryType='arraybuffer';
    this.ws.on('message',(data,binary)=>{
      if(binary){
        const bytes=data instanceof ArrayBuffer?data:(data as Buffer).buffer.slice((data as Buffer).byteOffset,(data as Buffer).byteOffset+(data as Buffer).byteLength);
        const snap=decodeSnap(new DataView(bytes as ArrayBuffer));if(snap)this.snaps.push({ids:snap.list.map(p=>p.id),at:Date.now()});return;
      }
      const m=JSON.parse(String(data)) as Msg;this.events.push(m);
      if(m.t==='welcome'){this.id=m.me.id;this.line=m.line;}
    });
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,x:FARM_AREA.gate.x,y:FARM_AREA.gate.y,line:1,...(farm?{farm}:{})});
    await this.wait(m=>m.t==='welcome',0);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(test:(m:Msg)=>boolean,from=this.events.length,timeout=5000):Promise<Msg>{
    const until=Date.now()+timeout;
    while(Date.now()<until){const hit=this.events.slice(from).find(test);if(hit)return hit;await pause(15);}
    throw new Error(`Timed out waiting for account ${this.acct}; recent kinds: ${this.events.slice(-10).map(m=>m.t).join(',')}`);
  }
  async farm(op:string,fields:Record<string,unknown>={}):Promise<FarmMessage>{
    const from=this.events.length;this.send({t:'farm',op,rid:rid(),...fields});
    return await this.wait(m=>m.t==='farm',from) as FarmMessage;
  }
  async enter(owner=this.acct){
    const from=this.events.length;this.send({t:'farm',op:'enter',owner});
    const response=await this.wait(m=>m.t==='farm'&&m.farm?.owner===owner,from) as FarmMessage;
    assert.equal(this.line,FARM_PRIVATE_LINE+owner);return response;
  }
  async leave(){
    const from=this.events.length;this.send({t:'farm',op:'leave'});
    await this.wait(m=>m.t==='farm'&&m.farm===null,from);
    await this.wait(m=>m.t==='welcome'&&m.line<FARM_PRIVATE_LINE,from);
  }
  async tp(x:number,y:number){this.send({t:'tp',x,y});await pause(300);}
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(done=>{this.ws.once('close',()=>done());this.ws.close();});await pause(80);}
}
const clients:Client[]=[];
const account=(tag:string)=>{
  const result=store.register(`fw${tag}${nonce}`,randomUUID(),`农${tag}${nonce.slice(0,4)}`,'测试');
  if(typeof result==='string')throw new Error(result);created.push(result.account.id);
  return {acct:result.account.id,token:result.token};
};
const raw=(acct:number)=>{
  assert(created.includes(acct));
  const row=store.db.prepare('select coins,bag from accounts where id=?').get(acct) as {coins:number;bag:string};return {coins:row.coins,bag:JSON.parse(row.bag) as Record<string,number>};
};
const cases:{name:string;passed:boolean;details?:unknown}[]=[];
const check=async(name:string,run:()=>Promise<unknown>)=>{const details=await run();cases.push({name,passed:true,...(details===undefined?{}:{details})});console.log(`PASS ${name}`);};

try{
  const aa=account('A'),bb=account('B'),cc=account('C');
  const a=await new Client(aa.acct,aa.token).connect(),b=await new Client(bb.acct,bb.token).connect(),c=await new Client(cc.acct,cc.token).connect();
  clients.push(a,b,c);
  await check('real account claim grants starter inventory once',async()=>{
    const first=await a.farm('claim');assert(first.personal.claimed);assert.equal(raw(a.acct).bag.seed_cabbage,8);
    await a.farm('claim');assert.equal(raw(a.acct).bag.seed_cabbage,8);
    assert((await b.farm('claim')).personal.claimed);
  });
  await check('public relation request and acceptance authorize farm visiting',async()=>{
    const from=b.events.length;a.send({t:'relask',to:b.id,kind:'friend'});
    await b.wait(m=>m.t==='relask'&&m.from.id===a.id,from);
    const confirmed=a.events.length;b.send({t:'relans',from:a.id,kind:'friend',ok:true});
    await a.wait(m=>m.t==='self'&&!!m.s?.rels.some(r=>r.acct===b.acct),confirmed);
  });
  await check('shop purchase and upgrade change real inventory/coins and retry cannot pay twice',async()=>{
    await a.tp(403,122);const before=raw(a.acct);await a.farm('buy',{crop:'tomato',quantity:2});
    assert.equal(raw(a.acct).coins,before.coins-6);assert.equal(raw(a.acct).bag.seed_tomato,before.bag.seed_tomato+2);
    await a.tp(355,122);const balance=raw(a.acct).coins,request=rid();
    store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...raw(a.acct).bag,farm_copper_bar:2}),a.acct);
    const upgraded=await a.farm('upgrade',{tool:'hoe',expected:0,rid:request});assert.equal(upgraded.personal.hoe,1);
    assert.equal(raw(a.acct).coins,balance-12);assert.equal(raw(a.acct).bag.farm_copper_bar??0,0);
    await a.farm('upgrade',{tool:'hoe',expected:0,rid:request});assert.equal(raw(a.acct).coins,balance-12);
    await a.tp(FARM_AREA.gate.x,FARM_AREA.gate.y);
  });
  await check('different owners use different private lines and snapshots do not cross instances',async()=>{
    await a.enter();await b.enter();assert.notEqual(a.line,b.line);
    const at=Date.now();await pause(450);
    assert(a.snaps.filter(s=>s.at>=at).every(s=>!s.ids.includes(b.id)&&!s.ids.includes(c.id)));
    assert(b.snaps.filter(s=>s.at>=at).every(s=>!s.ids.includes(a.id)));
    assert(c.snaps.filter(s=>s.at>=at).every(s=>!s.ids.includes(a.id)&&!s.ids.includes(b.id)));
    assert(a.snaps.some(s=>s.at>=at)&&b.snaps.some(s=>s.at>=at),'received fresh binary snapshots');
  });
  await check('direct private-line joining and unrelated visit are rejected',async()=>{
    let from=c.events.length;c.send({t:'line',n:FARM_PRIVATE_LINE+a.acct});await c.wait(m=>m.t==='sys'||m.t==='toast',from);assert(c.line<FARM_PRIVATE_LINE);
    from=c.events.length;c.send({t:'line',n:'not-a-number'});await c.wait(m=>m.t==='sys'||m.t==='toast',from);assert(Number.isFinite(c.line));
    from=c.events.length;c.send({t:'farm',op:'enter',owner:a.acct});await c.wait(m=>m.t==='toast'&&/关系/.test(m.text),from);assert(c.line<FARM_PRIVATE_LINE);
  });
  await check('same-account second window cannot cancel the active farming charge',async()=>{
    const second=await new Client(aa.acct,aa.token).connect(a.acct);clients.push(second);
    await second.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),0);assert(second.line<FARM_PRIVATE_LINE);
    a.send({t:'farm',op:'start',tool:'hoe',c:53,r:48,dir:3});await pause(450);
    const from=second.events.length;second.send({t:'farm',op:'cancel'});await second.wait(m=>m.t==='toast'&&/另一窗口/.test(m.text),from);
    const acted=await a.farm('act',{tool:'hoe',c:53,r:48,dir:3});assert.equal(acted.effect?.cells.length,3);
    await second.close();
  });
  await check('a public second window cannot start a story, and repeated authentication preserves farm space',async()=>{
    const second=await new Client(aa.acct,aa.token).connect();clients.push(second);
    assert(second.line<FARM_PRIVATE_LINE);
    const denied=second.events.length;second.send({t:'w',op:'start'});
    await second.wait(m=>m.t==='toast'&&/菜园窗口/.test(m.text),denied);
    const before=(await a.farm('state')).farm!;
    const authAt=a.events.length;a.send({t:'auth',token:aa.token});
    const authenticated=await a.wait(m=>m.t==='farm'&&m.farm?.owner===aa.acct,authAt) as FarmMessage;
    assert.equal(a.line,FARM_PRIVATE_LINE+aa.acct);assert.deepEqual(authenticated.farm!.plots,before.plots);
    assert(!a.events.slice(authAt).some(m=>m.t==='w'&&!!m.v?.run),'repeated auth must not attach a story run');
    const secondAuth=second.events.length;second.send({t:'auth',token:aa.token});
    await second.wait(m=>m.t==='farm'&&m.farm===null,secondAuth);assert(second.line<FARM_PRIVATE_LINE);
    const retry=second.events.length;second.send({t:'w',op:'start'});
    await second.wait(m=>m.t==='toast'&&/菜园窗口/.test(m.text),retry);
    assert.equal(a.line,FARM_PRIVATE_LINE+aa.acct);await second.close();
  });
  await check('a related player joins the owner instance and receives shared state and snapshots',async()=>{
    await b.leave();const joined=await b.enter(a.acct);assert.equal(joined.farm?.mine,false);assert.equal(a.line,b.line);
    const at=Date.now();await pause(350);assert(b.snaps.some(s=>s.at>=at&&s.ids.includes(a.id)));assert(a.snaps.some(s=>s.at>=at&&s.ids.includes(b.id)));
    assert(c.snaps.filter(s=>s.at>=at).every(s=>!s.ids.includes(a.id)&&!s.ids.includes(b.id)));
  });
  await check('real planting, watering, accelerated test crop and steal preserve actual total yield',async()=>{
    await pause(300);await a.farm('act',{tool:'hoe',c:50,r:48,dir:3});await pause(300);
    await a.farm('act',{tool:'seed',crop:'cabbage',c:50,r:48,dir:3});await pause(300);
    const watered=await a.farm('act',{tool:'water',c:50,r:48,dir:3});const crop=watered.farm?.plots.find(p=>p.c===50&&p.r===48);assert(crop?.wateredAt);
    assert(created.includes(a.acct));
    // Test-only shortcut: only this script-created owner's exact cycle is matured; never changes real players.
    store.db.prepare('update farm_plots set ready_at=?,growth_ms=growth_target_ms where owner=? and c=50 and r=48 and cycle=?').run(Date.now()-1,a.acct,crop.cycle);
    const beforeA=raw(a.acct).bag.crop_cabbage??0,beforeB=raw(b.acct).bag.crop_cabbage??0;
    const stolen=await b.farm('act',{tool:'harvest',c:50,r:48,dir:3});assert(stolen.effect);assert.equal(raw(b.acct).bag.crop_cabbage,beforeB+1);
    await pause(300);await b.farm('act',{tool:'harvest',c:50,r:48,dir:3});assert.equal(raw(b.acct).bag.crop_cabbage,beforeB+1);
    await pause(300);await a.farm('act',{tool:'harvest',c:50,r:48,dir:3});assert.equal(raw(a.acct).bag.crop_cabbage,beforeA+5);
    return {productionTimeAcceleratedOnlyForCreatedCrop:true,totalIssued:6,visitor:1,owner:5};
  });
  await check('farm teleport and sitting-position bypasses cannot cross the private boundary',async()=>{
    let from=b.events.length;b.send({t:'tp',x:403,y:122});const fix=await b.wait(m=>m.t==='fix',from);assert(fix.t==='fix'&&fix.x<317);
    from=b.events.length;b.send({t:'line',n:1});await b.wait(m=>m.t==='toast'&&/先离开/.test(m.text),from);assert.equal(b.line,FARM_PRIVATE_LINE+a.acct);
    // Approach the south portal edge with valid short moves, then try the old sub-1.5m seated hop.
    for(let i=1;i<=7;i++)b.ws.send(encodeMove(231,208+i*.8,4));
    await pause(100);b.ws.send(encodeMove(231,214,4));await pause(100);
    from=b.events.length;b.ws.send(encodeMove(231,215,(ACTIONS.indexOf('sit')+1)<<4));
    const seatFix=await b.wait(m=>m.t==='fix',from);assert(seatFix.t==='fix'&&seatFix.y<=214.21,'seated state must not bypass farm walls');
  });
  await check('closing the gate evicts a visitor and prevents another entry',async()=>{
    const from=b.events.length;await a.farm('open',{value:false});await b.wait(m=>m.t==='farm'&&m.farm===null,from);
    await b.wait(m=>m.t==='welcome'&&m.line<FARM_PRIVATE_LINE,from);
    const denied=b.events.length;b.send({t:'farm',op:'enter',owner:a.acct});await b.wait(m=>m.t==='toast'&&/关门/.test(m.text),denied);
    await a.farm('open',{value:true});await b.enter(a.acct);
  });
  await check('unlinking immediately removes an active visitor without allowing stale harvest access',async()=>{
    const from=b.events.length,start=Date.now();a.send({t:'relend',acct:b.acct});await b.wait(m=>m.t==='farm'&&m.farm===null,from);
    assert(Date.now()-start<700,'unlink evicts synchronously rather than waiting for the 1-second poll');
    await b.wait(m=>m.t==='welcome'&&m.line<FARM_PRIVATE_LINE,from);
    const no=b.events.length;b.send({t:'farm',op:'enter',owner:a.acct});await b.wait(m=>m.t==='toast'&&/关系/.test(m.text),no);
  });
  await check('owner disconnect and authenticated reconnect restore the server-side private visit and plots',async()=>{
    const view=await a.farm('state');const previous=view.farm!.plots;
    await a.close();const again=await new Client(aa.acct,aa.token).connect(a.acct);clients.push(again);
    const resumed=await again.wait(m=>m.t==='farm'&&m.farm?.owner===a.acct,0) as FarmMessage;
    assert.equal(again.line,FARM_PRIVATE_LINE+a.acct);assert.deepEqual(resumed.farm!.plots,previous);
    await again.leave();assert(again.line<FARM_PRIVATE_LINE);
  });
  const report={passed:true,port,accountsCreated:created.length,cases,limitations:['Only script-created crops were accelerated for maturity tests; this is not a user playtime test.','These tests run against the isolated farming-live test database and do not clean or change existing accounts.']};
  writeFileSync(join(testDir,'ws-report.json'),JSON.stringify(report,null,2),'utf8');console.log(`${cases.length} farming WebSocket groups passed`);
}finally{
  for(const client of clients)await client.close();store.db.close();
}
