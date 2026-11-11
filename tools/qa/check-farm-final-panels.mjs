/** Actual production DOM components, CSS and assets with explicit local state. No server transactions are claimed. */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';import {resolve,join} from 'node:path';import {createServer} from 'vite';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PW_CORE??'playwright-core'),root=resolve('apps/client'),out=resolve('output/farm-final-panels-20261110',process.env.QA_PHASE??'before');mkdirSync(out,{recursive:true});
const html=readFileSync(resolve('tools/qa/farm-final-panels.html'),'utf8');
const vite=await createServer({configFile:join(root,'vite.config.ts'),root,server:{host:'127.0.0.1',port:0},logLevel:'error',plugins:[{name:'final-panels-preview',configureServer(server){server.middlewares.use(async(req,res,next)=>{if(req.url==='/__farm-final-panels'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await server.transformIndexHtml(req.url,html));}else next();});}}]});
let browser;const report=[],errors=[],checks=[];
const clickable=async locator=>{await locator.scrollIntoViewIfNeeded();assert(await locator.evaluate(el=>{const b=el.getBoundingClientRect(),top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&!!top&&(el===top||el.contains(top));}),'control must be inside the viewport and unobstructed');};
const measure=async page=>page.evaluate(()=>{
 const host=document.querySelector('.farm-visits-popup')??document.getElementById('card'),r=host.getBoundingClientRect(),visible=e=>{if(e.closest('[hidden]')||!e.getClientRects().length||e.closest('details:not([open])')&&!e.closest('summary'))return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&getComputedStyle(e).visibility!=='hidden';};
 const scroll=[host,...host.querySelectorAll('*')].filter(e=>visible(e)&&/(auto|scroll)/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+2).map(e=>({id:e.id,cls:e.className,height:e.clientHeight,scroll:e.scrollHeight}));
 const controls=[...host.querySelectorAll('button,input,select,summary')].filter(visible).map(e=>{const b=e.getBoundingClientRect();return{label:e.getAttribute('aria-label')??e.textContent.slice(0,30),width:b.width,height:b.height,left:b.left,right:b.right,top:b.top,bottom:b.bottom};});
 const scrollers=[host,...host.querySelectorAll('*')].filter(e=>visible(e)&&/(auto|scroll)/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+2),nested=scrollers.some(e=>scrollers.some(p=>p!==e&&p.contains(e)));
 return{bounds:{left:r.left,top:r.top,right:r.right,bottom:r.bottom},width:innerWidth,height:innerHeight,scroll,nested,small:controls.filter(c=>c.width<43.9||c.height<43.9),overflow:host.scrollWidth>host.clientWidth+2,controls};
});
try{
 await vite.listen();const port=vite.httpServer.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const layout of [{name:'desktop',width:1280,height:800,touch:false},{name:'landscape',width:844,height:390,touch:true},{name:'phone390',width:390,height:844,touch:true},{name:'phone320',width:320,height:568,touch:true}].filter(l=>!process.env.QA_LAYOUT||process.env.QA_LAYOUT===l.name)){
  const context=await browser.newContext({viewport:{width:layout.width,height:layout.height},deviceScaleFactor:1,hasTouch:layout.touch,isMobile:layout.touch}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/__farm-final-panels`);await page.waitForFunction(()=>window.panelsQA?.ready,null,{timeout:15000});
  for(const kind of ['chest','bigChest','mill','stats','visits','mastery'].filter(k=>!process.env.QA_KIND||process.env.QA_KIND===k)){
   await page.evaluate(k=>window.panelsQA.show(k),kind);await page.waitForTimeout(150);
   if(kind==='mastery'){await page.locator('.farm-tab').filter({hasText:'精通与调校'}).click({timeout:2500});await page.waitForTimeout(80);}
   const measured=await measure(page);report.push({layout:layout.name,kind,...measured});assert(measured.bounds.right>0&&measured.bounds.left>=0&&measured.bounds.top>=0&&measured.bounds.right<=layout.width&&measured.bounds.bottom<=layout.height);assert(!measured.overflow&&!measured.nested);assert.deepEqual(measured.small,[]);await page.screenshot({path:join(out,`${layout.name}-${kind}.png`)});
   if(kind==='bigChest'){
    await page.locator('.inventory-chest-settings>summary').click();const settings=await measure(page);report.push({layout:layout.name,kind:'chest-settings',...settings});assert.deepEqual(settings.small,[]);await clickable(page.getByRole('button',{name:'保存名称',exact:true}));await page.screenshot({path:join(out,`${layout.name}-chest-settings.png`)});await page.locator('.inventory-chest-settings>summary').click();
    await page.getByLabel('下方储物容器').selectOption('chest-b');await page.locator('.inventory-grid').nth(1).locator('.inventory-slot').last().waitFor();assert.equal(await page.locator('.inventory-grid').nth(1).locator('.inventory-slot').count(),70);await page.getByLabel('下方储物容器').selectOption('bag');
   }
   if(kind==='chest'||kind==='bigChest'){
    assert.equal(await page.locator('.inventory-chest-detail').isVisible(),false);
    const cells=page.locator('.inventory-grid').first().locator('.inventory-slot'),first=cells.nth(0),second=cells.nth(1),before=await page.evaluate(()=>window.panelsQA.sent.filter(m=>m.t==='inventory'&&m.op!=='state').length);
    if(layout.touch)await first.tap();else await first.click();assert.match(await page.locator('.inventory-chest-detail').innerText(),/小白菜.*999/);assert.equal(await page.evaluate(()=>window.panelsQA.sent.filter(m=>m.t==='inventory'&&m.op!=='state').length),before);
    await clickable(cells.last());await clickable(first);await clickable(page.locator('.inventory-grid').nth(1).locator('.inventory-slot').last());await clickable(second);
    if(layout.touch)await second.tap();else{const a=await first.boundingBox(),b=await second.boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(180);await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:4});await page.mouse.up();}
    const sent=await page.evaluate(()=>window.panelsQA.sent.filter(m=>m.t==='inventory'&&m.op!=='state'));assert.equal(sent.length,before+1);assert.equal(sent.at(-1).op,'swap');assert.equal(sent.at(-1).source.stack.stackId,'c0-0');assert.equal(sent.at(-1).target.stack.stackId,'c0-1');assert.equal(await first.getAttribute('data-stack-id'),'c0-0');
    checks.push(`${layout.name}/${kind}: both final slots reachable, empty detail hidden, selection local, original ${layout.touch?'two-tap':'hold-drag'} emits exact stack swap and waits for authority`);
   }
   if(kind==='mill'){
    await page.getByRole('button',{name:'待加工仓',exact:true}).click();assert.match(await page.locator('.farm-mill-input .farm-mill-selection').innerText(),/待加工仓/);
    const output=page.locator('.farm-mill-output');await clickable(output.getByRole('button',{name:'增加一份'}));await output.getByRole('button',{name:'增加一份'}).click();assert.equal(await output.getByLabel('成品领取数量').inputValue(),'2');const collect=output.locator('.farm-mill-primary');await clickable(collect);await page.screenshot({path:join(out,`${layout.name}-mill-collect.png`)});await collect.click();assert.equal(await page.evaluate(()=>window.panelsQA.sent.at(-1).quantity),2);assert.equal(await page.evaluate(()=>window.panelsQA.sent.at(-1).op),'collect');await clickable(page.getByLabel('关闭磨坊'));await page.getByLabel('关闭磨坊').click();assert.equal(await page.locator('#card').isVisible(),false);checks.push(`${layout.name}/mill: warehouse tab, quantity 2, collect request and always reachable close`);
   }
   if(kind==='stats'){
    const search=page.getByLabel('查找农事物品');await search.fill('小白菜');assert.equal(await page.locator('.farm-stats-item:visible').count(),1);await page.locator('.farm-stats-item:visible>summary').click();assert.match(await page.locator('.farm-stats-item:visible').innerText(),/储物箱/);await clickable(page.getByLabel('关闭农事概览'));await page.screenshot({path:join(out,`${layout.name}-stats-filter.png`)});await page.getByLabel('关闭农事概览').click();assert.equal(await page.locator('#card').isVisible(),false);checks.push(`${layout.name}/stats: search, stored-location expansion, one scroller and close`);
   }
   if(kind==='visits'){
    const latest=page.getByRole('button',{name:'最新',exact:true}),older=page.getByRole('button',{name:'更早',exact:true});await clickable(latest);await clickable(older);await page.locator('.farm-visit-list').evaluate(e=>e.scrollTop=e.scrollHeight);await clickable(page.getByRole('button',{name:'×',exact:true}));await clickable(older);await older.click();assert(await page.evaluate(()=>window.panelsQA.sent.at(-1).before));await page.waitForTimeout(50);await page.evaluate(()=>window.moveVisitor());assert.equal(await page.locator('.farm-visits-popup').count(),0);checks.push(`${layout.name}/visits: only rows scroll, header and paging remain clickable, movement closes`);
   }
   if(kind==='mastery'){
    await page.locator('.farm-catalogue-item').filter({hasText:'锄头调校'}).click();await page.waitForTimeout(80);const adjusted=await measure(page);report.push({layout:layout.name,kind:'adjustment',...adjusted});assert(!adjusted.overflow&&!adjusted.nested);assert.deepEqual(adjusted.small,[]);await page.screenshot({path:join(out,`${layout.name}-adjustment.png`)});
    const choice=page.locator('.farm-enchantment-option').filter({hasText:'轻快'});await clickable(choice);await choice.click();const action=page.locator('.farm-detail-dock .farm-primary');await clickable(action);await action.click();const request=await page.evaluate(()=>window.panelsQA.sent.at(-1));assert.equal(request.op,'tool-enchant');assert.equal(request.effect,'swift');assert.equal(request.expectedGrade,4);assert.equal(request.expectedRevision,2);checks.push(`${layout.name}/mastery: actual catalogue entry, scroll to choice, fixed action emits original version-bound request`);
   }
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);writeFileSync(join(out,'report.json'),JSON.stringify({report,checks,errors,limits:['Production components and FarmingUI mastery entry in real browser; inventories, summaries, visitor records and geometry are explicit local fixtures.','No live inventory changes, real multiplayer, physical-phone claim or broad old gameplay suite.']},null,2));
 console.log('Captured '+report.length+' panel layouts; undersized controls: '+JSON.stringify(report.filter(r=>r.small.length).map(({layout,kind,small})=>({layout,kind,small:small.map(c=>[c.label,c.width,c.height])}))));
}finally{await browser?.close();await vite.close();}
