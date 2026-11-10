async page=>{
  await page.bringToFront();
  if(await page.evaluate(()=>!!__cziu.farming().view)){
  await page.getByRole('button',{name:'物品 3：收获篮',exact:true}).click();
  const plot=await page.evaluate(()=>__cziu.farming().view.plots.find(p=>p.c===51&&p.r===48));
  const wait=Math.max(0,(plot.readyAt||plot.wateredAt+45000)-Date.now()+300);
  if(wait>46000)throw Error('tutorial maturity unexpectedly distant');if(wait)await page.waitForTimeout(wait);
  const p=await page.evaluate(()=>__cziu.farmScreen(51,48));await page.mouse.move(p.x,p.y);await page.mouse.down();await page.waitForTimeout(120);await page.mouse.up();
  await page.waitForFunction(()=>__cziu.self().bag.crop_cabbage===6);await page.waitForTimeout(600);
  await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'返回校园',exact:true}).click();await page.waitForFunction(()=>!__cziu.farming().view);
  }
  const harvest=await page.evaluate(()=>__cziu.farmAudio().recent.findLast(e=>e.cue==='harvest'));if(!harvest?.played)throw Error('harvest lacks confirmed audio');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>__cziu.teleport(608,584));await page.waitForTimeout(700);await page.keyboard.press('e');
  await page.getByRole('button',{name:'补上4份白菜',exact:true}).click();await page.waitForFunction(()=>__cziu.self().farmOrders.firstSupply.delivered);await page.waitForTimeout(250);
  const supply=await page.evaluate(()=>__cziu.farmAudio().recent.findLast(e=>e.cue==='basket'));if(!supply?.played)throw Error('first supply lacks basket sound');
  await page.keyboard.press('Escape');await page.keyboard.press('e');await page.getByRole('button',{name:/拌.*餐|拌.*菜|制作.*拌/}).click();await page.waitForFunction(()=>__cziu.self().bag.farm_salad===1);await page.keyboard.press('Escape');
  const scenes=[];
  for(const[name,width,height]of [['pc',1440,900],['landscape',844,390],['portrait',390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(400);
    const s=await page.evaluate(()=>({text:document.getElementById('season-hud').innerText,rect:document.getElementById('season-hud').getBoundingClientRect().toJSON(),oldVisible:[...document.querySelectorAll('.hud-where,#task-tracker')].some(e=>e.getBoundingClientRect().height>0),hotVisible:document.querySelector('.farm-hud').getBoundingClientRect().height>0}));
    if(s.oldVisible||s.hotVisible||!/周[一二三四五六日] \d日/.test(s.text))throw Error('campus visibility '+JSON.stringify(s));
    await page.screenshot({path:'output/playwright/hud-audio-20261110/03-campus-'+name+'.png'});scenes.push({name,...s});
  }
  await page.getByRole('button',{name:'校园菜单',exact:true}).click();await page.locator('#more-panel .hud-where').waitFor({state:'visible'});await page.screenshot({path:'output/playwright/hud-audio-20261110/04-menu-portrait.png'});await page.locator('#more-panel .close').click();
  return {harvest,supply,scenes,balance:await page.evaluate(()=>({cabbage:__cziu.self().bag.crop_cabbage??0,salad:__cziu.self().bag.farm_salad??0})),audio:await page.evaluate(()=>__cziu.farmAudio())};
}
