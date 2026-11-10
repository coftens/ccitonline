import {clubFlowerAllowed,ITEM_BY_ID,type ClubFlowerStall} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import './ClubGardenTalk.css';
export {clubGardenConversation,clubGardenThanks} from './ClubGardenLines';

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
