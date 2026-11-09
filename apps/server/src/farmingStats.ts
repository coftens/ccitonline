/** Owner-only, demand-driven overview. Reads may settle time but never feed, collect, or change usable inventory. */
import type {DatabaseSync} from 'node:sqlite';
import {farmStatsSummary,farmStatsUnavailable,type FarmStatsMsg,type FarmStatsState} from '@cziu/shared';
import type {Farming} from './farming';
import type {FarmingMill} from './farmingMill';

const validRid=(rid:unknown):rid is string=>typeof rid==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(rid);
export class FarmingStats {
 constructor(private readonly db:DatabaseSync,private readonly farming:Farming,private readonly mill:FarmingMill,private readonly clock:()=>number=Date.now){}
 handle(acct:number|null,message:FarmStatsMsg,retryAfterMs=0):FarmStatsState{
  const now=this.clock(),rid=validRid(message?.rid)?message.rid:'',account=Number.isSafeInteger(acct)&&acct!==null&&acct>0?this.db.prepare('select id,bag from accounts where id=? and banned_until<=?').get(acct,now) as {id:number;bag:string}|undefined:undefined;
  if(!account)return farmStatsUnavailable(null,rid,now,'登录后才能查看自己的农事概览');
  if(!message||message.t!=='farmStats'||message.op!=='state'||!rid)return farmStatsUnavailable(account.id,rid,now,'概览请求无效，请重新打开');
  if(retryAfterMs>0)return farmStatsUnavailable(account.id,rid,now,'概览正在更新，请稍后刷新',Math.ceil(retryAfterMs));
  try{
   const source=this.farming.ownStatsSnapshot(account.id,now);if(!source)return farmStatsUnavailable(account.id,rid,now,'先到实践园领取农具，再查看农事概览');
   const mill=this.mill.state(account.id,now),raw:unknown=JSON.parse(account.bag);
   if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid inventory snapshot');
   const bag:Record<string,number>={};for(const[item,n]of Object.entries(raw))if(typeof n==='number'&&Number.isSafeInteger(n)&&n>0)bag[item]=n;
   return farmStatsSummary({...source,bag,mill},account.id,rid,now);
  }catch(error){console.warn('[farmStats] overview unavailable',error);return farmStatsUnavailable(account.id,rid,now,'农事概览暂时无法读取，请稍后再试');}
 }
}
