/** 拍摄库的一次性布景：常驻小动物、主角的实践园农田、拍摄用道具。游戏服读缓存，运行前先停拍摄服，跑完再启动。
 *   node --import tsx tools/promo-video/seed-world.ts      （仓库根目录；先运行过 film.ts 生成 cast.json）
 */
import {copyFileSync,existsSync,mkdirSync,readFileSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {CLUB_PRESETS,FARM_AREA,FARM_ORCHARD_RULES,farmStorageCapacity,type CampusMeta,type FarmFacilityKind} from '@cziu/shared';
import {Band} from '../../apps/server/src/band';
import {Store} from '../../apps/server/src/store';
import {Game} from '../../apps/server/src/game';
import {Farming} from '../../apps/server/src/farming';

const FILM=resolve(process.env.FILM_DIR??'output/promo-video/film');
const meta=JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')) as CampusMeta;
const store=new Store(join(FILM,'film.db'));const db=store.db;db.exec('pragma busy_timeout=5000');
// seedResidents=true：只在 animals 表为空时登记 8 只常驻动物（与隔离测试相同的夹具）
const game=new Game(db,meta,join(FILM,'photos'),true);
console.log('animals',game.animals().map(a=>`${a.id}:${a.name}`).join(' '));

const castFile=join(FILM,'cast.json');
if(existsSync(castFile)){
  const cast=JSON.parse(readFileSync(castFile,'utf8')) as Record<string,{id:number}>;
  const hero=cast.hero.id;
  // 拍摄用道具：猫零食、鱼竿鱼饵、野餐垫和沙拉
  db.prepare('update accounts set bag=? where id=?').run(JSON.stringify({cat_stick:20,cat_can:10,cat_food:20,dog_food:10,fishing_rod:1,fishing_bait:40,campus_picnic_mat:3,farm_salad:9}),hero);

  // ---- 实践园：大门（列 51）两侧整齐的作物块，后排果树，左右稻草人与箱子、蜂箱
  const farm=new Farming(db,game);
  farm.handle(hero,{t:'farm',op:'claim',rid:randomUUID()} as never,{...FARM_AREA.gate,b:null},null);
  for(const t of ['farm_plots','farm_debris','farm_devices','farm_facilities','farm_trees'])db.prepare(`delete from ${t} where owner=?`).run(hero);
  const now=Date.now();
  db.prepare('update farm_accounts set greenhouse_owned=1,greenhouse_version=1,xp=25000,harvests=40,last_simulated_at=? where acct=?').run(now,hero);
  const plant=db.prepare(`insert or replace into farm_plots(owner,c,r,crop,planted_at,watered_at,ready_at,cycle,growth_ms,growth_target_ms,growth_at,moist_until)
    values(?,?,?,?,?,?,?,?,?,?,?,?)`);
  /** ripe=1 成熟可收；小于 1 是生长到这个比例。 */
  const sow=(c:number,r:number,crop:string,ripe=1)=>{const target=ripe>=1?1000:600_000;
    plant.run(hero,c,r,crop,now-20000,now-20000,ripe>=1?now-1:now+target,`film_${c}_${r}`,Math.round(target*Math.min(1,ripe)),target,now,now+86_400_000);};
  const rows:[number,string,string,number,number][]=[
    // [行, 左块作物, 右块作物, 左成熟度, 右成熟度]
    [40,'sunflower','corn',1,1],[41,'sunflower','corn',1,1],
    [42,'tomato','pumpkin',1,1],[43,'tomato','pumpkin',1,1],
    [44,'strawberry','cauliflower',1,1],[45,'strawberry','cauliflower',.6,1],
    [46,'cabbage','tulip',1,1],[47,'cabbage','bluejazz',1,1],
  ];
  for(const [r,left,right,lr,rr] of rows){for(let c=41;c<=49;c++)sow(c,r,left,lr);for(let c=53;c<=61;c++)sow(c,r,right,rr);}
  const trees=['cherry','peach','apple','orange','apricot','pomegranate'];
  for(const [k,c] of [41,44,47,55,58,61].entries())db.prepare('insert into farm_trees(owner,id,kind,c,r,growth_ms,last_at,mature_at,fruit_count) values(?,?,?,?,?,?,?,?,3)')
    .run(hero,randomUUID(),trees[k],c,37,FARM_ORCHARD_RULES.matureMs,now,now-86_400_000);
  for(const [c,r] of [[39,43],[63,43]])db.prepare('insert into farm_devices(owner,c,r,kind,id) values(?,?,?,?,?)').run(hero,c,r,'scarecrow',randomUUID());
  for(const [c,r,kind] of [[39,40,'chest'],[63,40,'bee_house'],[39,46,'preserves_jar'],[63,46,'bee_house']] as [number,number,FarmFacilityKind][])
    db.prepare('insert into farm_facilities(owner,id,kind,c,r,slots,bee_at) values(?,?,?,?,?,?,?)').run(hero,randomUUID(),kind,c,r,JSON.stringify(Array(farmStorageCapacity(kind)).fill(null)),now);
  console.log('farm planted for hero',hero,db.prepare('select count(*) n from farm_plots where owner=?').get(hero));

  // ---- 果子乐队：老周当队长，放一首 CC0 曲子，演出时段设为全天（拍摄服专用）
  new Band(db,join(FILM,'music'));
  const song=resolve('output/promo-video/music/candidates/happy-town/happytown_0.mp3'),trackId='film-happy-town';
  mkdirSync(join(FILM,'music'),{recursive:true});copyFileSync(song,join(FILM,'music',`${trackId}.mp3`));
  db.prepare('delete from band_tracks').run();
  db.prepare('insert into band_tracks(id,title,duration,bytes,pos) values(?,?,?,?,0)').run(trackId,'Happy Town',52.8,statSync(song).size);
  db.prepare('update band_settings set captain=?,enabled=1,mode=\'repeat\',current=?,offset=0,playing=1,started=?,start_minute=0,end_minute=1439,revision=revision+1 where id=1').run(cast.zhou.id,trackId,now);

  // ---- 二食堂东门 20 个社团招新展位全部摆满（社长用演员账号）
  db.prepare("delete from clubs where slot like 'club%'").run();
  const presets=['photo','baking','robot','heritage','dancesport','chess','taekwondo','qipao','bamboo','space',
    'electronics','reader','aerobics','craft','literature','debate','festival','dubbing','maker','english'];
  const owners=Object.values(cast).map(c=>c.id);
  for(const [i,id] of presets.entries()){
    const p=CLUB_PRESETS.find(x=>x.id===id)!;
    db.prepare("insert into clubs(slot,preset,name,color,motto,acct,status,at,reviewed) values(?,?,?,?,?,?,'active',?,?)")
      .run(`club${String(i+1).padStart(2,'0')}`,p.id,p.name,i%8,'欢迎加入',owners[i%owners.length],now,now);
  }
  console.log('band captain',cast.zhou.id,'clubs',db.prepare("select count(*) n from clubs where status='active'").get());
}
store.db.close();
