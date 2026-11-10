async page=>{
 await page.context().setOffline(false);await page.reload();await page.waitForFunction(()=>window.__cziu?.self()?.acct&&__cziu.farming().view?.mine);await page.evaluate(()=>{__cziu.time('11:30',.001);window.__mushroomWalk=async(x,y)=>{const end=Date.now()+22000;try{while(Date.now()<end){const p=__cziu.state(),dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);if(d<.12)return;__cziu.input(dx/d,dy/d,true);await new Promise(r=>setTimeout(r,30));}throw Error('blocked '+JSON.stringify(__cziu.state()));}finally{__cziu.input(0,0);}};});return{connected:true};
}
