/**
 * Wiki pictures from the game itself, on disposable server/Vite processes and a throwaway database: every item
 * icon (the game's own painters and atlases, packed into one sheet), animal portraits, player looks, and
 * screenshots of campus places and panels with the HUD hidden.
 * Usage: PW_CORE=… BROWSER=… node --import tsx tools/wiki/capture.mts <out dir>
 */
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {spawn,type ChildProcess} from 'node:child_process';import {randomUUID} from 'node:crypto';import {createServer} from 'node:net';import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep,basename} from 'node:path';
import {FARM_AREA,ITEMS,RESIDENTS,COATS,type CampusMeta} from '@cziu/shared';import {Store} from '../../apps/server/src/store';import {Game} from '../../apps/server/src/game';import {Farming} from '../../apps/server/src/farming';

assert(process.env.PW_CORE&&process.env.BROWSER,'PW_CORE and BROWSER are required');
const out=resolve(process.argv[2]??'output/wiki'),img=join(out,'img');mkdirSync(img,{recursive:true});
const {chromium}=createRequire(import.meta.url)(process.env.PW_CORE),dir=mkdtempSync(join(tmpdir(),'cziu-wiki-')),store=new Store(join(dir,'test.db')),db=store.db;db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta,game=new Game(db,meta,join(dir,'photos')),farm=new Farming(db,game);
const registered=store.register(`wiki_${randomUUID().slice(0,8)}`,randomUUID(),'百科摄影','');assert(typeof registered!=='string');const acct=registered.account.id;
assert(farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()},{...FARM_AREA.gate,b:null},null).changed);
db.prepare('update accounts set coins=320 where id=?').run(acct);
for(const [id,n] of [['baozi',3],['noodles',2],['cat_stick',4],['kite',1],['crop_tomato',8],['crop_cabbage',12],['fish_crucian',2],['farm_bread',3],['cardboard',2],['g_swan',1]] as const)game.give(acct,id,n);
const freePort=()=>new Promise<number>((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert(a&&typeof a!=='string');server.close(()=>yes(a.port));});});
const serverPort=await freePort(),vitePort=await freePort(),pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms)),children:ChildProcess[]=[];let serverLog='',page:any,browser:any;
const until=async(label:string,test:()=>unknown,timeout=20000)=>{const end=Date.now()+timeout;while(!await test()){assert(Date.now()<end,'timeout '+label);await pause(50);}};
const dataUrl=(file:string,url:string)=>writeFileSync(join(img,file),Buffer.from(url.split(',')[1],'base64'));
try{
 const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:resolve('.'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(serverPort),BIND_HOST:'127.0.0.1',DB_FILE:join(dir,'test.db'),LOG_DIR:join(dir,'logs'),PHOTO_DIR:join(dir,'photos'),BAND_MUSIC_DIR:join(dir,'music'),STUDENT_ROSTER_FILE:join(dir,'no-roster.json'),ADMIN_TOKEN:randomUUID()}});children.push(server);server.stdout!.on('data',d=>serverLog+=String(d));server.stderr!.on('data',d=>serverLog+=String(d));await until('server ready',()=>serverLog.includes('[server] '));
 const vite=spawn(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(vitePort)],{cwd:resolve('apps/client'),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GAME_PORT:String(serverPort),NO_COLOR:'1',FORCE_COLOR:'0'}});children.push(vite);let viteLog='';vite.stdout!.on('data',d=>viteLog+=String(d));vite.stderr!.on('data',d=>viteLog+=String(d));await until('vite ready',()=>viteLog.includes('Local:')||vite.exitCode!==null);assert.equal(vite.exitCode,null,viteLog);
 browser=await chromium.launch({executablePath:process.env.BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});await context.addInitScript((token:string)=>{localStorage.setItem('cziu.token',token);},registered.token);
 page=await context.newPage();await page.goto(`http://127.0.0.1:${vitePort}/?time=10:00&weather=clear`);await page.waitForFunction(()=>!!(window as any).__cziu?.self());await pause(1500);

 // ---- item icons: one 16 px sheet, 32 per row, in ITEMS order
 const ids=ITEMS.map(i=>i.id);
 const sheet=await page.evaluate(async(ids:string[])=>{
  const fa=await import('/src/art/farmAssets.ts');await fa.loadFarmAssets();const art=await import('/src/art/items.ts');
  const cols=32,cv=document.createElement('canvas');cv.width=cols*16;cv.height=Math.ceil(ids.length/cols)*16;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  for(let i=0;i<ids.length;i++){const im=new Image();im.src=art.itemIcon(ids[i]);await im.decode();c.drawImage(im,(i%cols)*16,Math.floor(i/cols)*16,16,16);}
  return cv.toDataURL('image/png');
 },ids);
 dataUrl('icons.png',sheet);writeFileSync(join(img,'icons.json'),JSON.stringify(ids));

 // ---- animal portraits and the 20 player looks
 const sprites=await page.evaluate(async(sh:any)=>{
  const an=await import('/src/art/animals.ts'),av=await import('/src/art/avatars.ts');
  const animals:Record<string,string>={};for(const r of sh.RESIDENTS)animals[r.id]=an.animalPortrait(r.species,r.coat,r.collar,4).toDataURL('image/png');
  const coats:Record<string,string>={};for(const c of sh.COATS)coats[c.id]=an.animalPortrait(c.species,c.id,'none',3).toDataURL('image/png');
  const k=3,cv=document.createElement('canvas');cv.width=av.AVATARS.length*16*k;cv.height=28*k;const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  av.AVATARS.forEach((_,i)=>{const s=av.buildAvatarSheet(av.lookOf({avatar:i,colorway:0,skin:i%4} as any));c.drawImage(s,0,0,16,28,i*16*k,0,16*k,28*k);});
  return {animals,coats,avatars:cv.toDataURL('image/png'),names:av.AVATARS.map(a=>a.name)};
 },{RESIDENTS,COATS});
 for(const [id,url] of Object.entries(sprites.animals))dataUrl(`animal-${id}.png`,url as string);
 for(const [id,url] of Object.entries(sprites.coats))dataUrl(`coat-${id}.png`,url as string);
 dataUrl('avatars.png',sprites.avatars);writeFileSync(join(img,'avatars.json'),JSON.stringify(sprites.names));

 // ---- campus places, HUD hidden
 await page.addStyleTag({content:'body.wiki-shot > *:not(#game){visibility:hidden!important}'});
 const shot=async(name:string,at:string|[number,number],opts:{time?:string;zoom?:number}={})=>{
  await page.evaluate(({at,time,zoom}:any)=>{const z=(window as any).__cziu;z.time(time);if(typeof at==='string')z.goto(at);else z.teleport(at[0],at[1]);z.zoom(zoom);document.body.classList.add('wiki-shot');},{at,time:opts.time??'10:00',zoom:opts.zoom??2});
  await pause(1600);await page.screenshot({path:join(img,`place-${name}.jpg`),type:'jpeg',quality:78});
  await page.evaluate(()=>document.body.classList.remove('wiki-shot'));
 };
 const places:[string,string|[number,number],{time?:string;zoom?:number}?][]=[
  ['north_gate','north_gate'],['south_gate','south_gate'],['library','library'],['jxl','jieti'],['wenbo','wenbo'],['sx','sx_a'],['gyhlw','gyhlw'],['admin','admin'],
  ['canteen1','canteen1',{time:'11:55'}],['canteen2','canteen2',{time:'11:55'}],['mixue',[610,520]],['dorms','dorm_5',{time:'21:40'}],['aux_west','aux_west'],['sf_express','sf_express'],
  ['stadium','stadium',{time:'18:30'}],['gym','gym'],['basketball','basketball'],['plaza_center','plaza_center'],['sunken_plaza','sunken_plaza',{time:'20:30'}],['art_corridor','art_corridor'],
  ['swan_lake','swan_lake'],['sakura','sakura'],['liu_statue','liu_statue'],['xiaoyoulin','xiaoyoulin'],['waterfront','waterfront'],['bridge',[460,484]],
  ['plaza_club',[566,560]],['rescue',[599,452]],['fishing',[439,462]],['farm_street',[427,140]],['farm',[231,200],{zoom:1.5}],
 ];
 for(const [name,at,opts] of places)await shot(name,at,opts);

 // ---- panels
 await page.evaluate(()=>{const z=(window as any).__cziu;z.time('10:00');z.goto('library');z.zoom(2);});await pause(1200);
 const panel=async(name:string,open:()=>Promise<void>)=>{await page.keyboard.press('Escape');await pause(200);await open();await pause(900);await page.screenshot({path:join(img,`ui-${name}.jpg`),type:'jpeg',quality:82});};
 await panel('map',async()=>{await page.keyboard.press('m');});
 await panel('book',async()=>{await page.keyboard.press('Tab');});
 await panel('bag',async()=>{await page.keyboard.press('b');});
 await panel('tasks',async()=>{await page.keyboard.press('k');});
 await panel('menu',async()=>{await page.locator('#tb-more').click();});
 await panel('journal',async()=>{await page.keyboard.press('j');});
 await page.keyboard.press('Escape');
 await page.evaluate(()=>(window as any).__cziu.teleport(231,212));await pause(800);await page.keyboard.press('e');await page.waitForFunction(()=>(window as any).__cziu.farming?.().view?.mine,null,{timeout:15000}).catch(()=>{});await pause(1200);
 await page.screenshot({path:join(img,'place-farm_field.jpg'),type:'jpeg',quality:78});
 await panel('farm_gate',async()=>{await page.evaluate(()=>(window as any).__cziu.farmMenu?.());});
 console.log(`icons ${ids.length}, animals ${Object.keys(sprites.animals).length}, places ${places.length} -> ${img}`);
}finally{if(browser)await browser.close();for(const child of children){child.kill();await new Promise<void>(yes=>{if(child.exitCode!==null||child.signalCode!==null)yes();else child.once('exit',()=>yes());});}db.close();const target=resolve(dir);assert(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('cziu-wiki-'));rmSync(target,{recursive:true,maxRetries:20,retryDelay:100});}
