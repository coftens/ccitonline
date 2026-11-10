/**
 * Disposable accounts for the C7 browser flow. Only ever touches the test.db in OUT, and writes accounts.json next to it.
 * Tools are claimed through the real handler; the order itself is left for the flow to accept.
 * ACCOUNTS_FILE optionally selects a separate account manifest, leaving earlier evidence intact.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/farm-order-box-fixture.ts desk phone390 phone320 poor night edge quota other pair390 pair320
 */
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {FARM_AREA,QUESTS_PER_DAY,farmQualityItem,type CampusMeta,type FarmMsg,type FarmOrder} from '@cziu/shared';
import {Store} from '../../apps/server/src/store';
import {Game,day,type Pos} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),store=new Store(join(OUT,'test.db'));store.db.exec('pragma busy_timeout=5000');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const now=Date.now(),game=new Game(store.db,meta,join(OUT,'photos')),farm=new Farming(store.db,game,()=>now),gate:Pos={...FARM_AREA.gate,b:null};
const twoCrops=(o:FarmOrder)=>Object.keys(o.input).length===2&&Object.keys(o.input).every(id=>id.startsWith('crop_'));
const out:Record<string,unknown>={};
for(const tag of process.argv.slice(2)){
  const user=`c7_${tag}_${randomUUID().slice(0,6)}`,pass=randomUUID();
  const r=store.register(user,pass,`订单${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  const acct=r.account.id,done=farm.handle(acct,{t:'farm',op:'claim',rid:randomUUID()} as FarmMsg,gate,null);
  if(!done.changed)throw Error(`claim failed: ${done.toast}`);
  const offers=farm.orders(acct).offers,order=offers.find(twoCrops);
  if(!order)throw Error(`no two-crop offer for ${tag}: ${offers.map(o=>o.tpl).join()}`);
  const [[a,na],[b,nb]]=Object.entries(order.input) as [string,number][],bag:Record<string,number>={};
  if(tag.includes('poor'))bag[a]=1;
  else if(tag!=='other'){bag[a]=na-2;bag[farmQualityItem(a,'silver')]=1;bag[farmQualityItem(a,'gold')]=1;bag[b]=nb;}
  // Two orders at one counter: enough for both, whatever else is on offer there.
  const partner=tag.startsWith('pair')?offers.find(o=>o.id!==order.id&&o.place===order.place):undefined;
  const pairs=tag.startsWith('pair')&&!partner?offers.filter(o=>offers.some(q=>q.id!==o.id&&q.place===o.place)).slice(0,2):partner?[order,partner]:[];
  for(const o of pairs)for(const[id,n]of Object.entries(o.input))bag[id]=Math.max(bag[id]??0,0)+n;
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(bag),acct);
  // Today's quest rewards are already used up, as a real student's could be by the afternoon.
  if(tag.includes('quota'))for(let i=0;i<QUESTS_PER_DAY;i++)store.db.prepare('insert into daily_completions(acct,day,key,title,at) values(?,?,?,?,?)').run(acct,day(now),`fixture:${i}`,'夹具任务',now);
  out[tag]={acct,token:r.token,user,pass,order,bag,pair:pairs,offers:offers.map(o=>({id:o.id,tpl:o.tpl,place:o.place,input:o.input}))};
}
writeFileSync(join(OUT,process.env.ACCOUNTS_FILE??'accounts.json'),JSON.stringify(out));
store.db.close();
console.log(`${Object.keys(out).length} accounts written`);
