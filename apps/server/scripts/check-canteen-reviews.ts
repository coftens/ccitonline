import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { handleHttp, type ApiContext } from '../src/api';
import { reviewIp } from '../src/reviewIp';
import { reviewRegion } from '../src/reviewRegion';

const store = new Store(':memory:');
const game = new Game(store.db,JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')),mkdtempSync(join(tmpdir(),'canteen-test-')));
const c=game.canteens;
const student=store.register('canteen_check',randomUUID(),'食堂验收员','');assert(typeof student!=='string');
store.db.prepare("update accounts set role='student',rep=20,credit=80 where id=?").run(student.account.id);
const outsider=store.register('canteen_visitor',randomUUID(),'游客验收员','');assert(typeof outsider!=='string');
let pos:Pos|null={b:'canteen1',f:0,x:0,y:0},checks=0;
const token=randomUUID();
const ctx={store,game,adminToken:token,adminPage:'test',cleanText:(s:string)=>s,playerPos:()=>pos,selfChanged:()=>{}} as unknown as ApiContext;
const server=createServer((req,res)=>{void handleHttp(req,res,ctx).catch(e=>{console.error(e);res.writeHead(500);res.end('{}');});});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const address=server.address();assert(address&&typeof address!=='string');
const req=async(path:string,method='GET',body?:unknown,auth:string|undefined=student.token)=>{
 const r=await fetch(`http://127.0.0.1:${address.port}/campus/api/${path}`,{method,headers:{...(auth?{authorization:`Bearer ${auth}`}:{ }), 'content-type':'application/json','x-forwarded-for':'113.118.113.77, 188.239.23.34'},body:body?JSON.stringify(body):undefined});
 return {status:r.status,body:await r.json() as any};
};
const check=async(name:string,run:()=>void|Promise<void>)=>{await run();console.log(`PASS ${name}`);checks++;};
let shop=0,request=0;
try {
 await check('empty catalog; unauthenticated admin and nonstudent submissions rejected',async()=>{
  assert.deepEqual(c.list(),[]);assert.equal((await req('admin/canteen/shops')).status,401);
  assert.equal((await req('canteen/requests','POST',{place:'canteen1',floor:1,name:'验收小店'},outsider.token)).status,400);
 });
 await check('floors, canteens, lengths and normalized duplicate suggestions validated',async()=>{
  for(const floor of [0,3,-1,1.5,'1'])assert.equal((await req('canteen/requests','POST',{place:'canteen1',floor,name:'验收小店'})).status,400);
  assert.equal((await req('canteen/requests','POST',{place:'else',floor:1,name:'验收小店'})).status,400);
  const r=await req('canteen/requests','POST',{place:'canteen1',floor:1,name:'验收小店',note:'西侧楼梯旁'});assert.equal(r.status,200);request=r.body.id;
  assert.equal((await req('canteen/requests','POST',{place:'canteen1',floor:1,name:'验收 小店'})).status,400);
  assert.equal((await req('canteen/requests','GET',undefined,outsider.token)).body.length,0);
 });
 await check('admin approval creates real shop atomically; repeated approval rejected',async()=>{
  const data={ok:true,place:'canteen1',floor:1,name:'验收小店',note:'西侧楼梯旁',reply:'已核实'};
  assert.equal((await req(`admin/canteen/requests/${request}`,'PUT',data,token)).status,200);
  assert.equal((await req(`admin/canteen/requests/${request}`,'PUT',data,token)).status,400);
  shop=c.list()[0].id;assert.equal(c.requests(student.account.id)[0].status,'approved');
 });
 await check('server position, floor and invalid star ratings enforced',async()=>{
  for(const b of ['canteen2','library']){pos={x:0,y:0,b,f:0};assert.equal((await req(`canteen/shops/${shop}`,'POST',{stars:5,text:'测试'})).status,400);}
  pos={x:0,y:0,b:'canteen1',f:2};assert.equal((await req(`canteen/shops/${shop}`,'POST',{stars:5})).status,400);
  pos={x:0,y:0,b:'canteen1',f:0};for(const stars of [0,6,3.5,'5'])assert(c.rate(student.account.id,'测试',shop,stars,'','江苏省'));
 });
 await check('authoritative IP region cannot be chosen in request body; one vote per account',async()=>{
  const r=await req(`canteen/shops/${shop}`,'POST',{stars:4,text:'份量不错',region:'伪造地区',ip:'113.118.113.77'});assert.equal(r.status,200);
  assert.equal(r.body.reviews[0].region,'地区未知');assert(!JSON.stringify(r.body).includes('113.118'));
  assert.equal((await req(`canteen/shops/${shop}`,'POST',{stars:5})).status,400);assert.equal(c.shop(shop)!.n,1);
  store.db.prepare("update canteen_reviews set day='2020-01-01'").run();
  assert.equal(c.rate(student.account.id,'测试',shop,5,'更新','江苏省'),null);assert.equal(c.shop(shop)!.n,1);assert.equal(c.shop(shop)!.avg,5);
 });
 await check('current nickname, satisfaction and moderation agree; hidden review cannot be evaded',()=>{
  assert.equal(c.rate(500,'第二位',shop,4,'','浙江省'),null);assert.equal(c.rate(501,'第三位',shop,1,'','中国'),null);
  assert.equal(c.shop(shop)!.n,3);assert.equal(c.shop(shop)!.satisfied,67);
  store.setName(student.account.id,'新昵称');assert(c.detail(shop,student.account.id)!.reviews.some(r=>r.name==='新昵称'));
  const id=c.detail(shop,student.account.id)!.mine!.id;c.hideReview(id,true);assert.equal(c.shop(shop)!.n,2);
  assert(c.rate(student.account.id,'测试',shop,5,'试图重发','江苏省'));c.hideReview(id,false);assert.equal(c.shop(shop)!.n,3);
 });
 await check('pagination covers star-only reviews; inactive shops and duplicate creation blocked',()=>{
  for(let i=0;i<12;i++)assert.equal(c.rate(600+i,`同学${i}`,shop,4,'','上海市'),null);
  assert.equal(c.detail(shop,0,1)!.reviews.length,10);assert.equal(c.detail(shop,0,2)!.reviews.length,5);
  assert.equal(typeof c.saveShop({place:'canteen1',floor:1,name:'验收 小店'}),'string');
  c.saveShop({place:'canteen1',floor:1,name:'验收小店'},shop,false);assert.equal(c.list().length,0);assert.equal(c.detail(shop,0),null);
  assert(c.rate(900,'测试',shop,5,'','江苏省'));c.saveShop({place:'canteen1',floor:1,name:'验收小店'},shop,true);
 });
 await check('application rate cap and rejection visible only to applicant',()=>{
  assert.equal(typeof c.request(student.account.id,'测试',{place:'canteen2',floor:2,name:'测试二店'}),'number');
  const id=c.request(student.account.id,'测试',{place:'canteen2',floor:1,name:'测试三店'});assert.equal(typeof id,'number');
  assert.equal(typeof c.request(student.account.id,'测试',{place:'canteen2',floor:1,name:'测试四店'}),'string');
  c.reviewRequest(Number(id),false,'名称不完整',{place:'',floor:0,name:''});assert(c.requests(student.account.id).some(r=>r.reply==='名称不完整'));
 });
 await check('IPv4 and IPv6 local lookup; private/invalid address fallback',async()=>{
  assert.equal(await reviewRegion('113.118.113.77'),'广东省');assert.equal(await reviewRegion('240e:3b7:3272:d8d0:db09:c067:8d59:539e'),'广东省');
  for(const ip of ['bad','127.0.0.1','10.1.2.3','::1','fd00::1'])assert.equal(await reviewRegion(ip),'地区未知');
 });
 await check('trusted proxy chain scans from the right, rejects spoof and unknown proxy',()=>{
  const request=(peer:string,xff:string)=>({socket:{remoteAddress:peer},headers:{'x-forwarded-for':xff}} as IncomingMessage);
  assert.equal(reviewIp(request('127.0.0.1','1.2.3.4, 113.118.113.77, 172.237.30.107')),'113.118.113.77');
  assert.equal(reviewIp(request('127.0.0.1','1.2.3.4, 113.118.113.77, 47.100.217.181, 172.237.30.107')),'113.118.113.77');
  assert.equal(reviewIp(request('127.0.0.1','1.2.3.4, 9.8.7.6')),'');
  assert.equal(reviewIp(request('113.118.113.77','1.2.3.4')),'113.118.113.77');
  assert.equal(reviewIp(request('127.0.0.1','bad, 172.237.30.107')),'');
 });
 await check('both third floors reject meal purchases; old review writes retired',async()=>{
  for(const b of ['canteen1','canteen2'])assert.match(game.buy(student.account.id,b,'baozi',1,{b,f:2,x:0,y:0})!,/一、二楼/);
  assert.equal((await req('ratings/canteen1','POST',{stars:5})).status,409);
 });
 console.log(`${checks} canteen checks passed`);
} finally {server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));store.db.close();}
