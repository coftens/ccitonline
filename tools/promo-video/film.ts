/**
 * 宣传片拍摄总控：一条时间线同时驱动“摄影机”（真实浏览器里的主角，录 canvas）和“群演”（WebSocket 同学账号）。
 * 只连本地拍摄服（默认 Vite :5230 → 游戏服 :8830，数据库 output/promo-video/film/film.db），不碰线上与个人账号。
 *
 *   node --import tsx tools/promo-video/film.ts <scene> [scene...]     （在仓库根目录运行）
 *   FILM_HEADED=1 显示浏览器窗口；镜头文件写到 output/promo-video/clips/raw/<scene>.mp4
 */
import {createRequire} from 'node:module';
import {existsSync,mkdirSync,readFileSync,writeFileSync,createWriteStream} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import WebSocket from 'ws';
import {NET,RUN_SPEED,WALK_SPEED,World,encodeMove,moveWithCollision,packState,type CampusMeta,type ServerMsg} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {SCENES as MAIN} from './scenes';
import {SHORT_SCENES} from './scenes-short';
const SCENES={...MAIN,...SHORT_SCENES};

const ROOT=resolve('.');
const FILM=resolve(process.env.FILM_DIR??'output/promo-video/film');
const RAW=resolve(process.env.FILM_OUT??'output/promo-video/clips/raw');
const URL_=process.env.FILM_URL??'http://127.0.0.1:5230/';
const WS_URL=process.env.FILM_WS??'ws://127.0.0.1:8830/campus/ws';
const {chromium}=createRequire(join(ROOT,'tools/promo-video/package.json'))('playwright-core') as typeof import('playwright-core');
const C=join(ROOT,'apps/client/public/campus');
export const meta=JSON.parse(readFileSync(join(C,'campus.json'),'utf8')) as CampusMeta;
export const world=new World(meta,new Uint8Array(inflateSync(readFileSync(join(C,'campus.bin')))));
export const place=(id:string)=>{const l=meta.labels.find(x=>x.id===id)??meta.spawns.find(x=>x.id===id);if(!l)throw Error(`no place ${id}`);return {x:l.x,y:l.y};};
export const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));

/** 20 款形象的顺序见 apps/client/src/art/avatars.ts；look = avatar + 20 × (colorway + 3 × skin + 12)。 */
const AV=['fresher','recruit','labcoat','varsity','hoodie','raincoat','chef','band','artist','coder','volunteer','biker','hanfu','goth','gardener','dancer','photographer','maker','bookworm','theater'];
export const look=(avatar:string,colorway=0,skin=0)=>{const a=AV.indexOf(avatar);if(a<0)throw Error(avatar);return a+20*(colorway+3*skin+12);};

/** 演员表：名字全部虚构。主角由摄影机浏览器扮演。 */
export const CAST={
  hero:{user:'film_hero',name:'林小满',look:look('fresher',0,1)},
  zhe:{user:'film_zhe',name:'阿哲',look:look('hoodie',0,2)},
  qing:{user:'film_qing',name:'晴晴',look:look('dancer',1,0)},
  xiong:{user:'film_xiong',name:'大熊',look:look('varsity',0,1)},
  qiqi:{user:'film_qiqi',name:'七七',look:look('photographer',2,0)},
  lan:{user:'film_lan',name:'阿岚',look:look('hanfu',0,1)},
  zhou:{user:'film_zhou',name:'老周',look:look('coder',1,2)},
} as const;
export type Role=keyof typeof CAST;

type Seat={id:number;token:string};
export function seedCast():Record<Role,Seat>{
  mkdirSync(FILM,{recursive:true});
  const file=join(FILM,'cast.json');
  const old=existsSync(file)?JSON.parse(readFileSync(file,'utf8')) as Record<string,Seat>:{};
  const store=new Store(process.env.FILM_DB??join(FILM,'film.db'));store.db.exec('pragma busy_timeout=5000');
  const out={} as Record<Role,Seat>;
  for(const [role,c] of Object.entries(CAST) as [Role,(typeof CAST)[Role]][]){
    if(old[role]&&store.session(old[role].token)){out[role]=old[role];}
    else{const r=store.register(c.user,randomUUID(),c.name,'');if(typeof r==='string')throw Error(`${role}: ${r}`);out[role]={id:r.account.id,token:r.token};}
  }
  writeFileSync(file,JSON.stringify(out,null,2));store.db.close();return out;
}

/** 一个群演：真实 WebSocket 客户端，速度与碰撞跟玩家一样受服务器校验。 */
export class Actor{
  ws!:WebSocket;x=0;y=0;dir=0;fixes=0;busy=Promise.resolve();private timer?:NodeJS.Timeout;moving=false;running=false;pose=0;
  constructor(readonly role:Role,readonly seat:Seat){}
  async join(x:number,y:number,dir=0){
    this.x=x;this.y=y;this.dir=dir;this.ws=new WebSocket(WS_URL);this.ws.binaryType='arraybuffer';
    await new Promise<void>((ok,no)=>{this.ws.once('open',()=>ok());this.ws.once('error',no);});
    const welcome=new Promise<void>(ok=>this.ws.on('message',(d,bin)=>{if(bin)return;const m=JSON.parse(String(d)) as ServerMsg;
      if(m.t==='welcome')ok();if(m.t==='fix'){this.x=m.x;this.y=m.y;this.fixes++;}if(m.t==='toast'||m.t==='sys')console.log(`[${this.role}]`,JSON.stringify(m).slice(0,160));}));
    this.ws.send(JSON.stringify({t:'hello',token:this.seat.token,look:CAST[this.role].look,x,y,line:1}));
    await welcome;this.send({t:'look',look:CAST[this.role].look});
    this.timer=setInterval(()=>{if(!this.moving)this.ws.send(encodeMove(this.x,this.y,packState(this.dir,false,false,this.pose)));},1000/NET.TICK_HZ);
    return this;
  }
  send(m:unknown){if(this.ws.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify(m));}
  async tp(x:number,y:number,dir=this.dir){this.send({t:'tp',x,y});this.x=x;this.y=y;this.dir=dir;await pause(300);}
  face(dir:'down'|'left'|'right'|'up'){this.dir={down:0,left:1,right:2,up:3}[dir];}
  say(text:string){this.send({t:'chat',text,scope:'near'});}
  emote(name:'heart'|'exclaim'|'question'|'sleep'|'happy'|'sad'|'angry'|'note'|'good'|'idea'){this.send({t:'emote',e:['heart','exclaim','question','sleep','happy','sad','angry','note','good','idea'].indexOf(name)});}
  /** 坐下（与客户端相同的姿势编码：ACTIONS 序号 + 1），面朝 dir。 */
  sit(dir:'down'|'left'|'right'|'up'){this.face(dir);this.pose=4;}
  stand(){this.pose=0;}
  act(name:'wave'|'jump'|'spin'|'sit'){this.send({t:'act',a:['wave','jump','spin','sit'].indexOf(name)});}
  /** 沿直线（遇障碍按碰撞滑动）走到目标点，速度与真实玩家一致。 */
  async walk(to:{x:number;y:number},run=false,maxMs=8000){
    const v=(run?RUN_SPEED:WALK_SPEED)/NET.TICK_HZ,end=Date.now()+maxMs;this.moving=true;
    while(Date.now()<end){
      const dx=to.x-this.x,dy=to.y-this.y,L=Math.hypot(dx,dy);if(L<0.15)break;
      const s=Math.min(v,L),mx=dx/L*s,my=dy/L*s,r=moveWithCollision(world,this.x,this.y,mx,my);
      this.dir=Math.abs(dx)>Math.abs(dy)?(dx<0?1:2):dy<0?3:0;this.x=r.x;this.y=r.y;
      this.ws.send(encodeMove(this.x,this.y,packState(this.dir,true,run)));
      await pause(1000/NET.TICK_HZ);
    }
    if(Math.hypot(to.x-this.x,to.y-this.y)>=0.15)console.log(`[${this.role}] walk stopped short at ${this.x.toFixed(2)},${this.y.toFixed(2)} → ${to.x},${to.y}; fixes ${this.fixes}`);
    this.moving=false;
  }
  leave(){clearInterval(this.timer);this.ws?.close();}
}

/** 摄影机：主角账号的真实浏览器；只录 canvas（不含页面界面），录完再导出，避免传输抢帧。 */
export class Camera{
  page!:import('playwright-core').Page;private ctx!:import('playwright-core').BrowserContext;
  constructor(private browser:import('playwright-core').Browser,readonly seat:Seat){}
  /** FILM_W/FILM_H 改默认画幅（竖屏 1080×1920）；FILM_SUFFIX 给输出文件名加后缀，横竖两版共存。 */
  async open(query:string,{w=Number(process.env.FILM_W??1920),h=Number(process.env.FILM_H??1080),hud=false,settle=6}:{w?:number;h?:number;hud?:boolean;settle?:number}={}){
    this.ctx=await this.browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1});
    await this.ctx.addInitScript(([t,l])=>{localStorage.setItem('cziu.token',t);localStorage.setItem('cziu.look',l);},[this.seat.token,String(CAST.hero.look)]);
    this.page=await this.ctx.newPage();this.page.on('pageerror',e=>console.log('pageerror',e.message));
    await this.page.goto(`${URL_}?${query}&noreport=1`,{waitUntil:'load'});
    await this.page.waitForFunction(()=>!!(window as any).__cziu&&!!document.querySelector('#game canvas'),null,{timeout:60000});
    await pause(settle*1000);
    // 刚拍完农田的主角重连会被服务器送回自己的农田（5 分钟内），非农田镜头先离开
    if(!query.includes('campus_farm')&&await this.eval<string>("__cziu.farming().view?.space??'campus'")!=='campus'){
      await this.eval(`__cziu.send({t:'farm',op:'leave',rid:'film_leave_${Date.now()}'})`);await pause(2500);}
    if(!hud)await this.page.addStyleTag({content:'body>*:not(#game){display:none!important}'});
    // hiding the HUD resizes the page and the game refits its zoom: put the requested zoom back
    const z=Number(new URLSearchParams(query).get('zoom')??0);await pause(600);if(z)await this.eval(`__cziu.zoom(${z})`);await pause(300);
    return this;
  }
  eval<T>(js:string):Promise<T>{return this.page.evaluate(js) as Promise<T>;}
  /** 摄影机脱离主角，从 a 平移到 b（米），每帧由时间决定，缓入缓出。不等待结束。 */
  pan(a:{x:number;y:number},b:{x:number;y:number},ms:number){
    // a string, not a function: tsx would wrap the inner named functions in __name(), which the page lacks
    return this.eval(`(()=>{const a=${JSON.stringify(a)},b=${JSON.stringify(b)},ms=${ms},t0=performance.now();const ease=k=>k<.5?2*k*k:1-(-2*k+2)**2/2;
      const step=()=>{const k=Math.min(1,(performance.now()-t0)/ms),e=ease(k);__cziu.look(a.x+(b.x-a.x)*e,a.y+(b.y-a.y)*e);if(k<1)requestAnimationFrame(step);};step();})()`);
  }
  hold(at:{x:number;y:number}){return this.eval(`__cziu.look(${at.x},${at.y})`);}
  /** 摄影机平滑跟随主角：x 跟主角，y 固定（给了 y）或跟主角加偏移 dy；直到 untrack()。 */
  track({y,dy=0,lag=0.12}:{y?:number;dy?:number;lag?:number}={}){
    return this.eval(`(()=>{window.__track=true;const s0=__cziu.state();let cx=s0.x,cy=${y??'s0.y+'+dy};const step=()=>{if(!window.__track)return;const s=__cziu.state();
      cx+=(s.x-cx)*${lag};cy+=((${y??'s.y+'+dy})-cy)*${lag};__cziu.look(cx,cy);requestAnimationFrame(step);};step();})()`);
  }
  untrack(){return this.eval('window.__track=false');}
  teleport(x:number,y:number){return this.eval(`__cziu.teleport(${x},${y})`);}
  say(text:string){return this.page.evaluate(t=>(window as any).__cziu.send({t:'chat',text:t,scope:'near'}),text);}
  emote(e:number){return this.eval(`__cziu.emote(${e})`);}
  /** 主角移动：x/y 为方向分量（-1..1），0,0 停下。 */
  input(x:number,y:number,run=false){return this.eval(`__cziu.input(${x},${y},${run})`);}
  async walkTo(to:{x:number;y:number},run=false,maxMs=12000){
    const end=Date.now()+maxMs;
    try{
      while(Date.now()<end){const s=await this.eval<{x:number;y:number}>('__cziu.state()');const dx=to.x-s.x,dy=to.y-s.y,L=Math.hypot(dx,dy);
        if(L<0.25)break;await this.input(dx/L,dy/L,run);await pause(50);}
      await this.input(0,0);
    }catch(e){if(!this.page.isClosed())throw e;}  // a walk still going when the shot ends just stops
  }
  async record(name:string,seconds:number,during:()=>Promise<void>=async()=>{}){
    // FILM_BITRATE：长镜头（整条骑行路线）调低码率，避免录制缓冲占满内存
    await this.page.evaluate((bitrate)=>{const c=document.querySelector('#game canvas') as HTMLCanvasElement,s=c.captureStream(60);
      const r=new MediaRecorder(s,{mimeType:'video/mp4;codecs=avc1.640033',videoBitsPerSecond:bitrate});
      (window as any).__parts=[];r.ondataavailable=e=>{if(e.data.size)(window as any).__parts.push(e.data);};
      r.onstop=()=>{(window as any).__recDone=true;};(window as any).__rec=r;(window as any).__recDone=false;r.start();},Number(process.env.FILM_BITRATE??45e6));
    const t0=Date.now();await during();const left=seconds*1000-(Date.now()-t0);if(left>0)await pause(left);
    await this.page.evaluate(()=>(window as any).__rec.stop());await this.page.waitForFunction(()=>(window as any).__recDone,null,{timeout:30000});
    mkdirSync(RAW,{recursive:true});const file=join(RAW,`${name}${process.env.FILM_SUFFIX??''}.mp4`),sink=createWriteStream(file);
    const size=await this.page.evaluate(async()=>{const w=window as any;w.__all=new Uint8Array(await new Blob(w.__parts).arrayBuffer());return w.__all.length as number;});
    for(let at=0;at<size;at+=4<<20)sink.write(Buffer.from(await this.page.evaluate(([a,b])=>{const v=(window as any).__all.subarray(a,b) as Uint8Array;let t='';for(let i=0;i<v.length;i+=0x8000)t+=String.fromCharCode(...v.subarray(i,i+0x8000));return btoa(t);},[at,Math.min(size,at+(4<<20))]),'base64'));
    await new Promise(r=>sink.end(r));console.log('recorded',file,(size/1e6).toFixed(1),'MB');return file;
  }
  close(){return this.ctx.close();}
}

export type Kit={cam:Camera;cast:Record<Role,Seat>;actor:(role:Exclude<Role,'hero'>,x:number,y:number,dir?:number)=>Promise<Actor>};

const wanted=process.argv.slice(2);
if(wanted.length){
  const cast=seedCast();
  const browser=await chromium.launch({headless:process.env.FILM_HEADED!=='1',executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--use-angle=d3d11','--enable-gpu-rasterization','--ignore-gpu-blocklist','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--autoplay-policy=no-user-gesture-required']});
  try{
    for(const name of wanted){
      const scene=SCENES[name];if(!scene)throw Error(`no scene ${name}; have ${Object.keys(SCENES).join(', ')}`);
      const actors:Actor[]=[];const cam=new Camera(browser,cast.hero);
      const kit:Kit={cam,cast,actor:async(role,x,y,dir=0)=>{const a=await new Actor(role,cast[role]).join(x,y,dir);actors.push(a);return a;}};
      try{await scene(kit,name);}finally{for(const a of actors)a.leave();await cam.close().catch(()=>{});}
    }
  }finally{await browser.close();}
}
