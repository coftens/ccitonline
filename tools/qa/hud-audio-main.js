async page=>{
  const tap=async(c,r)=>{const p=await page.evaluate(([c,r])=>__cziu.farmScreen(c,r),[c,r]);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.waitForTimeout(120);await page.mouse.up();await page.waitForTimeout(650);};
  await page.getByRole('button',{name:'物品 2：水壶',exact:true}).click();
  if(!await page.evaluate(()=>__cziu.farming().view.plots.find(p=>p.c===51&&p.r===48)?.wateredAt)){
    await page.bringToFront();await page.evaluate(()=>__cziu.input(1,0,true));try{await page.waitForFunction(()=>__cziu.state().x>233.7);}finally{await page.evaluate(()=>__cziu.input(0,0));}
    await tap(51,48);
  }
  await page.waitForFunction(()=>__cziu.farming().view.plots.find(p=>p.c===51&&p.r===48)?.wateredAt>0);
  const water=await page.evaluate(()=>__cziu.farmAudio().recent.findLast(e=>e.cue==='water'));
  if(!water?.played||!water.voices)throw Error('confirmed watering did not make voices');
  await page.getByRole('button',{name:'物品 1：锄头',exact:true}).click();await tap(52,47);
  await page.waitForFunction(()=>__cziu.farming().view.plots.some(p=>p.c===52&&p.r===47));
  await page.getByRole('button',{name:'物品 7：小白菜种子',exact:true}).click();await tap(52,47);
  await page.waitForFunction(()=>__cziu.farming().view.plots.some(p=>p.c===52&&p.r===47&&p.crop==='cabbage'));
  await page.keyboard.press('b');const source=page.locator('#bag button[data-inventory-index="6"]'),target=page.locator('#bag button[data-inventory-index="8"]');
  await source.scrollIntoViewIfNeeded();const a=await source.boundingBox(),b=await target.boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(220);await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:6});await page.mouse.up();await page.waitForTimeout(350);await page.keyboard.press('Escape');
  const inventory=await page.evaluate(()=>__cziu.farmAudio().recent.findLast(e=>e.cue==='inventory'));if(!inventory?.played)throw Error('accepted inventory swap did not sound');
  // Use the existing sound settings, and perform a real new hoe action while muted.
  await page.evaluate(()=>document.getElementById('tb-sound').click());await page.getByRole('button',{name:'静音',exact:true}).click();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'物品 1：锄头',exact:true}).click();await tap(53,47);await page.waitForFunction(()=>__cziu.farming().view.plots.some(p=>p.c===53&&p.r===47));
  const muted=await page.evaluate(()=>__cziu.farmAudio().recent.findLast(e=>e.cue==='hoe'));if(muted?.reason!=='muted'||muted.voices!==0)throw Error('mute still generated farm sources');
  await page.evaluate(()=>document.getElementById('tb-sound').click());await page.getByRole('button',{name:'取消静音',exact:true}).click();await page.keyboard.press('Escape');
  await page.screenshot({path:'output/playwright/hud-audio-20261110/02-farm-flow.png'});
  return {water,inventory,muted,counts:await page.evaluate(()=>({seed:__cziu.self().bag.seed_cabbage,water:__cziu.farming().personal.waterLeft})),audio:await page.evaluate(()=>__cziu.farmAudio())};
}
