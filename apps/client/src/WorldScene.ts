import {StoryDialogue,type StoryLine} from './ui/StoryDialogue';
import {CloseUp} from './ui/closeup/CloseUp';
import {Lighting,type Light,type LightFrame} from './world/Lighting';
import {ITEM_PROPS,PATROLLED,cueSegments,isNight,type CloseUpCue,type CloseUpDef,type InteriorBuilding} from '@cziu/shared';
import {rescueStationStory,storyContext,type StoryBeat} from './ui/CampusStories';
import {campusPicnicKeepsake,campusPicnicPhotoCrop} from './art/campusPicnicPhoto';
import {FarmStarterGift} from './ui/FarmStarterGift';
import {farmCropHoverText,farmPotHoverText,farmSoilHoverText,farmTeaHoverText} from './ui/FarmHover';
import {FARM_PLANT_BY_ID} from '@cziu/shared';
import {showFarmAssetCredits} from './ui/FarmAssetCredits';
import {FarmEntranceLayer,FARM_ENTRANCE_WELL,FARM_ENTRANCE_SIGN,type FarmEntranceTarget} from './world/FarmEntranceLayer';
import {farmToolSpeed,farmToolDuration} from '@cziu/shared';
import Phaser from 'phaser';
import { SportsExperience } from './world/Sports';
import { SPORTS_COURTS, bikePassengerAt } from '@cziu/shared';
import { isStudentDorm, washroomKind, washroomTitle, type InteriorRoom } from '@cziu/shared';
import { DormRoomsUI } from './ui/DormRooms';
import { FISHING_BAIT, FISHING_HUT, FISHING_LOOT_BY_ID, FISHING_NODES, FISHING_ROD, blockFishingHut, floorRoute, nearFishingWater } from '@cziu/shared';
import { FARM_WORK_BY_ID, FARM_WORKS, FARM_FERTILIZERS, installFarmWorks, nearFarmWork, type FarmWork } from '@cziu/shared';
import { FarmWorksLayer } from './world/FarmWorksLayer';
import { FarmWorksUI } from './ui/FarmWorks';
import { CLASS_BY_KEY, FARM_AREA, FARM_PRIVATE_LINE, FARM_TOOL_REACH, FARM_TRACTOR, FARM_DELIVERY_POINTS, FARM_GREENHOUSE, FARM_GREENHOUSE_AREA, installFarmProcurement, farmCellAt, farmCellCenter, farmCellValid, farmDeviceCellValid, farmWaterCapacity, type FarmMessage, type FarmTool } from '@cziu/shared';
import { FarmingUI } from './ui/Farming';
import { FarmContinuousInput,type FarmSweepPoint } from './ui/FarmContinuousInput';
import {farmContinuousCell,farmContinuousPath} from '@cziu/shared';
import type {FarmPopupRect,FarmPopupAnchor} from './ui/FarmPopupPlacement';
import { completeFarmOrder, notifyInventoryOrder } from './ui/FarmInventory';
import { FarmingLayer } from './world/FarmingLayer';
import { FarmProcurementLayer } from './world/FarmProcurementLayer';
import { FarmOrderBoxLayer, type FarmOrderBoxEffect } from './world/FarmOrderBoxLayer';
import { FarmOrderBoxUI } from './ui/FarmOrderBox';
import {FarmDeliveryUI} from './ui/FarmDelivery';
import { CanteenShiftLayer } from './world/CanteenShiftLayer';
import { canteenShiftPlace, type CanteenStationKind } from '@cziu/shared';
import { CanteenShiftUI } from './ui/CanteenShift';
import { FarmCookLayer } from './world/FarmCookLayer';
import { FarmCookUI } from './ui/FarmCooking';
import { FARM_COOK_STATION, type FarmCookEffect } from '@cziu/shared';
import { FarmCartLayer } from './world/FarmCartLayer';
import { FarmCartUI, type FarmCartTarget } from './ui/FarmCart';
import { CampusPicnicLayer, type CampusPicnicActor } from './world/CampusPicnicLayer';
import { ClubFlowersLayer } from './world/ClubFlowersLayer';
import { CampusPicnicUI, type CampusPicnicSeat, type CampusPicnicTarget } from './ui/CampusPicnic';
import { CAMPUS_PICNIC_RULES, campusPicnicDoors, unpackState as unpackPicnicState, type CampusPicnicEffect, type ClubFlowerState } from '@cziu/shared';
import {FarmTreeMoveLayer} from './world/FarmTreeMoveLayer';
import {FarmTruffleLayer} from './world/FarmTruffleLayer';
import {FarmHarvesterLayer} from './world/FarmHarvesterLayer';
import {FarmVisitsLayer} from './world/FarmVisitsLayer';
import {FarmVisitsUI} from './ui/FarmVisits';
import {farmHarvesterDoor} from '@cziu/shared';
import {DormGardenLayer} from './world/DormGardenLayer';
import {GardenUI} from './ui/Garden';
import {FarmTruffleDigController,farmTruffleCurrent,farmTrufflePointKey} from './ui/FarmTruffle';
import {farmTruffleDoor,FARM_TRUFFLE_RULES,type FarmTruffleAnimation} from '@cziu/shared';
import {farmMagmaBedKey} from './ui/FarmMagmaBed';
import { FarmDecorationsLayer } from './world/FarmDecorationsLayer';
import {farmDecorationFromItem,farmFloorFromItem,farmIsHatItem} from '@cziu/shared';
import { FarmFacilitiesLayer } from './world/FarmFacilitiesLayer';
import { FarmPaddyLayer } from './world/FarmPaddyLayer';
import { FarmGardenLayer } from './world/FarmGardenLayer';
import { FarmGiantsLayer } from './world/FarmGiantsLayer';
import {farmGiantCenter,farmGiantDistance,type FarmGiantView} from '@cziu/shared';
import { FARM_MILL } from '@cziu/shared';
import { FarmOrchardLayer } from './world/FarmOrchardLayer';
import {FarmWoodlandLayer} from './world/FarmWoodlandLayer';
import {CampusTapperLayer} from './world/CampusTapperLayer';
import {CampusTappersUI} from './ui/CampusTappers';
import {FARM_WOODLAND_RULES,type ForestryTapperEffect,type ForestryTapperAnimation,type FarmWoodAnimation} from '@cziu/shared';
import { farmLiveTrellis, farmSceneRoute, farmSceneBlocker, farmIsMachine, farmIsResourceFacility, farmPotCellValid, farmTeaCellValid } from '@cziu/shared';
import { FarmSharingLayer } from './world/FarmSharingLayer';
import { farmEffectSound, type FarmSound } from './audio/FarmSound';
import { FarmSharingUI } from './ui/FarmSharing';
import { FARM_SHARE_RULES, FARM_SHARE_STATIONS, installFarmSharing, farmShareSlotPoint, type FarmShareStationId } from '@cziu/shared';
import { farmTreeCellValid } from '@cziu/shared';
import { FarmGreenhouseLayer } from './world/FarmGreenhouseLayer';
import { FARM_RESTORATION_BENCH, farmRestorationPoint, type FarmRestorationTarget } from '@cziu/shared';
import { ForestryLayer } from './world/ForestryLayer';
import { FORESTRY_RULES, FORESTRY_VIEW_RANGE, type CampusTree, type ForestryTreeState, type ForestryMessage, type ForestryAnimation } from '@cziu/shared';
import { FishingUI } from './ui/Fishing';
import { CatchBanner } from './ui/CatchBanner';
import { resumePosition, savePosition } from './rendering/pageSession';
import { FishingLayer } from './world/FishingLayer';
import { GuoziBand } from './world/GuoziBand';
import { BandUI } from './ui/Band';
import { BAND_RULES, type BandState } from '@cziu/shared';
import { WonderUI, type WTarget } from './ui/Wonders';
import { Tasks } from './ui/Tasks';
import { wonderSheet } from './art/wonders';
import {
  CLASSES,
  RUN_SPEED,
  WALK_SPEED,
  RIDE_SPEED,
  RIDE_SPRINT,
  RIDE_POSE,
  PLAYER_RADIUS,
  ACTIONS,
  moveWithCollision,
  Navigator,
  packState,
  seasonOf,
  type Season,
  type CampusDoor,
  type CampusLabel,
  type CampusProp,
  type CampusStructure,
  type Peer,
  type World,
  Interiors,
  type Blocker,
  type InteriorDoor,
  type InteriorStair,
  type InteriorsData,
  type Level,
  ANIMAL_GROUND,
  COATS,
  DUO_ACTS,
  STATION,
  SHOPS,
  shopsAt,
  counterShopAt,
  type AnimalRec,
  type Quest,
  type BikeState,
  BIKE_RULES,
  type RelationSpot,
  REL_NAME,
} from '@cziu/shared';
import { Hud, byId } from './hud';
import { closePanels, panelBack } from './ui/Panels';
import { Joystick } from './joystick';
import { PX_PER_M } from './art/ground';
import { HEIGHT_SCALE, roofAtM } from './art/buildings';
import { CHAR_H, CHAR_W, DIRS, SHEET_FRAMES, frameIndex, rideFrame } from './art/character';
import { AVATARS, avatarOf, buildAvatarSheet, lookOf } from './art/avatars';
import { Wardrobe } from './ui/Wardrobe';
import { NetClient } from './net/NetClient';
import { assetJson } from './net/assets';
import { Avatar, PEDAL_M, RemotePlayers, rideTexture, fishingTexture, type FarmPose } from './world/Avatars';
import { farmActionDuration, farmImpactPoints } from './art/farmPose';
import { Social } from './ui/Social';
import { NetworkNotice } from './ui/NetworkNotice';
import { GroundLayer } from './world/GroundLayer';
import { NavigationTrail } from './world/NavigationTrail';
import { BuildingLayer } from './world/BuildingLayer';
import { BuildingPicker } from './world/BuildingPicker';
import { PropLayer, type Bike } from './world/PropLayer';
import { PlantLayer } from './world/PlantLayer';
import { ShadowLayer, type CasterQuery } from './world/ShadowLayer';
import { Leaves } from './world/Leaves';
import { StructureLayer } from './world/StructureLayer';
import { ClubDisplays } from './world/ClubDisplays';
import { liftPx } from './world/elevation';
import { LIE_DEPTH, UPPER_BUNK, bunkNear, seatNear, seatsOf, type Seat } from './world/Seats';
import { WaterFx } from './world/WaterFx';
import { NpcLayer } from './world/NpcLayer';
import { DayNight } from './world/DayNight';
import { Swans } from './world/Swans';
import { WeatherFx } from './world/WeatherFx';
import { Clock } from './world/Clock';
import { npcLine, npcNeeds } from './world/npcLines';
import { RegimeBar } from './ui/RegimeBar';
import { Passport } from './ui/Passport';
import { PlantEditor } from './ui/PlantEditor';
import { MapUI } from './ui/MapUI';
import { Minimap } from './ui/Minimap';
import { StallUI } from './ui/Stalls';
import { Semester, type MystHere, type SpotHere } from './ui/Semester';
import { Guards } from './world/Guards';
import { Glints } from './world/Glints';
import type { MapMark } from './ui/mapText';
import { Card, note, para, row, type CardAction } from './ui/Card';
import { LapTimer, signpostLines, skipStone, takePhoto, todayDish, vend, waterAhead } from './world/Fun';
import { Account } from './ui/Account';
import { Feedback } from './ui/Feedback';
import { Book, stats } from './ui/Book';
import { Sound } from './audio/Sound';
import { InteriorLayer } from './world/InteriorLayer';
import { ExteriorStairs } from './world/ExteriorStairs';
import { AnimalLayer } from './world/AnimalLayer';
import { ANIMAL_FRAMES, ANIMAL_H, ANIMAL_W, buildAnimalSheet } from './art/animals';
import { characterTexture } from './world/Avatars';
import { Play } from './ui/Play';
import { Pets } from './ui/Pets';
import { btn, flash } from './ui/Sheet';
import { cullToView } from './rendering/viewCull';
import { statics } from './rendering/staticSet';

/** World camera stays between 1× and 4×, like jlu.online; the large map has its own overview zoom. */
const ZOOMS = [1, 2, 3, 4];
const isLakeWake = (d: CloseUpDef) => d.kind === 'scene' && d.scene === 'swans';
/** where a hand holding a torch is drawn, from the feet (m; the sprite is 1 × 1.75 m, -y is up the screen) */
const HAND: Record<Facing, { x: number; y: number }> = { right: { x: .36, y: -.7 }, left: { x: -.36, y: -.7 }, down: { x: -.3, y: -.6 }, up: { x: .32, y: -1.02 } };
/** panels besides sheets and pop-ups that hold the player still while open */
const OVERLAY_IDS = ['login', 'feedback', 'pass-panel', 'hud-help'];

/** Label colours by buildings.yaml category (warm Stardew palette; map legend reuses them). */
const CATEGORY_COLOR: Record<string, string> = {
  teach: '#d6ecff', lab: '#cff5e8', library: '#dfe6ff', admin: '#fff3d6', dorm: '#ffe0b8', dining: '#fff0a8',
  sport: '#d8f7c8', shop: '#ffd8e6', service: '#efe0ff', landscape: '#f2ffd8', gate: '#ffffff', bridge: '#fff0d0',
  utility: '#e8e2d8',
};
/** Minimum camera zoom (device px per world px) at which each label kind shows. */
const LABEL_MIN_ZOOM: Record<string, number> = { gate: 0.1, building: 0.2, landmark: 0.9, bridge: 1.5, utility: 2.5 };
/** Keys 1–9: spawn ids or label ids. */
const TELEPORTS = ['south_gate', 'north_gate', 'library', 'jxl_c', 'canteen1', 'gym', 'stadium', 'gyhlw', 'swan_lake'];
const CLASS_NAME = Object.fromEntries(CLASSES.map((c) => [c.id, c.name]));

type Facing = 'down' | 'up' | 'left' | 'right';

type FarmTapTarget = {kind:'farm-cart';action:FarmCartTarget;c:number;r:number}|{kind:'tree-move'|'planter-move'|'mushroom-place'|'magma-place'|'sapling-place'|'harvester-place'|'harvester-bag'|'truffle-place'|'truffle-pig'|'truffle-spot';c:number;r:number}|{kind:'decoration';c:number;r:number;dir:number}|{kind:'facility'|'device'|'tree'|'tea'|'pot'|'trellis';c:number;r:number}|{kind:'wood'|'wood-tapper'|'visit-footprint';id:string;c:number;r:number}|{kind:'repair';target:FarmRestorationTarget};
type FarmTap = {target:FarmTapTarget;key:string;pointer:number;x:number;y:number;at:number;acct:number;owner:number;space:string;item:string|null;tool:FarmTool|null};

const CATEGORY_NAME: Record<string, string> = {
  teach: '教学', lab: '实训', library: '图书馆', admin: '行政', dorm: '宿舍', dining: '餐饮', sport: '运动',
  shop: '商业', service: '服务', landscape: '景观', gate: '校门', bridge: '桥', utility: '设施',
};

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** Labels you can sit down at from their card (看台 / 亲水平台 / 下沉广场的台阶 …). */
const SIT_SPOTS = new Set(['stand', 'waterfront', 'sunken_plaza', 'plaza_small', 'linnei', 'art_corridor']);

/** What E / Space / the prompt button would do right now. */
type Target =
  | { k:'sports';name:string;match:boolean }
  | { k: 'band' }
  | { k: 'dismount' }
  | { k: 'getup' }
  | { k: 'npc'; npc: NonNullable<ReturnType<NpcLayer['nearest']>> }
  | { k: 'board'; s: CampusStructure }
  | { k: 'vending'; s: CampusStructure }
  | { k: 'bench'; p: CampusProp }
  | { k: 'seat'; s: Seat }
  | { k: 'bunk-up'; s: Seat }
  | { k: 'search'; sp: SpotHere }
  | { k: 'myst'; q: MystHere }
  | { k: 'bike'; b: Bike }
  | { k:'delivery-tricycle' }
  | { k: 'bike-board'; b: Bike }
  | { k: 'sign'; p: CampusProp }
  | { k: 'label'; l: CampusLabel }
  | { k: 'skip' }
  | { k: 'fish' }
  | { k: 'fishing-shop' }
  | { k: 'farm-work'; shop: FarmWork }
  | { k: 'farm-mill' }
  | { k: 'farm-garden'; kind:'pot'|'tea';c:number;r:number }
  | { k:'farm-giant'; id:string }
  | { k: 'farm-gate' }
  | { k: 'farm-sign' }
  | { k: 'farm-water' }
  | { k:'farm-decoration';c:number;r:number }
  | { k:'farm-facility';c:number;r:number }
  | { k:'farm-tree';c:number;r:number }
  | { k:'farm-wood';id:string }
  | { k:'farm-device';c:number;r:number }
  | { k:'campus-tree';tree:CampusTree }
  | { k:'greenhouse-door';enter:boolean }
  | { k:'greenhouse-water' }
  | { k:'greenhouse-repair';target:FarmRestorationTarget }
  | { k: 'farm-delivery'; place:string }
  | { k:'canteen-shift';kind:CanteenStationKind;index:number }
  | { k:'farm-cart';kind:FarmCartTarget }
  | { k:'campus-picnic';t:CampusPicnicTarget }
  | { k:'farm-share';station:FarmShareStationId;slot:number }
  | { k: 'fishing-gather'; node: string; name: string }
  | { k: 'enter'; b: string; door: InteriorDoor }
  | { k: 'exit'; door: InteriorDoor }
  | { k: 'climb'; up: boolean; st: InteriorStair }
  | { k: 'lift'; st: InteriorStair }
  | { k: 'exterior-stair'; b: string; st: InteriorStair }
  | { k: 'room'; name: string; type: string }
  | { k: 'animal'; a: AnimalRec }
  | { k: 'station' }
  | { k: 'wonder'; t: WTarget }
  | { k: 'stall'; id: string; name: string | null }
  | { k: 'quest'; q: Quest; text: string };

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** How hard the wind blows for the trees and leaves (0 calm … ~1.2 storm). */
function windOf(w: { kind: string; intensity: number }): number {
  const base: Record<string, number> = { clear: 0.45, cloudy: 0.6, fog: 0.2, rain: 0.75, storm: 1.2, snow: 0.45 };
  return (base[w.kind] ?? 0.45) * (w.kind === 'rain' || w.kind === 'storm' ? 0.7 + 0.3 * w.intensity : 1);
}

/** How much sun gets through (shadow strength 0 … 1). */
function sunThrough(w: { kind: string; intensity: number }): number {
  switch (w.kind) {
    case 'cloudy': return 1 - 0.6 * w.intensity;
    case 'rain': return 0.3 - 0.15 * w.intensity;
    case 'storm': return 0.1;
    case 'fog': return 0.2;
    case 'snow': return 0.35;
    default: return 1;
  }
}

export class WorldScene extends Phaser.Scene {
  private world!: World;
  private dpr = 1;
  private hud!: Hud;
  private joystick: Joystick | null = null;
  private keys!: Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'shift', Phaser.Input.Keyboard.Key>;
  private player!: Phaser.GameObjects.Image;
  private me!: Avatar;
  private net!: NetClient;
  private remotes!: RemotePlayers;
  private social!: Social;
  private look = 0;
  /** drawn over everything while a building hides the player */
  private ghost!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Ellipse;
  private ground!: GroundLayer;
  private map!: MapUI;
  private props!: PropLayer;
  private structures!: StructureLayer;
  private guoziBand!: GuoziBand;
  private bandUI!: BandUI;
  private dormRooms!: DormRoomsUI;
  private bandState: BandState | null = null;
  private clubDisplays!: ClubDisplays;
  /** 社团鲜花 (S06): the vases at the club booths, the latest state, and this player's gift waiting for its reply. */
  private clubFlowersLayer!: ClubFlowersLayer;
  private clubFlowerState: ClubFlowerState | null = null;
  private clubFlowerRid: string | null = null;
  private water!: WaterFx;
  private npcs!: NpcLayer;
  private dayNight!: DayNight;
  private swans!: Swans;
  private weather!: WeatherFx;
  private readonly clock = new Clock();
  private regime!: RegimeBar;
  private passport!: Passport;
  /** the NPC within talking distance, if any (wins over buildings for E) */
  private nearNpc: ReturnType<NpcLayer['nearest']> = null;
  private plants!: PlantLayer;
  private shadows!: ShadowLayer;
  private leaves!: Leaves;
  /** street lamps (metres), for their shadows */
  private lamps: { x: number; y: number }[] = [];
  private editor!: PlantEditor;
  private navigator: Navigator | null = null;
  private route: { pts: [number, number][]; name: string; gfx: Phaser.GameObjects.Graphics; trail: NavigationTrail } | null = null;
  private buildings!: BuildingLayer;
  private labels: { text: Phaser.GameObjects.Text; label: CampusLabel }[] = [];
  private pos = { x: 0, y: 0 };
  private facing: Facing = 'down';
  private walked = 0; // metres, drives the walk cycle
  private zoomIdx = 1;
  private pinchStart: { dist: number; idx: number } | null = null;
  private hudTimer = 0;
  /** what E / the prompt button would open right now */
  private nearby: CampusLabel | null = null;
  /** the entrance the player stands at (its building is `nearby`) */
  private nearDoor: CampusDoor | null = null;
  /** Scripted input for automated tests: overrides keys/joystick while set. */
  private scripted: { x: number; y: number; run: boolean } | null = null;
  private card!: Card;
  private target: Target | null = null;
  /** label id → intro pages (campus/intros.json, then the server's edits) */
  private intros: Record<string, string[]> = {};
  /** the shared bike being ridden */
  private riding: Bike | null = null;
  private ridingSince = 0;
  private passenger = false;
  private passengerState = 0;
  private networkNotice!: NetworkNotice;
  private pedal = 0;
  /** sitting on a bench / step: where the player stood (they get up there) and how far the seat lifts the sprite */
  private seat: { stand: { x: number; y: number }; lift: number; back?: boolean; t?: string; lie?: boolean } | null = null;
  /** click-to-walk (策划案 §3.3): the route being followed, the next corner, stuck detection */
  private autoWalk: { pts: [number, number][]; k: number; marker: Phaser.GameObjects.Graphics; lastX: number; lastY: number; still: number } | null = null;
  private downAt: { x: number; y: number; t: number; pointer:number } | null = null;
  private laps!: LapTimer;
  private sports!: SportsExperience;
  private skipping = false;
  private account!: Account;
  private book!: Book;
  private audio!: Sound;
  private season: Season = 'autumn';
  /** footfalls counted so far (a sound on every other walk frame) */
  private steps = 0;
  private feedback!: Feedback;
  /** V2: the enterable buildings, the floor being drawn, where the player is (null = outdoors) */
  private interiors: Interiors | null = null;
  private interior: InteriorLayer | null = null;
  private level: Level | null = null;
  /** seconds spent pushing into a door (walking into it enters / leaves, like pressing E) */
  private pushDoor = 0;
  /** no second climb before this time (ms): the arrival is beside the other flight's foot */
  private climbAt = 0;
  /** 第八批: campus animals, the player's own numbers / bag / errands / relationships, the animal pages */
  private animals!: AnimalLayer;
  private play!: Play;
  private pets!: Pets;
  /** 第九批 「常信奇妙学期」 */
  private sem!: Semester;
  private fishing!: FishingUI;
  private catchBanner!: CatchBanner;
  private fishingLayer!: FishingLayer;
  private farmWorksLayer!: FarmWorksLayer;
  private farmWorksUI!: FarmWorksUI;
  private farmingUI!: FarmingUI;
  private farmProcurement!: FarmProcurementLayer;
  private canteenShiftLayer!: CanteenShiftLayer;
  private canteenShiftUI!: CanteenShiftUI;
  private farmOrderBoxLayer!: FarmOrderBoxLayer;
  private farmOrderBoxUI!: FarmOrderBoxUI;
  private farmDeliveryUI!:FarmDeliveryUI;
  private farmCookLayer!: FarmCookLayer;
  private farmCookUI!: FarmCookUI;
  private farmCartLayer!: FarmCartLayer;
  private farmCartPeerLayer!:FarmCartLayer;
  private farmCartPeerState:import('@cziu/shared').FarmCartPeerMessage|null=null;
  private farmCartPeerSentAt=0;
  private farmCartPeerWasVisible=false;
  private farmCartPeerUnload=-1;
  private farmCartUI!: FarmCartUI;
  private campusPicnicLayer!: CampusPicnicLayer;
  private campusPicnicUI!: CampusPicnicUI;
  private picnicDoors: { x: number; y: number }[] | null = null;
  /** 野餐垫: this player's bend over the mat, and the bends of others nearby (by player id), timed by the scene. */
  private picnicPose: { tool: 'seed' | 'harvest'; dir: number; at: number; x: number; y: number } | null = null;
  /** The mat this player sits on, if any. */
  private picnicSeat: string | null = null;
  private readonly picnicRemotePoses = new Map<number, { tool: 'seed' | 'harvest'; dir: number; at: number; x: number; y: number }>();
  private farmFacilities!: FarmFacilitiesLayer;
  private farmDecorations!:FarmDecorationsLayer;
  private farmTreeMove!:FarmTreeMoveLayer;
  private farmTruffle!:FarmTruffleLayer;
  private farmHarvester!:FarmHarvesterLayer;
  private farmVisitsLayer!:FarmVisitsLayer;
  private farmVisitsUI!:FarmVisitsUI;
  private dormGarden!:DormGardenLayer;
  private gardenUI!:GardenUI;
  private truffleDig!:FarmTruffleDigController;
  private trufflePose:{duration:number;dir:number;at:number}|null=null;
  private farmPaddy!: FarmPaddyLayer;
  private farmGarden!: FarmGardenLayer;
  private farmGiants!: FarmGiantsLayer;
  private giantHold:{toolGrade:number;toolRevision:number;id:string;owner:number;acct:number;dir:number;source:number|'keyboard'}|null=null;
  private lastGiantRelease=0;
  private farmCollision:Blocker|null=null;
  private farmGreenhouse!: FarmGreenhouseLayer;
  private farmingLayer!: FarmingLayer;
  private farmEntrance!:FarmEntranceLayer;
  private farmStarterGift!:FarmStarterGift;
  private farmSignWalking:{context:string;until:number}|null=null;
  private farmCreditsContext:string|null=null;
  private farmEntryTap:{target:FarmEntranceTarget;pointer:number;x:number;y:number;at:number;key:string}|null=null;
  private farmPointer: {c:number;r:number;dir:number} | null = null;
  private farmContinuous!:FarmContinuousInput;
  private farmTap:FarmTap|null=null;
  private farmWasActive = false;
  private farmPositionPending = false;
  private farmNavigation:{x:number;y:number;name:string;until:number}|null=null;
  private millWalkingUntil=0;
  private farmAction:{durationScale?:number;tool:FarmTool;dir:number;grade:number;at:number;item?:string;bareHands?:boolean}|null=null;
  private forestryLayer!:ForestryLayer;
  private farmOrchard!:FarmOrchardLayer;
  private farmWoodland!:FarmWoodlandLayer;
  private campusTapperLayer!:CampusTapperLayer;
  private campusTappers!:CampusTappersUI;
  private campusTap:{tree:CampusTree;key:string;kind:'tree'|'tapper';pointer:number;x:number;y:number;at:number;acct:number;line:number}|null=null;
  private campusTapperAction:{tool:'seed'|'harvest';dir:number;at:number;item:string}|null=null;
  private readonly campusTapperEvents=new Set<string>();
  private farmSharingLayer!:FarmSharingLayer;
  private farmSharingUI!:FarmSharingUI;
  private forestryTarget:CampusTree|null=null;
  private forestryState:ForestryTreeState|null=null;
  private forestryPending:{rid:string;acct:number;tree:CampusTree;op:'inspect'|'chop';at:number}|null=null;
  private forestryWork:{tree:CampusTree;nextAt:number}|null=null;
  private forestryAction:{durationScale?:number;at:number;dir:number;grade:number;x:number;y:number}|null=null;
  private forestryCheckAt=0;
  private forestryInspectAt=0;
  private forestryAccount:number|null=null;
  private forestryAllowed=false;
  private forestryGeneration=0;
  private forestrySentAt=-Infinity;
  private forestryTimers=new Set<Phaser.Time.TimerEvent>();
  private remoteForestryPending=new Map<number,{message:ForestryAnimation&{tool?:'axe'|'scythe'|'harvest'};receivedAt:number}>();
  private remoteForestryEvents=new Set<string>();
  private remoteForestryTimers=new Map<number,Phaser.Time.TimerEvent>();
  private remoteForestryVisible=false;
  private farmHoldAt=0;
  private farmInputSource:number|'keyboard'|null=null;
  private greenhouseRequestedAt=0;
  private greenhouseWalkingUntil=0;
  private refillWalkingUntil=0;
  private pendingRefill:{acct:number;owner:number;space:string;water:number;until:number}|null=null;
  private refillPose:{at:number;x:number;y:number;dir:number}|null=null;
  private fishingWater: { x: number; y: number } | null = null;
  private fishingScanAt = 0;
  private pageSaveAt = 0;
  /** 七不思议 */
  private wonder!: WonderUI;
  private tasks!: Tasks;
  private exteriorStairs: ExteriorStairs | null = null;
  private stalls!: StallUI;
  private storyDialogue!: StoryDialogue;
  private closeup!: CloseUp;
  private lighting!: Lighting;
  /** where the flashlight points (eased toward the way the player faces) */
  private beamAngle = 0;
  /** where the hand holding it is, from the feet (m; eased as the player turns) */
  private torchHand = { x: 0, y: -.62 };
  private exitSignCache = new Map<string, { x: number; y: number }[]>();
  private storyContext='';
  private storyContextKey(){return JSON.stringify([this.play?.self?.acct,this.net.line,this.level?.b,this.level?.f,this.farmingUI?.view?.owner,this.farmingUI?.view?.space,this.wonder?.active]);}
  private showStory(lines:StoryLine[],done?:()=>void){this.storyContext=this.storyContextKey();this.storyDialogue.show(lines,done);}
  /** Story lines with a prop held up partway (实物特写): the lines before it, the prop(s), then the rest. */
  /** Story lines with props held up at points along them (实物特写): lines, the prop(s), more lines … */
  /** the story on screen stays even when the player is moved (the ending of 《第八节课》 sends everyone home as it plays) */
  private storyPinned=false;private pinIdle=0;
  private showStoryProp(lines:StoryLine[],cue?:CloseUpCue|CloseUpCue[]|null,done?:()=>void,pin=false){
    if(pin){this.storyPinned=true;const after=done;done=()=>{this.storyPinned=false;after?.();};}
    // only props this client can show; a cue with none keeps its lines
    const list:CloseUpCue[]=[];
    for(const c of Array.isArray(cue)?cue:cue?[cue]:[]){const defs=[c.def,...(c.more??[])].filter(d=>this.closeup.supports(d)||isLakeWake(d));if(defs.length)list.push({...c,def:defs[0],more:defs.slice(1)});}
    if(!list.length){this.showStory(lines,done);return;}
    const segs=cueSegments(lines,list);
    const run=(i:number,j:number):void=>{
      const seg=segs[i];if(!seg){done?.();return;}
      if(j<0){if(seg.lines.length)this.showStory(seg.lines,()=>run(i,0));else run(i,0);return;}
      if(j<seg.defs.length){this.hold(seg.defs[j],()=>run(i,j+1));return;}
      run(i+1,-1);
    };
    run(0,-1);
  }
  private hold(def:CloseUpDef,done?:()=>void){
    // 天鹅湖的暗号 is written on the lake itself, by the real swans, where the player stands
    if(isLakeWake(def)){this.swans.spell('2004',this.pos,done);return;}
    this.storyContext=this.storyContextKey();this.closeup.show(def,done);
  }
  /** A campus conversation; reading it to the end records which follow-up comes next (no reward either way). */
  private playStory(beat:StoryBeat){const mark=this.play.self?beat.mark??[]:[];this.showStory(beat.lines,mark.length?()=>{for(const id of mark)this.net.send({t:'story',op:'mark',id});}:undefined);}
  private guards!: Guards;
  private glints!: Glints;
  /** what Space sits on (E does the rest) */
  private seatTarget: Target | null = null;
  /** the flashlight (F) */
  private lightOn = true;
  /** following someone on foot (peer id), re-routing every so often */
  private follow: { id: number; name: string; at: number } | null = null;
  /** the station volunteer's name tag (shown when close) */
  private volTag: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('world');
  }

  init(data: { world: World; dpr: number }) {
    this.world = data.world;
    this.dpr = data.dpr;
  }

  create() {
    const { world } = this;
    cullToView(this);
    this.dormRooms = new DormRoomsUI({
      current: () => this.currentDormRoom(), student: () => this.account?.self?.role === 'student',
      loggedIn: () => !!this.account?.me, online: () => !!this.net?.online,
      send: message => this.net.send(message), verify: () => this.account.toggle(true),
    });
    this.catchBanner = new CatchBanner();
    this.events.once('shutdown', () => this.catchBanner.destroy());
    blockFishingHut(world);
    installFarmWorks(world);
    installFarmProcurement(world);
    installFarmSharing(world);
    const qs = new URLSearchParams(location.search).get('season');
    const season: Season = qs === 'spring' || qs === 'summer' || qs === 'autumn' || qs === 'winter' ? qs : seasonOf(this.clock.now());
    this.season = season;
    this.ground = new GroundLayer(this, world, season);
    this.buildings = new BuildingLayer(this, world.meta.buildings);
    this.props = new PropLayer(this, world);
    this.structures = new StructureLayer(this, world);
    this.guoziBand = new GuoziBand(this, world.meta.structures ?? []);
    this.clubDisplays = new ClubDisplays(this, world.meta.structures ?? []);
    this.clubFlowersLayer = new ClubFlowersLayer(this, new Map((world.meta.structures ?? []).filter((s) => s.t === 'club_stall' && s.k).map((s) => [s.k!, { x: s.x, y: s.y }])));
    this.water = new WaterFx(this, world);
    this.fishingLayer = new FishingLayer(this, world);
    this.farmWorksLayer = new FarmWorksLayer(this);
    this.farmingLayer = new FarmingLayer(this);this.farmEntrance=new FarmEntranceLayer(this);
    this.farmProcurement = new FarmProcurementLayer(this);
    this.farmOrderBoxLayer = new FarmOrderBoxLayer(this,(kind,at)=>this.orderBoxEffect(kind,at));
    this.farmCookLayer = new FarmCookLayer(this);
    this.farmCartLayer = new FarmCartLayer(this);
    this.farmCartPeerLayer=new FarmCartLayer(this,'farm_cart_peer');
    this.campusPicnicLayer = new CampusPicnicLayer(this, Math.max(1, Math.round(this.dpr)));
    this.canteenShiftLayer = new CanteenShiftLayer(this, place => this.interiors?.get(place)?.floor(0).items ?? []);
    this.farmFacilities = new FarmFacilitiesLayer(this);
    this.farmDecorations = new FarmDecorationsLayer(this);
    this.farmTreeMove = new FarmTreeMoveLayer(this);
    this.farmTruffle=new FarmTruffleLayer(this);
    this.farmHarvester=new FarmHarvesterLayer(this);
    this.farmVisitsLayer=new FarmVisitsLayer(this);
    this.dormGarden=new DormGardenLayer(this);
    this.farmPaddy = new FarmPaddyLayer(this);
    this.farmGarden = new FarmGardenLayer(this);
    this.farmGiants = new FarmGiantsLayer(this);
    this.farmOrchard = new FarmOrchardLayer(this);
    this.farmWoodland = new FarmWoodlandLayer(this);
    this.campusTapperLayer = new CampusTapperLayer(this);
    this.farmSharingLayer = new FarmSharingLayer(this);
    this.farmGreenhouse = new FarmGreenhouseLayer(this);
    this.forestryLayer = new ForestryLayer(this);
    this.npcs = new NpcLayer(this, world);
    void this.npcs.load(`${import.meta.env.BASE_URL}campus/npc.json`).catch(() => note('校园人物暂时未载入', '网络恢复后刷新页面可重试'));
    this.dayNight = new DayNight(this, world);
    this.swans = new Swans(this, world);
    this.weather = new WeatherFx(this, Math.max(1, Math.round(this.dpr)));
    this.regime = new RegimeBar();
    this.passport = new Passport(world.meta.labels);
    // ?season=spring|summer|autumn|winter previews another season (screenshots); otherwise the Beijing calendar
    this.plants = new PlantLayer(this, world, () => this.reblock(), season);
    this.plants.onShow = (image) => this.dayNight.tintOne(image);
    statics(this).onEnter = (image) => this.dayNight.tintOne(image);
    this.animals = new AnimalLayer(this, Math.max(1, Math.round(this.dpr)));
    // the animals walk on what stands still (the same for every client): wait for the plants
    void this.plants.load(`${import.meta.env.BASE_URL}campus/plants.json`).then(() => this.animalGround());
    void this.loadAnimals();
    this.shadows = new ShadowLayer(this);
    this.leaves = new Leaves(this);
    this.lamps = (world.meta.props ?? []).filter((p) => p.t === 'lamp').map((p) => ({ x: p.x, y: p.y }));
    this.editor = new PlantEditor(this, this.plants, () => (this.navigator = null));
    this.map = new MapUI(world, this.ground.overviewCanvas, {
      teleport: (x, y) => this.teleport(x, y),
      navigate: (x, y, name) => this.startNav(x, y, name),
    });
    this.map.bind({
      canOpen: () => { if (this.wonder?.active) { note('这里的地图是空白的', '任务中不能打开地图'); return false; } return true; },
      player: () => this.pos, facing: () => this.facingVec(), marks: () => this.mapMarks(), route: () => this.route?.pts ?? null,
      intro: (id) => this.intros[id]?.[0],
    });
    this.minimap = new Minimap(this.ground.overviewCanvas, world.meta.labels, () => this.map.open(this.pos), this.ground.overviewCanvas.width / world.widthM);

    this.makePlayerTextures();
    this.shadow = this.add.ellipse(0, 0, 13, 5, 0x1a1410, 0.32).setDepth(9);
    this.player = this.add.image(0, 0, 'player', 0).setOrigin(0.5, 1).setDepth(10);
    this.ghost = this.add.image(0, 0, 'player', 0).setOrigin(0.5, 1).setDepth(1e6 - 1).setTintFill(0xfff4d6).setAlpha(0.55).setVisible(false);
    this.me = new Avatar(this, this.player, Math.max(1, Math.round(this.dpr)), '#ffe9a8');
    this.me.setLook(characterTexture(this,this.look));
    this.me.setName(storedName() ?? '我');
    this.setupNet();

    // building names float above the roof right under them (not the footprint's centroid: 用户 11-03 — 10/11 号公寓
    // and 教学楼A幢 were labelled on the wrong block)
    for (const label of world.meta.labels) {
      const roof = label.kind === 'building' ? roofAtM(world.meta.buildings, label.x, label.y) : null;
      const over = roof === null ? this.structures.topNear(label.x, label.y) : null;
      const ly = roof !== null ? (label.y - roof * HEIGHT_SCALE) * PX_PER_M - 10 : over !== null ? over - 14 : label.y * PX_PER_M;
      const text = this.add
        .text(label.x * PX_PER_M, ly, label.name, {
          fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif",
          fontSize: `${(label.kind === 'building' || label.kind === 'gate' ? 24 : 12) * Math.max(1, Math.round(this.dpr))}px`,
          color: CATEGORY_COLOR[label.category] ?? '#ffffff',
          stroke: '#3e2512',
          strokeThickness: 4 * Math.max(1, Math.round(this.dpr)),
          shadow: { offsetX: 0, offsetY: 2 * Math.max(1, Math.round(this.dpr)), color: '#2a1708', fill: true, stroke: true, blur: 0 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(1e6);
      this.labels.push({ text, label });
    }

    const params = new URLSearchParams(location.search);
    const start = this.resolveTarget(params.get('at') ?? 'south_gate') ?? world.meta.spawns[0];
    const resumed = params.has('at') ? null : resumePosition();
    const restore = resumed && resumed.x >= 0 && resumed.y >= 0 && resumed.x < world.widthM && resumed.y < world.heightM ? resumed : start;
    this.teleport(restore.x, restore.y);
    if (params.get('debug') === '1') this.ground.collision.setVisible(true);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, world.widthM * PX_PER_M, world.heightM * PX_PER_M);
    cam.startFollow(this.player, true, 0.2, 0.2, 0, 8);
    cam.setRoundPixels(true);
    this.fitZoom();
    if (params.get('zoom')) this.setZoom(Number(params.get('zoom')));
    this.scale.on('resize', () => this.fitZoom());

    this.card = new Card();
    this.audio = new Sound();
    this.farmWorksUI = new FarmWorksUI(this.card, (cue, grade) => this.audio.farmTools(cue, grade));
    this.sports = new SportsExperience(this,{
      pos:()=>this.pos,id:()=>this.net?.me?.id??0,online:()=>!!this.net?.online,
      outside:()=>!this.level&&!this.farmingUI?.active&&!this.wonder?.active,
      available:()=>!this.level&&!this.farmingUI?.active&&!this.riding&&!this.wonder?.active&&!this.frozen()&&!this.social?.typing,
      facing:()=>this.facingVec(),send:m=>this.net.send(m),
      stop:()=>{this.stopAutoWalk();this.clearNav();this.follow=null;this.fishing?.cancel();if(this.me.sitting)this.getUp();this.card.hide();},
      peer:id=>{const p=this.remotes.where(id);return p?{x:p.x/PX_PER_M,y:p.y/PX_PER_M}:null;},
      pose:(id,pose)=>{if(id===this.net?.me?.id)this.me.sportsPose=pose;else this.remotes.setSportsPose(id,pose);},
      sound:(kind,distance)=>this.audio.sports(kind,distance),
      camera:(target,zoom)=>{this.setZoom(zoom);this.cameras.main.startFollow(target??this.player,true,.2,.2,0,target?0:8);},
      face:(dx,dy)=>this.setFacing(Math.abs(dx)>Math.abs(dy)?dx<0?'left':'right':dy<0?'up':'down'),
    });
    this.card.onShow = () => this.audio.play('card');
    this.laps = new LapTimer(world);
    this.account = new Account({ current: () => this.look, wear: look => this.wearLook(look) });
    this.bandUI = new BandUI(this.account, (x, y, name) => this.startNav(x, y, name));
    this.account.viewCard = () => { if (this.net.me) this.showPlayerCard(this.net.me); };
    this.feedback = new Feedback(() => this.pos, this.account);
    byId('more-help').addEventListener('click', () => { byId('more-panel').hidden = true; this.hud.toggleHelp(); });
    stats.add('visits');
    void this.loadIntros();
    void this.loadInteriors();
    this.setupInput();
    byId('prompt').addEventListener('click', () => this.interact());
    this.hud = new Hud(world.meta.attribution);
    this.play = new Play({
      world, account: this.account, card: this.card, audio: this.audio,
      send: (m) => { if (m.t === 'use' && m.item === 'wonders_ticket') this.wonder.expectTicketUse(); this.net.send(m); },
      pos: () => ({ x: this.pos.x, y: this.pos.y, b: this.level?.b ?? null }),
      navigate: (x, y, name) => this.startNav(x, y, name),
      follow: (id, name) => this.setFollow(id, name),
      following: () => this.follow?.id ?? null,
      myId: () => this.net.me?.id ?? 0,
      online:()=>this.net?.online??false,
      inventoryContext:()=>[this.play?.self?.acct,this.net?.line,this.level?.b,this.level?.f,this.farmingUI?.view?.owner,this.farmingUI?.view?.space].join(':'),
    });
    this.pets = new Pets({
      account: this.account, play: this.play, card: this.card, audio: this.audio, layer: this.animals,
      send: (m) => this.net.send(m),
      photo: (name) => { this.audio.play('photo'); stats.add('photos'); takePhoto(this, name); },
      openBestiary: () => this.book.show('动物图鉴'),
      pos: () => this.pos,
    });
    this.animals.onSound = (k) => this.audio.play(k);
    this.storyDialogue=new StoryDialogue(()=>{this.stopAutoWalk();this.input.keyboard?.resetKeys();this.farmingUI?.cancel();this.clearForestry();});
    this.events.once('shutdown',()=>this.storyDialogue.destroy());
    this.closeup=new CloseUp({volume:()=>this.audio.volume('sfx'),onOpen:()=>{this.stopAutoWalk();this.input.keyboard?.resetKeys();this.farmingUI?.cancel();this.clearForestry();}});
    this.events.once('shutdown',()=>this.closeup.destroy());
    this.stalls = new StallUI({
      card: this.card, send: (m) => this.net.send(m), acct: () => this.play.self?.acct ?? null, login: () => this.account.toggle(true),
      role: () => this.play.role, studentPending: () => !!this.play.self?.pending,
      spots: new Map((world.meta.structures ?? []).filter((s) => s.t === 'club_stall').map((s) => [s.k!, { x: s.x, y: s.y }])),
      flowers: () => this.clubFlowerState, bag: () => this.play.self?.bag ?? {},
      talk: lines=>this.showStory(lines),
      giveFlower: (stall, item) => { const rid = crypto.randomUUID(); this.clubFlowerRid = rid; this.net.send({ t: 'clubFlowers', op: 'give', rid, stall, item }); },
    });
    this.account.clubBox = () => this.stalls.accountBox();
    this.stalls.onMine = () => { if (!byId('login').hidden) this.account.render(); };
    const lamps = (world.meta.props ?? []).filter((p) => p.t === 'lamp').map((p) => ({ x: p.x, y: p.y }));
    this.wonder = new WonderUI({
      story:(lines,cue,pin)=>this.showStoryProp(lines,cue,undefined,pin),hold:def=>this.hold(def),reading:()=>this.storyDialogue.open||this.closeup.open,lock:(spec,go)=>{this.storyContext=this.storyContextKey();this.closeup.lock(spec,go);},chalk:(prompt,go)=>{this.storyContext=this.storyContextKey();this.closeup.chalk(prompt,go);},
      openBag: () => this.play.bag.open('物品'), hunger: () => this.play.self?.hunger ?? null, syncProgress: () => { if (this.play.self) this.net.send({ t: 'explore', progress: stats.snapshot() }); },
      login: () => this.account.toggle(true), openClues: () => this.sem.journal.open('七不思议'),
      scene: this, card: this.card, send: (m) => this.net.send(m), pos: () => this.pos, level: () => this.level, myAcct: () => this.play.self?.acct ?? null, interiors: () => this.interiors, appearance: () => this.look, volume: (bus) => this.audio.volume(bus),
    });
    this.wonder.lamps = lamps;
    this.wonder.yawHint = () => { const [a, b] = this.facingVec(); return Math.atan2(b, a); };
    this.sem = new Semester({
      story:(lines,cue)=>this.showStoryProp(lines,cue),hold:def=>this.hold(def),
      world, card: this.card, audio: this.audio, send: (m) => this.net.send(m),
      self: () => this.play.self, clock: () => this.clock.now(),
      investigating: () => this.wonder.investigating,
      wondersUnlocked: () => this.wonder.unlocked,
      openWonders: () => this.wonder.open(),
      pos: () => ({ x: this.pos.x, y: this.pos.y, b: this.level?.b ?? null, f: this.level?.f ?? 0 }),
      interiors: () => this.interiors ?? null, resolve: (id) => this.resolveTarget(id),
      navigate: (x, y, name) => this.startNav(x, y, name), setBusy: (on) => { this.busy = on; },
      effect: (k) => this.toyEffect(k), seat: () => (this.me.sitting && this.seat ? this.seat.t ?? '' : null),
    });
    this.pets.stationExtra = () => [{ label: '和志愿者聊聊', run: () => this.playStory(rescueStationStory(storyContext(this.play.self))) }, ...this.sem.stationActions()];
    this.fishing = new FishingUI({
      self: () => this.play.self, login: () => this.account.toggle(true),
      pos: () => ({ ...this.pos, b: this.level?.b ?? null }),
      navigate: (x, y, name) => this.startNav(x, y, name),
      craft: () => this.sem.journal.open('合成'),
      sound: (event) => this.audio.fishing(event),
      send: (m) => {
        if (m.t === 'fishing' && m.op === 'cast') {
          this.stopAutoWalk(); this.setFollow(null);
          const water = nearFishingWater(world, this.pos.x, this.pos.y);
          if (water) {
            const dx = water.x - this.pos.x, dy = water.y - this.pos.y;
            this.facing = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up';
          }
        }
        this.net.send(m);
      },
    });
    this.farmingUI = new FarmingUI({card:this.card,self:()=>this.play.self,login:()=>this.account.toggle(true),aim:()=>this.farmAim(),
      inventory:this.play.inventory,
      chestNearby:(c,r)=>{const p=farmCellCenter(c,r);return this.net.online&&!this.level&&!this.editor.active&&Math.hypot(this.pos.x-p.x,this.pos.y-p.y)<=5;},
      deviceScreen:(c,r)=>this.farmManagedScreen(this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='harvester_hut')?farmHarvesterDoor(c,r):this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='truffle_shelter')?farmTruffleDoor(c,r):farmCellCenter(c,r),this.farmTargetBounds(c,r),this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='harvester_hut')),
      harvesterNearby:(c,r)=>{const p=farmHarvesterDoor(c,r);return this.net.online&&!this.level&&!this.editor.active&&Math.hypot(this.pos.x-p.x,this.pos.y-p.y)<=FARM_TOOL_REACH;},
      visitsNearby:()=>this.canReadFarmVisits(),openVisits:()=>{this.farmingUI.cancel();this.farmVisitsUI.show();},
      giantScreen:id=>{const g=this.farmGiants.byId(id);return g&&this.farmingUI.active&&farmGiantDistance(g,this.pos)<=5?this.farmManagedScreen(this.farmGiants.edge(g,this.pos),this.farmGiants.bounds(id)):null;},
      woodScreen:id=>{const tree=this.farmWoodland.byId(id);return tree?this.farmManagedScreen(farmCellCenter(tree.c,tree.r),this.farmWoodland.bounds(id)):null;},
      openCampusTappers:()=>{this.card.hide();this.campusTappers.openRecovery();},
      cancelTruffle:()=>this.truffleDig?.cancel(),
      cancelContinuous:()=>this.farmContinuous?.cancel(),
      moveGardenPot:pot=>this.gardenUI.beginFarmPot(pot),
      cancelGarden:()=>this.gardenUI?.cancelMove(),
      gardenRecovery:()=>this.gardenUI?.recoveryActions()??[],
      navigate:(x,y,name)=>{
        closePanels();
        if(this.farmingUI.active){this.farmNavigation={x,y,name,until:performance.now()+10_000};this.net.send({t:'farm',op:'leave',rid:crypto.randomUUID()});}
        else this.startNav(x,y,name);
      },
      openInventory:()=>this.play.bag.open('物品'),
      useItem:id=>this.net.send({t:'use',item:id}),
      goGreenhouse:()=>this.goGreenhouse(),
      goRestoration:()=>this.goRestoration(),
      stove:id=>this.farmCookUI.start(id),
      sendMill:m=>{if(this.net.online)this.net.send(m);},
      sendStats:m=>{if(this.net.online)this.net.send(m);},
      sendScarecrows:m=>{if(this.net.online)this.net.send(m);},
      scarecrowsOnline:()=>!!this.net?.online,
      scarecrowsNearby:()=>!this.farmingUI.active&&!this.level&&nearFarmWork(this.pos.x,this.pos.y)?.kind==='machines',
      statsOnline:()=>!!this.net?.online,
      millNearby:()=>this.millNearby(),
      goMill:()=>this.goMill(),
      sound:(cue,grade)=>this.audio.farmTools(cue,grade),send:m=>{
        if(!this.net.online)return note('连接恢复后才能操作菜园');
        if(m.op==='claim'&&this.play.self&&m.rid)this.farmStarterGift.expect(this.play.self.acct,m.rid);
        if(m.op==='refill')return this.requestFarmRefill();
        if(m.op.startsWith('tractor-')){this.stopAutoWalk();this.follow=null;}
        if(m.op==='start')this.farmHoldAt=performance.now();
        if(m.op==='act'||m.op==='pot-act'){
          const p=this.farmingUI.personal,grade=m.tool==='scythe'?this.farmingUI.scytheGrade:m.tool==='hoe'||m.tool==='water'||m.tool==='axe'||m.tool==='pickaxe'?p[m.tool]??0:0;
          this.farmAction={durationScale:farmToolSpeed(this.farmingUI.toolEffect(m.tool)),tool:m.tool,dir:m.dir,grade,at:performance.now(),...(m.op==='act'&&m.tool==='seed'&&m.item?{item:m.item}:{})};
        }
        if(m.op==='enter'||m.op==='leave')closePanels();
        this.net.send(m);
      }});
    this.farmContinuous=new FarmContinuousInput({key:()=>this.farmContinuousKey(),now:()=>performance.now(),within:p=>this.farmContinuousWithin(p),allowed:p=>this.farmContinuousAllowed(p),perform:p=>{this.facing=DIRS[p.dir];this.farmPointer=p;return this.farmingUI.continuousAct(p.c,p.r,p.dir);}});
    this.farmStarterGift=new FarmStarterGift({account:()=>this.play.self?.acct??null,line:()=>this.net.line,personal:()=>this.farmingUI.personal,canEnter:()=>!!this.play.self&&!this.farmingUI.active&&!this.level&&this.net.online&&Math.hypot(this.pos.x-FARM_AREA.gate.x,this.pos.y-FARM_AREA.gate.y)<=7,enter:()=>this.useFarmEntrance('gate'),revealSound:()=>this.audio.farm('cloth'),storeSound:()=>this.audio.farm('basket')});this.events.once('shutdown',()=>this.farmStarterGift.destroy());
    this.farmVisitsUI=new FarmVisitsUI({account:()=>this.play.self?.acct??null,context:()=>this.gardenContext(),online:()=>this.net.online,allowed:()=>this.canReadFarmVisits(),position:()=>this.pos,anchor:()=>this.farmManagedScreen(FARM_AREA.gate,null),send:m=>this.net.send(m)});this.events.once('shutdown',()=>this.farmVisitsUI.destroy());
    this.truffleDig=new FarmTruffleDigController({view:()=>this.farmingUI.view,state:()=>this.farmingUI.personal.truffle,account:()=>this.play.self?.acct??null,now:()=>this.farmingUI.serverNow,online:()=>this.net.online,blocked:()=>this.frozen()||this.editor.active||!!this.farmingUI.vehicle?.mounted||!!this.pinchStart||document.hidden,tool:()=>this.farmingUI.selectedItem,position:()=>this.pos,send:m=>this.net.send(m),pose:dir=>{this.trufflePose={duration:farmToolDuration(FARM_TRUFFLE_RULES.digMs,this.farmingUI.toolEffect('hoe')),dir,at:performance.now()};this.facing=DIRS[dir];},clearPose:()=>{this.trufflePose=null;}});
    this.gardenUI=new GardenUI({self:()=>this.play.self,online:()=>this.net.online,blocked:()=>this.frozen()||this.editor.active||!!this.pinchStart||document.hidden,mounted:()=>!!this.riding||!!this.farmingUI.vehicle?.mounted,room:()=>this.currentDormRoom(),level:()=>this.level,line:()=>this.net.line,position:()=>this.pos,interiors:()=>this.interiors??null,view:()=>this.farmingUI.view,screen:anchor=>this.farmManagedScreen(anchor,this.dormGarden.bounds(anchor)),send:m=>this.net.send(m),prepareMove:()=>this.farmingUI.prepareGardenMove(),effect:e=>{const location=e.location;if(location.kind==='dorm'?(this.level?.b!==location.b||this.level.f!==location.f):(!this.farmingUI.view?.mine||this.farmingUI.view.space!==location.space))return;this.dormGarden.effect(e,this.gardenContext());this.facing=DIRS[e.dir];this.audio.farmTools(e.tool==='move'||e.tool==='pick'?'harvest':e.tool,e.grade);}});
    this.events.once('shutdown',()=>this.gardenUI.destroy());
    this.play.onItemSelected=id=>this.gardenUI.selectItem(id);
    this.farmingUI.onStory=beat=>this.playStory(beat);
    this.farmWorksUI.onService=shop=>this.farmingUI.openShop(shop);
    this.play.farmPersonal=()=>this.farmingUI.personal;
    this.farmingUI.onDemo=shop=>this.farmWorksUI.demo(shop);
    this.events.once('shutdown',()=>this.farmingUI.destroy());
    this.farmSharingUI=new FarmSharingUI({self:()=>this.play.self,pos:()=>this.pos,login:()=>this.account.toggle(true),send:m=>this.net.send(m),
      screen:(x,y)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};}});
    this.events.once('shutdown',()=>this.farmSharingUI.destroy());
    this.canteenShiftUI=new CanteenShiftUI({self:()=>this.play.self,pos:()=>this.pos,login:()=>this.account.toggle(true),send:m=>this.net.send(m),job:()=>this.net.send({t:'sem',op:'job',job:'kitchen'}),
      screen:(x,y)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      effect:e=>{if(e.coins)this.audio.play('coin');else this.audio.farm(({accept:'paper',prep:'basket',unpack:'cloth',start:'paper',cut:'basket',plate:'plate',serve:'plate',wrong:'miss',finish:'plate',refund:'basket'} as const)[e.kind]);},
      chop:(dx,dy)=>{this.audio.farm('chop');this.facing=Math.abs(dy)>=Math.abs(dx)?(dy>0?'down':'up'):(dx>0?'right':'left');const a=ACTIONS.indexOf('wave');this.me.doAction(a,performance.now());this.net.send({t:'act',a});}});
    this.events.once('shutdown',()=>this.canteenShiftUI.destroy());
    this.farmOrderBoxUI=new FarmOrderBoxUI({garden:()=>this.startNav(FARM_AREA.gate.x,FARM_AREA.gate.y,'实践园'),eatFirstMeal:()=>this.net.send({t:'use',item:'farm_salad'}),self:()=>this.play.self,pos:()=>this.pos,send:m=>this.net.send(m),catalogue:place=>this.farmingUI.openOrders(place),personal:()=>this.farmingUI.personal,
      screen:(x,y)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};}});
    this.farmOrderBoxUI.onStory=beat=>this.playStory(beat);this.events.once('shutdown',()=>this.farmOrderBoxUI.destroy());
    this.farmDeliveryUI=new FarmDeliveryUI({self:()=>this.play.self,line:()=>this.net.line,pos:()=>this.pos,allowed:()=>!this.level&&!this.farmingUI.active&&!this.wonder.active&&!this.sports?.active&&!this.me.sitting&&!this.frozen(),online:()=>this.net.online,riding:()=>!!this.riding,bikes:()=>this.props.bikes,screen:(x,y)=>this.resourceScreen({x,y},Infinity),send:m=>this.net.send(m),mount:b=>this.mount(b),cargoEffect:(kind,state)=>this.farmOrderBoxLayer.cargo(kind,state,this.pos),sound:kind=>this.audio.farm(kind==='load'||kind==='unload'?'basket':'cart')});this.events.once('shutdown',()=>this.farmDeliveryUI.destroy());
    this.farmCookUI=new FarmCookUI({self:()=>this.play.self,pos:()=>this.pos,login:()=>this.account.toggle(true),send:m=>this.net.send(m),
      screen:(x,y)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      walk:(x,y)=>this.walkTo(x,y),walking:()=>!!this.autoWalk,effect:e=>this.cookEffect(e)});
    this.events.once('shutdown',()=>this.farmCookUI.destroy());
    this.farmCartUI=new FarmCartUI({view:()=>this.farmingUI.view,personal:()=>this.farmingUI.personal,serverNow:()=>this.farmingUI.serverNow,pos:()=>this.pos,
      dir:()=>({down:0,left:1,right:2,up:3} as const)[this.facing],mounted:()=>!!this.farmingUI.vehicle?.mounted,online:()=>this.net.online,blocked:()=>this.frozen()||this.editor.active||!!this.pinchStart||document.hidden||this.farmingUI.charging||!!this.farmInputSource,send:m=>this.net.send(m),
      sound:cue=>this.audio.farm(cue==='unload'?'basket':'cart')});
    this.campusPicnicUI=new CampusPicnicUI({self:()=>this.play.self,send:m=>this.net.send(m),pos:()=>this.pos,login:()=>this.account.toggle(true),
      screen:(x,y)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      facing:()=>{const [dx,dy]=this.facingVec();return {dx,dy};},world:()=>this.world,
      doors:()=>this.picnicDoors??(this.interiors?(this.picnicDoors=campusPicnicDoors(this.interiors)):[]),plants:()=>this.plants.all,
      sit:(seat,mat)=>this.sitOnMat(seat,mat),seatedOn:()=>this.me.sitting?this.picnicSeat:null,occupied:(x,y)=>{let taken=false;this.remotes.eachDrawn((X,Y)=>{if(Math.hypot(X/PX_PER_M-x,Y/PX_PER_M-y)<.45)taken=true;});return taken;}});
    this.events.once('shutdown',()=>this.campusPicnicUI.destroy());
    this.tasks = new Tasks({ meta: world.meta, self: () => this.play.self, wonder: () => this.wonder.v, job: () => this.sem.activeJob,
      openWonders: () => this.wonder.open(),
      open: task => {
        if (task.id === 'wonders') this.wonder.open();
        else if (task.id.startsWith('farm-order:')) this.farmingUI.openOrders();
        else if (task.id.startsWith('canteen-shift:')) { this.tasks.panel.close(); this.canteenShiftUI.openStatus(); }
        else if (task.kind === 'daily') this.play.bag.open('跑腿');
        else this.sem.journal.open(task.id.startsWith('myst:') ? '七不思议' : task.id.startsWith('craft:') || task.id === 'donate' ? '合成' : task.kind === 'job' ? '今天' : '学期');
      },
      navigate: (id, point) => { const at = point ?? (id ? this.resolveTarget(id) : null); if (at) this.startNav(at.x, at.y, id ? world.meta.labels.find(l => l.id === id)?.name ?? id : '任务地点'); },
    });
    stats.onSave = progress => { if (!this.farmingUI?.active&&stats.account === this.play.self?.acct) this.net.send({ t: 'explore', progress }); };
    this.campusTappers=new CampusTappersUI({self:()=>this.play.self,send:m=>this.net.send(m),online:()=>!!this.net?.online,available:()=>this.canCampusTapper(),closeBag:()=>this.play.bag.close(),screen:id=>{const t=this.campusTapperLayer.point(id);return t?this.resourceScreen(t,FARM_WOODLAND_RULES.campusReach+.4):null;},machineShopNearby:()=>!this.farmingUI.active&&!this.level&&nearFarmWork(this.pos.x,this.pos.y)?.kind==='machines',onEffect:e=>this.campusTapperEffect(e)});
    this.events.once('shutdown',()=>this.campusTappers.destroy());
    this.play.itemExtra = (id) => {
      const actions = [...this.sem.itemActions(id),...this.campusTappers.itemActions(id),...this.gardenUI.itemHint(id)];
      if (id === FISHING_ROD || id === FISHING_BAIT || FISHING_LOOT_BY_ID[id]) {
        actions.push(btn('渔事手册', () => this.fishing.open()), btn('去溪畔渔屋', () => {
          closePanels(); this.startNav(FISHING_HUT.x, FISHING_HUT.y + 2, FISHING_HUT.name);
        }));
      }
      return actions;
    };
    this.guards = new Guards(this, Math.max(1, Math.round(this.dpr)));
    this.glints = new Glints(this);
    this.lighting = new Lighting(this);
    this.events.once('shutdown', () => this.lighting.destroy());
    this.book = new Book({
      animals: () => this.pets.bestiary(),
      world, colors: CATEGORY_COLOR,
      openLabel: (l) => this.showLabelCard(l, this.nearby?.id !== l.id),
      people: () => this.npcs.people,
      passport: () => ({ got: this.passport.count, total: this.passport.total, nodes: this.passport.view() }),
      online: () => this.net.lines.reduce((a, b) => a + b, 0) || 1,
      plants: () => this.plants.counts(),
    });
    // account: stamps follow it; the live connection is told about logging in / out
    this.passport.onStamp = () => { this.audio.play('stamp'); void this.account.syncStamps(this.passport.stamps); };
    this.account.onChange = async (a) => {
      if (this.net.online) this.net.send({ t: 'auth', token: a.token && a.me ? a.token : null });
      if (a.me) {
        const merged = await a.syncStamps({ ...a.me.stamps, ...this.passport.stamps });
        if (merged) this.passport.merge(merged);
      }
    };
    this.weather.onFlash = () => this.audio.thunder();
    // 救助站的志愿者: stands at the door, the station card is hers
    const volunteerLook = lookOf({ avatar: AVATARS.findIndex((a) => a.id === 'volunteer'), colorway: 0, skin: 0 });
    const vol = this.add.image(STATION.x * PX_PER_M - 22, (STATION.y - 0.9) * PX_PER_M, characterTexture(this, volunteerLook), 0).setOrigin(0.5, 1).setDepth((STATION.y - 0.9) * PX_PER_M).setName('npc');
    const k = Math.max(1, Math.round(this.dpr));
    this.volTag = this.add.text(vol.x, vol.y - 27, '救助站志愿者', {
      fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif", fontSize: `${12 * k}px`, color: '#d8f7c8', stroke: '#2a1708', strokeThickness: 3 * k,
    }).setOrigin(0.5, 1).setDepth(1e6 - 12).setVisible(false).setScale(1 / ZOOMS[this.zoomIdx]);
    this.hud.organize();
    this.networkNotice = new NetworkNotice();
    new Wardrobe(() => this.look, (look) => { this.wearLook(look); flash('换好新形象了'); });
    this.minimap.roomName = (b, f, r) => this.roomLabel(b, f, r);
    this.exposeTestHook();
    this.game.events.emit('campus-ready');
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs, 100) / 1000;
    this.sports?.update(performance.now(),dt);
    if(this.farmCreditsContext){const credits=document.getElementById('farm-asset-credits');if(!credits||credits.hidden)this.farmCreditsContext=null;else if(this.farmCreditsContext!==this.farmSignContext()){credits.hidden=true;if(credits.contains(document.activeElement))(document.activeElement as HTMLElement).blur();this.farmCreditsContext=null;}}
    if (performance.now() >= this.pageSaveAt && !this.level && !this.wonder.active && !this.farmingUI?.active) {
      this.pageSaveAt = performance.now() + 3000;
      savePosition(this.pos.x, this.pos.y, this.game.renderer.type === Phaser.CANVAS ? 'canvas' : 'webgl');
    }
    const farmDriving=!!this.farmingUI.vehicle?.mounted&&!!this.farmingUI.view?.mine;
    if(farmDriving){this.stopAutoWalk();this.follow=null;}
    if (this.navigationDirty) {
      this.navigationDirty = false;
      if (!this.level && !this.farmingUI?.active) {
        const goal = this.navGoal, walk = this.autoWalk?.pts.at(-1);
        if (goal) this.startNav(goal.x, goal.y, goal.name);
        if (walk) this.walkTo(...walk);
      }
    }
    let input = this.readInput();
    if(input.x||input.y)this.farmingUI.closeDevice();
    if((this.refillWalkingUntil||this.farmSignWalking)&&(input.x||input.y||this.frozen()))this.stopAutoWalk();
    if(farmDriving){input.run=false;if(this.frozen()&&this.farmingUI.vehicle?.working)this.farmingUI.cancel();}
    if(this.farmingUI.charging&&this.frozen())this.farmingUI.cancel();
    if(!this.farmingUI.charging)this.farmInputSource=null;
    // 第九批 #9: while a dialog, the map or a panel is open the player stands still (the keys flip / close it)
    if (this.frozen() || this.wonder?.down || this.passenger) input = { x: 0, y: 0, run: false };
    else if (input.x !== 0 || input.y !== 0) { this.stopAutoWalk(); if (this.follow && !this.scripted) this.setFollow(null); }
    else {
      if (this.follow) this.stepFollow();
      if (this.autoWalk) input = this.followAutoWalk(dt);
    }
    // 第八批: too hungry to run
    if (input.run && this.play?.weak && !this.riding) input = { ...input, run: false };
    if ((input.x !== 0 || input.y !== 0) && this.me.sitting) this.getUp();
    const riding = this.riding;
    if (input.x !== 0 || input.y !== 0) {
      this.farmingUI.closeDevice();
      this.farmSharingUI.close();
      const speed = (farmDriving ? FARM_TRACTOR.speed : riding ? (input.run ? RIDE_SPRINT : RIDE_SPEED) : (input.run ? RUN_SPEED : WALK_SPEED) * (this.wonder?.speed ?? 1)) * (this.sports?.speed??1);
      // 七不思议: in a first-person room left / right turn and up / down walk
      const fp = this.wonder?.fp.on ? this.wonder.fp.steer(input.x, input.y, dt) : null;
      if (fp && Math.abs(fp[1]) + Math.abs(fp[0]) > 0.01) this.facing = Math.abs(fp[0]) > Math.abs(fp[1]) ? (fp[0] < 0 ? 'left' : 'right') : fp[1] < 0 ? 'up' : 'down';
      const next = moveWithCollision(this.blocker(), this.pos.x, this.pos.y, (fp ? fp[0] : input.x) * speed * dt, (fp ? fp[1] : input.y) * speed * dt, PLAYER_RADIUS, !!this.level);
      const stepM = Math.hypot(next.x - this.pos.x, next.y - this.pos.y);
      this.walked += stepM;
      if (riding) { this.pedal += stepM; stats.add('rideM', stepM); } else if(!farmDriving) stats.add('walkM', stepM);
      this.pos.x = next.x;
      this.pos.y = next.y;
      this.setFacing(this.moveFacing(input.x, input.y, !!riding));
    } else this.walked = 0;
    const held=this.farmingUI.chargeTarget;
    if(held){const at=farmCellCenter(held.c,held.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)>FARM_TOOL_REACH){this.farmingUI.cancel();this.farmInputSource=null;}}
    if(this.farmTap&&!this.validFarmTap(this.farmTap))this.farmTap=null;
    if(this.campusTap&&!this.validCampusTap(this.campusTap))this.campusTap=null;
    if(this.giantHold){const hold=this.giantHold,g=this.farmGiants.byId(hold.id);if(!g||!this.farmingUI.view?.mine||this.farmingUI.view.owner!==hold.owner||this.play.self?.acct!==hold.acct||this.farmingUI.tool!=='axe'||this.farmingUI.vehicle?.mounted||farmGiantDistance(g,this.pos)>5||this.frozen()||!this.net.online||document.hidden)this.giantHold=null;}
    // walking to the top of a flight takes the stairs
    if (this.level && (input.x !== 0 || input.y !== 0)) {
      const spot = this.interiors?.get(this.level.b)?.at(this.level.f).stairAt(this.pos.x, this.pos.y);
      if (spot && spot.t >= spot.len - 0.75) this.climb(spot.st, spot.lane === 'up');
    }
    // walking into a door goes through it (in: against the wall door; out: from the doorway outwards)
    const tg = this.target;
    const push = tg?.k === 'enter' ? -(input.x * tg.door.nx + input.y * tg.door.ny) : tg?.k === 'exit' ? input.x * tg.door.nx + input.y * tg.door.ny : 0;
    this.pushDoor = push > 0.6 && !this.card.open ? this.pushDoor + dt : 0;
    if (this.pushDoor > 0.22 && tg) {
      this.pushDoor = 0;
      if (tg.k === 'enter') this.enter(tg.b, tg.door);
      else if (tg.k === 'exit') this.exitBuilding(tg.door);
    }
    // other players after this frame's own move, so a rear rider sits on the bicycle as it is drawn now
    this.remotes.update(performance.now(), this.cameras.main.zoom);
    if (this.passenger && this.riding) {
      const driver = this.remotes.motion(this.riding.rider);
      // the drawn rear seat exactly; the camera's own follow lag softens the jump when the bicycle turns
      if (driver) { this.pos = bikePassengerAt(driver.x, driver.y, driver.state); this.passengerState = driver.state; }
      this.facing = DIRS[this.passengerState & 3];
    }
    // 4-frame cycle, one step every ~0.45 m (faster legs when running)
    const moving = this.walked > 0;
    if(moving)this.campusTappers.close();
    if (moving) this.me.stopPose();
    const dir = DIRS.indexOf(this.facing);
    this.me.rideKey = riding ? rideTexture(this, this.look, riding.v, this.passenger) : null;
    const rearLook = riding && !this.passenger ? this.remotes.rearLook(this.net.me?.id ?? -1) : null;
    this.me.rearKey = rearLook === null ? null : rideTexture(this, rearLook, riding!.v, true);
    // on the rear seat the driver's bicycle draws you; your own sprite only carries the camera and name tag
    const carried = this.passenger && !!this.riding && !!this.remotes.motion(this.riding.rider);
    const fishingPose=this.fishing.displaySession;
    this.me.fishingPose=fishingPose&&!riding&&!this.me.sportsPose?{
      key:fishingTexture(this,this.look),frame:dir*2+(fishingPose.phase==='fighting'&&fishingPose.reeling?Math.floor(performance.now()/160)%2:0),
    }:null;
    this.me.labelLift = this.passenger ? 16 : 0;
    const walkFrame = riding ? rideFrame(dir, moving ? Math.floor(this.pedal / PEDAL_M) : 0)
      : frameIndex(this.facing, moving ? Math.floor(this.walked / (input.run ? 0.55 : 0.42)) + 1 : 0);
    this.syncPlayer();
    const now = performance.now();
    this.farmingUI.update(now);
    this.updateFarmContinuous();
    if(this.millWalkingUntil){
      if(now>this.millWalkingUntil||!this.net.online||this.farmingUI.active||this.level||this.card.open)this.millWalkingUntil=0;
      else if(Math.hypot(this.pos.x-496,this.pos.y-130)<1.4&&this.millNearby()){this.millWalkingUntil=0;this.stopAutoWalk();this.farmingUI.openMill();}
      else if(!this.autoWalk)this.millWalkingUntil=0;
    }
    this.updateForestry(now,moving);
    this.campusTappers.update(now);
    this.campusTapperLayer.setTappers(this.campusTappers.tappers,this.campusTappers.stateAt||Date.now());

    const farmOn=this.farmingUI.active;
    const sharingPublic=this.sharingPublic();
    this.farmSharingUI.update(sharingPublic&&this.net.online&&!this.riding&&!this.me.sitting&&!this.sports?.active&&!this.fishing?.active&&!this.frozen(),this.net.line);
    this.campusPicnicUI.update(sharingPublic&&this.net.online&&!this.riding&&(!this.me.sitting||!!this.picnicSeat)&&!this.sports?.active&&!this.fishing?.active&&!this.frozen(),this.net.line);
    const greenhouseOn=farmOn&&this.farmingUI.view?.space==='greenhouse';
    if(this.farmWasActive!==farmOn){this.farmWasActive=farmOn;this.plants.setFarmActive(farmOn);this.applyZoom();if(!farmOn)this.farmingLayer.setView(null);}
    const farmAim=this.farmingUI.chargeTarget??this.farmPointer??this.farmAim();
    const farmPose=this.currentFarmPose(now,dir);
    this.me.setFarmPose(farmPose);
    this.campusTapperLayer.update(Date.now(),this.pos,this.canViewForestry(),this.campusTappers.heldKind,this.forestryTarget,this.campusTappers.inspection,id=>this.remoteForestryPosition(id),!farmOn?farmPose:null,this.campusTapperAction?.item);
    const publicTreeTarget=this.campusTappers.heldKind||this.forestryTarget&&this.campusTappers.tappers.some(t=>t.tree===this.forestryTarget!.id&&t.status==='active')?null:this.forestryTarget;
    this.forestryLayer.update(now,this.pos,!this.farmingUI.active?farmPose:null,publicTreeTarget,this.forestryState);
    this.updateRemoteForestry(now);
    this.farmingLayer.setVehicle(farmDriving?{...this.farmingUI.vehicle!,...this.pos,dir}:this.farmingUI.view?.mine?this.farmingUI.vehicle:null);
    this.farmingLayer.update(Date.now(),this.pos,farmOn?{...farmAim,dir:farmPose?.dir??farmAim.dir,grade:this.farmingUI.chargeGrade,effect:this.farmingUI.previewToolEffect,toolGrade:farmPose?.grade,scytheGrade:this.farmingUI.scytheGrade,tool:farmPose?.tool??this.farmingUI.tool,bareHands:this.farmAction?.bareHands,heldItem:this.farmAction?.item,device:farmPose?.refilling?null:this.farmingUI.previewDevice,scarecrowVariant:this.farmingUI.previewScarecrowVariant,attachment:farmPose?.refilling?null:this.farmingUI.previewAttachment,inspection:this.farmingUI.inspectedDevice,crop:this.farmingUI.crop,seedItem:this.farmingUI.previewSeedItem,seedSource:this.farmingUI.previewSeedSource,charging:farmPose?.charging,progress:farmPose?.progress,fertilizer:farmPose?.refilling?null:this.farmingUI.previewFertilizerKind,refilling:farmPose?.refilling}:null);
    const decorKind=this.farmingUI.previewDecoration,floorKind=this.farmingUI.previewFloor,decorAxis=this.farmingUI.gateAxis(farmAim.c,farmAim.r,farmAim.dir);
    this.farmDecorations.setInspection(this.farmingUI.inspectedDecoration);this.farmDecorations.update(this.pos,farmOn&&!this.farmingUI.vehicle?.mounted&&(decorKind||floorKind)?{...farmAim,kind:decorKind,floor:floorKind,axis:decorAxis}:null);
    const decorPoint=farmCellCenter(farmAim.c,farmAim.r);this.farmingUI.updateGatePreview(farmOn?farmAim:null,farmOn&&Math.hypot(decorPoint.x-this.pos.x,decorPoint.y-this.pos.y)<=5?this.resourceScreen(decorPoint,5):null);
    this.farmFacilities.setInspection(this.farmingUI.inspectedBee??this.farmingUI.inspectedMachine);
    this.farmFacilities.update(Date.now(),this.pos,farmOn&&this.farmingUI.previewFacility?{...farmAim,kind:this.farmingUI.previewFacility}:null);
    this.farmPaddy.update(Date.now(),this.pos,farmOn?{...farmAim,crop:this.farmingUI.crop,tool:this.farmingUI.tool}:null,this.dayNight.tint);
    this.farmGarden.setInspection(this.farmingUI.inspectedPot??this.farmingUI.inspectedTea);
    const planterMove=this.farmingUI.previewMove,planterKind=planterMove?.kind??(this.farmingUI.previewPot?'pot':this.farmingUI.previewTea?'tea':null);
    this.farmGarden.update(Date.now(),this.pos,farmOn&&planterKind?{...farmAim,kind:planterKind,move:planterMove??undefined}:null,this.dayNight.tint);
    this.farmGiants.setInspection(this.farmingUI.inspectedGiant?.id??null);this.farmGiants.update(now,this.pos);
    const movingTree=this.farmingUI.previewTreeMove;
    this.farmOrchard.setInspection(movingTree?.kind==='fruit'?{c:movingTree.fromC,r:movingTree.fromR}:this.farmingUI.inspectedTree);
    this.farmOrchard.update(Date.now(),this.pos,farmOn&&!this.farmingUI.previewTreeMove&&this.farmingUI.previewTree?{...farmAim,kind:this.farmingUI.previewTree}:null);
    this.farmWoodland.setInspection(movingTree?.kind==='wood'?movingTree.sourceId:this.farmingUI.inspectedWoodTree?.id??null);
    const companionTarget=this.farmingUI.view?.truffleAppearance?.pig?.target;
    this.farmWoodland.update(Date.now(),this.pos,farmOn&&!this.farmingUI.previewTreeMove&&this.farmingUI.previewWoodSeed?{...farmAim,kind:this.farmingUI.previewWoodSeed}:null,companionTarget?farmCellCenter(companionTarget.c,companionTarget.r):null);
    this.farmTreeMove.update(this.farmingUI.view,this.farmingUI.previewTreeMove,farmOn?farmAim:null,this.pos,this.farmingUI.serverNow);
    this.truffleDig.update();this.farmTruffle.update(this.farmingUI.view,this.farmingUI.personal.truffle,this.farmingUI.serverNow,this.pos,this.net.online,id=>this.remoteForestryPosition(id),this.truffleDig.target,this.farmingUI.truffleSampledAt);
    this.farmHarvester.update(this.farmingUI.view,this.farmingUI.view?.harvesterAppearance??[],this.farmingUI.harvesterSampledAt,this.farmingUI.serverNow,this.net.online);
    this.farmVisitsLayer.context(this.farmingUI.view,this.net.online);this.farmVisitsLayer.update(this.pos);this.farmVisitsUI.update();
    this.gardenUI.update();this.dormGarden.update(this.gardenUI,this.pos,this.farmingUI.view,farmOn?farmAim:null,this.gardenContext(),this.net.online);
    this.farmGreenhouse.update(this.pos);
    if(this.refillWalkingUntil){
      if(!farmOn||!this.farmingUI.view?.mine||now>this.refillWalkingUntil)this.stopAutoWalk();
      else if(Math.hypot(this.pos.x-(greenhouseOn?FARM_GREENHOUSE_AREA.trough.x:FARM_ENTRANCE_WELL.x),this.pos.y-(greenhouseOn?FARM_GREENHOUSE_AREA.trough.y:FARM_ENTRANCE_WELL.y))<2.4){this.refillWalkingUntil=0;this.requestFarmRefill();}
    }
    if(this.farmSignWalking){
      if(this.farmSignWalking.context!==this.farmSignContext()||now>this.farmSignWalking.until||!this.farmEntryKey('sign'))this.stopAutoWalk();
      else if(Math.hypot(this.pos.x-FARM_ENTRANCE_SIGN.x,this.pos.y-FARM_ENTRANCE_SIGN.y)<=3)this.useFarmEntrance('sign');
    }
    if(this.pendingRefill&&now>this.pendingRefill.until)this.pendingRefill=null;
    if(this.greenhouseWalkingUntil){
      if(!farmOn||greenhouseOn||performance.now()>this.greenhouseWalkingUntil)this.greenhouseWalkingUntil=0;
      else if(Math.hypot(this.pos.x-FARM_GREENHOUSE.door.x,this.pos.y-FARM_GREENHOUSE.door.y)<2.3){this.greenhouseWalkingUntil=0;this.useGreenhouseDoor(true);}
    }
    if(!this.frozen()&&!this.farmPositionPending){
      if(greenhouseOn&&input.y>.3&&Math.abs(this.pos.x-FARM_GREENHOUSE_AREA.exit.x)<1.4&&this.pos.y>134)this.useGreenhouseDoor(false);
      else if(farmOn&&!greenhouseOn&&this.farmingUI.view?.tools.greenhouseOwned&&input.y<-.3&&Math.abs(this.pos.x-FARM_GREENHOUSE.door.x)<1.4&&Math.abs(this.pos.y-FARM_GREENHOUSE.door.y)<1.5)this.useGreenhouseDoor(true);
    }
    const zoom = this.cameras.main.zoom;
    this.net.frame(deltaMs); this.networkNotice.update(this.net.diagnostics(), now);
    this.me.upperBunk = !!this.seat?.lie && this.seat.lift >= UPPER_BUNK;
    this.me.place(this.player.x, this.player.y, dir, walkFrame, zoom, now, this.pos.y * PX_PER_M + (this.seat?.lie ? this.seat.lift * LIE_DEPTH : 0));
    this.player.setVisible(!farmDriving && !carried);
    this.shadow.setVisible(!this.me.lying&&!farmDriving && !carried);
    this.shadow.setScale(riding && (dir === 1 || dir === 2) ? 2 : 1, 1);
    // a footfall on every other walk frame (the two step poses)
    const stepNo = moving && !riding && !farmDriving ? Math.floor(this.walked / (input.run ? 0.55 : 0.42)) : -1;
    if (stepNo !== this.steps) {
      if (stepNo >= 0 && stepNo % 2 === 0) this.audio.step(this.farmingUI.active?CLASS_BY_KEY.grass.id:this.world.classAt(this.pos.x, this.pos.y), input.run);
      this.steps = stepNo;
    }
    const pose = riding ? RIDE_POSE : this.me.sitting ? ACTIONS.indexOf(this.seat?.lie ? 'lie' : this.seat?.back ? 'sitb' : 'sit') + 1 : 0;
    if (!this.passenger) this.net.sendMove(this.pos.x, this.pos.y, packState(dir, moving, input.run, pose), now);
    this.updatePinch();
    const cam = this.cameras.main;
    const t = this.clock.now();
    if (now >= this.fishingScanAt) {
      this.fishingWater = this.level ? null : nearFishingWater(this.world, this.pos.x, this.pos.y);
      this.fishingScanAt = now + 180;
    }
    const atFishingCounter = Math.hypot(this.pos.x - FISHING_HUT.x, this.pos.y - (FISHING_HUT.y + 2)) < 2.6;
    const canFish = !this.level && !this.wonder.active && !farmOn && !this.riding && !this.me.sitting && !this.busy && this.net.online && !atFishingCounter;
    this.fishing.update(!!this.fishingWater, canFish && !this.frozen(), Date.now());
    this.fishingLayer.setVisible(!this.level && !this.wonder.active && !farmOn);
    this.fishingLayer.update(Date.now(), this.fishing.displaySession, this.play.self?.fishing?.nodes ?? null);
    this.farmWorksLayer.update(Date.now(), this.pos.x, this.pos.y, !this.level && !this.wonder.active && !farmOn);
    this.farmProcurement.update(this.pos,!this.level&&!this.wonder.active&&!farmOn);
    this.farmOrderBoxUI.update(this.net.online&&!this.level&&!this.wonder.active&&!farmOn&&!this.me.sitting&&!this.frozen(),this.net.line);
    this.farmDeliveryUI.update();
    this.farmOrderBoxLayer.update(this.play.self,!this.level&&!this.wonder.active&&!farmOn,this.pos);
    this.farmCookUI.update(this.net.online&&!this.level&&!this.wonder.active&&!farmOn&&!this.me.sitting&&!this.riding&&!this.frozen(),this.net.line);
    this.farmCookLayer.update(this.farmCookUI.scene(),performance.now());
    this.farmCartUI.update();
    this.updateFarmCartPeers();
    this.farmCartLayer.update(this.farmCartUI.scene(),this.farmCartUI.takeUnloads(),performance.now());
    const canteenPlace=!this.wonder.active&&this.level?.f===0?canteenShiftPlace(this.level.b):null;
    this.canteenShiftUI.update(canteenPlace,this.net.online&&!this.me.sitting&&!this.frozen(),this.net.line);
    this.canteenShiftLayer.update({place:canteenPlace,shift:this.canteenShiftUI.shift,at:this.canteenShiftUI.serverNow,pos:this.pos,facing:this.facing,chop:this.canteenShiftUI.chopProgress,ticket:this.canteenShiftUI.ticketLine},performance.now());
    this.audio.updateFishing(this.fishing.displaySession);
    this.buildings.mode = this.dayNight.mode; // day / lit-window night sprites
    // 11号公寓 is drawn inside 10号's sprite: lift the sprite the plan names
    this.buildings.lifted = this.level ? this.interiors?.get(this.level.b)?.plan.host ?? this.level.b : null;
    this.interior?.update(cam);
    this.ground.update(cam);
    const farmCam=farmOn?({worldView:cam.worldView,zoom:0} as typeof cam):cam;
    this.buildings.update(farmCam, this.player);
    this.water.update(farmCam, dt);
    this.props.setVisible(!greenhouseOn);this.structures.setVisible(!greenhouseOn);this.exteriorStairs?.show(!this.level&&!greenhouseOn);
    // 七不思议: nobody else on campus (zoom 0 hides them), and it is always the same night
    const camW = this.wonder?.active || farmOn ? ({ worldView: cam.worldView, zoom: 0 } as typeof cam) : cam;
    if (this.wonder?.active) { this.clock.set('23:47', 0.0001); this.storyClock = true; }
    else if (this.storyClock) { this.storyClock = false; this.clock.live(); }
    this.npcs.update(camW, t);
    this.swans.update(camW, t);
    const wk0 = this.weather.weather.kind;
    this.animals.update(camW, this.clock.ms() / 1000, wk0 === 'rain' || wk0 === 'storm', this.level || farmOn ? null : this.pos, dt, zoom, now);
    this.volTag?.setVisible(!this.level && Math.hypot(this.pos.x - STATION.x, this.pos.y - STATION.y) < 12);
    this.weather.indoors=!!this.level||farmOn;
    this.weather.update(cam, dt, performance.now());
    this.dayNight.privateInterior=greenhouseOn;
    this.dayNight.shade = farmOn?(this.farmingUI.view?.calendar?.weather==='rain'&&!greenhouseOn?[.88,.91,.94]:[1,1,1]):this.weather.shade;
    // 第七批 #5 / #6: crowns in the wind, falling leaves, sun shadows (outdoors only)
    const wind = windOf(this.weather.weather);
    this.plants.setHidden(greenhouseOn);
    this.plants.sway(dt, now, cam, wind);
    statics(this).update(cam);
    this.leaves.update(cam, dt, now, wind, !this.level&&!greenhouseOn, (x0, y0, x1, y1) => this.plants.shedders(x0, y0, x1, y1));
    if (this.level || farmOn) this.shadows.hide();
    else this.shadows.update(cam, this.dayNight.elevation, this.dayNight.azimuth, sunThrough(this.weather.weather), this.stillCasters, this.movingCasters);
    this.dayNight.update(this.clock.ms(), t.sec); // last: tints everything created this frame too
    this.farmStarterGift.update();
    this.farmingLayer.setLighting(this.dayNight.tint);
    this.farmEntrance.update(!this.level&&!greenhouseOn&&!this.wonder.active,this.farmingUI.view,this.pos,this.dayNight.tint,now);
    this.farmDecorations.setLighting(this.dayNight.dark);
    this.farmSharingLayer.update(Date.now(),this.pos,sharingPublic,this.dayNight.dark,this.dayNight.tint);
    this.campusPicnicLayer.update(sharingPublic,this.pos,this.dayNight.tint,now);
    this.updatePicnicRemotePoses(now);
    if(this.picnicSeat&&(!this.me.sitting||!this.campusPicnicUI.hasMat(this.picnicSeat))){if(this.me.sitting&&this.seat){this.getUp();this.syncPlayer();}this.picnicSeat=null;}
    this.guoziBand.update(now, !this.level && !this.wonder.active&&!farmOn, this.dayNight.dark, this.net.online && !!this.bandState?.playing);
    this.audio.updateBand(this.pos.x, this.pos.y, !this.level && !this.wonder.active && !farmOn && this.net.online);
    this.bandUI.update();
    const wx = this.weather.weather;
    const wet = farmOn?(!greenhouseOn&&this.farmingUI.view?.calendar?.weather==='rain'?0.7:0):wx.kind === 'rain' || wx.kind === 'storm' ? wx.intensity : 0;
    this.audio.setStory(this.wonder.active);
    this.audio.update({ sec: t.sec, weekend: t.weekend, season: this.season, dark: this.dayNight.dark, rain: this.level ? wet * 0.3 : wet, ride: riding && moving ? (input.run ? RIDE_SPRINT : RIDE_SPEED) : 0 });
    this.plants.fade(this.player.x, this.player.y);
    for(const work of this.forestryLayer.remoteWorkTrees()){
      const actor=this.remoteForestryPosition(work.by);
      if(actor)this.plants.fadeWorkingTree(work.tree,actor.x*PX_PER_M,actor.y*PX_PER_M);
    }
    this.structures.fade(this.player.x, this.player.y);
    // a pinned story follows the player wherever they are put; it lets go once nothing of it has been up for a while
    if(this.storyPinned&&(this.storyDialogue.open||this.closeup.open||this.swans?.busy)){this.storyContext=this.storyContextKey();this.pinIdle=0;}
    else if(this.storyPinned&&(this.pinIdle+=deltaMs)>1500)this.storyPinned=false;
    if(this.storyDialogue.open&&(!this.net.online||this.storyContext!==this.storyContextKey()))this.storyDialogue.close();
    if(this.closeup.open&&(!this.net.online||this.storyContext!==this.storyContextKey()))this.closeup.cancel();
    this.stalls.promo(this.storyDialogue.open||this.level || this.wonder.active||farmOn ? null : this.pos);
    this.clubDisplays.update(this.level || this.wonder.active||farmOn ? null : this.pos);
    this.clubFlowersLayer.update(!this.level && !this.wonder.active && !farmOn, this.dayNight.tint, now);
    this.ghost.setVisible(this.buildings.occluding&&!farmDriving).setPosition(this.player.x, this.player.y).setTexture(this.player.texture.key, this.player.frame.name);
    if(this.forestryTarget)this.ghost.clearTint().setAlpha(1);else this.ghost.setTintFill(0xfff4d6).setAlpha(.55);

    this.updateNav();
    this.map.setPlayer(this.pos.x, this.pos.y);
    // the corner map stays on in 《第八节课》 too (where am I?); only the big map and teleports are off there
    this.minimap.draw({
      x: this.pos.x, y: this.pos.y, dir: this.facingVec(), route: this.route?.pts ?? null, marks: this.mapMarks(),
      inside: this.level && this.interiors?.get(this.level.b) ? { ib: this.interiors.get(this.level.b)!.at(this.level.f), f: this.level.f } : null,
      peers: this.level ? [] : this.peerSpots(), place: byId('hud-place').textContent ?? '',
    });
    const lap = this.laps.update(this.pos.x, this.pos.y, performance.now());
    if (lap) {
      note(lap.text, lap.sub);
      if (lap.ms) { stats.add('laps'); stats.min('lapBest', lap.ms); if (!this.riding) this.sem.lap(lap.ms); }
    }
    // 第九批: 保安 after lights-out, 七不思议 sparkles, the flashlight
    const ibNow = this.level ? this.interiors?.get(this.level.b) ?? null : null;
    if (this.wonder.down && this.wonder.ghostAt) { this.pos = { x: this.wonder.ghostAt[0], y: this.wonder.ghostAt[1] }; }
    this.player.setAlpha(this.wonder.down ? 0 : 1);
    this.wonder.update(cam, now, dt, this.pos);
    const gs = this.guards.update(this.wonder.active ? null : this.level, ibNow, this.clock.now().sec, this.pos, this.me.sitting, dt, now);
    if (gs === 'alert') {
      this.audio.play('card');
      this.cameras.main.flash(180, 200, 40, 20);
      note('保安：「那边的同学，站住！」', '被手电照到了！快跑（按住 Shift），躲开视线或者找个座位坐下装自习');
    } else if (gs === 'lost') note('保安：「……人呢？」', '手电筒的光晃了两下，慢慢走远了');
    else if (gs === 'caught') this.caught();
    const fv = this.facingVec();
    this.updateLighting(cam, ibNow, fv, now, dt);
    this.glints.update(this.sem.glints(), { x: this.pos.x, y: this.pos.y, dx: fv[0], dy: fv[1], on: !this.lighting.active && this.lightOn && this.play.has('flashlight') > 0 && this.dayNight.dark > 0.35 }, this.pos, now, dt);
    const w = this.weather.weather;
    this.regime.update(t, `<span class="ppl">${w.text}${w.temp !== undefined ? ` ${w.temp}°C` : ''}</span>`);
    this.hudTimer -= deltaMs;
    if (this.hudTimer <= 0) {
      this.hudTimer = 200;
      this.hud.setCalendar(this.clock.serverMs(), t, this.play.self?.coins??null, w.kind, farmOn, this.play.self ? this.play.hunger() : null);
      this.updateHud();
    }
  }

  // ---------------------------------------------------------------- input

  private setupInput() {
    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = kb.addKeys({
      up: K.UP, down: K.DOWN, left: K.LEFT, right: K.RIGHT, w: K.W, a: K.A, s: K.S, d: K.D, shift: K.SHIFT,
    }) as typeof this.keys;
    kb.on('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panelBack()) { e.preventDefault(); return; }
      if ((this.social.typing && e.key !== 'Escape') || this.busy) return;
      if(this.sports?.key(e,true))return;
      if(e.key==='Escape'||e.key===' '||e.key.toLowerCase()==='e'||e.key>='1'&&e.key<='8'){this.farmEntryTap=null;this.farmTap=null;this.campusTap=null;}
      if (e.key === 'Enter') {
        e.preventDefault();
        this.social.openChat();
      } else if (e.key === 'F2') {
        e.preventDefault();
        this.editor.toggle();
      } else if (e.key === 'F3') {
        e.preventDefault();
        this.ground.collision.setVisible(!this.ground.collision.visible);
      } else if (e.key === 'h' || e.key === 'H') this.hud.toggleHelp();
      else if (e.key === 'k' || e.key === 'K') this.tasks.panel.toggle();
      else if (e.key === 'm' || e.key === 'M') { if (this.wonder.active) note('这里的地图是空白的', '任务中不能打开地图'); else this.map.toggle(this.pos); }
      else if (e.key === 'Escape') { this.clearForestry(); this.farmingUI?.cancel(); this.fishing?.cancel(); closePanels(); this.map.close(); this.stopAutoWalk(); this.clearNav(); this.setFollow(null); }
      else if (e.key === 'j' || e.key === 'J') this.sem.journal.toggle();
      else if (e.key === 'f' || e.key === 'F') {
        if (!this.play.has('flashlight')) note('没有手电筒', '合成：电池 + 塑料瓶 + 小灯泡 + 胶带（实训楼工作台）');
        else { this.lightOn = !this.lightOn; note(this.lightOn ? '打开手电筒' : '关掉手电筒'); }
      }
      else if (e.key === 'p' || e.key === 'P') this.passport.toggle();
      else if (e.key === 'b' || e.key === 'B') this.play.bag.toggle();
      else if (e.key === 'Tab') { e.preventDefault(); this.book.toggle(); }
      else if (e.key === ' ') {
        e.preventDefault();
        if(this.giantHold)return;
        if(this.farmingUI.active&&!this.frozen()){if(!e.repeat){if(this.farmingUI.vehicle?.mounted)this.farmingUI.toggleWorking();else if(!this.farmingUI.useSelectedItem()){const a=this.farmAim(),giant=this.farmGiants.at(a.c,a.r);if(giant&&this.farmingUI.tool==='axe')this.beginGiant(giant,'keyboard');else if(this.farmingUI.begin(a.c,a.r,a.dir))this.farmInputSource='keyboard';}}}
        else if (this.fishing?.session?.phase === 'fighting') this.fishing.setReeling(true);
        else this.space();
      }
      else if ((e.key==='r'||e.key==='R')&&this.farmingUI?.active&&!this.frozen()&&this.farmingUI.rotateGatePreview()){e.preventDefault();this.farmTap=null;}
      else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); this.interact(); }
      else if (e.key === '+' || e.key === '=') this.zoomStep(1);
      else if (e.key === '-' || e.key === '_') this.zoomStep(-1);
      else if (e.key >= '1' && e.key <= '9') {
        if(this.farmingUI?.active){if(!this.frozen()&&e.key<='8')this.farmingUI.selectHotbar(Number(e.key)-1);return;}
        const t = this.resolveTarget(TELEPORTS[Number(e.key) - 1]);
        if (t) this.teleport(t.x, t.y);
      }
    });
    kb.on('keyup',(e:KeyboardEvent)=>this.sports?.key(e,false));
    kb.on('keyup-SPACE', () => {this.fishing?.setReeling(false);if(this.giantHold?.source==='keyboard')this.releaseGiant();if(this.farmInputSource==='keyboard'){this.farmingUI.release();this.farmInputSource=null;}});
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.zoomStep(dy < 0 ? 1 : -1));
    this.input.addPointer(2);
    // a short tap / click (not a drag, not a pinch): pick a player, an NPC or a building, else walk there
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      byId('tip').hidden=true;
      if(this.farmEntryTap){this.farmEntryTap=null;this.downAt=null;return;}
      if(this.farmContinuous?.active){this.farmContinuous.cancel();this.downAt=null;return;}
      if(this.canvasTouches().length>1)this.gardenUI?.cancelHold();
      if(this.gardenUI&&!this.frozen()&&!this.pinchStart&&p.leftButtonDown()&&this.canvasTouches().length<=1){const anchor=this.dormGarden.pick(p.worldX,p.worldY),cell=this.farmingUI.view?.mine&&this.gardenUI.intent?farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M):null;if(anchor||cell){this.gardenUI.begin(anchor?{kind:'dorm',anchor}:{kind:'farm',...cell!},p.id,p.x/this.dpr,p.y/this.dpr);this.downAt=null;return;}}
      if(this.truffleDig?.working)this.truffleDig.cancel();
      if(this.canvasTouches().length>1){this.campusTap=null;}
      if(this.campusTap){this.campusTap=null;this.downAt=null;return;}
      if(this.canCampusTapper()&&p.leftButtonDown()&&this.canvasTouches().length<=1){
        const attachment=this.campusTapperLayer.pick(p.worldX,p.worldY),tree=attachment?{id:attachment.tree,t:attachment.sourceType,name:'校园树木',x:attachment.x,y:attachment.y}:this.campusTappers.heldKind?this.plants.pickTree(p.worldX,p.worldY):null;
        if(tree&&Math.hypot(tree.x-this.pos.x,tree.y-this.pos.y)<=FARM_WOODLAND_RULES.campusReach){const key=this.campusTappers.targetKey(tree.id);if(key&&this.play.self){this.campusTap={tree,key,kind:attachment?'tapper':'tree',pointer:p.id,x:p.x,y:p.y,at:performance.now(),acct:this.play.self.acct,line:this.net.line};this.downAt=null;return;}}
      }
      if(this.farmingUI?.active&&document.activeElement instanceof HTMLElement&&document.activeElement.closest('.farm-hud'))document.activeElement.blur();
      if(this.farmingUI?.active&&this.canvasTouches().length>1){this.farmTap=null;this.giantHold=null;if(this.farmingUI.charging){this.farmingUI.cancel();this.farmInputSource=null;}this.downAt=null;return;}
      if(this.farmTap){this.farmTap=null;this.downAt=null;return;}
      if(this.giantHold){this.downAt=null;return;}
      if(this.sports?.active&&p.rightButtonDown()){this.sports.cancel();return;}
      if(this.sports?.pointer(p.worldX/PX_PER_M,p.worldY/PX_PER_M,true,p.id)){this.downAt=null;return;}
      if(this.farmingUI?.charging){this.downAt=null;return;}
      if(!this.farmingUI?.active&&!this.frozen()&&p.leftButtonDown()&&!this.level&&!this.wonder.active&&Math.abs(p.worldX/PX_PER_M-496)<1.5&&Math.abs(p.worldY/PX_PER_M-127.7)<1.4){
        if(this.millNearby())this.farmingUI.openMill();else this.goMill();
        this.downAt=null;return;
      }
      const entrance=this.farmEntrance.pick(p.worldX,p.worldY),entranceKey=entrance?this.farmEntryKey(entrance):null;
      if(entrance&&entranceKey&&p.leftButtonDown()&&this.canvasTouches().length<=1){this.farmEntryTap={target:entrance,pointer:p.id,x:p.x,y:p.y,at:performance.now(),key:entranceKey};this.downAt=null;return;}
      if(this.farmingUI?.active&&!this.frozen()&&p.leftButtonDown()){
        const x=p.worldX/PX_PER_M,y=p.worldY/PX_PER_M,inside=this.farmingUI.view?.space==='greenhouse';
        const repair=!inside?this.farmGreenhouse.pickRepair(p.worldX,p.worldY):null;
        if(repair){const at=farmRestorationPoint(repair);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=5)this.beginFarmTap(p,{kind:'repair',target:repair});else {this.farmingUI.cancel();this.greenhouseWalkingUntil=0;this.walkTo(FARM_RESTORATION_BENCH.x,FARM_RESTORATION_BENCH.y);}this.downAt=null;return;}
        if(!inside&&this.farmingUI.view?.tools.greenhouseOwned&&Math.abs(x-FARM_GREENHOUSE.door.x)<7&&y>FARM_GREENHOUSE.door.y-20&&y<FARM_GREENHOUSE.door.y+1){this.goGreenhouse();this.downAt=null;return;}
        if(inside&&Math.abs(x-FARM_GREENHOUSE_AREA.trough.x)<3.1&&y>FARM_GREENHOUSE_AREA.trough.y-3&&y<FARM_GREENHOUSE_AREA.trough.y+.8){this.approachFarmWater();this.downAt=null;return;}
        if(inside&&Math.hypot(x-FARM_GREENHOUSE_AREA.exit.x,y-FARM_GREENHOUSE_AREA.exit.y)<2&&Math.hypot(this.pos.x-FARM_GREENHOUSE_AREA.exit.x,this.pos.y-FARM_GREENHOUSE_AREA.exit.y)<3){this.useGreenhouseDoor(false);this.downAt=null;return;}
      }
      if(this.farmingUI?.active&&!this.frozen()&&!this.farmingUI.vehicle?.mounted&&p.leftButtonDown()){const footprint=this.farmVisitsLayer.pick(p.worldX,p.worldY);if(footprint){const at=farmCellCenter(footprint.c,footprint.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=5)this.beginFarmTap(p,{kind:'visit-footprint',id:footprint.recordId,c:footprint.c,r:footprint.r});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewTreeMove&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'tree-move',...cell});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewMove&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'planter-move',...cell});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewFacility==='mushroom_log'&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'mushroom-place',...cell});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewFacility==='magma_bed'&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'magma-place',...cell});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewTree&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'sapling-place',...cell});this.downAt=null;return;}}
      if(this.farmingUI?.active&&this.farmingUI.previewFacility==='truffle_shelter'&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH)this.beginFarmTap(p,{kind:'truffle-place',...cell});this.downAt=null;return;}
      if(this.farmingUI?.active&&this.farmingUI.previewFacility==='harvester_hut'&&!this.frozen()&&p.leftButtonDown()){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(cell.c,cell.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH)this.beginFarmTap(p,{kind:'harvester-place',...cell});this.downAt=null;return;}
      if(this.farmingUI?.active&&!this.frozen()&&!this.farmingUI.vehicle?.mounted&&p.leftButtonDown()){
        const statue=this.farmFacilities.pickBlessing(p.worldX,p.worldY);if(statue){const at=farmCellCenter(statue.c,statue.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH)this.beginFarmTap(p,{kind:'facility',c:statue.c,r:statue.r});this.downAt=null;return;}
        const cart=this.farmCartUI.target();if(cart&&this.farmCartLayer.hit(p.worldX,p.worldY)){const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M);this.beginFarmTap(p,{kind:'farm-cart',action:cart,...cell});this.downAt=null;return;}
        const bag=this.farmHarvester.pick(p.worldX,p.worldY),hut=bag?null:this.farmFacilities.pickHarvester(p.worldX,p.worldY),station=bag??hut;
        if(station){const door=farmHarvesterDoor(station.c,station.r);if(Math.hypot(door.x-this.pos.x,door.y-this.pos.y)<=FARM_TOOL_REACH)this.beginFarmTap(p,{kind:bag?'harvester-bag':'facility',c:station.c,r:station.r});this.downAt=null;return;}
        const picked=this.farmTruffle.pick(p.worldX,p.worldY),point=this.farmTruffle.point(),cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M);
        if(picked?.kind==='spot'||point?.ready&&point.c===cell.c&&point.r===cell.r){const target=picked?.kind==='spot'?picked:point!;this.beginFarmTap(p,{kind:'truffle-spot',c:target.c,r:target.r});this.downAt=null;return;}
        if(picked?.kind==='pig'){const shelter=this.farmingUI.view?.facilities?.find(f=>f.kind==='truffle_shelter');if(shelter)this.beginFarmTap(p,{kind:'truffle-pig',c:shelter.c,r:shelter.r});this.downAt=null;return;}
      }
      if(this.farmingUI?.active&&!this.farmingUI.vehicle?.mounted&&!this.farmingUI.previewMove&&!this.farmingUI.previewTreeMove&&!this.frozen()&&p.leftButtonDown()){
        const dc=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),selectedLayout=this.farmingUI.previewDecoration||this.farmingUI.previewFloor;
        const decoration=selectedLayout?null:this.farmDecorations.at(dc.c,dc.r)??this.farmDecorations.pick(p.worldX,p.worldY),target=decoration??dc,da=farmCellCenter(target.c,target.r);
        if((selectedLayout||this.farmingUI.canUseDecoration(target.c,target.r))&&Math.hypot(da.x-this.pos.x,da.y-this.pos.y)<=FARM_TOOL_REACH){const dir=this.farmAim(da.x,da.y).dir;this.farmPointer={c:target.c,r:target.r,dir};this.beginFarmTap(p,{kind:'decoration',c:target.c,r:target.r,dir});this.downAt=null;return;}
        const hatDevice=this.farmingUI.selectedItem&&farmIsHatItem(this.farmingUI.selectedItem)?this.farmingLayer.pickDevice(p.worldX,p.worldY):null;
        if(hatDevice){const at=farmCellCenter(hatDevice.c,hatDevice.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'device',c:hatDevice.c,r:hatDevice.r});this.downAt=null;return;}}
        const woodTapper=this.farmWoodland.pickTapper(p.worldX,p.worldY),wood=woodTapper??this.farmWoodland.pick(p.worldX,p.worldY);
        if(wood){const at=farmCellCenter(wood.c,wood.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:woodTapper?'wood-tapper':'wood',id:wood.id,c:wood.c,r:wood.r});this.downAt=null;return;}}
        const giant=this.farmGiants.pick(p.worldX,p.worldY)??(()=>{const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M);return this.farmGiants.at(cell.c,cell.r);})();
        if(giant&&farmGiantDistance(giant,this.pos)<=5){if(this.farmingUI.tool==='axe'&&this.farmingUI.view?.mine)this.beginGiant(giant,p.id);else this.farmingUI.openGiant(giant.id);this.downAt=null;return;}
        const planter=this.farmGarden.pick(p.worldX,p.worldY)??(()=>{const c=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M);return this.farmGarden.at(c.c,c.r);})();
        if(planter){const at=farmCellCenter(planter.data.c,planter.data.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){
          if(planter.kind==='tea'||planter.data.tea||!this.farmingUI.selectedItem)this.beginFarmTap(p,{kind:planter.kind,c:planter.data.c,r:planter.data.r});
          else if(!this.farmingUI.usePot(planter.data.c,planter.data.r)){const a={...this.farmAim(at.x,at.y),c:planter.data.c,r:planter.data.r};this.facing=DIRS[a.dir];this.farmPointer=a;if(this.farmingUI.begin(a.c,a.r,a.dir))this.farmInputSource=p.id;}
          this.downAt=null;return;
        }}
        const tree=this.farmOrchard.pick(p.worldX,p.worldY);
        if(tree&&!this.farmingUI.previewTree){const at=farmCellCenter(tree.c,tree.r);if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'tree',c:tree.c,r:tree.r});this.downAt=null;return;}}
        const cell=farmCellAt(p.worldX/PX_PER_M,p.worldY/PX_PER_M),f=this.farmFacilities.at(cell.c,cell.r),at=farmCellCenter(cell.c,cell.r);
        const crop=this.farmingUI.view?.plots.find(plot=>plot.c===cell.c&&plot.r===cell.r);
        if(crop&&farmLiveTrellis(crop)&&this.farmingUI.tool==='axe'&&Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'trellis',...cell});this.downAt=null;return;}
        if(f&&Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'facility',c:f.c,r:f.r});this.downAt=null;return;}
        const device=this.farmingUI.view?.devices?.find(d=>d.c===cell.c&&d.r===cell.r);
        if(device&&!this.farmingUI.previewAttachment&&this.farmingUI.previewDevice!=='remove'&&Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){this.beginFarmTap(p,{kind:'device',...cell});this.downAt=null;return;}
      }
      if(this.farmingUI?.active&&!this.farmingUI.vehicle?.mounted&&(this.farmingUI.tool||this.farmingUI.previewDevice||this.farmingUI.previewFertilizer||this.farmingUI.previewFacility||this.farmingUI.previewAttachment||this.farmingUI.previewTree||this.farmingUI.previewTea||this.farmingUI.previewPot||this.farmingUI.previewWoodSeed||this.farmingUI.previewMove)&&!this.frozen()&&!this.editor.active&&p.leftButtonDown()){
        const a=this.farmAim(p.worldX/PX_PER_M,p.worldY/PX_PER_M),at=farmCellCenter(a.c,a.r);
        const move=this.farmingUI.previewMove,valid=this.farmingUI.previewPot||move?.kind==='pot'?farmPotCellValid(a.c,a.r):this.farmingUI.previewTea||move?.kind==='tea'?farmTeaCellValid(a.c,a.r):this.farmingUI.previewTree?farmTreeCellValid(a.c,a.r):this.farmingUI.previewDevice||this.farmingUI.previewFacility||this.farmingUI.previewAttachment?farmDeviceCellValid(a.c,a.r):farmCellValid(a.c,a.r);
        if(valid&&Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH){
          this.facing=DIRS[a.dir];this.farmPointer=a;
          if(this.farmContinuous.begin(p.id,a,p.x/this.dpr,p.y/this.dpr)){this.farmingUI.closeDevice();this.downAt=null;return;}
          if(this.farmingUI.begin(a.c,a.r,a.dir)){this.farmInputSource=p.id;this.downAt=null;return;}
          this.downAt=null;return;
        }
      }
      this.downAt = this.canvasTouches().length>1 ? null : { x: p.x, y: p.y, t: performance.now(),pointer:p.id };
    });
    this.input.keyboard?.on('keydown-ESC',()=>{this.giantHold=null;this.farmContinuous.cancel();});
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if(this.farmEntryTap){const held=this.farmEntryTap;if(held.pointer!==p.id)return;this.farmEntryTap=null;this.downAt=null;if(!p.wasCanceled&&!p.rightButtonReleased()&&!this.pinchStart&&Math.hypot(p.x-held.x,p.y-held.y)<=12*this.dpr&&performance.now()-held.at<600&&held.key===this.farmEntryKey(held.target))this.useFarmEntrance(held.target);return;}
      if(this.farmContinuous.release(p.id,p.x/this.dpr,p.y/this.dpr,p.wasCanceled||!!this.pinchStart||p.rightButtonReleased())){this.downAt=null;return;}
      if(this.gardenUI?.release(p.id,p.x/this.dpr,p.y/this.dpr,p.wasCanceled||!!this.pinchStart||p.rightButtonReleased())){this.downAt=null;return;}
      if(this.campusTap){if(this.campusTap.pointer!==p.id)return;const held=this.campusTap;this.campusTap=null;this.downAt=null;if(p.wasCanceled||p.rightButtonReleased()||Math.hypot(p.x-held.x,p.y-held.y)>12*this.dpr||!this.validCampusTap(held))return;if(held.kind==='tapper')this.campusTappers.useTapper(held.tree.id,held.key);else this.campusTappers.useTree(held.tree.id,held.key);return;}
      if(this.farmTap){if(this.farmTap.pointer!==p.id)return;this.releaseFarmTap(p);this.downAt=null;return;}
      if(this.giantHold){if(this.giantHold.source!==p.id)return;this.releaseGiant(!!this.pinchStart||p.wasCanceled);this.downAt=null;return;}
      if(this.farmingUI?.charging){if(this.farmInputSource!==p.id)return;if(this.pinchStart||p.wasCanceled)this.farmingUI.cancel();else this.farmingUI.release();this.farmInputSource=null;this.downAt=null;return;}
      if(this.sports?.pointer(p.worldX/PX_PER_M,p.worldY/PX_PER_M,false,p.id))return;
      const d = this.downAt;
      if(d&&d.pointer!==p.id)return;
      this.downAt = null;
      if (!d || this.editor.active || this.pinchStart || p.wasCanceled || p.rightButtonReleased()) return;
      if (Math.hypot(p.x - d.x, p.y - d.y) > 12 * this.dpr || performance.now() - d.t > 600) return;
      this.clickAt(p.worldX, p.worldY);
    });
    this.input.on('pointerupoutside',(p:Phaser.Input.Pointer)=>{if(this.farmEntryTap?.pointer===p.id)this.farmEntryTap=null;if(this.farmContinuous.pointer===p.id)this.farmContinuous.cancel();if(this.gardenUI?.heldPointer===p.id)this.gardenUI.cancelHold();if(this.campusTap?.pointer===p.id)this.campusTap=null;if(this.farmTap?.pointer===p.id)this.farmTap=null;if(this.giantHold?.source===p.id)this.giantHold=null;if(this.farmInputSource===p.id){this.farmingUI.cancel();this.farmInputSource=null;this.downAt=null;}});
    this.game.canvas.addEventListener('pointerenter', () => { this.pointerInside = true; });
    this.game.canvas.addEventListener('pointercancel',()=>{this.giantHold=null;this.sports?.cancel();},{capture:true});
    const cancelTap=()=>{this.farmEntryTap=null;this.farmContinuous.cancel();this.farmTap=null;this.campusTap=null;this.downAt=null;this.gardenUI?.cancelHold();};
    const otherSurface=(e:Event)=>{if((this.farmEntryTap||this.farmContinuous.active||this.farmTap||this.campusTap||this.gardenUI?.heldPointer!==null)&&e.target!==this.game.canvas&&!(e.target instanceof Element&&e.target.closest('#stick')))cancelTap();};
    const clearHover=()=>{this.pointerInside=false;byId('tip').hidden=true;};
    const hidden=()=>{if(document.hidden){cancelTap();clearHover();}};
    this.game.canvas.addEventListener('pointercancel',cancelTap,true);
    this.game.canvas.addEventListener('touchcancel',cancelTap,true);
    document.addEventListener('pointerdown',otherSurface,true);
    document.addEventListener('touchstart',otherSurface,true);
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('blur',cancelTap);
    window.addEventListener('blur',clearHover);
    this.events.once('shutdown',()=>{cancelTap();clearHover();this.game.canvas.removeEventListener('pointercancel',cancelTap,true);this.game.canvas.removeEventListener('touchcancel',cancelTap,true);document.removeEventListener('pointerdown',otherSurface,true);document.removeEventListener('touchstart',otherSurface,true);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',cancelTap);window.removeEventListener('blur',clearHover);});
    this.input.on('pointermove', (p:Phaser.Input.Pointer) => {
      if(this.farmEntryTap?.pointer===p.id&&Math.hypot(p.x-this.farmEntryTap.x,p.y-this.farmEntryTap.y)>12*this.dpr)this.farmEntryTap=null;
      if(this.farmContinuous.pointer===p.id)this.farmContinuous.move(p.id,this.farmAim(p.worldX/PX_PER_M,p.worldY/PX_PER_M));
      this.gardenUI?.pointerMove(p.id,p.x/this.dpr,p.y/this.dpr);
      if(this.campusTap?.pointer===p.id&&Math.hypot(p.x-this.campusTap.x,p.y-this.campusTap.y)>12*this.dpr)this.campusTap=null;
      if(this.farmTap?.pointer===p.id&&Math.hypot(p.x-this.farmTap.x,p.y-this.farmTap.y)>12*this.dpr)this.farmTap=null;
      this.sports?.aimAtWorld(p.worldX/PX_PER_M,p.worldY/PX_PER_M);
      if(p.wasTouch&&p.isDown&&p.downElement!==this.game.canvas)return;
      if(this.farmingUI?.active){
        this.pointerInside=!p.wasTouch;
        const giant=this.farmGiants.pick(p.worldX,p.worldY);if(giant){const edge=this.farmGiants.edge(giant,this.pos);this.farmPointer=this.farmAim(edge.x,edge.y);this.updateHover();return;}
        const planter=!this.farmingUI.previewMove?this.farmGarden.pick(p.worldX,p.worldY):null;
        this.farmPointer=planter?{...this.farmAim(farmCellCenter(planter.data.c,planter.data.r).x,farmCellCenter(planter.data.c,planter.data.r).y),c:planter.data.c,r:planter.data.r}:this.farmAim(p.worldX/PX_PER_M,p.worldY/PX_PER_M);this.updateHover();return;
      }
      this.pointerInside = true;
      this.updateHover();
    });
    this.game.canvas.addEventListener('mouseleave', () => {if(this.farmContinuous.active)this.farmContinuous.cancel();if(this.farmTap&&!this.input.manager.pointers[this.farmTap.pointer]?.wasTouch)this.farmTap=null;if(typeof this.giantHold?.source==='number'&&!this.input.manager.pointers[this.giantHold.source]?.wasTouch)this.giantHold=null;this.pointerInside=false;byId('tip').hidden=true;this.farmPointer=null;if(typeof this.farmInputSource==='number'&&!this.input.manager.pointers[this.farmInputSource]?.wasTouch){this.farmingUI.cancel();this.farmInputSource=null;}});

    // Touch controls when the primary pointer is coarse (phones/tablets), or as soon as anyone touches the screen
    // (touch laptops report a fine primary pointer).
    if (matchMedia('(pointer: coarse)').matches) this.enableTouchControls();
    else window.addEventListener('touchstart', () => this.enableTouchControls(), { once: true, passive: true });
  }

  private enableTouchControls() {
    if (this.joystick) return;
    document.body.classList.add('touch');
    byId('stick').hidden = false;
    byId('zoom-btns').hidden = false;
    this.joystick = new Joystick(byId('stick'), byId('stick-knob'));
    byId('zoom-in').addEventListener('click', () => this.zoomStep(1));
    byId('zoom-out').addEventListener('click', () => this.zoomStep(-1));
  }

  /**
   * Real light: after lights-out a patrolled building goes dark except for its green exit signs, the guards' torches
   * and the player's own; outdoors at night the player's torch adds a warm beam. Both stop at walls (Lighting).
   */
  private updateLighting(cam: Phaser.Cameras.Scene2D.Camera, ib: InteriorBuilding | null, fv: [number, number], now: number, dt: number) {
    const torchOn = this.lightOn && this.play.has('flashlight') > 0 || this.testTorch;
    let da = Math.atan2(fv[1], fv[0]) - this.beamAngle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    this.beamAngle += da * Math.min(1, dt * 9);
    // a hand holding it: never perfectly still
    const sway = this.reducedMotion ? 0 : Math.sin(now / 930) * .022 + Math.sin(now / 410) * .009;
    const fl = this.level && ib ? ib.floor(this.level.f) : null;
    // the light leaves from the hand, not the feet: at the side when walking sideways, in front of the chest facing us,
    // past the right shoulder when walking away (never out of the middle of the back)
    const want = HAND[this.facing], ease = Math.min(1, dt * 10);
    this.torchHand.x += (want.x - this.torchHand.x) * ease; this.torchHand.y += (want.y - this.torchHand.y) * ease;
    const solid = (x: number, y: number) => fl ? !fl.open(x, y) : this.world.isBlockedAt(x, y);
    let hand = { x: this.pos.x + this.torchHand.x, y: this.pos.y + this.torchHand.y };
    // against a wall the hand would be inside it: bring it in until it is clear
    for (let k = .75; k > 0 && solid(hand.x, hand.y); k -= .25) hand = { x: this.pos.x + this.torchHand.x * k, y: this.pos.y + this.torchHand.y * k };
    if (solid(hand.x, hand.y)) hand = { ...this.pos };
    const torch = (reach: number, power: number): Light => ({ x: hand.x, y: hand.y, dir: this.beamAngle + sway, half: .34, reach, power, color: [1, .93, .78] });
    let frame: LightFrame = { mode: 'off', ambient: [1, 1, 1], lights: [], blocked: () => false };
    // 《第八节课》: the run's darkness, the torch it hands you, its candles and lamps
    const run = this.wonder.active && !this.wonder.fp.on ? this.wonder.lightFrame(this.pos, this.beamAngle + sway, now, hand) : null;
    this.wonder.lit = !!run;
    if (run) frame = { mode: 'dark', ambient: run.ambient, lights: run.lights, blocked: fl ? (x, y) => !fl.open(x, y) : (x, y) => this.world.isBlockedAt(x, y) };
    else if (!this.wonder.active && fl && this.level && PATROLLED.includes(this.level.b) && isNight(this.clock.now().sec)) {
      // eyes used to the dark: a little of the room right around you, the rest is what the lights reach
      const lights: Light[] = [{ x: this.pos.x, y: this.pos.y, reach: 2.8, power: .3, color: [.8, .85, 1] }];
      if (torchOn) lights.push(torch(10.5, 1));
      for (const s of this.guards.spots) {
        // the guard's torch is in his hand too
        const gh = HAND[Math.abs(s.dx) > Math.abs(s.dy) ? (s.dx < 0 ? 'left' : 'right') : s.dy < 0 ? 'up' : 'down'];
        const gx = s.x + gh.x, gy = s.y + gh.y, ok = !solid(gx, gy);
        lights.push({ x: ok ? gx : s.x, y: ok ? gy : s.y, dir: Math.atan2(s.dy, s.dx), half: .46, reach: 7, power: .95, color: [1, .95, .8] });
      }
      for (const e of this.exitSigns(ib!, this.level.f)) lights.push({ ...e, reach: 3.4, power: .55, color: [.3, 1, .5] });
      frame = { mode: 'dark', ambient: [.15, .17, .26], lights, blocked: (x, y) => !fl.open(x, y) };
    } else if (!this.level && torchOn && this.dayNight.dark > .35 && !this.farmingUI?.active && !this.wonder.active) {
      frame = { mode: 'night', ambient: [0, 0, 0], lights: [torch(11, .5)], blocked: (x, y) => this.world.isBlockedAt(x, y) };
    }
    this.lighting.update(frame, cam);
  }

  /** green exit signs: one in every stair core of this floor */
  private exitSigns(ib: InteriorBuilding, f: number): { x: number; y: number }[] {
    const key = `${this.level?.b}:${f}`;
    let out = this.exitSignCache.get(key);
    if (!out) {
      const at = ib.at(f);
      out = at.plan.regions.filter((r) => r.k === 'stairs').map((r) => { const w = at.wings[r.w], u = (r.r[0] + r.r[2]) / 2, v = (r.r[1] + r.r[3]) / 2; return { x: w.x(u, v), y: w.y(u, v) }; });
      this.exitSignCache.set(key, out);
    }
    return out;
  }
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** browser checks: light the torch without owning one */
  private testTorch = false;

  /** A dialog card, the map, a clipboard panel (bag, shop …), the archive or a mini-game is open. */
  private frozen(): boolean {
    return this.storyDialogue?.open || this.closeup?.open || !!this.swans?.busy || this.card.open || this.map.isOpen || this.book.open || this.busy || this.overlayOpen();
  }

  /** Live lists the browser keeps current: walking them each frame is far cheaper than a selector over the whole page. */
  private readonly sheets = document.getElementsByClassName('sheet');
  private readonly pops = document.getElementsByClassName('pop');

  /** an open sheet, pop-up, login, feedback, pass or help panel */
  private overlayOpen(): boolean {
    for (const el of this.sheets) if (!(el as HTMLElement).hidden && el.classList.contains('panel')) return true;
    for (const el of this.pops) if (!(el as HTMLElement).hidden) return true;
    for (const id of OVERLAY_IDS) if (document.getElementById(id)?.hidden === false) return true;
    return false;
  }

  /** a mini-game / job is running (it owns the keys) */
  busy = false;

  private readInput(): { x: number; y: number; run: boolean } {
    if (this.scripted) return this.scripted;
    if (this.social?.typing) return { x: 0, y: 0, run: false };
    const k = this.keys;
    let x = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
    let y = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
    let run = k.shift.isDown;
    if (x === 0 && y === 0 && this.joystick && this.joystick.magnitude > 0.15) {
      x = this.joystick.vector.x;
      y = this.joystick.vector.y;
      run = this.joystick.magnitude > 0.9;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y, run };
  }

  private updateFarmCartPeers(){
    const now=performance.now(),view=this.farmingUI.view,own=this.farmCartUI.scene();
    if(this.net.online&&own&&this.farmingUI.personal.claimed){if(now-this.farmCartPeerSentAt>=250){this.farmCartPeerSentAt=now;this.farmCartPeerWasVisible=true;const {x,y,dir,pushing,moving}=own;this.net.send({t:'farmCartPeer',motion:{x,y,dir,pushing,moving}});}}else if(this.farmCartPeerWasVisible){this.farmCartPeerWasVisible=false;if(this.net.online)this.net.send({t:'farmCartPeer',motion:null});}
    const packet=this.farmCartPeerState,cart=packet?.cart,visible=this.net.online&&view&&!view.mine&&view.space!=='greenhouse'&&packet?.owner===view.owner&&this.farmingUI.serverNow-packet.at<1500&&cart&&cart.actor!==this.net.me?.id;
    if(!visible){this.farmCartPeerLayer.update(null,[],now);if(!view||!this.net.online){this.farmCartPeerState=null;this.farmCartPeerUnload=-1;}return;}
    const unloads=this.farmCartPeerUnload>=0&&cart.unload!==this.farmCartPeerUnload?[{items:6,crop:null,at:{x:cart.x,y:cart.y}}]:[];this.farmCartPeerUnload=cart.unload;
    this.farmCartPeerLayer.update({...cart,items:cart.baskets*6,locked:false,publicBaskets:true},unloads,now);
  }
  private canvasTouches(){return this.input.manager.pointers.filter(p=>p.isDown&&p.wasTouch&&p.downElement===this.game.canvas);}
  private farmContinuousKey():string|null{
    const ui=this.farmingUI,view=ui?.view,self=this.play?.self;
    if(!view?.mine||!self||self.acct!==view.owner||!this.net.online||this.frozen()||this.editor.active||document.hidden||this.pinchStart||this.canvasTouches().length>1||ui.vehicle?.mounted||ui.charging||ui.previewMove||ui.previewTreeMove||this.farmTap||this.giantHold||this.gardenUI?.heldPointer!=null||this.farmCartUI?.isPushing||ui.tool!=='seed'&&ui.tool!=='harvest')return null;
    if(ui.tool==='seed'&&(!ui.previewSeedItem||(self.bag[ui.previewSeedItem]??0)<1))return null;
    const stack=(ui as FarmingUI&{selectedStackId?:string|null}).selectedStackId??null;
    return JSON.stringify([self.acct,this.net.line,view.owner,view.space??'field',ui.tool,ui.selectedItem,stack,ui.crop,ui.previewSeedItem,ui.previewSeedSource]);
  }
  private farmContinuousWithin(p:FarmSweepPoint){const at=farmCellCenter(p.c,p.r);return Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=FARM_TOOL_REACH;}
  private farmContinuousAllowed(p:FarmSweepPoint){const ui=this.farmingUI,view=ui.view;return !!view&&(ui.tool==='seed'||ui.tool==='harvest')&&farmContinuousCell(view,ui.tool,p.c,p.r,ui.serverNow)&&farmContinuousPath(view,this.pos,p.c,p.r);}
  private updateFarmContinuous(){
    const source=this.farmContinuous.pointer;if(source===null)return;const pointer=this.input.manager.pointers[source];
    if(!pointer?.isDown||pointer.wasCanceled){this.farmContinuous.cancel();return;}
    const bounds=this.game.canvas.getBoundingClientRect(),x=bounds.left+pointer.x*bounds.width/this.game.scale.width,y=bounds.top+pointer.y*bounds.height/this.game.scale.height;
    if(document.elementFromPoint(x,y)!==this.game.canvas){this.farmContinuous.cancel();return;}
    const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y),point=this.farmAim(world.x/PX_PER_M,world.y/PX_PER_M);
    this.farmContinuous.move(source,point);this.farmContinuous.update();
  }
  private updatePinch() {
    const [p1,p2]=this.canvasTouches();
    if (p1?.isDown && p2?.isDown) {
      this.farmContinuous.cancel();
      this.campusTap=null;
      this.farmTap=null;
      if(this.giantHold)this.giantHold=null;if(this.farmingUI?.charging){this.farmingUI.cancel();this.farmInputSource=null;}
      const dist = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
      if (!this.pinchStart) this.pinchStart = { dist, idx: this.zoomIdx };
      else {
        const steps = Math.round(Math.log(dist / this.pinchStart.dist) / Math.log(1.6));
        this.setZoomIdx(this.pinchStart.idx + steps);
      }
    } else this.pinchStart = null;
  }

  // ---------------------------------------------------------------- camera / zoom

  /** Default 2× or 3× based on the viewport's shorter side, matching the reference camera scale. */
  private fitZoom() {
    const zoom = Math.min(3, Math.max(2, Math.round(Math.min(this.scale.width, this.scale.height) / 320)));
    this.setZoom(zoom);
  }

  private zoomStep(d: number) {
    this.setZoomIdx(this.zoomIdx + d);
  }

  /** Snap an arbitrary zoom (device px per world px) to the nearest level. */
  private setZoom(z: number) {
    let best = 0;
    ZOOMS.forEach((v, i) => {
      if (Math.abs(Math.log(v / z)) < Math.abs(Math.log(ZOOMS[best] / z))) best = i;
    });
    this.setZoomIdx(best);
  }

  private setZoomIdx(i: number) {
    this.zoomIdx = Phaser.Math.Clamp(i, 0, ZOOMS.length - 1);
    byId<HTMLButtonElement>('zoom-in').disabled = this.zoomIdx === ZOOMS.length - 1;
    byId<HTMLButtonElement>('zoom-out').disabled = this.zoomIdx === 0;
    this.applyZoom();
  }

  private applyZoom() {
    const z = ZOOMS[this.zoomIdx];
    this.cameras.main.setZoom(z);
    if(this.farmingUI?.view?.space==='greenhouse'){
      const w=Math.max(36*PX_PER_M+64,this.scale.width/z),h=Math.max(32*PX_PER_M+128,this.scale.height/z);
      this.cameras.main.setBounds(340*PX_PER_M-w/2,120*PX_PER_M-32-h/2,w,h);
    }
    else this.cameras.main.setBounds(0,0,this.world.widthM*PX_PER_M,this.world.heightM*PX_PER_M);
    this.volTag?.setScale(1 / z);
    for (const { text, label } of this.labels) {
      text.setScale(1 / z);
      text.setVisible(!this.level && !this.farmingUI?.active && z >= (LABEL_MIN_ZOOM[label.kind] ?? 0.5));
    }
  }

  // ---------------------------------------------------------------- player

  private makePlayerTextures() {
    this.look = storedLook();
    const tex = this.textures.addCanvas('player', buildAvatarSheet(this.look))!;
    for (let i = 0; i < SHEET_FRAMES; i++) tex.add(i, 0, i * CHAR_W, 0, CHAR_W, CHAR_H);
  }

  private wearLook(look: number, send = true) {
    if (!Number.isInteger(look) || look < 0 || look >= 1e6) return;
    if (this.look !== look) {
      this.look = look;
      const tex = this.textures.get('player') as Phaser.Textures.CanvasTexture;
      tex.context.clearRect(0, 0, tex.width, tex.height);
      tex.context.drawImage(buildAvatarSheet(look), 0, 0);
      tex.refresh();
    }
    try { localStorage.setItem('cziu.look', String(look)); } catch { /* private mode */ }
    this.me?.setLook(characterTexture(this,look));
    if (send) this.net.send({ t: 'look', look });
  }

  /** The way a move faces. On a bicycle a turn needs a clearly stronger new axis, so a stick wobbling near a diagonal
   * does not flip the bike and swing the rear rider from side to side. */
  private moveFacing(x: number, y: number, riding: boolean): Facing {
    const horizontal = this.facing === 'left' || this.facing === 'right';
    const keep = riding && (horizontal ? Math.abs(y) <= Math.abs(x) * 1.25 : Math.abs(x) <= Math.abs(y) * 1.25);
    const sideways = keep ? horizontal : Math.abs(x) > Math.abs(y);
    return sideways ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }

  private setFacing(f: Facing) {
    if (f === this.facing) return;
    this.facing = f;
  }

  private syncPlayer() {
    const px = this.pos.x * PX_PER_M;
    const py = this.pos.y * PX_PER_M;
    // stair / terrace / sunken plaza / bench seat (indoors the floor is flat)
    const lift = (this.level||this.farmingUI?.active ? 0 : liftPx(this.pos.x, this.pos.y)) + (this.seat?.lift ?? 0);
    this.player.setPosition(px, py - lift).setDepth(py);
    this.shadow.setPosition(px, py - lift - 1).setDepth(py - 0.5);
  }

  private teleport(x: number, y: number) {
    if(this.farmingUI?.active)return note('先从菜园菜单离开，再传送到校园');
    if (this.wonder?.active) return note('传送没有反应', '任务中不能传送');
    this.clearNav();
    this.fishing?.cancel();
    if (this.level) this.setLevel(null);
    if (this.riding) this.dismount();
    if (this.me?.sitting) this.getUp();
    this.stopAutoWalk();
    const free = this.world.nearestFree(x, y, PLAYER_RADIUS) ?? { x, y };
    this.pos = { x: free.x, y: free.y };
    this.net?.send({ t: 'tp', x: free.x, y: free.y });
    this.syncPlayer();
    this.cameras.main?.centerOn(this.player.x, this.player.y);
  }

  private resolveTarget(id: string | undefined): { x: number; y: number } | null {
    if (!id) return null;
    if(id==='campus_farm')return FARM_AREA.gate;
    if (id === 'fishing_hut') return { x: FISHING_HUT.x, y: FISHING_HUT.y + 2 };
    const spawn = this.world.meta.spawns.find((s) => s.id === id);
    if (spawn) return spawn;
    const label = this.world.meta.labels.find((l) => l.id === id);
    // buildings: arrive in front of the south facade rather than on the roof
    if (label) {
      const building = this.world.meta.buildings.some(b => b.id === label.id);
      return { x: label.x, y: label.y + (label.kind === 'building' ? (building ? 12 : 3) : 0) };
    }
    return null;
  }

  /** What casts a sun shadow and stands still (metres): plants, street lamps. */
  private readonly stillCasters: CasterQuery = (x0, y0, x1, y1, add) => {
    this.plants.casters(x0, y0, x1, y1, add);
    for (const l of this.lamps) if (l.x >= x0 && l.x <= x1 && l.y >= y0 && l.y <= y1) add({ x: l.x, y: l.y, rx: 0.6, ry: 0.18, cb: 5.6, ch: 0.4, tw: 0.14 });
  };

  /** People in a rectangle (metres): me, the NPCs and other players drawn now. */
  private readonly movingCasters: CasterQuery = (x0, y0, x1, y1, add) => {
    const person = (x: number, y: number) => { if (x >= x0 && x <= x1 && y >= y0 && y <= y1) add({ x, y, rx: 0.24, ry: 0.16, cb: 0, ch: 1.65, tw: 0 }); };
    person(this.pos.x, this.pos.y);
    this.npcs.eachDrawn(person);
    this.remotes.eachDrawn((X, Y) => person(X / PX_PER_M, Y / PX_PER_M));
    this.animals?.eachDrawn((x, y, dog) => { if (x >= x0 && x <= x1 && y >= y0 && y <= y1) add({ x, y, rx: dog ? 0.26 : 0.2, ry: 0.12, cb: 0, ch: dog ? 0.5 : 0.35, tw: 0 }); });
  };

  /** Collision = ground grid + props + plants; rebuilt whenever plants are removed or replaced. */
  private reblock() {
    this.world.rebuildBlocked();
    blockFishingHut(this.world);
    installFarmWorks(this.world);
    installFarmProcurement(this.world);
    installFarmSharing(this.world);
    this.props?.blockAll();
    this.structures?.blockAll();
    this.plants?.blockAll();
    this.navigator = null;
    this.navigationDirty = !!(this.route || this.autoWalk);
  }

  // ---------------------------------------------------------------- map pins (第九批 #5 #6)

  private minimap!: Minimap;
  private marksCache: { at: number; list: MapMark[] } = { at: 0, list: [] };
  private relationSpots: RelationSpot[] = [];

  /** Pins on the map and the minimap: the nav target, the errand steps to do, the leads (refreshed twice a second). */
  private mapMarks(): MapMark[] {
    const now = performance.now();
    if (now - this.marksCache.at < 500) return this.marksCache.list;
    const list: MapMark[] = [];
    for(const c of SPORTS_COURTS)list.push({x:c.rack[0],y:c.rack[1],color:c.sport==='football'?'#408963':'#d77c35',letter:c.sport==='football'?'足':'篮',text:c.name+' · 球架'});
    list.push({ x: FISHING_HUT.x, y: FISHING_HUT.y + 2, color: '#38b4af', letter: '鱼', text: `${FISHING_HUT.name} · 渔获收购与材料采集` });
    for(const p of FARM_DELIVERY_POINTS)list.push({x:p.x,y:p.y,color:'#6d8a44',letter:'菜',text:p.name});
    for(const p of FARM_SHARE_STATIONS)list.push({x:p.x,y:p.y+1,color:'#b38755',letter:'享',text:p.name});
    if (this.route) {
      const [x, y] = this.route.pts[this.route.pts.length - 1];
      list.push({ x, y, color: '#ea5415', letter: '', text: `导航：${this.route.name}` });
    }
    for (const q of this.play?.self?.quests ?? []) {
      if (q.step !== 1 && q.step !== 2) continue;
      const id = q.step === 1 ? q.from : q.to, t = this.resolveTarget(id);
      const l = this.world.meta.labels.find((x) => x.id === id);
      if (t) list.push({ x: t.x, y: t.y, color: q.step === 1 ? '#2f8fd8' : '#3aa05a', letter: q.step === 1 ? '取' : '送', text: `跑腿${q.step === 1 ? '取件' : '送达'}：${l?.name ?? id}` });
    }
    for (const m of this.sem?.leads() ?? []) list.push(m);
    for (const r of this.relationSpots) {
      const building = r.b ? this.world.meta.labels.find(l => l.id === r.b)?.name ?? r.b : null;
      list.push({ x: r.x, y: r.y, color: '#d6578c', letter: '友',
        text: `${r.name} · ${REL_NAME[r.kind]} · ${r.line}线${building ? ` · ${building} ${(r.f ?? 0) + 1}F` : ''}` });
    }
    this.marksCache = { at: now, list };
    return list;
  }

  /** other players drawn near by (metres) */
  private peerSpots(): [number, number][] {
    const out: [number, number][] = [];
    this.remotes.eachDrawn((X, Y) => out.push([X / PX_PER_M, Y / PX_PER_M]));
    return out;
  }

  // ---------------------------------------------------------------- navigation

  /** 七不思议: where a team member (peer id) stands now */
  peerPos(id: number) {
    return this.remotes.where(id);
  }

  private storyClock = false;
  private navGoal: { x: number; y: number; name: string } | null = null;
  private navStep = '';
  private navNotice: Phaser.Time.TimerEvent | null = null;
  private navigationDirty = false;

  private clearNav() {
    this.navNotice?.remove(false);
    this.navNotice = null;
    this.route?.gfx.destroy();
    this.route = null;
    this.navGoal = null;
    this.navStep = '';
    this.marksCache.at = -Infinity;
    byId('nav-banner').hidden = true;
  }

  private startNav(x: number, y: number, name: string) {
    if(this.farmingUI?.active)return note('在菜园中可直接点地行走；离开后再使用校园导航');
    if (this.wonder?.active) { this.clearNav(); return note('导航失灵了', '任务中不能导航'); }
    this.clearNav();
    this.navGoal = { x, y, name };
    let step = '';
    let pts: [number, number][] | null;
    const ib = this.level ? this.interiors?.get(this.level.b)?.at(this.level.f) : null;
    if (ib && this.level) {
      // 第九批 #20 indoors: to a spot on this floor; else down to 1F (stairs / lift), out of the nearest door, and on outside
      const fl = ib.floor(this.level.f);
      const sameFloor = ib.inside(x, y) && !fl.circleBlocked(x, y, 0.2);
      if (sameFloor) pts = floorRoute(fl, this.pos, [{ x, y }]);
      else if (this.level.f > 0) {
        const goals = [...ib.plan.stairs.filter(st => ib.leads(st, this.level!.f, false)).map((st) => ib.laneEnd(st, 'down')), ...ib.lifts.map((l) => ({ x: l.x, y: l.y }))];
        pts = floorRoute(fl, this.pos, goals);
        step = ib.plan.stairs.some(s=>s.exterior) ? `先沿门外楼梯下到一楼（现在 ${this.level.f+1}F）` : `先下楼（现在 ${this.level.f + 1}F，楼梯走到头就下一层，电梯按 E）`;
      } else {
        pts = floorRoute(fl, this.pos, ib.plan.doors.map((d) => ({ x: d.ix, y: d.iy })));
        step = '先从这个门出去';
      }
    } else {
      this.navigator ??= new Navigator(this.world);
      pts = this.navigator.route(this.pos.x, this.pos.y, x, y);
    }
    this.navStep = step;
    const banner = byId('nav-banner');
    banner.hidden = false;
    if (!pts) {
      this.navGoal = null;
      banner.textContent = `去不了「${name}」：没有找到可走的路`;
      this.navNotice = this.time.delayedCall(2500, () => { banner.hidden = true; this.navNotice = null; });
      return;
    }
    // breadcrumb dots every 1.2 m, drawn just above the ground
    // (indoors the dots lie on the floor plan, which hides the outdoor ground)
    const gfx = this.add.graphics().setDepth(this.level ? -190 : -300).setName(this.level ? 'in' : '').setData('navigation', true);
    this.route = { pts, name, gfx, trail: new NavigationTrail(pts) };
    this.drawNav();
  }

  private drawNav() {
    const route = this.route;
    if (!route) return;
    const { gfx, trail } = route;
    gfx.clear();
    for (let i = trail.consumed; i < trail.dots.length; i++) {
      const dot = trail.dots[i], px = Math.round(dot.x * PX_PER_M), py = Math.round(dot.y * PX_PER_M);
      gfx.fillStyle(0x3e2512, 1).fillRect(px - 3, py - 3, 6, 6);
      gfx.fillStyle(0xffd84a, 1).fillRect(px - 2, py - 2, 4, 4);
    }
    const [ex, ey] = trail.points[trail.points.length - 1];
    gfx.fillStyle(0x3e2512, 1).fillRect(ex * PX_PER_M - 7, ey * PX_PER_M - 7, 14, 14);
    gfx.fillStyle(0xea5415, 1).fillRect(ex * PX_PER_M - 5, ey * PX_PER_M - 5, 10, 10);
  }

  private updateNav() {
    if (!this.route) return;
    if (this.route.trail.advance(this.pos.x, this.pos.y)) {
      this.route.pts = this.route.trail.remaining();
      this.marksCache.at = -Infinity;
      this.drawNav();
    }
    const [ex, ey] = this.route.pts[this.route.pts.length - 1];
    const d = Math.hypot(ex - this.pos.x, ey - this.pos.y);
    const banner = byId('nav-banner');
    if (this.navStep) {
      banner.textContent = `前往「${this.route.name}」· ${this.navStep}`;
      return;
    }
    if (d < (this.level ? 1.5 : 4) && (this.level || this.navigator?.clearLine([this.pos.x, this.pos.y], [ex, ey]))) {
      const name = this.route.name;
      this.clearNav();
      banner.textContent = `已到达「${name}」`;
      banner.hidden = false;
      this.navNotice = this.time.delayedCall(2000, () => { banner.hidden = true; this.navNotice = null; });
      return;
    }
    banner.textContent = `前往「${this.route.name}」· 还有 ${Math.round(d)} m`;
  }

  // ---------------------------------------------------------------- interaction

  /**
   * The wall door of an enterable building the player stands at. These are the interior plan's doors, on the wall
   * itself: a door under a colonnade (教学楼) is reached by walking through the colonnade, not at its outer edge.
   */
  private findEntrance(): { b: string; d: InteriorDoor } | null {
    if (!this.interiors || this.level || this.riding) return null;
    const { x, y } = this.pos;
    let best: { b: string; d: InteriorDoor } | null = null, bs = Infinity;
    for (const ib of this.interiors.buildings.values()) {
      for (const d of ib.plan.doors) {
        const dx = x - d.x, dy = y - d.y;
        if (Math.abs(dx) > 6 + (d.reach ?? 0) || Math.abs(dy) > 6 + (d.reach ?? 0)) continue;
        const v = dx * d.nx + dy * d.ny, u = Math.abs(-dx * d.ny + dy * d.nx);
        if (v < -0.3 || v > 2.2 + (d.reach ?? 0) || u > d.w / 2 + 0.7) continue;
        const s = u + v;
        if (s < bs) { bs = s; best = { b: ib.id, d }; }
      }
    }
    return best;
  }

  /** The entrance whose landing the player stands on (≈ 2 m in front of the door, as wide as the steps). */
  private findDoor(): CampusDoor | null {
    const { x, y } = this.pos;
    let best: CampusDoor | null = null, bd = Infinity;
    if (this.level) return null;
    for (const b of this.world.meta.buildings) {
      if (!b.doors || Math.abs(b.c[0] - x) > 150 || Math.abs(b.c[1] - y) > 150) continue;
      for (const d of b.doors) {
        const dx = x - d.x, dy = y - d.y;
        const v = dx * d.nx + dy * d.ny, u = Math.abs(-dx * d.ny + dy * d.nx);
        const reach = d.grand ? 8.5 : 3.2;
        if (v < -0.5 || v > reach || u > d.w / 2 + (d.grand ? 6 : 1.5)) continue;
        const s = u + Math.abs(v - 1);
        if (s < bd) { bd = s; best = d; }
      }
    }
    return best;
  }

  private hutLabels: CampusLabel[] | null = null;

  /** The building whose footprint is within 3 m of the player, else a landmark/gate within 9 m. */
  private findNearby(): CampusLabel | null {
    const { x, y } = this.pos;
    const byId = new Map(this.world.meta.labels.map((l) => [l.id, l]));
    // 第九批: a shop in a small structure (超市、顺丰快递) has a label but no footprint
    this.hutLabels ??= this.world.meta.labels.filter((l) => l.kind === 'building' && !this.world.meta.buildings.some((b) => b.id === l.id));
    // Adjacent counters can overlap in range: choose the nearest, not the first label.
    let hut: CampusLabel | null = null, hutDist = 6.5;
    for (const l of this.hutLabels) {
      const d = Math.hypot(l.x - x, l.y + 1 - y);
      if (d < hutDist) { hut = l; hutDist = d; }
    }
    if (hut) return hut;
    if (this.nearDoor) {
      const l = byId.get(this.nearDoor.label);
      if (l) return l;
    }
    let best: CampusLabel | null = null, bd = 3;
    for (const b of this.world.meta.buildings) {
      const l = byId.get(b.id);
      if (!l || Math.abs(b.c[0] - x) > 150 || Math.abs(b.c[1] - y) > 150) continue;
      for (const r of b.rings) {
        const p = r.pts;
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const d = segDist(x, y, p[j][0], p[j][1], p[i][0], p[i][1]);
          if (d < bd) { bd = d; best = l; }
        }
      }
    }
    if (best) return best;
    bd = 9;
    for (const l of this.world.meta.labels) {
      if (l.kind !== 'landmark' && l.kind !== 'gate' && l.kind !== 'bridge') continue;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }

  // ---------------------------------------------------------------- interaction targets

  /** Priority: get off the bike / get up, then people, things you use, seats, bikes, signs, places, the water. */
  private findTarget(): Target | null {
    const { x, y } = this.pos;
    if(!this.level&&!this.wonder.active&&!this.riding&&!this.farmingUI.vehicle?.mounted&&!this.me.sitting&&!this.sports?.active&&!this.fishing?.active&&this.farmingUI.view?.space!=='greenhouse'&&Math.hypot(x-FARM_ENTRANCE_SIGN.x,y-FARM_ENTRANCE_SIGN.y)<=3)return {k:'farm-sign'};
    if(this.farmingUI?.active){
      const cart=this.farmCartUI.target();if(cart)return {k:'farm-cart',kind:cart};
      if(this.farmingUI.view?.space==='greenhouse'){
        if(Math.hypot(x-FARM_GREENHOUSE_AREA.exit.x,y-FARM_GREENHOUSE_AREA.exit.y)<3)return {k:'greenhouse-door',enter:false};
        if(this.farmingUI.view.mine&&Math.hypot(x-FARM_GREENHOUSE_AREA.trough.x,y-FARM_GREENHOUSE_AREA.trough.y)<3)return {k:'greenhouse-water'};
      }else{
        if(this.farmingUI.view?.tools.greenhouseOwned&&Math.hypot(x-FARM_GREENHOUSE.door.x,y-FARM_GREENHOUSE.door.y)<3)return {k:'greenhouse-door',enter:true};
        const repair=this.farmGreenhouse.nearestRepair(x,y);if(repair)return {k:'greenhouse-repair',target:repair};
      }
      if(this.farmingUI.view?.space!=='greenhouse'&&this.farmingUI.view?.mine&&Math.hypot(x-FARM_ENTRANCE_WELL.x,y-FARM_ENTRANCE_WELL.y)<3)return {k:'farm-water'};
      const garden=this.farmGarden.nearest(x,y);if(garden)return {k:'farm-garden',kind:garden.kind,c:garden.data.c,r:garden.data.r};
      const giant=this.farmGiants.nearest(this.pos,3);if(giant)return {k:'farm-giant',id:giant.id};
      const decor=this.farmDecorations.nearest(x,y);if(decor)return {k:'farm-decoration',c:decor.c,r:decor.r};
      const f=this.farmFacilities.nearest(x,y);if(f)return {k:'farm-facility',c:f.c,r:f.r};
      const wood=this.farmWoodland.nearest(x,y);if(wood)return {k:'farm-wood',id:wood.id};
      const tree=this.farmOrchard.nearest(x,y);if(tree)return {k:'farm-tree',c:tree.c,r:tree.r};
      const device=this.farmingUI.view?.devices?.map(d=>({d,at:farmCellCenter(d.c,d.r)})).filter(p=>Math.hypot(p.at.x-x,p.at.y-y)<3).sort((a,b)=>Math.hypot(a.at.x-x,a.at.y-y)-Math.hypot(b.at.x-x,b.at.y-y))[0]?.d;
      if(device)return {k:'farm-device',c:device.c,r:device.r};
      return Math.hypot(x-FARM_AREA.gate.x,y-FARM_AREA.gate.y)<=5?{k:'farm-gate'}:null;
    }
    if(this.farmDeliveryUI.target())return {k:'delivery-tricycle'};
    if(!this.level&&!this.wonder.active&&Math.hypot(x-FARM_AREA.gate.x,y-FARM_AREA.gate.y)<7)return {k:'farm-gate'};
    if(this.sports?.active)return null;
    const sportsCourt=this.sports?.near();
    if(sportsCourt&&!this.riding)return {k:'sports',name:sportsCourt.name,match:sportsCourt.match};
    const wt = this.wonder.target();
    if (wt) return { k: 'wonder', t: wt };
    if (this.level) return this.findInsideTarget();
    if (this.riding) return { k: 'dismount' };
    const share=this.sharingPublic()&&!this.me.sitting&&!this.fishing?.active?this.farmSharingLayer.nearest(x,y):null;
    if(share)return {k:'farm-share',station:share.station,slot:share.slot};
    const picnic=this.sharingPublic()&&(!this.me.sitting||this.picnicSeat)&&!this.fishing?.active?this.campusPicnicUI.target():null;
    if(picnic&&picnic.kind!=='lay')return {k:'campus-picnic',t:picnic};
    const delivery=FARM_DELIVERY_POINTS.find(p=>Math.hypot(p.x-x,p.y-y)<4);
    if(delivery)return {k:'farm-delivery',place:delivery.place};
    const board = this.nearPassengerBike(x, y);
    if (board) return { k: 'bike-board', b: board };
    if (this.me.sitting) return { k: 'getup' };
    if (this.fishing?.active) return { k: 'fish' };
    if (Math.hypot(x - BAND_RULES.x, y - BAND_RULES.y) < 10) return { k: 'band' };
    const farmShop = !this.wonder.active && nearFarmWork(x,y);
    if(this.millNearby()&&Math.hypot(x-496,y-130)<2.4)return {k:'farm-mill'};
    if (farmShop) return { k: 'farm-work', shop: farmShop };
    if (Math.hypot(x - FISHING_HUT.x, y - (FISHING_HUT.y + 2)) < 2.6) return { k: 'fishing-shop' };
    const fishingNode = FISHING_NODES.find(node => Math.hypot(x - node.x, y - node.y) < 2);
    if (fishingNode) return { k: 'fishing-gather', node: fishingNode.id, name: fishingNode.name };
    for (const b of this.interiors?.buildings.values() ?? []) for (const st of b.plan.stairs) {
      if (st.exterior && Math.hypot(x-b.arrival(st,false).x,y-b.arrival(st,false).y)<3) return {k:'exterior-stair',b:b.id,st};
    }
    if (this.nearNpc) return { k: 'npc', npc: this.nearNpc };
    if(this.forestryTarget&&this.canForestry())return {k:'campus-tree',tree:this.forestryTarget};
    // 第八批: an animal, the rescue station, an errand to do here
    const an = this.animals.nearest(x, y, 1.8);
    if (an) return { k: 'animal', a: an.a };
    if (Math.hypot(x - STATION.x, y - (STATION.y - 0.5)) < 3.2) return { k: 'station' };
    const qh = this.play.questHere();
    if (qh) return { k: 'quest', q: qh.q, text: qh.text };
    const mq = this.sem.mystHere();
    if (mq) return { k: 'myst', q: mq };
    let st: CampusStructure | null = null, sd = 2.2;
    for (const s of this.world.meta.structures ?? []) {
      if (s.t !== 'notice_board' && s.t !== 'vending') continue;
      const d = Math.hypot(s.x - x, s.y + 0.6 - y);
      if (d < sd) { sd = d; st = s; }
    }
    if (st) return st.t === 'vending' ? { k: 'vending', s: st } : { k: 'board', s: st };
    for (const s of this.world.meta.structures ?? []) {
      if (s.t === 'club_stall' && Math.abs(s.x - x) < 2.6 && y > s.y - 2.2 && y < s.y + 1.6) return { k: 'stall', id: s.k!, name: this.stalls.list.find((q) => q.id === s.k)?.name ?? null };
    }
    const sp = this.sem.spotNear();
    if (sp) return { k: 'search', sp };
    const bench = this.props.nearestBench(x, y, 1.4);
    if (bench) return { k: 'bench', p: bench };
    const bike = this.props.nearestBike(x, y, 2.2);
    if (bike) return { k: 'bike', b: bike };
    const sign = (this.world.meta.props ?? []).find((p) => p.t === 'signpost' && Math.hypot(p.x - x, p.y - y) < 1.6);
    if (sign) return { k: 'sign', p: sign };
    const ent = this.findEntrance();
    if (ent) return { k: 'enter', b: ent.b, door: ent.d };
    if (this.fishingWater && !this.wonder.active) return { k: 'fish' };
    if (this.nearby) return { k: 'label', l: this.nearby };
    const [dx, dy] = this.facingVec();
    if (waterAhead(this.world, x, y, dx, dy)) return { k: 'skip' };
    // Laying a picnic mat is the last thing E offers, so it never hides a person, a door or a sign on the lawn.
    if (picnic?.kind === 'lay') return { k: 'campus-picnic', t: picnic };
    return null;
  }

  private promptHtml(t: Target): string {
    const key = `<b>${this.joystick ? '点击' : 'E'}</b>`;
    const space = `<b>${this.joystick ? '点击' : '空格'}</b>`;
    const q = escapeHtml;
    switch (t.k) {
      case 'sports': return `${key}${t.match?'约一局':'拿球练习'} · ${q(t.name)}`;
      case 'dismount': return this.passenger ? `${key}从后座下车` : `${key}下车（乘客同时下车，闲置10分钟归位）`;
      case 'bike-board': return `${key}坐上双人自行车后座`;
      case 'getup': { const up = this.seat?.lie ? '起床' : '站起来'; return this.joystick ? `${space}${up}` : `${space}${up} · 方向键直接走开`; }
      case 'seat': return `${space}${t.s.lie ? '躺下' : '坐下'}（${q(t.s.what)}）`;
      case 'bunk-up': return `${key}爬上铺`;
      case 'search': return `${key}${q(t.sp.verb)}${t.sp.done ? '（今天翻过了）' : ''}`;
      case 'myst': return `${key}调查 · ${q(t.q.m.title)}${t.q.timeOk || !t.q.st.when ? '' : `（似乎要 ${t.q.st.when[0]}–${t.q.st.when[1]} 再来）`}`;
      case 'npc': return `${key}和${q(t.npc.def.tag.split(' · ')[0])}「${q(t.npc.def.name)}」说话`;
      case 'wonder': return `${key}${q(t.t.text)}`;
      case 'board': return `${key}看公告栏`;
      case 'stall': return t.name ? `${key}看看「${q(t.name)}」的摊位` : `${key}认领这个社团摊位`;
      case 'vending': return `${key}看看自动售货机`;
      case 'bench': return `${space}坐下（长椅）`;
      case 'bike': return `${key}骑双人自行车`;
      case 'delivery-tricycle':return `${key}${this.farmDeliveryUI.prompt()}`;
      case 'sign': return `${key}看路牌`;
      case 'skip': return `${key}打水漂`;
      case 'fish':
        if (this.fishing.session?.phase === 'fighting') return this.joystick ? '按住收线按钮 · 松手泄力' : '<b>按住空格</b>收线 · 松手泄力';
        if (this.fishing.session?.phase === 'bite') return `${key}咬钩了！立即提竿`;
        if (this.fishing.active) return '鱼饵已入水 · 等候咬钩';
        return `${key}甩出鱼竿 · 咬钩后提竿，按住空格收线`;
      case 'fishing-shop': return `${key}溪畔渔屋 · 售卖渔获`;
      case 'band': return `${key}果子乐队 · 演出与招募`;
      case 'farm-work': return `${key}${q(t.shop.name)} · ${t.shop.kind==='forge'?'升级农具':t.shop.kind==='seeds'?'买种 / 留种':t.shop.kind==='kitchen'?'料理加工':'喷灌 / 农机'}`;
      case 'farm-mill': return `${key}丰收磨坊 · 粮食加工`;
      case 'farm-gate': return `${key}${this.farmingUI.active?'返回校园':'进入菜园'}`;
      case 'farm-water':return `${key}补水`;
      case 'farm-sign':return `${key}查看素材说明`;
      case 'farm-decoration': return `${key}查看布置`;
      case 'farm-facility': return `${key}打开农田设施`;
      case 'farm-garden': return `${key}${t.kind==='tea'?'照料茶丛':'照料盆栽'}`;
      case 'farm-giant': return `${key}查看巨型作物`;
      case 'farm-tree': return `${key}查看果树`;
      case 'farm-wood': return `${key}照料林木`;
      case 'farm-device': return `${key}查看设备与覆盖范围`;
      case 'campus-tree': return `${key}采集${q(t.tree.name)}`;
      case 'greenhouse-door': return `${key}${t.enter?'进入温室':'返回农田'}`;
      case 'greenhouse-water': return this.farmingUI.personal.waterLeft>=farmWaterCapacity(this.farmingUI.personal.water)?'水壶已满':`${key}从水槽装满水壶`;
      case 'greenhouse-repair': return `${key}旧温室修复`;
      case 'farm-delivery': return `${key}${this.farmOrderBoxUI.prompt(t.place)}`;
      case 'canteen-shift': return `${key}${this.canteenShiftUI.prompt(t)}`;
      case 'farm-cart': return `${key}${this.farmCartUI.prompt(t.kind)}`;
      case 'campus-picnic': return `${key}${this.campusPicnicUI.prompt(t.t)}`;
      case 'farm-share': return `${key}丰收分享`;
      case 'fishing-gather': return `${key}采集${q(t.name)}`;
      case 'label':
        if (counterShopAt(t.l.id)) return `${key}在「${q(t.l.name)}」点单`;
        return this.nearDoor ? `${q(this.nearDoor.name)} · ${key}查看「${q(t.l.name)}」` : `${key}查看「${q(t.l.name)}」`;
      case 'enter': return `${q(t.door.name)} · ${key}进入「${q(this.interiors!.get(t.b)!.plan.name)}」`;
      case 'exit': return `${key}从${q(t.door.name)}出去`;
      case 'climb': return `${t.up ? '上楼梯' : '下楼梯'} · 走到头就到 ${this.level!.f + (t.up ? 2 : 0)}F（或按${key}）`;
      case 'lift': return `${key}坐电梯（现在 ${this.level!.f + 1}F）`;
      case 'exterior-stair': return `${key}走室外楼梯（1–3F）`;
      case 'room': return this.currentDormRoom() ? `${key}${t.name === '待编号' ? '为宿舍填写房号' : `查看房号「${q(t.name)}」`}` : `${key}看看「${q(t.name)}」`;
      case 'animal': return `${key}和「${q(t.a.name)}」玩`;
      case 'station': return `${key}小动物救助站`;
      case 'quest': return `${key}${q(t.text)}`;
    }
  }

  // ---------------------------------------------------------------- V2: inside a building

  private async loadInteriors() {
    try {
      const data = await assetJson<InteriorsData>(`${import.meta.env.BASE_URL}campus/interiors.json`);
      this.interiors = new Interiors(data);
      this.interior = new InteriorLayer(this, this.interiors, Math.max(1, Math.round(this.dpr)),
        (b, f, r) => this.roomLabel(b, f, r));
      this.exteriorStairs = new ExteriorStairs(this, this.interiors);
      this.exteriorStairs.show(!this.level);
      // a reconnect / reload inside a building: the server said where we are before the plans arrived
      if (this.level) this.interior.show(this.level.b, this.level.f);
    } catch { /* no interiors: buildings stay closed */ }
  }

  /** What the player collides with right now. */
  private blocker(): Blocker {
    if(this.farmingUI?.active&&this.farmCollision)return this.farmCollision;
    const fl = this.level && this.interiors?.floor(this.level.b, this.level.f);
    return fl ? this.wonder.blocker(fl, this.level!.b, this.level!.f) : this.world;
  }

  private findInsideTarget(): Target | null {
    const ib = this.interiors?.get(this.level!.b)?.at(this.level!.f);
    if (!ib) return null;
    if (this.me.sitting) return { k: 'getup' };
    const { x, y } = this.pos;
    const qh = this.play.questHere();
    if (qh) return { k: 'quest', q: qh.q, text: qh.text };
    if (this.level!.f === 0) {
      const d = ib.doorNear(x, y, 2.6);
      if (d) return { k: 'exit', door: d };
    }
    const lift = ib.liftNear(x, y, 1.6);
    if (lift) return { k: 'lift', st: lift.st };
    const canteenTarget=this.canteenShiftUI.target();
    if(canteenTarget)return {k:'canteen-shift',...canteenTarget};
    const window = ib.floor(this.level!.f).items.find(i => i.t.startsWith('serving_') && Math.hypot(Math.max(0,Math.abs(x-i.x)-i.w/2),Math.max(0,Math.abs(y-i.y)-i.d/2))<1.8);
    if (window) return { k:'room',name:'食堂打饭窗口',type:'dining' };
    const mq = this.sem.mystHere();
    if (mq) return { k: 'myst', q: mq };
    const sp = this.sem.spotNear();
    if (sp) return { k: 'search', sp };
    // beside a bunk E climbs to the upper one (Space: the lower, findSeat)
    const bunk = bunkNear(ib.floor(this.level!.f), x, y);
    if (bunk) return { k: 'bunk-up', s: bunk.upper };
    // seats are Space's (findSeat): in a dining hall full of chairs E must still reach the room card (打饭)
    const spot = ib.stairAt(x, y);
    if (spot) {
      const up = spot.lane === 'up';
      return ib.leads(spot.st, this.level!.f, up) ? { k: 'climb', up, st: spot.st } : null;
    }
    const r = ib.roomAt(x, y);
    if (r) {
      const [type] = r.f[Math.min(this.level!.f, r.f.length - 1)];
      if (type === 'corridor' || type === 'stairs') return null;
      return { k: 'room', name: this.roomLabel(ib.id, this.level!.f, r), type };
    }
    const h = ib.hallAt(x, y);
    if (h) return { k: 'room', name: ib.floor(this.level!.f).hallName(h), type: ib.floor(this.level!.f).hallKind(h) };
    return null;
  }

  /** Change level locally (and tell the server unless it told us). */
  private setLevel(l: Level | null, tell = false) {
    this.clearForestry();this.clearRemoteForestry();
    this.fishing?.cancel();
    this.level = l;
    byId('tip').hidden = true;
    this.exteriorStairs?.show(!l);
    if (l) this.interior?.show(l.b, l.f);
    else this.interior?.hide();
    this.player.setName(l ? 'in' : '');
    this.weather.indoors = !!l;
    this.applyZoom(); // outdoor place names off indoors
    // 第九批 #20: changed floor / went out with a route on: the next leg
    if (this.navGoal) { const g = this.navGoal; this.startNav(g.x, g.y, g.name); }
    if (tell) this.net.send({ t: 'level', b: l?.b ?? null, f: l?.f ?? 0, x: this.pos.x, y: this.pos.y });
  }

  private enter(b: string, d: InteriorDoor) {
    if (!this.wonder.canEnter(b)) return note('门打不开', '现在还进不去这栋楼');
    const ib = this.interiors?.get(b);
    if (!ib) return;
    if (this.riding) this.dismount();
    if (this.me.sitting) this.getUp();
    this.stopAutoWalk();
    // arriving a step inside the door
    const at = ib.floor(0).nearestFree(d.ix, d.iy, 0.3) ?? { x: d.ix, y: d.iy };
    this.pos = { ...at };
    this.facing = Math.abs(d.nx) > Math.abs(d.ny) ? (d.nx > 0 ? 'left' : 'right') : d.ny > 0 ? 'up' : 'down';
    this.setLevel({ b, f: 0 }, true);
    this.syncPlayer();
    this.cameras.main.centerOn(this.player.x, this.player.y);
    note(`进入「${ib.plan.name}」`, ib.plan.stairs.some(s=>s.exterior) ? `${ib.floors} 层 · 东门、南门旁的室外楼梯通往各层；室内没有楼梯` : `${ib.floors} 层 · 屋顶掀开了；走上楼梯间的梯段换层，电梯能直达，往门外走就出去了`);
  }

  private exitBuilding(d: InteriorDoor) {
    if (!this.wonder.canExit()) return note('门从外面锁住了', '先解决眼前的事');
    // Outdoor stairs are solid: return to their foot, where this entrance can be used again.
    const distance = (d.reach ?? 0) + 1.8;
    const landing = { x: d.x + d.nx * distance, y: d.y + d.ny * distance };
    const out = this.world.nearestFree(landing.x, landing.y, 0.3) ?? landing;
    this.pos = { ...out };
    this.facing = Math.abs(d.nx) > Math.abs(d.ny) ? (d.nx > 0 ? 'right' : 'left') : d.ny > 0 ? 'down' : 'up';
    this.setLevel(null, true);
    this.syncPlayer();
  }

  /** Climb one floor by a stair core: arrive on the landing above / below, beside the other flight's foot. */
  private climb(st: InteriorStair, up: boolean) {
    const l = this.level, ib = l && this.interiors?.get(l.b);
    if (!l || !ib) return;
    const source = ib.at(l.f);
    st = source.stairById.get(st.id) ?? st;
    const f = l.f + (up ? 1 : -1);
    const target = ib.at(f), dest = target.stairById.get(st.id);
    if (!source.leads(st, l.f, up) || !dest || performance.now() < this.climbAt) return;
    this.climbAt = performance.now() + 700;
    const a = target.arrival(dest, up);
    const at = ib.floor(f).nearestFree(a.x, a.y, 0.3, 2) ?? { x: a.x, y: a.y };
    this.pos = { ...at };
    this.facing = Math.abs(a.dx) > Math.abs(a.dy) ? (a.dx < 0 ? 'left' : 'right') : a.dy < 0 ? 'up' : 'down';
    this.setLevel({ b: l.b, f }, true);
    this.syncPlayer();
    note(`${f + 1}F`, `${ib.plan.name} · ${up ? '上楼' : '下楼'}`, 1200);
  }

  /** The lift's buttons: any floor. */
  private showLift(st: InteriorStair) {
    const l = this.level!, ib = this.interiors!.get(l.b)!;
    const actions: CardAction[] = [];
    for (let f = ib.floors - 1; f >= 0; f--) {
      if (f === l.f) continue;
      if (!ib.at(f).stairById.get(st.id)?.lift) continue;
      actions.push({ label: `${f + 1}F`, run: () => this.ride(st, f) });
    }
    this.card.show({ title: '电梯', tag: `${ib.plan.name} · 现在 ${l.f + 1}F`, pages: [[para('按一下要去的楼层。')]], actions });
  }

  private showExteriorStair(id: string, st: InteriorStair) {
    const b=this.interiors!.get(id)!;
    this.card.show({title:'室外楼梯',tag:b.plan.name,pages:[[para('沿门外楼梯前往餐厅楼层，也可以从各层门外的梯段逐层上下。')]],
      actions:Array.from({length:b.floors},(_,f)=>({label:`步行至 ${f+1}F`,run:()=>{
        const a=b.arrival(st,f>0),at=b.floor(f).nearestFree(a.x,a.y,.3,2)??a;
        this.pos={x:at.x,y:at.y};this.setLevel({b:id,f},true);this.syncPlayer();this.cameras.main.centerOn(this.player.x,this.player.y);
      }}))});
  }

  private ride(st: InteriorStair, f: number) {
    const l = this.level, ib = l && this.interiors?.get(l.b);
    const target = ib?.at(f), dest = target?.stairById.get(st.id);
    const door = dest && target?.liftDoor(dest);
    if (!l || !ib || !door || f === l.f || f < 0 || f >= ib.floors) return;
    const at = ib.floor(f).nearestFree(door.x, door.y, 0.3, 2) ?? door;
    this.pos = { x: at.x, y: at.y };
    this.setLevel({ b: l.b, f }, true);
    this.syncPlayer();
    this.audio.play('coin');
    note(`${f + 1}F`, `${ib.plan.name} · 叮，电梯到了`, 1400);
  }

  private roomLabel(b: string, f: number, room: InteriorRoom): string {
    const [type,name]=room.f[Math.min(f,room.f.length-1)];
    return type==='toilet'&&!b.startsWith('dorm_') ? washroomTitle(washroomKind(b,room.id,name)) : this.dormRooms.label(b,f,room);
  }

  private currentDormRoom() {
    const l = this.level, ib = l && this.interiors?.get(l.b)?.at(l.f);
    const r = ib?.roomAt(this.pos.x, this.pos.y);
    return l && ib && r && isStudentDorm(l.b, l.f, r) ? { b: l.b, f: l.f, room: r.id, building: ib.plan.name } : null;
  }

  private showRoomCard(name: string, type: string, pickedRoom?: number | null) {
    const current = this.currentDormRoom();
    if (current && (pickedRoom === undefined || pickedRoom === current.room)) { this.dormRooms.open(); return; }
    const ib = this.interiors!.get(this.level!.b)!;
    const TYPE: Record<string, string> = {
      classroom: '教室', lecture: '阶梯教室 / 报告厅', computer: '机房', electronics: '电子实训室', machining: '加工实训区', office: '办公室',
      meeting: '会议室', reading: '阅览室 / 自习室', stacks: '书库', exhibit: '展厅', kitchen: '厨房', storage: '储藏 / 设备间', toilet: '卫生间',
      atrium: '大厅', dining: '餐厅', cafe: '咖啡 / 小吃', service: '学生服务中心', lobby: '门厅 / 休息区', balcony: '阳台', dorm: '宿舍',
    };
    const rows: Node[] = [row('类型', TYPE[type] ?? type), row('位置', `${ib.plan.name} · ${this.level!.f + 1} 楼`)];
    if(type==='toilet'&&!ib.id.startsWith('dorm_')){
      const fl=ib.floor(this.level!.f),id=pickedRoom??fl.b.roomAt(this.pos.x,this.pos.y)?.id;
      const items=fl.items.filter(it=>fl.b.regionIdAt(it.x,it.y)===id);
      const count=(prefix:string)=>items.filter(it=>it.t.startsWith(prefix)).length;
      const facilities=[`${count('public_wc_stall')} 个独立隔间`,`${count('public_wc_basin')} 处洗手台`];
      const urinals=count('public_wc_urinal');if(urinals)facilities.push(`${urinals} 处带挡板小便池`);
      rows.push(row('设施',facilities.join(' · ')),para('隔间内配有纸巾架、挂钩与垃圾桶；洗手区配有镜子和洗手液。','dim'));
      this.card.show({title:name,tag:`${ib.plan.name} ${this.level!.f+1}F`,pages:[rows]});
      return;
    }
    const actions: CardAction[] = [];
    if (ib.id === 'gyhlw') {
      const nearby=this.findSeat();
      if(nearby?.k==='seat'&&nearby.s.facing) actions.push({label:`坐在${nearby.s.what}上`,run:()=>this.sitOnSeat(nearby.s)});
    }
    if (type === 'dorm' && typeof pickedRoom === 'number' && isStudentDorm(ib.id, this.level!.f, ib.at(this.level!.f).roomById.get(pickedRoom)!)) {
      rows.push(para('进入这间宿舍后，可填写或修改房号。'));
      this.card.show({ title: name, tag: `${ib.plan.name} ${this.level!.f + 1}F`, pages: [rows] });
      return;
    }
    // 第八批: rate the canteen and buy a meal in its dining hall
    const serviceFloor = (ib.id === 'canteen1' || ib.id === 'canteen2') && this.level!.f >= 2;
    if (!serviceFloor && (ib.id === 'canteen1' || ib.id === 'canteen2')) {
      rows.push(this.play.ratingRow(ib.id));
      actions.push({ label: '店铺评价', run: () => this.play.openRating(ib.id, this.level!.f + 1) });
      if(this.level!.f===0)actions.push({label:'食堂采购',run:()=>this.farmingUI.openOrders(ib.id)});
      for (const sh of shopsAt(ib.id)) actions.push({ label: SHOPS[sh].verb ?? '买东西', run: () => this.play.shopCard(sh) });
    }
    if (!serviceFloor) actions.push(...this.sem.placeActions(ib.id));
    this.card.show({ title: name, tag: `${ib.plan.name} ${this.level!.f + 1}F`, pages: [rows], actions });
  }

  private facingVec(): [number, number] {
    return this.facing === 'left' ? [-1, 0] : this.facing === 'right' ? [1, 0] : this.facing === 'up' ? [0, -1] : [0, 1];
  }
  /** Scene equipment taps commit on release; identity stays fixed while the player may keep walking. */
  private farmTapKey(target:FarmTapTarget):string|null {
    if(target.kind==='farm-cart')return this.farmCartUI.interactionKey(target.action);
    const view=this.farmingUI.view;if(!view)return null;
    if(target.kind==='repair'){
      const state=view.restoration;if(!state||state.phase==='complete'||view.space==='greenhouse')return null;
      return JSON.stringify([state.phase,state.reserved,state.wood,state.stone,state.deliveryDone,target.target==='bench'?null:state.hits[target.target]]);
    }
    const {c,r}=target;
    if(target.kind==='tree-move')return this.farmingUI.treeMoveKey();
    if(target.kind==='planter-move')return this.farmingUI.planterMoveKey();
    if(target.kind==='mushroom-place')return this.farmingUI.mushroomLogPlacementKey();
    if(target.kind==='magma-place')return this.farmingUI.magmaBedPlacementKey();
    if(target.kind==='sapling-place')return this.farmingUI.saplingPlacementKey();
    if(target.kind==='truffle-place')return this.farmingUI.trufflePlacementKey();
    if(target.kind==='harvester-place')return this.farmingUI.harvesterPlacementKey();
    if(target.kind==='harvester-bag')return this.farmingUI.harvesterKey(c,r);
    if(target.kind==='visit-footprint'){const e=this.farmVisitsLayer.byId(target.id);return e?`${e.owner}:${e.space}:${e.recordId}:${e.by}`:null;}
    if(target.kind==='truffle-pig')return this.farmingUI.truffleShelterKey(c,r);
    if(target.kind==='truffle-spot')return farmTrufflePointKey(this.farmingUI.personal.truffle,farmTruffleCurrent(this.farmingUI.personal.truffle));
    if(target.kind==='decoration')return this.farmingUI.decorationTargetKey(c,r,target.dir);
    if(target.kind==='wood'||target.kind==='wood-tapper')return this.farmingUI.woodTargetKey(target.id);
    if(target.kind==='facility'&&view.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='truffle_shelter'))return this.farmingUI.truffleShelterKey(c,r);
    if(target.kind==='facility'&&view.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='harvester_hut'))return this.farmingUI.harvesterKey(c,r);
    if(target.kind==='facility'){const key=this.farmingUI.furnaceKey(c,r)??this.farmingUI.byproductKey(c,r);if(key)return key;}
    if(target.kind==='facility'){const f=view.facilities?.find(f=>f.c===c&&f.r===r&&f.kind==='magma_bed');if(f)return farmMagmaBedKey(f);}
    if(target.kind==='facility'){const f=view.facilities?.find(f=>f.c===c&&f.r===r);return f?JSON.stringify([f.id,f.kind,f.job?.startedAt,f.job?.output,f.resource?.batchId,f.resource?.sample,f.resource?.status,f.mushroomLog?.batchId,f.mushroomLog?.status,f.mushroomLog?.product?.item,f.mushroomLog?.product?.count,f.mushroomLogAppearance?.status]):null;}
    if(target.kind==='device'){const d=view.devices?.find(d=>d.c===c&&d.r===r);return d?JSON.stringify([d.id,d.kind,d.scarecrowVariant,d.hat,d.attachment,d.fertilizer,d.fertilizerCount]):null;}
    if(target.kind==='tree'){const t=view.trees?.find(t=>t.c===c&&t.r===r);return t?JSON.stringify([t.id,t.kind,t.c,t.r,t.revision??0]):null;}
    if(target.kind==='tea'){const t=view.tea?.find(t=>t.c===c&&t.r===r);return t?JSON.stringify([t.id,t.potId,t.revision]):null;}
    if(target.kind==='pot'){const p=view.pots?.find(p=>p.c===c&&p.r===r);return p?JSON.stringify([p.id,p.plantId,p.crop?.cycle,p.revision,p.tea?.id,p.tea?.revision]):null;}
    const p=view.plots.find(p=>p.c===c&&p.r===r);return p&&farmLiveTrellis(p)?JSON.stringify([p.crop,p.cycle]):null;
  }
  private validFarmTap(tap:FarmTap):boolean {
    const ui=this.farmingUI,view=ui.view,target=tap.target,at=target.kind==='farm-cart'?this.farmCartUI.inspect().cart:target.kind==='repair'?farmRestorationPoint(target.target):target.kind==='harvester-bag'||target.kind==='facility'&&view?.facilities?.some(f=>f.c===target.c&&f.r===target.r&&f.kind==='harvester_hut')?farmHarvesterDoor(target.c,target.r):target.kind==='truffle-pig'?(this.farmTruffle.inspect().pig??farmTruffleDoor(target.c,target.r)):target.kind==='facility'&&view?.facilities?.some(f=>f.c===target.c&&f.r===target.r&&f.kind==='truffle_shelter')?farmTruffleDoor(target.c,target.r):farmCellCenter(target.c,target.r);
    const gateHold=target.kind==='decoration'&&!ui.previewDecoration&&!ui.previewFloor&&tap.tool!=='pickaxe'&&view?.decorations?.some(d=>d.kind==='gate'&&d.c===target.c&&d.r===target.r);
    const treeHold=(target.kind==='tree'||target.kind==='wood'||target.kind==='wood-tapper')&&!ui.previewTree&&!ui.previewWoodSeed&&!ui.previewTreeFertilizer&&!ui.previewTapper;
    const planterHold=(target.kind==='tea'||target.kind==='pot')&&!ui.previewTea&&!ui.previewPot;
    const mushroomHold=target.kind==='truffle-pig'||target.kind==='facility'&&view?.facilities?.some(f=>f.c===target.c&&f.r===target.r&&(f.kind==='blessing_statue'||f.kind==='mushroom_log'||f.kind==='truffle_shelter'||f.kind==='magma_bed'));
    return !!view&&ui.active&&this.play.self?.acct===tap.acct&&view.owner===tap.owner&&(view.space??'field')===tap.space&&
      ui.selectedItem===tap.item&&ui.tool===tap.tool&&!ui.vehicle?.mounted&&(!ui.previewMove||target.kind==='planter-move')&&!this.frozen()&&!this.editor.active&&this.net.online&&!document.hidden&&
      !this.pinchStart&&performance.now()-tap.at<=(gateHold||treeHold||planterHold||mushroomHold?1800:600)&&Math.hypot(at.x-this.pos.x,at.y-this.pos.y)<=(tap.target.kind==='repair'?5:FARM_TOOL_REACH)&&this.farmTapKey(tap.target)===tap.key;
  }
  private beginFarmTap(pointer:Phaser.Input.Pointer,target:FarmTapTarget){
    const view=this.farmingUI.view,acct=this.play.self?.acct,key=this.farmTapKey(target);this.downAt=null;
    if(!view||acct===undefined||key===null||this.canvasTouches().length>1)return;
    const tap:FarmTap={target,key,pointer:pointer.id,x:pointer.x,y:pointer.y,at:performance.now(),acct,owner:view.owner,space:view.space??'field',item:this.farmingUI.selectedItem,tool:this.farmingUI.tool};
    this.farmTap=this.validFarmTap(tap)?tap:null;
  }
  private releaseFarmTap(pointer:Phaser.Input.Pointer){
    const tap=this.farmTap;if(!tap||tap.pointer!==pointer.id)return;this.farmTap=null;
    if(pointer.wasCanceled||pointer.rightButtonReleased()||Math.hypot(pointer.x-tap.x,pointer.y-tap.y)>12*this.dpr||!this.validFarmTap(tap))return;
    const target=tap.target,ui=this.farmingUI;
    if(target.kind==='repair'){ui.useRestoration(target.target);return;}
    if(target.kind==='farm-cart'){this.farmCartUI.use(target.action);return;}
    const {c,r}=target;
    if(target.kind==='tree-move'){ui.placeTreeMove(c,r,tap.key);return;}
    if(target.kind==='planter-move'){ui.placePlanterMove(c,r,tap.key);return;}
    if(target.kind==='mushroom-place'){ui.placeMushroomLog(c,r,tap.key);return;}
    if(target.kind==='magma-place'){ui.placeMagmaBed(c,r,tap.key);return;}
    if(target.kind==='sapling-place'){ui.placeSapling(c,r,tap.key);return;}
    if(target.kind==='truffle-place'){ui.placeTruffleShelter(c,r,tap.key);return;}
    if(target.kind==='harvester-place'){ui.placeHarvester(c,r,tap.key);return;}
    if(target.kind==='harvester-bag'){ui.openHarvester(c,r,true);return;}
    if(target.kind==='visit-footprint'){this.farmVisitsUI.wave(target.id);return;}
    if(target.kind==='truffle-pig'){ui.openFacility(c,r,performance.now()-tap.at>=450);return;}
    if(target.kind==='truffle-spot'){if(ui.tool==='hoe'){const at=farmCellCenter(c,r);this.truffleDig.begin(c,r,tap.key,this.farmAim(at.x,at.y).dir);}else note('选锄头点松露痕迹挖取');return;}
    if(target.kind==='decoration'){
      const gate=ui.view?.decorations?.find(d=>d.c===c&&d.r===r&&d.kind==='gate');
      if(gate&&!ui.previewDecoration&&!ui.previewFloor&&tap.tool!=='pickaxe'&&performance.now()-tap.at>=450)ui.openDecoration(c,r);
      else ui.useDecoration(c,r,target.dir,tap.key);
    }
    else if(target.kind==='wood'){if(!ui.previewWoodSeed&&!ui.previewTreeFertilizer&&!ui.previewTapper&&performance.now()-tap.at>=450)ui.openWoodTree(target.id);else ui.useWoodTree(target.id,tap.key);}
    else if(target.kind==='wood-tapper'){if(!ui.previewTreeFertilizer&&!ui.previewTapper&&!ui.previewWoodSeed&&performance.now()-tap.at>=450)ui.openWoodTree(target.id);else ui.useWoodTapper(target.id,tap.key);}
    else if(target.kind==='facility'){if(performance.now()-tap.at>=450&&ui.view?.facilities?.some(f=>f.c===c&&f.r===r&&(f.kind==='blessing_statue'||f.kind==='mushroom_log'||f.kind==='truffle_shelter'||f.kind==='magma_bed')))ui.openFacility(c,r,true);else if(!ui.useFacilityItem(c,r))ui.openFacility(c,r);}
    else if(target.kind==='device'){if(!ui.useDeviceItem(c,r))ui.openDevice(c,r);}
    else if(target.kind==='tree')ui.useTree(c,r,!ui.previewTree&&performance.now()-tap.at>=450);
    else if(target.kind==='tea')ui.useTea(c,r,performance.now()-tap.at>=450);
    else if(target.kind==='pot')ui.usePot(c,r,performance.now()-tap.at>=450);
    else ui.useTrellis(c,r);
  }
  private beginGiant(giant:FarmGiantView,source:number|'keyboard'){
    const view=this.farmingUI.view;if(this.giantHold||this.farmingUI.charging||!view?.mine||!this.play.self||this.farmingUI.tool!=='axe'||this.farmingUI.vehicle?.mounted||farmGiantDistance(giant,this.pos)>5||performance.now()-this.lastGiantRelease<farmToolDuration(620,this.farmingUI.toolEffect('axe')))return false;
    this.farmingUI.closeDevice();const at=farmGiantCenter(giant),dx=at.x-this.pos.x,dy=at.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3;
    this.giantHold={toolGrade:this.farmingUI.personal.axe??0,toolRevision:this.farmingUI.toolRevision('axe'),id:giant.id,owner:view.owner,acct:this.play.self.acct,dir,source};this.facing=DIRS[dir];return true;
  }
  private releaseGiant(cancelled=false){
    const hold=this.giantHold;this.giantHold=null;if(!hold||cancelled)return;
    const view=this.farmingUI.view,g=this.farmGiants.byId(hold.id);
    if(hold.toolGrade!==(this.farmingUI.personal.axe??0)||hold.toolRevision!==this.farmingUI.toolRevision('axe')||!g||!view?.mine||view.owner!==hold.owner||this.play.self?.acct!==hold.acct||this.farmingUI.tool!=='axe'||this.farmingUI.vehicle?.mounted||farmGiantDistance(g,this.pos)>5||!this.net.online||this.frozen())return;
    this.lastGiantRelease=performance.now();this.farmAction={durationScale:farmToolSpeed(this.farmingUI.toolEffect('axe')),tool:'axe',dir:hold.dir,grade:this.farmingUI.personal.axe??0,at:this.lastGiantRelease};this.net.send({t:'farm',op:'giant-hit',toolRevision:hold.toolRevision,id:hold.id,rid:crypto.randomUUID()});
  }

  private farmAim(x?:number,y?:number):{c:number;r:number;dir:number} {
    const [fx,fy]=this.facingVec();
    const tx=x??this.pos.x+fx*1.5,ty=y??this.pos.y+fy*1.5;
    const cell=farmCellAt(tx,ty),center=farmCellCenter(cell.c,cell.r),dx=center.x-this.pos.x,dy=center.y-this.pos.y;
    const dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3;
    return {...cell,dir};
  }
  private currentFarmPose(now:number,dir:number):FarmPose|null {
    const gardenPose=this.dormGarden?.pose(now);if(gardenPose)return gardenPose;
    if(this.trufflePose&&this.truffleDig.working){const age=now-this.trufflePose.at;if(age<this.trufflePose.duration)return{tool:'hoe',grade:this.farmingUI.personal.hoe,dir:this.trufflePose.dir,charging:false,progress:Math.min(1,age/this.trufflePose.duration)};}
    const picnic=this.picnicPose;
    if(picnic&&!this.farmingUI.active&&!this.me.sitting&&!this.riding&&now-picnic.at<farmActionDuration(picnic.tool)&&Math.hypot(this.pos.x-picnic.x,this.pos.y-picnic.y)<.15)return {tool:picnic.tool,grade:0,dir:picnic.dir,progress:(now-picnic.at)/farmActionDuration(picnic.tool),charging:false};
    this.picnicPose=null;
    const tapper=this.campusTapperAction;
    if(tapper&&!this.farmingUI.active&&this.canCampusTapper()&&now-tapper.at<farmActionDuration(tapper.tool))return {tool:tapper.tool,dir:tapper.dir,grade:0,progress:(now-tapper.at)/farmActionDuration(tapper.tool),charging:false};
    this.campusTapperAction=null;
    const forest=this.forestryAction;
    if(forest&&!this.farmingUI.active&&this.canForestry()&&Math.hypot(this.pos.x-forest.x,this.pos.y-forest.y)<.15&&now-forest.at<farmActionDuration('axe',forest.durationScale))return {tool:'axe',grade:forest.grade,dir:forest.dir,progress:(now-forest.at)/farmActionDuration('axe',forest.durationScale),charging:false};
    this.forestryAction=null;
    if(!this.farmingUI.active||this.farmingUI.vehicle?.mounted){this.farmAction=null;return null;}
    if(this.refillPose){
      if(now-this.refillPose.at<900&&Math.hypot(this.pos.x-this.refillPose.x,this.pos.y-this.refillPose.y)<.15&&!this.frozen())return {tool:'water',grade:this.farmingUI.personal.water,dir:this.refillPose.dir,progress:(now-this.refillPose.at)/900,charging:false,refilling:true};
      this.refillPose=null;
    }
    const tool=this.farmingUI.tool,p=this.farmingUI.personal;
    if(this.farmingUI.charging&&tool){
      const grade=tool==='scythe'?this.farmingUI.scytheGrade:tool==='hoe'||tool==='water'||tool==='axe'||tool==='pickaxe'?p[tool]??0:0;
      return {tool,grade,dir:this.farmingUI.chargeTarget?.dir??dir,charging:true,progress:Math.min(1,(now-this.farmHoldAt)/Math.max(this.farmingUI.chargeStepMs,this.farmingUI.chargeStepMs*(grade===4&&this.farmingUI.previewToolEffect==='reaching'?5:grade)))};
    }
    const action=this.farmAction;
    if(action&&now-action.at<farmActionDuration(action.tool,action.durationScale))return {...action,charging:false,progress:Math.min(1,(now-action.at)/farmActionDuration(action.tool,action.durationScale))};
    this.farmAction=null;return null;
  }
  private sharingPublic():boolean {
    return !this.level&&!this.farmingUI?.active&&!this.wonder?.active&&(this.net?.line??1)<FARM_SHARE_RULES.publicLineLimit;
  }
  private gardenContext(){return `${this.play.self?.acct??''}:${this.net.line}:${this.level?.b??''}:${this.level?.f??''}:${this.farmingUI.view?.owner??''}:${this.farmingUI.view?.space??''}`;}
  private canReadFarmVisits(){return !!this.net?.online&&!!this.farmingUI?.view?.mine&&this.farmingUI.view.owner===this.play.self?.acct&&this.farmingUI.view.space!=='greenhouse'&&!this.level&&!this.farmingUI.vehicle?.mounted&&Math.hypot(this.pos.x-FARM_AREA.gate.x,this.pos.y-FARM_AREA.gate.y)<=6;}
  private resourceScreen(at:{x:number;y:number},reach:number){
    if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)>reach||this.frozen())return null;
    const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect(),x=box.left+(at.x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y=box.top+((at.y-1.7)*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height;
    return x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight?{x,y}:null;
  }
  private farmTargetBounds(c:number,r:number):FarmPopupRect|null{
    const wood=this.farmWoodland.at(c,r);
    return (wood?this.farmWoodland.bounds(wood.id):null)??this.farmOrchard.bounds(c,r)??this.farmFacilities.bounds(c,r)??this.farmGarden.bounds(c,r)??this.farmDecorations.bounds(c,r)??this.farmingLayer.bounds(c,r);
  }
  private farmManagedScreen(at:{x:number;y:number},bounds:FarmPopupRect|null,keepPlayer=false):FarmPopupAnchor|null{
    if(Math.hypot(at.x-this.pos.x,at.y-this.pos.y)>6||this.frozen())return null;
    const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect(),sx=cam.zoom*box.width/this.game.scale.width,sy=cam.zoom*box.height/this.game.scale.height;
    const projectX=(x:number)=>box.left+(x-cam.worldView.x)*sx,projectY=(y:number)=>box.top+(y-cam.worldView.y)*sy;
    const x=projectX(at.x*PX_PER_M),y=projectY(at.y*PX_PER_M),world=bounds??{left:at.x*PX_PER_M-16,right:at.x*PX_PER_M+16,top:at.y*PX_PER_M-48,bottom:at.y*PX_PER_M+8};
    const clear=keepPlayer?{left:Math.min(world.left,this.pos.x*PX_PER_M-12),right:Math.max(world.right,this.pos.x*PX_PER_M+12),top:Math.min(world.top,this.pos.y*PX_PER_M-32),bottom:Math.max(world.bottom,this.pos.y*PX_PER_M+4)}:world;
    return {x,y,bounds:{left:projectX(clear.left),right:projectX(clear.right),top:projectY(clear.top),bottom:projectY(clear.bottom)}};
  }
  private canCampusTapper(){return this.canForestry()&&!this.sports?.active&&!this.me.sitting;}
  private validCampusTap(tap:NonNullable<WorldScene['campusTap']>){
    return this.canCampusTapper()&&this.play.self?.acct===tap.acct&&this.net.line===tap.line&&!document.hidden&&!this.pinchStart&&performance.now()-tap.at<=600&&Math.hypot(tap.tree.x-this.pos.x,tap.tree.y-this.pos.y)<=FARM_WOODLAND_RULES.campusReach&&this.campusTappers.targetKey(tap.tree.id)===tap.key;
  }
  private campusTapperEffect(effect:ForestryTapperEffect){
    if(!this.canViewForestry()||effect.kind==='recover'||Math.hypot(effect.x-this.pos.x,effect.y-this.pos.y)>FARM_WOODLAND_RULES.campusReach+.5)return;
    const dx=effect.x-this.pos.x,dy=effect.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3,tool=effect.kind==='attach'?'seed':'harvest',acct=this.play.self?.acct,line=this.net.line;
    this.facing=DIRS[dir];this.campusTapperAction={tool,dir,at:performance.now(),item:effect.item};
    this.time.delayedCall(farmActionDuration(tool)*farmImpactPoints(tool)[0],()=>{if(this.play.self?.acct!==acct||this.net.line!==line||!this.canViewForestry())return;this.campusTapperLayer.effect(effect,this.pos);this.audio.farm(effect.kind==='collect'?'pour':'assemble');});
  }
  private receiveCampusTapperAnimation(message:ForestryTapperAnimation){
    if(!this.canViewForestry()||message.by===this.net.me?.id||this.campusTapperEvents.has(message.event)||!Number.isFinite(message.x+message.y)||message.kind!=='collect'||message.item!=='farm_sap'||message.count!==1||!this.remoteForestryPosition(message.by)||Math.hypot(message.x-this.pos.x,message.y-this.pos.y)>FORESTRY_VIEW_RANGE+3)return;
    this.campusTapperEvents.add(message.event);if(this.campusTapperEvents.size>64)this.campusTapperEvents.delete(this.campusTapperEvents.values().next().value!);
    this.campusTapperLayer.effect({id:message.event,tree:message.tree,x:message.x,y:message.y,kind:'collect',item:message.item,count:message.count},{x:message.actorX,y:message.actorY},message.by);
    this.audio.farm('pour',0,Math.hypot(message.x-this.pos.x,message.y-this.pos.y));
  }
  private receiveWoodAnimation(message:FarmWoodAnimation){
    if(!this.canViewTreeActions()||this.farmingUI.view?.owner!==message.owner||this.farmingUI.view.space!=='field'||message.by===this.net.me?.id||!this.remotes.peer(message.by)||this.remoteForestryEvents.has(message.event))return;
    const tree=this.farmWoodland.byId(message.woodId);if(!tree)return;const at=farmCellCenter(tree.c,tree.r);
    if(!Number.isFinite(message.actorX+message.actorY)||message.x!==at.x||message.y!==at.y||Math.hypot(at.x-message.actorX,at.y-message.actorY)>5.1||!Number.isInteger(message.grade)||message.grade<0||message.grade>4||!Number.isInteger(message.dir)||message.dir<0||message.dir>3)return;
    this.remoteForestryEvents.add(message.event);if(this.remoteForestryEvents.size>256)this.remoteForestryEvents.delete(this.remoteForestryEvents.values().next().value!);
    const event:ForestryAnimation&{tool?:'axe'|'scythe'|'harvest'}={...message,t:'forestry-anim',tree:`wood:${tree.id}`};this.remoteForestryPending.set(message.by,{message:event,receivedAt:performance.now()});this.remoteForestryVisible=true;
  }
  private receiveTruffleAnimation(message:FarmTruffleAnimation){
    const view=this.farmingUI.view,at=farmCellCenter(message.c,message.r);if(!this.net.online||view?.owner!==message.owner||view.space==='greenhouse'||message.by===this.net.me?.id||!this.remotes.peer(message.by)||!Number.isFinite(message.actorX+message.actorY)||Math.hypot(at.x-message.actorX,at.y-message.actorY)>5.1)return;
    if(this.farmTruffle.harvest(message)){this.remotes.forestAct(message.by,message.dir,message.grade,performance.now(),'hoe',true,message.durationScale);this.audio.farm('hoe',message.grade,Math.hypot(at.x-this.pos.x,at.y-this.pos.y));}
  }
  private canForestry():boolean {
    return !!this.play.self&&this.farmingUI.personal.claimed&&this.net.online&&!this.farmingUI.active&&!this.level&&!this.riding&&!this.wonder.active&&!this.fishing.active&&!this.editor.active&&!this.frozen();
  }
  private cancelForestryWork(){
    this.forestryGeneration++;this.forestryPending=null;this.forestryWork=null;this.forestryAction=null;this.forestryInspectAt=0;
    for(const timer of this.forestryTimers)timer.remove(false);this.forestryTimers.clear();
  }
  private clearForestry(){
    this.cancelForestryWork();this.forestryTarget=null;this.forestryState=null;this.forestryAllowed=false;
    this.forestryLayer?.clear();
  }
  private updateForestry(now:number,moving:boolean){
    const account=this.play.self?.acct??null;
    if(account!==this.forestryAccount){this.clearForestry();this.forestryAccount=account;}
    if(!this.canForestry()){if(this.forestryAllowed||this.forestryTarget||this.forestryPending||this.forestryWork||this.forestryAction)this.clearForestry();return;}
    this.forestryAllowed=true;
    if(moving&&(this.forestryWork||this.forestryAction||this.forestryPending?.op==='chop'))this.cancelForestryWork();
    if(this.forestryPending&&now-this.forestryPending.at>3000){this.forestryPending=null;this.forestryWork=null;}
    if(now>=this.forestryCheckAt){
      this.forestryCheckAt=now+180;
      const active=this.forestryWork?.tree,target=active&&Math.hypot(active.x-this.pos.x,active.y-this.pos.y)<=FORESTRY_RULES.reach?active:this.plants.nearestTree(this.pos.x,this.pos.y);
      if(target?.id!==this.forestryTarget?.id){this.forestryTarget=target;this.forestryState=null;this.forestryInspectAt=0;}
      if(!target)this.forestryWork=null;
    }
    if(this.forestryWork&&now>=this.forestryWork.nextAt&&!this.forestryPending){this.sendForestry('chop',this.forestryWork.tree);return;}
    if(this.forestryTarget&&!this.forestryPending&&!this.forestryWork&&now>=this.forestryInspectAt&&now-this.forestrySentAt>=130){this.forestryInspectAt=now+8000;this.sendForestry('inspect',this.forestryTarget);}
  }
  private beginForestry(tree:CampusTree){
    if(!this.canForestry())return;
    if(this.campusTappers.tappers.some(t=>t.tree===tree.id&&t.status==='active'))return note('先卸下自己的采集器，再修枝采木');
    if(Math.hypot(tree.x-this.pos.x,tree.y-this.pos.y)>FORESTRY_RULES.reach)return note('走近树干再采集');
    if(this.forestryTarget?.id===tree.id&&this.forestryState&&this.forestryState.readyAt>Date.now())return note('这棵树暂时采集过了，换一棵看看');
    if(this.forestryWork?.tree.id===tree.id)return;
    if(this.forestryAction&&this.forestryTarget?.id===tree.id&&performance.now()-this.forestryAction.at<farmActionDuration('axe',this.forestryAction.durationScale))return;
    this.cancelForestryWork();
    this.stopAutoWalk();this.follow=null;this.farmingUI.cancel();
    if(this.me.sitting)this.getUp();
    this.forestryTarget=tree;this.forestryWork={tree,nextAt:performance.now()};
  }
  private sendForestry(op:'inspect'|'chop',tree:CampusTree){
    if(!this.canForestry()||this.forestryPending||!this.play.self||performance.now()-this.forestrySentAt<130)return;
    this.forestrySentAt=performance.now();
    const rid=crypto.randomUUID();this.forestryPending={rid,acct:this.play.self.acct,tree,op,at:performance.now()};
    this.net.send({t:'forestry',op,toolRevision:this.farmingUI.toolRevision('axe'),tree:tree.id,rid});
  }
  private receiveForestry(message:ForestryMessage){
    const pending=this.forestryPending;
    if(!pending||pending.rid!==message.rid||pending.acct!==this.play.self?.acct)return;
    this.forestryPending=null;
    if(!this.canForestry())return this.clearForestry();
    if(!message.effect&&message.tree?.id===this.forestryTarget?.id)this.forestryState=message.tree;
    if(!message.accepted){this.forestryWork=null;if(pending.op==='chop'&&message.reason)note(message.reason);return;}
    const effect=message.effect;if(!effect||pending.op!=='chop'||effect.id!==pending.tree.id)return;
    if(Math.hypot(effect.x-this.pos.x,effect.y-this.pos.y)>FORESTRY_RULES.reach+.25)return;
    const dx=effect.x-this.pos.x,dy=effect.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3,at=performance.now();
    this.forestryInspectAt=at+8000;
    this.facing=DIRS[dir];this.forestryAction={durationScale:effect.durationScale,at,dir,grade:effect.grade,...this.pos};
    if(this.forestryWork){if(effect.drops.length)this.forestryWork=null;else this.forestryWork.nextAt=at+Math.ceil(FORESTRY_RULES.hitIntervalMs*(effect.durationScale??1))+30;}
    const generation=this.forestryGeneration,timer=this.time.delayedCall(farmActionDuration('axe',effect.durationScale)*farmImpactPoints('axe')[0],()=>{
      this.forestryTimers.delete(timer);
      if(generation!==this.forestryGeneration||pending.acct!==this.play.self?.acct||!this.canForestry())return;
      if(message.tree?.id===this.forestryTarget?.id)this.forestryState=message.tree;
      this.plants.hitTree(effect.id);this.forestryLayer.hit(pending.tree,effect.drops,this.pos);this.audio.farmTools('axe',effect.grade);
      if(effect.drops.length){const pickup=this.time.delayedCall(900,()=>{this.forestryTimers.delete(pickup);if(pending.acct===this.play.self?.acct&&this.canForestry())this.audio.farm('basket');});this.forestryTimers.add(pickup);}
    });this.forestryTimers.add(timer);
  }

  private canViewForestry():boolean {
    return this.net.online&&!this.farmingUI.active&&!this.level&&!this.wonder.active&&!this.editor.active;
  }
  private canViewTreeActions():boolean{return this.net.online&&!this.level&&!this.wonder.active&&!this.editor.active;}
  private remoteResourceTree(id:string):CampusTree|null{
    if(id.startsWith('wood:')){const tree=this.farmingUI.view?.woodTrees?.find(t=>`wood:${t.id}`===id);return tree?{id,t:tree.kind,name:'育林树',...farmCellCenter(tree.c,tree.r)}:null;}
    return this.farmingUI.active?null:this.plants.harvestableTree(id);
  }
  private remoteForestryPosition(id:number):{x:number;y:number}|null {
    const p=this.remotes.motion(id);
    return p&&Math.hypot(p.x-this.pos.x,p.y-this.pos.y)<=FORESTRY_VIEW_RANGE+3?p:null;
  }
  private clearRemoteForestry(){
    for(const timer of this.remoteForestryTimers.values())timer.remove(false);
    this.remoteForestryTimers.clear();this.remoteForestryPending.clear();this.remoteForestryEvents.clear();this.campusTapperEvents.clear();this.campusTapperLayer?.clearEffects();this.farmTruffle?.clearEffects();this.farmHarvester?.clear();
    this.forestryLayer?.clearRemote();this.remotes?.clearForestActs();this.remoteForestryVisible=false;
    this.plants?.clearTreeHits();
  }
  private cancelRemoteForestry(id:number){
    this.remoteForestryTimers.get(id)?.remove(false);this.remoteForestryTimers.delete(id);this.remoteForestryPending.delete(id);
    this.forestryLayer.cancelRemote(id);this.remotes.cancelForestAct(id);
  }
  private receiveRemoteForestry(message:ForestryAnimation){
    if(!this.canViewForestry()||message.by===this.net.me?.id||this.remoteForestryEvents.has(message.event)||!this.remotes.peer(message.by))return;
    const tree=this.plants.harvestableTree(message.tree);
    if(!tree||tree.x!==message.x||tree.y!==message.y||!Number.isInteger(message.grade)||message.grade<0||message.grade>4||!Number.isInteger(message.dir)||message.dir<0||message.dir>3||!Number.isFinite(message.actorX)||!Number.isFinite(message.actorY)||Math.hypot(tree.x-message.actorX,tree.y-message.actorY)>FORESTRY_RULES.reach+.1)return;
    this.remoteForestryEvents.add(message.event);
    if(this.remoteForestryEvents.size>256)this.remoteForestryEvents.delete(this.remoteForestryEvents.values().next().value!);
    if(this.remoteForestryPending.size>=32&&!this.remoteForestryPending.has(message.by))return;
    this.remoteForestryPending.set(message.by,{message,receivedAt:performance.now()});this.remoteForestryVisible=true;
  }
  private updateRemoteForestry(now:number){
    if(!this.canViewTreeActions()){if(this.remoteForestryVisible)this.clearRemoteForestry();return;}
    for(const [id,pending]of this.remoteForestryPending){
      const m=pending.message,p=this.remoteForestryPosition(id),tree=this.remoteResourceTree(m.tree);
      if(now-pending.receivedAt>700||!this.remotes.peer(id)||!tree){this.remoteForestryPending.delete(id);continue;}
      if(!p)continue;
      // Public chopping waits for its stopped sample. Private tree work may continue while walking.
      const privateTree=m.tree.startsWith('wood:');
      if(privateTree?Math.hypot(p.x-tree.x,p.y-tree.y)>FARM_WOODLAND_RULES.reach+.1:Math.hypot(p.x-m.actorX,p.y-m.actorY)>.6)continue;
      const tool=m.tool??'axe';if(!this.remotes.forestAct(id,m.dir,m.grade,now,tool,privateTree,m.durationScale))continue;
      this.remoteForestryPending.delete(id);this.remoteForestryTimers.get(id)?.remove(false);
      if(!this.forestryLayer.beginRemote(m,now)){this.remotes.cancelForestAct(id);continue;}
      const timer=this.time.delayedCall(farmActionDuration(tool,m.durationScale)*farmImpactPoints(tool)[0],()=>{
        this.remoteForestryTimers.delete(id);
        const actor=this.remoteForestryPosition(id);
        if(!actor||!this.canViewTreeActions()||!this.remotes.forestActs().some(p=>p.id===id))return this.cancelRemoteForestry(id);
        if(this.forestryLayer.hitRemote(tree,m.drops,id,actor)){
          if(tree.id.startsWith('wood:'))this.farmWoodland.hit(tree.id.slice(5));else this.plants.hitTree(tree.id);
          this.audio.farm(tool,m.grade,Math.hypot(actor.x-this.pos.x,actor.y-this.pos.y));
        }
      });this.remoteForestryTimers.set(id,timer);
    }
    this.forestryLayer.updateRemote(now,id=>this.remoteForestryPosition(id));
  }

  private goMill(){closePanels();this.millWalkingUntil=performance.now()+20_000;this.walkTo(496,130);}
  private millNearby(){return !!this.net?.online&&!this.level&&!this.farmingUI?.active&&!this.riding&&!this.me?.sitting&&!this.fishing?.active&&!this.sports?.active&&!this.wonder?.active&&Math.hypot(this.pos.x-FARM_MILL.x,this.pos.y-FARM_MILL.y)<=FARM_MILL.reach;}

  private receiveFarm(message:FarmMessage) {
    this.farmingUI.markStatsDirty();
    const oldOwner=this.farmingUI.view?.owner;
    const oldSpace=this.farmingUI.view?.space;
    const effectSound=message.effect?farmEffectSound(message.effect,this.farmingUI.view,message.farm):null;
    const wasDriving=!!this.farmingUI.vehicle?.mounted;
    const removedTrellis=message.effect?.tool==='axe'&&message.effect.cells.some(([c,r])=>this.farmingUI.view?.plots.some(p=>p.c===c&&p.r===r&&farmLiveTrellis(p))&&!message.farm?.plots.some(p=>p.c===c&&p.r===r&&p.crop));
    if(removedTrellis&&message.effect&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space){const[c,r]=message.effect.cells[0],p=farmCellCenter(c,r),dx=p.x-this.pos.x,dy=p.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>0?0:3;this.farmAction={tool:'axe',dir,grade:this.farmingUI.personal.axe??0,at:performance.now()};}
    const gardenEffect=message.effect?.cells.some(([c,r])=>this.farmingUI.view?.tea?.some(t=>t.c===c&&t.r===r)||this.farmingUI.view?.pots?.some(t=>t.c===c&&t.r===r)||message.farm?.tea?.some(t=>t.c===c&&t.r===r)||message.farm?.pots?.some(t=>t.c===c&&t.r===r));
    const mushroomHarvest=message.effect?.tool==='harvest'&&message.effect.cells.some(([c,r])=>this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='mushroom_log'));
    const magmaCare=message.effect?.cells.some(([c,r])=>this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='magma_bed'));
    const machineHarvest=mushroomHarvest||!!magmaCare&&message.effect?.tool==='harvest'||message.effect?.tool==='harvest'&&message.effect.cells.some(([c,r])=>this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&(farmIsMachine(f.kind)||farmIsResourceFacility(f.kind)||f.kind==='heavy_furnace'||f.kind==='soy_processor'||f.kind==='compost_bin')));
    const decorationEffect=!!message.effect?.item&&(!!farmDecorationFromItem(message.effect.item)||!!farmFloorFromItem(message.effect.item)||farmIsHatItem(message.effect.item));
    const directEffect=!!magmaCare||!!message.effect?.treeMove||!!message.effect?.planterMove||decorationEffect||!!message.effect?.wood||gardenEffect||message.effect?.tool==='harvest'&&(machineHarvest||message.effect.item?.startsWith('farm_honey')||message.effect.item?.startsWith('fruit_'))||message.effect?.tool==='seed'&&(message.effect.item==='farm_quartz'||message.effect.item?.startsWith('farm_sapling_')||Object.values(FARM_FERTILIZERS).some(d=>d.item===message.effect?.item));
    const preservesLocalGardenPose=!!gardenEffect&&message.effect&&!message.effect.planterMove&&this.farmAction?.tool===message.effect.tool&&(!message.effect.item||this.farmAction.item===message.effect.item)&&performance.now()-this.farmAction.at<farmActionDuration(message.effect.tool)+400;
    if(directEffect&&!preservesLocalGardenPose&&message.effect&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space){
      const [c,r]=message.effect.cells[0]??[];
      if(c!==undefined&&r!==undefined){const at=farmCellCenter(c,r),dx=at.x-this.pos.x,dy=at.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3;this.facing=DIRS[dir];this.farmAction={durationScale:message.effect.durationScale,tool:message.effect.tool,dir,grade:message.effect.tool==='scythe'?this.farmingUI.scytheGrade:message.effect.wood?.op==='prune'?this.farmingUI.personal.axe??0:0,at:performance.now(),item:message.effect.tool==='seed'?message.effect.item:undefined,bareHands:!!mushroomHarvest||!!magmaCare||!!message.effect.treeMove||!!message.effect.planterMove||message.effect.wood?.op==='shake'};if(message.effect.item?.startsWith('fruit_'))this.farmOrchard.hit(c,r);}
    }
    if(message.effect?.wood&&['prune','moss','shake'].includes(message.effect.wood.op)){const effect=message.effect,id=effect.wood!.id,owner=message.farm?.owner,acct=this.play.self?.acct,line=this.net.line;this.time.delayedCall(farmActionDuration(effect.tool,effect.durationScale)*farmImpactPoints(effect.tool)[0],()=>{const view=this.farmingUI.view,tree=view?.woodTrees?.find(t=>t.id===id);if(!view||!this.net.online||this.play.self?.acct!==acct||this.net.line!==line||view.owner!==owner||view.space!=='field'||!tree)return;this.farmWoodland.hit(id);if(view.mine){const at=farmCellCenter(tree.c,tree.r),tool=effect.tool==='scythe'||effect.tool==='harvest'?effect.tool:'axe';this.forestryLayer.hit({id:tree.id,t:tree.kind,name:'育林树',...at},effect.drops??[],this.pos,tool);}});}
    if(message.effect?.giant&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space){
      const effect=message.effect,delay=Math.max(0,(this.farmAction?.at??performance.now())+farmActionDuration('axe',effect.durationScale)*farmImpactPoints('axe')[0]-performance.now());this.farmGiants.effect(effect.giant!,delay);
    }
    if(message.effect&&!message.effect.truffle&&!message.effect.repair&&!message.effect.planterMove&&!(message.effect.wood&&['prune','moss','shake'].includes(message.effect.wood.op)))this.farmingLayer.effect(message.effect);
    if(gardenEffect&&message.effect?.tool==='harvest')for(const[c,r]of message.effect.cells)this.farmGarden.hit(c,r);
    if(message.effect?.truffle&&message.effect.item&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space){const[c,r]=message.effect.cells[0];this.farmTruffle.harvest({event:`${message.effect.truffle.outingId}:${message.effect.truffle.index}`,c,r,actorX:this.pos.x,actorY:this.pos.y,dir:message.effect.truffle.dir,grade:this.farmingUI.personal.hoe,durationScale:message.effect.durationScale,item:message.effect.item});}
    if(mushroomHarvest&&message.effect&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space)for(const[c,r]of message.effect.cells)this.farmFacilities.harvestMushroom(c,r);
    if(message.effect?.tool==='harvest'&&message.effect.item==='forage_magmacap'&&message.farm?.mine&&oldOwner===message.farm.owner&&oldSpace===message.farm.space)for(const[c,r]of message.effect.cells)this.farmFacilities.harvestMagma(c,r);
    this.farmCartUI.observe(message);
    this.farmingUI.receive(message);this.farmingLayer.setView(message.farm);this.farmFacilities.setView(message.farm);this.farmDecorations.setView(message.farm);this.farmPaddy.setView(message.farm);this.farmGarden.setView(message.farm);this.farmGiants.setView(message.farm);this.farmCollision=message.farm?farmSceneBlocker(message.farm):null;this.farmGreenhouse.setView(message.farm);this.farmOrchard.setView(message.farm);this.farmWoodland.setView(message.farm);
    if(message.effect?.treeMove){const moved=message.effect.treeMove;if(moved.kind==='wood')this.farmWoodland.hit(moved.id);else this.farmOrchard.hit(moved.c,moved.r);}
    if(message.effect?.planterMove){const moved=message.effect.planterMove;this.farmGarden.placed(moved.c,moved.r);}
    if(this.farmTap&&!this.validFarmTap(this.farmTap))this.farmTap=null;
    if(message.effect?.repair&&oldOwner===message.farm?.owner&&oldSpace===message.farm?.space){
      const repair=message.effect.repair,at=farmRestorationPoint(repair.target),dx=at.x-this.pos.x,dy=at.y-this.pos.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3;
      this.facing=DIRS[dir];this.farmAction={tool:message.effect.tool,dir,grade:0,at:performance.now(),item:message.effect.item??(repair.op==='prepare'?'farm_wood':undefined)};
      const owner=message.farm?.owner,delay=farmActionDuration(message.effect.tool)*farmImpactPoints(message.effect.tool)[0];
      this.time.delayedCall(delay,()=>{if(this.farmingUI.view?.owner===owner&&this.farmingUI.view?.space==='field')this.farmGreenhouse.playRepair(repair);});
    }
    const refill=this.pendingRefill;
    if(refill){
      const same=refill.acct===this.play.self?.acct&&refill.owner===message.farm?.owner&&refill.space===(message.farm?.space??'field');
      if(!same||performance.now()>refill.until)this.pendingRefill=null;
      else if(message.personal.waterLeft>refill.water){
        this.pendingRefill=null;
        this.farmAction=null;this.facing=refill.space==='greenhouse'?'up':'right';this.refillPose={at:performance.now(),...this.pos,dir:refill.space==='greenhouse'?3:2};
        if(refill.space==='greenhouse')this.farmGreenhouse.playRefill();else this.farmEntrance.refill();this.audio.farmTools('refill');
      }
    }
    const self=this.play.self,order=completeFarmOrder(self,message.personal);
    if(self&&message.orders&&this.net.online&&JSON.stringify(order)!==JSON.stringify(self.inventoryOrder)){
      self.inventoryOrder=order;this.net.send({t:'inventoryOrder',items:order});notifyInventoryOrder();
    }
    if(!wasDriving&&this.farmingUI.vehicle?.mounted){this.stopAutoWalk();this.clearNav();this.follow=null;this.seat=null;this.me.stopPose();}
    if(oldOwner!==message.farm?.owner||oldSpace!==message.farm?.space){this.forestryLayer.clear();this.campusTap=null;this.campusTappers.cancelHeld();this.refillWalkingUntil=0;this.pendingRefill=null;this.refillPose=null;this.greenhouseWalkingUntil=0;this.farmAction=null;this.me.setFarmPose(null);this.farmPositionPending=true;this.farmPointer=null;if(message.farm)this.facing='up';this.stopAutoWalk();this.clearNav();this.follow=null;this.map.close();this.applyZoom();}
    this.player.setName(message.farm?.space==='greenhouse'?'in':this.level?'in':'');
    if(message.effect){
      const effect=message.effect,action=this.farmAction;
      const impacts=effect.tool==='water'?[farmImpactPoints(effect.tool)[0]]:farmImpactPoints(effect.tool);
      for(const impact of impacts){
        const delay=action?Math.max(0,action.at+farmActionDuration(effect.tool,effect.durationScale)*impact-performance.now()):0;
        this.farmSoundLater(effectSound??effect.tool,delay,undefined,action?.grade??0);
      }
      if(effect.tool==='scythe'&&effect.drops?.length){
        const pickupDelay=Math.max(0,(action?.at??performance.now())+farmActionDuration('scythe')*farmImpactPoints('scythe')[0]+140-performance.now());
        this.farmSoundLater('harvest',pickupDelay);
      }
    }
  }

  private farmSignContext(){const view=this.farmingUI.view;return JSON.stringify([this.play.self?.acct??null,this.net.line,view?.owner??null,view?.space??null,this.level?.b??null,this.level?.f??null,this.wonder.active]);}
  private farmEntryKey(target:FarmEntranceTarget){
    const view=this.farmingUI.view;if(this.level||this.wonder.active||this.frozen()||this.editor.active||(target!=='sign'&&!this.net.online)||view?.space==='greenhouse'||this.riding||this.sports?.active||this.fishing?.active)return null;
    if(target==='sign'&&(this.farmingUI.vehicle?.mounted||this.me.sitting))return null;
    if(target==='water'&&(!view?.mine||this.farmingUI.vehicle?.mounted))return null;
    return JSON.stringify([target,this.play.self?.acct??null,this.net.line,view?.owner??null,view?.space??null,this.farmingUI.personal.claimed,target==='water'?this.farmingUI.personal.waterLeft:null]);
  }
  private useFarmEntrance(target:FarmEntranceTarget){
    if(!this.farmEntryKey(target))return;const view=this.farmingUI.view,reach=view?5:7;
    if(target==='sign'){
      closePanels();this.farmingUI.cancel();this.stopAutoWalk();this.follow=null;
      if(Math.hypot(this.pos.x-FARM_ENTRANCE_SIGN.x,this.pos.y-FARM_ENTRANCE_SIGN.y)>3){this.walkTo(FARM_ENTRANCE_SIGN.stand.x,FARM_ENTRANCE_SIGN.stand.y);if(this.autoWalk)this.farmSignWalking={context:this.farmSignContext(),until:performance.now()+30_000};return;}
      showFarmAssetCredits(this.card);this.farmCreditsContext=this.farmSignContext();return;
    }
    if(target==='water'){this.approachFarmWater();return;}
    if(Math.hypot(this.pos.x-FARM_AREA.gate.x,this.pos.y-FARM_AREA.gate.y)>reach){this.walkTo(FARM_AREA.gate.x,FARM_AREA.gate.y);return;}
    closePanels();this.farmingUI.cancel();this.stopAutoWalk();this.follow=null;
    if(view){this.net.send({t:'farm',op:'leave',rid:crypto.randomUUID()});return;}
    if(!this.play.self||!this.farmingUI.personal.claimed){this.farmingUI.openGate();return;}
    this.net.send({t:'farm',op:'enter',rid:crypto.randomUUID()});
  }
  private approachFarmWater(){
    const view=this.farmingUI.view;
    if(!view?.mine)return note('回自己的菜园补水');
    if(this.farmingUI.personal.waterLeft>=farmWaterCapacity(this.farmingUI.personal.water))return note('水壶已满');
    closePanels();this.farmingUI.cancel();this.greenhouseWalkingUntil=0;
    const inside=view.space==='greenhouse',source=inside?FARM_GREENHOUSE_AREA.trough:FARM_ENTRANCE_WELL;
    if(Math.hypot(this.pos.x-source.x,this.pos.y-source.y)<2.4)return this.requestFarmRefill();
    this.walkTo(inside?source.x:FARM_ENTRANCE_WELL.stand.x,inside?source.y+1.5:FARM_ENTRANCE_WELL.stand.y);
    if(this.autoWalk)this.refillWalkingUntil=performance.now()+30_000;
  }
  private requestFarmRefill(){
    const view=this.farmingUI.view,self=this.play.self,personal=this.farmingUI.personal;
    if(!view?.mine||!self)return note('回自己的菜园补水');
    if(!this.net.online)return note('连接恢复后才能补水');
    if(personal.waterLeft>=farmWaterCapacity(personal.water))return note('水壶已满');
    if(this.pendingRefill&&performance.now()<this.pendingRefill.until)return;
    closePanels();this.farmingUI.cancel();this.stopAutoWalk();this.follow=null;
    this.pendingRefill={acct:self.acct,owner:view.owner,space:view.space??'field',water:personal.waterLeft,until:performance.now()+3000};
    this.net.send({t:'farm',op:'refill',rid:crypto.randomUUID()});
  }
  private goGreenhouse(){
    closePanels();
    if(!this.farmingUI.active)return note('先进入自己的菜园');
    if(this.farmingUI.view?.space==='greenhouse')return;
    this.farmingUI.cancel(true);
    if(Math.hypot(this.pos.x-FARM_GREENHOUSE.door.x,this.pos.y-FARM_GREENHOUSE.door.y)<3)return this.useGreenhouseDoor(true);
    this.greenhouseWalkingUntil=performance.now()+60_000;this.walkTo(FARM_GREENHOUSE.door.x,FARM_GREENHOUSE.door.y);
  }
  private goRestoration(){
    closePanels();if(!this.farmingUI.active||this.farmingUI.view?.space==='greenhouse')return;
    this.farmingUI.cancel();this.greenhouseWalkingUntil=0;
    if(Math.hypot(this.pos.x-FARM_RESTORATION_BENCH.x,this.pos.y-FARM_RESTORATION_BENCH.y)<3)return this.farmingUI.useRestoration('bench');
    this.walkTo(FARM_RESTORATION_BENCH.x,FARM_RESTORATION_BENCH.y);
  }
  private useGreenhouseDoor(enter:boolean){
    if(performance.now()-this.greenhouseRequestedAt<900)return;
    this.greenhouseRequestedAt=performance.now();this.farmingUI.cancel(true);this.stopAutoWalk();this.follow=null;
    this.net.send({t:'farm',op:enter?'greenhouse-enter':'greenhouse-leave',rid:crypto.randomUUID()});
  }

  /** E / Space / the prompt button. With a card open: its next page, or close it. */
  private interact() {
    if(this.sports?.interact())return;
    if (this.card.open) return this.card.advance();
    if (this.fishing?.active) {
      if (this.fishing.session?.phase === 'bite') this.fishing.reel();
      return;
    }
    const t = this.target;
    if (!t) return;
    switch (t.k) {
      case 'dismount': return this.dismount();
      case 'getup': return this.getUp();
      case 'npc': return this.showNpcCard(t.npc);
      case 'wonder': return this.wonder.interact(t.t);
      case 'board': return void this.showBoard();
      case 'stall': return this.stalls.show(t.id);
      case 'fish': return this.fishing.cast();
      case 'fishing-shop': return this.fishing.openShop();
      case 'band': return this.bandUI.open();
      case 'farm-work': return this.farmWorksUI.open(t.shop);
      case 'farm-mill': return this.farmingUI.openMill();
      case 'farm-gate': return this.useFarmEntrance('gate');
      case 'farm-water':return this.useFarmEntrance('water');
      case 'farm-sign':return this.useFarmEntrance('sign');
      case 'farm-decoration': return this.farmingUI.openDecoration(t.c,t.r);
      case 'farm-facility': return this.farmingUI.useFacilityItem(t.c,t.r)||this.farmingUI.openFacility(t.c,t.r);
      case 'farm-garden': return t.kind==='tea'?this.farmingUI.useTea(t.c,t.r):this.farmingUI.usePot(t.c,t.r);
      case 'farm-giant': return this.farmingUI.openGiant(t.id);
      case 'farm-tree': return this.farmingUI.useTree(t.c,t.r,true);
      case 'farm-wood': return this.farmingUI.openWoodTree(t.id);
      case 'farm-device': return this.farmingUI.openDevice(t.c,t.r);
      case 'campus-tree': return this.beginForestry(t.tree);
      case 'greenhouse-door': return this.useGreenhouseDoor(t.enter);
      case 'greenhouse-water': return this.requestFarmRefill();
      case 'greenhouse-repair': return this.farmingUI.useRestoration(t.target);
      case 'farm-delivery': this.farmOrderBoxUI.use(t.place); return;
      case 'canteen-shift': this.canteenShiftUI.use(t.kind,t.index); return;
      case 'farm-cart': this.farmCartUI.use(t.kind); return;
      case 'campus-picnic': this.campusPicnicUI.use(t.t); return;
      case 'farm-share': return this.farmSharingUI.use(t.station,t.slot);
      case 'fishing-gather': return this.fishing.gather(t.node);
      case 'vending': return this.showVending();
      case 'bench': return this.sitOnBench(t.p);
      case 'seat': case 'bunk-up': return this.sitOnSeat(t.s);
      case 'search': return this.sem.search(t.sp);
      case 'myst': return this.sem.look(t.q);
      case 'bike': return this.mount(t.b);
      case 'delivery-tricycle':this.farmDeliveryUI.open();return;
      case 'bike-board': return this.net.send({ t: 'bikeBoard', i: t.b.i });
      case 'sign': return this.card.show({ title: '路牌', tag: '指路', pages: [signpostLines(this.world.meta.labels, t.p.x, t.p.y).map((l) => para(l, 'row'))] });
      case 'label': return this.showLabelCard(t.l);
      case 'skip': return this.skip();
      case 'enter': return this.enter(t.b, t.door);
      case 'exit': return this.exitBuilding(t.door);
      case 'climb': return this.climb(t.st, t.up);
      case 'lift': return this.showLift(t.st);
      case 'exterior-stair': return this.showExteriorStair(t.b,t.st);
      case 'room': return this.showRoomCard(t.name, t.type);
      case 'animal': return this.pets.card(t.a);
      case 'station': return this.pets.stationCard();
      case 'quest': return this.play.doQuest(t.q);
    }
  }

  // ---------------------------------------------------------------- sitting

  /** what Space would sit on here (E keeps searching / looking) */
  private findSeat(): Target | null {
    if (this.riding || this.me.sitting) return null;
    const { x, y } = this.pos;
    if (this.level) {
      const fl = this.interiors?.floor(this.level.b, this.level.f);
      // anywhere beside a bunk: Space the lower one (E climbs up, findInsideTarget)
      const s = fl ? bunkNear(fl, x, y)?.lower ?? seatNear(fl, x, y, 1.2) : null;
      return s ? { k: 'seat', s } : null;
    }
    const bench = this.props.nearestBench(x, y, 1.4);
    return bench ? { k: 'bench', p: bench } : null;
  }

  /** Space: sit down on what is near, get up, or else the same as E. */
  private space() {
    if (this.card.open) return this.card.advance();
    if (this.riding || this.me.sitting) return this.interact();
    this.updateHud();
    const s = this.seatTarget;
    if (s?.k === 'seat') return this.sitOnSeat(s.s);
    if (s?.k === 'bench') return this.sitOnBench(s.p);
    this.interact();
  }

  /** 第九批: a 保安's flashlight found the player after lights-out — walked out of the nearest door. */
  private caught() {
    const l = this.level, ib = l && this.interiors?.get(l.b);
    if (!l || !ib || !ib.plan.doors.length) return;
    if (this.me.sitting) this.getUp();
    this.stopAutoWalk();
    const first = !this.play.self?.sem.today.caught;
    this.net.send({ t: 'sem', op: 'caught', b: l.b });
    const d = ib.plan.doors.reduce((a, b) => (Math.hypot(b.x - this.pos.x, b.y - this.pos.y) < Math.hypot(a.x - this.pos.x, a.y - this.pos.y) ? b : a));
    this.exitBuilding(d);
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.audio.play('card');
    this.showStory(first
      ? [{speaker:'保安',text:'找着你了。熄灯以后楼里不留人，这是规矩。'},{speaker:'保安',text:'今晚头一回，我得记一笔。回去睡吧，书明天还在。'}]
      : [{speaker:'保安',text:'又是你。今晚记过一回了，我不重复记。'},{speaker:'保安',text:'可门我还是得请你出去。走吧，我看着你下台阶。'}]);
  }

  /** a toy from the bag: the paper plane glides off, the kite goes up (at the track) */
  private toyEffect(k: 'plane' | 'kite') {
    const [dx, dy] = this.facingVec();
    if (k === 'plane') this.glints.throwPlane(this.pos.x, this.pos.y, dx, dy);
    else {
      const st = this.world.meta.labels.find((l) => l.id === 'stadium');
      if (st && Math.hypot(st.x - this.pos.x, st.y - this.pos.y) < 70) this.glints.flyKite(performance.now());
    }
  }

  private sitDown(lift = 0, back = false, t?: string, lie = false) {
    this.seat = { stand: { ...this.pos }, lift, back, t, lie };
    const a = ACTIONS.indexOf(lie ? 'lie' : back ? 'sitb' : 'sit');
    this.me.doAction(a, performance.now());
    this.net.send({ t: 'act', a });
  }

  /** On a bench: two seats along a horizontal one (facing south), anywhere along a north–south one. */
  private sitOnBench(p: CampusProp) {
    const stand = { ...this.pos };
    if (p.o === 'v') this.pos = { x: p.x, y: Phaser.Math.Clamp(stand.y, p.y - 1.5, p.y - 0.3) + 0.3 };
    else this.pos = { x: p.x + Phaser.Math.Clamp(stand.x - p.x, -0.45, 0.45), y: p.y + 0.05 };
    this.facing = 'down';
    this.sitDown(p.o === 'v' ? 3 : 2);
    this.seat!.stand = stand;
    stats.add('benchSits');
  }

  /** Indoors: onto a bench / sofa (facing us) or a desk chair (from behind, facing the desk). */
  private sitOnSeat(s: Seat) {
    const stand = { ...this.pos };
    this.pos = { x: s.x, y: s.y };
    this.facing = s.facing ?? (s.back ? 'up' : 'down');
    this.sitDown(s.lift, s.back, s.t, s.lie);
    this.seat!.stand = stand;
    this.syncPlayer();
    stats.add('benchSits');
  }

  private getUp() {
    if (this.seat) this.pos = { ...this.seat.stand };
    this.seat = null;
    this.me.stopPose();
  }

  // ---------------------------------------------------------------- shared bikes

  private mount(b: Bike) {
    if(b.delivery){if(b.delivery.owner!==this.play.self?.acct)return;this.net.send({t:'bike',i:b.i,ride:true});return;}
    if (this.net.online && !this.account.me) return note('游客骑不了共享单车', '别人会看到一辆没人骑的车在跑——登录账号后再骑');
    this.riding = b;
    this.passenger = false;
    this.ridingSince = performance.now();
    if (this.props.setBike(b, b.x, b.y, this.net.me?.id ?? -1)) this.reblock();
    this.net.send({ t: 'bike', i: b.i, ride: true });
    stats.add('rides');
    this.audio.play('bikebell');
    note('骑上了双人自行车', '可载一人 · 靠近驾驶员按 E 上车 · E 下车 · 无人使用10分钟归位');
  }

  /** Leave the bike where the rider got off: just behind them when riding east / west, beside them otherwise. */
  private dismount() {
    const b = this.riding;
    if (!b) return;
    if (this.passenger) { this.net.send({ t: 'bike', i: b.i, ride: false }); return; }
    this.riding = null;
    const { x, y } = this.pos;
    const back = this.facing === 'left' ? 1 : -1;
    const sides = this.facing === 'left' || this.facing === 'right' ? [[back, 0], [0, -0.8], [0, 0]] : [[0.8, 0], [-0.8, 0], [0, 0]];
    const [dx, dy] = sides.find(([dx, dy]) => !this.world.circleBlocked(x + dx, y + dy, 0.3)) ?? [0, 0];
    const at = { x: Math.round((x + dx) * 50) / 50, y: Math.round((y + dy) * 50) / 50 };
    if (this.props.setBike(b, at.x, at.y, 0)) this.reblock();
    this.net.send({ t: 'bike', i: b.i, ride: false, x: at.x, y: at.y });
  }

  /** The server's list of bikes away from their racks (or ridden). */
  private syncBikes(list: BikeState[], welcome: boolean) {
    const mine = this.riding;
    // the server has not heard about a fresh mount yet: keep our own bike as it is
    const keep = mine && performance.now() - this.ridingSince < 1500 && !list.some((e) => e[0] === mine.i);
    if (this.props.syncBikes(keep ? [...list, [mine.i, mine.x, mine.y, mine.rider, mine.passenger,mine.delivery]] : list,this.net.line)) this.reblock();
    if (mine && !keep && mine.rider !== this.net.me?.id && mine.passenger !== this.net.me?.id) {
      if (welcome) {
        // reconnected while riding: take the bike again
        if (!mine.rider) { this.mount(mine); return; }
      }
      this.riding = null;
      this.passenger = false;
      note('这辆车被别人先骑走了');
    }
  }

  private nearPassengerBike(x: number, y: number): Bike | null {
    let closest: Bike | null = null, distance: number = BIKE_RULES.boardRadius;
    for (const bike of this.props.bikes) {
      if (!bike.rider || bike.passenger||bike.delivery) continue;
      const at = this.remotes.where(bike.rider);
      if (!at) continue;
      const d = Math.hypot(at.x / PX_PER_M - x, at.y / PX_PER_M - y);
      if (d < distance) { distance = d; closest = bike; }
    }
    return closest;
  }

  // ---------------------------------------------------------------- things to do

  private skip() {
    if (this.skipping) return;
    this.skipping = true;
    const [dx, dy] = this.facingVec();
    const a = ACTIONS.indexOf('wave');
    this.me.doAction(a, performance.now());
    skipStone(this, this.world, this.pos.x, this.pos.y, dx, dy, (n, best) => {
      this.skipping = false;
      stats.add('skips');
      stats.max('skipBest', n);
      note(n ? `打了 ${n} 个水漂！` : '扑通——石头直接沉下去了', `最好纪录 ${best} 个`);
    });
  }

  private showVending() {
    this.card.show({
      title: '自动售货机', tag: '饮料',
      pages: [[para('冰红茶 3 元 · 矿泉水 2 元 · 可乐 3 元 · 咖啡 5 元，扫码付款。'), para('（游戏里不花钱，按一下试试。）', 'dim')]],
      actions: [{ label: '买一瓶', run: () => { this.audio.play('coin'); note(vend()); } }],
    });
  }

  /** 公告栏: notices the admin publishes on the server (策划案 §4.1), cached for the session. */
  private async showBoard() {
    const show = (items: { title: string; body: string; date: string }[], offline = false) => this.card.show({
      title: '公告栏', tag: '校园通知',
      actions: [{ label: '跑腿委托', run: () => this.play.questCard() }],
      pages: items.length
        ? items.map((n) => {
          const el = document.createElement('div');
          el.className = 'notice';
          const b = document.createElement('b');
          b.textContent = n.title;
          el.append(b, para(n.date, 'dim'), para(n.body));
          return [el];
        })
        : [[para(offline ? '公告栏暂时连不上服务器，过一会儿再来看看。' : '现在还没有新通知。', 'dim')]],
    });
    show([{ title: '载入中……', body: '', date: '' }]);
    stats.add('notices');
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}campus/api/notices`);
      if (!r.ok) throw new Error(String(r.status));
      const items = (await r.json()) as { title: string; body: string; date: string }[];
      if (this.card.title === '公告栏') show(items);
    } catch {
      if (this.card.title === '公告栏') show([], true);
    }
  }

  private async loadIntros() {
    try {
      this.intros = await assetJson<Record<string, string[]>>(`${import.meta.env.BASE_URL}campus/intros.json`);
    } catch { /* no intros: cards show the facts only */ }
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}campus/api/intros`);
      if (r.ok) Object.assign(this.intros, await r.json());
    } catch { /* offline: the shipped intros */ }
  }

  // ---------------------------------------------------------------- cards

  /** Building / landmark / gate / bridge card; `far` when opened by clicking it from a distance. */
  private showLabelCard(l: CampusLabel, far = false) {
    if(l.id==='campus_farm'&&!far)return this.farmingUI.openGate();
    if (FARM_WORK_BY_ID[l.id] && !far) return this.farmWorksUI.open(FARM_WORK_BY_ID[l.id]);
    if (l.id === STATION.label && !far) return this.pets.stationCard();
    const counter = counterShopAt(l.id);
    if (counter && !far) return this.play.shopCard(counter);
    const intro = (this.intros[l.id] ?? []).filter((t) => typeof t === 'string');
    const facts: Node[] = [];
    if (l.aliases?.length) facts.push(row('又称', l.aliases.join('、')));
    if (l.occupants?.length) facts.push(row('入驻', l.occupants.join('、')));
    if (l.contains?.length) facts.push(row('设有', l.contains.join('、')));
    const b = this.world.meta.buildings.find((x) => x.id === l.id);
    if (b && b.floors > 0) {
      // a taller part (a tower over the main body) is noted, not counted as the building's floors
      const top = Math.max(b.floors, ...b.parts.map((p) => p.floors));
      facts.push(row('层数', top > b.floors ? `${b.floors} 层（局部 ${top} 层）` : `${b.floors} 层`));
    }
    if (l.id === 'canteen2') facts.push(row('今日推荐', todayDish(this.clock.now())));
    if (l.id === 'canteen1' || l.id === 'canteen2') facts.push(this.play.ratingRow(l.id));
    if (l.id === 'stadium' && this.laps.best) facts.push(row('我的一圈', `最好成绩 ${Math.floor(this.laps.best / 60000)}:${((this.laps.best / 1000) % 60).toFixed(1).padStart(4, '0')}`));
    const hasInside = !!(b && this.interiors?.get(b.id)) || !!this.world.meta.buildings.find((x) => x.doors?.some((d) => d.label === l.id) && this.interiors?.get(x.id));
    if (l.kind === 'building' && b) facts.push(row('室内', hasInside ? '已开放：走到楼门口（有柱廊的要走进柱廊）按 E 或直接往里走（屋顶会掀开）' : '室内暂未开放'));
    const pages: Node[][] = [[...(intro[0] ? [para(intro[0])] : []), ...facts], ...intro.slice(1).map((t) => [para(t)])];
    const actions: CardAction[] = [];
    if (far) {
      actions.push({ label: '导航', run: () => { const t = this.resolveTarget(l.id); if (t) this.startNav(t.x, t.y, l.name); } });
      actions.push({ label: '传送', run: () => { const t = this.resolveTarget(l.id); if (t) this.teleport(t.x, t.y); } });
    } else if (SIT_SPOTS.has(l.id)) actions.push({ label: '坐下', run: () => this.sitDown(l.id === 'stand' ? 4 : 0) });
    const ent = far ? null : this.findEntrance();
    if (ent) actions.unshift({ label: '进入', run: () => this.enter(ent.b, ent.d) });
    if (!far && (l.id === 'canteen1' || l.id === 'canteen2')) actions.push({ label: '店铺评价', run: () => this.play.openRating(l.id) });
    if (!far && (l.id === 'canteen1' || l.id === 'canteen2')) actions.push({label:'食堂采购',run:()=>this.farmingUI.openOrders(l.id)});
    if (!far) for (const sh of shopsAt(l.id)) actions.push({ label: SHOPS[sh].verb ?? '买东西', run: () => this.play.shopCard(sh) });
    if (!far) actions.push(...this.sem.placeActions(l.id));
    if (l.kind === 'landmark' || l.kind === 'gate' || l.kind === 'bridge' || l.id === 'library') {
      actions.push({ label: '拍照', run: () => { this.audio.play('photo'); stats.add('photos'); takePhoto(this, l.name); } });
    }
    this.card.show({ title: l.name, tag: CATEGORY_NAME[l.category] ?? l.category, pages, actions });
  }

  private showNpcCard({ def, state }: NonNullable<ReturnType<NpcLayer['nearest']>>) {
    const t = this.clock.now();
    this.npcs.face(def, this.pos.x, this.pos.y);
    const bars = npcNeeds(def, state, t).map(([k, n]) => {
      const b = document.createElement('span');
      b.className = 'bar';
      b.textContent = '■'.repeat(n) + '□'.repeat(5 - n);
      return row(k, b);
    });
    this.showStory([{speaker:def.name,text:npcLine(def,state,t)}],()=>this.card.show({
      title: def.name, tag: def.tag, pages: [[row('正在', state.what || '闲逛'), ...bars]],
      actions: [{ label: '有什么要帮忙的吗？', run: () => this.play.questCard(def.name) }],
    }));
    stats.meet(def);
    this.net.send({ t: 'npc', id: def.id });
  }

  private showPlayerCard(p: Peer) {
    const at = this.remotes.where(p.id);
    const d = at ? Math.round(Math.hypot(at.x / PX_PER_M - this.pos.x, at.y / PX_PER_M - this.pos.y)) : null;
    const rows: Node[] = [...this.play.cardRows(p), row('线路', `${this.net.line} 线`)];
    if (d !== null) rows.push(row('距离', `${d} m`));
    // a guest is a ghost: they see people but cannot reach them
    const actions: CardAction[] = !this.account.me
      ? [{ label: '登录后才能和 TA 互动', run: () => this.account.toggle(true) }]
      : [
        { label: '挥手', run: () => { const a = ACTIONS.indexOf('wave'); this.me.doAction(a, performance.now()); this.net.send({ t: 'act', a }); } },
        ...this.playerActions(p),
        ...this.play.cardActions(p, d),
      ];
    if (this.account.me && p.acct === this.account.me.id) actions.push({ label: '修改昵称和性别', run: () => this.account.toggle(true) });
    else actions.push({ label: '举报', run: () => this.feedback.open('report', `举报玩家「${p.name}」（编号 ${p.id}，${this.net.line} 线）：`) });
    this.card.show({ title: p.name, tag: p.role === 'student' ? '本校学生' : '玩家', pages: [rows], actions });
  }

  /** Account actions on a player card (私聊 / 关注; filled in by the login code). */
  private playerActions(p: Peer): CardAction[] {
    const me = this.account.me;
    if (!p.acct) return [{ label: '私聊', run: () => note('对方是游客，登录的同学之间才能私聊') }];
    if (!me) return [{ label: '登录后私聊 / 关注', run: () => this.account.toggle(true) }];
    if (p.acct === me.id) return [];
    const on = this.account.isFollowing(p.acct);
    return [
      { label: '私聊', run: () => this.social.openChat({ id: p.id, name: p.name }) },
      { label: on ? '取消关注' : '关注', run: () => void this.account.follow(p.acct!, !on).then((ok) => note(ok ? (on ? `取消关注「${p.name}」` : `关注了「${p.name}」，TA 上线时会告诉你`) : '没成功，稍后再试')) },
    ];
  }

  // ---------------------------------------------------------------- pointer

  private pointerInside = false;
  private updateHover() {
    const tip = byId('tip'), pointer = this.input.activePointer;
    const view=this.farmingUI?.view;tip.classList.toggle('farm-hover',!!view);
    if (!this.pointerInside || pointer.wasTouch || pointer.isDown || this.editor.active || this.frozen() || this.wonder?.active || document.hidden || view&&!this.net.online || !view&&this.joystick) { tip.hidden = true; return; }
    const at = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if(view){
      if(this.farmEntrance.pick(at.x,at.y)||this.farmingUI.previewMove||this.farmingUI.previewTreeMove){tip.hidden=true;return;}
      const giant=this.farmGiants.pickHit(at.x,at.y),garden=this.farmGarden.pickHit(at.x,at.y),crop=this.farmingLayer.pickCropHit(at.x,at.y),cell=farmCellAt(at.x/PX_PER_M,at.y/PX_PER_M),now=this.farmingUI.serverNow;
      const depth=Math.max(giant?.depth??-Infinity,garden?.depth??-Infinity,crop?.depth??-Infinity),planter=garden?.entity;
      let text:string|null;
      if(giant&&giant.depth===depth)text=`${FARM_PLANT_BY_ID[giant.data.kind].name} · 成熟度 100%\n巨型作物`;
      else if(garden?.depth===depth&&planter?.kind==='tea')text=farmTeaHoverText(planter.data,now);
      else if(garden?.depth===depth&&planter?.kind==='pot')text=farmPotHoverText(planter.data,view,now);
      else if(crop)text=farmCropHoverText(crop.plot,view,now);
      else text=farmSoilHoverText(view,cell.c,cell.r,now);
      if(!text){tip.hidden=true;return;}tip.textContent=text;tip.hidden=false;
      const bounds=this.game.canvas.getBoundingClientRect(),x=bounds.left+pointer.x*bounds.width/this.game.scale.width,y=bounds.top+pointer.y*bounds.height/this.game.scale.height,rect=tip.getBoundingClientRect();
      tip.style.left=`${Math.max(4,Math.min(innerWidth-rect.width-4,x+rect.width+18>innerWidth?x-rect.width-14:x+14))}px`;
      tip.style.top=`${Math.max(4,Math.min(innerHeight-rect.height-4,y+rect.height+14>innerHeight?y-rect.height-10:y+10))}px`;return;
    }
    if(this.forestryTarget&&this.plants.pickTree(at.x,at.y)){tip.hidden=true;return;}
    const hit = this.pickAt(at.x, at.y);
    if (!hit) { tip.hidden = true; return; }
    tip.textContent = hit.name; tip.hidden = false;
    const bounds = this.game.canvas.getBoundingClientRect();
    tip.style.left = `${bounds.left + pointer.x * bounds.width / this.game.scale.width + 14}px`;
    tip.style.top = `${bounds.top + pointer.y * bounds.height / this.game.scale.height + 10}px`;
  }


  /** What sits under world px (X, Y): a remote player, an NPC, or a named building (roof or facade). */
  private pickAt(X: number, Y: number): { name: string; peer?: Peer; npc?: NonNullable<ReturnType<NpcLayer['pick']>>; label?: CampusLabel; animal?: AnimalRec; room?: { id?: number; name: string; type: string } } | null {
    const peer = this.remotes.pick(X, Y);
    if (peer) return { name: peer.name, peer };
    if (this.level) {
      const l = this.level, ib = this.interiors?.get(l.b)?.at(l.f);
      if (!ib) return null;
      const room = this.interior?.roomAtScreen(X, Y);
      if (room) {
        const name = this.roomLabel(l.b, l.f, room), type = room.f[Math.min(l.f, room.f.length - 1)][0];
        return { name: `${ib.plan.name} · ${l.f + 1}F · ${name}`, room: { id: room.id, name, type } };
      }
      if (ib.cellAt(X / PX_PER_M, Y / PX_PER_M) === 0) return null;
      const hall = ib.hallAt(X / PX_PER_M, Y / PX_PER_M);
      if (hall) { const fl = ib.floor(l.f), name = fl.hallName(hall); return { name: `${ib.plan.name} · ${l.f + 1}F · ${name}`, room: { name, type: fl.hallKind(hall) } }; }
      return { name: `${ib.plan.name} · ${l.f + 1}F`, room: { name: ib.plan.name, type: 'corridor' } };
    }
    const animal = this.animals.pick(X, Y);
    if (animal) return { name: `${animal.name} · ${animal.species === 'cat' ? '校园猫' : '校园狗'}`, animal };
    const npc = this.npcs.pick(X, Y);
    if (npc) return { name: `${npc.def.name} · ${npc.def.tag.split(' · ')[0]}`, npc };
    const label = this.buildingAt(X / PX_PER_M, Y / PX_PER_M);
    return label ? { name: label.name, label } : null;
  }

  private buildingPicker: BuildingPicker | null = null;

  private buildingAt(mx: number, my: number): CampusLabel | null {
    this.buildingPicker ??= new BuildingPicker(this.world.meta);
    return this.buildingPicker.at(mx, my, this.interiors ?? null);
  }

  /** Delayed material cues belong to one scene/account/line and are discarded after leaving it. */
  private farmSoundLater(cue:FarmSound,delay=0,point?:{x:number;y:number},grade=0){
    const acct=this.play.self?.acct,line=this.net.line,building=this.level?.b,floor=this.level?.f,owner=this.farmingUI.view?.owner,space=this.farmingUI.view?.space;
    const play=()=>{if(!this.net.online||this.play.self?.acct!==acct||this.net.line!==line||this.level?.b!==building||this.level?.f!==floor||this.farmingUI.view?.owner!==owner||this.farmingUI.view?.space!==space)return;this.audio.farm(cue,grade,point?Math.hypot(point.x-this.pos.x,point.y-this.pos.y):0);};
    if(delay>0)this.time.delayedCall(delay,play);else play();
  }

  /** 野餐垫: a confirmed change on this line plays once, with the actor's hand when it is this player. */
  private picnicEffect(e:CampusPicnicEffect){
    const mine=e.actor===this.play.self?.acct,near=Math.hypot(e.x-this.pos.x,e.y-this.pos.y)<12;
    if(!mine&&!near)return;
    // The actor bends over the mat (placing with the seed pose, picking up with the harvest pose), facing it; eating and
    // raising a cup happen sitting, with no bend.
    const tool=e.kind==='take'||e.kind==='unfood'||e.kind==='unflower'?'harvest':'seed',now=performance.now(),bends=!['eat','toast','photo'].includes(e.kind);
    const toward=(x:number,y:number)=>{const dx=e.x-x,dy=e.y-y;return Math.abs(dx)*CAMPUS_PICNIC_RULES.half.y>=Math.abs(dy)*CAMPUS_PICNIC_RULES.half.x?(dx>0?2:1):(dy>0?0:3);};
    let actor:CampusPicnicActor|null=null;
    if(mine){
      const dir=toward(this.pos.x,this.pos.y);actor={x:this.pos.x,y:this.pos.y,dir};
      if(bends&&!this.me.sitting&&!this.riding){this.facing=DIRS[dir];this.picnicPose={tool,dir,at:now,x:this.pos.x,y:this.pos.y};}else if(!bends)actor={x:this.pos.x,y:this.pos.y,dir:DIRS.indexOf(this.facing)};
    }else{
      const id=this.remotes.idOfAccount(e.actor),at=id===null?null:this.remotes.motion(id);
      if(id!==null&&at&&Math.hypot(at.x-e.x,at.y-e.y)<=CAMPUS_PICNIC_RULES.reach+.8){
        const dir=toward(at.x,at.y);actor={x:at.x,y:at.y,dir};
        if(bends&&!this.remotes.forestActs().some(p=>p.id===id))this.picnicRemotePoses.set(id,{tool,dir,at:now,x:at.x,y:at.y});
        if(!bends)actor={x:at.x,y:at.y,dir:unpackPicnicState(at.state).dir};
      }
    }
    // A group photo: everyone in it raises their cup together (wherever they are drawn), then the shutter.
    const together=e.kind==='photo'?(e.people??[]).map(p=>this.picnicActor(p.acct)).filter((a):a is CampusPicnicActor=>!!a):undefined;
    this.campusPicnicLayer.effect(e,actor,together);
    if(e.kind==='photo'){this.picnicPhoto(e);return;}
    // Sounds land with the action: the cloth as it flaps open, a portion as it drops into the basket or leaves it, the
    // clink of cups, the dish as it is finished.
    const cue=e.kind==='lay'||e.kind==='fold'?'cloth':e.kind==='toast'?'clink':e.kind==='eat'?'eat':e.kind==='flower'||e.kind==='unflower'?'flower':'basket',delay=e.kind==='lay'?180:e.kind==='food'||e.kind==='flower'?450:e.kind==='fold'||e.kind==='toast'?0:e.kind==='eat'?1300:260;
    this.farmSoundLater(cue,delay,e);
  }

  /** Where a student is drawn (this player or someone in sight), sitting or standing, for the cups of a group photo. */
  private picnicActor(acct:number):CampusPicnicActor|null{
    if(acct===this.play.self?.acct)return {x:this.pos.x,y:this.pos.y,dir:DIRS.indexOf(this.facing)};
    const id=this.remotes.idOfAccount(acct),at=id===null?null:this.remotes.motion(id);
    return at?{x:at.x,y:at.y,dir:unpackPicnicState(at.state).dir}:null;
  }

  /**
   * The group photo: cups go up, then the shutter and a white flash for everyone nearby. Those in it also get the
   * picture itself, the screen at that moment, as a small print they can save.
   */
  private picnicPhoto(e:CampusPicnicEffect){
    this.audio.farm('clink',0,Math.hypot(e.x-this.pos.x,e.y-this.pos.y));
    const account=this.play.self?.acct,line=this.net.line,inIt=(e.people??[]).some(p=>p.acct===account);
    this.time.delayedCall(450,()=>{
      const flash=()=>{this.audio.play('photo');const white=document.createElement('div');white.className='campus-picnic-flash';document.body.append(white);requestAnimationFrame(()=>white.classList.add('fade'));setTimeout(()=>white.remove(),600);};
      if(this.play.self?.acct!==account||this.net.line!==line||!this.sharingPublic())return;
      if(!inIt){flash();return;}
      // The picture: a 4:3 frame of the game canvas centred on the mat, wide enough for the three seats and the cups.
      if(this.play.self?.acct!==account||this.net.line!==line||!this.sharingPublic())return;
      const cam=this.cameras.main,w=Math.round(5.2*PX_PER_M*cam.zoom),cx=(e.x*PX_PER_M-cam.worldView.x)*cam.zoom,cy=(e.y*PX_PER_M-cam.worldView.y)*cam.zoom-w*.75*.18;
      const crop=campusPicnicPhotoCrop(cx,cy,w,this.game.scale.width,this.game.scale.height),names=(e.people??[]).map(p=>p.name);
      if(!crop){const mat=this.campusPicnicUI.state?.mats.find(m=>m.id===e.id)??null,people=(e.people??[]).map(p=>({name:p.name,look:p.acct===account?this.look:this.remotes.peer(this.remotes.idOfAccount(p.acct)??-1)?.look??null}));flash();this.campusPicnicUI.showPhoto(campusPicnicKeepsake(mat,people),names,e.id,'纪念卡');return;}
      this.game.renderer.snapshotArea(crop.x,crop.y,crop.w,crop.h,image=>{
        if(this.play.self?.acct!==account||this.net.line!==line||!this.sharingPublic())return;flash();
        if(image instanceof HTMLImageElement)this.campusPicnicUI.showPhoto(image.src,names,e.id);
      });
    });
  }

  /** Others' bends over a mat: held for one action's length, dropped the moment they walk, sit or leave sight. */
  private updatePicnicRemotePoses(now:number){
    for(const[id,pose]of this.picnicRemotePoses){
      const avatar=this.remotes.avatarOf(id),at=this.remotes.motion(id),st=at?unpackPicnicState(at.state):null;
      const over=!avatar||!at||!st||st.moving||st.pose!==0||now-pose.at>=farmActionDuration(pose.tool)||Math.hypot(at.x-pose.x,at.y-pose.y)>.4||this.remotes.forestActs().some(p=>p.id===id);
      if(over){avatar?.setFarmPose(null);this.picnicRemotePoses.delete(id);continue;}
      avatar.setFarmPose({tool:pose.tool,grade:0,dir:pose.dir,progress:(now-pose.at)/farmActionDuration(pose.tool),charging:false});
    }
  }

  /** Sitting down on a picnic mat: the scene's own sitting, standing back up where the player stood. */
  private sitOnMat(seat:CampusPicnicSeat,mat:string){
    if(this.riding||this.me.sitting)return;
    const stand={...this.pos};
    this.pos={x:seat.x,y:seat.y};this.facing=seat.facing;
    this.sitDown(0);this.seat!.stand=stand;this.picnicSeat=mat;this.syncPlayer();
  }

  /** 上灶: a sound for every accepted step, the ingredient or dish in flight, and the player turning to the pot to work it. */
  private cookEffect(e:FarmCookEffect){
    const cue=({begin:'paper',pick:'basket',heat:'sizzle',miss:'miss',wrong:'miss',done:'plate'} as const)[e.kind as 'begin'];
    if(cue)this.audio.farm(cue);
    if(e.kind==='pick'&&e.item)this.farmCookLayer.drop(e.item,this.pos);
    if(e.kind==='miss'||e.kind==='wrong')this.farmCookLayer.smoke();
    if(e.kind==='done'&&e.item)this.farmCookLayer.finish(e.item,e.count??1,this.pos);
    if(!['pick','heat','done'].includes(e.kind)||this.me.sitting||this.riding)return;
    const dx=FARM_COOK_STATION.ax-this.pos.x,dy=FARM_COOK_STATION.ay-this.pos.y,a=ACTIONS.indexOf('wave');
    this.facing=Math.abs(dy)>=Math.abs(dx)?(dy>0?'down':'up'):(dx>0?'right':'left');this.me.doAction(a,performance.now());this.net.send({t:'act',a});
  }

  private orderBoxEffect(kind:FarmOrderBoxEffect,at:{x:number;y:number}){
    if(kind==='settle')this.audio.play('coin');else this.audio.farm('basket');
    if(this.me.sitting||this.riding)return;
    const dx=at.x-this.pos.x,dy=at.y-1.6-this.pos.y,a=ACTIONS.indexOf('wave');
    this.facing=Math.abs(dy)>=Math.abs(dx)?(dy>0?'down':'up'):(dx>0?'right':'left');this.me.doAction(a,performance.now());this.net.send({t:'act',a});
  }

  private clickAt(X: number, Y: number) {
    if(this.farmDeliveryUI.takeDismissTap()||this.canteenShiftUI.takeDismissTap()||this.farmOrderBoxUI.takeDismissTap()||this.farmCookUI.takeDismissTap()||this.campusPicnicUI.takeDismissTap())return;
    if(!this.frozen()&&this.farmDeliveryUI.pick(X,Y,PX_PER_M)){this.farmDeliveryUI.open();return;}
    if(this.sharingPublic()&&!this.frozen()){
      const seated=this.remotes.pick(X,Y);if(seated&&this.remotes.avatarOf(seated.id)?.sitting)return this.showPlayerCard(seated);
      const share=this.farmSharingLayer.pick(X,Y);
      if(share&&this.farmSharingUI.use(share.station,share.slot))return;
      const mat=this.campusPicnicLayer.pick(X,Y);
      if(mat&&this.campusPicnicUI.tapMat(mat))return;
    }
    if(!this.frozen()){
      const station=this.canteenShiftLayer.pick(X,Y);
      if(station&&this.canteenShiftUI.use(station.kind,station.index))return;
      const stall=this.farmOrderBoxLayer.pick(X,Y);
      if(stall&&this.farmOrderBoxUI.within(stall)){this.farmOrderBoxUI.use(stall);return;}
    }
    if(this.canForestry()){
      const tree=this.plants.pickTree(X,Y);
      if(tree&&Math.hypot(tree.x-this.pos.x,tree.y-this.pos.y)<=FORESTRY_RULES.reach)return this.beginForestry(tree);
    }
    this.cancelForestryWork();
    if(this.farmingUI?.active){
      if(this.frozen())return;
      if(this.farmingUI.useSelectedItem())return;
      if(this.farmingUI.vehicle?.mounted){if(this.farmingUI.tool)this.farmingUI.toggleWorking();return;}
      this.walkTo(X/PX_PER_M,Y/PX_PER_M);return;
    }
    if(this.sports?.click(X/PX_PER_M,Y/PX_PER_M))return;
    if (this.wonder?.fp.on) return this.interact();
    const hit = this.pickAt(X, Y);
    if (hit?.peer) return this.showPlayerCard(hit.peer);
    if (hit?.npc) return this.showNpcCard(hit.npc);
    if (hit?.animal) return this.pets.card(hit.animal);
    if (hit?.room) return this.showRoomCard(hit.room.name, hit.room.type, hit.room.id ?? null);
    if (hit?.label) {
      const near = this.nearby?.id === hit.label.id;
      return this.showLabelCard(hit.label, !near);
    }
    this.card.hide();
    this.walkTo(X / PX_PER_M, Y / PX_PER_M);
  }

  // ---------------------------------------------------------------- click-to-walk

  private walkTo(x: number, y: number) {
    this.stopAutoWalk();
    if (this.level) return;
    if (Math.hypot(x - this.pos.x, y - this.pos.y) < 0.6 || (this.farmingUI?.active && this.blocker().circleBlocked(x, y, 0.2))) return;
    this.navigator ??= new Navigator(this.world);
    const pts:[number,number][]|null = this.farmingUI?.view?farmSceneRoute(this.farmingUI.view,this.pos,{x,y}):this.navigator.route(this.pos.x, this.pos.y, x, y);    if (!pts) return;
    const [ex, ey] = pts[pts.length - 1];
    const marker = this.add.graphics().setDepth(-299);
    marker.lineStyle(2, 0x3e2512, 1).strokeEllipse(ex * PX_PER_M, ey * PX_PER_M, 16, 8);
    marker.lineStyle(2, 0xffd84a, 1).strokeEllipse(ex * PX_PER_M, ey * PX_PER_M, 12, 6);
    this.autoWalk = { pts, k: 1, marker, lastX: this.pos.x, lastY: this.pos.y, still: 0 };
  }

  private stopAutoWalk() {
    this.farmSignWalking=null;this.refillWalkingUntil=0;
    this.autoWalk?.marker.destroy();
    this.autoWalk = null;
  }

  /** Steer along the route; gives up when blocked for a moment. */
  private followAutoWalk(dt: number): { x: number; y: number; run: boolean } {
    const w = this.autoWalk!;
    let [tx, ty] = w.pts[Math.min(w.k, w.pts.length - 1)];
    while (w.k < w.pts.length - 1 && Math.hypot(tx - this.pos.x, ty - this.pos.y) < (this.farmingUI.active?.05:.5)) {
      if (!this.farmingUI.active&&!this.navigator?.clearLine([this.pos.x, this.pos.y], w.pts[w.k + 1])) break;
      [tx, ty] = w.pts[++w.k];
    }
    const dx = tx - this.pos.x, dy = ty - this.pos.y, d = Math.hypot(dx, dy);
    if (w.k >= w.pts.length - 1 && d < 0.25) { this.stopAutoWalk(); return { x: 0, y: 0, run: false }; }
    w.still = Math.hypot(this.pos.x - w.lastX, this.pos.y - w.lastY) < 0.01 ? w.still + dt : 0;
    w.lastX = this.pos.x; w.lastY = this.pos.y;
    if (w.still > 0.6) { this.stopAutoWalk(); return { x: 0, y: 0, run: false }; }
    // run when the destination is far
    let left = d;
    for (let i = w.k + 1; i < w.pts.length && left < 30; i++) left += Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]);
    const run = left >= 30 && (!this.play?.weak || !!this.riding);
    const speed = this.riding ? (run ? RIDE_SPRINT : RIDE_SPEED) : (run ? RUN_SPEED : WALK_SPEED) * (this.wonder?.speed ?? 1);
    // Land on the corner even at low FPS instead of stepping past it and oscillating.
    const scale = d > 0 && dt > 0 ? Math.min(1, d / (speed * dt)) / d : 0;
    return { x: dx * scale, y: dy * scale, run };
  }

  // ---------------------------------------------------------------- HUD

  private updateHud() {
    this.updateHover();
    this.tasks?.update();
    const { x, y } = this.pos;
    let best: CampusLabel | null = null;
    let bestD = 60;
    for (const l of this.world.meta.labels) {
      if (l.kind === 'utility') continue;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < bestD) {
        best = l;
        bestD = d;
      }
    }
    const ground = CLASS_NAME[this.world.classAt(x, y)] ?? '';
    this.nearDoor = this.findDoor();
    this.nearby = this.findNearby();
    // at a door on the hidden (north / side) face the building fades well out, so the entrance can be seen
    this.buildings.seeThrough = this.nearDoor && this.nearDoor.ny < 0.3 ? 0.3 : 0.62;
    this.nearNpc = this.riding || this.level || this.farmingUI?.active ? null : this.npcs.nearest(x, y, 2.2);
    if(!this.farmingUI.active){this.passport.check(x,y,this.nearby);if(this.nearby)stats.visit(this.nearby.id);}
    const t = this.clock.now();
    if (t.sec >= 22.5 * 3600 || t.sec < 5.5 * 3600) stats.max('night', 1);
    const wk = this.weather.weather.kind;
    if (wk === 'rain' || wk === 'storm') stats.max('rain', 1);
    this.seatTarget = this.findSeat();
    this.target = this.findTarget();
    this.dormRooms.update(!this.frozen(), this.target?.k === 'room' && !!this.currentDormRoom());
    const prompt = byId('prompt');
    prompt.hidden = !this.target || this.target.k==='farm-sign'&&this.frozen() || this.card.open || this.farmDeliveryUI.active || this.canteenShiftUI.active || this.farmOrderBoxUI.active || this.farmCookUI.active || this.campusPicnicUI.active || this.target.k==='campus-tree' || this.target.k==='farm-share' || this.target.k==='greenhouse-repair' || (this.farmingUI.active&&(this.target.k==='greenhouse-door'||this.target.k==='greenhouse-water'||this.target.k==='farm-gate'||this.target.k==='farm-water'||this.target.k==='farm-device'||this.target.k==='farm-tree'||this.target.k==='farm-wood'||this.target.k==='farm-garden'||this.target.k==='farm-giant'||this.target.k==='farm-facility'));
    if (this.target) {
      const both = this.seatTarget && this.target.k !== 'seat' && this.target.k !== 'bench' && this.target.k !== 'getup';
      prompt.innerHTML = this.promptHtml(this.target) + (both ? ` · <b>${this.joystick ? '' : '空格'}</b>${this.seatTarget?.k === 'seat' && this.seatTarget.s.lie ? `躺${this.seatTarget.s.what}` : '坐下'}` : '');
    }
    if(!this.farmingUI.active){this.sem.tick();this.sem.autoReach();}
    const lap = this.laps.live(performance.now());
    if(this.farmingUI?.active)this.hud.setPlace(`${this.farmingUI.view!.mine?'我的':this.farmingUI.view!.ownerName+'的'}${this.farmingUI.view?.space==='greenhouse'?'温室':'实践园'} · ${this.farmingUI.view!.mine?'自由耕种':'好友来访'}`);
    else if (this.level && this.interiors) {
      const ib = this.interiors.get(this.level.b)!.at(this.level.f);
      const r = ib.roomAt(x, y), h = ib.hallAt(x, y);
      const where = r ? this.roomLabel(ib.id, this.level.f, r) : h ? ib.floor(this.level.f).hallName(h) : '走廊';
      this.hud.setPlace(`${ib.plan.name} ${this.level.f + 1}F · ${where}`);
    } else if (lap) this.hud.setPlace(`跑圈计时 ${lap}`);
    else if (this.nearDoor) this.hud.setPlace(`${this.nearDoor.text} · ${this.nearDoor.name}`);
    else this.hud.setPlace(best ? `${best.name}${bestD < 25 ? '' : '附近'} · ${ground}` : ground);
    const [lon, lat] = this.world.toLonLat(x, y);
    this.hud.setCoord(`${x.toFixed(1)}, ${y.toFixed(1)} m　${lat.toFixed(5)}°N ${lon.toFixed(5)}°E`);
    this.hud.setFps(this.game.loop.actualFps);
    this.play.renderHud();
  }

  // ---------------------------------------------------------------- 第八批: animals, following

  /** The animals' ground: walkable classes minus everything that stands still (no bikes: those move). */
  private animalGround() {
    this.world.rebuildBlocked();
    installFarmWorks(this.world);
    this.props.blockAll(true);
    this.structures.blockAll();
    this.plants.blockAll();
    const still = this.world.blockedCopy();
    this.reblock();
    const ok = new Uint8Array(256);
    for (const c of ANIMAL_GROUND) ok[c] = 1;
    const { cols, rows, cell, grid } = this.world;
    this.animals.setGround((x, y) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
      const i = cy * cols + cx;
      return ok[grid[i]] === 1 && !still[i];
    });
  }

  private async loadAnimals() {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}campus/api/animals`);
      if (r.ok) this.animals.set(await r.json());
    } catch { /* offline: no animals */ }
  }

  /** Follow a player on foot (peer id), or stop (null). */
  private setFollow(id: number | null, name = '') {
    if (id === null) {
      if (this.follow) note(`不再跟随「${this.follow.name}」`);
      this.follow = null;
      return;
    }
    this.follow = { id, name, at: 0 };
    note(`跟随「${name}」`, '动一下方向键就停下');
  }

  /** Every ~0.8 s: walk to just behind the person followed; stop when they are out of sight. */
  private stepFollow() {
    const f = this.follow!;
    const now = performance.now();
    if (now - f.at < 800) return;
    f.at = now;
    const at = this.remotes.where(f.id);
    if (!at || this.level) {
      this.setFollow(null);
      return note(`看不到「${f.name}」了`, '有关系的人可以在背包 → 关系里传送过去');
    }
    const tx = at.x / PX_PER_M, ty = at.y / PX_PER_M;
    const d = Math.hypot(tx - this.pos.x, ty - this.pos.y);
    if (d < 2) { this.stopAutoWalk(); return; }
    const k = (d - 1.4) / d;
    const gx = this.pos.x + (tx - this.pos.x) * k, gy = this.pos.y + (ty - this.pos.y) * k;
    const free = this.world.nearestFree(gx, gy, 0.3, 3);
    if (free) this.walkTo(free.x, free.y);
  }

  // ---------------------------------------------------------------- multiplayer

  private setupNet() {
    const dpr = Math.max(1, Math.round(this.dpr));
    this.remotes = new RemotePlayers(this, dpr);
    this.remotes.farmDriver=p=>!!this.farmingUI?.view?.vehicle?.mounted&&p.acct===this.farmingUI.view.owner;
    this.remotes.bikeOf = (id) => this.props.bikes.find((b) => b.rider === id || b.passenger === id)?.v ?? 0;
    this.remotes.driverOf = id => this.props.bikes.find(b => b.passenger === id)?.rider ?? 0;
    this.remotes.rearLook = (id) => {
      const rear = this.props.bikes.find((b) => b.rider === id)?.passenger;
      if (!rear) return null;
      return rear === this.net?.me?.id ? this.look : this.remotes.peer(rear)?.look ?? null;
    };
    this.remotes.localDriver = id => id && id === this.net?.me?.id && this.riding && !this.passenger ? { ...this.pos, state: packState(DIRS.indexOf(this.facing), this.walked > 0, false, RIDE_POSE) } : null;
    // people on my floor are lit like the floor (the server only sends indoor people on the same floor)
    this.remotes.indoors = (x, y) => this.farmingUI?.view?.space==='greenhouse'||!!this.level && (this.interiors?.get(this.level.b)?.at(this.level.f).cellAt(x, y) ?? 0) > 1;
    this.remotes.lieLift = (x, y) => {
      const fl = this.level && this.interiors?.floor(this.level.b, this.level.f);
      return (fl && seatNear(fl, x, y, 0.3)?.lift) || 0;
    };
    const status = () => this.social.setStatus(this.net.status, this.net.line, this.net.lines, this.net.me?.name,
      this.net.line>=FARM_PRIVATE_LINE ? '个人菜园' : undefined);
    this.net = new NetClient(
      () => ({
        t: 'hello', name: storedName(), look: this.look, x: this.pos.x, y: this.pos.y, token: this.account?.token ?? undefined,
        ...(this.level ? { b: this.level.b, f: this.level.f } : {}),
        ...(this.farmingUI?.active?{farm:this.farmingUI.view!.owner,farmSpace:this.farmingUI.view?.space}:{}),
      }),
      {
        welcome: (m) => {
          this.farmWoodland?.resetContinuity();
          this.campusTap=null;this.campusTapperAction=null;this.campusTappers?.cancelHeld();this.campusTappers?.close();
          this.farmSharingUI?.close();
          this.clearForestry();this.clearRemoteForestry();
          this.sports?.disconnected();
          this.relationSpots = [];
          if (m.now) this.clock.sync(m.now);
          this.remotes.reset(m.roster);
          void this.loadAnimals();
          this.syncBikes(m.bikes ?? [], true);
          this.weather.set(m.weather);
          this.me.setName(m.me.name);
          if (m.me.look !== this.look) this.net.send({ t: 'look', look: this.look });
          try { localStorage.setItem('cziu.name', m.me.name); } catch { /* private mode */ }
          // the hello position may be stale (teleported while connecting): the local one wins
          if(m.line>=FARM_PRIVATE_LINE||this.farmPositionPending){this.pos={x:m.x,y:m.y};this.syncPlayer();this.farmPositionPending=false;}
          else if(!this.farmingUI?.active && Math.hypot(m.x - this.pos.x, m.y - this.pos.y) > 1) this.net.send({ t: 'tp', x: this.pos.x, y: this.pos.y, in: !!this.level });
          this.social.add(null,m.line>=FARM_PRIVATE_LINE?'已进入个人菜园，只有同园访客可见。':m.ghost ? `已进入 ${m.line} 线。你现在是游客（幽灵）：能看到大家，但别人看不到你，也听不到你说话。登录账号后就能互动了` : `已进入 ${m.line} 线，附近的人能看到你。按 Enter 聊天`, null);
          status();
        },
        message: (m) => {
          const now = performance.now();
          const mine = (id: number) => id === this.net.me?.id;
          switch (m.t) {
            case 'sports-state': case 'sports-error': case 'sports-records': this.sports?.receive(m); break;
            // head counts come every 5 s; keep the own line's count current in between
            case 'join': this.remotes.add(m.p); if(this.net.line<FARM_PRIVATE_LINE)this.net.lines[this.net.line - 1]++; status(); break;
            case 'leave':
              this.cancelRemoteForestry(m.id);
              this.remotes.remove(m.id);
              if(this.net.line<FARM_PRIVATE_LINE)this.net.lines[this.net.line - 1] = Math.max(1, this.net.lines[this.net.line - 1] - 1);
              status();
              break;
            case 'rename':
              if (mine(m.p.id)) {
                if (this.account.me) { this.account.me.name = m.p.name; this.account.me.gender = m.p.gender ?? 'undisclosed'; this.account.render(); }
                this.me.setName(m.p.name);
                this.wearLook(m.p.look, false);
                try { localStorage.setItem('cziu.name', m.p.name); } catch { /* private mode */ }
                status();
              } else {
                if(this.remotes.peer(m.p.id)?.acct!==m.p.acct)this.cancelRemoteForestry(m.p.id);
                this.remotes.rename(m.p);
              }
              break;
            case 'profile': this.account.applyProfile(m.account); break;
            case 'chat':
              if (mine(m.id)) this.me.say(m.text, now);
              else this.remotes.chat(m.id, m.text, now);
              this.social.add(m.name, m.text, m.scope, m.toName);
              break;
            case 'emote': if (mine(m.id)) this.me.showEmote(m.e, now); else this.remotes.emote(m.id, m.e, now); break;
            case 'act': this.remotes.act(m.id, m.a, now); break;
            // put back where the server has us: off any seat too (a refused hop onto it), or a head floats in the aisle
            case 'fix': if (this.me.sitting) { this.seat = null; this.me.stopPose(); } this.pos = { x: m.x, y: m.y }; this.syncPlayer(); break;
            case 'lines': status(); break;
            case 'relations': {
              this.relationSpots = m.list; this.marksCache.at = 0;
              for (const r of this.play.self?.rels ?? []) {
                const online = m.list.find(p => p.acct === r.acct);
                r.id = online?.id ?? 0; r.line = online?.line ?? 0;
              }
              break;
            }
            case 'sys': this.social.add(null, m.text, null); break;
            case 'weather': this.weather.set(m.w); break;
            case 'bikes': this.syncBikes(m.list, false); break;
            case 'farmDelivery':this.farmDeliveryUI.receive(m);break;
            case 'riding': {
              // Old clients/servers may repeat seat messages during movement.
              // Same-seat updates must not overwrite the interpolated rider position.
              if (m.i === this.riding?.i && m.passenger === this.passenger) break;
              const wasPassenger = this.passenger;
              this.riding = m.i === null ? null : this.props.bikes.find(b=>b.i===m.i) ?? null;
              this.passenger = m.i !== null && m.passenger; this.passengerState = m.state;
              this.pos = { x: m.x, y: m.y }; this.facing = DIRS[m.state & 3];
              if (m.i !== null) {
                this.fishing?.cancel(); this.stopAutoWalk(); this.clearNav(); this.follow = null;
                this.seat = null; this.me.stopPose();
              }
              if (this.passenger && !wasPassenger) note('坐上了双人自行车后座', '由驾驶员控制方向 · 按 E 随时下车');
              if (m.i === null && wasPassenger) note('已从后座下车');
              this.syncPlayer(); break;
            }
            case 'inventory':this.play.receiveInventory(m);break;
            case 'self': {
              const prev = this.play.self;
              if(!m.s||prev?.acct!==m.s.acct)this.receiveFarm({t:'farm',farm:null,personal:{claimed:false,hoe:0,water:0,waterLeft:0,harvests:0},at:Date.now()});
              this.play.setSelf(m.s);this.farmingUI.markScarecrowsDirty();
              this.farmingUI.markStatsDirty();
              if (!m.s || prev?.acct !== m.s.acct) {
                this.storyDialogue?.close();this.clubFlowerRid=null;this.farmingUI.resetMill();this.farmingUI.resetStats();this.farmingUI.resetScarecrows();this.campusTappers.reset();this.campusTap=null;this.campusTapperAction=null;this.campusTapperLayer.setTappers([]);this.campusTapperLayer.clearEffects();this.farmWorksLayer.setMillState(null);this.millWalkingUntil=0;
                this.farmSharingUI.close();this.farmSharingLayer.receive(null);this.campusPicnicUI.close();
                this.bandUI?.identityChanged();
                this.relationSpots = []; this.marksCache.at = 0;
                this.fishing?.cancel();
                this.wonder.reset(); stats.bind(m.s?.acct ?? null, m.s?.exploration);
                if (m.s) this.net.send({ t: 'explore', progress: stats.snapshot() });
              } else if (m.s) stats.merge(m.s.exploration);
              this.sem.onSelf(prev, m.s); this.tasks?.update(); break;
            }
            case 'fishing': this.fishing.receive(m); break;
            case 'farmClaimed':if(this.farmStarterGift.receive(m))closePanels();break;
            case 'farm': this.receiveFarm(m);status();break;
            case 'garden':{this.gardenUI.receive(m);const state=this.gardenUI.state;if(state&&state.owner===this.play.self?.acct)this.farmingUI.personal.waterLeft=state.tools.waterLeft;if(m.ok&&m.effect)this.farmingUI.markStatsDirty();break;}
            case 'farmTruffle':this.farmingUI.receiveTruffle(m);break;
            case 'farmCartPeer':this.farmCartPeerState=m;break;
            case 'farmVisits':this.farmVisitsUI.receive(m);break;
            case 'farmVisitEffect':{this.farmVisitsLayer.context(this.farmingUI.view,this.net.online);if(this.net.online&&this.farmVisitsLayer.receive(m,this.farmingUI.view,this.net.me?.id??null,this.farmingUI.serverNow)&&m.mark==='wave'){const a=ACTIONS.indexOf('wave');if(m.by===this.net.me?.id){this.farmAction=null;this.me.doAction(a,performance.now());}else if(this.remotes.peer(m.by))this.remotes.act(m.by,a,performance.now());}break;}
            case 'farmHarvester':if(this.farmingUI.receiveHarvester(m)){this.farmHarvester.update(this.farmingUI.view,m.appearance,m.at,this.farmingUI.serverNow,this.net.online);for(const effect of m.effects??[]){if(this.farmHarvester.harvest(effect)){const p=farmCellCenter(effect.c,effect.r);this.audio.farm('harvest',0,Math.hypot(p.x-this.pos.x,p.y-this.pos.y));}}}break;
            case 'farm-truffle-anim':this.receiveTruffleAnimation(m);break;
            case 'farmMill': this.farmingUI.receiveMill(m);this.farmingUI.markStatsDirty();if(m.acct===this.play.self?.acct){this.farmWorksLayer.setMillState(m,this.pos);if(m.accepted&&m.effect)this.audio.farm(m.effect.kind==='start'?'machine':'basket');}break;
            case 'farmStats': this.farmingUI.receiveStats(m);break;
            case 'farmScarecrows': this.farmingUI.receiveScarecrows(m);break;
            case 'farmShare':
              this.farmSharingUI.receive(m);this.farmSharingLayer.receive(m);
              if(m.effect&&m.line===this.net.line&&this.sharingPublic()){this.farmSharingLayer.effect(m.effect);this.farmSoundLater('basket',180,m.effect);}
              break;
            case 'campusPicnic':
              this.campusPicnicUI.receive(m);this.campusPicnicLayer.receive(m);
              if(m.effect&&m.line===this.net.line&&this.sharingPublic())this.picnicEffect(m.effect);
              break;
            case 'forestry': this.receiveForestry(m);break;
            case 'forestry-anim': this.receiveRemoteForestry(m);break;
            case 'forestry-tappers': this.campusTappers.receive(m);this.campusTapperLayer.setTappers(this.campusTappers.tappers,m.at);break;
            case 'forestry-tapper-anim': this.receiveCampusTapperAnimation(m);break;
            case 'farm-wood-anim': this.receiveWoodAnimation(m);break;
            case 'farmVehicle': {
              const wasDriving=!!this.farmingUI.vehicle?.mounted;
              this.farmingUI.receiveVehicle(m.owner,m.vehicle);
              if(!wasDriving&&this.farmingUI.vehicle?.mounted){this.stopAutoWalk();this.clearNav();this.follow=null;this.seat=null;this.me.stopPose();}
              break;
            }
            case 'dorm-rooms': case 'dorm-number-result':
              this.dormRooms.receive(m); this.interior?.refreshNames(); break;
            case 'band': this.bandState = m.state; this.audio?.receiveBand(m.state); this.bandUI?.receive(m.state); break;
            case 'fishAnnouncement': this.catchBanner.receive(m); break;
            case 'reveal': this.sem.reveal(m); break;
            case 'w': {
              const was = this.wonder.active;
              this.wonder.message(m);
              this.sem.syncTabs(); this.tasks.update();
              if (!was && this.wonder.active) { this.map.close(); this.stopAutoWalk(); this.clearNav(); this.follow = null; }
              break;
            }
            case 'wm': this.wonder.move(m.list); break;
            case 'clubFlowers': {
              this.clubFlowerState = m; this.clubFlowersLayer.receive(m); this.stalls.flowersChanged();
              if (m.rid && m.rid === this.clubFlowerRid) {
                this.clubFlowerRid = null;
                if (m.accepted === false && m.reason) note(m.reason);
                else if (m.accepted && m.effect && !this.level && !this.farmingUI.active && !this.frozen()) this.showStory(this.stalls.flowerThanks(m.effect.stall));
              }
              // Nearby, the flower is seen going from the giver's hand into the vase.
              const e = m.effect;
              if (e && !this.level) {
                const from = e.actor === this.play.self?.acct ? this.pos : this.picnicActor(e.actor);
                const spot = (this.world.meta.structures ?? []).find((s) => s.t === 'club_stall' && s.k === e.stall);
                if (spot && Math.hypot(spot.x - this.pos.x, spot.y - this.pos.y) < 30) { this.clubFlowersLayer.effect(e, from); this.farmSoundLater('flower',420,spot); }
              }
              break;
            }
            case 'stalls':
              this.stalls.setList(m.list);
              this.structures.setStalls(m.list);
              this.clubDisplays.setList(m.list);
              break;
            case 'club': this.stalls.setMine(m.me); break;
            case 'job': this.sem.onJob(m); break;
            case 'canteenShift': this.canteenShiftUI.receive(m); break;
            case 'farmCook': this.farmCookUI.receive(m); break;
            case 'toast': if(!this.farmingUI.showNotice(m.text,m.sub))flash(m.text, m.sub); this.stalls.saved(m.text); if (/声望 \+/.test(m.text + (m.sub ?? ''))) this.audio.play('coin'); break;
            case 'pet': {
              const by = mine(m.by) ? null : this.remotes.where(m.by);
              this.pets.onPet(m.id, m.act, m.ok, by ? { x: by.x / PX_PER_M, y: by.y / PX_PER_M } : null, mine(m.by), m.text);
              break;
            }
            case 'animal': this.animals.upsert(m.a); break;
            case 'animalGone': this.animals.remove(m.id); break;
            case 'relask': this.play.asked(m.from, m.kind); break;
            case 'duo': {
              const e = DUO_ACTS[m.a]?.emote ?? 0;
              for (const id of [m.from, m.to]) { if (mine(id)) this.me.showEmote(e, now); else this.remotes.emote(id, e, now); }
              if (mine(m.from) || mine(m.to)) this.audio.play('card');
              break;
            }
            case 'warp':
              this.clearRemoteForestry();
              this.farmPositionPending=false;
              this.clearNav();
              if (this.riding) this.dismount();
              if (this.me.sitting) this.getUp();
              this.stopAutoWalk();
              this.pos = { x: m.x, y: m.y };
              this.setLevel(m.b ? { b: m.b, f: m.f } : null);
              this.syncPlayer();
              this.player.setName(this.farmingUI.view?.space==='greenhouse'?'in':this.level?'in':'');
              if(this.farmNavigation&&!this.farmingUI.active){
                const goal=this.farmNavigation;this.farmNavigation=null;
                if(performance.now()<goal.until)this.startNav(goal.x,goal.y,goal.name);
              }
              this.cameras.main.centerOn(this.player.x, this.player.y);
              this.updateHud();
              break;
            case 'level':
              if ((m.b ?? null) !== (this.level?.b ?? null) || (m.b && m.f !== this.level?.f)) {
                this.pos = { x: m.x, y: m.y };
                this.setLevel(m.b ? { b: m.b, f: m.f } : null);
                this.syncPlayer();
              }
              break;
          }
        },
        snapshot: (t, list) => this.remotes.snapshot(list, performance.now(), t),
        status: () => {
          if (this.net.status === 'offline') { this.farmingUI?.resetHarvester();this.farmWoodland?.resetContinuity();this.farmingUI?.resetMill();this.farmingUI?.resetStats();this.farmingUI?.resetScarecrows();this.campusTappers?.reset();this.campusTap=null;this.campusTapperAction=null;this.campusTapperLayer?.setTappers([]);this.campusTapperLayer?.clearEffects();this.farmWorksLayer?.setMillState(null);this.millWalkingUntil=0;this.farmSharingUI?.close();this.farmSharingLayer?.receive(null);this.clearRemoteForestry();this.clearForestry();if(this.refillWalkingUntil)this.stopAutoWalk();this.pendingRefill=null;this.refillPose=null;this.dormRooms.disconnected(); this.remotes.reset([]); this.relationSpots = []; this.marksCache.at = 0; this.fishing?.cancel();this.farmingUI?.closeDevice();this.farmingUI?.cancel(); }
          status();
        },
      },
    );
    this.social = new Social({
      chat: (text, scope, to) => {
        stats.add('chats');
        if (this.net.online) this.net.send({ t: 'chat', text, scope, to });
        else {
          this.me.say(text, performance.now());
          this.social.add('我（离线）', text, scope);
        }
      },
      emote: (e) => {
        if (this.net.online) this.net.send({ t: 'emote', e });
        else this.me.showEmote(e, performance.now());
      },
      action: (a) => {
        this.me.doAction(a, performance.now());
        this.net.send({ t: 'act', a });
      },
      line: (n) => this.net.send({ t: 'line', n }),
      rename: (name) => {
        if (this.net.online) this.net.send({ t: 'name', name });
        else this.social.add(null, '离线时不能改名', null);
      },
    });
    status();
    this.net.connect();
  }

  // ---------------------------------------------------------------- automation

  private exposeTestHook() {
    (window as unknown as { __cziu: unknown }).__cziu = {
      state: () => ({
        x: this.pos.x,
        y: this.pos.y,
        cls: this.world.classAt(this.pos.x, this.pos.y),
        zoom: this.cameras.main.zoom,
        place: byId('hud-place').textContent,
      }),
      fps: () => Math.round(this.game.loop.actualFps),
      /** Read-only lifecycle census for the dense-farm QA fixture; no render work is added to the frame loop. */
      farmLifecycle:()=>{
        const roots=this.children.list,objects:Phaser.GameObjects.GameObject[]=[];
        const visit=(o:Phaser.GameObjects.GameObject)=>{objects.push(o);if(o instanceof Phaser.GameObjects.Container)for(const child of o.list)visit(child);};for(const o of roots)visit(o);
        const textures=Object.values(this.textures.list) as Phaser.Textures.Texture[],farmTextures=textures.filter(t=>t.key.startsWith('farm_')||t.key.startsWith('greenhouse_'));
        return {space:this.farmingUI.view?.space??'campus',objects:objects.length,roots:roots.length,farmImages:objects.filter(o=>'texture'in o&&String((o as Phaser.GameObjects.Image).texture?.key??'').startsWith('farm_')).length,
          textures:textures.length,farmTextureKeys:farmTextures.map(t=>t.key).sort(),farmTextureBytes:farmTextures.reduce((sum,t)=>sum+t.source.reduce((n,s)=>n+s.width*s.height*4,0),0),
          renderer:this.game.renderer.type,activeTweens:this.tweens.getTweens().length,farm:this.farmingLayer.inspect(),orchard:this.farmOrchard.inspect().trees.length,facilities:this.farmFacilities.inspect().facilities.length};
      },
      bandAudio: () => this.audio.bandAudioState(),
      farmAudio: () => this.audio.farmAudioState(),
      rendering: () => {
        const textures = (Object.values(this.textures.list) as Phaser.Textures.Texture[]).map(t => ({ key: t.key,
          bytes: t.source.reduce((sum, source) => sum + source.width * source.height * 4, 0),
          copy: t instanceof Phaser.Textures.CanvasTexture ? t.buffer?.byteLength ?? 0 : 0 }));
        return { renderer: this.game.renderer.type, player:{x:this.player.x,y:this.player.y,visible:this.player.visible,alpha:this.player.alpha},camera:{x:this.cameras.main.worldView.x,y:this.cameras.main.worldView.y,w:this.cameras.main.worldView.width,h:this.cameras.main.worldView.height,zoom:this.cameras.main.zoom},count: textures.length, bytes: textures.reduce((sum, t) => sum + t.bytes + t.copy, 0),
          top: textures.sort((a, b) => b.bytes + b.copy - a.bytes - a.copy).slice(0, 12) };
      },
      appearance: () => ({ look: this.look, ...avatarOf(this.look), name: AVATARS[avatarOf(this.look).avatar].name, texture: this.player.texture.key, frame: this.player.frame.name }),
      teleport: (x: number, y: number) => this.teleport(x, y),
      goto: (id: string) => {
        const t = this.resolveTarget(id);
        if (t) this.teleport(t.x, t.y);
        return t;
      },
      input: (x: number, y: number, run = false) => {
        this.scripted = x === 0 && y === 0 ? null : { x, y, run };
      },
      zoom: (z: number) => this.setZoom(z),
      /** campus clock: time('20:30') jumps to that time today; optional speed multiplier */
      time: (hhmm: string, speed?: number) => this.clock.set(hhmm, speed),
      dayNight: () => ({ tint: this.dayNight.tint.toString(16), mode: this.dayNight.mode, dark: this.dayNight.dark, sun: this.dayNight.elevation, az: this.dayNight.azimuth }),
      /** shadow stamps drawn last frame, leaves in the air / on the ground */
      shadowAt: (x: number, y: number) => this.shadows.probe(x * PX_PER_M, y * PX_PER_M),
      shadowInfo: () => this.shadows.info,
      fx: () => ({ shadows: this.shadows.drawn, leaves: this.leaves.active, season: this.season, wind: windOf(this.weather.weather), sun: sunThrough(this.weather.weather) }),
      npcs: () => ({ ...this.npcs.counts(), people: this.npcs.people.length, dark: this.dayNight.dark, sun: this.dayNight.elevation }),
      talk: () => { this.updateHud(); this.interact(); return byId('card').hidden ? null : byId('card').innerText; },
      target: () => { this.updateHud(); return this.target ? this.target.k : null; },
      /** 第九批: the prompt's text, whether the player is frozen by a dialog, seats near by, a hop on this floor */
      prompt: () => { this.updateHud(); return byId('prompt').hidden ? null : byId('prompt').innerText; },
      frozen: () => this.frozen(),
      /** 实物特写: hold up a bag item's prop (or a whole definition); its state while it is up */
      closeup: (what: string | CloseUpDef) => { const def = typeof what === 'string' ? ITEM_PROPS[what] : what; if (def) this.hold(def); return !!def; },
      closeupLock: (digits: number, prompt: string) => { const w = window as unknown as { __lockTried?: string }; this.storyContext = this.storyContextKey(); this.closeup.lock({ kind: digits === 3 ? 'drawer' : 'case', digits, prompt }, (code) => { w.__lockTried = code; }); },
      closeupChalk: (prompt: string) => { const w = window as unknown as { __chalkTried?: string }; this.storyContext = this.storyContextKey(); this.closeup.chalk(prompt, (text) => { w.__chalkTried = text; }); },
      closeupState: () => ({ open: this.closeup.open, kind: document.querySelector<HTMLElement>('.closeup')?.dataset.kind ?? null, status: document.querySelector('.cu-counter')?.textContent ?? '' }),
      sem: () => this.play.self?.sem ?? null,
      journal: (tab: string) => { this.sem.journal.open(tab); return byId('journal').innerText; },
      space: () => { this.space(); return { sitting: this.me.sitting, card: this.card.title }; },
      guards: () => ({ n: this.guards.count, at: this.guards.spots }),
      seats: (r = 8) => {
        const fl = this.level && this.interiors?.floor(this.level.b, this.level.f);
        if (!fl) return [];
        return fl.items.flatMap((it) => seatsOf(it)).filter((q) => Math.hypot(q.x - this.pos.x, q.y - this.pos.y) < r)
          .sort((a, b) => Math.hypot(a.x - this.pos.x, a.y - this.pos.y) - Math.hypot(b.x - this.pos.x, b.y - this.pos.y));
      },
      hop: (x: number, y: number) => {
        const fl = this.level && this.interiors?.floor(this.level.b, this.level.f);
        const at = fl ? fl.nearestFree(x, y, 0.3) : this.world.nearestFree(x, y, 0.3);
        if (at) { this.pos = { ...at }; this.net.send({ t: 'tp', x: at.x, y: at.y, in: !!this.level }); this.syncPlayer(); this.cameras.main.centerOn(this.player.x, this.player.y); }
        return at;
      },
      sitting: () => ({ sitting: this.me.sitting, seat: this.seat, x: this.pos.x, y: this.pos.y, facing: this.facing }),
      interact: () => { this.updateHud(); this.interact(); return { riding: this.riding?.i ?? null, sitting: this.me.sitting, card: this.card.title }; },
      click: (x: number, y: number) => { this.clickAt(x * PX_PER_M, y * PX_PER_M); return { card: this.card.title, walking: !!this.autoWalk }; },
      level: () => this.level,
      torch: (on: boolean) => { this.testTorch = on; },
      face: (dx: number, dy: number) => { this.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'; },
      seen: (id: number) => this.remotes.where(id),
      /** my player id, and a remote player's pose as I receive it (宿舍: lying in a bunk) */
      me: () => this.net.me?.id ?? null,
      poseOf: (id: number) => { const m = this.remotes.motion(id); return m ? m.state >> 4 : null; },
      peerOf: (id: number) => this.remotes.peer(id) ?? null,
      enter: (b: string, k = 0) => {
        const ib = this.interiors?.get(b);
        const d = ib?.plan.doors[k];
        if (!ib || !d) return null;
        const distance = (d.reach ?? 0) + 1.1;
        const at = this.world.nearestFree(d.x + d.nx * distance, d.y + d.ny * distance, 0.3, 3);
        if (!at) return null;
        this.teleport(at.x, at.y);
        this.updateHud();
        if (this.target?.k !== 'enter') return { target: this.target?.k ?? null };
        this.enter(b, this.target.door);
        return { ...this.level, x: this.pos.x, y: this.pos.y };
      },
      /** where the plan doors and the outdoor door markers of a building are (metres) */
      doors: (b: string) => ({
        plan: this.interiors?.get(b)?.plan.doors.map((d) => [d.x, d.y, d.nx, d.ny]),
        meta: this.world.meta.buildings.find((x) => x.id === b)?.doors?.map((d) => [d.x, d.y, d.nx, d.ny, d.grand ? 1 : 0]),
      }),
      /** hop (as the server allows indoors) beside the nearest core: 'up' / 'down' = the foot of that flight, 'lift' = its door */
      stairs: (what: 'up' | 'down' | 'lift' = 'up') => {
        const ib = this.level && this.interiors?.get(this.level.b)?.at(this.level.f);
        if (!ib) return null;
        const fl = ib.floor(this.level!.f);
        const cores = ib.plan.stairs.filter((s) => what === 'lift' ? s.lift : ib.leads(s, this.level!.f, what === 'up')).map((st) => {
          const a = what === 'lift' ? ib.liftDoor(st)! : ib.arrival(st, what === 'down');
          return { st, x: a.x, y: a.y };
        }).sort((a, b) => Math.hypot(a.x - this.pos.x, a.y - this.pos.y) - Math.hypot(b.x - this.pos.x, b.y - this.pos.y));
        const c = cores[0];
        const at = c && fl.nearestFree(c.x, c.y, 0.3, 2);
        if (!c || !at) return null;
        this.pos = { ...at };
        this.net.send({ t: 'tp', x: at.x, y: at.y, in: true });
        this.syncPlayer();
        this.updateHud();
        return { x: at.x, y: at.y, target: this.target?.k ?? null, core: c.st.id };
      },
      /** where the player is on the stairs (debug) */
      spot: () => {
        const ib = this.level && this.interiors?.get(this.level.b)?.at(this.level.f);
        if (!ib) return null;
        const sp = ib.stairAt(this.pos.x, this.pos.y);
        return { f: this.level!.f, x: this.pos.x, y: this.pos.y, kind: ib.cellAt(this.pos.x, this.pos.y), lane: sp?.lane, t: sp?.t, len: sp?.len, core: sp?.st.id,
          cores: ib.plan.stairs.map((st) => ({ id: st.id, w: st.w, d: st.d, land: st.land, up: st.up, down: st.down, upEnd: ib.laneEnd(st, 'up'), downEnd: ib.laneEnd(st, 'down'), arrUp: ib.arrival(st, true), arrDown: ib.arrival(st, false) })) };
      },
      /** walk up / down the nearest flight until the climb happens (or 5 s pass) */
      climbWalk: async (up: boolean) => {
        const ib = this.level && this.interiors?.get(this.level.b)?.at(this.level.f);
        if (!ib) return null;
        const lane = up ? 'up' : 'down';
        const dist = (s: InteriorStair) => { const e = ib.laneEnd(s, lane); return Math.hypot(e.x - this.pos.x, e.y - this.pos.y); };
        const st = ib.plan.stairs.filter(s => ib.leads(s, this.level!.f, up)).sort((a, b) => dist(a) - dist(b))[0];
        if (!st) return null;
        // round the rail: first onto the landing beside the flight's foot, then up / down it
        const f0 = this.level!.f, t0 = performance.now();
        const foot = ib.arrival(st, !up), end = ib.laneEnd(st, lane);
        let goal: { x: number; y: number } = ib.stairAt(this.pos.x, this.pos.y)?.lane === lane ? end : foot;
        let iters = 0;
        while (this.level && this.level.f === f0 && performance.now() - t0 < 6000) {
          const dx = goal.x - this.pos.x, dy = goal.y - this.pos.y, L = Math.hypot(dx, dy);
          if (L < 0.35 && goal === foot) { goal = end; continue; }
          this.scripted = { x: dx / (L || 1), y: dy / (L || 1), run: false };
          iters++;
          await new Promise((r) => setTimeout(r, 50));
        }
        this.scripted = null;
        return { level: this.level, x: this.pos.x, y: this.pos.y, facing: this.facing, iters, ms: Math.round(performance.now() - t0), goal, end };
      },
      lift: (f: number) => {
        const ib = this.level && this.interiors?.get(this.level.b)?.at(this.level.f);
        const l = ib?.liftNear(this.pos.x, this.pos.y, 2);
        if (!l) return null;
        this.ride(l.st, f);
        return this.level;
      },
      exit: () => {
        const ib = this.level && this.interiors?.get(this.level.b);
        if (!ib) return null;
        const d = ib.plan.doors[0];
        if (this.level!.f !== 0) return { error: 'not on 1F' };
        // hop to the door the way the stairs hop works, then go out through it
        this.pos = ib.floor(0).nearestFree(d.ix, d.iy, 0.3) ?? { x: d.ix, y: d.iy };
        this.net.send({ t: 'tp', x: this.pos.x, y: this.pos.y, in: true });
        this.exitBuilding(d);
        return { x: this.pos.x, y: this.pos.y };
      },
      bikes: () => this.props.bikes.filter((b) => b.rider || b.x !== b.home.x || b.y !== b.home.y).map((b) => [b.i, b.x, b.y, b.rider, b.passenger]),
      riding: () => ({ bike: this.riding?.i ?? null, passenger: this.passenger, driver: this.riding?.rider ?? null }),
      bikeHomes: () => this.props.bikes.map(b => ({ i: b.i, ...b.home, v: b.v })),
      /** 第八批: where the sim puts every animal now (two clients must agree), what is drawn, own state */
      animals: (tSec?: number) => this.animals.simAt(tSec ?? this.clock.ms() / 1000),
      animalAt: (id: number) => this.animals.where(id),
      animalNodes: (id: number) => this.animals.nodes(id, this.clock.ms() / 1000),
      animalsReady: () => ({ ground: this.animals.ready, n: this.animals.list.length }),
      pet: (id: number, act: 'pet' | 'feed' | 'play' | 'photo' = 'pet', item?: string) => this.net.send({ t: 'pet', id, act, item }),
      self: () => this.play.self,
      fishing: () => ({ session: this.fishing.session, nearWater: this.fishingWater, hut: FISHING_HUT, nodes: FISHING_NODES }),
      farmEntrance:()=>this.farmEntrance.inspect(),
      farmStarterGift:()=>this.farmStarterGift.inspect(),
      farmWorks: () => ({ shops: FARM_WORKS, rendered: this.farmWorksLayer.inspect() }),
      farming: () => ({view:this.farmingUI.view,personal:this.farmingUI.personal,tool:this.farmingUI.tool,crop:this.farmingUI.crop,charging:this.farmingUI.charging,vehicle:this.farmingUI.vehicle,orders:this.farmingUI.orders,placement:this.farmingUI.previewDevice,input:{continuous:this.farmContinuous.inspect(),source:this.farmInputSource,pinch:!!this.pinchStart,canvasTouches:this.canvasTouches().length,joystick:this.joystick?{...this.joystick.vector}:null,autoWalking:!!this.autoWalk,chargeTarget:this.farmingUI.chargeTarget},render:this.farmingLayer.inspect()}),
      greenhouse:()=>this.farmGreenhouse.inspect(),
      greenhouseRepairScreen:(target:FarmRestorationTarget)=>{const p=farmRestorationPoint(target),cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(p.x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+((p.y*PX_PER_M-8)-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      farmFacilities:()=>this.farmFacilities.inspect(),
      farmTruffle:()=>({state:this.farmingUI.personal.truffle,appearance:this.farmingUI.view?.truffleAppearance,render:this.farmTruffle.inspect(),dig:this.truffleDig.inspect(),tap:this.farmTap}),
      farmHarvester:()=>({state:this.farmingUI.harvesterState,appearance:this.farmingUI.view?.harvesterAppearance,render:this.farmHarvester.inspect(),tap:this.farmTap}),
      farmVisits:()=>({render:this.farmVisitsLayer.inspect(),open:this.farmVisitsUI.open,tap:this.farmTap}),
      garden:()=>({...this.gardenUI.inspect(),render:this.dormGarden.inspect()}),
      farmDecorations:()=>this.farmDecorations.inspect(),
      farmTreeMove:()=>({intent:this.farmingUI.previewTreeMove,render:this.farmTreeMove.inspect()}),
      farmPlanterMove:()=>({intent:this.farmingUI.previewMove,render:this.farmGarden.inspect()}),
      farmPaddy:()=>this.farmPaddy.inspect(),
      farmGarden:()=>this.farmGarden.inspect(),
      farmWoodland:()=>this.farmWoodland.inspect(),
      campusTappers:()=>({held:this.campusTappers.heldKind,tappers:this.campusTappers.tappers,render:this.campusTapperLayer.inspect(),pendingTap:!!this.campusTap}),
      resourceScreen:(x:number,y:number)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      farmGiants:()=>({...this.farmGiants.inspect(),hold:this.giantHold}),
      farmStats:()=>this.farmingUI.inspectStats(),
      farmMill:()=>({...this.farmingUI.inspectMill(),world:this.farmWorksLayer.inspectMill()}),
      farmFeedback:()=>({action:this.farmAction?{tool:this.farmAction.tool,dir:this.farmAction.dir,at:this.farmAction.at}:null,render:this.farmingLayer.inspect()}),
      farmOrchard:()=>this.farmOrchard.inspect(),
      farmPopupTarget:(c:number,r:number)=>this.farmManagedScreen(farmCellCenter(c,r),this.farmTargetBounds(c,r),this.farmingUI.view?.facilities?.some(f=>f.c===c&&f.r===r&&f.kind==='harvester_hut')),
      farmSharing:()=>({ui:this.farmSharingUI.inspect(),state:this.farmSharingUI.state,render:this.farmSharingLayer.inspect()}),
      canteenShift:()=>this.canteenShiftUI.inspect(),
      farmCook:()=>({...this.farmCookUI.inspect(),...this.farmCookLayer.inspect()}),
      farmCart:()=>({...this.farmCartUI.inspect(),layer:this.farmCartLayer.inspect(),peer:this.farmCartPeerLayer.inspect(),peerState:this.farmCartPeerState}),
      clubFlowers:()=>({state:this.clubFlowerState,render:this.clubFlowersLayer.inspect()}),
      campusPicnic:()=>({ui:this.campusPicnicUI.inspect(),render:this.campusPicnicLayer.inspect(),state:this.campusPicnicUI.state,playerDepth:this.player.depth,tint:this.dayNight.tint,
        pose:this.picnicPose?{tool:this.picnicPose.tool,dir:this.picnicPose.dir}:null,playerTexture:this.player.texture.key,sitting:this.me.sitting,facing:this.facing,
        remotePoses:[...this.picnicRemotePoses].map(([id,p])=>({id,tool:p.tool,texture:this.remotes.avatarOf(id)?.img.texture.key??null}))}),
      orderBox:()=>({...this.farmOrderBoxUI.inspect(),...this.farmOrderBoxLayer.inspect()}),
      delivery:()=>({...this.farmDeliveryUI.inspect(),bikes:this.props.bikes.filter(b=>b.delivery).map(b=>({id:b.i,x:b.x,y:b.y,rider:b.rider,visible:b.img.visible,appearance:b.delivery})),riding:this.riding?.i??null,texture:this.me.rideKey}),
      farmShareScreen:(station:FarmShareStationId,slot:number)=>{const p=farmShareSlotPoint(station,slot);if(!p)return null;const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(p.x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+((p.y*PX_PER_M-25)-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      forestry:()=>({target:this.forestryTarget,state:this.forestryState,working:!!this.forestryWork,pending:this.forestryPending?.op??null,pose:this.forestryAction,render:this.forestryLayer.inspect()}),
      forestryTree:(id:string)=>this.plants.inspectTree(id),
      forestryPeers:()=>({poses:this.remotes.forestActs(),pending:this.remoteForestryPending.size,timers:this.remoteForestryTimers.size,render:this.forestryLayer.inspect()}),
      forestryScreen:(x:number,y:number)=>{const cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+((y*PX_PER_M-8)-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      farmOrders: (place?:string) => this.farmingUI.openOrders(place),
      farmMenu: () => this.farmingUI.openGate(),
      farmScreen: (c:number,r:number) => {const p=farmCellCenter(c,r),cam=this.cameras.main,box=this.game.canvas.getBoundingClientRect();return {x:box.left+(p.x*PX_PER_M-cam.worldView.x)*cam.zoom*box.width/this.game.scale.width,y:box.top+(p.y*PX_PER_M-cam.worldView.y)*cam.zoom*box.height/this.game.scale.height};},
      fishingBook: (tab?: string) => this.fishing.open(tab),
      fishingSound: (event: Parameters<Sound['fishing']>[0]) => this.audio.fishing(event),
      shop: (id: string) => this.play.shopCard(id),
      wonder: () => this.wonder.v,
      /** a 七不思议 op as the panel would send it (the server's test-only ops need WONDERS_TEST) */
      wonderSend: (op: string, mode?: string) => this.net.send({ t: 'w', op, mode }),
      wonderVisual: () => this.wonder.inspect(),
      wonderAim: (x: number, y: number) => { this.wonder.fp.yaw = Math.atan2(y - this.pos.y, x - this.pos.x); return { on: this.wonder.fp.on, yaw: this.wonder.fp.yaw }; },
      /** every prop and icon of the run on one sheet (art review) */
      wonderSheet: () => wonderSheet(),
      wonderTarget: () => this.wonder.target(),
      chasers: () => this.wonder.chasers,
      /** an E press as the real input would do it */
      pressE: () => this.interact(),
      clockMs: () => this.clock.ms(),
      /** put the player next to animal id (as a teleport) */
      toAnimal: (id: number) => {
        const a = this.animals.list.find((q) => q.id === id);
        const p = a && this.animals.simAt(this.clock.ms() / 1000).find((q) => q.id === id);
        if (!p) return null;
        this.teleport(p.x + 0.8, p.y + 0.3);
        return { x: this.pos.x, y: this.pos.y };
      },
      openPet: (id: number, tab?: string) => this.pets.open(id, tab),
      /** every coat's sheet, one row each, k× (art review) */
      animalSheets: (k = 3) => {
        const cv = document.createElement('canvas');
        cv.width = ANIMAL_W * ANIMAL_FRAMES * k;
        cv.height = ANIMAL_H * COATS.length * k;
        const g = cv.getContext('2d')!;
        g.imageSmoothingEnabled = false;
        g.fillStyle = '#8fbf5a';
        g.fillRect(0, 0, cv.width, cv.height);
        COATS.forEach((c, i) => g.drawImage(buildAnimalSheet(c.species, c.id, ['none', 'red', 'blue', 'yellow', 'bell'][i % 5]), 0, i * ANIMAL_H * k, ANIMAL_W * ANIMAL_FRAMES * k, ANIMAL_H * k));
        return cv.toDataURL();
      },
      station: () => { this.teleport(STATION.x, STATION.y + 0.6); this.updateHud(); return this.target?.k ?? null; },
      net: () => ({ status: this.net.status, line: this.net.line, lines: this.net.lines, me: this.net.me, remotes: this.remotes.count }),
      /** where a remote player is drawn now (metres, packed state) */
      remoteMotion: (id: number) => this.remotes.motion(id),
      /** the bicycles as drawn on this screen: own sprite and every remote player */
      rides: () => ({ me: { ...this.me.inspectRide(), id: this.net.me?.id ?? -1, dir: DIRS.indexOf(this.facing), deltaMs: Math.min(this.game.loop.delta, 100) }, remotes: this.remotes.inspectRides() }),
      netDiagnostics: () => this.net.diagnostics(),
      netRoutes: () => this.net.routeDiagnostics(),
      chat: (text: string, scope: 'near' | 'line' = 'near') => this.net.send({ t: 'chat', text, scope }),
      emote: (e: number) => this.net.send({ t: 'emote', e }),
      /** a raw protocol message (tests: what the server refuses) */
      send: (m: unknown) => this.net.send(m as Parameters<typeof this.net.send>[0]),
      /** detach the camera and centre it on (x, y) metres (art review shots); look(null) re-attaches */
      look: (x: number | null, y = 0) => {
        const cam = this.cameras.main;
        if (x === null) return void cam.startFollow(this.player, true, 0.2, 0.2, 0, 8);
        cam.stopFollow();
        cam.centerOn(x * PX_PER_M, y * PX_PER_M);
      },
      map: () => void this.map.toggle(this.pos),
      navigate: (x: number, y: number) => { this.startNav(x, y, 'test'); return this.route ? this.route.pts.length : 0; },
      sports:()=>this.sports.inspect(),
      sportsJoin:(court:string,mode:'practice'|'challenge'|'match',team:0|1=0)=>this.sports.join(court,mode,team),
      sportsAim:(x:number,y:number)=>this.sports.aimAtWorld(x,y),
      sportsBlocked:(points:[number,number][])=>points.map(([x,y])=>({x,y,blocked:this.world.circleBlocked(x,y,PLAYER_RADIUS)})),
      navigation: () => ({ active: !!this.route, goal: this.navGoal, step: this.navStep,
        guides: this.children.list.filter(o => o.getData('navigation')).length,
        progress: this.route?.trail.progress ?? 0, dots: this.route?.trail.dots.slice(this.route.trail.consumed) ?? [],
        points: this.route?.pts ?? [], banner: byId('nav-banner').hidden ? null : byId('nav-banner').textContent }),
      collision: (on: boolean) => void this.ground.collision.setVisible(on),
      structures: (x: number, y: number, r?: number) => this.structures.spritesNear(x, y, r),
      /** display objects whose bounds contain world px (X, Y): name, depth, alpha (art review) */
      under: (X: number, Y: number) => this.children.list.filter((o) => {
        const g = o as Phaser.GameObjects.Image;
        if (!g.getBounds || !g.visible || !g.getBounds().contains(X, Y)) return false;
        const c = (g as unknown as { _crop?: { x: number; y: number; width: number; height: number } })._crop;
        return !g.isCropped || !c || (X - g.x >= c.x && X - g.x < c.x + c.width && Y - g.y >= c.y && Y - g.y < c.y + c.height);
      }).map((o) => { const g = o as Phaser.GameObjects.Image; return { name: g.name, tex: g.texture?.key, depth: g.depth, alpha: g.alpha }; }),
      /** paint everything in view now; returns what is still pending */
      settle: () => {
        const cam = this.cameras.main;
        cam.preRender();
        this.ground.flush(cam);
        this.buildings.flush(cam, this.player);
        return { ground: this.ground.pending, buildings: this.buildings.pending };
      },
    };
  }
}

function storedName(): string | undefined {
  try {
    return localStorage.getItem('cziu.name') ?? undefined;
  } catch {
    return undefined;
  }
}

/** Existing look seeds map into the catalogue; new visitors start with a random design. */
function storedLook(): number {
  try {
    const stored = localStorage.getItem('cziu.look');
    const v = Number(stored);
    if (stored !== null && Number.isInteger(v) && v >= 0 && v < 1e6) return v;
    const n = lookOf({ avatar: Math.floor(Math.random() * AVATARS.length), colorway: 0, skin: 0 });
    localStorage.setItem('cziu.look', String(n));
    return n;
  } catch {
    return lookOf({ avatar: Math.floor(Math.random() * AVATARS.length), colorway: 0, skin: 0 });
  }
}
