async page=>{
  const results=[];
  for(const [name,width,height]of [['pc',1440,900],['landscape',844,390],['portrait',390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(350);
    const state=await page.evaluate(async()=>{
      const s=document.getElementById('season-hud'),b=s.getBoundingClientRect(),style=getComputedStyle(s),icon=s.querySelector('.season-hud-icon'),im=new Image();im.src=getComputedStyle(icon).backgroundImage.slice(5,-2);await im.decode();
      const hot=document.querySelector('.farm-hud'),top=document.querySelector('.farm-top-controls');
      return {season:s.innerText,rect:b.toJSON(),columns:style.gridTemplateColumns,icon:[im.naturalWidth,im.naturalHeight],legacyVisible:[...document.querySelectorAll('.hud-where,#task-tracker')].some(e=>e.getBoundingClientRect().height>0),hotbar:hot?.getBoundingClientRect().toJSON(),top:top?.getBoundingClientRect().toJSON(),doc:document.documentElement.scrollWidth};
    });
    const scale=name==='pc'?3:2;
    if(state.rect.width!==72*scale||state.rect.height!==57*scale||state.rect.right>width||state.legacyVisible||state.icon[0]!==12||state.icon[1]!==32||state.doc>width)throw Error('HUD layout '+name+': '+JSON.stringify(state));
    if(state.top&&state.top.width>0&&state.rect.right>state.top.x)throw Error('calendar overlaps corner controls');
    await page.screenshot({path:'output/playwright/hud-audio-20261110/06-clock-farm-'+name+'.png'});results.push({name,...state});
  }
  await page.setViewportSize({width:1440,height:900});
  return results;
}
