/** One real two-browser race, isolated server/SQLite. Set EXPECT_OVERLAP=1 only for a before-fix reproduction. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import {inflateSync} from 'node:zlib';
import {World,Interiors,campusPicnicDoors,campusPicnicSpotProblem,blockFishingHut,installFarmWorks,installFarmSharing,installFarmProcurement,type CampusMeta,type InteriorsData} from '@cziu/shared';
import {Store} from '../src/store';
import {Game} from '../src/game';
import {CampusPicnic} from '../src/campusPicnic';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PW_CORE||'playwright-core');
const root=resolve('.'),output=resolve('output');mkdirSync(output,{recursive:true});
const out=mkdtempSync(join(output,'picnic-seat-race-')),dbfile=join(out,'test.db'),C=resolve('apps/client/public/campus');
const store=new Store(dbfile),meta=JSON.parse(readFileSync(join(C,'campus.json'),'utf8')) as CampusMeta;
const world=new World(meta,new Uint8Array(inflateSync(readFileSync(join(C,'campus.bin')))));
blockFishingHut(world);installFarmWorks(world);installFarmSharing(world);installFarmProcurement(world);
const doors=campusPicnicDoors(new Interiors(JSON.parse(readFileSync(join(C,'interiors.json'),'utf8')) as InteriorsData)),plants=JSON.parse(readFileSync(join(C,'plants.json'),'utf8')).plants;
new CampusPicnic(store.db,new Game(store.db,meta,join(out,'photos')),world,{doors,plants});
const accounts=['先到同学','同坐同学'].map(name=>{const r=store.register('seatrace_'+randomUUID().slice(0,8),randomUUID(),name,'');assert(typeof r!=='string');return r;});
let spot:{x:number;y:number}|undefined;
for(let y=180;y<400&&!spot;y+=7)for(let x=330;x<700&&!spot;x+=11)if(!campusPicnicSpotProblem(world,x,y,{doors,plants,mats:[]}))spot={x,y};
assert(spot);const mat=randomUUID(),now=Date.now();
store.db.prepare('insert into campus_picnic_mats(id,owner,line,x,y,created_at,expires_at) values(?,?,1,?,?,?,?)').run(mat,accounts[0].account.id,spot.x,spot.y,now,now+7200000);
store.db.close();
const freePort=()=>new Promise<number>((yes,no)=>{const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const serverPort=await freePort(),vitePort=await freePort();
const env={...process.env,PORT:String(serverPort),GAME_PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:dbfile,LOG_DIR:join(out,'logs'),PHOTO_DIR:join(out,'photos'),BAND_MUSIC_DIR:join(out,'music'),ADMIN_TOKEN:randomUUID()};
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],env});
const vite=spawn(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort),'--strictPort'],{cwd:join(root,'apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env});
let serverLog='',viteLog='',browser:any;const pages:any[]=[],errors:string[]=[];
server.stdout.on('data',d=>serverLog+=String(d));server.stderr.on('data',d=>serverLog+=String(d));
vite.stdout.on('data',d=>viteLog+=String(d));vite.stderr.on('data',d=>viteLog+=String(d));
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
try{
  const end=Date.now()+20000;while(Date.now()<end&&(!serverLog.includes('[server] ')||!viteLog.includes('Local:')))await pause(50);
  assert(serverLog.includes('[server] '),'isolated server failed to start');assert(viteLog.includes('Local:'),'isolated Vite failed to start');
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  for(const account of accounts){
    const context=await browser.newContext({viewport:{width:1040,height:720}});
    await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),account.token);
    const p=await context.newPage();p.on('pageerror',(e:Error)=>errors.push(String(e)));pages.push(p);
    await p.goto(`http://127.0.0.1:${vitePort}`);await p.waitForFunction(()=>!!(window as any).__cziu?.self()?.acct,null,{timeout:15000});
  }
  await Promise.all(pages.map((p,i)=>p.evaluate(({spot,dx}:{spot:{x:number;y:number};dx:number})=>{const g=(window as any).__cziu;g.teleport(spot.x+dx,spot.y+.3);g.zoom(3);g.time('12:00');}, {spot,dx:i===0?-.25:.25})));
  await pause(900);
  const prompts=await Promise.all(pages.map(p=>p.evaluate(()=>(window as any).__cziu.prompt())));
  assert(prompts.every(p=>String(p).includes('坐')),'both real clients must offer the same mat seating action');
  // Invoke the same production interaction handler in both pages before the next network snapshot.
  const immediate=await Promise.all(pages.map(p=>p.evaluate(()=>{const g=(window as any).__cziu;g.interact();return g.sitting();})));
  assert(immediate.every(s=>s.sitting),'both clients requested sitting');
  assert(Math.hypot(immediate[0].x-immediate[1].x,immediate[0].y-immediate[1].y)<.02,'fixture must actually race for one seat');
  await pause(1200);
  const settled=await Promise.all(pages.map(p=>p.evaluate(()=>(window as any).__cziu.sitting())));
  const ids=await Promise.all(pages.map(p=>p.evaluate(()=>(window as any).__cziu.me())));
  const remote=await Promise.all(pages.map((p,i)=>p.evaluate((id:number)=>{const g=(window as any).__cziu;return{position:g.seen(id),pose:g.poseOf(id)};},ids[1-i])));
  const overlap=settled.every(s=>s.sitting)&&Math.hypot(settled[0].x-settled[1].x,settled[0].y-settled[1].y)<.02;
  const report:any={immediate,settled,remote,overlap,errors,limits:['Two real Chrome contexts and production interaction/net synchronization; only accounts, mat and approach positions are fixtures.','No physical phone, full campus seats, packet abuse or broad regression matrix.']};
  if(process.env.EXPECT_OVERLAP==='1')assert(overlap,'before-fix reproduction did not overlap');
  else{
    assert(!overlap,'two players remain seated in the same place');
    assert.equal(settled.filter(s=>s.sitting).length,1,'the first accepted occupant must retain the seat');
    const loser=settled.findIndex(s=>!s.sitting);
    assert.match(await pages[loser].locator('body').innerText(),/有人坐/);
    await pause(450);
    await pages[loser].keyboard.press('e');await pause(1000);
    const retry=await Promise.all(pages.map(p=>p.evaluate(()=>(window as any).__cziu.sitting())));
    assert(retry.every(s=>s.sitting),'retry must take the other visible free seat');
    assert(Math.hypot(retry[0].x-retry[1].x,retry[0].y-retry[1].y)>.9,'two occupied seats must be distinct');
    report.retry=retry;
    // A real departure releases the first seat without a persistent reservation or timeout.
    const winner=1-loser;await pages[winner].keyboard.press('ArrowDown');await pause(250);
    await pages[winner].keyboard.press('e');await pause(800);
    report.resat=await pages[winner].evaluate(()=>(window as any).__cziu.sitting());
    assert(report.resat.sitting,'standing up must immediately release the seat');
  }
  assert.deepEqual(errors,[]);
  for(let i=0;i<pages.length;i++)await pages[i].screenshot({path:join(out,`player-${i}.png`)});
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));
  console.log(`${process.env.EXPECT_OVERLAP==='1'?'REPRODUCED':'PASS'} same-seat race, evidence ${out}`);
}catch(error){
  for(let i=0;i<pages.length;i++)if(!pages[i].isClosed())await pages[i].screenshot({path:join(out,`failed-${i}.png`)});
  throw error;
}finally{await browser?.close();server.kill();vite.kill();}
