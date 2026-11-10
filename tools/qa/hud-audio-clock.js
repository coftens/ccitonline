async page=>{
  await page.bringToFront();await page.waitForFunction(()=>window.__cziu?.self()?.acct);
  const states=[];
  for(const[name,width,height]of [['pc',1440,900],['landscape',844,390],['portrait',390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(350);
    const s=await page.evaluate(async()=>{
      const el=document.getElementById('season-hud'),images=[];
      for(const e of[el,...el.querySelectorAll('.season-hud-icon,.season-hud-weather,.season-hud-hand')]){const im=new Image();im.src=getComputedStyle(e).backgroundImage.slice(5,-2);await im.decode();images.push([im.naturalWidth,im.naturalHeight]);}
      return{text:el.innerText,aria:el.getAttribute('aria-label'),coins:el.querySelector('.season-hud-coins').textContent,actual:__cziu.self().coins,rect:el.getBoundingClientRect().toJSON(),map:document.getElementById('minimap').getBoundingClientRect().toJSON(),images,legacyVisible:[...document.querySelectorAll('.hud-where,#task-tracker')].some(e=>e.getBoundingClientRect().height>0),overflow:document.documentElement.scrollWidth>innerWidth};
    });
    const scale=name==='pc'?3:2;if(s.rect.width!==72*scale||s.rect.height!==57*scale||s.legacyVisible||s.overflow||s.coins!==String(s.actual)||s.rect.right>s.map.x)throw Error('clock layout '+name+': '+JSON.stringify(s));
    await page.screenshot({path:'output/playwright/hud-audio-20261110/05-clock-campus-'+name+'.png'});states.push({name,...s});
  }
  const times=[];
  for(const time of['06:00','12:00','18:00','23:30']){await page.evaluate(t=>__cziu.time(t,1),time);await page.waitForTimeout(300);times.push(await page.evaluate(()=>({clock:document.querySelector('.season-hud-clock').textContent,hand:document.querySelector('.season-hud-hand').style.transform,season:document.getElementById('season-hud').dataset.season})));}
  if(new Set(times.map(t=>t.hand)).size!==4||new Set(times.map(t=>t.season)).size!==1)throw Error('clock hand or farming season drift');
  await page.evaluate(()=>{__cziu.time('11:30',1);__cziu.teleport(231,212);});await page.waitForTimeout(600);await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'进入我的农田',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().view?.mine);await page.keyboard.press('Escape');
  return {states,times};
}
