/**
 * Disposable accounts for the 社团鲜花 flow, and one running club at booth club02 (爱影协会) in the test.db in OUT.
 * The server reads clubs at start, so restart the preview server after running this.
 *
 *   OUT=<evidence dir> node --import tsx tools/qa-claude/club-flowers-fixture.ts
 */
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {Store} from '../../apps/server/src/store';

if(!process.env.OUT)throw Error('OUT is required');
const OUT=resolve(process.env.OUT),store=new Store(join(OUT,'test.db'));store.db.exec('pragma busy_timeout=5000');
const out:Record<string,unknown>={stall:'club02'};
for(const [tag,bag] of Object.entries({leader:{},giver:{crop_poppy:2,crop_sunflower_gold:1},watcher:{}} as Record<string,Record<string,number>>)){
  const user=`c5f_${tag}_${randomUUID().slice(0,6)}`,pass=randomUUID(),r=store.register(user,pass,`送花${tag}${randomUUID().slice(0,3)}`,'');
  if(typeof r==='string')throw Error(r);
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(bag),r.account.id);
  out[tag]={acct:r.account.id,token:r.token,user,pass};
}
// Earlier runs' gifts and clubs on this booth go; one running club takes it.
store.db.exec("create table if not exists club_flowers(id integer primary key,stall text not null,acct integer not null,name text not null,item text not null,at integer not null,day integer not null)");
store.db.prepare("delete from club_flowers where stall='club02'").run();
const exists=store.db.prepare("select 1 from sqlite_master where type='table' and name='clubs'").get();
if(!exists)throw Error('start the preview server once first, so the clubs table exists');
store.db.prepare("delete from clubs where slot='club02'").run();
const now=Date.now();
store.db.prepare("insert into clubs(slot,preset,name,acct,status,at,reviewed) values('club02','photo','爱影协会',?,'active',?,?)").run((out.leader as {acct:number}).acct,now,now);
writeFileSync(join(OUT,'club-flowers.json'),JSON.stringify(out));
store.db.close();
console.log('club02 is 爱影协会; giver and watcher written');
