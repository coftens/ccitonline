/**
 * Two-seat bicycle lifecycle: native E boarding/dismounting, passenger and driver page reloads, and rear-layer cleanup.
 * Three fresh accounts use isolated loopback storage. Walking and draw-clock checks use explicit function inputs.
 */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {spawn,type ChildProcess} from 'node:child_process';import {randomUUID} from 'node:crypto';import {createServer} from 'node:net';import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep,basename} from 'node:path';
import {packState} from '@cziu/shared';import {SnapshotClock,sampleMotion} from '../../apps/client/src/net/motion';import {Store} from '../../apps/server/src/store';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
// Run with PW_CORE and BROWSER as in bike-passenger-flow.mts; accounts and storage are independent.
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),dir=mkdtempSync(join(tmpdir(),'cziu-bike-seat-')),out=resolve('output/playwright/bike-passenger-lifecycle'),store=new Store(join(dir,'test.db'));mkdirSync(out,{recursive:true});
const account=(name:string)=>{const r=store.register(`seat_${randomUUID().slice(0,8)}`,randomUUID(),name,'');assert(typeof r!=='string');return r;};
const A=account('前座'),B=account('后座'),C=account('路人');store.db.close();
const freePort=()=>new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),children:ChildProcess[]=[],errors:string[]=[],checks:string[]=[];let serverLog='',browser:any;
const until=async(label:string,test:()=>unknown,timeout=15000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(50);}};
try{
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server ready',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort),NO_COLOR:'1',FORCE_COLOR:'0'}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite ready',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});
 const open=async(token:string)=>{const c=await browser.newContext({viewport:{width:1000,height:700}});await c.addInitScript((t:string)=>localStorage.setItem('cziu.token',t),token);const p=await c.newPage();p.on('pageerror',(e:Error)=>errors.push(String(e)));await p.goto(`http://127.0.0.1:${vitePort}/?time=10:00&weather=clear`);await p.waitForFunction(()=>!!(window as any).__cziu?.self());await pause(800);return p;};
 const front=await open(A.token),rear=await open(B.token),watcher=await open(C.token);
 const z=(p:any,fn:string,...args:unknown[])=>p.evaluate(({fn,args}:any)=>(window as any).__cziu[fn](...args),{fn,args});
 const home=(await z(front,'bikeHomes')).find((b:any)=>b.v<100);
 // on a slow line the bike list can arrive late: stand by the bike and press E until the driver is on it
 await until('driver mounted',async()=>{await z(front,'teleport',home.x,home.y+.6);await pause(700);await front.keyboard.press('e');await pause(500);return (await z(front,'riding')).bike!==null;},30000);
 const frontId=(await z(front,'net')).me.id,rearId=(await z(rear,'net')).me.id;
 const at=await z(front,'state');await z(rear,'teleport',at.x+1.2,at.y);await pause(1500);
 await until('rear sees the driver',async()=>!!await z(rear,'remoteMotion',frontId));
 await until('rear seated',async()=>{await rear.keyboard.press('e');await pause(900);return (await z(rear,'riding')).passenger;},30000);
 await z(watcher,'teleport',at.x,at.y+5);await until('watcher sees both',async()=>!!await z(watcher,'remoteMotion',frontId)&&!!await z(watcher,'remoteMotion',rearId));await pause(800);
 checks.push('a registered player boards the rear seat with E');


 const boardingRuns:any[]=[];
 const traceBoard=async(label:string)=>{
  const fid=(await z(front,'net')).me.id,rid=(await z(rear,'net')).me.id,pages={driver:front,rear,watcher};
  for(const p of Object.values(pages))await p.evaluate(`(()=>{const w=window;w.__boarding=[];const end=performance.now()+1300;function tick(frameAt){w.__boarding.push({...w.__cziu.rides(),frameAt,t:performance.now()});if(performance.now()<end)requestAnimationFrame(tick);}requestAnimationFrame(tick);})()`);
  return async()=>{
   await pause(500);const frames:Record<string,any[]>={};
   for(const [screen,p]of Object.entries(pages))frames[screen]=await p.evaluate(()=>(window as any).__boarding);
   const stats=Object.fromEntries(Object.entries(frames).map(([screen,rows])=>{
    const bad=rows.flatMap((f,i)=>{const bike=screen==='driver'?f.me:f.remotes[fid],body=screen==='rear'?f.me:f.remotes[rid];
     if(body&&!body.visible&&!bike?.rear?.visible)return [{i,reason:'hidden body without a carried rear layer',frameAt:f.frameAt}];
     if(body?.visible&&bike?.rear?.visible)return [{i,reason:'rear body and carried layer drawn together',frameAt:f.frameAt}];return [];});
    return [screen,{frames:rows.length,bad}];}));
   boardingRuns.push({label,fid,rid,stats,frames});writeFileSync(join(out,'boarding-frames.json'),JSON.stringify(boardingRuns,null,1));
   for(const [screen,stat]of Object.entries(stats)as [string,{frames:number;bad:any[]}][]){assert(stat.frames>20,`${label} ${screen}: enough boarding frames`);assert.equal(stat.bad.length,0,`${label} ${screen}: ${JSON.stringify(stat.bad)}`);}
   checks.push(`${label}: the rear body never disappears or doubles while boarding on all three screens`);
  };
 };
 const carried = async()=>{
  const f=await z(front,'rides'),r=await z(rear,'rides'),w=await z(watcher,'rides'),fid=(await z(front,'net')).me.id,rid=(await z(rear,'net')).me.id;
  return !!f.me.rear?.visible&&!!r.remotes[fid]?.rear?.visible&&!!w.remotes[fid]?.rear?.visible&&!r.me.visible&&!f.remotes[rid]?.visible&&!w.remotes[rid]?.visible;
 };
 await until('initial rear drawn by bike',carried);checks.push('driver, rear and watcher share the carried rear layer');
 await rear.keyboard.press('e');await until('rear dismounted',async()=>!(await z(rear,'riding')).passenger);
 await until('rear layer hidden and own body restored',async()=>{const f=await z(front,'rides'),r=await z(rear,'rides'),w=await z(watcher,'rides');return !f.me.rear?.visible&&r.me.visible&&!!f.remotes[rearId]?.visible&&!!w.remotes[rearId]?.visible;});
 checks.push('actual E dismount hides the rear layer and restores the independent body on all screens');
 const board=async(label:string)=>{const at=await z(front,'state');await z(rear,'teleport',at.x+1.2,at.y);await pause(700);const finishTrace=await traceBoard(label);await until('rear boards again',async()=>{if((await z(rear,'riding')).passenger)return true;await rear.keyboard.press('e');await pause(900);return (await z(rear,'riding')).passenger;},30000);await until('rear layer reused',carried);await finishTrace();};
 await board('board again');checks.push('boarding again restores the single carried layer');
 await rear.reload();await rear.waitForFunction(()=>!!(window as any).__cziu?.self());await until('rear reloaded online',async()=>(await z(rear,'net')).status==='online');
 const reloadedRearId=(await z(rear,'net')).me.id;assert.notEqual(reloadedRearId,rearId);
 await until('old rear disappears',async()=>{const f=await z(front,'rides'),w=await z(watcher,'rides');return !f.remotes[rearId]&&!w.remotes[rearId]&&!f.me.rear?.visible;});
 assert(!(await z(rear,'riding')).passenger);assert((await z(rear,'rides')).me.visible);
 checks.push('passenger reload closes the old socket, removes the old remote and leaves no rear layer');
 await board('board after reload');checks.push('the reconnected passenger boards with the new player id and is carried normally');
 await front.reload();await front.waitForFunction(()=>!!(window as any).__cziu?.self());await until('driver reloaded online',async()=>(await z(front,'net')).status==='online');
 const reloadedFrontId=(await z(front,'net')).me.id;assert.notEqual(reloadedFrontId,frontId);
 await until('driver reload unseats rear',async()=>!(await z(rear,'riding')).passenger&&(await z(rear,'rides')).me.visible);
 await until('old driver and its rear layer removed',async()=>{const r=await z(rear,'rides'),w=await z(watcher,'rides');return !r.remotes[frontId]&&!w.remotes[frontId];});
 checks.push('driver reload removes the old driver and rear layer and restores the passenger body');
 const walk=[{at:0,x:0,y:0,state:packState(2,true,false)},{at:100,x:10,y:5,state:packState(0,true,false)}];
 const middle=sampleMotion(walk,50);assert.equal(middle.x,5);assert.equal(middle.y,2.5);
 const ahead=sampleMotion(walk,150);assert.equal(ahead.x,15);assert.equal(ahead.y,7.5);
 checks.push('plain walking retains diagonal linear interpolation and short extrapolation');
 const clock=new SnapshotClock();let previous=clock.renderAt(1000);const clockSamples=[];
 for(let n=1;n<=600;n++){clock.delay=n<150?150:n<300?400:300;const at=clock.renderAt(1000+n*16),rate=(at-previous)/16;assert(rate>=.75-1e-9&&rate<=1.25+1e-9);assert(at>=previous);clockSamples.push({n,at,rate});previous=at;}
 assert.equal(clock.renderAt(1000+600*16+2000),1000+600*16+2000-clock.delay);
 checks.push('draw clock remains monotone and within 0.75–1.25 real time for bounded buffer changes');
 assert.equal(errors.length,0,errors.join('\n'));await rear.screenshot({path:join(out,'rear-after-driver-reload.png')});await watcher.screenshot({path:join(out,'watcher-after-driver-reload.png')});
 writeFileSync(join(out,'result.json'),JSON.stringify({checks,errors,clockSamples,limits:['Three newly registered accounts, actual local server sockets and Chrome. Teleports are setup fixtures; E and reload use the actual client/server paths.','Reload verifies socket closure and a fresh page/client, not automatic reconnect within the same page or weak network.','Walking and draw clock checks use explicit function inputs, not network-condition simulation.','No physical mobile device or production traffic.']},null,2));console.log(JSON.stringify({checks:checks.length,errors:errors.length,output:out}));
 console.log(checks.map(c=>'PASS '+c).join('\n'));
}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-bike-seat-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
