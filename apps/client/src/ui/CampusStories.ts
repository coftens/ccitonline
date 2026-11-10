import {MYST_BY_ID,type FarmFirstSupplyState,type FarmPersonal,type FarmRestorationState,type FarmWork,type SelfState,type StoryFlag} from '@cziu/shared';
import type {StoryLine} from './StoryDialogue';

/**
 * Everyday campus conversations (docs/剧情人物与时间线-20261110.md §1). Each person talks about their own business;
 * prices, amounts and how-to stay in the shop and order panels. What they say next follows what the player has really
 * done (tool grade, a delivery, a solved mystery) and which conversations were read to the end (`mark`).
 */
export interface StoryBeat {lines:StoryLine[];mark?:StoryFlag[]}
export interface StoryContext {flags:ReadonlySet<StoryFlag>;self:SelfState|null;personal?:FarmPersonal}
export const storyContext=(self:SelfState|null,personal?:FarmPersonal):StoryContext=>({flags:new Set(self?.story??[]),self,personal});

const say=(speaker:string,...texts:string[]):StoryLine[]=>texts.map(text=>({speaker,text}));
const solved=(c:StoryContext,id:string)=>(c.self?.sem.myst[id]??0)>=(MYST_BY_ID[id]?.steps.length??Infinity);
const greenhouseRestored=(c:StoryContext)=>!!c.personal?.greenhouseOwned||c.personal?.restoration?.phase==='complete';

// ------------------------------------------------------------------------------------------------ 农事街四家店

/** 陈师傅：短句，先看手再看人。他在意的是工具有没有被用旧。 */
function chen(c:StoryContext):StoryBeat{
  const who='陈师傅',hoe=c.personal?.hoe??0;
  if(!c.flags.has('met_forge'))return{mark:['met_forge'],lines:say(who,'新来的？手伸出来我看看。……嗯，还没起茧。','锄头别挑贵的，挑顺手的。落进土里那一下，你自己就知道。')};
  const grade:[StoryFlag,string[]][]=[
    ['chen_hoe1',['铜的用上了？刃口软，碰到石头别硬磕，绕一下。']],
    ['chen_hoe2',['钢口的声音不一样，听见没有？脆。','我师傅验货不用眼睛，就靠敲一下听这个。']],
    ['chen_hoe3',['金的我打得少。好看是好看，总怕你舍不得往土里砸。','工具是拿来用旧的。供起来，它就只是一块金属。']],
    ['chen_hoe4',['到这一把，我没什么可教你的了。','哪天用旧了拿回来。我想看看它在你手里磨成什么样。']],
  ];
  if(hoe>=1&&hoe<=4){const [flag,lines]=grade[hoe-1];if(!c.flags.has(flag))return{mark:[flag],lines:say(who,...lines)};}
  if(c.flags.has('met_machines')&&!c.flags.has('chen_zhou'))return{mark:['chen_zhou'],lines:say(who,'隔壁老周又来借砂轮。那人什么都想装个马达。','不过他理的水管是真直。这话你别告诉他。')};
  return{lines:say(who,hoe?'刃口卷了就拿来，别自己找块石头蹭。':'锄头还是那把？不急。先把一垄地翻顺了，再说换的事。')};
}

/** 林师姐：爱贴标签、记日期。旧温室育苗小组的最后一任组长。 */
function lin(c:StoryContext):StoryBeat{
  const who='林师姐';
  if(!c.flags.has('met_seeds'))return{mark:['met_seeds'],lines:say(who,'番茄在左手第二格，花种在窗台那排。标签是我写的，字丑别笑。','每袋背面都记着留种的日子。老组长传下来的习惯，我一直没改。')};
  if(c.flags.has('plaque')&&!c.flags.has('lin_plaque'))return{mark:['lin_plaque'],lines:say(who,'你看到旧温室门边那块育苗牌了？那是育苗小组的。我是最后一任组长。','其实也就当了一个学期。窗框松了，苗冻坏两茬，人就散了。','牌子我没舍得摘。总觉得摘了，就真的没有这个小组了。')};
  if(greenhouseRestored(c)&&c.flags.has('lin_plaque')&&!c.flags.has('lin_restored')){
    if(!c.flags.has('greenhouse_done'))return{lines:say(who,'听说旧温室的水槽又通水了。育苗牌要是还在，翻过来看看背面。')};
    return{mark:['lin_restored'],lines:say(who,'牌子背面的字你看到了？「今年人少」那一行是我写的。','下面空着的那行，本来是留给下一任的。','……现在算你的了，组长。')};
  }
  return{lines:say(who,c.flags.has('lin_restored')?'今天种什么，组长？新到的几袋我放在最上面那格了。':'拿不准种什么，就先来一袋快熟的。地不等人。')};
}

/** 周技师：先量再说。2004 届校友，当年在校广播站管设备。 */
function zhou(c:StoryContext):StoryBeat{
  const who='周技师';
  if(!c.flags.has('met_machines'))return{mark:['met_machines'],lines:say(who,'先别看车。你的垄距是多少？……没量过？','地量清楚了再挑喷头，不花冤枉钱。车放在这儿又不会跑。')};
  if(solved(c,'radio')&&!c.flags.has('zhou_radio'))return{mark:['zhou_radio'],lines:say(who,'你是不是自己做过一台收音机，半夜拿去行政楼顶层试过？','那个频率我认得。2004 年 6 月 30 日，我们那届的最后一期节目。','阿信念稿，我管设备。他那天念错两处，我一处也没切。','现在想想，幸好没切。')};
  if(solved(c,'capsule')&&c.flags.has('zhou_radio')&&!c.flags.has('zhou_capsule'))return{mark:['zhou_capsule'],lines:say(who,'奠基石后面那个铁盒，你打开了？','那排签名里有一个是我。那时候的字比现在好看。','信你留着。埋的时候我们就说好了：谁找到，就归谁。')};
  return{lines:say(who,'水管别拖在地上走，绕个圈挂起来。管子比人记仇。')};
}

/** 许阿姨：见不得东西放坏。以前在一食堂面点间，和方阿姨是老同事。 */
function xu(c:StoryContext):StoryBeat{
  const who='许阿姨';
  if(!c.flags.has('met_kitchen'))return{mark:['met_kitchen'],lines:say(who,'来得正好，炉子刚热。你闻闻，这盘是试火候的。','菜收下来别堆着。能磨的磨，能腌的腌，放坏了我看着都心疼。')};
  if(c.self?.farmOrders?.firstSupply?.delivered&&!c.flags.has('xu_fang'))return{mark:['xu_fang'],lines:say(who,'一食堂那筐白菜是你补上的？老方跟我说了，说来了个手脚快的。','我以前跟她一个面点间。她嘴上不夸人，肯跟我提你，就是夸了。')};
  if(c.flags.has('fang_xu')&&!c.flags.has('xu_pin'))return{mark:['xu_pin'],lines:say(who,'老方让你带话？擀面杖还在？','……那根是我带去面点间的，枣木的。走的时候忘了拿。','不拿了。放她那儿，她和面的时候还能骂我两句。')};
  return{lines:say(who,'面我早上刚筛过，灶也空着。想做什么自己看。')};
}

export function farmShopStory(shop:FarmWork,c:StoryContext):StoryBeat{
  return shop.kind==='forge'?chen(c):shop.kind==='seeds'?lin(c):shop.kind==='machines'?zhou(c):xu(c);
}

// ------------------------------------------------------------------------------------------------ 食堂采购台

/** 方阿姨（一食堂备菜）：利落，手上不停。初次补菜做的是冷拌菜，不开火。 */
export function firstSupplyStory(state:FarmFirstSupplyState):StoryBeat{
  const who='方阿姨',mark:StoryFlag[]=['met_fang'];
  if(state.mealMade)return{mark,lines:say(who,'自己种的自己拌，吃着是不一样吧。','往后有菜，照采购簿上的单子送来就行。')};
  if(state.delivered)return{mark,lines:say(who,'四份，齐了。叶子水灵，开窗赶得上。','剩下的拿两份来，我教你拌个凉的。番茄和调料用我的。')};
  return{mark,lines:say(who,'哎，正好。备菜架上少一筐白菜，离开窗没多久了。','你是实践园种菜的吧？有新收的就带四份来，多的自己留着。')};
}

/** The procurement desks outside the first-supply lesson: 方阿姨 at 一食堂, 小谭 at 二食堂. */
export function canteenDeskStory(place:string,c:StoryContext):StoryBeat{
  if(place!=='canteen1'){
    const who='小谭';
    if(!c.flags.has('met_tan'))return{mark:['met_tan'],lines:say(who,'你好，二食堂采购，我姓谭，上个月刚接手。','单子我都核两遍。方阿姨带我的时候说过：菜可以晚到，数不能错。')};
    return{lines:say(who,'今天的单子都在簿子上。不急，开窗前我再点一遍数。')};
  }
  const first=c.self?.farmOrders?.firstSupply,who='方阿姨';
  if(first&&!first.mealMade)return firstSupplyStory(first);
  if(!c.flags.has('met_fang'))return{mark:['met_fang'],lines:say(who,'一食堂备菜，我姓方。菜放架上就行，我点完数给你记上。')};
  if(c.flags.has('met_kitchen')&&!c.flags.has('fang_xu'))return{mark:['fang_xu'],lines:say(who,'你去过老许的加工坊了？她烤的东西是好，就是话多。','替我带句话：面点间那根擀面杖还在，我没让人扔。')};
  return{lines:say(who,c.flags.has('xu_pin')?'她说不拿了？……行，那我接着用。架子擦过了，菜直接放。':'架子我擦过了，菜直接往上放。')};
}
export const canteenDeskOwner=(place:string)=>place==='canteen1'?'方阿姨':'小谭';

// ------------------------------------------------------------------------------------------------ 旧温室

/** 育苗牌与后勤便条。配件资格：首次补菜已交付，或任意一张食堂采购单完成。 */
export function greenhouseStory(state:Pick<FarmRestorationState,'phase'|'deliveryDone'>|undefined):StoryBeat{
  if(state?.phase==='complete')return{mark:['greenhouse_done'],lines:[
    ...say('你看到','窗框换过了，水槽里重新有了水。那块育苗牌还钉在门边，没人去摘。'),
    ...say('育苗牌','背面有几行铅笔字，一届一行：「番茄冻了一茬」「补种，活了」「今年人少」。'),
    ...say('你看到','最后一行下面，还空着。'),
  ]};
  const lines=[
    ...say('育苗牌','门边钉着一块褪色的木牌：「育苗小组 · 每周三浇水 · 走的人关窗」。'),
    ...say('你看到','苗架空了。有一扇窗框松着，藤蔓从缝里爬进来，已经够到第二层。'),
    ...say('后勤便条','骨架没坏，能修。杂物清掉，木架和石基补上，剩下的配件我们出。','配件先给往食堂供过菜的同学。供过一回就算，不用等通知。'),
  ];
  if(state?.phase==='fixtures'&&state.deliveryDone)lines.push(...say('后勤便条','背面多了一行新写的字：「配件到了，放在工作台下面。」'));
  return{mark:['plaque'],lines};
}

// ------------------------------------------------------------------------------------------------ 救助站

/** 值班志愿者：护着动物。夜里门口那只戴旧铜牌的黑猫没有建档，「61 号」只是大家顺口叫的。 */
export function rescueStationStory(c:StoryContext):StoryBeat{
  const who='值班志愿者',cat=c.self?.sem.myst.blackcat??0;
  if(!c.flags.has('met_rescue'))return{mark:['met_rescue'],lines:say(who,'想认识哪只，自己翻登记本。别急着摸，先让它闻闻你的手。','肯蹭你了再来找我。它们挑人，比我们挑它们仔细。')};
  if(cat>=1&&!c.flags.has('rescue_coal'))return{mark:['rescue_coal'],lines:say(who,'你夜里在门口见到一只黑猫？戴旧铜牌的那只？','它我们抱不住，所以一直没建档。登记本记到 60 号，大家就顺口叫它 61 号。','学校里的黑猫好像都叫煤球，实训楼那只也是。谁起的头，没人说得清。')};
  if(solved(c,'blackcat')&&c.flags.has('rescue_coal')&&!c.flags.has('rescue_key'))return{mark:['rescue_key'],lines:say(who,'它把叼着的东西给你了？……那它等的大概就是这个。','之后它还来不来，我也说不准。门口那碗猫粮我照样放。')};
  return{lines:say(who,'猫粮还够。你要是做了猫窝，拿来给我就行，窗下还有位置。')};
}
