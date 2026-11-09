async page => {
 const errors=[],warnings=[],onError=e=>errors.push(e.message),onConsole=m=>{if(m.type()==='warning')warnings.push(m.text());};
 page.on('pageerror',onError);page.on('console',onConsole);
 try{
  await page.reload();await page.waitForFunction(()=>window.mushroomArt?.ready);
  const result=await page.evaluate(()=>({passed:window.mushroomArt.passed,checks:window.mushroomArt.checks,limitations:window.mushroomArt.limitations}));
  await page.screenshot({path:'output/playwright/mushroom-log-art-20261109/contact-final.png',fullPage:true});
  if(!result.passed||errors.length)throw Error('Mushroom log production art validation failed');
  return {...result,errors,warnings};
 }finally{page.off('pageerror',onError);page.off('console',onConsole);}
}
