/**
 * C3/S04 browser flow against an isolated preview: the recipe card in 丰收加工坊, the real walk to the prep bench, keys,
 * mouse holds or emulated touch on the popover, and the database read back independently of the client.
 * Touch is emulated; this is not a physical phone.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/farm-cooking-flow.mts desktop|390|320|edges
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {FARM_COOK_STATION as STATION,ITEM_BY_ID,farmCookInput,farmCookRecipe,farmCookOrder,farmCookMethod,farmInputPlan} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),mode=process.argv[2]??'desktop',evidenceTag=process.env.EVIDENCE_TAG??mode;
if(!/^[a-z0-9-]+$/.test(evidenceTag))throw Error('EVIDENCE_TAG must be a simple file label');
const shots=join(OUT,'shots',evidenceTag);
mkdirSync(shots,{recursive:true});
type Account={acct:number;token:string;user:string;pass:string;bag:Record<string,number>};
const accounts=JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')) as Record<string,Account>;
const dbName=process.env.DB_NAME??'test.db';if(!/^[a-zA-Z0-9_-]+\.db$/.test(dbName))throw Error('DB_NAME must name a database inside OUT');
const file=join(OUT,dbName),db=new DatabaseSync(file,{readOnly:true});
const touch=mode.includes('390')||mode.includes('320'),viewport=mode.includes('390')?{width:390,height:844}:mode.includes('320')?{width:320,height:568}:{width:1280,height:800};
const who=mode.startsWith('joystick')||mode.startsWith('catalogue')?accounts[mode]:mode==='390'?accounts.phone390:mode==='320'?accounts.phone320:mode==='edges'?accounts.edge:accounts.desk;
const RICE=farmCookRecipe('pineapple_rice')!,SALAD=farmCookRecipe('salad')!,STATION_REACH=2.0;
const results:{name:string;detail?:string}[]=[],errors:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(what:string,test:()=>unknown,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(40);}};
const pass=(name:string,detail?:string)=>{results.push({name,detail});console.log(`PASS ${name}${detail?` — ${detail}`:''}`);};
const bag=(acct:number)=>JSON.parse((db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const potRow=(acct:number)=>db.prepare('select id,recipe,batch,attempt,step,picked,mistakes from farm_cook_sessions where acct=?').get(acct) as {id:string;recipe:string;batch:number;attempt:number;step:string;picked:string;mistakes:number}|undefined;
const rounds=(acct:number,recipe:string)=>(db.prepare('select rounds from farm_cook_mastery where acct=? and recipe=?').get(acct,recipe) as {rounds:number}|undefined)?.rounds??0;
const less=(a:Record<string,number>,b:Record<string,number>)=>{const out={...a};for(const[id,n]of Object.entries(b))out[id]=(out[id]??0)-n;return Object.fromEntries(Object.entries(out).filter(([,n])=>n!==0));};
const plus=(a:Record<string,number>,id:string,n:number)=>({...a,[id]:(a[id]??0)+n});
const clean=(a:Record<string,number>)=>Object.fromEntries(Object.entries(a).filter(([,n])=>n>0));

let current:import('playwright-core').Page|null=null;
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string|null,query='')=>{
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  await context.addInitScript(t=>{
    if(t)localStorage.setItem('cziu.token',t);else localStorage.removeItem('cziu.token');
    const kept:WebSocket[]=[],sent:string[]=[],host=window as unknown as {__sockets:WebSocket[];__sent:string[]};host.__sockets=kept;host.__sent=sent;
    const realSend=WebSocket.prototype.send;WebSocket.prototype.send=function(data){if(typeof data==='string')sent.push(data);return realSend.call(this,data);};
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
type Locator=ReturnType<Page['locator']>;
type CookView={open:boolean;pot:{id:string;step:string;attempt:number;picked:string[];mistakes:number;batch:number;stepAt:number}|null;choosing:string|null;pending:boolean;walking:boolean;holding:boolean;offset:number;
  zone:{from:number;to:number}|null;sweep:number|null;fillMs:number|null;vessel:string|null;depth:number;bread:boolean;flying:number;puffs:number;
  me:{x:number;y:number}|null;head:{x:number;y:number}|null;potAt:{x:number;y:number}|null};
const hook=(page:Page,code:string)=>page.evaluate(code);
const pos=(page:Page)=>hook(page,'window.__cziu.state()') as Promise<{x:number;y:number}>;
const prompt=(page:Page)=>hook(page,'window.__cziu.prompt()') as Promise<string|null>;
const cook=(page:Page)=>hook(page,'window.__cziu.farmCook()') as Promise<CookView>;
const said=(page:Page)=>page.evaluate(()=>['note','flash'].map(id=>document.getElementById(id)?.innerText??'').join(' '));
const raw=(page:Page,message:Record<string,unknown>)=>page.evaluate(m=>(window as unknown as {__cziu:{send(m:unknown):void}}).__cziu.send(m),message);
const frames=(page:Page,text:string)=>page.evaluate(wanted=>(window as unknown as {__sent:string[]}).__sent.filter(s=>s.includes(wanted)),text);
const net=(page:Page)=>hook(page,'window.__cziu.net()') as Promise<{status:string;line:number}>;
const self=(page:Page)=>hook(page,'window.__cziu.self()?.acct??null') as Promise<number|null>;
const popup=(page:Page)=>page.locator('.farm-cook-popup');
const shot=async(page:Page,name:string)=>{await page.screenshot({path:join(shots,`${name}.png`)});};
/** Around the pot and the player, worked out from the popover's own anchor so it follows the camera. */
const crop=async(page:Page,name:string)=>{
  const c=(await cook(page)).potAt??{x:viewport.width/2,y:viewport.height/2},w=Math.min(420,viewport.width),h=Math.min(320,viewport.height);
  await page.screenshot({path:join(shots,`${name}.png`),clip:{x:Math.max(0,Math.min(viewport.width-w,c.x-w/2)),y:Math.max(0,Math.min(viewport.height-h,c.y-h/2)),width:w,height:h}});
};
const press=async(target:Locator)=>{if(touch)await target.tap();else await target.click();await pause(200);};
const act=async(page:Page)=>{if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');await pause(250);};
const tapAt=async(page:Page,x:number,y:number)=>{if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);};
const tapOutside=async(page:Page)=>{await tapAt(page,touch?viewport.width-8:40,touch?230:viewport.height/2);await pause(150);};
const walkTo=async(page:Page,x:number,y:number)=>{
  const end=Date.now()+12_000;
  for(;;){
    const p=await pos(page),dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);
    if(n<.25)break;
    assert(Date.now()<end,`stuck walking to ${x},${y} at ${p.x},${p.y}`);
    await hook(page,`window.__cziu.input(${dx/n},${dy/n},false)`);await pause(40);
  }
  await hook(page,'window.__cziu.input(0,0)');await pause(200);
};
/** In through the workshop's south door on foot, to the counter where 许阿姨's recipe card opens. */
const toCounter=async(page:Page)=>{await hook(page,'window.__cziu.teleport(499,131)');await pause(600);await walkTo(page,499,123);};
const noOverflow=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const p=document.querySelector('.farm-cook-popup');const r=p?.getBoundingClientRect();return{doc:document.documentElement.scrollWidth,win:innerWidth,winH:innerHeight,left:r?.left??0,right:r?.right??0,top:r?.top??0,bottom:r?.bottom??0,inner:p?p.scrollWidth-p.clientWidth:0,scroll:p?p.scrollHeight-p.clientHeight:0};});
  assert(m.doc<=m.win,`${label}: page overflows ${m.doc}>${m.win}`);
  assert(m.left>=0&&m.right<=m.win,`${label}: popup leaves the screen ${m.left}..${m.right}`);
  assert(m.top>=0&&m.bottom<=m.winH,`${label}: popup leaves the screen vertically ${m.top}..${m.bottom}`);
  assert(m.inner<=0,`${label}: popup scrolls sideways`);assert(m.scroll<=0,`${label}: popup scrolls inside (${m.scroll}px)`);
  return m;
};
/** The popover must not sit on the player: beside, above or below the sprite. */
const clearOfPlayer=async(page:Page,label:string)=>{
  const v=await cook(page);assert(v.me&&v.head);
  const r=await page.evaluate(()=>{const b=document.querySelector('.farm-cook-popup')!.getBoundingClientRect();return{l:b.left,r:b.right,t:b.top,b:b.bottom};});
  const m={...r,x:v.me.x,y:v.me.y,headY:v.head.y};
  const half=(m.y-m.headY)/3;
  assert(m.r<=m.x-half||m.l>=m.x+half||m.t>=m.y||m.b<=m.headY,`${label}: popover covers the player: ${JSON.stringify(m)}`);
};
const openRecipe=async(page:Page,title:string)=>{
  await act(page);const card=page.locator('#card');await card.waitFor();
  await press(card.locator('.farm-catalogue-item').filter({hasText:title}).first());
  await card.getByRole('button',{name:'上灶'}).waitFor();return card;
};
/** The card's 上灶: the card closes, the player walks to the bench, and the popover opens there. */
const stove=async(page:Page,card:Locator)=>{
  await press(card.getByRole('button',{name:'上灶'}));await card.waitFor({state:'hidden'});
  await popup(page).waitFor({timeout:15_000});await pause(300);
};
const waitStep=async(page:Page,step:string)=>until(`step ${step}`,async()=>(await cook(page)).pot?.step===step);
const chip=(page:Page,id:string)=>popup(page).locator('.farm-cook-item').filter({hasText:ITEM_BY_ID[id]?.name??id});
const pick=async(page:Page,id:string)=>{const before=(await cook(page)).pot!.picked.length;await press(chip(page,id));await until(`${id} in the pot`,async()=>(await cook(page)).pot?.picked.length===before+1||(await cook(page)).pot?.step!=='order');};
/** The local clock time at which the needle is at `at` (0..1) on a forward pass, at least `lead` ms from now. */
const needleTime=async(page:Page,at:number,lead=150)=>{
  const v=await cook(page);assert(v.pot&&v.sweep);
  const now=await page.evaluate(()=>Date.now()),start=v.pot.stepAt-v.offset;
  let t=start+at*v.sweep;while(t<now+lead)t+=2*v.sweep;
  assert(t-start<4*v.sweep,'still inside the four passes');return t;
};
// A string, not a function: tsx names inner functions with a helper the page does not have.
const waitUntilLocal=(page:Page,t:number)=>page.evaluate(`new Promise(yes=>{const tick=()=>Date.now()>=${Math.round(t)}?yes(0):requestAnimationFrame(tick);tick();})`);
const barCentre=async(page:Page,sel:string)=>{const b=(await popup(page).locator(sel).boundingBox())!;return{x:b.x+b.width/2,y:b.y+b.height/2};};
const vesselCentre=async(page:Page)=>{const at=(await cook(page)).potAt!,zoom=await hook(page,'__cziu.state().zoom') as number;return{x:at.x,y:at.y-11*zoom};};
/** Heat: E on a keyboard, a tap on the bar on a touch screen, at needle position `at`. */
const heatAt=async(page:Page,at:number)=>{
  const bar=touch?await vesselCentre(page):null,t=await needleTime(page,at);
  await waitUntilLocal(page,t);
  if(bar)await page.touchscreen.tap(bar.x,bar.y);else await page.keyboard.press('e');
};
const heatHit=async(page:Page)=>{const z=(await cook(page)).zone!;await heatAt(page,(z.from+z.to)/2);};
/** Plate: a mouse hold, E held, or a touch held on the button, for `ms`. */
const holdPlate=async(page:Page,ms:number,how:'mouse'|'key'|'touch'=touch?'touch':'mouse')=>{
  const b=how==='touch'?await vesselCentre(page):await barCentre(page,'.farm-cook-go.hold');
  if(how==='key'){await page.keyboard.down('e');await pause(ms);await page.keyboard.up('e');return;}
  if(how==='mouse'){await page.mouse.move(b.x,b.y);await page.mouse.down();await pause(ms);await page.mouse.up();return;}
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x,y:b.y}]});await pause(ms);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
};
const plateMs=async(page:Page,fill?:number)=>{const v=await cook(page);const z=v.zone!;return Math.round((fill??(z.from+z.to)/2)*v.fillMs!);};
const logout=async(page:Page)=>{
  await page.locator('#tb-more').click();await page.locator('#more-login').click();await page.locator('#login-out').click();
  await until('signed out',async()=>await self(page)===null);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};
const login=async(page:Page,acc:Account)=>{
  if(await page.evaluate(()=>document.getElementById('login')!.hidden))await page.evaluate(()=>document.getElementById('more-login')!.click());
  await page.locator('#login-user').fill(acc.user);await page.locator('#login-pass').fill(acc.pass);await page.locator('#login-go').click();
  await until('signed in',async()=>await self(page)===acc.acct);await pause(400);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};

const flow=async()=>{
  const {page}=await open(who.token);
  await toCounter(page);assert.match(await prompt(page)??'',/丰收加工坊 · 料理加工/);
  const card=await openRecipe(page,'菠萝菜饭');const text=await card.innerText();
  assert(text.includes('快速制作')&&text.includes('上灶'),text);assert.match(text,/零失误多 1 份/);await shot(page,'01-card');
  pass('at the counter the recipe card offers 上灶 beside 快速制作');

  const start=bag(who.acct),from=await pos(page);await stove(page,card);await waitStep(page,'order');
  const at=await pos(page),v=await cook(page);
  assert(Math.hypot(at.x-STATION.x,at.y-STATION.y)<=STATION_REACH,`stands at the bench ${at.x},${at.y}`);assert(Math.hypot(at.x-from.x,at.y-from.y)>1.5,'the player walked there');
  assert.equal(v.pot?.step,'order');assert.equal(v.vessel,'fry');assert.deepEqual(bag(who.acct),start,'lighting the stove takes nothing');assert.equal(potRow(who.acct)?.recipe,RICE.id);
  assert.equal(await prompt(page),null,'the prompt steps aside');
  const box=await noOverflow(page,'order');if(!touch)await clearOfPlayer(page,'order');await shot(page,'02-order');await crop(page,'02-crop');
  pass('上灶 closes the card, walks the player to the bench and opens the pot there with nothing taken',`${Math.round(box.right-box.left)}x${Math.round(box.bottom-box.top)}`);

  const acted=(await frames(page,'"t":"act"')).length;
  await press(chip(page,'crop_pineapple'));await until('wrong order refused',async()=>/顺序不对/.test(await said(page)));
  assert.equal(potRow(who.acct)?.mistakes,1);assert.deepEqual(JSON.parse(potRow(who.acct)!.picked),[]);await shot(page,'03-wrong-order');
  pass('pineapple before the oil is refused with the reason and counted as a mistake');

  await press(chip(page,'farm_oil'));await until('the oil flies into the pot',async()=>(await cook(page)).flying>0,1500);await until('oil in',async()=>(await cook(page)).pot?.picked.length===1);
  await pick(page,'farm_rice');await pick(page,'crop_pineapple');await waitStep(page,'heat');
  if(touch){const before=await cook(page),p=await vesselCentre(page),cdp=await page.context().newCDPSession(page),sent=(await frames(page,'"op":"heat"')).length;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:1}]});await pause(40);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await cdp.detach();
    const after=await cook(page);assert(after.open&&after.pot?.id===before.pot?.id&&after.pot?.step==='heat');assert.equal((await frames(page,'"op":"heat"')).length,sent);pass('cancelled actual scene-pot touch preserves the cooking step and sends no heat action');}
  assert((await frames(page,'"t":"act"')).length>acted,'the character works the pot');assert.deepEqual(bag(who.acct),start);
  await pause(300);await crop(page,'04-heat');await shot(page,'04-heat-full');
  pass('oil, rice, pineapple go in; the heat bar comes up and the bag is still untouched');

  await heatHit(page);await waitStep(page,'plate');await crop(page,'05-plate');
  await holdPlate(page,await plateMs(page));
  await until('plated',()=>!potRow(who.acct));await until('result shown',async()=>/做好了菠萝菜饭×2/.test(await popup(page).innerText()));
  let now=bag(who.acct);assert.deepEqual(clean(now),clean(plus(less(start,farmCookInput(RICE,1)),RICE.output,RICE.count)));assert.equal(rounds(who.acct,RICE.id),1);
  assert.match(await popup(page).innerText(),/评良/);await shot(page,'06-done');
  pass('a hit, then a hold to the line: the recipe moves in one go, graded 良 for the earlier mistake','菠萝菜饭×2');

  await press(popup(page).locator('.farm-cook-batch').first());await waitStep(page,'order');
  for(const id of ['farm_oil','farm_rice','crop_pineapple'])await pick(page,id);await waitStep(page,'heat');
  await heatHit(page);await waitStep(page,'plate');await holdPlate(page,await plateMs(page),touch?'touch':'key');
  await until('second plate',()=>!potRow(who.acct));await until('flawless result',async()=>/做好了菠萝菜饭×3/.test(await popup(page).innerText()));
  now=bag(who.acct);assert.equal(now[RICE.output],RICE.count*2+1);assert.match(await popup(page).innerText(),/评优，多出 1 份/);await shot(page,'07-again-flawless');
  pass(`再做一锅 from the popover; a flawless round gives one more serving${touch?'':' (E held to plate)'}`,'菠萝菜饭×3');

  await press(popup(page).locator('.canteen-close'));await until('closed',async()=>!(await cook(page)).open);assert(!potRow(who.acct));
  pass('× closes the popover; there is no pot left behind');

  if(!touch){
    await walkTo(page,499,123);const salad=await openRecipe(page,'清爽拌菜');await stove(page,salad);
    const t=await popup(page).innerText();assert.match(t,/熟手 · 已做 3 轮/);
    const sizes=popup(page).locator('.farm-cook-batch');assert.equal(await sizes.count(),3);assert(await sizes.nth(2).isDisabled());assert.match(await sizes.nth(2).innerText(),/做满 8 轮/);await shot(page,'08-batch-choice');
    pass('three salads behind them, the stove offers ×1 and ×3; ×5 says how many rounds it needs');
    const before=bag(who.acct);await press(sizes.nth(1));await waitStep(page,'heat');assert.equal((await cook(page)).pot?.batch,3);assert.equal((await cook(page)).vessel,'mix');
    await heatHit(page);await waitStep(page,'plate');await holdPlate(page,await plateMs(page),'key');await until('batch plated',()=>!potRow(who.acct));
    now=bag(who.acct);assert.deepEqual(clean(now),clean(plus(less(before,farmCookInput(SALAD,3)),SALAD.output,SALAD.count*3+1)));assert.equal(rounds(who.acct,SALAD.id),4);
    pass('×3 takes three times the salad at the plate and gives 2×3+1','清爽拌菜×7');

    await press(popup(page).locator('.farm-cook-batch').first());await waitStep(page,'heat');assert(potRow(who.acct));
    await hook(page,'window.__cziu.input(0,1)');await pause(250);await hook(page,'window.__cziu.input(0,0)');
    await until('moving closes',async()=>!(await cook(page)).open);await until('pot let go',()=>!potRow(who.acct));assert.deepEqual(bag(who.acct),now);
    assert.equal(await hook(page,'window.__cziu.frozen()'),false);
    pass('a step away closes the popover and lets the pot go; nothing was taken and the player never froze');

    await walkTo(page,499,123);await stove(page,await openRecipe(page,'清爽拌菜'));await press(popup(page).locator('.farm-cook-batch').first());await waitStep(page,'heat');
    await page.keyboard.press('Escape');await until('Esc closes',async()=>!(await cook(page)).open);await until('Esc lets go',()=>!potRow(who.acct));
    pass('Esc closes it the same way');
    await walkTo(page,499,123);await stove(page,await openRecipe(page,'清爽拌菜'));await press(popup(page).locator('.farm-cook-batch').first());await waitStep(page,'heat');
    const still=await pos(page);await tapOutside(page);await until('outside tap closes',async()=>!(await cook(page)).open);
    const after=await pos(page);assert(Math.hypot(after.x-still.x,after.y-still.y)<.05,'the closing tap does not walk');await until('outside lets go',()=>!potRow(who.acct));
    pass('a tap outside closes it and does nothing else');
  }else{
    await walkTo(page,499,123);await stove(page,await openRecipe(page,'菠萝菜饭'));await waitStep(page,'order');
    for(const id of ['farm_oil','farm_rice','crop_pineapple'])await pick(page,id);await waitStep(page,'heat');
    const z=(await cook(page)).zone!,attempt=(await cook(page)).pot!.attempt;await heatAt(page,Math.max(.02,z.from-.12));
    await until('missed heat restarts',async()=>(await cook(page)).pot?.attempt===attempt+1);assert.equal((await cook(page)).pot?.step,'order');assert.match(await said(page),/重做本轮/);
    await shot(page,'08-miss');pass('a tap off the zone restarts the round from 下料; nothing is taken');
    for(const id of ['farm_oil','farm_rice','crop_pineapple'])await pick(page,id);await waitStep(page,'heat');await heatHit(page);await waitStep(page,'plate');
    const cdp=await page.context().newCDPSession(page),b=await barCentre(page,'.farm-cook-go.hold'),sent=(await frames(page,'"op":"plate"')).length;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x,y:b.y}]});await pause(250);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await cdp.detach();await pause(300);
    assert.equal((await frames(page,'"op":"plate"')).length,sent,'a cancelled touch sends nothing');assert.equal((await cook(page)).pot?.step,'plate');
    pass('a touch the system cancels mid-hold plates nothing and the step waits');
    await holdPlate(page,await plateMs(page));await until('touch plated',()=>!potRow(who.acct));
    assert.equal(bag(who.acct)[RICE.output],RICE.count*3+1);await noOverflow(page,'result');await shot(page,'09-touch-result');
    pass('then a held touch plates it');
  }
};

/** Misses, a second window, the socket, the bag changing underneath, the account, and night. */
const edges=async()=>{
  const {page}=await open(who.token);
  await toCounter(page);await stove(page,await openRecipe(page,'清爽拌菜'));await waitStep(page,'heat');const start=bag(who.acct);
  let v=await cook(page);await heatAt(page,Math.max(.02,v.zone!.from-.12));
  await until('low miss',async()=>(await cook(page)).pot?.attempt===v.pot!.attempt+1);assert.match(await said(page),/太轻/);await until('smoke',async()=>(await cook(page)).puffs>0,1500);await crop(page,'e-01-miss');
  pass('a toss too early misses, says so, puffs smoke and restarts with a new zone');
  v=await cook(page);await until('burnt by itself',async()=>(await cook(page)).pot?.attempt===v.pot!.attempt+1,4*v.sweep!+3000);assert.match(await said(page),/蔫/);
  pass('left alone for four passes the pot is sent in as overdone');
  await heatHit(page);await waitStep(page,'plate');await holdPlate(page,60,'key');
  await until('short plate',async()=>(await cook(page)).pot?.step==='heat');assert.match(await said(page),/太少/);
  await heatHit(page);await waitStep(page,'plate');const fill=(await cook(page)).fillMs!;await holdPlate(page,fill*1.3,'mouse');
  await until('spilled',async()=>/洒/.test(await said(page)));assert.equal((await cook(page)).pot?.step,'heat');assert.deepEqual(bag(who.acct),start);
  pass('letting go too early or holding past full both restart the round; the bag never moved');

  await heatHit(page);await waitStep(page,'plate');const sent=(await frames(page,'"op":"plate"')).length;
  // A key the game leaves alone: the number keys teleport and the arrows walk, either of which would close the popover anyway.
  await page.keyboard.down('e');await pause(200);await page.keyboard.press('x');await page.keyboard.up('e');await pause(300);
  assert.equal((await frames(page,'"op":"plate"')).length,sent,'another key drops the hold');assert.equal((await cook(page)).holding,false);assert.equal((await cook(page)).pot?.step,'plate');
  pass('another key during a hold drops it; nothing is sent');
  await holdPlate(page,await plateMs(page),'key');await until('plated',()=>!potRow(who.acct));
  await press(popup(page).locator('.canteen-close'));

  await walkTo(page,499,123);await stove(page,await openRecipe(page,'菠萝菜饭'));await waitStep(page,'order');
  const picks=(await frames(page,'"op":"pick"')).length;
  await popup(page).locator('.farm-cook-item').filter({hasText:'食用油'}).dblclick();await pause(600);
  assert.equal((await frames(page,'"op":"pick"')).length-picks,1,'a double click sends one pick');assert.equal(potRow(who.acct)?.mistakes,0);
  pass('a double click on an ingredient sends one request');

  const two=await open(who.token);await hook(two.page,`window.__cziu.teleport(${STATION.x},${STATION.y})`);await pause(800);
  await raw(two.page,{t:'farmCook',rid:`flow-${Date.now()}`,op:'begin',recipe:SALAD.id,batch:1});
  await until('first window told',async()=>!(await cook(page)).open);assert.match(await said(page),/另一个窗口/);await shot(page,'e-02-other-window');
  const other=potRow(who.acct)!;assert.equal(other.recipe,SALAD.id);
  await raw(two.page,{t:'farmCook',rid:`flow-${Date.now()}-c`,op:'cancel',session:other.id});await until('second pot let go',()=>!potRow(who.acct));
  await two.context.close();
  pass('a pot lit in another window closes this one with the reason; nothing is taken');

  await walkTo(page,499,123);await stove(page,await openRecipe(page,'清爽拌菜'));await waitStep(page,'heat');
  const dropped=bag(who.acct);
  await page.evaluate(()=>{const all=(window as unknown as {__sockets:WebSocket[]}).__sockets;all[all.length-1].close();});
  await until('offline',async()=>(await net(page)).status!=='online',3000);await pause(150);assert.equal((await cook(page)).open,false,'a drop closes the popover');
  await until('reconnected',async()=>(await net(page)).status==='online',20_000);await pause(800);
  assert.equal((await cook(page)).open,false,'it stays closed after the reconnect');assert.deepEqual(bag(who.acct),dropped,'nothing taken');
  await walkTo(page,499,123);await stove(page,await openRecipe(page,'清爽拌菜'));await waitStep(page,'heat');await shot(page,'e-03-after-reconnect');
  pass('a real socket drop closes the popover; after the reconnect the stove lights again');

  await heatHit(page);await waitStep(page,'plate');
  const writable=new DatabaseSync(file);writable.exec('pragma busy_timeout=5000');
  const held=bag(who.acct);writable.prepare('update accounts set bag=? where id=?').run(JSON.stringify({...held,crop_tomato:0}),who.acct);writable.close();
  const changed=bag(who.acct);await holdPlate(page,await plateMs(page),'key');
  await until('void with the reason',async()=>/材料变了/.test(await said(page)));await until('closed',async()=>!(await cook(page)).open);
  assert.deepEqual(bag(who.acct),changed,'nothing taken');assert(!potRow(who.acct));
  pass('if the bag changed underneath, the plated pot is void, the reason names the shortfall, nothing is taken');

  await walkTo(page,499,123);await stove(page,await openRecipe(page,'菠萝菜饭'));await waitStep(page,'order');
  await logout(page);await until('signed out closes',async()=>!(await cook(page)).open);await until('let go',()=>!potRow(who.acct));
  await toCounter(page);await act(page);const guest=page.locator('#card');await guest.waitFor();
  assert.match(await guest.innerText(),/登录/);assert.equal(await guest.getByRole('button',{name:'上灶'}).count(),0,'no stove for a guest');await shot(page,'e-04-guest-card');
  await page.keyboard.press('Escape');await guest.waitFor({state:'hidden'});
  pass('signing out closes the popover and lets the pot go; a guest at the counter is asked to sign in and gets no stove');
  await login(page,accounts.other);await toCounter(page);const empty=await openRecipe(page,'菠萝菜饭');
  assert(await empty.getByRole('button',{name:'上灶'}).isDisabled());assert.match(await empty.innerText(),/材料还没备齐/);
  await page.keyboard.press('Escape');await empty.waitFor({state:'hidden'});
  pass('another account without ingredients cannot light the stove');

  const night=accounts.night,dark=await open(night.token,'?time=20:30');
  await toCounter(dark.page);await stove(dark.page,await openRecipe(dark.page,'清爽拌菜'));await waitStep(dark.page,'heat');await pause(400);
  await crop(dark.page,'e-05-night-heat');await shot(dark.page,'e-05-night-full');
  await heatHit(dark.page);await waitStep(dark.page,'plate');await holdPlate(dark.page,await plateMs(dark.page),'mouse');await until('night plate',()=>!potRow(night.acct));await crop(dark.page,'e-06-night-done');
  await dark.context.close();
  pass('at 20:30 the pot, flame and popover are readable without glow, and a round plays the same');
};

const joystick=async()=>{
 const{page}=await open(who.token);await toCounter(page);const card=await openRecipe(page,'菠萝菜饭');await stove(page,card);await waitStep(page,'order');const before=bag(who.acct),from=await pos(page);
 const stick=page.locator('#stick'),box=(await stick.boundingBox())!,panel=(await popup(page).boundingBox())!;assert(panel.x+panel.width<=box.x||panel.x>=box.x+box.width||panel.y+panel.height<=box.y||panel.y>=box.y+box.height);pass('cooking panel leaves actual joystick unobstructed');await shot(page,'j-01-open');
 const cdp=await page.context().newCDPSession(page),x=box.x+box.width/2,y=box.y+box.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+35,id:1}]});await pause(450);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
 await until('movement closes cooking',async()=>!(await cook(page)).open&&!potRow(who.acct));const after=await pos(page);assert(Math.hypot(after.x-from.x,after.y-from.y)>.2);assert.deepEqual(bag(who.acct),before);pass('real CDP joystick drag moves actor and cancels cooking without spending');
 assert.equal(await page.locator('.farm-cook-scene-target').count(),0);assert(await page.evaluate(()=>getComputedStyle(document.getElementById('hud-left')!).visibility!=='hidden'));await shot(page,'j-02-moved');pass('scene target is removed and prior HUD visibility is restored');
};
const catalogue=async()=>{
  const {page}=await open(who.token);await toCounter(page);
  for(const id of ['truffle_potato','truffle_rice','truffle_toast','mystic_sweet_bread','purple_mushroom_rice','fiddlehead_garlic','fried_mushroom']){
    const recipe=farmCookRecipe(id)!;await walkTo(page,499,123);const card=await openRecipe(page,recipe.name);
    const preview=farmInputPlan(bag(who.acct),recipe.input)!,needsPreview=recipe.level!==undefined||Object.keys(preview.items).some(item=>!Object.hasOwn(recipe.input,item));
    if(needsPreview){assert.match(await card.innerText(),/将使用/);for(const item of Object.keys(preview.items))assert((await card.innerText()).includes(ITEM_BY_ID[item].name));}
    if(id==='truffle_potato'||id==='mystic_sweet_bread'){
      const before=bag(who.acct);await press(card.getByRole('button',{name:'快速制作',exact:true}));await until('level-gated quick recipe output',()=> (bag(who.acct)[recipe.output]??0)===(before[recipe.output]??0)+recipe.count);
      assert.deepEqual(clean(bag(who.acct)),clean(plus(less(before,preview.items),recipe.output,recipe.count)));pass(recipe.name+' quick recipe sends its exact input preview and consumes once');
    }
    const before=bag(who.acct),plan=farmInputPlan(before,recipe.input)!;await stove(page,card);await waitStep(page,'order');assert.deepEqual(bag(who.acct),before);
    assert.equal((await cook(page)).vessel,farmCookMethod(recipe));for(const item of Object.keys(plan.items))assert((await popup(page).innerText()).includes(ITEM_BY_ID[item].name));
    const row=db.prepare('select inputs from farm_cook_sessions where acct=?').get(who.acct) as {inputs:string};assert.deepEqual(JSON.parse(row.inputs),plan.items);
    await noOverflow(page,id);await clearOfPlayer(page,id);await shot(page,`${id}-order`);
    for(const item of farmCookOrder(recipe))await pick(page,item);await waitStep(page,'heat');await heatHit(page);await waitStep(page,'plate');await holdPlate(page,await plateMs(page));await until('new recipe plated',()=>!potRow(who.acct));
    assert.equal(rounds(who.acct,recipe.id),1);const after=bag(who.acct),given=(after[recipe.output]??0)-(before[recipe.output]??0);assert(given===recipe.count||given===recipe.count+1);assert.deepEqual(clean(after),clean(plus(less(before,plan.items),recipe.output,given)));
    await shot(page,`${id}-done`);pass(`${recipe.name} uses ${farmCookMethod(recipe)} and its locked exact-quality inputs through a real round`);await press(popup(page).getByRole('button',{name:'关闭',exact:true}));
  }
};
try{
  await (mode.startsWith('catalogue')?catalogue():mode.startsWith('joystick')?joystick():mode==='edges'?edges():flow());
  writeFileSync(join(OUT,`flow-${evidenceTag}.json`),JSON.stringify({mode,viewport,touchEmulated:touch,passed:results,pageErrors:errors},null,2),'utf8');
  assert.deepEqual(errors,[],'no uncaught page errors');
  console.log(`${results.length} steps passed on ${mode}`);
}catch(error){
  if(current&&!current.isClosed()){
    await shot(current,'fail');
    console.log('FAIL state',JSON.stringify(await current.evaluate(()=>({prompt:(window as unknown as {__cziu:{prompt():string|null}}).__cziu.prompt(),cook:(window as unknown as {__cziu:{farmCook():unknown}}).__cziu.farmCook(),card:document.querySelector('#card:not([hidden])')?.textContent?.slice(0,80)??null,note:document.getElementById('note')?.innerText??null,popup:document.querySelector('.farm-cook-popup')?.textContent?.slice(0,200)??null}))));
  }
  throw error;
}finally{
  await browser.close();db.close();
}
