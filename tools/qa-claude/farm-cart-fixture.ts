/**
 * Disposable accounts for the C2 cart flow. Only ever touches the test.db in OUT, and writes accounts.json next to it.
 * Tools are claimed through the real handler; the rows of ripe crops are written straight into the test farm.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/farm-cart-fixture.ts
 */
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_AREA,FARM_CART_RULES,type CampusMeta,type FarmMsg} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game,type Pos} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),store=new Store(join(OUT,'test.db'));store.db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const now=Date.now(),game=new Game(store.db,meta,join(OUT,'photos')),farm=new Farming(store.db,game,()=>now),gate:Pos={...FARM_AREA.gate,b:null};
/** Two cabbage rows either side of the path column, an unripe plot and a ripe scythe crop at the far end. */
export const CART_LAYOUT={path:47,rows:[46,48],from:40,to:45,unripe:[46,39] as [number,number],scythe:[48,39] as [number,number]};
const plant=(acct:number,c:number,r:number,crop:string,ripe:boolean)=>store.db.prepare(
  'insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,growth_at,moist_until) values(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(acct,c,r,crop,now-3_600_000,now-3_600_000,ripe?now-1:now+3_600_000,randomUUID(),ripe?60_000:1_000,ripe?60_000:3_600_000,now-1,now+6*3_600_000);
const plans:Record<string,{harvests:number;rows:boolean}>={
  desk:{harvests:FARM_CART_RULES.unlockHarvests+2,rows:true},
  phone390:{harvests:FARM_CART_RULES.unlockHarvests,rows:true},
  phone320:{harvests:FARM_CART_RULES.unlockHarvests,rows:true},
  edge:{harvests:FARM_CART_RULES.unlockHarvests,rows:true},
  novice:{harvests:FARM_CART_RULES.unlockHarvests-3,rows:true},
  visitor:{harvests:FARM_CART_RULES.unlockHarvests,rows:false},
};
const out:Record<string,unknown>={};
for(const [tag,plan] of Object.entries(plans)){
  const user=`c2_${tag}_${randomUUID().slice(0,6)}`,pass=randomUUID();
  const r=store.register(user,pass,`推车${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  const acct=r.account.id,done=farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()} as FarmMsg,gate,null);
  if(!done.changed)throw Error(`claim failed: ${done.toast}`);
  store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);
  store.db.prepare('update farm_accounts set harvests=? where acct=?').run(plan.harvests,acct);
  store.db.prepare('update accounts set bag=? where id=?').run('{}',acct);
  if(plan.rows){
    for(const c of CART_LAYOUT.rows)for(let row=CART_LAYOUT.from;row<=CART_LAYOUT.to;row++)plant(acct,c,row,'cabbage',true);
    plant(acct,...CART_LAYOUT.unripe,'cabbage',false);plant(acct,...CART_LAYOUT.scythe,'wheat',true);
  }
  out[tag]={acct,token:r.token,user,pass};
}
writeFileSync(join(OUT,'accounts.json'),JSON.stringify(out));
store.db.close();
console.log(`${Object.keys(out).length} accounts written`);
