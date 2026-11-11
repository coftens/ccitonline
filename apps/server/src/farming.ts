import {FARM_STARTER_ITEMS} from '@cziu/shared';
import {farmIsByproductFacility} from '@cziu/shared';
import {FarmFirstSupply} from './farmFirstSupply';
import {FarmingBlessings} from './farmingBlessings';
import {FarmingMastery} from './farmingMastery';
import {FARM_GIANT_RULES,farmToolDuration,farmToolSpeed,farmToolChargeGrade,farmToolPower,farmToolWaterCost,farmEnchantedFootprint,farmToolEnchantment,type FarmUpgradeTool} from '@cziu/shared';
import {FarmingVisits,type VisitActor} from './farmingVisits';
import {FarmingHarvester} from './farmingHarvester';
import {farmContinuousCell,farmContinuousPath} from '@cziu/shared';
import {farmHarvesterPlacementProblem} from '@cziu/shared';
import {Garden} from './garden';
import {FarmingTruffleForaging} from './farmingTruffleForaging';
import {farmFacilityCells,farmTruffleShelterPlacementProblem,type FarmTruffleMsg} from '@cziu/shared';
import {farmPlantRequiresWater,farmPlantNaturallyIrrigated,farmPlantFertilizerProblem,farmCropSupplyEligible,farmInputPlan,FARM_EDIBLE_MUSHROOM_BASES,FARM_MUSHROOM_NAMES,farmMushroomQualityItems,farmSaplingIdentity,farmSaplingItem,FARM_ORCHARD_RULES} from '@cziu/shared';
import {FARM_RESOURCE_RULES,FARM_RESOURCE_RECIPE_BY_ID,FARM_QUARTZ_REFINING,farmIsResourceFacility,farmExactResourceInputs} from '@cziu/shared';
import {FarmingSeedTrades} from './farmingSeedTrades';
import {FarmingDecorations} from './farmingDecorations';
import {FarmingSpecialWoodland} from './farmingSpecialWoodland';
import {FarmingTreeMove} from './farmingTreeMove';
import {FarmingPlanterMove} from './farmingPlanterMove';
import {type FarmSpecialWoodlandMsg} from '@cziu/shared';
import {farmIsLampKind,type FarmDecorationMsg} from '@cziu/shared';
/** Persistent, server-authoritative personal farms and the four farm service shops. */
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  FARM_AREA, FARM_ENTRANCE_WELL, FARM_CROPS, FARM_CROP_BY_ID,FARM_PLANT_BY_ID,FARM_SEED_GROUP_BY_ID,type FarmSeedGroupId, FARM_RECIPES, FARM_TOOL_REACH, FARM_UPGRADES,
  FARM_DEVICES, FARM_SPRINKLER_ATTACHMENTS,FARM_ENRICHER_CAPACITY,FARM_TRACTOR, FARM_ORDER_TEMPLATES, FARM_DELIVERY_POINTS, QUESTS_PER_DAY,
  FARM_EPOCH, FARM_SEASONS, FARM_DEBRIS, FARM_SMELTING, FARM_CRAFTING, FARM_MATERIAL_SHOP, FARM_FRUIT_TREES,
  FARM_FERTILIZERS, PLAYER_RADIUS,FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_GREENHOUSE_B, farmGreenhouseCell,farmGreenhouseExteriorCell, farmGrowthMultiplier, farmCropVariants,farmProductionOutput,farmWaterDurationMs,farmFertilizerUseProblem,FARM_WOOD_TREES,FARM_WOODLAND_RULES,farmWoodPlacementProblem,FARM_SCARECROWS,farmScarecrowVariant,farmDeviceItem,farmDeviceName,type FarmScarecrowStateMsg,farmSeedInputPlan,farmSeedItemsForCrop,farmPlantableItemForCrop,farmSeedShopProblem,FARM_ANCIENT_EXCHANGE,
  farmCellAt, farmCellCenter, farmCellValid,farmDeviceCellValid,farmCellSpace,farmInSpace,farmAreaForSpace, farmWaterCapacity, nearFarmWork,
  farmDeviceCoverage, farmMachineFootprint, farmScytheFootprint, farmTrellisPlacementProblem, farmSpaceBlocker, farmSpaceWithDebris, farmCalendar, farmLevel, farmTreeCellValid,farmRestorationCell,farmPaddyGrowthMultiplier,
  FARM_TEA_RULES,FARM_POT_RULES,FARM_SCYTHE_UPGRADES,farmScytheGrade,farmScytheCanHarvest,farmGiantCells,farmGiantDistance,farmPotCellValid,farmTeaCellValid,farmPlacementProblem,farmSceneBlocker,farmPotFlowerSources,type FarmStatsFarmSnapshot,
  type FarmDevice, type FarmEffect, type FarmMessage, type FarmMsg, type FarmPersonal, type FarmPlot, type FarmView,
  type FarmVehicle, type FarmOrder, type FarmOrderState, type Blocker,type FarmSpace,
} from '@cziu/shared';
import type { Game, Pos } from './game';
import { FarmSimulation, type FarmRow, type PlotRow } from './farmingSimulation';
import { FarmingProduction, isFarmProgressionOp } from './farmingProduction';
import { FarmOrderBox } from './farmOrderBox';
import { FarmingOrchard } from './farmingOrchard';
import { FarmingRestoration,isFarmRestorationOp } from './farmingRestoration';
import {FarmingTea} from './farmingTea';
import {FarmingPots,type PotRow} from './farmingPots';
import {FarmingSeedGroups,type FarmRandom,type SeedRequest} from './farmingSeedGroups';
import {FarmingScarecrows} from './farmingScarecrows';
import {FarmingWoodland} from './farmingWoodland';
import {FarmingTappers} from './farmingTappers';
import {FarmingGiants} from './farmingGiants';
import {activateSoilWater,applySoilFertilizer,soilRetains,soilView,soilWet} from './farmingSoil';
import {farmPlotHarvestPlan} from './farmingHarvest';

export interface FarmResult { changed?: boolean; ownerChanged?: number; toast?: string; effect?: FarmEffect; visitEffects?:import('@cziu/shared').FarmVisitEffect[] }
interface Charge { grade:number;toolRevision:number;owner:number;tool:'hoe'|'water';c:number;r:number;dir:number;at:number;potId?:string;plantId?:string|null }
interface VehicleRun { view:FarmVehicle; lastAt:number; workAt:number; workX:number;workY:number; seen:Set<string> }
interface OrderRow { acct:number;id:string;tpl:string;json:string;accepted_at:number;status:'active'|'done'|'cancelled';completed_at:number }
type FarmDrop=NonNullable<FarmEffect['drops']>[number];

const DAY_MS=86_400_000;
const ACT_COOLDOWN=250;
const EMPTY:FarmPersonal={claimed:false,hoe:0,water:0,waterLeft:0,harvests:0};
const ridOk=(rid:unknown):rid is string=>typeof rid==='string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(rid);

export class Farming {
  readonly visits:FarmingVisits;
  readonly harvester:FarmingHarvester;
  private readonly charges=new Map<number,Charge>();
  private readonly lastAction=new Map<number,number>();
  private readonly vehicles=new Map<number,VehicleRun>();
  private readonly simulation:FarmSimulation;
  private readonly production:FarmingProduction;
  private readonly orderBox:FarmOrderBox;
  private readonly firstSupply:FarmFirstSupply;
  private readonly orchard:FarmingOrchard;
  private readonly restoration:FarmingRestoration;
  private readonly tea:FarmingTea;
  private readonly pots:FarmingPots;
  private readonly giants:FarmingGiants;
  private readonly woodland:FarmingWoodland;
  private readonly scarecrows:FarmingScarecrows;
  private readonly seedGroups:FarmingSeedGroups;
  private readonly seedTrades:FarmingSeedTrades;
  private readonly decorations:FarmingDecorations;
  private readonly specialWoodland:FarmingSpecialWoodland;
  private readonly treeMove:FarmingTreeMove;
  private readonly planterMove:FarmingPlanterMove;
  readonly truffle:FarmingTruffleForaging;
  readonly garden:Garden;
  readonly mastery:FarmingMastery;
  readonly blessings:FarmingBlessings;
  occupantsFor:(owner:number,space:FarmSpace)=>{x:number;y:number}[]=()=>[];
  private transactionDepth=0;
  private readonly blockers=new Map<string,{at:number;revision:number;value:Blocker}>();

  constructor(private readonly db:DatabaseSync,private readonly game:Game,private readonly clock:()=>number=Date.now,random?:FarmRandom,cleanText:(text:string)=>string=text=>text){
    db.exec(`
      create table if not exists farm_accounts (
        acct integer primary key, claimed integer not null default 1,
        hoe integer not null default 0, water integer not null default 0,
        water_left integer not null default 40, harvests integer not null default 0,
        open integer not null default 1, revision integer not null default 1
      );
      create table if not exists farm_plots (
        owner integer not null, c integer not null, r integer not null, crop text,
        planted_at integer not null default 0, watered_at integer not null default 0, ready_at integer not null default 0,
        cycle text not null default '', stolen integer not null default 0, tutorial integer not null default 0,
        primary key(owner,c,r)
      );
      create table if not exists farm_steals (
        acct integer not null, owner integer not null, c integer not null, r integer not null,
        cycle text not null, at integer not null,
        primary key(acct,owner,c,r,cycle)
      );
      create index if not exists farm_steals_recent on farm_steals(acct,at);
      create table if not exists farm_requests (
        acct integer not null, rid text not null, op text not null, at integer not null,
        primary key(acct,rid)
      );
      create table if not exists farm_devices (
        owner integer not null, id text not null unique, kind text not null, c integer not null, r integer not null,
        primary key(owner,c,r)
      );
      create table if not exists farm_orders (
        acct integer not null, id text not null, tpl text not null, json text not null,
        accepted_at integer not null, status text not null default 'active', completed_at integer not null default 0,
        primary key(acct,id)
      );
    `);
    const columns=db.prepare('pragma table_info(farm_accounts)').all() as {name:string}[];
    if(!columns.some(c=>c.name==='tractor_owned'))db.exec('alter table farm_accounts add column tractor_owned integer not null default 0');
    const stealColumns=new Set((db.prepare('pragma table_info(farm_steals)').all() as {name:string}[]).map(c=>c.name));
    if(!stealColumns.has('target_kind'))db.exec("alter table farm_steals add column target_kind text not null default 'plot'");
    if(!stealColumns.has('target_id'))db.exec('alter table farm_steals add column target_id text');
    db.exec("create unique index if not exists farm_pot_steal_cycle on farm_steals(acct,owner,target_id,cycle) where target_kind='pot'");
    this.visits=new FarmingVisits(db);this.visits.canVisit=(acct,owner)=>this.canVisit(acct,owner);
    this.seedGroups=new FarmingSeedGroups(game,random);
    this.seedTrades=new FarmingSeedTrades(db,game);
    this.decorations=new FarmingDecorations(db,game);
    this.scarecrows=new FarmingScarecrows(db,game,this.clock);
    this.production=new FarmingProduction(db,this.game,this.clock,cleanText);this.orderBox=new FarmOrderBox(db,this.game);this.firstSupply=new FarmFirstSupply(db,this.game);
    this.orchard=new FarmingOrchard(db,this.game);
    this.tea=new FarmingTea(db,game);this.pots=new FarmingPots(db,game,this.tea);this.production.potFlowers=(owner,now)=>this.pots.flowers(owner,now);
    this.giants=new FarmingGiants(db,game);this.woodland=new FarmingWoodland(db,game,new FarmingTappers(db,game));
    this.production.mushrooms.treesAt=(owner,at)=>this.woodland.mushroomTreesAt(owner,at);this.woodland.beforeAdvance=(owner,at)=>this.production.mushrooms.advance(owner,at);
    this.truffle=new FarmingTruffleForaging(db,game,clock);this.truffle.snapshot=(owner,at)=>this.layoutView(owner,'field',at);this.production.truffleQualify=owner=>this.truffle.qualify(owner);
    this.production.truffleHasQualification=owner=>this.truffle.state(owner).qualified;
    this.specialWoodland=new FarmingSpecialWoodland(db,game,this.woodland);this.treeMove=new FarmingTreeMove(db,this.woodland,this.orchard);this.planterMove=new FarmingPlanterMove(db,this.pots,this.tea);
    this.specialWoodland.snapshot=this.treeMove.snapshot=this.planterMove.snapshot=(owner,space,now)=>this.layoutView(owner,space,now);
    this.specialWoodland.occupants=owner=>this.occupantsFor(owner,'field');this.treeMove.occupants=this.planterMove.occupants=(owner,space)=>this.occupantsFor(owner,space);
    this.harvester=new FarmingHarvester(db,game,this.tea);this.harvester.snapshot=(owner,at)=>this.layoutView(owner,'field',at);
    this.harvester.harvestPlot=(plot,at,drops)=>{this.harvest(plot,at,drops);};this.production.harvesterInitialize=(owner,id,at)=>this.harvester.initialize(owner,id,at);
    this.garden=new Garden(db,this.pots,this.tea,this.seedGroups,clock);
    this.garden.snapshot=(owner,space,now)=>this.layoutView(owner,space,now);this.garden.personal=owner=>this.personal(owner);
    this.garden.occupants=(owner,space)=>this.occupantsFor(owner,space);this.garden.changed=owner=>this.bump(owner);
    this.garden.cancelLegacy=owner=>{this.treeMove.clear(owner);this.planterMove.clear(owner);};
    this.restoration=new FarmingRestoration(db,this.game);this.restoration.firstSupplyComplete=acct=>this.firstSupply.state(acct).delivered;
    this.simulation=new FarmSimulation(db);this.simulation.companionCells=owner=>{const outing=this.truffle.state(owner).outing;return outing?[farmCellAt(outing.pig.x,outing.pig.y),...outing.points.filter(p=>p.status!=='collected')]:[];};
    this.simulation.onDayBoundary=(owner,plots,at)=>this.formGiants(owner,plots,at);
    this.mastery=new FarmingMastery(db,game);this.production.furnaceEligible=acct=>this.mastery.state(acct).points>=1000;
    this.blessings=new FarmingBlessings(db,clock);this.blessings.qualified=owner=>this.mastery.state(owner).points>=2500;
    this.production.blessingEligible=owner=>this.blessings.qualified(owner);this.production.machineBlessing=(owner,at)=>this.blessings.machineBonus(owner,at);
    this.pots.harvestBonus=(owner,crop,amount,at)=>this.blessings.harvestBonus(owner,crop,amount,at);this.woodland.woodlandBonus=(owner,at)=>this.blessings.woodlandBonus(owner,at);
    const award=(owner:number,xp:number,harvests=0)=>this.mastery.award(owner,xp,harvests);this.pots.awardXp=this.giants.awardXp=this.production.mushrooms.awardXp=this.truffle.awardXp=award;
    this.woodland.axeState=owner=>this.mastery.tools(owner).axe;this.truffle.hoeState=owner=>this.mastery.tools(owner).hoe;
    this.transaction(()=>{this.simulation.migrate(this.clock());this.restoration.migrate(this.clock());this.giants.initialize(this.clock());});
  }

  scarecrowState(acct:number|null,message:FarmScarecrowStateMsg,retryAfterMs=0){return this.scarecrows.read(acct,message,retryAfterMs);}
  private row(acct:number):FarmRow|undefined {
    return this.db.prepare('select * from farm_accounts where acct=?').get(acct) as unknown as FarmRow|undefined;
  }
  personal(acct:number,includePrivate=true,controller?:string):FarmPersonal {
    const row=this.row(acct);
    return row?{...(includePrivate?{blessing:this.blessings.state(acct),mastery:this.mastery.state(acct),enchantments:this.mastery.tools(acct)}:{}),claimed:!!row.claimed,hoe:row.hoe,water:row.water,waterLeft:row.water_left,harvests:row.harvests,tractorOwned:!!row.tractor_owned,xp:row.xp,level:farmLevel(row.xp),axe:row.axe,pickaxe:row.pickaxe,scythe:farmScytheGrade(row.scythe_grade),greenhouseOwned:!!row.greenhouse_owned,profession:row.profession,restoration:this.restoration.state(acct),...(includePrivate?{truffle:this.truffle.state(acct),qiTrial:this.seedTrades.state(acct),specialWoodland:this.specialWoodland.state(acct),treeMove:controller?this.treeMove.state(acct,this.clock(),controller):null,planterMove:controller?this.planterMove.state(acct,this.clock(),controller):null}:{})}:{...EMPTY};
  }
  /** Complete two-space snapshot without recursively advancing during placement/ecology transactions. */
  private layoutView(owner:number,space:FarmSpace,now:number):FarmView{return{harvesterAppearance:space==='field'?this.harvester.appearances(owner,now):[],truffleAppearance:space==='field'?this.truffle.appearance(owner):null,owner,ownerName:this.account(owner)?.name??'',mine:true,now,revision:this.row(owner)?.revision??0,space,open:true,visitorRemaining:0,tools:this.personal(owner),plots:this.simulation.plots(owner).map(p=>this.plot(p)),devices:this.devices(owner),facilities:this.production.list(owner),trees:this.orchard.list(owner,now),woodTrees:this.woodland.list(owner,now),pots:this.pots.list(owner,now),tea:this.tea.list(owner,now),debris:this.simulation.debris(owner),giants:this.giants.list(owner),decorations:this.decorations.list(owner),flooring:this.decorations.floors(owner),restoration:this.restoration.state(owner)};}
  cancelTreeMove(acct:number,controller?:string){this.treeMove.clear(acct,controller);}
  cancelPlanterMove(acct:number,controller?:string){this.planterMove.clear(acct,controller);}
  switchTreeMoveSpace(acct:number,owner:number,controller:string){this.charges.delete(acct);if(owner!==acct)this.treeMove.clear(acct,controller);else this.treeMove.keepAcrossSpace(acct,controller,this.clock());if(owner!==acct)this.planterMove.clear(acct,controller);else this.planterMove.keepAcrossSpace(acct,controller,this.clock());}
  private account(acct:number):{id:number;name:string}|undefined {
    if(!Number.isSafeInteger(acct)||acct<=0)return undefined;
    return this.db.prepare('select id,name from accounts where id=? and banned_until<=?').get(acct,this.clock()) as {id:number;name:string}|undefined;
  }
  canVisit(viewer:number,owner:number):string|null {
    if(!this.account(viewer))return '请先登录账号';
    if(!this.account(owner)||!this.row(owner)?.claimed)return owner===viewer?'先领取自己的农具和农田':'对方还没有领取菜园';
    if(owner===viewer)return null;
    if(!this.game.relKind(viewer,owner))return '只能拜访已经建立关系的同学';
    if(!this.row(owner)!.open)return '对方的菜园暂时关门了';
    return null;
  }
  private remaining(acct:number,owner:number,now=this.clock()):number {
    if(acct===owner)return 0;
    const rows=this.db.prepare('select owner,count(*) n from farm_steals where acct=? and at>? group by owner').all(acct,now-DAY_MS) as {owner:number;n:number}[];
    const total=rows.reduce((n,r)=>n+r.n,0),pair=rows.find(r=>r.owner===owner)?.n??0;
    return Math.max(0,Math.min(6-total,2-pair));
  }
  private plot(row:PlotRow):FarmPlot {
    return {c:row.c,r:row.r,crop:row.crop,seedSource:(row.seed_source??null) as FarmSeedGroupId|null,plantedAt:row.planted_at,wateredAt:row.watered_at,readyAt:row.ready_at,
      cycle:row.cycle,stolen:row.stolen,growthMs:row.growth_ms,growthTargetMs:row.growth_target_ms,moistUntil:row.moist_until,retainsWater:soilRetains(row),
      witheredAt:row.withered_at,harvestCount:row.harvest_count,birdLoss:row.bird_loss,fertilized:!!row.fertilized,fertilizer:row.fertilizer,...(row.tutorial?{tutorial:true}:{})};
  }
  private formGiants(owner:number,plots:PlotRow[],at:number):boolean{
    const devices=this.devices(owner),facilities=this.production.list(owner),trees=this.orchard.list(owner,at),pots=this.pots.list(owner,at),tea=this.tea.list(owner,at),debris=this.simulation.debris(owner),personal=this.personal(owner),restoration=this.restoration.state(owner),decorations=this.decorations.list(owner),flooring=this.decorations.floors(owner);
    const occupied=new Set([...devices,...facilities.flatMap(f=>farmFacilityCells(f).map(([c,r])=>({c,r}))),...trees,...pots,...tea,...debris,...this.woodland.rows(owner),...decorations,...flooring].map(p=>`${p.c},${p.r}`));
    for(const p of plots)if(personal.greenhouseOwned&&farmGreenhouseExteriorCell(p.c,p.r)||restoration.reserved&&farmRestorationCell(p.c,p.r))occupied.add(`${p.c},${p.r}`);
    return this.giants.boundary(owner,plots,at,{occupied,validate:(current,candidate)=>{
      const before={plots:current.map(p=>this.plot(p)),devices,facilities,trees,pots,tea,debris,decorations,flooring,woodTrees:this.woodland.list(owner,at),tools:personal,restoration,space:'field' as const,giants:this.giants.list(owner)},cells=new Set(farmGiantCells(candidate).map(([c,r])=>`${c},${r}`));
      const after={...before,plots:before.plots.map(p=>cells.has(`${p.c},${p.r}`)?{...p,crop:null}:p),giants:[...before.giants,candidate]};
      return farmPlacementProblem(before,after,this.occupantsFor(owner,'field'));
    }});
  }
  view(viewer:number,owner:number,space:FarmSpace='field'):FarmView {
    const reason=this.canVisit(viewer,owner);if(reason)throw new Error(reason);
    if(space==='greenhouse'&&!this.row(owner)?.greenhouse_owned)throw Error('温室尚未建成');
    this.advance(owner);
    const row=this.row(owner)!,now=this.clock(),decorations=this.decorations.list(owner);
    const inSpace=(p:{c:number;r:number})=>farmCellSpace(p.c,p.r)===space;
    const plots=(this.db.prepare('select * from farm_plots where owner=? order by r,c').all(owner) as unknown as PlotRow[]).filter(inSpace);
    return {harvesterAppearance:space==='field'?this.harvester.appearances(owner,now):[],...(space==='field'?{truffleAppearance:this.truffle.appearance(owner)}:{}),decorations:decorations.filter(inSpace),...(owner===viewer?{decorationCapacity:{total:decorations.length,lamps:decorations.filter(d=>farmIsLampKind(d.kind)).length}}:{}),flooring:this.decorations.floors(owner).filter(inSpace),woodTrees:space==='field'?this.woodland.list(owner,now,owner===viewer):[],owner,ownerName:this.account(owner)!.name,mine:owner===viewer,now,revision:row.revision,plots:plots.map(p=>this.plot(p)),
      tools:this.personal(owner,owner===viewer),open:!!row.open,visitorRemaining:this.remaining(viewer,owner,now),devices:this.devices(owner).filter(inSpace).map(d=>owner===viewer?d:{id:d.id,kind:d.kind,c:d.c,r:d.r,attachment:d.attachment,...(d.kind==='scarecrow'?{scarecrowVariant:farmScarecrowVariant(d),scaredCount:d.scaredCount??0,hat:d.hat??null}:{})}),vehicle:space==='field'?this.vehicle(owner):null,calendar:farmCalendar(now),debris:this.simulation.debris(owner).filter(inSpace),facilities:this.production.list(owner,owner===viewer).filter(inSpace),trees:this.orchard.list(owner,now).filter(inSpace),pots:this.pots.list(owner,now).filter(inSpace),tea:this.tea.list(owner,now).filter(inSpace),giants:space==='field'?this.giants.list(owner,viewer===owner):[],restoration:this.restoration.state(owner),space,area:farmAreaForSpace(space)};
  }
  /** Internal, authenticated-owner snapshot for read-only overview; it never visits another owner's garden. */
  ownStatsSnapshot(acct:number,now=this.clock()):FarmStatsFarmSnapshot|null{
    if(!this.account(acct)||!this.row(acct)?.claimed)return null;
    this.advance(acct,now,true);
    const row=this.row(acct)!,plots=this.simulation.plots(acct).map(p=>this.plot(p)),pots=this.pots.list(acct,now);
    return {harvester:this.harvester.state(acct,now),dormPots:this.garden.dormPots(acct,now),truffle:this.truffle.state(acct,now),decorations:this.decorations.list(acct),flooring:this.decorations.floors(acct),woodTrees:this.woodland.list(acct,now,true),specialWoodland:this.specialWoodland.state(acct),revision:row.revision,greenhouseOwned:!!row.greenhouse_owned,restorationReserved:this.restoration.reserved(acct),plots,pots,
      giants:this.giants.list(acct,true),devices:this.devices(acct),debris:this.simulation.debris(acct),trees:this.orchard.list(acct,now),tea:this.tea.list(acct,now),
      facilities:this.production.list(acct,true,now,{plots,pots:farmPotFlowerSources(pots,now)})};
  }
  message(acct:number,owner:number|null,effect?:FarmEffect,space:FarmSpace='field',controller?:string):FarmMessage {
    this.advance(acct);
    const allowed=owner!==null&&!this.canVisit(acct,owner)&&(space==='field'||!!this.row(owner)?.greenhouse_owned);
    const cells=effect?.cells.filter(([c,r])=>farmCellSpace(c,r)===space);
    const drops=effect?.drops?.filter(d=>farmCellSpace(d.c,d.r)===space&&cells?.some(([c,r])=>c===d.c&&r===d.r));
    return {t:'farm',farm:allowed?this.view(acct,owner!,space):null,
      personal:this.personal(acct,true,controller),at:this.clock(),calendar:farmCalendar(this.clock()),orders:this.orders(acct),vehicle:space==='field'?this.vehicle(acct):null,space,...(effect&&cells?.length?{effect:{...effect,cells,...(drops?{drops}:{})}}:{})};
  }
  truffleTick(owner:number,active:boolean,controller:string,at=this.clock()){const checkpoint=this.truffle.runtimeCheckpoint(owner);try{return this.transaction(()=>this.truffle.tick(owner,active,controller,at));}catch(error){this.truffle.restoreRuntime(owner,checkpoint);throw error;}}
  harvesterTick(owner:number,online:boolean,at=this.clock()){
    if(!online||!this.account(owner))return this.harvester.tick(owner,false,at);
    const checkpoint=this.harvester.checkpoint();
    try{return this.transaction(()=>{this.advance(owner,at);const result=this.harvester.tick(owner,true,at);if(result.changed)this.bump(owner);return result;});}
    catch(error){this.harvester.restore(checkpoint);throw error;}
  }
  private transaction<T>(fn:()=>T):T {
    if(this.transactionDepth)return fn();
    this.db.exec('begin immediate');
    this.transactionDepth++;
    try{const result=fn();this.db.exec('commit');return result;}
    catch(error){this.db.exec('rollback');throw error;}
    finally{this.transactionDepth--;}
  }
  /** Used by active-instance ticks and every state/read/action path; safe to call repeatedly. */
  advance(owner:number,now=this.clock(),force=false):boolean{
    const row=this.row(owner);if(!row||!force&&now-row.last_simulated_at<1000&&farmCalendar(now).dayIndex===farmCalendar(row.last_simulated_at).dayIndex)return false;
    return this.transaction(()=>{const spread=this.specialWoodland.advance(owner,now),woods=this.woodland.advance(owner,now),trees=this.orchard.advance(owner,now),crops=this.simulation.advance(owner,now),pots=this.pots.advance(owner,now),tea=this.tea.advance(owner,now),bees=this.production.advance(owner,now),blocked=this.orchard.refreshBlocked(owner),woodBlocked=this.woodland.refreshBlocked(owner);if(crops)this.clearBlockers(owner);if(bees||trees||blocked||pots||tea||woods||woodBlocked||spread)this.bump(owner);return crops||bees||trees||blocked||pots||tea||woods||woodBlocked||spread;});
  }
  blocker(owner:number,space:FarmSpace='field'):Blocker{
    const key=`${owner}:${space}`,now=this.clock(),cached=this.blockers.get(key);if(cached&&now-cached.at<1000)return cached.value;
    const revision=this.row(owner)?.revision??0;
    if(cached&&cached.revision===revision){cached.at=now;return cached.value;}
    const value=farmSceneBlocker(this.sceneSnapshot(owner,space));this.blockers.set(key,{at:now,revision,value});return value;
  }
  private sceneSnapshot(owner:number,space:FarmSpace){const now=this.clock();return {decorations:this.decorations.list(owner),flooring:this.decorations.floors(owner),plots:this.simulation.plots(owner).map(p=>this.plot(p)),debris:this.simulation.debris(owner),facilities:this.production.list(owner),devices:this.devices(owner),trees:this.orchard.list(owner,now),woodTrees:this.woodland.list(owner,now),pots:this.pots.list(owner,now),tea:this.tea.list(owner,now),giants:this.giants.list(owner),space,tools:this.personal(owner),restoration:this.restoration.state(owner)};}
  /** Resolve server-restored positions against current furniture as well as the private boundary. */
  arrival(owner:number,preferred?:{x:number;y:number},space:FarmSpace='field'):{x:number;y:number}{
    if(this.advance(owner))this.clearBlockers(owner);
    const blocker=this.blocker(owner,space);
    if(preferred&&!blocker.circleBlocked(preferred.x,preferred.y,PLAYER_RADIUS))return {...preferred};
    // The south portal lies between grid centres and remains clear of one-cell facility bases.
    return {...(space==='greenhouse'?FARM_GREENHOUSE_AREA.arrival:FARM_AREA.arrival)};
  }
  private clearBlockers(owner:number){this.blockers.delete(`${owner}:field`);this.blockers.delete(`${owner}:greenhouse`);}
  private bump(owner:number){this.db.prepare('update farm_accounts set revision=revision+1 where acct=?').run(owner);this.clearBlockers(owner);}
  inventoryChanged(owner:number){this.bump(owner);}
  /** Exact storage gestures use the live position and a clear path to this one chest. */
  inventoryAccess(owner:number,pos:Pos,space:FarmSpace,c:number,r:number):string|null{
    if(!this.personal(owner).claimed||this.vehicle(owner)?.mounted||!this.validPos(pos)||this.posSpace(pos)!==space||farmCellSpace(c,r)!==space||!farmInSpace(pos.x,pos.y,space,.5))return '请在自己的当前菜园空间下车后打开箱子';
    const target=farmCellCenter(c,r);if(Math.hypot(pos.x-target.x,pos.y-target.y)>FARM_TOOL_REACH)return '走近箱子再操作';
    const view=this.sceneSnapshot(owner,space),block=farmSceneBlocker({...view,facilities:view.facilities.filter(f=>f.c!==c||f.r!==r)});
    return this.blocker(owner,space).circleBlocked(pos.x,pos.y,PLAYER_RADIUS)||!block.segmentFree(pos,target,0)?'箱子前的通道不通，请走近后再操作':null;
  }
  private validPos(pos:Pos):boolean{return (!pos.b||pos.b===FARM_GREENHOUSE_B) && Number.isFinite(pos.x)&&Number.isFinite(pos.y);}
  private posSpace(pos:Pos):FarmSpace{return pos.b===FARM_GREENHOUSE_B?'greenhouse':'field';}
  private atGate(pos:Pos):boolean {
    return !pos.b&&this.validPos(pos)&&Math.min(Math.hypot(pos.x-FARM_AREA.gate.x,pos.y-FARM_AREA.gate.y),Math.hypot(pos.x-FARM_AREA.arrival.x,pos.y-FARM_AREA.arrival.y))<=5;
  }
  private shop(pos:Pos,kind:'forge'|'seeds'|'kitchen'|'machines'):boolean{return !pos.b&&this.validPos(pos)&&nearFarmWork(pos.x,pos.y)?.kind===kind;}
  greenhouseDoor(acct:number,owner:number|null,pos:Pos,enter:boolean):string|null{
    if(owner===null)return '先进入个人菜园';
    const denied=this.canVisit(acct,owner);if(denied)return denied;
    if(!this.row(owner)?.greenhouse_owned)return '温室尚未建成';
    if(!this.validPos(pos))return '请走到温室门口';
    if(this.vehicles.has(acct))return '先停车下车，再进入温室';
    const target=enter?FARM_GREENHOUSE.door:FARM_GREENHOUSE_AREA.exit;
    if(this.posSpace(pos)!==(enter?'field':'greenhouse')||Math.hypot(pos.x-target.x,pos.y-target.y)>3)return enter?'走到温室南侧正门进入':'走到温室南侧出口离开';
    return null;
  }
  private getPlot(owner:number,c:number,r:number):PlotRow|undefined {
    return this.db.prepare('select * from farm_plots where owner=? and c=? and r=?').get(owner,c,r) as unknown as PlotRow|undefined;
  }
  private settledPlot(owner:number,c:number,r:number,now:number):PlotRow|undefined{
    const p=this.getPlot(owner,c,r);if(p)this.simulation.settle(p,now,this.row(owner)!.last_simulated_at);return p;
  }
  private devices(owner:number):FarmDevice[]{
    return this.db.prepare('select id,kind,c,r,attachment,fertilizer,fertilizer_count as fertilizerCount,scarecrow_variant as scarecrowVariant,scared_count as scaredCount,hat_item as hat from farm_devices where owner=? order by r,c').all(owner) as unknown as FarmDevice[];
  }
  private deviceAt(owner:number,c:number,r:number):FarmDevice|undefined {
    return this.db.prepare('select id,kind,c,r,attachment,fertilizer,fertilizer_count as fertilizerCount,scarecrow_variant as scarecrowVariant,scared_count as scaredCount,hat_item as hat from farm_devices where owner=? and c=? and r=?').get(owner,c,r) as unknown as FarmDevice|undefined;
  }
  private returnDeviceContents(acct:number,device:FarmDevice){
    if(device.attachment){
      const attachment=FARM_SPRINKLER_ATTACHMENTS[device.attachment];if(!attachment)throw Error('Unknown persisted sprinkler attachment');
      this.game.give(acct,attachment.item);
    }
    if(device.fertilizerCount){
      const fertilizer=device.fertilizer?FARM_FERTILIZERS[device.fertilizer]:null;if(!fertilizer)throw Error('Unknown persisted enricher fertilizer');
      this.game.give(acct,fertilizer.item,device.fertilizerCount);
    }
  }
  /** Called only after a seed was consumed successfully; never touches established or regrowing plants. */
  private enrichPlant(p:PlotRow,cropId:string){
    if(p.fertilized||p.fertilizer)return;
    const device=this.devices(p.owner).find(d=>d.kind!=='scarecrow'&&d.attachment==='enricher'&&d.fertilizer&&Object.hasOwn(FARM_FERTILIZERS,d.fertilizer)&&(d.fertilizerCount??0)>0&&!farmPlantFertilizerProblem(FARM_PLANT_BY_ID[cropId],FARM_FERTILIZERS[d.fertilizer].family)&&farmDeviceCoverage(d).some(([c,r])=>c===p.c&&r===p.r));
    if(!device?.fertilizer)return;
    const result=this.db.prepare('update farm_devices set fertilizer_count=fertilizer_count-1,fertilizer=case when fertilizer_count=1 then null else fertilizer end where owner=? and c=? and r=? and fertilizer_count>0').run(p.owner,device.c,device.r);
    if(result.changes!==1)throw Error('Enricher fertilizer changed');
    p.fertilized=1;p.fertilizer=device.fertilizer;
  }
  private autoWater(owner:number,c:number,r:number,now:number):boolean{
    const p=this.settledPlot(owner,c,r,now);if(!p||p.withered_at)return false;
    if(!(farmPlantNaturallyIrrigated(p.crop?FARM_PLANT_BY_ID[p.crop]:null,{space:this.greenhouseAt(owner,c,r)?'greenhouse':'field',medium:'ground',c,r}))&&!(farmCalendar(now).weather==='rain'&&!this.greenhouseAt(owner,c,r))&&!this.devices(owner).some(d=>d.kind!=='scarecrow'&&farmDeviceCoverage(d).some(([x,y])=>x===c&&y===r)))return false;
    return this.waterPlot(p,now,farmCalendar(now).nextDayAt);
  }
  private waterPlot(p:PlotRow,now:number,until=now+farmWaterDurationMs(p.fertilizer)):boolean{
    if(p.withered_at||p.crop&&FARM_PLANT_BY_ID[p.crop]?.waterRequirement==='none'||soilRetains(p)||p.moist_until>=until)return false;
    p.moist_until=until;activateSoilWater(p,now);if(p.crop&&!p.watered_at)p.watered_at=now;
    this.simulation.predict(p,now);this.simulation.save(p);return true;
  }
  private seedInput(acct:number,cropId:string,item?:string){return farmSeedInputPlan(cropId,Object.fromEntries(farmSeedItemsForCrop(cropId).map(id=>[id,this.game.count(acct,id)])),item);}
  private plant(p:PlotRow,cropId:string,now:number,seedSource:FarmSeedGroupId|null=null){
    const crop=FARM_PLANT_BY_ID[cropId];
    const row=this.row(p.owner)!;
    this.enrichPlant(p,cropId);if(crop.waterRequirement!=='none')activateSoilWater(p,now);
    p.crop=crop.id;p.seed_source=seedSource;p.planted_at=now;p.watered_at=soilWet(p,now)?now:0;p.ready_at=0;p.cycle=randomUUID();p.stolen=0;p.tutorial=0;
    p.growth_ms=0;p.growth_target_ms=crop.minutes*60_000*farmGrowthMultiplier(row.profession,farmLevel(row.xp),p.fertilizer)*farmPaddyGrowthMultiplier(crop.id,p.c,p.r);p.growth_at=now;p.withered_at=0;p.harvest_count=0;p.bird_loss=0;p.migration_shield=0;
    this.simulation.predict(p,now);this.simulation.save(p);this.autoWater(p.owner,p.c,p.r,now);
  }
  private ready(p:PlotRow,now=this.clock()):boolean{return !!p.crop&&!p.withered_at&&p.growth_target_ms>0&&(p.growth_ms>=p.growth_target_ms||p.ready_at>0&&now>=p.ready_at);}
  /** Active harvest XP hook; autonomous harvest never calls this. */
  private awardActiveHarvestXp(owner:number,xp:number){this.mastery.award(owner,xp,1);}
  private harvest(p:PlotRow,now:number,automaticDrops?:{item:string;count:number}[]):{amount:number;drops:FarmDrop[]}{
    const crop=FARM_PLANT_BY_ID[p.crop!],row=this.row(p.owner)!,plan=farmPlotHarvestPlan(p,row.xp),yieldCount=plan.amount,drops=automaticDrops?.map(d=>({...d,c:p.c,r:p.r}))??plan.drops;
    const harvestBonus=automaticDrops?0:this.blessings.harvestBonus(p.owner,crop.id,yieldCount,now);
    if(!automaticDrops){if(harvestBonus)drops.push({c:p.c,r:p.r,item:crop.item,count:harvestBonus});for(const drop of drops)this.game.give(p.owner,drop.item,drop.count);this.awardActiveHarvestXp(p.owner,crop.xp);}
    p.harvest_count++;p.cycle=randomUUID();p.stolen=0;p.bird_loss=0;p.growth_ms=0;p.growth_at=now;p.ready_at=0;p.migration_shield=0;
    if(crop.regrowMinutes&&!p.tutorial){
      p.planted_at=now;p.watered_at=soilWet(p,now)?now:0;p.growth_target_ms=crop.regrowMinutes*60_000*farmGrowthMultiplier(row.profession,farmLevel(row.xp),p.fertilizer);
      this.simulation.predict(p,now);
    }else{p.crop=null;p.seed_source=null;p.planted_at=0;p.watered_at=0;p.growth_target_ms=0;p.tutorial=0;}
    this.simulation.save(p);return {amount:yieldCount+harvestBonus,drops};
  }
  /** Shared by basket and scythe collection: visitors take one normal unit without changing the crop cycle or XP. */
  private steal(acct:number,p:PlotRow,now:number):{drop:FarmDrop}|{error:string}{
    const crop=FARM_PLANT_BY_ID[p.crop!];
    if(crop.visitorHarvest===false)return {error:crop.wild?'野生小收成留给主人，你仍可以帮忙浇水':'珍稀单果留给主人，你仍可以帮忙浇水'};
    if(p.tutorial)return {error:'这株是主人的新手样田，不能摘取'};
    if(p.stolen+p.bird_loss>=Math.floor(crop.yield*.2))return {error:'这茬可摘份额已经用完，剩下的留给主人'};
    if(this.db.prepare('select 1 from farm_steals where acct=? and owner=? and c=? and r=? and cycle=?').get(acct,p.owner,p.c,p.r,p.cycle))return {error:'这株这次已经摘过了'};
    if(this.remaining(acct,p.owner,now)<=0)return {error:'今天可摘的份额已用完，下次再来看看'};
    this.db.prepare('insert into farm_steals(acct,owner,c,r,cycle,at) values(?,?,?,?,?,?)').run(acct,p.owner,p.c,p.r,p.cycle,now);
    this.db.prepare('update farm_plots set stolen=stolen+1 where owner=? and c=? and r=?').run(p.owner,p.c,p.r);
    this.game.give(acct,crop.item);this.visits.record(acct,p,crop.item,1,now);return {drop:{c:p.c,r:p.r,item:crop.item,count:1}};
  }
  private stealPot(acct:number,p:PotRow,now:number):{drop:FarmDrop}|{error:string}{
    const crop=FARM_PLANT_BY_ID[p.crop!];if(crop.visitorHarvest===false)return {error:crop.wild?'野生小收成留给主人，你仍可以帮忙浇水':'珍稀单果留给主人，你仍可以帮忙浇水'};if(p.stolen>=Math.floor(crop.yield*.2))return {error:'这茬可摘份额已经用完，剩下的留给主人'};
    if(this.db.prepare("select 1 from farm_steals where acct=? and owner=? and target_kind='pot' and target_id=? and cycle=?").get(acct,p.owner,p.id,p.cycle))return {error:'这盆本茬已经摘过一份'};
    if(this.remaining(acct,p.owner,now)<=0)return {error:'今天可摘的份额已经用完'};
    this.db.prepare("insert into farm_steals(acct,owner,c,r,cycle,at,target_kind,target_id) values(?,?,?,?,?,?,'pot',?)").run(acct,p.owner,p.c,p.r,p.cycle,now,p.id);p.stolen++;this.pots.save(p,true);this.game.give(acct,crop.item);this.visits.record(acct,p,crop.item,1,now);return {drop:{c:p.c,r:p.r,item:crop.item,count:1}};
  }
  private clearPlant(p:PlotRow){
    p.crop=null;p.seed_source=null;p.planted_at=0;p.watered_at=0;p.ready_at=0;p.cycle='';p.stolen=0;p.tutorial=0;p.growth_ms=0;p.growth_target_ms=0;p.withered_at=0;p.harvest_count=0;p.bird_loss=0;p.migration_shield=0;
    this.simulation.save(p);
  }
  private scythe(acct:number,m:Extract<FarmMsg,{op:'act'}>,pos:Pos,owner:number,now:number):FarmResult{
    const mine=acct===owner,cells:[number,number][]=[],drops:FarmDrop[]=[];let cleaned=0,harvested=0,xp=0,denied='';
    for(const [c,r]of farmScytheFootprint(m.c,m.r,m.dir,true,this.row(acct)?.scythe_grade??0)){
      if(this.validTarget(acct,owner,pos,c,r,m.dir)||this.decorations.occupied(owner,c,r)||this.woodland.at(owner,c,r)||this.orchard.at(owner,c,r)||this.tea.at(owner,c,r)||this.giants.at(owner,c,r)||this.deviceAt(owner,c,r)||this.production.at(owner,c,r))continue;
      const pot=this.pots.at(owner,c,r);
      if(pot){this.pots.settle(pot,now);if(pot.withered_at&&mine){this.pots.clear(pot);cells.push([c,r]);cleaned++;}else if(pot.crop&&farmScytheCanHarvest(FARM_PLANT_BY_ID[pot.crop],this.row(acct)?.scythe_grade??0)&&this.pots.ready(pot)){const crop=FARM_PLANT_BY_ID[pot.crop];if(mine){drops.push(...this.pots.harvest(pot,now));xp+=crop.xp;}else{const result=this.stealPot(acct,pot,now);if('error'in result){denied ||= result.error;continue;}drops.push(result.drop);}cells.push([c,r]);harvested++;}continue;}
      const p=this.settledPlot(owner,c,r,now),debris=this.simulation.debrisAt(owner,c,r);
      if(p?.crop&&!p.withered_at){
        const crop=FARM_PLANT_BY_ID[p.crop];if(!farmScytheCanHarvest(crop,this.row(acct)?.scythe_grade??0)||!this.ready(p,now))continue;
        if(mine){const result=this.harvest(p,now);drops.push(...result.drops);xp+=crop.xp;}else{
          const result=this.steal(acct,p,now);if('error'in result){denied ||= result.error;continue;}drops.push(result.drop);
        }
        cells.push([c,r]);harvested++;continue;
      }
      if(!mine)continue;
      if(p?.withered_at){
        this.clearPlant(p);cells.push([c,r]);cleaned++;continue;
      }
      if(debris?.kind==='weed'){
        this.db.prepare('delete from farm_debris where owner=? and c=? and r=?').run(owner,c,r);
        for(const drop of [...Object.entries(FARM_DEBRIS.weed.drops).map(([item,count])=>({item,count})),...this.seedGroups.weedDrops()]){this.game.give(acct,drop.item,drop.count);drops.push({...drop,c,r});}
        cells.push([c,r]);cleaned++;
      }
    }
    if(!cells.length)return {toast:denied||'范围内没有可清理的杂草、枯株或成熟的镰刀作物'};
    this.bump(owner);
    return {changed:true,ownerChanged:owner,effect:{tool:'scythe',cells,...(drops.length?{drops}:{})},
      toast:[harvested?mine?`收割${harvested}格，农耕经验 +${xp}`:`摘到${harvested}份，剩下的留给主人`:'',cleaned?`清理了${cleaned}格杂草或枯株`:''].filter(Boolean).join('；')};
  }
  private greenhouseAt(owner:number,c:number,r:number):boolean{return farmGreenhouseCell(c,r)&&!!this.row(owner)?.greenhouse_owned;}
  private today(){return new Date(this.clock()+8*3600_000).toISOString().slice(0,10);}
  private orderRecord(row:OrderRow):FarmOrder{
    const order=JSON.parse(row.json) as FarmOrder;
    const box=row.status==='active'?this.orderBox.contents(row.acct,row.id):{};
    return {...order,id:row.id,tpl:row.tpl,acceptedAt:row.accepted_at,status:row.status==='done'?'done':'active',...(Object.keys(box).length?{box}:{})};
  }
  receiveDeliveryCargo(acct:number,order:FarmOrder,items:Record<string,number>){return this.orderBox.receiveCargo(acct,order,items);}
  orders(acct:number):FarmOrderState{
    const rows=this.db.prepare('select * from farm_orders where acct=? and (status=? or id like ?) order by accepted_at,id')
      .all(acct,'active',`${this.today()}:%`) as unknown as OrderRow[];
    const existing=new Set(rows.map(r=>r.id));
    const calendar=farmCalendar(this.clock()),productionLevel=farmLevel(this.row(acct)?.xp??0),supplyContext={level:productionLevel,greenhouseOwned:!!this.row(acct)?.greenhouse_owned},crops=FARM_CROPS.filter(c=>c.produceType!=='flower'&&c.foodSupply!==false&&farmCropSupplyEligible(c,calendar.season,supplyContext)),flowers=FARM_CROPS.filter(c=>c.produceType==='flower'&&c.seasons.includes(calendar.season));
    // Keep the first short order and novice ingredients stable; established growers rotate across the season.
    const orderDay=Math.floor(Date.parse(this.today())/DAY_MS),rotation=((calendar.year-1)*7+calendar.day-1)%crops.length,main=productionLevel>=2?crops[rotation]:crops[1],side=productionLevel>=2?crops[(rotation+1)%crops.length]:crops[0];
    const flowerRotation=productionLevel>=3&&calendar.season!=='winter'&&flowers.length>0;
    // Count this season's actual food-processing slots, so a seven-crop list cannot alias a 28-day year.
    const epochOrderDay=Math.floor((FARM_EPOCH+8*3600000)/DAY_MS),seasonIndex=FARM_SEASONS.indexOf(calendar.season),seasonStart=epochOrderDay+(calendar.year-1)*28+seasonIndex*7;
    const eligible=(day:number)=>!flowerRotation||day%4>=2,perSeason=Array.from({length:7},(_,i)=>seasonStart+i).filter(eligible).length;
    const processingTurn=(calendar.year-1)*perSeason+Array.from({length:Math.max(0,Math.min(7,orderDay-seasonStart))},(_,i)=>seasonStart+i).filter(eligible).length;
    const processingKind=productionLevel>=4?'juicer':'preserves_jar',processingCrops=FARM_CROPS.filter(c=>c.processedSupply!==false&&farmCropSupplyEligible(c,calendar.season,supplyContext)&&!!farmProductionOutput(processingKind,c.id));
    const processingCrop=processingCrops[processingTurn%processingCrops.length],processing=productionLevel>=3&&processingCrop?farmProductionOutput(processingKind,processingCrop.id):null;
    const seasonalInputs:Record<string,number>[]=[{[crops[0].item]:4},{[main.item]:4,[side.item]:2},processing?{[processing.item]:2}:{[crops[0].item]:6,[crops[1].item]:3}];
    let thirdTitle='社团当季食材采购';
    if(flowerRotation){
      if(orderDay%4===0){const slots=Array.from({length:7},(_,i)=>seasonStart+i).filter(day=>day%4===0).length,prior=Array.from({length:Math.max(0,Math.min(7,orderDay-seasonStart))},(_,i)=>seasonStart+i).filter(day=>day%4===0).length;seasonalInputs[2]={[flowers[((calendar.year-1)*slots+prior)%flowers.length].item]:5};thirdTitle='社团花艺布置';}
      else if(orderDay%4===1){seasonalInputs[2]={farm_honey:2};thirdTitle='社团蜂蜜备餐';}
    }
    const offers:FarmOrder[]=this.personal(acct).claimed?FARM_ORDER_TEMPLATES.map((t,index)=>({
      id:`${this.today()}:${t.id}`,tpl:t.id,title:index===2?thirdTitle:t.title,input:seasonalInputs[index],coins:t.coins,rep:t.rep,place:t.place,status:'offer' as const,
    })).filter(o=>!existing.has(o.id)):[];
    const orchardId=`${this.today()}:orchard`;
    if(this.personal(acct).claimed&&!existing.has(orchardId)){
      const bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}|undefined)?.bag??'{}') as Record<string,number>;
      const greenhouse=!!this.row(acct)?.greenhouse_owned;
      const producing=new Set(this.orchard.list(acct,this.clock()).filter(t=>t.stage===4&&(farmCellSpace(t.c,t.r)==='greenhouse'?greenhouse:FARM_FRUIT_TREES[t.kind].season===calendar.season)).map(t=>t.kind));
      const facilities=new Set((this.db.prepare("select distinct kind from farm_facilities where owner=? and kind in ('preserves_jar','juicer')").all(acct) as {kind:string}[]).map(f=>f.kind));
      const candidates=Object.entries(FARM_FRUIT_TREES).map(([kind,tree])=>{
        const growing=producing.has(kind as keyof typeof FARM_FRUIT_TREES),stock=farmCropVariants(tree.fruit).reduce((sum,item)=>sum+Math.max(0,bag[item]??0),0);
        const options:{title:string;input:Record<string,number>;coins:number}[]=[];
        const fresh=growing?3:Math.min(3,stock);
        if(fresh)options.push({title:`食堂鲜果采购 · ${tree.name}`,input:{[tree.fruit]:fresh},coins:Math.ceil(16*fresh/3)});
        for(const[facility,label,unitCoins]of [['preserves_jar','果酱',10],['juicer','果饮',12]] as const){
          const output=farmProductionOutput(facility,kind)!;
          const quantity=facilities.has(facility)&&(growing||stock>0)?2:Math.min(2,Math.max(0,bag[output.item]??0));
          if(quantity)options.push({title:`社团${label}采购 · ${tree.name}`,input:{[output.item]:quantity},coins:unitCoins*quantity});
        }
        return options;
      }).filter(options=>options.length>0);
      // One stable daily identity prevents changing stock or equipment from rerolling a second orchard reward.
      if(candidates.length){const options=candidates[orderDay%candidates.length],choice=options[Math.floor(orderDay/candidates.length)%options.length];offers.push({id:orchardId,tpl:'orchard',...choice,rep:2,place:orderDay%2?'canteen2':'canteen1',status:'offer'});}
    }
    const soyId=`${this.today()}:soy`;
    if(this.personal(acct).claimed&&!existing.has(soyId)){
      const options=[{item:'farm_soymilk',name:'自种豆浆',count:2,coins:12},{item:'farm_tofu',name:'自制豆腐',count:2,coins:14},{item:'farm_tofu_rice',name:'豆腐菜饭',count:2,coins:18},{item:'farm_okara_pancake',name:'豆渣饼',count:2,coins:14}].filter(o=>this.game.count(acct,o.item)>=o.count);
      if(options.length){const choice=options[orderDay%options.length];offers.push({id:soyId,tpl:'soy',title:'食堂豆制品补货 · '+choice.name,input:{[choice.item]:choice.count},coins:choice.coins,rep:2,place:orderDay%2?'canteen2':'canteen1',status:'offer'});}
    }
    const fungiId=`${this.today()}:fungi`;
    if(this.personal(acct).claimed&&!existing.has(fungiId)){
      const inventory=this.db.prepare('select bag,found from accounts where id=?').get(acct) as {bag:string;found:string},stock=JSON.parse(inventory.bag) as Record<string,number>,found=JSON.parse(inventory.found||'{}') as Record<string,number>;
      const facilities=this.production.list(acct,true),logs=facilities.filter(f=>f.kind==='mushroom_log'),options:{title:string;input:Record<string,number>;coins:number}[]=[];
      for(const base of FARM_EDIBLE_MUSHROOM_BASES){
        const variants=farmMushroomQualityItems(base),available=variants.reduce((n,id)=>n+(stock[id]??0),0),known=variants.some(id=>(found[id]??0)>0);
        const source=base==='forage_magmacap'?!!this.personal(acct).greenhouseOwned&&available+facilities.filter(f=>f.kind==='magma_bed'&&farmCellSpace(f.c,f.r)==='greenhouse').reduce((sum,f)=>sum+(f.magmaBed?.batch?.count??0),0)>=3:logs.some(log=>base==='forage_morel'?(log.mushroomLog?.neighbors.matureKinds.oak??0)>0:base==='forage_chanterelle'?(log.mushroomLog?.neighbors.matureKinds.pine??0)>0:true);
        if(available>=3||known&&source)options.push({title:`食堂菌物采购 · ${FARM_MUSHROOM_NAMES[base]}`,input:{[base]:3},coins:18});
      }
      for(const kind of ['wild_commonmushroom','purplemushroom','morel','chanterelle','magmacap'])if((stock['farm_dried_'+kind]??0)>=1)options.push({title:'食堂菌物采购 · 菌菇干',input:{['farm_dried_'+kind]:1},coins:18});
      if((stock.farm_fried_mushroom??0)>=2)options.push({title:'食堂菌物采购 · 香煎双菇',input:{farm_fried_mushroom:2},coins:20});
      if(options.length)offers.push({id:fungiId,tpl:'fungi',...options[orderDay%options.length],rep:2,place:orderDay%2?'canteen2':'canteen1',status:'offer'});
    }
    const truffleId=`${this.today()}:truffle_oil`;
    if(this.personal(acct).claimed&&!existing.has(truffleId)){
      const account=this.db.prepare('select bag,found from accounts where id=?').get(acct) as {bag:string;found:string},stock=JSON.parse(account.bag) as Record<string,number>,found=JSON.parse(account.found||'{}') as Record<string,number>;
      if(this.truffle.state(acct).qualified||(stock.farm_truffle_oil??0)>0||(found.farm_truffle_oil??0)>0){const side=orderDay%2?'crop_potato':'farm_rice';offers.push({id:truffleId,tpl:'truffle_oil',title:'食堂调味油采购',input:{farm_truffle_oil:1,[side]:2},coins:28,rep:2,place:orderDay%2?'canteen2':'canteen1',status:'offer'});}
    }
    return {firstSupply:this.firstSupply.state(acct),offers,active:rows.filter(r=>r.status==='active').map(r=>this.orderRecord(r)),completedToday:this.game.dailyCompleted(acct,this.clock()),limit:QUESTS_PER_DAY};
  }
  vehicle(acct:number):FarmVehicle|null{const run=this.vehicles.get(acct);return run?{...run.view}:null;}
  stopVehicle(acct:number){this.vehicles.delete(acct);this.charges.delete(acct);}

  /** Called only after the server accepts movement in this account's own farm. Never trusts a client cell list. */
  drive(acct:number,pos:Pos,dir:number):FarmResult{
    const run=this.vehicles.get(acct);if(!run)return {};
    const now=this.clock();
    if(!this.account(acct)||!this.personal(acct).tractorOwned||pos.b||!this.validPos(pos)||farmSpaceBlocker.circleBlocked(pos.x,pos.y,.3)){
      this.stopVehicle(acct);return {ownerChanged:acct,toast:'农机已停止作业'};
    }
    if(!Number.isInteger(dir)||dir<0||dir>3)return {};
    if(this.blocker(acct).circleBlocked(pos.x,pos.y,PLAYER_RADIUS)){
      run.view.working=false;run.lastAt=now;return {ownerChanged:acct,toast:'前方无法通行，农机附件已停止作业'};
    }
    const distance=Math.hypot(pos.x-run.view.x,pos.y-run.view.y),elapsed=now-run.lastAt;
    if(elapsed<0)return {};
    // Defence in depth: a trusted move still cannot make the implement bridge a teleport or a long missed gap.
    const budget=FARM_TRACTOR.speed*Math.min(1,elapsed/1000)+.6;
    if(distance>budget){
      run.view.x=pos.x;run.view.y=pos.y;run.view.dir=dir;run.view.working=false;
      run.lastAt=now;run.workAt=now;run.workX=pos.x;run.workY=pos.y;
      return {ownerChanged:acct,toast:'农机位置变化过大，附件已关闭'};
    }
    run.view.x=pos.x;run.view.y=pos.y;run.view.dir=dir;run.lastAt=now;
    if(!run.view.working){run.workX=pos.x;run.workY=pos.y;run.workAt=now;return {};}
    if(distance<.01||now-run.workAt<200)return {};
    this.advance(acct,now);
    const from=farmCellAt(run.workX,run.workY),to=farmCellAt(pos.x,pos.y);
    const span=Math.max(Math.abs(to.c-from.c),Math.abs(to.r-from.r));
    run.workAt=now;run.workX=pos.x;run.workY=pos.y;
    if(span>3){run.view.working=false;return {ownerChanged:acct,toast:'行进距离过大，附件已关闭，请重新开启'};}
    const workCells=new Map<string,[number,number]>();
    for(let step=0;step<=span;step++){
      const ratio=span?step/span:1,c=Math.round(from.c+(to.c-from.c)*ratio),r=Math.round(from.r+(to.r-from.r)*ratio);
      for(const cell of farmMachineFootprint(c,r,dir))workCells.set(cell.join(','),cell);
    }
    const successful:string[]=[],cells:[number,number][]=[],drops:FarmDrop[]=[];
    try{
      const result=this.transaction(()=>{
        this.orchard.advance(acct,now);
        let waterLeft=this.personal(acct).waterLeft;
        const tool=run.view.tool,seedRequest:SeedRequest=run.view.seedSource?{seedSource:run.view.seedSource,item:run.view.seedItem}:{crop:run.view.crop,item:run.view.seedItem};
        for(const [c,r] of workCells.values()){
          if(this.decorations.occupied(acct,c,r)||this.row(acct)?.greenhouse_owned&&farmGreenhouseExteriorCell(c,r)||this.restoration.reserved(acct)&&farmRestorationCell(c,r)||this.deviceAt(acct,c,r)||this.production.at(acct,c,r)||this.woodland.at(acct,c,r)||this.orchard.at(acct,c,r)||this.tea.at(acct,c,r)||this.pots.at(acct,c,r)||this.giants.at(acct,c,r)||this.simulation.debrisAt(acct,c,r))continue;
          const p=this.settledPlot(acct,c,r,now);
          const key=`${tool}:${c},${r}:${p?.cycle??''}:${p?.crop??''}:${p?.watered_at??0}:${tool==='seed'?(run.view.seedSource??run.view.crop):''}`;
          if(run.seen.has(key))continue;
          let changed=false;
          if(tool==='hoe'){
            if(!p){this.db.prepare('insert into farm_plots(owner,c,r) values(?,?,?)').run(acct,c,r);changed=true;}
          }else if(tool==='seed'){
            if(p&&!p.crop&&!this.seedGroups.problem(acct,seedRequest,farmCalendar(now).season,false)){const plan=this.seedGroups.resolve(acct,seedRequest,farmCalendar(now).season,false);if(plan.plant.trellis)throw Error('Invalid machine crop');if(!this.game.take(acct,plan.item))throw Error('Tractor seeds changed');this.plant(p,plan.plant.id,now,plan.source);changed=true;}
          }else if(tool==='water'){
            if(p?.crop&&!p.withered_at&&!soilWet(p,now)&&waterLeft>0&&farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop],{space:'field',medium:'ground',c,r})){
              if(this.waterPlot(p,now)){waterLeft--;changed=true;}
            }
          }else if(tool==='harvest'){
            if(p&&this.ready(p)){
              drops.push(...this.harvest(p,now).drops);changed=true;
            }
          }
          if(changed){successful.push(key);cells.push([c,r]);}
        }
        if(!cells.length)return {};
        if(tool==='water')this.db.prepare('update farm_accounts set water_left=? where acct=?').run(waterLeft,acct);
        this.orchard.refreshBlocked(acct);this.bump(acct);return {changed:true,ownerChanged:acct,effect:{tool,cells,...(drops.length?{drops}:{})}};
      });
      for(const key of successful)run.seen.add(key);
      const exhausted=run.view.tool==='seed'&&this.game.count(acct,run.view.seedItem??FARM_CROP_BY_ID[run.view.crop]?.seed??'')<1?'种子已用完，播种附件已停止；可继续驾驶或去种子铺补种':
        run.view.tool==='water'&&this.personal(acct).waterLeft<=0?'水壶已空，喷水附件已停止；回菜园入口补水后再开工':null;
      if(exhausted){run.view.working=false;return {...result,ownerChanged:acct,toast:exhausted};}
      return result;
    }catch(error){console.warn('[farming] tractor operation rolled back',error);return {toast:'农机本次作业未完成，材料未扣除'};}
  }
  private validTarget(acct:number,owner:number|null,pos:Pos,c:number,r:number,dir:number,device=false):string|null {
    if(owner===null)return '先进入自己的菜园';
    const denied=this.canVisit(acct,owner);if(denied)return denied;
    const space=this.posSpace(pos);
    if(!this.validPos(pos)||!farmInSpace(pos.x,pos.y,space,.5))return '请在菜园对应空间里使用农具';
    if(!(device?farmDeviceCellValid(c,r):farmCellValid(c,r)||!!this.pots.at(owner,c,r))||farmCellSpace(c,r)!==space||!Number.isInteger(dir)||dir<0||dir>3)return '这不是当前空间可操作的田格';
    if(space==='greenhouse'&&!this.row(owner)?.greenhouse_owned)return '温室尚未建成';
    if(this.giants.at(owner,c,r))return '这里被巨型作物占用，请选斧头开采';
    if(space==='field'&&this.restoration.reserved(owner)&&farmRestorationCell(c,r))return '这里是温室修复保留区，请点击旧址目标进行修复';
    if(space==='field'&&this.row(owner)?.greenhouse_owned&&farmGreenhouseExteriorCell(c,r))return '这里是温室房屋，请从正门进入室内耕种';
    const target=farmCellCenter(c,r);
    if(Math.hypot(pos.x-target.x,pos.y-target.y)>FARM_TOOL_REACH)return '走近一点再操作';
    return null;
  }
  private gardenTarget(acct:number,c:number,r:number,pos:Pos):string|null{
    if(!this.validPos(pos)||!farmPotCellValid(c,r)||farmCellSpace(c,r)!==this.posSpace(pos)||!farmInSpace(pos.x,pos.y,this.posSpace(pos),.5))return '请在当前菜园空间选择有效位置';
    if(this.posSpace(pos)==='greenhouse'&&!this.row(acct)?.greenhouse_owned)return '温室尚未修好';
    if(this.posSpace(pos)==='field'&&(this.row(acct)?.greenhouse_owned&&farmGreenhouseExteriorCell(c,r)||this.restoration.reserved(acct)&&farmRestorationCell(c,r)))return '这里是温室或修复保留区';
    const p=farmCellCenter(c,r);return Math.hypot(pos.x-p.x,pos.y-p.y)>FARM_TOOL_REACH?'走近目标位置再操作':null;
  }
  private gardenOccupied(owner:number,c:number,r:number,ignorePot?:string,ignoreTea?:string){return !!(this.decorations.occupied(owner,c,r)||this.giants.at(owner,c,r)||this.getPlot(owner,c,r)?.crop||this.deviceAt(owner,c,r)||this.production.at(owner,c,r)||this.woodland.at(owner,c,r)||this.orchard.at(owner,c,r)||this.simulation.debrisAt(owner,c,r)||this.pots.at(owner,c,r)&&this.pots.at(owner,c,r)!.id!==ignorePot||this.tea.at(owner,c,r)&&this.tea.at(owner,c,r)!.id!==ignoreTea);}
  /** Only placement/movement creates a candidate, inside the same transaction as inventory consumption. */
  private checkPlacement(acct:number,m:FarmMsg,pos:Pos,owner:number|null,now:number,occupants:{x:number;y:number}[]):string|null{
    if(owner!==acct||this.vehicles.has(acct))return null;
    if('c'in m&&m.c!==undefined&&(!Number.isInteger(m.c)||!Number.isInteger(m.r)||farmCellSpace(m.c,m.r!)!==this.posSpace(pos)))return '请在当前空间选择整数格位置';
    if('c'in m&&typeof m.c==='number'&&typeof m.r==='number'){
      const blocksFloor=['wood-plant','tree-plant','pot-place','pot-move','tea-move'].includes(m.op)||m.op==='tea-plant'&&!m.potId||m.op==='act'&&(m.tool==='seed'||m.tool==='hoe');
      const blocksUpper=blocksFloor||m.op==='facility-place'||m.op==='device-place';
      if(blocksUpper&&this.decorations.occupied(acct,m.c,m.r,blocksFloor))return '这里已有路面或布置物，请先收回再操作';
    }
    const relevant=['wood-plant','facility-place','device-place','tree-plant','tea-plant','tea-move','pot-place','pot-move','pot-seed','greenhouse-prepare'].includes(m.op)||m.op==='act'&&m.tool==='seed'&&!!FARM_CROP_BY_ID[m.crop??'']?.trellis;
    if(!relevant)return null;const before=this.view(acct,acct,this.posSpace(pos)),after:FarmView=structuredClone(before);
    if(m.op==='wood-plant'){const error=farmWoodPlacementProblem(before,m.c,m.r);if(error)return error;after.woodTrees=[...(after.woodTrees??[]),{id:'candidate',kind:m.kind,c:m.c,r:m.r,plantedAt:now,growthMs:0,lastAt:now,stage:0,fertilized:false,blocked:false,matureAt:null,matureExpectedAt:now+FARM_WOODLAND_RULES.growthMs,nextStageAt:now+1800000}];return farmPlacementProblem(before,after,occupants);}
    if(m.op==='facility-place')after.facilities!.push({id:'candidate',kind:m.kind,c:m.c,r:m.r});
    else if(m.op==='device-place')after.devices!.push({id:'candidate',kind:m.kind,c:m.c,r:m.r});
    else if(m.op==='tree-plant'){if(!Object.hasOwn(FARM_FRUIT_TREES,m.kind))return null;const seed=farmSaplingIdentity(m.item);if(!seed||seed.kind!==m.kind)return null;after.trees!.push({saplingQuality:seed.quality,growthRate:seed.rate,qualityAgeMs:0,returnSapling:farmSaplingItem(m.kind,seed.quality),returnQuality:seed.quality,matureExpectedAt:now+FARM_ORCHARD_RULES.matureMs/seed.rate,nextQualityAt:null,id:'candidate',kind:m.kind,c:m.c,r:m.r,growthMs:0,stage:0,blocked:false,matureAt:null,fruitCount:0,fruitProgressMs:0,nextFruitAt:null,quality:'normal',status:'growing'});}
    else if(m.op==='pot-place')after.pots!.push({id:'candidate',revision:0,c:m.c,r:m.r,plantId:null,crop:null,tea:null,fertilizer:null,moistUntil:0});
    else if(m.op==='pot-move'){const p=after.pots!.find(p=>p.id===m.id);if(!p)return null;p.c=m.c;p.r=m.r;if(p.crop){p.crop.c=m.c;p.crop.r=m.r;}if(p.tea){p.tea.c=m.c;p.tea.r=m.r;}}
    else if(m.op==='tea-move'){const p=after.tea!.find(p=>p.id===m.id);if(!p)return null;p.c=m.c;p.r=m.r;}
    else if(m.op==='tea-plant'){
      const pot=m.potId?after.pots!.find(p=>p.id===m.potId):undefined;if(m.potId&&!pot)return null;
      const tea={id:'candidate',revision:0,c:pot?.c??m.c!,r:pot?.r??m.r!,plantedAt:now,matureAt:now+FARM_TEA_RULES.matureMs,lastYieldDay:-1,leafCount:0,stage:0 as const,status:'growing' as const,nextLeafAt:null};if(pot)pot.tea={...tea,potId:pot.id};else after.tea!.push(tea);
    }else if(m.op==='pot-seed'){const p=after.pots!.find(p=>p.id===m.id);if(!p)return null;p.crop={c:p.c,r:p.r,crop:m.crop??null,plantedAt:now,wateredAt:0,readyAt:0,cycle:'candidate',stolen:0};}
    else if(m.op==='greenhouse-prepare'){if(!after.restoration||after.restoration.reserved)return null;after.restoration.reserved=true;}
    else if(m.op==='act'){const p=after.plots.find(p=>p.c===m.c&&p.r===m.r);if(!p)return null;p.crop=m.crop!;p.witheredAt=0;}
    return farmPlacementProblem(before,after,occupants);
  }

  private actionCooldown(acct:number,m:FarmMsg){const tool='tool'in m?m.tool:null;return farmToolDuration(ACT_COOLDOWN,tool==='hoe'||tool==='axe'||tool==='pickaxe'?this.mastery.effect(acct,tool):null);}
  handle(acct:number,m:FarmMsg,pos:Pos,owner:number|null,space:FarmSpace='field',context?:{occupants:{x:number;y:number}[];controller?:string}):FarmResult {
    if(!this.account(acct))return {toast:'请先登录账号'};
    if(space!==this.posSpace(pos)||space==='greenhouse'&&(owner===null||!this.row(owner)?.greenhouse_owned||!!this.canVisit(acct,owner)))return {toast:'当前农田空间无效，请从温室门口进入'};
    const now=this.clock();
    if(!['state','cancel','enter','leave','start','greenhouse-enter','greenhouse-leave'].includes(m.op)){
      if(!('rid'in m)||!ridOk(m.rid))return {toast:'操作编号无效，请重新操作'};
      if(this.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(acct,m.rid))return {toast:'这个操作已处理，状态已刷新'};
      if((m.op==='act'||m.op==='pot-act')&&now-(this.lastAction.get(acct)??-Infinity)<this.actionCooldown(acct,m))return {toast:'动作太快了，稍等一下'};
    }
    if(m.op==='chest-rename'){const problem=this.production.nameProblem(m.name);if(problem)return {toast:problem};}
    this.advance(acct,now);
    if(owner!==null&&owner!==acct&&!this.canVisit(acct,owner))this.advance(owner,now);
    if(m.op==='state')return {};
    if(m.op==='cancel'){this.charges.delete(acct);this.truffle.cancelDig(acct,context?.controller);return {};}
    if(m.op==='enter'||m.op==='leave')return {toast:'请从菜园入口进入或离开'};
    if(m.op==='greenhouse-enter'||m.op==='greenhouse-leave')return {toast:this.greenhouseDoor(acct,owner,pos,m.op==='greenhouse-enter')??'请从温室门口切换空间'};
    if(m.op==='start'){
      if(this.vehicles.has(acct))return {toast:'先停车下车，再使用手持农具'};
      if(m.tool!=='hoe'&&m.tool!=='water')return {toast:'请选择锄头或水壶'};
      const toolProblem=this.mastery.revisionProblem(acct,m.tool,m.toolRevision);if(toolProblem)return {toast:toolProblem};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,m.dir);if(error)return {toast:error};
      if(!this.personal(acct).claimed)return {toast:'先领取自己的农具'};
      if(m.tool==='hoe'&&owner!==acct)return {toast:'不能翻动别人的农田'};
      const pot=this.pots.at(owner!,m.c,m.r);this.charges.set(acct,{grade:this.personal(acct)[m.tool],toolRevision:this.mastery.tools(acct)[m.tool].revision,owner:owner!,tool:m.tool,c:m.c,r:m.r,dir:m.dir,at:now,...(pot?{potId:pot.id,plantId:pot.plant_id}:{})});
      return {};
    }
    if(!ridOk(m.rid))return {toast:'操作编号无效，请重新操作'};
    const rid=m.rid;
    const truffleCheckpoint=this.truffle.runtimeCheckpoint(acct),harvesterCheckpoint=this.harvester.checkpoint();
    try{
      return this.transaction(()=>{
        if(this.db.prepare('select 1 from farm_requests where acct=? and rid=?').get(acct,rid))return {toast:'这个操作已处理，状态已刷新'};
        this.db.prepare('insert into farm_requests(acct,rid,op,at) values(?,?,?,?)').run(acct,rid,m.op,now);
        if(m.op==='act'||m.op==='pot-act'){
          if(now-(this.lastAction.get(acct)??-Infinity)<this.actionCooldown(acct,m))return {toast:'动作太快了，稍等一下'};
          this.lastAction.set(acct,now);
        }
        this.woodland.advance(acct,now);const treesChanged=this.orchard.advance(acct,now);if(treesChanged)this.bump(acct);
        this.pots.advance(acct,now);this.tea.advance(acct,now);
        const placement=this.checkPlacement(acct,m,pos,owner,now,context?.occupants??[pos]);if(placement)return {toast:placement};
        const visitSequence=owner!==null&&owner!==acct?this.visits.sequence():null;
        const result=this.mutate(acct,m,pos,owner,now,context?.occupants??this.occupantsFor(owner??acct,this.posSpace(pos)).concat(pos),context?.controller??`direct:${acct}`);
        if(result.effect){const effect=farmToolEnchantment(this.mastery.tools(acct),result.effect.tool);if(effect){result.effect.toolEffect=effect;result.effect.durationScale=farmToolSpeed(effect);result.effect.toolRevision=this.mastery.tools(acct)[result.effect.tool as FarmUpgradeTool].revision;}}
        if(visitSequence!==null&&owner!==null){const effects=this.visits.effectsAfter(visitSequence,acct,owner);if(effects.length)result.visitEffects=effects;}
        if(result.ownerChanged){this.orchard.refreshBlocked(result.ownerChanged);this.woodland.refreshBlocked(result.ownerChanged);}
        return treesChanged&&!result.ownerChanged?{...result,ownerChanged:acct}:result;
      });
    }catch(error){
      this.truffle.restoreRuntime(acct,truffleCheckpoint);this.harvester.restore(harvesterCheckpoint);
      console.warn('[farming] operation rolled back',error);
      return {toast:'操作未完成，物品未扣除，请稍后重试'};
    }
  }

  visitRequest(actor:VisitActor,m:import('@cziu/shared').FarmVisitsMsg){try{return this.transaction(()=>this.visits.handle(actor,m,this.clock()));}catch{return{message:{t:'farmVisits' as const,op:m.op,rid:m.rid,acct:actor.acct??0,at:this.clock(),accepted:false,reason:'记录暂时无法处理，请稍后重试'}};}}

  private mutate(acct:number,m:FarmMsg,pos:Pos,owner:number|null,now:number,occupants:{x:number;y:number}[],controller:string):FarmResult {
    if(m.op==='harvester-configure'||m.op==='harvester-charge'||m.op==='harvester-raisins'||m.op==='harvester-take'||m.op==='harvester-pick'){if(owner!==acct||this.vehicles.has(acct)||this.posSpace(pos)!=='field')return {toast:'请在自己的露天菜园下车操作小站'};const result=this.harvester.handle(acct,m,pos,now);if(result.changed)this.bump(acct);return result;}
    if(['truffle-feed-craft','truffle-start','truffle-shelter-pick','truffle-dig-start','truffle-dig'].includes(m.op)){
      if(m.op==='truffle-feed-craft'){if(owner!==null||!this.shop(pos,'machines')||farmLevel(this.row(acct)!.xp)<6)return {toast:'农耕6级后到园艺店配制采菌粮'};}
      else if(owner!==acct||pos.b||this.vehicles.has(acct)||!this.validPos(pos)||!farmInSpace(pos.x,pos.y,'field'))return {toast:'请在本人露天菜园下车后操作采菌伙伴'};
      const result=this.truffle.handle(acct,m as FarmTruffleMsg,pos,controller,now);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='blessing-touch'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后触碰祝福雕像'};const problem=this.gardenTarget(acct,m.c,m.r,pos);if(problem)return {toast:problem};const statue=this.production.at(acct,m.c,m.r);if(!statue||statue.id!==m.id||statue.kind!=='blessing_statue')return {toast:'这座祝福雕像已不在原位'};const result=this.blessings.touch(acct,m.expectedDay,now);if(result.changed)this.bump(acct);return result;
    }
    if(m.op==='mastery-claim'||m.op==='tool-enchant'){
      if(owner!==null||!this.shop(pos,'forge')||!this.personal(acct).claimed)return {toast:'请到农具工坊柜台调校或记录精通'};
      if(m.op==='mastery-claim')return this.mastery.claim(acct,m.milestone);
      if(!['hoe','water','axe','pickaxe'].includes(m.tool))return {toast:'请选择可调校的农具'};
      const result=this.mastery.install(acct,m.tool,m.effect,m.expectedRevision,m.expectedGrade,this.row(acct)![m.tool]);
      if(result.changed){this.charges.delete(acct);this.truffle.cancelDig(acct);this.bump(acct);}return result;
    }
    if(m.op==='furnace-start'||m.op==='furnace-collect'||m.op==='furnace-pick'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后操作熔炉'};
      const problem=this.gardenTarget(acct,m.c,m.r,pos);if(problem)return {toast:problem};const f=this.production.at(acct,m.c,m.r);if(!f||f.kind!=='heavy_furnace'||f.id!==m.id)return {toast:'熔炉已不在原位'};
      const view=this.sceneSnapshot(acct,this.posSpace(pos)),block=farmSceneBlocker({...view,facilities:view.facilities.filter(q=>q.id!==f.id)});if(this.blocker(acct,this.posSpace(pos)).circleBlocked(pos.x,pos.y,PLAYER_RADIUS)||!block.segmentFree(pos,farmCellCenter(m.c,m.r),0))return {toast:'熔炉前通道不通，请走近后再操作'};
      const result=m.op==='furnace-start'?this.production.furnace.start(f,m.expectedRevision,m.recipe,m.expectedInputs,now):m.op==='furnace-collect'?this.production.furnace.collect(f,m.expectedRevision,m.expectedBatchId,now):this.production.furnace.pick(f,m.expectedRevision);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='byproduct-start'||m.op==='byproduct-collect'||m.op==='byproduct-pick'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后操作设备'};
      const error=this.gardenTarget(acct,m.c,m.r,pos);if(error)return {toast:error};const f=this.production.at(acct,m.c,m.r);if(!f||!farmIsByproductFacility(f.kind)||f.id!==m.id)return {toast:'这件设备已不在原位'};
      const result=m.op==='byproduct-start'?this.production.byproducts.start(f,m.expectedRevision,m.recipe,m.expectedInputs,now):m.op==='byproduct-collect'?this.production.byproducts.collect(f,m.expectedRevision,m.expectedBatchId,now):this.production.byproducts.pick(f,m.expectedRevision);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='magma-bed-start'||m.op==='magma-bed-collect'||m.op==='magma-bed-pick'){
      if(owner!==acct||this.vehicles.has(acct)||this.posSpace(pos)!=='greenhouse'||!this.personal(acct).greenhouseOwned)return {toast:'请在本人已修复的温室内下车后照料菌床'};
      const error=this.gardenTarget(acct,m.c,m.r,pos);if(error)return {toast:error};const bed=this.production.at(acct,m.c,m.r);if(!bed||bed.kind!=='magma_bed'||bed.id!==m.id)return {toast:'这台温育菌床已不在原位'};
      const result=m.op==='magma-bed-start'?this.production.magmaBeds.start(bed,m.expectedRevision,m.expectedInputs,now):m.op==='magma-bed-collect'?this.production.magmaBeds.collect(bed,m.expectedRevision,m.expectedBatchId,now):this.production.magmaBeds.pick(bed,m.expectedRevision,m.discardBatchId,now);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='mushroom-log-collect'||m.op==='mushroom-log-pick'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后操作蘑菇木'};const error=this.gardenTarget(acct,m.c,m.r,pos);if(error)return {toast:error};const log=this.production.at(acct,m.c,m.r);if(!log||log.kind!=='mushroom_log'||log.id!==m.id)return {toast:'这根蘑菇木已不在原位'};const result=m.op==='mushroom-log-collect'?this.production.mushrooms.collect(log,m.expectedBatchId,now):this.production.mushrooms.pick(log,m.expectedBatchId,m.discardProgress,now);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='planter-move-begin'||m.op==='planter-move-commit'||m.op==='planter-move-cancel'){
      if(owner!==acct||this.vehicles.has(acct))return{toast:'请在本人菜园下车后搬运植株'};const result=this.planterMove.handle(acct,m,pos,this.posSpace(pos),controller,now);if(result.changed&&m.op==='planter-move-begin'){this.treeMove.clear(acct,controller);this.garden.clear(acct,controller);}if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='tree-move-begin'||m.op==='tree-move-commit'||m.op==='tree-move-cancel'){
      if(owner!==acct||this.vehicles.has(acct))return{toast:'请在本人菜园下车后移植树木'};const result=this.treeMove.handle(acct,m,pos,this.posSpace(pos),controller,now);if(result.changed&&m.op==='tree-move-begin'){this.planterMove.clear(acct,controller);this.garden.clear(acct,controller);}if(result.ownerChanged)this.bump(acct);return result;
    }
    if(['wood-special-buy','wood-special-craft','wood-trial-start','wood-trial-submit','wood-natural-seeding'].includes(m.op)){
      if(!this.row(acct)?.claimed)return{toast:'先领取自己的农具'};if(m.op==='wood-natural-seeding'&&owner!==acct)return{toast:'请在自己的菜园设置自然散种'};
      const result=this.specialWoodland.handle(acct,m as FarmSpecialWoodlandMsg,farmLevel(this.row(acct)!.xp),now,kind=>owner===null&&this.shop(pos,kind));if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='decoration-craft'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机园艺店制作布置物'};
      if(!this.row(acct)?.claimed)return {toast:'先领取自己的农具'};
      return this.decorations.craft(acct,m.recipe,m.qty,m.expectedInputs,farmLevel(this.row(acct)!.xp));
    }
    if(['decoration-place','decoration-pick','decoration-rotate','gate-set','floor-place','floor-pick','scarecrow-hat'].includes(m.op)){
      const message=m as Exclude<FarmDecorationMsg,{op:'decoration-craft'}>;
      if(owner===null||this.vehicles.has(acct))return {toast:'请进入菜园下车后操作布置物'};
      const denied=this.canVisit(acct,owner);if(denied)return {toast:denied};
      if(acct!==owner&&(message.op!=='gate-set'||message.open!==true))return {toast:'访客只能打开园门，其他布置由主人管理'};
      const error=this.gardenTarget(owner,message.c,message.r,pos);if(error)return {toast:error};
      const result=this.decorations.handle(acct,owner,message,this.view(acct,owner,this.posSpace(pos)),occupants);
      if(result.changed)this.bump(owner);return result;
    }
    if(m.op==='giant-hit'){
      if(owner!==acct||this.vehicles.has(acct)||this.posSpace(pos)!=='field'||this.canVisit(acct,acct))return {toast:'只有主人下车后可以开采巨型作物'};
      const giant=this.giants.row(acct,m.id);if(!giant)return {toast:'这颗巨型作物已经不在这里'};
      if(!this.validPos(pos)||!farmInSpace(pos.x,pos.y,'field')||farmGiantDistance(giant,pos)>FARM_TOOL_REACH)return {toast:'走近巨型作物的边缘再挥斧'};
      const adjustment=this.mastery.tools(acct).axe,problem=this.mastery.revisionProblem(acct,'axe',m.toolRevision);if(problem)return {toast:problem};
      const result=this.giants.hit(giant,now,farmToolDuration(FARM_GIANT_RULES.hitMs,adjustment.effect),adjustment.effect==='shaving');if(result.changed)this.bump(acct);return result;
    }
    if(m.op==='scythe-upgrade'){
      if(owner!==null||!this.shop(pos,'forge'))return {toast:'请到农具工坊升级镰刀'};
      const row=this.row(acct);if(!row?.claimed)return {toast:'先领取基础农具'};const current=farmScytheGrade(row.scythe_grade);
      if(!Number.isInteger(m.expected)||m.expected!==current)return {toast:'镰刀等级已变化，请刷新后再升级'};
      const cost=current<2?FARM_SCYTHE_UPGRADES[current as 0|1]:undefined;if(!cost)return {toast:'镰刀已达最高级'};
      if(farmLevel(row.xp)<cost.level)return {toast:`农耕${cost.level}级才能升级这把镰刀`};
      for(const[item,n]of Object.entries(cost.materials))if(this.game.count(acct,item)<n)return {toast:'升级金属锭不足'};
      if(!this.game.spend(acct,cost.coins))return {toast:`升级需要${cost.coins}校园币`};for(const[item,n]of Object.entries(cost.materials))if(!this.game.take(acct,item,n))throw Error('Scythe ingredients changed');
      this.db.prepare('update farm_accounts set scythe_grade=?,revision=revision+1 where acct=?').run(current+1,acct);return {changed:true,ownerChanged:acct,toast:current===0?'金镰刀升级完成，横扫五格专收作物':'铱镰刀升级完成，三乘三采收成熟作物'};
    }
    if(m.op==='first-supply-deliver'||m.op==='first-supply-mix')return this.firstSupply.handle(acct,m,pos,owner,now);
    if(m.op==='claim'){
      if(!this.atGate(pos)&&!this.shop(pos,'seeds'))return {toast:'到实践园入口或种子铺领取农具'};
      if(this.row(acct)?.claimed)return {toast:'已经领过农具，菜园随时可以进入'};
      this.db.prepare('insert into farm_accounts(acct,claimed,hoe,water,water_left,harvests,open,revision,last_simulated_at,rules_version) values(?,1,0,0,?,0,1,1,?,3)').run(acct,farmWaterCapacity(0),now);
      this.restoration.create(acct,true);
      for(const [item,count] of Object.entries(FARM_STARTER_ITEMS))this.game.give(acct,item,count);
      this.db.prepare('insert into farm_plots(owner,c,r,crop,planted_at,cycle,tutorial,growth_target_ms) values(?,51,48,?,?,?,1,45000)').run(acct,'cabbage',now,randomUUID());
      this.db.prepare('update farm_accounts set giant_checked_day=? where acct=?').run(farmCalendar(now).dayIndex,acct);this.simulation.seedDebris(acct,0,160);this.autoWater(acct,51,48,now);
      return {changed:true,ownerChanged:acct,toast:'农具和种子已放好！入口旁的样田浇水后45秒可收获'};
    }
    if(!this.personal(acct).claimed && m.op!=='act')return {toast:'先到实践园入口或种子铺领取农具'};
    if(isFarmRestorationOp(m)){
      if(owner!==acct||this.posSpace(pos)!=='field'||this.vehicles.has(acct))return {toast:'请在本人菜园下车后，到温室旧址修复'};
      const result=this.restoration.handle(acct,m,pos,now);if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='tea-buy'||m.op==='pot-buy'){
      const tea=m.op==='tea-buy',shop=tea?'seeds':'machines';if(owner!==null||!this.shop(pos,shop))return {toast:tea?'请到种子与育苗铺购买茶苗':'请到农机灌溉店装配花盆'};
      if(!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>5)return {toast:'每次请选择1–5的整数数量'};
      if((this.personal(acct).level??0)<(tea?FARM_TEA_RULES.level:FARM_POT_RULES.level))return {toast:'农耕2级解锁茶苗'};
      const materials=tea?{}:Object.fromEntries(Object.entries(FARM_POT_RULES.materials).map(([k,n])=>[k,n*m.quantity]));for(const[id,n]of Object.entries(materials))if(this.game.count(acct,id)<n)return {toast:'装配花盆需要石料和植物纤维'};
      if(!this.game.spend(acct,(tea?FARM_TEA_RULES.price:FARM_POT_RULES.price)*m.quantity))return {toast:'校园币不足'};for(const[id,n]of Object.entries(materials))if(!this.game.take(acct,id,n))throw Error('Pot materials changed');this.game.give(acct,tea?'farm_tea_sapling':'farm_garden_pot',m.quantity);return {changed:true,toast:tea?'茶苗已放入背包':'花盆已放入背包'};
    }
    if(m.op==='tea-plant'||m.op==='tea-harvest'||m.op==='tea-uproot'||m.op==='tea-move'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后操作茶丛'};
      if(m.op==='tea-plant'){
        const pot=m.potId?this.pots.row(acct,m.potId):undefined;if(m.potId&&!pot)return {toast:'这个花盆已不存在'};
        const c=pot?.c??m.c!,r=pot?.r??m.r!,error=this.gardenTarget(acct,c,r,pos);if(error)return {toast:error};
        if(pot){if(pot.crop||this.tea.inPot(acct,pot.id))return {toast:'花盆已有植株'};}else if(!farmTeaCellValid(c,r)||this.gardenOccupied(acct,c,r)||this.getPlot(acct,c,r))return {toast:'茶苗要种在未翻耕空地，或空花盆中'};
        const result=this.tea.plant(acct,pot?null:c,pot?null:r,pot?.id??null,now);if(result.changed){this.bump(acct);result.effect={tool:'seed',cells:[[c,r]],item:'farm_tea_sapling',count:1};}return result;
      }
      const tea=this.tea.row(acct,m.id);if(!tea)return {toast:'这株茶丛已不存在'};if(tea.pot_id&&!this.pots.row(acct,tea.pot_id))return {toast:'请在本人宿舍照料这盆茶'};const at=this.tea.location(tea),error=this.gardenTarget(acct,at.c,at.r,pos);if(error)return {toast:error};let result:FarmResult;
      if(m.op==='tea-move'){if(!Number.isSafeInteger(m.expectedRevision)||m.expectedRevision!==tea.revision)return {toast:'茶丛状态已变化，请重新选取'};const e=this.gardenTarget(acct,m.c,m.r,pos);if(e)return {toast:e};if(farmCellSpace(at.c,at.r)!==farmCellSpace(m.c,m.r))return {toast:'茶丛只能在当前空间完整移动'};if(this.gardenOccupied(acct,m.c,m.r,undefined,tea.id)||this.getPlot(acct,m.c,m.r))return {toast:'先选一格未翻耕且没有物品的空地'};result=this.tea.move(tea,m.c,m.r);}
      else result=m.op==='tea-harvest'?this.tea.harvest(tea,now):this.tea.uproot(tea,now);if(result.changed)this.bump(acct);return result;
    }
    if(m.op==='pot-place'||m.op==='pot-seed'||m.op==='pot-fertilize'||m.op==='pot-uproot'||m.op==='pot-move'||m.op==='pot-pick'||m.op==='pot-act'){
      if(m.op==='pot-act'){
        if(owner===null)return {toast:'先进入菜园'};const p=this.pots.row(owner,m.id);if(!p||p.plant_id!==m.plantId||p.c!==m.c||p.r!==m.r)return {toast:'花盆或植株已变化，请重新点击'};
        if(!['water','harvest','scythe'].includes(m.tool))return {toast:'请选择水壶、收获篮或镰刀'};return this.act(acct,{t:'farm',op:'act',tool:m.tool,toolRevision:m.toolRevision,c:p.c,r:p.r,dir:m.dir,rid:m.rid},pos,owner,now);
      }
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后管理花盆'};
      if(m.op==='pot-place'){const error=this.gardenTarget(acct,m.c,m.r,pos);if(error)return {toast:error};if(this.gardenOccupied(acct,m.c,m.r))return {toast:'请选一格没有植株、杂物或设备的位置'};const result=this.pots.place(acct,m.c,m.r,now);if(result.changed)this.bump(acct);return result;}
      const p=this.pots.row(acct,m.id);if(!p)return {toast:'这个花盆已不存在'};const error=this.gardenTarget(acct,p.c,p.r,pos);if(error)return {toast:error};this.pots.settle(p,now);let result:FarmResult;
      if(m.op==='pot-seed')result=this.pots.seed(p,{crop:m.crop,item:m.item,seedSource:m.seedSource},now,this.seedGroups);
      else if(m.op==='pot-fertilize'){if(p.crop?m.plantId!==p.plant_id:m.plantId!==undefined&&m.plantId!==null)return {toast:'盆内植株已变化，请重新选择肥料目标'};result=this.pots.fertilize(p,m.kind,now);}
      else if(m.op==='pot-move'){if(!Number.isSafeInteger(m.expectedRevision)||m.expectedRevision!==p.revision)return {toast:'花盆状态已变化，请重新选取'};const e=this.gardenTarget(acct,m.c,m.r,pos);if(e)return {toast:e};if(farmCellSpace(p.c,p.r)!==farmCellSpace(m.c,m.r))return {toast:'带株花盆只可在同一空间移动，空盆可收回再摆'};if(this.gardenOccupied(acct,m.c,m.r,p.id))return {toast:'目标位置已有植株或物品'};result=this.pots.move(p,m.c,m.r);}
      else if(m.op==='pot-pick'){if(m.discardFertilizer!==undefined&&typeof m.discardFertilizer!=='boolean')return {toast:'请确认是否放弃盆肥'};result=this.pots.pick(p,m.discardFertilizer);}
      else {if(!p.crop||p.plant_id!==m.plantId)return {toast:'盆内植株已变化，请重新确认'};if(this.pots.ready(p))return {toast:'先收获成熟作物，再确认移除整株'};this.pots.clear(p);result={changed:true,ownerChanged:acct,effect:{tool:'axe',cells:[[p.c,p.r]]},toast:'盆内整株已移除，盆土和肥料保留，不返种子'};}
      if(result.changed)this.bump(acct);return result;
    }
    if(m.op==='trellis-uproot'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在自己的菜园下车后移除棚架'};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,0);if(error)return {toast:error};
      const p=this.settledPlot(acct,m.c,m.r,now),crop=p?.crop?FARM_PLANT_BY_ID[p.crop]:undefined;
      if(!p||!crop?.trellis)return {toast:'这里没有可移除的棚架作物'};
      if(this.ready(p,now))return {toast:'这株已经成熟，请先收获豆荚再移除整株'};
      this.clearPlant(p);this.bump(acct);
      return {changed:true,ownerChanged:acct,effect:{tool:'axe',cells:[[m.c,m.r]]},toast:'整株与棚架已移除，耕土和肥料保留，不返种子或木材'};
    }
    if(m.op==='tree-buy'){
      if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到种子与育苗铺购买树苗'};
      return this.orchard.buy(acct,m.kind,m.quantity,farmLevel(this.row(acct)!.xp));
    }
    if(m.op==='tree-plant'||m.op==='tree-harvest'||m.op==='tree-uproot'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在自己的菜园下车后操作果树'};
      if(!this.validPos(pos)||!farmTreeCellValid(m.c,m.r)||farmCellSpace(m.c,m.r)!==this.posSpace(pos)||Math.hypot(pos.x-farmCellCenter(m.c,m.r).x,pos.y-farmCellCenter(m.c,m.r).y)>FARM_TOOL_REACH)return {toast:'请走近当前空间内的果树位置'};
      let result:FarmResult;
      if(m.op==='tree-plant'){
        const treeBlock=farmSpaceWithDebris([],[],this.posSpace(pos),false,[{c:m.c,r:m.r}]);
        if(treeBlock.circleBlocked(pos.x,pos.y,PLAYER_RADIUS))return {toast:'先往旁边站一步，果树不能种在自己脚下'};
        result=this.orchard.plant(acct,m.kind,m.c,m.r,{decorations:this.decorations.list(acct),flooring:this.decorations.floors(acct),plots:this.simulation.plots(acct).map(p=>this.plot(p)),devices:this.devices(acct),facilities:this.production.list(acct),debris:this.simulation.debris(acct),trees:this.orchard.list(acct,now),woodTrees:this.woodland.list(acct,now),giants:this.giants.list(acct),pots:this.pots.list(acct,now),tea:this.tea.list(acct,now),tools:this.personal(acct),space:this.posSpace(pos)},now,m.item);
      }else{
        const tree=this.orchard.at(acct,m.c,m.r);if(!tree)return {toast:'这里没有果树'};
        result=m.op==='tree-harvest'?this.orchard.harvest(acct,tree,now):this.orchard.uproot(acct,tree,now,m.id,m.expectedRevision,m.confirm);
      }
      if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='resource-insert'||m.op==='resource-collect'||m.op==='resource-pick'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在本人菜园下车后使用资源设备'};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,0,true);if(error)return {toast:error};
      const facility=this.production.at(acct,m.c,m.r);if(!facility||facility.id!==m.id||!farmIsResourceFacility(facility.kind))return {toast:'设备位置或身份已变化，请重新点击'};
      const result=m.op==='resource-insert'?this.production.resources.insert(facility,m.item,m.expectedBatchId,now):m.op==='resource-collect'?this.production.resources.collect(facility,m.expectedBatchId,now):this.production.resources.pick(facility,m.expectedBatchId,m.mode,now);
      if(result.changed)this.bump(acct);return result;
    }
    if(m.op==='resource-craft'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店选择材料装配路线'};
      const recipe=typeof m.recipe==='string'&&Object.hasOwn(FARM_RESOURCE_RECIPE_BY_ID,m.recipe)?FARM_RESOURCE_RECIPE_BY_ID[m.recipe]:null;
      if(!recipe)return {toast:'请选择有效材料装配路线'};if(farmLevel(this.row(acct)!.xp)<recipe.level)return {toast:`农耕${recipe.level}级解锁这件设备`};
      const plan=this.production.inputPlan(acct,recipe.input);if(!farmExactResourceInputs(plan?.items,m.expectedInputs))return {toast:'实际装配材料已变化，请刷新成本后重试'};
      if(recipe.coins>0&&!this.game.spend(acct,recipe.coins))return {toast:`本次装配需要${recipe.coins}校园币`};
      this.production.consume(acct,plan!.items);this.game.give(acct,recipe.output,recipe.count);return {changed:true,toast:'材料装配完成，设备已放入背包'};
    }
    if(isFarmProgressionOp(m)){
      const row=this.row(acct)!;let result:FarmResult;
      if(m.op==='facility-buy'){
        if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店装配设施'};
        return this.production.buy(acct,m.kind,farmLevel(row.xp));
      }
      if(m.op==='greenhouse-build')return this.production.build(acct,row);
      if(m.op==='profession-choose'){
        if(owner!==acct||!this.atGate(pos))return {toast:'请回本人菜园入口办理'};
        result=this.production.choose(acct,row,m.profession);
      }else{
        if(owner!==acct||this.vehicles.has(acct))return {toast:'请在自己的菜园下车后使用设施'};
        const error=this.validTarget(acct,owner,pos,m.c,m.r,0,true);if(error)return {toast:error};
        const facility=this.production.at(acct,m.c,m.r);
        if(m.op==='facility-place'){
          if(m.kind==='harvester_hut'){const problem=farmHarvesterPlacementProblem(this.layoutView(acct,this.posSpace(pos),now),m.c,m.r,occupants);if(problem)return {toast:problem};}
          if(m.kind==='truffle_shelter'){const problem=farmTruffleShelterPlacementProblem(this.layoutView(acct,this.posSpace(pos),now),m.c,m.r,occupants);if(problem)return {toast:problem};}
          if(farmSpaceWithDebris([],[{kind:m.kind,c:m.c,r:m.r}],this.posSpace(pos)).circleBlocked(pos.x,pos.y,PLAYER_RADIUS))return {toast:'先往旁边站一步，设施不能放在自己脚下'};
          if(this.decorations.occupied(acct,m.c,m.r,false)||facility||this.deviceAt(acct,m.c,m.r)||this.woodland.at(acct,m.c,m.r)||this.orchard.at(acct,m.c,m.r)||this.tea.at(acct,m.c,m.r)||this.pots.at(acct,m.c,m.r)||this.giants.at(acct,m.c,m.r)||this.simulation.debrisAt(acct,m.c,m.r)||this.getPlot(acct,m.c,m.r)?.crop)return {toast:'请选择没有作物、茶丛、花盆和设备的空地'};
          result=this.production.place(acct,m.kind,m.c,m.r,now);
        }else{
          if(!facility)return {toast:'这里没有可用的储物或加工设施'};
          if(m.op==='facility-pick'){
            if(m.expectedId!==undefined&&m.expectedId!==facility.id||m.quick&&m.expectedId!==facility.id)return {toast:'设备已变化，请重新点击'};
            if(m.quick){
              const styled=facility as typeof facility&{chest_color?:string};
              if(facility.name||styled.chest_color&&styled.chest_color!=='natural')return {toast:'这只箱子有自定义外观，请先在管理中恢复默认再回收'};
              const view=this.layoutView(acct,this.posSpace(pos),now),block=farmSceneBlocker({...view,facilities:view.facilities?.filter(f=>f.id!==facility.id)});
              if(!block.segmentFree(pos,farmCellCenter(m.c,m.r),0)||block.circleBlocked(pos.x,pos.y,PLAYER_RADIUS))return {toast:'请走到设备前的可达位置再收回'};
            }
            result=this.production.pick(acct,facility);if(m.quick&&result.changed)result.effect={tool:'pickaxe',cells:[[m.c,m.r]]};
          }
          else if(m.op==='chest-deposit'||m.op==='chest-withdraw')result=this.production.transfer(acct,facility,m.item,m.quantity,m.op==='chest-deposit');
          else if(m.op==='chest-upgrade')result=this.production.upgrade(acct,facility);
          else if(m.op==='chest-rename')result=this.production.rename(acct,facility,m.name);
          else if(m.op==='chest-sort')result=this.production.sort(acct,facility);
          else if(m.op==='machine-start')result=this.production.start(acct,facility,m.crop,row,now,m.item);
          else if(m.op==='bee-collect')result=this.production.collectHoney(acct,facility,now);
          else result=this.production.collect(acct,facility,now);
        }
      }
      if(result.ownerChanged)this.bump(acct);return result;
    }
    if(m.op==='device-buy'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店购买喷灌器'};
      if(typeof m.kind!=='string'||!Object.hasOwn(FARM_DEVICES,m.kind))return {toast:'请选择有效的喷灌设备'};
      const device=FARM_DEVICES[m.kind];
      if(farmLevel(this.row(acct)!.xp)<device.level)return {toast:`农耕${device.level}级解锁${device.name}`};
      for(const [item,n] of Object.entries(device.materials))if(this.game.count(acct,item)<n)return {toast:'喷灌器装配材料不足'};
      if(!this.game.spend(acct,device.coins))return {toast:`需要${device.coins}校园币`};
      for(const [item,n] of Object.entries(device.materials))if(!this.game.take(acct,item,n))throw new Error('Device materials changed');
      this.game.give(acct,device.item);return {changed:true,toast:`${device.name}已放入背包，可在本人空地放置`};
    }
    if(m.op==='attachment-buy'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店装配喷灌附件'};
      if(typeof m.kind!=='string'||!Object.hasOwn(FARM_SPRINKLER_ATTACHMENTS,m.kind))return {toast:'请选择有效的喷灌附件'};
      const def=FARM_SPRINKLER_ATTACHMENTS[m.kind];
      if(farmLevel(this.row(acct)!.xp)<def.level)return {toast:`农耕${def.level}级解锁${def.name}`};
      for(const [item,count]of Object.entries(def.materials))if(this.game.count(acct,item)<count)return {toast:'喷灌附件装配材料不足'};
      if(!this.game.spend(acct,def.coins))return {toast:`装配需要${def.coins}校园币`};
      for(const [item,count]of Object.entries(def.materials))if(!this.game.take(acct,item,count))throw Error('Attachment materials changed');
      this.game.give(acct,def.item);return {changed:true,toast:`${def.name}已放入背包，走近本人喷灌器安装`};
    }
    if(m.op==='device-attach'||m.op==='device-detach'||m.op==='device-load'||m.op==='device-unload'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在自己的菜园下车后操作喷灌附件'};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,0,true);if(error)return {toast:error};
      const current=this.deviceAt(acct,m.c,m.r);
      if(!current||current.kind==='scarecrow')return {toast:'只能在喷灌器上使用附件'};
      if(m.op==='device-attach'){
        if(typeof m.kind!=='string'||!Object.hasOwn(FARM_SPRINKLER_ATTACHMENTS,m.kind))return {toast:'请选择有效的喷灌附件'};
        if(current.attachment)return {toast:'每台喷灌器只能装一件附件，请先拆下现有附件'};
        const def=FARM_SPRINKLER_ATTACHMENTS[m.kind];
        if(this.game.count(acct,def.item)<1)return {toast:`背包里没有${def.name}`};
        // Settle with the old coverage before the new nozzle can wet any additional cells.
        this.advance(acct,now,true);
        if(!this.game.take(acct,def.item))throw Error('Attachment stock changed');
        this.db.prepare('update farm_devices set attachment=? where owner=? and c=? and r=?').run(m.kind,acct,m.c,m.r);
        const device={...current,attachment:m.kind},watered=m.kind==='pressure_nozzle'?farmDeviceCoverage(device).filter(([c,r])=>this.autoWater(acct,c,r,now)):[];
        this.bump(acct);return {changed:true,ownerChanged:acct,toast:`已安装${def.name}${watered.length?`，浇好了${watered.length}格土地`:''}`,...(watered.length?{effect:{tool:'water' as const,cells:watered}}:{})};
      }
      if(m.op==='device-detach'){
        if(!current.attachment)return {toast:'这台喷灌器没有已安装的附件'};
        this.advance(acct,now,true);
        this.returnDeviceContents(acct,current);
        this.db.prepare('update farm_devices set attachment=null,fertilizer=null,fertilizer_count=0 where owner=? and c=? and r=?').run(acct,m.c,m.r);
        this.bump(acct);return {changed:true,ownerChanged:acct,toast:'附件和剩余肥料已完整放回背包'};
      }
      if(current.attachment!=='enricher')return {toast:'先为这台喷灌器安装自动施肥器'};
      const stock=current.fertilizerCount??0;
      if(m.op==='device-unload'){
        if(!stock||!current.fertilizer)return {toast:'自动施肥器里没有待取出的肥料'};
        const fertilizer=FARM_FERTILIZERS[current.fertilizer];if(!fertilizer)throw Error('Unknown persisted enricher fertilizer');
        this.game.give(acct,fertilizer.item,stock);
        this.db.prepare('update farm_devices set fertilizer=null,fertilizer_count=0 where owner=? and c=? and r=?').run(acct,m.c,m.r);
        this.bump(acct);return {changed:true,ownerChanged:acct,toast:`${fertilizer.name}×${stock}已取回背包`};
      }
      if(m.op!=='device-load')return {toast:'请选择有效的施肥器操作'};
      if(typeof m.kind!=='string'||!Object.hasOwn(FARM_FERTILIZERS,m.kind)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>FARM_ENRICHER_CAPACITY)return {toast:`请选择有效肥料和1–${FARM_ENRICHER_CAPACITY}的整数数量`};
      if(stock&&current.fertilizer!==m.kind)return {toast:'每台施肥器只能存一种肥料，请先取出原有肥料'};
      if(stock+m.quantity>FARM_ENRICHER_CAPACITY)return {toast:`自动施肥器最多存放${FARM_ENRICHER_CAPACITY}份肥料`};
      const fertilizer=FARM_FERTILIZERS[m.kind];if(!this.game.take(acct,fertilizer.item,m.quantity))return {toast:'背包里的肥料数量不足'};
      this.db.prepare('update farm_devices set fertilizer=?,fertilizer_count=fertilizer_count+? where owner=? and c=? and r=?').run(m.kind,m.quantity,acct,m.c,m.r);
      this.bump(acct);return {changed:true,ownerChanged:acct,toast:`已放入${m.quantity}份${fertilizer.name}`};
    }
    if(m.op==='device-place'||m.op==='device-pick'){
      if(owner!==acct)return {toast:'只能在自己的菜园布置设备'};
      if(this.vehicles.has(acct))return {toast:'先停车下车，再移动设备'};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,0,true);if(error)return {toast:error};
      const current=this.deviceAt(acct,m.c,m.r);
      if(m.op==='device-place'){
        if(typeof m.kind!=='string'||!Object.hasOwn(FARM_DEVICES,m.kind))return {toast:'请选择有效的喷灌设备'};
        if(m.scarecrowVariant!==undefined&&(m.kind!=='scarecrow'||typeof m.scarecrowVariant!=='string'||!Object.hasOwn(FARM_SCARECROWS,m.scarecrowVariant)))return {toast:'稻草人款式无效'};
        if(this.decorations.occupied(acct,m.c,m.r,false)||current||this.production.at(acct,m.c,m.r)||this.woodland.at(acct,m.c,m.r)||this.orchard.at(acct,m.c,m.r)||this.tea.at(acct,m.c,m.r)||this.pots.at(acct,m.c,m.r)||this.getPlot(acct,m.c,m.r)?.crop||this.simulation.debrisAt(acct,m.c,m.r))return {toast:'请选一格没有作物、茶丛、花盆和设备的空地'};
        const variant=m.kind==='scarecrow'?m.scarecrowVariant??'normal':undefined,source={kind:m.kind,scarecrowVariant:variant},item=farmDeviceItem(source),name=farmDeviceName(source);if(!this.game.take(acct,item))return {toast:'背包里没有这件设备'};
        this.advance(acct,now,true);
        const device:FarmDevice={id:randomUUID(),kind:m.kind,c:m.c,r:m.r,...(variant?{scarecrowVariant:variant,scaredCount:0}:{})};
        this.db.prepare('insert into farm_devices(owner,id,kind,c,r,scarecrow_variant) values(?,?,?,?,?,?)').run(acct,device.id,device.kind,device.c,device.r,variant??null);
        const watered=device.kind==='scarecrow'?[]:farmDeviceCoverage(device).filter(([c,r])=>this.autoWater(acct,c,r,now));this.bump(acct);
        return {changed:true,ownerChanged:acct,toast:`已放好${name}${watered.length?`，浇好了${watered.length}格作物`:''}`,
          ...(watered.length?{effect:{tool:'water' as const,cells:watered}}:{})};
      }
      if(!current)return {toast:'这格没有可收回的设备'};
      if(m.quick&&((current.fertilizerCount??0)>0||m.expectedId!==current.id))return {toast:'先取回设备余料，再重新选择这件设备'};
      if(m.quick){const view=this.layoutView(acct,this.posSpace(pos),now);if(!farmContinuousPath(view,pos,m.c,m.r))return {toast:'请走到设备前的可达位置再收回'};}
      if(m.expectedId!==undefined&&m.expectedId!==current.id||current.kind==='scarecrow'&&farmScarecrowVariant(current)!=='normal'&&m.expectedId!==current.id)return {toast:'这件设备已变化，请重新点击后收回'};
      const def=FARM_DEVICES[current.kind];if(!def)throw new Error('Unknown persisted farm device');
      this.advance(acct,now,true);
      this.db.prepare('delete from farm_devices where owner=? and c=? and r=?').run(acct,m.c,m.r);
      this.game.give(acct,farmDeviceItem(current));if(current.hat)this.game.give(acct,current.hat);this.returnDeviceContents(acct,current);this.bump(acct);return {changed:true,ownerChanged:acct,...(m.quick?{effect:{tool:'pickaxe' as const,cells:[[m.c,m.r]] as [number,number][]}}:{}),toast:`${farmDeviceName(current)}${current.hat?'和帽子':''}已完整收回背包`};
    }
    if(m.op==='tractor-buy'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店装配农机'};
      if(this.personal(acct).tractorOwned)return {toast:'已经拥有小型电动农机'};
      for(const [item,n] of Object.entries(FARM_TRACTOR.materials))if(this.game.count(acct,item)<n)return {toast:'农机装配部件不足'};
      if(!this.game.spend(acct,FARM_TRACTOR.coins))return {toast:`装配农机需要${FARM_TRACTOR.coins}校园币`};
      for(const [item,n] of Object.entries(FARM_TRACTOR.materials))if(!this.game.take(acct,item,n))throw new Error('Tractor materials changed');
      this.db.prepare('update farm_accounts set tractor_owned=1,revision=revision+1 where acct=?').run(acct);
      return {changed:true,ownerChanged:acct,toast:'小型电动农机已装配，回自己菜园入口即可驾驶'};
    }
    if(m.op==='tractor-mount'){
      if(owner!==acct||pos.b||!this.validPos(pos)||Math.hypot(pos.x-FARM_TRACTOR.parking.x,pos.y-FARM_TRACTOR.parking.y)>FARM_TRACTOR.near)return {toast:'到自己菜园入口的农机旁上车'};
      if(!this.personal(acct).tractorOwned)return {toast:'先到农机灌溉店装配一台农机'};
      if(this.vehicles.has(acct))return {toast:'已经在农机上了'};
      if(farmSpaceBlocker.circleBlocked(pos.x,pos.y,.3))return {toast:'请走到可通行的上车位置'};
      this.charges.delete(acct);
      this.treeMove.clear(acct,controller);this.planterMove.clear(acct,controller);
      this.vehicles.set(acct,{view:{mounted:true,working:false,tool:'hoe',crop:'cabbage',x:pos.x,y:pos.y,dir:3},lastAt:now,workAt:now,workX:pos.x,workY:pos.y,seen:new Set()});
      return {changed:true,ownerChanged:acct,toast:'已上农机，选择附件后开启作业，移动时才会处理前方田格'};
    }
    if(m.op==='tractor-dismount'){
      if(!this.vehicles.has(acct))return {toast:'当前没有驾驶农机'};
      this.stopVehicle(acct);return {changed:true,ownerChanged:acct,toast:'已停车下车'};
    }
    if(m.op==='tractor-mode'){
      const run=this.vehicles.get(acct);
      if(owner!==acct||pos.b||!run)return {toast:'先在自己的菜园上车'};
      if(!['hoe','seed','water','harvest'].includes(m.tool)||typeof m.working!=='boolean')return {toast:'请选择有效的农机附件'};
      const source=m.seedSource??(m.crop===undefined?run.view.seedSource:undefined),crop=source?'':m.crop??run.view.crop;
      if(source&&m.crop!==undefined)return {toast:'种包不能指定抽中的作物'};
      if(source&&!Object.hasOwn(FARM_SEED_GROUP_BY_ID,source)||!source&&(typeof crop!=='string'||!Object.hasOwn(FARM_CROP_BY_ID,crop)))return {toast:'请选择有效种源'};
      if(!source&&m.tool==='seed'&&FARM_CROP_BY_ID[crop].trellis)return {toast:'棚架作物需要下车手动播种并留出通道，农机不能搭架'};
      const seedItem=m.item??(source===run.view.seedSource&&crop===run.view.crop?run.view.seedItem:undefined)??(source?FARM_SEED_GROUP_BY_ID[source].item:this.seedInput(acct,crop)?.item??FARM_CROP_BY_ID[crop].seed);
      if(source?seedItem!==FARM_SEED_GROUP_BY_ID[source].item:!farmPlantableItemForCrop(crop,seedItem))return {toast:'所选种料与种源不符'};
      const request:SeedRequest=source?{seedSource:source,item:seedItem}:{crop,item:seedItem};if(m.tool==='seed'&&m.working){const e=this.seedGroups.problem(acct,request,farmCalendar(now).season,false);if(e)return {toast:e};}
      if(m.working&&m.tool==='water'&&this.personal(acct).waterLeft<=0)return {toast:'水壶已空，先到菜园入口补水，再开启喷水附件'};
      this.charges.delete(acct);if(run.view.tool!==m.tool||run.view.crop!==crop||run.view.seedItem!==seedItem||run.view.seedSource!==source)run.seen.clear();
      run.view.tool=m.tool;run.view.crop=crop;run.view.seedItem=seedItem;run.view.seedSource=source;run.view.working=m.working;
      run.workX=run.view.x;run.workY=run.view.y;run.workAt=now;
      return {changed:true,ownerChanged:acct,toast:m.working?'附件已开启，沿田垄行驶开始作业':'附件已关闭，可以自由驾驶'};
    }
    if(m.op==='order-accept'||m.op==='order-cancel'||m.op==='order-deliver'||m.op==='order-deposit'||m.op==='order-withdraw'){
      if(typeof m.id!=='string'||m.id.length>64)return {toast:'采购单编号无效'};
      const row=this.db.prepare('select * from farm_orders where acct=? and id=?').get(acct,m.id) as unknown as OrderRow|undefined;
      if(m.op==='order-accept'){
        if(row)return {toast:'这张采购单已经处理过了'};
        const order=this.orders(acct).offers.find(o=>o.id===m.id);if(!order)return {toast:'这张采购单已更新，请刷新采购看板'};
        if(this.orders(acct).active.length+this.game.activeDailyTasks(acct)>=QUESTS_PER_DAY)return {toast:'最多同时接3个委托，先完成或取消手上的单子'};
        this.db.prepare('insert into farm_orders(acct,id,tpl,json,accepted_at,status) values(?,?,?,?,?,?)')
          .run(acct,order.id,order.tpl,JSON.stringify(order),now,'active');
        return {changed:true,toast:`已接「${order.title}」，跨日也会保留，准备齐后到采购台交付`};
      }
      if(!row||row.status!=='active')return {toast:'这张采购单不在进行中'};
      const order=this.orderRecord(row);
      if(m.op==='order-cancel'){
        const refunded=this.orderBox.refund(acct,m.id);
        this.db.prepare('update farm_orders set status=? where acct=? and id=?').run('cancelled',acct,m.id);
        return {changed:true,toast:Object.keys(refunded).length?'已取消采购单，存料已原样退回背包':'已取消采购单，尚未交付的食材仍在背包里'};
      }
      const delivery=FARM_DELIVERY_POINTS.find(p=>p.place===order.place);
      const atCounter=this.validPos(pos)&&delivery&&Math.hypot(pos.x-delivery.x,pos.y-delivery.y)<=4;
      if(owner!==null||(!this.game.at(pos,order.place)&&!atCounter))return {toast:`请到${order.place==='canteen1'?'第一':'第二'}食堂采购台交付`};
      if(m.op==='order-withdraw')return Object.keys(this.orderBox.refund(acct,m.id)).length?{changed:true,toast:'存料已原样退回背包，采购单继续保留'}:{toast:'箱里还没有存料'};
      return m.op==='order-deposit'?this.orderBox.deposit(acct,order,now,m.items):this.orderBox.deliver(acct,order,now);
    }
    if(m.op==='seed-trade'||m.op==='qi-trial-start'||m.op==='qi-trial-deliver'){
      if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到种子与育苗铺柜台操作'};
      const level=farmLevel(this.row(acct)!.xp);return m.op==='seed-trade'?this.seedTrades.exchange(acct,m.trade,m.quantity,m.expectedInputs,level):m.op==='qi-trial-start'?this.seedTrades.start(acct,level):this.seedTrades.deliver(acct,m.quantity);
    }
    if(m.op==='seed-group-buy'||m.op==='seed-group-craft'){
      if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到种子与育苗铺购买或配制种包'};
      const group=typeof m.group==='string'&&Object.hasOwn(FARM_SEED_GROUP_BY_ID,m.group)?FARM_SEED_GROUP_BY_ID[m.group]:null;if(!group)return {toast:'种包类型无效'};
      if(farmLevel(this.row(acct)!.xp)<group.level)return {toast:'农耕'+group.level+'级解锁这种种包'};
      if(m.op==='seed-group-buy'){if(!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>20)return {toast:'每次购买1–20袋'};if(!this.game.spend(acct,group.price*m.quantity))return {toast:'校园币不足'};this.game.give(acct,group.item,m.quantity);return {changed:true,toast:group.name+'已放入背包'};}
      if(!group.inputs)return {toast:'混合种包不能由采集物整组配制'};
      const plan=this.production.inputPlan(acct,group.inputs),expected=m.expectedInputs;if(!plan||!expected||typeof expected!=='object'||Array.isArray(expected)||Object.keys(expected).length!==Object.keys(plan.items).length||Object.entries(plan.items).some(([id,n])=>!Object.hasOwn(expected,id)||expected[id]!==n))return {toast:'实际扣料品质已变化，请刷新配方后重试'};
      this.production.consume(acct,plan.items);this.game.give(acct,group.item,10);return {changed:true,toast:group.name+'×10已配好'};
    }
    if(m.op==='seed-exchange'){
      if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到育苗柜交换珍稀种苗'};if(m.kind!==FARM_ANCIENT_EXCHANGE.kind||farmLevel(this.row(acct)!.xp)<FARM_ANCIENT_EXCHANGE.level)return {toast:'农耕7级可用宝石甜莓换古代种子'};
      if(m.item!==undefined&&(typeof m.item!=='string'||!farmCropVariants(FARM_ANCIENT_EXCHANGE.input).includes(m.item)))return {toast:'请选择一枚真实品质的宝石甜莓'};
      const input=m.item??farmCropVariants(FARM_ANCIENT_EXCHANGE.input).find(id=>this.game.count(acct,id)>0);if(!input||!this.game.take(acct,input))return {toast:'背包里需要1枚宝石甜莓'};
      this.game.give(acct,FARM_ANCIENT_EXCHANGE.output,FARM_ANCIENT_EXCHANGE.count);return {changed:true,toast:'已用1枚宝石甜莓换得1包古代种子，今后可在育苗柜补购'};
    }
    if(m.op==='buy'){
      if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到种子与育苗铺柜台购买'};
      const crop=typeof m.crop==='string'&&Object.hasOwn(FARM_CROP_BY_ID,m.crop)?FARM_CROP_BY_ID[m.crop]:undefined;
      if(!crop||!Number.isInteger(m.quantity)||m.quantity<1||m.quantity>(crop.id==='sweetgemberry'||crop.id==='ancientfruit'?5:20))return {toast:'种子品种或购买数量无效'};
      const locked=farmSeedShopProblem(crop.id,farmLevel(this.row(acct)!.xp),{[crop.seed]:this.game.found(acct,crop.seed)?1:0},!!this.row(acct)!.greenhouse_owned);if(locked)return {toast:locked};
      const cost=crop.price*m.quantity;
      if(!this.game.spend(acct,cost))return {toast:`需要${cost}校园币`};
      this.game.give(acct,crop.seed,m.quantity);
      return {changed:true,toast:`买到${crop.name}种子×${m.quantity}，花费${cost}校园币`};
    }
    if(m.op==='upgrade'){
      if(owner!==null||!this.shop(pos,'forge'))return {toast:'请到农具工坊柜台升级'};
      if(!['hoe','water','axe','pickaxe'].includes(m.tool))return {toast:'请选择可升级的农具'};
      const row=this.row(acct)!,level=row[m.tool];
      if(!Number.isInteger(m.expected)||m.expected!==level)return {toast:'农具等级已变化，请刷新后再升级'};
      const cost=FARM_UPGRADES[level];if(!cost)return {toast:'这件农具已经达到最高等级'};
      for(const [item,n] of Object.entries(cost.materials))if(n&&this.game.count(acct,item)<n)return {toast:'升级金属锭不足，请在工坊熔炼'};
      if(!this.game.spend(acct,cost.coins))return {toast:`升级需要${cost.coins}校园币`};
      for(const [item,n] of Object.entries(cost.materials))if(n&&!this.game.take(acct,item,n))throw new Error('Upgrade materials changed');
      if(m.tool==='water')this.db.prepare('update farm_accounts set water=water+1,water_left=?,revision=revision+1 where acct=?').run(farmWaterCapacity(level+1),acct);
      else this.db.prepare(`update farm_accounts set ${m.tool}=${m.tool}+1,revision=revision+1 where acct=?`).run(acct);
      this.mastery.upgrade(acct,m.tool);this.charges.delete(acct);this.truffle.cancelDig(acct);return {changed:true,ownerChanged:acct,toast:'农具升级完成'};
    }
    if(m.op==='material-buy'){
      if(owner!==null||!this.shop(pos,'forge'))return {toast:'请到农具工坊补购矿石'};
      if(typeof m.item!=='string'||!Object.hasOwn(FARM_MATERIAL_SHOP,m.item)||!Number.isInteger(m.quantity)||m.quantity<1||m.quantity>(m.item==='farm_quartz'?FARM_RESOURCE_RULES.maxQuantity:50))return {toast:'材料或购买数量无效'};
      if(m.item==='farm_quartz'&&farmLevel(this.row(acct)!.xp)<FARM_RESOURCE_RULES.quartzLevel)return {toast:'农耕3级可在工坊补购石英样本'};
      const cost=FARM_MATERIAL_SHOP[m.item]*m.quantity;
      if(!this.game.spend(acct,cost))return {toast:`购买需要${cost}校园币`};
      this.game.give(acct,m.item,m.quantity);return {changed:true,toast:`材料×${m.quantity}已放进背包`};
    }
    if(m.op==='smelt'||m.op==='craft'){
      if(owner!==null||!this.shop(pos,m.op==='smelt'?'forge':'machines'))return {toast:m.op==='smelt'?'请到农具工坊熔炼':'请到农机灌溉店合成'};
      const recipe=(m.op==='smelt'?FARM_SMELTING:FARM_CRAFTING).find(r=>r.id===m.recipe);
      if(!recipe)return {toast:'没有这个配方'};
      if(m.op==='craft'&&recipe.id==='deluxe_scarecrow'&&!this.scarecrows.unlocked(acct))return {toast:'集齐八款永久收藏后才能制作豪华稻草人'};
      const required='level'in recipe?Number(recipe.level):0;
      if(farmLevel(this.row(acct)!.xp)<required)return {toast:`农耕${required}级解锁这个配方`};
      if(m.op==='smelt'&&recipe.id===FARM_QUARTZ_REFINING.id){
        const quantity=m.quantity??1;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>FARM_QUARTZ_REFINING.maxQuantity)return {toast:'每次精炼1–20批石英'};
        const input=Object.fromEntries(Object.entries(recipe.input).map(([id,n])=>[id,n*quantity])),plan=this.production.inputPlan(acct,input);
        if(!farmExactResourceInputs(plan?.items,m.expectedInputs))return {toast:'实际精炼材料已变化，请刷新配方后重试'};
        this.production.consume(acct,plan!.items);this.game.give(acct,recipe.output,recipe.count*quantity);return {changed:true,toast:`已精炼石英×${recipe.count*quantity}`};
      }
      if(m.op==='craft'&&recipe.id==='fiber_seed'){
        const quantity=m.quantity??1;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>20)return {toast:'每次配制1–20批纤维种'};
        const input=Object.fromEntries(Object.entries(recipe.input).map(([id,n])=>[id,n*quantity])),bag=JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as {bag:string}).bag),plan=farmInputPlan(bag,input),expected=m.expectedInputs;
        if(!plan||!expected||typeof expected!=='object'||Array.isArray(expected)||Object.keys(expected).length!==Object.keys(plan.items).length||Object.entries(plan.items).some(([id,n])=>!Object.hasOwn(expected,id)||expected[id]!==n))return {toast:'实际制作材料已变化，请刷新配方后重试'};
        this.production.consume(acct,plan.items);this.game.give(acct,recipe.output,recipe.count*quantity);return {changed:true,toast:`纤维种×${recipe.count*quantity}已配好`};
      }
      for(const [item,n]of Object.entries(recipe.input))if(this.game.count(acct,item)<n)return {toast:'制作材料不足'};
      for(const [item,n]of Object.entries(recipe.input))if(!this.game.take(acct,item,n))throw Error('Craft ingredients changed');
      this.game.give(acct,recipe.output,recipe.count);return {changed:true,toast:`${recipe.name}×${recipe.count}已放进背包`};
    }
    if(m.op==='scarecrow-claim'||m.op==='scarecrow-buy'){if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机园艺店领取或补购收藏'};return m.op==='scarecrow-claim'?this.scarecrows.claim(acct,m.variant):this.scarecrows.buy(acct,m.variant,m.quantity);}
    if(m.op==='wood-buy'){if(owner!==null||!this.shop(pos,'seeds'))return {toast:'请到育苗铺买树种'};return this.woodland.buy(acct,m.kind,m.quantity,farmLevel(this.row(acct)!.xp));}
    if(m.op==='wood-supply-buy'){if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机园艺店补购育林肥'};if(m.item!=='farm_tree_fertilizer'||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>50)return {toast:'请选择1–50份育林肥'};if(farmLevel(this.row(acct)!.xp)<4)return {toast:'农耕4级解锁育林肥'};if(!this.game.spend(acct,10*m.quantity))return {toast:'校园币不足'};this.game.give(acct,m.item,m.quantity);return {changed:true,toast:'育林肥已收入背包'};}
    if(m.op==='wood-plant'){if(owner!==acct||pos.b||this.vehicles.has(acct))return {toast:'请在自己的露天菜园下车育林'};if(typeof m.kind!=='string'||!Object.hasOwn(FARM_WOOD_TREES,m.kind))return {toast:'请选择有效树种'};const error=this.validTarget(acct,owner,pos,m.c,m.r,0)||farmWoodPlacementProblem(this.view(acct,acct),m.c,m.r);if(error)return {toast:error};const result=this.woodland.plant(acct,m.kind,m.c,m.r,now);if(result.changed){this.bump(acct);const t=this.woodland.at(acct,m.c,m.r);if(result.effect&&t)result.effect.wood={id:t.id,op:'plant'};}return result;}
    if(m.op==='wood-fertilize'||m.op==='wood-prune'||m.op==='wood-uproot'||m.op==='wood-moss'||m.op==='wood-shake'||m.op==='wood-seed-recover'||m.op==='tapper-attach'||m.op==='tapper-collect'||m.op==='tapper-detach'){
      if(owner!==acct||pos.b||this.vehicles.has(acct))return {toast:'请在自己的露天菜园下车操作育林树'};const id='treeId'in m?m.treeId:m.id;if(typeof id!=='string')return {toast:'育林树编号无效'};const tree=this.woodland.row(acct,id);if(!tree)return {toast:'这株育林树已变化'};const error=this.validTarget(acct,owner,pos,tree.c,tree.r,0);if(error)return {toast:error};const result=this.woodland.act(acct,tree,m,now,this.row(acct)!.axe);if(result.changed){this.bump(acct);const op=m.op==='wood-fertilize'?'fertilize':m.op==='wood-prune'?'prune':m.op==='wood-uproot'?'uproot':m.op==='wood-moss'?'moss':m.op==='wood-shake'?'shake':m.op==='wood-seed-recover'?'seed-recover':m.op==='tapper-attach'?'attach':m.op==='tapper-collect'?'collect':'detach';if(result.effect)result.effect.wood={id:tree.id,op};}return result;
    }
    if(m.op==='fertilizer-buy'){
      if(owner!==null||!this.shop(pos,'machines'))return {toast:'请到农机灌溉店补购肥料'};
      if(typeof m.kind!=='string'||!Object.hasOwn(FARM_FERTILIZERS,m.kind)||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>50)return {toast:'请选择有效肥料和1–50的整数数量'};
      const d=FARM_FERTILIZERS[m.kind];if(farmLevel(this.row(acct)!.xp)<d.level)return {toast:'农耕'+d.level+'级解锁这种肥料'};
      if(!this.game.spend(acct,d.price*m.quantity))return {toast:'校园币不足'};this.game.give(acct,d.item,m.quantity);return {changed:true,toast:d.name+'×'+m.quantity+'已放入背包'};
    }
    if(m.op==='fertilize'){
      if(owner!==acct||this.vehicles.has(acct))return {toast:'请在自己的菜园下车施肥'};
      const error=this.validTarget(acct,owner,pos,m.c,m.r,0);if(error)return {toast:error};
      const p=this.settledPlot(acct,m.c,m.r,now);
      if(!p||this.deviceAt(acct,m.c,m.r)||this.production.at(acct,m.c,m.r)||this.woodland.at(acct,m.c,m.r)||this.orchard.at(acct,m.c,m.r)||this.tea.at(acct,m.c,m.r)||this.pots.at(acct,m.c,m.r)||this.giants.at(acct,m.c,m.r)||this.simulation.debrisAt(acct,m.c,m.r))return {toast:'请选一格可施肥的耕土'};
      if(p.crop?m.expectedCycle!==p.cycle:m.expectedCycle!==undefined&&m.expectedCycle!==null)return {toast:'这格植株已变化，请重新选择肥料目标'};
      const kind=m.kind??'speed',problem=farmFertilizerUseProblem(kind,soilView(p),now);if(problem)return {toast:problem};
      const d=FARM_FERTILIZERS[kind];if(!this.game.take(acct,d.item))return {toast:'背包里没有'+d.name};
      applySoilFertilizer(p,kind,now);this.simulation.predict(p,now);this.simulation.save(p);this.autoWater(acct,p.c,p.r,now);this.bump(acct);return {changed:true,ownerChanged:acct,effect:{tool:'seed',cells:[[p.c,p.r]],item:d.item},toast:d.name+'已施入，'+d.desc};
    }
    if(m.op==='cook'){
      if(owner!==null||!this.shop(pos,'kitchen'))return {toast:'请到丰收加工坊制作'};
      const recipe=FARM_RECIPES.find(r=>r.id===m.recipe);if(!recipe)return {toast:'没有这个配方'};if(farmLevel(this.row(acct)!.xp)<(recipe.level??0))return{toast:`农耕${recipe.level}级解锁这个配方`};
      const plan=this.production.inputPlan(acct,recipe.input);if(!plan)return {toast:'原料不足，普通与星级食材均可使用'};if(recipe.level!==undefined&&!farmExactResourceInputs(plan.items,m.expectedInputs))return{toast:'实际料理材料已变化，请刷新后重试'};
      this.production.consume(acct,plan.items);
      this.game.give(acct,recipe.output,recipe.count);
      return {changed:true,toast:`做好了${recipe.name}×${recipe.count}，已放进背包`};
    }
    if(m.op==='seeds'){
      if(owner!==null||(!this.shop(pos,'seeds')&&!this.shop(pos,'kitchen')))return {toast:'请到种子铺或加工坊留种'};
      const crop=typeof m.crop==='string'&&Object.hasOwn(FARM_CROP_BY_ID,m.crop)?FARM_CROP_BY_ID[m.crop]:undefined;if(!crop)return {toast:'没有这个留种品种'};
      const yieldCount=crop.manualSeedYield??2;if(yieldCount<=0)return {toast:crop.seed===crop.item?'咖啡豆本身就能播种，不能手工复制豆子':'这种珍稀作物需要用种子机留种'};
      const plan=this.production.inputPlan(acct,{[crop.item]:1});if(!plan)return {toast:`需要1份${crop.name}才能留种`};
      this.production.consume(acct,plan.items);
      this.game.give(acct,crop.seed,yieldCount);return {changed:true,toast:`留种完成：${crop.name}种子×${yieldCount}`};
    }
    if(m.op==='refill'){
      const indoor=this.posSpace(pos)==='greenhouse',source=indoor?FARM_GREENHOUSE_AREA.trough:FARM_ENTRANCE_WELL;
      if(owner!==acct||!this.validPos(pos)||Math.hypot(pos.x-source.x,pos.y-source.y)>(indoor?3:5))return {toast:indoor?'到温室北侧水槽补水':'在自己的菜园入口取水点补水'};
      const personal=this.personal(acct),capacity=farmWaterCapacity(personal.water);if(this.mastery.effect(acct,'water')==='bottomless')return {toast:'活水水壶无需补水，原有限水量保持不变'};
      if(personal.waterLeft>=capacity)return {toast:'水壶已满'};
      this.db.prepare('update farm_accounts set water_left=?,revision=revision+1 where acct=?').run(capacity,acct);
      return {changed:true,ownerChanged:acct,toast:'水壶装满了'};
    }
    if(m.op==='restock'){
      if(!this.atGate(pos)&&!this.shop(pos,'seeds'))return {toast:'到实践园入口或种子铺补领基础种子'};
      const available=FARM_CROPS.filter(c=>!c.seedSourceKind&&!c.indoorOnly&&c.seasons.includes(farmCalendar(now).season)),starter=available.find(c=>(c.shopLevel??0)===0&&!c.shopUnlock&&c.seed!==c.item)!;
      const stashed=this.production.list(acct,true).flatMap(f=>f.slots??[]).filter(s=>s!==null);
      if(available.some(c=>this.game.count(acct,c.seed)>0||farmCropVariants(c.item).some(id=>this.game.count(acct,id)>0)||stashed.some(s=>s.item===c.seed||farmCropVariants(c.item).includes(s.item)))||this.giants.rows(acct).some(g=>available.some(c=>c.id===g.kind))||this.db.prepare('select 1 from farm_plots where owner=? and crop is not null and withered_at=0 limit 1').get(acct)||this.pots.allRows(acct).some(p=>p.crop&&!p.withered_at&&available.some(c=>c.id===p.crop)))return {toast:'还有当季种子、原料或田地/盆栽作物，暂时不需要补领'};
      this.game.give(acct,starter.seed,2);return {changed:true,toast:`补领${starter.name}种子×2，可以重新开始种植`};
    }
    if(m.op==='open'){
      if(owner!==acct||typeof m.value!=='boolean')return {toast:'只能在自己的菜园设置开放状态'};
      this.db.prepare('update farm_accounts set open=?,revision=revision+1 where acct=?').run(m.value?1:0,acct);
      return {changed:true,ownerChanged:acct,toast:m.value?'菜园已开放给关系同学':'菜园已关门，访客不能继续操作'};
    }
    if(m.op==='act')return this.act(acct,m,pos,owner,now);
    return {toast:'无法执行这个农田操作'};
  }

  private act(acct:number,m:Extract<FarmMsg,{op:'act'}>,pos:Pos,owner:number|null,now:number):FarmResult {
    if(this.vehicles.has(acct))return {toast:'先停车下车，再使用手持农具'};
    const error=this.validTarget(acct,owner,pos,m.c,m.r,m.dir);if(error)return {toast:error};
    if(!['hoe','water','seed','harvest','axe','pickaxe','scythe'].includes(m.tool))return {toast:'请选择有效农具'};
    const mine=owner===acct,own=this.personal(acct);
    if(m.continuous!==undefined&&typeof m.continuous!=='boolean')return {toast:'连续操作参数无效'};
    if(m.continuous){
      if(!mine||m.tool!=='seed'&&m.tool!=='harvest')return {toast:'连续手作只用于自己的播种和篮收'};
      const view=this.layoutView(acct,this.posSpace(pos),now);
      if(!farmContinuousCell(view,m.tool,m.c,m.r,now)||!farmContinuousPath(view,pos,m.c,m.r))return {toast:'这格暂时不能连续操作，请走近可达的空土或成熟蔬果'};
    }
    if(m.tool==='hoe'||m.tool==='water'||m.tool==='axe'||m.tool==='pickaxe'){const problem=this.mastery.revisionProblem(acct,m.tool,m.toolRevision);if(problem)return {toast:problem};}
    if(m.tool!=='scythe'&&this.orchard.at(owner!,m.c,m.r))return {toast:'这一格是果树根部，请点击果树采摘或移回树苗'};
    if(!mine&&m.tool!=='water'&&m.tool!=='harvest'&&m.tool!=='scythe')return {toast:'只能在自己的农田开荒、耕种或清理'};
    if(m.tool!=='harvest'&&!own.claimed)return {toast:'先领取自己的农具'};
    if(this.woodland.at(owner!,m.c,m.r))return {toast:'这里是育林树，请直接点树或采集器'};
    if(this.tea.at(owner!,m.c,m.r))return {toast:'这里是茶丛，请直接采叶或确认移动、移除'};
    const targetPot=this.pots.at(owner!,m.c,m.r);
    if(targetPot&&m.tool!=='water'&&m.tool!=='harvest'&&m.tool!=='scythe')return {toast:'这里是花盆，选种子点盆种植；清株或收盆需明确确认'};
    let grade=0;
    if(m.tool==='hoe'||m.tool==='water'){
      const charge=this.charges.get(acct);this.charges.delete(acct);
      if(charge){
        // Movement may continue while charging; validTarget above checks reach from the current position.
        if(charge.grade!==own[m.tool]||charge.toolRevision!==this.mastery.tools(acct)[m.tool].revision||charge.owner!==owner||charge.tool!==m.tool||charge.c!==m.c||charge.r!==m.r||charge.dir!==m.dir||now-charge.at>10_000||now<charge.at||charge.potId&&(targetPot?.id!==charge.potId||targetPot.plant_id!==charge.plantId)||!charge.potId&&targetPot)return {toast:'蓄力已取消，请重新使用农具'};
        grade=farmToolChargeGrade(own[m.tool],now-charge.at,this.mastery.effect(acct,m.tool));
      }
    }else this.charges.delete(acct);
    if(m.tool==='scythe')return this.scythe(acct,m,pos,owner!,now);
    if(this.decorations.occupied(owner!,m.c,m.r)&&m.tool!=='hoe'&&m.tool!=='water')return {toast:'这里是路面或布置物，请直接点选后收回'};
    if(m.tool==='axe'||m.tool==='pickaxe'){
      const p=this.getPlot(owner!,m.c,m.r),debris=this.simulation.debrisAt(owner!,m.c,m.r);
      if(m.tool==='pickaxe'&&mine&&p&&!p.crop&&!debris&&!this.deviceAt(owner!,m.c,m.r)&&!this.production.at(owner!,m.c,m.r)){
        this.db.prepare('delete from farm_plots where owner=? and c=? and r=?').run(owner!,m.c,m.r);this.bump(owner!);
        return {changed:true,ownerChanged:owner!,effect:{tool:'pickaxe',cells:[[m.c,m.r]]},toast:'空耕地已还原，原有肥料一并清除，可以种树苗'};
      }
      if(!debris)return {toast:'这里没有适合这件工具清理的杂物'};
      const def=FARM_DEBRIS[debris.kind],level=own[m.tool]??0;
      if(def.tool!==m.tool)return {toast:`清理${def.name}需要${def.tool==='scythe'?'镰刀':def.tool==='axe'?'斧头':'镐'}`};
      if(level<def.grade)return {toast:`这处${def.name}需要${def.grade}级${m.tool==='axe'?'斧头':'镐'}`};
      const hp=debris.hp-farmToolPower(m.tool,level+1,this.mastery.effect(acct,m.tool)),drops:FarmDrop[]=[];
      if(hp>0)this.db.prepare('update farm_debris set hp=? where owner=? and c=? and r=?').run(hp,owner!,m.c,m.r);
      else{
        this.db.prepare('delete from farm_debris where owner=? and c=? and r=?').run(owner!,m.c,m.r);
        for(const [item,n]of Object.entries(def.drops)){this.game.give(acct,item,n);drops.push({c:m.c,r:m.r,item,count:n});}
      }
      this.bump(owner!);return {changed:true,ownerChanged:owner!,effect:{tool:m.tool,cells:[[m.c,m.r]],...(drops.length?{drops}:{})},toast:hp>0?`${def.name}还剩${hp}点耐久`:`清理了${def.name}，材料已放入背包`};
    }
    const footprint=farmEnchantedFootprint(m.c,m.r,m.dir,grade,farmToolEnchantment(own.enchantments,m.tool)),cells:[number,number][]=[];let seedItem:string|undefined,seedToast='种好了，记得浇水';
    if(m.tool==='hoe'){
      for(const [c,r] of footprint)if(!this.decorations.occupied(owner!,c,r)&&!(this.row(owner!)?.greenhouse_owned&&farmGreenhouseExteriorCell(c,r)||this.restoration.reserved(owner!)&&farmRestorationCell(c,r))&&!this.getPlot(owner!,c,r)&&!this.deviceAt(owner!,c,r)&&!this.production.at(owner!,c,r)&&!this.woodland.at(owner!,c,r)&&!this.orchard.at(owner!,c,r)&&!this.tea.at(owner!,c,r)&&!this.pots.at(owner!,c,r)&&!this.giants.at(owner!,c,r)&&!this.simulation.debrisAt(owner!,c,r)){
        this.db.prepare('insert into farm_plots(owner,c,r) values(?,?,?)').run(owner!,c,r);cells.push([c,r]);
      }
      if(!cells.length)return {toast:'这里已经开垦，或没有可翻的空地'};
    }else if(m.tool==='water'){
      const area=farmEnchantedFootprint(m.c,m.r,m.dir,grade,this.mastery.effect(acct,'water'),true).filter(([c,r])=>!this.decorations.occupied(owner!,c,r)&&!this.giants.at(owner!,c,r)&&!(this.row(owner!)?.greenhouse_owned&&farmGreenhouseExteriorCell(c,r)||this.restoration.reserved(owner!)&&farmRestorationCell(c,r)));
      const potTargets=area.map(([c,r])=>this.pots.at(owner!,c,r)).filter((p):p is PotRow=>!!p&&!p.withered_at&&!soilWet(p,now)&&(!p.crop||farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop],{space:farmCellSpace(p.c,p.r)??'field',medium:'pot',c:p.c,r:p.r}))&&!this.tea.inPot(owner!,p.id));
      const targets=area.filter(([c,r])=>!this.pots.at(owner!,c,r)).map(([c,r])=>this.settledPlot(owner!,c,r,now)).filter((p):p is PlotRow=>!!p&&!p.withered_at&&!soilWet(p,now)&&(!p.crop||farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop],{space:farmCellSpace(p.c,p.r)??'field',medium:'ground',c:p.c,r:p.r}))&&!this.deviceAt(owner!,p.c,p.r)&&!this.production.at(owner!,p.c,p.r)&&!this.woodland.at(owner!,p.c,p.r)&&!this.orchard.at(owner!,p.c,p.r)&&!this.tea.at(owner!,p.c,p.r));
      if(!targets.length&&!potTargets.length)return {toast:'范围内没有需要浇水的土地或花盆'};
      const cost=farmToolWaterCost(grade,targets.length+potTargets.length,this.mastery.effect(acct,'water'));
      if(own.waterLeft<cost)return {toast:`本次需要${cost}份水，请缩短蓄力或到入口补水`};
      for(const p of targets)if(this.waterPlot(p,now))cells.push([p.c,p.r]);
      for(const p of potTargets)if(this.pots.water(p,now))cells.push([p.c,p.r]);
      this.db.prepare('update farm_accounts set water_left=water_left-? where acct=?').run(cost,acct);
    }else if(m.tool==='seed'){
      const request:SeedRequest={crop:m.crop,item:m.item,seedSource:m.seedSource},issue=this.seedGroups.problem(acct,request,farmCalendar(now).season,this.greenhouseAt(owner!,m.c,m.r));if(issue)return {toast:issue};
      const plot=this.getPlot(owner!,m.c,m.r);if(this.deviceAt(owner!,m.c,m.r)||this.production.at(owner!,m.c,m.r))return {toast:'设备占用了这一格'};if(!plot)return {toast:'先用锄头开垦这格土地'};if(plot.crop)return {toast:'这格已经种了作物'};
      const plan=this.seedGroups.resolve(acct,request,farmCalendar(now).season,this.greenhouseAt(owner!,m.c,m.r)),crop=plan.plant;
      if(crop.trellis){const problem=farmTrellisPlacementProblem(this.view(acct,acct,this.posSpace(pos)),m.c,m.r,[pos]);if(problem)return {toast:problem};}
      if(!this.game.take(acct,plan.item))throw Error('Seed stock changed');seedItem=plan.item;
      const hadFertilizer=!!plot.fertilized||!!plot.fertilizer;
      this.plant(plot,crop.id,now,plan.source);cells.push([m.c,m.r]);
      const planted=this.getPlot(owner!,m.c,m.r)!;
      const fertilizer=planted.fertilizer?FARM_FERTILIZERS[planted.fertilizer].name:null;
      const ineffective=!!planted.fertilizer&&!!farmPlantFertilizerProblem(crop,FARM_FERTILIZERS[planted.fertilizer].family),requiresWater=farmPlantRequiresWater(crop,{space:farmCellSpace(planted.c,planted.r)??'field',medium:'ground',c:planted.c,r:planted.r});
      seedToast=`种好了${fertilizer?`，${hadFertilizer?fertilizer+(ineffective?'保留':'继续生效'):'已施入'+fertilizer}`:''}${!requiresWater?'，本株无需浇水，正在生长':soilWet(planted,now)?'，土地已湿润，正在生长':'，记得浇水'}${ineffective?crop.wild?'；原品质肥保留，但不增加野生物品质':'；原土肥对本株不产生效用':''}`;
    }else{
      if(targetPot){
        this.pots.settle(targetPot,now);const crop=targetPot.crop?FARM_PLANT_BY_ID[targetPot.crop]:undefined;
        if(!crop)return {toast:this.tea.inPot(owner!,targetPot.id)?'盆里是茶丛，请直接采叶':'盆里没有可收获的作物'};
        if(targetPot.withered_at)return {toast:'盆内作物已枯萎，用镰刀清理'};if(!this.pots.ready(targetPot))return {toast:crop.waterRequirement!=='none'&&!soilWet(targetPot,now)?'盆土缺水，浇水后继续成长':'盆内作物还未成熟'};
        if(crop.harvestMethod==='scythe')return {toast:'这种作物用镰刀收割'};let drops:FarmDrop[];
        if(mine)drops=this.pots.harvest(targetPot,now);else{const result=this.stealPot(acct,targetPot,now);if('error'in result)return {toast:result.error};drops=[result.drop];}
        this.bump(owner!);return {changed:true,ownerChanged:owner!,effect:{tool:'harvest',cells:[[m.c,m.r]],drops},toast:`收得${crop.name}×${drops.filter(d=>d.item===crop.item||d.item.startsWith(crop.item+'_')).reduce((n,d)=>n+d.count,0)}`};
      }
      const plot=this.settledPlot(owner!,m.c,m.r,now),crop=plot?.crop?FARM_PLANT_BY_ID[plot.crop]:undefined;
      if(!plot||!crop)return {toast:'这格还没有可收获的作物'};
      if(plot.withered_at)return {toast:'作物已经枯萎，用镰刀清理后重新播种'};
      if(!this.ready(plot))return {toast:farmPlantRequiresWater(crop,{space:farmCellSpace(plot.c,plot.r)??'field',medium:'ground',c:plot.c,r:plot.r})&&!soilWet(plot,now)?'土地缺水，浇水后继续成长':`还要约${Math.ceil((plot.growth_target_ms-plot.growth_ms)/60_000)}分钟成熟`};
      if(crop.harvestMethod==='scythe')return {toast:'这种作物用镰刀收割'};
      let amount=1;let drops:FarmDrop[];
      if(mine){
        const result=this.harvest(plot,now);drops=result.drops;amount=result.amount;
      }else{
        const result=this.steal(acct,plot,now);if('error'in result)return {toast:result.error};drops=[result.drop];
      }
      this.bump(owner!);
      return {changed:true,ownerChanged:owner!,effect:{tool:m.tool,cells:[[m.c,m.r]],drops},toast:mine?`收获${crop.name}×${amount}，农耕经验 +${crop.xp}`:`摘到${crop.name}×1，主人至少保留${crop.yield-Math.floor(crop.yield*.2)}份`};
    }
    this.bump(owner!);
    return {changed:true,ownerChanged:owner!,effect:{tool:m.tool,cells,...(seedItem?{item:seedItem}:{})},toast:m.tool==='hoe'?`翻好了${cells.length}格土地`:m.tool==='water'?`浇好了${cells.length}格，离线也会继续生长`:seedToast};
  }
}
