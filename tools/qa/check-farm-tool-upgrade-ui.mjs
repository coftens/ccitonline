/** Actual forge UI; grade, materials and replies are explicit local fixtures. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE);
const out=resolve('output/playwright/farm-tool-upgrade-ui',process.env.QA_PHASE??'before');mkdirSync(out,{recursive:true});
const html=readFileSync('tools/qa/farm-bag-catalogue.html','utf8'),report=[],errors=[];
const vite=await createServer({root:resolve('apps/client'),configFile:resolve('apps/client/vite.config.ts'),server:{host:'127.0.0.1',port:0},logLevel:'error',plugins:[{name:'tool-upgrade-ui',configureServer(s){s.middlewares.use(async(req,res,next)=>{if(req.url!=='/__tool-upgrade')return next();res.setHeader('content-type','text/html; charset=utf-8');res.end(await s.transformIndexHtml(req.url,html));});}}]});
let browser;
const names={hoe:'锄头升级',water:'水壶升级',axe:'斧头升级',pickaxe:'镐子升级'};
async function show(page,tool,grade,affordable=true,effect=null){await page.evaluate(args=>window.bagCatalogueQA.toolUpgrade(...args),[tool,grade,affordable,effect]);await page.locator('.farm-catalogue-item').filter({hasText:names[tool]}).click();}
try{
 await vite.listen();browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER});
 for(const layout of [{name:'desktop',width:1280,height:800},{name:'landscape',width:844,height:390,touch:true},{name:'phone390',width:390,height:844,touch:true},{name:'phone320',width:320,height:640,touch:true}]){
  const context=await browser.newContext({viewport:{width:layout.width,height:layout.height},hasTouch:!!layout.touch,isMobile:!!layout.touch}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/__tool-upgrade`);await page.waitForFunction(()=>window.bagCatalogueQA?.ready);
  for(const [tool,grade,affordable,effect] of [['water',0,false],['hoe',3,true],['axe',1,true],['water',4,true,'bottomless']]){
   await show(page,tool,grade,affordable,effect);const title=`${layout.name}-${tool}-${grade}`;
   const state=await page.locator('#card').evaluate(card=>{const r=card.getBoundingClientRect(),detail=card.querySelector('.farm-detail-scroll');return {rect:{x:r.x,y:r.y,right:r.right,bottom:r.bottom},text:detail.innerText,overflow:card.scrollWidth>card.clientWidth+1||detail.scrollWidth>detail.clientWidth+1,controls:[...card.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(e=>{const q=e.getBoundingClientRect();return{label:e.textContent,w:q.width,h:q.height};})};});
   report.push({title,...state});await page.screenshot({path:join(out,title+'.png')});
   const dock=page.locator('.farm-detail-dock'),before=await dock.boundingBox();await page.locator('.farm-detail-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);assert.deepEqual(await dock.boundingBox(),before);
   if(process.env.QA_PHASE==='final'){
    assert(!state.overflow,title);assert(state.rect.x>=0&&state.rect.y>=0&&state.rect.right<=layout.width+1&&state.rect.bottom<=layout.height+1,title);
    if(layout.touch)assert.deepEqual(state.controls.filter(c=>c.w<43.9||c.h<43.9),[],title);
    if(tool==='water'&&grade===0){assert.match(state.text,/40/);assert.match(state.text,/55/);assert.match(state.text,/储水/);assert(await dock.locator('.farm-primary').isDisabled());}
    if(tool==='water'&&grade===4){assert.match(state.text,/活水/);assert.equal(await page.locator('.farm-upgrade-next').count(),0);}
   }
  }
  if(process.env.QA_PHASE==='final'&&layout.name==='desktop'){
   for(const tool of Object.keys(names))for(let grade=0;grade<5;grade++){
    await show(page,tool,grade);const button=page.locator('.farm-detail-dock .farm-primary');
    if(grade===4){assert(await button.isDisabled());continue;}
    const before=await page.evaluate(()=>window.bagCatalogueQA.sent.length);await button.click();const sent=await page.evaluate(n=>window.bagCatalogueQA.sent.slice(n),before);assert.equal(sent.length,1);assert.equal(sent[0].op,'upgrade');assert.equal(sent[0].tool,tool);assert.equal(sent[0].expected,grade);assert.match(await page.locator('.farm-detail-hero').innerText(),new RegExp(['普通','铜制','钢制','金制'][grade]));
   }
   await show(page,'hoe',4,true,'reaching');assert.equal(await page.locator('.farm-upgrade-grid i.on').count(),25);
   await show(page,'axe',1,true,'powerful');assert.match(await page.locator('.farm-upgrade-comparison').innerText(),/4/);
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);writeFileSync(join(out,'report.json'),JSON.stringify({report,errors,limits:['Production forge mounted in real Card, explicit grade/inventory fixtures. Requests checked without server asset mutation.','Four layout sizes, simulated touch; no physical device or complete farm audit.']},null,2));console.log(`Passed ${report.length} tool upgrade layouts`);
}finally{await browser?.close();await vite.close();}
