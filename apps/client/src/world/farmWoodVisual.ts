import {FARM_WOOD_TREES,FARM_WOODLAND_RULES,ITEM_BY_ID,farmWoodGrowth,farmWoodStage,farmWoodMossProgress,farmWoodSeedReady,type FarmWoodTree} from '@cziu/shared';

/** Presentation only. Project settled server clocks, never invent a batch or reveal visitor-private data. */
export function farmWoodVisual(tree:FarmWoodTree,now:number,mine:boolean){
 const def=FARM_WOOD_TREES[tree.kind],growth=farmWoodGrowth(tree,now),stage=tree.matureAt?4:farmWoodStage(growth,tree.kind),variant=tree.variant??1;
 const minutes=(ms:number)=>Math.max(1,Math.ceil(Math.max(0,ms)/60000));
 const remainingMs=Math.max(0,(def.growthMs-growth)/(tree.fertilized?2:1));
 const moss=mine?tree.moss:null,progress=moss?farmWoodMossProgress(moss,now):0;
 const mossReady=stage===4&&(mine?!!moss&&(moss.ready||progress>=moss.requiredMs):!!tree.mossAppearance?.ready);
 // The small growing patch returns after visible regrowth; harvesting visibly clears the trunk.
 const mossState=stage<4?'none':mossReady?'ready':moss&&progress>=moss.requiredMs*.15?'growing':'none';
 const seedReady=mine&&stage===4&&farmWoodSeedReady(tree,now),job=mine&&def.tapperAllowed?tree.tapper:null,cycle=mine?tree.specialCycle:null;
 const tapper=stage===4&&def.tapperAllowed?(job?{kind:job.kind,ready:job.readyAt<=now}:tree.tapperAppearance):null;
 const batchReady=stage===4&&!!cycle&&cycle.readyAt<=now;
 const product=stage!==4||!mine?null:job&&job.readyAt<=now?{item:job.output,count:job.count,kind:'batch' as const}:!tapper&&batchReady?{item:cycle!.output,count:cycle!.count,kind:'batch' as const}:!tapper&&seedReady?{item:def.seed,count:1,kind:'seed' as const}:null;
 const labelName=(item:string)=>ITEM_BY_ID[item]?.name??'产物';
 let status:string;
 if(stage<4)status=tree.blocked?'周围需留空':`${minutes(remainingMs)}分钟后长成${tree.fertilized?' · 已施肥':''}`;
 else if(!mine)status=tapper?tapper.ready?'采集器已装满':'已挂采集器':tree.specialAppearance?.ready?'树上有成熟产物':'主人的林木';
 else if(job)status=job.readyAt<=now?'点采集器领取':`${labelName(job.output)} · ${minutes(job.readyAt-now)}分钟`;
 else if(cycle)status=batchReady?`镰刀采${labelName(cycle.output)} × ${cycle.count}`:`${labelName(cycle.output)} · ${minutes(cycle.readyAt-now)}分钟`;
 else if((tree.materialReadyAt??0)>now)status=`${minutes(tree.materialReadyAt!-now)}分钟后可修枝`;
 else if((tree.pruneProgress??0)>0)status=`修枝 ${tree.pruneProgress}/${FARM_WOODLAND_RULES.work}`;
 else status=def.tapperAllowed?'斧头修枝 · 可挂采集器':'斧头修枝';
 const extra=mine?[mossReady?'镰刀收苔':'',seedReady&&!tapper?'空手轻摇':''].filter(Boolean).join(' · '):'';
 return {stage,variant,growth,remainingMs,moss:mossState as 'none'|'growing'|'ready',mossReady,tapper,product,status,extra};
}
