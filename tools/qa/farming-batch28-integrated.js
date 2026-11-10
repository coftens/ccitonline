async page=>{
 const base='http://127.0.0.1:5208',root='C:/www/online',results=[],errors=[];
 const onError=e=>errors.push(e.message);page.on('pageerror',onError);
 try{
  for(const [file,key]of [['planter-move-input.html','planterInput'],['planter-move-render.html','planterRender'],['mushroom-log-input.html','mushroomInput'],['mushroom-log-render.html','mushroomRender'],['quality-saplings-components.html','qualitySaplings']]){
   await page.goto(`${base}/@fs/${root}/tools/qa/${file}`);
   await page.waitForFunction(key=>window[key]?.passed,key,{timeout:30000});
   results.push({file,result:await page.evaluate(key=>window[key],key)});
  }
  await page.screenshot({path:'output/farming-special-woodland-20261109/batch28-sapling-contact.png',fullPage:true});
  if(errors.length)throw Error(errors.join('\n'));
  return {passed:true,results,errors,limitations:['Production UI/controller and Phaser fixtures on the merged source. Not live game inventory, physical phone or natural economy evidence.']};
 }finally{page.off('pageerror',onError);}
}
