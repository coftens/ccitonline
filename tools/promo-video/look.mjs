/** Quick location stills from the local film server, HUD hidden.
 *   node look.mjs <outDir> "<name>|<query>" ...   e.g. "library|at=library&time=09:30&zoom=2"
 */
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const [out,...shots]=process.argv.slice(2);mkdirSync(out,{recursive:true});
const BASE=process.env.FILM_URL??'http://127.0.0.1:5230/';
const CLEAN='body>*:not(#game){display:none!important}';
const browser=await chromium.launch({headless:process.env.HEADED!=='1',executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=d3d11','--enable-gpu-rasterization','--ignore-gpu-blocklist']});
try{
  for(const s of shots){
    const [name,q]=s.split('|');
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    page.on('pageerror',e=>console.log(name,'pageerror',e.message));
    await page.goto(`${BASE}?${q}&noreport=1`,{waitUntil:'load'});
    await page.waitForFunction(()=>document.querySelector('#game canvas')&&document.body.dataset.ready!=='0',null,{timeout:60000});
    await page.waitForTimeout(Number(process.env.SETTLE??6000));
    if(!process.env.KEEP_HUD)await page.addStyleTag({content:CLEAN});
    await page.waitForTimeout(400);
    await page.screenshot({path:join(out,`${name}.png`)});console.log('shot',name);
    await page.close();
  }
}finally{await browser.close();}
