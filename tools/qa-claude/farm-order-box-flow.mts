/**
 * C7/S08 browser flow against an isolated preview: real walking to the stall, real keys or taps, and the database read
 * back independently of the client. Touch is emulated; this is not a physical phone.
 * ACCOUNTS_FILE chooses a fresh fixture manifest; EVIDENCE_DIR keeps rerun screenshots/reports separate.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/farm-order-box-flow.mts desktop|390|320|edges|audit390|audit320|roads|night
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {FARM_DELIVERY_POINTS,farmOrderItemCount,farmOrderQualityBonus,farmQualityItem,type FarmOrder} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),mode=process.argv[2]??'desktop',evidence=join(OUT,process.env.EVIDENCE_DIR??'.'),shots=join(evidence,'shots',mode);
mkdirSync(shots,{recursive:true});
type Account={acct:number;token:string;user:string;pass:string;order:FarmOrder;bag:Record<string,number>;pair:FarmOrder[]};
const accounts=JSON.parse(readFileSync(join(OUT,process.env.ACCOUNTS_FILE??'accounts.json'),'utf8')) as Record<string,Account>;
const db=new DatabaseSync(join(OUT,'test.db'),{readOnly:true});
const touch=mode==='390'||mode==='320'||mode.startsWith('audit'),viewport=mode.endsWith('390')?{width:390,height:844}:mode.endsWith('320')?{width:320,height:568}:{width:1280,height:800};
const who=mode==='edges'?accounts.edge:mode==='390'?accounts.phone390:mode==='320'?accounts.phone320:accounts.desk;
const results:{name:string;detail?:string}[]=[],errors:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(what:string,test:()=>unknown,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(50);}};
const pass=(name:string,detail?:string)=>{results.push({name,detail});console.log(`PASS ${name}${detail?` — ${detail}`:''}`);};
const wallet=(acct:number)=>{const r=db.prepare('select coins,bag,rep from accounts where id=?').get(acct) as {coins:number;bag:string;rep:number};return{coins:r.coins,rep:r.rep,bag:JSON.parse(r.bag) as Record<string,number>};};
const box=(acct:number,id:string)=>Object.fromEntries((db.prepare('select item,count from farm_order_boxes where acct=? and order_id=?').all(acct,id) as unknown as {item:string;count:number}[]).map(r=>[r.item,r.count]));
const status=(acct:number,id:string)=>(db.prepare('select status from farm_orders where acct=? and id=?').get(acct,id) as {status:string}|undefined)?.status;
const point=(place:string)=>FARM_DELIVERY_POINTS.find(p=>p.place===place)!;
const rid=()=>`flow-${Date.now()}-${Math.random()}`;

let current:import('playwright-core').Page|null=null;
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string,query='')=>{
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  await context.addInitScript(t=>{
    localStorage.setItem('cziu.token',t);
    // Keeps the game socket reachable and its text frames readable: the drop below is a real closed socket.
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
type BoxView={open:boolean;place:string|null;order:string|null;pending:boolean;me:{x:number;y:number}|null;head:{x:number;y:number}|null;flying:number;stalls:{place:string;tag:string|null;pile:number;depth:number}[]};
const hook=(page:Page,code:string)=>page.evaluate(code);
const pos=(page:Page)=>hook(page,'window.__cziu.state()') as Promise<{x:number;y:number}>;
const prompt=(page:Page)=>hook(page,'window.__cziu.prompt()') as Promise<string|null>;
const view=(page:Page)=>hook(page,'window.__cziu.orderBox()') as Promise<BoxView>;
const stall=async(page:Page,place:string)=>(await view(page)).stalls.find(s=>s.place===place)!;
const said=(page:Page)=>page.evaluate(()=>['note','flash'].map(id=>document.getElementById(id)?.innerText??'').join(' '));
const raw=(page:Page,message:Record<string,unknown>)=>page.evaluate(m=>(window as unknown as {__cziu:{send(m:unknown):void}}).__cziu.send(m),message);
const frames=(page:Page,op:string)=>page.evaluate(wanted=>(window as unknown as {__sent:string[]}).__sent.filter(s=>s.includes(wanted)),op);
const net=(page:Page)=>hook(page,'window.__cziu.net()') as Promise<{status:string;line:number}>;
const self=(page:Page)=>hook(page,'window.__cziu.self()?.acct??null') as Promise<number|null>;
const popup=(page:Page)=>page.locator('.farm-box-popup');
const shot=async(page:Page,name:string)=>{await page.screenshot({path:join(shots,`${name}.png`)});};
/** The stall on screen, worked out from the player's own marker so it follows the camera and the zoom. */
const stallOnScreen=async(page:Page,place:string)=>{
  const v=await view(page),p=await pos(page),q=point(place);assert(v.me&&v.head);
  const zoom=(v.me.y-v.head.y)/28;return{x:v.me.x+(q.x-p.x)*16*zoom,y:v.me.y+(q.y-1.6-p.y)*16*zoom};
};
/** A spot on the desk with nothing over it: on a 320 screen the status panel and the tracker sit on its middle. */
const openStallSpot=async(page:Page,place:string)=>{
  const c=await stallOnScreen(page,place),v=await view(page),zoom=(v.me!.y-v.head!.y)/28;
  for(const dy of [0,-30,-55])for(const dx of [0,45,-45,25,-25]){
    const x=c.x+dx*zoom,y=c.y+dy*zoom;
    if(await page.evaluate(([px,py])=>document.elementFromPoint(px,py)?.tagName==='CANVAS',[x,y]))return{x,y};
  }
  throw Error('the HUD covers the whole stall');
};
const crop=async(page:Page,name:string,place:string)=>{
  const c=await stallOnScreen(page,place),w=Math.min(300,viewport.width),h=Math.min(240,viewport.height);
  await page.screenshot({path:join(shots,`${name}.png`),clip:{x:Math.max(0,Math.min(viewport.width-w,c.x-w/2)),y:Math.max(0,Math.min(viewport.height-h,c.y-h/2)),width:w,height:h}});
};
const press=async(target:Locator)=>{if(touch)await target.tap();else await target.click();await pause(250);};
/** E on a keyboard, the prompt button on a touch screen. */
const act=async(page:Page)=>{if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');await pause(250);};
const tapAt=async(page:Page,x:number,y:number)=>{if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);};
/** Scene, not HUD, and never under the popover: the left edge on a wide screen, the right edge above the player on a phone. */
const tapOutside=async(page:Page)=>{await tapAt(page,touch?viewport.width-8:40,touch?230:viewport.height/2);await pause(150);};
const closeCard=async(page:Page)=>{await press(page.locator('#card-actions .btn').first());await page.locator('#card').waitFor({state:'hidden'});};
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
/** From the open square south of the stall onto its apron, on foot, so collision and the server's checks both apply. */
const toStall=async(page:Page,place:string)=>{const q=point(place);await hook(page,`window.__cziu.teleport(${q.x},${q.y+5})`);await pause(600);await walkTo(page,q.x,q.y);};
const clearOfPlayer=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const r=document.querySelector('.farm-box-popup')!.getBoundingClientRect(),v=(window as unknown as {__cziu:{orderBox():{me:{x:number;y:number};head:{x:number;y:number}}}}).__cziu.orderBox();return{l:r.left,r:r.right,t:r.top,b:r.bottom,x:v.me.x,y:v.me.y,headY:v.head.y};});
  const half=(m.y-m.headY)/3;
  assert(m.r<=m.x-half||m.l>=m.x+half||m.t>=m.y||m.b<=m.headY,`${label}: popover covers the player: ${JSON.stringify(m)}`);
};
const noOverflow=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const p=document.querySelector('.farm-box-popup');const r=p?.getBoundingClientRect();return{doc:document.documentElement.scrollWidth,win:innerWidth,winH:innerHeight,left:r?.left??0,right:r?.right??0,top:r?.top??0,bottom:r?.bottom??0,inner:p?p.scrollWidth-p.clientWidth:0,scroll:p?p.scrollHeight-p.clientHeight:0};});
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
const openBox=async(page:Page)=>{await act(page);await popup(page).waitFor({timeout:2000});};
const acceptRaw=async(page:Page,acct:number,id:string)=>{await raw(page,{t:'farm',op:'order-accept',id,rid:rid()});await until(`order ${id} accepted`,()=>status(acct,id)==='active');await pause(300);};

const flow=async()=>{
  const order=who.order,place=order.place,q=point(place),need=farmOrderItemCount(order.input),[[a,na],[b,nb]]=Object.entries(order.input) as [string,number][],gold=farmQualityItem(a,'gold'),silver=farmQualityItem(a,'silver');
  const {page,context}=await open(who.token);
  await toStall(page,place);
  assert.match(await prompt(page)??'',/食堂采购 · 接单 \/ 交付/);assert.equal((await stall(page,place)).tag,null);await shot(page,'01-stall-no-order');
  pass('walks to the stall on foot; with no order the prompt offers the procurement book',`${place} ${q.x},${q.y}`);

  await act(page);const card=page.locator('#card');await card.waitFor();assert.match(await card.innerText(),/食堂采购簿/);assert.equal(await popup(page).count(),0);await noOverflow(page,'book');await shot(page,'02-book-offers');
  await press(card.locator('.farm-catalogue-item').filter({hasText:order.title}).first());await press(card.getByRole('button',{name:'接下采购单'}));
  await until('order accepted',()=>status(who.acct,order.id)==='active');await pause(300);await closeCard(page);
  await until('prompt names the box',async()=>/订单箱 · 已存 0\//.test(await prompt(page)??''));
  const fresh=await stall(page,place);assert.equal(fresh.tag,`0/${need}`);assert.equal(fresh.pile,0);await shot(page,'03-stall-with-order');await crop(page,'03-crop',place);
  pass('accepting in the book turns the stall into that order\'s box and the tag counts it',await prompt(page)??'');

  await openBox(page);const first=await noOverflow(page,'popover');await clearOfPlayer(page,'popover');assert.equal(await prompt(page),null,'the prompt steps aside');
  const text=await popup(page).innerText();assert(text.includes(order.title));assert(text.includes(`存入 ${need} 份并结算`),text);assert.equal(await popup(page).locator('.farm-box-chip').count(),4);await shot(page,'04-popover');
  pass('the box opens as a side popover that fits, clears the player and names the reward',`${Math.round(first.right-first.left)}x${Math.round(first.bottom-first.top)} innerScroll ${first.scroll}`);

  const start=wallet(who.acct),acted=(await frames(page,'"t":"act"')).length;
  await (touch?popup(page).locator('.farm-box-chip.gold').tap():popup(page).locator('.farm-box-chip.gold').click());
  await until('the piece flies',async()=>(await view(page)).flying>0,1500);await shot(page,'05-flying');
  await until('gold stored',()=>box(who.acct,order.id)[gold]===1);await until('flight ended',async()=>(await view(page)).flying===0,2000);await pause(200);
  let now=wallet(who.acct);assert.equal(now.bag[gold]??0,0);assert.equal(now.coins,start.coins);assert.equal(status(who.acct,order.id),'active');
  const stored=await stall(page,place);assert.equal(stored.tag,`1/${need}`);assert.equal(stored.pile,1);assert.equal(await popup(page).count(),1,'the popover stays for the next piece');
  assert((await frames(page,'"t":"act"')).length>acted,'the character waves after the server confirms');await shot(page,'06-one-stored');await crop(page,'06-crop',place);
  pass('a quality chip stores exactly that item; the basket, tag and popover follow the server and pay nothing yet');

  const before=(await frames(page,'order-deposit')).length;
  await page.evaluate(()=>{const chip=document.querySelector('.farm-box-popup .farm-box-chip.normal') as HTMLButtonElement;chip.click();chip.click();});
  await until('one normal piece stored',()=>box(who.acct,order.id)[a]===1);await pause(500);
  assert.equal((await frames(page,'order-deposit')).length-before,1,'a double tap sends one request');assert.equal(box(who.acct,order.id)[a],1);assert.equal(wallet(who.acct).bag[a]??0,na-3);
  pass('a double tap on a chip sends one request and stores one piece');

  await press(popup(page).getByRole('button',{name:/取回存料/}));
  await until('box emptied',()=>Object.keys(box(who.acct,order.id)).length===0);await pause(300);
  now=wallet(who.acct);assert.deepEqual(now.bag,start.bag);assert.equal(status(who.acct,order.id),'active');assert.equal((await stall(page,place)).pile,0);await shot(page,'07-withdrawn');
  pass('taking the store back returns every quality and keeps the order');

  if(!touch){await page.keyboard.press('Escape');await pause(150);assert.equal(await popup(page).count(),0);await openBox(page);pass('Esc closes the popover and E reopens it');}
  await hook(page,'window.__cziu.input(0,1)');await pause(250);await hook(page,'window.__cziu.input(0,0)');await pause(150);
  assert.equal(await popup(page).count(),0,'moving closes');assert.equal(await hook(page,'window.__cziu.frozen()'),false);pass('moving closes the popover and never froze the player');
  await walkTo(page,q.x,q.y);await openBox(page);
  const still=await pos(page);await tapOutside(page);await pause(200);const after=await pos(page);
  assert.equal(await popup(page).count(),0,'an outside tap closes');assert(Math.hypot(after.x-still.x,after.y-still.y)<.05,'the tap that closes does not also walk');assert.equal(await card.isHidden(),true);
  pass('tapping elsewhere closes the popover and does nothing else');

  const at=await openStallSpot(page,place);await tapAt(page,at.x,at.y);await popup(page).waitFor({timeout:1500});await clearOfPlayer(page,'opened by tapping the stall');await shot(page,'08-opened-by-tap');
  await tapAt(page,at.x,at.y);await pause(200);assert.equal(await popup(page).count(),0,'tapping the stall again closes');
  pass('tapping the stall itself opens the box in reach');
  await hook(page,`window.__cziu.teleport(${q.x},${q.y+4.6})`);await pause(600);
  const far=await openStallSpot(page,place);await tapAt(page,far.x,far.y);await pause(250);assert.equal(await popup(page).count(),0,'out of reach is just somewhere to walk to');
  await hook(page,'window.__cziu.input(0,0)');await pause(200);
  pass('a stall out of reach does not open from a tap');
  await toStall(page,place);await openBox(page);

  await press(popup(page).locator('.farm-box-chip.gold'));await until('gold again',()=>box(who.acct,order.id)[gold]===1);await pause(400);
  await press(popup(page).locator('.farm-box-book'));await card.waitFor();assert.equal(await popup(page).count(),0);
  const book=await card.innerText();assert(book.includes('箱内'),book);assert(book.includes('存入并结算'),book);await noOverflow(page,'book with a box');await shot(page,'09-book-active');await closeCard(page);
  pass('the book button hands over to the full book, which counts the box');

  if(!touch){
    await page.locator('.task-tracker-head button').first().click();const entry=page.locator('.task-entry').filter({hasText:order.title}).first();await entry.waitFor({timeout:3000});
    assert.match(await entry.innerText(),new RegExp(`已存 1/${need} 份`));await shot(page,'10-task-panel');await page.keyboard.press('Escape');await pause(200);
    pass('the task list shows how much is stored');
    await page.reload();await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);await pause(1500);
    await toStall(page,place);const back=await stall(page,place);assert.equal(back.tag,`1/${need}`);assert.equal(back.pile,1);assert.match(await prompt(page)??'',new RegExp(`已存 1/${need}`));
    pass('a reload brings the same box back after walking there');
  }

  await openBox(page);const pay=wallet(who.acct);
  const line=await popup(page).getByRole('button',{name:/并结算/}).innerText();assert.match(line,new RegExp(`存入 ${need-1} 份并结算`));
  await press(popup(page).getByRole('button',{name:/并结算/}));
  await until('settled',()=>status(who.acct,order.id)==='done');await shot(page,'11-settled');await pause(600);
  const bonus=farmOrderQualityBonus({[gold]:1,[silver]:1,[a]:na-2,[b]:nb});now=wallet(who.acct);
  assert.equal(now.coins,pay.coins+order.coins+bonus);assert(now.rep>pay.rep);assert.deepEqual(box(who.acct,order.id),{});for(const id of [a,b,gold,silver])assert.equal(now.bag[id]??0,0);
  assert.equal(await popup(page).count(),0,'the popover closes once the order is gone');const empty=await stall(page,place);assert.equal(empty.tag,null);assert.equal(empty.pile,0);
  assert.match(await prompt(page)??'',/食堂采购 · 接单 \/ 交付/);await shot(page,'12-after-settling');
  pass('the last deposit settles once with the quality bonus, closes the popover and clears the basket',`+${order.coins+bonus} 币`);
  await context.close();

  const pairWho=accounts[mode==='desktop'?'pair':`pair${mode}`];
  if(pairWho?.pair.length>=2){
    const pair=await open(pairWho.token),spot=pairWho.pair[0].place;
    for(const o of pairWho.pair)await acceptRaw(pair.page,pairWho.acct,o.id);
    await toStall(pair.page,spot);assert.match(await prompt(pair.page)??'',new RegExp(`订单箱 · ${pairWho.pair.length} 张采购单`));
    await openBox(pair.page);const m=await noOverflow(pair.page,'two orders');await clearOfPlayer(pair.page,'two orders');await shot(pair.page,'20-two-orders');
    assert.equal(await popup(pair.page).locator('.canteen-tab').count(),pairWho.pair.length);
    const second=pairWho.pair[1];await press(popup(pair.page).locator('.canteen-tab').nth(1));await noOverflow(pair.page,'second tab');await shot(pair.page,'21-second-order');
    await press(popup(pair.page).locator('.farm-box-chip').first());await until('stored in the second order',()=>Object.keys(box(pairWho.acct,second.id)).length>0);
    assert.deepEqual(box(pairWho.acct,pairWho.pair[0].id),{},'the first order is untouched');await pause(400);await noOverflow(pair.page,'second order holding a piece');await shot(pair.page,'22-second-stored');
    pass('orders sharing a counter get tabs that fit and each keeps its own box',`${Math.round(m.right-m.left)}x${Math.round(m.bottom-m.top)} innerScroll ${m.scroll}`);
    await pair.context.close();
  }

  if(mode==='desktop'){
    const poor=accounts.poor,p=await open(poor.token);await acceptRaw(p.page,poor.acct,poor.order.id);await toStall(p.page,poor.order.place);await openBox(p.page);
    const partial=popup(p.page).locator('.canteen-choice.primary');assert.match(await partial.innerText(),/存入 1 份[\s\S]*还差/);await press(partial);
    await until('partial stored',()=>Object.keys(box(poor.acct,poor.order.id)).length===1);await pause(400);
    const stuck=popup(p.page).getByRole('button',{name:'背包里没有所需食材'});assert(await stuck.isDisabled());assert((await popup(p.page).innerText()).includes('背包没有'));await shot(p.page,'30-short');
    assert.equal(status(poor.acct,poor.order.id),'active');pass('a short bag stores what it has, says what is missing and blocks the button with the reason');
    await p.context.close();

    const night=accounts.night,n=await open(night.token,'?time=20:30');await acceptRaw(n.page,night.acct,night.order.id);await toStall(n.page,night.order.place);await openBox(n.page);
    await press(popup(n.page).locator('.farm-box-chip.gold'));await until('night store',()=>Object.keys(box(night.acct,night.order.id)).length===1);await pause(600);await shot(n.page,'31-night-popover');await crop(n.page,'31-night-crop',night.order.place);
    await n.page.keyboard.press('Escape');await pause(150);await shot(n.page,'32-night-stall');await crop(n.page,'32-night-stall-crop',night.order.place);
    pass('night scene captured for legibility review');
    await n.context.close();
  }
};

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

/** Everything around the main flow: the day quota, a second window, the line, the socket, the account and a cancelled order. */
const edges=async()=>{
  const quota=accounts.quota,qo=quota.order,q=await open(quota.token);
  await acceptRaw(q.page,quota.acct,qo.id);await toStall(q.page,qo.place);await openBox(q.page);
  const need=farmOrderItemCount(qo.input),offer=await popup(q.page).innerText();assert.match(offer,/今日委托已满，明天到这里结算/);assert(!offer.includes('并结算'),'nothing promises to settle today');await shot(q.page,'e-01-quota-offer');
  const held=wallet(quota.acct);await press(popup(q.page).getByRole('button',{name:new RegExp(`存入 ${need} 份`)}));
  await until('everything stored',()=>farmOrderItemCount(box(quota.acct,qo.id))===need);await pause(400);
  assert.equal(status(quota.acct,qo.id),'active');assert.equal(wallet(quota.acct).coins,held.coins);assert.match(await said(q.page),/明天到采购台结算/);
  assert(await popup(q.page).getByRole('button',{name:/已备齐/}).isDisabled());assert.equal((await stall(q.page,qo.place)).tag,`${need}/${need}`);await shot(q.page,'e-02-quota-full-box');await crop(q.page,'e-02-crop',qo.place);
  pass('with the quota used a full box waits, pays nothing and says why');
  await press(popup(q.page).getByRole('button',{name:/取回存料/}));await until('quota box returned',()=>Object.keys(box(quota.acct,qo.id)).length===0);assert.deepEqual(wallet(quota.acct).bag,held.bag);
  pass('a box waiting on the quota can still be taken back whole');
  await q.context.close();

  const edge=accounts.edge,order=edge.order,place=order.place,count=farmOrderItemCount(order.input),one=await open(edge.token),page=one.page;
  await acceptRaw(page,edge.acct,order.id);await toStall(page,place);await openBox(page);
  const two=await open(edge.token);await toStall(two.page,place);await openBox(two.page);
  const heardFrom=(await view(page)).flying;assert.equal(heardFrom,0);
  await press(popup(two.page).locator('.farm-box-chip.gold'));await until('stored from the second window',()=>Object.keys(box(edge.acct,order.id)).length===1);
  await until('first window follows',async()=>(await stall(page,place)).tag===`1/${count}`);await until('first popover follows',async()=>(await popup(page).locator('.farm-box-chip.gold').count())===0);
  assert.equal(await popup(page).count(),1,'the other window stays open');await shot(page,'e-03-first-window');
  pass('a deposit from one window updates the other window\'s basket and popover');

  await raw(page,{t:'line',n:2});await until('line two',async()=>(await net(page)).line===2);await pause(250);
  assert.equal(await popup(page).count(),0,'a line switch closes the popover');assert.equal((await stall(page,place)).tag,`1/${count}`,'the box is the account\'s, not the line\'s');await shot(page,'e-04-line-two');
  await openBox(page);await raw(page,{t:'line',n:1});await until('line one',async()=>(await net(page)).line===1);await pause(250);assert.equal(await popup(page).count(),0);
  pass('a line switch closes the popover and the box goes with the account');

  await openBox(page);
  await page.evaluate(()=>{const all=(window as unknown as {__sockets:WebSocket[]}).__sockets;all[all.length-1].close();});
  await until('offline',async()=>(await net(page)).status!=='online',3000);await pause(120);assert.equal(await popup(page).count(),0,'a disconnect closes the popover');await shot(page,'e-05-offline');
  await until('reconnected',async()=>(await net(page)).status==='online',20_000);await pause(700);
  assert.equal((await stall(page,place)).tag,`1/${count}`);await toStall(page,place);await openBox(page);await shot(page,'e-06-reconnected');
  pass('a real socket drop closes the popover and the box is there after the reconnect');

  const taken=wallet(edge.acct);
  await press(popup(page).locator('.farm-box-chip.silver'));await until('silver stored',()=>farmOrderItemCount(box(edge.acct,order.id))===2);
  await popup(two.page).locator('.farm-box-chip').first().waitFor();await pause(1200);
  const a=popup(page).getByRole('button',{name:/并结算/}),b=popup(two.page).getByRole('button',{name:/并结算/});await a.waitFor();await b.waitFor();
  const paying=wallet(edge.acct);assert.equal(paying.coins,taken.coins);
  await Promise.all([a.click(),b.click()]);
  await until('settled by one of them',()=>status(edge.acct,order.id)==='done');await pause(700);
  const bonus=farmOrderQualityBonus({[farmQualityItem(Object.keys(order.input)[0],'gold')]:1,[farmQualityItem(Object.keys(order.input)[0],'silver')]:1});
  assert.equal(wallet(edge.acct).coins,paying.coins+order.coins+bonus,'paid exactly once');assert.equal(await popup(page).count(),0);assert.equal(await popup(two.page).count(),0);
  assert.equal((await stall(page,place)).tag,null);assert.equal((await stall(two.page,place)).tag,null);await shot(page,'e-07-settled-two-windows');
  pass('two windows pressing settle at once pay once and both close',`+${order.coins+bonus} 币`);
  await two.context.close();

  const next=(await page.evaluate(()=>(window as unknown as {__cziu:{self():{farmOrders?:{offers:FarmOrder[]}}|null}}).__cziu.self()?.farmOrders?.offers??[])) as FarmOrder[];
  const again=next.find(o=>o.id!==order.id&&o.place===place)??next.find(o=>o.id!==order.id)!;assert(again,'another offer today');
  await acceptRaw(page,edge.acct,again.id);await toStall(page,again.place);await openBox(page);
  const twin=await open(edge.token);await until('second window sees the order',async()=>(await twin.page.evaluate(()=>((window as unknown as {__cziu:{self():{farmOrders?:{active:unknown[]}}|null}}).__cziu.self()?.farmOrders?.active.length??0)))>0);
  await raw(twin.page,{t:'farm',op:'order-cancel',id:again.id,rid:rid()});await until('cancelled',()=>status(edge.acct,again.id)==='cancelled');await pause(400);
  assert.equal(await popup(page).count(),0,'a cancelled order takes its popover with it');assert.equal((await stall(page,again.place)).tag,null);await shot(page,'e-08-cancelled-elsewhere');
  pass('an order cancelled elsewhere closes the popover and clears the basket');
  await twin.context.close();

  const offers=(await page.evaluate(()=>(window as unknown as {__cziu:{self():{farmOrders?:{offers:FarmOrder[]}}|null}}).__cziu.self()?.farmOrders?.offers??[])) as FarmOrder[];
  const last=offers.find(o=>Object.keys(o.input).every(id=>(wallet(edge.acct).bag[id]??0)===0))??offers[0];assert(last,'one more offer today');
  await acceptRaw(page,edge.acct,last.id);await toStall(page,last.place);await openBox(page);await logout(page);await pause(250);
  assert.equal(await popup(page).count(),0,'signing out closes the popover');const guest=await stall(page,last.place);assert.equal(guest.tag,null);assert.equal(guest.pile,0);
  assert.match(await prompt(page)??'',/食堂采购 · 接单 \/ 交付/);await shot(page,'e-09-guest-stall');
  await act(page);await pause(200);assert.equal(await popup(page).count(),0);assert.equal(await page.locator('#card').isHidden(),false,'a guest gets the book');assert.match(await page.locator('#card').innerText(),/登录/);await shot(page,'e-10-guest-book');await closeCard(page);
  pass('a guest at the stall sees no box and the book asks them to sign in');
  await login(page,accounts.other);assert.equal((await stall(page,last.place)).tag,null,'nobody else sees this box');assert.match(await prompt(page)??'',/食堂采购 · 接单 \/ 交付/);await shot(page,'e-11-other-account');
  pass('another account at the same stall has its own empty view');
  await logout(page);await login(page,edge);await until('box back',async()=>(await stall(page,last.place)).tag!==null);assert.match(await prompt(page)??'',/订单箱/);await shot(page,'e-12-signed-back-in');
  pass('signing back in restores the order at the stall');

  const seats=await hook(page,'window.__cziu.seats(6)') as {x:number;y:number}[];
  console.log(`seats within 6 m of the stall: ${seats.length}`);
  await one.context.close();
};

/** After the main touch flow, verify the live joystick and cancelling a partially filled pair order. */
const audit=async()=>{
  const who=accounts[mode==='audit390'?'pair390':'pair320'],{page,context}=await open(who.token);
  const orders=await page.evaluate(()=>(window as unknown as {__cziu:{self():{farmOrders:{active:FarmOrder[]}}}}).__cziu.self().farmOrders.active);
  const order=orders.find(o=>farmOrderItemCount(o.box??{})>0);assert(order,'run the main touch flow first so one pair order holds a piece');
  const atPlace=orders.filter(o=>o.place===order.place),chooseOrder=async()=>{if(atPlace.length>1)await press(popup(page).locator('.canteen-tab').nth(atPlace.findIndex(o=>o.id===order.id)));};
  await toStall(page,order.place);await openBox(page);await chooseOrder();
  const held=box(who.acct,order.id),before=wallet(who.acct),expected={...before.bag};
  for(const[id,n]of Object.entries(held))expected[id]=(expected[id]??0)+n;
  if(await popup(page).evaluate(el=>el.scrollHeight>el.clientHeight)){
    const bounds=await popup(page).boundingBox();assert(bounds);const scroll=await context.newCDPSession(page),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height-24;
    await scroll.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:2,x,y}]});
    for(const delta of [15,35,60,85]){await scroll.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:2,x,y:y-delta}]});await pause(50);}
    await scroll.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(250);
    const amount=await popup(page).evaluate(el=>el.scrollTop);assert(amount>0,'CDP touch scroll reveals the lower controls');await pause(350);
    assert((await popup(page).evaluate(el=>el.scrollTop))>=amount-1,'layout updates preserve the scroll offset');
    const close=await popup(page).getByRole('button',{name:'关闭',exact:true}).boundingBox();assert(close&&close.y>=bounds.y,'the close control remains visible while scrolling');
    await shot(page,'a-00-touch-scroll');pass('real touch scroll reveals the lower choices and keeps the close control visible');await scroll.detach();
  }
  await press(popup(page).getByRole('button',{name:/取回存料/}));await until('all held items returned',()=>farmOrderItemCount(box(who.acct,order.id))===0);
  assert.deepEqual(wallet(who.acct).bag,expected);assert.equal(wallet(who.acct).coins,before.coins);
  pass('touch withdrawal returns exact stored quantities and quality without paying a reward');
  const start=wallet(who.acct);await press(popup(page).locator('.farm-box-chip').first());await until('one item stored again',()=>farmOrderItemCount(box(who.acct,order.id))===1);
  await noOverflow(page,'touch joystick');await clearOfPlayer(page,'touch joystick');
  assert.equal(await page.locator('#hud-left').evaluate(el=>getComputedStyle(el).visibility),'hidden');
  const stick=await page.locator('#stick').boundingBox(),pop=await popup(page).boundingBox();assert(stick&&pop);
  assert(pop.x+pop.width<=stick.x||pop.x>=stick.x+stick.width||pop.y+pop.height<=stick.y||pop.y>=stick.y+stick.height,'order box clears the entire joystick');
  const x=stick.x+stick.width/2,y=stick.y+stick.height/2;
  assert(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('#stick'),[x,y]),'the joystick is the actual hit target');
  await shot(page,'a-01-clear-joystick');
  const from=await pos(page),cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x,y:y+28}]});await pause(320);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(150);
  const after=await pos(page);assert(Math.hypot(after.x-from.x,after.y-from.y)>.2,'real touch drag moved the player');
  assert.equal(await popup(page).count(),0);assert.equal(await page.locator('#hud-left').evaluate(el=>getComputedStyle(el).visibility),'visible');
  await shot(page,'a-02-touch-moved');pass('CDP touch moves through the DOM joystick, closes the box and restores the HUD');await cdp.detach();
  await toStall(page,order.place);await openBox(page);await chooseOrder();await press(popup(page).locator('.farm-box-book'));
  const card=page.locator('#card');await card.waitFor();await press(card.locator('.farm-catalogue-item').filter({hasText:order.title}).first());
  await press(card.getByRole('button',{name:'取消这张订单',exact:true}));await until('partial order cancelled through the book',()=>status(who.acct,order.id)==='cancelled');
  assert.deepEqual(wallet(who.acct),start);assert.deepEqual(box(who.acct,order.id),{});await shot(page,'a-03-cancel-refund');
  pass('touch cancellation through the procurement book refunds the partial box exactly once without coins or reputation');
  await closeCard(page);await context.close();
};

/** Walk each existing apron across its full frontage through the real collision solver. */
const roads=async()=>{
  const {page,context}=await open(accounts.other.token);
  for(const point of FARM_DELIVERY_POINTS){
    await toStall(page,point.place);await walkTo(page,point.x,point.y+1.3);
    await walkTo(page,point.x-6,point.y+1.3);await walkTo(page,point.x+6,point.y+1.3);await walkTo(page,point.x,point.y+1.3);
    await shot(page,`road-${point.place}`);pass('the receiving apron and full 12 m frontage remain walkable',point.place);
  }
  await context.close();
};

/** Reuse the unpaid night fixture to inspect the final desktop placement without consuming another order. */
const night=async()=>{
  const who=accounts.night,{page,context}=await open(who.token,'?time=20:30');
  await toStall(page,who.order.place);await openBox(page);await noOverflow(page,'final desktop night');await clearOfPlayer(page,'final desktop night');
  await shot(page,'night-final');await crop(page,'night-final-crop',who.order.place);
  pass('final desktop night box is readable and clears the player');await context.close();
};

try{
  await (mode==='edges'?edges():mode==='roads'?roads():mode==='night'?night():mode.startsWith('audit')?audit():flow());
  writeFileSync(join(evidence,`flow-${mode}.json`),JSON.stringify({mode,viewport,touchEmulated:touch,passed:results,pageErrors:errors},null,2),'utf8');
  assert.deepEqual(errors,[],'no uncaught page errors');
  console.log(`${results.length} steps passed on ${mode}`);
}catch(error){
  if(current&&!current.isClosed()){
    await shot(current,'fail');
    console.log('FAIL state',JSON.stringify(await current.evaluate(()=>({prompt:(window as unknown as {__cziu:{prompt():string|null}}).__cziu.prompt(),card:document.querySelector('#card:not([hidden])')?.textContent?.slice(0,80)??null,note:document.getElementById('note')?.innerText??null,popup:document.querySelector('.farm-box-popup')?.textContent?.slice(0,200)??null}))));
  }
  throw error;
}finally{
  await browser.close();db.close();
}
