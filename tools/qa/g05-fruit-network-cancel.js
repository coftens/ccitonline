async page=>{
 const checks=[],trace=[],verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};let previous=null,cancelSeen=false,replayed=false;
 // Replay only one previously received farming snapshot after the real cancellation response.
 // WebSocket itself is ordered; this is an explicit delayed application-snapshot robustness probe.
 await page.routeWebSocket('**/campus/ws',ws=>{
  const server=ws.connectToServer();server.onMessage(message=>{
   let data;try{data=JSON.parse(String(message));}catch{}
   if(data?.t==='farm'){
    const id=data.personal?.treeMove?.id??null;trace.push({direction:'received',intent:id});
    if(id&&!cancelSeen)previous=message;
    if(cancelSeen&&!id&&previous&&!replayed){replayed=true;ws.send(message);setTimeout(()=>{ws.send(previous);trace.push({direction:'replayed',intent:JSON.parse(String(previous)).personal.treeMove.id});},150);return;}
   }
   ws.send(message);
  });
  ws.onMessage(message=>{let data;try{data=JSON.parse(String(message));}catch{}if(data?.t==='farm'){trace.push({direction:'sent',op:data.op,intentId:data.intentId??null});if(data.op==='tree-move-cancel')cancelSeen=true;}server.send(message);});
 });
 await page.reload();await page.waitForFunction(()=>window.__cziu?.self()?.acct);await page.evaluate(()=>{__cziu.time('11:30',.001);window.__g05Walk=async(x,y)=>{const end=Date.now()+22000;try{while(Date.now()<end){const p=__cziu.state(),dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);if(d<.13)return;__cziu.input(dx/d,dy/d,true);await new Promise(r=>setTimeout(r,30));}throw Error('blocked '+JSON.stringify(__cziu.state()));}finally{__cziu.input(0,0);}};});
 if(!await page.evaluate(()=>__cziu.farming().view?.mine)){await page.evaluate(()=>__cziu.teleport(231,212));await page.waitForTimeout(500);await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'进入我的农田',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().view?.mine);}
 const first=page.getByRole('button',{name:/^物品 1：/});if(await first.getAttribute('aria-pressed')!=='true')await first.click();await first.click();await page.evaluate(()=>__g05Walk(265,208));
 const before=await page.evaluate(()=>({tree:__cziu.farming().view.trees.find(t=>t.kind==='apple'),bag:{...__cziu.self().bag},coins:__cziu.self().coins}));
 const begin=async()=>{const p=await page.evaluate(()=>__cziu.farmScreen(68,47));await page.mouse.move(p.x,p.y-8);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();await page.getByRole('button',{name:'移植整树',exact:true}).click();await page.waitForFunction(()=>__cziu.farmTreeMove().intent?.kind==='fruit');return page.evaluate(()=>__cziu.farmTreeMove().intent.id);};
 const canceledId=await begin();await page.keyboard.press('Escape');await page.waitForTimeout(600);
 verify('real server intent snapshot was replayed after the real null cancellation response',replayed&&trace.some(e=>e.direction==='replayed'&&e.intent===canceledId));
 verify('late server snapshot does not revive canceled preview',await page.evaluate(()=>!__cziu.farmTreeMove().intent));
 verify('cancellation sent once with no phantom commit',trace.filter(e=>e.direction==='sent'&&e.op==='tree-move-cancel'&&e.intentId===canceledId).length===1&&!trace.some(e=>e.direction==='sent'&&e.op==='tree-move-commit'));
 await page.waitForTimeout(1200);verify('later real server updates still leave preview hidden',await page.evaluate(()=>!__cziu.farmTreeMove().intent));
 const newId=await begin();verify('new real intent remains usable after old snapshot replay',newId!==canceledId);await first.click();await page.waitForFunction(()=>!__cziu.farmTreeMove().intent);await page.waitForTimeout(400);
 verify('selecting a real hotbar tool cancels the new server intent',trace.some(e=>e.direction==='sent'&&e.op==='tree-move-cancel'&&e.intentId===newId));
 const after=await page.evaluate(()=>({tree:__cziu.farming().view.trees.find(t=>t.kind==='apple'),bag:{...__cziu.self().bag},coins:__cziu.self().coins,intent:__cziu.farming().personal.treeMove}));
 verify('all cancellations preserve tree identity revision fruit inventory and coins',before.tree.id===after.tree.id&&before.tree.revision===after.tree.revision&&after.tree.fruitCount===3&&JSON.stringify(before.bag)===JSON.stringify(after.bag)&&before.coins===after.coins&&!after.intent);
 await page.screenshot({path:'output/g05-fruit-live-20261109/canceled-after-replay.png'});return{checks,canceledId,newId,before,after,trace,limits:['Real client/server farming messages with one explicit replay of an earlier genuine server snapshot; not a naturally reordered WebSocket stream.']};
}
