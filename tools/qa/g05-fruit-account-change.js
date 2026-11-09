async page=>{
 const checks=[],verify=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name);};await page.bringToFront();
 const first=page.getByRole('button',{name:/^物品 1：/});if(await first.getAttribute('aria-pressed')!=='true')await first.click();await first.click();
 const before=await page.evaluate(()=>({account:__cziu.self().acct,tree:__cziu.farming().view.trees.find(t=>t.kind==='apple'),bag:{...__cziu.self().bag}}));
 const p=await page.evaluate(()=>__cziu.farmScreen(68,47));await page.mouse.move(p.x,p.y-8);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();await page.getByRole('button',{name:'移植整树',exact:true}).click();await page.waitForFunction(()=>__cziu.farmTreeMove().intent?.kind==='fruit');const oldIntent=await page.evaluate(()=>__cziu.farmTreeMove().intent.id);
 const other=await page.evaluate(async()=>{const user='fruitaltqa_'+String(Date.now()).slice(-8);const response=await fetch('/campus/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,pass:crypto.randomUUID(),name:'账号隔离验收',gender:'undisclosed'})});const data=await response.json();if(!response.ok)throw Error(data.error);localStorage.setItem('cziu.token',data.token);return{id:data.account.id};});
 await page.reload();await page.waitForFunction(id=>window.__cziu?.self()?.acct===id,other.id);
 const after=await page.evaluate(()=>({account:__cziu.self().acct,view:__cziu.farming().view,intent:__cziu.farmTreeMove().intent,personalIntent:__cziu.farming().personal.treeMove??null,bag:{...__cziu.self().bag}}));
 verify('reload authenticates the different dedicated account',after.account===other.id&&after.account!==before.account);
 verify('old private farm and old signed intent do not appear under new account',!after.view&&!after.intent&&!after.personalIntent);
 verify('new account receives no apple fruit or sapling from old active move',!after.bag.fruit_apple&&!after.bag.farm_sapling_apple);
 await page.screenshot({path:'output/g05-fruit-live-20261109/new-account-no-old-intent.png'});
 return{checks,before,after,oldIntent,otherAccount:other.id,limits:['Dedicated second registration and reload authentication, not the full human login form flow. No old token was copied or printed.']};
}
