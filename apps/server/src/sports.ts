import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { SPORTS_BY_ID, SPORTS_RULES, SPORTS_TEAM, basketballWindow, basketballDefended, footballTarget, footballGoalCrossing, inSportsCourt, sportsPracticeSpot,
  type SportsCourt,type SportsMember,type SportsMsg,type SportsMessage,type SportsView,type SportsRecord,type SportsRank } from '@cziu/shared';

export interface SportsPlayer {id:number;name:string;look:number;x:number;y:number;state:number;line:number;account:{id:number}|null;level:unknown;bike:number}
interface Member extends SportsMember {acct:number|null;until:number;off:number;lastX:number;lastY:number;movingUntil:number;cooldown:number;slowUntil:number;charge:{seq:number;at:number}|null;seq:number;actions:number}
interface Shot {by:number;team:0|1;value:number;at:number;rim:boolean;assist:number|null}
interface Room extends Omit<SportsView,'members'|'event'> {members:Member[];line:number;created:number;started:number;shortAt:number;last:number;releaseAt:number;lastTouch:number|null;passer:number|null;passAt:number;shot:Shot|null;event:SportsView['event'];eventSeq:number;resetTeam:0|1;nextServe:number;settled:boolean;combo:number;restart?:{x:number;y:number}}
interface Hooks<P extends SportsPlayer> {players():Iterable<P>;player(id:number):P|undefined;eligible(p:P):boolean;send(p:P,m:SportsMessage):void;place(p:P,x:number,y:number):void}
const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const facing=(dir:number):[number,number]=>dir===1?[-1,0]:dir===2?[1,0]:dir===3?[0,-1]:[0,1];
const week=(now:number)=>Math.floor((now+8*3600_000-4*86400_000)/(7*86400_000));

/** Authoritative ball simulation. Player poses are cosmetic; clients never decide possession or scores. */
export class Sports<P extends SportsPlayer> {
  private readonly rooms=new Map<string,Room>();
  private readonly membership=new Map<number,string>();
  private readonly limits=new Map<number,{at:number;n:number}>();
  private readonly subscribers=new Set<number>();
  constructor(private readonly db:DatabaseSync,private readonly h:Hooks<P>,private readonly clock=Date.now) {
    db.exec(`create table if not exists sports_records(acct integer not null,sport text not null,best integer not null default 0,games integer not null default 0,goals integer not null default 0,assists integer not null default 0,rebounds integer not null default 0,steals integer not null default 0,primary key(acct,sport));
      create table if not exists sports_weekly(acct integer not null,sport text not null,week integer not null,best integer not null,primary key(acct,sport,week));
      create table if not exists sports_results(id text primary key,at integer not null);`);
    const columns=db.prepare('pragma table_info(sports_records)').all() as {name:string}[];
    if(!columns.some(c=>c.name==='challenges'))db.exec('alter table sports_records add column challenges integer not null default 0');
  }
  active(p:P){return this.membership.has(p.id);}
  private mine(p:P){return this.rooms.get(this.membership.get(p.id)??'');}
  private member(r:Room,id:number){return r.members.find(m=>m.id===id);}
  private error(p:P,message:string){this.h.send(p,{t:'sports-error',message});}
  records(acct:number|null,now=this.clock()) {
    const rows=acct?this.db.prepare('select * from sports_records where acct=?').all(acct) as unknown as SportsRecord[]:[];
    const records=rows.map(r=>({...r,weeklyBest:Number(this.db.prepare('select best from sports_weekly where acct=? and sport=? and week=?').get(acct!,r.sport,week(now))?.best??0)}));
    const rank=(sport:string)=>this.db.prepare('select a.name,w.best score from sports_weekly w join accounts a on a.id=w.acct where w.sport=? and w.week=? order by w.best desc,a.id asc limit 10').all(sport,week(now)) as unknown as SportsRank[];
    return {t:'sports-records' as const,records,football:rank('football'),basketball:rank('basketball')};
  }
  act(p:P,msg:SportsMsg) {
    const now=this.clock(),lim=this.limits.get(p.id);
    if(lim&&now-lim.at<1000){if(++lim.n>25)return;}else this.limits.set(p.id,{at:now,n:1});
    if(msg.op==='leave'){this.leave(p);return;}
    if(msg.op==='records'){this.h.send(p,this.records(p.account?.id??null,now));return;}
    if(!this.h.eligible(p))return this.error(p,'请先下车并回到室外球场');
    if(msg.op==='join'){this.join(p,msg,now);return;}
    const r=this.mine(p),m=r&&this.member(r,p.id);if(!r||!m)return;
    if(msg.op==='ready'){
      if(r.phase!=='lobby')return;m.ready=!m.ready;
      const a=r.members.filter(x=>x.team===0),b=r.members.filter(x=>x.team===1);
      if(a.length===b.length&&a.length>0&&r.members.every(x=>x.ready&&x.connected)){
        r.phase='countdown';r.until=now+3000;r.message='准备开球';
        r.members.forEach((v,i)=>{const q=this.h.player(v.id);if(q){const c=SPORTS_BY_ID[r.court],spot=c.sport==='football'?{x:(c.x0+c.x1)/2+(i<2?-3:3),y:(c.y0+c.y1)/2+(v.team===0?5:-5)}:{x:c.goal[0]+(i%2?-3:3),y:c.goal[1]+8+v.team*2};this.h.place(q,spot.x,spot.y);v.x=q.x;v.y=q.y;}});
        this.event(r,'whistle',now);
      }this.sendNearby();return;
    }
    if(msg.op==='cancel'){m.charge=null;return;}
    if(r.phase!=='playing')return;
    const c=SPORTS_BY_ID[r.court];if(!inSportsCourt(c,p.x,p.y,2))return;
    if(msg.op==='charge'){
      if(r.ball.holder!==p.id||now<m.cooldown||!Number.isSafeInteger(msg.seq)||msg.seq<=m.seq)return;
      m.seq=msg.seq;m.charge={seq:msg.seq,at:now};return;
    }
    if(msg.op==='shoot'){
      const charge=m.charge;m.charge=null;
      if(!charge||charge.seq!==msg.seq||r.ball.holder!==p.id||now<m.cooldown)return;
      if(!Number.isFinite(msg.held)||msg.held<0||msg.held>1800||Math.abs(now-charge.at-msg.held)>450)return this.error(p,'这次出手已取消，请重新蓄力');
      if(!Number.isFinite(msg.dx)||!Number.isFinite(msg.dy))return;
      m.cooldown=now+350;m.actions++;this.shoot(r,m,msg,now);return;
    }
    if(now<m.cooldown)return;
    if(msg.op==='pass'){
      if(r.ball.holder!==m.id){m.action='call';m.actionAt=now;m.cooldown=now+1200;return;}
      const raw=Number.isFinite(msg.dx)&&Number.isFinite(msg.dy)?[msg.dx!,msg.dy!] as [number,number]:facing(m.dir);
      const norm=Math.hypot(...raw)||1,dx=raw[0]/norm,dy=raw[1]/norm;
      const teammates=r.members.filter(t=>t.id!==m.id&&t.team===m.team&&t.connected&&distance(m,t)<22).sort((a,b)=>{
        const score=(v:Member)=>(dx*(v.x-m.x)+dy*(v.y-m.y))/Math.max(.1,distance(v,m));return score(b)-score(a);
      });
      const to=teammates.find(v=>(dx*(v.x-m.x)+dy*(v.y-m.y))/Math.max(.1,distance(v,m))>-.2);
      const tx=to?to.x-m.x:dx*8,ty=to?to.y-m.y:dy*8,len=Math.hypot(tx,ty)||1;
      this.release(r,m,now);r.ball.vx=tx/len*(c.sport==='football'?12:10);r.ball.vy=ty/len*(c.sport==='football'?12:10);r.ball.z=c.sport==='basketball'?1.2:.15;r.ball.vz=c.sport==='basketball'?1.3:0;
      r.passer=m.id;r.passAt=now;m.action='pass';m.actionAt=now;m.cooldown=now+400;m.actions++;this.event(r,'pass',now);return;
    }
    if(msg.op==='steal'){
      m.charge=null;m.cooldown=now+1000;m.slowUntil=now+350;m.action='steal';m.actionAt=now;m.actions++;
      const holder=r.ball.holder&&this.member(r,r.ball.holder);
      if(holder&&holder.team!==m.team&&distance(m,r.ball)<1.65&&now>r.releaseAt){
        const [dx,dy]=facing(holder.dir),side=(m.x-holder.x)*dx+(m.y-holder.y)*dy;
        if(c.sport==='football'||side>-.35){this.take(r,m,now);m.steals++;this.event(r,'steal',now,'断球成功');}
      }return;
    }
    if(msg.op==='defend'){
      if(c.sport==='football'){m.action='call';m.actionAt=now;m.cooldown=now+1200;return;}
      m.charge=null;m.action='jump';m.actionAt=now;m.cooldown=now+1000;m.slowUntil=now+550;m.actions++;this.event(r,'jump',now);
    }
  }
  private join(p:P,msg:Extract<SportsMsg,{op:'join'}>,now:number){
    const c=SPORTS_BY_ID[msg.court];if(!c||c.id!==msg.court||!['practice','challenge','match'].includes(msg.mode)||c.match!==(msg.mode==='match'))return;
    if(!inSportsCourt(c,p.x,p.y,3)&&Math.hypot(p.x-c.rack[0],p.y-c.rack[1])>5)return this.error(p,'请靠近这片球场的球架');
    if(msg.mode==='match'&&!p.account)return this.error(p,'登录后就能参加对抗，游客可以练习');
    if(p.account&&[...this.rooms.values()].some(r=>r.members.some(m=>m.acct===p.account!.id&&m.id!==p.id&&r.phase!=='finished')))return this.error(p,'这个账号已经在另一处参加运动');
    const old=this.mine(p);if(old&&old.phase!=='finished')return this.error(p,'请先退出当前运动');if(old)this.leave(p);
    let r=msg.mode==='match'?[...this.rooms.values()].find(v=>v.line===p.line&&v.court===c.id):undefined;
    if(r&&r.phase==='finished'){this.remove(r);r=undefined;}
    if(r&&r.phase!=='lobby')return this.error(p,'这一局正在进行，请在场边观赛');
    if(!r){
      const center={x:(c.x0+c.x1)/2,y:(c.y0+c.y1)/2};
      r={id:randomUUID(),court:c.id,line:p.line,mode:msg.mode,phase:msg.mode==='match'?'lobby':'playing',now,until:msg.mode==='challenge'&&c.sport==='football'?now+60_000:0,score:[0,0],ball:{...center,z:0,vx:0,vy:0,vz:0,holder:null},members:[],turn:0,cleared:true,shotUntil:0,overtime:false,attempts:0,target:0,best:0,message:msg.mode==='match'?'选择队伍，双方准备后开球':'拿球开始练习',created:now,started:now,shortAt:0,last:now,releaseAt:0,lastTouch:null,passer:null,passAt:0,shot:null,event:null,eventSeq:0,resetTeam:0,nextServe:0,settled:false,combo:0};
      this.rooms.set(r.id,r);
    }
    const team=msg.team===1?1:0;if(r.members.filter(m=>m.team===team).length>=2)return this.error(p,'这队已满，两人一队');
    const m:Member={id:p.id,acct:p.account?.id??null,name:p.name,look:p.look,team,ready:false,connected:true,x:p.x,y:p.y,dir:p.state&3,action:null,actionAt:0,goals:0,assists:0,rebounds:0,steals:0,until:0,off:0,lastX:p.x,lastY:p.y,movingUntil:0,cooldown:0,slowUntil:0,charge:null,seq:-1,actions:0};
    r.members.push(m);this.membership.set(p.id,r.id);
    if(r.mode!=='match'){
      r.best=Number(m.acct?this.db.prepare('select best from sports_records where acct=? and sport=?').get(m.acct,c.sport)?.best??0:0);
      this.servePractice(r,now);
    }this.sendNearby();
  }
  leave(p:P,disconnected=false){
    const r=this.mine(p);this.membership.delete(p.id);this.limits.delete(p.id);if(!r)return;
    const m=this.member(r,p.id);if(!m)return;m.charge=null;
    if(r.ball.holder===p.id){this.release(r,m,this.clock());r.ball.vx=r.ball.vy=0;}
    if(disconnected&&r.mode==='match'&&m.acct&&r.phase!=='finished'){m.connected=false;m.until=this.clock()+SPORTS_RULES.reconnectMs;return;}
    r.members=r.members.filter(v=>v!==m);if(!r.members.length)this.remove(r);
    else if(r.phase==='countdown'){r.phase='lobby';r.members.forEach(v=>v.ready=false);r.message='人数变化，请重新准备';}
    this.h.send(p,{t:'sports-state',now:this.clock(),mine:null,rooms:this.views(p)});
  }
  connect(p:P){
    if(!p.account||!this.h.eligible(p))return;
    for(const r of this.rooms.values()){
      const m=r.members.find(v=>!v.connected&&v.acct===p.account!.id&&v.until>=this.clock()&&r.line===p.line);
      if(m){m.id=p.id;m.connected=true;m.charge=null;this.membership.set(p.id,r.id);this.h.place(p,m.x,m.y);return;}
    }
  }
  speed(p:P){const r=this.mine(p),m=r&&this.member(r,p.id);return !m?1:this.clock()<m.slowUntil?.55:r!.ball.holder===p.id?.87:1;}
  private release(r:Room,m:Member,now:number){r.ball.holder=null;r.ball.x=m.x;r.ball.y=m.y;r.lastTouch=m.id;r.releaseAt=now+250;m.charge=null;}
  private take(r:Room,m:Member,now:number){
    const c=SPORTS_BY_ID[r.court];
    if(r.mode==='match'&&c.sport==='basketball'&&m.team!==r.turn){r.turn=m.team;r.cleared=false;r.shotUntil=now+SPORTS_RULES.shotClockMs;r.passer=null;}
    if(c.sport==='basketball'&&r.shot){m.rebounds++;r.shot=null;}
    r.ball.holder=m.id;r.ball.vx=r.ball.vy=r.ball.vz=0;r.lastTouch=m.id;r.releaseAt=now+300;m.action='catch';m.actionAt=now;
  }
  private shoot(r:Room,m:Member,msg:Extract<SportsMsg,{op:'shoot'}>,now:number){
    const c=SPORTS_BY_ID[r.court],power=clamp(msg.held/SPORTS_RULES.chargeMs,0,1);
    const assist=r.passer!==m.id&&now-r.passAt<7000?r.passer:null;
    this.release(r,m,now);r.attempts+=r.mode==='challenge'?1:0;
    if(c.sport==='football'){
      const len=Math.hypot(msg.dx,msg.dy);const [dx,dy]=len>.01?[msg.dx/len,msg.dy/len]:facing(m.dir);
      r.ball.z=.12;r.ball.vz=0;r.ball.vx=dx*(6+power*17);r.ball.vy=dy*(6+power*17);
      r.shot={by:m.id,team:m.team,value:1,at:now,rim:false,assist};m.action='kick';
    }else{
      const d=Math.hypot(m.x-c.goal[0],m.y-c.goal[1]),defender=basketballDefended(m,c.goal,r.members);
      const w=basketballWindow(d,now<m.movingUntil,defender),progress=clamp(msg.held/w.chargeMs,0,1);
      const error=(progress-w.center)/w.half;
      const good=Math.abs(error)<=1&&(r.mode!=='match'||r.cleared);
      const off=good?0:Math.sign(error||1)*(.8+Math.min(1,Math.abs(error)*.3));
      const tx=c.goal[0]+off,ty=c.goal[1]+(good?0:off*.55),t=clamp(.65+d*.055,.75,1.4);
      r.ball.z=1.8;r.ball.vx=(tx-m.x)/t;r.ball.vy=(ty-m.y)/t;r.ball.vz=(3.05-1.8+4.9*t*t)/t;
      r.shot={by:m.id,team:m.team,value:d>=6.4?2:1,at:now,rim:false,assist};m.action=d<2.8?'layup':'shoot';
      r.message=!r.cleared&&r.mode==='match'?'先带球出三分线':defender?'受到正面防守干扰':good?'出手节奏正好':error<0?'出手偏早':'出手偏晚';
    }
    m.actionAt=now;this.event(r,'kick',now);
  }
  private servePractice(r:Room,now:number){
    const m=r.members[0],p=m&&this.h.player(m.id);if(!p)return;
    const c=SPORTS_BY_ID[r.court],spot=sportsPracticeSpot(c,r.mode==='challenge'?r.attempts:6);
    this.h.place(p,...spot);m.x=p.x;m.y=p.y;m.lastX=p.x;m.lastY=p.y;m.charge=null;
    r.ball={x:p.x,y:p.y,z:0,vx:0,vy:0,vz:0,holder:m.id};r.shot=null;r.nextServe=0;r.releaseAt=now+250;
    r.target=c.sport==='football'?r.attempts%3:Math.min(4,Math.floor(r.attempts/3));
  }
  private kickoff(r:Room,team:0|1,now:number){
    const c=SPORTS_BY_ID[r.court],m=r.members.find(v=>v.team===team&&v.connected);
    const x=r.restart?.x??(c.x0+c.x1)/2,y=r.restart?.y??(c.sport==='football'?(c.y0+c.y1)/2:c.goal[1]+8);r.restart=undefined;
    r.ball={x,y,z:0,vx:0,vy:0,vz:0,holder:null};r.shot=null;r.nextServe=0;r.turn=team;r.cleared=true;r.passer=null;r.releaseAt=now+900;r.shotUntil=now+SPORTS_RULES.shotClockMs;
    if(m){const p=this.h.player(m.id);if(p){this.h.place(p,x,y);m.x=x;m.y=y;r.ball.holder=m.id;}}
    for(const v of r.members){v.charge=null;if(v.team!==team&&distance(v,{x,y})<3){const p=this.h.player(v.id);if(p){this.h.place(p,x+(v.team===0?-3:3),y-2);v.x=p.x;v.y=p.y;}}}
  }
  private event(r:Room,kind:NonNullable<SportsView['event']>['kind'],now:number,text?:string){r.event={seq:++r.eventSeq,at:now,kind,text,x:r.ball.x,y:r.ball.y};if(text)r.message=text;}
  private scored(r:Room,team:0|1,now:number){
    const c=SPORTS_BY_ID[r.court],shot=r.shot,scorer=shot&&this.member(r,shot.by);
    if(r.mode==='match'){
      const value=c.sport==='football'?1:shot?.value??1;r.score[team]+=value;if(scorer?.team===team){scorer.goals++;if(shot?.assist){const a=this.member(r,shot.assist);if(a?.team===team)a.assists++;}}
      this.event(r,'score',now,`${SPORTS_TEAM[team]} +${value} · ${r.score[0]} : ${r.score[1]}`);
      if(r.score[team]>=(c.sport==='football'?3:11)||r.overtime){this.finish(r,now);return;}
      r.phase='reset';r.nextServe=now+2000;r.resetTeam=team===0?1:0;r.ball.holder=null;r.ball.vx=r.ball.vy=r.ball.vz=0;r.shot=null;
    }else{
      let value=1;
      if(c.sport==='football'&&r.mode==='challenge'){
        const target=footballTarget(c,r.target),hit=Math.abs(r.ball.x-target.x)<=target.halfWidth;
        r.combo=hit?r.combo+1:0;value=hit?2+Math.min(3,r.combo-1):0;
        this.event(r,'score',now,hit?`命中靶心 +${value}`:'球进了，偏离高亮靶区');
      }else this.event(r,c.sport==='football'?'score':'net',now,c.sport==='football'?'进球！+1':'空心入网 +1');
      r.score[0]+=value;if(scorer)scorer.goals++;r.nextServe=now+900;r.shot=null;r.ball.vx=r.ball.vy=r.ball.vz=0;r.ball.holder=null;
    }
  }
  private finish(r:Room,now:number,friendly=false){
    if(r.phase==='finished')return;r.phase='finished';r.until=now+12_000;r.ball.holder=null;r.ball.vx=r.ball.vy=r.ball.vz=0;r.shot=null;
    r.message=r.mode!=='match'?`挑战完成 · ${r.score[0]} 分${r.score[0]>r.best?' · 新纪录':''}`:friendly?'友谊局结束 · 人数不足':r.score[0]===r.score[1]?'比赛结束 · 平局':`${SPORTS_TEAM[r.score[0]>r.score[1]?0:1]}获胜 · ${r.score[0]} : ${r.score[1]}`;
    for(const m of r.members)m.charge=null;
    if(r.settled)return;r.settled=true;const c=SPORTS_BY_ID[r.court];
    this.db.exec('begin immediate');
    try{
      if(this.db.prepare('insert or ignore into sports_results(id,at) values(?,?)').run(r.id,now).changes){
        for(const m of r.members){if(!m.acct||m.actions<1)continue;
          const score=r.mode==='challenge'?r.score[0]:0,games=r.mode==='match'&&!friendly&&now-r.started>=15_000?1:0;
          this.db.prepare(`insert into sports_records(acct,sport,best,games,goals,assists,rebounds,steals) values(?,?,?,?,?,?,?,?) on conflict(acct,sport) do update set best=max(best,excluded.best),games=games+excluded.games,goals=goals+excluded.goals,assists=assists+excluded.assists,rebounds=rebounds+excluded.rebounds,steals=steals+excluded.steals`).run(m.acct,c.sport,score,games,m.goals,m.assists,m.rebounds,m.steals);
          if(r.mode==='challenge'){
            this.db.prepare('update sports_records set challenges=challenges+1 where acct=? and sport=?').run(m.acct,c.sport);
            this.db.prepare('insert into sports_weekly(acct,sport,week,best) values(?,?,?,?) on conflict(acct,sport,week) do update set best=max(best,excluded.best)').run(m.acct,c.sport,week(now),score);
          }
        }
      }this.db.exec('commit');
    }catch(e){this.db.exec('rollback');r.settled=false;throw e;}
  }
  tick(now=this.clock()) {
    for(const r of [...this.rooms.values()]){
      const c=SPORTS_BY_ID[r.court];r.now=now;
      for(const m of [...r.members]){
        const p=this.h.player(m.id);
        if(!m.connected){if(now>m.until)r.members=r.members.filter(v=>v!==m);continue;}
        if(!p||!this.h.eligible(p)||p.line!==r.line||p.account?.id!==(m.acct??undefined)){if(p)this.leave(p);else{this.membership.delete(m.id);r.members=r.members.filter(v=>v!==m);}continue;}
        m.x=p.x;m.y=p.y;m.look=p.look;m.name=p.name;m.dir=p.state&3;
        if(Math.hypot(m.x-m.lastX,m.y-m.lastY)>.03)m.movingUntil=now+220;m.lastX=m.x;m.lastY=m.y;
        if(!inSportsCourt(c,m.x,m.y,4)){if(!m.off)m.off=now;else if(now-m.off>SPORTS_RULES.leaveMs)this.leave(p);}else m.off=0;
        if(m.charge&&now-m.charge.at>2500)m.charge=null;
      }
      if(!r.members.length){this.remove(r);continue;}
      if(r.phase==='finished'){if(now>r.until)this.remove(r);continue;}
      if(r.phase==='lobby'){if(now-r.created>180_000)this.remove(r);continue;}
      if(r.phase==='countdown'){
        if(r.members.some(m=>!m.connected)){r.phase='lobby';r.members.forEach(m=>m.ready=false);continue;}
        if(now>=r.until){r.phase='playing';r.started=now;r.until=now+SPORTS_RULES.matchMs;this.kickoff(r,0,now);r.message='比赛开始';}continue;
      }
      if(r.mode==='match'){
        const a=r.members.filter(m=>m.team===0&&m.connected).length,b=r.members.filter(m=>m.team===1&&m.connected).length;
        if(a!==b||!a){if(!r.shortAt)r.shortAt=now;else if(now-r.shortAt>15_000){this.finish(r,now,true);continue;}}else r.shortAt=0;
      }
      if(r.until&&now>=r.until){
        if(r.mode==='match'&&c.sport==='basketball'&&r.shot&&now-r.shot.at<3000){/* finish the buzzer shot */}
        else if(r.mode==='match'&&r.score[0]===r.score[1]&&!r.overtime){r.overtime=true;r.until=now+SPORTS_RULES.overtimeMs;r.message='加时 30 秒 · 下一球定胜负';}
        else{this.finish(r,now);continue;}
      }
      if(r.phase==='reset'){if(now>=r.nextServe){r.phase='playing';this.kickoff(r,r.resetTeam,now);}continue;}
      if(r.nextServe){if(now>=r.nextServe){if(r.mode==='challenge'&&c.sport==='basketball'&&r.attempts>=15){this.finish(r,now);continue;}this.servePractice(r,now);}continue;}
      if(r.mode==='match'&&c.sport==='basketball'&&now>=r.shotUntil&&!r.shot){r.message='进攻超时，交换球权';this.kickoff(r,r.turn===0?1:0,now);}
      if(r.ball.holder!==null){
        const m=this.member(r,r.ball.holder);if(!m||!m.connected){r.ball.holder=null;continue;}
        const ox=r.ball.x,oy=r.ball.y,[dx,dy]=facing(m.dir);r.ball.x=m.x+dx*.5;r.ball.y=m.y+dy*.5;r.ball.z=c.sport==='basketball'?.25+Math.abs(Math.sin(now*.012))*.8:.13;
        if(c.sport==='football'&&r.mode==='match'){
          const team=footballGoalCrossing(c,{x:ox,y:oy},r.ball);
          if(team!==null){r.shot={by:m.id,team:m.team,value:1,at:now,rim:false,assist:r.passer};this.scored(r,team,now);continue;}
        }
        if(!inSportsCourt(c,r.ball.x,r.ball.y,.3)){this.out(r,c,now);continue;}
        if(c.sport==='basketball'&&!r.cleared&&Math.hypot(m.x-c.goal[0],m.y-c.goal[1])>=6.6){r.cleared=true;r.message='已出三分线，可以进攻';}
        const p=this.h.player(m.id);
        if(c.sport==='football'&&p&&(p.state&8)&&now>r.releaseAt&&!m.charge){this.release(r,m,now);r.ball.vx=dx*7;r.ball.vy=dy*7;r.releaseAt=now+500;}
        r.last=now;continue;
      }
      let dt=clamp((now-r.last)/1000,0,.15);r.last=now;
      while(dt>0&&r.phase==='playing'&&!r.nextServe){const step=Math.min(.02,dt);this.ballStep(r,c,step,now);dt-=step;}
      if(r.mode!=='match'&&!r.nextServe&&r.ball.holder===null){
        const age=r.shot?now-r.shot.at:0;
        if((r.mode==='challenge'&&age>2300)||(age>4500)||Math.hypot(r.ball.vx,r.ball.vy)<.15&&now-r.releaseAt>3000){r.combo=0;r.nextServe=now+400;r.message=c.sport==='football'?'调整方向与力度，再试一次':'准备下一次出手';}
      }
      if(r.mode==='match'&&r.ball.holder===null&&Math.hypot(r.ball.vx,r.ball.vy)<.15&&now-r.releaseAt>10_000){r.message='球已归位，继续比赛';this.kickoff(r,r.turn,now);}
      if(![r.ball.x,r.ball.y,r.ball.z,r.ball.vx,r.ball.vy,r.ball.vz].every(Number.isFinite)||Math.hypot(r.ball.vx,r.ball.vy)>50||r.ball.z>12){
        if(r.mode==='match')this.kickoff(r,r.turn,now);else this.servePractice(r,now);
      }
    }
  }
  private ballStep(r:Room,c:SportsCourt,dt:number,now:number){
    const b=r.ball,ox=b.x,oy=b.y,oz=b.z;b.x+=b.vx*dt;b.y+=b.vy*dt;
    if(c.sport==='basketball'){b.vz-=9.8*dt;b.z+=b.vz*dt;if(b.z<.12){b.z=.12;b.vz=Math.abs(b.vz)>.8?-b.vz*.45:0;b.vx*=.8;b.vy*=.8;if(now-(r.event?.at??0)>250)this.event(r,'bounce',now);}}
    else{b.z=.13;b.vx*=Math.exp(-.38*dt);b.vy*=Math.exp(-.38*dt);}
    if(c.sport==='basketball'&&r.shot&&oz>=3.05&&b.z<=3.05&&b.vz<0){
      const t=(oz-3.05)/Math.max(.001,oz-b.z),gx=ox+(b.x-ox)*t,gy=oy+(b.y-oy)*t,d=Math.hypot(gx-c.goal[0],gy-c.goal[1]);
      if(d<.42&&(r.mode!=='match'||r.cleared)){this.scored(r,r.shot.team,now);return;}
      if(d<.85&&!r.shot.rim){r.shot.rim=true;b.vx=(gx-c.goal[0])*5;b.vy=Math.max(2,Math.abs(gy-c.goal[1])*5);b.vz=2;this.event(r,'rim',now,'打铁，争抢篮板');}
    }
    if(c.sport==='football'){
      if(r.mode==='match'){
        const team=footballGoalCrossing(c,{x:ox,y:oy},b);if(team!==null){this.scored(r,team,now);return;}
      }else if(oy>=c.goal[1]&&b.y<=c.goal[1]){const gx=ox+(b.x-ox)*(oy-c.goal[1])/Math.max(.001,oy-b.y);if(Math.abs(gx-c.goal[0])<3.66){b.x=gx;this.scored(r,0,now);return;}}
    }
    if(!inSportsCourt(c,b.x,b.y,.3)){
      this.out(r,c,now);return;
    }
    if(now<r.releaseAt)return;
    for(const m of r.members){
      if(!m.connected)continue;const near=distance(m,b);if(near>1.05)continue;
      if(c.sport==='basketball'&&b.z>1.5){
        if(m.action==='jump'&&now-m.actionAt<500&&b.z<3.6&&r.shot?.by!==m.id){b.vx=(b.x-m.x)*5;b.vy=3;b.vz=1;r.shot=null;m.steals++;r.lastTouch=m.id;r.releaseAt=now+250;this.event(r,'steal',now,'封盖！');}continue;
      }
      if(r.shot?.by===m.id&&now-r.shot.at<700)continue;
      if(c.sport==='football'&&Math.hypot(b.vx,b.vy)>10){b.vx*=.55;b.vy*=.55;r.releaseAt=now+100;r.lastTouch=m.id;return;}
      this.take(r,m,now);return;
    }
  }
  private out(r:Room,c:SportsCourt,now:number){
    const b=r.ball;
    if(r.mode==='match'){
      const touch=r.lastTouch!==null?this.member(r,r.lastTouch):undefined;r.phase='reset';r.nextServe=now+1500;r.resetTeam=touch?.team===0?1:0;r.message='球出界，交换球权';b.holder=null;b.vx=b.vy=b.vz=0;b.x=clamp(b.x,c.x0+.8,c.x1-.8);b.y=clamp(b.y,c.y0+.8,c.y1-.8);r.shot=null;
      if(c.sport==='football')r.restart={x:b.x,y:b.y};
    }else{r.nextServe=now+650;r.combo=0;r.message='球出界，准备下一球';}
  }
  private remove(r:Room){for(const m of r.members)this.membership.delete(m.id);this.rooms.delete(r.id);}
  private view(r:Room):SportsView {
    return {id:r.id,court:r.court,mode:r.mode,phase:r.phase,now:r.now,until:r.until,score:[...r.score],ball:{...r.ball},members:r.members.map(m=>({id:m.id,name:m.name,look:m.look,team:m.team,ready:m.ready,connected:m.connected,x:m.x,y:m.y,dir:m.dir,action:m.action,actionAt:m.actionAt,charging:!!m.charge,goals:m.goals,assists:m.assists,rebounds:m.rebounds,steals:m.steals})),turn:r.turn,cleared:r.cleared,shotUntil:r.shotUntil,overtime:r.overtime,attempts:r.attempts,target:r.target,best:r.best,message:r.message,event:r.event};
  }
  views(p:P){const mine=this.membership.get(p.id);return [...this.rooms.values()].filter(r=>r.line===p.line&&!p.level&&(mine===r.id||r.members.some(m=>distance(p,m)<65))).sort((a,b)=>{
    if(a.id===mine)return -1;if(b.id===mine)return 1;
    if(a.mode==='match'&&b.mode!=='match')return -1;if(b.mode==='match'&&a.mode!=='match')return 1;
    const near=(r:Room)=>Math.min(...r.members.map(m=>distance(p,m)));return near(a)-near(b);
  }).slice(0,6).map(r=>this.view(r));}
  sendNearby(){const now=this.clock(),alive=new Set<number>();for(const p of this.h.players()){alive.add(p.id);const rooms=this.views(p);if(rooms.length||this.membership.has(p.id)||this.subscribers.has(p.id))this.h.send(p,{t:'sports-state',now,mine:this.membership.get(p.id)??null,rooms});if(rooms.length)this.subscribers.add(p.id);else this.subscribers.delete(p.id);}for(const id of this.subscribers)if(!alive.has(id))this.subscribers.delete(id);}
  snapshot(p:P){this.h.send(p,{t:'sports-state',now:this.clock(),mine:this.membership.get(p.id)??null,rooms:this.views(p)});}
}
