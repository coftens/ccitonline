/** Isolated production scene hover and moved-well input; crop timing is explicitly prepared locally. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer as createViteServer} from 'vite';
import {FARM_AREA,FARM_ENTRANCE_WELL,FARM_CROP_BY_ID,farmCellCenter,type CampusMeta} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';

assert(process.env.PW_CORE,'PW_CORE required');
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE);
const dir=mkdtempSync(join(tmpdir(),'cziu-hover-well-')),out=resolve('output/playwright/farm-hover-well');
mkdirSync(out,{recursive:true});
const store=new Store(join(dir,'test.db')),db=store.db;db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const game=new Game(db,meta,join(dir,'photos')),farm=new Farming(db,game);
const registered=store.register('hover_'+randomUUID().slice(0,8),randomUUID(),'悬停补水验证','');assert(typeof registered!=='string');
const acct=registered.account.id,now=Date.now();
assert(farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()},{...FARM_AREA.gate,b:null},null).changed);
db.prepare('delete from farm_plots where owner=?').run(acct);
db.prepare('delete from farm_debris where owner=?').run(acct);
const insert=db.prepare('insert into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,growth_at,moist_until,withered_at,harvest_count,fertilizer) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const add=(c:number,r:number,crop:string|null,ready:boolean,dry=false,withered=false,harvests=0,fertilizer:string|null=null)=>{
  const target=crop==='tomato'?3600000:1200000,grown=ready?target:target/2;
  insert.run(acct,c,r,crop,now-target,now-target/2,dry||withered||!crop?0:ready?now-1:now+target-grown,randomUUID(),crop?grown:0,crop?target:0,now,dry?0:now+86400000,withered?now-1:0,harvests,fertilizer);
};
add(50,47,'cabbage',false);add(51,47,'cabbage',false,true);add(52,47,'cabbage',true);
add(53,47,'tomato',false,true,true);add(49,46,'tomato',false,false,false,1);
add(49,47,null,false,false,false,0,'quality');add(50,46,null,false,true);add(54,47,'tomato',true);
game.give(acct,'farm_garden_pot');const potPlace=farm.handle(acct,{t:'farm',op:'pot-place',c:54,r:46,rid:randomUUID()},{...farmCellCenter(54,46),b:null},acct,'field',{occupants:[]});assert(potPlace.changed,potPlace.toast);
db.prepare('update farm_accounts set water_left=2 where acct=?').run(acct);
const freePort=()=>new Promise<number>((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert(a&&typeof a!=='string');server.close(()=>yes(a.port));});});
const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(label:string,test:()=>unknown,ms=20000)=>{const end=Date.now()+ms;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(60);}};
const checks:string[]=[],errors:string[]=[],children:ChildProcess[]=[];let browser:any,page:any,vite:any;
try{
  const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:'ignore',env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);
  await until('server',()=>fetch(`http://127.0.0.1:${serverPort}/campus/api/health`).then(r=>r.ok).catch(()=>false));
  assert((await fetch(`http://127.0.0.1:${serverPort}/campus/api/me/welcome/seen`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${registered.token}`},body:'{}'})).ok);
  process.env.GAME_PORT=String(serverPort);const root=resolve('apps/client');
  vite=await createViteServer({root,configFile:join(root,'vite.config.ts'),server:{host:'127.0.0.1',port:vitePort},logLevel:'error',plugins:[{name:'hover-well-scene-fixture',enforce:'pre',transform(code,id){if(id.endsWith('/WorldScene.ts'))return code.replace('private exposeTestHook() {','private exposeTestHook() { (window as any).__hoverScene=this;');}}]});await vite.listen();
  browser=await chromium.launch({executablePath:process.env.BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:900},hasTouch:true});
  await context.addInitScript((token:string)=>localStorage.setItem('cziu.token',token),registered.token);
  page=await context.newPage();page.on('pageerror',(e:Error)=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${vitePort}/?noreport=1`);await page.waitForFunction(()=>!!(window as any).__cziu?.self()?.acct);
  await page.keyboard.press('Escape');await page.evaluate(()=>{const w=(window as any).__cziu;w.teleport(231,212);w.zoom(2);w.time('12:00',0);});await pause(600);await page.keyboard.press('e');
  await until('real farm entry',()=>page.evaluate(()=>!!(window as any).__cziu.farming().view?.mine));await pause(500);
  const point=(x:number,y:number)=>page.evaluate((p:any)=>(window as any).__cziu.resourceScreen(p.x,p.y),{x,y});
  const walk=async(x:number,y:number)=>{
    await until('walk '+x+','+y,async()=>{const d=await page.evaluate(({x,y}:any)=>{const w=(window as any).__cziu,p=w.state(),dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);w.input(d>.12?dx/d:0,d>.12?dy/d:0,true);return d;},{x,y});return d<.16;});
    await page.evaluate(()=>(window as any).__cziu.input(0,0));await pause(350);
  };
  await walk(232,205);
  // Find an observed opaque pixel in the rendered crop, favouring leaves above the cell itself.
  const cropPoint=async(c:number,r:number)=>page.evaluate(({c,r}:any)=>{
    const s=(window as any).__hoverScene,entry=s.farmingLayer.crops.get(`${c},${r}`);if(!entry)return null;
    const image=entry.image,canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const g=canvas.getContext('2d')!;g.drawImage(image.texture.getSourceImage(),0,0);const data=g.getImageData(0,0,canvas.width,canvas.height).data;
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(data[(y*canvas.width+x)*4+3]>30){
      const X=image.x-image.displayOriginX+x+.5,Y=image.y-image.displayOriginY+y+.5,hit=s.farmingLayer.pickCrop(X,Y);
      if(hit?.c===c&&hit.r===r)return{...(window as any).__cziu.resourceScreen(X/16,Y/16),worldX:X,worldY:Y,cellTop:(110+r*2)*16};
    }return null;
  },{c,r});
  const hover=async(c:number,r:number,expected:RegExp)=>{const p=await cropPoint(c,r);assert(p,'rendered crop '+c+','+r);await page.mouse.move(p.x,p.y);await until('hover '+c+','+r,async()=>expected.test(await page.locator('#tip').innerText())&&await page.locator('#tip').isVisible());return p;};
  await hover(50,47,/小白菜 · 成熟度 5\d%/);await page.screenshot({path:join(out,'growing.png')});
  await hover(51,47,/成熟度 50%\n缺水 · 生长暂停/);const dryText=await page.locator('#tip').innerText();await pause(400);assert.equal(await page.locator('#tip').innerText(),dryText);
  await hover(52,47,/成熟度 100%\n可采收/);await hover(53,47,/已枯萎/);await hover(49,46,/再生中/);
  const tall=await hover(54,47,/番茄 · 成熟度 100%/);assert(tall.worldY<tall.cellTop,'hover leaf above own soil');checks.push('actual opaque pixels show wet growth, dry pause, mature, withered, regrowth and tall-crop identity');
  const overlap=await page.evaluate(()=>{
    const s=(window as any).__hoverScene,plant=s.farmingLayer.crops.get('54,47').image,pot=[...s.farmGarden.entries.values()].find((p:any)=>p.entity.data.c===54&&p.entity.data.r===46) as any;
    const masks:any[]=[];for(const image of [plant,pot.body,pot.rim]){const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const g=canvas.getContext('2d')!;g.drawImage(image.texture.getSourceImage(),0,0);masks.push({image,alpha:g.getImageData(0,0,canvas.width,canvas.height).data});}
    for(let y=0;y<plant.height;y++)for(let x=0;x<plant.width;x++)if(masks[0].alpha[(y*plant.width+x)*4+3]>30){
      const X=plant.x-plant.displayOriginX+x+.5,Y=plant.y-plant.displayOriginY+y+.5;
      for(const mask of masks.slice(1)){const image=mask.image,px=Math.floor(X-image.x+image.displayOriginX),py=Math.floor(Y-image.y+image.displayOriginY);if(px<0||py<0||px>=image.width||py>=image.height||mask.alpha[(py*image.width+px)*4+3]<=30)continue;
        const crop=s.farmingLayer.pickCropHit(X,Y),garden=s.farmGarden.pickHit(X,Y);if(crop?.plot.c===54&&crop.plot.r===47&&garden?.entity.data.c===54&&garden.entity.data.r===46&&crop.depth>garden.depth)return{...(window as any).__cziu.resourceScreen(X/16,Y/16),cropDepth:crop.depth,potDepth:garden.depth};
      }
    }return null;
  });
  assert(overlap,'observed opaque pot/crop overlap has a front crop');await page.mouse.move(overlap.x,overlap.y);await until('foreground crop wins across planter layer',async()=>/番茄 · 成熟度 100%/.test(await page.locator('#tip').innerText()));checks.push('overlapping north pot and south tall crop report the actual foreground depth rather than fixed planter priority');
  let p=await point(227.15,205.85);await page.mouse.move(p.x,p.y);await until('wet fertilizer soil',async()=>/耕地 · 湿润\n品质肥/.test(await page.locator('#tip').innerText()));
  p=await point(229.15,203.85);await page.mouse.move(p.x,p.y);await until('dry soil',async()=>/耕地 · 干燥\n未施肥/.test(await page.locator('#tip').innerText()));
  p=await point(240,205);await page.mouse.move(p.x,p.y);await until('uncultivated soil',async()=>/未开垦土地/.test(await page.locator('#tip').innerText()));
  assert.equal(await page.locator('#tip').evaluate((e:HTMLElement)=>getComputedStyle(e).pointerEvents),'none');checks.push('soil wetness and fertilizer are short; uncultivated soil is explicit; tooltip cannot intercept clicks');
  await hover(52,47,/可采收/);await page.evaluate(()=>(window as any).__cziu.farmMenu());await until('menu hides hover',()=>page.locator('#tip').isHidden());await page.keyboard.press('Escape');
  await hover(52,47,/可采收/);const bagButton=await page.getByRole('button',{name:'背包',exact:true}).boundingBox();assert(bagButton);await page.mouse.move(bagButton.x+bagButton.width/2,bagButton.y+bagButton.height/2);await until('outside map hides hover',()=>page.locator('#tip').isHidden());
  await hover(52,47,/可采收/);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert(await page.locator('#tip').isHidden());checks.push('opening a blocking menu, leaving canvas and losing focus hide hover');
  // Real field input and replenishment at the moved well use the normal server and normal route.
  await walk(231,206);const beforeWell=await page.evaluate(()=>(window as any).__cziu.state());assert(Math.hypot(beforeWell.x-FARM_AREA.gate.x,beforeWell.y-FARM_AREA.gate.y)>5,'well click starts beyond old gate reach');let well=await page.evaluate(()=>(window as any).__cziu.farmEntrance().well);
  assert.equal(well.y,FARM_ENTRANCE_WELL.y*16);assert.equal(well.x,FARM_ENTRANCE_WELL.x*16);
  p=await point(FARM_ENTRANCE_WELL.x,FARM_ENTRANCE_WELL.y-2.5);await page.mouse.click(p.x,p.y);
  await until('well click replenishes through real route',()=>page.evaluate(()=>(window as any).__cziu.farming().personal.waterLeft===40));
  const after=await page.evaluate(()=>(window as any).__cziu.state());assert(Math.hypot(after.x-FARM_ENTRANCE_WELL.x,after.y-FARM_ENTRANCE_WELL.y)<2.6);
  assert.equal((db.prepare('select water_left from farm_accounts where acct=?').get(acct) as {water_left:number}).water_left,40);
  checks.push('moved well is 5m south; one canvas click beyond old gate reach auto-walks and server replenishes 2→40 at matching coordinates');
  await walk(231,208);await page.screenshot({path:join(out,'well-desktop.png')});
  for(const[width,height]of [[844,390],[390,844],[320,568]]){
    await page.setViewportSize({width,height});await page.evaluate(()=>(window as any).__cziu.zoom(1));await walk(232,205);
    await hover(52,47,/可采收/);const rect=await page.locator('#tip').boundingBox();assert(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=height);assert(rect.height<=40,'short hover keeps two lines');
    await page.screenshot({path:join(out,`hover-${width}.png`)});
    p=await point(240,205);await page.touchscreen.tap(p.x,p.y);await until('touch hides hover',()=>page.locator('#tip').isHidden());
    await walk(231,208);await page.screenshot({path:join(out,`well-${width}.png`)});
    checks.push(`${width}x${height} mouse tooltip stays bounded; actual emulated touch clears it; moved well leaves farm view clear`);
  }
  await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>(window as any).__cziu.zoom(2));await walk(232,205);
  await hover(52,47,/可采收/);await page.evaluate(()=>(window as any).__cziu.send({t:'farm',op:'leave',rid:crypto.randomUUID()}));await until('leave',()=>page.evaluate(()=>!(window as any).__cziu.farming().view));
  await until('no farm hover remains',()=>page.locator('#tip.farm-hover').count().then((n:number)=>n===0));checks.push('real server-confirmed field exit removes farm hover presentation');
  await page.evaluate(()=>(window as any).__cziu.teleport(231,212));await pause(600);await page.keyboard.press('e');
  await until('reentry for moving harvest',()=>page.evaluate(()=>!!(window as any).__cziu.farming().view?.mine));await walk(234.8,206);
  await page.locator('.farm-hotbar-slot[data-item="farm_tool_harvest"]').click();
  await hover(52,47,/可采收/);const harvestStock=()=>{const bag=JSON.parse(String(db.prepare('select bag from accounts where id=?').get(acct)!.bag)) as Record<string,number>;return Object.entries(bag).filter(([id])=>id==='crop_cabbage'||id.startsWith('crop_cabbage_')).reduce((n,[,count])=>n+count,0);};
  const beforeHarvest=harvestStock(),xpBefore=Number(db.prepare('select xp from farm_accounts where acct=?').get(acct)!.xp),posBefore=await page.evaluate(()=>(window as any).__cziu.state());
  p=await page.evaluate(()=>(window as any).__cziu.farmScreen(52,47));await page.mouse.move(p.x,p.y);await page.keyboard.down('d');await page.mouse.down();await pause(160);assert(await page.locator('#tip').isHidden());await page.mouse.up();await page.keyboard.up('d');
  await until('moving harvest is accepted once',()=>harvestStock()===beforeHarvest+FARM_CROP_BY_ID.cabbage.yield);await pause(600);
  const posAfter=await page.evaluate(()=>(window as any).__cziu.state());assert(posAfter.x>posBefore.x+.15,'harvest preserves normal keyboard movement');assert.equal(harvestStock(),beforeHarvest+FARM_CROP_BY_ID.cabbage.yield);assert.equal(Number(db.prepare('select xp from farm_accounts where acct=?').get(acct)!.xp),xpBefore+FARM_CROP_BY_ID.cabbage.xp);
  assert.equal(await page.evaluate(()=>(window as any).__cziu.farming().input.continuous),null);assert.equal(db.prepare('select crop from farm_plots where owner=? and c=52 and r=47').get(acct)!.crop,null);checks.push('hover plus normal moving canvas harvest yields exactly one crop payout and XP with no remaining input queue');
  assert.deepEqual(errors,[]);
  writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors,privateFixtureDirectory:dir,limits:['Real isolated account, production input and server refill; crop progress/maturity/withered/fertilizer and starting water=2 are prepared fixtures.','Vite-only test hook exposes scene to locate observed opaque crop pixels; no production test hook changes.','390/320 and CDP touch are desktop browser emulation, not physical phone verification.']},null,2));
  console.log(`${checks.length} farm hover/well browser groups passed`);
}catch(e){await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw e;}
finally{await browser?.close();await vite?.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db.close();}
