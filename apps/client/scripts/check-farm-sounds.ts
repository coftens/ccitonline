import assert from 'node:assert/strict';
import { farmEffectSound, playFarmSound, type FarmSound } from '../src/audio/FarmSound';
import type { FarmEffect, FarmView } from '@cziu/shared';

const cues:FarmSound[]=['charge','hoe','water','refill','machine','seed','harvest','axe','pickaxe','scythe','inventory','store','assemble','furnace','metal','pour','cloth','basket','chop','sizzle','plate','clink','paper','miss','flower','eat','cart'];
let voices=0;
for(const cue of cues)for(const grade of [0,4]){
  let count=0;
  const check=(delay:number,duration:number,gain:number)=>{assert(delay>=0&&duration>0&&delay+duration<=.8,`${cue} length`);assert(gain>0&&gain<=.1,`${cue} gain`);count++;};
  playFarmSound({tone:(d,f,len,g,_wave,attack,end)=>{check(d,len,g);assert(f>0&&f<10000);assert(attack===undefined||attack<len);assert(end===undefined||end>0);},noise:(d,len,g,_filter,f)=>{check(d,len,g);assert(f>0&&f<10000);}},cue,grade);
  assert(count>=1&&count<=8,`${cue} voice budget`);voices+=count;
}
const view=(kind:string)=>({facilities:[{id:'f',kind,c:2,r:3}],devices:[]} as unknown as FarmView);
const effect=(tool:FarmEffect['tool']):FarmEffect=>({tool,cells:[[2,3]]});
assert.equal(farmEffectSound(effect('seed'),null,view('heavy_furnace')),'assemble');
assert.equal(farmEffectSound(effect('seed'),view('heavy_furnace'),view('heavy_furnace')),'furnace');
assert.equal(farmEffectSound(effect('harvest'),view('heavy_furnace'),view('heavy_furnace')),'metal');
assert.equal(farmEffectSound(effect('harvest'),view('heavy_furnace'),null),'assemble');
assert.equal(farmEffectSound(effect('seed'),view('soy_processor'),view('soy_processor')),'machine');
assert.equal(farmEffectSound(effect('harvest'),view('soy_processor'),view('soy_processor')),'pour');
assert.equal(farmEffectSound({tool:'harvest',cells:[[2,3]],wood:{id:'t',op:'collect'}},null,null),'pour');
assert.equal(farmEffectSound(effect('water'),null,null),'water');
assert.equal(farmEffectSound(effect('harvest'),null,null),'harvest');
console.log(`farm sound recipes: ${cues.length} cues, 2 grades, ${voices} bounded voices; confirmed material mappings passed`);
