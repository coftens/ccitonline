async page=>{
 await page.bringToFront();await page.setViewportSize({width:1440,height:900});
 const account=await page.evaluate(async()=>{
  const suffix=String(Date.now()).slice(-9),user='fruitmoveqa_'+suffix;
  const r=await fetch('/campus/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,pass:crypto.randomUUID(),name:'移植验收'+suffix.slice(-3),gender:'undisclosed'})});
  const data=await r.json();if(!r.ok)throw Error(data.error);localStorage.setItem('cziu.token',data.token);return{id:data.account.id,user};
 });
 await page.reload();await page.waitForFunction(()=>window.__cziu?.self()?.acct);
 await page.evaluate(()=>{__cziu.time('11:30',.001);__cziu.teleport(231,212);});await page.waitForTimeout(600);
 await page.evaluate(()=>__cziu.farmMenu());await page.getByRole('button',{name:'领取农具与种子',exact:true}).click();await page.waitForFunction(()=>__cziu.farming().personal.claimed);await page.keyboard.press('Escape');
 return{account,claimed:await page.evaluate(()=>__cziu.farming().personal.claimed)};
}
