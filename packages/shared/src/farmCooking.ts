/** S04 上灶: an optional hands-on route beside the instant `cook`. Nothing leaves the bag until a round is plated. */
import {FARM_RECIPES,type FarmRecipe} from './farming';
import {ITEM_BY_ID} from './play';

export const FARM_COOK_RULES={
  reach:2.2,
  /** A timing tap may be judged this much earlier than it reached the server, to absorb the round trip. */
  lagMs:450,
  /** A client clock may run this far ahead before the claim is refused as impossible. */
  earlyMs:150,
  /** After this many passes of the needle the pot is overdone. */
  heatSweeps:4,
  /** Forgiveness on each side of a zone, in bar fractions. */
  grace:.03,
  /** Extra servings from flawless rounds, per account per Beijing day. */
  bonusPerDay:6,
  /** A session nobody touched for this long is void; nothing was taken from the bag. */
  idleMs:120_000,
} as const;
export const FARM_COOK_BATCHES=[{size:1,rounds:0,rank:'新手'},{size:3,rounds:3,rank:'熟手'},{size:5,rounds:8,rank:'老手'}] as const;

/** Where the player stands (x,y) at the prep bench in 丰收加工坊, and where its pot sits (ax,ay). */
export const FARM_COOK_STATION={name:'料理桌',x:502,y:123.4,ax:503.8,ay:122.8} as const;
export const farmCookNear=(pos:{x:number;y:number;b?:string|null})=>!pos.b&&Math.hypot(pos.x-FARM_COOK_STATION.x,pos.y-FARM_COOK_STATION.y)<=FARM_COOK_RULES.reach;

export type FarmCookMethod='fry'|'bake'|'simmer'|'mix';
export type FarmCookStep='order'|'heat'|'plate';
export interface FarmCookTiming {verb:string;low:string;high:string}
export const FARM_COOK_METHODS:Record<FarmCookMethod,{name:string;vessel:string;
  heat:FarmCookTiming&{sweepMs:number;width:number;burnt:string};plate:{verb:string;fillMs:number;width:number}}>={
  fry:{name:'炒',vessel:'炒锅',heat:{verb:'翻炒',low:'火小了，菜还生',high:'火大了，炒焦了',burnt:'炒太久，糊了',sweepMs:900,width:.2},plate:{verb:'出锅装盘',fillMs:1300,width:.16}},
  bake:{name:'烤',vessel:'烤盘',heat:{verb:'看炉温',low:'炉温低了，没烤透',high:'炉温高了，烤焦了',burnt:'烤太久，糊了',sweepMs:1500,width:.15},plate:{verb:'出炉装盘',fillMs:1500,width:.18}},
  simmer:{name:'煮',vessel:'小锅',heat:{verb:'小火慢煮',low:'火小了，没煮开',high:'火大了，溢锅了',burnt:'煮太久，干锅了',sweepMs:1200,width:.2},plate:{verb:'盛进碗里',fillMs:1700,width:.14}},
  mix:{name:'拌',vessel:'拌盆',heat:{verb:'拌匀',low:'拌得太轻，没拌匀',high:'拌得太重，菜出水了',burnt:'放太久，菜蔫了',sweepMs:1100,width:.24},plate:{verb:'摆盘',fillMs:1200,width:.2}},
};
export const FARM_COOK_STEP_NAMES:Record<FarmCookStep,string>={order:'下料',heat:'火候',plate:'装盘'};

/** Pot order by ingredient class: oil, aromatics, the starch base, the main produce, sweeteners last. */
export const FARM_COOK_STAGES=['油','香料','底料','主料','糖蜜'] as const;
export const FARM_COOK_ORDER_HINT='先放油，再放香料、底料、主料，糖和蜜最后';
const OIL=new Set(['farm_oil','farm_truffle_oil']),AROMA=new Set(['crop_garlic','crop_hotpepper']),BASE=new Set(['farm_flour','farm_rice','farm_bread']),SWEET=new Set(['farm_sugar','farm_honey','farm_maple_syrup','farm_mystic_syrup']);
export const farmCookStage=(item:string)=>OIL.has(item)?0:AROMA.has(item)?1:BASE.has(item)?2:SWEET.has(item)?4:3;

const BAKED=new Set(['farm_okara_pancake','farm_bread','farm_maple_bread','farm_honey_bread','farm_sweet_bread','farm_raisin_bread','farm_roasted_roots','farm_baked_potato','farm_corn_cup','farm_truffle_potato','farm_truffle_toast']);
const SIMMERED=new Set(['farm_tofu_rice','farm_rice_bowl','farm_fruit_compote','farm_pumpkin_soup','farm_green_tea']);
export function farmCookMethod(recipe:FarmRecipe):FarmCookMethod{
  if(BAKED.has(recipe.output))return 'bake';
  if(Object.keys(recipe.input).some(id=>OIL.has(id)))return 'fry';
  return SIMMERED.has(recipe.output)?'simmer':'mix';
}

let eligible:FarmRecipe[]|null=null;
/** All edible kitchen recipes share this optional path, including special woodland and truffle meals. */
export function farmCookRecipes():FarmRecipe[]{
  return eligible??=FARM_RECIPES.filter(r=>ITEM_BY_ID[r.output]?.cat==='food');
}
export const farmCookRecipe=(id:unknown)=>typeof id==='string'?farmCookRecipes().find(r=>r.id===id):undefined;
/** Ingredients that differ in class must go in by stage; one-class recipes skip the 下料 step. */
export function farmCookSteps(recipe:FarmRecipe):FarmCookStep[]{
  return new Set(Object.keys(recipe.input).map(farmCookStage)).size>1?['order','heat','plate']:['heat','plate'];
}
export const farmCookOrder=(recipe:FarmRecipe)=>Object.keys(recipe.input).map((id,i)=>({id,i,stage:farmCookStage(id)})).sort((a,b)=>a.stage-b.stage||a.i-b.i).map(x=>x.id);
export const farmCookInput=(recipe:FarmRecipe,batch:number)=>Object.fromEntries(Object.entries(recipe.input).map(([id,n])=>[id,n*batch])) as Record<string,number>;

export const farmCookBatches=(rounds:number)=>FARM_COOK_BATCHES.filter(b=>rounds>=b.rounds).map(b=>b.size as number);
export const farmCookRank=(rounds:number)=>[...FARM_COOK_BATCHES].reverse().find(b=>rounds>=b.rounds)!.rank;
export function farmCookNextRank(rounds:number){
  const next=FARM_COOK_BATCHES.find(b=>rounds<b.rounds);
  return next?{rank:next.rank,size:next.size,left:next.rounds-rounds}:null;
}

/** Why this pick is refused, and whether the refusal counts as a mistake. Null: it goes in the pot. */
export function farmCookPickError(recipe:FarmRecipe,picked:readonly string[],item:string):{reason:string;mistake:boolean}|null{
  if(!Object.hasOwn(recipe.input,item))return{reason:'这道菜不用这个',mistake:false};
  if(picked.includes(item))return{reason:'已经放进去了',mistake:false};
  const stage=farmCookStage(item),first=farmCookOrder(recipe).find(id=>id!==item&&!picked.includes(id)&&farmCookStage(id)<stage);
  if(!first)return null;
  return{reason:`顺序不对：${FARM_COOK_STAGES[farmCookStage(first)]}（${ITEM_BY_ID[first]?.name??first}）要在${FARM_COOK_STAGES[stage]}之前放`,mistake:true};
}

const hash=(text:string)=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
export interface FarmCookZone {from:number;to:number}
/** Each attempt moves the sweet spot, so a restart is a fresh try rather than a memorised tap. */
export function farmCookZone(session:string,attempt:number,step:'heat'|'plate',method:FarmCookMethod):FarmCookZone{
  const width=FARM_COOK_METHODS[method][step].width,[lo,hi]=step==='heat'?[.18,.82]:[.5,.9];
  const from=Math.round((lo+(hi-width-lo)*(hash(`${session}:${attempt}:${step}`)%1000/1000))*1000)/1000;
  return{from,to:Math.round((from+width)*1000)/1000};
}
/** The flame needle sweeps 0→1→0 once per `sweepMs`. */
export function farmCookNeedle(elapsed:number,method:FarmCookMethod){
  const u=Math.max(0,elapsed)/FARM_COOK_METHODS[method].heat.sweepMs%2;
  return u<=1?u:2-u;
}
export const farmCookHeatLimit=(method:FarmCookMethod)=>FARM_COOK_METHODS[method].heat.sweepMs*FARM_COOK_RULES.heatSweeps;
export type FarmCookMiss='low'|'high'|'burnt'|'short'|'much'|'spill';
export function farmCookHeat(method:FarmCookMethod,zone:FarmCookZone,elapsed:number):FarmCookMiss|null{
  if(elapsed>farmCookHeatLimit(method))return 'burnt';
  const p=farmCookNeedle(elapsed,method),g=FARM_COOK_RULES.grace;
  return p<zone.from-g?'low':p>zone.to+g?'high':null;
}
/** Holding fills the dish; letting go inside the line plates it. */
export const farmCookFill=(hold:number,method:FarmCookMethod)=>Math.max(0,hold)/FARM_COOK_METHODS[method].plate.fillMs;
export function farmCookPlate(method:FarmCookMethod,zone:FarmCookZone,hold:number):FarmCookMiss|null{
  const fill=farmCookFill(hold,method),g=FARM_COOK_RULES.grace;
  return fill>1?'spill':fill<zone.from-g?'short':fill>zone.to+g?'much':null;
}
export function farmCookMissText(method:FarmCookMethod,miss:FarmCookMiss){
  const heat=FARM_COOK_METHODS[method].heat;
  return miss==='low'?heat.low:miss==='high'?heat.high:miss==='burnt'?heat.burnt:miss==='short'?'装得太少':miss==='much'?'装得太满':'满出来洒了';
}

export interface FarmCookView {
  id:string;recipe:string;batch:number;
  /** Restarts of this round; each one reseeds the zones. */
  attempt:number;step:FarmCookStep;
  /** Server time the current step began. */
  stepAt:number;picked:string[];mistakes:number;
  /** Exact quality variants agreed when this pot began; never silently replaced at plating. */
  inputs?:Record<string,number>;
}
export interface FarmCookState {
  active:FarmCookView|null;
  /** Finished rounds per recipe id. */
  mastery:Record<string,number>;
  bonusToday:number;bonusLimit:number;at:number;
}
export type FarmCookMsg={t:'farmCook';rid:string}&(
  {op:'begin';recipe:string;batch:number;expectedInputs?:Record<string,number>}
  |{op:'pick';session:string;item:string}
  |{op:'heat';session:string;elapsed:number}
  |{op:'plate';session:string;hold:number}
  |{op:'cancel';session:string}
);
export interface FarmCookEffect {
  kind:'begin'|'pick'|'wrong'|'heat'|'miss'|'done'|'cancel';
  text?:string;sub?:string;item?:string;count?:number;bonus?:number;grade?:'优'|'良';rank?:string;
}
export interface FarmCookReply {t:'farmCook';rid:string;accepted:boolean;reason?:string;duplicate?:boolean;effect?:FarmCookEffect}
