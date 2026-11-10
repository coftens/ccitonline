import {farmToolDuration,FARM_TRUFFLE_RULES,FARM_TRUFFLE_FEED_RECIPES,farmCellCenter,type FarmTruffleState,type FarmTrufflePoint,type FarmView,type FarmFacility,type FarmMsg,type SelfState} from '@cziu/shared';
import {farmMaterialTrade,farmActionSnapshot} from './FarmMaterialTrade';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';

export const farmTrufflePointKey=(state:FarmTruffleState|undefined,point:FarmTrufflePoint|undefined)=>state?.outing&&point?`${state.outing.id}:${point.index}:${point.revision}:${point.c}:${point.r}:${point.status}`:null;
export const farmTruffleCurrent=(state:FarmTruffleState|undefined)=>state?.outing?.points.find(p=>p.index===state.outing!.index);
interface DigHooks {view():FarmView|null;state():FarmTruffleState|undefined;account():number|null;now():number;online():boolean;blocked():boolean;tool():string|null;position():{x:number;y:number};send(m:FarmMsg):void;pose(dir:number):void;clearPose():void}
/** One short released click starts a signed dig; only its accepted deadline can submit the finish. */
export class FarmTruffleDigController {
 private active:{toolRevision:number;duration:number;owner:number;acct:number;key:string;outingId:string;index:number;pointRevision:number;c:number;r:number;dir:number;startedAt:number;previousReadyAt:number;sent:boolean}|null=null;
 constructor(private readonly hooks:DigHooks){}
 get working(){return !!this.active;}
 get target(){return this.active?{c:this.active.c,r:this.active.r}:null;}
 begin(c:number,r:number,key:string,dir:number){
  if(this.active)return false;const view=this.hooks.view(),state=this.hooks.state(),point=farmTruffleCurrent(state),acct=this.hooks.account();
  if(!view?.mine||view.space==='greenhouse'||acct!==view.owner||!state?.active||!state.outing||point?.status!=='ready'||point.c!==c||point.r!==r||farmTrufflePointKey(state,point)!==key||!this.allowed(c,r))return false;
  const adjustment=view.tools.enchantments?.hoe;this.active={toolRevision:adjustment?.revision??0,duration:farmToolDuration(FARM_TRUFFLE_RULES.digMs,adjustment?.effect),owner:view.owner,acct,key,outingId:state.outing.id,index:point.index,pointRevision:point.revision,c,r,dir,startedAt:this.hooks.now(),previousReadyAt:state.dig?.readyAt??0,sent:false};
  this.hooks.send({t:'farm',op:'truffle-dig-start',toolRevision:this.active.toolRevision,outingId:state.outing.id,index:point.index,pointRevision:point.revision,c,r,dir,rid:crypto.randomUUID()});this.hooks.pose(dir);return true;
 }
 private allowed(c:number,r:number){const p=farmCellCenter(c,r),pos=this.hooks.position();return this.hooks.online()&&!this.hooks.blocked()&&this.hooks.tool()==='farm_tool_hoe'&&Math.hypot(p.x-pos.x,p.y-pos.y)<=5;}
 update(){
  const a=this.active;if(!a)return;const view=this.hooks.view(),state=this.hooks.state(),point=farmTruffleCurrent(state);
  if(!view?.mine||view.owner!==a.owner||view.space==='greenhouse'||this.hooks.account()!==a.acct||farmTrufflePointKey(state,point)!==a.key){this.active=null;this.hooks.clearPose();return;}
  if((view.tools.enchantments?.hoe.revision??0)!==a.toolRevision||!state?.active||!this.allowed(a.c,a.r)||this.hooks.now()-a.startedAt>4000){this.cancel();return;}
  const dig=state.dig;if(a.sent||!dig||dig.outingId!==a.outingId||dig.index!==a.index||dig.pointRevision!==a.pointRevision||dig.readyAt<=a.previousReadyAt||dig.readyAt<a.startedAt+a.duration)return;
  if(this.hooks.now()<dig.readyAt)return;a.sent=true;this.hooks.send({t:'farm',op:'truffle-dig',toolRevision:a.toolRevision,outingId:a.outingId,index:a.index,pointRevision:a.pointRevision,c:a.c,r:a.r,dir:a.dir,rid:crypto.randomUUID()});
 }
 cancel(){const a=this.active;this.active=null;if(!a)return;this.hooks.clearPose();const view=this.hooks.view();if(this.hooks.online()&&this.hooks.account()===a.acct&&view?.owner===a.owner&&view.space!=='greenhouse')this.hooks.send({t:'farm',op:'cancel'});}
 inspect(){return this.active?{...this.active}:null;}
}
export function farmTruffleFeedRecipe(recipeId:string,hooks:{self():SelfState|null;level():number;pending():boolean;online():boolean;send(m:FarmMsg):void}){
 const recipe=FARM_TRUFFLE_FEED_RECIPES.find(r=>r.id===recipeId);if(!recipe)throw Error('Unknown truffle feed recipe');
 return farmMaterialTrade({...recipe,level:FARM_TRUFFLE_RULES.level,maxQuantity:20,description:'自种小麦配土豆或玉米，制作采菌伙伴粮包。选粮包点棚门或休息的猪开启一次三点嗅探。'}, {...hooks,submit:(quantity,expectedInputs)=>hooks.send({t:'farm',op:'truffle-feed-craft',recipe:recipe.id,quantity,expectedInputs,rid:crypto.randomUUID()})});
}
const duration=(ms:number)=>`${Math.max(1,Math.ceil(ms/60000))}分钟`;
export function farmTruffleStatus(state:FarmTruffleState|undefined,now:number){
 if(!state)return '采菌伙伴的小棚';const outing=state.outing;if(!outing)return now<state.nextStartAt?`休息中 · ${duration(state.nextStartAt-now)}后可出发`:state.usedToday>=FARM_TRUFFLE_RULES.dailyLimit?'今日已出发两次':'选粮包点棚门或小猪';
 if(!state.active)return '等主人回园继续';if(outing.index>=3)return '正在回棚';const p=farmTruffleCurrent(state);return p?.status==='ready'?'找到松露痕迹 · 选锄头点击':outing.pig.phase==='walking'?'正在寻找下一处':outing.pig.phase==='waiting'?'树旁留出可达空地':`嗅探中 · 第${outing.index+1}/3处`;
}
export function farmTrufflePopup(initial:FarmFacility,hooks:{facility():FarmFacility|undefined;state():FarmTruffleState|undefined;mine():boolean;online():boolean;pending():boolean;mounted():boolean;now():number;level():number;send(m:FarmMsg):void}){
 const root=h('section.farm-device-popup.farm-machine-popup.farm-truffle-popup',{'aria-label':'采菌伙伴'}),status=h('p.farm-machine-status'),copy=h('p.farm-machine-copy'),quality=h('p.farm-machine-copy'),hint=h('p.farm-machine-copy');
 const key=()=>{const f=hooks.facility(),s=hooks.state();return f?.id===initial.id&&f.c===initial.c&&f.r===initial.r&&s&&hooks.mine()&&hooks.online()&&!hooks.pending()&&!hooks.mounted()&&!s.outing?`${f.id}:${s.revision}`:null;};
 const pick=btn('收回小棚',()=>{const held=take(),s=hooks.state();if(held&&held===key()&&s)hooks.send({t:'farm',op:'truffle-shelter-pick',id:initial.id,c:initial.c,r:initial.r,expectedRevision:s.revision,rid:crypto.randomUUID()});});const take=farmActionSnapshot(pick,key);pick.classList.add('farm-text-button');root.append(h('div.farm-device-heading',null,itemImg('farm_truffle_shelter',true,1.5),h('b',null,'采菌伙伴')),status,copy,quality,hint,h('div.farm-machine-actions',null,pick));
 const refresh=()=>{const s=hooks.state(),mine=hooks.mine(),lv=Math.max(0,Math.min(10,hooks.level())),p=Math.max(0,lv-5)/100;root.hidden=!hooks.facility();status.textContent=mine?farmTruffleStatus(s,hooks.now()):'跟着主人寻找菌物';copy.textContent=mine?`今日出发 ${s?.usedToday??0}/2 · 每次3处，每处1份`:'这是主人的采菌伙伴，访客不能取走松露。';quality.hidden=!mine;quality.textContent=`当前等级铱品质 ${Math.round(p*100)}%；其余按等级计算，土肥不影响。`;hint.textContent=mine?'成熟橡、枫、松或桃花心木旁留空地。离园暂停，雨冬仍可出发；粮包在园艺店制作。':'';pick.hidden=!mine;pick.disabled=!key();};refresh();return{root,refresh};
}
