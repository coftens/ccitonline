import assert from 'node:assert/strict';
import type { FarmPersonal, SelfState } from '@cziu/shared';
import { orderedFarmItems, completeFarmOrder, reorderedInventory } from '../src/ui/FarmInventory';

const personal:FarmPersonal={claimed:true,hoe:0,water:0,waterLeft:40,harvests:0};
const self={bag:{seed_cabbage:8,seed_tomato:4,seed_wheat:4,seed_potato:4,farm_sprinkler:1,crop_cabbage:6},inventoryOrder:[]} as unknown as SelfState;
const original=JSON.stringify(self.bag);
const ids=orderedFarmItems(self,personal);
assert.equal(ids.length,64);
assert.deepEqual(ids.slice(0,3),['farm_tool_hoe','farm_tool_water','farm_tool_harvest']);
// Move a stack from the main bag to the first hotbar slot by swapping, without losing its partner.
const cropSlot=ids.indexOf('crop_cabbage');
[ids[0],ids[cropSlot]]=[ids[cropSlot],ids[0]];
self.inventoryOrder=reorderedInventory(self,ids);
assert.deepEqual(orderedFarmItems(self,personal),ids);
assert.equal(orderedFarmItems(self,personal)[0],'crop_cabbage');
assert.equal(orderedFarmItems(self,personal)[cropSlot],'farm_tool_hoe');
assert.equal(new Set(self.inventoryOrder.filter(Boolean)).size,self.inventoryOrder.filter(Boolean).length);
assert.equal(JSON.stringify(self.bag),original);
// Depletion hides the empty stack; a later harvest returns it to the saved first position.
self.bag.crop_cabbage=0;
const depleted=orderedFarmItems(self,personal);
assert(!depleted.includes('crop_cabbage'));
assert.equal(depleted[0],null);
[depleted[1],depleted[2]]=[depleted[2],depleted[1]];
self.inventoryOrder=reorderedInventory(self,depleted);
self.bag.crop_cabbage=3;
assert.equal(orderedFarmItems(self,personal)[0],'crop_cabbage');
assert.equal(orderedFarmItems(self,{...personal,claimed:false}).filter(id=>id?.startsWith('farm_tool_')).length,0);
const move=orderedFarmItems(self,personal);
[move[1],move[20]]=[move[20],move[1]];
self.inventoryOrder=reorderedInventory(self,move);
assert.equal(orderedFarmItems(self,personal)[1],null);
assert.equal(orderedFarmItems(self,personal)[20],move[20]);
assert.equal(completeFarmOrder(self,personal)[1],null);
assert.deepEqual(orderedFarmItems(null,personal),[]);
console.log('PASS shared backpack/hotbar ordering, swap conservation, depletion/restock and unclaimed tools');
