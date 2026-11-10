/** Club promo: real follow-camera layouts plus the same DOM against four HUD sizes. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import type {CampusMeta} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game} from '../../apps/server/src/game';
import {Stalls} from '../../apps/server/src/stalls';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE);
const baseline=process.argv.includes('--baseline'),out=resolve('output/playwright/club-promo-layout',baseline?'before':'after');
const dir=mkdtempSync(join(tmpdir(),'cziu-club-promo-')),store=new Store(join(dir,'test.db')),db=store.db;
mkdirSync(out,{recursive:true});
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const game=new Game(db,meta,join(dir,'photos')),stalls=new Stalls(db,meta);
const registered=store.register(`promo_${randomUUID().slice(0,8)}`,randomUUID(),'宣传条验证','');
assert(typeof registered!=='string');
const now=Date.now(),spot=stalls.spots.get('club02')!;
const activity='周末校园光影采风：一起记录晨光、树影、晚霞和属于同学们的日常片刻';
db.prepare("insert into clubs(slot,preset,name,acct,status,at,reviewed,intro,motto,activity,recruit) values('club02','photo','爱影协会',?,'active',?,?,'用镜头记录校园的一天。','把每个平凡的校园瞬间留在镜头里。',?,1)").run(registered.account.id,now,now,activity);
const freePort=()=>new Promise<number>((yes,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const a=s.address();assert(a&&typeof a!=='string');s.close(()=>yes(a.port));});});
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(label:string,test:()=>unknown,timeout=20000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(50);}};
const children:ChildProcess[]=[],errors:string[]=[],records:any[]=[];let browser:any,page:any;
const overlap=(a:any,b:any)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
const geometry=()=>{
 const box=(selector:string)=>{const e=document.querySelector<HTMLElement>(selector);if(!e||e.hidden||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
 const promo=document.querySelector<HTMLElement>('#club-promo')!,detail=promo.querySelector<HTMLElement>('.club-promo-detail');
 return {promo:box('#club-promo'),controls:['#toolbar','#stick','#zoom-btns'].map(selector=>({selector,box:box(selector)})),text:promo.innerText,tag:promo.tagName,detail:detail?{client:detail.clientWidth,scroll:detail.scrollWidth,overflow:getComputedStyle(detail).textOverflow}:null};
};
const verify=(value:any)=>{
 assert(value.promo&&value.promo.height>=44,'44px target');
 assert(value.promo.height<=52,'compact two-line strip');
 for(const c of value.controls)if(c.box)assert(!overlap(value.promo,c.box),`promo overlaps ${c.selector}`);
 assert.equal(value.tag,'BUTTON');assert(!value.text.includes('走到展位前'));
 assert(value.detail&&value.detail.scroll>value.detail.client&&value.detail.overflow==='ellipsis','long activity truncates in one line');
};
try{
 const serverPort=await freePort(),vitePort=await freePort();let serverLog='',viteLog='';
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});
 children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort)}});
 children.push(vite);vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 const origin=`http://127.0.0.1:${vitePort}`;browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});
 let hudMarkup='';
 for(const size of [{width:844,height:390},{width:390,height:844}]){
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1,hasTouch:true,isMobile:true});
  await context.addInitScript('window.__name = value => value');
  await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),registered.token);
  page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(String(e)));await page.goto(origin);await page.waitForFunction(()=>!!(window as any).__cziu?.self());
  await page.evaluate(({x,y}:any)=>{const q=(window as any).__cziu;q.teleport(x,y+3);q.look(null);q.time('20:30',0);},spot);
  await pause(1300);await page.keyboard.press('ArrowDown');await pause(6000);await page.locator('#club-promo').waitFor();
  hudMarkup=await page.evaluate(()=>['toolbar','stick','zoom-btns'].map(id=>document.getElementById(id)!.outerHTML).join(''));
  const value=await page.evaluate(geometry),world=await page.evaluate(({x,y}:any)=>{const q=(window as any).__cziu,r=q.rendering();return {player:q.resourceScreen(r.player.x/16,r.player.y/16),stall:q.resourceScreen(x,y),camera:r.camera,state:q.state()};},spot);
  // WorldScene follows the player at the normal 8px offset; no detached art-review camera.
  records.push({kind:'actual-follow',size,...value,world});
  await page.screenshot({path:join(out,`${size.width}-follow.png`)});
  if(!baseline){
   verify(value);
   assert(!overlap(value.promo,{x:world.player.x-16,y:world.player.y-40,width:32,height:44}),'promo avoids player');
   await page.locator('#club-promo').tap();await page.locator('#card:not([hidden])').waitFor();assert.match(await page.locator('#card').innerText(),/用镜头记录校园的一天/);await page.locator('#club-promo').waitFor({state:'hidden'});await page.keyboard.press('Escape');
   for(const key of ['Enter','Space']){
    await page.locator('#club-promo').waitFor();await page.locator('#club-promo').focus();await page.keyboard.press(key);await page.locator('#card:not([hidden])').waitFor();
    assert(await page.locator('#chat-box').isHidden(),'activation cannot open chat');assert.equal(await page.evaluate(()=>(window as any).__cziu.sitting().sitting),false,'activation cannot sit');await page.keyboard.press('Escape');
   }
   await page.evaluate(({x,y}:any)=>(window as any).__cziu.teleport(x,y+40),spot);await page.locator('#club-promo').waitFor({state:'hidden'});
  }
  await context.close();page=null;
 }
 if(!baseline){
  const fontPath=resolve('node_modules/@fontsource/fusion-pixel-12px-proportional-sc/index.css').replaceAll('\\','/');
  const fixture=`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="touch">${hudMarkup}<script type="module">
   import '/src/style.css';import '/@fs/${fontPath}';import {StallUI} from '/src/ui/Stalls.ts';
   window.bubbled=0;window.opens=0;window.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')window.bubbled++});
   const card={open:false,show(){this.open=true;window.opens++}},ui=new StallUI({card,send(){},acct:()=>null,role:()=>'guest',studentPending:()=>false,login(){},spots:new Map([['club02',{x:0,y:0}]])});
   window.fixture={ui,card};ui.setList([{id:'club02',status:'active',preset:'photo',name:'爱影协会',recruit:true,members:[],motto:'校园摄影',activity:${JSON.stringify(activity)}}]);
   function frame(){ui.promo(window.away?null:{x:0,y:0});requestAnimationFrame(frame)}frame();
   </script></body></html>`;
  for(const size of [{width:1280,height:800},{width:844,height:390},{width:390,height:844},{width:320,height:568}]){
   const context=await browser.newContext({viewport:size,deviceScaleFactor:1,hasTouch:size.width<1000,isMobile:size.width<1000});page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(String(e)));
   await context.addInitScript('window.__name = value => value');await page.route('**/__club-promo-fixture.html',r=>r.fulfill({contentType:'text/html',body:fixture}));await page.goto(origin+'/__club-promo-fixture.html');await page.locator('#club-promo').waitFor();await pause(300);
   if(size.width>=1000)await page.evaluate(()=>{document.body.classList.remove('touch');document.getElementById('stick')!.hidden=true;document.getElementById('zoom-btns')!.hidden=true;});
   await pause(250);const value=await page.evaluate(geometry);verify(value);records.push({kind:'dom-fixture',size,...value});await page.screenshot({path:join(out,`${size.width}-fixture.png`)});
   for(const key of ['Enter','Space']){await page.locator('#club-promo').focus();await page.keyboard.press(key);await page.locator('#club-promo').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>(window as any).bubbled),0);await page.evaluate(()=>(window as any).fixture.card.open=false);await page.locator('#club-promo').waitFor();}
   assert.equal(await page.evaluate(()=>(window as any).opens),2,'each key opens once');
   await page.evaluate(()=>(window as any).away=true);await page.locator('#club-promo').waitFor({state:'hidden'});
   await context.close();page=null;
  }
 }
 assert.equal(errors.length,0,errors.join('\n'));writeFileSync(join(out,'report.json'),JSON.stringify({passed:!baseline,baseline,records,limits:['Club and account are isolated fixtures. Actual scene screenshots use normal player-follow camera.','Desktop and mobile viewport/touch emulation only; no physical-phone test.']},null,2));console.log(`${baseline?'Baseline':'Passed'}: ${records.length} layouts`);
}catch(error){writeFileSync(join(out,'failure.json'),JSON.stringify({errors,records},null,2));if(page&&!page.isClosed())await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw error;
}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-club-promo-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
