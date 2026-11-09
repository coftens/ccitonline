async page=>{
 await page.bringToFront();await page.evaluate(()=>{window.__g05Remote={bag:{...__cziu.self().bag},samples:[]};window.__g05RemoteTimer=setInterval(()=>{const x=__cziu.forestryPeers();if(x.poses.length||x.render.remoteActors.length||x.render.remoteDrops.length)__g05Remote.samples.push({at:Date.now(),state:__cziu.state(),...x});},16);});return{watching:true,owner:await page.evaluate(()=>__cziu.farming().view.owner)};
}
