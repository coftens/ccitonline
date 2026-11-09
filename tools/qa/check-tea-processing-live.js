async page=>{
 const url=new URL(page.url()),fixturePort=Number(url.searchParams.get('teaFixturePort'));
 if(!['localhost','127.0.0.1'].includes(url.hostname)||!Number.isInteger(fixturePort)||fixturePort<1)throw Error('Open the isolated --preview clientUrl first');
 const fixtureUrl=`http://127.0.0.1:${fixturePort}`,session=await(await page.request.get(`${fixtureUrl}/session`)).json();
 const cases=[],errors=[],assert=(name,ok)=>{cases.push({name,passed:!!ok});if(!ok)throw Error(name);};
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.addInitScript(({token})=>{
  localStorage.setItem('cziu.token',token);
  const Original=window.WebSocket;window.__teaEvents=[];window.__teaSent=[];
  // Observe the production connection; no farm mutations are simulated by this wrapper.
  window.WebSocket=class extends Original{
   constructor(...args){super(...args);window.__teaSocket=this;this.addEventListener('message',event=>{
    if(typeof event.data!=='string')return;const m=JSON.parse(event.data);
    if(['farm','self','toast'].includes(m.t))window.__teaEvents.push({at:Date.now(),message:m});
   });}
   send(data){if(typeof data==='string'){const m=JSON.parse(data);if(['farm','use'].includes(m.t))window.__teaSent.push({at:Date.now(),message:m});}return super.send(data);}
  };
 },{token:session.token});
 await page.setViewportSize({width:1280,height:800});await page.reload();
 await page.waitForFunction(acct=>window.__cziu?.self()?.acct===acct,session.acct,{timeout:30000});
 // Existing test hook only positions the new account at the public gate and sets display daylight.
 await page.evaluate(()=>{__cziu.teleport(231,212);__cziu.time('11:00');});
 await page.getByRole('button',{name:'E校园实践园 · 进入个人菜园',exact:true}).click();
 await page.getByRole('button',{name:'进入我的农田',exact:true}).click();
 await page.waitForFunction(()=>__cziu.farming().view?.mine&&__cziu.farming().view.facilities.some(f=>f.c===51&&f.r===47));
 const before=await(await page.request.get(`${fixtureUrl}/state`)).json();
 assert('fresh preview has exactly two raw leaves and no pickled products',before.bag.farm_tea_leaf===2&&!before.bag.farm_pickle_tea_leaf&&!before.job);
 await page.getByRole('button',{name:'物品 1：茶叶',exact:true}).click();
 let screen=await page.evaluate(()=>__cziu.farmScreen(51,47));
 await page.mouse.click(screen.x,screen.y-12);
 await page.waitForFunction(()=>__cziu.farming().view?.facilities.some(f=>f.c===51&&f.job));
 const started=await(await page.request.get(`${fixtureUrl}/state`)).json();
 assert('real scene click consumes exactly one leaf',started.bag.farm_tea_leaf===1&&started.job.input==='farm_tea_leaf'&&started.job.source==='bag');
 assert('server stores a five-minute two-portion batch',started.job.readyAt-started.job.startedAt===300000&&started.job.output==='farm_pickle_tea_leaf'&&started.job.count===2);
 assert('direct scene start opens no optional machine panel',await page.locator('.farm-machine-popup').count()===0);
 await page.screenshot({path:'output/tea-processing-20261109/live-working.png'});
 const ready=await(await page.request.post(`${fixtureUrl}/ready`)).json();assert('isolated elapsed-time fixture only accelerates the existing batch',ready.ok);
 // The fixture changes the isolated server row. Fetch fresh authoritative state using its read-only operation.
 await page.evaluate(()=>__teaSocket.send(JSON.stringify({t:'farm',op:'state'})));
 await page.waitForFunction(()=>__cziu.farmFacilities().facilities.some(f=>f.c===51&&f.readyVisible));
 await page.screenshot({path:'output/tea-processing-20261109/live-ready.png'});
 screen=await page.evaluate(()=>__cziu.farmScreen(51,47));await page.mouse.click(screen.x,screen.y-12);
 await page.waitForFunction(()=>__cziu.self().bag.farm_pickle_tea_leaf===2);
 const collected=await(await page.request.get(`${fixtureUrl}/state`)).json();
 assert('real scene pickup yields exactly two and clears the batch',collected.bag.farm_pickle_tea_leaf===2&&collected.bag.farm_tea_leaf===1&&collected.job===null);
 assert('server confirms actual tea pickup feedback',await page.evaluate(()=>__teaEvents.some(e=>e.message.t==='farm'&&e.message.effect?.item==='farm_pickle_tea_leaf'&&e.message.effect.count===2)));
 await page.getByRole('button',{name:'背包',exact:true}).click();
 await page.getByRole('button',{name:'第2格，腌茶叶，数量2',exact:true}).click();
 const hungerBefore=await page.evaluate(()=>__cziu.self().hunger);
 await page.getByRole('button',{name:'吃掉（饱腹 +22）',exact:true}).click();
 await page.waitForFunction(()=>__cziu.self().bag.farm_pickle_tea_leaf===1);
 const eaten=await(await page.request.get(`${fixtureUrl}/state`)).json(),hungerAfter=await page.evaluate(()=>__cziu.self().hunger);
 assert('backpack eat spends one real portion and restores hunger',eaten.bag.farm_pickle_tea_leaf===1&&hungerAfter-hungerBefore>21.5&&hungerAfter-hungerBefore<=22.1);
 await page.screenshot({path:'output/tea-processing-20261109/live-eaten.png'});
 const messages=await page.evaluate(()=>__teaSent.map(e=>({t:e.message.t,op:e.message.op,item:e.message.item})));
 assert('one production start one collect and one eat crossed WebSocket',messages.filter(m=>m.op==='machine-start').length===1&&messages.filter(m=>m.op==='machine-collect').length===1&&messages.filter(m=>m.t==='use'&&m.item==='farm_pickle_tea_leaf').length===1);
 assert('game page has no uncaught or console errors',errors.length===0);
 return {passed:true,cases,before,started,collected,eaten,hungerBefore,hungerAfter,messages,errors,limitations:[
  'Real desktop game DOM/canvas -> production WebSocket -> separate SQLite database; new disposable account.',
  'Raw leaves, jar, inventory order and cleared cells are setup fixtures; no final tea pickle is granted.',
  'Only public-gate positioning uses an existing test hook; all enter/start/collect/eat mutations are UI clicks.',
  'Existing job timestamps are accelerated; refresh sends a read-only farm state message.',
  'No physical phone, natural waiting, live production data or student retention claim.']};
}
