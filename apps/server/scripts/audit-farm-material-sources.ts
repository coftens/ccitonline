/** Catalogue audit, not a pacing simulation. Lists every fixed/alternative recipe input and an existing acquisition route. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as shared from '@cziu/shared';

const inputs=new Map<string,Set<string>>(),seen=new Set<object>();
const add=(id:string,path:string)=>{if(!inputs.has(id))inputs.set(id,new Set());inputs.get(id)!.add(path);};
function walk(value:unknown,path:string,depth=0){
  if(!value||typeof value!=='object'||depth>6||seen.has(value))return;seen.add(value);
  for(const[key,item]of Object.entries(value)){
    if(['input','inputs','materials','need'].includes(key)){
      if(typeof item==='string')add(item,path);
      else if(Array.isArray(item)){for(const id of item)if(typeof id==='string')add(id,path);}
      else if(item&&typeof item==='object')for(const[id,n]of Object.entries(item))if(typeof n==='number')add(id,path);
    }
    if(item&&typeof item==='object')walk(item,`${path}.${key}`,depth+1);
  }
}
for(const[key,value]of Object.entries(shared))if(key.startsWith('FARM_'))walk(value,key);
for(const id of ['forage_redmushroom','forage_purplemushroom','farm_wood','farm_coal'])add(id,'FARM_MAGMA_BED runtime input');
for(const d of shared.FARM_FERTILIZERS?Object.values(shared.FARM_FERTILIZERS):[])add(d.item,'soil/enricher consumable');
for(const id of ['farm_battery_pack','farm_raisins','farm_truffle_feed'])add(id,'companion consumable');

const direct:Record<string,string>={
  farm_wood:'校园/私人树木斧采，或开荒枯枝',farm_stone:'开荒碎石/硬石与季节新杂物；任务园艺补给',farm_fiber:'除草、纤维种收割、任务补给',farm_sap:'校园树斧采或挂桶，私人育林',
  farm_hardwood:'4级桃花心木成熟修枝，或9级神秘树修枝',farm_moss:'成熟育林树长苔后镰刀采集',farm_battery_pack:'太阳能板或避雷针',farm_tea_leaf:'茶丛第6/7农事日产叶',farm_straw:'小麦主人收获副产物',farm_sunflower_material:'向日葵主人收获副产物',
  farm_truffle:'6级小棚＋采菌粮，三点嗅探后锄采',forage_magmacap:'8级温育菌床：红菇＋紫菇＋木＋煤',
  forage_commonmushroom:'秋季野生种，或蘑菇树/蘑菇木',forage_redmushroom:'蘑菇树第3批，或蘑菇木',forage_purplemushroom:'蘑菇树第5批，或蘑菇木',forage_morel:'蘑菇木（成熟橡树影响产物）',forage_chanterelle:'蘑菇木（成熟松树影响产物）',forage_fiddlehead:'蕨树镰刀或挂桶',
  farm_honey:'非冬季室外蜂箱',
};
const farmRecipes=[...shared.FARM_RECIPES,...shared.FARM_CRAFTING,...shared.FARM_SMELTING,...shared.FARM_SPECIAL_WOOD_RECIPES,...shared.FARM_SEED_TRADES,...shared.FARM_RESOURCE_RECIPES,...shared.FARM_TRUFFLE_FEED_RECIPES];
function source(id:string):string|undefined {
  const base=shared.farmCropBase(id)??id;
  if(direct[base])return direct[base];
  if(shared.FARM_MATERIAL_SHOP[id])return `工坊 ${shared.FARM_MATERIAL_SHOP[id]}币/份${id==='farm_coal'?'；木6→煤2；工坊补给':id==='farm_iridium_ore'?'；9级工坊补给1份':''}`;
  if(shared.FISHING_LOOT_BY_ID[id])return '正常钓鱼渔获'+(shared.FISHING_NODES.some(n=>n.item===id)?'；河畔节点采集':'');
  if(Object.values(shared.SHOPS).some(shop=>shop.items.includes(id)))return '校园现有商店购买';
  const crop=shared.FARM_CROPS.find(c=>c.item===base||c.seed===id);
  if(crop){
    if(crop.shopUnlock)return '甜莓交换古代种→种植→留种；发现后7级可补购';
    if(crop.seedSourceKind==='trial')return '4级奇趣试种初始种/补种交换→种植';
    if(crop.seedSourceKind==='exchange')return '育苗柜材料交换种源→当季或温室种植';
    if(crop.seedSourceKind==='craft')return '园艺配种→种植';
    return `育苗店${crop.shopLevel??0}级种源→当季或温室种植`;
  }
  if(shared.FARM_WILD_PLANTS.some(c=>c.item===base))return '对应季节野生种包→种植';
  if(shared.FARM_SEED_GROUPS.some(g=>g.item===id))return '育苗店种包购买或整组配种';
  if(Object.values(shared.FARM_FRUIT_TREES).some(t=>t.fruit===base))return '果树苗购买/材料交换→成熟挂果';
  const tree=Object.values(shared.FARM_WOOD_TREES).find(t=>t.seed===id||t.output===id);
  if(tree)return tree.seed===id?'育苗购买或特殊育林配方':'对应育林树挂采集器';
  if(Object.values(shared.FARM_FERTILIZERS).some(d=>d.item===id))return '按原等级在园艺店购买或合成；低阶有任务补给';
  if(Object.values(shared.FARM_FACILITIES).some(f=>f.item===id))return '园艺店按等级、币与材料装配';
  const recipe=farmRecipes.find(r=>r.output===id);if(recipe)return `现有配方 ${recipe.id}`;
  const machine=shared.FARM_MACHINE_RECIPES.find(r=>r.output===id);if(machine)return `加工机 ${machine.id}`;
  const byproduct=shared.FARM_BYPRODUCT_RECIPES.find(r=>Object.hasOwn(r.outputs,id));if(byproduct)return `设备配方 ${byproduct.id}`;
  if(Object.values(shared.FARM_MILL_RECIPES).some(r=>r.output===id))return '磨坊加工小麦/稻谷/甜菜';
  return undefined;
}
const rows=[...inputs].sort(([a],[b])=>a.localeCompare(b)).map(([id,uses])=>({id,name:shared.ITEM_BY_ID[id]?.name,source:source(id),uses:[...uses]}));
const missing=rows.filter(r=>!r.name||!r.source);assert.deepEqual(missing,[],'recipe input has no reviewed acquisition route');
const out=resolve('output/material-sources');mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'input-audit.json'),JSON.stringify({count:rows.length,rows,limits:['Static source-route audit including quality variants and dynamic machine alternatives. It does not simulate growth time, level acquisition or actual retention.']},null,2));
console.log(`PASS ${rows.length} recipe/consumable item identities have reviewed normal acquisition routes`);
