/** Isolated test accounts and raw materials. Never grants a bed or a magma product. */
import {randomUUID} from 'node:crypto';import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';import {resolve,join} from 'node:path';
import {FARM_AREA,FARM_XP_LEVELS,type CampusMeta,type FarmMsg} from '@cziu/shared';import {Store} from '../../apps/server/src/store';import {Game} from '../../apps/server/src/game';import {Farming} from '../../apps/server/src/farming';
const out=resolve('output/magma-client-20261109');mkdirSync(out,{recursive:true});const store=new Store(join(out,'test.db')),meta=JSON.parse(readFileSync('apps/client/public/campus/campus.json','utf8')) as CampusMeta,game=new Game(store.db,meta,join(out,'photos')),farm=new Farming(store.db,game);
const accounts=existsSync(join(out,'accounts.json'))?JSON.parse(readFileSync(join(out,'accounts.json'),'utf8')):{};
for(const label of process.argv.slice(2).length?process.argv.slice(2):['desktop','390','320']){
 if(!/^(desktop|390|320)$/.test(label))throw Error('Invalid tag');const user='magma_'+randomUUID().slice(0,8),result=store.register(user,randomUUID(),'温育'+randomUUID().slice(0,6),'');if(typeof result==='string')throw Error(result);const a=result.account.id;
 const claimed=farm.handle(a,{t:'farm',op:'claim',rid:randomUUID()} as FarmMsg,{...FARM_AREA.gate,b:null},null);if(!claimed.changed)throw Error('Claim failed');
 const bag={farm_hardwood:32,farm_stone:40,farm_iron_bar:8,farm_refined_quartz:8,forage_redmushroom:9,forage_redmushroom_gold:2,forage_purplemushroom:9,forage_purplemushroom_silver:2,farm_wood:30,farm_coal:15};
 store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(bag),a);store.db.prepare('update farm_accounts set xp=?,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(FARM_XP_LEVELS[10],a);
 accounts[label]={acct:a,token:result.token};
}
writeFileSync(join(out,'accounts.json'),JSON.stringify(accounts),'utf8');store.db.close();console.log('Prepared isolated raw-material/level/repaired-greenhouse fixtures; no finished bed or mushroom granted.');
