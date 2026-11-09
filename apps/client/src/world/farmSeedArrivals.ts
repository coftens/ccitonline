import type {FarmView,FarmWoodTree} from '@cziu/shared';

// Connected gardens broadcast at 60-second intervals; keep five seconds of delivery tolerance.
export const FARM_SEED_ARRIVAL_MAX_AGE_MS=65000;
export const FARM_SEED_ARRIVAL_LIMIT=2;

/** Snapshot presentation only: an initial/reconnected view establishes a baseline. */
export class FarmSeedArrivals {
 private context:string|null=null;
 private lastNow=0;
 private rendered=false;
 private readonly seen=new Set<string>();

 observe(view:FarmView|null):FarmWoodTree[]{
  const context=view?.space==='field'?`${view.owner}:${Number(view.mine)}`:null;
  if(context===null){this.reset();return [];}
  const fresh=context!==this.context||!Number.isFinite(view!.now)||view!.now<this.lastNow;
  if(fresh){this.reset();this.context=context;}
  const arrivals:FarmWoodTree[]=[];
  for(const tree of view!.woodTrees??[]){
   const age=view!.now-tree.plantedAt;
   if(!fresh&&this.rendered&&!this.seen.has(tree.id)&&tree.stage===0&&!tree.matureAt&&Number.isFinite(age)&&tree.plantedAt>=this.lastNow&&age>=0&&age<=FARM_SEED_ARRIVAL_MAX_AGE_MS&&arrivals.length<FARM_SEED_ARRIVAL_LIMIT)arrivals.push(tree);
   this.seen.add(tree.id);
  }
  this.lastNow=view!.now;
  return arrivals;
 }
 markRendered(){if(this.context!==null)this.rendered=true;}
 reset(){this.context=null;this.lastNow=0;this.rendered=false;this.seen.clear();}
}
