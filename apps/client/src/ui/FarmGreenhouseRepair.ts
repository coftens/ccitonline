import { FARM_RESTORATION_NODES,FARM_RESTORATION_RULES,
  type FarmRestorationState,type FarmRestorationTarget,type FarmRestorationMsg,type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn,h } from './Sheet';

interface RepairHooks {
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
  return state.deliveryDone?'后勤配件已备好 · 可现场安装':'完成任意一张食堂采购单，后勤会提供修复配件';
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
  });action.classList.add('farm-repair-action');root.append(action);
  const refresh=()=>{
    const state=hooks.state();if(!state){root.hidden=true;return;}
    const mine=hooks.mine(),bag=hooks.self()?.bag??{},woodNeeded=Math.max(0,FARM_RESTORATION_RULES.wood-state.wood),stoneNeeded=Math.max(0,FARM_RESTORATION_RULES.stone-state.stone);
    const givingWood=Math.min(woodNeeded,bag.farm_wood??0),givingStone=Math.min(stoneNeeded,bag.farm_stone??0);
    status.textContent=farmRepairSummary(state);
    stock.hidden=!state.reserved||state.phase==='clearing'||state.phase==='complete';
    wood.textContent=`木材 ${state.wood} / ${FARM_RESTORATION_RULES.wood}${mine?` · 背包 ${bag.farm_wood??0}`:''}`;
    stone.textContent=`石料 ${state.stone} / ${FARM_RESTORATION_RULES.stone}${mine?` · 背包 ${bag.farm_stone??0}`:''}`;
    qualification.hidden=state.phase==='complete'||!state.reserved||state.phase==='clearing';
    qualification.textContent=state.deliveryDone?'已完成食堂采购 · 后勤配件已备齐':'配件条件：交付任意一张食堂采购单，历史完成也算。';
    action.hidden=!mine||state.phase==='clearing'||state.phase==='complete';
    if(!state.reserved){detail.textContent=state.obstructionCount?'先收获旧址作物、移走设备和果树，再整理旧址。已有物品与作物会保留。':'在旧址外操作，确认周围同学已让开，再整理旧址。';action.textContent='整理旧址';}
    else if(state.phase==='clearing'){
      const node=target==='bench'?null:FARM_RESTORATION_NODES[target];
      detail.textContent=node?`${node.name} · 已清理 ${Math.min(FARM_RESTORATION_RULES.hits,state.hits[target as keyof typeof FARM_RESTORATION_NODES])} / ${FARM_RESTORATION_RULES.hits} 次。选中${node.tool==='scythe'?'镰刀':'斧头'}，直接点这处杂物。`:'两处藤蔓用镰刀，两处废木用斧头，各清理两次。选好工具后直接点杂物。';
    }else if(state.phase==='frame'){
      detail.textContent=mine?givingWood||givingStone?`本次交入：${[givingWood?`木材 ${givingWood}`:'',givingStone?`石料 ${givingStone}`:''].filter(Boolean).join('、')}。不足的以后再补。`:'带些木材或石料回来，按剩余需求分次交入。':'主人可分次交入木材和石料，修整温室骨架。';action.textContent='投入现有材料';
    }else if(state.phase==='fixtures'){detail.textContent=state.deliveryDone?'骨架已修好，安装后勤配件即可启用温室。':'骨架已修好。到食堂采购台完成任意一单，再回来安装配件。';action.textContent='安装配件';}
    else detail.textContent='温室已启用，从南侧门口进入。';
    if(!mine)detail.textContent+=' 修复由主人完成。';
    action.disabled=hooks.pending()||hooks.mounted()||(!state.reserved?state.obstructionCount>0:state.phase==='frame'?givingWood+givingStone<=0:state.phase==='fixtures'?!state.deliveryDone:true);
    action.title=hooks.mounted()?'先下车再修复温室':'';
  };
  return {root,refresh};
}
