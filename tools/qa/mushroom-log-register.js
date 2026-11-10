async page=>{
 await page.goto('http://127.0.0.1:5223/campus/');await page.setViewportSize({width:1440,height:900});
 const account=await page.evaluate(async()=>{const user='mushroomqa_'+String(Date.now()).slice(-8),r=await fetch('/campus/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,pass:crypto.randomUUID(),name:'菌木场景验收',gender:'undisclosed'})}),data=await r.json();if(!r.ok)throw Error(data.error);localStorage.setItem('cziu.token',data.token);return{id:data.account.id,user};});
 await page.reload();await page.waitForFunction(()=>window.__cziu?.self()?.acct);await page.evaluate(()=>__cziu.teleport(231,212));await page.waitForTimeout(500);await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'领取农具与种子',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().personal.claimed);await page.keyboard.press('Escape');return{account};
}
