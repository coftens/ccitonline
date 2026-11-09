async page=>{
 const url=page.url(),result=[];
 for(const [name,width,height,touch] of [['desktop',1280,720,false],['touch390',390,844,true],['touch320',320,740,true]]){
  const context=await page.context().browser().newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch});
  const target=await context.newPage(),errors=[];target.on('pageerror',e=>errors.push(e.message));
  target.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await target.goto(url);await target.waitForFunction(()=>window.teaQA?.checks.length===14);
  const info=await target.evaluate(()=>({checks:window.teaQA.checks,measure:window.teaQA.measure()}));
  if(!info.checks.every(c=>c.passed)||!info.measure.within||info.measure.scrollWidth>width||errors.length)throw Error(JSON.stringify({name,...info,errors}));
  const button=target.getByRole('button',{name:'投入 1 份',exact:true});
  if(touch)await button.tap();else await button.click();
  const sent=await target.evaluate(()=>window.teaQA.sent.map(m=>({op:m.op,item:m.item})));
  if(sent.length!==3||sent[2].item!=='farm_tea_leaf')throw Error('UI input did not send exact tea leaf');
  await target.screenshot({path:`output/tea-processing-20261109/${name}.png`,fullPage:true});
  result.push({name,viewport:{width,height},touchEmulated:touch,...info,sent,errors});
  await context.close();
 }
 return {passed:true,components:'production farmItemCanvas and farmMachinePopup; local state fixture',screens:result};
}
