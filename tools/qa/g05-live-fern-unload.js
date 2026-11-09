async page=>{
 await page.bringToFront();const checks=[],verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};
 const before=await page.evaluate(()=>({tree:__cziu.farming().view.woodTrees.find(t=>t.kind==='fern'),bag:{...__cziu.self().bag}}));
 await page.evaluate(async()=>{await __g05Walk(225,208);await __g05Walk(225,202);});const p=await page.evaluate(()=>__cziu.farmScreen(48,44));await page.mouse.move(p.x,p.y-8);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();await page.getByRole('button',{name:'领取并卸下',exact:true}).click();await page.waitForFunction(()=>!__cziu.farming().view.woodTrees.find(t=>t.kind==='fern').tapper);
 const after=await page.evaluate(()=>({tree:__cziu.farming().view.woodTrees.find(t=>t.kind==='fern'),bag:{...__cziu.self().bag}}));
 verify('unload full fern preserves source ID',after.tree.id===before.tree.id);verify('actual current two-fern batch and bucket return exactly once',after.bag.forage_fiddlehead===(before.bag.forage_fiddlehead??0)+2&&after.bag.farm_tapper===(before.bag.farm_tapper??0)+1);verify('unloaded tree starts a single manual batch',after.tree.specialCycle.mode==='manual'&&after.tree.specialCycle.count===2&&after.tree.specialCycle.sequence===1);
 await page.screenshot({path:'output/playwright/g05-fern-unloaded-real.png'});return{checks,before,after};
}
