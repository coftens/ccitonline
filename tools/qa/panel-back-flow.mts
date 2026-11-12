/** 「‹ 返回」 between menus and the pages they open, in a real browser on disposable server/Vite processes. */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {spawn,type ChildProcess} from 'node:child_process';import {randomUUID} from 'node:crypto';import {createServer} from 'node:net';import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,type CampusMeta} from '@cziu/shared';import {Store} from '../../apps/server/src/store';import {Game} from '../../apps/server/src/game';import {Farming} from '../../apps/server/src/farming';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),dir=mkdtempSync(join(tmpdir(),'cziu-panel-back-')),out=resolve('output/playwright/panel-back'),store=new Store(join(dir,'test.db')),db=store.db;db.exec('pragma busy_timeout=5000');mkdirSync(out,{recursive:true});
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta,game=new Game(db,meta,join(dir,'photos')),farm=new Farming(db,game),registered=store.register(`back_${randomUUID().slice(0,8)}`,randomUUID(),'返回验证','');assert(typeof registered!=='string');const acct=registered.account.id;assert(farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()},{...FARM_AREA.gate,b:null},null).changed);
const freePort=()=>new Promise<number>((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert(a&&typeof a!=='string');server.close(()=>yes(a.port));});});const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),children:ChildProcess[]=[],errors:string[]=[],checks:string[]=[];let serverLog='',page:any,browser:any;
const until=async(label:string,test:()=>unknown,timeout=12000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(40);}};
try{
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server ready',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort)}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite ready',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),registered.token);page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(String(e)));await page.goto(`http://127.0.0.1:${vitePort}/`);await page.waitForFunction(()=>!!(window as any).__cziu?.self());await pause(900);

 const shown=(sel:string)=>page.locator(sel).first().isVisible();
 const back=(sel:string)=>page.locator(`${sel} .panel-back`);
 const backShown=async(sel:string)=>(await back(sel).count())>0&&await back(sel).first().isVisible();
 const nothingOpen=async()=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('#card, #book, #more-panel, #sound-panel, .sheet, .pop')].every(e=>e.hidden));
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

 assert.equal(errors.length,0,errors.join('\n'));writeFileSync(join(out,'report.json'),JSON.stringify({passed:true,checks,limits:['Headless desktop Chrome with touch-free clicks; no physical phone.','Disposable account and database.']},null,2));console.log(checks.map(c=>'PASS '+c).join('\n'));
}catch(error){if(page&&!page.isClosed()){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});}throw error;}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-panel-back-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
