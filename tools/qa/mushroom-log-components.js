async page=>{
 const errors=[],onError=e=>errors.push(e.message);page.on('pageerror',onError);
 try{
  await page.goto('http://127.0.0.1:5223/@fs/C:/www/online-g05-input/tools/qa/mushroom-log-input.html');await page.waitForFunction(()=>window.mushroomInput?.passed);const input=await page.evaluate(()=>window.mushroomInput);
  await page.goto('http://127.0.0.1:5223/@fs/C:/www/online-g05-input/tools/qa/mushroom-log-render.html');await page.waitForFunction(()=>window.mushroomRender?.passed);const render=await page.evaluate(()=>window.mushroomRender);
  await page.screenshot({path:'output/playwright/mushroom-log-client-20261109/production-layer.png'});if(errors.length)throw Error(errors.join('\n'));return{input,render,errors};
 }finally{page.off('pageerror',onError);}
}
