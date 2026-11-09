import { FARM_TEA_RULES,type FarmTeaView,type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';

interface TeaHooks {
  tea():FarmTeaView|undefined;
  mine():boolean;
  indoors():boolean;
  pending():boolean;
  mounted():boolean;
  online?():boolean;
  now():number;
  move():void;
  send(message:FarmMsg):void;
}
const remaining=(ms:number)=>{const n=Math.max(1,Math.ceil(ms/60_000));return n>=60?`${Math.floor(n/60)}小时${n%60?`${n%60}分`:''}`:`${n}分钟`;};
export function farmTeaStatus(tea:FarmTeaView,now:number):string{
  if(tea.leafCount>0)return `可采茶叶 ${tea.leafCount} / ${FARM_TEA_RULES.maxLeaves}`;
  if(tea.matureAt>now)return `茶苗成长中 · 约${remaining(tea.matureAt-now)}`;
  if(tea.nextLeafAt!==null)return tea.nextLeafAt>now?`下一片茶叶约${remaining(tea.nextLeafAt-now)}`:'等待茶叶长成';
  return '已长成 · 等待产叶日';
}
export const farmTeaSeason=(indoors:boolean)=>`${indoors?'温室四季':'露天春、夏、秋'}的第6、7农事日各产1叶，最多积3叶。`;

/** Management stays beside the plant; direct tapping handles the actual leaf harvest. */
export function farmTeaPopup(initial:FarmTeaView,hooks:TeaHooks):{root:HTMLElement;refresh:()=>void}{
  const status=h('p.farm-planter-status'),detail=h('p.farm-planter-copy'),warning=h('p.farm-planter-warning');
  const root=h('section.farm-device-popup.farm-planter-popup',{'aria-label':'茶丛'},
    h('div.farm-device-heading',null,itemImg('farm_tea_sapling',true,2),h('b',null,'茶丛')),status,detail,warning);
  const actions=h('div.farm-planter-actions');let confirmation:string|null=null;
  const fingerprint=(t:FarmTeaView)=>`${t.id}:${t.c}:${t.r}:${t.revision}:${t.leafCount}:${t.stage}:${t.status}`;
  const locked=()=>!hooks.mine()||hooks.pending()||hooks.mounted()||hooks.online?.()===false;
  const moveKey=()=>{const t=hooks.tea();return !t||locked()?null:JSON.stringify([t.id,t.c,t.r,t.revision,t.potId]);};
  const move=btn('移动茶丛',()=>{const expected=takeMove();if(expected&&expected===moveKey())hooks.move();});const takeMove=farmActionSnapshot(move,moveKey);
  const remove=btn('移除整株',()=>{const tea=hooks.tea();if(tea&&!locked()&&!tea.leafCount){confirmation=fingerprint(tea);refresh();}});
  const confirm=btn('确认移除',()=>{
    const tea=hooks.tea();
    if(!tea||locked()||tea.leafCount||confirmation!==fingerprint(tea)){confirmation=null;refresh();return;}
    confirmation=null;hooks.send({t:'farm',op:'tea-uproot',id:tea.id,rid:crypto.randomUUID()});
  });
  const cancel=btn('保留茶丛',()=>{confirmation=null;refresh();});
  actions.append(move,remove,confirm,cancel);root.append(actions);
  const refresh=()=>{
    const tea=hooks.tea();if(!tea||tea.id!==initial.id){root.hidden=true;return;}
    if(confirmation!==fingerprint(tea)||tea.leafCount>0)confirmation=null;
    const mine=hooks.mine(),ready=tea.leafCount>0,confirming=confirmation!==null;
    status.textContent=farmTeaStatus(tea,hooks.now());
    detail.textContent=`无需浇水、肥料。${farmTeaSeason(hooks.indoors())}`;
    warning.textContent=!mine?'这是主人的茶丛，可查看生长。':ready?'可带叶搬到自己的农田或温室；直接点茶丛采叶，采完才能移除。':confirming?'确定移除整株？不返还茶苗或木材。':'可搬到自己的农田或温室，保留成长和茶叶；移除整株不返苗。';
    warning.classList.toggle('confirming',confirming);actions.hidden=!mine;
    move.hidden=remove.hidden=confirming;confirm.hidden=cancel.hidden=!confirming;
    move.disabled=locked();remove.disabled=confirm.disabled=locked()||ready;cancel.disabled=hooks.pending();
  };
  refresh();return {root,refresh};
}
