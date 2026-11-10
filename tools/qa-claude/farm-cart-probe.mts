/**
 * Looks at the field entrance on an isolated preview: enters the fixture farm, stands at a point and screenshots it,
 * so the cart's parking spot and the crop rows can be checked against the real scene.
 *   PW_CORE=... BROWSER=... BASE=http://127.0.0.1:5310 OUT=<evidence dir> node --import tsx tools/qa-claude/farm-cart-probe.mts [x y]
 */
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_AREA,FARM_CART_RULES} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const OUT=resolve(env('OUT')),shots=join(OUT,'shots','probe');mkdirSync(shots,{recursive:true});
const who=JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')).desk as {token:string};
const x=Number(process.argv[2]??FARM_CART_RULES.home.x),y=Number(process.argv[3]??FARM_CART_RULES.home.y);
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
try{
  const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
  await context.addInitScript(t=>localStorage.setItem('cziu.token',t),who.token);
  const page=await context.newPage();
  await page.goto(`${env('BASE')}/`);await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await pause(1500);
  await page.evaluate(`window.__cziu.teleport(${FARM_AREA.gate.x},${FARM_AREA.gate.y})`);await pause(800);
  await page.evaluate(`window.__cziu.send({t:'farm',op:'enter',rid:'probe-${Date.now()}'})`);await pause(2500);
  // Teleport is refused inside the farm, so walk there.
  for(let i=0;i<300;i++){
    const p=await page.evaluate('window.__cziu.state()') as {x:number;y:number},dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);
    if(n<.2)break;
    await page.evaluate(`window.__cziu.input(${dx/n},${dy/n},false)`);await pause(40);
  }
  await page.evaluate('window.__cziu.input(0,0)');await pause(600);
  const at=await page.evaluate('window.__cziu.state()') as {x:number;y:number};
  console.log('asked',x,y,'stands',at.x.toFixed(2),at.y.toFixed(2));
  await page.screenshot({path:join(shots,`entrance-${x}-${y}.png`)});
}finally{await browser.close();}
