/** Production UI with explicit network/state fixtures; real HTTP registration has a separate flow. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE ?? 'playwright-core');
const out = resolve('output/playwright/invitation-ui-components'); mkdirSync(out, { recursive: true });
const root = resolve('apps/client'), checks = [], errors = [];
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body>
<div id="scene" style="position:fixed;inset:0;background:repeating-linear-gradient(90deg,#95ad74 0 32px,#91a96f 32px 64px)"></div>
<section id="login" class="panel" hidden><div class="card-head"><span class="card-title">我的账号</span></div><div id="login-me"></div></section>
<script type="module">
import '/@fs/${resolve('node_modules/@fontsource/fusion-pixel-12px-proportional-sc/index.css').replaceAll('\\','/')}';
import '/src/style.css';
import { loadFarmAssets } from '/src/art/farmAssets.ts';
import { Invitation } from '/src/ui/Invitation.ts';
import { RegistrationWelcome } from '/src/ui/RegistrationWelcome.ts';
await loadFarmAssets(); await document.fonts.ready;
window.me={id:1,name:'园艺同学'}; window.gift={items:{bread:1,water:2,farm_wood:6,farm_fiber:2,farm_bread:1},coins:200,invited:true,inviterName:'种菜学姐',seen:false};
window.inviteState={eligible:false,playedSeconds:599.9,requiredSeconds:600,code:null,invitedCount:0,reward:{farm_bread:1,farm_fiber:2},rewardCoins:200};
window.requests=[]; window.deferred=[]; window.defer=false; window.clipboardMode='fail'; window.copied='';
const api=async(method,path)=>{window.requests.push({method,path});if(window.defer)return new Promise(resolve=>window.deferred.push(resolve));if(path==='me/welcome/seen'){window.gift.seen=true;return {ok:true};}if(path==='me/welcome')return {welcome:structuredClone(window.gift)};return structuredClone(window.inviteState);};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.clipboardMode==='fail')throw Error('blocked fixture');window.copied=text;}}});
window.invitation=new Invitation({account:()=>window.me?.id??null,api});
document.getElementById('login-me').append(window.invitation.entry);
window.welcome=new RegistrationWelcome({account:()=>window.me,api,changed:()=>{}});
window.showGift=()=>{document.getElementById('login').hidden=true;window.gift.seen=false;window.welcome.set(structuredClone(window.gift));return window.welcome.show();};
window.showInvitation=async()=>{window.welcome.close();document.getElementById('login').hidden=false;await window.invitation.refresh();};
window.ready=true;
</script></body></html>`;
const vite = await createServer({ configFile: resolve(root, 'vite.config.ts'), root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'invitation-ui-fixture', configureServer(server) { server.middlewares.use(async(req,res,next) => { if (req.url?.startsWith('/__invitation_ui')) {res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url,html));} else next(); }); } }] });
let browser, page;
try {
  await vite.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const layout of [{name:'desktop',width:1280,height:800},{name:'landscape',width:844,height:390},{name:'phone390',width:390,height:844},{name:'phone320',width:320,height:568}]) {
    const context = await browser.newContext({viewport:{width:layout.width,height:layout.height},hasTouch:layout.width<1000});
    page = await context.newPage(); page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/__invitation_ui`); await page.waitForFunction(()=>window.ready);
    await page.evaluate(()=>window.showGift()); await page.waitForFunction(()=>[...document.querySelectorAll('.welcome-item')].every(el=>getComputedStyle(el).opacity==='1'));
    const shape = await page.locator('#registration-welcome').evaluate(el=>{ const r=el.getBoundingClientRect(); return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth,items:[...el.querySelectorAll('.welcome-item')].map(e=>({opacity:getComputedStyle(e).opacity,height:e.getBoundingClientRect().height})),buttons:[...el.querySelectorAll('button')].map(e=>e.getBoundingClientRect().height),title:getComputedStyle(el.querySelector('h2')).fontSize}; });
    assert(shape.left>=0 && shape.top>=0 && shape.right<=layout.width && shape.bottom<=layout.height);
    assert(!shape.overflow); assert(shape.items.every(i=>i.opacity==='1'&&i.height>0)); assert(shape.buttons.every(h=>h>=44)); assert.equal(shape.title,'24px');
    assert.equal(await page.locator('.welcome-item').count(),5);
    assert.match(await page.locator('.welcome-coins').innerText(),/校园币 \+200/);
    assert.match(await page.locator('.welcome-status').innerText(),/校园币已计入余额/);
    await page.screenshot({path:resolve(out,`${layout.name}-gift.png`)});
    const before=await page.evaluate(()=>window.requests.length); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#registration-welcome').count(),0); assert.equal(await page.evaluate(()=>window.requests.length),before);
    await page.evaluate(()=>window.showGift()); await page.getByRole('button',{name:'收好，出发'}).click();
    assert.equal(await page.locator('#registration-welcome').count(),0);
    assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.path==='me/welcome/seen').length),1);
    checks.push(`${layout.name}: confirmed receipt fits, all items readable, 44px controls, Esc preserves unread, acknowledgment posts seen once`);
    await page.evaluate(()=>window.showInvitation());
    assert.equal(await page.locator('.invitation-coins').innerText(),'校园币 +200');
    assert(await page.getByRole('button',{name:'生成邀请链接'}).isDisabled());
    assert.match(await page.locator('.invitation-status').innerText(),/9分59秒/);
    await page.screenshot({path:resolve(out,`${layout.name}-locked.png`)});
    await page.evaluate(()=>{window.inviteState={...window.inviteState,eligible:true,playedSeconds:600.001,code:'fixture-public-code',invitedCount:2};return window.invitation.refresh();});
    assert.match(await page.locator('.invitation-status').innerText(),/另加赠 200 校园币/);
    await page.getByRole('button',{name:'复制邀请链接'}).click();
    const link=await page.getByRole('textbox',{name:'邀请链接'}).inputValue(); assert.match(link,/\?invite=fixture-public-code$/);
    assert.equal(new URL(link).pathname,'/'); assert.equal(new URL(link).hash,'');
    assert(await page.getByRole('button',{name:'复制邀请链接'}).isEnabled());
    await page.screenshot({path:resolve(out,`${layout.name}-copy.png`)});
    await page.evaluate(()=>window.clipboardMode='ok'); await page.getByRole('button',{name:'复制邀请链接'}).click();
    assert.match(await page.locator('.invitation-status').innerText(),/已复制/); assert.equal(await page.evaluate(()=>window.copied),link);
    checks.push(`${layout.name}: strict eligibility rendered from server, failed copy retains selectable URL and working button, successful copy confirmed`);
    if(layout.name==='desktop'){
      await page.evaluate(()=>{window.defer=true;window.invitation.refresh();window.me={id:2,name:'另一位同学'};window.invitation.reset();window.deferred.shift()({...window.inviteState,invitedCount:999});});
      await page.waitForTimeout(30); assert(!/999/.test(await page.locator('.account-invitation').innerText()));
      await page.evaluate(()=>{window.defer=false;window.me={id:1,name:'园艺同学'};window.gift.seen=false;window.welcome.set(structuredClone(window.gift));window.defer=true;window.welcome.restore(false);window.me={id:2,name:'另一位同学'};window.welcome.reset();window.deferred.shift()({welcome:window.gift});});
      await page.waitForTimeout(30); assert.equal(await page.evaluate(()=>window.welcome.unread),false);
      checks.push('late invitation and welcome responses cannot cross account reset');
    }
    await page.evaluate(()=>{window.defer=false;window.gift={...window.gift,coins:0};return window.showGift();});
    assert.equal(await page.locator('.welcome-coins').count(),0);
    assert.equal(await page.locator('.welcome-status').innerText(),'这些物品已经放入背包');
    await page.evaluate(()=>window.welcome.close());
    await context.close();
  }
  assert.deepEqual(errors,[]); writeFileSync(resolve(out,'report.json'),JSON.stringify({checks,errors,limits:['Network responses, accounts and balances are explicit component fixtures.','Actual production components, CSS, image assets and Chrome DOM are used.','No real registration award or physical mobile device is claimed.']},null,2)); console.log(`${checks.length} invitation component groups passed`);
} catch(error) { if(page&&!page.isClosed())await page.screenshot({path:resolve(out,'failure.png')}).catch(()=>{}); throw error; }
finally { await browser?.close(); await vite.close(); }
