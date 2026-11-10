/** Dedicated credits Sheet against actual permission screenshots; no game state fixture. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn,type ChildProcess} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),out=resolve('output/playwright/farm-asset-credits');mkdirSync(out,{recursive:true});
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const port=await new Promise<number>((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert(a&&typeof a!=='string');server.close(()=>yes(a.port));});});
const font=resolve('node_modules/@fontsource/fusion-pixel-12px-proportional-sc/index.css').replaceAll('\\','/');
const html=`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
<button id="entry">素材使用说明</button><div id="card" hidden></div><script type="module">
import '/src/style.css';import '/@fs/${font}';import {showFarmAssetCredits} from '/src/ui/FarmAssetCredits.ts';
window.bubbled=0;window.addEventListener('keydown',e=>{if(['Enter',' ','ArrowDown'].includes(e.key))window.bubbled++});
document.getElementById('entry').onclick=()=>showFarmAssetCredits({hide(){document.getElementById('card').hidden=true}});
</script></body></html>`;
let browser:any,page:any,vite:ChildProcess|undefined;const errors:string[]=[],records:any[]=[];
try{
 let log='';vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(port)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe']});vite.stdout!.on('data',d=>log+=String(d));vite.stderr!.on('data',d=>log+=String(d));
 const deadline=Date.now()+20000;while(!log.includes('Local:')){assert(Date.now()<deadline&&vite.exitCode===null,'Vite failed');await pause(50);}
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});
 for(const size of [{width:1280,height:800},{width:844,height:390},{width:390,height:844},{width:320,height:568}]){
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1,isMobile:size.width<1000,hasTouch:size.width<1000});
  await context.addInitScript('window.__name = value => value');page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(String(e)));
  await page.route('**/__credits-ui.html',r=>r.fulfill({contentType:'text/html',body:html}));await page.goto(`http://127.0.0.1:${port}/__credits-ui.html`);await page.locator('#entry').click();const sheet=page.locator('#farm-asset-credits');await sheet.waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll<HTMLImageElement>('#farm-asset-credits img')].every(img=>img.complete&&img.naturalWidth>0));
  assert.equal(await sheet.locator('.farm-credits-statements li').count(),3);assert.match(await sheet.innerText(),/不是ConcernedApe官方作品/);assert.match(await sheet.innerText(),/不主张相关权利/);assert.match(await sheet.innerText(),/移除要求/);
  const geometry=await sheet.evaluate((el:HTMLElement)=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,title:getComputedStyle(el.querySelector('.card-title')!).fontSize,buttons:[...el.querySelectorAll('button')].map(b=>({height:b.getBoundingClientRect().height,width:b.getBoundingClientRect().width})),images:[...el.querySelectorAll('img')].map(img=>({width:img.naturalWidth,height:img.naturalHeight,rendering:getComputedStyle(img).imageRendering}))};});
  assert(geometry.x>=0&&geometry.y>=0&&geometry.x+geometry.width<=size.width&&geometry.y+geometry.height<=size.height);assert.equal(geometry.scrollWidth,geometry.clientWidth);assert.equal(geometry.title,'24px');assert(geometry.buttons.every((b:any)=>b.height>=44&&b.width>=44));assert(geometry.images.every((i:any)=>i.width>2000&&i.rendering==='auto'));
  records.push({size,...geometry});await page.screenshot({path:join(out,`${size.width}-overview.png`)});
  for(const label of ['团队回函','项目方确认']){
   const thumb=sheet.getByRole('button',{name:`放大查看${label}`});await thumb.scrollIntoViewIfNeeded();await thumb.focus();await page.keyboard.press('Enter');await sheet.locator('.farm-credits-image-stage').waitFor();assert.equal(await sheet.locator('.card-title').innerText(),label);
   const zoom=sheet.getByRole('button',{name:'原始大小',exact:true});await zoom.focus();await page.keyboard.press('Space');const stage=sheet.locator('.farm-credits-image-stage.original');await stage.waitFor();
   assert(await stage.evaluate((el:HTMLElement)=>el.scrollWidth>el.clientWidth));await stage.evaluate((el:HTMLElement)=>{el.scrollLeft=el.scrollWidth-el.clientWidth;});assert(await stage.evaluate((el:HTMLElement)=>el.scrollLeft>0));
   await stage.evaluate((el:HTMLElement)=>{el.scrollLeft=0;});await page.screenshot({path:join(out,`${size.width}-${label}-original.png`)});await page.keyboard.press('Escape');await sheet.locator('.farm-credits-statements').waitFor();assert(await sheet.isVisible());
  }
  assert.equal(await page.evaluate(()=>(window as any).bubbled),0,'credits keys stay inside UI');await page.keyboard.press('Escape');assert(await sheet.isHidden());await page.locator('#entry').click();await sheet.waitFor();assert.equal(await sheet.locator('.farm-credits-statements li').count(),3);await sheet.getByRole('button',{name:'关闭',exact:true}).click();assert(await sheet.isHidden());
  await context.close();page=null;
 }
 assert.equal(errors.length,0,errors.join('\n'));writeFileSync(join(out,'report.json'),JSON.stringify({passed:true,records,limits:['Actual redacted screenshots and production Sheet/CSS; fixture invokes exported UI entry only.','No WorldScene sign proximity or physical-phone validation in this script.']},null,2));console.log('Passed: 4 credits layouts, 8 original images, keyboard isolation and reopen');
}catch(error){writeFileSync(join(out,'failure.json'),JSON.stringify({errors,records},null,2));if(page&&!page.isClosed())await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw error;
}finally{if(browser)await browser.close();if(vite){vite.kill();await new Promise<void>(yes=>{if(vite!.exitCode!==null||vite!.signalCode!==null)yes();else vite!.once('exit',()=>yes());});}}
