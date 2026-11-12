/** 「‹ 返回」 between menus and the pages they open, in a real browser on disposable server/Vite processes. */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {spawn,execFileSync,type ChildProcess} from 'node:child_process';import {randomUUID} from 'node:crypto';import {createServer} from 'node:net';import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,PASSPORT_STAMPS,type CampusMeta} from '@cziu/shared';import {Store} from '../../apps/server/src/store';import {Game} from '../../apps/server/src/game';import {Farming} from '../../apps/server/src/farming';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),dir=mkdtempSync(join(tmpdir(),'cziu-panel-back-')),out=resolve(process.env.PANEL_BACK_OUT??`output/playwright/panel-back/${new Date().toISOString().replace(/[:.]/g,'-')}`),store=new Store(join(dir,'test.db')),db=store.db;db.exec('pragma busy_timeout=5000');mkdirSync(out,{recursive:true});
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta,game=new Game(db,meta,join(dir,'photos')),farm=new Farming(db,game),registered=store.register(`back_${randomUUID().slice(0,8)}`,randomUUID(),'返回验证','');assert(typeof registered!=='string');const acct=registered.account.id;assert(farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()},{...FARM_AREA.gate,b:null},null).changed);
const freePort=()=>new Promise<number>((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert(a&&typeof a!=='string');server.close(()=>yes(a.port));});});const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),children:ChildProcess[]=[],errors:string[]=[],checks:string[]=[];let serverLog='',page:any,browser:any;
const until=async(label:string,test:()=>unknown,timeout=12000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(40);}};
type ExtendedCheck={name:string;kind:'real-ui'|'dom-fixture'|'layout';passed:boolean;error?:string;screenshot?:string};
const extendedChecks:ExtendedCheck[]=[],layoutDetails:unknown[]=[],fixtureTimings:unknown[]=[],testedCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
let browserVersion='';
const limits=['Headless desktop Chrome with real clicks/keyboard events; simulated viewports are not physical phones.','Disposable account/database and a separate empty-storage anonymous context; no real player/student data.','Existing teleport debug hook positions the player at farm entry/sign and one passport stamp; no walking or pathfinding claim.','DOM lifecycle fixtures import the existing production /src/ui/Panels.ts module without a second instance; they do not represent a real registration-welcome completion.','Independent checks reset page history through the non-page chat surface and a real Escape key.','A browser-only __name shim supports nested functions serialized by tsx/esbuild; it does not alter the production game modules.'];
const report=(fatal?:string)=>writeFileSync(join(out,'report.json'),JSON.stringify({passed:!fatal&&extendedChecks.every(c=>c.passed)&&errors.length===0,testedCommit,browserVersion,counts:{baseline:checks.length,extended:extendedChecks.length,total:checks.length+extendedChecks.length},checks,extendedChecks,layoutDetails,fixtureTimings,errors,limits,...(fatal?{fatal}:{})},null,2));
try{
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server ready',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort)}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite ready',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});browserVersion=browser.version();const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});await context.addInitScript('window.__name = (fn) => fn');await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),registered.token);page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(String(e)));await page.goto(`http://127.0.0.1:${vitePort}/`);await page.waitForFunction(()=>!!(window as any).__cziu?.self());await pause(900);

 const shown=(sel:string)=>page.locator(sel).first().isVisible();
 const back=(sel:string)=>page.locator(`${sel} .panel-back`);
 const backShown=async(sel:string)=>(await back(sel).count())>0&&await back(sel).first().isVisible();
 const nothingOpen=async(p=page)=>p.evaluate(()=>[...document.querySelectorAll<HTMLElement>('#card, #map, #book, #login, #feedback, #pass-panel, #more-panel, #hud-help, #chat-box, .sheet, .pop, .story-dialogue')].every(e=>e.hidden));
 const menu=async()=>{await page.locator('#tb-more').click();await until('校园菜单',()=>shown('#more-panel'));};

 // 校园菜单 → 校园档案: 返回 reopens the menu; 关闭 still closes everything.
 await menu();assert(!await backShown('#more-panel'));await page.locator('#more-panel #tb-book').click();await until('档案',()=>shown('#book'));
 assert(await backShown('#book'));assert.match(await back('#book').getAttribute('title'),/校园菜单/);await page.screenshot({path:join(out,'1280-book-back.png')});
 await back('#book').click();await until('back to 校园菜单',()=>shown('#more-panel'));assert(!await shown('#book'));assert(!await backShown('#more-panel'));checks.push('校园菜单 → 档案 → 返回 reopens 校园菜单 without its own back step');
 await page.locator('#more-panel #tb-book').click();await until('档案 again',()=>shown('#book'));await page.locator('#book-close').click();assert(await nothingOpen());
 await menu();await page.keyboard.press('Tab');await until('档案 from Tab',()=>shown('#book'));assert(!await shown('#more-panel'));assert(!await backShown('#book'));await page.keyboard.press('Escape');await until('Esc closes 档案',()=>nothingOpen());
 checks.push('关闭 ends the chain; the Tab shortcut opens 档案 with no back step even while 校园菜单 is open');

 // Esc steps back one page, then closes.
 await menu();await page.locator('#more-panel #tb-sound').click();await until('声音',()=>shown('#sound-panel'));assert(await backShown('#sound-panel'));
 await page.keyboard.press('Escape');await until('Esc back',()=>shown('#more-panel'));assert(!await shown('#sound-panel'));await page.keyboard.press('Escape');await until('Esc closes',()=>nothingOpen());checks.push('Esc goes back from 声音 to 校园菜单, then closes it');

 // A shortcut started from inside a page starts a new chain (K opens 任务 directly).
 await menu();await page.keyboard.press('k');await until('任务',()=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('.sheet')].some(s=>!s.hidden)));assert(!await backShown('.sheet:not([hidden])'));await page.keyboard.press('Escape');await until('closed',()=>nothingOpen());checks.push('keyboard shortcuts open pages without a back step');

 // Farm: 菜单 → 菜园管理 → 采购单, back through each page; switching tabs adds no step.
 await page.evaluate(()=>{(window as any).__cziu.teleport(231,212);});await pause(700);await page.keyboard.press('e');await page.waitForFunction(()=>(window as any).__cziu.farming().view?.mine);await pause(500);
 const farmMenu=page.locator('[aria-controls="farm-corner-menu"]');await farmMenu.click();await until('农田菜单',()=>shown('#farm-corner-menu'));
 await page.locator('#farm-corner-menu').getByRole('button',{name:'菜园管理',exact:true}).click();await until('菜园管理',async()=>await shown('#card')&&/校园实践园/.test(await page.locator('#card-title').innerText()));
 assert(await backShown('#card'));await page.getByRole('tab',{name:'成长',exact:true}).click();await pause(150);await page.getByRole('tab',{name:'我的菜园',exact:true}).click();await pause(150);
 await page.getByRole('button',{name:'采购单'}).first().click();await until('采购簿',async()=>/食堂采购/.test(await page.locator('#card-title').innerText()));assert(await backShown('#card'));assert.match(await back('#card').getAttribute('title'),/校园实践园/);
 await page.screenshot({path:join(out,'1280-orders-back.png')});
 await back('#card').click();await until('back to 菜园管理',async()=>/校园实践园/.test(await page.locator('#card-title').innerText()));assert(await page.locator('.farm-gate-panel').isVisible());assert(await backShown('#card'));
 await back('#card').click();await until('back to 农田菜单',()=>shown('#farm-corner-menu'));assert(!await shown('#card'));assert.equal(await farmMenu.getAttribute('aria-expanded'),'true');checks.push('农田菜单 → 菜园管理 → 采购单: two 返回 steps lead back, tab switches add none');

 // 农田菜单 → 校园设置 → 档案: three pages deep, then × closes everything.
 await page.locator('#farm-corner-menu').getByRole('button',{name:'校园设置',exact:true}).click();await until('校园菜单 from farm',()=>shown('#more-panel'));assert(await backShown('#more-panel'));
 await page.locator('#more-panel #tb-book').click();await until('档案 from farm',()=>shown('#book'));await page.keyboard.press('Escape');await until('Esc to 校园菜单',()=>shown('#more-panel'));
 await page.keyboard.press('Escape');await until('Esc to 农田菜单',()=>shown('#farm-corner-menu'));await page.keyboard.press('Escape');await until('all closed',()=>nothingOpen());checks.push('农田菜单 → 校园设置 → 档案 unwinds one Esc at a time');
 await farmMenu.click();await page.locator('#farm-corner-menu').getByRole('button',{name:'菜园管理',exact:true}).click();await until('菜园管理 again',()=>shown('#card'));await page.locator('#card-actions button').first().click();assert(await nothingOpen());
 await farmMenu.click();assert(!await backShown('#farm-corner-menu'));await page.keyboard.press('Escape');checks.push('× on a farm card closes the chain');

 // Phone width: the back button fits in the farm card head next to the title and ×.
 await page.setViewportSize({width:390,height:844});await pause(300);await farmMenu.click();await page.locator('#farm-corner-menu').getByRole('button',{name:'采购',exact:true}).click();await until('采购 390',async()=>/食堂采购/.test(await page.locator('#card-title').innerText()));
 const box=await page.evaluate(()=>{const [b,t,x]=['#card .panel-back','#card-title','#card-actions button'].map(s=>document.querySelector(s)!.getBoundingClientRect());return {b:[b.left,b.right,b.top,b.bottom],t:[t.left,t.right],x:[x.left,x.right,x.top,x.bottom],w:innerWidth};});
 assert(box.b[0]>=0&&box.b[1]<=box.t[0]+1&&box.t[1]<=box.x[0]+1&&box.x[1]<=box.w,JSON.stringify(box));await page.screenshot({path:join(out,'390-orders-back.png')});checks.push('390 px: 返回, title and × sit in one row without overlap');
 await back('#card').click();await until('back 390',()=>shown('#farm-corner-menu'));await page.screenshot({path:join(out,'390-farm-menu-after-back.png')});

 // These independent checks collect product failures without letting an old return chain affect the next group.
 const visible=(sel:string,p=page)=>p.locator(sel).first().isVisible();
 const visibleBack=async(sel:string,p=page)=>await p.locator(`${sel} .panel-back`).count()>0&&await p.locator(`${sel} .panel-back`).first().isVisible();
 const wait=(label:string,test:()=>unknown)=>until(label,test,4000);
 const clean=async(p=page)=>{
  await p.evaluate(async()=>{
   const path='/src/ui/Panels.ts',panels=await import(path);
   const state=(window as any).__panelBackFixture;if(state)for(const timer of state.timers)clearTimeout(timer);
   document.querySelectorAll('[data-panel-back-fixture]').forEach(e=>e.remove());
   const chat=document.getElementById('chat-box');if(chat)panels.openPanel(chat);panels.closePanels();
   if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  });
  // A trusted non-Enter/Space event clears any stale asynchronous origin in the old implementation.
  await p.keyboard.press('Escape');await pause(80);
 };
 const verify=async(name:string,kind:ExtendedCheck['kind'],run:()=>Promise<void>,p=page)=>{
  await clean(p);const result:ExtendedCheck={name,kind,passed:false};extendedChecks.push(result);
  try{await run();result.passed=true;console.log(`PASS ${name}`);}
  catch(error){
   result.error=error instanceof Error?error.message:String(error);result.screenshot=`failure-${String(extendedChecks.length).padStart(2,'0')}.png`;
   await p.screenshot({path:join(out,result.screenshot)}).catch(()=>{});console.log(`FAIL ${name}: ${result.error}`);
  }finally{report();await clean(p);}
 };
 const openMenu=async(p=page)=>{await p.locator('#tb-more').click();await wait('校园菜单',()=>visible('#more-panel',p));};
 const title=async(text:string)=>wait(text,async()=>await shown('#card')&&await page.locator('#card-title').innerText()===text);
 const openFarmMenu=async()=>{await farmMenu.click();await wait('农田菜单',()=>shown('#farm-corner-menu'));};
 const management=async()=>{await openFarmMenu();await page.locator('#farm-corner-menu').getByRole('button',{name:'菜园管理',exact:true}).click();await title('校园实践园');};
 const farmEntry=async(inside:boolean)=>{
  if(await page.evaluate(()=>(window as any).__cziu.farming().view?.mine===true)===inside)return;
  await clean();await page.evaluate(()=>{(window as any).__cziu.teleport(231,212);});await pause(500);await page.keyboard.press('e');
  await page.waitForFunction((inside:boolean)=>inside?!!(window as any).__cziu.farming().view?.mine:!(window as any).__cziu.farming().view,inside);await pause(250);
 };
 page.setDefaultTimeout(6000);await clean();await page.setViewportSize({width:1280,height:800});await farmEntry(false);await pause(250);

 await verify('真实护照重渲染后保留返回按钮，并能返回校园菜单','real-ui',async()=>{
  await openMenu();await page.locator('#more-panel #tb-pass').click();await wait('护照',()=>shown('#pass-panel'));
  assert(await backShown('#pass-panel'),'护照打开后的 render 不应移除返回按钮');
  const stamps=await page.evaluate(()=>JSON.parse(localStorage.getItem('cziu.stamps')??'{}'));
  const place=meta.labels.find(l=>PASSPORT_STAMPS.some(id=>id===l.id)&&l.kind!=='building'&&!stamps[l.id]);assert(place,'临时账号必须有可自动盖章的未访问地标');
  await page.evaluate(({x,y})=>{(window as any).__panelBackPassportHead=document.querySelector('#pass-panel > .card-head');(window as any).__cziu.teleport(x,y);},place);
  await page.waitForFunction((id:string)=>{
   const got=JSON.parse(localStorage.getItem('cziu.stamps')??'{}');return !!got[id]&&document.querySelector('#pass-panel > .card-head')!==(window as any).__panelBackPassportHead;
  },place.id,{timeout:9000});
  assert.equal(await back('#pass-panel').count(),1,'自动盖章重绘后只有一个返回按钮');assert(await backShown('#pass-panel'));
  assert.match(await back('#pass-panel').getAttribute('title'),/校园菜单/);await page.screenshot({path:join(out,'1280-passport-after-stamp.png')});
  await back('#pass-panel').click();await wait('护照返回菜单',()=>shown('#more-panel'));assert(!await shown('#pass-panel'));
  await page.keyboard.press('Escape');await wait('护照返回后关闭菜单',()=>nothingOpen());
 });
 for(const field of ['#fb-text','#fb-contact'])await verify(`反馈 ${field} 聚焦时 Esc 返回菜单再关闭`,'real-ui',async()=>{
  await openMenu();await page.locator('#more-feedback').click();await wait('反馈',()=>shown('#feedback'));
  if(field==='#fb-text')assert.equal(await page.evaluate(()=>document.activeElement?.id),'fb-text','反馈应自动聚焦正文');
  else await page.locator(field).focus();
  assert.equal(await page.evaluate(()=>document.activeElement?.id),field.slice(1));
  await page.keyboard.press('Escape');await wait('反馈输入返回菜单',()=>shown('#more-panel'));assert(!await shown('#feedback'));
  assert(!await backShown('#more-panel'));await page.keyboard.press('Escape');await wait('反馈第二次 Esc 关闭菜单',()=>nothingOpen());
 });
 for(const field of ['#music-track','#vol-music'])await verify(`声音 ${field} 聚焦时 Esc 返回菜单`,'real-ui',async()=>{
  await openMenu();await page.locator('#more-panel #tb-sound').click();await wait('声音',()=>shown('#sound-panel'));await page.locator(field).focus();
  assert.equal(await page.evaluate(()=>document.activeElement?.id),field.slice(1));
  await page.keyboard.press('Escape');await wait('声音控件返回菜单',()=>shown('#more-panel'));assert(!await shown('#sound-panel'));
 });
 await verify('场景直接打开地图：搜索聚焦时 Esc 关闭第一页','real-ui',async()=>{
  await page.locator('#map-btn').click();await wait('地图',()=>shown('#map'));assert(!await backShown('#map'));await page.locator('#map-search').focus();
  await page.keyboard.press('Escape');await wait('关闭地图',()=>nothingOpen());
 });

 // Registered accounts hide the login inputs, so exercise empty inputs in a separate anonymous context.
 const guestContext=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1}),guest=await guestContext.newPage();
 guest.setDefaultTimeout(6000);guest.on('pageerror',(e:Error)=>errors.push(String(e)));await guest.goto(`http://127.0.0.1:${vitePort}/`);
 await guest.waitForFunction(()=>!!(window as any).__cziu,null,{timeout:30000});await pause(700);
 assert.equal(await guest.evaluate(()=>localStorage.getItem('cziu.token')),null);
 for(const field of ['#login-user','#login-pass'])await verify(`匿名账号 ${field} 聚焦时 Esc 返回菜单再关闭`,'real-ui',async()=>{
  await openMenu(guest);await guest.locator('#more-login').click();await wait('匿名登录表单',()=>visible(field,guest));
  assert(await visibleBack('#login',guest));await guest.locator(field).focus();assert.equal(await guest.locator(field).inputValue(),'');
  await guest.keyboard.press('Escape');await wait('登录输入返回菜单',()=>visible('#more-panel',guest));assert(!await visible('#login',guest));
  assert(!await visibleBack('#more-panel',guest));await guest.keyboard.press('Escape');await wait('账号第二次 Esc 关闭菜单',()=>nothingOpen(guest));
 },guest);
 await guestContext.close();
 await farmEntry(true);

 await verify('管理与采购重复返回两次后，真实访园开关回包仍刷新管理页','real-ui',async()=>{
  await management();
  for(let i=0;i<2;i++){
   await page.getByRole('button',{name:'采购单',exact:true}).click();await title('食堂采购');await back('#card').click();await title('校园实践园');
  }
  const old=await page.evaluate(()=>(window as any).__cziu.farming().view.open as boolean);
  const toggle=page.locator('.farm-gate-panel').getByRole('button',{name:/^(开放好友来访|暂时关门)$/});
  assert.equal(await toggle.innerText(),old?'暂时关门':'开放好友来访');await toggle.click();
  await page.waitForFunction((expected:boolean)=>(window as any).__cziu.farming().view?.open===expected,!old,{timeout:9000});
  await wait('访园开关回包刷新当前管理按钮',async()=>await toggle.innerText()===(!old?'暂时关门':'开放好友来访'));await title('校园实践园');
 });
 await verify('管理 → 我的农事概览：搜索聚焦时 Esc 返回管理','real-ui',async()=>{
  await management();await page.getByRole('button',{name:'我的农事概览',exact:true}).click();await title('我的农事概览');assert(await shown('.farm-stats-panel'));
  assert(await backShown('#card'));await page.getByRole('searchbox',{name:'查找农事物品',exact:true}).focus();
  await page.keyboard.press('Escape');await title('校园实践园');assert(await shown('.farm-gate-panel'));
 });

 // Explicit DOM fixtures import the same production module used by the game. Origins use trusted locator.click().
 const fixture=async(mode:'late'|'non-page'|'remove'|'rerender'|'map')=>{
  await page.evaluate(async(mode:string)=>{
   const path='/src/ui/Panels.ts',panels=await import(path);
   const head=(text:string)=>{const h=document.createElement('div');h.className='card-head';const t=document.createElement('span');t.className='card-title';t.textContent=text;h.append(t);return h;};
   const surface=(id:string,text:string)=>{
    const root=document.createElement('section');root.id=id;root.className='panel sheet';root.hidden=true;root.dataset.panelBackFixture='true';
    Object.assign(root.style,{inset:'48px auto auto 48px',transform:'none',width:'260px',padding:'16px',zIndex:'2147483000'});
    root.append(head(text));document.body.append(root);return root;
   };
   const button=(root:HTMLElement,id:string,text:string,run:()=>void)=>{const b=document.createElement('button');b.id=id;b.type='button';b.className='btn';b.textContent=text;b.addEventListener('click',run);root.append(b);};
   const a=surface('qa-panel-back-a','DOM 夹具 A'),b=surface('qa-panel-back-b','DOM 夹具 B');
   const state={timers:[] as number[],clickedAt:0,openedAt:0,nonPageVisible:false};(window as any).__panelBackFixture=state;
   button(a,'qa-panel-open','打开下一页',()=>{
    state.clickedAt=performance.now();if(mode==='map'){document.getElementById('map-btn')!.click();return;}
    const open=()=>{panels.openPanel(b);state.openedAt=performance.now();b.dataset.opened='true';};
    if(mode==='late'||mode==='non-page'){
     if(mode==='non-page'){const chat=document.getElementById('chat-box')!;panels.openPanel(chat);state.nonPageVisible=!chat.hidden;}else panels.closePanels();
     state.timers.push(window.setTimeout(open,250));
    }else open();
   });
   button(b,'qa-panel-remove','移除当前页',()=>b.remove());
   button(b,'qa-panel-rerender','重建标题栏',()=>{const old=b.querySelector('.panel-back');b.replaceChildren(head('DOM 夹具 B 重渲染'));b.dataset.backRemoved=String(!!old&&!old.isConnected);panels.openPanel(b);});
   panels.openPanel(a);
  },mode);
  await page.locator('#qa-panel-open').click();
 };
 await verify('DOM 夹具：点击关闭后 250ms 迟到打开的新页不继承旧历史','dom-fixture',async()=>{
  await fixture('late');await wait('迟到页实际打开',()=>shown('#qa-panel-back-b'));
  const timing=await page.evaluate(()=>{const s=(window as any).__panelBackFixture;return {clickedAt:s.clickedAt,openedAt:s.openedAt,elapsed:s.openedAt-s.clickedAt};});
  fixtureTimings.push({name:'late-open',...timing});assert(timing.elapsed>=200&&timing.elapsed<3000,'迟到打开必须在原 3 秒来源窗口内');
  assert(!await backShown('#qa-panel-back-b'),'已关闭的来源不能成为迟到新页的返回目标');
  await page.keyboard.press('Escape');await wait('迟到页 Esc 关闭',()=>nothingOpen());assert(!await shown('#qa-panel-back-a'));
 });
 await verify('DOM 夹具：打开聊天结束页面历史，250ms 迟到页不继承旧来源','dom-fixture',async()=>{
  await fixture('non-page');await wait('聊天后的迟到页实际打开',()=>shown('#qa-panel-back-b'));
  const timing=await page.evaluate(()=>{const s=(window as any).__panelBackFixture;return {nonPageVisible:s.nonPageVisible,elapsed:s.openedAt-s.clickedAt};});
  fixtureTimings.push({name:'non-page-late-open',...timing});assert(timing.nonPageVisible,'必须实际打开生产聊天 surface');
  assert(timing.elapsed>=200&&timing.elapsed<3000,'迟到打开必须在原 3 秒来源窗口内');
  assert(!await backShown('#qa-panel-back-b'),'聊天结束的旧页面历史不能传给迟到新页');
 });
 await verify('DOM 夹具：remove() 当前页后真实 Esc 不复活已结束的来源','dom-fixture',async()=>{
  await fixture('remove');assert(await backShown('#qa-panel-back-b'),'先确认真实点击建立了 A → B');
  await page.locator('#qa-panel-remove').click();await wait('B 已移除',async()=>await page.locator('#qa-panel-back-b').count()===0);await pause(80);
  await page.keyboard.press('Escape');assert(!await shown('#qa-panel-back-a'),'移除 B 后 Esc 不应恢复 A');
  assert.equal(await page.evaluate(async()=>{const path='/src/ui/Panels.ts';return (await import(path)).panelBack();}),false);
 });
 await verify('DOM 夹具：replaceChildren 重建标题栏后返回按钮重新挂载且只有一个','dom-fixture',async()=>{
  await fixture('rerender');assert(await backShown('#qa-panel-back-b'));await page.locator('#qa-panel-rerender').click();
  assert.equal(await page.locator('#qa-panel-back-b').getAttribute('data-back-removed'),'true');
  assert.equal(await back('#qa-panel-back-b').count(),1,'重渲染必须重新挂入缓存的返回按钮');assert(await backShown('#qa-panel-back-b'));
  await back('#qa-panel-back-b').click();await wait('重渲染返回 A',()=>shown('#qa-panel-back-a'));assert(!await shown('#qa-panel-back-b'));
 });
 await verify('DOM 夹具来源 → 真实地图：搜索聚焦时 Esc 返回来源','dom-fixture',async()=>{
  await fixture('map');await wait('真实地图',()=>shown('#map'));assert(await backShown('#map'));await page.locator('#map-search').focus();
  await page.keyboard.press('Escape');await wait('地图搜索返回夹具来源',()=>shown('#qa-panel-back-a'));assert(!await shown('#map'));
 });

 await farmEntry(false);
 await verify('素材立牌 → 回函图片：第一次 Esc 回说明，第二次 Esc 关闭','real-ui',async()=>{
  await page.evaluate(()=>{(window as any).__cziu.teleport(223,212);});await wait('素材立牌提示',async()=>await shown('#prompt')&&(await page.locator('#prompt').innerText()).includes('查看素材说明'));
  await page.keyboard.press('e');await wait('素材说明',()=>shown('#farm-asset-credits'));assert(!await backShown('#farm-asset-credits'));
  await page.locator('#farm-asset-credits [data-letter="0"]').click();await wait('回函图片态',()=>page.locator('#farm-asset-credits.viewing-letter').isVisible());
  await page.waitForFunction(()=>{const img=document.querySelector<HTMLImageElement>('#farm-asset-credits .farm-credits-image-stage img');return !!img?.complete&&img.naturalWidth>0;});
  await page.keyboard.press('Escape');assert(await shown('#farm-asset-credits'));assert.equal(await page.locator('#farm-asset-credits.viewing-letter').count(),0);
  assert.equal(await page.locator('#farm-asset-credits .card-title').innerText(),'素材使用说明');
  await page.keyboard.press('Escape');await wait('素材说明 Esc 关闭',()=>nothingOpen());
 });

 await farmEntry(true);
 const inspectHead=async(name:string)=>{
  const box=await page.evaluate(()=>{
   const elements=['#card .panel-back','#card-title','#card-actions button'].map(s=>document.querySelector<HTMLElement>(s)!);
   const rect=(el:HTMLElement)=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,hit:hit===el||!!hit&&el.contains(hit)};};
   return {back:rect(elements[0]),title:rect(elements[1]),close:rect(elements[2]),width:innerWidth,height:innerHeight,titleText:elements[1].textContent};
  });
  layoutDetails.push({name,...box});await page.screenshot({path:join(out,`${name}.png`)});
  for(const [label,b]of [['返回',box.back],['关闭',box.close]] as const){
   assert(b.left>=0&&b.right<=box.width+1&&b.top>=0&&b.bottom<=box.height+1,`${label}应在视口内: ${JSON.stringify(box)}`);assert(b.hit,`${label}中心应可点击: ${JSON.stringify(box)}`);
  }
  assert(box.back.width>=44&&box.back.height>=44,`返回触控目标至少 44px: ${JSON.stringify(box)}`);
  assert(box.back.right<=box.title.left+1&&box.title.right<=box.close.left+1,`返回、标题、关闭不能重叠: ${JSON.stringify(box)}`);
 };
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390}]){
  const size=`${viewport.width}x${viewport.height}`;
  await verify(`${size} 管理标题与返回/关闭可达，关闭结束整链`,'layout',async()=>{
   await page.setViewportSize(viewport);await pause(250);await management();await inspectHead(`${size}-management`);
   await page.locator('#card-actions button').first().click();await wait('布局管理 × 关闭',()=>nothingOpen());
  });
  await verify(`${size} 采购标题与返回/关闭可达，返回农田菜单`,'layout',async()=>{
   await openFarmMenu();await page.locator('#farm-corner-menu').getByRole('button',{name:'采购',exact:true}).click();await title('食堂采购');
   await inspectHead(`${size}-orders`);await back('#card').click();await wait('布局采购返回',()=>shown('#farm-corner-menu'));
  });
  await verify(`${size} 农事概览长标题与返回/关闭可达，返回管理`,'layout',async()=>{
   await management();await page.getByRole('button',{name:'我的农事概览',exact:true}).click();await title('我的农事概览');
   await inspectHead(`${size}-stats`);await back('#card').click();await title('校园实践园');
  });
 }
 assert.equal(errors.length,0,errors.join('\n'));report();console.log(checks.map(c=>'PASS '+c).join('\n'));
 console.log(`Extended panel checks: ${extendedChecks.filter(c=>c.passed).length}/${extendedChecks.length}; evidence: ${out}`);
 assert(extendedChecks.every(c=>c.passed),`${extendedChecks.filter(c=>!c.passed).length} extended panel checks failed; see ${join(out,'report.json')}`);
}catch(error){report(error instanceof Error?error.message:String(error));if(page&&!page.isClosed()){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});}throw error;}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-panel-back-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
