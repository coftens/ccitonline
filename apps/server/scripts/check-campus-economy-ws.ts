/** Production WebSocket work route: registration assets only, real 40-second shift, no DB asset/timer edits. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import WebSocket from 'ws';
import { COINS, JOB_SECONDS, World, jobPay, placeDist, type CampusMeta, type SelfState, type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { inventoryTotals } from '../src/inventoryData';

const dir=mkdtempSync(join(tmpdir(),'cziu-economy-ws-')),file=join(dir,'test.db'),store=new Store(file),out=resolve('output/campus-economy');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(resolve('apps/client/public/campus/campus.bin')))));
const place=meta.labels.find(p=>p.id==='sf_express')!,position=world.nearestFree(place.x,place.y,.3)!;
assert(position&&placeDist(meta,'sf_express',position.x,position.y)<=8);
const port=await new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));let ready=false,ws:WebSocket|undefined;
const events:ServerMsg[]=[],server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),BIND_HOST:'127.0.0.1',DB_FILE:file,LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'absent-roster.json'),ADMIN_TOKEN:randomUUID()}});
server.stdout.on('data',d=>{if(String(d).includes('[server] '))ready=true;});server.stderr.on('data',()=>{});
const wait=async(fn:(m:ServerMsg)=>boolean,from=0)=>{const end=Date.now()+10000;while(Date.now()<end){const m=events.slice(from).find(fn);if(m)return m;await pause(25);}throw Error('Expected economy reply did not arrive');};
const close=async()=>{if(ws&&ws.readyState!==WebSocket.CLOSED)await new Promise<void>(yes=>{ws!.once('close',yes);ws!.close();});};
try {
  const until=Date.now()+15000;while(!ready&&Date.now()<until&&server.exitCode===null)await pause(40);assert(ready,'isolated server startup');
  const registration=store.register(`ecows_${randomUUID().slice(0,8)}`,randomUUID(),'勤工补给验收','');assert(typeof registration!=='string');
  const a=registration.account.id;
  const connect=async()=>{events.length=0;ws=new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);ws.on('message',(data,binary)=>{if(!binary)events.push(JSON.parse(String(data)) as ServerMsg);});await new Promise<void>((yes,no)=>{ws!.once('open',yes);ws!.once('error',no);});ws.send(JSON.stringify({t:'hello',token:registration.token,...position,line:1}));return(await wait(m=>m.t==='self'&&m.s?.acct===a) as {t:'self';s:SelfState}).s;};
  const before=await connect();assert.equal(before.coins,COINS.start+COINS.login);assert.deepEqual(before.bag,{});
  let from=events.length;ws!.send(JSON.stringify({t:'sem',op:'job',job:'sf'}));const started=await wait(m=>m.t==='job',from);assert(started.t==='job'&&started.ok);
  console.log('Real 40-second shift started; no clock or inventory fixture');
  const began=Date.now();await pause(JOB_SECONDS*1000+250);
  from=events.length;ws!.send(JSON.stringify({t:'sem',op:'job',job:'sf',end:true,score:30}));
  const after=(await wait(m=>m.t==='self'&&m.s?.sem.today.jobs.sf===1,from) as {t:'self';s:SelfState}).s;
  assert.equal(after.coins,before.coins+jobPay(30).coins);assert(Object.keys(after.bag).length===2);
  const row=store.db.prepare('select items from campus_work_rewards where acct=?').get(a)!;assert(row);
  assert.deepEqual(after.bag,JSON.parse(String(row.items)));assert.deepEqual({...inventoryTotals(after.inventory!.slots)},after.bag);
  from=events.length;ws!.send(JSON.stringify({t:'sem',op:'job',job:'sf',end:true,score:30}));await wait(m=>m.t==='toast'&&m.text.includes('没有开始'),from);
  await close();const restored=await connect();assert.equal(restored.coins,after.coins);assert.deepEqual(restored.bag,after.bag);assert.deepEqual(restored.inventory,after.inventory);
  assert.equal(Number(store.db.prepare('select count(*) n from campus_work_rewards where acct=?').get(a)!.n),1);
  mkdirSync(out,{recursive:true});writeFileSync(join(out,'ws-report.json'),JSON.stringify({passed:true,route:'新注册账号 → 正常快递工位开班 → 实等40秒 → 工资与园艺补给 → 重放下班 → 重连',elapsedMs:Date.now()-began,coinsBefore:before.coins,coinsAfter:after.coins,items:after.bag,receiptCount:1,limits:['Production server and authenticated WebSockets; account starts at a valid saved-position point by the worksite.','The score 30 is sent using the real job protocol; no browser sorting game, physical phone or campus travel is claimed.','No database changes to money, inventory, XP, deadlines or rewards; this one normal asset route does not establish long-term economic balance.']},null,2));
  console.log('PASS real shift, exact wages/supplies, no duplicate payout and reconnect');
} finally {
  await close();server.kill();await new Promise<void>(yes=>{if(server.exitCode!==null||server.signalCode!==null)yes();else server.once('exit',()=>yes());});store.db.close();
}
