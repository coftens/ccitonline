import { FARM_FRUIT_TREES, FARM_ORCHARD_RULES, FARM_QUALITY_NAMES, FARM_SEASON_NAMES,
  type FarmFruitTree, type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn, h } from './Sheet';

interface TreeHooks {
  tree():FarmFruitTree|undefined;
  mine():boolean;
  indoors():boolean;
  pending():boolean;
  mounted():boolean;
  now():number;
  sampledAt():number;
  move?():void;
  send(message:FarmMsg):void;
}
const remaining=(ms:number)=>{
  const minutes=Math.max(1,Math.ceil(Math.max(0,ms)/60_000));
  return minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60?`${minutes%60}分`:''}`:`${minutes}分钟`;
};

/** Harvest in the scene; preserve-state moving and destructive sapling recovery are separate actions. */
export function farmTreePopup(initial:FarmFruitTree,hooks:TreeHooks):{root:HTMLElement;refresh:()=>void}{
  const def=FARM_FRUIT_TREES[initial.kind],status=h('span.farm-tree-status'),fruit=h('span.farm-device-stock'),hint=h('small.farm-bee-hint');
  const root=h('section.farm-device-popup.farm-tree-popup',{'aria-label':def.treeName},
    h('div.farm-device-heading',null,itemImg(def.sapling,true,1.5),h('b',null,def.treeName)),status,fruit,hint);
  const owner=hooks.mine(),actions=h('div.farm-device-actions'),warning=h('small.farm-tree-warning');
  let confirming=false;
  const move=btn('移植整树',()=>{const tree=hooks.tree();if(tree?.id===initial.id&&hooks.mine()&&!hooks.pending()&&!hooks.mounted())hooks.move?.();});move.classList.add('farm-device-pick');
  const uproot=btn('收回普通苗',()=>{confirming=true;refresh();});uproot.classList.add('farm-text-button');
  const confirm=btn('确认收回树苗',()=>{const tree=hooks.tree();if(tree&&hooks.mine()&&!hooks.pending()&&!hooks.mounted()&&tree.fruitCount===0){confirming=false;hooks.send({t:'farm',op:'tree-uproot',c:initial.c,r:initial.r,rid:crypto.randomUUID()});}});
  const cancel=btn('保留果树',()=>{confirming=false;refresh();});
  if(owner){actions.append(move,uproot,confirm,cancel);root.append(actions,warning);}
  const refresh=()=>{
    const tree=hooks.tree(),mine=owner&&hooks.mine();
    if(!tree){root.hidden=true;return;}
    const now=hooks.now(),locked=!mine||hooks.pending()||hooks.mounted(),mature=tree.stage===4;
    const ready=tree.fruitCount>0||tree.status==='fruiting'&&tree.nextFruitAt!==null&&tree.nextFruitAt<=now;
    if(ready)confirming=false;
    const season=hooks.indoors()?'温室全年结果':`${FARM_SEASON_NAMES[def.season]}季结果`;
    if(!mature){
      const elapsed=tree.blocked?0:Math.max(0,now-hooks.sampledAt()),left=Math.max(0,FARM_ORCHARD_RULES.matureMs-tree.growthMs-elapsed);
      status.textContent=tree.blocked?'成长暂停 · 周围有遮挡':left>0?`幼树成长中 · 约${remaining(left)}`:'即将长成';
      fruit.textContent='无需浇水或施肥';
      hint.textContent=tree.blocked?'清开周围8格，移走作物、杂物和设备后继续。':'幼树周围8格留空；成熟后邻地可继续使用。';
    }else{
      status.textContent=ready?'已有果实 · 点树采摘':tree.status==='out_of_season'?`休果期 · ${season}`:tree.nextFruitAt!==null?`下一颗约${remaining(tree.nextFruitAt-now)}`:'等待下一次结果';
      fruit.textContent=`挂果 ${tree.fruitCount} / ${FARM_ORCHARD_RULES.maxFruit} · ${FARM_QUALITY_NAMES[tree.quality]}品质`;
      hint.textContent=tree.fruitCount>=FARM_ORCHARD_RULES.maxFruit?'果实已满，采摘后继续结果。':`${season} · 每${remaining(FARM_ORCHARD_RULES.fruitMs)}结1颗`;
    }
    actions.hidden=!mine;
    move.hidden=!hooks.move||confirming;move.disabled=locked;
    uproot.hidden=confirming;confirm.hidden=!confirming;cancel.hidden=!confirming;
    uproot.disabled=locked||ready;confirm.disabled=locked||ready;cancel.disabled=hooks.pending();
    warning.hidden=!mine;
    warning.textContent=confirming?'只返1株普通树苗；成长和树龄清零，重新种植需从幼苗开始。':hooks.move?'整树移植保留树龄和挂果；收回普通苗会重置。':ready?'先摘走果实，再收回普通苗。':'收回普通苗会重置成长和树龄。';
    warning.classList.toggle('confirming',confirming);
  };
  return {root,refresh};
}
