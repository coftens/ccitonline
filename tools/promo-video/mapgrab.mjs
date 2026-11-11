/** 整个校园俯瞰图：2560×1440 视口、1× 缩放，摄影机按 160 m × 90 m 网格逐块截图后拼接（ffmpeg）。
 *   node mapgrab.mjs <outDir> [query]
 */
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
const [out,query='time=10:00&season=spring&weather=clear']=process.argv.slice(2);mkdirSync(out,{recursive:true});
// 画布上限 4 MP：2560×1440 是原生像素；1× 缩放下每块 160 m × 90 m
const XS=[100,260,420,580,740,900],YS=[89,179,269,359,449,539,629,719];
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=d3d11','--enable-gpu-rasterization','--ignore-gpu-blocklist']});
try{
  const page=await browser.newPage({viewport:{width:2560,height:1440},deviceScaleFactor:1});
  await page.goto(`http://127.0.0.1:5230/?at=refuse&zoom=1&${query}&noreport=1`);
  await page.waitForFunction(()=>!!window.__cziu,null,{timeout:60000});await page.waitForTimeout(7000);
  await page.addStyleTag({content:'body>*:not(#game){display:none!important}'});await page.waitForTimeout(800);
  await page.evaluate(()=>__cziu.zoom(1));await page.waitForTimeout(500);console.log('zoom',await page.evaluate(()=>__cziu.state().zoom));
  const rows=[];
  for(const [r,y] of YS.entries()){
    const row=[];
    for(const [c,x] of XS.entries()){
      await page.evaluate(([x,y])=>__cziu.look(x,y),[x,y]);await page.waitForTimeout(2500);
      const f=join(out,`t${r}${c}.png`);await page.screenshot({path:f});row.push(f);
    }
    const rf=join(out,`row${r}.png`);execFileSync('ffmpeg',['-v','error','-y',...row.flatMap(f=>['-i',f]),'-filter_complex',`hstack=${row.length}`,rf]);rows.push(rf);console.log('row',r);
  }
  execFileSync('ffmpeg',['-v','error','-y',...rows.flatMap(f=>['-i',f]),'-filter_complex',`vstack=${rows.length}`,join(out,'campus-full.png')]);
  execFileSync('ffmpeg',['-v','error','-y','-i',join(out,'campus-full.png'),'-vf','scale=1920:-1','-q:v','3',join(out,'campus-preview.jpg')]);
  console.log('done');
}finally{await browser.close();}
