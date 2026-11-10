/**
 * C11/S01 picnic look-and-feel probe: films the mat being laid, filled, taken from and folded, from the owner's and an
 * onlooker's window, as numbered close-up screenshots for review. It asserts nothing; the flow does that.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/campus-picnic-probe.mts
 */
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {CAMPUS_PICNIC_RULES as RULES} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),dir=join(OUT,'shots','probe');mkdirSync(dir,{recursive:true});
type Account={acct:number;token:string};
const fixture=JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')) as Record<string,Account>&{lawns:{x:number;y:number}[]};
const pause=(ms:number)=>new Promise<void>(y=>setTimeout(y,ms));
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string)=>{
  const context=await browser.newContext({viewport:{width:900,height:640},deviceScaleFactor:1});
  await context.addInitScript(t=>localStorage.setItem('cziu.token',t),token);
  const page=await context.newPage();page.on('pageerror',e=>console.log('pageerror',String(e)));
  await page.goto(`${BASE}/?time=10:30`);await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await pause(1500);
  return page;
};
type Page=Awaited<ReturnType<typeof open>>;
const hook=(page:Page,code:string)=>page.evaluate(code);
let n=0;
const shot=async(page:Page,name:string,clip?:{x:number;y:number;width:number;height:number})=>{await page.screenshot({path:join(dir,`${String(++n).padStart(2,'0')}-${name}.png`),clip});};
const walkTo=async(page:Page,x:number,y:number)=>{
  for(let i=0;i<300;i++){const p=await hook(page,'window.__cziu.state()') as {x:number;y:number},dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);if(d<.2)break;await hook(page,`window.__cziu.input(${dx/d},${dy/d},false)`);await pause(40);}
  await hook(page,'window.__cziu.input(0,0)');await pause(300);
};
const l=fixture.lawns[0],center={x:450,y:320},clip={x:center.x-240,y:center.y-150,width:480,height:260};
const owner=await open(fixture.owner.token);await hook(owner,'window.__cziu.zoom(3)');
await hook(owner,`window.__cziu.teleport(${l.x-RULES.ahead-1.2},${l.y})`);await pause(700);await walkTo(owner,l.x-RULES.ahead,l.y);await pause(900);
await owner.keyboard.press('e');
for(let i=0;i<8;i++){await pause(90);await shot(owner,`lay-${i}`,clip);}
await pause(500);await owner.keyboard.press('e');await pause(500);
const pop=owner.locator('.campus-picnic-popup');await pop.waitFor();await shot(owner,'popover-empty');
await pop.locator('.campus-picnic-chip[title="清爽拌菜"]').click();await pause(200);
for(let i=0;i<2;i++){await pop.getByRole('button',{name:'+'}).click();await pause(150);}
await pop.getByRole('button',{name:/摆上 3 份/}).click();
for(let i=0;i<6;i++){await pause(110);await shot(owner,`food-${i}`,clip);}
await pause(400);await pop.locator('.campus-picnic-chip[title="插上虞美人"]').click();await pause(700);
await pop.locator('.campus-picnic-chip[title="插上金向日葵"]').click().catch(()=>undefined);await pause(700);
await shot(owner,'popover-filled');
await owner.keyboard.press('Escape');await pause(400);await shot(owner,'filled',clip);
// A visitor walks up from the east and takes a portion; the owner watches.
const visitor=await open(fixture.visitor.token);await hook(visitor,'window.__cziu.zoom(3)');
await hook(visitor,`window.__cziu.teleport(${l.x+RULES.ahead+1.2},${l.y})`);await pause(700);await walkTo(visitor,l.x+RULES.ahead,l.y);await pause(800);
await visitor.keyboard.press('e');
for(let i=0;i<6;i++){await pause(60);await shot(owner,`take-owner-view-${i}`,clip);await shot(visitor,`take-visitor-view-${i}`,clip);}
// The visitor steps onto the mat and sits down.
await walkTo(visitor,l.x+.6,l.y+.1);await pause(800);console.log('visitor prompt',await hook(visitor,'window.__cziu.prompt()'));
await visitor.keyboard.press('e');await pause(800);await shot(owner,'visitor-sits',clip);
console.log('visitor',JSON.stringify(await hook(visitor,'({s:window.__cziu.campusPicnic().sitting,p:window.__cziu.state()})')));
// The owner folds up.
await owner.keyboard.press('e');await pause(500);await owner.locator('.campus-picnic-popup').getByRole('button',{name:/收起野餐垫/}).click();
for(let i=0;i<8;i++){await pause(90);await shot(owner,`fold-${i}`,clip);}
await browser.close();
console.log('shots in',dir);
