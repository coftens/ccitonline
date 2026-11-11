/** 打开拍摄服里的主角页面，执行若干表达式并打印结果（踩点用）。
 *   node probe.mjs "<query>" "<js expr>" ...
 */
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
const [query,...exprs]=process.argv.slice(2);
const cast=JSON.parse(readFileSync(new URL('../../output/promo-video/film/cast.json',import.meta.url),'utf8'));
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=d3d11']});
try{
  const ctx=await b.newContext({viewport:{width:1920,height:1080}});
  await ctx.addInitScript(t=>localStorage.setItem('cziu.token',t),cast.hero.token);
  const p=await ctx.newPage();await p.goto(`http://127.0.0.1:5230/?${query}&noreport=1`);
  await p.waitForFunction(()=>!!window.__cziu);await p.waitForTimeout(Number(process.env.SETTLE??6000));
  for(const e of exprs){const r=await p.evaluate(e);console.log(typeof r==='string'?r:JSON.stringify(r));}
}finally{await b.close();}
