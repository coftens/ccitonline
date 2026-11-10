import {FARM_ENCHANTMENTS,farmToolEnchantment,type FarmTool} from '@cziu/shared';
import { FARM_CROPS,FARM_SEED_GROUPS, ITEM_BY_ID, FARM_SCYTHE_GRADES, farmScytheGrade, farmCalendar, type FarmPersonal, type ItemDef, type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { farmUiIcon, type FarmUiIcon } from '../art/farmUiIcons';

/** Permanent farm tools live in the same ordered view as ordinary inventory stacks. */
export const FARM_INVENTORY_TOOLS:Record<string,ItemDef>={
  farm_tool_hoe:{id:'farm_tool_hoe',name:'锄头',cat:'tool',desc:'翻开土地。升级后按住蓄力，可一次开垦更多田格。',how:'实践园领取 · 农具工坊升级'},
  farm_tool_water:{id:'farm_tool_water',name:'水壶',cat:'tool',desc:'给地种和盆栽作物浇水。升级后容量与蓄力范围都会增加，同次范围可浇到土地与花盆；入口或温室水槽可以补水。',how:'实践园领取 · 农具工坊升级'},
  farm_tool_harvest:{id:'farm_tool_harvest',name:'收获篮',cat:'tool',desc:'采摘成熟作物；小麦、羽衣甘蓝、稻谷、苋菜与纤维植株需用镰刀。在好友菜园中，按摘菜规则收取少量果实；主人专属收成不能收走。',how:'实践园领取'},
  farm_tool_axe:{id:'farm_tool_axe',name:'斧头',cat:'tool',desc:'劈开枯枝、清理树桩。点棚架可确认移除整株，不返种子；有成熟果实需先收获。在校园靠近树干点击可采集木料与树液，升级后减少敲击次数。',how:'实践园领取 · 农具工坊升级'},
  farm_tool_pickaxe:{id:'farm_tool_pickaxe',name:'镐子',cat:'tool',desc:'敲碎石块与矿石，也可把空耕地恢复为原地面，清除该格肥料后种树。升级后敲击更快，也能打碎硬石。',how:'实践园领取 · 农具工坊升级'},
  farm_tool_scythe:{id:'farm_tool_scythe',name:'镰刀',cat:'tool',desc:'横扫目标和两侧共三格，收割成熟小麦、羽衣甘蓝、稻谷、苋菜与纤维植株，清除杂草、枯株；不伤未熟或其他健康作物。拜访时只摘许可份额，主人专属收成不能收走。',how:'实践园领取'},
};
const defaults=()=>['farm_tool_hoe','farm_tool_water','farm_tool_harvest',FARM_CROPS.find(c=>c.seasons.includes(farmCalendar(Date.now()).season))?.seed??'seed_cabbage','farm_tool_pickaxe','farm_tool_axe','farm_tool_scythe',...FARM_CROPS.map(c=>c.seed),...FARM_SEED_GROUPS.map(g=>g.item),'farm_sprinkler','farm_sprinkler_plus'];
const valid=(id:string)=>Object.hasOwn(ITEM_BY_ID,id)||Object.hasOwn(FARM_INVENTORY_TOOLS,id);
export function farmInventoryDef(id:string,personal?:FarmPersonal|null):ItemDef|undefined{
  if(id==='farm_tool_scythe'){
    const grade=farmScytheGrade(personal?.scythe),d=FARM_SCYTHE_GRADES[grade];
    return {...FARM_INVENTORY_TOOLS[id],name:d.name,desc:`${d.shape}，${d.allRipe?'可采成熟地种与盆栽作物，保留再生株':'收割成熟小麦、羽衣甘蓝、稻谷、苋菜与纤维植株'}；清杂草与枯株，不伤未熟植株。每格仍须在工具范围内，拜访按原摘菜额度，主人专属收成不能收走。`,how:grade===0?'实践园领取 · 农具工坊升级':'农具工坊按农耕等级升级'};
  }
  const def=FARM_INVENTORY_TOOLS[id]??ITEM_BY_ID[id],effect=id.startsWith('farm_tool_')?farmToolEnchantment(personal?.enchantments,id.slice(10) as FarmTool):null;return def&&effect?{...def,name:def.name+' · '+FARM_ENCHANTMENTS[effect].name,desc:def.desc+' '+FARM_ENCHANTMENTS[effect].desc}:def;
}
export const farmInventoryName=(id:string,personal?:FarmPersonal|null)=>farmInventoryDef(id,personal)?.name??id;
export const farmInventoryCount=(id:string,self:SelfState|null,personal:FarmPersonal|null)=>Object.hasOwn(FARM_INVENTORY_TOOLS,id)?(personal?.claimed?1:0):self?.bag[id]??0;
export function farmInventoryImage(id:string,size:number,personal?:FarmPersonal|null):HTMLElement{
  const icon:Record<string,FarmUiIcon>={farm_tool_hoe:'hoe',farm_tool_water:'water',farm_tool_harvest:'harvest',farm_tool_axe:'axe',farm_tool_pickaxe:'pickaxe',farm_tool_scythe:'scythe'};
  const tool=id.slice('farm_tool_'.length),grade=tool==='scythe'?farmScytheGrade(personal?.scythe):tool==='hoe'||tool==='water'||tool==='axe'||tool==='pickaxe'?personal?.[tool]??0:0;
  return icon[id]?farmUiIcon(icon[id],size,grade):itemImg(id,true,size/16);
}
export function completeFarmOrder(self:SelfState|null,personal:FarmPersonal|null):(string|null)[]{
  if(!self)return [];
  if(self.inventory)return self.inventory.slots.map(s=>s?.item??null);
  const seen=new Set<string>();
  const order=(self.inventoryOrder??[]).slice(0,256).map(id=>{
    if(!id||!valid(id)||seen.has(id))return null;
    seen.add(id);return id;
  });
  for(const id of [...defaults(),...Object.keys(self.bag)]){
    if(!valid(id)||seen.has(id)||farmInventoryCount(id,self,personal)<=0)continue;
    seen.add(id);const free=order.indexOf(null);
    if(free>=0)order[free]=id;else if(order.length<256)order.push(id);
  }
  const size=Math.min(256,Math.max(64,Math.ceil((order.length+(order.every(Boolean)?8:0))/8)*8));
  while(order.length<size)order.push(null);
  return order;
}
/** Hotbar and backpack always derive from this exact same ordered list. */
export function orderedFarmItems(self:SelfState|null,personal:FarmPersonal|null):(string|null)[]{
  if(!self)return [];
  if(self.inventory)return self.inventory.slots.map(s=>s&&s.count>0?s.item:null);
  return completeFarmOrder(self,personal).map(id=>id&&farmInventoryCount(id,self,personal)>0?id:null);
}
/** Preserve dormant stacks in the saved order so obtaining them again restores their position. */
export function reorderedInventory(self:SelfState,visibleOrder:(string|null)[]):(string|null)[]{
  const seen=new Set<string>();
  return visibleOrder.slice(0,256).map((id,index)=>{
    // An untouched, depleted stack keeps its reservation. Placing an item here replaces it.
    const previous=self.inventoryOrder?.[index];
    const value=id??(previous&&!previous.startsWith('farm_tool_')&&(self.bag[previous]??0)===0?previous:null);
    if(!value||!valid(value)||seen.has(value))return null;
    seen.add(value);return value;
  });
}
export function notifyInventoryOrder(){window.dispatchEvent(new Event('farm-inventory-order'));}
export function farmInventoryStacks(self:SelfState|null,personal:FarmPersonal|null):import('@cziu/shared').InventoryState{
  return self?.inventory??{revision:0,slots:completeFarmOrder(self,personal).map((item,i)=>item?{stackId:'legacy_'+i,item,count:farmInventoryCount(item,self,personal)}:null)};
}
