/**
 * C1/S02 browser flow against an isolated preview: real walking through collisions, real keys or taps, and the
 * database read back independently of the client. Touch is emulated; this is not a physical phone.
 * ACCOUNTS_FILE chooses a fresh fixture manifest; EVIDENCE_DIR keeps rerun screenshots/reports separate.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/canteen-shift-flow.mts desktop|390|320|edges|kitchen|refund390|refund320
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Interiors,canteenStation,floorRoute,type CanteenShiftPlace,type CanteenStationKind,type InteriorsData} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),mode=process.argv[2]??'desktop',evidence=join(OUT,process.env.EVIDENCE_DIR??'.'),shots=join(evidence,'shots',mode);
mkdirSync(shots,{recursive:true});
const accounts=JSON.parse(readFileSync(join(OUT,process.env.ACCOUNTS_FILE??'accounts.json'),'utf8')) as Record<string,{acct:number;token:string;user:string;pass:string}>;
const db=new DatabaseSync(join(OUT,'test.db'),{readOnly:true});
const interiors=new Interiors(JSON.parse(readFileSync(resolve('apps/client/public/campus/interiors.json'),'utf8')) as InteriorsData);
const touch=mode==='390'||mode==='320'||mode.startsWith('refund'),viewport=mode.endsWith('390')?{width:390,height:844}:mode.endsWith('320')?{width:320,height:568}:{width:1280,height:800};
const who=mode==='edges'?accounts.edge:mode==='390'?accounts.phone390:mode==='320'?accounts.phone320:accounts.desk;
const results:{name:string;detail?:string}[]=[],errors:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const wallet=(acct:number)=>{const r=db.prepare('select coins,bag,rep from accounts where id=?').get(acct) as {coins:number;bag:string;rep:number};return{coins:r.coins,rep:r.rep,bag:JSON.parse(r.bag) as Record<string,number>};};
const shiftRow=(acct:number)=>db.prepare("select * from canteen_shifts where acct=? and status='active'").get(acct) as Record<string,unknown>|undefined;
const lastDone=(acct:number)=>db.prepare("select * from canteen_shifts where acct=? and status='done' order by finished_at desc limit 1").get(acct) as Record<string,unknown>|undefined;
const pass=(name:string,detail?:string)=>{results.push({name,detail});console.log(`PASS ${name}${detail?` — ${detail}`:''}`);};

let current:import('playwright-core').Page|null=null;
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string,query='')=>{
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  await context.addInitScript(t=>{
    localStorage.setItem('cziu.token',t);
    // Keeps the game socket reachable, so a disconnect in the edge paths is a real closed socket.
    const kept:WebSocket[]=[];(window as unknown as {__sockets:WebSocket[]}).__sockets=kept;
    window.WebSocket=new Proxy(window.WebSocket,{construct(Real,args:[string,string?]){const socket=new Real(...args);if(String(args[0]).includes('/campus/ws'))kept.push(socket);return socket;}});
  },token);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(`${BASE}/${query}`);
  await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);
  await pause(1500);
  current=page;
  return {context,page};
};
type Page=Awaited<ReturnType<typeof open>>['page'];
const hook=(page:Page,code:string)=>page.evaluate(code);
const pos=(page:Page)=>hook(page,'window.__cziu.state()') as Promise<{x:number;y:number}>;
const prompt=(page:Page)=>hook(page,'window.__cziu.prompt()') as Promise<string|null>;
const noteText=(page:Page)=>page.evaluate(()=>{const n=document.getElementById('note');return n&&!n.hidden?n.innerText:'';});
const popup=(page:Page)=>page.locator('.canteen-shift-popup');
const shot=async(page:Page,name:string)=>{await page.screenshot({path:join(shots,`${name}.png`)});};
/** E on a keyboard, the prompt button on a touch screen. */
const act=async(page:Page)=>{if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');await pause(250);};
const choose=async(page:Page,text:string)=>{const b=popup(page).getByRole('button',{name:text});if(touch)await b.tap();else await b.click();await pause(300);};
/** Scene, not HUD, and never under a popover: the left edge on a wide screen, the right edge above the player on a phone. */
const tapOutside=async(page:Page)=>{const x=touch?viewport.width-8:40,y=touch?230:viewport.height/2;if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);};
const clearOfPlayer=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const r=document.querySelector('.canteen-shift-popup')!.getBoundingClientRect(),v=(window as unknown as {__cziu:{canteenShift():{me:{x:number;y:number};head:{x:number;y:number}}}}).__cziu.canteenShift();return{l:r.left,r:r.right,t:r.top,b:r.bottom,x:v.me.x,y:v.me.y,headY:v.head.y};});
  const half=(m.y-m.headY)/3;
  assert(m.r<=m.x-half||m.l>=m.x+half||m.t>=m.y||m.b<=m.headY,`${label}: popover covers the player: ${JSON.stringify(m)}`);
};
const noOverflow=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const p=document.querySelector('.canteen-shift-popup');const r=p?.getBoundingClientRect();return{doc:document.documentElement.scrollWidth,win:innerWidth,winH:innerHeight,left:r?.left??0,right:r?.right??0,top:r?.top??0,bottom:r?.bottom??0,inner:p?p.scrollWidth-p.clientWidth:0,scroll:p?p.scrollHeight-p.clientHeight:0};});
  assert(m.doc<=m.win,`${label}: page overflows ${m.doc}>${m.win}`);
  assert(m.left>=0&&m.right<=m.win,`${label}: popup leaves the screen ${m.left}..${m.right}`);
  assert(m.top>=0&&m.bottom<=m.winH,`${label}: popup leaves the screen vertically ${m.top}..${m.bottom}`);
  assert(m.inner<=0,`${label}: popup scrolls sideways`);
  if(touch&&m.right>m.left){
    const stick=await page.locator('#stick').boundingBox();assert(stick,'touch joystick exists');
    assert(m.right<=stick.x||m.left>=stick.x+stick.width||m.bottom<=stick.y||m.top>=stick.y+stick.height,`${label}: popup overlaps joystick`);
  }
  return m;
};
/** Walks with the normal movement input along a floor route, so collision and the server's checks both apply. */
const walk=async(page:Page,place:CanteenShiftPlace,kind:CanteenStationKind,index=0)=>{
  const fl=interiors.get(place)!.floor(0),target=canteenStation(place,kind,index),from=await pos(page);
  const route=floorRoute(fl,from,[{x:target.x,y:target.y}],.3);assert(route,`no route to ${kind}`);
  for(const [x,y] of route){
    const end=Date.now()+9000;
    for(;;){
      const p=await pos(page),dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);
      if(n<.3)break;
      assert(Date.now()<end,`stuck walking to ${kind} at ${p.x},${p.y}`);
      await hook(page,`window.__cziu.input(${dx/n},${dy/n},true)`);
      await pause(40);
    }
  }
  await hook(page,'window.__cziu.input(0,0)');
  await pause(200);
};
const enter=async(page:Page,place:CanteenShiftPlace='canteen1')=>{
  const d=interiors.get(place)!.plan.doors[0];
  // Students heading to a meal can stand at the door, and talking to them takes priority over the door: try it from
  // another side, then give them time to move on.
  const spots=[[d.x-1.2,d.y],[d.x+1.2,d.y],[d.x,d.y+1.2],[d.x,d.y-1.2]],end=Date.now()+30_000;
  for(let i=0;;i++){
    const [x,y]=spots[i%spots.length];
    await hook(page,`window.__cziu.teleport(${x},${y})`);await pause(700);
    const text=await prompt(page);if(/进入/.test(text??''))break;
    assert(Date.now()<end,`door prompt: ${text}`);
  }
  await act(page);await pause(600);
};
const serveRound=async(page:Page,place:CanteenShiftPlace,mistakes=false)=>{
  const acct=who.acct;
  assert.match(await prompt(page)??'',/切配/);
  await act(page);await pause(2700);
  await popup(page).waitFor({timeout:3000});
  const row=shiftRow(acct)!;assert.equal(row.step,'plate');
  await noOverflow(page,`plate round ${row.round}`);await clearOfPlayer(page,'plate');
  await shot(page,`plate-round-${row.round}`);
  const text=await popup(page).innerText(),side=/餐票：(\S+)/.exec(text)![1],window=/送(\S+窗)/.exec(text)![1];
  if(mistakes){
    await choose(page,side==='米饭'?'馒头':'米饭');
    assert.equal(shiftRow(acct)!.mistakes,1);assert.match(await noteText(page),/配错了/);
    await shot(page,'plate-wrong');
  }
  await choose(page,side);
  assert.equal(shiftRow(acct)!.step,'serve');assert.equal(await popup(page).count(),0,'plate popover closes');
  const right=window==='一号窗'?0:1;
  if(mistakes){
    await walk(page,place,'window',right===0?1:0);
    await act(page);
    assert.equal(shiftRow(acct)!.mistakes,2);assert.match(await noteText(page),/送错了/);
    await shot(page,'serve-wrong-window');
  }
  await walk(page,place,'window',right);
  assert.match(await prompt(page)??'',new RegExp(window));
  await shot(page,`serve-round-${row.round}`);
  await act(page);
};

const flow=async()=>{
  const {page,context}=await open(who.token);
  await enter(page);
  await walk(page,'canteen1','board');
  assert.match(await prompt(page)??'',/缺货看板/);
  await shot(page,'01-board-prop');pass('walks through a door to the board; the prompt names it');

  await act(page);await popup(page).waitFor();const board=await noOverflow(page,'board');await clearOfPlayer(page,'board');
  await shot(page,'02-board-popup');pass('board popover fits the screen',`${viewport.width}x${viewport.height} popup ${Math.round(board.right-board.left)}x${Math.round(board.bottom-board.top)} innerScroll ${board.scroll}`);
  assert((await popup(page).innerText()).includes('自产补货'));assert((await popup(page).innerText()).includes('备用供货'));assert((await popup(page).innerText()).includes('换做帮厨'));
  pass('all three choices are offered with current crops');

  if(!touch){await page.keyboard.press('Escape');await pause(100);assert.equal(await popup(page).count(),0);await act(page);await popup(page).waitFor();pass('Esc closes the popover and E reopens it');}
  await hook(page,'window.__cziu.input(1,0)');await pause(250);await hook(page,'window.__cziu.input(0,0)');await pause(120);
  assert.equal(await popup(page).count(),0,'moving closes');pass('moving closes the popover without freezing the player');
  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();
  await tapOutside(page);await pause(120);assert.equal(await popup(page).count(),0,'outside click closes');
  assert.equal(await page.evaluate(()=>document.getElementById('card')!.hidden),true,'the tap that closes the popover opens nothing else');pass('tapping elsewhere closes the popover and does nothing else');
  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();

  const before=wallet(who.acct);
  await choose(page,'自产补货');
  assert.equal(shiftRow(who.acct)?.phase,'open');assert.deepEqual(wallet(who.acct).bag,before.bag);assert.equal(await popup(page).count(),0);
  await shot(page,'03-accepted');pass('accepting from the scene creates the shift and takes nothing');

  await walk(page,'canteen1','prep');assert.match(await prompt(page)??'',/备料台/);await shot(page,'04-prep');
  await act(page);
  assert.equal(shiftRow(who.acct)?.phase,'prepped');const reserved=JSON.parse(String(shiftRow(who.acct)!.reserved)) as Record<string,number>;assert(Object.keys(reserved).length>0);
  await shot(page,'05-prepped');pass('real items reach the prep table and the server takes them',JSON.stringify(reserved));

  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();await shot(page,'06-status-prepped');
  assert((await popup(page).innerText()).includes('取消班次'));await clearOfPlayer(page,'status');await tapOutside(page);await pause(120);

  await walk(page,'canteen1','bench');assert.match(await prompt(page)??'',/开班/);await shot(page,'07-bench');
  const coins=wallet(who.acct).coins;await act(page);
  const row=shiftRow(who.acct)!;assert.equal(row.phase,'working');assert(wallet(who.acct).coins>coins);
  await pause(120);await shot(page,'08-started');pass('opening the shift settles procurement exactly once',`+${wallet(who.acct).coins-coins} 币`);

  if(mode==='desktop'){
    await act(page);await pause(600);await shot(page,'09-chopping');
    await hook(page,'window.__cziu.input(-1,0)');await pause(1100);await hook(page,'window.__cziu.input(0,0)');await pause(200);
    assert.match(await noteText(page),/切配中断/);assert.equal(shiftRow(who.acct)!.step,'cut');
    await shot(page,'10-chop-interrupted');pass('leaving the bench interrupts chopping with a reason and keeps progress');
    await walk(page,'canteen1','bench');
  }

  await serveRound(page,'canteen1',mode==='desktop');
  assert.equal(shiftRow(who.acct)!.round,2);pass('round one served at the ticket window after any wrong choices');

  if(mode==='desktop'){
    await page.reload();await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await pause(1500);
    assert.equal(shiftRow(who.acct)!.round,2);await enter(page);pass('a reload resumes the same shift after walking back in');
  }
  await walk(page,'canteen1','bench');
  await serveRound(page,'canteen1');await walk(page,'canteen1','bench');
  const pay=wallet(who.acct).coins;await serveRound(page,'canteen1');await pause(200);
  assert.equal(shiftRow(who.acct),undefined);const done=lastDone(who.acct)!;assert.equal(done.status,'done');assert(wallet(who.acct).coins>pay);
  await shot(page,'11-finished');pass('the last window finishes the shift and pays the wage',`score ${done.score} +${wallet(who.acct).coins-pay} 币`);

  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();await noOverflow(page,'board after one shift');await shot(page,'12-board-second');
  await choose(page,'备用供货');assert.equal(shiftRow(who.acct)?.path,'backup');
  await walk(page,'canteen1','prep');assert.match(await prompt(page)??'',/拆包/);const bag=wallet(who.acct).bag;await act(page);
  assert.equal(shiftRow(who.acct)?.phase,'unpacking');assert.deepEqual(wallet(who.acct).bag,bag);await pause(1200);await shot(page,'13-unpacking');
  assert.match(await prompt(page)??'',/拆包核对中/);pass('backup supply starts unpacking and creates no item');
  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();await noOverflow(page,'board while unpacking');await shot(page,'14-status-unpacking');
  await choose(page,'取消班次');assert.equal(shiftRow(who.acct),undefined);assert.deepEqual(wallet(who.acct).bag,bag);
  await shot(page,'15-cancelled');pass('cancelling leaves nothing behind');
  await context.close();

  if(mode==='desktop'){
    const poor=await open(accounts.poor.token);await enter(poor.page);await walk(poor.page,'canteen1','board');await act(poor.page);await popup(poor.page).waitFor();
    await shot(poor.page,'20-poor-board');await choose(poor.page,'自产补货');
    await walk(poor.page,'canteen1','prep');const empty=wallet(accounts.poor.acct);await act(poor.page);
    assert.match(await noteText(poor.page),/材料还差/);assert.deepEqual(wallet(accounts.poor.acct),empty);assert.equal(shiftRow(accounts.poor.acct)?.phase,'open');
    await shot(poor.page,'21-missing-materials');pass('missing materials name the shortfall and take nothing');
    const before=await prompt(poor.page);
    await walk(poor.page,'canteen1','window',1);assert.notEqual(await prompt(poor.page),before);
    await poor.context.close();

    const night=await open(accounts.desk.token,'?time=21:30');await enter(night.page);await walk(night.page,'canteen1','board');await act(night.page);await popup(night.page).waitFor();await choose(night.page,'备用供货');await shot(night.page,'30-night-board');
    await night.context.close();
    pass('night scene captured for legibility review');
  }
};

type Inspect={popup:string|null;chopping:boolean;place:string|null;ticket:string|null};
const inspect=(page:Page)=>hook(page,'window.__cziu.canteenShift()') as Promise<Inspect>;
const net=(page:Page)=>hook(page,'window.__cziu.net()') as Promise<{status:string;line:number}>;
const self=(page:Page)=>hook(page,'window.__cziu.self()?.acct??null') as Promise<number|null>;
const raw=(page:Page,fields:Record<string,unknown>)=>page.evaluate(m=>(window as unknown as {__cziu:{send(m:unknown):void}}).__cziu.send(m),fields);
const op=(page:Page,fields:Record<string,unknown>)=>raw(page,{t:'canteenShift',rid:`edge-${Date.now()}-${Math.random()}`,...fields});
const until=async(what:string,test:()=>Promise<unknown>,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(60);}};
const leave=async(page:Page,place:CanteenShiftPlace)=>{const d=interiors.get(place)!.plan.doors[0];await hook(page,`window.__cziu.teleport(${d.x-1.2},${d.y})`);await pause(700);};
const openBoard=async(page:Page,place:CanteenShiftPlace)=>{await walk(page,place,'board');await act(page);await popup(page).waitFor();};
const accept=async(page:Page,place:CanteenShiftPlace,path:string)=>{await openBoard(page,place);await choose(page,path);};
const logout=async(page:Page)=>{
  await page.locator('#tb-more').click();await page.locator('#more-login').click();await page.locator('#login-out').click();
  await until('signed out',async()=>await self(page)===null);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};
const login=async(page:Page,who:{acct:number;user:string;pass:string})=>{
  if(await page.evaluate(()=>document.getElementById('login')!.hidden))await page.evaluate(()=>document.getElementById('more-login')!.click());
  await page.locator('#login-user').fill(who.user);await page.locator('#login-pass').fill(who.pass);await page.locator('#login-go').click();
  await until('signed in',async()=>await self(page)===who.acct);await pause(400);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};

/** The paths around the main flow: the other canteen, the real unpack wait, leaving by every door and the daily caps. */
const edges=async()=>{
  const acct=who.acct,{page,context}=await open(who.token);
  await enter(page,'canteen2');await walk(page,'canteen2','board');assert.match(await prompt(page)??'',/缺货看板/);await shot(page,'c2-01-board-prop');
  await act(page);await popup(page).waitFor();await noOverflow(page,'canteen2 board');await clearOfPlayer(page,'canteen2 board');await shot(page,'c2-02-board-popup');
  const bag=wallet(acct).bag;await choose(page,'备用供货');assert.equal(shiftRow(acct)?.place,'canteen2');
  await walk(page,'canteen2','prep');assert.match(await prompt(page)??'',/拆包/);await shot(page,'c2-03-crate');
  await act(page);const unpacked=Date.now();assert.equal(shiftRow(acct)?.phase,'unpacking');await pause(500);await shot(page,'c2-04-unpacking');
  await walk(page,'canteen2','bench');await shot(page,'c2-05-bench-waiting');
  await op(page,{op:'start'});await until('early start refused',async()=>/还在拆包/.test(await noteText(page)));assert.equal(shiftRow(acct)?.phase,'unpacking');
  await until('unpack finishes',async()=>/开班/.test(await prompt(page)??''),22_000);
  const waited=Date.now()-unpacked;assert(waited>=19_000,`unpack took only ${waited} ms`);
  pass('canteen two: the real unpack wait holds and an early start is refused',`${Math.round(waited/100)/10} 秒`);
  await act(page);assert.equal(shiftRow(acct)?.phase,'working');await pause(120);
  for(const round of [1,2,3]){await serveRound(page,'canteen2');await pause(200);if(round<3){assert.equal(shiftRow(acct)?.round,round+1);await walk(page,'canteen2','bench');}}
  assert.equal(shiftRow(acct),undefined);assert.equal(lastDone(acct)?.place,'canteen2');assert.deepEqual(wallet(acct).bag,bag);await shot(page,'c2-06-finished');
  pass('canteen two: every prop works and backup supply leaves the bag untouched',`score ${lastDone(acct)?.score}`);

  await enter(page);await accept(page,'canteen1','备用供货');assert.equal(shiftRow(acct)?.place,'canteen1');
  await leave(page,'canteen1');
  const track=page.locator('.task-track').filter({hasText:'食堂班次'}).first();await track.waitFor({timeout:5000});await track.click();await popup(page).waitFor({timeout:1000});await pause(400);
  assert.equal(await popup(page).count(),1,'the tracker row keeps the status open');assert((await popup(page).innerText()).includes('取消班次'));
  await noOverflow(page,'status outdoors');await clearOfPlayer(page,'status outdoors');await shot(page,'e-01-tracker-status-outdoors');
  await page.keyboard.press('Escape');await pause(120);assert.equal(await popup(page).count(),0);
  pass('the tracker row opens the status outdoors and Esc closes it');
  await page.locator('.task-tracker-head button').first().click();
  const entry=page.locator('.task-entry').filter({hasText:'食堂班次'}).getByRole('button',{name:'查看任务'});await entry.waitFor();await entry.click();await pause(400);
  assert.equal(await popup(page).count(),1,'the task panel hands over to the status');await shot(page,'e-02-panel-status');
  await choose(page,'取消班次');assert.equal(shiftRow(acct),undefined);assert.deepEqual(wallet(acct).bag,bag);
  await until('tracker row gone',async()=>await track.count()===0);await shot(page,'e-03-cancelled-outdoors');
  pass('the task panel opens the status and cancelling there clears the shift and the tracker');

  await enter(page);await accept(page,'canteen1','备用供货');
  await enter(page,'canteen2');await walk(page,'canteen2','board');await act(page);await popup(page).waitFor();
  const away=await popup(page).innerText();assert.match(away,/班次在第一食堂/);assert(!away.includes('改用'),'nothing to change from the wrong canteen');await shot(page,'e-04-other-canteen');
  await page.keyboard.press('Escape');await pause(120);
  await walk(page,'canteen2','prep');assert(!/拆包|备料/.test(await prompt(page)??''),'no station prompt in the wrong canteen');
  await op(page,{op:'prep'});await until('wrong canteen refused',async()=>(await noteText(page)).length>0);assert.equal(shiftRow(acct)?.phase,'open');
  pass('another canteen names where the shift is and offers no station',await noteText(page));

  await enter(page);await walk(page,'canteen1','prep');await act(page);assert.equal(shiftRow(acct)?.phase,'unpacking');
  const seat=(await hook(page,'window.__cziu.seats(60)') as {x:number;y:number}[])[0];assert(seat,'the canteen has seats');
  const near=interiors.get('canteen1')!.floor(0).nearestFree(seat.x,seat.y,.3);assert(near,'a free spot beside the seat');
  const route=floorRoute(interiors.get('canteen1')!.floor(0),await pos(page),[near],.3);assert(route,'route to the seat');
  for(const [x,y] of route){const end=Date.now()+9000;for(;;){const p=await pos(page),dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);if(n<.3)break;assert(Date.now()<end,'stuck on the way to the seat');await hook(page,`window.__cziu.input(${dx/n},${dy/n},true)`);await pause(40);}}
  await hook(page,'window.__cziu.input(0,0)');await pause(200);
  const sat=await hook(page,'window.__cziu.space()') as {sitting:boolean};assert.equal(sat.sitting,true,'the player sits down');await pause(300);
  assert(!/拆包|开班|备料/.test(await prompt(page)??''),'no station prompt while seated');assert.equal((await inspect(page)).popup,null);
  await op(page,{op:'prep'});await until('seated refused',async()=>/先站起来/.test(await noteText(page)));assert.equal(shiftRow(acct)?.phase,'unpacking');await shot(page,'e-05-seated');
  pass('sitting hides the stations and the server refuses a shift action until the player stands');

  await walk(page,'canteen1','bench');await until('unpack finishes',async()=>/开班/.test(await prompt(page)??''),22_000);
  await act(page);assert.equal(shiftRow(acct)?.phase,'working');await pause(120);
  await act(page);await until('chopping',async()=>(await inspect(page)).chopping);
  await raw(page,{t:'line',n:2});await until('line two',async()=>(await net(page)).line===2);await pause(200);
  let state=await inspect(page);assert.equal(state.chopping,false,'a line switch stops the chopping');assert.equal(shiftRow(acct)?.step,'cut');assert.equal(shiftRow(acct)?.round,1);
  assert.match(await prompt(page)??'',/切配/);await shot(page,'e-06-line-while-chopping');
  pass('a line switch stops chopping, keeps the shift and the bench still works');
  await act(page);await pause(2700);await popup(page).waitFor({timeout:3000});
  await raw(page,{t:'line',n:1});await until('line one',async()=>(await net(page)).line===1);await pause(200);
  assert.equal(await popup(page).count(),0,'a line switch closes the plate popover');assert.equal(shiftRow(acct)?.step,'plate');
  await act(page);await popup(page).waitFor({timeout:1000});
  pass('a line switch closes the popover and pressing E reopens it');

  await page.evaluate(()=>{const all=(window as unknown as {__sockets:WebSocket[]}).__sockets;all[all.length-1].close();});
  await until('offline',async()=>(await net(page)).status!=='online',3000);await pause(100);assert.equal(await popup(page).count(),0,'a disconnect closes the popover');await shot(page,'e-07-offline');
  await until('reconnected',async()=>(await net(page)).status==='online',20_000);await pause(600);
  assert.equal(shiftRow(acct)?.step,'plate');assert.match((await inspect(page)).ticket??'',/1\/3/);await shot(page,'e-08-reconnected');
  assert.match(await prompt(page)??'',/配主食/);
  await act(page);await popup(page).waitFor({timeout:1000});
  const plated=await popup(page).innerText(),ticket=/餐票：(\S+)/.exec(plated)![1],counter=/送(\S+窗)/.exec(plated)![1]==='一号窗'?0:1;
  await choose(page,ticket);assert.equal(shiftRow(acct)?.step,'serve','the server still sees the player at the bench');
  await walk(page,'canteen1','window',counter);await act(page);assert.equal(shiftRow(acct)?.round,2);
  pass('a real socket drop closes the popover and the shift carries on after the reconnect');

  await walk(page,'canteen1','bench');await serveRound(page,'canteen1');await walk(page,'canteen1','bench');await serveRound(page,'canteen1');await pause(200);
  assert.equal(shiftRow(acct),undefined);
  await walk(page,'canteen1','board');await act(page);await popup(page).waitFor();
  const capped=await popup(page).innerText();assert.match(capped,/已满 2 班/);assert(!capped.includes('备用供货')&&!capped.includes('自产补货'),'no way to accept past the cap');assert(capped.includes('换做帮厨'));await shot(page,'e-09-daily-cap');
  await op(page,{op:'accept',place:'canteen1',dish:'main',path:'backup'});await pause(300);assert.equal(shiftRow(acct),undefined);
  pass('after two shifts the board says so and the server refuses a third');
  await context.close();

  const leaver=accounts.leaver,quota=accounts.quota,out=await open(leaver.token);
  await enter(out.page);await accept(out.page,'canteen1','自产补货');await walk(out.page,'canteen1','prep');await act(out.page);await walk(out.page,'canteen1','bench');await act(out.page);await pause(120);
  await act(out.page);await until('chopping',async()=>(await inspect(out.page)).chopping);assert.match((await inspect(out.page)).ticket??'',/1\/3/);
  await logout(out.page);await pause(200);
  state=await inspect(out.page);assert.equal(state.chopping,false,'signing out stops the chopping');assert.equal(state.ticket,null,'no ticket on a guest');assert.equal(shiftRow(leaver.acct)?.step,'cut');await shot(out.page,'e-11-signed-out');
  pass('signing out stops chopping and hides the ticket; the shift stays on the account');
  if(!(await inspect(out.page)).place)await enter(out.page);
  await walk(out.page,'canteen1','board');assert.match(await prompt(out.page)??'',/缺货看板/);await act(out.page);await pause(200);
  assert.equal(await popup(out.page).count(),0);assert.equal(await out.page.evaluate(()=>document.getElementById('login')!.hidden),false,'a guest is sent to log in');await shot(out.page,'e-12-guest-board');
  pass('a guest at the board is asked to log in');
  await login(out.page,quota);state=await inspect(out.page);assert.equal(state.ticket,null,'another account sees no ticket');
  if(!(await inspect(out.page)).place)await enter(out.page);
  await walk(out.page,'canteen1','board');await act(out.page);await popup(out.page).waitFor();
  const full=await popup(out.page).innerText();assert.match(full,/每日委托的奖励已领完/);assert(!full.includes('自产补货'),'no own path past the quest quota');assert(full.includes('备用供货'));await noOverflow(out.page,'quota board');await shot(out.page,'e-13-quota-full');
  pass('another account sees no ticket, and with the quest quota used only the backup path is offered');
  await out.page.keyboard.press('Escape');await logout(out.page);await login(out.page,leaver);
  await until('ticket back',async()=>/1\/3/.test((await inspect(out.page)).ticket??''));assert.equal(shiftRow(leaver.acct)?.step,'cut');await shot(out.page,'e-14-signed-back-in');
  pass('signing back in restores the same shift and ticket');
  await out.context.close();
};

/** Both answers from the job: the server must run with SEM_CLOCK at the time named in this run's own SEM_CLOCK. */
const kitchen=async()=>{
  const meal=process.env.SEM_CLOCK==='12:10';
  const flashes=(page:Page)=>page.evaluate(()=>document.getElementById('flash')?.innerText??'');
  for(const place of ['canteen1','canteen2'] as const){
    const {page,context}=await open(place==='canteen1'?accounts.kitchen1.token:accounts.kitchen2.token);
    await enter(page,place);await openBoard(page,place);
    await choose(page,'换做帮厨');assert.equal(await popup(page).count(),0,'the board closes');
    if(meal){
      await page.locator('#job-game').waitFor({timeout:4000});await shot(page,`k-${place}-job-open`);
      await page.locator('#job-game .btn',{hasText:'下班'}).click();await until('job closed',async()=>await page.locator('#job-game').count()===0);
      pass(`${place}: at 12:10 换做帮厨 opens the existing sorting game`);
    }else{
      await until('kitchen refusal',async()=>/只在饭点招人/.test(await flashes(page)));assert.equal(await page.locator('#job-game').count(),0);await shot(page,`k-${place}-refused`);
      pass(`${place}: outside meal hours 换做帮厨 answers with the reason and opens nothing`,await flashes(page));
    }
    await context.close();
  }
};

/** Before opening a shift, cancellation must refund the exact reserved bag through the touch UI. */
const refund=async()=>{
  const who=mode==='refund390'?accounts.kitchen1:accounts.kitchen2,{page,context}=await open(who.token);
  await enter(page);await walk(page,'canteen1','board');
  const existing=shiftRow(who.acct);
  // A prior interrupted run may already have accepted this unpaid, unprepared shift.
  if(existing){assert(['open','prepped'].includes(String(existing.phase)));assert.equal(existing.path,'own');}
  else await accept(page,'canteen1','自产补货');
  await walk(page,'canteen1','prep');const start=wallet(who.acct);
  if(existing?.phase==='prepped'){for(const[id,n]of Object.entries(JSON.parse(String(existing.reserved)) as Record<string,number>))start.bag[id]=(start.bag[id]??0)+n;}
  else await act(page);
  assert.equal(shiftRow(who.acct)?.phase,'prepped');assert.notDeepEqual(wallet(who.acct).bag,start.bag);assert.equal(wallet(who.acct).coins,start.coins);
  pass('touch preparation reserves real materials and pays nothing before start');
  await openBoard(page,'canteen1');await noOverflow(page,'refund status');await clearOfPlayer(page,'refund status');await shot(page,'r-01-before-refund');
  await choose(page,'取消班次');assert.equal(shiftRow(who.acct),undefined);assert.deepEqual(wallet(who.acct),start,'cancelling before start returns the exact bag and no reward');
  assert.equal(await popup(page).count(),0);await shot(page,'r-02-refunded');
  pass('touch cancellation returns every reserved item and leaves coins and reputation unchanged');
  const hudBefore=await page.locator('#hud-left').evaluate(el=>getComputedStyle(el).visibility);
  await openBoard(page,'canteen1');await noOverflow(page,'touch movement');await clearOfPlayer(page,'touch movement');
  assert.equal(await page.locator('#hud-left').evaluate(el=>getComputedStyle(el).visibility),'hidden','large HUD is temporarily hidden');
  const stick=await page.locator('#stick').boundingBox(),pop=await popup(page).boundingBox();assert(stick&&pop,'touch joystick and popover are present');
  assert(pop.x+pop.width<=stick.x||pop.x>=stick.x+stick.width||pop.y+pop.height<=stick.y||pop.y>=stick.y+stick.height,'popover clears the entire joystick');
  const x=stick.x+stick.width/2,y=stick.y+stick.height/2;
  assert(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('#stick'),[x,y]),'joystick remains the touch hit target while the popover is open');
  await shot(page,'r-03-clear-joystick');
  const from=await pos(page),cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x,y:y+28}]});await pause(320);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(150);
  const after=await pos(page);assert(Math.hypot(after.x-from.x,after.y-from.y)>.2,'real touch on the DOM joystick moves the player');
  assert.equal(await popup(page).count(),0,'dragging the joystick closes the popover without a separate close tap');
  assert.equal(await page.locator('#hud-left').evaluate(el=>getComputedStyle(el).visibility),hudBefore,'HUD visibility is restored');
  await shot(page,'r-04-touch-moved');pass('CDP touch drags the unobstructed joystick, moves, closes the popover and restores the HUD');
  await cdp.detach();await context.close();
};

try{
  await (mode==='edges'?edges():mode==='kitchen'?kitchen():mode.startsWith('refund')?refund():flow());
  writeFileSync(join(evidence,`flow-${mode}.json`),JSON.stringify({mode,viewport,touchEmulated:touch,passed:results,pageErrors:errors},null,2),'utf8');
  assert.deepEqual(errors,[],'no uncaught page errors');
  console.log(`${results.length} steps passed on ${mode}`);
}catch(error){
  if(current&&!current.isClosed()){
    await shot(current,'fail');
    console.log('FAIL state',JSON.stringify(await current.evaluate(()=>({prompt:(window as unknown as {__cziu:{prompt():string|null}}).__cziu.prompt(),card:document.querySelector('#card:not([hidden])')?.textContent?.slice(0,80)??null,note:document.getElementById('note')?.innerText??null}))));
  }
  throw error;
}finally{
  await browser.close();db.close();
}
