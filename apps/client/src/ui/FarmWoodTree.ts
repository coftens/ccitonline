import {FARM_WOOD_TREES,FARM_TAPPERS,FARM_WOODLAND_RULES,ITEM_BY_ID,farmWoodGrowth,farmWoodStage,farmWoodPruneRecipe,farmWoodSharedCycle,farmWoodSeedReady,farmWoodMossProgress,type FarmWoodTree,type FarmTapperView,type FarmMsg} from '@cziu/shared';
import {itemImg} from '../art/items';
import {btn,h} from './Sheet';
import {farmActionSnapshot} from './FarmMaterialTrade';

export const farmTapperReady=(t:FarmTapperView,now:number)=>t.status==='ready'||t.readyAt<=now;
export const farmTapperKey=(t:FarmTapperView)=>`${t.id}:${t.jobId}`;
const remaining=(ms:number)=>{const m=Math.max(1,Math.ceil(ms/60000));return m>=60?`${Math.floor(m/60)}小时${m%60?m%60+'分':''}`:`${m}分钟`;};
interface TapperHooks {tapper():FarmTapperView|null|undefined;now():number;locked():boolean;preserveBatch?():boolean;detach(tapper:FarmTapperView,mode:'discard'|'collect'):void}
/** Destructive progress loss is explicit; a ready batch and its device return in one operation. */
export function farmTapperManagement(hooks:TapperHooks){
 const root=h('div.farm-wood-tapper'),status=h('p.farm-planter-status'),output=h('p.farm-planter-copy'),warning=h('p.farm-planter-warning');let confirming:string|null=null;
 const snapshot=()=>{const t=hooks.tapper();return t?`${farmTapperKey(t)}:${farmTapperReady(t,hooks.now())}`:'';};
 const detach=btn('卸下采集器',()=>{const expected=takeDetach(),t=hooks.tapper();if(!expected||expected!==snapshot()||!t||hooks.locked())return;if(farmTapperReady(t,hooks.now())){hooks.detach(t,'collect');return;}if(hooks.preserveBatch?.()){hooks.detach(t,'discard');return;}confirming=farmTapperKey(t);refresh();});const takeDetach=farmActionSnapshot(detach,snapshot);
 const confirm=btn('放弃本批并卸下',()=>{const expected=takeConfirm(),t=hooks.tapper();if(!expected||expected!==snapshot()||!t||hooks.locked()||confirming!==farmTapperKey(t)||farmTapperReady(t,hooks.now())){confirming=null;refresh();return;}confirming=null;hooks.detach(t,'discard');});const takeConfirm=farmActionSnapshot(confirm,snapshot);
 const cancel=btn('继续采集',()=>{confirming=null;refresh();});
 root.append(status,output,warning,h('div.farm-planter-actions',null,detach,confirm,cancel));
 const refresh=()=>{const t=hooks.tapper();root.hidden=!t;if(!t){confirming=null;return;}const ready=farmTapperReady(t,hooks.now());if(ready||confirming!==farmTapperKey(t))confirming=null;
  status.textContent=`${FARM_TAPPERS[t.kind].name} · ${ready?'已经装满':`约${remaining(t.readyAt-hooks.now())}后可领`}`;
  output.textContent=`${ITEM_BY_ID[t.output]?.name??t.output} × ${t.count}`;
  warning.textContent=hooks.preserveBatch?.()?ready?'下批改为镰刀采收':'本批继续生长 · 镰刀采收':confirming?'卸下丢失本批进度 · 仅返采集器':ready?'返还成品与设备 · 停止续批':'挂桶期间不能修枝 · 卸下不重置冷却';warning.classList.toggle('confirming',!!confirming);
  detach.textContent=ready?'领取并卸下':'卸下采集器';detach.hidden=!!confirming;confirm.hidden=cancel.hidden=!confirming;detach.disabled=confirm.disabled=cancel.disabled=hooks.locked();
 };refresh();return {root,refresh};
}
interface WoodHooks {tree():FarmWoodTree|undefined;mine():boolean;pending():boolean;mounted():boolean;now():number;move?():void;send(message:FarmMsg):void}
export function farmWoodTreePopup(initial:FarmWoodTree,hooks:WoodHooks){
 const title=h('b',null,FARM_WOOD_TREES[initial.kind].name),status=h('p.farm-planter-status'),growth=h('p.farm-planter-copy'),warning=h('p.farm-planter-warning');
 const moss=h('p.farm-planter-copy'),seed=h('p.farm-planter-copy');
 const root=h('section.farm-device-popup.farm-planter-popup.farm-wood-popup',{'aria-label':FARM_WOOD_TREES[initial.kind].name},h('div.farm-device-heading',null,itemImg(FARM_WOOD_TREES[initial.kind].seed,true,2),title),status,growth,moss,seed);
 const locked=()=>!hooks.mine()||hooks.pending()||hooks.mounted();let confirmation:string|null=null;
 const move=btn('移植整树',()=>{const tree=hooks.tree(),expected=takeMove();if(expected&&tree?.id===initial.id&&expected===fingerprint(tree)&&!locked())hooks.move?.();});move.classList.add('farm-tree-move');
 const matureAt=(t:FarmWoodTree)=>farmWoodStage(farmWoodGrowth(t,hooks.now()),t.kind)===4;
 const fingerprint=(t:FarmWoodTree)=>`${t.id}:${t.kind}:${t.c}:${t.r}:${t.revision??0}:${t.fertilized}:${matureAt(t)}:${t.tapper?.id??t.tapperAppearance?.kind??''}`;
 const snapshot=()=>{const t=hooks.tree();return t?.id===initial.id?fingerprint(t):'';},takeMove=farmActionSnapshot(move,snapshot);
 const tapper=farmTapperManagement({tapper:()=>hooks.mine()?hooks.tree()?.tapper:null,now:hooks.now,locked,preserveBatch:()=>!!hooks.tree()&&farmWoodSharedCycle(hooks.tree()!.kind),detach:(t,mode)=>{const tree=hooks.tree();if(tree?.id===initial.id)hooks.send({t:'farm',op:'tapper-detach',treeId:tree.id,tapperId:t.id,expectedJobId:t.jobId,mode,rid:crypto.randomUUID()});}});
 const remove=btn('移除整株',()=>{const tree=hooks.tree(),expected=takeRemove();if(!expected||!tree||expected!==fingerprint(tree)||locked()||tree.tapper)return;confirmation=fingerprint(tree);refresh();});const takeRemove=farmActionSnapshot(remove,snapshot);
 const confirm=btn('确认移除整株',()=>{const tree=hooks.tree(),expected=takeConfirm();if(!expected||!tree||expected!==fingerprint(tree)||locked()||tree.tapper||confirmation!==fingerprint(tree)){confirmation=null;refresh();return;}confirmation=null;hooks.send({t:'farm',op:'wood-uproot',id:tree.id,confirm:true,rid:crypto.randomUUID()});});const takeConfirm=farmActionSnapshot(confirm,snapshot);
 const cancel=btn('保留树木',()=>{confirmation=null;refresh();});const actions=h('div.farm-planter-actions',null,move,remove,confirm,cancel);root.append(tapper.root,warning,actions);
 const refresh=()=>{const tree=hooks.tree();if(!tree||tree.id!==initial.id){root.hidden=true;return;}const mature=matureAt(tree),mine=hooks.mine(),hasTapper=!!tree.tapper||!!tree.tapperAppearance,now=hooks.now();
  if(confirmation!==fingerprint(tree)||hasTapper)confirmation=null;
  status.textContent=!mature?tree.blocked?'成长暂停 · 周围有遮挡':tree.matureExpectedAt?`成长中 · 约${remaining(tree.matureExpectedAt-now)}长成`:'成长中':hasTapper?'成熟 · 正在挂树采集':mine&&(tree.materialReadyAt??0)>now?`修枝恢复中 · 约${remaining(tree.materialReadyAt!-now)}`:'成熟 · 可以修枝采材';
  const prune=farmWoodPruneRecipe(tree.kind);
  growth.textContent=!mature?`${tree.fertilized?'已施育林肥 · ':'免浇水 · '}${tree.blocked?'周围8格有遮挡':'周围8格需留空'}`:!mine?'仅主人可采材、施肥和领取产物':hasTapper?'挂桶期间不能修枝':`${tree.pruneProgress?`修枝 ${tree.pruneProgress}/${FARM_WOODLAND_RULES.work} · `:''}${ITEM_BY_ID[prune.item]?.name??'木料'} ×${prune.count}、树液 ×${prune.sap} · ${Math.round(prune.cooldownMs/60000)}分钟恢复`;
  growth.hidden=mature&&mine&&hasTapper&&!tree.specialCycle;
  if(mature&&mine&&tree.specialCycle){const cycle=tree.specialCycle,ready=cycle.readyAt<=now;status.textContent=hasTapper?'成熟 · 产物随树保留':ready?'本批已长成':`本批约${remaining(cycle.readyAt-now)}后可采`;growth.textContent=hasTapper?'装卸保留本批':`${ITEM_BY_ID[cycle.output]?.name??cycle.output} × ${cycle.count} · 镰刀采收`;}
  if(mature&&!mine)status.textContent='成熟 · 主人的育林树';
  moss.hidden=!tree.moss&&!tree.mossAppearance;if(tree.moss){const m=tree.moss,ready=m.ready||farmWoodMossProgress(m,now)>=m.requiredMs;moss.textContent=ready?`苔藓 ×2 · 已长好`:`苔藓生长中 · 约${remaining((m.requiredMs-farmWoodMossProgress(m,now))/m.rate)}`;}else if(tree.mossAppearance)moss.textContent=tree.mossAppearance.ready?'树干覆着成熟苔藓':'树干正在长苔';
  seed.hidden=!mine||!tree.seedReadyAt;seed.textContent=farmWoodSeedReady(tree,now)?hasTapper?'种子 ×1 · 需先卸采集器':'种子 ×1 · 可摇落':tree.seedReadyAt?`种子 ×1 · 约${remaining(tree.seedReadyAt-now)}`:'';
  if(mature&&tree.kind==='green_rain'&&!hasTapper)growth.textContent+=' · 不可挂采集器';
  tapper.refresh();actions.hidden=warning.hidden=!mine;move.hidden=!hooks.move||!!confirmation;move.disabled=locked();remove.disabled=locked()||hasTapper;confirm.disabled=locked()||hasTapper;cancel.disabled=hooks.pending();remove.hidden=!!confirmation;confirm.hidden=cancel.hidden=!confirmation;
  warning.textContent=hasTapper?'移植保留采集器 · 移除需先卸下':confirmation?'移除不返种、不产木料 · 成长和育林肥丢失':'移植保留成长 · 移除不返种、不产木料';warning.classList.toggle('confirming',!!confirmation);
 };refresh();return {root,refresh};
}
