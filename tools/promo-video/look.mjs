/** 踩点静帧：本地拍摄服，隐藏界面后截图。
 *   W=1080 H=1920 node look.mjs <outDir> "<name>|<query>[|camX,camY]" ...
 *   query 里的 zoom 会在隐藏界面后重新设一次；给了 camX,camY 就把镜头脱离主角定在那里。
 */
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const [out,...shots]=process.argv.slice(2);mkdirSync(out,{recursive:true});
const BASE=process.env.FILM_URL??'http://127.0.0.1:5230/',W=Number(process.env.W??1920),H=Number(process.env.H??1080);
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=d3d11','--enable-gpu-rasterization','--ignore-gpu-blocklist']});
try{
  for(const s of shots){
    const [name,q,cam]=s.split('|');
    const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:1});
    await page.goto(`${BASE}?${q}&noreport=1`,{waitUntil:'load'});
    await page.waitForFunction(()=>!!window.__cziu,null,{timeout:60000});
    await page.waitForTimeout(Number(process.env.SETTLE??6000));
    if(!process.env.KEEP_HUD){await page.addStyleTag({content:'body>*:not(#game){display:none!important}'});await page.waitForTimeout(600);}
    const z=new URLSearchParams(q).get('zoom');if(z)await page.evaluate(z=>__cziu.zoom(Number(z)),z);
    if(cam){const [x,y]=cam.split(',').map(Number);await page.evaluate(([x,y])=>__cziu.look(x,y),[x,y]);}
    await page.waitForTimeout(1500);
    await page.screenshot({path:join(out,`${name}.png`)});console.log('shot',name);
    await page.close();
  }
}finally{await browser.close();}
