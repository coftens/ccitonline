async page=>{
  await page.goto('http://127.0.0.1:5257/campus/');await page.setViewportSize({width:1440,height:900});
  await page.evaluate(async()=>{const r=await fetch('/campus/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:'hudaudio_'+String(Date.now()).slice(-8),pass:crypto.randomUUID(),name:'季节音效验收',gender:'undisclosed'})}),d=await r.json();if(!r.ok)throw Error(d.error);localStorage.setItem('cziu.token',d.token);});
  await page.reload();await page.waitForFunction(()=>window.__cziu?.self()?.acct);await page.evaluate(()=>{__cziu.time('11:30',.001);__cziu.teleport(231,212);});await page.waitForTimeout(700);
  await page.getByRole('button',{name:'校园菜单',exact:true}).click();await page.locator('#more-panel .hud-where').waitFor({state:'visible'});
  if(await page.locator('#hud > .hud-where').count())throw Error('old status still covers map');
  await page.locator('#more-panel .close').click();
  await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'领取农具与种子',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().personal.claimed);
  await page.keyboard.press('Escape');await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'进入我的农田',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().view?.mine);await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'物品 2：水壶',exact:true}).click();
  await page.bringToFront();await page.evaluate(()=>__cziu.input(1,0,true));try{await page.waitForFunction(()=>__cziu.state().x>233.7);}finally{await page.evaluate(()=>__cziu.input(0,0));}
  const p=await page.evaluate(()=>__cziu.farmScreen(51,48));await page.mouse.move(p.x,p.y);await page.mouse.down();await page.waitForTimeout(120);await page.mouse.up();
  await page.waitForFunction(()=>__cziu.farming().view.plots.find(p=>p.c===51&&p.r===48)?.wateredAt>0);
  await page.waitForTimeout(700);
  const audio=await page.evaluate(()=>__cziu.farmAudio());if(!audio.recent.some(e=>e.cue==='water'&&e.played&&e.voices>0))throw Error('no confirmed water sound');
  return {claimed:true,watered:true,audio,calendar:await page.locator('#season-hud').innerText()};
}
