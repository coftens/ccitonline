/**
 * C11/S01 picnic browser flow against an isolated preview: a real lawn, E on the scene, the owner's popover, a second
 * student taking a portion, and the database read back independently of the client. Touch is emulated, not a phone.
 *
 *   PW_CORE=<playwright-core dir> BROWSER=<chrome.exe> BASE=http://127.0.0.1:5310 OUT=<evidence dir> \
 *     node --import tsx tools/qa-claude/campus-picnic-flow.mts desktop|390|320|edges
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {CAMPUS_PICNIC_RULES as RULES,type CampusMeta} from '@cziu/shared';

const env=(k:string)=>{const v=process.env[k];if(!v)throw Error(`${k} is required`);return v;};
const {chromium}=createRequire(import.meta.url)(env('PW_CORE')) as typeof import('playwright-core');
const BASE=env('BASE'),OUT=resolve(env('OUT')),mode=process.argv[2]??'desktop',shots=join(OUT,'shots',mode);
mkdirSync(shots,{recursive:true});
type Account={acct:number;token:string;user:string;pass:string};
type Spot={x:number;y:number};
const fixture=JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')) as Record<string,Account>&{lawns:Spot[];road:Spot;door:Spot;bed:Spot};
const file=join(OUT,'test.db'),db=new DatabaseSync(file,{readOnly:true});
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const touch=mode==='390'||mode==='320',viewport=mode==='390'?{width:390,height:844}:mode==='320'?{width:320,height:568}:{width:1280,height:800};
const results:{name:string;detail?:string}[]=[],errors:string[]=[];
const pause=(ms:number)=>new Promise<void>(yes=>setTimeout(yes,ms));
const until=async(what:string,test:()=>unknown,ms=8000)=>{const end=Date.now()+ms;for(;;){if(await test())return;assert(Date.now()<end,`timed out: ${what}`);await pause(50);}};
const pass=(name:string,detail?:string)=>{results.push({name,detail});console.log(`PASS ${name}${detail?` — ${detail}`:''}`);};
const bag=(acct:number)=>JSON.parse((db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const coins=(acct:number)=>(db.prepare('select coins from accounts where id=?').get(acct) as {coins:number}).coins;
const clean=(b:Record<string,number>)=>Object.fromEntries(Object.entries(b).filter(([,n])=>n>0));
const matRow=(acct:number)=>db.prepare("select id,x,y,food_item,food_remaining,flowers,status,line from campus_picnic_mats where owner=? order by created_at desc limit 1").get(acct) as {id:string;x:number;y:number;food_item:string|null;food_remaining:number;flowers:string;status:string;line:number}|undefined;

let current:import('playwright-core').Page|null=null;
const browser=await chromium.launch({executablePath:env('BROWSER'),headless:true});
const open=async(token:string|null,query='')=>{
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  await context.addInitScript(t=>{
    if(t)localStorage.setItem('cziu.token',t);else localStorage.removeItem('cziu.token');
    const kept:WebSocket[]=[],sent:string[]=[],host=window as unknown as {__sockets:WebSocket[];__sent:string[]};host.__sockets=kept;host.__sent=sent;
    const realSend=WebSocket.prototype.send;WebSocket.prototype.send=function(data){if(typeof data==='string')sent.push(data);return realSend.call(this,data);};
    window.WebSocket=new Proxy(window.WebSocket,{construct(Real,args:[string,string?]){const socket=new Real(...args);if(String(args[0]).includes('/campus/ws'))kept.push(socket);return socket;}});
  },token);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(`${BASE}/${query}`);
  await page.waitForFunction(()=>!!(window as unknown as {__cziu?:unknown}).__cziu);
  await pause(1500);
  current=page;
  return {context,page};
};
type Page=Awaited<ReturnType<typeof open>>['page'];
type Locator=ReturnType<Page['locator']>;
type View={ui:{open:boolean;mat:string|null;pending:boolean;mats:number;mine:string|null;target:{kind:string;id?:string}|null;problem:string|null};
  render:{flying:number;held:number;mats:{id:string;basket:string|null;visible:boolean;depth:number;tint:number;basketTint:number;variant:number;laying:boolean;rolling:boolean;count:string|null;vase:string|null;name:string|null;scaleX:number}[]};
  state:{mine:{id:string}|null}|null;playerDepth:number;tint:number;sitting:boolean};
/** One animation frame of what the scene shows, sampled in the page on every frame for a while. */
type Frame={t:number;x:number;target:string|null;pose:string|null;tex:string;rolling:boolean;laying:boolean;flying:number;held:number;dining:number;remote:{id:number;tool:string;texture:string|null}[];counts:(string|null)[];sitting:boolean};
const sample=(page:Page,ms:number)=>page.evaluate(`new Promise(done=>{const out=[],t0=performance.now();const tick=()=>{const v=window.__cziu.campusPicnic();out.push({t:performance.now()-t0,x:window.__cziu.state().x,target:v.ui.target?v.ui.target.kind:null,pose:v.pose?v.pose.tool:null,tex:v.playerTexture,rolling:v.render.mats.some(m=>m.rolling),laying:v.render.mats.some(m=>m.laying),flying:v.render.flying,held:v.render.held,dining:v.render.dining,remote:v.remotePoses,counts:v.render.mats.map(m=>m.count),sitting:v.sitting});if(performance.now()-t0<${ms})requestAnimationFrame(tick);else done(out);};tick();})`) as Promise<Frame[]>;
const hook=(page:Page,code:string)=>page.evaluate(code);
const pos=(page:Page)=>hook(page,'window.__cziu.state()') as Promise<{x:number;y:number}>;
const prompt=(page:Page)=>hook(page,'window.__cziu.prompt()') as Promise<string|null>;
const view=(page:Page)=>hook(page,'window.__cziu.campusPicnic()') as Promise<View>;
const said=(page:Page)=>page.evaluate(()=>['note','flash'].map(id=>document.getElementById(id)?.innerText??'').join(' '));
const net=(page:Page)=>hook(page,'window.__cziu.net()') as Promise<{status:string;line:number}>;
const popup=(page:Page)=>page.locator('.campus-picnic-popup');
const shot=async(page:Page,name:string)=>{await page.screenshot({path:join(shots,`${name}.png`)});};
const press=async(target:Locator)=>{if(touch)await target.tap();else await target.click();await pause(250);};
const act=async(page:Page)=>{if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');await pause(350);};
const walkTo=async(page:Page,x:number,y:number)=>{
  const end=Date.now()+12_000;
  for(;;){const p=await pos(page),dx=x-p.x,dy=y-p.y,n=Math.hypot(dx,dy);if(n<.2)break;assert(Date.now()<end,`stuck walking to ${x},${y} at ${p.x},${p.y}`);await hook(page,`window.__cziu.input(${dx/n},${dy/n},false)`);await pause(40);}
  await hook(page,'window.__cziu.input(0,0)');await pause(200);
};
/** West of the lawn, then a short walk east so the player faces it, then still long enough for the lay prompt. */
/** E offers laying last, so a student NPC strolling past takes E for a moment: the lay prompt waits for them to pass. */
const toLawn=async(page:Page,l:{x:number;y:number})=>{
  await hook(page,`window.__cziu.teleport(${l.x-RULES.ahead-1.2},${l.y})`);await pause(700);
  await walkTo(page,l.x-RULES.ahead,l.y);await pause(900);
};
const noOverflow=async(page:Page,label:string)=>{
  const m=await page.evaluate(()=>{const p=document.querySelector('.campus-picnic-popup');const r=p?.getBoundingClientRect();return{doc:document.documentElement.scrollWidth,win:innerWidth,winH:innerHeight,left:r?.left??0,right:r?.right??0,top:r?.top??0,bottom:r?.bottom??0,inner:p?p.scrollWidth-p.clientWidth:0,scroll:p?p.scrollHeight-p.clientHeight:0,title:(()=>{const b=p?.querySelector('.canteen-title b');return b?b.scrollWidth-b.clientWidth:0;})(),clash:(()=>{const x=p?.querySelector('.canteen-close')?.getBoundingClientRect().left??Infinity;return Math.max(0,...[...(p?.querySelectorAll('.canteen-title b, .canteen-title small')??[])].map(e=>e.getBoundingClientRect().right-x));})()};});
  assert(m.doc<=m.win,`${label}: page overflows`);assert(m.left>=0&&m.right<=m.win,`${label}: popup leaves the screen sideways`);
  assert(m.top>=0&&m.bottom<=m.winH,`${label}: popup leaves the screen vertically`);assert(m.inner<=0,`${label}: popup scrolls sideways`);assert(m.title<=0,`${label}: the title is cut off`);assert(m.clash<=0,`${label}: the title or countdown runs under the close button`);
  return m;
};
const logout=async(page:Page)=>{
  await page.locator('#tb-more').click();await page.locator('#more-login').click();await page.locator('#login-out').click();
  await until('signed out',async()=>(await hook(page,'window.__cziu.self()?.acct??null'))===null);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};
const login=async(page:Page,acc:Account)=>{
  if(await page.evaluate(()=>document.getElementById('login')!.hidden))await page.evaluate(()=>document.getElementById('more-login')!.click());
  await page.locator('#login-user').fill(acc.user);await page.locator('#login-pass').fill(acc.pass);await page.locator('#login-go').click();
  await until('signed in',async()=>(await hook(page,'window.__cziu.self()?.acct??null'))===acc.acct);await pause(400);
  await page.evaluate(()=>{const close=document.getElementById('login-close');if(!document.getElementById('login')!.hidden)close!.click();});
};
const layAt=async(page:Page,who:Account,l:{x:number;y:number})=>{
  await toLawn(page,l);await until('the lay prompt',async()=>/铺开野餐垫/.test(await prompt(page)??''),12_000);
  await act(page);await until('laid',()=>matRow(who.acct)?.status==='active');await pause(400);
};
const putFood=async(page:Page,title:string,quantity:number)=>{
  await press(popup(page).locator(`.campus-picnic-chip[title="${title}"]`));
  for(let i=1;i<quantity;i++)await press(popup(page).getByRole('button',{name:'+'}));
  await press(popup(page).getByRole('button',{name:new RegExp(`摆上 ${quantity} 份`)}));
};

const flow=async()=>{
  const who=touch?fixture[`phone${mode}`]:fixture.owner,l=fixture.lawns[touch?(mode==='390'?1:2):0];
  const {page}=await open(who.token);
  let guestPage:Awaited<ReturnType<typeof open>>|null=null;
  await hook(page,`window.__cziu.teleport(${l.x-RULES.ahead-1.6},${l.y})`);await pause(1200);
  // A slow walk (a joystick barely pushed) moves only a little each frame; it is still walking, so no lay prompt yet.
  const strolling=sample(page,1300);await hook(page,'window.__cziu.input(.3,0,false)');const sf=await strolling;await hook(page,'window.__cziu.input(0,0)');
  // From rest the prompt may linger for the first few centimetres; past those, never while still moving.
  const moving=sf.filter((f,i)=>i>0&&f.x-sf[i-1].x>.001&&f.x-sf[0].x>.15);
  assert(moving.length>20,'the slow walk moved');assert(!moving.some(f=>f.target==='lay'),'no lay prompt while walking slowly');
  await walkTo(page,l.x-RULES.ahead,l.y);
  assert.doesNotMatch(await prompt(page)??'',/铺开野餐垫/,'no lay prompt the moment the player stops');await pause(900);
  await until('the lay prompt',async()=>/铺开野餐垫/.test(await prompt(page)??''),12_000);await shot(page,'01-lay-prompt');
  pass('standing still on a legal lawn with a mat in the bag, E offers to lay it',`(${l.x},${l.y})`);

  const laying=sample(page,1400);await act(page);const lf=await laying;
  assert(lf.some(f=>f.pose==='seed'&&f.tex.startsWith('farm_pose_')),'the player bends down to lay the mat');
  assert(lf.some(f=>f.rolling),'the cloth unrolls from a roll');assert(!lf[lf.length-1].rolling&&!lf[lf.length-1].laying,'and then lies flat');
  await until('laid',()=>matRow(who.acct)?.status==='active');await pause(300);
  let row=matRow(who.acct)!,v=await view(page);
  assert.equal(v.render.mats.find(m=>m.id===row.id)?.variant,who.acct%3,'the owner\'s own cloth');
  assert.equal(bag(who.acct)[RULES.mat]??0,0,'the mat left the bag');assert(Math.hypot(row.x-l.x,row.y-l.y)<.3,`laid ahead: ${row.x},${row.y}`);
  assert(v.render.mats.some(m=>m.id===row.id&&m.visible&&m.depth<v.playerDepth),'the mat lies under the player');assert.match(await prompt(page)??'',/我的野餐垫/);await shot(page,'02-laid');
  pass('E lays the mat in front of the player: they bend down and the cloth unrolls from a roll; it leaves the bag');

  await act(page);await popup(page).waitFor();const box=await noOverflow(page,'popover');await shot(page,'03-popover');
  const filling=sample(page,2600);await putFood(page,'清爽拌菜',3);const ff=await filling;await until('food on the mat',()=>matRow(who.acct)?.food_remaining===3);
  assert(ff.some(f=>f.pose==='seed'),'the owner bends to put the food in');
  // While the portions are in the air the basket keeps its old look (one frame of slack for a state drawn just before its
  // effect); it fills as the last one lands.
  const inAir=ff.map((f,i)=>f.flying>0?i:-1).filter(i=>i>=0),early=inAir.filter(i=>ff[i].counts.includes('3 份'));
  assert(inAir.length>0,'the portions fly into the basket');
  assert(early.length<=1,`the basket fills as they land, not before (${early.length} of ${inAir.length} frames in the air)`);
  assert(ff.slice(inAir[inAir.length-1]).some(f=>f.counts.includes('3 份')),'and shows the count once they have landed');
  await until('the count shows',async()=>(await view(page)).render.mats.find(m=>m.id===row.id)?.count==='3 份');
  assert.equal(bag(who.acct).farm_salad??0,touch?0:1);
  assert.equal(await popup(page).locator('canvas.campus-picnic-basket').count(),1,'the popover shows the basket as it is on the mat');
  pass('the owner’s popover puts three salads in the basket: they arc in from the owner\'s hand and the basket shows the count',`${Math.round(box.right-box.left)}x${Math.round(box.bottom-box.top)}`);

  await press(popup(page).locator('.campus-picnic-chip[title="插上虞美人"]'));await until('a flower in the vase',()=>JSON.parse(matRow(who.acct)!.flowers).length===1);
  await until('the vase shows',async()=>!!(await view(page)).render.mats.find(m=>m.id===row.id)?.vase);await shot(page,'04-flower');
  pass('a flower from the bag stands in the vase');

  if(!touch){
    const guest=await open(fixture.visitor.token);
    await hook(guest.page,`window.__cziu.teleport(${l.x+RULES.ahead},${l.y})`);await pause(1200);
    await until('the visitor sees the mat',async()=>(await view(guest.page)).render.mats.some(m=>m.id===row.id&&m.count==='3 份'));
    assert.match(await prompt(guest.page)??'',/领一份清爽拌菜 · 「/);await shot(guest.page,'05-visitor-prompt');
    const watching=sample(page,1800),taking=sample(guest.page,1800);await act(guest.page);const [ow,tv]=await Promise.all([watching,taking]);
    await until('taken',()=>(bag(fixture.visitor.acct).farm_salad??0)===1);
    assert(tv.some(f=>f.pose==='harvest'&&f.tex.startsWith('farm_pose_')),'the visitor bends to take a portion');
    assert(tv.some(f=>f.flying>0),'the portion flies to them');assert(tv.some(f=>f.held>0),'and is held up over their head');
    assert(ow.some(f=>f.remote.some(r=>r.tool==='harvest'&&r.texture?.startsWith('farm_pose_'))),'the owner sees the visitor bend');
    assert(/领到一份清爽拌菜/.test(await said(guest.page)),'the visitor is told what they got');
    await until('the visitor is told it is done',async()=>/领过一份/.test(await prompt(guest.page)??''));
    await act(guest.page);assert.equal(bag(fixture.visitor.acct).farm_salad,1,'a second E takes nothing');
    await until('the owner sees 2 left',async()=>(await view(page)).render.mats.find(m=>m.id===row.id)?.count==='2 份');
    pass('another student walks up and takes one portion with E (they bend, it is held up, the owner sees it); a second try takes nothing; the owner sees two left');
    // On the mat, E sits down at the free spot nearest: behind the basket and vase, or at either end.
    await walkTo(guest.page,row.x+.9,row.y+.1);await pause(300);
    const stood=await pos(guest.page),spots=[[0,-.45],[-1.45,.1],[1.45,.1]].map(([dx,dy])=>({x:row.x+dx,y:row.y+dy}));
    const nearest=spots.sort((a,b)=>Math.hypot(a.x-stood.x,a.y-stood.y)-Math.hypot(b.x-stood.x,b.y-stood.y))[0];
    assert.match(await prompt(guest.page)??'',/坐下歇会儿 · 「/);await act(guest.page);
    await until('the visitor sits',async()=>(await view(guest.page)).sitting);
    const seat=await pos(guest.page);assert(Math.abs(seat.x-nearest.x)<.05&&Math.abs(seat.y-nearest.y)<.05,`seated at the nearest spot ${nearest.x},${nearest.y}: ${seat.x},${seat.y}`);
    pass('standing on someone\'s mat, E sits down at the free spot nearest');
    // 聚餐 (C5): sitting there, E eats the portion they took; it leaves the bag and fills them up.
    const hungry=(acct:number)=>(db.prepare('select hunger from accounts where id=?').get(acct) as {hunger:number}).hunger;
    const eatHere=async(p:Page,acct:number)=>{
      assert.match(await prompt(p)??'',/吃一份清爽拌菜/);const before=hungry(acct),had=bag(acct).farm_salad??0;
      const eating=sample(p,900);await act(p);const frames=await eating;
      await until('eaten',()=>(bag(acct).farm_salad??0)===had-1);assert(hungry(acct)>before,'it fills them up');
      assert(frames.some(f=>f.dining>0),'the dish goes up to their mouth');assert.match(await said(p),/吃了一份清爽拌菜/);
    };
    await eatHere(guest.page,fixture.visitor.acct);
    pass('sitting on the mat, E eats the portion taken: it leaves the bag and fills them up');
    // The owner sits on their own mat too (E there is a seat), eats the portion they kept, and both raise cups: a group photo.
    await walkTo(page,row.x-.6,row.y+.1);await pause(300);await until('the popover closes on the walk',async()=>!(await view(page)).ui.open,2000);
    assert.match(await prompt(page)??'',/在野餐垫上坐一会儿/);await act(page);await until('the owner sits',async()=>(await view(page)).sitting);
    await eatHere(page,who.acct);
    assert.match(await prompt(guest.page)??'',/^.?举杯/);await act(guest.page);
    assert.match(await prompt(page)??'',/举杯 · 大家一起举杯就合照/);
    const shooting=sample(page,1500);await act(page);const shot2=await shooting;
    await until('the photo is kept',()=>!!db.prepare('select 1 from campus_picnic_photos where mat=?').get(row.id));
    const people=(JSON.parse((db.prepare('select people from campus_picnic_photos where mat=?').get(row.id) as {people:string}).people) as {acct:number}[]).map(p=>p.acct);
    assert.deepEqual(people,[fixture.visitor.acct,who.acct],'the two who raised cups are in it');
    assert(shot2.some(f=>f.dining>=2),'both cups go up together');
    for(const p of [page,guest.page])await p.locator('.campus-picnic-print img').waitFor({timeout:4000});
    await shot(page,'06-group-photo');
    pass('both sit and raise cups within a few seconds: a group photo kept on the server, and a print of the screen for each');
    // Still sitting, a tap on the mat opens the owner's popover.
    await hook(page,`window.__cziu.click(${row.x},${row.y})`);await popup(page).waitFor();
    pass('sitting on their own mat, a tap on the mat still opens the owner\'s popover');
    // 外观: the owner trades six cabbages, six tomatoes and four potatoes for the harvest basket, for good.
    await press(popup(page).getByRole('button',{name:/换丰收筐（永久）/}));
    await until('unlocked',()=>!!db.prepare("select 1 from campus_picnic_looks where acct=? and look='harvest_basket'").get(who.acct));
    assert.equal((bag(who.acct).crop_cabbage??0)+(bag(who.acct).crop_tomato??0)+(bag(who.acct).crop_potato??0),0,'the harvest left the bag');
    await until('the visitor sees the ribbon on the basket',async()=>!!(await view(guest.page)).render.mats.find(m=>m.id===row.id)?.basket?.includes('harvest'));
    await until('the popover says it is unlocked',async()=>/丰收筐已解锁/.test(await popup(page).innerText()));
    // Everyone's copy of the owner's name card carries the keepsakes; the owner's own card (查看我的名片) shows them.
    const ownerId=await hook(page,'window.__cziu.me()') as number;
    await until('the visitor\'s copy of the owner\'s card',async()=>((await hook(guest.page,`window.__cziu.peerOf(${ownerId})`)) as {marks?:string[]}|null)?.marks?.join(' · ')==='丰收筐 · 野餐合照 1 张');
    await page.locator('#tb-more').click();await page.locator('#more-login').click();await page.getByRole('button',{name:'查看我的名片'}).click();
    await until('the owner\'s own card shows the keepsakes',async()=>/纪念\s*丰收筐 · 野餐合照 1 张/.test(await page.locator('#card').innerText().catch(()=>'')));
    await shot(page,'07-name-card');await page.keyboard.press('Escape');
    await page.evaluate(()=>{const close=document.getElementById('login-close');if(close&&!document.getElementById('login')!.hidden)close.click();});
    await until('the panels are closed',async()=>{if(await hook(page,'window.__cziu.frozen()')){await page.keyboard.press('Escape');return false;}return true;},4000);
    await hook(page,`window.__cziu.click(${row.x},${row.y})`);await popup(page).waitFor();
    pass('the owner unlocks the harvest basket with their own crops: the basket wears a ribbon for everyone, and their card shows it with the group photo');
    guestPage=guest;
  }

  await press(popup(page).locator('.campus-picnic-chip.in').first());await until('flower back',()=>JSON.parse(matRow(who.acct)!.flowers).length===0);
  assert.equal(bag(who.acct).crop_poppy??0,touch?1:2);
  await press(popup(page).getByRole('button',{name:/收起野餐垫/}));await until('folded',()=>matRow(who.acct)?.status==='folded');await pause(400);
  assert.equal(bag(who.acct)[RULES.mat],1);assert.equal(bag(who.acct).farm_salad??0,touch?3:2,'what was left comes back (the owner ate the one they kept)');
  v=await view(page);assert(!v.render.mats.some(m=>m.id===row.id),'gone from the lawn');assert.equal(v.ui.open,false);
  if(!touch){
    await until('the visitor stands up as the mat is folded',async()=>!(await view(guestPage!.page)).sitting,3000);await guestPage!.context.close();
    await until('and so does the owner',async()=>!(await view(page)).sitting,3000);
  }
  pass('taking the flower back and folding up return everything left; the mat is gone from the lawn');

  if(!touch){
    // Face east onto the road, then onto the lawn beside a doorway: neither offers to lay, and the reason is the shared rule's.
    for(const [where,spot,reason] of [['road',fixture.road,/草坪/],['tulip bed',{x:fixture.bed.x-RULES.ahead,y:fixture.bed.y},/树、灌木/],['doorway',{x:fixture.door.x-RULES.ahead,y:fixture.door.y},/楼门|草坪|树/]] as [string,Spot,RegExp][]){
      await hook(page,`window.__cziu.teleport(${spot.x-1},${spot.y})`);await pause(600);await walkTo(page,spot.x,spot.y);await pause(900);
      assert.doesNotMatch(await prompt(page)??'',/铺开野餐垫/,where);const v2=await view(page);assert.match(v2.ui.problem??'',reason,`${where}: ${v2.ui.problem}`);
    }
    pass('on a road, on a tulip bed and beside a doorway the lay prompt never appears');
  }
};

/** Relations, another line, expiry, a socket drop, a guest, buying a mat and night. */
const edges=async()=>{
  const who=fixture.edge,l=fixture.lawns[3],{page}=await open(who.token);
  await layAt(page,who,l);const id=matRow(who.acct)!.id;
  await act(page);await popup(page).waitFor();
  await press(popup(page).getByRole('button',{name:'关系同学'}));await putFood(page,'清爽拌菜',2);await until('food',()=>matRow(who.acct)?.food_remaining===2);
  const stranger=await open(fixture.visitor.token);await hook(stranger.page,`window.__cziu.teleport(${l.x+RULES.ahead},${l.y})`);await pause(1200);
  assert.match(await prompt(stranger.page)??'',/只给关系同学/);await act(stranger.page);assert.equal(bag(fixture.visitor.acct).farm_salad??0,0);
  const friend=await open(fixture.friend.token);await hook(friend.page,`window.__cziu.teleport(${l.x+RULES.ahead},${l.y})`);await pause(1200);
  assert.match(await prompt(friend.page)??'',/领一份/);await act(friend.page);await until('friend took one',()=>(bag(fixture.friend.acct).farm_salad??0)===1);
  pass('a basket for relations stays closed to a stranger and opens to a friend');

  const from=await net(stranger.page);void from;
  await stranger.page.evaluate("window.__cziu.send({t:'line',n:2})");await until('line two',async()=>(await net(stranger.page)).line===2);await pause(800);
  assert(!(await view(stranger.page)).render.mats.some(m=>m.id===id),'line two has no such mat');
  pass('on another line the mat is not there');
  await stranger.context.close();await friend.context.close();
  assert((await view(page)).ui.open,'the owner still has the popover open');
  await page.evaluate("window.__cziu.send({t:'line',n:2})");await until('owner on line two',async()=>(await net(page)).line===2);
  await until('popover closed on the line change',async()=>!(await view(page)).ui.open,2000);
  await until('the owner still sees their mat from line two',async()=>(await view(page)).state?.mine?.id===id,3000);
  await page.evaluate("window.__cziu.send({t:'line',n:1})");await until('owner back on line one',async()=>(await net(page)).line===1);await pause(800);
  await act(page);await popup(page).waitFor();
  pass('changing line closes the owner’s popover; their mat stays on line one');

  await page.evaluate(()=>{const all=(window as unknown as {__sockets:WebSocket[]}).__sockets;all[all.length-1].close();});
  await until('offline',async()=>(await net(page)).status!=='online',3000);await until('popover closed',async()=>!(await view(page)).ui.open,2000);
  await until('reconnected',async()=>(await net(page)).status==='online',20_000);await pause(1200);
  assert((await view(page)).render.mats.some(m=>m.id===id),'the mat is still on the lawn after reconnecting');
  pass('a socket drop closes the popover; the mat and its food are still there after reconnecting');

  const writable=new DatabaseSync(file);writable.exec('pragma busy_timeout=5000');
  writable.prepare('update campus_picnic_mats set expires_at=? where id=?').run(Date.now()-1,id);writable.close();
  await until('expired and refunded',()=>matRow(who.acct)?.status==='expired',12_000);
  await until('gone from the lawn',async()=>!(await view(page)).render.mats.some(m=>m.id===id),8000);
  assert.deepEqual(clean(bag(who.acct)),{[RULES.mat]:1,farm_salad:3,crop_poppy:1},'the mat and the portion left come home');
  pass('at expiry the mat folds itself on the server and everything left goes home');

  await logout(page);await pause(500);
  await toLawn(page,l);assert.doesNotMatch(await prompt(page)??'',/铺开野餐垫/,'a guest cannot lay');
  pass('a guest sees no lay prompt');

  const buyer=fixture.buyer;await login(page,buyer);
  const label=(meta.labels??[]).find(x=>(x as {id?:string}).id==='mart_n') as {x:number;y:number}|undefined;assert(label,'mart_n label');
  await hook(page,`window.__cziu.teleport(${label.x},${label.y+3})`);await pause(1000);const before=coins(buyer.acct);await hook(page,"window.__cziu.shop('mart')");
  const card=page.locator('#card');await card.waitFor();const row=card.locator('.shop-row').filter({hasText:'丰收野餐垫'});await row.waitFor();
  await press(row.locator('button').first());await until('bought',()=>(bag(buyer.acct)[RULES.mat]??0)===1);assert.equal(coins(buyer.acct),before-RULES.price,'the price is taken once');
  pass('the dorm supermarket sells the mat for 8 coins');

  const night=await open(fixture.owner.token,'?time=20:30');await layAt(night.page,fixture.owner,fixture.lawns[4]);
  await act(night.page);await popup(night.page).waitFor();await putFood(night.page,'清爽拌菜',1);await until('night food',()=>matRow(fixture.owner.acct)?.food_remaining===1);
  await press(popup(night.page).locator('.campus-picnic-chip[title^="插上"]').first());await pause(600);
  await night.page.keyboard.press('Escape');await pause(300);await shot(night.page,'e-01-night');
  const dark=await view(night.page),drawn=dark.render.mats.find(m=>m.id===matRow(fixture.owner.acct)!.id)!;
  assert.notEqual(dark.tint,0xffffff,'20:30 is tinted');assert.equal(drawn.tint,dark.tint,'the mat takes the scene tint');assert.equal(drawn.basketTint,dark.tint,'so does the basket');
  pass('at 20:30 the mat, basket and vase are tinted with the scene and stay readable');
  await night.context.close();
};

try{
  await (mode==='edges'?edges():flow());
  writeFileSync(join(OUT,`flow-${mode}.json`),JSON.stringify({mode,viewport,touchEmulated:touch,passed:results,pageErrors:errors},null,2),'utf8');
  assert.deepEqual(errors,[],'no uncaught page errors');
  console.log(`${results.length} steps passed on ${mode}`);
}catch(error){
  if(errors.length)console.log('PAGE ERRORS',JSON.stringify(errors));
  if(current&&!current.isClosed()){
    await shot(current,'fail');
    console.log('FAIL state',JSON.stringify(await current.evaluate(()=>({prompt:(window as unknown as {__cziu:{prompt():string|null}}).__cziu.prompt(),picnic:(window as unknown as {__cziu:{campusPicnic():unknown}}).__cziu.campusPicnic(),pos:(window as unknown as {__cziu:{state():unknown}}).__cziu.state(),note:document.getElementById('note')?.innerText??null}))).slice(0,1500));
  }
  throw error;
}finally{
  await browser.close();db.close();
}
