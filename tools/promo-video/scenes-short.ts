/** 第二支（竖屏快剪）专用镜头：p- 开头。用 FILM_W=1080 FILM_H=1920 运行。坐标单位是米。 */
import type {Kit} from './film';
import {pause} from './film';

type Scene=(kit:Kit,name:string)=>Promise<void>;
const P=(x:number,y:number)=>({x,y});
/** 空镜：镜头从 a 平移到 b（可选让主角从 hero 走到 to）。 */
const pan=(q:string,a:{x:number;y:number},b:{x:number;y:number},sec=4,hero?:{at:{x:number;y:number};to:{x:number;y:number}}):Scene=>async({cam},name)=>{
  await cam.open(q);if(hero){await cam.teleport(hero.at.x,hero.at.y);await pause(600);}
  await cam.hold(a);await pause(1500);
  await cam.record(name,sec,async()=>{await cam.pan(a,b,sec*1000);if(hero)void cam.walkTo(hero.to,false,sec*1000);});
};

export const SHORT_SCENES:Record<string,Scene>={
  'p-lib':pan('at=refuse&time=10:10&season=spring&weather=clear&zoom=1',P(556,446),P(556,436),4,{at:P(538,452),to:P(575,452)}),
  'p-c1':pan('at=refuse&time=11:55&season=spring&weather=clear&zoom=1',P(639,570),P(639,560),4),
  'p-c2':pan('at=refuse&time=11:55&season=spring&weather=clear&zoom=1',P(494,562),P(494,552),4),
  'p-teach':pan('at=refuse&time=08:40&season=spring&weather=clear&zoom=1',P(752,236),P(768,262),4),
  'p-teach2':pan('at=refuse&time=08:40&season=spring&weather=clear&zoom=2',P(703,186),P(708,200),4),
  'p-dorm':pan('at=refuse&time=18:40&season=spring&weather=clear&zoom=1',P(720,572),P(720,598),4),
  'p-clubs':pan('at=refuse&time=12:30&season=spring&weather=clear&zoom=2',P(558,512),P(558,534),4),
  'p-clubs-l':pan('at=refuse&time=12:30&season=spring&weather=clear&zoom=2',P(546,512),P(546,532),4),
  /** 北大门：主角从门外走进来，门头校名牌在画面里。 */
  async 'p-ngate'({cam},name){
    await cam.open('at=north_gate&time=07:50&season=spring&weather=clear&zoom=2');
    await cam.teleport(557,104);await pause(600);await cam.track({dy:3,lag:.15});await pause(1000);
    await cam.record(name,5,async()=>{await cam.walkTo(P(557,124),false,5000);});
  },
  /** 下沉式音乐广场：果子乐队在演出，几个同学跑来听、冒音符。 */
  async 'p-band'({cam,actor},name){
    await cam.open('at=refuse&time=15:00&season=spring&weather=clear&zoom=2');
    await cam.teleport(652,344);await pause(600);await cam.hold(P(656,336));
    const a=await actor('qing',644,350,3),b=await actor('xiong',666,350,3),c=await actor('qiqi',650,352,3);await pause(1500);
    await cam.record(name,5,async()=>{void a.walk(P(651,343));void b.walk(P(661,343));void c.walk(P(656,345));await pause(1600);a.emote('note');await pause(300);b.emote('happy');await pause(300);c.emote('note');await pause(800);a.act('jump');b.act('wave');});
  },
  /** 工业互联网大楼 10 楼：坐电梯上来，走向 1010 办公室。 */
  async 'p-gy10'({cam},name){
    await cam.open('at=gyhlw&time=10:00&season=spring&zoom=3',{settle:7});
    await cam.eval(`__cziu.enter('gyhlw',0)`);await pause(1500);await cam.eval(`__cziu.stairs('lift')`);await pause(800);
    console.log('10F',JSON.stringify(await cam.eval('__cziu.lift(9)')));await pause(2500);await cam.eval('__cziu.zoom(3)');await pause(400);
    await cam.track({dy:-1,lag:.12});await pause(800);
    await cam.record(name,6,async()=>{await cam.eval('__cziu.click(156,248)');});
  },
  /** 沿用户推荐的红线跑一遍：北大门 → 阶梯教室 → 文博楼 → 图书馆门前 → 中轴南下到南大门。
   * 用游戏自己的点地面寻路（沿路网、绕开树和路灯），途经点之间由寻路决定；剪辑时快进。 */
  async 'p-route'({cam},name){
    await cam.open('at=north_gate&time=16:30&season=spring&weather=clear&zoom=2');
    await cam.teleport(557,128);await pause(800);await cam.track({dy:0,lag:.2});await pause(600);
    const via=[P(703,196),P(722,300),P(690,448),P(556,452),P(557.5,622)];
    const log:string[]=[];const t0=Date.now();
    await cam.record(name,5,async()=>{
      for(const v of via){
        await cam.eval(`__cziu.click(${v.x},${v.y})`);let last={x:0,y:0},still=0;
        while(still<8){await pause(250);const s=await cam.eval<{x:number;y:number}>('__cziu.state()');
          if(Math.hypot(s.x-v.x,s.y-v.y)<2.5)break;still=Math.hypot(s.x-last.x,s.y-last.y)<0.05?still+1:0;last=s;}
        log.push(`${((Date.now()-t0)/1000).toFixed(1)}s ${JSON.stringify(await cam.eval('__cziu.state()'))}`);
      }
    });
    console.log(log.join(' | '));
  },
  /** 夜里的校园俯瞰（结尾悬念的底）：宿舍和教学楼的灯一格格亮着。 */
  'p-night':pan('at=refuse&time=22:10&season=autumn&weather=clear&zoom=1',P(600,470),P(600,430),5),
};
