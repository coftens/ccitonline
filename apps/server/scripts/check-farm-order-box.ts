/** Order box: isolated SQLite, controlled dates, disposable accounts; never touches a preview or player database. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FARM_AREA,FARM_DAY_MS,FARM_DELIVERY_POINTS,FARM_EPOCH,FARM_ORDER_BOX_MAX_PICKS,QUESTS_PER_DAY,farmCropVariants,farmIngredientCount,farmInputPlan,farmOrderDepositPlan,farmOrderMerge,farmOrderQualityBonus,farmProfessionBonus,farmQualityItem,type CampusMeta,type FarmMsg,type FarmOrder} from '@cziu/shared';
import {Store} from '../src/store';
import {Game,type Pos} from '../src/game';
import {Farming} from '../src/farming';

const dir=mkdtempSync(join(tmpdir(),'cziu-order-box-')),file=join(dir,'test.db');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,join(dir,'photos')),now=FARM_EPOCH+3_600_000,farm=new Farming(store.db,game,()=>now),sequence=0,groups=0;
const gate:Pos={...FARM_AREA.gate,b:null};
const nextRid=()=>`order_box_${++sequence}`;
const send=(acct:number,op:string,fields:Record<string,unknown>,pos:Pos,rid=nextRid())=>farm.handle(acct,{t:'farm',op,rid,...fields} as FarmMsg,pos,null);
const counter=(order:FarmOrder):Pos=>{const p=FARM_DELIVERY_POINTS.find(q=>q.place===order.place)!;return{x:p.x,y:p.y,b:null};};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const wallet=(acct:number)=>store.db.prepare('select coins,rep,quest_total from accounts where id=?').get(acct) as {coins:number;rep:number;quest_total:number};
const account=()=>{
  const n=++sequence,result=store.register(`order_box_${n}`,randomUUID(),`订单箱${n}`,'');if(typeof result==='string')throw Error(result);
  const acct=result.account.id;assert(send(acct,'claim',{},gate).changed);store.db.prepare('delete from farm_debris where owner=?').run(acct);store.db.prepare('delete from farm_plots where owner=?').run(acct);
  store.db.prepare('update accounts set bag=? where id=?').run('{}',acct);return acct;
};
/** The two-ingredient offer, so a box can sit part full on one side and empty on the other. */
const take=(acct:number,tpl='staples')=>{const offer=farm.orders(acct).offers.find(o=>o.tpl===tpl)!;assert(offer,`no ${tpl} offer`);assert(send(acct,'order-accept',{id:offer.id},gate).changed);return farm.orders(acct).active.find(o=>o.id===offer.id)!;};
const live=(acct:number,id:string)=>farm.orders(acct).active.find(o=>o.id===id);
const box=(acct:number,id:string)=>live(acct,id)?.box??{};
const status=(acct:number,id:string)=>(store.db.prepare('select status from farm_orders where acct=? and id=?').get(acct,id) as {status:string}).status;
const parts=(order:FarmOrder)=>Object.entries(order.input) as [string,number][];
const fillDay=(acct:number)=>{for(let i=0;i<QUESTS_PER_DAY;i++)assert(game.claimDailyCompletion(acct,`fixture:${randomUUID()}`,'夹具',now));};
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};

try{
  check('an order accepted before any box existed has none and still delivers in one go',()=>{
    const acct=account(),order=take(acct);assert(!('box'in order));
    for(const[item,n]of parts(order))game.give(acct,item,n);
    const before=wallet(acct);assert(send(acct,'order-deliver',{id:order.id},counter(order)).changed);
    assert.equal(status(acct,order.id),'done');assert.equal(wallet(acct).coins,before.coins+order.coins);
    for(const[item]of parts(order))assert.equal(bag(acct)[item]??0,0);
  });
  check('a partial deposit moves only what the bag has and pays nothing yet',()=>{
    const acct=account(),order=take(acct),[[a,na],[b]]=parts(order),before=wallet(acct);game.give(acct,a,na-1);
    const r=send(acct,'order-deposit',{id:order.id},counter(order));assert(r.changed);assert.match(r.toast!,/已存入.*还差/);
    assert.equal(bag(acct)[a]??0,0);assert.deepEqual(box(acct,order.id),{[a]:na-1});
    assert.equal(status(acct,order.id),'active');assert.deepEqual(wallet(acct),before);assert.equal(farm.orders(acct).completedToday,0);
    assert.equal(farmIngredientCount(box(acct,order.id),b),0);
  });
  check('a top-up takes only what is still missing and the surplus stays in the bag',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order);game.give(acct,a,1);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    game.give(acct,a,na+5);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    assert.equal(box(acct,order.id)[a],na);assert.equal(bag(acct)[a],6);
  });
  check('the last deposit settles inside the same request and empties the box',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);game.give(acct,a,na);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    const before=wallet(acct);game.give(acct,b,nb);const r=send(acct,'order-deposit',{id:order.id},counter(order));
    assert.match(r.toast!,/已交付/);assert.equal(status(acct,order.id),'done');assert(!live(acct,order.id));
    const after=wallet(acct);assert.equal(after.coins,before.coins+order.coins);assert(after.rep>before.rep);assert.equal(after.quest_total,before.quest_total+1);assert.equal(farm.orders(acct).completedToday,1);
    assert.equal((store.db.prepare('select count(*) n from farm_order_boxes where acct=?').get(acct) as {n:number}).n,0);
  });
  check('the default plan stores low to high and the reward equals the preview for the qualities actually stored',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order),[plain,silver,gold]=farmCropVariants(a);
    game.give(acct,gold,1);game.give(acct,silver,1);game.give(acct,plain,na-1);for(const v of [b])game.give(acct,v,nb);
    const plan=farmOrderDepositPlan(bag(acct),order.input,{}),preview=farmOrderQualityBonus(plan);
    assert.equal(plan[gold]??0,0,'the gold one is kept back');
    const before=wallet(acct);assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);
    assert.equal(wallet(acct).coins,before.coins+order.coins+preview);assert.equal(bag(acct)[gold],1);
    assert.equal(preview,farmInputPlan({[plain]:na-1,[silver]:1,[b]:nb},order.input)!.qualityBonus);
  });
  check('a hand-picked quality stores exactly that item and its bonus is paid across separate deposits',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order),gold=farmQualityItem(a,'gold'),iridium=farmQualityItem(b,'iridium');
    game.give(acct,gold,na);game.give(acct,a,9);game.give(acct,iridium,nb);
    for(let i=0;i<na;i++)assert(send(acct,'order-deposit',{id:order.id,items:{[gold]:1}},counter(order)).changed);
    assert.equal(box(acct,order.id)[gold],na);assert.equal(bag(acct)[a],9);
    const before=wallet(acct);assert.match(send(acct,'order-deposit',{id:order.id,items:{[iridium]:nb}},counter(order)).toast!,/品质加价/);
    assert.equal(wallet(acct).coins,before.coins+order.coins+farmOrderQualityBonus({[gold]:na,[iridium]:nb}));
  });
  check('bad picks are refused with a reason and change nothing',()=>{
    const acct=account(),order=take(acct),[[a,na],[b]]=parts(order);game.give(acct,a,na+3);game.give(acct,b,1);
    const before=bag(acct),coins=wallet(acct),wide=Object.fromEntries(Array.from({length:FARM_ORDER_BOX_MAX_PICKS+1},(_,i)=>[`x${i}`,1]));
    for(const items of [{},{crop_nope:1},{farm_wood:1},{[a]:0},{[a]:-1},{[a]:1.5},{[a]:'2'},{[a]:na+1},{[b]:2},[],'all',null,wide,JSON.parse('{"__proto__":1}')]){
      const r=send(acct,'order-deposit',{id:order.id,items},counter(order));assert(!r.changed,JSON.stringify(items));assert(r.toast);
    }
    assert.deepEqual(bag(acct),before);assert.deepEqual(box(acct,order.id),{});assert.deepEqual(wallet(acct),coins);
    assert.match(send(acct,'order-deposit',{id:order.id,items:{[b]:2}},counter(order)).toast!,/没有这么多/,'the reason is the bag, not a generic failure');
  });
  check('a deposit with nothing usable says so and leaves what is already stored',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order);
    const empty=send(acct,'order-deposit',{id:order.id},counter(order));assert(!empty.changed);assert.match(empty.toast!,/背包里没有/);
    game.give(acct,a,na);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    const rest=send(acct,'order-deposit',{id:order.id},counter(order));assert(!rest.changed);assert.match(rest.toast!,/已存的还在箱里/);assert.deepEqual(box(acct,order.id),{[a]:na});
  });
  check('a pick above what the box still lacks is refused even when the bag has plenty',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order);game.give(acct,a,na+3);assert(send(acct,'order-deposit',{id:order.id,items:{[a]:na-1}},counter(order)).changed);
    assert(!send(acct,'order-deposit',{id:order.id,items:{[a]:2}},counter(order)).changed);
    assert.equal(box(acct,order.id)[a],na-1);assert.equal(bag(acct)[a],4);
  });
  check('withdrawing returns each quality exactly, keeps the order and cannot be repeated',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order),gold=farmQualityItem(a,'gold');game.give(acct,gold,1);game.give(acct,a,na-2);
    const start=bag(acct);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    assert(send(acct,'order-withdraw',{id:order.id},counter(order)).changed);assert.deepEqual(bag(acct),start);assert.equal(status(acct,order.id),'active');assert.deepEqual(box(acct,order.id),{});
    const again=send(acct,'order-withdraw',{id:order.id},counter(order));assert(!again.changed);assert.match(again.toast!,/还没有存料/);assert.deepEqual(bag(acct),start);
  });
  check('cancelling refunds each quality from anywhere, once, and the order does not come back today',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order),gold=farmQualityItem(a,'gold');game.give(acct,gold,1);game.give(acct,a,na-2);
    const start=bag(acct);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    assert.match(send(acct,'order-cancel',{id:order.id},gate).toast!,/退回/);assert.deepEqual(bag(acct),start);assert.equal(status(acct,order.id),'cancelled');
    assert(!send(acct,'order-cancel',{id:order.id},gate).changed);assert(!send(acct,'order-withdraw',{id:order.id},counter(order)).changed);assert.deepEqual(bag(acct),start);
    assert(!farm.orders(acct).offers.some(o=>o.id===order.id));
  });
  check('cancelling an order with an empty box keeps the old message and touches nothing',()=>{
    const acct=account(),order=take(acct),[[a]]=parts(order);game.give(acct,a,1);const start=bag(acct);
    assert.match(send(acct,'order-cancel',{id:order.id},gate).toast!,/仍在背包/);assert.deepEqual(bag(acct),start);
  });
  check('deposit, withdraw and deliver are refused away from the counter and at the wrong canteen',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order);game.give(acct,a,na);
    const other=FARM_DELIVERY_POINTS.find(p=>p.place!==order.place)!,start=bag(acct);
    for(const pos of [gate,{x:other.x,y:other.y,b:null}])for(const op of ['order-deposit','order-withdraw','order-deliver']){const r=send(acct,op,{id:order.id},pos);assert(!r.changed,op);assert.match(r.toast!,/采购台/);}
    assert.deepEqual(bag(acct),start);assert.deepEqual(box(acct,order.id),{});
    const here=counter(order);assert(send(acct,'order-deposit',{id:order.id},{...here,y:here.y+3.9}).changed,'4 m is still at the counter');
  });
  check('repeating a request id repeats nothing, including deposit, withdraw and the settling deposit',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order),at=counter(order);game.give(acct,a,na+4);
    const first=nextRid();assert(send(acct,'order-deposit',{id:order.id,items:{[a]:1}},at,first).changed);
    assert(!send(acct,'order-deposit',{id:order.id,items:{[a]:1}},at,first).changed);assert.equal(box(acct,order.id)[a],1);
    const back=nextRid();assert(send(acct,'order-withdraw',{id:order.id},at,back).changed);const held=bag(acct);
    assert(send(acct,'order-deposit',{id:order.id,items:{[a]:1}},at).changed);assert(!send(acct,'order-withdraw',{id:order.id},at,back).changed);
    assert.equal(box(acct,order.id)[a],1);assert.equal(bag(acct)[a],held[a]-1);
    game.give(acct,b,nb);const last=nextRid();assert.match(send(acct,'order-deposit',{id:order.id},at,last).toast!,/已交付/);
    const paid=wallet(acct);assert(!send(acct,'order-deposit',{id:order.id},at,last).changed);assert(!send(acct,'order-deposit',{id:order.id},at).changed);assert.deepEqual(wallet(acct),paid);
  });
  check('the box and the order stay put across days and finishing counts on the day it finishes',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);game.give(acct,a,na);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    now+=FARM_DAY_MS*2;
    assert.deepEqual(box(acct,order.id),{[a]:na});assert.deepEqual(bag(acct)[a]??0,0);assert.equal(farm.orders(acct).active.length,1);
    assert(farm.orders(acct).offers.every(o=>o.id!==order.id));
    game.give(acct,b,nb);assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);assert.equal(farm.orders(acct).completedToday,1);
  });
  check('with the day quota full a deposit is kept, a full box waits, and the next day settles exactly once',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);fillDay(acct);game.give(acct,a,na);
    assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);assert.deepEqual(box(acct,order.id),{[a]:na});
    game.give(acct,b,nb);const before=wallet(acct),r=send(acct,'order-deposit',{id:order.id},counter(order));
    assert(r.changed);assert.match(r.toast!,/明天/);assert.deepEqual(wallet(acct),before);assert.equal(status(acct,order.id),'active');assert.equal(box(acct,order.id)[b],nb);
    const idle=send(acct,'order-deposit',{id:order.id},counter(order));assert(!idle.changed,'nothing moved and nothing paid');assert.match(idle.toast!,/明天/);
    now+=FARM_DAY_MS;assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);
    assert.equal(wallet(acct).coins,before.coins+order.coins);assert.equal(farm.orders(acct).completedToday,1);
    assert(!send(acct,'order-deposit',{id:order.id},counter(order)).changed);assert.equal(wallet(acct).coins,before.coins+order.coins);
  });
  check('a full box waiting on the quota can still be withdrawn or cancelled with everything returned',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);fillDay(acct);game.give(acct,a,na);game.give(acct,b,nb);const start=bag(acct);
    assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);assert(send(acct,'order-withdraw',{id:order.id},counter(order)).changed);assert.deepEqual(bag(acct),start);
    assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);assert(send(acct,'order-cancel',{id:order.id},gate).changed);assert.deepEqual(bag(acct),start);
  });
  check('a settled order refuses every box operation and refunds nothing',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);game.give(acct,a,na);game.give(acct,b,nb);
    assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);game.give(acct,a,1);
    const held=bag(acct),paid=wallet(acct);
    for(const op of ['order-deposit','order-withdraw','order-cancel','order-deliver']){const r=send(acct,op,{id:order.id},counter(order));assert(!r.changed,op);assert.match(r.toast!,/不在进行中/);}
    assert.deepEqual(bag(acct),held);assert.deepEqual(wallet(acct),paid);assert.equal(status(acct,order.id),'done');
  });
  check('deliver counts the box, takes only the rest and leaves everything alone when short or over quota',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);game.give(acct,a,na);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    const short=send(acct,'order-deliver',{id:order.id},counter(order));assert(!short.changed);assert.match(short.toast!,/没有备齐/);assert.deepEqual(box(acct,order.id),{[a]:na});
    game.give(acct,b,nb+2);const before=wallet(acct);fillDay(acct);
    const full=send(acct,'order-deliver',{id:order.id},counter(order));assert(!full.changed);assert.match(full.toast!,/奖励已领完/);assert.equal(bag(acct)[b],nb+2);assert.deepEqual(box(acct,order.id),{[a]:na});
    now+=FARM_DAY_MS;assert.match(send(acct,'order-deliver',{id:order.id},counter(order)).toast!,/已交付/);
    assert.equal(bag(acct)[b],2);assert.equal(wallet(acct).coins,before.coins+order.coins);
  });
  check('two accounts holding the same order id keep separate boxes',()=>{
    const one=account(),two=account(),order=take(one),same=take(two),[[a,na]]=parts(order);assert.equal(order.id,same.id);
    game.give(one,a,na);game.give(two,a,1);assert(send(one,'order-deposit',{id:order.id},counter(order)).changed);assert(send(two,'order-deposit',{id:order.id},counter(order)).changed);
    assert.equal(box(one,order.id)[a],na);assert.equal(box(two,order.id)[a],1);
    assert(send(two,'order-withdraw',{id:order.id},counter(order)).changed);assert.equal(box(one,order.id)[a],na);assert.equal(bag(two)[a],1);assert.equal(bag(one)[a]??0,0);
  });
  check('an order that is not your own cannot be deposited into or withdrawn',()=>{
    const owner=account(),stranger=account(),order=take(owner),[[a,na]]=parts(order);game.give(owner,a,na);game.give(stranger,a,na);assert(send(owner,'order-deposit',{id:order.id},counter(order)).changed);
    for(const op of ['order-deposit','order-withdraw','order-cancel'])assert(!send(stranger,op,{id:order.id},counter(order)).changed,op);
    assert.equal(bag(stranger)[a],na);assert.equal(box(owner,order.id)[a],na);
  });
  check('any-honey orders accept every honey variant and pay normally',()=>{
    const acct=account();store.db.prepare('insert into farm_orders(acct,id,tpl,json,accepted_at,status) values(?,?,?,?,?,?)').run(acct,'honey-test','tea',JSON.stringify({id:'honey-test',tpl:'tea',title:'社团蜂蜜备餐',input:{farm_honey:2},coins:24,rep:2,place:'canteen1',status:'active'}),now,'active');
    const order=live(acct,'honey-test')!;game.give(acct,'farm_honey',1);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);assert.equal(box(acct,order.id).farm_honey,1);
    const before=wallet(acct);game.give(acct,'farm_honey',1);assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);assert.equal(wallet(acct).coins,before.coins+24);
  });
  check('the producer bonus uses the level at settlement, the same formula as a full delivery',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);store.db.prepare('update farm_accounts set profession=?,xp=? where acct=?').run('producer',100000,acct);
    game.give(acct,a,na);game.give(acct,b,nb);const bonus=farmProfessionBonus('producer',farm.personal(acct).level??0,order.coins),before=wallet(acct);
    assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);assert.equal(wallet(acct).coins,before.coins+order.coins+bonus);
  });
  check('a failure while settling rolls the whole request back, including the box and the request id',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);game.give(acct,a,na);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    game.give(acct,b,nb);const held=bag(acct),paid=wallet(acct),real=game.addRep,rid=nextRid();
    game.addRep=(()=>{throw Error('injected');}) as typeof game.addRep;
    const warn=console.warn;console.warn=()=>{};
    try{assert.match(send(acct,'order-deposit',{id:order.id},counter(order),rid).toast!,/未完成/);}finally{game.addRep=real;console.warn=warn;}
    assert.deepEqual(bag(acct),held);assert.deepEqual(box(acct,order.id),{[a]:na});assert.deepEqual(wallet(acct),paid);assert.equal(status(acct,order.id),'active');assert.equal(farm.orders(acct).completedToday,0);
    assert.match(send(acct,'order-deposit',{id:order.id},counter(order),rid).toast!,/已交付/,'the same request can run again');
  });
  check('a bag that changed under the plan rolls the deposit back',()=>{
    const acct=account(),order=take(acct),[[a,na]]=parts(order);game.give(acct,a,na);const held=bag(acct),real=game.take;
    game.take=(()=>false) as typeof game.take;const warn=console.warn;console.warn=()=>{};
    try{assert(!send(acct,'order-deposit',{id:order.id},counter(order)).changed);}finally{game.take=real;console.warn=warn;}
    assert.deepEqual(bag(acct),held);assert.deepEqual(box(acct,order.id),{});
  });
  check('a box survives closing and reopening the database',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order),gold=farmQualityItem(a,'gold');game.give(acct,gold,1);game.give(acct,a,na-2);assert(send(acct,'order-deposit',{id:order.id},counter(order)).changed);
    const kept=box(acct,order.id);store.db.close();store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));farm=new Farming(store.db,game,()=>now);
    assert.deepEqual(box(acct,order.id),kept);
    game.give(acct,a,1);game.give(acct,b,nb);const before=wallet(acct);assert.match(send(acct,'order-deposit',{id:order.id},counter(order)).toast!,/已交付/);
    assert.equal(wallet(acct).coins,before.coins+order.coins+farmOrderQualityBonus(farmOrderMerge(kept,{[a]:1})));
  });
  check('a save from before this feature gains the table on open and its accepted order keeps working',()=>{
    const acct=account(),order=take(acct),[[a,na],[b,nb]]=parts(order);store.db.exec('drop table farm_order_boxes');store.db.close();
    store=new Store(file);game=new Game(store.db,meta,join(dir,'photos'));assert(!store.db.prepare("select 1 from sqlite_master where name='farm_order_boxes'").get());
    farm=new Farming(store.db,game,()=>now);assert(store.db.prepare("select 1 from sqlite_master where name='farm_order_boxes'").get());
    assert.equal(status(acct,order.id),'active');assert.deepEqual(box(acct,order.id),{});
    game.give(acct,a,na);game.give(acct,b,nb);const before=wallet(acct);assert.match(send(acct,'order-deliver',{id:order.id},counter(order)).toast!,/已交付/);assert.equal(wallet(acct).coins,before.coins+order.coins);
  });
  check('an account that never claimed tools is refused before it can touch a box',()=>{
    const n=++sequence,result=store.register(`order_box_${n}`,randomUUID(),`订单箱${n}`,'');if(typeof result==='string')throw Error(result);
    const acct=result.account.id,at:Pos={...FARM_DELIVERY_POINTS[0],b:null};
    for(const op of ['order-deposit','order-withdraw','order-deliver','order-cancel'])assert.match(send(acct,op,{id:'x'},at).toast!,/领取农具/);
    assert.equal((store.db.prepare('select count(*) n from farm_order_boxes where acct=?').get(acct) as {n:number}).n,0);
  });
  check('items are conserved through a long random mix of every operation',()=>{
    let seed=20261109;const random=(n:number)=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
    const acct=account(),order=take(acct),[[a],[b]]=parts(order),variants=[...farmCropVariants(a).slice(0,3),...farmCropVariants(b).slice(0,3)],total:Record<string,number>={};
    for(const id of variants){game.give(acct,id,50);total[id]=50;}
    let settled=false;const at=counter(order);
    const sum=(id:string)=>(bag(acct)[id]??0)+(box(acct,order.id)[id]??0);
    for(let i=0;i<300&&!settled;i++){
      const roll=random(10),pick=variants[random(variants.length)];
      // Never fill the box completely: this group is about conservation while it stays open.
      if(roll<6){const left=Object.values(order.input).reduce((n,v)=>n+v,0)-Object.values(box(acct,order.id)).reduce((n,v)=>n+v,0);if(left>1)send(acct,'order-deposit',{id:order.id,items:{[pick]:1}},at);}
      else if(roll<8)send(acct,'order-withdraw',{id:order.id},at);
      else send(acct,'order-deposit',{id:order.id,items:{[pick]:random(4)}},gate);
      for(const id of variants)assert.equal(sum(id),total[id],`${id} at step ${i}`);
      settled=status(acct,order.id)!=='active';
    }
    assert(!settled);
  });
  console.log(`${groups} order box groups passed`);
}finally{
  store.db.close();rmSync(dir,{recursive:true,force:true});
}
