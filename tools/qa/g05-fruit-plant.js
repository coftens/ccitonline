async page=>{
 await page.bringToFront();const checks=[],verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};
 await page.getByRole('tab',{name:'苗木',exact:true}).click();await page.getByRole('button',{name:'苹果树苗 秋季结果 · 100币',exact:true}).click();
 const coins=await page.evaluate(()=>__cziu.self().coins);await page.getByRole('button',{name:'购买树苗',exact:true}).click();await page.waitForFunction(()=>__cziu.self().bag.farm_sapling_apple===1);
 verify('real shop purchase spends 100 coins',await page.evaluate(n=>__cziu.self().coins===n-100,coins));
 await page.keyboard.press('Escape');await page.evaluate(()=>{__cziu.time('11:30',.001);__cziu.teleport(231,212);});await page.waitForTimeout(600);await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'进入我的农田',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().view?.mine);
 await page.evaluate(()=>{window.__g05Walk=async(x,y)=>{const end=Date.now()+22000;try{while(Date.now()<end){const p=__cziu.state(),dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);if(d<.13)return;__cziu.input(dx/d,dy/d,true);await new Promise(r=>setTimeout(r,30));}throw Error('blocked '+JSON.stringify(__cziu.state()));}finally{__cziu.input(0,0);}};});
 await page.evaluate(()=>__g05Walk(257,208));await page.keyboard.press('b');
 const a=page.getByRole('button',{name:/^第\d+格，苹果树苗，/}),b=page.getByRole('button',{name:/^第4格，/});await a.scrollIntoViewIfNeeded();const x=await a.boundingBox(),y=await b.boundingBox();await page.mouse.move(x.x+x.width/2,x.y+x.height/2);await page.mouse.down();await page.waitForTimeout(180);await page.mouse.move(y.x+y.width/2,y.y+y.height/2,{steps:8});await page.mouse.up();await page.waitForTimeout(200);await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'物品 4：苹果树苗',exact:true}).click();const p=await page.evaluate(()=>__cziu.farmScreen(64,47));await page.mouse.click(p.x,p.y);await page.waitForFunction(()=>__cziu.farming().view.trees.some(t=>t.kind==='apple'&&t.c===64&&t.r===47));
 verify('real ground planting spends the sapling',await page.evaluate(()=>(__cziu.self().bag.farm_sapling_apple??0)===0));
 await page.screenshot({path:'output/g05-fruit-live-20261109/real-planted.png'});
 return{checks,tree:await page.evaluate(()=>__cziu.farming().view.trees[0]),bag:await page.evaluate(()=>__cziu.self().bag),coins:await page.evaluate(()=>__cziu.self().coins)};
}
