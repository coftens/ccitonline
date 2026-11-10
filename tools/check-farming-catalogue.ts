import assert from 'node:assert/strict';
import {FARM_CROPS,FARM_PLANTS,FARM_FRUIT_TREES,FARM_WOOD_TREES,FARM_RECIPES,FARM_MACHINE_RECIPES,FARM_FACILITIES,FARM_EDIBLE_MUSHROOM_BASES,ITEMS,farmWoodKindAppearanceCount,farmCropBase,type FarmWoodKind} from '@cziu/shared';

const unique=(values:readonly string[])=>new Set(values).size;
assert.equal(ITEMS.length,unique(ITEMS.map(i=>i.id)),'registered item IDs must be unique');
assert.equal(FARM_RECIPES.length,unique(FARM_RECIPES.map(r=>r.id)),'cooking recipe IDs must be unique');
assert.equal(FARM_MACHINE_RECIPES.length,unique(FARM_MACHINE_RECIPES.map(r=>r.id)),'machine recipe IDs must be unique');
const dried=FARM_MACHINE_RECIPES.filter(r=>r.machine==='dehydrator');
const edibleMushrooms=new Set<string>(FARM_EDIBLE_MUSHROOM_BASES);
const driedMushrooms=new Set(dried.flatMap(r=>r.inputs.map(farmCropBase).filter((base):base is string=>base!==null&&edibleMushrooms.has(base))));
assert.equal(driedMushrooms.size,edibleMushrooms.size,'each edible mushroom must have a drying recipe');
console.log(JSON.stringify({coreCrops:FARM_CROPS.length,plants:FARM_PLANTS.length,fruitTrees:Object.keys(FARM_FRUIT_TREES).length,woodKinds:Object.keys(FARM_WOOD_TREES).length,woodLooks:(Object.keys(FARM_WOOD_TREES) as FarmWoodKind[]).reduce((n,k)=>n+farmWoodKindAppearanceCount(k),0),cookingRecipes:FARM_RECIPES.length,machineRecipes:FARM_MACHINE_RECIPES.length,facilities:Object.keys(FARM_FACILITIES).length,items:ITEMS.length,uniqueItems:unique(ITEMS.map(i=>i.id)),dryIngredientKinds:dried.length,dryMushroomKinds:driedMushrooms.size,dehydratorRecipes:dried.map(r=>r.id)},null,2));
