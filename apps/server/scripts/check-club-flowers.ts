/** 社团鲜花 (S06/C5): gifts to club booths against a real Game and database, with a controlled clock. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CLUB_FLOWER_RULES as RULES,clubFlowerDay,type CampusMeta,type ClubFlowerMsg} from '@cziu/shared';
import {Store} from '../src/store';
import {Game} from '../src/game';
import {ClubFlowers} from '../src/campusClubFlowers';

const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
const spots=new Map((meta.structures??[]).filter(s=>s.t==='club_stall'&&s.k).map(s=>[s.k!,{x:s.x,y:s.y}]));
const dir=mkdtempSync(join(tmpdir(),'cziu-club-flowers-')),store=new Store(join(dir,'test.db')),game=new Game(store.db,meta,join(dir,'photos'));
// Midday China time, so a day boundary is half a day away.
let now=Date.parse('2026-11-10T12:00:00+08:00'),sequence=0,groups=0;
const active=new Set(['club01','club02']);
const flowers=new ClubFlowers(store.db,game,spots,id=>active.has(id),()=>now);
const account=(items:Record<string,number>={})=>{
  const n=++sequence,r=store.register(`flower_${n}`,randomUUID(),`送花${n}`,'');if(typeof r==='string')throw Error(r);
  store.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(items),r.account.id);return r.account.id;
};
const bag=(acct:number)=>JSON.parse((store.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
const at=(stall:string,dx=0,dy=1.5)=>({x:spots.get(stall)!.x+dx,y:spots.get(stall)!.y+dy,b:null as unknown});
const give=(acct:number|null,stall:string,item:string,pos=at(stall),rid=`flower_check_${++sequence}`)=>flowers.handle(acct,{t:'clubFlowers',op:'give',rid,stall,item} as ClubFlowerMsg,pos);
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};

try{
  check('a flower from the bag stands at the booth with the giver\'s name; it earns nothing',()=>{
    const a=account({crop_poppy:2});store.db.prepare('update accounts set coins=5 where id=?').run(a);
    const r=give(a,'club01','crop_poppy');assert(r.accepted,r.reason);assert(r.changed);
    assert.deepEqual(r.effect,{stall:'club01',item:'crop_poppy',actor:a,from:'送花1'});
    assert.equal(bag(a).crop_poppy,1);assert.equal((store.db.prepare('select coins from accounts where id=?').get(a) as {coins:number}).coins,5);
    const s=flowers.state(a).stalls.club01;assert.deepEqual(s.flowers.map(f=>[f.item,f.from]),[['crop_poppy','送花1']]);assert.equal(s.today,1);assert(s.mine);
    assert.equal(flowers.state(null).stalls.club01.mine,false);
  });

  check('one flower per student per booth per campus day; another booth or the next day is fine',()=>{
    const a=account({crop_poppy:3,crop_sunflower_gold:1});
    assert(give(a,'club02','crop_poppy').accepted);
    assert.match(give(a,'club02','crop_sunflower_gold').reason!,/今天已经给这个社团送过花/);assert.equal(bag(a).crop_sunflower_gold,1);
    assert(give(a,'club01','crop_sunflower_gold').accepted,'another booth');
    // Just before and just after midnight China time.
    const midnight=(clubFlowerDay(now)+1)*86_400_000-RULES.dayOffsetMs;now=midnight-1000;
    assert.match(give(a,'club02','crop_poppy').reason!,/今天已经/);
    now=midnight+1000;assert(give(a,'club02','crop_poppy').accepted,'a new campus day');
    now+=2*3600_000;
  });

  check('an unclaimed booth, an unknown one, standing far off or indoors, a crop that is not a flower, no flower or no account: nothing changes',()=>{
    const a=account({crop_poppy:1,crop_cabbage:1});
    assert.match(give(a,'club05','crop_poppy').reason!,/还没有社团/);
    assert.match(give(a,'club99','crop_poppy',at('club01')).reason!,/还没有社团/);
    assert.match(give(a,'club01','crop_poppy',at('club01',0,RULES.near+1)).reason!,/走到展位跟前/);
    assert.match(give(a,'club01','crop_poppy',{...at('club01'),b:'canteen2'}).reason!,/走到展位跟前/);
    assert.match(give(a,'club01','crop_cabbage').reason!,/自己种的花/);
    assert.match(give(account(),'club01','crop_poppy').reason!,/背包里没有/);
    assert.match(give(null,'club01','crop_poppy').reason!,/登录/);
    assert.deepEqual(bag(a),{crop_poppy:1,crop_cabbage:1});
  });

  check('the same request id gives once',()=>{
    const a=account({crop_poppy:2}),rid='flower_check_same_1';
    assert(give(a,'club01','crop_poppy',at('club01'),rid).accepted);
    const again=give(a,'club01','crop_poppy',at('club01'),rid);assert(again.accepted);assert.equal(again.changed,false);
    assert.equal(bag(a).crop_poppy,1);
  });

  check('the vase shows the newest three; a flower wilts after a day, though the day\'s count stands until midnight',()=>{
    store.db.exec('delete from club_flowers');
    for(let i=0;i<5;i++){now+=60_000;assert(give(account({crop_poppy:1}),'club02','crop_poppy').accepted);}
    let s=flowers.state(null).stalls.club02;assert.equal(s.flowers.length,RULES.shown);assert.equal(s.today,5);
    assert(s.flowers[0].at>s.flowers[1].at&&s.flowers[1].at>s.flowers[2].at,'newest first');
    now+=RULES.lifeMs+1;s=flowers.state(null).stalls.club02??{flowers:[],today:0,mine:false};
    assert.equal(s.flowers.length,0,'wilted');
  });
  console.log(`ALL PASS ${groups}`);
}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
