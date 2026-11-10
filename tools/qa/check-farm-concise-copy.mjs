/** One desktop visual check of the actual mill panel. Local inventory/batch fixture; no game server or asset mutation. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createServer } from 'vite';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PW_CORE??'playwright-core');
const root=resolve('apps/client'),out=resolve('output/playwright/farm-concise-copy');mkdirSync(out,{recursive:true});
const source=readFileSync(join(root,'index.html'),'utf8'),card=source.slice(source.indexOf('    <div id="card"'),source.indexOf('    <div id="card"')+source.slice(source.indexOf('    <div id="card"')).indexOf('\n    </div>')+11);
assert(card.includes('card-body')&&card.includes('card-actions'));
const html=`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/style.css"><link rel="stylesheet" href="/src/farming.css"><body>${card}<div id="note" hidden></div><script type="module">
import {Card} from '/src/ui/Card.ts';import {FarmMillUI} from '/src/ui/FarmMill.ts';import {loadFarmAssets} from '/src/art/farmAssets.ts';await loadFarmAssets();
const now=Date.now(),pad=items=>[...items,...Array(36-items.length).fill(null)];
const state={t:'farmMill',acct:1,at:now,input:pad([{item:'crop_wheat_gold',count:8},{item:'crop_beet',count:3}]),output:pad([{item:'farm_flour',count:7}]),batch:{id:'visible-batch',inputs:[{item:'crop_wheat_silver',count:5},{item:'crop_rice',count:3},{item:'crop_beet',count:4}],outputs:[{item:'farm_flour',count:5},{item:'farm_rice',count:3},{item:'farm_sugar',count:12}],startedAt:now-300000,readyAt:now+600000}};
const self={acct:1,bag:{crop_wheat_silver:9,crop_rice:6,crop_beet:4},inventoryOrder:['crop_wheat_silver','crop_rice','crop_beet']};
const ui=new FarmMillUI({self:()=>self,card:new Card(),nearby:()=>true,login:()=>{},send:m=>{if(m.op==='state')queueMicrotask(()=>ui.receive({...state,rid:m.rid,accepted:true}));}});
ui.open();window.copyQA={ready:true};
</script></body></html>`;
const vite=await createServer({configFile:join(root,'vite.config.ts'),root,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'error',plugins:[{name:'farm-copy-preview',configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url==='/__farm-copy-qa'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);}else next();});}}]});
let browser;
try {
  await vite.listen();const address=vite.httpServer.address();assert(address&&typeof address!=='string');
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${address.port}/__farm-copy-qa`);await page.waitForFunction(()=>window.copyQA?.ready,{},{timeout:10000}).catch(error=>{throw Error(errors.join('; ')||String(error));});await page.evaluate(()=>document.fonts.ready);
  await page.getByText('本批原料不可撤回 · 不自动续批',{exact:true}).waitFor({state:'visible'});
  const info=await page.evaluate(()=>{const card=document.getElementById('card'),body=document.getElementById('card-body'),r=card.getBoundingClientRect();return{text:card.innerText,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},scrollWidth:body.scrollWidth,clientWidth:body.clientWidth,requiredVisible:[...document.querySelectorAll('.farm-mill-stack-summary')].every(e=>e.getBoundingClientRect().width>0)};});
  assert(info.text.includes('面粉')&&info.text.includes('大米')&&info.text.includes('砂糖'));assert(info.text.includes('10分00秒'));assert(info.requiredVisible);assert(info.bounds.x>=0&&info.bounds.y>=0&&info.bounds.x+info.bounds.width<=1281&&info.bounds.y+info.bounds.height<=961);assert(info.scrollWidth<=info.clientWidth+1);assert.deepEqual(errors,[]);
  await page.screenshot({path:join(out,'mill-desktop.png'),fullPage:true});writeFileSync(join(out,'report.json'),JSON.stringify({passed:true,panel:'Production FarmMillUI and Card',viewport:{width:1280,height:960},...info,errors,limits:['One desktop panel using local state fixtures; no gameplay transaction, physical phone or full layout matrix.']},null,2));console.log('PASS mill panel copy, current batch quantities/time/loss warning, no horizontal overflow or runtime errors');
} finally {await browser?.close();await vite.close();}
