async page=>{
 const trace=[],cdp=await page.context().newCDPSession(page),read=()=>page.evaluate(()=>({tap:__cziu.farmTruffle().tap,dig:__cziu.farmTruffle().dig,input:__cziu.farming().input,pos:__cziu.state(),xp:__cziu.farming().personal.xp}));
 await page.bringToFront();await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true});await page.waitForTimeout(700);
 const p=await page.evaluate(()=>{const s=__cziu.farmTruffle().state,t=s.outing.points[s.outing.index];return __cziu.farmScreen(t.c,t.r);});trace.push({before:await read(),p});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:1}]});await page.waitForTimeout(80);trace.push({down:await read()});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(90);trace.push({released:await read()});
 await page.keyboard.press('Escape');await page.waitForTimeout(900);trace.push({cancelled:await read()});await cdp.detach();return trace;
}
