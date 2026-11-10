/** Run from the repo root. PW_CORE points at an installed playwright-core; does not install packages. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createServer} from 'vite';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PW_CORE??'playwright-core');
const root=resolve('apps/client'),out=resolve('output/playwright/farm-action-visual-20261110',process.env.QA_PHASE??'current');mkdirSync(out,{recursive:true});
const html=readFileSync('tools/qa/farm-action-visual.html','utf8'),errors=[];
const posePath='apps/client/src/art/farmPose.ts',baselineRef=process.env.QA_BASELINE_REF??null,baseline=baselineRef?execFileSync('git',['show',`${baselineRef}:${posePath}`],{encoding:'utf8'}):null;
const sourceFiles=[posePath,'apps/client/src/world/Avatars.ts','apps/client/src/world/FarmingLayer.ts','apps/client/src/art/farmToolAtlas.ts','apps/client/src/art/avatars.ts'];
const sources=sourceFiles.map(path=>({path,sha256:createHash('sha256').update(path===posePath&&baseline!==null?baseline:readFileSync(path)).digest('hex')}));
const vite=await createServer({configFile:join(root,'vite.config.ts'),root,server:{host:'127.0.0.1',port:0},logLevel:'error',plugins:[{name:'farm-action-visual-qa',enforce:'pre',transform(code,id){if(baseline!==null&&id.replaceAll('\\','/').split('?')[0].endsWith('/'+posePath))return{code:baseline,map:null};},configureServer(server){server.middlewares.use(async(req,res,next)=>{if(req.url==='/__farm-actions'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await server.transformIndexHtml(req.url,html));}else next();});}}]});
let browser;
try{
 await vite.listen();browser=await chromium.launch({headless:process.env.QA_HEADED!=='1',executablePath:process.env.BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:1440,height:900}});let rejectPage;const pageFailed=new Promise((_,reject)=>{rejectPage=reject;});page.on('pageerror',e=>{errors.push(e.message);rejectPage(e);});await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/__farm-actions`);await page.bringToFront();await Promise.race([page.waitForFunction(()=>window.actionQA?.ready,null,{timeout:90000}),pageFailed]);
 const result=await page.evaluate(()=>{const q=window.actionQA;return{checks:q.checks,samples:q.samples,native:q.native,visualIssues:q.visualIssues,limits:q.limits};});
 const sheets=await page.evaluate(()=>window.actionQA.sheets());for(const sheet of sheets)writeFileSync(join(out,`${sheet.name}.png`),Buffer.from(sheet.png.split(',')[1],'base64'));
 assert.deepEqual(errors,[]);assert.equal(result.samples.length,216);assert(result.checks.every(c=>c.passed));
 writeFileSync(join(out,'report.json'),JSON.stringify({...result,baselineRef,sources,errors},null,2));console.log(JSON.stringify({out,samples:result.samples.length,nativeProbes:result.native.length,checks:result.checks.length,visualIssues:result.visualIssues.length,errors},null,2));if(process.env.QA_STRICT!=='0')assert.deepEqual(result.visualIssues,[]);
}catch(error){writeFileSync(join(out,'failure.json'),JSON.stringify({error:String(error),errors},null,2));throw error;}finally{await browser?.close();await vite.close();}
