/**
 * Disposable accounts for the C3 browser flow. Only ever touches the test.db in OUT, and writes accounts.json next to it.
 * Tools are claimed through the real handler; bags hold exactly what each flow cooks.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/farm-cooking-fixture.ts
 */
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_AREA,FARM_XP_LEVELS,farmMushroomQualityItems,farmCookInput,farmCookRecipe,type CampusMeta,type FarmMsg} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game,type Pos} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';
import {FarmCooking} from '../../apps/server/src/farmCooking';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),dbName=process.env.DB_NAME??'test.db';if(!/^[a-zA-Z0-9_-]+\.db$/.test(dbName))throw Error('DB_NAME must name a database inside OUT');
const store=new Store(join(OUT,dbName));store.db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const now=Date.now(),game=new Game(store.db,meta,join(OUT,'photos')),farm=new Farming(store.db,game,()=>now),gate:Pos={...FARM_AREA.gate,b:null};
new FarmCooking(store.db,game,()=>now);
const RICE=farmCookRecipe('pineapple_rice')!,SALAD=farmCookRecipe('salad')!;
const stock=(...parts:[typeof RICE,number][])=>{const bag:Record<string,number>={};for(const[r,n]of parts)for(const[id,c]of Object.entries(farmCookInput(r,n)))bag[id]=(bag[id]??0)+c;return bag;};
/** What each flow cooks, and the salad rounds already behind it (three unlock ×3). */
const plans:Record<string,{bag:Record<string,number>;salad:number;level10?:boolean}>={
  desk:{bag:stock([RICE,3],[SALAD,5]),salad:3},
  phone390:{bag:stock([RICE,3]),salad:0},
  phone320:{bag:stock([RICE,3]),salad:0},
  edge:{bag:stock([RICE,2],[SALAD,6]),salad:0},
  night:{bag:stock([SALAD,1]),salad:0},
  other:{bag:{},salad:0},
  joystick390:{bag:stock([RICE,1]),salad:0},
  joystick320:{bag:stock([RICE,1]),salad:0},
};
for(const tag of ['catalogue','catalogue390','catalogue320']){
  const bag=stock(...(['truffle_potato','truffle_rice','truffle_toast','mystic_sweet_bread','purple_mushroom_rice','fiddlehead_garlic','fried_mushroom'] as const).map(id=>[farmCookRecipe(id)!,id==='truffle_potato'||id==='mystic_sweet_bread'?2:1] as [typeof RICE,number]));
  const plain='forage_commonmushroom',gold=farmMushroomQualityItems(plain)[2];bag[gold]=bag[plain];delete bag[plain];plans[tag]={bag,salad:0,level10:true};
}
const out:Record<string,unknown>=process.argv[2]&&existsSync(join(OUT,'accounts.json'))?JSON.parse(readFileSync(join(OUT,'accounts.json'),'utf8')):{};
if(process.argv[2]&&!Object.hasOwn(plans,process.argv[2]))throw Error('Unknown fixture tag');
let created=0;for(const [tag,plan] of Object.entries(plans).filter(([tag])=>!process.argv[2]||tag===process.argv[2])){
  const user=`c3_${tag.slice(0,8)}_${randomUUID().slice(0,6)}`,pass=randomUUID();
  const r=store.register(user,pass,`上灶${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  const acct=r.account.id,done=farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()} as FarmMsg,gate,null);
  if(!done.changed)throw Error(`claim failed: ${done.toast}`);
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(plan.bag),acct);
  if(plan.level10)store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS.at(-1)!,acct);
  if(plan.salad)store.db.prepare('insert into farm_cook_mastery(acct,recipe,rounds) values(?,?,?)').run(acct,SALAD.id,plan.salad);
  out[tag]={acct,token:r.token,user,pass,bag:plan.bag};
  created++;
}
writeFileSync(join(OUT,'accounts.json'),JSON.stringify(out));
store.db.close();
console.log(`${created} accounts prepared; existing fixture entries retained`);
