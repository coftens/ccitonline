export type Sport = 'football' | 'basketball';
export type SportsMode = 'practice' | 'challenge' | 'match';
export type SportsPhase = 'lobby' | 'countdown' | 'playing' | 'reset' | 'finished';
export type SportsAction = 'kick' | 'shoot' | 'layup' | 'pass' | 'steal' | 'jump' | 'catch' | 'call';
export interface SportsCourt {
  id: string; sport: Sport; name: string; match: boolean;
  x0: number; y0: number; x1: number; y1: number;
  rack: [number, number]; goal: [number, number];
}
export const SPORTS_COURTS: readonly SportsCourt[] = [
  { id:'football-drill', sport:'football', name:'足球射门练习', match:false, x0:194,y0:502,x1:214,y1:526,rack:[216,522],goal:[204,502] },
  { id:'football-match', sport:'football', name:'草坪小场足球', match:true, x0:190,y0:533,x1:218,y1:577,rack:[221,555],goal:[204,533] },
  { id:'basketball-drill', sport:'basketball', name:'篮球投篮练习', match:false, x0:196.7,y0:372.5,x1:212.4,y1:390.5,rack:[214,388],goal:[204.51,375.22] },
  { id:'basketball-match', sport:'basketball', name:'半场街球', match:true, x0:178.4,y0:372.5,x1:195.3,y1:390.5,rack:[177.2,388],goal:[186.85,375.23] },
];
export const SPORTS_BY_ID = Object.fromEntries(SPORTS_COURTS.map(c=>[c.id,c])) as Record<string,SportsCourt>;
export const SPORTS_TEAM = ['蓝队','橙队'] as const;
export const SPORTS_RULES = { matchMs:180_000, overtimeMs:30_000, shotClockMs:15_000, reconnectMs:10_000, leaveMs:8_000, snapshotMs:100, chargeMs:1200 } as const;
/** Ground mouth endpoints are shared by the picture and score detection. The net extends off the pitch. */
export function footballGoals(court:SportsCourt) {
  const x=(court.x0+court.x1)/2;
  return [
    {x,y:court.y0,width:6,height:2.2,depth:1.5,back:-1 as const,team:0 as const},
    {x,y:court.y1,width:6,height:2.2,depth:1.5,back:1 as const,team:1 as const},
  ];
}
/** Count a ball crossing outward between the posts, never an inbound ball or a side/back-net contact. */
export function footballGoalCrossing(court:SportsCourt,from:{x:number;y:number},to:{x:number;y:number}):0|1|null {
  for(const goal of footballGoals(court)) {
    if((from.y-goal.y)*goal.back>0||(to.y-goal.y)*goal.back<=0)continue;
    const dy=to.y-from.y;if(Math.abs(dy)<1e-8)continue;
    const t=(goal.y-from.y)/dy,x=from.x+(to.x-from.x)*t;
    if(t>=0&&t<=1&&Math.abs(x-goal.x)<goal.width/2)return goal.team;
  }
  return null;
}
/** The highlighted goal-line interval and the authoritative hit test use the same dimensions. */
export function footballTarget(court:SportsCourt,index:number) {
  const offsets=[-2.4,0,2.4];
  return {x:court.goal[0]+(offsets[index]??0),y:court.goal[1],halfWidth:1.1};
}
export interface SportsMember {
  id:number; name:string; look:number; team:0|1; ready:boolean; connected:boolean;
  x:number; y:number; dir:number; action:SportsAction|null; actionAt:number;
  charging?:boolean;
  goals:number; assists:number; rebounds:number; steals:number;
}
export interface SportsBall { x:number; y:number; z:number; vx:number; vy:number; vz:number; holder:number|null }
export interface SportsEvent { seq:number; at:number; kind:'kick'|'bounce'|'rim'|'net'|'score'|'whistle'|'pass'|'steal'|'jump'; text?:string; x:number;y:number }
export interface SportsView {
  id:string; court:string; mode:SportsMode; phase:SportsPhase; now:number; until:number; score:[number,number];
  ball:SportsBall; members:SportsMember[]; turn:0|1; cleared:boolean; shotUntil:number; overtime:boolean;
  attempts:number; target:number; best:number; message:string; event:SportsEvent|null;
}
export interface SportsRecord { sport:Sport; best:number; weeklyBest:number; games:number; challenges:number; goals:number; assists:number; rebounds:number; steals:number }
export interface SportsRank { name:string; score:number }
export type SportsMsg =
  | {t:'sports';op:'join';court:string;mode:SportsMode;team?:0|1}
  | {t:'sports';op:'ready'|'leave'|'pass'|'steal'|'defend'|'cancel'|'records';seq?:number;dx?:number;dy?:number}
  | {t:'sports';op:'charge';seq:number}
  | {t:'sports';op:'shoot';seq:number;held:number;dx:number;dy:number};
export type SportsMessage =
  | {t:'sports-state';now:number;mine:string|null;rooms:SportsView[]}
  | {t:'sports-error';message:string}
  | {t:'sports-records';records:SportsRecord[];football:SportsRank[];basketball:SportsRank[]};
export function inSportsCourt(c:SportsCourt,x:number,y:number,pad=0) { return x>=c.x0-pad&&x<=c.x1+pad&&y>=c.y0-pad&&y<=c.y1+pad; }
/** Both meter speed and the green release window become harder smoothly from 2 m to 12 m. */
export function basketballWindow(distance:number,moving:boolean,defended=false) {
  const t=Math.max(0,Math.min(1,((Number.isFinite(distance)?distance:12)-2)/10));
  const chargeMs=1500-700*t;
  const half=Math.max(.035,.18-.13*t-(moving?.025:0)-(defended?.025:0));
  return {center:.68,half,chargeMs};
}
/** The meter shows the same front-side defensive pressure used by the server's shot decision. */
export function basketballDefended(shooter:{x:number;y:number;team:0|1},goal:readonly[number,number],members:readonly Pick<SportsMember,'x'|'y'|'team'|'connected'>[]) {
  return members.some(m=>m.connected&&m.team!==shooter.team&&Math.hypot(m.x-shooter.x,m.y-shooter.y)<2.5&&
    (m.x-shooter.x)*(goal[0]-shooter.x)+(m.y-shooter.y)*(goal[1]-shooter.y)>0);
}
export function sportsPracticeSpot(c:SportsCourt,attempt=0):[number,number] {
  if(c.sport==='football')return [204,514];
  const points:[number,number][]=[[-6,1],[-4.4,4.4],[0,6.4],[4.4,4.4],[6,1]];
  const d=points[Math.min(4,Math.floor(attempt/3))];return [c.goal[0]+d[0],c.goal[1]+d[1]];
}
