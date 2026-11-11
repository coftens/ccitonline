/** 分镜：每个镜头一段函数，读起来就是走位表。坐标单位是米（与 campus.json 一致）。 */
import type {Kit} from './film';
import {pause} from './film';

type Scene=(kit:Kit,name:string)=>Promise<void>;
const P=(x:number,y:number)=>({x,y});

async function enterFarm(cam:Kit['cam'],zoom:number){
  await cam.open(`at=campus_farm&time=09:20&season=summer&weather=clear&zoom=${zoom}`);
  await cam.eval(`__cziu.send({t:'farm',op:'enter',rid:'film_${Date.now()}'})`);await pause(2500);
  await cam.eval(`__cziu.zoom(${zoom})`);await pause(400);
}

async function catScene(cam:Kit['cam'],name:string,id:number,time:string){
  await cam.open(`at=refuse&${time}&season=spring&weather=clear&zoom=4`);
  const where=async()=>(await cam.eval<{id:number;x:number;y:number}[]>('__cziu.animals()')).find(a=>a.id===id)!;
  const a=await where();await cam.teleport(a.x-3.2,a.y+0.1);await pause(800);
  await cam.record(name,9,async()=>{
    await cam.walkTo(P(a.x-1.1,a.y+0.1));await pause(500);
    await cam.eval(`__cziu.pet(${id},"pet")`);await pause(2300);await cam.eval(`__cziu.pet(${id},"feed","cat_can")`);
    await pause(2300);await cam.eval(`__cziu.pet(${id},"pet")`);
  });
}

export const SCENES:Record<string,Scene>={
  // ---------------------------------------------------------------- 开场与地标（空镜为主）
  /** 南大门清晨：主角从门外走进校园。 */
  async 'gate-morning'({cam},name){
    await cam.open('at=south_gate&time=07:35&season=spring&weather=clear&zoom=2');
    await cam.teleport(558,664);await pause(1200);
    await cam.record(name,8,async()=>{await pause(400);await cam.input(0,-1);await pause(7000);await cam.input(0,0);});
  },
  /** 图文信息中心南立面，镜头从西向东慢移。 */
  async 'est-library'({cam},name){
    await cam.open('at=refuse&time=09:40&season=spring&weather=clear&zoom=1');
    await cam.hold(P(520,436));await pause(1500);
    await cam.record(name,8,async()=>{await cam.pan(P(520,436),P(592,436),8000);});
  },
  /** 教学楼 A–E 弧形楼群，镜头由北向南。 */
  async 'est-teaching'({cam},name){
    await cam.open('at=refuse&time=08:20&season=spring&weather=clear&zoom=1');
    await cam.hold(P(796,200));await pause(1500);
    await cam.record(name,8,async()=>{await cam.pan(P(796,200),P(800,330),8000);});
  },
  /** 下沉式音乐广场与艺术长廊，傍晚。 */
  async 'est-sunken'({cam},name){
    await cam.open('at=refuse&time=16:50&season=spring&weather=clear&zoom=1');
    await cam.hold(P(560,322));await pause(1500);
    await cam.record(name,7,async()=>{await cam.pan(P(560,322),P(615,330),7000);});
  },
  /** 一食堂天润楼，午饭时间门口人多。 */
  async 'canteen-lunch'({cam},name){
    await cam.open('at=refuse&time=11:52&season=spring&weather=clear&zoom=2');
    await cam.hold(P(628,566));await pause(2500);
    await cam.record(name,7,async()=>{await cam.pan(P(628,566),P(652,566),7000);});
  },
  /** 樱花园，春天上午。 */
  async 'sakura'({cam},name){
    await cam.open('at=refuse&time=10:30&season=spring&weather=clear&zoom=2');
    await cam.hold(P(622,446));await pause(1500);
    await cam.record(name,7,async()=>{await cam.pan(P(622,446),P(648,450),7000);});
  },
  /** 天鹅湖：主角沿湖向东走。 */
  async 'swan-lake'({cam},name){
    await cam.open('at=swan_lake&time=16:40&season=spring&weather=clear&zoom=2');
    await cam.record(name,7,async()=>{await pause(300);await cam.input(1,0);await pause(6200);await cam.input(0,0);});
  },
  /** 宿舍区夜景：窗户一格格亮着。 */
  async 'dorm-night'({cam},name){
    await cam.open('at=refuse&time=21:40&season=spring&weather=clear&zoom=2');
    await cam.hold(P(700,592));await pause(1500);
    await cam.record(name,7,async()=>{await cam.pan(P(700,592),P(740,592),7000);});
  },
  // ---------------------------------------------------------------- 撸猫
  /** 撸猫：主角走近亲人的猫，摸摸、喂罐头。id 3 奶盖（宿舍区，亲人）、4 三花姐（樱花园，爱睡）。 */
  async 'cat-pet'({cam},name){await catScene(cam,name,3,'time=15:20');},
  async 'cat-sakura'({cam},name){await catScene(cam,name,4,'time=10:40');},
  // ---------------------------------------------------------------- 实践园（主角自己的农田，见 seed-world.ts）
  /** 主角从实践园大门走进自己的农田。 */
  async 'farm-wide'({cam},name){
    await enterFarm(cam,2);await cam.teleport(231,209);await pause(600);
    await cam.record(name,8,async()=>{await pause(300);await cam.walkTo(P(231,196));});
  },
  /** 沿白菜垄一棵棵收菜（7 号快捷格是收获）。 */
  async 'farm-harvest'({cam},name){
    await enterFarm(cam,4);await cam.walkTo(P(231,206.6));await cam.walkTo(P(210.6,206.6));console.log("at",JSON.stringify(await cam.eval("__cziu.state()")));await cam.page.keyboard.press('7');await pause(300);
    await cam.track({y:203.2});await pause(1500);
    await cam.record(name,9,async()=>{
      for(let c=41;c<=46;c++){
        const x=128+2*c+1;await cam.walkTo(P(x,206.6));
        const at=await cam.eval<{x:number;y:number}>(`__cziu.farmScreen(${c},47)`);await cam.page.mouse.click(at.x,at.y);await pause(700);
      }
    });
  },
  // ---------------------------------------------------------------- 钓鱼
  /** 溪畔渔屋旁甩竿、咬钩、按住空格收线。 */
  async 'fishing'({cam},name){
    await cam.open('at=fishing_hut&time=16:20&season=summer&weather=clear&zoom=3');
    await cam.teleport(440,462);await pause(500);await cam.input(0,1);await pause(150);await cam.input(0,0);await pause(800);
    await cam.track({dy:1.5});await pause(800);
    await cam.record(name,16,async()=>{
      await pause(500);await cam.eval(`__cziu.send({t:'fishing',op:'cast'})`);
      const phase=()=>cam.eval<string|null>('__cziu.fishing().session?.phase??null');
      for(let n=0;n<200&&await phase()!=='bite';n++)await pause(50);
      await cam.page.keyboard.press('e');
      for(let n=0;n<40&&await phase()==='fighting';n++){await cam.page.keyboard.down(' ');await pause(900);await cam.page.keyboard.up(' ');await pause(350);}
      console.log('fishing ended',await phase());
    });
  },
  // ---------------------------------------------------------------- 第八节课（拍摄服需以 WONDERS_TEST=1 启动）
  /** 悬念：深夜走进教学楼，打着手电筒穿过走廊。 */
  async 'night-corridor'({cam},name){
    await cam.open('at=jxl_c&time=23:20&season=autumn&zoom=3',{settle:7});
    console.log('enter',JSON.stringify(await cam.eval(`__cziu.enter('jxl_a',2)`)));await pause(2500);await cam.eval('__cziu.zoom(3)');
    await cam.page.keyboard.press('f');await pause(600);
    const at=await cam.eval<{x:number;y:number}>('__cziu.state()');console.log('inside at',JSON.stringify(at));
    await cam.record(name,10,async()=>{await pause(400);await cam.input(1,0);await pause(4200);await cam.input(0,-1);await pause(2400);await cam.input(1,0);await pause(2600);await cam.input(0,0);});
  },
  /** 悬念：深夜的教学楼外，零星几盏灯，主角一个人慢慢走过花岗岩广场。 */
  async 'teach-night'({cam},name){
    await cam.open('at=jxl_c&time=23:40&season=autumn&weather=fog&zoom=2');
    await cam.teleport(768,322);await pause(800);await cam.track({dy:-5});await pause(1000);
    await cam.record(name,12,async()=>{await pause(500);await cam.walkTo(P(768,296));});
  },
  /** 白天的教室（室内）：一排排课桌，走廊里走过。 */
  async 'classroom'({cam},name){
    await cam.open('at=jxl_c&time=10:10&season=autumn&zoom=3',{settle:7});
    await cam.eval(`__cziu.enter('jxl_a',2)`);await pause(2500);await cam.eval('__cziu.zoom(3)');
    await cam.record(name,7,async()=>{await pause(400);await cam.input(1,0);await pause(3200);await cam.input(0,-1);await pause(2400);await cam.input(0,0);});
  },
  // ---------------------------------------------------------------- 时间与天气
  /** 黄昏到入夜的延时：图书馆前，时钟 900 倍速。 */
  async 'timelapse-dusk'({cam},name){
    await cam.open('at=refuse&time=17:10&speed=900&season=spring&weather=clear&zoom=1');
    await cam.hold(P(556,440));await pause(1000);
    await cam.record(name,9);
  },
  /** 雨中的天鹅湖。 */
  async 'rain-lake'({cam},name){
    await cam.open('at=swan_lake&time=14:30&season=summer&weather=rain&zoom=2');
    await cam.record(name,6,async()=>{await pause(500);await cam.input(-1,0);await pause(5000);await cam.input(0,0);});
  },
  /** 冬天下雪的中心广场。 */
  async 'snow-plaza'({cam},name){
    await cam.open('at=refuse&time=10:00&season=winter&weather=snow&zoom=2');
    await cam.hold(P(520,300));await pause(1500);
    await cam.record(name,6,async()=>{await cam.pan(P(520,300),P(540,300),6000);});
  },
  // ---------------------------------------------------------------- 多人
  /** 中心广场：同学们从两侧走来汇合，聊天、表情、挥手（3 倍近景）。 */
  async 'group-meet'({cam,actor},name){
    const c=P(493,312);
    await cam.open('at=plaza_center&time=10:20&season=spring&weather=clear&zoom=4');
    await cam.teleport(c.x,c.y);await pause(1000);await cam.hold(P(c.x,c.y-0.6));
    const zhe=await actor('zhe',c.x-12,c.y-0.6,2),qing=await actor('qing',c.x+11,c.y+0.8,1),xiong=await actor('xiong',c.x-11,c.y+1.6,2),qiqi=await actor('qiqi',c.x+10,c.y-1.4,1);
    await pause(1500);
    await cam.record(name,10,async()=>{
      void zhe.walk(P(c.x-1.6,c.y-0.5));void qing.walk(P(c.x+1.6,c.y+0.3));void xiong.walk(P(c.x-1.3,c.y+1.1));void qiqi.walk(P(c.x+1.2,c.y-1.1));
      await pause(3300);await cam.say('大家都到啦！');await pause(1100);zhe.say('走，去天鹅湖！');await pause(700);qing.emote('happy');
      await pause(800);xiong.act('wave');await pause(900);qiqi.emote('heart');
    });
  },
  /** 一群人跟着主角走过桥。 */
  async 'group-walk'({cam,actor},name){
    const s=P(681,488);
    await cam.open('at=br_piling&time=15:30&season=spring&weather=clear&zoom=2');
    await cam.teleport(s.x,s.y);await pause(800);
    const zhe=await actor('zhe',s.x-1.2,s.y+1.2,3),qing=await actor('qing',s.x+1.2,s.y+1.4,3),xiong=await actor('xiong',s.x,s.y+2.6,3),lan=await actor('lan',s.x-1.4,s.y+3.4,3);
    await pause(1500);
    await cam.record(name,8,async()=>{
      await pause(300);await cam.input(0,-1);
      void zhe.walk(P(s.x-1.2,s.y-22));void qing.walk(P(s.x+1.2,s.y-21.6));void xiong.walk(P(s.x,s.y-20.6));void lan.walk(P(s.x-1.4,s.y-19.8));
      await pause(2500);qing.say('今天天气好好');await pause(2000);xiong.emote('note');await pause(2500);await cam.input(0,0);
    });
  },
  /** 双人单车：主角骑车、晴晴坐后座，沿天鹅湖南岸向西骑。先骑到湖边再开机。 */
  async 'bike-duo'({cam,actor},name){
    await cam.open('at=refuse&time=16:10&season=spring&weather=clear&zoom=3');
    // 车会停在上一条拍完的地方（10 分钟后才归位）：取离起点最近的空车
    const homes=await cam.eval<{i:number;x:number;y:number}[]>('__cziu.bikeHomes()'),moved=await cam.eval<[number,number,number,number,number][]>('__cziu.bikes()');
    const now=homes.map(h=>{const m=moved.find(b=>b[0]===h.i);return m?{i:h.i,x:m[1],y:m[2],busy:m[3]>0}:{...h,busy:false};}).filter(b=>!b.busy);
    const home=now.sort((a,b)=>Math.hypot(a.x-689,a.y-543)-Math.hypot(b.x-689,b.y-543))[0];
    await cam.teleport(home.x,home.y+0.9);await pause(800);
    console.log('mount',JSON.stringify(await cam.eval('__cziu.interact()')));await pause(800);
    const bike=(await cam.eval<{bike:number|null}>('__cziu.riding()')).bike;if(bike===null)throw Error('hero did not get on a bike');
    const me=await cam.eval<{x:number;y:number}>('__cziu.state()');
    const qing=await actor('qing',me.x+0.45,me.y+0.2,1);await pause(700);qing.send({t:'bikeBoard',i:bike});await pause(1200);
    console.log('bikes',JSON.stringify(await cam.eval('__cziu.bikes()')));
    await cam.walkTo(P(683,540));await cam.walkTo(P(683,486));await cam.walkTo(P(678,486));
    await cam.track({dy:-1.6,lag:.18});await pause(700);
    await cam.record(name,9,async()=>{await pause(200);void cam.walkTo(P(612,486));await pause(3500);qing.say('风好舒服～');await pause(2500);qing.emote('note');});
    await cam.input(0,0);
  },
  /** 樱花园草坪：主角铺开野餐垫、摆上沙拉；阿哲、晴晴、阿岚坐上来一起举杯，触发合照。 */
  async 'picnic'({cam,actor},name){
    const M=P(639,443);
    await cam.open('at=sakura&time=14:40&season=spring&weather=clear&zoom=4');
    const rid=()=>'film_'+Math.random().toString(36).slice(2);
    const mineId=async()=>(await cam.eval<{mine?:{id:string}}|null>('__cziu.campusPicnic().state'))?.mine?.id;
    const old=await mineId();if(old){await cam.eval(`__cziu.send({t:'campusPicnic',op:'fold',id:'${old}',rid:'${rid()}'})`);await pause(800);}
    await cam.teleport(M.x-1.7,M.y);await pause(600);await cam.input(1,0);await pause(120);await cam.input(0,0);await pause(500);
    await cam.hold(P(M.x,M.y-0.6));
    const zhe=await actor('zhe',M.x-7,M.y+1.6,2),qing=await actor('qing',M.x+7,M.y+2,1),lan=await actor('lan',M.x+1,M.y-6,0);await pause(1000);
    await cam.record(name,13,async()=>{
      await pause(400);await cam.eval(`__cziu.send({t:'campusPicnic',op:'lay',x:${M.x},y:${M.y},rid:'${rid()}'})`);await pause(1200);
      const id=await mineId();console.log('mat',id);
      await cam.eval(`__cziu.send({t:'campusPicnic',op:'food',id:'${id}',item:'farm_salad',quantity:3,audience:'everyone',rid:'${rid()}'})`);
      await cam.walkTo(P(M.x-2.4,M.y+1.3),false,2000);
      await Promise.all([zhe.walk(P(M.x-1.45,M.y+0.1),false,5000),qing.walk(P(M.x+1.45,M.y+0.1),false,5000),lan.walk(P(M.x,M.y-0.45),false,5000)]);
      zhe.sit('right');qing.sit('left');lan.sit('down');await pause(1000);
      qing.say('开动啦～');await pause(1300);
      for(const a of [zhe,qing,lan]){a.send({t:'campusPicnic',op:'toast',id,rid:rid()});await pause(250);}
      await pause(1500);zhe.emote('happy');qing.emote('heart');lan.emote('note');
    });
  },
  /** 结尾：大家在图书馆前一起挥手。 */
  async 'finale-wave'({cam,actor},name){
    const c=P(556,449.6);
    await cam.open('at=refuse&time=15:40&season=spring&weather=clear&zoom=3');
    await cam.teleport(c.x,c.y);await pause(800);await cam.hold(P(c.x,c.y-3.4));
    const row:[Parameters<Kit['actor']>[0],number][]=[['zhe',-4.5],['qing',-3],['xiong',-1.5],['qiqi',1.5],['lan',3],['zhou',4.5]];
    const people=await Promise.all(row.map(([r,dx])=>actor(r,c.x+dx,c.y+(Math.abs(dx)>3?0.5:0),0)));
    await pause(2000);
    await cam.record(name,7,async()=>{
      await pause(800);for(const [i,p] of people.entries()){setTimeout(()=>p.act('wave'),i*120);}await cam.eval('__cziu.send({t:"act",a:0})');
      await pause(2500);for(const [i,p] of people.entries()){setTimeout(()=>p.emote(i%2?'heart':'happy'),i*150);}await cam.emote(4);
    });
  },
};
