/**
 * Looks at the 料理桌 in 丰收加工坊 on an isolated preview: screenshots around a point, and whether the player can stand there.
 *   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node --import tsx tools/qa-claude/farm-cooking-probe.mts [x y]
 */
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_COOK_STATION} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const OUT=resolve(env('OUT')),shots=join(OUT,'shots','probe');mkdirSync(shots,{recursive:true});
const x=Number(process.argv[2]??FARM_COOK_STATION.x),y=Number(process.argv[3]??FARM_COOK_STATION.y);
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
try{
  const page=await (await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1})).newPage();
  await page.goto(`${env('BASE')}/`);await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await new Promise(r=>setTimeout(r,1500));
  await page.evaluate(([px,py])=>(window as unknown as {__cziu:{teleport(x:number,y:number):void}}).__cziu.teleport(px,py),[x,y]);
  await new Promise(r=>setTimeout(r,1200));
  const at=await page.evaluate('window.__cziu.state()') as {x:number;y:number};
  console.log('asked',x,y,'stands',at.x.toFixed(2),at.y.toFixed(2));
  await page.evaluate('window.__cziu.zoom(4)');await new Promise(r=>setTimeout(r,600));
  await page.screenshot({path:join(shots,`bench-${x}-${y}.png`)});
  console.log('shot',join(shots,`bench-${x}-${y}.png`));
}finally{await browser.close();}
