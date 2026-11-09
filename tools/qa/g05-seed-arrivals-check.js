async page => {
  const errors=[],onError=e=>errors.push(e.message),evidence='output/playwright/g05-seed-arrivals-20261109';
  page.on('pageerror',onError);
  try{
    await page.reload();
    await page.waitForFunction(()=>window.g05SeedArrival?.ready);
    const result=await page.evaluate(()=>({passed:window.g05SeedArrival.passed,checks:window.g05SeedArrival.checks,renderType:window.g05SeedArrival.renderType,limits:window.g05SeedArrival.limits}));
    if(!result.passed)throw Error('Production seed layer checks failed');
    await page.evaluate(()=>window.g05SeedArrival.demo());
    await page.waitForTimeout(120);
    await page.screenshot({path:`${evidence}/falling.png`});
    await page.waitForTimeout(220);
    await page.screenshot({path:`${evidence}/soil-contact.png`});
    if(errors.length)throw Error(errors.join('\n'));
    return {...result,errors};
  }finally{page.off('pageerror',onError);}
}
