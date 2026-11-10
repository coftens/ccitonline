/** P06 + S10 only: real independent stack gestures, canvas holds, and a second browser over production WS. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),out=resolve('output/playwright/continuous-stack-session',new Date().toISOString().replace(/[:.]/g,'-'));
mkdirSync(out,{recursive:true});
const children:ChildProcess[]=[],browsers:any[]=[],errors:string[]=[],checks:unknown[]=[],sent:Record<string,any[]>={a:[],b:[]},received:Record<string,any[]>={a:[],b:[]};
let db:DatabaseSync|undefined,acct=0,page:any,peer:any,serverLog='';
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(label:string,test:()=>unknown,timeout=15000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(30);}};
const freePort=()=>new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const inventory=()=>{const r=db!.prepare('select bag,inventory_stacks,inventory_revision from accounts where id=?').get(acct)!;return{bag:JSON.parse(String(r.bag)),slots:JSON.parse(String(r.inventory_stacks)),revision:r.inventory_revision};};
const stock=()=>inventory().bag.seed_cabbage??0;
const acts=(id='a')=>sent[id].filter(m=>m.t==='farm'&&m.op==='act');
const planted=()=>Number(db!.prepare("select count(*) as n from farm_plots where owner=? and crop='cabbage' and r in (46,47)").get(acct)!.n);
const observe=(p:any,id:string)=>{
 p.on('pageerror',(e:Error)=>errors.push(id+': '+String(e)));
 p.on('websocket',(ws:any)=>{
  ws.on('framesent',({payload}:any)=>{if(typeof payload!=='string')return;try{const m=JSON.parse(payload);if(m.t==='farm'||m.t==='inventory')sent[id].push({...m,at:Date.now()});}catch{}});
  ws.on('framereceived',({payload}:any)=>{if(typeof payload!=='string')return;try{const m=JSON.parse(payload);if(m.t==='inventory')received[id].push({t:m.t,rid:m.rid,accepted:m.accepted,reason:m.reason,revision:m.bag?.revision});if(m.t==='farm'&&m.effect)received[id].push({t:m.t,effect:m.effect});if(m.t==='toast')received[id].push({t:m.t,text:m.text});}catch{}});
 });
};
const drag=async(p:any,from:number,to:number,half=false)=>{
 const source=p.locator(`#bag [data-inventory-index="${from}"]`),target=p.locator(`#bag [data-inventory-index="${to}"]`);await source.scrollIntoViewIfNeeded();const a=await source.boundingBox(),b=await target.boundingBox();assert(a&&b);
 await p.mouse.move(a.x+a.width/2,a.y+a.height/2);if(half)await p.keyboard.down('Shift');await p.mouse.down();await pause(200);await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:7});await p.mouse.up();if(half)await p.keyboard.up('Shift');await pause(280);
};
const walk=async(p:any,x:number,y:number)=>{const end=Date.now()+15000;try{for(;;){const at=await p.evaluate(()=>(window as any).__cziu.state()),dx=x-at.x,dy=y-at.y,d=Math.hypot(dx,dy);if(d<.15)break;assert(Date.now()<end,'walking blocked');await p.keyboard.up('w');await p.keyboard.up('a');await p.keyboard.up('s');await p.keyboard.up('d');const key=Math.abs(dx)>Math.abs(dy)?dx>0?'d':'a':dy>0?'s':'w';await p.keyboard.down(key);await pause(30);}}finally{for(const key of['w','a','s','d'])await p.keyboard.up(key);}await pause(150);};
const aim=async(p:any,c:number,r=47)=>{const at=await p.evaluate(([c,r]:number[])=>(window as any).__cziu.farmScreen(c,r),[c,r]);await p.mouse.move(at.x,at.y);return at;};
const hold=async(p:any)=>p.evaluate(()=>(window as any).__cziu.farming().input.continuous);
try{
 const serverPort=await freePort(),vitePort=await freePort();
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(out,'test.db'),LOG_DIR:join(out,'logs'),PHOTO_DIR:join(out,'photos'),BAND_MUSIC_DIR:join(out,'music'),STUDENT_ROSTER_FILE:join(out,'absent-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort)}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 const launch=async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER,headless:true});browsers.push(b);return b;},browser=await launch(),context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
 const registration=await context.request.post(`http://127.0.0.1:${vitePort}/campus/api/register`,{data:{user:'stack_'+randomUUID().slice(0,8),pass:randomUUID(),name:'双栈组合验收',gender:'undisclosed'}});assert(registration.ok());const {token}=await registration.json();
 await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),token);page=await context.newPage();observe(page,'a');await page.goto(`http://127.0.0.1:${vitePort}/campus/`);await page.waitForFunction(()=>(window as any).__cziu?.self()?.acct);acct=await page.evaluate(()=>(window as any).__cziu.self().acct);
 await page.evaluate(()=>(window as any).__cziu.teleport(231,212));await pause(600);await page.keyboard.press('e');await page.getByRole('button',{name:'领取农具与种子',exact:true}).click();await page.getByRole('dialog',{name:'新手园艺礼包'}).waitFor();
 db=new DatabaseSync(join(out,'test.db'));db.exec('pragma busy_timeout=5000');
 // The only world fixture: empty tilled test cells, before entering. Keep the existing tutorial and all inventory.
 for(const r of[46,47])for(const c of[49,50,51,52,53]){db.prepare('delete from farm_debris where owner=? and c=? and r=?').run(acct,c,r);db.prepare('insert or ignore into farm_plots(owner,c,r) values(?,?,?)').run(acct,c,r);}
 await page.getByRole('button',{name:'开始耕种',exact:true}).click();await page.waitForFunction(()=>(window as any).__cziu.farming().view?.mine);await pause(500);
 const original=inventory(),seedIndex=original.slots.findIndex((s:any)=>s?.item==='seed_cabbage');assert(seedIndex>=0);assert.equal(stock(),8);
 await page.keyboard.press('b');await page.locator('#bag').waitFor({state:'visible'});await drag(page,seedIndex,0);await drag(page,1,inventory().slots.findIndex((s:any)=>s===null));await drag(page,0,1,true);
 const split=inventory(),stackA=split.slots[0],stackB=split.slots[1];assert.equal(stackA.item,'seed_cabbage');assert.equal(stackB.item,stackA.item);assert.notEqual(stackA.stackId,stackB.stackId);assert.equal(stackA.count,4);assert.equal(stackB.count,4);assert.equal(stock(),8);await page.keyboard.press('Escape');await walk(page,231,204);
 await page.keyboard.press('1');await aim(page,50);await page.mouse.down();await until('one accepted seed',()=>acts().length===1&&planted()===1);assert.equal(stock(),7);
 await aim(page,52);await until('old queue exists',async()=>((await hold(page))?.queued??0)>=1,1000);const queued=await hold(page);assert(JSON.parse(queued.key).includes(stackA.stackId));
 const beforeSwitch=acts().length;await page.keyboard.press('2');await until('switch cancels',async()=>await hold(page)===null);assert.equal(await page.locator(`.farm-hotbar-slot[data-stack-id="${stackB.stackId}"]`).getAttribute('aria-pressed'),'true');
 await pause(450);await page.mouse.up();await pause(350);assert.equal(acts().length,beforeSwitch);assert.equal(stock(),8-beforeSwitch);checks.push({name:'same item two stack IDs: hotkey switch cancels queued seed cells and later release',queued:queued.queued,sent:beforeSwitch,stock:stock()});
 // A native second touch on the canvas cancels the mouse-owned gesture; neither release can submit it.
 await aim(page,50,46);await page.mouse.down();await until('second-stack hold',async()=>!!await hold(page));assert(JSON.parse((await hold(page)).key).includes(stackB.stackId));
 const at=await page.evaluate(()=>(window as any).__cziu.farmScreen(51,46)),cdp=await context.newCDPSession(page),beforeWrong=acts().length;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:at.x,y:at.y,id:7}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.mouse.up();await pause(650);assert.equal(await hold(page),null);assert.equal(acts().length,beforeWrong);assert.equal(stock(),8-beforeWrong);checks.push({name:'native foreign touch then mouse release makes no seed request or debit'});
 // A new deliberate hold on stack B still works after cancellation.
 await aim(page,51);await page.mouse.down();await until('new B gesture planted',()=>acts().length===beforeWrong+1&&planted()===beforeWrong+1);await page.mouse.up();await pause(350);assert.equal(stock(),8-acts().length);
 await page.screenshot({path:join(out,'01-switched-stacks.png')});
 // Second real browser shares only this disposable account; no production profile or storage state is used.
 const browserB=await launch(),contextB=await browserB.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});await contextB.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),token);peer=await contextB.newPage();observe(peer,'b');await peer.goto(`http://127.0.0.1:${vitePort}/campus/`);await peer.waitForFunction(()=>(window as any).__cziu?.self()?.acct);assert.equal(await peer.evaluate(()=>(window as any).__cziu.self().acct),acct);
 await peer.keyboard.press('b');await peer.locator('#bag').waitFor({state:'visible'});
 await aim(page,50,46);await page.mouse.down();await until('A held old B stack',()=>acts().length===beforeWrong+2&&planted()===beforeWrong+2);const held=await hold(page);assert(held&&JSON.parse(held.key).includes(stackB.stackId));
 // Peer chooses the real stack's entire remaining quantity and merges it into stack A.
 const source=peer.locator(`#bag [data-stack-id="${stackB.stackId}"]`);await source.click({button:'right'});await peer.getByRole('button',{name:'全部',exact:true}).click();const beforeMerge=inventory();assert(await hold(page),'original hold must remain active until peer mutation, not cancel on focus');await peer.locator(`#bag [data-stack-id="${stackA.stackId}"]`).click();
 await until('peer merge acknowledged',()=>received.b.some(m=>m.t==='inventory'&&m.accepted)&&!inventory().slots.some((s:any)=>s?.stackId===stackB.stackId));await until('old holding invalidated by pushed self',async()=>await hold(page)===null);
 const afterMerge=inventory(),beforeOldRelease=acts().length;assert.equal(afterMerge.bag.seed_cabbage,beforeMerge.bag.seed_cabbage);assert.equal(afterMerge.slots[0].stackId,stackA.stackId);
 await aim(page,52,46);await pause(400);await page.mouse.up();await pause(350);assert.equal(acts().length,beforeOldRelease);assert.equal(stock(),beforeMerge.bag.seed_cabbage);checks.push({name:'second browser merges held stack through inventory UI; original hold clears before release',before:beforeMerge.slots.filter((s:any)=>s?.item==='seed_cabbage'),after:afterMerge.slots.filter((s:any)=>s?.item==='seed_cabbage')});
 await page.screenshot({path:join(out,'02-original-cancelled.png')});await peer.screenshot({path:join(out,'03-peer-merged.png')});
 // Persisted totals equal starting seeds less accepted planting, with every other item and tool retained.
 const final=inventory();assert.equal(final.bag.seed_cabbage,8-planted());assert.equal(acts().length,planted());for(const[item,count]of Object.entries(original.bag))if(item!=='seed_cabbage')assert.equal(final.bag[item],count);for(const s of original.slots)if(s?.item.startsWith('farm_tool_'))assert(final.slots.some((f:any)=>f?.stackId===s.stackId&&f.item===s.item&&f.count===1));assert.deepEqual(errors,[]);
 const report={passed:true,checks,counts:{seedStart:8,seedFinal:stock(),planted:planted(),sent:acts().length},inventory:{original,split,final},requests:sent,replies:received,limitations:['Only the two requested P06/S10 edges; two actual Chromium processes and production server WS.','Account creation uses HTTP setup; claim, splitting, moving, merging, selection and planting are real UI actions.','Only nearby empty soil is a DB fixture. All original inventory/tool identities and tutorial plot remain; isolated test DB is retained.','Foreign pointer is native Chromium CDP touch input, not a physical phone. No existing player save is opened.']};writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,checks:checks.length,out,seedFinal:stock(),planted:planted()}));
}catch(error){if(page){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});const state=await page.evaluate(()=>({pos:(window as any).__cziu?.state(),input:(window as any).__cziu?.farming()?.input,tool:(window as any).__cziu?.farming()?.tool})).catch(()=>null);writeFileSync(join(out,'failure.json'),JSON.stringify({error:String(error),errors,state,sent,received,inventory:acct&&db?inventory():null,server:serverLog.slice(-1200)},null,2));}throw error;}
finally{for(const b of browsers)await b.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db?.close();}
