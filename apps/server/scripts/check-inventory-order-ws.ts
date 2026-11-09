/** Inventory ordering over real sockets, restricted to its own test database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import WebSocket from 'ws';
import type { ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

const dir=resolve('output/inventory-order-live-20261106'),file=resolve(process.env.INVENTORY_TEST_DB??join(dir,'test.db'));
assert.equal(file.toLowerCase(),join(dir,'test.db').toLowerCase());assert(existsSync(file));
const port=Number(process.env.INVENTORY_TEST_PORT??8799),store=new Store(file),nonce=randomUUID().replaceAll('-','').slice(0,6);
const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const clients:Socket[]=[],cases:string[]=[];
class Socket{
  ws!:WebSocket;events:ServerMsg[]=[];
  constructor(readonly token?:string){}
  async connect(){
    this.ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);this.ws.on('message',(raw,binary)=>{if(!binary)this.events.push(JSON.parse(String(raw)) as ServerMsg);});
    await new Promise<void>((yes,no)=>{this.ws.once('open',yes);this.ws.once('error',no);});
    this.send({t:'hello',token:this.token,x:231,y:212,line:1});await this.wait(m=>m.t==='welcome',0);return this;
  }
  send(m:unknown){this.ws.send(JSON.stringify(m));}
  async wait(test:(m:ServerMsg)=>boolean,from=this.events.length):Promise<ServerMsg>{
    const end=Date.now()+5000;while(Date.now()<end){const m=this.events.slice(from).find(test);if(m)return m;await pause(10);}throw Error(`Timeout; recent ${this.events.slice(-8).map(m=>m.t).join(',')}`);
  }
  async close(){if(!this.ws||this.ws.readyState===WebSocket.CLOSED)return;await new Promise<void>(yes=>{this.ws.once('close',()=>yes());this.ws.close();});await pause(40);}
}
const check=async(name:string,run:()=>Promise<void>)=>{await run();cases.push(name);console.log(`PASS ${name}`);};
const reg=(tag:string)=>{const r=store.register(`io${tag}${nonce}`,randomUUID(),`排${tag}${nonce.slice(0,4)}`,'');if(typeof r==='string')throw Error(r);return r;};
try{
  const aa=reg('A'),bb=reg('B'),a=await new Socket(aa.token).connect(),twin=await new Socket(aa.token).connect(),other=await new Socket(bb.token).connect(),guest=await new Socket().connect();clients.push(a,twin,other,guest);
  const original=()=>store.db.prepare('select bag,found,coins from accounts where id=?').get(aa.account.id);
  await check('guest cannot save layouts and malformed input leaves the account layout unchanged',async()=>{
    const g=guest.events.length;guest.send({t:'inventoryOrder',items:['farm_tool_hoe']});await guest.wait(m=>m.t==='toast'&&/登录/.test(m.text),g);
    const before=original();for(const items of [null,['__proto__'],[1],['seed_cabbage',{}],Array(257).fill('seed_cabbage')]){
      const from=a.events.length;a.send({t:'inventoryOrder',items});await a.wait(m=>m.t==='toast',from);assert.deepEqual(original(),before);
    }
    assert.equal((store.db.prepare('select inventory_order from accounts where id=?').get(aa.account.id) as {inventory_order:string}).inventory_order,'[]');
  });
  const order=['farm_tool_hoe',null,'seed_cabbage',null,'farm_tool_water','seed_tomato',null,'farm_tool_harvest'];
  await check('empty slots and later indexes are preserved while duplicates become null on all same-account sockets',async()=>{
    const before=original(),from=a.events.length,fromTwin=twin.events.length,fromOther=other.events.length;
    a.send({t:'inventoryOrder',items:['farm_tool_hoe',null,'seed_cabbage','farm_tool_hoe','farm_tool_water','seed_tomato','seed_cabbage','farm_tool_harvest']});
    const s=await a.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_hoe',from),t=await twin.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_hoe',fromTwin);
    assert(s.t==='self'&&t.t==='self');assert.deepEqual(s.s?.inventoryOrder,order);assert.deepEqual(t.s?.inventoryOrder,order);assert.deepEqual(original(),before);
    await pause(100);assert(!other.events.slice(fromOther).some(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_hoe'));
  });
  await check('a valid 256-item frame survives the websocket payload limit without granting any inventory',async()=>{
    const before=original(),from=a.events.length;a.send({t:'inventoryOrder',items:Array(256).fill('farm_tool_harvest')});
    const s=await a.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_harvest',from);assert(s.t==='self');assert.deepEqual(s.s?.inventoryOrder,['farm_tool_harvest',...Array(255).fill(null)]);assert.deepEqual(original(),before);assert.equal(a.ws.readyState,WebSocket.OPEN);
  });
  await check('ordering is allowed inside the personal farm and does not consume starter quantities',async()=>{
    let from=a.events.length;a.send({t:'farm',op:'claim',rid:`claim_${nonce}`});await a.wait(m=>m.t==='farm'&&m.personal.claimed,from);
    from=a.events.length;a.send({t:'farm',op:'enter'});await a.wait(m=>m.t==='farm'&&m.farm?.owner===aa.account.id,from);
    const before=original(),fromTwin=twin.events.length;from=a.events.length;a.send({t:'inventoryOrder',items:order});
    await a.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_hoe',from);await twin.wait(m=>m.t==='self'&&m.s?.inventoryOrder?.[0]==='farm_tool_hoe',fromTwin);assert.deepEqual(original(),before);
  });
  await check('empty-stock order survives reconnection while the other account stays isolated',async()=>{
    // These fields are intentionally absent from this account's bag; the ordering still retains them.
    const bag=JSON.parse((original() as {bag:string}).bag) as Record<string,number>;assert(!bag.farm_tool_hoe);
    await a.close();await twin.close();const again=await new Socket(aa.token).connect();clients.push(again);
    const s=await again.wait(m=>m.t==='self'&&m.s?.acct===aa.account.id,0);assert(s.t==='self');assert.deepEqual(s.s?.inventoryOrder,order);
    assert.equal((store.db.prepare('select inventory_order from accounts where id=?').get(bb.account.id) as {inventory_order:string}).inventory_order,'[]');
  });
  writeFileSync(join(dir,'ws-report.json'),JSON.stringify({passed:true,port,groups:cases.length,cases},null,2),'utf8');console.log(`${cases.length} inventory ordering WS groups passed`);
}finally{for(const c of clients)await c.close();store.db.close();}
