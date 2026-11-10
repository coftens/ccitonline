import { FARM_FRUIT_TREES, FARM_ORCHARD_RULES, FARM_QUALITY_NAMES, FARM_SEASON_NAMES,farmSaplingItem,ITEM_BY_ID,
  type FarmFruitTree, type FarmMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn, h } from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';

interface TreeHooks {
  tree():FarmFruitTree|undefined;
  mine():boolean;
  indoors():boolean;
  pending():boolean;
  mounted():boolean;
  online?():boolean;
  now():number;
  sampledAt():number;
  move?():void;
  send(message:FarmMsg):void;
}
const remaining=(ms:number)=>{
  const minutes=Math.max(1,Math.ceil(Math.max(0,ms)/60_000));
  if(minutes>=1440)return `${Math.floor(minutes/1440)}天${Math.floor(minutes%1440/60)?`${Math.floor(minutes%1440/60)}小时`:''}`;
  return minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60?`${minutes%60}分`:''}`:`${minutes}分钟`;
};
export const farmTreeGrowthRemaining=(tree:FarmFruitTree,now:number,sampledAt:number)=>Math.max(0,(FARM_ORCHARD_RULES.matureMs-tree.growthMs)/(tree.growthRate??1)-(tree.blocked?0:Math.max(0,now-sampledAt)));

/** Harvest in the scene; preserve-state moving and destructive sapling recovery are separate actions. */
export function farmTreePopup(initial:FarmFruitTree,hooks:TreeHooks):{root:HTMLElement;refresh:()=>void}{
  const def=FARM_FRUIT_TREES[initial.kind],status=h('span.farm-tree-status'),fruit=h('span.farm-device-stock'),hint=h('small.farm-bee-hint'),lineage=h('span.farm-device-stock'),quality=h('small.farm-bee-hint');
  const root=h('section.farm-device-popup.farm-tree-popup',{'aria-label':def.treeName},
    h('div.farm-device-heading',null,itemImg(farmSaplingItem(initial.kind,initial.saplingQuality??'normal'),true,1.5),h('b',null,def.treeName)),status,lineage,fruit,quality,hint);
  const owner=hooks.mine(),actions=h('div.farm-device-actions'),warning=h('small.farm-tree-warning');
  let confirming:string|null=null;
  const locked=()=>!hooks.mine()||hooks.pending()||hooks.mounted()||hooks.online?.()===false;
  const snapshot=()=>{const t=hooks.tree();return t?.id===initial.id&&t.c===initial.c&&t.r===initial.r?`${t.id}:${t.c}:${t.r}:${t.revision??0}:${t.fruitCount}:${t.returnSapling}`:'';};
  const move=btn('移植整树',()=>{const expected=takeMove();if(expected&&expected===snapshot()&&!locked())hooks.move?.();});move.classList.add('farm-device-pick','farm-tree-move');const takeMove=farmActionSnapshot(move,snapshot);
  const uproot=btn('收回树苗',()=>{const expected=takeUproot();if(!expected||expected!==snapshot()||locked()||hooks.tree()!.fruitCount>0)return;confirming=expected;refresh();});uproot.classList.add('farm-text-button');const takeUproot=farmActionSnapshot(uproot,snapshot);
  const confirm=btn('确认收回树苗',()=>{const expected=takeConfirm(),tree=hooks.tree();if(expected&&expected===snapshot()&&expected===confirming&&tree&&!locked()&&tree.fruitCount===0){confirming=null;hooks.send({t:'farm',op:'tree-uproot',id:tree.id,expectedRevision:tree.revision??0,confirm:true,c:tree.c,r:tree.r,rid:crypto.randomUUID()});}});const takeConfirm=farmActionSnapshot(confirm,snapshot);
  const cancel=btn('保留果树',()=>{confirming=null;refresh();});
  if(owner){actions.append(move,uproot,confirm,cancel);root.append(actions,warning);}
  const refresh=()=>{
    const tree=hooks.tree(),mine=owner&&hooks.mine();
    if(!tree||tree.id!==initial.id){root.hidden=true;return;}
    const now=hooks.now(),isLocked=locked(),mature=tree.stage===4;
    const ready=tree.fruitCount>0||tree.status==='fruiting'&&tree.nextFruitAt!==null&&tree.nextFruitAt<=now;
    if(ready||confirming!==snapshot())confirming=null;
    const season=hooks.indoors()?'温室全年结果':`${FARM_SEASON_NAMES[def.season]}季结果`;
    if(!mature){
      const left=farmTreeGrowthRemaining(tree,now,hooks.sampledAt());
      status.textContent=tree.blocked?'成长暂停 · 周围有遮挡':left>0?`幼树成长中 · 约${remaining(left)}`:'即将长成';
      fruit.textContent='初熟普通品质 · 免浇水';
      hint.textContent=tree.blocked?'周围8格有遮挡':'幼树周围8格需留空';
    }else{
      status.textContent=ready?'果实可采':tree.status==='out_of_season'?`休果期 · ${season}`:tree.nextFruitAt!==null?`下一颗约${remaining(tree.nextFruitAt-now)}`:'等待下一次结果';
      fruit.textContent=`挂果 ${tree.fruitCount} / ${FARM_ORCHARD_RULES.maxFruit} · ${FARM_QUALITY_NAMES[tree.quality]}品质`;
      hint.textContent=tree.fruitCount>=FARM_ORCHARD_RULES.maxFruit?'挂果已满 · 采后继续结果':`${season} · 每${remaining(FARM_ORCHARD_RULES.fruitMs)}结1颗`;
    }
    const saplingQuality=tree.saplingQuality??'normal',returnQuality=tree.returnQuality??saplingQuality,returned=tree.returnSapling??farmSaplingItem(tree.kind,returnQuality);
    lineage.textContent=`${FARM_QUALITY_NAMES[saplingQuality]}苗 · 成长与有效果龄 ×${tree.growthRate??1}`;
    quality.hidden=!mature||!!confirming;quality.textContent=tree.nextQualityAt!==null&&tree.nextQualityAt!==undefined?`下一阶果实品质约${remaining(tree.nextQualityAt-now)}`:tree.quality==='iridium'?'果实已达铱品质':'随果龄提高品质';
    lineage.hidden=!!confirming||saplingQuality==='normal'&&(tree.growthRate??1)===1;fruit.hidden=hint.hidden=!!confirming;uproot.textContent=`收回${FARM_QUALITY_NAMES[returnQuality]}苗`;
    actions.hidden=!mine;
    move.hidden=!hooks.move||!!confirming;move.disabled=isLocked;
    uproot.hidden=!!confirming;confirm.hidden=!confirming;cancel.hidden=!confirming;
    uproot.disabled=isLocked||ready;confirm.disabled=isLocked||ready;cancel.disabled=hooks.pending();
    warning.hidden=!mine;
    warning.textContent=confirming?`返还${ITEM_BY_ID[returned]?.name??def.treeName+'苗'} ×1 · 成长和果龄清零 · 不返木材`:ready?'先采果，再收回树苗':hooks.move?'移植保留果龄 · 收回树苗重置成长和果龄':'收回树苗重置成长和果龄';
    warning.classList.toggle('confirming',!!confirming);
  };
  return {root,refresh};
}
