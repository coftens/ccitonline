async page=>{
 await page.bringToFront();const cdp=await page.context().newCDPSession(page),checks=[],layouts=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 const verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};
 await page.evaluate(()=>{__cziu.time('11:30',.001);window.__g05Walk=async(x,y)=>{const end=Date.now()+22000;try{while(Date.now()<end){const p=__cziu.state(),dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);if(d<.13)return;__cziu.input(dx/d,dy/d,true);await new Promise(r=>setTimeout(r,30));}throw Error('blocked '+JSON.stringify(__cziu.state()));}finally{__cziu.input(0,0);}};});
 if(await page.evaluate(()=>__cziu.farming().view.space==='field')){
  await page.evaluate(async()=>{await __g05Walk(249,208);await __g05Walk(299,208);});const p=await page.evaluate(()=>__cziu.resourceScreen(303,207));await page.mouse.click(p.x,p.y);await page.waitForFunction(()=>__cziu.farming().view.space==='greenhouse');await page.evaluate(async()=>{await __g05Walk(327,134);await __g05Walk(327,128);});
 }
 const before=await page.evaluate(()=>({bag:__cziu.self().bag,tree:__cziu.farming().view.trees.find(t=>t.kind==='apple')}));
 const hold=async(c,r,mobile)=>{const p=await page.evaluate(([c,r])=>__cziu.farmScreen(c,r),[c,r]);if(mobile){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y-8,id:7,radiusX:2,radiusY:2,force:1}]});await page.waitForTimeout(650);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}else{await page.mouse.move(p.x,p.y-8);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();}await page.locator('.farm-device-popup').waitFor();};
 const layout=async(kind,c,r)=>{for(const width of [1440,390,320]){
  const height=width===1440?900:width===390?844:740;await page.keyboard.press('Escape');await page.setViewportSize({width,height});await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:width<600});await page.waitForTimeout(250);await hold(c,r,width<600);
  const result=await page.evaluate(([c,r])=>{const p=document.querySelector('.farm-device-popup'),b=p.getBoundingClientRect(),t=__cziu.farmPopupTarget(c,r).bounds,h=document.querySelector('[aria-label="物品栏"]').getBoundingClientRect(),s=document.getElementById('stick'),sb=s.getBoundingClientRect();return{rect:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},target:t,hudTop:h.top,clear:b.bottom<=t.top-7||b.top>=t.bottom+7||b.left>=t.right+7||b.right<=t.left-7,hudClear:b.bottom<=h.top-7,stickClear:s.hidden||b.bottom<=sb.top-7||b.top>=sb.bottom+7||b.left>=sb.right+7||b.right<=sb.left-7,overflow:p.scrollWidth>p.clientWidth+1,scroll:p.scrollHeight>p.clientHeight,buttons:[...p.querySelectorAll('button')].filter(x=>!x.hidden).map(x=>({name:x.textContent,height:x.getBoundingClientRect().height}))};},[c,r]);
  layouts.push({kind,width,...result});verify(`${width} ${kind} actual canopy clear`,result.clear);verify(`${width} ${kind} popup stays clear of toolbar joystick and viewport`,result.hudClear&&result.stickClear&&result.rect.left>=8&&result.rect.right<=width-8&&!result.overflow);await page.screenshot({path:`output/playwright/g05-${kind}-${width}-popup-clearance.png`});
 }};
 try{
  const first=page.getByRole('button',{name:/^物品 1：/});if(await first.getAttribute('aria-pressed')==='true')await first.click();
  if(await page.evaluate(()=>__cziu.farming().view.space==='greenhouse')){
  await layout('apple',98,8);await page.keyboard.press('Escape');
  verify('management inspection preserves three gold apples and inventory',await page.evaluate(before=>{const tree=__cziu.farming().view.trees.find(t=>t.kind==='apple');return tree.id===before.tree.id&&tree.fruitCount===3&&tree.quality==='gold'&&JSON.stringify(__cziu.self().bag)===JSON.stringify(before.bag);},before));
  await page.evaluate(async()=>{await __g05Walk(327,134);await __g05Walk(338,134);});const door=await page.evaluate(()=>__cziu.resourceScreen(340,135));await page.mouse.click(door.x,door.y);await page.waitForFunction(()=>__cziu.farming().view?.space==='field');
  }
  await page.evaluate(async()=>{await __g05Walk(237,208);await __g05Walk(237,202);});await layout('mushroom',54,44);await page.keyboard.press('Escape');
  await page.evaluate(async()=>{await __g05Walk(237,208);await __g05Walk(249,208);});await layout('mystic',60,47);await page.keyboard.press('Escape');
  verify('tree inspections and walking do not alter inventory',await page.evaluate(before=>JSON.stringify(__cziu.self().bag)===JSON.stringify(before.bag),before));
  verify('no page errors',errors.length===0);return{checks,layouts,errors,physicalPhone:false};
 }finally{await page.setViewportSize({width:1440,height:900});await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});await cdp.detach();}
}
