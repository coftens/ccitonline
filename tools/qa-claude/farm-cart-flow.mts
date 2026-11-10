/**
 * C2/S03 手推丰收车 browser flow against an isolated preview: the gate card, a real walk to the cart, pushing it up the
 * path between two ripe rows, and the farm read back from the database independently of the client.
 * Touch is emulated; this is not a physical phone.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/farm-cart-flow.mts desktop|390|320|edges
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {FARM_AREA,FARM_CART_RULES as RULES,FARM_CROP_BY_ID,farmCellCenter,farmCropVariants} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),mode=process.argv[2]??'desktop',shots=join(OUT,'shots',mode);
mkdirSync(shots,{recursive:true});
type Account={acct:number;token:string;user:string;pass:string};
const accounts=JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')) as Record<string,Account>;
const file=join(OUT,'test.db'),db=new DatabaseSync(file,{readOnly:true});
const touch=mode==='390'||mode==='320',viewport=mode==='390'?{width:390,height:844}:mode==='320'?{width:320,height:568}:{width:1280,height:800};
const who=mode==='390'?accounts.phone390:mode==='320'?accounts.phone320:mode==='edges'?accounts.edge:accounts.desk;
/** Mirrors farm-cart-fixture.ts. */
const LAYOUT={path:47,rows:[46,48],from:40,to:45,unripe:[46,39] as [number,number],scythe:[48,39] as [number,number]};
const YIELD=FARM_CROP_BY_ID.cabbage.yield,ROW_CELLS=LAYOUT.rows.length*(LAYOUT.to-LAYOUT.from+1);
const results:{name:string;detail?:string}[]=[],errors:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(what:string,test:()=>unknown,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(40);}};
const pass=(name:string,detail?:string)=>{results.push({name,detail});console.log(`PASS ${name}${detail?` — ${detail}`:''}`);};
const plot=(acct:number,c:number,r:number)=>db.prepare('select crop from farm_plots where owner=? and c=? and r=?').get(acct,c,r) as {crop:string|null}|undefined;
const cabbages=(acct:number)=>{const bag=JSON.parse((db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;return farmCropVariants('crop_cabbage').reduce((n,id)=>n+(bag[id]??0),0);};
const left=(acct:number)=>{let n=0;for(const c of LAYOUT.rows)for(let r=LAYOUT.from;r<=LAYOUT.to;r++)if(plot(acct,c,r)?.crop)n++;return n;};

let current:import('playwright-core').Page|null=null;
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string)=>{
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  await context.addInitScript(t=>{
    localStorage.setItem('cziu.token',t);
    // Every toast the server sends is kept: the note on screen is overwritten by the next one, so it cannot prove there was no refusal.
    const kept:WebSocket[]=[],sent:string[]=[],toasts:string[]=[],host=window as unknown as {__sockets:WebSocket[];__sent:string[];__toasts:string[]};host.__sockets=kept;host.__sent=sent;host.__toasts=toasts;
    const realSend=WebSocket.prototype.send;WebSocket.prototype.send=function(data){if(typeof data==='string')sent.push(data);return realSend.call(this,data);};
    window.WebSocket=new Proxy(window.WebSocket,{construct(Real,args:[string,string?]){const socket=new Real(...args);if(String(args[0]).includes('/campus/ws')){kept.push(socket);socket.addEventListener('message',e=>{if(typeof e.data==='string'&&e.data.includes('"t":"toast"'))toasts.push(e.data);});}return socket;}});
  },token);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(`${BASE}/`);
  await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);
  await pause(1500);
  current=page;
  return {context,page};
};
type Page=Awaited<ReturnType<typeof open>>['page'];
type CartView={pushing:boolean;parked:{x:number;y:number}|null;cart:{x:number;y:number};dir:number;items:number;crop:string|null;queue:number;asked:string[];here:boolean;unlocked:boolean;target:string|null;
  layer:{visible:boolean;x:number;y:number;depth:number;texture:string;tag:string|null;flying:number}};
const hook=(page:Page,code:string)=>page.evaluate(code);
const pos=(page:Page)=>hook(page,'window.__cziu.state()') as Promise<{x:number;y:number}>;
const prompt=(page:Page)=>hook(page,'window.__cziu.prompt()') as Promise<string|null>;
const cart=(page:Page)=>hook(page,'window.__cziu.farmCart()') as Promise<CartView>;
const said=(page:Page)=>page.evaluate(()=>['note','flash'].map(id=>document.getElementById(id)?.innerText??'').join(' '));
const frames=(page:Page,text:string)=>page.evaluate(wanted=>(window as unknown as {__sent:string[]}).__sent.filter(s=>s.includes(wanted)),text);
/** Harvest refusals the server has sent this page so far. */
const refusals=(page:Page)=>page.evaluate(()=>(window as unknown as {__toasts:string[]}).__toasts.filter(t=>/走近一点|动作太快|还没有可收获/.test(t)));
const net=(page:Page)=>hook(page,'window.__cziu.net()') as Promise<{status:string;line:number}>;
const self=(page:Page)=>hook(page,'window.__cziu.self()?.acct??null') as Promise<number|null>;
const shot=async(page:Page,name:string)=>{await page.screenshot({path:join(shots,`${name}.png`)});};
const act=async(page:Page)=>{const c=await cart(page);if(c.here&&c.target&&c.layer.visible){const point=await page.evaluate(({x,y})=>(window as any).__cziu.resourceScreen(x,y),c.cart);if(touch)await page.touchscreen.tap(point.x,point.y);else{await page.mouse.move(point.x,point.y);await page.mouse.down();await pause(80);await page.mouse.up();}}else if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');await pause(300);};
const walkTo=async(page:Page,x:number,y:number,stepPause=40,run=false)=>{
  const end=Date.now()+20_000;
  for(;;){
    const p=await pos(page),dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);
    if(n<.25)break;
    assert(Date.now()<end,`stuck walking to ${x},${y} at ${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    await hook(page,`window.__cziu.input(${dx/n},${dy/n},${run})`);await pause(stepPause);
  }
  await hook(page,'window.__cziu.input(0,0)');await pause(200);
};
/** In through the gate card: the farm is a private instance, so teleporting inside is refused. */
const enterFarm=async(page:Page)=>{
  await hook(page,`window.__cziu.teleport(${FARM_AREA.gate.x},${FARM_AREA.gate.y})`);await pause(700);
  await act(page);const card=page.locator('#card');await card.waitFor();
  const go=card.getByRole('button',{name:/进入我的农田|继续耕种/});await (touch?go.tap():go.click());
  await until('inside the field',async()=>(await cart(page)).here,10_000);await pause(600);
};
const besideHome={x:RULES.home.x-1.3,y:RULES.home.y-.1};
/** Up the path between the two rows, one row at a time: a steady push that the pacing can keep up with. */
const pushUpThePath=async(page:Page)=>{
  const x=farmCellCenter(LAYOUT.path,0).x;
  await walkTo(page,230,213);await walkTo(page,230,207);await walkTo(page,x,207);
  for(let r=LAYOUT.to+2;r>=LAYOUT.from-1;r--){await walkTo(page,x,farmCellCenter(LAYOUT.path,r).y);await pause(700);}
};
const leave=async(page:Page)=>{await page.evaluate(`window.__cziu.send({t:'farm',op:'leave',rid:'flow-leave-${Date.now()}'})`);await until('left the field',async()=>!(await cart(page)).here,10_000);await pause(500);};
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
  await enterFarm(page);let v=await cart(page);
  assert(v.unlocked);assert.equal(v.pushing,false);assert(v.layer.visible,'the cart waits at home');assert.deepEqual(v.cart,{x:RULES.home.x,y:RULES.home.y});
  await walkTo(page,besideHome.x,besideHome.y);
  assert.match(await prompt(page)??'',/推丰收车 · 经过时收两侧熟菜/);await shot(page,'01-at-home');
  pass('the cart waits on the apron by the gate and offers itself from beside it');

  const before=cabbages(who.acct),sent=(await frames(page,'"tool":"harvest"')).length;
  await act(page);v=await cart(page);assert(v.pushing);assert.match(await prompt(page)??'',/停下丰收车/);
  await pushUpThePath(page);
  const up=await cart(page),me=await pos(page);
  assert.equal(up.dir,3,'pushed upward the cart heads up');assert(up.cart.y<me.y-1.5,`the cart rolls ahead of the player: ${up.cart.y} vs ${me.y}`);
  await until('every ripe cell beside the path harvested',()=>left(who.acct)===0,10_000);await pause(600);
  v=await cart(page);
  // Crows can take part of an unprotected ripe crop, so the yield per cell varies; what the bag gained is the truth.
  const gained=cabbages(who.acct)-before;
  assert(gained>=ROW_CELLS&&gained<=ROW_CELLS*YIELD,`the bag holds the two rows: ${gained}`);
  assert(plot(who.acct,...LAYOUT.unripe)?.crop,'the unripe cabbage is left');assert(plot(who.acct,...LAYOUT.scythe)?.crop,'the wheat waits for the scythe');
  assert.equal((await frames(page,'"tool":"harvest"')).length-sent,ROW_CELLS,'one request per ripe cell, none for the unripe or the wheat');
  assert.equal(v.items,gained,'the baskets count exactly what reached the bag');assert.equal(v.layer.tag,`${gained} 份`);
  assert.match(v.layer.texture,new RegExp(`_${Math.min(4,Math.ceil(gained/RULES.basketItems))}_crop_cabbage(_[a-z]+)?_0$`));
  assert.deepEqual(await refusals(page),[],'no refusals on the way');
  await shot(page,'02-full-cart');
  pass('pushed up the path, the cart picks both ripe rows beside it once each and nothing else',`${ROW_CELLS} 格 · ${gained} 份`);

  await walkTo(page,230,207);await walkTo(page,230,213);await walkTo(page,besideHome.x,besideHome.y);
  await until('the cart is home',async()=>{const c=(await cart(page)).cart;return Math.hypot(c.x-RULES.home.x,c.y-RULES.home.y)<=RULES.unloadReach;});
  assert.match(await prompt(page)??'',new RegExp(`停车卸筐 · ${gained} 份`));
  await act(page);await until('baskets come off',async()=>(await cart(page)).layer.flying>0,1500);await shot(page,'03-unloading');
  v=await cart(page);assert.equal(v.pushing,false);assert.equal(v.items,0);assert.equal(v.layer.tag,null);assert.deepEqual(v.cart,{x:RULES.home.x,y:RULES.home.y});
  assert.equal(cabbages(who.acct)-before,gained,'unloading is a show: the harvest was already in the bag');
  pass('back at home, parking unloads the baskets with a short show and the bag is unchanged');

  await act(page);await walkTo(page,230,213);await walkTo(page,230,205);await act(page);
  v=await cart(page);assert.equal(v.pushing,false);assert(v.parked,'parked in the field');const parked=v.parked!;
  await walkTo(page,226,200);v=await cart(page);assert.deepEqual(v.parked,parked,'it stays where it was left');assert(v.layer.visible);
  await walkTo(page,parked.x-1,parked.y);assert.match(await prompt(page)??'',/推丰收车/);await shot(page,'04-parked-in-field');
  pass('parked in the field it stays there, and can be taken again from beside it');

  await leave(page);v=await cart(page);assert.equal(v.layer.visible,false,'nothing outside the field');
  await enterFarm(page);v=await cart(page);assert.deepEqual(v.cart,{x:RULES.home.x,y:RULES.home.y},'back home on the next visit');
  pass('leaving the field sends the cart home for the next visit');

  const novice=accounts.novice;await leave(page);await logout(page);await login(page,novice);await enterFarm(page);await walkTo(page,besideHome.x,besideHome.y);
  assert.match(await prompt(page)??'',/再手收 3 次解锁/);await act(page);assert.match(await said(page),/手收 10 次后/);
  v=await cart(page);assert.equal(v.pushing,false);assert.match(v.layer.texture,/_1$/,'under a tarp');await shot(page,'05-locked');
  pass('before ten hand harvests the cart sits under a tarp and says how many are left');
};

/** Running past the rows, another window picking first, the socket, the machine and the account. */
const edges=async()=>{
  const {page}=await open(who.token);
  await enterFarm(page);await walkTo(page,besideHome.x,besideHome.y);await act(page);
  const x=farmCellCenter(LAYOUT.path,0).x;await walkTo(page,230,213);await walkTo(page,230,207);await walkTo(page,x,207);
  // Straight up at a run: cells may fall behind the pacing; nothing is refused, and walking back picks the rest.
  await walkTo(page,x,farmCellCenter(LAYOUT.path,LAYOUT.from-1).y,15,true);await pause(1200);
  const missed=left(who.acct);assert.deepEqual(await refusals(page),[],'cells left behind are dropped, not asked for from too far');
  await walkTo(page,x,farmCellCenter(LAYOUT.path,LAYOUT.to+1).y,60);await pause(900);
  for(let r=LAYOUT.to;r>=LAYOUT.from-1;r--){await walkTo(page,x,farmCellCenter(LAYOUT.path,r).y);await pause(700);}
  await until('all picked on the way back',()=>left(who.acct)===0,10_000);
  pass('a fast pass may leave cells behind without any refusal; a slower pass picks the rest',`first pass left ${missed}`);

  // Re-ripen two cells, then take one by hand before the cart comes past: the same request another window would send.
  // The cart is parked meanwhile, so nothing it does can race the setup.
  await walkTo(page,x,farmCellCenter(LAYOUT.path,LAYOUT.from-1).y);await act(page);assert.equal((await cart(page)).pushing,false);
  const writable=new DatabaseSync(file);writable.exec('pragma busy_timeout=5000');
  for(const c of LAYOUT.rows)writable.prepare('update farm_plots set crop=?,growth_ms=60000,growth_target_ms=60000,ready_at=?,growth_at=?,withered_at=0 where owner=? and c=? and r=?').run('cabbage',Date.now()-1,Date.now()-1,who.acct,c,LAYOUT.from);
  const ensure=writable.prepare('select count(*) n from farm_plots where owner=? and r=? and crop is not null').get(who.acct,LAYOUT.from) as {n:number};
  if(ensure.n<2)for(const c of LAYOUT.rows)writable.prepare("insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,growth_at,moist_until) values(?,?,?,'cabbage',?,?,?,?,60000,60000,?,?)").run(who.acct,c,LAYOUT.from,Date.now()-3_600_000,Date.now()-3_600_000,Date.now()-1,`edge-${c}`,Date.now()-1,Date.now()+3_600_000);
  writable.close();
  await page.evaluate(`window.__cziu.send({t:'farm',op:'state',rid:'flow-state-${Date.now()}'})`);await pause(800);
  const [hc,hr]=[LAYOUT.rows[0],LAYOUT.from];await pause(400);
  await page.evaluate(`window.__cziu.send({t:'farm',op:'act',tool:'harvest',c:${hc},r:${hr},dir:1,rid:'flow-hand-${Date.now()}'})`);
  await until('taken by hand first',()=>!plot(who.acct,hc,hr)?.crop);await pause(600);
  const asked=(await frames(page,'"tool":"harvest"')).length,parkedAt=(await cart(page)).parked!;
  await walkTo(page,parkedAt.x,parkedAt.y+1.2);await act(page);assert((await cart(page)).pushing,'taken again');
  for(let r=LAYOUT.from-1;r<=LAYOUT.from+3;r++){await walkTo(page,x,farmCellCenter(LAYOUT.path,r).y);await pause(700);}
  for(let r=LAYOUT.from+2;r>=LAYOUT.from-1;r--){await walkTo(page,x,farmCellCenter(LAYOUT.path,r).y);await pause(700);}
  await until('the other cell picked',()=>!plot(who.acct,LAYOUT.rows[1],LAYOUT.from)?.crop);await pause(500);
  assert.equal((await frames(page,'"tool":"harvest"')).length-asked,1,'the cell already taken is not asked for');assert.deepEqual(await refusals(page),[]);
  pass('a cell already taken by a hand request (the same request another window sends) is not asked for; the cart takes only what is left');

  const items=(await cart(page)).items;
  await page.evaluate(()=>{const all=(window as unknown as {__sockets:WebSocket[]}).__sockets;all[all.length-1].close();});
  await until('offline',async()=>(await net(page)).status!=='online',3000);
  await until('the cart stops while the socket is down',async()=>!(await cart(page)).pushing,2000);
  await until('reconnected',async()=>(await net(page)).status==='online',20_000);await pause(1500);
  const after=await cart(page);
  if(after.here){assert.equal(after.items,items,'the baskets survive a reconnect');}
  else{await enterFarm(page);assert.equal((await cart(page)).items,items);}
  assert.equal((await cart(page)).pushing,false,'after a drop the cart is parked, not pushed blind');
  pass('a socket drop parks the cart; its baskets are still there after reconnecting',`${items} 份`);

  await leave(page);await logout(page);await login(page,accounts.phone320);await enterFarm(page);
  assert.equal((await cart(page)).items,0,'another account never sees these baskets');
  pass('another account on the same page starts with an empty cart');
};

try{
  await (mode==='edges'?edges():flow());
  writeFileSync(join(OUT,`flow-${mode}.json`),JSON.stringify({mode,viewport,touchEmulated:touch,passed:results,pageErrors:errors},null,2),'utf8');
  assert.deepEqual(errors,[],'no uncaught page errors');
  console.log(`${results.length} steps passed on ${mode}`);
}catch(error){
  if(current&&!current.isClosed()){
    await shot(current,'fail');
    console.log('FAIL state',JSON.stringify(await current.evaluate(()=>({prompt:(window as unknown as {__cziu:{prompt():string|null}}).__cziu.prompt(),cart:(window as unknown as {__cziu:{farmCart():unknown}}).__cziu.farmCart(),pos:(window as unknown as {__cziu:{state():unknown}}).__cziu.state(),note:document.getElementById('note')?.innerText??null}))));
  }
  throw error;
}finally{
  await browser.close();db.close();
}
