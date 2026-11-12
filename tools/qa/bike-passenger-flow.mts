/**
 * Two-seat bicycle: the rear rider is drawn as one body with the bicycle, stays on the seat while the driver turns
 * and while the rear rider presses keys, and the bicycle moves steadily on every screen. Everything runs on 127.0.0.1.
 */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {spawn,type ChildProcess} from 'node:child_process';import {randomUUID} from 'node:crypto';import {createServer} from 'node:net';import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep,basename} from 'node:path';
import {RIDE_SPRINT,bikePassengerAt} from '@cziu/shared';import {Store} from '../../apps/server/src/store';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),dir=mkdtempSync(join(tmpdir(),'cziu-bike-seat-')),out=resolve('output/playwright/bike-passenger'),store=new Store(join(dir,'test.db'));mkdirSync(out,{recursive:true});
const account=(name:string)=>{const r=store.register(`seat_${randomUUID().slice(0,8)}`,randomUUID(),name,'');assert(typeof r!=='string');return r;};
const A=account('前座'),B=account('后座'),C=account('路人');store.db.close();
const freePort=()=>new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),children:ChildProcess[]=[],errors:string[]=[],checks:string[]=[];let serverLog='',browser:any;
const until=async(label:string,test:()=>unknown,timeout=15000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(50);}};
/** how far the drawn rear rider is from the rear seat of the drawn bicycle */
const seatError=(rear:{x:number;y:number},front:{x:number;y:number;state:number})=>{const seat=bikePassengerAt(front.x,front.y,front.state);return Math.hypot(rear.x-seat.x,rear.y-seat.y);};
try{
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server ready',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort),NO_COLOR:'1',FORCE_COLOR:'0'}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite ready',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});
 const open=async(token:string)=>{const c=await browser.newContext({viewport:{width:1000,height:700}});await c.addInitScript((t:string)=>localStorage.setItem('cziu.token',t),token);const p=await c.newPage();p.on('pageerror',(e:Error)=>errors.push(String(e)));await p.goto(`http://127.0.0.1:${vitePort}/?time=10:00&weather=clear`);await p.waitForFunction(()=>!!(window as any).__cziu?.self());await pause(800);return p;};
 const front=await open(A.token),rear=await open(B.token),watcher=await open(C.token);
 const z=(p:any,fn:string,...args:unknown[])=>p.evaluate(({fn,args}:any)=>(window as any).__cziu[fn](...args),{fn,args});
 const home=(await z(front,'bikeHomes')).find((b:any)=>b.v<100);
 // on a slow line the bike list can arrive late: stand by the bike and press E until the driver is on it
 await until('driver mounted',async()=>{await z(front,'teleport',home.x,home.y+.6);await pause(700);await z(front,'pressE');await pause(500);return (await z(front,'riding')).bike!==null;},30000);
 const frontId=(await z(front,'net')).me.id,rearId=(await z(rear,'net')).me.id;
 const at=await z(front,'state');await z(rear,'teleport',at.x+1.2,at.y);await pause(1500);
 await until('rear sees the driver',async()=>!!await z(rear,'remoteMotion',frontId));
 await until('rear seated',async()=>{await z(rear,'pressE');await pause(900);return (await z(rear,'riding')).passenger;},30000);
 await z(watcher,'teleport',at.x,at.y+5);await until('watcher sees both',async()=>!!await z(watcher,'remoteMotion',frontId)&&!!await z(watcher,'remoteMotion',rearId));await pause(800);
 checks.push('a registered player boards the rear seat with E');

 // record, every frame on both screens, the drawn rear rider against the drawn bicycle
 // a plain string, so the bundler adds no helpers the page does not have
 const record=(p:any,other:number)=>p.evaluate(`(()=>{const w=window;w.__seat=[];const t0=performance.now();function tick(){const z=w.__cziu,o=z.remoteMotion(${other}),s=z.state();if(o)w.__seat.push({t:performance.now()-t0,self:{x:s.x,y:s.y},other:o});if(performance.now()-t0<12000)requestAnimationFrame(tick);}requestAnimationFrame(tick);})()`);
 await record(front,rearId);await record(rear,frontId);
 // and, every frame on all three screens, the sprites themselves: one bicycle that carries the rear rider
 const sprites=(p:any)=>p.evaluate(`(()=>{const w=window;w.__ride=[];const t0=performance.now();function tick(frameAt){w.__ride.push({...w.__cziu.rides(),t:performance.now(),frameAt});if(performance.now()-t0<12000)requestAnimationFrame(tick);}requestAnimationFrame(tick);})()`);
 await sprites(front);await sprites(rear);await sprites(watcher);
 await watcher.evaluate(`(()=>{const w=window;w.__seat=[];const t0=performance.now();function tick(){const z=w.__cziu,a=z.remoteMotion(${frontId}),b=z.remoteMotion(${rearId});if(a&&b)w.__seat.push({front:a,rear:b});if(performance.now()-t0<12000)requestAnimationFrame(tick);}requestAnimationFrame(tick);})()`);
 // the driver turns every 1.2 s; meanwhile the rear rider presses ←/→/↑/↓ as if trying to steer
 const turns:[number,number][]=[[1,0],[0,1],[-1,0],[0,-1],[1,0],[0,1],[-1,0]];
 const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ArrowDown'];
 const keyTimes:number[]=[];
 for(let i=0;i<turns.length;i++){
  await z(front,'input',...turns[i]);await pause(500);
  keyTimes.push(Date.now());await rear.keyboard.down(keys[i]);await pause(500);await rear.keyboard.up(keys[i]);await pause(200);
 }
 await z(front,'input',0,0);await pause(1500);
 const frontSamples:any[]=await front.evaluate(()=>(window as any).__seat),rearSamples:any[]=await rear.evaluate(()=>(window as any).__seat);
 // on the driver's screen the rear rider is the remote one; on the rear rider's screen the driver is
 const watcherSamples:any[]=await watcher.evaluate(()=>(window as any).__seat);
 const frontErr=frontSamples.map((s)=>seatError(s.other,{...s.self,state:s.other.state}));
 const watcherErr=watcherSamples.map((s)=>seatError(s.rear,s.front));
 const rearErr=rearSamples.map((s)=>seatError(s.self,s.other));
 const seatPx=[0,1,2,3].map((d)=>{const s=bikePassengerAt(0,0,d);return {x:Math.round(s.x*16),y:Math.round(s.y*16)};});
 /** frames where the rear rider is not drawn as part of the bicycle: own body showing, no rear layer, or the layer off its seat */
 const spriteFaults=(frames:any[],screen:'driver'|'rear'|'watcher')=>frames.map((f)=>{
  const bike=screen==='driver'?f.me:f.remotes[frontId],body=screen==='rear'?f.me:f.remotes[rearId];
  if(!bike||!bike.rear)return 'no rear layer';
  const dir=screen==='driver'?f.me.dir:bike.state&3,seat=seatPx[dir];
  if(body&&body.visible)return 'rear body drawn separately';
  if(!bike.rear.visible)return 'rear layer hidden';
  if(bike.rear.x-bike.x!==seat.x||bike.rear.y-bike.y!==seat.y)return `layer off seat ${bike.rear.x-bike.x},${bike.rear.y-bike.y} dir ${dir}`;
  if(!Number.isInteger(bike.x)||!Number.isInteger(bike.y))return 'fractional pixels';
  if(Math.abs(bike.rear.depth-bike.depth)>.011)return 'layer depth apart';
  return '';
 }).filter(Boolean);
 const stat=(e:number[])=>({max:+Math.max(...e).toFixed(3),over10cm:e.filter((x)=>x>.1).length,frames:e.length});
 const result={driverScreen:stat(frontErr),rearScreen:stat(rearErr),watcherScreen:stat(watcherErr)};
 const rides={driver:await front.evaluate(()=>(window as any).__ride),rear:await rear.evaluate(()=>(window as any).__ride),watcher:await watcher.evaluate(()=>(window as any).__ride)};
 const faults=Object.fromEntries(Object.entries(rides).map(([k,v]:[string,any[]])=>[k,{frames:v.length,faults:spriteFaults(v,k as any)}]));
 console.log(JSON.stringify(Object.fromEntries(Object.entries(faults).map(([k,v])=>[k,{frames:v.frames,faults:v.faults.length,first:v.faults[0]??null}]))));
 /** while the bicycle keeps one heading, every frame moves it forward by a small step: no shaking back, no jumps */
 // Use each motion source's elapsed time: Phaser delta for the local bike, RemotePlayers.update(now) for remotes.
 const shake=(frames:any[],screen:'driver'|'rear'|'watcher')=>{
  const way=[[0,1],[-1,0],[1,0],[0,-1]];let back=0,jump=0,steps=0,last:any=null,turnedAt=-99;const bad:any[]=[];
  frames.forEach((f,i)=>{const bike=screen==='driver'?f.me:f.remotes[frontId];if(!bike)return;const dir=screen==='driver'?f.me.dir:bike.state&3;
   if(last&&last.dir!==dir)turnedAt=i;
   if(last&&last.dir===dir&&i-turnedAt>5){const motionDelta=screen==='driver'?bike.deltaMs:bike.updatedAt-last.updatedAt;assert(Number.isFinite(motionDelta)&&motionDelta>=0,'valid motion source time');const [dx,dy]=way[dir],along=(bike.x-last.x)*dx+(bike.y-last.y)*dy,side=Math.abs((bike.x-last.x)*dy-(bike.y-last.y)*dx);steps++;if(along<-.5||side>.5){back++;bad.push({i,since:i-turnedAt,along:+along.toFixed(2),side:+side.toFixed(2),dir,dt:f.t-last.t,frameDelta:f.frameAt-last.frameAt,motionDelta});}if(Math.abs(along)>RIDE_SPRINT*16*motionDelta/1000*1.5+2){jump++;bad.push({i,since:i-turnedAt,jump:+along.toFixed(2),dir,dt:f.t-last.t,frameDelta:f.frameAt-last.frameAt,motionDelta});}}
   last={x:bike.x,y:bike.y,dir,t:f.t,frameAt:f.frameAt,updatedAt:bike.updatedAt};});
  return {steps,back,jump,bad:bad.slice(0,20)};
 };
 const shakes=Object.fromEntries(Object.entries(rides).map(([k,v]:[string,any[]])=>[k,shake(v,k as any)]));
 console.log(JSON.stringify(shakes));
 writeFileSync(join(out,'frame-motion.json'),JSON.stringify({rides,shakes,faults,result},null,1));
 for(const [k,v] of Object.entries(shakes)){assert(v.steps>200&&v.back===0&&v.jump===0,`${k} screen: the bicycle shakes ${JSON.stringify(v)}`);checks.push(`${k} screen: the bicycle and its rear rider only move forward between turns (${v.steps} frames, no backward or sideways step, never faster than a sprinting bike)`);}
 for(const [k,v] of Object.entries(faults)){assert(v.frames>200&&v.faults.length===0,`${k} screen: ${v.faults.length} frames where the rear rider is not part of the bicycle (${v.faults[0]})`);checks.push(`${k} screen: the rear rider is drawn as one body with the bicycle in all ${v.frames} frames`);}
 console.log(JSON.stringify(result));
 writeFileSync(join(out,'seat-error.json'),JSON.stringify({result,frontSamples,rearSamples,watcherSamples},null,1));
 assert(frontSamples.length>200&&rearSamples.length>200,'enough frames recorded');
 assert(result.rearScreen.max<.1,`rear rider leaves the seat on own screen: ${JSON.stringify(result.rearScreen)}`);checks.push('rear rider stays on the rear seat on own screen through 7 turns and arrow keys');
 assert(result.driverScreen.max<.1,`rear rider leaves the seat on the driver's screen: ${JSON.stringify(result.driverScreen)}`);checks.push("rear rider stays on the rear seat on the driver's screen through every turn");
 assert(watcherSamples.length>200&&result.watcherScreen.max<.1,`rear rider leaves the seat for a bystander: ${JSON.stringify(result.watcherScreen)}`);checks.push('a third player sees the rear rider on the seat through every turn');
 assert((await z(rear,'riding')).passenger,'still seated after pressing keys');checks.push('arrow keys do not unseat or steer the rear rider');
 // a stick wobbling around a diagonal keeps the bicycle's heading; a clear turn still turns it
 await z(front,'input',1,0);await pause(700);
 const dirs:number[]=[];
 for(let i=0;i<16;i++){await z(front,'input',...(i%2?[1,.9]:[.9,1]));await pause(100);dirs.push((await z(rear,'remoteMotion',frontId)).state&3);}
 assert(dirs.every((d)=>d===2),`heading flipped on a wobbling diagonal: ${dirs.join('')}`);checks.push('a stick wobbling near a diagonal keeps the bicycle heading');
 await z(front,'input',.3,1);await pause(700);
 assert.equal((await z(rear,'remoteMotion',frontId)).state&3,0,'a clear turn down still turns the bicycle');checks.push('a clear turn still turns the bicycle');
 await z(front,'input',0,0);await pause(500);
 await rear.screenshot({path:join(out,'rear-screen.png')});await front.screenshot({path:join(out,'driver-screen.png')});
 assert.equal(errors.length,0,errors.join('\n'));
 console.log(`${checks.length} checks`);console.log(checks.map((c)=>'PASS '+c).join('\n'));
}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-bike-seat-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
