async page=>{
 const checks=[],verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};await page.bringToFront();
 if(await page.evaluate(()=>__cziu.farming().view?.space!=='greenhouse')){
  // Resume after a failed navigation path using the public leave/enter menu, with no active move.
  await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'返回校园',exact:true}).click();await page.waitForFunction(()=>!__cziu.farming().view);await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'进入我的农田',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().view?.mine);
  await page.evaluate(()=>__g05Walk(299,208));const door=await page.evaluate(()=>__cziu.resourceScreen(303,207));await page.mouse.click(door.x,door.y);await page.waitForFunction(()=>__cziu.farming().view.space==='greenhouse');
 }
 await page.evaluate(async()=>{await __g05Walk(327,134);await __g05Walk(327,128);});
 const before=await page.evaluate(()=>({tree:__cziu.farming().view.trees.find(t=>t.kind==='apple'),bag:{...__cziu.self().bag},coins:__cziu.self().coins}));
 const p=await page.evaluate(()=>__cziu.farmScreen(98,8));await page.mouse.move(p.x,p.y-8);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();await page.getByRole('button',{name:'移植整树',exact:true}).click();await page.waitForFunction(()=>__cziu.farmTreeMove().intent?.kind==='fruit');const intent=await page.evaluate(()=>__cziu.farmTreeMove().intent.id);
 await page.evaluate(async()=>{await __g05Walk(327,132);await __g05Walk(340,132.6);});verify('fruit intent stays accepted while walking to exit',await page.evaluate(id=>__cziu.farmTreeMove().intent?.id===id,intent));const exit=await page.evaluate(()=>__cziu.resourceScreen(340,135));await page.mouse.click(exit.x,exit.y);await page.waitForFunction(()=>__cziu.farming().view.space==='field');
 verify('correct actual exit preserves fruit move intent',await page.evaluate(id=>__cziu.farmTreeMove().intent?.id===id,intent));
 await page.evaluate(()=>__g05Walk(265,208));const back=await page.evaluate(()=>__cziu.farmScreen(68,47));await page.mouse.move(back.x,back.y);await page.waitForTimeout(100);await page.screenshot({path:'output/g05-fruit-live-20261109/field-return-preview.png'});await page.mouse.click(back.x,back.y);await page.waitForFunction(()=>__cziu.farming().view.trees.some(t=>t.kind==='apple'&&t.c===68&&t.r===47));
 const after=await page.evaluate(()=>({tree:__cziu.farming().view.trees.find(t=>t.kind==='apple'),trees:__cziu.farming().view.trees.length,bag:{...__cziu.self().bag},coins:__cziu.self().coins,intent:__cziu.farmTreeMove().intent}));
 verify('return preserves tree identity mature age growth and all gold fruit',after.tree.id===before.tree.id&&after.tree.matureAt===before.tree.matureAt&&after.tree.growthMs===before.tree.growthMs&&after.tree.fruitCount===3&&after.tree.quality==='gold');verify('return changes neither bag nor coins',JSON.stringify(after.bag)===JSON.stringify(before.bag)&&after.coins===before.coins);verify('return increments revision once and clears intent',after.tree.revision===before.tree.revision+1&&!after.intent&&after.trees===1);
 await page.waitForTimeout(800);await page.screenshot({path:'output/g05-fruit-live-20261109/field-return-planted.png'});return{checks,before,after,intent};
}
