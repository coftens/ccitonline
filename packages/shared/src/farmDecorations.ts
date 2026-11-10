import {farmFacilityCells} from './farmFacilityFootprint';
import {farmCellCenter,farmCellSpace,farmFieldCell,type FarmView} from './farming';
import {farmGreenhouseCell,farmGreenhouseFloorCell,farmGreenhouseExteriorCell,FARM_GREENHOUSE_AREA} from './farmProgression';
import {farmRestorationCell} from './farmRestoration';
import {farmGiantContains} from './farmGiants';

export type FarmFenceKind='fence_wood'|'fence_stone'|'fence_iron'|'fence_hardwood';
export type FarmDecorationKind=FarmFenceKind|'gate'|'lamp_wood'|'lamp_iron';
export type FarmFloorKind='wood'|'stone'|'stepping';
export type FarmHatItem='farm_hat_straw'|'farm_hat_top';
export type FarmGateAxis='h'|'v';
export type FarmFenceMaterial='wood'|'stone'|'iron'|'hardwood';
export interface FarmDecoration {id:string;kind:FarmDecorationKind;c:number;r:number;axis:FarmGateAxis;open:boolean;revision:number}
export interface FarmFlooring {c:number;r:number;kind:FarmFloorKind;revision:number}
export interface FarmDecorationRect {x:number;y:number;hx:number;hy:number}
export const FARM_DECORATION_RULES={maxDecorations:512,maxLamps:32,maxCraftBatches:20,postHalf:.16,railHalf:.12,lampHalf:.22,gatePostOffset:.84} as const;
export {FARM_DECORATIONS,FARM_FLOORING,FARM_HATS,FARM_DECORATION_RECIPES,farmIsFenceKind,farmIsLampKind,farmIsHatItem,farmDecorationFromItem,farmFloorFromItem,farmDecorationItems} from './farmDecorationCatalog';
export type {FarmDecorationRecipe} from './farmDecorationCatalog';
import {farmIsFenceKind,farmIsLampKind} from './farmDecorationCatalog';

/** Owner capacity spans outdoor and greenhouse layouts; older snapshots fall back to their visible list. */
export function farmDecorationCapacityProblem(view:Partial<Pick<FarmView,'decorations'|'decorationCapacity'>>,kind:FarmDecorationKind,replacing=false):string|null{
 const all=view.decorations??[],capacity=view.decorationCapacity??{total:all.length,lamps:all.filter(d=>farmIsLampKind(d.kind)).length};
 if(!replacing&&capacity.total>=FARM_DECORATION_RULES.maxDecorations)return '本园最多摆512件栅栏、门与灯';
 if(farmIsLampKind(kind)&&capacity.lamps>=FARM_DECORATION_RULES.maxLamps)return '本园最多摆32盏庭院灯';
 return null;
}

export type FarmDecorationMsg=
 | {t:'farm';op:'decoration-craft';recipe:string;qty:number;expectedInputs:Record<string,number>;rid:string}
 | {t:'farm';op:'decoration-place';kind:FarmDecorationKind;c:number;r:number;axis:FarmGateAxis;expectedId:string|null;expectedRevision:number|null;rid:string}
 | {t:'farm';op:'decoration-pick';id:string;c:number;r:number;expectedRevision:number;rid:string}
 | {t:'farm';op:'decoration-rotate';id:string;c:number;r:number;expectedRevision:number;axis:FarmGateAxis;rid:string}
 | {t:'farm';op:'gate-set';id:string;c:number;r:number;expectedRevision:number;open:boolean;expectedPair?:{id:string;revision:number}|null;rid:string}
 | {t:'farm';op:'floor-place';kind:FarmFloorKind;c:number;r:number;expectedKind:FarmFloorKind|null;expectedRevision:number|null;rid:string}
 | {t:'farm';op:'floor-pick';c:number;r:number;expectedKind:FarmFloorKind;expectedRevision:number;rid:string}
 | {t:'farm';op:'scarecrow-hat';id:string;c:number;r:number;item:FarmHatItem|null;expectedHat:FarmHatItem|null;rid:string};

const directions=[{dc:0,dr:-1,bit:1,axis:'v'},{dc:1,dr:0,bit:2,axis:'h'},{dc:0,dr:1,bit:4,axis:'v'},{dc:-1,dr:0,bit:8,axis:'h'}] as const;
/** North1/east2/south4/west8. Gates connect only along their rail axis, lamps never connect. */
export function farmFenceMask(d:Pick<FarmDecoration,'kind'|'c'|'r'|'axis'>,all:readonly FarmDecoration[]):number{
 if(!farmIsFenceKind(d.kind)&&d.kind!=='gate')return 0;
 let mask=0;for(const dir of directions){if(d.kind==='gate'&&d.axis!==dir.axis)continue;const next=all.find(n=>n.c===d.c+dir.dc&&n.r===d.r+dir.dr);if(next&&(farmIsFenceKind(next.kind)||next.kind==='gate'&&next.axis===dir.axis))mask|=dir.bit;}return mask;
}
/** Pair from the lowest cell in each contiguous same-axis run. Input array order and IDs do not affect pairing. */
export function farmGatePair(gate:FarmDecoration,all:readonly FarmDecoration[]):FarmDecoration|null{
 if(gate.kind!=='gate')return null;const step=gate.axis==='h'?{c:1,r:0}:{c:0,r:1};
 const run=new Map(all.filter(d=>d.kind==='gate'&&d.axis===gate.axis&&(gate.axis==='h'?d.r===gate.r:d.c===gate.c)).map(d=>[gate.axis==='h'?d.c:d.r,d]));
 const position=gate.axis==='h'?gate.c:gate.r;if(run.get(position)?.id!==gate.id)return null;
 let start=position;while(run.has(start-1))start--;const pairPosition=(position-start)%2===0?position+1:position-1;
 const pair=run.get(pairPosition);return pair&&pair.c===gate.c+step.c*(pairPosition-position)&&pair.r===gate.r+step.r*(pairPosition-position)?pair:null;
}
export function farmGateAxis(c:number,r:number,all:readonly FarmDecoration[],fallback:FarmGateAxis='h'):FarmGateAxis{
 const mask=farmFenceMask({kind:'fence_wood',c,r,axis:fallback},all),h=Number(!!(mask&2))+Number(!!(mask&8)),v=Number(!!(mask&1))+Number(!!(mask&4));return h===v?fallback:h>v?'h':'v';
}
/** Matching outer fence materials style the entire pair. Mixed or absent supports use wood. */
export function farmGateMaterial(gate:FarmDecoration,all:readonly FarmDecoration[]):FarmFenceMaterial{
 const pair=farmGatePair(gate,all),group=pair?[gate,pair]:[gate],h=gate.axis==='h',low=Math.min(...group.map(d=>h?d.c:d.r)),high=Math.max(...group.map(d=>h?d.c:d.r));
 const end=(n:number)=>all.find(d=>h?d.c===n&&d.r===gate.r:d.r===n&&d.c===gate.c),a=end(low-1),b=end(high+1);
 return a&&b&&a.kind===b.kind&&farmIsFenceKind(a.kind)?a.kind.slice(6) as FarmFenceMaterial:'wood';
}
/** Unexpanded foot geometry in world metres; callers use the same player radius. Double gates have only outer posts. */
export function farmDecorationRects(d:FarmDecoration,all:readonly FarmDecoration[],options:{gatesOpen?:boolean}={}):FarmDecorationRect[]{
 const at=farmCellCenter(d.c,d.r),R=FARM_DECORATION_RULES;
 if(farmIsLampKind(d.kind))return [{...at,hx:R.lampHalf,hy:R.lampHalf}];
 if(d.kind==='gate'){
  const h=d.axis==='h',pair=farmGatePair(d,all),rects:FarmDecorationRect[]=[];
  for(const sign of [-1,1]){if(pair&&(h?pair.c-d.c:pair.r-d.r)===sign)continue;rects.push({x:at.x+(h?sign*R.gatePostOffset:0),y:at.y+(h?0:sign*R.gatePostOffset),hx:R.postHalf,hy:R.postHalf});}
  if(!d.open&&!options.gatesOpen)rects.push({...at,hx:h?1:R.railHalf,hy:h?R.railHalf:1});return rects;
 }
 const out:FarmDecorationRect[]=[{...at,hx:R.postHalf,hy:R.postHalf}],mask=farmFenceMask(d,all);
 for(const dir of directions)if(mask&dir.bit)out.push({x:at.x+dir.dc*.5,y:at.y+dir.dr*.5,hx:dir.dc?.5:R.railHalf,hy:dir.dr?.5:R.railHalf});return out;
}

export type FarmDecorationSnapshot=Pick<FarmView,'plots'>&Partial<Pick<FarmView,'space'|'tools'|'restoration'|'devices'|'facilities'|'debris'|'trees'|'pots'|'tea'|'giants'|'woodTrees'|'decorations'|'flooring'>>;
export function farmDecorationOccupied(view:Partial<Pick<FarmView,'decorations'|'flooring'>>,c:number,r:number,includeFloor=true):boolean{
 return !!view.decorations?.some(d=>d.c===c&&d.r===r)||includeFloor&&!!view.flooring?.some(d=>d.c===c&&d.r===r);
}
/** Cell/layer ownership-neutral check. Transactions separately validate authority, cap, exact replacement and safe final geometry. */
export function farmDecorationCellProblem(view:FarmDecorationSnapshot,c:number,r:number,layer:'upper'|'floor',replaceId?:string):string|null{
 const space=farmCellSpace(c,r);if(!space||view.space&&space!==view.space)return '请在当前菜园内选择位置';
 if(space==='greenhouse'){
  if(!farmGreenhouseFloorCell(c,r)||farmGreenhouseCell(c,r))return '温室布置请放在耕床以外的步道';
  const at=farmCellCenter(c,r);if(at.y<105.2&&at.x>335&&at.x<345||Math.abs(at.x-FARM_GREENHOUSE_AREA.exit.x)<2&&at.y>=FARM_GREENHOUSE_AREA.exit.y-2)return '请留出水槽和温室出入口';
 }else{
  if(!farmFieldCell(c,r))return '请在私人菜园内布置';
  if(view.tools?.greenhouseOwned&&farmGreenhouseExteriorCell(c,r)||(view.restoration??view.tools?.restoration)?.reserved&&farmRestorationCell(c,r))return '不能覆盖温室房屋或修复区';
 }
 const same=(p:{c:number;r:number})=>p.c===c&&p.r===r;
 if(view.facilities?.some(f=>(f.kind==='truffle_shelter'||f.kind==='harvester_hut')&&farmFacilityCells(f).some(([x,y])=>x===c&&y===r)))return '这里是小棚或收获小站占地，请先移开设施再铺路或布置';
 if(view.plots.some(same))return '请先用镐还原空耕土，再铺路或布置';
 if([...(view.trees??[]),...(view.woodTrees??[]),...(view.pots??[]),...(view.tea??[]),...(view.debris??[])].some(same)||view.giants?.some(g=>farmGiantContains(g,c,r)))return '这里已有植株、花盆或杂物，请先移开';
 if(layer==='upper'&&([...(view.devices??[]),...(view.facilities??[]).flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r})))].some(same)||view.decorations?.some(d=>same(d)&&d.id!==replaceId)))return '这里已有设备或布置物';
 return null;
}
