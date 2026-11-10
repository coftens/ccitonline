import {farmFurnaceForItem,farmFurnaceInputs} from '@cziu/shared';
import {farmFurnacePhase,farmFurnacePopup} from './FarmFurnace';
import {farmIsByproductFacility,farmByproductRecipeForItem,farmByproductInputPlan} from '@cziu/shared';
import {farmByproductPopup,farmByproductPhase} from './FarmByproducts';
import {farmToolEnchantment,farmToolDuration,farmToolChargeMs,farmToolChargeGrade,type FarmEnchantment} from '@cziu/shared';
import {farmToolAdjustmentDetail,farmMasteryDetail,farmBlessingPopup} from './FarmMastery';
import './FarmMastery.css';
import {
  FARM_CROPS, FARM_CROP_BY_ID, FARM_HOE_GRADES, FARM_RECIPES, FARM_UPGRADES,
  FARM_DEVICES, FARM_TRACTOR, FARM_DELIVERY_POINTS, ITEM_BY_ID, REL_NAME, FARM_SPRINKLER_ATTACHMENTS, FARM_ENRICHER_CAPACITY,
  FARM_SMELTING, FARM_CRAFTING, FARM_MATERIAL_SHOP, FARM_TOOL_GRADE_NAMES, FARM_SEASONS, FARM_SEASON_NAMES, FARM_XP_LEVELS,
  FARM_FACILITIES, FARM_FERTILIZERS, FARM_GREENHOUSE, FARM_PROFESSIONS, FARM_BEE_RULES, farmIngredientCount, farmInputPlan, farmProfessionBonus, farmGrowthMultiplier, farmProcessingMultiplier,
  FARM_FRUIT_TREES, FARM_ORCHARD_RULES, farmTreeCellValid, farmTreePlacementProblem,farmSaplingIdentity,
  FARM_TEA_RULES,FARM_POT_RULES,farmTeaCellValid,farmPotCellValid,farmPotFlowerSources,
  FARM_SCYTHE_GRADES,FARM_SCYTHE_UPGRADES,farmScytheGrade,farmScytheFootprint,farmGiantKind,
  FARM_AREA,FARM_RESTORATION_NODES,FARM_RESTORATION_RULES,farmRestorationPoint,
  farmStorageCapacity,farmIsMachine,farmMachineInputPlan,farmFacilityDescription,farmMachineRecipeForItem,
  farmCellValid, farmDeviceCellValid, farmWaterCapacity, farmBeeFlower, farmHoneyItem, farmStage, farmLiveTrellis,
  farmSoilWet,farmFertilizerUseProblem,farmGiantContains,farmRestorationCell,
  FARM_WOOD_TREES,FARM_TAPPERS,FARM_WOODLAND_RULES,farmWoodCellValid,farmWoodPlacementProblem,farmWoodGrowth,farmWoodStage,
  FARM_SCARECROWS,farmScarecrowVariantForItem,
  FARM_ANCIENT_EXCHANGE,farmCropForSeedItem,farmPlantableItemForCrop,farmSeedInputPlan,farmSeedShopProblem,
  farmPlantSowingProblem,farmPlantRequiresWater,
  farmIsResourceFacility,farmResourcePlacementProblem,FARM_RESOURCE_RECIPES,FARM_QUARTZ_REFINING,farmWoodPruneRecipe,farmMushroomLogCapacityProblem,
  FARM_PLANT_BY_ID,FARM_SEED_GROUPS,FARM_SEED_GROUP_BY_ID,farmSeedGroupForItem,farmSeedGroupProblem,farmCalendar,type FarmSeedGroupId,
  type FarmDeviceKind, type FarmMessage, type FarmMsg, type FarmOrder, type FarmOrderState,
  type FarmPersonal, type FarmTool, type FarmMachineTool, type FarmUpgradeTool, type FarmCalendar, type FarmVehicle, type FarmView, type FarmWork, type SelfState,
  type FarmFacilityKind, type FarmFertilizerKind, type FarmProfession, type FarmSprinklerAttachment, type FarmFruitKind,type FarmRestorationTarget,type FarmMillMsg,type FarmMillState,type FarmStatsMsg,type FarmStatsState,
  type FarmWoodKind,type FarmTapperKind,type FarmSeedTradeId,
  type FarmScarecrowVariant,type FarmScarecrowState,type FarmScarecrowStateMsg,
} from '@cziu/shared';
import {FARM_DECORATIONS,FARM_FLOORING,FARM_DECORATION_RECIPES,farmDecorationFromItem,farmFloorFromItem,farmIsHatItem,farmIsFenceKind,farmDecorationCellProblem,farmDecorationCapacityProblem,farmGateAxis,farmGatePair,type FarmDecorationKind,type FarmFloorKind,type FarmGateAxis} from '@cziu/shared';
import {farmDecorationRecipe,farmDecorationPopup} from './FarmDecorations';
import {FARM_SPECIAL_WOOD_SEEDS,FARM_SPECIAL_WOOD_RECIPES,farmWoodSeedReady,farmWoodSharedCycle,farmWoodMossProgress,type FarmSpecialWoodKind} from '@cziu/shared';
import {farmSpecialWoodSeedDetail,farmSpecialWoodRecipeDetail,farmNaturalSeedingPanel} from './FarmSpecialWoodland';
import {farmMagmaBedPopup} from './FarmMagmaBed';
import {FarmTreeMoveController} from './FarmTreeMove';
import {FarmPlanterMoveController} from './FarmPlanterMove';
import {farmPopupPlacement,type FarmPopupAnchor} from './FarmPopupPlacement';
import { Card, note } from './Card';
import { btn, h } from './Sheet';
import { itemImg } from '../art/items';
import { farmUiIcon, type FarmUiIcon } from '../art/farmUiIcons';
import { farmOrderBoxComplete, farmOrderDepositPlan, farmOrderItemCount, farmOrderMerge, farmOrderQualityBonus } from '@cziu/shared';
import { farmCookRecipe } from '@cziu/shared';
import { orderedFarmItems, farmInventoryName, farmInventoryImage } from './FarmInventory';
import { farmProductionPanel } from './FarmProduction';
import {inventoryChestPanel} from './InventoryChest';
import type {InventoryController} from './InventoryController';
import { farmMachinePopup,farmMachineInputHint } from './FarmMachine';
import {farmSeedGroupDetail} from './FarmSeedGroups';
import {farmSeedTradeDetail,farmQiTrialDetail,farmFiberSeedDetail} from './FarmSeedTrades';
import {farmResourcePopup,farmResourceReady} from './FarmResources';
import {farmMushroomLogPopup,farmMushroomLogReady} from './FarmMushroomLog';
import {farmTrufflePopup,farmTruffleFeedRecipe} from './FarmTruffle';
import {farmHarvesterPopup,farmHarvesterStorage,type FarmHarvesterHooks} from './FarmHarvester';
import {FARM_HARVESTER_RULES,farmHarvesterPlacementProblem,type FarmHarvesterMessage,type FarmHarvesterState} from '@cziu/shared';
import {farmFacilityContains,farmTruffleShelterPlacementProblem,FARM_TRUFFLE_FEED_RECIPES,type FarmTruffleMessage,type FarmPotView} from '@cziu/shared';
import {farmAlternativeRecipe,farmQuartzRefining} from './FarmResourceRecipes';
import { farmDevicePopup } from './FarmDevice';
import { farmBeePopup } from './FarmBee';
import { farmTreePopup } from './FarmTree';
import { farmGreenhouseRepairPopup,farmRepairSummary } from './FarmGreenhouseRepair';
import { farmTrellisPopup } from './FarmTrellis';
import { farmTeaPopup } from './FarmTea';
import { farmPotPopup } from './FarmPot';
import { farmGiantPopup } from './FarmGiant';
import {farmWoodTreePopup,farmTapperReady,farmTapperKey} from './FarmWoodTree';
import { FarmMillUI } from './FarmMill';
import { FarmStatsUI } from './FarmStats';
import { FarmScarecrowsUI } from './FarmScarecrows';
import '../farming.css';

export interface FarmingHooks {
  send(m: FarmMsg): void;
  self(): SelfState | null;
  card: Card;
  login(): void;
  aim(): { c: number; r: number; dir: number };
  navigate?(x:number,y:number,name:string):void;
  goGreenhouse?():void;
  goRestoration?():void;
  sendMill?(message:FarmMillMsg):void;
  millNearby?():boolean;
  goMill?():void;
  sendStats?(message:FarmStatsMsg):void;
  statsOnline?():boolean;
  sendScarecrows?(message:FarmScarecrowStateMsg):void;
  scarecrowsOnline?():boolean;
  scarecrowsNearby?():boolean;
  openInventory?():void;
  inventory?:InventoryController;
  chestNearby?(c:number,r:number):boolean;
  useItem?(id:string):void;
  deviceScreen?(c:number,r:number):FarmPopupAnchor|null;
  harvesterNearby?(c:number,r:number):boolean;
  visitsNearby?():boolean;
  openVisits?():void;
  giantScreen?(id:string):FarmPopupAnchor|null;
  woodScreen?(id:string):FarmPopupAnchor|null;
  openCampusTappers?():void;
  cancelTruffle?():void;
  cancelContinuous?():void;
  /** 上灶 (C3/S04): the hands-on route beside quick cooking, for recipes that allow it. */
  stove?(recipe:string):void;
  moveGardenPot?(pot:FarmPotView):void;
  cancelGarden?():void;
  gardenRecovery?():HTMLElement[];
  sound(cue: 'charge' | 'hoe' | 'water' | 'seed' | 'harvest', grade?: number): void;
}

type Placement = FarmDeviceKind | 'remove' | null;
type Hold = { toolRevision:number;toolEffect:FarmEnchantment|null;toolGrade:number;c:number; r:number; dir:number; tool:FarmTool | null; crop:string; seedSource:FarmSeedGroupId|null;seedItem:string|null;seedOwner:{acct:number;owner:number;space:string}|null;at:number; placement:Placement;scarecrowVariant:FarmScarecrowVariant|null;deviceTarget:{acct:number;owner:number;space:string;item:string|null;expectedId:string|null}|null;fertilizer:FarmFertilizerKind|null;fertilizerTarget:{acct:number;owner:number;space:string;cycle:string|null}|null;facility:FarmFacilityKind|null;facilityTarget:{acct:number;owner:number;space:string;item:string}|null;attachment:FarmSprinklerAttachment|null;tree:FarmFruitKind|null;treeTarget:{acct:number;owner:number;space:string;item:string}|null;woodSeed:FarmWoodKind|null;woodOwner:{acct:number;owner:number;space:string}|null;tea:boolean;pot:boolean;potTarget:{id:string;plantId:string|null}|null };
type CatalogueEntry = { id:string; title:string; subtitle:string; icon:()=>HTMLElement };
type Detail = { root:HTMLElement; refresh:()=>void };
const initialPersonal = ():FarmPersonal => ({claimed:false,hoe:0,water:0,waterLeft:0,harvests:0,tractorOwned:false});
const initialOrders = ():FarmOrderState => ({offers:[],active:[],completedToday:0,limit:3});
const requestId = () => crypto.randomUUID();
const enough = (bag:Record<string,number>, need:Record<string,number>) => !!farmInputPlan(bag,need);
const cleanMaterials = (value:object):Record<string,number> => Object.fromEntries(Object.entries(value).filter((p):p is [string,number]=>typeof p[1]==='number'));
const description = (text:string) => h('p.farm-copy',null,text);
const caption = (text:string) => h('p.farm-caption',null,text);
const sectionTitle = (text:string) => h('h3.farm-section-title',null,text);
const placeName = (place:string) => FARM_DELIVERY_POINTS.find(p=>p.place===place)?.name ?? place;
const UPGRADE_NAMES:Record<FarmUpgradeTool,string>={hoe:'锄头',water:'水壶',axe:'斧头',pickaxe:'镐子'};
const DEVICE_KINDS=Object.keys(FARM_DEVICES) as FarmDeviceKind[];
const FACILITY_KINDS=Object.keys(FARM_FACILITIES) as FarmFacilityKind[];
const FERTILIZER_KINDS=Object.keys(FARM_FERTILIZERS) as FarmFertilizerKind[];
const ATTACHMENT_KINDS=Object.keys(FARM_SPRINKLER_ATTACHMENTS) as FarmSprinklerAttachment[];
const FRUIT_KINDS=Object.keys(FARM_FRUIT_TREES) as FarmFruitKind[];
const WOOD_KINDS=Object.keys(FARM_WOOD_TREES) as FarmWoodKind[];
const TAPPER_KINDS=Object.keys(FARM_TAPPERS) as FarmTapperKind[];
const machineTool=(tool:FarmTool|null):tool is FarmMachineTool=>tool==='hoe'||tool==='water'||tool==='seed'||tool==='harvest';
const timeLeft=(ms:number)=>ms<=0?'即将':ms>=86_400_000?`${Math.floor(ms/86_400_000)}天${Math.floor(ms%86_400_000/3_600_000)}小时`:ms<3_600_000?`${Math.max(1,Math.ceil(ms/60_000))}分钟`:`${Math.floor(ms/3_600_000)}小时${Math.ceil(ms%3_600_000/60_000)}分`;

/** Paper catalogue UI; inventory, upgrades, devices and orders change only after server confirmation. */
export class FarmingUI {
  view:FarmView|null=null;
  personal:FarmPersonal=initialPersonal();
  tool:FarmTool|null=null;
  crop=FARM_CROPS[0].id;
  placement:Placement=null;
  vehicle:FarmVehicle|null=null;
  orders:FarmOrderState=initialOrders();
  calendar:FarmCalendar|null=null;
  onDemo?:(shop:FarmWork)=>void;

  private readonly hud:HTMLElement;
  private readonly topControls:HTMLElement;
  private readonly cornerMenu:HTMLElement;
  private readonly menuButton:HTMLButtonElement;
  private readonly chargeText:HTMLElement;
  private readonly itemName:HTMLElement;
  private readonly mill:FarmMillUI;
  private readonly stats:FarmStatsUI;
  private readonly scarecrows:FarmScarecrowsUI;
  private readonly treeMove:FarmTreeMoveController;
  private readonly planterMove:FarmPlanterMoveController;
  private itemNameTimer=0;
  private readonly slots:{button:HTMLButtonElement;count:HTMLElement;number:HTMLElement;image:HTMLElement;item:string|null;imageKey?:string}[]=[];
  private hotbarItems:(string|null)[]=[];
  private _selectedItem:string|null=null;
  private _selectedStackId:string|null=null;
  private fertilizer:FarmFertilizerKind|null=null;
  private facility:FarmFacilityKind|null=null;
  private hold:Hold|null=null;
  private decorationHold:{c:number;r:number;dir:number;key:string;acct:number;owner:number;space:string;item:string|null}|null=null;
  private gateAxisOverride:FarmGateAxis|null=null;
  private readonly gateRotate:HTMLButtonElement;
  private gatePreview:{c:number;r:number;dir:number}|null=null;
  private saidGrade=-1;
  private lastAction=-Infinity;
  private pendingUntil=0;
  private nextRefresh=0;
  private account:number|null;
  private disposed=false;
  private viewRoot:HTMLElement|null=null;
  private refreshCurrent:(()=>void)|null=null;
  private notice:HTMLElement|null=null;
  private noticeTimer=0;
  private devicePopup:{root:HTMLElement;refresh:()=>void;dispose?:()=>void;acct:number;owner:number;space:string;id:string;c:number;r:number;kind:'furnace'|'byproduct'|'decoration'|'device'|'bee'|'tree'|'wood'|'restoration'|'trellis'|'machine'|'resource'|'blessing'|'mushroom-log'|'magma-bed'|'truffle'|'harvester'|'tea'|'pot'|'giant'}|null=null;
  private serverOffset=0;
  truffleSampledAt=0;
  harvesterSampledAt=0;
  harvesterState:FarmHarvesterState|null=null;
  private shop:FarmWork|null=null;
  private shopTab='main';
  private fertilizerFamily:'quality'|'speed'|'retaining'='quality';
  private gateTab='garden';
  private ordersTab:'offer'|'active'='offer';
  private selected='';
  private selectedOrder='';
  private deliveryPlace:string|undefined;
  private orderShape='';
  private quantity=5;
  private treeQuantity=1;
  private stopSentAt=0;
  private readonly blur=()=>this.cancel();
  private readonly hidden=()=>{if(document.hidden)this.cancel();};
  private readonly inventoryOrder=()=>this.refreshHUD();
  private readonly resized=()=>{this.refreshHUD();this.refreshDevice();};
  private readonly closeMenuOutside=(e:PointerEvent)=>{
    if(!this.cornerMenu.hidden&&!this.cornerMenu.contains(e.target as Node)&&!this.menuButton.contains(e.target as Node))this.closeCornerMenu();
    if(this.devicePopup&&!this.devicePopup.root.contains(e.target as Node))this.closeDevice();
  };
  private readonly closeMenuEscape=(e:KeyboardEvent)=>{if(e.key==='Escape'){this.closeCornerMenu();this.closeDevice();this.cancel();}};

  constructor(private readonly hooks:FarmingHooks){
    this.mill=new FarmMillUI({self:()=>hooks.self(),card:hooks.card,login:()=>hooks.login(),nearby:()=>!!hooks.millNearby?.(),send:message=>hooks.sendMill?.(message)});
    this.stats=new FarmStatsUI({self:()=>hooks.self(),card:hooks.card,login:()=>hooks.login(),online:()=>hooks.statsOnline?.()??true,send:message=>hooks.sendStats?.(message),back:()=>this.openGate()});
    this.scarecrows=new FarmScarecrowsUI({self:()=>hooks.self(),online:()=>hooks.scarecrowsOnline?.()??hooks.statsOnline?.()??true,nearby:()=>hooks.scarecrowsNearby?.()??false,sendState:message=>hooks.sendScarecrows?.(message),send:message=>hooks.send(message),showDeluxe:()=>{this.shopTab='craft';this.selected='deluxe_scarecrow';this.renderShop();}});
    this.account=hooks.self()?.acct??null;
    this.gateRotate=btn('↻',()=>this.rotateGatePreview());this.gateRotate.classList.add('farm-gate-rotate');this.gateRotate.setAttribute('aria-label','旋转待放园门');this.gateRotate.title='转向（R）';this.gateRotate.hidden=true;this.isolate(this.gateRotate,true);document.body.append(this.gateRotate);
    this.chargeText=h('span.farm-charge',{hidden:true,'aria-live':'polite'});
    this.itemName=h('span.farm-item-name',{'aria-live':'polite',hidden:true});
    this.treeMove=new FarmTreeMoveController({view:()=>this.view,account:()=>this.hooks.self()?.acct??null,now:()=>Date.now()+this.serverOffset,intent:()=>this.personal.treeMove??null,mounted:()=>!!this.vehicle?.mounted,blocked:()=>this.hooks.card.open||this.pending,selected:()=>this._selectedItem,send:m=>{if(m.op==='tree-move-commit')this.pendingUntil=performance.now()+1100;this.hooks.send(m);},name:text=>this.showTransientName(text)});
    this.planterMove=new FarmPlanterMoveController({view:()=>this.view,account:()=>this.hooks.self()?.acct??null,now:()=>this.serverNow,intent:()=>this.personal.planterMove??null,mounted:()=>!!this.vehicle?.mounted,blocked:()=>this.hooks.card.open||this.pending,online:()=>this.hooks.statsOnline?.()??true,selected:()=>this._selectedItem,send:m=>{if(m.op==='planter-move-commit')this.pendingUntil=performance.now()+1100;this.hooks.send(m);},name:text=>this.showTransientName(text)});
    const inventory=this.cornerButton('bag','背包',()=>this.openInventory());
    const map=this.cornerButton('map','地图',()=>this.openExisting('map-btn'));
    this.menuButton=this.cornerButton('menu','菜单',()=>{
      if(this.cornerMenu.hidden){this.cancel();this.cornerMenu.hidden=false;this.menuButton.setAttribute('aria-expanded','true');}
      else this.closeCornerMenu();
    });
    this.menuButton.setAttribute('aria-expanded','false');this.menuButton.setAttribute('aria-controls','farm-corner-menu');
    this.topControls=h('nav.farm-top-controls',{hidden:true,'aria-label':'农田功能'},inventory,map,this.menuButton);
    this.cornerMenu=h('div.pop.farm-corner-menu',{id:'farm-corner-menu',hidden:true,'aria-label':'农田菜单'});
    const choices:[string,()=>void][]=[
      ['任务',()=>this.openExisting('tb-tasks')],['采购',()=>this.openOrders()],['聊天',()=>this.openExisting('tb-chat')],
      ['菜园管理',()=>this.openGate()],['手账',()=>this.openExisting('tb-journal')],['校园设置',()=>this.openExisting('tb-more')],
    ];
    for(const [label,run]of choices)this.cornerMenu.append(btn(label,()=>{this.closeCornerMenu();run();}));
    const toolStrip=h('div.farm-hotbar-slots',{'aria-label':'物品栏'});
    for(let i=0;i<8;i++){
      const b=btn('',()=>this.selectHotbar(i));b.classList.add('farm-hotbar-slot');b.setAttribute('aria-label',`快捷格 ${i+1}`);b.setAttribute('aria-pressed','false');
      const image=h('span.farm-slot-image'),count=h('span.farm-slot-count'),number=h('span.farm-slot-key',null,String(i+1));
      b.append(number,image,count);toolStrip.append(b);this.slots.push({button:b,count,number,image,item:null});
    }
    this.hud=h('section.farm-hud',{id:'farm-hud',hidden:true,'aria-label':'物品栏'},toolStrip,this.chargeText,this.itemName);
    this.isolate(this.hud,true);this.isolate(this.topControls,true);this.isolate(this.cornerMenu);document.body.append(this.hud,this.topControls,this.cornerMenu);
    window.addEventListener('blur',this.blur);document.addEventListener('visibilitychange',this.hidden);
    window.addEventListener('farm-inventory-order',this.inventoryOrder);
    window.addEventListener('resize',this.resized);
    document.addEventListener('pointerdown',this.closeMenuOutside,true);
    document.addEventListener('keydown',this.closeMenuEscape,true);
  }

  get active(){return this.view!==null;}
  openMill(){
    this.cancel();this.closeDevice();this.closeCornerMenu();this.viewRoot=null;this.refreshCurrent=null;
    if(this.hooks.self()&&!this.hooks.millNearby?.()&&this.hooks.goMill){this.hooks.card.hide();this.hooks.goMill();return true;}
    return this.mill.open();
  }
  receiveMill(state:FarmMillState){this.mill.receive(state);}
  resetMill(){this.mill.reset();}
  inspectMill(){return this.mill.inspect();}
  openStats(){this.cancel();this.closeDevice();this.closeCornerMenu();return this.stats.open();}
  receiveStats(state:FarmStatsState){this.stats.receive(state);}
  resetStats(){this.stats.reset();}
  markStatsDirty(){this.stats.markDirty();}
  inspectStats(){return this.stats.inspect();}
  receiveScarecrows(state:FarmScarecrowState){this.scarecrows.receive(state);this.refreshCurrent?.();}
  resetScarecrows(){this.scarecrows.reset();}
  markScarecrowsDirty(){this.scarecrows.markDirty();}
  get selectedItem():string|null{return this._selectedItem;}
  get selectedStackId():string|null{return this._selectedStackId;}
  get previewSeedSource():FarmSeedGroupId|null{return this.tool==='seed'&&this._selectedItem?farmSeedGroupForItem(this._selectedItem)?.id??null:null;}
  get previewSeedItem():string|null{return this._selectedItem&&(this.previewSeedSource||farmPlantableItemForCrop(this.crop,this._selectedItem))?this._selectedItem:null;}
  private hasSeed(item:string|null,group:FarmSeedGroupId|null=this.previewSeedSource,crop=this.crop):boolean{
    return !!item&&(group?farmSeedGroupForItem(item)?.id===group&&this.count(item)>0:!!farmSeedInputPlan(crop,this.hooks.self()?.bag??{},item));
  }
  private seedGroupProblem(group:FarmSeedGroupId|null):string|null{return group?farmSeedGroupProblem(group,this.calendar?.season??farmCalendar(Date.now()+this.serverOffset).season,this.view?.space==='greenhouse'):null;}
  private seedLocationProblem(_c:number,_r:number,pot:boolean,group=this.previewSeedSource,cropId=this.crop):string|null{
    if(group)return this.seedGroupProblem(group);const crop=FARM_CROP_BY_ID[cropId];
    return crop?farmPlantSowingProblem(crop,this.calendar?.season??farmCalendar(Date.now()+this.serverOffset).season,{space:this.view?.space??'field',medium:pot?'pot':'ground'}):'请选择有效种源';
  }
  private seedTradeHooks(){return {self:()=>this.hooks.self(),level:()=>this.personal.level??0,trial:()=>this.personal.qiTrial,pending:()=>this.pending,send:(m:FarmMsg)=>this.send(m)};}
  get hotbarCount():number{return Math.min(8,Math.max(1,Math.floor((innerWidth-16)/46)));}
  get charging(){return this.hold!==null||this.decorationHold!==null||this.treeMove.charging||this.planterMove.charging;}
  get previewTreeMove(){return this.treeMove.preview;}
  get serverNow(){return Date.now()+this.serverOffset;}
  treeMoveKey(){const move=this.previewTreeMove;return move?`${move.id}:${move.sourceId}:${move.revision}`:null;}
  placeTreeMove(c:number,r:number,key:string){return key===this.treeMoveKey()&&this.treeMove.begin(c,r)&&this.treeMove.release();}
  planterMoveKey(){const move=this.previewMove;return move?`${move.id}:${move.sourceId}:${move.revision}:${move.plantId}:${move.cycle}:${move.teaId}:${move.teaRevision}`:null;}
  placePlanterMove(c:number,r:number,key:string){return key===this.planterMoveKey()&&this.planterMove.begin(c,r)&&this.planterMove.release();}
  mushroomLogPlacementKey(){return this.view?.mine&&this.previewFacility==='mushroom_log'?JSON.stringify([this.hooks.self()?.acct,this.view.owner,this.view.space,this._selectedItem,this.count('farm_mushroom_log')]):null;}
  placeMushroomLog(c:number,r:number,key:string){return key===this.mushroomLogPlacementKey()&&this.begin(c,r,0)&&this.release();}
  magmaBedPlacementKey(){return this.view?.mine&&this.previewFacility==='magma_bed'?JSON.stringify([this.hooks.self()?.acct,this.view.owner,this.view.space,this._selectedItem,this.count('farm_magma_bed')]):null;}
  placeMagmaBed(c:number,r:number,key:string){return key===this.magmaBedPlacementKey()&&this.begin(c,r,0)&&this.release();}
  saplingPlacementKey(){return this.view?.mine&&this.previewTree?JSON.stringify([this.hooks.self()?.acct,this.view.owner,this.view.space,this._selectedItem,this.count(this._selectedItem!)]):null;}
  placeSapling(c:number,r:number,key:string){return key===this.saplingPlacementKey()&&this.begin(c,r,0)&&this.release();}
  trufflePlacementKey(){return this.view?.mine&&this.previewFacility==='truffle_shelter'?JSON.stringify([this.hooks.self()?.acct,this.view.owner,this.view.space,this._selectedItem,this.count('farm_truffle_shelter')]):null;}
  placeTruffleShelter(c:number,r:number,key:string){return key===this.trufflePlacementKey()&&this.begin(c,r,0)&&this.release();}
  harvesterPlacementKey(){return this.view?.mine&&this.previewFacility==='harvester_hut'?JSON.stringify([this.hooks.self()?.acct,this.view.owner,this.view.space,this._selectedItem,this.count('farm_harvester_hut')]):null;}
  placeHarvester(c:number,r:number,key:string){return key===this.harvesterPlacementKey()&&this.begin(c,r,0)&&this.release();}
  harvesterKey(c:number,r:number){const f=this.view?.facilities?.find(f=>f.kind==='harvester_hut'&&farmFacilityContains(f,c,r)),state=this.harvesterState?.stations.find(s=>s.id===f?.id),direct=this._selectedItem==='farm_battery_pack'||this._selectedItem==='farm_raisins';return f?JSON.stringify([f.id,f.c,f.r,this.view?.mine&&direct?state?.revision:null,direct?this._selectedItem:null,direct?this.count(this._selectedItem!):null]):null;}
  truffleShelterKey(c:number,r:number){const f=this.view?.facilities?.find(f=>f.kind==='truffle_shelter'&&farmFacilityContains(f,c,r)),state=this.personal.truffle;return f?JSON.stringify([f.id,f.c,f.r,this.view?.mine&&this._selectedItem==='farm_truffle_feed'?state?.revision:null,this.view?.mine?state?.outing?.id:null,this.view?.mine?this.count('farm_truffle_feed'):null]):null;}
  private specialWoodHooks(){return {self:()=>this.hooks.self(),level:()=>this.personal.level??0,state:()=>this.personal.specialWoodland,pending:()=>this.pending,mine:()=>!!this.view?.mine,online:()=>this.hooks.statsOnline?.()??true,now:()=>Date.now()+this.serverOffset,send:(m:FarmMsg)=>this.send(m)};}
  get previewDecoration():FarmDecorationKind|null{return this._selectedItem?farmDecorationFromItem(this._selectedItem):null;}
  get previewFloor():FarmFloorKind|null{return this._selectedItem?farmFloorFromItem(this._selectedItem):null;}
  gateAxis(c:number,r:number,dir:number):FarmGateAxis{return this.gateAxisOverride??farmGateAxis(c,r,this.view?.decorations??[],dir===1||dir===2?'v':'h');}
  rotateGatePreview(){if(this.previewDecoration!=='gate'||!this.gatePreview||this.vehicle?.mounted)return false;const {c,r,dir}=this.gatePreview;this.cancelHold();this.gateAxisOverride=this.gateAxis(c,r,dir)==='h'?'v':'h';return true;}
  updateGatePreview(aim:{c:number;r:number;dir:number}|null,point:{x:number;y:number}|null){this.gatePreview=aim;this.gateRotate.hidden=!aim||!point||this.previewDecoration!=='gate'||!this.view?.mine||!!this.vehicle?.mounted||this.hooks.card.open;if(this.gateRotate.hidden)return;this.gateRotate.style.left=`${Math.max(8,Math.min(innerWidth-44,point!.x+28))}px`;this.gateRotate.style.top=`${Math.max(56,Math.min(innerHeight-112,point!.y+12))}px`;}
  get previewDevice():Placement{return this.placement;}
  get previewScarecrowVariant():FarmScarecrowVariant|null{return this.placement==='scarecrow'&&this._selectedItem?farmScarecrowVariantForItem(this._selectedItem):null;}
  get previewFertilizer():boolean{return this.fertilizer!==null;}
  get previewFertilizerKind():FarmFertilizerKind|null{return this.fertilizer;}
  get previewFacility():FarmFacilityKind|null{return this.facility;}
  get previewAttachment():FarmSprinklerAttachment|null{return ATTACHMENT_KINDS.find(kind=>FARM_SPRINKLER_ATTACHMENTS[kind].item===this._selectedItem)??null;}
  get previewTree():FarmFruitKind|null{return farmSaplingIdentity(this._selectedItem)?.kind??null;}
  get previewWoodSeed():FarmWoodKind|null{return WOOD_KINDS.find(kind=>FARM_WOOD_TREES[kind].seed===this._selectedItem)??null;}
  get previewTreeFertilizer():boolean{return this._selectedItem===FARM_WOODLAND_RULES.treeFertilizer.item;}
  get previewTapper():FarmTapperKind|null{return TAPPER_KINDS.find(kind=>FARM_TAPPERS[kind].item===this._selectedItem)??null;}
  get previewTea():boolean{return this._selectedItem==='farm_tea_sapling';}
  get previewPot():boolean{return this._selectedItem==='farm_garden_pot';}
  get previewMove(){return this.planterMove.preview;}
  get inspectedDevice():{c:number;r:number}|null{return this.devicePopup?.kind==='device'?{c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedBee():{c:number;r:number}|null{return this.devicePopup?.kind==='bee'?{c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedTree():{c:number;r:number}|null{return this.devicePopup?.kind==='tree'?{c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedRestoration():FarmRestorationTarget|null{return this.devicePopup?.kind==='restoration'?this.devicePopup.id as FarmRestorationTarget:null;}
  get inspectedTrellis():{c:number;r:number}|null{return this.devicePopup?.kind==='trellis'?{c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedMachine():{c:number;r:number}|null{return this.devicePopup&&(this.devicePopup.kind==='furnace'||this.devicePopup.kind==='byproduct'||this.devicePopup.kind==='blessing'||this.devicePopup.kind==='machine'||this.devicePopup.kind==='resource'||this.devicePopup.kind==='mushroom-log'||this.devicePopup.kind==='magma-bed'||this.devicePopup.kind==='harvester'||this.devicePopup.kind==='truffle')?{c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedTea():{id:string;c:number;r:number}|null{return this.devicePopup?.kind==='tea'?{id:this.devicePopup.id,c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedPot():{id:string;c:number;r:number}|null{return this.devicePopup?.kind==='pot'?{id:this.devicePopup.id,c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedGiant():{id:string;c:number;r:number}|null{return this.devicePopup?.kind==='giant'?{id:this.devicePopup.id,c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedWoodTree():{id:string;c:number;r:number}|null{return this.devicePopup?.kind==='wood'?{id:this.devicePopup.id,c:this.devicePopup.c,r:this.devicePopup.r}:null;}
  get inspectedDecoration():string|null{return this.devicePopup?.kind==='decoration'?this.devicePopup.id:null;}
  get scytheGrade(){return farmScytheGrade(this.personal.scythe);}
  get chargeTarget(){const hold=this.hold??this.decorationHold??this.treeMove.target??this.planterMove.target;return hold?{c:hold.c,r:hold.r,dir:hold.dir}:null;}
  get chargeGrade(){
    const a=this.hold;if(!a||a.placement||a.tool!=='hoe'&&a.tool!=='water')return 0;
    return farmToolChargeGrade(a.toolGrade,Math.max(0,performance.now()-a.at),a.toolEffect);
  }

  toolEffect(tool:FarmTool|null=this.tool){return tool?farmToolEnchantment(this.personal.enchantments,tool):null;}
  toolRevision(tool:FarmTool|null=this.tool){return tool==='hoe'||tool==='water'||tool==='axe'||tool==='pickaxe'?this.personal.enchantments?.[tool]?.revision??0:0;}
  get previewToolEffect(){return this.hold?.toolEffect??this.toolEffect();}
  get chargeStepMs(){return farmToolChargeMs(this.previewToolEffect);}
  private masteryHooks(){return {personal:()=>this.personal,self:()=>this.hooks.self(),pending:()=>this.pending,online:()=>this.hooks.statsOnline?.()??true,send:(m:FarmMsg)=>this.send(m)};}
  private isolate(root:HTMLElement,worldControls=false){
    for(const type of ['pointerdown','pointerup','click','dblclick'])root.addEventListener(type,e=>e.stopPropagation());
    for(const type of ['keydown','keyup','keypress'])root.addEventListener(type,e=>{
      const key=(e as KeyboardEvent).key,target=e.target as HTMLElement;
      if(key==='Escape')return;
      // Tool buttons keep focus for keyboard accessibility, but must not swallow world movement.
      // Native fields still own arrows/letters while the player is choosing a crop or quantity.
      if(worldControls&&!target.closest('input,select,textarea,[contenteditable=true]')&&key!==' '&&key!=='Enter')return;
      e.stopPropagation();
    });
  }
  private iconButton(icon:FarmUiIcon,label:string,run:()=>void){
    const b=btn('',run);b.classList.add('farm-icon-button');b.append(farmUiIcon(icon,24),h('span',null,label));return b;
  }
  private cornerButton(kind:'bag'|'map'|'menu',name:string,run:()=>void){
    const button=btn('',run);button.classList.add('farm-corner-button');button.title=name;button.setAttribute('aria-label',name);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=20;canvas.setAttribute('aria-hidden','true');
    const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
    const box=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
    if(kind==='bag'){
      box(6,2,8,3,'#513e2b');box(7,3,6,2,'#c8ab79');box(3,6,14,12,'#51432e');box(4,5,12,12,'#be985c');
      box(5,6,10,2,'#e2c58b');box(6,11,8,5,'#8c6b40');box(7,12,6,3,'#d2b070');box(9,8,2,5,'#eddb9e');
    }else if(kind==='map'){
      box(2,4,5,13,'#806a42');box(3,3,4,12,'#f1dcaa');box(7,5,6,13,'#c8b780');box(8,6,4,10,'#e5cc91');box(13,3,5,13,'#8f784c');box(13,4,4,11,'#f1dcaa');
      box(4,7,2,3,'#7eaa73');box(8,11,4,2,'#6e9bba');box(13,8,3,2,'#6e9bba');box(12,5,2,3,'#b95f41');box(11,6,4,1,'#b95f41');
    }else{
      for(const y of [4,9,14]){box(3,y,14,3,'#59442b');box(4,y,12,1,'#f2d6a0');}
    }
    button.append(canvas);return button;
  }
  private closeCornerMenu(){this.cornerMenu.hidden=true;this.menuButton.setAttribute('aria-expanded','false');}
  private count(id:string){return this.hooks.self()?.bag[id]??0;}
  private get pending(){return performance.now()<this.pendingUntil;}
  private get authenticated(){return !!this.hooks.self();}

  receive(m:FarmMessage){
    if(this.disposed)return;
    this.serverOffset=m.at-Date.now();this.truffleSampledAt=m.at;this.harvesterSampledAt=m.at;
    const oldOwner=this.view?.owner,oldSpace=this.view?.space??'field',wasMounted=!!this.vehicle?.mounted;
    const oldMove=this.personal.treeMove?.id,oldPlanterMove=this.personal.planterMove?.id;
    if(oldOwner!==m.farm?.owner||oldSpace!==(m.farm?.space??'field'))this.harvesterState=null;this.view=m.farm;this.personal={...m.personal};if(this.hold&&(this.hold.toolRevision!==this.toolRevision(this.hold.tool)||(this.hold.tool==='hoe'||this.hold.tool==='water')&&this.hold.toolGrade!==this.personal[this.hold.tool]))this.cancelHold();this.calendar=m.calendar??m.farm?.calendar??this.calendar;
    this.account=this.hooks.self()?.acct??null;this.pendingUntil=0;
    if(m.orders)this.orders=m.orders;
    if(m.vehicle!==undefined)this.vehicle=m.vehicle;
    else this.vehicle=m.farm?.mine?m.farm.vehicle??null:null;
    if(oldSpace!==(m.farm?.space??'field')){
      this.cancelHold();this.closeCornerMenu();
      if(this.viewRoot?.isConnected)this.hooks.card.hide();
      this.viewRoot=null;this.refreshCurrent=null;
    }
    if(oldOwner!==m.farm?.owner){
      this.cancelHold();this.placement=null;this.fertilizer=null;this.facility=null;this.tool=m.farm?(m.farm.mine?'hoe':'harvest'):null;
      this._selectedItem=m.farm?(m.farm.mine?'farm_tool_hoe':'farm_tool_harvest'):null;this._selectedStackId=null;
    }
    if(this.vehicle?.mounted&&!wasMounted){this._selectedStackId=null;this.placement=null;this.tool=this.vehicle.tool;this.crop=this.vehicle.crop;this._selectedItem=this.vehicle.tool==='seed'?this.vehicle.seedItem??(this.vehicle.seedSource?FARM_SEED_GROUP_BY_ID[this.vehicle.seedSource]?.item:FARM_CROP_BY_ID[this.vehicle.crop]?.seed)??null:`farm_tool_${this.vehicle.tool}`;}
    if(m.farm&&!m.farm.mine&&this._selectedItem&&this.ownerOnly(this._selectedItem)){this.cancelHold();this.placement=null;this.fertilizer=null;this.facility=null;this.tool='harvest';this._selectedItem='farm_tool_harvest';this._selectedStackId=null;}
    if(this.personal.treeMove&&oldMove!==this.personal.treeMove.id||this.personal.planterMove&&oldPlanterMove!==this.personal.planterMove.id){this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this.closeDevice();}
    this.treeMove.refresh();this.planterMove.refresh();
    this.refreshHUD();this.refreshPanel();this.refreshDevice();
  }

  receiveVehicle(owner:number,vehicle:FarmVehicle|null){
    if(this.view?.owner!==owner)return;
    this.view.vehicle=vehicle;
    if(this.view.mine){
      const wasMounted=!!this.vehicle?.mounted;
      this.vehicle=vehicle;this.pendingUntil=0;
      if(vehicle?.mounted&&!wasMounted){this._selectedStackId=null;this.cancelHold();this.placement=null;this.tool=vehicle.tool;this.crop=vehicle.crop;this._selectedItem=vehicle.tool==='seed'?vehicle.seedItem??(vehicle.seedSource?FARM_SEED_GROUP_BY_ID[vehicle.seedSource]?.item:FARM_CROP_BY_ID[vehicle.crop]?.seed)??null:`farm_tool_${vehicle.tool}`;}
    }
    this.refreshHUD();this.refreshPanel();
  }
  receiveTruffle(message:FarmTruffleMessage){
    const view=this.view;if(!view||view.owner!==message.owner||view.space==='greenhouse'||message.at<this.truffleSampledAt)return;
    view.truffleAppearance=message.appearance;this.serverOffset=message.at-Date.now();this.truffleSampledAt=message.at;
    if(view.mine&&message.state&&this.hooks.self()?.acct===view.owner&&message.state.at>=(this.personal.truffle?.at??0)){this.personal.truffle=message.state;view.tools.truffle=message.state;this.pendingUntil=0;}
    this.refreshDevice();this.refreshPanel();
  }
  receiveHarvester(message:FarmHarvesterMessage){
    const view=this.view;if(!view||view.owner!==message.owner||view.space==='greenhouse'||this.hooks.statsOnline?.()===false||message.at<this.harvesterSampledAt)return false;
    this.harvesterSampledAt=message.at;view.harvesterAppearance=message.appearance;this.serverOffset=message.at-Date.now();
    if(view.mine&&message.state&&this.hooks.self()?.acct===view.owner){this.harvesterState=message.state;this.pendingUntil=0;}
    else this.harvesterState=null;
    this.refreshDevice();this.refreshPanel();return true;
  }
  resetHarvester(){this.harvesterState=null;this.harvesterSampledAt=0;if(this.view)this.view.harvesterAppearance=[];if(this.devicePopup?.kind==='harvester')this.closeDevice();if(this.viewRoot?.classList.contains('farm-harvester-storage')){this.hooks.card.hide();this.viewRoot=null;this.refreshCurrent=null;}}
  toggleWorking(){if(this.vehicle?.mounted&&(this.vehicle.working||this.tool))this.setWorking(!this.vehicle.working);}

  selectHotbar(index:number){
    if(!Number.isInteger(index)||index<0||index>=this.hotbarCount||!this.active||!this.authenticated)return;
    const focused=document.activeElement as HTMLElement|null;
    if(this.hooks.card.open||focused?.closest('input,select,textarea,[contenteditable=true],.sheet'))return;
    this.hooks.cancelGarden?.();
    const id=orderedFarmItems(this.hooks.self(),this.personal)[index],stack=this.hooks.self()?.inventory?.slots[index];
    if(!id||!this.owns(id)){this.cancel();this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this.showItemName(null);this.refreshHUD();return;}
    if(!this.view!.mine&&this.ownerOnly(id))return;
    if(this.vehicle?.mounted&&farmCropForSeedItem(id)?.trellis){note('棚架作物需要下车手播，记得留一格通道');return;}
    const scarecrow=farmScarecrowVariantForItem(id),device=scarecrow?'scarecrow':DEVICE_KINDS.find(k=>FARM_DEVICES[k].item===id),facility=FACILITY_KINDS.find(k=>FARM_FACILITIES[k].item===id),fertilizer=FERTILIZER_KINDS.find(k=>FARM_FERTILIZERS[k].item===id),attachment=ATTACHMENT_KINDS.find(k=>FARM_SPRINKLER_ATTACHMENTS[k].item===id),tree=farmSaplingIdentity(id)?.kind,wood=WOOD_KINDS.find(k=>FARM_WOOD_TREES[k].seed===id),tapper=TAPPER_KINDS.find(k=>FARM_TAPPERS[k].item===id),handOnly=!!farmDecorationFromItem(id)||!!farmFloorFromItem(id)||farmIsHatItem(id)||device||facility||fertilizer||attachment||tree||wood||tapper||id===FARM_WOODLAND_RULES.treeFertilizer.item||['farm_tool_axe','farm_tool_pickaxe','farm_tool_scythe','farm_tea_sapling','farm_garden_pot'].includes(id);
    if(this.vehicle?.mounted&&handOnly){note('先下车，再使用这件物品');return;}
    this.cancel();this.placement=null;this.tool=null;this.fertilizer=null;this.facility=null;
    if(this._selectedItem===id&&(!stack||this._selectedStackId===stack.stackId)){this._selectedItem=null;this._selectedStackId=null;this.showItemName(null);this.refreshHUD();return;}
    this._selectedItem=id;this._selectedStackId=stack?.stackId??null;this.gateAxisOverride=null;
    if(id==='farm_tool_hoe')this.tool='hoe';
    else if(id==='farm_tool_water')this.tool='water';
    else if(id==='farm_tool_harvest')this.tool='harvest';
    else if(id==='farm_tool_axe')this.tool='axe';
    else if(id==='farm_tool_pickaxe')this.tool='pickaxe';
    else if(id==='farm_tool_scythe')this.tool='scythe';
    else if(fertilizer)this.fertilizer=fertilizer;
    else if(facility)this.facility=facility;
    else {
      const group=farmSeedGroupForItem(id),crop=farmCropForSeedItem(id);
      if(group){this.crop='';this.tool='seed';}
      else if(crop){this.crop=crop.id;this.tool='seed';}
      else if(device)this.placement=device;
    }
    if(this.vehicle?.mounted&&this.tool)this.changeVehicleMode(this.tool,true);
    this.showItemName(id);
    this.refreshHUD();
  }

  private showItemName(id:string|null){
    this.showTransientName(id?farmInventoryName(id,this.personal):null);
  }
  private showTransientName(text:string|null){
    window.clearTimeout(this.itemNameTimer);this.itemNameTimer=0;
    this.itemName.classList.remove('fading');this.itemName.hidden=!text;
    if(!text){this.itemName.textContent='';return;}
    this.itemName.textContent=text;
    this.itemNameTimer=window.setTimeout(()=>{this.itemName.classList.add('fading');this.itemNameTimer=window.setTimeout(()=>{this.itemName.hidden=true;this.itemNameTimer=0;},200);},1700);
  }

  private owns(id:string):boolean{return id.startsWith('farm_tool_')?this.personal.claimed:this.count(id)>0;}
  private ownerOnly(id:string):boolean{return !!farmDecorationFromItem(id)||!!farmFloorFromItem(id)||farmIsHatItem(id)||!!farmScarecrowVariantForItem(id)||!!farmCropForSeedItem(id)||id.startsWith('seed_')||WOOD_KINDS.some(k=>FARM_WOOD_TREES[k].seed===id)||TAPPER_KINDS.some(k=>FARM_TAPPERS[k].item===id)||id===FARM_WOODLAND_RULES.treeFertilizer.item||!!farmSaplingIdentity(id)||FERTILIZER_KINDS.some(k=>FARM_FERTILIZERS[k].item===id)||FACILITY_KINDS.some(k=>FARM_FACILITIES[k].item===id)||DEVICE_KINDS.some(k=>FARM_DEVICES[k].item===id)||ATTACHMENT_KINDS.some(k=>FARM_SPRINKLER_ATTACHMENTS[k].item===id)||['farm_tool_hoe','farm_tool_axe','farm_tool_pickaxe','farm_tea_sapling','farm_garden_pot'].includes(id);}
  private openExisting(id:string){this.cancel();this.closeCornerMenu();this.hooks.card.hide();document.getElementById(id)?.click();}
  private openInventory(){this.cancel();this.closeCornerMenu();this.hooks.card.hide();if(this.hooks.openInventory)this.hooks.openInventory();else document.getElementById('tb-bag')?.click();}
  useSelectedItem():boolean{
    if(!this._selectedItem||this.tool||this.placement||this.fertilizer||this.facility||this.previewAttachment||this.previewTree||this.previewTea||this.previewPot||this.previewMove)return false;
    const item=ITEM_BY_ID[this._selectedItem];
    if(item?.food&&this.owns(this._selectedItem)&&this.hooks.useItem){
      if(performance.now()-this.lastAction<350)return true;
      this.lastAction=performance.now();this.hooks.useItem(this._selectedItem);return true;
    }
    return false;
  }

  begin(c:number,r:number,dir:number):boolean{
    if(this.previewTreeMove)return this.treeMove.begin(c,r);
    if(this.previewMove)return this.planterMove.begin(c,r);
    if(this.canUseDecoration(c,r)&&!this.disposed&&this.active&&this.authenticated&&!this.charging&&!this.vehicle?.mounted&&!this.hooks.card.open){const key=this.decorationTargetKey(c,r,dir);if(!key)return false;this.decorationHold={c,r,dir,key,acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field',item:this._selectedItem};return true;}
    const attachment=this.previewAttachment,tree=this.previewTree,woodSeed=this.previewWoodSeed,tea=this.previewTea,pot=this.previewPot;
    const seedItem=this.tool==='seed'?this.previewSeedItem:null,seedSource=this.previewSeedSource;
    const potTarget=this.view?.pots?.find(p=>p.c===c&&p.r===r);
    if(this.disposed||!this.active||!this.authenticated||this.vehicle?.mounted||this.hold||(!this.tool&&!this.placement&&!this.fertilizer&&!this.facility&&!attachment&&!tree&&!woodSeed&&!tea&&!pot))return false;
    const validCell=woodSeed?farmWoodCellValid(c,r):pot||potTarget?farmPotCellValid(c,r):tea?farmTeaCellValid(c,r):tree?farmTreeCellValid(c,r):this.placement||this.facility||attachment?farmDeviceCellValid(c,r):farmCellValid(c,r);
    if(this.hooks.card.open||!validCell||!Number.isInteger(dir)||dir<0||dir>3)return false;
    if(performance.now()-this.lastAction<farmToolDuration(this.tool==='scythe'?520:260,this.toolEffect()))return false;
    if(this.tool==='seed'){const problem=this.seedLocationProblem(c,r,!!potTarget,seedSource);if(problem){note(problem);return false;}}
    if(woodSeed){
      if(!this.view!.mine||this.count(FARM_WOOD_TREES[woodSeed].seed)<1||this.pending)return false;
      const problem=farmWoodPlacementProblem(this.view!,c,r);if(problem){note(problem);return false;}
    }else if(potTarget){
      if(!['water','harvest','scythe','seed'].includes(this.tool??'')&&!tea&&!this.fertilizer)return this.usePot(c,r);
      if((tea||this.tool==='seed'||this.fertilizer)&&!this.view!.mine)return false;
      if((tea||this.tool==='seed'||this.fertilizer)&&this.pending)return false;
      if(potTarget.tea)return this.usePot(c,r);
      if((tea||this.tool==='seed')&&potTarget.crop){note('花盆里已有植株','先采收，或在盆旁管理中移除整株。');return false;}
      if(this.tool==='seed'&&FARM_CROP_BY_ID[this.crop]?.potAllowed===false){note('上古水果需要扎根土里','请种在露天耕地或温室土里，不能放进花盆。');return false;}
      if(this.fertilizer){const problem=this.fertilizerProblem(this.fertilizer,c,r);if(problem){note(problem);return false;}}
      if(this.tool==='water'&&this.personal.waterLeft<=0&&this.toolEffect('water')!=='bottomless'){note('水壶空了',this.view?.space==='greenhouse'?'到温室北墙水槽补水。':'到菜园入口取水点补水。');return false;}
      if(this.tool==='harvest'&&potTarget.crop&&FARM_PLANT_BY_ID[potTarget.crop.crop??'']?.harvestMethod==='scythe'&&farmStage(potTarget.crop,Date.now()+this.serverOffset)===4){note('这株作物需要用镰刀收割');return false;}
      if(this.tool==='seed'&&!this.hasSeed(seedItem,seedSource)){note('所选种源用完了','选择背包里另一份种源后再播种。');return false;}
      if(!this.view!.mine&&potTarget.crop&&FARM_PLANT_BY_ID[potTarget.crop.crop??'']?.visitorHarvest===false&&(this.tool==='harvest'||this.tool==='scythe')){const def=FARM_PLANT_BY_ID[potTarget.crop.crop??''];note(def?.waterRequirement==='none'?'材料由主人收割':def?.wild?'野生小收成留给主人':'单份收成留给主人',def?.waterRequirement==='none'?'这株无需浇水。':'可以帮忙浇水。');return false;}
      const needed=tea?'farm_tea_sapling':this.fertilizer?FARM_FERTILIZERS[this.fertilizer].item:null;
      if(needed&&this.count(needed)<1){note(tea?'茶苗用完了':this.fertilizer?'背包里没有这种肥料':'种子用完了');return false;}
    }else if(tea||pot){
      if(!this.view!.mine||this.count(tea?'farm_tea_sapling':'farm_garden_pot')<1)return false;
    }else if(tree){
      if(!this.view!.mine||!this._selectedItem||this.count(this._selectedItem)<1||this.pending||this.hooks.statsOnline?.()===false)return false;
      const problem=farmTreePlacementProblem(this.view!,c,r);if(problem){note(problem);return false;}
    }else if(attachment){
      if(!this.view!.mine||this.count(FARM_SPRINKLER_ATTACHMENTS[attachment].item)<1)return false;
      const device=this.view!.devices?.find(d=>d.c===c&&d.r===r);
      if(!device||device.kind==='scarecrow'){note('请点一台已摆放的喷灌器');return false;}
      if(device.attachment){note('这台喷灌器已有附件','先走近打开设备，拆下原附件再更换。');return false;}
    }else if(this.facility){
      if(!this.view!.mine||this.count(FARM_FACILITIES[this.facility].item)<1)return false;
      const problem=farmResourcePlacementProblem(this.facility,this.view!.space??'field');if(problem){note(problem);return false;}
      const capacityProblem=this.facility==='mushroom_log'?farmMushroomLogCapacityProblem(this.view!.facilities??[]):null;if(capacityProblem){note(capacityProblem);return false;}
      const harvesterProblem=this.facility==='harvester_hut'?farmHarvesterPlacementProblem(this.view!,c,r):null;if(harvesterProblem){note(harvesterProblem);return false;}
      const shelterProblem=this.facility==='truffle_shelter'?farmTruffleShelterPlacementProblem(this.view!,c,r):null;if(shelterProblem){note(shelterProblem);return false;}
    }else if(this.fertilizer){
      if(!this.view!.mine||this.count(FARM_FERTILIZERS[this.fertilizer].item)<1)return false;
      const problem=this.fertilizerProblem(this.fertilizer,c,r);if(problem){note(problem);return false;}
    }else if(this.placement){
      if(!this.view!.mine)return false;
      if(this.placement==='remove'&&!this.view!.devices?.some(d=>d.c===c&&d.r===r)){note('这里没有可收回的设备');return false;}
      if(this.placement!=='remove'&&this.count(this.placement==='scarecrow'?FARM_SCARECROWS[this.previewScarecrowVariant??'normal'].item:FARM_DEVICES[this.placement].item)<1){note('背包里没有这件设备');return false;}
    }else{
      if(!this.view!.mine&&this._selectedItem&&this.ownerOnly(this._selectedItem))return false;
      if(this.tool==='harvest'){
        const plot=this.view!.plots.find(p=>p.c===c&&p.r===r),crop=plot?.crop?FARM_PLANT_BY_ID[plot.crop]:undefined;
        if(plot&&crop?.harvestMethod==='scythe'&&farmStage(plot,Date.now()+this.serverOffset)===4){this.lastAction=performance.now();note(`${crop.name}需要用镰刀收割`);return false;}
      }
      const targetCrop=this.view!.plots.find(p=>p.c===c&&p.r===r)?.crop;
      if(!this.view!.mine&&targetCrop&&FARM_PLANT_BY_ID[targetCrop]?.visitorHarvest===false&&(this.tool==='harvest'||this.tool==='scythe')){const def=FARM_PLANT_BY_ID[targetCrop];note(def?.waterRequirement==='none'?'材料由主人收割':def?.wild?'野生小收成留给主人':'单份收成留给主人',def?.waterRequirement==='none'?'这株无需浇水。':'可以帮忙浇水。');return false;}
      if(this.tool==='seed'&&!this.hasSeed(seedItem,seedSource)){note('所选种源用完了','选择背包里另一份种源，或到育苗铺补购。');return false;}
      if(this.tool==='water'&&this.personal.waterLeft<=0&&this.toolEffect('water')!=='bottomless'){note('水壶空了',this.view?.space==='greenhouse'?'到温室北墙水槽补水。':'到菜园入口取水点补水。');return false;}
    }
    const plot=this.view?.plots.find(p=>p.c===c&&p.r===r);
    const fertilizerTarget=this.fertilizer?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field',cycle:plot?.crop?plot.cycle:null}:null;
    const deviceTarget=this.placement?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field',item:this._selectedItem,expectedId:this.placement==='remove'?this.view!.devices!.find(d=>d.c===c&&d.r===r)!.id:null}:null;
    this.hold={toolRevision:this.toolRevision(),toolEffect:this.toolEffect(),toolGrade:this.tool==='hoe'||this.tool==='water'?this.personal[this.tool]:0,c,r,dir,tool:this.tool,crop:this.crop,seedSource,seedItem,seedOwner:seedItem?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field'}:null,at:performance.now(),placement:this.placement,scarecrowVariant:this.previewScarecrowVariant,deviceTarget,fertilizer:this.fertilizer,fertilizerTarget,facility:this.facility,facilityTarget:this.facility?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field',item:FARM_FACILITIES[this.facility].item}:null,attachment,tree,treeTarget:tree?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field',item:this._selectedItem!}:null,woodSeed,woodOwner:woodSeed?{acct:this.hooks.self()!.acct,owner:this.view!.owner,space:this.view!.space??'field'}:null,tea,pot,potTarget:potTarget?{id:potTarget.id,plantId:potTarget.plantId}:null};this.saidGrade=-1;
    this.showItemName(null);
    if(!this.placement&&(this.tool==='hoe'||this.tool==='water'))this.hooks.send({t:'farm',op:'start',tool:this.tool,toolRevision:this.toolRevision(),c,r,dir});
    this.refreshHUD();return true;
  }

  continuousAct(c:number,r:number,dir:number):boolean{if(this.tool!=='seed'&&this.tool!=='harvest'||!this.view?.mine)return false;return this.begin(c,r,dir)&&this.release(true);}

  release(continuous=false):boolean{
    if(this.treeMove.charging)return this.treeMove.release();
    if(this.planterMove.charging)return this.planterMove.release();
    const decor=this.decorationHold;if(decor){this.decorationHold=null;if(!this.active||this.hooks.card.open||this.vehicle?.mounted||decor.acct!==this.hooks.self()?.acct||decor.owner!==this.view?.owner||decor.space!==(this.view?.space??'field')||decor.item!==this._selectedItem||decor.key!==this.decorationTargetKey(decor.c,decor.r,decor.dir))return false;return this.useDecoration(decor.c,decor.r,decor.dir,decor.key);}
    const a=this.hold;if(!a)return false;this.hold=null;this.chargeText.hidden=true;if(a.toolRevision!==this.toolRevision(a.tool)){this.hooks.send({t:'farm',op:'cancel'});return false;}
    if(!this.active||!this.authenticated||this.hooks.card.open||this.vehicle?.mounted){this.hooks.send({t:'farm',op:'cancel'});return false;}
    if(a.tool==='seed'){
      if(!this.view?.mine||!a.seedOwner||a.seedOwner.acct!==this.hooks.self()?.acct||a.seedOwner.owner!==this.view.owner||a.seedOwner.space!==(this.view.space??'field')||a.seedItem!==this.previewSeedItem||a.seedSource!==this.previewSeedSource||a.crop!==this.crop||!this.hasSeed(a.seedItem,a.seedSource,a.crop)||!!this.seedLocationProblem(a.c,a.r,!!a.potTarget,a.seedSource,a.crop))return false;
      if(a.potTarget){const pot=this.view.pots?.find(p=>p.c===a.c&&p.r===a.r);if(pot?.id!==a.potTarget.id||pot.plantId!==a.potTarget.plantId||pot.crop||pot.tea||FARM_CROP_BY_ID[a.crop]?.potAllowed===false)return false;}
    }
    if(a.placement){const target=a.deviceTarget,current=this.view?.devices?.find(d=>d.c===a.c&&d.r===a.r);if(!target||!this.view?.mine||target.acct!==this.hooks.self()?.acct||target.owner!==this.view.owner||target.space!==(this.view.space??'field')||target.item!==this._selectedItem||a.placement!==this.placement)return false;if(a.placement==='remove'?current?.id!==target.expectedId:!!current||this.count(a.placement==='scarecrow'?FARM_SCARECROWS[a.scarecrowVariant??'normal'].item:FARM_DEVICES[a.placement].item)<1)return false;}
    if(a.facility){const target=a.facilityTarget;if(!target||!this.view?.mine||target.acct!==this.hooks.self()?.acct||target.owner!==this.view.owner||target.space!==(this.view.space??'field')||a.facility!==this.facility||target.item!==this._selectedItem||this.count(target.item)<1||farmResourcePlacementProblem(a.facility,this.view.space??'field'))return false;}
    if(a.tree){const target=a.treeTarget;if(!target||!this.view?.mine||target.acct!==this.hooks.self()?.acct||target.owner!==this.view.owner||target.space!==(this.view.space??'field')||target.item!==this._selectedItem||this.previewTree!==a.tree||this.count(target.item)<1||this.pending||this.hooks.statsOnline?.()===false||farmTreePlacementProblem(this.view,a.c,a.r))return false;}
    if(a.fertilizer){
      const target=a.fertilizerTarget,pot=this.view?.pots?.find(p=>p.c===a.c&&p.r===a.r),plot=this.view?.plots.find(p=>p.c===a.c&&p.r===a.r);
      if(!target||!this.view?.mine||target.acct!==this.hooks.self()?.acct||target.owner!==this.view.owner||target.space!==(this.view.space??'field')||this.fertilizer!==a.fertilizer||this.count(FARM_FERTILIZERS[a.fertilizer].item)<1)return false;
      if(a.potTarget?pot?.id!==a.potTarget.id||pot?.plantId!==a.potTarget.plantId:!!pot||(plot?.crop?plot.cycle:null)!==target.cycle)return false;
      const problem=this.fertilizerProblem(a.fertilizer,a.c,a.r);if(problem){note(problem);return false;}
    }
    this.lastAction=performance.now();
    if(a.woodSeed){
      if(!this.view?.mine||!a.woodOwner||a.woodOwner.acct!==this.hooks.self()?.acct||a.woodOwner.owner!==this.view.owner||a.woodOwner.space!==(this.view.space??'field')||this.previewWoodSeed!==a.woodSeed||this.count(FARM_WOOD_TREES[a.woodSeed].seed)<1)return false;
      const problem=farmWoodPlacementProblem(this.view,a.c,a.r);if(problem){note(problem);return false;}
      this.send({t:'farm',op:'wood-plant',kind:a.woodSeed,c:a.c,r:a.r,rid:requestId()});
    }
    else if(a.potTarget){
      if(a.tea)this.hooks.send({t:'farm',op:'tea-plant',potId:a.potTarget.id,rid:requestId()});
      else if(a.fertilizer)this.hooks.send({t:'farm',op:'pot-fertilize',id:a.potTarget.id,plantId:a.potTarget.plantId,kind:a.fertilizer,rid:requestId()});
      else if(a.tool==='seed')this.hooks.send({t:'farm',op:'pot-seed',id:a.potTarget.id,...(a.seedSource?{seedSource:a.seedSource}:{crop:a.crop}),item:a.seedItem!,rid:requestId()});
      else if(a.tool==='water'||a.tool==='harvest'||a.tool==='scythe')this.hooks.send({t:'farm',op:'pot-act',toolRevision:a.toolRevision,id:a.potTarget.id,plantId:a.potTarget.plantId,c:a.c,r:a.r,tool:a.tool,dir:a.dir,rid:requestId()});
    }
    else if(a.tea)this.hooks.send({t:'farm',op:'tea-plant',c:a.c,r:a.r,rid:requestId()});
    else if(a.pot)this.hooks.send({t:'farm',op:'pot-place',c:a.c,r:a.r,rid:requestId()});
    else if(a.tree)this.hooks.send({t:'farm',op:'tree-plant',kind:a.tree,item:a.treeTarget!.item,c:a.c,r:a.r,rid:requestId()});
    else if(a.attachment)this.hooks.send({t:'farm',op:'device-attach',kind:a.attachment,c:a.c,r:a.r,rid:requestId()});
    else if(a.facility)this.hooks.send({t:'farm',op:'facility-place',kind:a.facility,c:a.c,r:a.r,rid:requestId()});
    else if(a.fertilizer)this.hooks.send({t:'farm',op:'fertilize',kind:a.fertilizer,c:a.c,r:a.r,expectedCycle:a.fertilizerTarget!.cycle,rid:requestId()});
    else if(a.placement==='remove')this.hooks.send({t:'farm',op:'device-pick',expectedId:a.deviceTarget!.expectedId!,c:a.c,r:a.r,rid:requestId()});
    else if(a.placement)this.hooks.send({t:'farm',op:'device-place',kind:a.placement,...(a.placement==='scarecrow'?{scarecrowVariant:a.scarecrowVariant??'normal'}:{}),c:a.c,r:a.r,rid:requestId()});
    else if(a.tool)this.hooks.send({t:'farm',op:'act',...(continuous?{continuous:true}:{}),tool:a.tool,toolRevision:a.toolRevision,c:a.c,r:a.r,dir:a.dir,...(a.tool==='seed'?{...(a.seedSource?{seedSource:a.seedSource}:{crop:a.crop}),item:a.seedItem!}:{}),rid:requestId()});
    return true;
  }

  private fertilizerProblem(kind:FarmFertilizerKind,c:number,r:number):string|null{
    const view=this.view;if(!view?.mine)return '只能给自己的土壤施肥';
    const now=Date.now()+this.serverOffset,pot=view.pots?.find(p=>p.c===c&&p.r===r);
    if(pot)return pot.tea?'茶丛不使用作物肥料':farmFertilizerUseProblem(kind,{...pot.crop,crop:pot.crop?.crop??null,fertilizer:pot.fertilizer,moistUntil:pot.moistUntil,retainsWater:pot.retainsWater},now);
    if(view.trees?.some(p=>p.c===c&&p.r===r)||view.tea?.some(p=>p.c===c&&p.r===r))return '树木和茶丛不使用作物肥料';
    if(view.giants?.some(g=>farmGiantContains(g,c,r)))return '巨型作物不能再施肥';
    if(view.devices?.some(p=>p.c===c&&p.r===r)||view.facilities?.some(p=>p.c===c&&p.r===r)||view.debris?.some(p=>p.c===c&&p.r===r)||view.restoration?.reserved&&farmRestorationCell(c,r))return '请点可施肥的耕地或花盆';
    const plot=view.plots.find(p=>p.c===c&&p.r===r);return plot?farmFertilizerUseProblem(kind,plot,now):'先用锄头开垦，再施肥';
  }

  private cancelHold(){
    this.decorationHold=null;this.treeMove.cancelHold();this.planterMove.cancelHold();
    const a=this.hold;this.hold=null;this.saidGrade=-1;this.chargeText.hidden=true;
    if(a&&!a.placement&&(a.tool==='hoe'||a.tool==='water'))this.hooks.send({t:'farm',op:'cancel'});
  }
  cancel(preserveLivingMove=false){
    this.hooks.cancelContinuous?.();
    this.hooks.cancelTruffle?.();
    this.cancelHold();if(!preserveLivingMove){this.treeMove.cancel();this.planterMove.cancel();}
    if(this.vehicle?.mounted&&this.vehicle.working&&performance.now()-this.stopSentAt>250){
      this.stopSentAt=performance.now();this.changeVehicleMode(this.vehicle.tool,false);
    }
  }
  private changeVehicleMode(tool:FarmTool,working:boolean){
    if(!this.vehicle?.mounted||!machineTool(tool))return;
    if(working&&tool==='seed'&&FARM_CROP_BY_ID[this.crop]?.trellis){note('棚架作物需要下车手播，记得留一格通道');return;}
    const seedItem=this.previewSeedItem??this.vehicle.seedItem??null,seedSource=seedItem?farmSeedGroupForItem(seedItem)?.id??null:(!this.crop?this.vehicle.seedSource??null:null);
    if(working&&tool==='seed'){const problem=this.seedLocationProblem(0,0,false,seedSource);if(problem){note(problem);return;}if(!this.hasSeed(seedItem,seedSource)){note('所选种源用完了','先选另一份种源，再继续播种。');return;}}
    this.hooks.send({t:'farm',op:'tractor-mode',tool,...(seedSource?{seedSource}:{crop:this.crop||this.vehicle.crop}),...(seedItem?{item:seedItem}:{}),working,rid:requestId()});
  }
  private setWorking(working:boolean){
    if(!this.vehicle?.mounted||this.pending)return;
    if(working&&(this.tool??this.vehicle.tool)==='seed'&&FARM_CROP_BY_ID[this.crop]?.trellis){note('棚架作物需要下车手播，记得留一格通道');return;}
    this.pendingUntil=performance.now()+700;this.changeVehicleMode(this.tool??this.vehicle.tool,working);
  }

  update(_now:number){
    if(this.disposed)return;
    if(this.hooks.statsOnline?.()===false&&(this.harvesterState||this.view?.harvesterAppearance?.length))this.resetHarvester();
    this.mill.update();
    this.stats.update();
    this.scarecrows.update();this.treeMove.refresh();this.planterMove.refresh();
    if(this.cornerMenu.hidden&&this.menuButton.getAttribute('aria-expanded')!=='false')this.menuButton.setAttribute('aria-expanded','false');
    const account=this.hooks.self()?.acct??null;
    if(account!==this.account){
      this.cancel();this.closeDevice();this.view=null;this.vehicle=null;this.harvesterState=null;this.personal=initialPersonal();this.orders=initialOrders();this.calendar=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this._selectedItem=null;
      this.account=account;this.pendingUntil=0;this.viewRoot=null;this.refreshCurrent=null;
      if(account!==null)this.hooks.send({t:'farm',op:'state'});
    }
    if(this.hold&&!this.hold.placement&&(this.hold.tool==='hoe'||this.hold.tool==='water')){
      const grade=this.chargeGrade;if(grade!==this.saidGrade){
        this.saidGrade=grade;this.hooks.sound('charge',grade);const g=grade===5?{w:5,h:5}:FARM_HOE_GRADES[grade];
        this.chargeText.textContent=`蓄力 ${g.w*g.h} 格`;this.chargeText.hidden=false;
      }
    }
    if(performance.now()>=this.nextRefresh){this.nextRefresh=performance.now()+200;this.refreshHUD();this.refreshPanel();this.refreshDevice();}
  }

  private send(m:FarmMsg){
    if(!this.authenticated){this.hooks.login();return;}
    if(this.pending)return;
    this.cancel();this.pendingUntil=performance.now()+1100;this.hooks.send(m);this.refreshPanel();this.refreshDevice();
  }

  private refreshHUD(){
    const v=this.view;this.hud.hidden=!v;this.topControls.hidden=!v;document.body.classList.toggle('farming-active',!!v);
    if(!v){this.gateRotate.hidden=true;this.closeCornerMenu();this.closeDevice();return;}
    const exact=this.hooks.self()?.inventory,hotbarStacks=exact?.slots.slice(0,this.hotbarCount);
    this.hotbarItems=orderedFarmItems(this.hooks.self(),this.personal).slice(0,this.hotbarCount);
    if(!this._selectedItem)this._selectedStackId=null;else if(exact&&!this._selectedStackId)this._selectedStackId=hotbarStacks?.find(s=>s?.item===this._selectedItem&&s.count>0)?.stackId??null;
    if(exact&&this._selectedStackId&&!hotbarStacks?.some(s=>s?.stackId===this._selectedStackId&&s.item===this._selectedItem&&s.count>0)){this.cancel();this._selectedItem=null;this._selectedStackId=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;}
    const mountedSeed=this.vehicle?.mounted&&this.vehicle.tool==='seed'&&this._selectedItem===(this.vehicle.seedItem??(this.vehicle.seedSource?FARM_SEED_GROUP_BY_ID[this.vehicle.seedSource]?.item:FARM_CROP_BY_ID[this.vehicle.crop]?.seed));
    if(this._selectedItem&&((!this.hotbarItems.includes(this._selectedItem)&&!mountedSeed)||!this.owns(this._selectedItem))){
      this.cancel();this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this.showItemName(null);
    }
    this.slots.forEach((slot,i)=>{
      slot.button.hidden=i>=this.hotbarCount;
      const id=this.hotbarItems[i]??null;
      const gradeTool=id?.slice('farm_tool_'.length) as FarmUpgradeTool,imageKey=id==='farm_tool_scythe'?`${id}:${this.scytheGrade}`:id&&gradeTool in UPGRADE_NAMES?`${id}:${this.personal[gradeTool]??0}`:id??'';
      if(slot.imageKey!==imageKey){slot.item=id;slot.imageKey=imageKey;slot.image.replaceChildren(...(id?[farmInventoryImage(id,32,this.personal)]:[]));}
      const selected=id!==null&&id===this._selectedItem&&(!exact||hotbarStacks?.[i]?.stackId===this._selectedStackId);
      slot.button.classList.toggle('on',selected);slot.button.setAttribute('aria-pressed',String(selected));
      slot.button.disabled=!!id&&(!this.owns(id)||(!v.mine&&this.ownerOnly(id)));
      slot.button.title=id==='farm_tool_scythe'?`${FARM_SCYTHE_GRADES[this.scytheGrade].name} · ${FARM_SCYTHE_GRADES[this.scytheGrade].shape} · ${this.scytheGrade===2?'成熟作物范围采收':'专收谷物、甘蓝与苋菜'}`:id?farmInventoryName(id,this.personal):'';
      slot.button.setAttribute('aria-label',id?`物品 ${i+1}：${farmInventoryName(id,this.personal)}`:`物品 ${i+1}：空`);
      slot.button.dataset.item=id??'';slot.button.dataset.stackId=hotbarStacks?.[i]?.stackId??'';
      const upgradeTool=id?.slice('farm_tool_'.length) as FarmUpgradeTool;
      slot.count.textContent=id==='farm_tool_water'?this.toolEffect('water')==='bottomless'?'∞':`${this.personal.waterLeft}`:id==='farm_tool_scythe'?['普通','金','铱'][this.scytheGrade]:id&&!id.startsWith('farm_tool_')?String(exact?hotbarStacks?.[i]?.count??0:this.count(id)):id&&upgradeTool in UPGRADE_NAMES?`${FARM_TOOL_GRADE_NAMES[this.personal[upgradeTool]??0]}`:'';
      slot.button.classList.toggle('water',id==='farm_tool_water');
    });
    const selected=exact?hotbarStacks?.findIndex(s=>s?.stackId===this._selectedStackId)??-1:this.hotbarItems.indexOf(this._selectedItem);
    this.chargeText.style.left=`${Math.max(0,selected)*46+24}px`;
  }

  private show(root:HTMLElement,title:string,tag:string,closeLabel='关闭'){
    this.closeDevice();
    this.viewRoot=root;this.isolate(root);
    document.getElementById('card')?.classList.add('farm-card');
    this.hooks.card.show({title,tag,pages:[[root]],actions:[{label:closeLabel,run:()=>this.cancel()}]});
  }
  private refreshPanel(){
    if(!this.viewRoot?.isConnected||!this.hooks.card.open){
      this.viewRoot=null;this.refreshCurrent=null;
      document.getElementById('card')?.classList.remove('farm-card');return;
    }
    this.refreshCurrent?.();
  }
  private requestState(){this.hooks.send({t:'farm',op:'state'});}
  showNotice(text:string,sub?:string):boolean{
    if(this.disposed||!this.active)return false;
    const panel=this.devicePopup?.root??(this.hooks.card.open&&this.viewRoot?.isConnected?this.viewRoot:null);
    if(!panel)return false;
    this.clearNotice();
    this.notice=h('div.farm-inline-notice',{role:'status','aria-live':'polite','aria-atomic':'true'},h('span',null,text),sub?h('small',null,sub):null);
    if(this.devicePopup)panel.firstElementChild?.after(this.notice);else panel.prepend(this.notice);
    this.noticeTimer=window.setTimeout(()=>this.clearNotice(),5000);
    this.refreshDevice();return true;
  }
  private clearNotice(){window.clearTimeout(this.noticeTimer);this.noticeTimer=0;this.notice?.remove();this.notice=null;}
  private tabs(items:{id:string;name:string}[],selected:string,pick:(id:string)=>void){
    const bar=h('div.farm-tabs',{role:'tablist'});
    for(const item of items){
      const b=btn(item.name,()=>pick(item.id));b.classList.add('farm-tab');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(item.id===selected));b.classList.toggle('on',item.id===selected);bar.append(b);
    }
    return bar;
  }
  private authDetail():Detail|null{
    if(!this.authenticated){const root=h('div.farm-empty',null,farmUiIcon('menu',44),sectionTitle('登录后保存自己的农田'),description('工具、种子和收获都跟随账号。'),btn('登录',()=>this.hooks.login()));return {root,refresh:()=>{}};}
    return null;
  }

  openGate(){
    this.cancel();this.closeCornerMenu();this.requestState();this.gateTab='garden';this.renderGate();
  }
  openDevice(c:number,r:number):boolean{
    const device=this.view?.devices?.find(d=>d.c===c&&d.r===r);
    if(!device)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const space=this.view!.space??'field',owner=this.view!.owner;
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.devices?.find(d=>d.id===device.id):undefined;
    const panel=farmDevicePopup(device,{device:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,
      plots:()=>this.view?.plots??[],indoors:()=>space==='greenhouse',pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...panel,acct:this.hooks.self()?.acct??0,owner,space,id:device.id,c,r,kind:'device'};
    this.isolate(panel.root,true);document.body.append(panel.root);this.refreshDevice();return true;
  }
  useTree(c:number,r:number,manage=false):boolean{
    const tree=this.view?.trees?.find(t=>t.c===c&&t.r===r);
    if(!tree||!this.view)return false;
    if(this.vehicle?.mounted){note('先下车，再照料果树');return true;}
    const ready=tree.fruitCount>0||tree.status==='fruiting'&&tree.nextFruitAt!==null&&tree.nextFruitAt<=Date.now()+this.serverOffset;
    if(this.view.mine&&ready&&!manage){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'tree-harvest',c,r,rid:requestId()});}return true;}
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field',acct=this.hooks.self()?.acct;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&(this.view.space??'field')===space?this.view.trees?.find(t=>t.id===tree.id&&t.c===c&&t.r===r):undefined;
    const popup=farmTreePopup(tree,{tree:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,indoors:()=>space==='greenhouse',pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,sampledAt:()=>this.view?.now??Date.now()+this.serverOffset,online:()=>this.hooks.statsOnline?.()??true,move:()=>this.startTreeMove('fruit',tree.id,tree.revision??0),send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:tree.id,c,r,kind:'tree'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  woodTargetKey(id:string):string|null{
    const tree=this.view?.woodTrees?.find(t=>t.id===id);return tree?JSON.stringify([tree.id,tree.kind,tree.c,tree.r,tree.revision??0,farmWoodStage(farmWoodGrowth(tree,Date.now()+this.serverOffset),tree.kind)===4,tree.fertilized,tree.tapper?farmTapperKey(tree.tapper):tree.tapperAppearance?.kind??'',tree.specialCycle?.cycleId,tree.moss?.cycleId,tree.seedCycleId]):null;
  }
  /** Called only after Scene validates the fixed-target tap (or independent keyboard interaction). */
  useWoodTree(id:string,expectedKey?:string):boolean{
    const tree=this.view?.woodTrees?.find(t=>t.id===id);if(!tree||!this.view)return false;
    if(expectedKey!==undefined&&expectedKey!==this.woodTargetKey(id))return true;
    if(!this.view.mine)return this.openWoodTree(id);
    if(this.vehicle?.mounted){note('先下车，再照料育林树');return true;}
    const mature=farmWoodStage(farmWoodGrowth(tree,Date.now()+this.serverOffset),tree.kind)===4;
    if(this.previewTreeFertilizer){
      if(mature){note('育林肥只用于未成熟的野树');return true;}if(tree.fertilized){note('这株幼树已经施过育林肥');return true;}
      if(this.count(FARM_WOODLAND_RULES.treeFertilizer.item)>0&&!this.pending){this.closeDevice();this.send({t:'farm',op:'wood-fertilize',id,rid:requestId()});}return true;
    }
    const tapper=this.previewTapper;
    if(tapper){
      if(!FARM_WOOD_TREES[tree.kind].tapperAllowed){note('绿雨苔树不挂采集器，留苔可帮助附近树木长苔');return true;}
      if(!mature){note('等野树长成后再挂采集器');return true;}if(tree.tapper){note('树上已有采集器，请先卸下');return this.openWoodTree(id);}
      if(this.count(FARM_TAPPERS[tapper].item)>0&&!this.pending){this.closeDevice();this.send({t:'farm',op:'tapper-attach',treeId:id,kind:tapper,rid:requestId()});}return true;
    }
    if(this.tool==='pickaxe'&&tree.stage===0){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'wood-seed-recover',id,expectedRevision:tree.revision??0,rid:requestId()});}return true;}
    if(this.tool==='scythe'&&mature){
      const cycle=tree.specialCycle,moss=tree.moss,now=Date.now()+this.serverOffset;
      if(farmWoodSharedCycle(tree.kind)){if(tree.tapper){note('挂桶时点采集器领取这一批');return true;}if(!cycle||cycle.readyAt>now)return this.openWoodTree(id);if(!this.pending){this.closeDevice();this.send({t:'farm',op:'wood-prune',id,tool:'scythe',expectedCycleId:cycle.cycleId,rid:requestId()});}return true;}
      if(moss&&(moss.ready||farmWoodMossProgress(moss,now)>=moss.requiredMs)){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'wood-moss',id,expectedMossCycleId:moss.cycleId,rid:requestId()});}return true;}return this.openWoodTree(id);
    }
    if(!this._selectedItem&&!tree.tapper&&farmWoodSeedReady(tree,Date.now()+this.serverOffset)&&tree.seedCycleId){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'wood-shake',id,expectedSeedCycleId:tree.seedCycleId,rid:requestId()});}return true;}
    if(this.tool==='axe'){
      if(FARM_WOOD_TREES[tree.kind].manualTool==='scythe'){note('用镰刀采收，树身会保留');return true;}
      if(!mature)return this.openWoodTree(id);if(tree.tapper){note('先卸下采集器，再修枝');return true;}
      if((tree.materialReadyAt??0)>Date.now()+this.serverOffset){note(`约${timeLeft(tree.materialReadyAt!-Date.now()-this.serverOffset)}后可修枝`);return true;}
      if(!this.pending&&performance.now()-this.lastAction>=farmToolDuration(FARM_WOODLAND_RULES.hitIntervalMs,this.toolEffect('axe'))){this.lastAction=performance.now();this.closeDevice();this.send({t:'farm',op:'wood-prune',id,toolRevision:this.toolRevision('axe'),rid:requestId()});}return true;
    }
    return this.openWoodTree(id);
  }
  useWoodTapper(id:string,expectedKey?:string):boolean{
    const tree=this.view?.woodTrees?.find(t=>t.id===id);if(!tree)return false;
    if(expectedKey!==undefined&&expectedKey!==this.woodTargetKey(id))return true;
    if(this.tool==='scythe'&&tree.moss)return this.useWoodTree(id,expectedKey);
    const tapper=tree.tapper;if(this.view?.mine&&tapper&&farmTapperReady(tapper,Date.now()+this.serverOffset)){
      if(this.vehicle?.mounted){note('先下车，再领取挂树产物');return true;}
      if(!this.pending){this.closeDevice();this.send({t:'farm',op:'tapper-collect',treeId:id,tapperId:tapper.id,expectedJobId:tapper.jobId,rid:requestId()});}return true;
    }
    return this.openWoodTree(id);
  }
  openWoodTree(id:string):boolean{
    const tree=this.view?.woodTrees?.find(t=>t.id===id);if(!tree||!this.view)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.woodTrees?.find(t=>t.id===id&&t.c===tree.c&&t.r===tree.r):undefined;
    const popup=farmWoodTreePopup(tree,{tree:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,move:()=>this.startTreeMove('wood',tree.id,tree.revision??0),send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id,c:tree.c,r:tree.r,kind:'wood'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private startTreeMove(kind:'wood'|'fruit',id:string,expectedRevision:number){
    if(!this.view?.mine||this.pending||this.vehicle?.mounted)return;this.cancel();this.closeDevice();this.closeCornerMenu();this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this.pendingUntil=performance.now()+1100;this.hooks.send({t:'farm',op:'tree-move-begin',kind,id,expectedRevision,rid:requestId()});this.refreshHUD();
  }
  useTea(c:number,r:number,manage=false):boolean{
    const tea=this.view?.tea?.find(t=>t.c===c&&t.r===r);if(!tea||!this.view)return false;
    if(this.vehicle?.mounted){note('先下车，再照料茶丛');return true;}
    if(!manage&&this.view.mine&&tea.leafCount>0&&this.tool!=='axe'&&this.tool!=='pickaxe'){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'tea-harvest',id:tea.id,rid:requestId()});}return true;}
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.tea?.find(t=>t.id===tea.id&&t.c===c&&t.r===r):undefined;
    const popup=farmTeaPopup(tea,{tea:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,indoors:()=>space==='greenhouse',pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,online:()=>this.hooks.statsOnline?.()??true,now:()=>Date.now()+this.serverOffset,
      move:()=>{const live=current();if(live)this.startPlanterMove('tea',tea.id,live.revision);},send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:tea.id,c,r,kind:'tea'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  openGiant(id:string):boolean{
    const giant=this.view?.giants?.find(g=>g.id===id);if(!giant||!this.view)return false;
    if(this.vehicle?.mounted){note('先下车，再查看巨型作物');return true;}
    this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.giants?.find(g=>g.id===id):undefined;
    const popup=farmGiantPopup(giant,{giant:current,mine:()=>!!this.view?.mine&&this.view.owner===owner});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id,c:giant.c+1,r:giant.r+1,kind:'giant'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  usePot(c:number,r:number,manage=false):boolean{
    const pot=this.view?.pots?.find(p=>p.c===c&&p.r===r);if(!pot||!this.view)return false;
    if(this.vehicle?.mounted){note('先下车，再照料盆栽');return true;}
    if(!manage&&pot.tea&&this.view.mine&&pot.tea.leafCount>0&&this.tool!=='axe'&&this.tool!=='pickaxe'){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'tea-harvest',id:pot.tea.id,rid:requestId()});}return true;}
    // Every targeted tool/item shares pointer ownership and release-at-range checks.
    if(!manage&&!pot.tea&&(this.tool==='water'||this.tool==='harvest'||this.tool==='scythe'||this.view.mine&&(this.previewTea||this.tool==='seed'||this.fertilizer))){this.closeDevice();return false;}
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.pots?.find(p=>p.id===pot.id&&p.c===c&&p.r===r):undefined;
    const popup=farmPotPopup(pot,{pot:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,indoors:()=>space==='greenhouse',pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,online:()=>this.hooks.statsOnline?.()??true,now:()=>Date.now()+this.serverOffset,
      move:()=>{const live=current();if(live)this.startPlanterMove('pot',pot.id,live.revision);},send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:pot.id,c,r,kind:'pot'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private startPlanterMove(kind:'pot'|'tea',id:string,expectedRevision:number){
    if(!this.view?.mine||this.pending||this.vehicle?.mounted||this.hooks.statsOnline?.()===false)return;
    const pot=kind==='pot'?this.view.pots?.find(p=>p.id===id):this.view.pots?.find(p=>p.tea?.id===id);
    if(pot&&this.hooks.moveGardenPot){this.hooks.moveGardenPot(pot);return;}
    this.cancel();this.closeDevice();this.closeCornerMenu();
    this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;
    this.pendingUntil=performance.now()+1100;this.hooks.send({t:'farm',op:'planter-move-begin',kind,id,expectedRevision,rid:requestId()});this.refreshHUD();
  }
  prepareGardenMove(){this.cancel();this.closeDevice();this.closeCornerMenu();this._selectedItem=null;this.tool=null;this.placement=null;this.fertilizer=null;this.facility=null;this.refreshHUD();}
  useTrellis(c:number,r:number):boolean{
    const plot=this.view?.plots.find(p=>p.c===c&&p.r===r);
    if(!plot||!this.view||!farmLiveTrellis(plot))return false;
    if(this.vehicle?.mounted){note('先下车，再查看或拆除棚架');return true;}
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field',id=`${plot.crop}:${plot.cycle}`;
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.plots.find(p=>p.c===c&&p.r===r&&`${p.crop}:${p.cycle}`===id&&farmLiveTrellis(p)):undefined;
    const popup=farmTrellisPopup(plot,{plot:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id,c,r,kind:'trellis'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private openBee(c:number,r:number):boolean{
    const hive=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='bee_house');
    if(!hive||!this.view)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>{
      const f=this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(f=>f.id===hive.id):undefined;
      if(!f?.bee)return f;
      const now=Date.now()+this.serverOffset,flower=farmBeeFlower(this.view?.plots??[],f.c,f.r,now,farmPotFlowerSources(this.view?.pots??[],now));
      return {...f,bee:{...f.bee,flower,honey:farmHoneyItem(flower?.crop??null)}};
    };
    const popup=farmBeePopup(hive,{facility:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:hive.id,c,r,kind:'bee'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  useRestoration(target:FarmRestorationTarget):boolean{
    const view=this.view,state=view?.restoration;if(!view||view.space==='greenhouse'||!state||state.phase==='complete')return false;
    if(target!=='bench'&&!Object.hasOwn(FARM_RESTORATION_NODES,target))return false;
    if(this.vehicle?.mounted){note('先下车，再修复温室');return true;}
    if(view.mine&&state.reserved){
      if(target!=='bench'&&state.phase==='clearing'&&state.hits[target]<FARM_RESTORATION_RULES.hits&&this.tool===FARM_RESTORATION_NODES[target].tool){
        if(this.pending||performance.now()-this.lastAction<FARM_RESTORATION_RULES.hitCooldownMs)return true;
        this.lastAction=performance.now();this.closeDevice();this.send({t:'farm',op:'greenhouse-clear',target,tool:FARM_RESTORATION_NODES[target].tool,rid:requestId()});return true;
      }
      const material=this._selectedItem==='farm_wood'?'wood':this._selectedItem==='farm_stone'?'stone':null;
      if(target==='bench'&&state.phase==='frame'&&material&&state[material]<FARM_RESTORATION_RULES[material]&&this.count(`farm_${material}`)>0){
        if(!this.pending){this.closeDevice();this.send({t:'farm',op:'greenhouse-contribute',material,rid:requestId()});}return true;
      }
      if(target==='bench'&&state.phase==='fixtures'&&state.deliveryDone){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'greenhouse-restore',rid:requestId()});}return true;}
    }
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=view.owner,point=farmRestorationPoint(target),c=(point.x-FARM_AREA.x)/FARM_AREA.cell-.5,r=(point.y-FARM_AREA.y)/FARM_AREA.cell-.5;
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')==='field'?this.view.restoration:undefined;
    const popup=farmGreenhouseRepairPopup(target,{state:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,self:()=>this.hooks.self(),pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space:'field',id:target,c,r,kind:'restoration'};
    this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  closeDevice(){if(this.notice&&this.devicePopup?.root.contains(this.notice))this.clearNotice();this.devicePopup?.dispose?.();this.devicePopup?.root.remove();this.devicePopup=null;}
  private openResource(c:number,r:number):boolean{
    const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r);if(!f||!farmIsResourceFacility(f.kind)||!this.view)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(n=>n.id===f.id&&n.c===c&&n.r===r):undefined;
    const popup=farmResourcePopup(f,{facility:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,count:item=>this.count(item),send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:f.id,c,r,kind:'resource'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private openBlessing(c:number,r:number):boolean{
    const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='blessing_statue');if(!f||!this.view)return false;this.cancel();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field',current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(q=>q.id===f.id):undefined;
    const popup=farmBlessingPopup(f,{...this.masteryHooks(),facility:current,mine:()=>!!this.view?.mine,mounted:()=>!!this.vehicle?.mounted});this.devicePopup={...popup,acct:this.hooks.self()?.acct??0,owner,space,id:f.id,c,r,kind:'blessing'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private openMushroomLog(c:number,r:number):boolean{
    const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='mushroom_log');if(!f||!this.view)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field',acct=this.hooks.self()?.acct??0;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(q=>q.id===f.id&&q.c===c&&q.r===r&&q.kind==='mushroom_log'):undefined;
    const popup=farmMushroomLogPopup(f,{facility:current,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,online:()=>this.hooks.statsOnline?.()??true,now:()=>this.serverNow,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct,owner,space,id:f.id,c,r,kind:'mushroom-log'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  furnaceKey(c:number,r:number){const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='heavy_furnace'),recipe=farmFurnaceForItem(this._selectedItem),inputs=recipe?farmFurnaceInputs(recipe):null;return f?JSON.stringify([f.id,f.furnace?.revision,f.furnace?.batch?.id,farmFurnacePhase(f,this.serverNow),this._selectedItem,this._selectedStackId,inputs&&Object.keys(inputs).map(id=>[id,this.count(id)])]):null;}
  private openFurnace(c:number,r:number):boolean{const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='heavy_furnace');if(!f||!this.view)return false;this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field',acct=this.hooks.self()?.acct??0,current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(q=>q.id===f.id&&q.c===c&&q.r===r&&q.kind==='heavy_furnace'):undefined;const popup=farmFurnacePopup(f,{facility:current,self:()=>this.hooks.self(),mine:()=>!!this.view?.mine,available:()=>!this.pending&&!this.vehicle?.mounted&&this.hooks.statsOnline?.()!==false,now:()=>this.serverNow,send:m=>{if(current()&&this.view?.mine)this.send(m);}});this.devicePopup={...popup,acct,owner,space,id:f.id,c,r,kind:'furnace'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;}
  byproductKey(c:number,r:number){const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&farmIsByproductFacility(f.kind));const recipe=f&&farmIsByproductFacility(f.kind)&&this._selectedItem?farmByproductRecipeForItem(f.kind,this._selectedItem):null,plan=recipe?farmByproductInputPlan(recipe,this.hooks.self()?.bag??{},recipe.id==='soy_milk'?this._selectedItem!:undefined):null;return f?JSON.stringify([f.id,f.kind,f.byproduct?.revision,f.byproduct?.batch?.id,farmByproductPhase(f,this.serverNow),this._selectedItem,this._selectedItem?this.count(this._selectedItem):0,plan]):null;}
  private openByproduct(c:number,r:number):boolean{
    const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&farmIsByproductFacility(f.kind));if(!f||!this.view)return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field',acct=this.hooks.self()?.acct??0;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(q=>q.id===f.id&&q.c===c&&q.r===r&&farmIsByproductFacility(q.kind)):undefined;
    const popup=farmByproductPopup(f,{facility:current,self:()=>this.hooks.self(),mine:()=>!!this.view?.mine,available:()=>!this.pending&&!this.vehicle?.mounted&&this.hooks.statsOnline?.()!==false,now:()=>this.serverNow,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct,owner,space,id:f.id,c,r,kind:'byproduct'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private openMagmaBed(c:number,r:number):boolean{
    const f=this.view?.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='magma_bed');if(!f||!this.view)return false;
    const selected=this._selectedItem;this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,space=this.view.space??'field',acct=this.hooks.self()?.acct??0;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(q=>q.id===f.id&&q.c===c&&q.r===r&&q.kind==='magma_bed'):undefined;
    const popup=farmMagmaBedPopup(f,{facility:current,self:()=>this.hooks.self(),mine:()=>!!this.view?.mine,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,online:()=>this.hooks.statsOnline?.()??true,now:()=>this.serverNow,selected:()=>selected,send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...popup,acct,owner,space,id:f.id,c,r,kind:'magma-bed'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private refreshDevice(){
    const popup=this.devicePopup;if(!popup)return;
    if(this.hooks.statsOnline?.()===false){this.closeDevice();return;}
    const repair=this.view?.restoration,repairTarget=popup.id as keyof typeof FARM_RESTORATION_NODES;
    const repairExists=!!repair&&repair.phase!=='complete'&&(popup.id==='bench'||repair.phase==='clearing'&&repair.hits[repairTarget]<FARM_RESTORATION_RULES.hits);
    const trellisExists=popup.kind==='trellis'&&this.view?.plots.some(p=>p.c===popup.c&&p.r===popup.r&&`${p.crop}:${p.cycle}`===popup.id&&farmLiveTrellis(p));
    const planterExists=popup.kind==='pot'?this.view?.pots?.some(p=>p.id===popup.id&&p.c===popup.c&&p.r===popup.r):popup.kind==='tea'?this.view?.tea?.some(t=>t.id===popup.id&&t.c===popup.c&&t.r===popup.r):false;
    if(this.disposed||this.hooks.self()?.acct!==popup.acct||this.view?.owner!==popup.owner||(this.view.space??'field')!==popup.space||!(popup.kind==='decoration'?this.view.decorations?.some(d=>d.id===popup.id&&d.c===popup.c&&d.r===popup.r):popup.kind==='wood'?this.view.woodTrees?.some(t=>t.id===popup.id&&t.c===popup.c&&t.r===popup.r):popup.kind==='giant'?this.view.giants?.some(g=>g.id===popup.id):popup.kind==='pot'||popup.kind==='tea'?planterExists:popup.kind==='harvester'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='harvester_hut'):popup.kind==='truffle'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='truffle_shelter'):popup.kind==='furnace'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='heavy_furnace'):popup.kind==='byproduct'?this.view.facilities?.some(f=>f.id===popup.id&&farmIsByproductFacility(f.kind)):popup.kind==='magma-bed'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='magma_bed'):popup.kind==='mushroom-log'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='mushroom_log'):popup.kind==='resource'?this.view.facilities?.some(f=>f.id===popup.id&&farmIsResourceFacility(f.kind)):popup.kind==='blessing'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='blessing_statue'):popup.kind==='machine'?this.view.facilities?.some(f=>f.id===popup.id&&farmIsMachine(f.kind)):popup.kind==='trellis'?trellisExists:popup.kind==='restoration'?repairExists:popup.kind==='tree'?this.view.trees?.some(t=>t.id===popup.id):popup.kind==='bee'?this.view.facilities?.some(f=>f.id===popup.id&&f.kind==='bee_house'):this.view.devices?.some(d=>d.id===popup.id))){this.closeDevice();return;}
    const at=popup.kind==='giant'?this.hooks.giantScreen?.(popup.id):popup.kind==='wood'&&this.hooks.woodScreen?this.hooks.woodScreen(popup.id):this.hooks.deviceScreen?.(popup.c,popup.r);
    if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y)||at.x<0||at.x>innerWidth||at.y<0||at.y>innerHeight){this.closeDevice();return;}
    popup.refresh();
    const scrollTop=popup.root.scrollTop,top=Math.max(8,this.topControls.getBoundingClientRect().bottom+8),bottom=Math.min(innerHeight-8,this.hud.getBoundingClientRect().top-8);
    const stick=document.getElementById('stick'),controls=stick&&!stick.hidden&&stick.getClientRects().length?[stick.getBoundingClientRect()]:[];
    const width=popup.root.offsetWidth,height=popup.root.scrollHeight+popup.root.offsetHeight-popup.root.clientHeight,placement=farmPopupPlacement(at,width,height,{left:8,right:innerWidth-8,top,bottom},controls);
    if(!placement){this.closeDevice();this.showTransientName('缩小画面后再管理');return;}
    popup.root.style.maxHeight=`${placement.maxHeight}px`;
    popup.root.style.left=`${placement.left}px`;
    popup.root.style.top=`${placement.top}px`;
    popup.root.scrollTop=scrollTop;
  }
  private openTruffleShelter(c:number,r:number){
    const f=this.view?.facilities?.find(f=>f.kind==='truffle_shelter'&&farmFacilityContains(f,c,r));if(!f||!this.view)return false;this.cancel();this.closeCornerMenu();this.closeDevice();const owner=this.view.owner,acct=this.hooks.self()?.acct??0;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&this.view.space!=='greenhouse'?this.view.facilities?.find(q=>q.id===f.id&&q.c===f.c&&q.r===f.r):undefined;
    const popup=farmTrufflePopup(f,{facility:current,state:()=>this.view?.mine?this.personal.truffle:undefined,mine:()=>!!this.view?.mine&&this.view.owner===owner,online:()=>this.hooks.statsOnline?.()??true,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>this.serverNow,level:()=>this.personal.level??0,send:m=>{if(current()&&this.view?.mine)this.send(m);}});this.devicePopup={...popup,acct,owner,space:'field',id:f.id,c:f.c,r:f.r,kind:'truffle'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  private harvesterHooks(c:number,r:number):FarmHarvesterHooks|null{
    const f=this.view?.facilities?.find(f=>f.kind==='harvester_hut'&&farmFacilityContains(f,c,r)),owner=this.view?.owner,acct=this.hooks.self()?.acct;if(!f||owner===undefined||acct===undefined)return null;
    const current=()=>this.hooks.self()?.acct===acct&&this.view?.owner===owner&&this.view.space!=='greenhouse'?this.view.facilities?.find(q=>q.id===f.id&&q.c===f.c&&q.r===f.r&&q.kind==='harvester_hut'):undefined;
    const allowed=()=>!!current()&&!!this.view?.mine&&acct===owner&&this.hooks.statsOnline?.()!==false&&!this.vehicle?.mounted&&!!this.hooks.harvesterNearby?.(f.c,f.r);
    return{station:()=>current()&&this.view?.mine?this.harvesterState?.stations.find(s=>s.id===f.id):undefined,appearance:()=>current()?this.view?.harvesterAppearance?.find(s=>s.id===f.id):undefined,allowed,mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,send:m=>{if(allowed())this.send(m);}};
  }
  openHarvester(c:number,r:number,storage=false){
    const f=this.view?.facilities?.find(f=>f.kind==='harvester_hut'&&farmFacilityContains(f,c,r)),hooks=this.harvesterHooks(c,r);if(!f||!hooks||!this.view)return false;this.cancel();this.closeCornerMenu();this.closeDevice();
    if(storage&&hooks.mine()){
      if(!hooks.allowed())return true;const panel=farmHarvesterStorage(hooks);this.refreshCurrent=()=>{if(!hooks.allowed()){this.hooks.card.hide();return;}panel.refresh();};this.show(panel.root,'小站收成','36格收成仓');panel.refresh();return true;
    }
    const popup=farmHarvesterPopup(hooks);this.devicePopup={...popup,acct:this.hooks.self()!.acct,owner:this.view.owner,space:'field',id:f.id,c:f.c,r:f.r,kind:'harvester'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  canUseDecoration(c:number,r:number):boolean{
    return !!this.previewDecoration||!!this.previewFloor||!!this.view?.decorations?.some(d=>d.c===c&&d.r===r)||this.tool==='pickaxe'&&!!this.view?.flooring?.some(d=>d.c===c&&d.r===r)&&![...(this.view?.devices??[]),...(this.view?.facilities??[])].some(d=>d.c===c&&d.r===r);
  }
  decorationTargetKey(c:number,r:number,dir=0):string|null{
    const view=this.view;if(!view)return null;const d=view.decorations?.find(d=>d.c===c&&d.r===r),floor=view.flooring?.find(f=>f.c===c&&f.r===r),pair=d?.kind==='gate'?farmGatePair(d,view.decorations??[]):null;
    return JSON.stringify([d??null,floor??null,pair?[pair.id,pair.revision,pair.open]:null,this.previewDecoration==='gate'?this.gateAxis(c,r,dir):null]);
  }
  useDecoration(c:number,r:number,dir=0,expectedKey?:string):boolean{
    const view=this.view;if(!view||this.disposed||!this.authenticated||this.vehicle?.mounted)return false;
    if(expectedKey&&expectedKey!==this.decorationTargetKey(c,r,dir))return false;if(this.pending)return true;
    const kind=this.previewDecoration,floorKind=this.previewFloor,d=view.decorations?.find(d=>d.c===c&&d.r===r),floor=view.flooring?.find(f=>f.c===c&&f.r===r);
    if(floorKind){
      if(!view.mine)return true;const error=farmDecorationCellProblem(view,c,r,'floor');if(error){note(error);return true;}if(floor?.kind===floorKind){this.showTransientName('这里已经铺着同款路面');return true;}if(this.count(FARM_FLOORING[floorKind].item)<1)return true;
      this.closeDevice();this.send({t:'farm',op:'floor-place',kind:floorKind,c,r,expectedKind:floor?.kind??null,expectedRevision:floor?.revision??null,rid:requestId()});return true;
    }
    if(kind){
      if(!view.mine)return true;const replacing=kind==='gate'&&d&&farmIsFenceKind(d.kind)?d:null,error=farmDecorationCellProblem(view,c,r,'upper',replacing?.id)||farmDecorationCapacityProblem(view,kind,!!replacing);if(error){note(error);return true;}if(this.count(FARM_DECORATIONS[kind].item)<1)return true;
      this.closeDevice();this.send({t:'farm',op:'decoration-place',kind,c,r,axis:this.gateAxis(c,r,dir),expectedId:replacing?.id??null,expectedRevision:replacing?.revision??null,rid:requestId()});return true;
    }
    if(d){
      if(this.tool==='pickaxe'&&view.mine){this.closeDevice();this.send({t:'farm',op:'decoration-pick',id:d.id,c,r,expectedRevision:d.revision,rid:requestId()});return true;}
      if(d.kind==='gate'){
        const pair=farmGatePair(d,view.decorations??[]),open=!view.mine||!(d.open&&(!pair||pair.open));if(!view.mine&&d.open&&(!pair||pair.open)){this.showTransientName('园门已经打开');return true;}
        this.closeDevice();this.send({t:'farm',op:'gate-set',id:d.id,c,r,expectedRevision:d.revision,expectedPair:pair?{id:pair.id,revision:pair.revision}:null,open,rid:requestId()});return true;
      }
      return this.openDecoration(c,r);
    }
    if(floor&&this.tool==='pickaxe'&&view.mine){this.closeDevice();this.send({t:'farm',op:'floor-pick',c,r,expectedKind:floor.kind,expectedRevision:floor.revision,rid:requestId()});return true;}return false;
  }
  openDecoration(c:number,r:number):boolean{
    const view=this.view,d=view?.decorations?.find(d=>d.c===c&&d.r===r);if(!view||!d)return false;
    this.cancel();this.closeDevice();this.closeCornerMenu();const owner=view.owner,space=view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.decorations?.find(p=>p.id===d.id&&p.c===c&&p.r===r):undefined;
    const popup=farmDecorationPopup(d,{current,mine:()=>!!this.view?.mine,pending:()=>this.pending||!!this.vehicle?.mounted,send:m=>{if(current())this.send(m);}});
    this.devicePopup={...popup,acct:this.hooks.self()!.acct,owner,space,id:d.id,c,r,kind:'decoration'};this.isolate(popup.root,true);document.body.append(popup.root);this.refreshDevice();return true;
  }
  useDeviceItem(c:number,r:number):boolean{
    if(this.tool==='pickaxe'&&this.view?.mine){const d=this.view.devices?.find(d=>d.c===c&&d.r===r);if(!d)return false;if((d.fertilizerCount??0)>0){note('先取回施肥器余料，再用镐子收回设备');return true;}if(!this.pending&&!this.vehicle?.mounted){this.closeDevice();this.send({t:'farm',op:'device-pick',quick:true,expectedId:d.id,c,r,rid:requestId()});}return true;}
    if(this._selectedItem&&farmIsHatItem(this._selectedItem)){const d=this.view?.devices?.find(d=>d.c===c&&d.r===r);if(!d)return false;if(!this.view?.mine||d.kind!=='scarecrow'||d.scarecrowVariant!=='rare_3'){note('这顶帽子可以给自己的外星稻草人戴');return true;}if(this.count(this._selectedItem)<1||this.pending||this.vehicle?.mounted)return true;if(d.hat===this._selectedItem){this.showTransientName('已经戴着这顶帽子');return true;}this.closeDevice();this.send({t:'farm',op:'scarecrow-hat',id:d.id,c,r,item:this._selectedItem,expectedHat:d.hat??null,rid:requestId()});return true;}
    if(this.previewAttachment)return false;
    const kind=this.fertilizer,device=this.view?.devices?.find(d=>d.c===c&&d.r===r);
    if(!kind||!device)return false;
    this.closeDevice();
    if(!this.view?.mine){note('只能给自己的施肥器装料');return true;}
    if(this.vehicle?.mounted){note('先下车，再给施肥器装料');return true;}
    if(device.attachment!=='enricher'){note('先给喷灌器安装自动施肥器');return true;}
    const count=device.fertilizerCount??0;
    if(count>0&&device.fertilizer!==kind){note('先取回余料，再换肥料种类');return true;}
    const quantity=Math.min(this.count(FARM_FERTILIZERS[kind].item),FARM_ENRICHER_CAPACITY-count);
    if(quantity<=0){note(count>=FARM_ENRICHER_CAPACITY?'料仓已满':'背包里没有这种肥料');return true;}
    if(this.pending)return true;
    this.send({t:'farm',op:'device-load',c,r,kind,quantity,rid:requestId()});return true;
  }
  useFacilityItem(c:number,r:number):boolean{
    const facility=this.view?.facilities?.find(f=>farmFacilityContains(f,c,r));
    if(facility&&this.tool==='pickaxe'&&this.view?.mine&&(farmIsMachine(facility.kind)||['chest','big_chest','hopper'].includes(facility.kind))){
      if(facility.slots?.some(Boolean)){note('先取出箱内物品，再用镐子收回');return true;}
      if(facility.job){note('先领完成品，再用镐子收回加工机');return true;}
      const styled=facility as typeof facility&{chestColor?:string};if(facility.name||styled.chestColor&&styled.chestColor!=='natural'){note('这只箱子有自定义名称或颜色','现有回收会还原外观；若要回收，先在箱子管理中恢复默认。');return true;}
      if(!this.pending&&!this.vehicle?.mounted){this.closeDevice();this.send({t:'farm',op:'facility-pick',quick:true,expectedId:facility.id,c:facility.c,r:facility.r,rid:requestId()});}return true;
    }
    if(facility?.kind==='heavy_furnace'){if(this.vehicle?.mounted){note('先下车，再操作熔炉');return true;}const s=facility.furnace;if(!this.view?.mine||!s)return this.openFurnace(c,r);if(this.pending||this.hooks.statsOnline?.()===false)return true;if(farmFurnacePhase(facility,this.serverNow)==='ready'&&s.batch){this.closeDevice();this.send({t:'farm',op:'furnace-collect',id:facility.id,c,r,expectedRevision:s.revision,expectedBatchId:s.batch.id,rid:requestId()});return true;}const recipe=farmFurnaceForItem(this._selectedItem);if(s.status==='empty'&&recipe){const inputs=farmFurnaceInputs(recipe);if(Object.entries(inputs).every(([id,n])=>this.count(id)>=n)){this.closeDevice();this.send({t:'farm',op:'furnace-start',id:facility.id,c,r,recipe:recipe.id,expectedInputs:inputs,expectedRevision:s.revision,rid:requestId()});return true;}}return this.openFurnace(c,r);}
    if(facility&&farmIsByproductFacility(facility.kind)){
      if(this.vehicle?.mounted){note('先下车，再操作设备');return true;}
      const s=facility.byproduct;if(!this.view?.mine||!s)return this.openByproduct(c,r);
      if(this.pending||this.hooks.statsOnline?.()===false)return true;
      if(farmByproductPhase(facility,this.serverNow)==='ready'&&s.batch){this.closeDevice();this.send({t:'farm',op:'byproduct-collect',id:facility.id,c,r,expectedRevision:s.revision,expectedBatchId:s.batch.id,rid:requestId()});return true;}
      const selected=this._selectedItem,recipe=selected&&farmByproductRecipeForItem(facility.kind,selected);
      if(s.status==='empty'&&recipe){const inputs=farmByproductInputPlan(recipe,this.hooks.self()?.bag??{},recipe.id==='soy_milk'?selected!:undefined);if(inputs){this.closeDevice();this.send({t:'farm',op:'byproduct-start',id:facility.id,c,r,recipe:recipe.id,expectedInputs:inputs,expectedRevision:s.revision,rid:requestId()});return true;}}
      return this.openByproduct(c,r);
    }
    if(facility?.kind==='harvester_hut'){
      const hooks=this.harvesterHooks(c,r),s=hooks?.station(),item=this._selectedItem;if(this.view?.mine&&(item==='farm_battery_pack'||item==='farm_raisins')){if(hooks?.allowed()&&s&&!this.pending&&this.count(item)>0){this.closeDevice();hooks.send({t:'farm',op:item==='farm_battery_pack'?'harvester-charge':'harvester-raisins',id:s.id,c:s.c,r:s.r,expectedRevision:s.revision,rid:requestId()});}return true;}return this.openHarvester(c,r);
    }
    if(facility?.kind==='blessing_statue'){const b=this.personal.blessing;if(this.view?.mine&&b&&!b.claimed&&b.qualified&&!this.pending&&!this.vehicle?.mounted&&this.hooks.statsOnline?.()!==false){this.closeDevice();this.send({t:'farm',op:'blessing-touch',id:facility.id,c:facility.c,r:facility.r,expectedDay:b.day,rid:requestId()});return true;}return this.openBlessing(facility.c,facility.r);}
    if(facility?.kind==='magma_bed'){
      if(this.vehicle?.mounted){note('先下车，再照料菌床');return true;}
      const state=facility.magmaBed;
      if(this.view?.mine&&state?.status==='ready'&&state.batch){if(!this.pending&&this.hooks.statsOnline?.()!==false){this.closeDevice();this.send({t:'farm',op:'magma-bed-collect',id:facility.id,c,r,expectedRevision:state.revision,expectedBatchId:state.batch.id,rid:requestId()});}return true;}
      return this.openMagmaBed(c,r);
    }
    if(facility?.kind==='truffle_shelter'){
      const s=this.personal.truffle;if(this.view?.mine&&this._selectedItem==='farm_truffle_feed'&&s){if(!this.pending&&!this.vehicle?.mounted&&this.hooks.statsOnline?.()!==false&&this.count('farm_truffle_feed')>0)this.send({t:'farm',op:'truffle-start',id:facility.id,c:facility.c,r:facility.r,expectedRevision:s.revision,rid:requestId()});return true;}return this.openTruffleShelter(facility.c,facility.r);
    }
    if(facility?.kind==='mushroom_log'){
      if(this.vehicle?.mounted){note('先下车，再照料蘑菇木');return true;}
      if(this.view?.mine&&farmMushroomLogReady(facility)&&facility.mushroomLog){if(!this.pending&&this.hooks.statsOnline?.()!==false){this.closeDevice();this.send({t:'farm',op:'mushroom-log-collect',id:facility.id,c,r,expectedBatchId:facility.mushroomLog.batchId,rid:requestId()});}return true;}
      return this.openMushroomLog(c,r);
    }
    if(facility&&farmIsResourceFacility(facility.kind)){
      if(this.vehicle?.mounted){note('先下车，再操作资源设备');return true;}
      if(!this.view?.mine)return this.openResource(c,r);
      const state=facility.resource;if(!state)return this.openResource(c,r);if(this.pending)return true;
      if(farmResourceReady(state,Date.now()+this.serverOffset)){this.closeDevice();this.send({t:'farm',op:'resource-collect',id:facility.id,c,r,expectedBatchId:state.batchId,rid:requestId()});return true;}
      if(facility.kind==='crystalarium'&&state.status==='empty'&&this._selectedItem==='farm_quartz'){
        if(this.count('farm_quartz')<1){note('背包里没有石英样本');return true;}
        this.closeDevice();this.send({t:'farm',op:'resource-insert',id:facility.id,c,r,item:'farm_quartz',expectedBatchId:state.batchId,rid:requestId()});return true;
      }
      if(facility.kind==='crystalarium'&&state.status==='empty'&&this._selectedItem&&['farm_refined_quartz','forage_crystalfruit','forage_crystalfruit_silver','forage_crystalfruit_gold','forage_crystalfruit_iridium','battery','farm_battery_pack'].includes(this._selectedItem)){note('晶种机只接受普通石英样本');return true;}
      return this.openResource(c,r);
    }
    if(facility?.kind==='chest'&&this._selectedItem==='farm_big_chest'){
      if(!this.view?.mine){note('只能扩建自己的储物箱');return true;}
      if(this.vehicle?.mounted){note('先下车，再替换储物箱');return true;}
      if(this.count('farm_big_chest')>0&&!this.pending){this.closeDevice();this.send({t:'farm',op:'chest-upgrade',c,r,rid:requestId()});}return true;
    }
    if(facility?.kind==='bee_house'){
      if(this.vehicle?.mounted){note('先下车，再收取蜂蜜');return true;}
      const bee=facility.bee,ready=bee?.status==='ready'||bee?.status==='working'&&bee.readyAt!==null&&bee.readyAt<=Date.now()+this.serverOffset;
      if(this.view?.mine&&ready){if(!this.pending){this.closeDevice();this.send({t:'farm',op:'bee-collect',c,r,rid:requestId()});}return true;}
      return this.openBee(c,r);
    }
    if(!facility||!farmIsMachine(facility.kind))return false;
    if(!this.view?.mine)return this.openMachine(c,r);
    if(this.vehicle?.mounted){note('先下车，再使用加工设备');return true;}
    if(facility.job){
      if(this.pending)return true;
      const left=facility.job.readyAt-Date.now()-this.serverOffset;
      if(left>0)return this.openMachine(c,r);
      this.closeDevice();this.send({t:'farm',op:'machine-collect',c,r,rid:requestId()});return true;
    }
    const selected=this._selectedItem;if(!selected||this.count(selected)<1)return false;
    const recipe=farmMachineRecipeForItem(facility.kind,selected);
    if(!recipe){if(selected.startsWith('crop_')||selected.startsWith('fruit_')||selected.startsWith('forage_')||selected.startsWith('seed_')){note(`${FARM_FACILITIES[facility.kind].name}：${farmMachineInputHint(facility.kind)}`);return true;}return false;}
    const plan=farmMachineInputPlan(facility.kind,this.hooks.self()?.bag??{},undefined,selected);
    if(!plan){note(`${recipe.inputCount>1?'同种同品质':'本批'}需${recipe.inputCount}份，${ITEM_BY_ID[selected]?.name??'所选原料'}只有${this.count(selected)}份`);return true;}
    if(this.pending)return true;
    this.closeDevice();this.send({t:'farm',op:'machine-start',c,r,item:plan.input,rid:requestId()});return true;
  }
  private openMachine(c:number,r:number):boolean{
    const facility=this.view?.facilities?.find(f=>f.c===c&&f.r===r);if(!facility||!this.view||!farmIsMachine(facility.kind))return false;
    this.cancel();this.closeCornerMenu();this.closeDevice();
    const owner=this.view.owner,space=this.view.space??'field';
    const current=()=>this.view?.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(f=>f.id===facility.id&&farmIsMachine(f.kind)):undefined;
    const panel=farmMachinePopup(facility,{facility:current,hopper:()=>current()?this.view?.facilities?.find(f=>f.kind==='hopper'&&f.c===c&&f.r===r-1):undefined,
      self:()=>this.hooks.self(),mine:()=>!!this.view?.mine&&this.view.owner===owner,pending:()=>this.pending,mounted:()=>!!this.vehicle?.mounted,now:()=>Date.now()+this.serverOffset,selectedItem:()=>this._selectedItem,processingMultiplier:()=>farmProcessingMultiplier(this.personal.profession,this.personal.level??0)*(this.personal.blessing?.claimed&&this.personal.blessing.kind==='workshop'&&this.personal.blessing.remaining>0&&this.personal.blessing.expiresAt>this.serverNow ? .85 : 1),
      send:m=>{if(current()&&this.view?.mine)this.send(m);}});
    this.devicePopup={...panel,acct:this.hooks.self()?.acct??0,owner,space,id:facility.id,c,r,kind:'machine'};
    this.isolate(panel.root,true);document.body.append(panel.root);this.refreshDevice();return true;
  }
  openFacility(c:number,r:number,manage=false):boolean{
    const facility=this.view?.facilities?.find(f=>f.c===c&&f.r===r);
    if(facility?.kind==='blessing_statue')return manage?this.openBlessing(c,r):this.useFacilityItem(c,r);
    if(facility?.kind==='heavy_furnace')return this.useFacilityItem(c,r);
    if(facility?.kind==='harvester_hut')return this.openHarvester(c,r);
    if(facility?.kind==='truffle_shelter')return manage?this.openTruffleShelter(c,r):this.useFacilityItem(c,r);
    if(facility?.kind==='mushroom_log')return manage?this.openMushroomLog(c,r):this.useFacilityItem(c,r);
    if(facility?.kind==='magma_bed')return manage?this.openMagmaBed(c,r):this.useFacilityItem(c,r);
    if(facility&&farmIsResourceFacility(facility.kind))return this.useFacilityItem(c,r);
    if(facility?.kind==='bee_house')return this.useFacilityItem(c,r);
    if(facility&&farmIsMachine(facility.kind))return this.openMachine(c,r);
    if(!facility||!this.view?.mine){if(facility)note('这是对方的储物与加工设施');return false;}
    if(!farmStorageCapacity(facility.kind))return false;
    if(this.vehicle?.mounted){note('先下车，再打开储物设施');return true;}
    this.cancel();this.closeCornerMenu();
    const space=this.view.space??'field',owner=this.view.owner,acct=this.hooks.self()?.acct;
    const current=()=>this.view?.mine&&this.view.owner===owner&&(this.view.space??'field')===space?this.view.facilities?.find(f=>f.id===facility.id):undefined;
    if((facility.kind==='chest'||facility.kind==='big_chest')&&this.hooks.inventory){
      const allowed=()=>!!current()&&this.hooks.self()?.acct===acct&&!!this.hooks.chestNearby?.(c,r)&&!this.vehicle?.mounted;
      if(!allowed()){note('走近箱子再打开');return true;}
      const panel=inventoryChestPanel({kind:'chest',id:facility.id,c,r,space},{inventory:this.hooks.inventory,self:()=>this.hooks.self(),personal:()=>this.personal,facility:current,nearby:()=>this.view?.facilities?.filter(f=>(f.kind==='chest'||f.kind==='big_chest')&&this.hooks.chestNearby?.(f.c,f.r))??[],allowed,context:()=>`${this.hooks.self()?.acct}:${this.view?.owner}:${this.view?.space??'field'}`,close:()=>this.hooks.card.hide(),pending:()=>this.pending,send:m=>{if(allowed())this.send(m);}});
      this.refreshCurrent=panel.refresh;this.show(panel.root,FARM_FACILITIES[facility.kind].name,'个人储物');panel.refresh();return true;
    }
    const panel=farmProductionPanel(facility,{facility:current,below:()=>current()?this.view?.facilities?.find(f=>f.c===c&&f.r===r+1):undefined,self:()=>this.hooks.self(),pending:()=>this.pending,now:()=>Date.now()+this.serverOffset,send:m=>{if(current()&&this.hooks.self()?.acct===acct)this.send(m);}});
    this.refreshCurrent=()=>{if(!current()||this.hooks.self()?.acct!==acct){this.hooks.card.hide();return;}panel.refresh();};this.show(panel.root,FARM_FACILITIES[facility.kind].name,facility.kind==='hopper'?'投料储藏':'个人储物');panel.refresh();return true;
  }
  private renderGate(){
    const root=h('div.farm-card-body'),inside=this.view?.space==='greenhouse';
    root.append(this.tabs([{id:'garden',name:inside?'温室':'我的菜园'},{id:'devices',name:'设备'},{id:'growth',name:'成长'},{id:'friends',name:'好友'}],this.gateTab,id=>{this.gateTab=id;this.renderGate();}));
    const pane=h('div.farm-menu-pane');root.append(pane);
    const auth=this.authDetail();
    if(auth){pane.append(auth.root);this.refreshCurrent=auth.refresh;this.show(root,'校园实践园','个人农田');return;}
    const self=this.hooks.self()!;
    let refresh=()=>{};
    if(this.gateTab==='garden'){
      const status=h('div.farm-mini-stats'),season=h('div.farm-calendar'),progress=h('div.farm-level-progress'),conditions=h('div.farm-growing-state');
      const start=btn(this.personal.claimed?(this.view?.mine?'继续耕种':'进入我的农田'):'领取农具与种子',()=>{
        if(!this.personal.claimed){this.send({t:'farm',op:'claim',rid:requestId()});return;}
        this.hooks.card.hide();if(!this.view?.mine)this.hooks.send({t:'farm',op:'enter',owner:self.acct,rid:requestId()});
      });start.classList.add('farm-primary');
      pane.append(h('div.farm-menu-hero',null,farmUiIcon('hoe',48),h('div',null,sectionTitle(inside?'校园实验温室':'一整片土地，自己安排'),caption(inside?'12×10耕地 · 全年种植 · 木边可放喷灌器':'自由开垦 · 离线成长 · 换季需留意作物'))),season,progress,status,conditions,start);
      const short=h('div.farm-menu-shortcuts');
      const refill=this.iconButton('water',inside?'水槽补水':'入口补水',()=>this.send({t:'farm',op:'refill',rid:requestId()}));
      const orders=this.iconButton('orders','采购单',()=>this.openOrders());
      const bag=this.iconButton('harvest','背包',()=>this.openInventory());
      const tasks=this.iconButton('menu','任务',()=>{this.cancel();this.hooks.card.hide();document.getElementById('tb-tasks')?.click();});
      short.append(refill,orders,bag,tasks);pane.append(short);
      const lower=h('div.farm-menu-links');
      const restock=btn('种子用尽时补领',()=>this.send({t:'farm',op:'restock',rid:requestId()}));
      const gate=btn('',()=>this.send({t:'farm',op:'open',value:!this.view!.open,rid:requestId()}));
      const returnField=btn('返回农田',()=>{this.cancel(true);this.hooks.card.hide();this.hooks.send({t:'farm',op:'greenhouse-leave',rid:requestId()});},{title:'走到温室南侧出口后返回农田'});returnField.hidden=!inside;
      const leave=btn('返回校园',()=>{this.cancel();this.hooks.card.hide();this.hooks.send({t:'farm',op:'leave',rid:requestId()});});
      const overview=btn('我的农事概览',()=>this.openStats());
      const visits=btn('访园记录',()=>{this.hooks.card.hide();this.hooks.openVisits?.();});visits.hidden=!this.view?.mine;visits.disabled=!this.hooks.visitsNearby?.();visits.title=visits.disabled?'到本人菜园入口查看':'仅自己可见的采收记录';
      lower.append(overview,visits,restock,gate,returnField,leave);pane.append(lower,...(this.hooks.gardenRecovery?.()??[]));
      if(inside)pane.append(caption('返回农田前，请先走到温室南侧出口。'));
      refresh=()=>{
        const cal=this.calendar,lv=this.personal.level??0,xp=this.personal.xp??0,next=FARM_XP_LEVELS[lv+1],floor=FARM_XP_LEVELS[lv]??0;
        const weatherName={sun:'晴',rain:'雨',snow:'雪'},weather=cal?weatherName[cal.weather]:'';
        season.replaceChildren(...(inside?[h('strong',null,'室内种植 · 全年适种'),caption('作物与肥料不因换季消失；室内无乌鸦，雨天也需要浇水。')]:cal?[h('strong',null,`${cal.seasonName}季 · 第 ${cal.day} / ${cal.daysPerSeason} 天`),h('span',null,`今天${weather} · 明天${weatherName[cal.tomorrow]}`),caption(`距换季 ${timeLeft(cal.nextSeasonAt-Date.now())}；跨季不适生的作物会枯萎。`)]:[caption('正在读取季节与天气…')]));
        const meter=h('span.farm-xp-track',{role:'progressbar','aria-label':'农耕经验','aria-valuemin':floor,'aria-valuemax':next??xp,'aria-valuenow':xp},h('i',{style:`width:${next?Math.min(100,Math.max(0,(xp-floor)/(next-floor)*100)):100}%`}));
        progress.replaceChildren(h('b',null,`农耕 ${lv} 级`),meter,h('small',null,next?`${xp} / ${next} 经验`:'已达最高级'));
        status.replaceChildren(h('span',null,`水量 ${this.personal.waterLeft}/${farmWaterCapacity(this.personal.water)}`),h('span',null,`收获 ${this.personal.harvests} 次`));
        const now=Date.now()+this.serverOffset,plots=this.view?.mine?this.view.plots:[],withered=plots.filter(p=>p.witheredAt).length,dry=plots.filter(p=>p.crop&&!p.witheredAt&&farmPlantRequiresWater(FARM_PLANT_BY_ID[p.crop],{space:this.view?.space??'field',medium:'ground',c:p.c,r:p.r})&&!farmSoilWet(p,now)&&(!p.readyAt||p.readyAt>now)).length;
        conditions.textContent=withered?`${withered} 株已枯萎，用镰刀清理后可重新种植。`:dry?`${dry} 格作物需要浇水，缺水期间暂停生长。`:inside?'每天浇水或使用喷灌器；北墙水槽可以补充水壶。':'每天浇水或使用喷灌器；雨天土地自动湿润。';
        conditions.classList.toggle('warn',withered>0||dry>0);
        start.textContent=this.personal.claimed?(this.view?.mine?(inside?'继续温室耕种':'继续耕种'):'进入我的农田'):'领取农具与种子';start.disabled=this.pending;
        const full=this.toolEffect('water')==='bottomless'||this.personal.waterLeft>=farmWaterCapacity(this.personal.water);
        refill.disabled=!this.view?.mine||this.pending||full;
        refill.title=!this.view?.mine?'回自己的菜园补水':full?'水壶已满':inside?'走近北墙水槽补水':'到菜园入口补水';
        restock.disabled=!this.personal.claimed||this.pending;
        gate.hidden=!this.view?.mine;gate.textContent=this.view?.open?'暂时关门':'开放好友来访';gate.disabled=this.pending;leave.hidden=!this.active;
      };
    }else if(this.gateTab==='devices'){
      const catalogue:CatalogueEntry[]=[
        ...DEVICE_KINDS.map(k=>({id:k,title:FARM_DEVICES[k].name,subtitle:FARM_DEVICES[k].range,icon:()=>farmUiIcon(k,34)})),
        {id:'remove',title:'收回设备',subtitle:'完整放回背包',icon:()=>farmUiIcon('remove',34)},
        {id:'tractor',title:'小型电动农机',subtitle:this.vehicle?.mounted?'当前已上车':'入口停放位',icon:()=>farmUiIcon('tractor',34)},
      ];
      this.selected=catalogue.some(c=>c.id===this.selected)?this.selected:catalogue[0].id;
      refresh=this.catalogue(pane,catalogue,id=>this.deviceDetail(id));
    }else if(this.gateTab==='growth'){
      const greenhouse=this.greenhouseDetail(),profession=this.professionDetail(),seeding=farmNaturalSeedingPanel(this.specialWoodHooks());pane.append(greenhouse.root,profession.root,seeding.root);refresh=()=>{greenhouse.refresh();profession.refresh();seeding.refresh();};
    }else{
      pane.append(caption('已有关系即可直接拜访，主人离线也能串门。'));
      const visitors=h('div.farm-friends');
      for(const friend of self.rels){
        const visit=btn('拜访',()=>{this.cancel();this.hooks.card.hide();this.hooks.send({t:'farm',op:'enter',owner:friend.acct,rid:requestId()});});
        visitors.append(h('div.farm-friend',null,farmUiIcon('seed',28),h('div',null,h('strong',null,friend.name),caption(REL_NAME[friend.kind]??'好友')),visit));
      }
      if(!self.rels.length)visitors.append(h('div.farm-empty',null,description('还没有关系好友。'),caption('在同学名片中建立朋友、室友或饭搭子关系后，这里会出现TA的菜园。')));
      pane.append(visitors,caption('每茬好友合计最多摘走20%；单人对同一主人24小时最多2份，跨菜园最多6份。'));
    }
    let lastClaim=this.personal.claimed;
    this.refreshCurrent=()=>{if(lastClaim!==this.personal.claimed||inside!==(this.view?.space==='greenhouse')){lastClaim=this.personal.claimed;this.renderGate();return;}refresh();};
    this.show(root,inside?'校园实验温室':'校园实践园',inside?'温室管理':'菜园管理');refresh();
  }

  private deviceDetail(id:string):Detail{
    const root=h('div.farm-detail');
    if(id==='tractor'){
      const title=sectionTitle(FARM_TRACTOR.name),status=description(''),action=btn('',()=>{
        this.send({t:'farm',op:this.vehicle?.mounted?'tractor-dismount':'tractor-mount',rid:requestId()});
      });action.classList.add('farm-primary');
      root.append(h('div.farm-detail-hero',null,farmUiIcon('tractor',64),h('div',null,title,caption('本人菜园 · 入口停放位'))),status,description('上车后点选物品栏里的农具或种子开始作业，再点一次即可停工。离开页面会停工。'),action);
      const refresh=()=>{status.textContent=this.personal.tractorOwned?(this.vehicle?.mounted?'已上车 · 用方向键或摇杆驾驶':'农机已拥有，请站到入口停放位附近上车。'):'尚未拥有，到北门西侧农机灌溉店购买。';action.textContent=this.vehicle?.mounted?'下车':'上车';action.disabled=!this.view?.mine||!this.personal.tractorOwned||this.pending;};
      return {root,refresh};
    }
    const remove=id==='remove',kind=id as FarmDeviceKind;
    const title=remove?'收回设备':FARM_DEVICES[kind].name,status=description('');
    const action=btn(remove?'选择要收回的设备':'在背包中安排',()=>{
      if(!remove){this.openInventory();return;}
      this.cancel();this.placement='remove';this.fertilizer=null;this.facility=null;this._selectedItem=null;this.tool=null;this.hooks.card.hide();this.refreshHUD();
    });action.classList.add('farm-primary');
    root.append(h('div.farm-detail-hero',null,farmUiIcon(remove?'remove':kind,64),h('div',null,sectionTitle(title),caption(remove?'不损耗设备':kind==='scarecrow'?'保护作物免受乌鸦啄食':'每天自动浇灌覆盖范围'))),
      remove?description('在田里点一下已摆放的设备，设备会完整返回背包。'):this.coverage(kind),
      status,action,caption(remove?'走近设备，点选即可完整收回。':'从物品栏选中设备，再点田地摆放。'));
    return {root,refresh:()=>{status.textContent=remove?`已摆放 ${this.view?.devices?.length??0} 台`:`背包里有 ${this.count(FARM_DEVICES[kind].item)} 台`;action.disabled=!this.view?.mine||!!this.vehicle?.mounted||this.pending||(!remove&&this.count(FARM_DEVICES[kind].item)<1);}};
  }

  openShop(shop:FarmWork):boolean{
    this.cancel();this.requestState();this.shop=shop;this.shopTab='main';this.selected='';this.renderShop();return true;
  }
  private renderShop(){
    const shop=this.shop!;const root=h('div.farm-card-body');
    root.append(h('div.farm-shop-welcome',null,h('strong',null,shop.owner.name),h('span',null,shop.owner.role),caption(shop.owner.greeting)));
    const wallet=h('span.farm-wallet');
    const head=h('div.farm-shop-controls',null,wallet);
    const shopTabs=shop.kind==='forge'?[{id:'main',name:'农具升级'},{id:'mastery',name:'精通与调校'},{id:'smelt',name:'熔炼'},{id:'materials',name:'材料'}]:shop.kind==='machines'?[{id:'main',name:'灌溉'},{id:'attachments',name:'附件'},{id:'facilities',name:'设施与盆栽'},{id:'fertilizers',name:'土肥'},{id:'scarecrows',name:'守田收藏'},{id:'decorations',name:'布置'},{id:'craft',name:'合成'}]:shop.kind==='seeds'?[{id:'main',name:'买种子'},{id:'groups',name:'混合与野生种'},{id:'trees',name:'苗木'},{id:'seeds',name:'留种'}]:[{id:'main',name:'做料理'},{id:'seeds',name:'留种'},{id:'mill',name:'批量磨坊'}];
    head.append(this.tabs(shopTabs,this.shopTab,id=>{if(id==='mill'){this.openMill();return;}this.shopTab=id;this.selected='';this.renderShop();}));
    root.append(head);
    const auth=this.authDetail();
    if(auth){root.append(auth.root);this.refreshCurrent=auth.refresh;this.show(root,shop.name,'农事服务');return;}
    if(!this.personal.claimed){
      const claim=btn('领取农具与种子',()=>this.send({t:'farm',op:'claim',rid:requestId()}));claim.classList.add('farm-primary');
      root.append(description(shop.kind==='seeds'?'先领一套农具和初始种子，整片个人农田即可使用。':'先到种子铺或实践园入口领取基础农具，之后就能使用这里的服务。'));
      if(shop.kind==='seeds')root.append(claim);
      this.refreshCurrent=()=>{wallet.textContent=`${this.hooks.self()?.coins??0} 校园币`;claim.disabled=this.pending;if(this.personal.claimed)this.renderShop();};
      this.show(root,shop.name,'领取基础农具');this.refreshCurrent();return;
    }
    if(shop.kind==='machines'&&this.shopTab==='scarecrows'){
      const collection=this.scarecrows.mount();root.append(collection.root);this.refreshCurrent=()=>{wallet.textContent=`${this.hooks.self()?.coins??0} 校园币`;collection.refresh();};this.show(root,shop.name,'守田收藏');this.refreshCurrent();return;
    }
    let entries:CatalogueEntry[],detail:(id:string)=>Detail;
    if(shop.kind==='forge'&&this.shopTab==='mastery'){
      entries=[{id:'progress',title:'农耕精通',subtitle:'主动收成继续积累',icon:()=>farmUiIcon('hoe',34,this.personal.hoe)},...(Object.keys(UPGRADE_NAMES) as FarmUpgradeTool[]).map(tool=>({id:tool,title:UPGRADE_NAMES[tool]+'调校',subtitle:'一把农具一个效果',icon:()=>farmUiIcon(tool,34,this.personal[tool]??0)}))];detail=id=>id==='progress'?farmMasteryDetail(this.masteryHooks()):farmToolAdjustmentDetail(id as FarmUpgradeTool,this.masteryHooks());
    }else if(shop.kind==='forge'&&this.shopTab==='smelt'){
      entries=FARM_SMELTING.map(r=>({id:r.id,title:r.name,subtitle:'矿石和煤炭熔炼',icon:()=>itemImg(r.output,true,2)}));detail=id=>this.materialRecipeDetail(id,'smelt');
    }else if(shop.kind==='forge'&&this.shopTab==='materials'){
      entries=Object.entries(FARM_MATERIAL_SHOP).map(([id,price])=>({id,title:ITEM_BY_ID[id]?.name??id,subtitle:`${price}币 / 份`,icon:()=>itemImg(id,true,2)}));detail=id=>this.materialDetail(id);
    }else if(shop.kind==='forge'){
      entries=[...(Object.keys(UPGRADE_NAMES) as FarmUpgradeTool[]).map(tool=>({id:tool,title:UPGRADE_NAMES[tool]+'升级',subtitle:tool==='hoe'?'扩大一次开垦范围':tool==='water'?'范围与容量一起提升':'提高开荒效率',icon:()=>farmUiIcon(tool,34,this.personal[tool]??0)})),{id:'scythe',title:'镰刀升级',subtitle:'横扫五格 → 九格采收',icon:()=>farmUiIcon('scythe',34,this.scytheGrade)}];
      detail=id=>id==='scythe'?this.scytheDetail():this.upgradeDetail(id as FarmUpgradeTool);
    }else if(shop.kind==='machines'&&this.shopTab==='decorations'){
      entries=FARM_DECORATION_RECIPES.map(d=>({id:d.id,title:d.name,subtitle:`农耕 ${d.level} 级 · 每批 ${d.count} 件`,icon:()=>itemImg(d.output,true,2)}));detail=id=>farmDecorationRecipe(id,{self:()=>this.hooks.self(),level:()=>this.personal.level??0,pending:()=>this.pending,send:m=>this.send(m)});
    }else if(shop.kind==='machines'&&this.shopTab==='craft'){
      entries=[...FARM_TRUFFLE_FEED_RECIPES.map(r=>({id:'truffle-feed:'+r.id,title:r.name,subtitle:'农耕 6 级 · 采菌粮包',icon:()=>itemImg(r.output,true,2)})),...FARM_CRAFTING.filter(r=>!FERTILIZER_KINDS.some(kind=>FARM_FERTILIZERS[kind].item===r.output)).map(r=>({id:r.id,title:r.name,subtitle:`农耕 ${r.level} 级 · 制作 ${r.count} 份`,icon:()=>itemImg(r.output,true,2)})),...FARM_SPECIAL_WOOD_RECIPES.filter(r=>r.shop==='machines').map(r=>({id:'special:'+r.id,title:r.name,subtitle:`农耕 ${r.level} 级 · 制作 ${r.count} 份`,icon:()=>itemImg(r.output,true,2)}))];detail=id=>id.startsWith('truffle-feed:')?farmTruffleFeedRecipe(id.slice(13),{self:()=>this.hooks.self(),level:()=>this.personal.level??0,pending:()=>this.pending,online:()=>this.hooks.statsOnline?.()??true,send:m=>this.send(m)}):id.startsWith('special:')?farmSpecialWoodRecipeDetail(id.slice(8),this.specialWoodHooks()):id==='tree_fertilizer'?this.treeFertilizerDetail():this.materialRecipeDetail(id,'craft');
    }else if(shop.kind==='machines'&&this.shopTab==='fertilizers'){
      root.append(this.tabs([{id:'quality',name:'品质'},{id:'speed',name:'生长'},{id:'retaining',name:'保水'}],this.fertilizerFamily,id=>{this.fertilizerFamily=id as typeof this.fertilizerFamily;this.selected='';this.renderShop();}));
      entries=FERTILIZER_KINDS.filter(kind=>FARM_FERTILIZERS[kind].family===this.fertilizerFamily).sort((a,b)=>FARM_FERTILIZERS[a].tier-FARM_FERTILIZERS[b].tier).map(kind=>{const d=FARM_FERTILIZERS[kind];return {id:kind,title:d.name,subtitle:`农耕 ${d.level} 级 · ${d.price}币 / 份`,icon:()=>itemImg(d.item,true,2)};});
      detail=id=>this.fertilizerDetail(id as FarmFertilizerKind);
    }else if(shop.kind==='machines'&&this.shopTab==='facilities'){
      entries=[{id:'garden_pot',title:'种植花盆',subtitle:`农耕 ${FARM_POT_RULES.level} 级 · 独立盆土`,icon:()=>itemImg('farm_garden_pot',true,2)},...FACILITY_KINDS.map(kind=>({id:kind,title:FARM_FACILITIES[kind].name,subtitle:`农耕 ${FARM_FACILITIES[kind].level} 级`,icon:()=>itemImg(FARM_FACILITIES[kind].item,true,2)}))];detail=id=>id==='garden_pot'?this.planterDetail('pot'):this.facilityDetail(id as FarmFacilityKind);
    }else if(shop.kind==='machines'&&this.shopTab==='attachments'){
      entries=ATTACHMENT_KINDS.map(kind=>({id:kind,title:FARM_SPRINKLER_ATTACHMENTS[kind].name,subtitle:`农耕 ${FARM_SPRINKLER_ATTACHMENTS[kind].level} 级 · ${kind==='pressure_nozzle'?'扩大浇水范围':'播种自动施肥'}`,icon:()=>itemImg(FARM_SPRINKLER_ATTACHMENTS[kind].item,true,2)}));detail=id=>this.attachmentDetail(id as FarmSprinklerAttachment);
    }else if(shop.kind==='machines'){
      entries=[...DEVICE_KINDS.map(k=>({id:k,title:FARM_DEVICES[k].name,subtitle:`农耕 ${FARM_DEVICES[k].level} 级 · ${FARM_DEVICES[k].range}`,icon:()=>farmUiIcon(k,34)})),{id:'tractor',title:FARM_TRACTOR.name,subtitle:'驾驶连续三格作业',icon:()=>farmUiIcon('tractor',34)}];
      detail=id=>this.machineDetail(id);
    }else if(shop.kind==='seeds'&&this.shopTab==='groups'){
      entries=FARM_SEED_GROUPS.map(g=>({id:g.id,title:g.name,subtitle:g.wild?'100分钟 · 单株1份':g.id==='mixed'?'当季普通作物':'当季种植花卉',icon:()=>itemImg(g.item,true,2)}));
      detail=id=>farmSeedGroupDetail(id as FarmSeedGroupId,{self:()=>this.hooks.self(),level:()=>this.personal.level??0,season:()=>this.calendar?.season??farmCalendar(Date.now()+this.serverOffset).season,pending:()=>this.pending,send:m=>this.send(m)});
    }else if(shop.kind==='seeds'&&this.shopTab==='trees'){
      entries=[...WOOD_KINDS.map(kind=>({id:'wood:'+kind,title:ITEM_BY_ID[FARM_WOOD_TREES[kind].seed]?.name??FARM_WOOD_TREES[kind].name,subtitle:`育林树种 · ${FARM_WOOD_TREES[kind].growthMs/3600000}小时长成`,icon:()=>itemImg(FARM_WOOD_TREES[kind].seed,true,2)})),{id:'tea',title:'茶苗',subtitle:`农耕 ${FARM_TEA_RULES.level} 级 · ${FARM_TEA_RULES.price}币`,icon:()=>itemImg('farm_tea_sapling',true,2)},...FRUIT_KINDS.map(kind=>({id:kind,title:FARM_FRUIT_TREES[kind].treeName+'苗',subtitle:`${FARM_SEASON_NAMES[FARM_FRUIT_TREES[kind].season]}季结果 · ${FARM_FRUIT_TREES[kind].price}币`,icon:()=>itemImg(FARM_FRUIT_TREES[kind].sapling,true,2)}))];entries.push(...FARM_SPECIAL_WOOD_RECIPES.filter(r=>r.shop==='seeds').map(r=>({id:'special:'+r.id,title:r.name,subtitle:`农耕 ${r.level} 级 · 材料配育`,icon:()=>itemImg(r.output,true,2)})));detail=id=>id.startsWith('special:')?farmSpecialWoodRecipeDetail(id.slice(8),this.specialWoodHooks()):id.startsWith('wood:')?this.woodSeedDetail(id.slice(5) as FarmWoodKind):id==='tea'?this.planterDetail('tea'):this.treeDetail(id as FarmFruitKind);
    }else if(this.shopTab==='seeds'){
      entries=FARM_CROPS.filter(c=>(c.manualSeedYield??2)>0).map(c=>({id:c.id,title:c.name+'留种',subtitle:`1份收获 → ${c.manualSeedYield??2}袋种子`,icon:()=>itemImg(c.seed,true,2)}));detail=id=>this.seedDetail(id,true);
    }else if(shop.kind==='seeds'){
      const seasonal=(c:typeof FARM_CROPS[number])=>!!this.calendar&&c.seasons.includes(this.calendar.season);
      entries=[...FARM_CROPS].sort((a,b)=>Number(seasonal(b))-Number(seasonal(a))).map(c=>({id:c.id,title:c.id==='ancientfruit'?'古代种子':ITEM_BY_ID[c.seed]?.name??c.name+'种子',subtitle:`${seasonal(c)?'当季 · ':''}${c.seasons.map(s=>FARM_SEASON_NAMES[s]).join(' / ')}季${c.shopLevel?` · ${c.shopLevel}级`:''}`,icon:()=>itemImg(c.seed,true,2)}));detail=id=>this.seedDetail(id,false);
    }else{
      entries=FARM_RECIPES.map(r=>({id:r.id,title:r.name,subtitle:`制作 ${r.count} 份`,icon:()=>itemImg(r.output,true,2)}));detail=id=>this.recipeDetail(id);
    }
    this.selected=entries.some(e=>e.id===this.selected)?this.selected:entries[0].id;
    const content=h('div');root.append(content);const update=this.catalogue(content,entries,detail,this.shopTab==='seeds'||shop.kind==='seeds'&&this.shopTab==='main');
    const links=h('div.farm-panel-links');
    if(shop.kind==='forge'&&this.onDemo)links.append(btn('农具试用台',()=>{this.cancel();this.onDemo?.(shop);}));
    if(shop.kind==='kitchen')links.append(btn('查看食堂采购单',()=>this.openOrders()));
    if(shop.kind==='machines'&&this.hooks.openCampusTappers)links.append(btn('领回失效采集器',()=>{this.cancel();this.hooks.card.hide();this.hooks.openCampusTappers?.();}));
    if(links.childElementCount)root.append(links);
    this.refreshCurrent=()=>{wallet.textContent=`${this.hooks.self()?.coins??0} 校园币 · 农耕 ${this.personal.level??0} 级${this.pending?' · 处理中':''}`;update();};
    this.show(root,shop.name,shop.kind==='forge'?'农具升级':shop.kind==='machines'?'设备与农机':shop.kind==='seeds'?'种子与留种':'丰收加工');this.refreshCurrent();
  }

  private catalogue(parent:HTMLElement,entries:CatalogueEntry[],detail:(id:string)=>Detail,searchable=false):()=>void{
    const nav=h('div.farm-catalogue-nav',{'aria-label':'选择商品'}),body=h('div.farm-catalogue-detail');
    const layout=h('div.farm-catalogue',null,nav,body);parent.append(layout);
    const list=searchable?h('div.farm-seed-list'):nav;
    const query=searchable?h('input.farm-seed-search',{type:'search',placeholder:'查找作物或季节','aria-label':'查找种源',autocomplete:'off'}):null;
    const count=searchable?h('span.farm-seed-count',{'aria-live':'polite'}):null;
    if(query&&count){layout.classList.add('farm-seed-catalogue');nav.append(query,count,list);}
    let current:Detail;
    const buttons=new Map<string,HTMLButtonElement>();
    const choose=(id:string)=>{
      this.selected=id;
      for(const [key,b] of buttons){b.classList.toggle('on',key===id);b.setAttribute('aria-pressed',String(key===id));}
      current=detail(id);body.replaceChildren(current.root);current.refresh();
    };
    for(const item of entries){
      const b=btn('',()=>choose(item.id));b.classList.add('farm-catalogue-item');
      b.append(item.icon(),h('span',null,h('strong',null,item.title),h('small',null,item.subtitle)));b.title=item.title;
      buttons.set(item.id,b);list.append(b);
    }
    choose(this.selected);
    if(query&&count){const filter=()=>{const value=query.value.trim().toLocaleLowerCase(),visible=entries.filter(item=>(item.title+' '+item.subtitle).toLocaleLowerCase().includes(value));for(const item of entries)buttons.get(item.id)!.hidden=!visible.includes(item);count.textContent=visible.length?`${visible.length} 种${value?'符合查找':''}`:'没有找到这种作物';if(visible.length&&!visible.some(item=>item.id===this.selected))choose(visible[0].id);};query.addEventListener('input',filter);filter();}
    return ()=>current.refresh();
  }

  private requirementList(needs:Record<string,number>,box:Record<string,number>={}):{node:HTMLElement;refresh:()=>void}{
    const node=h('div.farm-requirements');const entries=Object.entries(needs).map(([id,n])=>{
      const label=h('span'),value=h('b');label.textContent=id==='farm_honey'?'蜂蜜（野蜜 / 花蜜）':ITEM_BY_ID[id]?.name??id;
      const row=h('div.farm-ingredient',null,itemImg(id,true,2),label,value);node.append(row);return {id,n,row,value};
    });
    return {node,refresh:()=>{for(const e of entries){const have=farmIngredientCount(this.hooks.self()?.bag??{},e.id)+farmIngredientCount(box,e.id);e.value.textContent=`${have} / ${e.n}`;e.row.classList.toggle('missing',have<e.n);}}};
  }
  private footerAction(label:string,run:()=>void):{button:HTMLButtonElement;reason:HTMLElement;node:HTMLElement}{
    const button=btn(label,run);button.classList.add('farm-primary');const reason=h('div.farm-action-note',{'aria-live':'polite'});
    return {button,reason,node:h('div.farm-purchase',null,button,reason)};
  }
  private availability(cost:number,needs:Record<string,number>):string{
    if(!this.authenticated)return '登录后使用';
    if(this.pending)return '正在处理，请稍候';
    if((this.hooks.self()?.coins??0)<cost)return '校园币不足';
    if(!enough(this.hooks.self()?.bag??{},needs))return '材料还没备齐';
    return '';
  }
  private upgradeDetail(tool:FarmUpgradeTool):Detail{
    const root=h('div.farm-detail'),hero=h('div.farm-detail-hero'),title=sectionTitle(''),stats=h('div.farm-stat-pair');
    const icon=h('span.farm-tool-preview');
    hero.append(icon,h('div',null,title,caption(tool==='hoe'?'蓄力开垦，松手翻土':tool==='water'?'浇水范围与储水量提升':tool==='axe'?'更快清理枯枝，钢斧可清理树桩':'更快敲碎石块，铜镐可清理硬石')));
    const needBox=h('div'),cost=h('b.farm-price');
    const action=this.footerAction('升级',()=>this.send({t:'farm',op:'upgrade',tool,expected:this.personal[tool]??0,rid:requestId()}));
    root.append(hero,stats,sectionTitle('升级所需'),needBox,cost,action.node,caption(tool==='hoe'||tool==='water'?'短按单格，长按蓄力；升级不会锁住土地。':'选中工具直接点障碍物，材料会进入背包。'));
    let level=-1,requirements:{node:HTMLElement;refresh:()=>void}|null=null;
    const refresh=()=>{
      const lv=Math.max(0,Math.min(4,this.personal[tool]??0)),now=FARM_HOE_GRADES[lv],next=FARM_HOE_GRADES[lv+1],price=FARM_UPGRADES[lv],area=tool==='hoe'||tool==='water';
      title.textContent=`${FARM_TOOL_GRADE_NAMES[lv]}${UPGRADE_NAMES[tool]}`;
      stats.replaceChildren(h('div',null,h('small',null,'当前'),h('b',null,area?`${now.w*now.h} 格`:`${lv+1} 点力度`)),h('span',null,'→'),h('div',null,h('small',null,next?'升级后':'完成'),h('b',null,next?area?`${next.w*next.h} 格`:`${lv+2} 点力度`:'最高级')));
      if(level!==lv){level=lv;icon.replaceChildren(farmUiIcon(tool,64,lv));requirements=price?this.requirementList(cleanMaterials(price.materials)):null;needBox.replaceChildren(...(requirements?[requirements.node]:[caption('这一把已完成全部升级。')]));}
      requirements?.refresh();cost.textContent=price?`${price.coins} 校园币`:'';
      const reason=!price?'已达最高级':this.availability(price.coins,cleanMaterials(price.materials));action.button.disabled=!!reason;
      action.button.textContent=price?`升级为${FARM_TOOL_GRADE_NAMES[lv+1]}${UPGRADE_NAMES[tool]}`:'已满级';
      action.reason.textContent=reason||(tool==='water'?`容量 ${farmWaterCapacity(lv)} → ${farmWaterCapacity(lv+1)}`:'确认后扣除上方材料与校园币');
    };return {root,refresh};
  }

  private scytheDetail():Detail{
    const root=h('div.farm-detail'),icon=h('span.farm-tool-preview'),title=sectionTitle(''),shape=h('div.farm-scythe-comparison'),needBox=h('div'),cost=h('b.farm-price'),description=h('p.farm-copy');
    const action=this.footerAction('升级镰刀',()=>this.send({t:'farm',op:'scythe-upgrade',expected:this.scytheGrade,rid:requestId()}));let old=-1,requirements:{node:HTMLElement;refresh:()=>void}|null=null;
    root.append(h('div.farm-detail-hero',null,icon,h('div',null,title,caption('选中镰刀，直接点目标挥扫'))),shape,description,sectionTitle('升级所需'),needBox,cost,action.node,caption('范围为校园规则；每格仍须在当前工具距离内。升级后保留同一个背包工具位置。'));
    const diagram=(grade:number,label:string)=>{
      const d=FARM_SCYTHE_GRADES[farmScytheGrade(grade)],cells=farmScytheFootprint(10,10,3,false,grade),minC=Math.min(...cells.map(p=>p[0])),maxC=Math.max(...cells.map(p=>p[0])),minR=Math.min(...cells.map(p=>p[1])),maxR=Math.max(...cells.map(p=>p[1]));
      const grid=h('div.farm-scythe-grid',{role:'img','aria-label':`${d.name}，${d.shape}，最多${d.cells}格`,style:`grid-template-columns:repeat(${maxC-minC+1},14px)`});
      for(let r=minR;r<=maxR;r++)for(let c=minC;c<=maxC;c++)grid.append(h('i',{class:cells.some(([x,y])=>x===c&&y===r)?'on':'',title:c===10&&r===10?'点选的目标格':undefined}));
      return h('div',null,h('small',null,label),grid,h('b',null,`${d.cells}格`),h('span',null,d.name));
    };
    const refresh=()=>{
      const grade=this.scytheGrade,current=FARM_SCYTHE_GRADES[grade],next=FARM_SCYTHE_GRADES[grade+1],upgrade=grade<2?FARM_SCYTHE_UPGRADES[grade as 0|1]:undefined;title.textContent=current.name;
      if(old!==grade){old=grade;icon.replaceChildren(farmUiIcon('scythe',64,grade));shape.replaceChildren(diagram(grade,'当前'),...(next?[h('span.farm-scythe-arrow',{'aria-hidden':'true'},'→'),diagram(grade+1,'升级后')]:[]));requirements=upgrade?this.requirementList(cleanMaterials(upgrade.materials)):null;needBox.replaceChildren(...(requirements?[requirements.node]:[caption('铱镰刀已是当前最高等级。')]));}
      description.textContent=next?.allRipe?'升级为铱镰刀后，可在3×3范围采收成熟地种和盆栽作物，保留再生株。':grade===2?'3×3范围采收成熟地种与盆栽，保留再生株；主人专属收成不能收走，未熟植株不受损。':'普通与金镰刀专收小麦、羽衣甘蓝、稻谷、苋菜与纤维植株；可清杂草和枯株，不割健康野生苗。';
      requirements?.refresh();cost.textContent=upgrade?`${upgrade.coins} 校园币 · 农耕 ${upgrade.level} 级`:'';
      const level=this.personal.level??0,reason=!upgrade?'已达最高级':level<upgrade.level?`需要农耕 ${upgrade.level} 级，当前 ${level} 级`:this.availability(upgrade.coins,cleanMaterials(upgrade.materials));action.button.disabled=!!reason;action.button.textContent=next?`升级为${next.name}`:'已满级';action.reason.textContent=reason||'确认后扣除上方材料与校园币';
    };return {root,refresh};
  }

  private planterDetail(kind:'pot'|'tea'):Detail{
    const tea=kind==='tea',rules=tea?FARM_TEA_RULES:FARM_POT_RULES,id=tea?'farm_tea_sapling':'farm_garden_pot',name=tea?'茶苗':'种植花盆';
    const root=h('div.farm-detail'),stock=h('div.farm-stock'),price=h('b.farm-price'),needs=h('div');
    const input=h('input',{type:'number',min:1,max:5,step:1,value:1,'aria-label':`购买${name}数量`});
    const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();});
    const plus=btn('+',()=>{input.value=String(Math.min(5,(Number(input.value)||1)+1));refresh();});
    const action=this.footerAction(`购买${name}`,()=>{const quantity=Number(input.value);if(Number.isInteger(quantity)&&quantity>=1&&quantity<=5)this.send({t:'farm',op:tea?'tea-buy':'pot-buy',quantity,rid:requestId()});});
    root.append(h('div.farm-detail-hero',null,itemImg(id,true,4),h('div',null,sectionTitle(name),caption(`农耕 ${rules.level} 级 · ${tea?'免浇水':'独立盆土'}`))));
    if(tea)root.append(caption(`约${timeLeft(FARM_TEA_RULES.matureMs)}长成，无需浇水或施肥。`),
      caption('露天春、夏、秋的第6、7农事日各产1叶；温室四季均可产叶，最多积3叶。'),
      caption('1份茶叶可在加工坊泡1杯绿茶，恢复24饱腹，也可放入丰收分享篮。'),
      caption('选茶苗点未开垦空地或空花盆；茶丛会挡路，请留出采叶通道。'));
    else root.append(caption('无需锄地，可种现有作物和茶苗；暂不种果树。可放在个人农田或温室。'),
      caption('普通盆栽需要浇水，纤维植株免浇。喷灌器与生态沟不浇花盆；盆稻120分钟、盆芋头140分钟，露天下雨可湿盆。'),
      caption('盆土独立施肥：普通品质肥须在首次萌发前，生长肥、保水土可种后使用；无效肥不会扣除。合法活株跨季保肥，温室保留。'));
    root.append(caption(tea?'同空间移动茶丛会保留成长与茶叶；移除整株不返还茶苗。':'同空间移动整株会保留成长；跨空间需先收回空盆。'),stock,
      h('div.farm-stepper',null,h('span',null,'数量'),minus,input,plus),needs,price,action.node);
    let quantity=-1,requirements:ReturnType<FarmingUI['requirementList']>|null=null;
    const refresh=()=>{
      const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=5;
      const materials=!tea&&valid?Object.fromEntries(Object.entries(FARM_POT_RULES.materials).map(([key,value])=>[key,value*n])):{};
      if(quantity!==n){quantity=n;requirements=!tea&&valid?this.requirementList(materials):null;needs.replaceChildren(...(requirements?[sectionTitle('制作所需'),requirements.node]:[]));}
      requirements?.refresh();stock.textContent=`背包 ${this.count(id)} 份 · 单价 ${rules.price} 币`;
      price.textContent=valid?`共 ${rules.price*n} 校园币`:'数量应为1–5';
      const reason=!valid?'请输入1–5的整数':(this.personal.level??0)<rules.level?`需要农耕 ${rules.level} 级`:this.availability(rules.price*n,materials);
      action.button.disabled=!!reason;action.reason.textContent=reason||`购买后获得 ${n} ${tea?'株茶苗':'个花盆'}`;
    };
    input.addEventListener('input',refresh);return {root,refresh};
  }

  private treeDetail(kind:FarmFruitKind):Detail{
    const tree=FARM_FRUIT_TREES[kind],root=h('div.farm-detail'),stock=h('div.farm-stock'),price=h('b.farm-price');
    if(tree.exchangeOnly&&(kind==='banana'||kind==='mango')){
      const exchange=farmSeedTradeDetail(kind,this.seedTradeHooks());
      root.append(h('div.farm-detail-hero',null,itemImg(tree.sapling,true,4),h('div',null,sectionTitle(tree.treeName+'苗'),caption(`农耕${tree.level}级 · 约6小时长成`))),h('div.farm-seed-season',null,'夏季结果 · 温室全年'),caption('无需浇水，幼树周围八格留空。每小时结1颗，最多挂3颗。'),caption('果实可鲜食、供货，或制作果酱、果饮、果干和料理。'),caption('温室种在两侧外围步道。收回实际品质树苗会重置成长和有效果龄。'),exchange.root);return{root,refresh:exchange.refresh};
    }
    const input=h('input',{type:'number',min:1,max:5,step:1,value:this.treeQuantity,'aria-label':'购买树苗数量'});
    const minus=btn('−',()=>{this.treeQuantity=Math.max(1,(Number(input.value)||1)-1);input.value=String(this.treeQuantity);refresh();});
    const plus=btn('+',()=>{this.treeQuantity=Math.min(5,(Number(input.value)||1)+1);input.value=String(this.treeQuantity);refresh();});
    const action=this.footerAction('购买树苗',()=>{const n=Number(input.value);if(Number.isInteger(n)&&n>=1&&n<=5)this.send({t:'farm',op:'tree-buy',kind,quantity:n,rid:requestId()});});
    root.append(h('div.farm-detail-hero',null,itemImg(tree.sapling,true,4),h('div',null,sectionTitle(tree.treeName+'苗'),caption(`农耕 ${tree.level} 级 · 约${timeLeft(FARM_ORCHARD_RULES.matureMs)}长成`))),
      h('div.farm-seed-season',null,`${FARM_SEASON_NAMES[tree.season]}季结果 · 温室全年结果`),
      caption(`长成后每${timeLeft(FARM_ORCHARD_RULES.fruitMs)}结1颗，最多留${FARM_ORCHARD_RULES.maxFruit}颗。无需浇水或施肥。`),
      caption('种在未开垦的空地；幼树周围8格留空，两棵树的生长区域不能重叠。'),
      caption('温室只能种在两侧外围步道，中央耕地和木边留给作物与设备。'),
      caption(`普通苗成熟后每满${Math.round(FARM_ORCHARD_RULES.qualityAgeMs/86_400_000)}个有效日，果实品质提升一级。银/金/铱苗由果树收回取得，成长与有效果龄按2/3/5倍累积；初熟果仍为普通品质。`),
      caption(`果实可直接吃，也可制果酱和无酒精饮品；种子机不能制造树苗。`),stock,
      h('div.farm-stepper',null,h('span',null,'株数'),minus,input,plus),price,action.node,
      caption('选树苗点地种植；树旁移植整树保留树龄和挂果，收回实际品质树苗才会重置成长与有效果龄。'));
    const refresh=()=>{
      const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=5;
      if(valid)this.treeQuantity=n;
      stock.textContent=`背包 ${this.count(tree.sapling)} 株 · 单价 ${tree.price} 币`;
      price.textContent=valid?`共 ${tree.price*n} 校园币`:'株数应为1–5';
      const reason=!valid?'请输入1–5的整数':(this.personal.level??0)<tree.level?`需要农耕 ${tree.level} 级`:this.availability(tree.price*n,{});
      action.button.disabled=!!reason;action.reason.textContent=reason||`购买后获得 ${n} 株`;
    };
    input.addEventListener('input',refresh);return {root,refresh};
  }

  private seedDetail(id:string,make:boolean):Detail{
    const crop=FARM_CROP_BY_ID[id],root=h('div.farm-detail');
    const seedName=crop.id==='ancientfruit'?'古代种子':ITEM_BY_ID[crop.seed]?.name??crop.name+'种子',unit=crop.seed===crop.item?'颗':'袋',max=crop.id==='sweetgemberry'||crop.id==='ancientfruit'?5:20;
    root.append(h('div.farm-detail-hero',null,itemImg(crop.seed,true,4),h('div',null,sectionTitle(make?crop.name+'留种':seedName),caption(`${crop.regrowMinutes?'首熟':'成熟'} ${crop.minutes}分钟 · 每格每茬 ${crop.id==='fiber'?'4–7':crop.yield}份`))));
    const season=h('div.farm-seed-season'),warning=h('div.farm-season-warning'),stock=h('div.farm-stock'),price=h('b.farm-price');
    root.append(season,warning,...(crop.harvestMethod==='scythe'?[caption('镰刀收割 · 可农机收获')]:[]),caption(crop.regrowMinutes?`留株再生 · 后续每 ${crop.regrowMinutes}分钟收一茬`:'一次采收 · 收获后重新播种'),caption(`用途：${crop.use}`));
    if(crop.trellis)root.append(caption('棚架会挡路 · 留一格通道 · 采空后会再长。下车手播，选收获篮点根部采摘；用斧头点棚架可查看拆除。'));
    if(farmGiantKind(crop.id))root.append(caption('露天连续3×3同种作物，九株成熟且湿润后，每天06:00有1%机会长成巨型；温室和花盆不形成。'));
    if(crop.id==='rice')root.append(caption('校园生态沟边3田格内免浇水，基准90分钟成熟；远处120分钟，需保持湿润。'),caption('取水桶和温室水槽不算自然水源。'));
    if(crop.id==='taro')root.append(caption('生态沟边3田格内免浇水，基准98分钟；远处和盆栽140分钟，仍需浇水。用收获篮采芋头。'));
    if(crop.waterRequirement==='none')root.append(caption('四季免浇水，干土也会生长。生长肥有效，品质肥与保水土不会改善本株；成熟后用镰刀收材料。'));
    if(crop.indoorOnly)root.append(caption('只能种在温室耕土或温室花盆，仍需浇水；露天不会扣种。'));
    if(crop.fixedNormalQuality&&crop.produceType!=='material')root.append(caption('收成固定普通品质，品质肥无效；生长肥和保水土可以用。'));
    if(crop.id==='coffee')root.append(caption('任一品质的豆子都能播种，一颗一株；只消耗当前选中的品质，高星不会遗传。'),caption('饮品机每批用5颗同品质豆冲煮咖啡；不能用手工或种子机制种。'));
    if(crop.visitorHarvest===false)root.append(caption(crop.waterRequirement==='none'?'纤维材料由主人收割。':'每株仅结一枚，收成留给主人；好友可以帮浇水。'));
    if(crop.potAllowed===false)root.append(caption('只能种在露天耕地或温室土里，不能放入花盆。'));
    if(crop.manualSeedYield===0&&crop.seedMakerYield)root.append(caption(`种子机每份果实制${crop.seedMakerYield}袋种子，不能手工留种。`));
    const refreshSeason=()=>{
      const cal=this.calendar,inside=this.view?.space==='greenhouse',fit=inside||!crop.indoorOnly&&!!cal&&crop.seasons.includes(cal.season);
      season.textContent=crop.indoorOnly?'仅限温室 · 全年可种':inside?'温室全年可种':`露天适种 ${crop.seasons.map(s=>FARM_SEASON_NAMES[s]).join(' / ')}季${cal?` · ${fit?'当季可种':'本季不可播种'}`:''}`;
      season.classList.toggle('in-season',fit);
      const left=cal?cal.nextSeasonAt-Date.now():Infinity,nextSeason=cal?FARM_SEASONS[(FARM_SEASONS.indexOf(cal.season)+1)%FARM_SEASONS.length]:null,continues=!!nextSeason&&crop.seasons.includes(nextSeason);
      const growth= crop.minutes*60_000*farmGrowthMultiplier(this.personal.profession,this.personal.level??0,null);
      warning.textContent=inside?'':crop.indoorOnly?'请在修复好的温室里种植。':cal&&!fit?'露天需等适种季节；已建成的温室全年可种。':!continues&&left<growth?'按未施肥计算，本季剩余时间不足；可用生长堆肥缩短时间，或在温室种植。':!continues&&left<86_400_000?`距换季 ${timeLeft(left)}，请留意露天作物成熟时间。`:'';
      warning.hidden=!warning.textContent;
    };
    refreshSeason();
    if(make){
      const yieldCount=crop.manualSeedYield??2,req=this.requirementList({[crop.item]:1}),action=this.footerAction(`分装${yieldCount}袋种子`,()=>{if(yieldCount>0)this.send({t:'farm',op:'seeds',crop:id,rid:requestId()});});
      root.append(req.node,h('div.farm-output',null,itemImg(crop.seed,true,2),h('strong',null,`获得${yieldCount}袋种子`)),stock,action.node);
      return {root,refresh:()=>{refreshSeason();req.refresh();stock.textContent=`已有种子 ${this.count(crop.seed)} 袋`;const reason=yieldCount<=0?'这种作物不能手工留种':this.availability(0,{[crop.item]:1});action.button.disabled=!!reason;action.reason.textContent=reason||'消耗1份收获，不消耗校园币';}};
    }
    if(crop.seedSourceKind){
      if(crop.seedSourceKind==='exchange'){const trade=farmSeedTradeDetail(crop.id as FarmSeedTradeId,this.seedTradeHooks());root.append(trade.root);return{root,refresh:()=>{refreshSeason();trade.refresh();}};}
      if(crop.seedSourceKind==='trial'){const trial=farmQiTrialDetail(this.seedTradeHooks());root.append(trial.root);return{root,refresh:()=>{refreshSeason();trial.refresh();}};}
      const recipe=FARM_CRAFTING.find(r=>r.id==='fiber_seed')!,requirements=this.requirementList(recipe.input);root.append(requirements.node,caption(`一批可配${recipe.count}袋，前往农机园艺店的合成台制作。`));return{root,refresh:()=>{refreshSeason();requirements.refresh();}};
    }
    const exchange=crop.id==='ancientfruit'?this.seedExchangeDetail():null;
    if(exchange)root.append(exchange.root);
    const input=h('input',{type:'number',min:1,max,step:1,value:Math.min(max,this.quantity),'aria-label':'购买种子数量'});
    const minus=btn('−',()=>{this.quantity=Math.max(1,(Number(input.value)||1)-1);input.value=String(this.quantity);refresh();});
    const plus=btn('+',()=>{this.quantity=Math.min(max,(Number(input.value)||1)+1);input.value=String(this.quantity);refresh();});
    const action=this.footerAction(crop.id==='coffee'?'购买普通咖啡豆':exchange?'补购古代种子':'购买种子',()=>{const n=Number(input.value);if(Number.isInteger(n)&&n>=1&&n<=max&&!farmSeedShopProblem(id,this.personal.level??0,this.hooks.self()?.found??{},!!this.personal.greenhouseOwned))this.send({t:'farm',op:'buy',crop:id,quantity:n,rid:requestId()});});
    const refresh=()=>{
      refreshSeason();exchange?.refresh();
      const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=max;
      if(valid)this.quantity=n;
      stock.textContent=`背包${crop.id==='coffee'?'普通豆 ':''}${this.count(crop.seed)} ${unit} · 单价 ${crop.price} 币`;
      price.textContent=valid?`共 ${crop.price*n} 校园币`:`数量应为1–${max}`;
      const reason=farmSeedShopProblem(id,this.personal.level??0,this.hooks.self()?.found??{},!!this.personal.greenhouseOwned)||(!valid?`请输入1–${max}的整数`:this.availability(crop.price*n,{}));
      action.button.disabled=!!reason;action.reason.textContent=reason||`购买后获得 ${n} ${unit}${exchange?' · 首次获得后永久开放补购':''}`;
    };
    input.addEventListener('input',refresh);
    root.append(stock,h('div.farm-stepper',null,h('span',null,crop.id==='coffee'?'颗数':'袋数'),minus,input,plus),price,action.node,...(crop.id==='rice'?[]:[caption('保持土壤湿润，离线继续成长；缺水暂停。')]));return {root,refresh};
  }

  private seedExchangeDetail():Detail{
    const rule=FARM_ANCIENT_EXCHANGE,ids=[rule.input,`${rule.input}_silver`,`${rule.input}_gold`,`${rule.input}_iridium`];
    let selected=ids.find(id=>this.count(id)>0)??ids[0];
    const root=h('section.farm-seed-exchange',{'aria-label':'育苗柜样本交换'}),stock=h('p.farm-caption'),select=h('select',{'aria-label':'选择交换用宝石甜莓的品质'});
    select.append(...ids.map(id=>h('option',{value:id},ITEM_BY_ID[id]?.name??id)));select.value=selected;
    const action=this.footerAction('用1枚甜莓换1袋古代种子',()=>{if((this.personal.level??0)>=rule.level&&this.count(selected)>=1&&!this.pending)this.send({t:'farm',op:'seed-exchange',kind:rule.kind,item:selected,rid:requestId()});});
    root.append(sectionTitle('育苗柜 · 样本交换'),caption('用一枚实际收获的宝石甜莓换一袋古代种子；首次获得后永久开放补购。'),select,stock,action.node);
    const refresh=()=>{for(const option of select.options)option.textContent=`${ITEM_BY_ID[option.value]?.name??option.value} · ${this.count(option.value)}枚`;select.disabled=this.pending;stock.textContent=`本次只消耗 ${ITEM_BY_ID[selected]?.name??selected} × 1`;const reason=(this.personal.level??0)<rule.level?`农耕 ${rule.level} 级开放交换`:this.count(selected)<1?'背包里没有所选品质的宝石甜莓':this.availability(0,{});action.button.disabled=!!reason;action.reason.textContent=reason||'交换不会自动改用其他品质。';};
    select.addEventListener('change',()=>{selected=select.value;refresh();});return {root,refresh};
  }

  private materialRecipeDetail(id:string,op:'smelt'|'craft'):Detail{
    if(op==='craft'&&id==='fiber_seed')return farmFiberSeedDetail(this.seedTradeHooks());
    if(op==='smelt'&&id==='quartz')return farmQuartzRefining(this.seedTradeHooks());
    const recipe=(op==='smelt'?FARM_SMELTING:FARM_CRAFTING).find(r=>r.id===id)!,level=op==='craft'?FARM_CRAFTING.find(r=>r.id===id)!.level:0;
    if(op==='craft'&&id==='heavy_tapper'){
      const routes=farmAlternativeRecipe(id,{input:recipe.input,coins:0,level,output:recipe.output,request:()=>({t:'farm',op:'craft',recipe:id,rid:requestId()})},this.seedTradeHooks()),root=h('div.farm-detail');root.append(h('div.farm-detail-hero',null,itemImg(recipe.output,true,4),h('div',null,sectionTitle(recipe.name),caption(`农耕${level}级 · 采集时间减半`))),caption('制作只用背包里已卸下的普通采集器；产出的设备与原有装配相同。'),routes.root);return{root,refresh:routes.refresh};
    }
    const root=h('div.farm-detail'),req=this.requirementList(recipe.input),stock=h('div.farm-stock');
    const deluxe=id==='deluxe_scarecrow';if(deluxe)this.scarecrows.ensureState();
    const action=this.footerAction(op==='smelt'?'熔炼一份':'合成一组',()=>{if(deluxe)this.scarecrows.craftDeluxe();else this.send({t:'farm',op,recipe:id,rid:requestId()});});
    root.append(h('div.farm-detail-hero',null,itemImg(recipe.output,true,4),h('div',null,sectionTitle(recipe.name),caption(op==='smelt'?'矿石 → 金属锭 → 农具升级':`农耕 ${level} 级解锁`))),...(op==='craft'?[description(ITEM_BY_ID[recipe.output]?.desc??'')]:[]),...(id==='tapper'||id==='heavy_tapper'?[caption(id==='heavy_tapper'?'私人松/橡/枫20/30/40分钟；校园30分钟1树液。制作只用背包中已卸下的普通采集器。':'私人松/橡/枫40/60/80分钟；校园60分钟1树液。只存一批，成品手领；树木保留。')]:[]),sectionTitle('所需材料'),req.node,h('div.farm-output',null,itemImg(recipe.output,true,2),h('strong',null,`获得 ${ITEM_BY_ID[recipe.output]?.name??recipe.name} × ${recipe.count}`)),stock,action.node);
    return {root,refresh:()=>{if(deluxe)this.scarecrows.ensureState();req.refresh();stock.textContent=`背包已有 ${this.count(recipe.output)} 份`;const reason=deluxe&&this.scarecrows.busy?'正在核对收藏与本次制作':deluxe&&!this.scarecrows.deluxeUnlocked?'先获得八款守田收藏，解锁豪华图样':(this.personal.level??0)<level?`需要农耕 ${level} 级，当前 ${this.personal.level??0} 级`:this.availability(0,recipe.input);action.button.disabled=!!reason;action.reason.textContent=reason||(deluxe?this.scarecrows.notice||'只消耗所列材料，不消耗八件收藏物':'材料一次扣除，成品放入背包');}};
  }

  private woodSeedDetail(kind:FarmWoodKind):Detail{
    if(FARM_SPECIAL_WOOD_SEEDS.some(s=>s.kind===kind))return farmSpecialWoodSeedDetail(kind as FarmSpecialWoodKind,this.specialWoodHooks());
    const d=FARM_WOOD_TREES[kind],root=h('div.farm-detail'),stock=h('div.farm-stock'),price=h('b.farm-price'),input=h('input',{type:'number',min:1,max:5,step:1,value:1,'aria-label':'购买育林树种数量'});
    const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),plus=btn('+',()=>{input.value=String(Math.min(5,(Number(input.value)||1)+1));refresh();});
    const action=this.footerAction('购买树种',()=>{refresh();if(!action.button.disabled)this.send({t:'farm',op:'wood-buy',kind,quantity:Number(input.value),rid:requestId()});});
    root.append(h('div.farm-detail-hero',null,itemImg(d.seed,true,4),h('div',null,sectionTitle(ITEM_BY_ID[d.seed]?.name??d.name),caption(`农耕 ${d.level} 级 · 育林${d.name}`))),description('种在本人农田未耕空地；不用浇水，6小时长成。幼树周围八格留空，与树木间隔至少三格。'),caption(`成熟修枝每次得${ITEM_BY_ID[farmWoodPruneRecipe(kind).item]?.name??'木料'}${farmWoodPruneRecipe(kind).count}与树液1，${Math.round(farmWoodPruneRecipe(kind).cooldownMs/60000)}分钟恢复；挂采集器产${ITEM_BY_ID[d.output]?.name??d.output}；普通${d.minutes}分钟、重型${d.minutes/2}分钟一份。`),caption('不进温室或花盆。树旁可移植整树，保留成长、苔藓和采集器；移除整株不返种子。'),stock,h('div.farm-stepper',null,h('span',null,'颗数'),minus,input,plus),price,action.node);
    const refresh=()=>{const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=5;stock.textContent=`背包 ${this.count(d.seed)} 颗 · 单价 ${d.price} 币`;price.textContent=valid?`共 ${n*d.price} 校园币`:'数量应为1–5';const reason=(this.personal.level??0)<d.level?`需要农耕 ${d.level} 级`:!valid?'请输入1–5的整数':this.availability(d.price*n,{});action.button.disabled=!!reason;action.reason.textContent=reason||'树种放入背包，选择后直接点未耕空地';};input.addEventListener('input',refresh);return {root,refresh};
  }
  private treeFertilizerDetail():Detail{
    const d=FARM_WOODLAND_RULES.treeFertilizer,recipe=FARM_CRAFTING.find(r=>r.output===d.item)!,req=this.requirementList(recipe.input),root=h('div.farm-detail.farm-fertilizer-detail'),trade=h('div.farm-fertilizer-trade'),stock=h('div.farm-stock'),price=h('b.farm-price');let mode:'craft'|'buy'='craft';
    const input=h('input',{type:'number',min:1,max:50,step:1,value:1,'aria-label':'补购育林肥数量'}),minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),plus=btn('+',()=>{input.value=String(Math.min(50,(Number(input.value)||1)+1));refresh();}),quantity=h('div.farm-stepper',null,h('span',null,'份数'),minus,input,plus);
    const action=this.footerAction('制作育林肥',()=>{refresh();if(action.button.disabled)return;this.send(mode==='buy'?{t:'farm',op:'wood-supply-buy',item:d.item,quantity:Number(input.value),rid:requestId()}:{t:'farm',op:'craft',recipe:recipe.id,rid:requestId()});});
    const tabs=this.tabs([{id:'craft',name:'制作'},{id:'buy',name:'补购'}],mode,id=>{mode=id as typeof mode;for(const b of tabs.querySelectorAll('button')){const on=b.textContent===(mode==='buy'?'补购':'制作');b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));}refresh();});
    root.append(h('div.farm-detail-hero',null,itemImg(d.item,true,4),h('div',null,sectionTitle(d.name),caption(`农耕 ${d.level} 级解锁`))),description('只给自己已种的未成熟育林树施一次，之后成长更快，只缩短尚余时间。'),caption('不作用果树、茶丛、校园公共树或土/盆作物；不能装入施肥器。周围受阻时先清开，施肥不能绕过遮挡。'),trade);trade.append(tabs,stock,req.node,quantity,price,action.node);
    const refresh=()=>{const buying=mode==='buy',n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=50;req.node.hidden=buying;quantity.hidden=price.hidden=!buying;req.refresh();stock.textContent=`背包 ${this.count(d.item)} 份${buying?` · 单价 ${d.price} 币`:''}`;price.textContent=valid?`共 ${d.price*n} 校园币`:'数量应为1–50';const reason=(this.personal.level??0)<d.level?`需要农耕 ${d.level} 级`:buying&&!valid?'请输入1–50的整数':this.availability(buying?d.price*n:0,buying?{}:recipe.input);action.button.textContent=buying?'购买育林肥':'制作育林肥';action.button.disabled=!!reason;action.reason.textContent=reason||(buying?`获得 ${n} 份育林肥`:'只消耗纤维与石料，获得1份育林肥');};input.addEventListener('input',refresh);return {root,refresh};
  }

  private fertilizerDetail(kind:FarmFertilizerKind):Detail{
    const d=FARM_FERTILIZERS[kind],recipes=FARM_CRAFTING.filter(r=>r.output===d.item),root=h('div.farm-detail.farm-fertilizer-detail');
    let mode:'craft'|'buy'='craft',recipe=recipes[0],requirements=this.requirementList(recipe.input);
    const phase=d.family==='quality'&&d.tier<3?'空土或首茬萌发前可用；进入第二阶段和再生期后不可用。':d.family==='quality'?'空土、成长中、再生期或成熟待收均可用；只提升每株首份品质。':d.family==='speed'?'种后施入只缩短尚余成长；本茬已成熟时，下次生长生效。':kind==='retaining_deluxe'?'干土需先浇一次水；已湿土施入即可保持。成熟、再生和同空间搬盆不重置。':`空土和在株均可施入；之后手动浇水保湿${d.waterHours}小时。`;
    root.append(h('div.farm-detail-hero',null,itemImg(d.item,true,4),h('div',null,sectionTitle(d.name),caption(`农耕 ${d.level} 级解锁`))),description(d.desc),caption(phase));
    const rules=h('details.farm-fertilizer-rules',null,h('summary',null,'施用与保留规则'),caption('每份施一格土，同格不能叠加或换肥。露天合法跨季活株保肥，空土和不适季作物换季清肥；温室保留。作物土肥不用于树木、茶丛或巨型作物。'));
    root.append(rules);
    const trade=h('div.farm-fertilizer-trade'),stock=h('div.farm-stock'),materials=h('div.farm-fertilizer-materials'),price=h('b.farm-price');
    const recipeSelect=h('select.farm-fertilizer-recipe',{'aria-label':'制作配方'});
    for(const option of recipes)recipeSelect.append(h('option',{value:option.id},`${option.name} · ${option.count}份 · ${option.level}级`));
    recipeSelect.hidden=recipes.length<2;
    materials.append(recipeSelect,requirements.node);
    const input=h('input',{type:'number',min:1,max:50,step:1,value:1,'aria-label':'补购肥料数量'});
    const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();});minus.setAttribute('aria-label','减少补购数量');
    const plus=btn('+',()=>{input.value=String(Math.min(50,(Number(input.value)||1)+1));refresh();});plus.setAttribute('aria-label','增加补购数量');
    const quantity=h('div.farm-stepper',null,h('span',null,'份数'),minus,input,plus),output=h('div.farm-output',null,itemImg(d.item,true,2),h('strong'));
    const action=this.footerAction('制作一组',()=>{refresh();if(action.button.disabled)return;if(mode==='buy')this.send({t:'farm',op:'fertilizer-buy',kind,quantity:Number(input.value),rid:requestId()});else this.send({t:'farm',op:'craft',recipe:recipe.id,rid:requestId()});});
    const modes=this.tabs([{id:'craft',name:'制作'},{id:'buy',name:'补购'}],mode,id=>{mode=id as typeof mode;for(const button of modes.querySelectorAll('button')){const selected=button.textContent===(mode==='buy'?'补购':'制作');button.classList.toggle('on',selected);button.setAttribute('aria-selected',String(selected));}refresh();});
    trade.append(modes,stock,materials,quantity,price,output,action.node);root.append(trade);
    const refresh=()=>{
      const buying=mode==='buy',n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=50;
      materials.hidden=buying;quantity.hidden=price.hidden=!buying;requirements.refresh();
      stock.textContent=`背包 ${this.count(d.item)} 份${buying?` · 单价 ${d.price} 币`:''}`;
      price.textContent=valid?`共 ${d.price*n} 校园币`:'数量应为1–50';
      const requiredLevel=buying?d.level:recipe.level,reason=(this.personal.level??0)<requiredLevel?`需要农耕 ${requiredLevel} 级，当前 ${this.personal.level??0} 级`:buying&&!valid?'请输入1–50的整数':this.availability(buying?d.price*n:0,buying?{}:recipe.input);
      action.button.disabled=!!reason;action.button.textContent=buying?'购买土肥':`制作 ${recipe.count} 份`;action.reason.textContent=reason||(buying?'按总价扣币，土肥放入背包':'只消耗所列材料，不额外收币');
      output.querySelector('strong')!.textContent=`获得 ${d.name} × ${buying&&valid?n:buying?'—':recipe.count}`;
    };
    recipeSelect.addEventListener('change',()=>{recipe=recipes.find(r=>r.id===recipeSelect.value)??recipes[0];const next=this.requirementList(recipe.input);requirements.node.replaceWith(next.node);requirements=next;refresh();});
    input.addEventListener('input',refresh);return {root,refresh};
  }

  private materialDetail(id:string):Detail{
    const unit=FARM_MATERIAL_SHOP[id],root=h('div.farm-detail'),stock=h('div.farm-stock'),price=h('b.farm-price');
    const input=h('input',{type:'number',min:1,max:20,step:1,value:this.quantity,'aria-label':'购买材料数量'});
    const minus=btn('−',()=>{input.value=String(Math.max(1,(Number(input.value)||1)-1));refresh();}),plus=btn('+',()=>{input.value=String(Math.min(20,(Number(input.value)||1)+1));refresh();});
    const action=this.footerAction('购买材料',()=>{const n=Number(input.value);if(Number.isInteger(n)&&n>=1&&n<=20&&(id!=='farm_quartz'||(this.personal.level??0)>=FARM_QUARTZ_REFINING.level))this.send({t:'farm',op:'material-buy',item:id,quantity:n,rid:requestId()});});
    const refresh=()=>{const n=Number(input.value),valid=Number.isInteger(n)&&n>=1&&n<=20;if(valid)this.quantity=n;stock.textContent=`背包 ${this.count(id)} 份 · 单价 ${unit} 币`;price.textContent=valid?`共 ${unit*n} 校园币`:'数量应为1–20';const reason=id==='farm_quartz'&&(this.personal.level??0)<FARM_QUARTZ_REFINING.level?'农耕3级开放石英矿样':!valid?'请输入1–20的整数':this.availability(unit*n,{});action.button.disabled=!!reason;action.reason.textContent=reason||`购买后获得 ${n} 份`;};
    input.addEventListener('input',refresh);root.append(h('div.farm-detail-hero',null,itemImg(id,true,4),h('div',null,sectionTitle(ITEM_BY_ID[id]?.name??id),caption('开荒之外的材料补给'))),stock,h('div.farm-stepper',null,h('span',null,'数量'),minus,input,plus),price,action.node);return {root,refresh};
  }

  private recipeDetail(id:string):Detail{
    const recipe=FARM_RECIPES.find(r=>r.id===id)!,out=ITEM_BY_ID[recipe.output],req=this.requirementList(recipe.input),root=h('div.farm-detail');
    const inputPreview=caption('');
    let expectedInputs:Record<string,number>|undefined;
    const action=this.footerAction('快速制作',()=>this.send({t:'farm',op:'cook',recipe:id,expectedInputs,rid:requestId()}));
    const stove=this.hooks.stove&&farmCookRecipe(id)?btn('上灶',()=>{this.hooks.card.hide();this.hooks.stove!(id);}):null;
    if(stove){stove.classList.add('farm-primary');action.node.prepend(h('div.farm-cook-actions',null,stove,action.button));}
    root.append(h('div.farm-detail-hero',null,itemImg(recipe.output,true,4),h('div',null,sectionTitle(recipe.name),caption(out?.food?`每份恢复饱腹 ${out.food}`:'下一步可以烤成面包'))),sectionTitle('所需食材'),req.node,
      h('div.farm-output',null,itemImg(recipe.output,true,2),h('strong',null,`获得 ${out?.name??recipe.output} × ${recipe.count}`)),inputPreview,action.node);
    return {root,refresh:()=>{req.refresh();const plan=farmInputPlan(this.hooks.self()?.bag??{},recipe.input);expectedInputs=plan?.items;inputPreview.hidden=recipe.level===undefined&&!recipe.input.farm_honey&&!Object.keys(plan?.items??{}).some(item=>!Object.hasOwn(recipe.input,item));inputPreview.textContent=plan?`将使用：${Object.entries(plan.items).map(([item,n])=>`${ITEM_BY_ID[item]?.name??item} × ${n}`).join('、')}`:'普通与星级食材均可；优先使用普通品质。';const reason=(this.personal.level??0)<(recipe.level??0)?`农耕 ${recipe.level} 级解锁这个配方`:this.availability(0,recipe.input);action.button.disabled=!!reason;if(stove)stove.disabled=!!reason;action.reason.textContent=reason||(stove?'快速制作直接出成品；上灶装盘成功才扣料，零失误多 1 份':'成品直接放入背包');}};
  }

  private machineDetail(id:string):Detail{
    const tractor=id==='tractor',config=tractor?FARM_TRACTOR:FARM_DEVICES[id as FarmDeviceKind],needs=cleanMaterials(config.materials),requiredLevel=tractor?0:FARM_DEVICES[id as FarmDeviceKind].level;
    if(FARM_RESOURCE_RECIPES.some(r=>r.target===id)){
      const def=FARM_DEVICES[id as FarmDeviceKind],routes=farmAlternativeRecipe(id,{input:needs,coins:def.coins,level:def.level,output:def.item,request:()=>({t:'farm',op:'device-buy',kind:id as FarmDeviceKind,rid:requestId()})},this.seedTradeHooks()),root=h('div.farm-detail');root.append(h('div.farm-detail-hero',null,farmUiIcon(id as FarmDeviceKind,64),h('div',null,sectionTitle(def.name),caption(def.range))),this.coverage(id as FarmDeviceKind),routes.root);return{root,refresh:routes.refresh};
    }
    const root=h('div.farm-detail'),req=this.requirementList(needs),stock=h('div.farm-stock');
    const action=this.footerAction(tractor?'购买农机':'制作设备',()=>this.send(tractor?{t:'farm',op:'tractor-buy',rid:requestId()}:{t:'farm',op:'device-buy',kind:id as FarmDeviceKind,rid:requestId()}));
    root.append(h('div.farm-detail-hero',null,farmUiIcon(tractor?'tractor':id as FarmDeviceKind,64),h('div',null,sectionTitle(config.name),caption(tractor?'本人菜园内驾驶 · 三格宽作业':FARM_DEVICES[id as FarmDeviceKind].range))));
    root.append(tractor?description('在入口停放位上车。点选农具或种子后，向前驾驶即可连续作业；再次点选可停工。'):this.coverage(id as FarmDeviceKind),...(!tractor?[caption(`农耕 ${requiredLevel} 级解锁 · 当前 ${this.personal.level??0} 级`)]:[]),sectionTitle('所需材料'),req.node,h('b.farm-price',null,`${config.coins} 校园币`),stock,action.node);
    return {root,refresh:()=>{
      req.refresh();stock.textContent=tractor?(this.personal.tractorOwned?'已拥有，可回菜园入口上车':'购入后停放在自己的菜园入口'):`背包已有 ${this.count(FARM_DEVICES[id as FarmDeviceKind].item)} 台`;
      const reason=tractor&&this.personal.tractorOwned?'已拥有':(this.personal.level??0)<requiredLevel?`需要农耕 ${requiredLevel} 级，当前 ${this.personal.level??0} 级`:this.availability(config.coins,needs);action.button.disabled=!!reason;action.reason.textContent=reason||(tractor?'一次购买，永久拥有':'收入背包后，从物品栏选中并点地摆放');
    }};
  }

  private facilityDetail(kind:FarmFacilityKind):Detail{
    const d=FARM_FACILITIES[kind],needs=cleanMaterials(d.materials),req=this.requirementList(needs),root=h('div.farm-detail'),stock=h('div.farm-stock');
    if(FARM_RESOURCE_RECIPES.some(r=>r.target===kind)){
      const routes=farmAlternativeRecipe(kind,{input:needs,coins:d.coins,level:d.level,output:d.item,request:()=>({t:'farm',op:'facility-buy',kind,rid:requestId()})},this.seedTradeHooks());root.append(h('div.farm-detail-hero',null,itemImg(d.item,true,4),h('div',null,sectionTitle(d.name),caption(`农耕${d.level}级`))),description(farmFacilityDescription(kind)),routes.root);return{root,refresh:routes.refresh};
    }
    const action=this.footerAction('装配'+d.name,()=>this.send({t:'farm',op:'facility-buy',kind,rid:requestId()}));
    const copy=farmFacilityDescription(kind);
    root.append(h('div.farm-detail-hero',null,itemImg(d.item,true,4),h('div',null,sectionTitle(d.name),caption(`农耕 ${d.level} 级解锁`))),description(copy));
    if(kind==='bee_house')root.append(caption(`附近${FARM_BEE_RULES.range}格内保留成熟鲜花，收取时获得对应花蜜；先摘花会变野蜜。室内不产蜜，冬季暂停。`));
    if(kind==='big_chest')root.append(caption('选中大储物箱点击已有普通箱，可原位扩至70格；原内容与箱名保留，普通箱返还。'));
    if(kind==='hopper')root.append(caption('放在机器正北一格，按料仓格子顺序优先补足一批。存入、摆放或领取成品时触发；不会自动收成品。'));
    if(kind==='harvester_hut')root.append(caption('累计25000农耕经验解锁；3×2占地，每园最多2站。选蓄电池组或葡萄干点站，点门旁收成袋取货。主人在线即可工作，不增加自动收获经验。'));
    if(kind==='truffle_shelter')root.append(caption('2×2格，每园一座；南门留可达步道。自种粮包每次带伙伴找3处松露，选锄头点痕迹挖取。离园暂停，没有缺席惩罚。'));
    if(kind==='mushroom_log')root.append(caption('本人露天菜园最多8根；摆好自动开始一批。7×7邻树影响产量和品质，成熟时决定菌种；红菇只能作园艺材料。'));
    if(kind==='dehydrator')root.append(caption('葡萄、蓝莓等水果，以及普通、羊肚、鸡油、紫蘑菇及熔岩菇可用；咖啡豆、宝石甜莓、红蘑菇与松露不收。每批5份同种同品质原料；成品可食用或丰收分享。'));
    if(kind==='oil_maker')root.append(caption('玉米、向日葵和葵花籽可制食用油；1份任一品质松露可榨1份松露油，6分钟。只消耗所选精确品质，松露油供特色料理与食堂采购。'));
    root.append(sectionTitle('装配所需'),req.node,...(d.coins?[h('b.farm-price',null,`${d.coins} 校园币`)]:[]),stock,action.node,caption('装配后收入背包，安排到物品栏，选中后直接点地摆放。'));
    return {root,refresh:()=>{req.refresh();stock.textContent=`背包已有 ${this.count(d.item)} 件${kind==='harvester_hut'?` · 农耕经验 ${this.personal.xp??0} / ${FARM_HARVESTER_RULES.xp}`:''}`;const reason=kind==='heavy_furnace'&&(this.personal.mastery?.points??0)<1000?'1000点农耕精通解锁':kind==='blessing_statue'&&(this.personal.mastery?.points??0)<2500?'2500点农耕精通解锁':kind==='harvester_hut'&&(this.personal.xp??0)<FARM_HARVESTER_RULES.xp?`累计${FARM_HARVESTER_RULES.xp}农耕经验解锁`:kind==='magma_bed'&&!this.personal.greenhouseOwned?'先修复本人温室':(this.personal.level??0)<d.level?`需要农耕 ${d.level} 级`:this.availability(d.coins,needs);action.button.disabled=!!reason;action.reason.textContent=reason||(kind==='bee_house'?'酿好后直接点蜂箱收蜜':'摆放后走近设施打开使用');}};
  }

  private attachmentDetail(kind:FarmSprinklerAttachment):Detail{
    const d=FARM_SPRINKLER_ATTACHMENTS[kind],needs=cleanMaterials(d.materials),req=this.requirementList(needs),root=h('div.farm-detail'),stock=h('div.farm-stock');
    const action=this.footerAction('装配'+d.name,()=>this.send({t:'farm',op:'attachment-buy',kind,rid:requestId()}));
    root.append(h('div.farm-detail-hero',null,itemImg(d.item,true,4),h('div',null,sectionTitle(d.name),caption(`农耕 ${d.level} 级解锁 · 喷灌器附件`))),description(d.desc));
    if(kind==='pressure_nozzle'){
      const table=h('table.farm-attachment-comparison',{'aria-label':'加压前后浇水范围'}),head=h('thead'),body=h('tbody');
      head.append(h('tr',null,h('th',null,'喷灌器'),h('th',null,'原范围'),h('th',null,'加压后')));
      for(const [label,before,after]of [['十字',4,8],['环形',8,24],['铱制',24,48]] as const)body.append(h('tr',null,h('th',{scope:'row'},label),h('td',null,`${before}格`),h('td',null,`${after}格`)));
      table.append(head,body);root.append(table,caption('不含设备中心格；边界外与不能种植的位置不会计入有效范围。'));
    }else root.append(caption('已有肥料不覆盖；缺料仍可正常播种。选中肥料直接点施肥器装入。'));
    root.append(caption('每台喷灌器只能装一种附件；加压喷头和施肥器不能同时安装。'),sectionTitle('装配所需'),req.node,h('b.farm-price',null,`${d.coins} 校园币`),stock,action.node,caption('装配后选中物品栏里的附件，直接点喷灌器安装；走近设备可拆下或换装。'));
    return {root,refresh:()=>{req.refresh();stock.textContent=`背包已有 ${this.count(d.item)} 件`;const reason=(this.personal.level??0)<d.level?`需要农耕 ${d.level} 级`:this.availability(d.coins,needs);action.button.disabled=!!reason;action.reason.textContent=reason||'附件收入背包，可随时拆下复用';}};
  }

  private greenhouseDetail():Detail{
    const root=h('div.farm-detail.farm-growth-section'),state=h('div.farm-stock'),materials=caption(''),steps=caption('');
    const action=this.footerAction('前往旧址',()=>{this.cancel();this.hooks.card.hide();if(this.personal.greenhouseOwned)this.hooks.goGreenhouse?.();else this.hooks.goRestoration?.();});
    root.append(sectionTitle(FARM_GREENHOUSE.name),description('修复菜园东南角的旧温室，启用120格（12×10）全年耕地。木边可放喷灌器，北墙水槽可以补水。'),state,materials,steps,caption('室内没有乌鸦；雨天仍需浇水，作物与肥料不因换季消失。'),action.node);
    return {root,refresh:()=>{
      const owned=!!this.personal.greenhouseOwned,inside=this.view?.space==='greenhouse',repair=this.personal.restoration??(this.view?.mine?this.view.restoration:undefined);
      state.textContent=owned?'温室已启用，从南门进入。':repair?farmRepairSummary(repair):'到旧址查看修复进度。';
      materials.hidden=owned;materials.textContent=`修架材料：木材 ${repair?.wood??0}/${FARM_RESTORATION_RULES.wood} · 石料 ${repair?.stone??0}/${FARM_RESTORATION_RULES.stone}，可分次交入。`;
      steps.hidden=owned;steps.textContent=repair?.deliveryDone?'食堂采购已完成，后勤配件已备齐。':'先清理藤蔓与废木、修好骨架，再安装后勤配件。交付任意一张食堂采购单即可取得配件，历史完成也算。';
      const reason=!this.view?.mine?'请先进入自己的菜园':inside?'已在温室内':owned?!this.hooks.goGreenhouse?'请走到菜园东南角温室门口':'':!this.hooks.goRestoration?'请走到菜园东南角温室旧址':'';
      action.button.textContent=owned?'前往温室':'前往旧址';action.button.disabled=!!reason||this.pending;action.reason.textContent=reason;
    }};
  }

  private professionDetail():Detail{
    const root=h('div.farm-detail.farm-growth-section'),status=h('div.farm-stock'),list=h('div.farm-professions');let selected:FarmProfession='cultivator';
    const buttons=new Map<FarmProfession,HTMLButtonElement>();
    for(const kind of Object.keys(FARM_PROFESSIONS) as FarmProfession[]){const d=FARM_PROFESSIONS[kind],button=btn('',()=>{selected=kind;refresh();});button.classList.add('farm-profession');button.append(h('strong',null,d.name),caption(d.desc));buttons.set(kind,button);list.append(button);}
    const action=this.footerAction('确认专精',()=>this.send({t:'farm',op:'profession-choose',profession:selected,rid:requestId()}));
    root.append(sectionTitle('农耕专精'),description('5级选择一条路线，10级进一步增强。确认后永久保留，对之后开始的种植或加工生效。'),caption('回自己的菜园入口办理专精。'),status,list,action.node);
    const refresh=()=>{const chosen=this.personal.profession;for(const [kind,button]of buttons){button.classList.toggle('on',kind===(chosen??selected));button.disabled=!!chosen;button.setAttribute('aria-pressed',String(kind===(chosen??selected)));}status.textContent=chosen?`已选择${FARM_PROFESSIONS[chosen].name}`:`当前农耕 ${this.personal.level??0} 级`;const reason=chosen?'专精已确定':!this.view?.mine?'请先进入自己的菜园':(this.personal.level??0)<5?'农耕5级解锁':this.pending?'正在处理…':'';action.button.disabled=!!reason;action.button.textContent=chosen?'已选择'+FARM_PROFESSIONS[chosen].name:'确认选择'+FARM_PROFESSIONS[selected].name;action.reason.textContent=reason||'此选择永久保留';};
    return {root,refresh};
  }

  private coverage(kind:FarmDeviceKind){
    if(kind==='scarecrow')return h('div.farm-scarecrow-coverage',null,farmUiIcon('scarecrow',48),h('div',null,sectionTitle('守护周围八格范围'),caption('放在作物附近，防止范围内的作物被乌鸦啄食。')));
    const grid=h('div.farm-coverage',{role:'img','aria-label':FARM_DEVICES[kind].range+'覆盖示意'});
    const radius=kind==='sprinkler_iridium'?2:1;grid.style.setProperty('--coverage-cols',String(radius*2+1));
    if(radius===2)grid.classList.add('farm-coverage-wide');
    for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
      const center=x===0&&y===0,wet=!center&&(kind!=='sprinkler'||Math.abs(x)+Math.abs(y)===1),cell=h('span',{className:`farm-coverage-cell${wet?' wet':''}${center?' core':''}`});
      if(center)cell.append(farmUiIcon(kind,24));grid.append(cell);
    }
    return h('div.farm-coverage-wrap',null,grid,caption('中间占一格，蓝色范围每天自动浇水'));
  }

  openOrders(place?:string){
    this.cancel();this.closeCornerMenu();this.requestState();this.deliveryPlace=place;
    this.ordersTab=this.orders.active.length?'active':'offer';this.selectedOrder='';this.renderOrders();
  }
  private orderFingerprint(){return JSON.stringify([this.ordersTab,this.orders.offers.map(o=>[o.id,o.status]),this.orders.active.map(o=>[o.id,o.status,o.box])]);}
  private renderOrders(){
    const root=h('div.farm-card-body'),quota=h('div.farm-order-quota'),wallet=h('span');
    root.append(h('div.farm-order-heading',null,farmUiIcon('orders',38),h('div',null,sectionTitle('食堂采购簿'),caption('接下的单子跨日保留，可以分批存料，交齐才结算。'))),quota);
    root.append(this.tabs([{id:'offer',name:`可接 ${this.orders.offers.length}`},{id:'active',name:`已接 ${this.orders.active.length}`}],this.ordersTab,id=>{this.ordersTab=id as 'offer'|'active';this.selectedOrder='';this.renderOrders();}));
    const auth=this.authDetail();
    if(auth){root.append(auth.root);this.refreshCurrent=auth.refresh;this.show(root,'食堂采购','采购簿');return;}
    const list=(this.ordersTab==='offer'?this.orders.offers:this.orders.active).filter(o=>o.status!=='done');
    const host=h('div');root.append(host);
    let update=()=>{};
    if(!list.length)host.append(h('div.farm-empty',null,farmUiIcon('orders',48),sectionTitle(this.ordersTab==='active'?'还没有接下采购单':'今日暂无新采购'),caption(this.ordersTab==='active'?'切换到“可接”，先看看需要哪些食材。':'可以继续耕种、加工，已接订单仍保留。')));
    else{
      if(!list.some(o=>o.id===this.selectedOrder))this.selectedOrder=list[0].id;
      const nav=h('div.farm-catalogue-nav'),detailHost=h('div.farm-catalogue-detail'),buttons=new Map<string,HTMLButtonElement>();host.append(h('div.farm-catalogue',null,nav,detailHost));
      let detail:Detail;
      const choose=(id:string)=>{
        this.selectedOrder=id;for(const [key,b]of buttons){b.classList.toggle('on',key===id);b.setAttribute('aria-pressed',String(key===id));}
        detail=this.orderDetail(list.find(o=>o.id===id)!);detailHost.replaceChildren(detail.root);detail.refresh();
      };
      for(const order of list){
        const first=Object.keys(order.input)[0];const b=btn('',()=>choose(order.id));b.classList.add('farm-catalogue-item');b.append(itemImg(first,true,2),h('span',null,h('strong',null,order.title),h('small',null,placeName(order.place))));buttons.set(order.id,b);nav.append(b);
      }
      choose(this.selectedOrder);update=()=>detail.refresh();
    }
    root.append(wallet);this.orderShape=this.orderFingerprint();
    this.refreshCurrent=()=>{
      if(this.orderShape!==this.orderFingerprint()){this.renderOrders();return;}
      quota.textContent=`今日每日委托 ${this.orders.completedToday} / ${this.orders.limit} · 采购与跑腿共用`;quota.classList.toggle('full',this.orders.completedToday>=this.orders.limit);
      wallet.textContent=this.deliveryPlace?`当前：${placeName(this.deliveryPlace)}`:'在这里可接单；备齐后到对应食堂交付。';wallet.className='farm-caption';update();
    };
    this.show(root,'食堂采购','采购簿');this.refreshCurrent();
  }
  private orderDetail(order:FarmOrder):Detail{
    const root=h('div.farm-detail'),box=order.box??{},req=this.requirementList(order.input,box),ready=h('div.farm-order-ready'),quality=h('div.farm-quality-plan');
    const qualityPreview=()=>{const plan=farmInputPlan(this.hooks.self()?.bag??{},order.input),bonus=plan?.qualityBonus??0,profession=farmProfessionBonus(this.personal.profession,this.personal.level??0,order.coins);quality.textContent=plan?`将交付：${Object.entries(plan.items).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} × ${n}`).join('、')}${bonus?`；品质加奖 +${bonus}币`:''}${profession?`；加工专精 +${profession}币`:''}`:'普通与星级作物合计备料，优先消耗普通品质。';};
    const boxPreview=()=>{const add=farmOrderDepositPlan(this.hooks.self()?.bag??{},order.input,box),after=farmOrderMerge(box,add),bonus=farmOrderBoxComplete(order.input,after)?farmOrderQualityBonus(after):0,profession=farmOrderBoxComplete(order.input,after)?farmProfessionBonus(this.personal.profession,this.personal.level??0,order.coins):0,names=(items:Record<string,number>)=>Object.entries(items).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} × ${n}`).join('、');
      quality.textContent=[farmOrderItemCount(box)?`箱内：${names(box)}`:'',farmOrderItemCount(add)?`将存入：${names(add)}`:'',bonus?`品质加奖 +${bonus}币`:'',profession?`加工专精 +${profession}币`:''].filter(Boolean).join('；')||'普通与星级作物合计备料，优先存入普通品质。';};
    const action=this.footerAction(order.status==='active'?'存入手头食材':'接下采购单',()=>{
      if(order.status==='active')this.send({t:'farm',op:'order-deposit',id:order.id,rid:requestId()});
      else this.send({t:'farm',op:'order-accept',id:order.id,rid:requestId()});
    });
    root.append(sectionTitle(order.title),caption(placeName(order.place)),req.node,quality,ready,h('div.farm-reward',null,h('span',null,`校园币 +${order.coins}`),h('span',null,`声望 +${order.rep}`)),action.node);
    if(order.status==='active'){
      const cancel=btn('取消这张订单',()=>this.send({t:'farm',op:'order-cancel',id:order.id,rid:requestId()}));cancel.classList.add('farm-text-button');root.append(cancel,caption('取消不扣信用，已存的食材原样退回背包。'));
      if(this.hooks.navigate){
        const point=FARM_DELIVERY_POINTS.find(p=>p.place===order.place);
        if(point){const navigate=btn('导航到交付处',()=>{this.hooks.card.hide();this.hooks.navigate?.(point.x,point.y,point.name);});navigate.classList.add('farm-text-button');root.append(navigate);}
      }
      return {root,refresh:()=>{
        req.refresh();boxPreview();const add=farmOrderDepositPlan(this.hooks.self()?.bag??{},order.input,box),stocked=farmOrderBoxComplete(order.input,farmOrderMerge(box,add)),boxFull=farmOrderBoxComplete(order.input,box),full=this.orders.completedToday>=this.orders.limit;
        ready.textContent=stocked?'食材已备齐':'还需要继续备料';ready.classList.toggle('ready',stocked);
        const reason=this.pending?'正在处理':this.deliveryPlace!==order.place?`请到${placeName(order.place)}存料交付`:boxFull&&full?'今日每日委托额度已满，明天结算':!boxFull&&!farmOrderItemCount(add)?'背包里没有这张单要的食材':'';
        action.button.disabled=!!reason;action.button.textContent=boxFull?'结算':stocked&&!full?'存入并结算':'存入手头食材';action.reason.textContent=reason||(stocked?full?'今日额度已满，存料留到明天结算':'备齐当场结算':'先存进订单箱，之后接着存');cancel.disabled=this.pending;
      }};
    }
    return {root,refresh:()=>{
      req.refresh();qualityPreview();const stocked=enough(this.hooks.self()?.bag??{},order.input);ready.textContent=stocked?'库存已能完成':'可先接单，再安排种植';ready.classList.toggle('ready',stocked);
      const reason=this.pending?'正在处理':this.orders.completedToday>=this.orders.limit?'今日每日委托额度已满':this.orders.active.length>=3?'最多同时保留3单':'';
      action.button.disabled=!!reason;action.reason.textContent=reason||'接单不扣食材，跨日不会作废';
    }};
  }

  destroy(){
    if(this.disposed)return;this.cancel();this.closeDevice();this.clearNotice();this.mill.destroy();this.stats.destroy();this.scarecrows.destroy();this.showItemName(null);this.disposed=true;this.hud.remove();this.gateRotate.remove();this.topControls.remove();this.cornerMenu.remove();document.body.classList.remove('farming-active','farming-seed');
    if(this.viewRoot?.isConnected){this.hooks.card.hide();this.viewRoot.remove();}
    document.getElementById('card')?.classList.remove('farm-card');
    window.removeEventListener('blur',this.blur);document.removeEventListener('visibilitychange',this.hidden);
    window.removeEventListener('farm-inventory-order',this.inventoryOrder);
    window.removeEventListener('resize',this.resized);
    document.removeEventListener('pointerdown',this.closeMenuOutside,true);document.removeEventListener('keydown',this.closeMenuEscape,true);
    this.viewRoot=null;this.refreshCurrent=null;
  }
}
