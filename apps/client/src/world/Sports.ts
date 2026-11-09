import Phaser from 'phaser';
import { SPORTS_COURTS,SPORTS_BY_ID,SPORTS_TEAM,SPORTS_RULES,basketballWindow,basketballDefended,footballTarget,footballGoals,sportsPracticeSpot,type SportsCourt,type SportsView,type SportsMessage,type SportsMsg,type SportsMode,type SportsMember } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { ballCanvas,sportsSheet,sportFrame,sportPose,SPORT_W,SPORT_H,SPORT_POSES } from '../art/sports';
import { footballGoalArt } from '../art/footballGoal';
import { h,btn,flash } from '../ui/Sheet';
import type { Avatar } from './Avatars';
import '../ui/Sports.css';

interface Host {
  pos:()=>{x:number;y:number}; id:()=>number; online:()=>boolean; outside:()=>boolean; available:()=>boolean;
  facing:()=>[number,number];send:(m:SportsMsg)=>void; stop:()=>void;
  peer:(id:number)=>{x:number;y:number}|null;pose:(id:number,p:Avatar['sportsPose'])=>void;
  sound:(kind:NonNullable<SportsView['event']>['kind'],distance:number)=>void;
  camera:(target:Phaser.GameObjects.Zone|null,zoom:number)=>void;
  face:(dx:number,dy:number)=>void;
}
interface DrawRoom {view:SportsView;old:SportsView|null;received:number;ball:Phaser.GameObjects.Image;shadow:Phaser.GameObjects.Ellipse;rings:Phaser.GameObjects.Graphics;label:Phaser.GameObjects.Text;event:number}
const FONT="'Fusion Pixel 12px Proportional SC', sans-serif";
const colors=[0x489dd3,0xed9950];

export class SportsExperience {
  private readonly rooms=new Map<string,DrawRoom>();
  private mineId:string|null=null;
  private pendingCourt:string|null=null;
  private ignoredRoom:string|null=null;
  private received=0;
  private readonly ground:Phaser.GameObjects.Graphics;
  private readonly aim:Phaser.GameObjects.Graphics;
  private readonly rackLabels:Phaser.GameObjects.Text[]=[];
  private readonly equipment:Phaser.GameObjects.GameObject[]=[];
  private readonly posed=new Set<number>();
  private readonly hud=h('div.sports-hud',{hidden:true});
  private readonly score=h('button.sports-score',{type:'button','aria-label':'查看球场位置'});
  private readonly modeLabel=h('span.sports-mode');
  private readonly scoreValue=h('strong.sports-score-value');
  private readonly clockLabel=h('span.sports-clock');
  private readonly detail=h('div.sports-detail');
  private readonly tip=h('div.sports-tip');
  private readonly ready=btn('准备',()=>this.host.send({t:'sports',op:'ready'}));
  private readonly quit=btn('退出',()=>this.leave());
  private readonly controls=h('div.sports-controls',{hidden:true});
  private readonly primary=btn('射门',()=>{});
  private readonly secondary=btn('传球',()=>{});
  private readonly meter=h('div.sports-meter',{hidden:true,'aria-label':'出手力度'});
  private readonly chargeLabel=h('div.sports-charge-label',{hidden:true});
  private readonly meterFill=h('span.sports-meter-fill');
  private readonly zone=h('span.sports-zone');
  private readonly needle=h('span.sports-needle');
  private readonly primaryLabel=h('span');
  private readonly primaryHint=h('small');
  private readonly secondaryLabel=h('span');
  private readonly secondaryHint=h('small');
  private readonly help=h('div.sports-help');
  private readonly menu=h('div.panel.sports-menu',{hidden:true});
  private readonly edge=h('button.btn.sports-edge',{hidden:true,type:'button'},'看球');
  private menuAt:{x:number;y:number}|null=null;
  private court:string|null=null;
  private charge:{source:string;at:number;seq:number}|null=null;
  private seq=0;
  private aimVec:[number,number]=[0,-1];
  private aimPoint:{x:number;y:number}|null=null;
  private aimAt=0;
  private localPose:{action:SportsMember['action'];at:number}|null=null;
  private localPosition={x:0,y:0};
  private stillAt=0;
  private peekUntil=0;
  private savedZoom=0;
  private readonly cameraTarget:Phaser.GameObjects.Zone;
  private readonly onBlur=()=>this.cancel();
  private readonly onVisibility=()=>{if(document.hidden)this.cancel();};

  constructor(private readonly scene:Phaser.Scene,private readonly host:Host){
    this.cameraTarget=scene.add.zone(0,0,1,1);
    this.ground=scene.add.graphics().setDepth(-295);
    this.aim=scene.add.graphics().setDepth(1e6-35);
    for(const sport of ['football','basketball'] as const)if(!scene.textures.exists(`sports-ball-${sport}`))scene.textures.addCanvas(`sports-ball-${sport}`,ballCanvas(sport));
    this.drawCourts();
    this.score.append(this.modeLabel,h('span.sports-numbers',null,this.scoreValue,this.clockLabel));
    this.primary.replaceChildren(this.primaryLabel,this.primaryHint);this.secondary.replaceChildren(this.secondaryLabel,this.secondaryHint);
    this.primary.classList.add('sports-primary');this.secondary.classList.add('sports-secondary');this.quit.classList.add('sports-exit');
    this.meter.append(this.meterFill,this.zone,this.needle);this.hud.append(h('div.sports-score-row',null,this.score,this.ready,this.quit),this.detail,this.tip);
    this.controls.append(this.chargeLabel,this.meter,h('div.sports-action-row',null,this.primary,this.secondary),this.help);
    document.body.append(this.hud,this.controls,this.menu,this.edge);
    this.score.addEventListener('click',()=>this.peek());this.edge.addEventListener('click',()=>this.peek());
    this.bindButton(this.primary,'primary');this.bindButton(this.secondary,'secondary');
    addEventListener('blur',this.onBlur);document.addEventListener('visibilitychange',this.onVisibility);
    scene.events.once('shutdown',()=>this.destroy());
  }
  get active(){return !!this.mineId;}
  get current(){return this.rooms.get(this.mineId??'')?.view??null;}
  get member(){return this.current?.members.find(m=>m.id===this.host.id());}
  get hasBall(){return this.current?.ball.holder===this.host.id();}
  get speed(){return this.member&&performance.now()-this.received<2500?(this.member.action==='steal'&&this.now()-this.member.actionAt<350?.55:this.member.action==='jump'&&this.now()-this.member.actionAt<550?.55:this.hasBall?.87:1):1;}
  private now(){return (this.current?.now??Date.now())+performance.now()-this.received;}
  private send(msg:SportsMsg){if(this.host.online())this.host.send(msg);}
  near(){if(!this.host.outside()||this.active)return null;const p=this.host.pos();return SPORTS_COURTS.find(c=>Math.hypot(p.x-c.rack[0],p.y-c.rack[1])<3)??null;}
  interact(){if(this.active){this.pass();return true;}const c=this.near();if(!c)return false;if(c.match)this.open(c);else this.join(c.id,'practice');return true;}
  click(x:number,y:number){if(this.active)return true;const c=SPORTS_COURTS.find(c=>Math.hypot(x-c.rack[0],y-c.rack[1])<2.5);if(!c)return false;if(Math.hypot(this.host.pos().x-c.rack[0],this.host.pos().y-c.rack[1])>5){flash('靠近球架后参加',c.name);return true;}this.open(c);return true;}
  open(c:SportsCourt){
    this.menu.replaceChildren(h('div.sports-menu-head',null,h('b',null,c.name),btn('关闭',()=>this.close())));
    if(c.match){
      const r=[...this.rooms.values()].find(r=>r.view.court===c.id)?.view;
      if(r&&r.phase!=='lobby'&&r.phase!=='finished')this.menu.append(h('p',null,`${SPORTS_TEAM[0]} ${r.score[0]} : ${r.score[1]} ${SPORTS_TEAM[1]} · 正在比赛`));
      else this.menu.append(h('p',null,'1v1 / 2v2 · 每局 3 分钟 · 双方准备后开球'),h('div.sports-menu-actions',null,
        btn(`加入蓝队 ${r?.members.filter(m=>m.team===0).length??0}/2`,()=>this.join(c.id,'match',0)),btn(`加入橙队 ${r?.members.filter(m=>m.team===1).length??0}/2`,()=>this.join(c.id,'match',1))));
    }else this.menu.append(h('p',null,c.sport==='football'?'自由练球，或挑战 60 秒靶心射门':'自由投篮，或挑战五个点共 15 球'),h('div.sports-menu-actions',null,btn('拿球练习',()=>this.join(c.id,'practice')),btn(c.sport==='football'?'靶心挑战':'五点投篮',()=>this.join(c.id,'challenge'))));
    this.menu.append(btn('我的记录与周榜',()=>{this.court=c.id;this.send({t:'sports',op:'records'});}));
    this.menu.hidden=false;this.menuAt={...this.host.pos()};this.court=c.id;
  }
  private close(){this.menu.hidden=true;this.menuAt=null;}
  join(court:string,mode:SportsMode,team:0|1=0){if(!this.host.available()){flash('请先下车并关闭当前活动');return;}if(!this.host.online()){flash('网络连接恢复后再参加');return;}this.pendingCourt=court;this.host.stop();this.close();this.send({t:'sports',op:'join',court,mode,team});}
  leave(){this.cancel();this.ignoredRoom=this.mineId;this.pendingCourt=null;this.send({t:'sports',op:'leave'});this.clearMine();}
  private clearMine(){this.mineId=null;this.localPose=null;this.hud.hidden=this.controls.hidden=this.edge.hidden=true;this.aim.clear();this.peekUntil=0;if(this.savedZoom){this.host.camera(null,this.savedZoom);this.savedZoom=0;}document.body.classList.remove('sports-active');}
  disconnected(){this.pendingCourt=null;this.ignoredRoom=null;this.cancel(false);this.clearMine();for(const d of this.rooms.values())this.drop(d);this.rooms.clear();for(const id of this.posed)this.host.pose(id,null);this.posed.clear();}
  receive(msg:SportsMessage){
    if(msg.t==='sports-error'){this.pendingCourt=null;this.cancel();flash(msg.message);return;}
    if(msg.t==='sports-records'){
      const sport=this.court?SPORTS_BY_ID[this.court]?.sport:'football',r=msg.records.find(x=>x.sport===sport),rank=sport==='football'?msg.football:msg.basketball;
      this.menu.replaceChildren(h('div.sports-menu-head',null,h('b',null,'运动记录'),btn('关闭',()=>this.close())),
        h('p',null,`挑战最好 ${r?.best??0} 分 · 完成比赛 ${r?.games??0} 局`),h('p',null,`进球 ${r?.goals??0} · 助攻 ${r?.assists??0} · 篮板 ${r?.rebounds??0} · 抢断 ${r?.steals??0}`),
        h('p',null,r?.challenges?`纪念章：${sport==='football'?'绿茵初体验':'篮下第一课'} · 完成挑战 ${r.challenges} 次`:'完成一次挑战，点亮运动纪念章'),
        h('b',null,'本周挑战榜'),...rank.map((x,i)=>h('div',null,`${i+1}. ${x.name}　${x.score} 分`)));
      if(!rank.length)this.menu.append(h('p',null,'本周还没有挑战成绩'));
      this.menu.hidden=false;this.menuAt={...this.host.pos()};return;
    }
    const now=performance.now(),oldMine=this.mineId;this.received=now;
    const incoming=msg.rooms.find(r=>r.id===msg.mine);
    this.mineId=msg.mine===this.ignoredRoom||this.pendingCourt&&incoming?.court!==this.pendingCourt?null:msg.mine;
    if(this.mineId)this.pendingCourt=null;
    if(!msg.mine)this.ignoredRoom=null;
    const keep=new Set(msg.rooms.map(r=>r.id));for(const [id,d]of this.rooms)if(!keep.has(id)){this.drop(d);this.rooms.delete(id);}
    for(const view of msg.rooms){
      let d=this.rooms.get(view.id);
      if(!d){const c=SPORTS_BY_ID[view.court];if(!c)continue;d={view,old:null,received:now,ball:this.scene.add.image(0,0,`sports-ball-${c.sport}`).setScale(.65),shadow:this.scene.add.ellipse(0,0,8,4,0x1c251e,.28),rings:this.scene.add.graphics(),label:this.scene.add.text(0,0,'',{fontFamily:FONT,fontSize:'12px',color:'#fff1d3',stroke:'#30271e',strokeThickness:3}).setOrigin(.5,1),event:0};this.rooms.set(view.id,d);}
      else{d.old=d.view;d.view=view;d.received=now;}
      if(view.event&&view.event.seq!==d.event){d.event=view.event.seq;if(msg.now-view.event.at<650){const p=this.host.pos();this.host.sound(view.event.kind,Math.hypot(p.x-view.event.x,p.y-view.event.y));}}
    }
    if(this.mineId&&!oldMine){
      this.host.stop();this.aimVec=this.host.facing();this.stillAt=now;
      const cam=this.scene.cameras.main,p=this.host.pos(),c=this.current&&SPORTS_BY_ID[this.current.court];
      this.savedZoom=cam.zoom;this.cameraTarget.setPosition(p.x*PX_PER_M,p.y*PX_PER_M);
      if(c){const goal=c.id==='football-match'?footballGoals(c).find(g=>g.team===this.member?.team):null;this.aimPoint=null;this.aimVec=[(goal?.x??c.goal[0])-p.x,(goal?.y??c.goal[1])-p.y];this.aimAt=now;}
      this.host.camera(this.cameraTarget,Math.max(1,Math.min(cam.zoom,cam.width/(c?.sport==='football'?480:400),cam.height/400)));
    }
    if(!this.mineId&&oldMine){this.cancel(false);this.clearMine();}
    if(this.charge&&!this.hasBall)this.cancel(false);
  }
  private drop(d:DrawRoom){d.ball.destroy();d.shadow.destroy();d.rings.destroy();d.label.destroy();}
  private bindButton(button:HTMLButtonElement,kind:'primary'|'secondary'){
    let pointer:number|null=null,start={x:0,y:0};
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(pointer!==null)return;pointer=e.pointerId;start={x:e.clientX,y:e.clientY};button.setPointerCapture(pointer);if(kind==='primary')this.begin('button:'+pointer);});
    button.addEventListener('pointermove',e=>{if(e.pointerId!==pointer)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.hypot(dx,dy)>120){if(kind==='primary')this.cancel();pointer=null;return;}if(Math.hypot(dx,dy)>12){this.aimPoint=null;this.aimVec=[dx,dy];this.aimAt=performance.now();}});
    button.addEventListener('pointerup',e=>{if(e.pointerId!==pointer)return;if(kind==='primary')this.release('button:'+pointer);else this.pass();pointer=null;});
    button.addEventListener('pointercancel',e=>{if(e.pointerId!==pointer)return;this.cancel();pointer=null;});
    button.addEventListener('contextmenu',e=>e.preventDefault());
    button.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat){if(kind==='primary')this.begin('button-key');else this.pass();}}});
    button.addEventListener('keyup',e=>{if(kind==='primary'&&(e.key===' '||e.key==='Enter'))this.release('button-key');});
  }
  key(e:KeyboardEvent,down:boolean){
    if(!this.active)return false;
    if(e.key==='Escape'){if(down){if(this.charge)this.cancel();else this.leave();}return true;}
    if(e.key===' '){e.preventDefault();if(down&&!e.repeat)this.begin('key');else if(!down)this.release('key');return true;}
    if(e.key.toLowerCase()==='e'){if(down&&!e.repeat)this.pass();return true;}
    // Movement, chat, and zoom remain available. Other campus actions do not run during a sport.
    return !['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Shift','Enter','+','-','='].includes(e.key);
  }
  pointer(x:number,y:number,down:boolean,id:number){if(!this.active)return false;this.aimAtWorld(x,y);if(down)this.begin('canvas:'+id);else this.release('canvas:'+id);return true;}
  aimAtWorld(x:number,y:number){if(!this.active||this.charge?.source.startsWith('button:'))return;this.aimPoint={x,y};this.aimVec=[x-this.host.pos().x,y-this.host.pos().y];this.aimAt=performance.now();}
  begin(source:string){
    if(!this.current||this.current.phase!=='playing'||!this.host.available()||this.charge)return;
    if(!this.hasBall){this.send({t:'sports',op:'steal'});this.localPose={action:'steal',at:performance.now()};return;}
    const c=SPORTS_BY_ID[this.current.court],p=this.host.pos();
    if(c.sport==='basketball')this.host.face(c.goal[0]-p.x,c.goal[1]-p.y);else this.host.face(...this.direction());
    const seq=++this.seq;this.charge={source,at:performance.now(),seq};this.send({t:'sports',op:'charge',seq});
  }
  release(source:string){
    const q=this.charge;if(!q||q.source!==source)return;
    const [dx,dy]=this.direction();this.charge=null;
    if(!this.hasBall||!this.host.available()){this.send({t:'sports',op:'cancel'});return;}
    const held=Math.min(1500,performance.now()-q.at);
    this.send({t:'sports',op:'shoot',seq:q.seq,held,dx,dy});this.localPose={action:SPORTS_BY_ID[this.current!.court].sport==='football'?'kick':Math.hypot(this.host.pos().x-SPORTS_BY_ID[this.current!.court].goal[0],this.host.pos().y-SPORTS_BY_ID[this.current!.court].goal[1])<2.8?'layup':'shoot',at:performance.now()};
    
  }
  cancel(send=true){if(this.charge&&send)this.send({t:'sports',op:'cancel'});this.charge=null;this.meter.hidden=this.chargeLabel.hidden=true;}
  private direction(){
    const p=this.host.pos(),[dx,dy]=this.aimPoint?[this.aimPoint.x-p.x,this.aimPoint.y-p.y]:this.charge||this.aimAt>=this.stillAt?this.aimVec:this.host.facing();
    const l=Math.hypot(dx,dy)||1;return [dx/l,dy/l] as [number,number];
  }
  private pass(){if(this.charge)this.cancel();if(this.current?.phase!=='playing'||!this.host.available())return;const [dx,dy]=this.direction();this.send({t:'sports',op:this.hasBall?'pass':'defend',dx,dy});}
  private shotTiming(now:number){
    const r=this.current,c=r&&SPORTS_BY_ID[r.court],p=this.host.pos();
    const distance=c?Math.hypot(p.x-c.goal[0],p.y-c.goal[1]):0;
    const defended=!!r&&!!c&&basketballDefended({...p,team:this.member?.team??0},c.goal,r.members);
    return {distance,...basketballWindow(distance,now-this.stillAt<220,defended)};
  }
  private peek(){if(!this.current)return;this.peekUntil=performance.now()+1800;}
  private texture(look:number){const key=`sports-person-${look}`;if(!this.scene.textures.exists(key)){const t=this.scene.textures.addCanvas(key,sportsSheet(look))!;for(let i=0;i<4*SPORT_POSES.length;i++)t.add(i,0,i*SPORT_W,0,SPORT_W,SPORT_H);}return key;}
  update(now:number,dt:number){
    document.body.classList.toggle('sports-active',this.active);
    if(this.active&&(!this.host.online()||now-this.received>5000)){this.disconnected();return;}
    const outside=this.host.outside();for(const e of this.equipment)(e as Phaser.GameObjects.Image).setVisible(outside);
    if(!outside){this.ground.setVisible(false);this.rackLabels.forEach(l=>l.setVisible(false));if(this.active)this.leave();}else{this.ground.setVisible(true);this.rackLabels.forEach(l=>l.setVisible(true));}
    if(this.menuAt&&Math.hypot(this.host.pos().x-this.menuAt.x,this.host.pos().y-this.menuAt.y)>1)this.close();
    if(this.charge&&!this.host.available())this.cancel();
    const c=this.current&&SPORTS_BY_ID[this.current.court],pos=this.host.pos();
    if(Math.hypot(pos.x-this.localPosition.x,pos.y-this.localPosition.y)>.005){this.stillAt=now;this.peekUntil=0;}this.localPosition={...pos};
    if(this.charge&&now-this.charge.at>=(c?.sport==='basketball'?this.shotTiming(now).chargeMs:1500))this.release(this.charge.source);
    this.aim.clear();const posed=new Set<number>(),zoom=this.scene.cameras.main.zoom;
    this.rackLabels.forEach(l=>l.setScale(1/zoom));
    for(const d of this.rooms.values()){
      const r=d.view,court=SPORTS_BY_ID[r.court],on=this.host.outside()&&now-d.received<2500;
      d.ball.setVisible(on);d.shadow.setVisible(on);d.rings.setVisible(on);d.label.setVisible(on);if(!on)continue;
      const blend=Math.min(1,(now-d.received)/100),old=d.old?.ball??r.ball;
      let x=old.x+(r.ball.x-old.x)*blend,y=old.y+(r.ball.y-old.y)*blend,z=old.z+(r.ball.z-old.z)*blend;
      if(court.sport==='basketball'&&r.event?.kind==='net'&&r.ball.holder===null){const age=r.now+now-d.received-r.event.at;if(age<900)z=Math.max(.12,3.05*(1-age/600));}
      if(r.ball.holder){const m=r.members.find(m=>m.id===r.ball.holder),p=r.ball.holder===this.host.id()?this.host.pos():this.host.peer(r.ball.holder);if(m&&p){const dir=r.ball.holder===this.host.id()?this.host.facing():m.dir===1?[-1,0]:m.dir===2?[1,0]:m.dir===3?[0,-1]:[0,1];x=p.x+dir[0]*.55;y=p.y+dir[1]*.55;z=court.sport==='basketball'?(m.id===this.host.id()&&this.charge||m.charging?1.8:.2+Math.abs(Math.sin(now*.012))*.9):.12;}}
      d.ball.setPosition(Math.round(x*PX_PER_M),Math.round(y*PX_PER_M-z*(court.sport==='basketball'?34/3.05:12))).setDepth(y*PX_PER_M+2).setAlpha(r.mode!=='match'&&r.id!==this.mineId?.45:1).setRotation(court.sport==='football'?Math.atan2(r.ball.vy,r.ball.vx)+(now-d.received)*Math.hypot(r.ball.vx,r.ball.vy)*.002:0);
      d.shadow.setPosition(x*PX_PER_M,y*PX_PER_M).setDepth(y*PX_PER_M-1).setScale(1+z*.13);
      d.rings.clear();
      for(const m of r.members){
        const p=m.id===this.host.id()?this.host.pos():this.host.peer(m.id);if(!p||!m.connected)continue;
        d.rings.lineStyle(1.5,colors[m.team],.9).strokeEllipse(p.x*PX_PER_M,p.y*PX_PER_M+1,16,7).setDepth(-285);
        const predicted=m.id===this.host.id()?this.localPose:null,local=predicted&&now-predicted.at<550?predicted:null,age=local?now-local.at:r.now+now-d.received-m.actionAt;
        const action=local&&age<550?local.action:m.action;
        let pose=sportPose(court.sport,action,age,r.ball.holder===m.id,m.id===this.host.id()?!!this.charge:!!m.charging);
        const previous=d.old?.members.find(v=>v.id===m.id),moving=m.id===this.host.id()?now-this.stillAt<120:previous&&Math.hypot(previous.x-m.x,previous.y-m.y)>.03;
        if(pose==='dribble'&&moving)pose=Math.floor(now/160)%2?'dribbleLeft':'dribbleRight';
        if(pose){const lift=pose==='jump'||pose==='shoot'||pose==='layup'?Math.sin(Math.min(1,Math.max(0,age)/550)*Math.PI)*8:0;this.host.pose(m.id,{key:this.texture(m.look),frame:sportFrame(m.dir,pose),lift});posed.add(m.id);}
      }
      if(r.mode==='challenge'){
        if(court.sport==='football'&&r.id===this.mineId){
          const t=footballTarget(court,r.target),x=t.x*PX_PER_M,y=t.y*PX_PER_M,w=t.halfWidth*2*PX_PER_M;
          this.aim.fillStyle(0x30271b,.7).fillRect(x-w/2-2,y-9,w+4,18);
          this.aim.fillStyle(0xffd36a,.3).fillRect(x-w/2,y-7,w,14);
          this.aim.lineStyle(2/zoom,0xffe7a0,1).strokeRect(x-w/2,y-7,w,14);
          this.aim.lineStyle(1.5/zoom,0xffd36a,1).strokeCircle(x,y,4).lineBetween(x-7,y,x+7,y).lineBetween(x,y-6,x,y+6);
        }
        else if(court.sport==='basketball'){const p=sportsPracticeSpot(court,r.attempts);d.rings.lineStyle(2,0xffda76,1).strokeCircle(p[0]*PX_PER_M,p[1]*PX_PER_M,6);}
      }
      d.label.setPosition(court.rack[0]*PX_PER_M,court.rack[1]*PX_PER_M-35/zoom).setScale(1/zoom).setDepth(1e6-15).setText(r.mode==='match'?`${r.phase==='lobby'?'等待加入':r.score[0]+' : '+r.score[1]} · ${r.members.length}/4`:r.id===this.mineId?'':`${r.members[0]?.name??''} · 练习中`);
      if(r.event&&(r.event.kind==='net'||r.event.kind==='score')&&this.now()-r.event.at<750){
        const pulse=Math.sin((this.now()-r.event.at)/750*Math.PI)*3;
        if(court.sport==='basketball'){const gx=court.goal[0]*PX_PER_M,gy=court.goal[1]*PX_PER_M-34;this.aim.lineStyle(1,0xf8efdb,.9);for(let i=-3;i<=3;i+=2)this.aim.lineBetween(gx+i,gy+3,gx+i*.6+pulse,gy+9);}
      }
    }
    for(const id of this.posed)if(!posed.has(id))this.host.pose(id,null);this.posed.clear();posed.forEach(id=>this.posed.add(id));
    const r=this.current;if(!r||!c)return;
    const touch=document.body.classList.contains('touch');
    this.hud.dataset.sport=this.controls.dataset.sport=c.sport;
    this.hud.hidden=false;this.controls.hidden=r.phase!=='playing';this.ready.hidden=r.phase!=='lobby';this.ready.textContent=this.member?.ready?'取消准备':'准备';
    const remaining=r.until?Math.max(0,Math.ceil((r.until-this.now())/1000)):0;
    const title=r.mode==='match'?c.sport==='football'?'小场足球':'半场街球':r.mode==='challenge'?c.sport==='football'?'靶心挑战':'五点投篮':c.sport==='football'?'足球 · 自由练习':'篮球 · 自由练习';
    this.modeLabel.textContent=title;
    this.scoreValue.textContent=r.mode==='match'?`蓝 ${r.score[0]} : ${r.score[1]} 橙`:r.mode==='practice'?`${r.score[0]} 球`:`${r.score[0]} 分`;
    this.clockLabel.textContent=r.mode==='match'?r.phase==='lobby'?`${r.members.length}/4 人`:Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):r.mode==='challenge'?c.sport==='football'?`${remaining} 秒`:`${r.attempts}/15 球`:'不计时';
    this.detail.textContent=r.phase==='countdown'?`${remaining} 秒后开球`:r.phase==='lobby'?r.members.map(m=>`${m.name}（${SPORTS_TEAM[m.team]}${m.ready?'✓':''}）`).join('　'):r.message+(r.mode==='match'&&c.sport==='basketball'&&r.phase==='playing'?` · 进攻 ${Math.max(0,Math.ceil((r.shotUntil-this.now())/1000))} 秒`:'');
    this.detail.dataset.feedback=r.event?.text&&this.now()-r.event.at<1800?'recent':'';
    this.tip.textContent=r.mode==='challenge'&&c.sport==='football'?`本球目标：${['左侧','中间','右侧'][r.target]}高亮靶区 · 连中加分`:r.mode==='practice'?'进球即得分 · 自由调整站位':r.mode==='challenge'?`第 ${Math.min(5,r.target+1)} 个投篮点 · 每点 3 球`:r.phase==='lobby'?'双方人数相等，全部准备后开球':c.sport==='football'?`${this.member?.team===1?'橙队进攻南门 ↓':'蓝队进攻北门 ↑'}`:'';
    const timing=this.shotTiming(now);
    if(c.sport==='basketball'&&r.phase==='playing')this.tip.textContent=`${r.mode==='challenge'?`第 ${Math.min(5,r.target+1)} 点 · `:''}距篮筐 ${timing.distance.toFixed(1)} m · ${timing.distance<4?'近投，节奏较慢':timing.distance<8?'中距离，注意出手':'远投，窗口更窄'}`;
    const waiting=r.mode!=='match'&&!this.hasBall;
    const primary=waiting?'回球中':this.hasBall?(c.sport==='football'?'射门':'投篮'):'抢断',secondary=waiting||this.hasBall?'传球':c.sport==='football'?'要球':'封盖 / 篮板';
    this.primary.disabled=this.secondary.disabled=waiting;
    this.primaryLabel.textContent=primary;this.secondaryLabel.textContent=secondary;this.primary.setAttribute('aria-label',primary);this.secondary.setAttribute('aria-label',secondary);
    this.primaryHint.textContent=waiting?'稍候继续':this.hasBall?touch?'按住后松手':'空格蓄力':touch?'轻点':'空格';
    this.secondaryHint.textContent=waiting?'接球后可用':touch?'轻点': 'E';
    this.help.textContent=waiting?'球会自动回到你身边':this.charge?touch?'拖动瞄准 · 拖远取消':'鼠标瞄准 · Esc 取消':c.sport==='football'?touch?'按住拖动 · 松手射门':'鼠标指向目标 · 按住空格射门':touch?'站稳投篮 · 绿区松手':'站稳投篮 · 绿色区域松手';
    this.meter.hidden=this.chargeLabel.hidden=!this.charge;
    if(this.charge){
      const w=timing,power=Math.min(1,(now-this.charge.at)/(c.sport==='basketball'?w.chargeMs:SPORTS_RULES.chargeMs));
      this.needle.style.left=`${power*100}%`;this.meterFill.style.width=`${power*100}%`;this.zone.hidden=c.sport!=='basketball';this.zone.style.left=`${(w.center-w.half)*100}%`;this.zone.style.width=`${w.half*200}%`;
      this.chargeLabel.textContent=c.sport==='football'?`射门力度　${Math.round(power*100)}%`:Math.abs(power-w.center)<=w.half?'现在松手':power<w.center?'起跳蓄力…':'出手偏晚';
      this.chargeLabel.dataset.good=String(c.sport==='basketball'&&Math.abs(power-w.center)<=w.half);
    }
    if(this.hasBall&&c.sport==='football'){
      const [dx,dy]=this.direction(),length=this.charge?7:4,x=pos.x*PX_PER_M,y=pos.y*PX_PER_M,ex=(pos.x+dx*length)*PX_PER_M,ey=(pos.y+dy*length)*PX_PER_M;
      this.aim.lineStyle(3/zoom,0x29372d,.8).lineBetween(x,y,ex,ey);
      this.aim.lineStyle(1.5/zoom,0xffe5a1,1).lineBetween(x,y,ex,ey);
      this.aim.fillStyle(0xffe5a1,1).fillTriangle(ex,ey,ex-dx*8/zoom-dy*4/zoom,ey-dy*8/zoom+dx*4/zoom,ex-dx*8/zoom+dy*4/zoom,ey-dy*8/zoom-dx*4/zoom);
      if(r.mode!=='match'&&dy<-.01){const distance=(c.goal[1]-pos.y)/dy,landing=pos.x+dx*distance;if(distance>0&&distance<40&&Math.abs(landing-c.goal[0])<5){
        const lx=landing*PX_PER_M,ly=c.goal[1]*PX_PER_M;this.aim.lineStyle(1.5/zoom,0xf3fbec,.9).strokeEllipse(lx,ly,8/zoom,8/zoom);
      }}
    }
    const cam=this.scene.cameras.main,wx=r.ball.x*PX_PER_M,wy=r.ball.y*PX_PER_M;
    this.edge.hidden=cam.worldView.contains(wx,wy)||r.phase!=='playing';this.edge.textContent=`${Math.abs(r.ball.x-pos.x)>Math.abs(r.ball.y-pos.y)?r.ball.x>pos.x?'→':'←':r.ball.y>pos.y?'↓':'↑'} 球 ${Math.round(Math.hypot(r.ball.x-pos.x,r.ball.y-pos.y))}m`;
    const focus=r.mode!=='match'||c.sport==='basketball'?{x:pos.x+(c.goal[0]-pos.x)*.45,y:pos.y+(c.goal[1]-pos.y)*.45}:pos;
    this.cameraTarget.setPosition(this.peekUntil>now?wx:focus.x*PX_PER_M,this.peekUntil>now?wy:focus.y*PX_PER_M);void dt;
  }
  private drawCourts(){
    const g=this.ground;
    for(const c of SPORTS_COURTS){
      if(c.id==='football-match'){
        g.lineStyle(1,0xf1e8c7,.65).strokeRect(c.x0*PX_PER_M,c.y0*PX_PER_M,(c.x1-c.x0)*PX_PER_M,(c.y1-c.y0)*PX_PER_M);
        g.lineBetween(c.x0*PX_PER_M,(c.y0+c.y1)/2*PX_PER_M,c.x1*PX_PER_M,(c.y0+c.y1)/2*PX_PER_M).strokeCircle((c.x0+c.x1)/2*PX_PER_M,(c.y0+c.y1)/2*PX_PER_M,3*PX_PER_M);
        for(const goal of footballGoals(c)){
          const into=-goal.back,x=goal.x*PX_PER_M,y=goal.y*PX_PER_M;
          g.lineStyle(1,0xf1e8c7,.6).strokeRect((goal.x-6)*PX_PER_M,(into>0?goal.y:goal.y-5)*PX_PER_M,12*PX_PER_M,5*PX_PER_M);
          g.fillStyle(0xf1e8c7,.75).fillCircle(x,(goal.y+into*7)*PX_PER_M,1.5);
          const art=footballGoalArt(goal),prefix=`sports-goal-${goal.back}`;
          for(const layer of ['shadow','rear','front'] as const){
            const key=`${prefix}-${layer}`;
            if(!this.scene.textures.exists(key))this.scene.textures.addCanvas(key,art[layer]);
            const depth=layer==='shadow'?-294:y+(layer==='rear'?goal.back*goal.depth*PX_PER_M:-.1);
            const sprite=this.scene.add.image(x+art.offsetX,y+art.offsetY,key).setOrigin(0).setDepth(depth).setName('football-goal').setData('goal',{...goal,layer});
            this.equipment.push(sprite);
          }
        }
      }
      const x=c.rack[0]*PX_PER_M,y=c.rack[1]*PX_PER_M;
      g.fillStyle(0x2c302c,1).fillRect(x-12,y-8,24,11).fillRect(x-10,y+3,3,7).fillRect(x+7,y+3,3,7);
      g.fillStyle(0xa67c45,1).fillRect(x-10,y-6,20,7);for(let i=-1;i<=1;i++)this.equipment.push(this.scene.add.image(x+i*7,y-5,`sports-ball-${c.sport}`).setScale(.6).setDepth(y+2));
      this.rackLabels.push(this.scene.add.text(x,y-15,c.match?'约一局':'拿球 / 挑战',{fontFamily:FONT,fontSize:'12px',color:'#ffe7aa',stroke:'#30251b',strokeThickness:3}).setOrigin(.5,1).setDepth(1e6-20));
    }
  }
  inspect(){return {active:this.active,current:this.current,charging:!!this.charge,rooms:this.rooms.size};}
  destroy(){this.cancel();document.body.classList.remove('sports-active');removeEventListener('blur',this.onBlur);document.removeEventListener('visibilitychange',this.onVisibility);this.disconnected();this.cameraTarget.destroy();this.ground.destroy();this.aim.destroy();this.equipment.forEach(e=>e.destroy());this.rackLabels.forEach(l=>l.destroy());for(const el of [this.hud,this.controls,this.menu,this.edge])el.remove();}
}
