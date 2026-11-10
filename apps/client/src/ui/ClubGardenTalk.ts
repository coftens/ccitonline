import {clubFlowerAllowed,ITEM_BY_ID,type ClubFlowerStall} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import './ClubGardenTalk.css';
import type {StoryLine} from './StoryDialogue';

type Talk={invite:string;purpose:string;thanks:string};
const stories:Record<string,Talk>={
  photo:{invite:'今天拍校园的四季，桌上还少一点颜色。',purpose:'不用特意买道具。你亲手种的花，就是今天的主角。',thanks:'我把它摆到镜头前了。下次带朋友来，一起入镜。'},
  reader:{invite:'借阅台擦干净了，想留一小块地方给春天。',purpose:'大家来换书时，也能看看是谁种的花。书和花，都可以慢慢养。',thanks:'就放在这本书旁边，陪大家读完今天这一页。'},
  baking:{invite:'茶歇桌已经摆好了，就差一束花。',purpose:'点心负责香气，花负责颜色。你带来的这一点，会留在大家的茶歇里。',thanks:'桌子一下就有了颜色。等会儿来合照，给你的花留个位置。'},
  craft:{invite:'花架是大家一起做的，还缺一枝亲手种的花。',purpose:'木架做好了还不算结束。有人把花放上来，它才像一个真正的展台。',thanks:'刚好放得下！手作的架子，配上你种的花。'},
  energy:{invite:'今天想把一小片菜园带到招新摊上。',purpose:'把种下的东西带给别人看，比在海报上多写一段话更有意思。',thanks:'谢谢你把菜园的颜色带来。今天这张招新台有你的一份。'},
  mind:{invite:'我们给路过的同学留了一张安静的小桌。',purpose:'不用完成什么任务。停一会儿，看看花，再去做自己的事就好。',thanks:'我把它放好了。忙了一天，记得也给自己留一点空闲。'},
  literature:{invite:'今天的小题目是：把菜园写进一句话。',purpose:'有人写阳光，有人写泥土。还缺一个能让大家看见的开头。',thanks:'这一束就是今天的开头。剩下的句子，留给路过的同学。'},
  default:{invite:'招新桌还空着一个花瓶，想放一枝同学自己种的花。',purpose:'海报写着社团的名字，花瓶记着来过的同学。你不必入社，也能留下一点颜色。',thanks:'谢谢，已经摆好了！今天路过这里的人都能看见。'},
};
function story(preset:string):Talk{
  const aliases:Record<string,string>={aigc:'photo',denim:'craft',maker:'craft',electronics:'craft',robot:'craft',vi:'craft',heritage:'craft',creative:'craft',bamboo:'craft',recite:'literature',dubbing:'literature',festival:'literature'};
  return stories[aliases[preset]??preset]??stories.default;
}
export const clubGardenThanks=(preset:string):StoryLine[]=>[{speaker:'值班同学',text:story(preset).thanks}];
export const clubGardenConversation=(preset:string,given:boolean):StoryLine[]=>{const s=story(preset);return[{speaker:'值班同学',text:given?'你送的花还在这里，今天的花瓶有你的一份。':s.invite},{speaker:'值班同学',text:s.purpose}];};

/** Short optional conversation accompanies the existing gift; it never unlocks or grants rewards. */
export function clubGardenTalk(hooks:{state():ClubFlowerStall|undefined;bag():Record<string,number>;loggedIn():boolean;give(item:string):void}){
  const root=h('section.club-garden-talk',{'aria-label':'社团花瓶'});
  const flowers=h('div.club-garden-flowers',{'aria-label':'选择送出的花'}),status=h('span.club-garden-status'),give=btn('送出一枝',()=>{if(selected&&hooks.loggedIn()&&!hooks.state()?.mine&&(hooks.bag()[selected]??0)>0)hooks.give(selected);});
  root.append(flowers,h('div.club-garden-footer',null,status,give));
  let selected='',key='';
  const refresh=()=>{
    const state=hooks.state(),bag=hooks.bag(),ids=Object.keys(bag).filter(id=>bag[id]>0&&clubFlowerAllowed(id));
    if(!ids.includes(selected))selected=ids[0]??'';
    const next=ids.map(id=>`${id}:${bag[id]}`).join('|');
    if(key!==next){key=next;flowers.replaceChildren(...ids.map(id=>{const b=btn('',()=>{selected=id;refresh();});b.classList.add('club-garden-flower');b.dataset.item=id;b.setAttribute('aria-label',`${ITEM_BY_ID[id]?.name??id}，背包${bag[id]}份`);b.append(itemImg(id,true,2),h('span',null,ITEM_BY_ID[id]?.name??id),h('small',null,`×${bag[id]}`));return b;}));}
    for(const b of flowers.querySelectorAll<HTMLButtonElement>('button')){const on=b.dataset.item===selected;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));}
    flowers.hidden=!hooks.loggedIn()||!!state?.mine||!ids.length;
    give.hidden=!hooks.loggedIn()||!!state?.mine||!selected;
    give.textContent=selected==='farm_flower_arrangement'?'送出插花':'送出一枝';
    status.textContent=state?.mine?'今天已送花':selected?'消耗1份 · 展出24小时':hooks.loggedIn()?'花瓶等你带花来':'登录后可送花';
  };
  refresh();return{root,refresh};
}
