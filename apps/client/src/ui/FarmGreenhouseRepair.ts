import './FarmSpecialPopover.css';
import { FARM_RESTORATION_NODES,FARM_RESTORATION_RULES,
  type FarmRestorationState,type FarmRestorationTarget,type FarmRestorationMsg,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';

interface RepairHooks {
  story?():void;
  state():FarmRestorationState|undefined;
  mine():boolean;
  self():SelfState|null;
  pending():boolean;
  mounted():boolean;
  send(message:FarmRestorationMsg):void;
}
const nodes=Object.keys(FARM_RESTORATION_NODES) as (keyof typeof FARM_RESTORATION_NODES)[];
export const farmRepairCleared=(state:FarmRestorationState)=>nodes.filter(key=>state.hits[key]>=FARM_RESTORATION_RULES.hits).length;
export function farmRepairSummary(state:FarmRestorationState):string{
  if(state.phase==='complete')return '修复完成 · 温室已启用';
  if(!state.reserved)return state.obstructionCount?`旧址仍有 ${state.obstructionCount} 处占用`:'旧址已空出 · 可以整理';
  if(state.phase==='clearing')return `清理杂物 ${farmRepairCleared(state)} / ${nodes.length}`;
  if(state.phase==='frame')return `修整骨架 · 木材 ${state.wood}/${FARM_RESTORATION_RULES.wood} · 石料 ${state.stone}/${FARM_RESTORATION_RULES.stone}`;
  return state.deliveryDone?'后勤配件已备好 · 可现场安装':'完成一次首菜供货或食堂采购，即可获得配件';
}

/** Optional material/status management stays beside the ruins; clearing remains a direct tool action. */
export function farmGreenhouseRepairPopup(target:FarmRestorationTarget,hooks:RepairHooks):{root:HTMLElement;refresh:()=>void}{
  const status=h('p.farm-repair-status'),detail=h('p.farm-repair-copy'),qualification=h('p.farm-repair-copy');
  const stock=h('div.farm-repair-materials'),wood=h('span'),stone=h('span');
  stock.append(h('div',null,itemImg('farm_wood',true,1),wood),h('div',null,itemImg('farm_stone',true,1),stone));
  const root=h('section.farm-device-popup.farm-repair-popup',{'aria-label':'温室修复'},
    h('div.farm-device-heading',null,itemImg('farm_wood',true,1.5),h('b',null,'温室修复')),status,detail,stock,qualification);
  const action=btn('',()=>{
    const state=hooks.state();if(!state||!hooks.mine()||hooks.pending()||hooks.mounted())return;
    const op=!state.reserved?'greenhouse-prepare':state.phase==='frame'?'greenhouse-contribute':state.phase==='fixtures'&&state.deliveryDone?'greenhouse-restore':null;
    if(op)hooks.send({t:'farm',op,rid:crypto.randomUUID()});
  });action.classList.add('farm-repair-action');const actions=h('div.farm-repair-actions',null,action);root.append(actions);
  if(hooks.story){const story=btn('旧温室的来历',()=>hooks.story?.());story.classList.add('farm-text-button');actions.append(story);}
  const refresh=()=>{
    const state=hooks.state();if(!state){root.hidden=true;return;}
    const mine=hooks.mine(),bag=hooks.self()?.bag??{},woodNeeded=Math.max(0,FARM_RESTORATION_RULES.wood-state.wood),stoneNeeded=Math.max(0,FARM_RESTORATION_RULES.stone-state.stone);
    const givingWood=Math.min(woodNeeded,bag.farm_wood??0),givingStone=Math.min(stoneNeeded,bag.farm_stone??0);
    status.textContent=state.phase==='frame'?'修整骨架':farmRepairSummary(state);
    stock.hidden=!state.reserved||state.phase!=='frame';
    wood.textContent=`木材 ${state.wood} / ${FARM_RESTORATION_RULES.wood}${mine?` · 背包 ${bag.farm_wood??0}`:''}`;
    stone.textContent=`石料 ${state.stone} / ${FARM_RESTORATION_RULES.stone}${mine?` · 背包 ${bag.farm_stone??0}`:''}`;
    qualification.hidden=!state.reserved||state.phase!=='frame';
    qualification.textContent=state.deliveryDone?'后勤配件已备好':'配件：首菜供货或食堂采购完成 ×1';
    action.hidden=!mine||state.phase==='clearing'||state.phase==='complete';
    if(!state.reserved){detail.textContent=state.obstructionCount?'先收获或移开物品，空耕地用镐还原':'旧址内需无人';action.textContent='整理旧址';}
    else if(state.phase==='clearing'){
      const node=target==='bench'?null:FARM_RESTORATION_NODES[target];
      detail.textContent=node?`${node.name} · ${Math.min(FARM_RESTORATION_RULES.hits,state.hits[target as keyof typeof FARM_RESTORATION_NODES])} / ${FARM_RESTORATION_RULES.hits} · 需${node.tool==='scythe'?'镰刀':'斧头'}`:'藤蔓、废木待清理';
    }else if(state.phase==='frame'){
      detail.textContent=mine?givingWood||givingStone?`本次交入：${[givingWood?`木材 ${givingWood}`:'',givingStone?`石料 ${givingStone}`:''].filter(Boolean).join('、')} · 投入不返还`:'木材、石料不足 · 可分次交入':'待主人补齐材料';action.textContent='投入现有材料';
    }else if(state.phase==='fixtures'){detail.textContent='';action.textContent='安装配件';}
    else detail.textContent='从正门进入独立室内';
    if(!mine)detail.textContent=detail.textContent?detail.textContent+' · 仅主人可修复':'仅主人可修复';
    detail.hidden=!detail.textContent;
    action.disabled=hooks.pending()||hooks.mounted()||(!state.reserved?state.obstructionCount>0:state.phase==='frame'?givingWood+givingStone<=0:state.phase==='fixtures'?!state.deliveryDone:true);
    action.title=hooks.mounted()?'先下车再修复温室':'';
  };
  return {root,refresh};
}
