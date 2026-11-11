import {FarmingFurnace} from './farmingFurnace';
import {FarmingByproducts} from './farmingByproducts';
import {farmIsByproductFacility} from '@cziu/shared';
import type {FarmBlessingJob} from '@cziu/shared';
import {FarmingMagmaBeds} from './farmingMagmaBeds';
/** Placed storage and one-batch processing. Farming wraps every mutation in its request transaction. */
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { FARM_STACK_MAX,FARM_FACILITIES,FARM_PROFESSIONS,FARM_CROP_BY_ID,FARM_BEE_RULES,ITEM_BY_ID,farmIsResourceFacility,farmResourcePlacementProblem,
  farmInputPlan,farmProcessingMultiplier,farmMachineInputPlan,farmLevel,farmIsChest,farmIsMachine,farmStorageCapacity,farmCellSpace,
  type FarmFacility,type FarmFacilityKind,type FarmProgressionMsg,type FarmStack,type FarmProductionJob,type FarmProfession,type FarmPlot,type FarmMachineInputPlan,type FarmFlowerSource } from '@cziu/shared';
import type { Game } from './game';
import type { FarmRow } from './farmingSimulation';
import type { FarmResult } from './farming';
import { FarmingBees,type BeeRow } from './farmingBees';
import {FarmingResources} from './farmingResources';
import {FarmingMushrooms} from './farmingMushrooms';
import {initializeChestInventory,chestInventorySlots,type InventoryChestRow} from './inventoryData';

interface FacilityRow extends BeeRow,InventoryChestRow {job:string|null}
export class FarmingProduction {
  blessingEligible:(owner:number)=>boolean=()=>false;
  machineBlessing:(owner:number,at:number)=>FarmBlessingJob|undefined=()=>undefined;
  harvesterInitialize:(owner:number,id:string,now:number)=>void=()=>{throw Error('Harvester initialization not connected');};
  potFlowers:(owner:number,now:number)=>FarmFlowerSource[]=()=>[];
  private readonly bees:FarmingBees;
  truffleQualify:(owner:number)=>void=()=>{};
  truffleHasQualification:(owner:number)=>boolean=()=>false;
  readonly resources:FarmingResources;
  readonly mushrooms:FarmingMushrooms;
  readonly magmaBeds:FarmingMagmaBeds;
  readonly byproducts:FarmingByproducts;
  readonly furnace:FarmingFurnace;
  furnaceEligible:(owner:number)=>boolean=()=>false;
  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now,private readonly cleanText:(text:string)=>string=text=>text){
    db.exec(`create table if not exists farm_facilities(owner integer not null,id text not null unique,kind text not null,c integer not null,r integer not null,slots text not null default '[]',job text,primary key(owner,c,r))`);
    if(!(db.prepare('pragma table_info(farm_facilities)').all() as {name:string}[]).some(c=>c.name==='name'))db.exec("alter table farm_facilities add column name text not null default ''");
    initializeChestInventory(db);
    this.bees=new FarmingBees(db);this.byproducts=new FarmingByproducts(db,game,clock);this.furnace=new FarmingFurnace(db,game,clock);
    this.resources=new FarmingResources(db,game,clock);this.mushrooms=new FarmingMushrooms(db,game,clock);this.magmaBeds=new FarmingMagmaBeds(db,game,clock);
  }
  at(owner:number,c:number,r:number):FacilityRow|undefined{return this.db.prepare("select * from farm_facilities where owner=? and ((c=? and r=?) or (kind='truffle_shelter' and ? between c and c+1 and ? between r and r+1) or (kind='harvester_hut' and ? between c and c+2 and ? between r and r+1))").get(owner,c,r,c,r,c,r) as FacilityRow|undefined;}
  private atShelter(owner:number){return !!this.db.prepare("select 1 from farm_facilities where owner=? and kind='truffle_shelter'").get(owner);}
  list(owner:number,privateContents=false,now=this.clock(),flowerSources?:{plots:FarmPlot[];pots:FarmFlowerSource[]}):FarmFacility[]{
    const rows=this.db.prepare('select * from farm_facilities where owner=? order by r,c').all(owner) as unknown as FacilityRow[];
    const hasBees=rows.some(r=>r.kind==='bee_house'),flowers=hasBees?flowerSources?.plots??this.flowerPlots(owner):[],pots=hasBees?flowerSources?.pots??this.potFlowers(owner,now):[];
    return rows.map(r=>({id:r.id,kind:r.kind,c:r.c,r:r.r,...(farmIsChest(r.kind)?{name:r.name,chestColor:r.chest_color}:{}),
      ...(r.kind==='heavy_furnace'?privateContents?{furnace:this.furnace.state(r,now)}:{furnaceAppearance:{status:this.furnace.state(r,now).status}}:farmIsByproductFacility(r.kind)?privateContents?{byproduct:this.byproducts.state(r,now)}:{byproductAppearance:{status:this.byproducts.state(r,now).status}}:r.kind==='magma_bed'?privateContents?{magmaBed:this.magmaBeds.state(r,now)}:{magmaBedAppearance:{status:this.magmaBeds.state(r,now).status}}:r.kind==='mushroom_log'?privateContents?{mushroomLog:this.mushrooms.state(r,now)}:{mushroomLogAppearance:{status:this.mushrooms.state(r,now).status}}:farmIsResourceFacility(r.kind)?privateContents?{resource:this.resources.state(r,now)}:{resourceAppearance:{status:this.resources.state(r,now).status}}:r.kind==='bee_house'?{bee:this.bees.state(r,flowers,now,pots)}:privateContents?(farmStorageCapacity(r.kind)?{slots:this.slots(r),...(farmIsChest(r.kind)?{storageRevision:r.storage_revision}:{})}:{job:r.job?JSON.parse(r.job) as FarmProductionJob:null}):{})}));
  }
  advance(owner:number,now:number){const bees=this.bees.advance(owner,now),resources=this.resources.advance(owner,now);const mushrooms=this.mushrooms.advance(owner,now);const magma=this.magmaBeds.advance(owner,now);const byproducts=this.byproducts.advance(owner,now);const furnace=this.furnace.advance(owner,now);return bees||resources||mushrooms||magma||byproducts||furnace;}
  private flowerPlots(owner:number):FarmPlot[]{
    return (this.db.prepare('select c,r,crop,ready_at,growth_ms,growth_target_ms,withered_at from farm_plots where owner=? and crop is not null').all(owner) as {c:number;r:number;crop:string;ready_at:number;growth_ms:number;growth_target_ms:number;withered_at:number}[])
      .filter(p=>FARM_CROP_BY_ID[p.crop]?.produceType==='flower')
      .map(p=>({c:p.c,r:p.r,crop:p.crop,readyAt:p.ready_at,growthMs:p.growth_ms,growthTargetMs:p.growth_target_ms,witheredAt:p.withered_at,plantedAt:0,wateredAt:0,cycle:'',stolen:0}));
  }
  private slots(row:FacilityRow):(FarmStack|null)[]{
    if(farmIsChest(row.kind))return chestInventorySlots(this.db,row);
    const parsed=JSON.parse(row.slots) as (FarmStack|null)[];return Array.from({length:farmStorageCapacity(row.kind)},(_,i)=>parsed[i]??null);
  }
  private storeSlots(row:FacilityRow,slots:(FarmStack|null)[]){this.db.prepare('update farm_facilities set slots=? where owner=? and id=?').run(JSON.stringify(slots),row.owner,row.id);}
  private stock(slots:(FarmStack|null)[]){const stock:Record<string,number>={};for(const s of slots)if(s)stock[s.item]=(stock[s.item]??0)+s.count;return stock;}
  private takeSlots(slots:(FarmStack|null)[],item:string,count:number){let left=count;for(let i=0;left&&i<slots.length;i++){const s=slots[i];if(s?.item===item){const n=Math.min(left,s.count);s.count-=n;left-=n;if(!s.count)slots[i]=null;}}if(left)throw Error('Hopper stock changed');}
  private begin(row:FacilityRow,plan:FarmMachineInputPlan,personal:Pick<FarmRow,'profession'|'xp'>,now:number,source:'bag'|'hopper'){
    const blessing=this.machineBlessing(row.owner,now),duration=Math.ceil(plan.minutes*60_000*farmProcessingMultiplier(personal.profession,farmLevel(personal.xp))*(blessing?.durationScale??1));
    const job:FarmProductionJob={...(blessing?{blessing}:{}),recipeId:plan.recipeId,input:plan.input,inputCount:plan.inputCount,source,output:plan.output,count:plan.count,startedAt:now,readyAt:now+duration};
    const result=this.db.prepare('update farm_facilities set job=? where owner=? and id=? and job is null').run(JSON.stringify(job),row.owner,row.id);
    if(result.changes!==1)throw Error('Machine already has a batch');
  }
  /** One batch only. This never collects output or backdates a new batch to time spent offline. */
  private feed(row:FacilityRow,now:number):boolean{
    if(!farmIsMachine(row.kind)||row.job)return false;
    const hopper=this.at(row.owner,row.c,row.r-1);if(hopper?.kind!=='hopper'||farmCellSpace(hopper.c,hopper.r)!==farmCellSpace(row.c,row.r))return false;
    const slots=this.slots(hopper),stock=this.stock(slots),seen=new Set<string>();let plan:FarmMachineInputPlan|null=null;
    for(const slot of slots){if(!slot||seen.has(slot.item))continue;seen.add(slot.item);plan=farmMachineInputPlan(row.kind,stock,undefined,slot.item);if(plan)break;}
    if(!plan)return false;
    const personal=this.db.prepare('select xp,profession from farm_accounts where acct=?').get(row.owner) as Pick<FarmRow,'xp'|'profession'>|undefined;if(!personal)return false;
    this.takeSlots(slots,plan.input,plan.inputCount);this.storeSlots(hopper,slots);this.begin(row,plan,personal,now,'hopper');return true;
  }
  private feedBelow(hopper:FacilityRow,now:number){const target=this.at(hopper.owner,hopper.c,hopper.r+1);return target&&farmCellSpace(target.c,target.r)===farmCellSpace(hopper.c,hopper.r)?this.feed(target,now):false;}
  inputPlan(acct:number,input:Record<string,number>){
    const row=this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}|undefined;
    return row?farmInputPlan(JSON.parse(row.bag) as Record<string,number>,input):null;
  }
  consume(acct:number,items:Record<string,number>){for(const [item,count]of Object.entries(items))if(!this.game.take(acct,item,count))throw Error('Farming ingredients changed');}
  buy(acct:number,kind:FarmFacilityKind,level:number):FarmResult{
    if(typeof kind!=='string'||!Object.hasOwn(FARM_FACILITIES,kind))return {toast:'请选择有效设施'};
    if(kind==='truffle_shelter'&&(this.truffleHasQualification(acct)||this.atShelter(acct)||this.game.count(acct,'farm_truffle_shelter')>0))return {toast:'每位同学只有一位采菌伙伴，已制作的小棚可从背包或箱子取出'};
    if(kind==='magma_bed'&&!this.db.prepare('select 1 from farm_accounts where acct=? and greenhouse_owned=1').get(acct))return {toast:'先修复自己的温室，再装配温育菌床'};
    if(kind==='heavy_furnace'&&!this.furnaceEligible(acct))return {toast:'达到1000点农耕精通后解锁重型熔炉'};
    if(kind==='blessing_statue'&&!this.blessingEligible(acct))return {toast:'达到2500点农耕精通后解锁祝福雕像'};
    if(kind==='harvester_hut'&&Number(this.db.prepare('select xp from farm_accounts where acct=?').get(acct)?.xp??0)<25000)return {toast:'累计25000农耕经验解锁收获小站'};
    const d=FARM_FACILITIES[kind];if(level<d.level)return {toast:`农耕${d.level}级解锁${d.name}`};
    const plan=this.inputPlan(acct,d.materials);if(!plan)return {toast:'装配设施的材料不足'};
    if(!this.game.spend(acct,d.coins))return {toast:`装配需要${d.coins}校园币`};
    this.consume(acct,plan.items);this.game.give(acct,d.item);if(kind==='truffle_shelter')this.truffleQualify(acct);return {changed:true,toast:`${d.name}已放入背包`};
  }
  place(acct:number,kind:FarmFacilityKind,c:number,r:number,now=this.clock()):FarmResult{
    if(typeof kind!=='string'||!Object.hasOwn(FARM_FACILITIES,kind))return {toast:'请选择有效设施'};
    if(kind==='heavy_furnace'&&!this.furnaceEligible(acct))return {toast:'达到1000点农耕精通后才能摆放重型熔炉'};
    if(kind==='blessing_statue'){if(!this.blessingEligible(acct))return {toast:'达到2500点农耕精通后可摆放祝福雕像'};if(this.db.prepare("select 1 from farm_facilities where owner=? and kind='blessing_statue'").get(acct))return {toast:'每个菜园只摆放一座祝福雕像'};}
    if(kind==='truffle_shelter'&&this.atShelter(acct))return {toast:'每个菜园只放一座采菌小棚'};
    if(kind==='harvester_hut'&&Number(this.db.prepare('select xp from farm_accounts where acct=?').get(acct)?.xp??0)<25000)return {toast:'累计25000农耕经验后才能使用收获小站'};
    if(kind==='harvester_hut'&&(farmCellSpace(c,r)!=='field'||Number(this.db.prepare("select count(*) n from farm_facilities where owner=? and kind='harvester_hut'").get(acct)?.n??0)>=2))return {toast:'收获小站仅限露天，每园最多两座'};
    const placement=farmResourcePlacementProblem(kind,farmCellSpace(c,r)??'field');if(placement)return {toast:placement};
    if((this.db.prepare('select count(*) n from farm_facilities where owner=?').get(acct) as {n:number}).n>=128)return {toast:'本园最多摆放128件储物或加工设施'};
    if(kind==='magma_bed'){const personal=this.db.prepare('select xp,greenhouse_owned from farm_accounts where acct=?').get(acct) as {xp:number;greenhouse_owned:number}|undefined;if(!personal?.greenhouse_owned)return {toast:'先修复自己的温室'};if(farmLevel(personal.xp)<8)return {toast:'农耕8级可放置温育菌床'};if((this.db.prepare("select count(*) n from farm_facilities where owner=? and kind='magma_bed'").get(acct) as {n:number}).n>=2)return {toast:'本人温室最多放两台温育菌床'};}
    if(kind==='mushroom_log'&&(this.db.prepare("select count(*) n from farm_facilities where owner=? and kind='mushroom_log'").get(acct) as {n:number}).n>=8)return {toast:'每个菜园最多摆放8根蘑菇木'};
    if(farmIsByproductFacility(kind)&&farmLevel(Number(this.db.prepare('select xp from farm_accounts where acct=?').get(acct)?.xp??0))<FARM_FACILITIES[kind].level)return {toast:`农耕${FARM_FACILITIES[kind].level}级可放置该设备`};
    const d=FARM_FACILITIES[kind];if(!this.game.take(acct,d.item))return {toast:'背包里没有这件设施'};
    this.db.prepare('insert into farm_facilities(owner,id,kind,c,r,slots,bee_at) values(?,?,?,?,?,?,?)').run(acct,randomUUID(),kind,c,r,JSON.stringify(Array(farmStorageCapacity(kind)).fill(null)),kind==='bee_house'?now:0);
    const placed=this.at(acct,c,r)!;if(kind==='heavy_furnace')this.furnace.initialize(placed,now);else if(farmIsByproductFacility(kind))this.byproducts.initialize(placed,now);else if(kind==='harvester_hut')this.harvesterInitialize(acct,placed.id,now);else if(kind==='truffle_shelter')this.truffleQualify(acct);else if(kind==='magma_bed')this.magmaBeds.initialize(placed,now);else if(kind==='mushroom_log')this.mushrooms.initialize(placed,now);else if(farmIsResourceFacility(kind))this.resources.initialize(placed,now);else if(kind==='hopper')this.feedBelow(placed,now);else this.feed(placed,now);
    return {changed:true,ownerChanged:acct,toast:kind==='bee_house'?(c>=100?'蜂箱已放好，室内不产蜜，可随时收回':'蜂箱已放好，非冬季自动产蜜，成熟花留在地里可酿花蜜'):kind==='crystalarium'?'晶种机已放好，拿1枚普通石英直接点机装入样本':farmIsResourceFacility(kind)?`${d.name}已放好，按本园气象自动积累，完成后点设备领取`:`${d.name}已放好，走近后打开使用`};
  }
  pick(acct:number,row:FacilityRow):FarmResult{
    if(row.kind==='heavy_furnace')return {toast:'请在炉旁收回空炉，有一批金属须先领完'};
    if(farmIsByproductFacility(row.kind))return {toast:'请在设备近处收回；有一批材料时须先完成并领取'};
    if(row.kind==='harvester_hut')return {toast:'请在小站入口收回；须关机、空仓并用完电量与葡萄干'};
    if(row.kind==='magma_bed')return {toast:'请在菌床近处收回；有未完成批次须明确确认，成熟时先收菌菇'};
    if(row.kind==='truffle_shelter')return {toast:'请在小棚入口管理收回；未完成出行不能收回'};
    if(row.kind==='mushroom_log')return {toast:'先领完成熟菌菇；未完成时须明确确认放弃本批进度再收回'};
    if(farmIsResourceFacility(row.kind))return {toast:'请在设备近处选择领取并收回，或明确放弃本批进度后收回'};
    if(row.kind==='bee_house'&&this.bees.state(row,[],this.clock()).status==='ready')return {toast:'先领取这批蜂蜜，再收回蜂箱'};
    if(farmStorageCapacity(row.kind)&&this.slots(row).some(Boolean))return {toast:row.kind==='hopper'?'先取出料斗内所有物品，再收回料斗':'先取出箱内所有物品，再收回箱子'};
    if(row.job)return {toast:'先领取加工成品，再收回设备'};
    this.db.prepare('delete from farm_facilities where owner=? and c=? and r=?').run(acct,row.c,row.r);
    this.game.give(acct,FARM_FACILITIES[row.kind].item);return {changed:true,ownerChanged:acct,toast:'设施已完整收回背包'};
  }
  transfer(acct:number,row:FacilityRow,item:string,quantity:number,deposit:boolean):FarmResult{
    if(!farmStorageCapacity(row.kind))return {toast:'这里不是储物箱或料斗'};
    if(typeof item!=='string'||!Object.hasOwn(ITEM_BY_ID,item)||!Number.isSafeInteger(quantity)||quantity<1||quantity>FARM_STACK_MAX)return {toast:'请选择实际物品和1–999的整数数量'};
    const slots=this.slots(row);
    if(deposit){
      if(this.game.count(acct,item)<quantity)return {toast:'背包数量不足'};
      const capacity=slots.reduce((n,s)=>n+(!s?FARM_STACK_MAX:s.item===item?FARM_STACK_MAX-s.count:0),0);
      if(capacity<quantity)return {toast:'箱子空间不足，请先取出一些物品'};
      let left=quantity;
      for(const s of slots)if(s&&s.item===item){const n=Math.min(left,FARM_STACK_MAX-s.count);s.count+=n;left-=n;}
      for(let i=0;left&&i<slots.length;i++)if(!slots[i]){const n=Math.min(left,FARM_STACK_MAX);slots[i]={item,count:n};left-=n;}
      if(!this.game.take(acct,item,quantity))throw Error('Chest deposit stock changed');
    }else{
      if(slots.reduce((n,s)=>n+(s?.item===item?s.count:0),0)<quantity)return {toast:'箱内数量不足'};
      let left=quantity;for(let i=0;i<slots.length&&left;i++){const s=slots[i];if(s?.item===item){const n=Math.min(left,s.count);s.count-=n;left-=n;if(!s.count)slots[i]=null;}}
      this.game.give(acct,item,quantity);
    }
    this.storeSlots(row,slots);const fed=row.kind==='hopper'&&deposit&&this.feedBelow(row,this.clock());
    return {changed:true,ownerChanged:acct,toast:deposit?row.kind==='hopper'?`已存入料斗${fed?'，南侧机器已开始一批加工':''}`:'已存入储物箱':'已取回背包'};
  }
  upgrade(acct:number,row:FacilityRow):FarmResult{
    if(row.kind!=='chest')return {toast:row.kind==='big_chest'?'已经是大储物箱':'只能扩建普通储物箱'};
    if(!this.game.take(acct,'farm_big_chest'))return {toast:'先在农机灌溉店装配一个大储物箱'};
    const slots=this.slots(row);while(slots.length<farmStorageCapacity('big_chest'))slots.push(null);
    this.db.prepare("update farm_facilities set kind='big_chest',slots=? where owner=? and id=?").run(JSON.stringify(slots),acct,row.id);this.game.give(acct,'farm_chest');
    return {changed:true,ownerChanged:acct,toast:'已扩为70格，原有物品与名称保留，旧普通箱已放回背包'};
  }
  nameProblem(name:unknown):string|null{
    if(typeof name!=='string'||name.length>64||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name)||[...name.trim()].length>12)return '箱名限12个字，不含控制字符';
    return this.cleanText(name.trim())!==name.trim()?'箱名里有不合适的文字，请换一个':null;
  }
  rename(acct:number,row:FacilityRow,name:string):FarmResult{
    if(!farmIsChest(row.kind))return {toast:'只能给自己的储物箱命名'};
    const problem=this.nameProblem(name);if(problem)return {toast:problem};
    const label=name.trim();if(label===row.name)return {toast:'箱名没有变化'};
    this.db.prepare('update farm_facilities set name=? where owner=? and id=?').run(label,acct,row.id);return {changed:true,ownerChanged:acct,toast:label?'箱名已保存':'已恢复默认箱名'};
  }
  sort(acct:number,row:FacilityRow):FarmResult{
    if(!farmIsChest(row.kind))return {toast:'只能整理自己的储物箱'};
    const original=this.slots(row),stock=this.stock(original),slots:(FarmStack|null)[]=[];
    for(const item of Object.keys(stock).sort())for(let left=stock[item];left>0;){const count=Math.min(FARM_STACK_MAX,left);slots.push({item,count});left-=count;}
    while(slots.length<farmStorageCapacity(row.kind))slots.push(null);
    if(JSON.stringify(slots)===JSON.stringify(original))return {toast:'箱内物品已经整齐'};this.storeSlots(row,slots);return {changed:true,ownerChanged:acct,toast:'已按物品整理，同品质堆叠合并'};
  }
  start(acct:number,row:FacilityRow,cropId:string|undefined,personal:FarmRow,now:number,item?:string):FarmResult{
    if(!farmIsMachine(row.kind)&&row.kind!=='bee_house')return {toast:'箱子和料斗本身不能加工'};
    if(row.kind==='bee_house')return {toast:'蜂箱不需要投料，放在室外后等待产蜜'};
    if(row.job)return {toast:'设备已有一批物料，完成后先领取'};
    const bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag) as Record<string,number>;
    const plan=farmMachineInputPlan(row.kind,bag,cropId,item);if(!plan)return {toast:row.kind==='dehydrator'?'干燥机需要5份同种同品质水果，请检查原料和数量':row.kind==='oil_maker'?'榨油机需要1份玉米、向日葵花或向日葵种子，请检查所选原料':'请选择机器兼容且库存足够的具体原料'};
    if(!this.game.take(acct,plan.input,plan.inputCount))throw Error('Machine ingredients changed');this.begin(row,plan,personal,now,'bag');
    return {changed:true,ownerChanged:acct,toast:`已投入${plan.inputCount}份${ITEM_BY_ID[plan.input]?.name??'原料'}，完成后回来领取`};
  }
  collect(acct:number,row:FacilityRow,now:number):FarmResult{
    if(row.kind==='bee_house')return {toast:'请直接点击蜂箱领取蜂蜜'};
    if(!row.job)return {toast:'设备里没有待领取的成品'};
    const job=JSON.parse(row.job) as FarmProductionJob;if(now<job.readyAt)return {toast:`还需${Math.ceil((job.readyAt-now)/1000)}秒加工完成`};
    if(!farmIsMachine(row.kind))return {toast:'这不是可领取成品的加工机'};
    this.game.give(acct,job.output,job.count);this.db.prepare('update farm_facilities set job=null where owner=? and c=? and r=?').run(acct,row.c,row.r);
    const restarted=this.feed({...row,job:null},now);
    return {changed:true,ownerChanged:acct,effect:{tool:'harvest',cells:[[row.c,row.r]],item:job.output,count:job.count},toast:`领取${ITEM_BY_ID[job.output]?.name??'成品'}×${job.count}${restarted?'，料斗已投入下一批':''}`};
  }
  collectHoney(acct:number,row:FacilityRow,now:number):FarmResult{
    if(row.kind!=='bee_house')return {toast:'这里不是蜂箱'};
    const settled=this.bees.settle(row,now),state=this.bees.state(settled,this.flowerPlots(acct),now,this.potFlowers(acct,now));
    if(state.status!=='ready')return {toast:state.status==='indoors'?'蜂箱在室内不产蜜':state.status==='winter'?'冬季暂停酿蜜，春天会继续':`蜂蜜还需约${Math.ceil(Math.max(0,(state.readyAt??now)-now)/60000)}分钟`};
    this.game.give(acct,state.honey,FARM_BEE_RULES.amount);this.bees.reset(acct,row.id,now);
    const next=this.bees.state({...settled,bee_progress_ms:0,bee_at:now},[],now);
    const follow=next.status==='indoors'?'室内不产蜜':next.status==='winter'?'下一批将在春季继续':'蜂箱已开始下一批';
    return {changed:true,ownerChanged:acct,effect:{tool:'harvest',cells:[[row.c,row.r]],item:state.honey,count:FARM_BEE_RULES.amount},toast:`收得${ITEM_BY_ID[state.honey]?.name??'蜂蜜'}×${FARM_BEE_RULES.amount}，${follow}`};
  }
  build(_acct:number,row:FarmRow):FarmResult{
    if(row.greenhouse_owned)return {toast:'温室已经建成'};
    return {toast:'温室已改为现场修复，请到东南角旧址清理、投入材料并安装配件'};
  }
  choose(acct:number,row:FarmRow,profession:FarmProfession):FarmResult{
    if(typeof profession!=='string'||!Object.hasOwn(FARM_PROFESSIONS,profession))return {toast:'请选择有效专精'};
    if(row.profession)return {toast:'专精已经选择，当前路线永久保留'};
    if(farmLevel(row.xp)<5)return {toast:'农耕5级可选择专精'};
    this.db.prepare('update farm_accounts set profession=? where acct=?').run(profession,acct);
    return {changed:true,ownerChanged:acct,toast:`已选择${FARM_PROFESSIONS[profession].name}，对之后开始的新种植或加工生效`};
  }
}

export const isFarmProgressionOp=(m:{op:string}):m is Exclude<FarmProgressionMsg,{op:'greenhouse-enter'|'greenhouse-leave'}>=>['facility-buy','facility-place','facility-pick','chest-deposit','chest-withdraw','chest-upgrade','chest-rename','chest-sort','machine-start','machine-collect','bee-collect','greenhouse-build','profession-choose'].includes(m.op);
