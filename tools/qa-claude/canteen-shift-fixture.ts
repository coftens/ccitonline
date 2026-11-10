/**
 * Disposable accounts for the C1 browser flow. Only ever touches the test.db in OUT, and writes accounts.json next to it.
 * ACCOUNTS_FILE optionally selects a separate account manifest, leaving earlier evidence intact.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/canteen-shift-fixture.ts edge leaver quota desk phone320 phone390 poor kitchen1 kitchen2
 */
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_CROPS,QUESTS_PER_DAY,canteenShiftDishes,farmCalendar,farmCropSupplyEligible} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {day} from '../../apps/server/src/game';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),store=new Store(join(OUT,'test.db'));store.db.exec('pragma busy_timeout=5000');
const now=Date.now(),season=farmCalendar(now).season;
const crops=FARM_CROPS.filter(c=>c.produceType!=='flower'&&c.foodSupply!==false&&farmCropSupplyEligible(c,season,{level:0,greenhouseOwned:false}));
const out:Record<string,unknown>={};
for(const tag of process.argv.slice(2)){
  const user=`c1_${tag}_${randomUUID().slice(0,6)}`,pass=randomUUID();
  const r=store.register(user,pass,`出餐${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  const acct=r.account.id,dishes=canteenShiftDishes(crops,0,`${day(now)}:${acct}`),bag:Record<string,number>={};
  if(!tag.includes('poor'))for(const d of dishes)for(const[id,n]of Object.entries(d.input))bag[id]=(bag[id]??0)+n;
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(bag),acct);
  // Today's quest rewards are already used up, as a real student's could be by the afternoon.
  if(tag.includes('quota'))for(let i=0;i<QUESTS_PER_DAY;i++)store.db.prepare('insert into daily_completions(acct,day,key,title,at) values(?,?,?,?,?)').run(acct,day(now),`fixture:${i}`,'夹具任务',now);
  out[tag]={acct,token:r.token,user,pass};
}
writeFileSync(join(OUT,process.env.ACCOUNTS_FILE??'accounts.json'),JSON.stringify(out));
store.db.close();
console.log(`${Object.keys(out).length} accounts written`);
