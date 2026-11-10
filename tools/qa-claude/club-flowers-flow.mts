/**
 * 社团鲜花 (S06/C5) browser flow on desktop against an isolated preview: at the 爱影协会 booth a student opens the club
 * card with E, gives one of their own flowers, and a classmate standing by sees it go into the vase. The database is
 * read back independently. Run club-flowers-fixture.ts first and restart the preview server.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/club-flowers-flow.mts
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {CampusMeta} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),shots=join(OUT,'shots','club-flowers');mkdirSync(shots,{recursive:true});
type Account={acct:number;token:string};
const fixture=JSON.parse(readFileSync(join(OUT,'club-flowers.json'),'utf8')) as {stall:string;giver:Account;watcher:Account};
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const booth=(meta.structures??[]).find(s=>s.t==='club_stall'&&s.k===fixture.stall)!;
const db=new DatabaseSync(join(OUT,'test.db'),{readOnly:true});
const bag=(acct:number)=>JSON.parse((db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const pause=(ms:number)=>new Promise<void>(y=>setTimeout(y,ms));
const until=async(what:string,test:()=>unknown,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(50);}};
const results:string[]=[],errors:string[]=[];
const pass=(name:string)=>{results.push(name);console.log(`PASS ${name}`);};
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string)=>{
  const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
  await context.addInitScript(t=>localStorage.setItem('cziu.token',t),token);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(`${BASE}/?time=10:30`);await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await pause(1500);
  return page;
};
type Page=Awaited<ReturnType<typeof open>>;
type Flowers={state:{stalls:Record<string,{today:number;mine:boolean;flowers:{item:string;from:string}[]}>}|null;render:{flying:number;vases:{id:string;flowers:number;visible:boolean}[]}};
const hook=(page:Page,code:string)=>page.evaluate(code);
const flowers=(page:Page)=>hook(page,'window.__cziu.clubFlowers()') as Promise<Flowers>;
const card=(page:Page)=>page.locator('#card');
/** Stand in front of the booth's table, facing it, and open the club card with E. */
const openCard=async(page:Page)=>{
  await hook(page,`window.__cziu.teleport(${booth.x},${booth.y+1.2})`);await pause(900);
  await hook(page,'window.__cziu.input(0,-1,false)');await pause(120);await hook(page,'window.__cziu.input(0,0)');await pause(400);
  await until('the booth prompt',async()=>/爱影协会/.test(String(await hook(page,'window.__cziu.prompt()'))),6000);
  await page.keyboard.press('e');await card(page).waitFor();
};

try{
  const giver=await open(fixture.giver.token),watcher=await open(fixture.watcher.token);
  await hook(watcher,`window.__cziu.teleport(${booth.x+3.5},${booth.y+2.5})`);await pause(800);
  await openCard(giver);
  assert.match(await card(giver).innerText(),/鲜花\s*今天还没有人送花/);
  const give=card(giver).getByRole('button',{name:'送一枝虞美人'});await give.waitFor();
  pass('at a club booth the card says no one has given flowers today, and offers one of the student\'s own flowers (the one they have most of)');

  const flying=watcher.evaluate(`new Promise(done=>{let seen=0;const t0=performance.now();const tick=()=>{seen=Math.max(seen,window.__cziu.clubFlowers().render.flying);if(performance.now()-t0<1500)requestAnimationFrame(tick);else done(seen);};tick();})`) as Promise<number>;
  await give.click();
  await until('given',()=>!!db.prepare("select 1 from club_flowers where stall=? and acct=?").get(fixture.stall,fixture.giver.acct));
  assert.equal(bag(fixture.giver.acct).crop_poppy,1,'one poppy left the bag');
  assert(await flying>0,'the classmate sees the flower fly into the vase');
  for(const page of [giver,watcher])await until('the vase shows it',async()=>(await flowers(page)).render.vases.some(v=>v.id===fixture.stall&&v.flowers===1&&v.visible));
  await until('the giver is told',async()=>/送出一枝虞美人/.test(await giver.evaluate(()=>document.getElementById('note')?.innerText??'')));
  await pause(500);await watcher.screenshot({path:join(shots,'01-vase.png')});
  pass('giving takes the flower from the bag; it flies into the vase at the table\'s corner, seen by the classmate too');

  await giver.keyboard.press('Escape');await pause(300);await openCard(giver);
  const text=await card(giver).innerText();
  assert.match(text,/今天收到 1 枝 · 最近：.*送的虞美人/);assert.match(text,/今天你已经给这个社团送过花了/);
  assert.equal(await card(giver).getByRole('button',{name:/送一枝/}).count(),0,'no second gift today');
  await giver.screenshot({path:join(shots,'02-card.png')});
  pass('the card then shows today\'s count and who gave what, and offers no second gift today');
  assert.deepEqual(errors,[],'no uncaught page errors');
  writeFileSync(join(OUT,'club-flowers-flow.json'),JSON.stringify({passed:results,pageErrors:errors},null,2));
  console.log(`${results.length} steps passed`);
}finally{await browser.close();db.close();}
