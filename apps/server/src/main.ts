/**
 * 像素常信 game server: lines (分线), position sync with interest management, validation against the same
 * collision grid the client uses, nearby / line / private chat with a word filter, rate limits and a chat log,
 * shared bikes; plus the HTTP API (bulletin board, intros, feedback, accounts, health / metrics, admin).
 *
 *   npm run dev -w @cziu/server        (port 8787: ws /campus/ws, http /campus/api/*, /campus/admin;
 *                                       Vite proxies both in development)
 *   ADMIN_TOKEN=…                      admin password (else one is generated into data/admin-token.txt)
 *   GUESTS_VISIBLE=1                   guests are seen like everyone else (load tests with bots); otherwise a guest
 *                                      is a 「幽灵」 (第八批): sees everyone, nobody sees or hears them
 */
import {FARM_STARTER_ITEMS,FARM_STARTER_TOOLS} from '@cziu/shared';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, watchFile, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MYST_BY_ID, ACTIONS, DUO_ACTS, EMOTES, FISHING_LOOT_BY_ID, ITEM_BY_ID, Interiors, NET, RELATIONS, REL_ASK_S, REL_NAME, REP, RIDE_SPRINT, RUN_SPEED, RouteBook, STATS, World, WONDER_TICKET,
  PLAYER_RADIUS, blockFishingHut, decodeMove, encodeSnap, levelKey, makePopulation, moveWithCollision, randomNick, randomTitle, unpackState,
  campusPicnicDoors, type BikeState, type Blocker, type CampusMeta, type ChatScope, type ClientMsg, type DuoAct, type InteriorsData, type Level, type NpcData,
  type Peer, type PetAct, type RelKind, type Role, type ServerMsg, type SnapEntry,
} from '@cziu/shared';
import { Game, type Pos } from './game';
import { Semester, semClock } from './semester';
import { Fishing, type FishingResult } from './fishing';
import { PRIVATE_LINE, Wonders, type WPlayer } from './wonders';
import { Stalls, type StallResult } from './stalls';
import { WordFilter } from './filter';
import { sanitizePlayerText, withTextBoundaries } from './playerText';
import { WeatherFeed } from './weather';
import { Store, type Account } from './store';
import { BikeFleet } from './bikes';
import { FarmDelivery } from './farmDelivery';
import {farmDeliveryBikeId} from '@cziu/shared';
import { Band } from './band';
import { DormRooms, DormRoomError } from './dormRooms';
import { installFarmWorks } from '@cziu/shared';
import { FARM_AREA, FARM_PRIVATE_LINE, FARM_TRACTOR,FARM_GREENHOUSE,FARM_GREENHOUSE_AREA,FARM_GREENHOUSE_B, farmSpaceWithDebris, installFarmProcurement, type FarmEffect, type FarmMsg,type FarmSpace } from '@cziu/shared';
import { Farming, type FarmResult } from './farming';
import { Forestry } from './forestry';
import {ForestryTappers} from './forestryTappers';
import { FarmSharing, type FarmSharingChanges, type FarmSharingResult } from './farmSharing';
import { FarmingMill } from './farmingMill';
import { CanteenShifts } from './canteenShifts';
import { FarmCooking } from './farmCooking';
import {FarmCartPeers,type CartPeerActor} from './farmCartPeer';
import { CampusPicnic, type CampusPicnicChanges, type CampusPicnicResult } from './campusPicnic';
import { ClubFlowers } from './campusClubFlowers';
import { StoryFlags } from './storyFlags';
import { FarmingStats } from './farmingStats';
import { Inventory } from './inventory';
import { FARM_STATS_RULES } from '@cziu/shared';
import { FARM_CROP_BY_ID, farmTrellisPlacementProblem } from '@cziu/shared';
import { FARM_SHARE_STATIONS, installFarmSharing, type FarmShareState } from '@cziu/shared';
import { FORESTRY_VIEW_RANGE, type CampusPlant, type ForestryAnimation } from '@cziu/shared';
import { handleHttp, ipOf, loadAdminPage } from './api';

import { loadStudentRoster } from './studentRoster';
import { Sports } from './sports';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const CAMPUS = join(ROOT, '..', 'client', 'public', 'campus');
const PORT = Number(process.env.PORT ?? NET.PORT);
const LINE_CAP = Number(process.env.LINE_CAP ?? NET.LINE_CAP);

// ---------------------------------------------------------------------------------------------- world
const meta = JSON.parse(readFileSync(join(CAMPUS, 'campus.json'), 'utf8')) as CampusMeta;
const grid = new Uint8Array(inflateSync(readFileSync(join(CAMPUS, 'campus.bin'))));
const world = new World(meta, grid);
blockFishingHut(world);
installFarmWorks(world);
installFarmProcurement(world);
installFarmSharing(world);
// a rebuilt map (tools/mapgen) is picked up without a restart: validating moves against a stale grid snaps
// players back wherever the new map opened a way (用户 11-03: 通道里按 shift 会抽搐、走不动)
watchFile(join(CAMPUS, 'campus.bin'), { interval: 2000 }, () => {
  try {
    const next = new Uint8Array(inflateSync(readFileSync(join(CAMPUS, 'campus.bin'))));
    if (next.length === grid.length) {
      grid.set(next);
      world.rebuildBlocked();
      blockFishingHut(world);
      installFarmWorks(world);
      installFarmProcurement(world);
      installFarmSharing(world);
      console.log('campus.bin reloaded');
    }
  } catch (e) {
    console.warn('campus.bin reload failed', e);
  }
}).unref?.();
const spawn = meta.spawns.find((s) => s.id === 'south_gate') ?? meta.spawns[0];
/** V2: the enterable buildings (掀屋顶进楼); their floors are validated like the outdoors */
const interiors = new Interiors(JSON.parse(readFileSync(join(CAMPUS, 'interiors.json'), 'utf8')) as InteriorsData);
const filter = new WordFilter(join(ROOT, 'data', 'badwords.txt'));
const LOG_DIR = process.env.LOG_DIR ?? join(ROOT, 'logs');
mkdirSync(LOG_DIR, { recursive: true });
const DATA_DIR = join(ROOT, 'data');
const store = new Store(process.env.DB_FILE ?? join(DATA_DIR, 'cziu.db'));
// Brief maintenance/test connections may hold a write lock; background ticks must not terminate the process.
store.db.exec('pragma busy_timeout=5000');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? (() => {
  const f = join(DATA_DIR, 'admin-token.txt');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const t = randomBytes(18).toString('base64url');
  writeFileSync(f, t + '\n', { mode: 0o600 });
  console.log(`[server] admin token generated: ${f}`);
  return t;
})();
const ADMIN_PAGE = loadAdminPage(join(HERE, 'admin.html'));
/** 第八批: reputation, animals, errands, relationships … (same database) */
const game = new Game(store.db, meta, process.env.PHOTO_DIR ?? join(DATA_DIR, 'photos'), false,
  loadStudentRoster(process.env.STUDENT_ROSTER_FILE ?? join(dirname(process.env.DB_FILE ?? join(DATA_DIR, 'cziu.db')), 'student-roster.json')));
// 第九批 「常信奇妙学期」 (the weather feed below is read when a mystery asks for a clear night)
const sem = new Semester(store.db, meta, interiors, game, () => weather.current ?? null, semClock());
game.semOf = (a) => sem.state(a);
const fishing = new Fishing(store.db, game, world);
const farming = new Farming(store.db, game, Date.now, undefined, s => filter.clean(s));
const farmCartPeers=new FarmCartPeers();
const cartPeerActor=(p:Player,full=false):CartPeerActor=>({id:p.id,acct:p.account?.id??null,owner:p.farmOwner,field:p.farmSpace==='field'&&!p.level,mounted:p.bike>=0||!!(full&&p.account&&farming.vehicle(p.account.id)?.mounted),claimed:!!full&&!!p.account&&farming.personal(p.account.id).claimed,x:p.x,y:p.y});
setInterval(()=>{const actors=[...players.values()].map(p=>cartPeerActor(p)),at=Date.now();for(const p of players.values())if(p.farmOwner&&p.farmSpace==='field'&&p.account)send(p,{t:'farmCartPeer',owner:p.farmOwner,at,cart:farmCartPeers.state(p.farmOwner,actors,at)});},250).unref();
const inventory = new Inventory(store.db, game, farming, s => filter.clean(s));
const farmDelivery = new FarmDelivery(store.db,game,farming);
farming.garden.setInteriors(interiors);
const farmSharing = new FarmSharing(store.db,game);
const farmingMill = new FarmingMill(store.db,game);
const farmingStats = new FarmingStats(store.db,farming,farmingMill);
const forestry = new Forestry(store.db,game,(JSON.parse(readFileSync(join(CAMPUS,'plants.json'),'utf8')) as {plants:CampusPlant[]}).plants);
forestry.axeState=acct=>farming.mastery.tools(acct).axe;
forestry.woodlandBonus=(acct,at)=>farming.blessings.woodlandBonus(acct,at);
const forestryTappers=new ForestryTappers(store.db,game,(JSON.parse(readFileSync(join(CAMPUS,'plants.json'),'utf8')) as {plants:CampusPlant[]}).plants);
watchFile(join(CAMPUS,'plants.json'),{interval:2000},()=>{try{const next=JSON.parse(readFileSync(join(CAMPUS,'plants.json'),'utf8')) as {plants:CampusPlant[]};if(!Array.isArray(next.plants)||!next.plants.length)throw Error('Incomplete plant catalogue');forestry.setCatalog(next.plants);forestryTappers.setCatalog(next.plants);}catch(error){console.warn('plants.json reload failed; keeping last valid tree catalogue',error);}}).unref?.();
game.fishingOf = a => fishing.state(a);
game.farmOrdersOf = a => farming.orders(a);
const canteenShifts = new CanteenShifts(store.db, game, sem, semClock());
game.canteenShiftOf = a => canteenShifts.state(a);
const farmCooking = new FarmCooking(store.db, game, semClock());
game.farmCookOf = a => farmCooking.state(a);
const campusPicnic = new CampusPicnic(store.db, game, world, { doors: campusPicnicDoors(interiors), plants: (JSON.parse(readFileSync(join(CAMPUS, 'plants.json'), 'utf8')) as { plants: CampusPlant[] }).plants });
game.activeFarmTasks = a => farming.orders(a).active.length;
/** 第九批 #12 社团展位（二食堂门口 20 个，认领要管理员审核） */
const stalls = new Stalls(store.db, meta);
const clubFlowers = new ClubFlowers(store.db, game, new Map((meta.structures ?? []).filter(s => s.t === 'club_stall' && s.k).map(s => [s.k!, { x: s.x, y: s.y }])), id => stalls.all().some(c => c.id === id && c.status === 'active'));
const storyFlags = new StoryFlags(store.db);
const band = new Band(store.db, process.env.BAND_MUSIC_DIR ?? join(DATA_DIR, 'band-music'));
const dormRooms = new DormRooms(store.db, interiors);
// 社长久不上线的社团自动解散
setInterval(() => {
  const before = JSON.stringify(stalls.all());
  if (JSON.stringify(stalls.reload()) !== before) toAll({ t: 'stalls', list: stalls.all() });
}, 3600_000).unref?.();
const LABEL_IDS = new Set(meta.labels.map((l) => l.id));
const LABEL_NAME = new Map(meta.labels.map((l) => [l.id, l.name]));
/** NPCs you can talk to (reputation for the first chat with each one a day) */
const NPC_NAMES = (() => {
  try {
    const book = new RouteBook(JSON.parse(readFileSync(join(CAMPUS, 'npc.json'), 'utf8')) as NpcData);
    return new Map(makePopulation(book).map(d => [d.id, `${d.name} · ${d.tag}`]));
  } catch {
    return new Map<number, string>();
  }
})();
const NPC_IDS = new Set(NPC_NAMES.keys());
const GUESTS_VISIBLE = process.env.GUESTS_VISIBLE === '1';
/** shared bikes: the map's bike props in order; the ones moved or being ridden are kept here */
const BIKE_HOME = (meta.props ?? []).filter((p) => p.t === 'bike').map((p) => ({ x: p.x, y: p.y }));
const BIKE_COUNT = BIKE_HOME.length;

// ---------------------------------------------------------------------------------------------- state
interface Player extends Peer {
  ws: WebSocket;
  line: number;
  x: number;
  y: number;
  state: number;
  movedAt: number;
  tpAt: number;
  /** chat token bucket */
  tokens: number;
  tokensAt: number;
  ip: string;
  /** logged-in account (null = guest) */
  account: Account | null;
  /** the shared bike being ridden */
  bike: number;
  passenger: boolean;
  /** inside a building (V2), else null; key = "b:f" for the visibility filter */
  level: Level | null;
  levelKey: string;
  farmOwner: number | null;
  farmSpace:FarmSpace;
  /** name card: role, rank, a heart (accounts only) */
  card: { role?: Role; rank?: string; love?: 1; clubs?: string[]; marks?: string[] };
  /** last time (ms) of: an animal interaction, an NPC chat, a face-to-face action, a relationship ask */
  petAt: number;
  npcAt: number;
  duoAt: number;
  askAt: number;
  /** connected at (ms) */
  since: number;
  /** 第九批: sat down at (ms; 0 = standing) */
  sitAt: number;
  /** last accepted player-look change (ms), used to throttle wardrobe spam */
  lookAt: number;
}

/** Seen by the others: logged in (a guest is a 「幽灵」) — unless the server lets guests be seen. */
const seen = (p: Player) => !!p.account || GUESTS_VISIBLE;
const posOf = (p: Player): Pos => ({ x: p.x, y: p.y, b: p.farmOwner&&p.farmSpace==='greenhouse'?FARM_GREENHOUSE_B:p.level?.b ?? null, f: p.level?.f ?? 0 });

/** For the admin page: 「图文信息中心 3F」 inside, the nearest named place outside. */
function placeOf(p: Player): string {
  if (p.level) return `${LABEL_NAME.get(p.level.b) ?? p.level.b} ${p.level.f + 1}F`;
  let best = '', bd = 80 * 80;
  for (const l of meta.labels) {
    const d = (l.x - p.x) ** 2 + (l.y - p.y) ** 2;
    if (d < bd) { bd = d; best = l.name; }
  }
  return best ? `${best}附近` : '';
}

/** What a player collides with: the outdoor grid, or the floor they are on. */
const blockerOf = (p: Player): Blocker => p.farmOwner ? farming.blocker(p.farmOwner,p.farmSpace) : (p.level ? wonders.blocker(p as WPlayer, interiors.floor(p.level.b, p.level.f) ?? world) : world);

/**
 * A level change is allowed when it starts and ends where a real one would: entering from the landing in front of
 * one of the building's doors, changing floor from a stairwell, leaving through a ground-floor door.
 */
function levelOk(p: Player, b: string | null, f: number, x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!wonders.levelAllowed(p as WPlayer, b)) return false;
  const cur = p.level;
  if (b === null) {
    if (!cur || cur.f !== 0) return false;
    const ib = interiors.get(cur.b)!.at(cur.f);
    const d = ib.doorNear(p.x, p.y, 4);
    // Match the client's exit landing at the foot of an outdoor staircase.
    return !!d && Math.hypot(x - d.x - d.nx * (d.reach ?? 0), y - d.y - d.ny * (d.reach ?? 0)) < 5 && !world.circleBlocked(x, y, 0.3);
  }
  const ib = interiors.get(b);
  if (!ib || !Number.isInteger(f) || f < 0 || f >= ib.floors) return false;
  const fl = ib.floor(f);
  const target = fl.b;
  if (fl.circleBlocked(x, y, 0.25)) return false;
  if (!cur) {
    if (ib.plan.stairs.some(st => {
      if (!st.exterior) return false;
      const foot=ib.arrival(st,false), arrival=ib.arrival(st,f>0);
      return Math.hypot(p.x-foot.x,p.y-foot.y)<3.5 && Math.hypot(x-arrival.x,y-arrival.y)<2.5;
    })) return true;
    // from outside: at a door, arriving just inside it
    return f === 0 && ib.plan.doors.some((d) => Math.hypot(p.x - d.x, p.y - d.y) < 6 + (d.reach ?? 0) && Math.hypot(x - d.ix, y - d.iy) < 4);
  }
  if (cur.b !== b || f === cur.f) return false;
  const source = ib.at(cur.f);
  // stairs: one floor up / down from the top of the right flight, arriving on that core's landing
  if (Math.abs(f - cur.f) === 1) {
    const up = f > cur.f;
    for (const st of source.plan.stairs) {
      const dest = target.stairById.get(st.id);
      if (!dest || !source.leads(st, cur.f, up)) continue;
      const e = source.laneEnd(st, up ? 'up' : 'down');
      if (Math.hypot(p.x - e.x, p.y - e.y) > 2.4) continue;
      const a = target.arrival(dest, up);
      if (Math.hypot(x - a.x, y - a.y) < 2.5) return true;
    }
  }
  // a lift goes anywhere: from its door to its door
  const lift = source.liftNear(p.x, p.y, 2.5);
  const dest = lift && target.stairById.get(lift.st.id);
  const door = dest && target.liftDoor(dest);
  return !!door && Math.hypot(x - door.x, y - door.y) < 2.5;
}

function setLevel(p: Player, l: Level | null) {
  cancelFishing(p);
  p.level = l;
  p.levelKey = levelKey(l);
  sendDormFloor(p);
}

const lines: Map<number, Set<Player>> = new Map();
/** 七不思议: a run's team sits on its own private line, which hides everyone else */
const wonders = new Wonders(store.db, interiors, {
  access: a => game.wonderAccess(a), claimTicket: a => game.claimWonderTicket(a), useTicket: a => game.useWonderTicket(a),
  changed: a => { const q = byAcct(a); if (q) sendSelf(q); },
  send: (p, m) => send(p as Player, m as ServerMsg),
  toast: (p, t, sub) => toast(p as Player, t, sub),
  place: (w, line, level, x, y) => {
    const p = w as Player;
    if(p.farmOwner)leaveFarm(p);
    if (p.bike >= 0) dropBike(p);
    if (p.line !== line) { leaveLine(p); joinLine(p, line); send(p, welcome(p)); if (p.account) sendSelf(p); }
    setLevel(p, level);
    p.x = x; p.y = y; p.movedAt = p.tpAt = Date.now();
    send(p, { t: 'warp', b: level?.b ?? null, f: level?.f ?? 0, x, y });
  },
  byAcct: (a) => byAcct(a),
  nearby: (w, r) => near(w as Player, r),
  mystDone: (a, id) => (sem.state(a).myst[id] ?? 0) >= (MYST_BY_ID[id]?.steps.length ?? 1),
  isStudent: (a) => game.card(a).role === 'student',
  reward: (a, e) => { game.addRep(a, e === 'true' ? 30 : 15, 'wonders', e === 'true' ? '七不思议结局「到」' : '七不思议结局「补位」', false); const q = byAcct(a); if (q) sendSelf(q); },
});
if (wonders.problems.length) console.warn('[wonders] script problems:\n' + wonders.problems.join('\n'));
setInterval(() => wonders.tick(0.2), 200);
const weather = new WeatherFeed((w) => {
  const s = JSON.stringify({ t: 'weather', w } satisfies ServerMsg);
  for (const p of players.values()) if (p.ws.readyState === p.ws.OPEN) p.ws.send(s);
});
const players = new Map<number, Player>();
farming.occupantsFor=(owner,space)=>[...players.values()].filter(p=>p.farmOwner===owner&&p.farmSpace===space).map(p=>({x:p.x,y:p.y}));
const sports = new Sports<Player>(store.db, {
  players:()=>players.values(), player:id=>players.get(id),
  eligible:p=>!p.level&&!p.farmOwner&&p.bike<0&&!wonders.runOf(p as WPlayer),
  send:(p,m)=>{if(p.ws.bufferedAmount<64*1024)send(p,m);},
  place:(p,x,y)=>{p.x=x;p.y=y;p.movedAt=p.tpAt=Date.now();send(p,{t:'fix',x,y});},
});
setInterval(()=>sports.tick(),50).unref();
setInterval(()=>sports.sendNearby(),100).unref();
const fleet = new BikeFleet<Player>(BIKE_HOME, {
  players: () => players.values(), player: id => players.get(id),
  eligible: p => !!p.account && !p.level && !p.farmOwner && !wonders.runOf(p as WPlayer) && !sports.active(p),
  free: (x, y) => world.nearestFree(x, y, PLAYER_RADIUS, 3),
  seat: p => {
    cancelFishing(p); p.movedAt = Date.now();
    send(p, { t: 'riding', i: p.bike >= 0 ? p.bike : null, passenger: p.passenger, x: p.x, y: p.y, state: p.state });
  },
  changed: list => toAll({ t: 'bikes', list }),
  personalPosition:(owner,x,y,line)=>farmDelivery.position(owner,x,y,line),
});
/** A second tab on the same account may not drive or cancel the first tab's fish fight. */
const fishingOwners = new Map<number, number>();
let nextId = 1;

function newId(): number {
  for (let k = 0; k < 65535; k++) {
    const id = nextId;
    nextId = nextId >= 65535 ? 1 : nextId + 1;
    if (!players.has(id)) return id;
  }
  throw new Error('server full');
}

function lineCounts(): number[] {
  const n = Math.max(1, ...[...lines.keys()].filter((k) => k < PRIVATE_LINE));
  return Array.from({ length: n }, (_, i) => lines.get(i + 1)?.size ?? 0);
}

function pickLine(want?: number): number {
  if (want && Number.isInteger(want) && want > 0 && want < PRIVATE_LINE && want <= lineCounts().length + 1 && (lines.get(want)?.size ?? 0) < LINE_CAP) return want;
  for (let n = 1; ; n++) if ((lines.get(n)?.size ?? 0) < LINE_CAP) return n;
}

const peer = (p: Player): Peer => ({ id: p.id, name: p.name, title: p.title, look: p.look, ...(p.account ? { acct: p.account.id, gender: p.account.gender, ...p.card } : {}) });
const bikeList = (): BikeState[] => fleet.list();
const toAll = (m: ServerMsg) => {
  const s = JSON.stringify(m);
  for (const p of players.values()) if (p.ws.readyState === p.ws.OPEN) p.ws.send(s);
};
band.onChange = () => { toAll({ t: 'band', state: band.state() }); for (const p of players.values()) refreshCard(p); };
setInterval(() => { band.tick(); }, 1000).unref();
setInterval(() => toAll({ t: 'band', state: band.state() }), 10_000).unref();

/** The rider leaves their bike where they are (disconnect / line change / dismount far from the claimed spot). */
function dropBike(p: Player, x = p.x, y = p.y) {
  fleet.drop(p, x, y);
}

/** Bind an account to a live player (hello with a token, or an 'auth' message after logging in). */
function bindAccount(p: Player, acct: Account | null) {
  if(p.account?.id!==acct?.id)cancelGarden(p);
  if (p.farmOwner && p.account?.id !== acct?.id) leaveFarm(p);
  if (p.account?.id !== acct?.id) dropBike(p);
  if (p.account && p.account.id !== acct?.id) cancelFishing(p);
  if (p.account && p.account.id !== acct?.id && ![...players.values()].some(q => q !== p && q.account?.id === p.account!.id)){game.offline(p.account.id);farming.harvesterTick(p.account.id,false);}
  if(p.account&&p.account.id!==acct?.id&&![...players.values()].some(q=>q!==p&&q.account?.id===p.account!.id))fleet.removePersonal(p.account.id);
  const before = p.account?.id;
  p.account = acct;
  p.card = acct ? { ...game.card(acct.id), clubs: [...(stalls.card(acct.id).clubs ?? []), ...band.label(acct.id)], marks: campusPicnic.marks(acct.id) } : {};
  if (acct) {
    p.name = acct.name;
    p.title = acct.title;
    clubsChanged(stalls.recordLook(acct.id, p.look));
    const toasts = before === acct.id ? [] : game.online(acct.id);
    sendSelf(p);
    for (const t of toasts) send(p, { t: 'toast', text: t });
    sendFarm(p);
    // followers who are online hear about it
    const fans = new Set(store.followers(acct.id));
    for (const q of players.values()) if (q !== p && q.account && fans.has(q.account.id)) send(q, { t: 'sys', text: `你关注的「${acct.name}」上线了（${p.line} 线）` });
  } else {
    if (store.nameTaken(p.name)) p.name = randomNick();
    send(p, { t: 'self', s: null });
    send(p, { t: 'club', me: null });
    sendFarm(p);
  }
  sendFarmSharing(p);
  sendCampusPicnic(p);
  send(p, clubFlowers.state(p.account?.id ?? null));
}

/** The player's own numbers, with who of their relations is online where. */
function sendSelf(p: Player, toast?: string) {
  if (!p.account) return;
  const s = game.state(p.account.id);
  if (s) s.story = storyFlags.of(p.account.id);
  if (s) for (const r of s.rels) {
    const q = byAcct(r.acct);
    if (q) { r.id = q.id; r.line = q.line; }
  }
  send(p, { t: 'self', s });
  sendRelations(p);
  send(p, { t: 'club', me: stalls.mine(p.account.id) });
  sendFarmSharing(p);
  sendCampusPicnic(p);
  send(p, clubFlowers.state(p.account?.id ?? null));
  if (toast) send(p, { t: 'toast', text: toast });
}

const byAcct = (acct: number) => { for (const q of players.values()) if (q.account?.id === acct) return q; return null; };

function sendRelations(p: Player) {
  if (!p.account) return;
  const list = game.rels(p.account.id).flatMap(r => {
    const q = byAcct(r.acct);
    if (!q || q.line >= PRIVATE_LINE || wonders.hidden(q as WPlayer)) return [];
    return [{ acct: r.acct, id: q.id, name: q.name, kind: r.kind, line: q.line,
      x: q.x, y: q.y, b: q.level?.b ?? null, f: q.level?.f ?? 0 }];
  });
  send(p, { t: 'relations', list });
}

// Relationships are independent of the nearby-player radius and the current line.
setInterval(() => {
  for (const p of players.values()) if (p.ws.bufferedAmount < 64 * 1024) sendRelations(p);
}, 1000).unref();

/** Re-read a player's name card; the others hear about a change. */
function refreshCard(p: Player) {
  if (!p.account) return;
  const c = { ...game.card(p.account.id), clubs: [...(stalls.card(p.account.id).clubs ?? []), ...band.label(p.account.id)], marks: campusPicnic.marks(p.account.id) };
  if (JSON.stringify(c) === JSON.stringify(p.card)) return;
  p.card = c;
  if (seen(p)) toPeerSpace(p, { t: 'rename', p: peer(p) });
}

const toast = (p: Player, text: string, sub?: string) => send(p, { t: 'toast', text, sub });
function fishingChanged(p: Player, result: FishingResult) {
  if (p.account && result.message) {
    if (result.message.session) fishingOwners.set(p.account.id, p.id);
    else if (fishingOwners.get(p.account.id) === p.id) fishingOwners.delete(p.account.id);
  }
  if (result.changed) sendSelf(p);
  if (result.message) send(p, result.message);
  if (p.account && result.announcement) {
    const fish = FISHING_LOOT_BY_ID[result.announcement.item];
    if (fish) toAll({ t: 'fishAnnouncement', player: p.name, item: fish.id, fish: fish.name, size: result.announcement.size });
  }
  if (result.toast) toast(p, result.toast, result.sub);
}
function cancelFishing(p: Player) {
  if (p.account && fishingOwners.get(p.account.id) === p.id) fishingChanged(p, fishing.cancel(p.account.id));
}
setInterval(() => {
  for (const p of players.values()) if (p.account && fishingOwners.get(p.account.id) === p.id) {
    const blocked = p.bike >= 0 || p.sitAt || wonders.runOf(p as WPlayer);
    fishingChanged(p, blocked ? fishing.cancel(p.account.id) : fishing.tick(p.account.id, posOf(p)));
  }
}, 200).unref();
/** 社团 changed: the stalls for everyone, their own clubs and name cards for those it touched, a line for those it concerns */
function clubsChanged(r: StallResult) {
  if (r.list) toAll({ t: 'stalls', list: stalls.all() });
  const accts = new Set(r.accts ?? []);
  for (const q of players.values()) {
    const a = q.account?.id;
    if (!a) continue;
    if (accts.has(a)) { send(q, { t: 'club', me: stalls.mine(a) }); refreshCard(q); }
    for (const [to, text] of r.tell ?? []) if (to === a) toast(q, text);
  }
}
/** pending relationship asks: "from>to" (peer ids) → kind, when */
const asks = new Map<string, { kind: RelKind; at: number }>();
const send = (p: Player, m: ServerMsg) => p.ws.readyState === p.ws.OPEN && p.ws.send(JSON.stringify(m));
const toLine = (line: number, m: ServerMsg, except?: Player) => {
  const s = JSON.stringify(m);
  for (const q of lines.get(line) ?? []) if (q !== except && q.ws.readyState === q.ws.OPEN) q.ws.send(s);
};
const sameFarmSpace=(p:Player,q:Player)=>!p.farmOwner&&!q.farmOwner||p.farmOwner===q.farmOwner&&p.farmSpace===q.farmSpace;
const toPeerSpace=(p:Player,m:ServerMsg,except?:Player)=>{for(const q of lines.get(p.line)??[])if(q!==except&&sameFarmSpace(p,q))send(q,m);};
const near = (p: Player, r: number) => [...(lines.get(p.line) ?? [])].filter((q) => sameFarmSpace(p,q)&&(q.levelKey === p.levelKey || q === p) && Math.hypot(q.x - p.x, q.y - p.y) <= r);

function joinLine(p: Player, line: number) {
  if (!lines.has(line)) lines.set(line, new Set());
  lines.get(line)!.add(p);
  p.line = line;
  sendFarmSharing(p);
  sendCampusPicnic(p);
  send(p, clubFlowers.state(p.account?.id ?? null));
  if (seen(p)) toPeerSpace(p, { t: 'join', p: peer(p) }, p);
}

function leaveLine(p: Player) {
  const set = lines.get(p.line);
  set?.delete(p);
  if (set && set.size === 0 && p.line > 1) lines.delete(p.line);
  if (seen(p)) toPeerSpace(p, { t: 'leave', id: p.id });
}

const welcome = (p: Player): ServerMsg => ({
  t: 'welcome', me: peer(p), line: p.line, lines: lineCounts(), x: p.x, y: p.y, roster: [...lines.get(p.line)!].filter((q) => q !== p && seen(q)&&sameFarmSpace(p,q)).map(peer),
  weather: weather.current, bikes: bikeList(), now: Date.now(), ghost: !seen(p),
});

const farmControllers = new Map<number, number>();
const gardenControllers = new Map<number, number>();
const gardenRates = new WeakMap<Player,{at:number;stateAt:number;tokens:number}>();
const gardenActor=(p:Player):import('./garden').GardenActor=>({owner:p.account!.id,controller:String(p.id),playerId:p.id,pos:posOf(p),farmOwner:p.farmOwner,farmSpace:p.farmSpace,mounted:p.bike>=0||!!farming.vehicle(p.account!.id)?.mounted});
function cancelGarden(p:Player){if(!p.account)return;farming.garden.clear(p.account.id,String(p.id));if(gardenControllers.get(p.account.id)===p.id)gardenControllers.delete(p.account.id);}
function releaseIdleGardenController(acct:number){
 const id=gardenControllers.get(acct),p=id?players.get(id):undefined;if(!id)return;if(!p||p.account?.id!==acct){gardenControllers.delete(acct);return;}
 if(farming.garden.intent(acct,String(id))||p.farmOwner===acct)return;
 const binding=farming.garden.binding(acct),level=p.level;
 if(binding&&level?.b===binding.b&&level.f===binding.f&&interiors.get(level.b)?.at(level.f).roomAt(p.x,p.y)?.id===binding.room)return;
 gardenControllers.delete(acct);
}

function gardenChanged(p:Player,m:import('@cziu/shared').GardenMsg){
 if(!p.account)return send(p,{t:'garden',state:null,rid:m.rid,ok:false,toast:'登录后才能照料私人盆栽'});
 const now=Date.now(),rate=gardenRates.get(p)??{at:now,stateAt:0,tokens:12};rate.tokens=Math.min(12,rate.tokens+(now-rate.at)/150);rate.at=now;gardenRates.set(p,rate);
 if(rate.tokens<1||m.op==='state'&&now-rate.stateAt<500)return;rate.tokens--;if(m.op==='state')rate.stateAt=now;
 releaseIdleGardenController(p.account.id);
 const controller=gardenControllers.get(p.account.id),farmController=farmControllers.get(p.account.id);
 if(m.op!=='state'&&((controller&&controller!==p.id&&players.has(controller))||(farmController&&farmController!==p.id&&players.has(farmController))))return send(p,{t:'garden',state:farming.garden.state(gardenActor(p)),rid:m.rid,ok:false,toast:'另一窗口正在照料或搬运盆栽，请在那个窗口操作'});
 const result=farming.garden.handle(gardenActor(p),m);if(result.ok&&m.op!=='state')gardenControllers.set(p.account.id,p.id);send(p,result);
 if(result.ok&&m.op!=='state'){
  releaseIdleGardenController(p.account.id);
  for(const q of players.values())if(q.account?.id===p.account.id){sendSelf(q);if(q.farmOwner!==p.account.id)sendFarm(q);}
  for(const q of players.values())if(q.farmOwner===p.account.id&&q.account)sendFarm(q);
 }
}

function sendFarmSharing(p:Player,reply?:Partial<Pick<FarmShareState,'rid'|'accepted'|'reason'|'effect'>>){
  const state=farmSharing.state(p.account?.id??null,p.line);
  send(p,{...state,...reply,baskets:p.farmOwner||p.level?[]:state.baskets});
}
function publishFarmSharing(changes:FarmSharingChanges,actor?:Player,result?:FarmSharingResult,rid?:string){
  const owners=new Set(changes.changedOwners),changedLines=new Set(changes.changedLines);
  for(const q of players.values()){
    if(q.account&&owners.has(q.account.id))sendSelf(q);
    if(q===actor||changedLines.has(q.line))sendFarmSharing(q,{
      ...(q===actor&&result?{rid,accepted:result.accepted,reason:result.reason}:{}),
      ...(result?.effect&&actor&&q.line===actor.line&&!q.level&&!q.farmOwner?{effect:result.effect}:{}),
    });
  }
}
setInterval(()=>publishFarmSharing(farmSharing.expire()),5000).unref();
/** 社团鲜花: one gift changes every booth view, so everyone hears it; the giver also gets their reply. */
function publishClubFlowers(actor:Player,rid:string|undefined,result:ReturnType<ClubFlowers['handle']>){
  for(const q of players.values()){
    if(q!==actor&&!result.changed)continue;
    send(q,{...clubFlowers.state(q.account?.id??null),...(q===actor&&rid?{rid,accepted:result.accepted,...(result.reason?{reason:result.reason}:{})}:{}),...(result.effect&&!q.level&&!q.farmOwner?{effect:result.effect}:{})});
  }
  if(result.changed)sendSelf(actor);
}
function sendCampusPicnic(p:Player,reply?:{rid?:string;accepted?:boolean;reason?:string;effect?:CampusPicnicResult['effect']}){
  const state=campusPicnic.state(p.account?.id??null,p.line);
  send(p,{...state,...reply,mats:p.farmOwner||p.level?[]:state.mats});
}
function publishCampusPicnic(changes:CampusPicnicChanges,actor?:Player,result?:CampusPicnicResult,rid?:string){
  const owners=new Set(changes.changedOwners),changedLines=new Set(changes.changedLines);
  for(const q of players.values()){
    if(q.account&&owners.has(q.account.id))sendSelf(q);
    if(q===actor||changedLines.has(q.line)||(q.account&&owners.has(q.account.id)))sendCampusPicnic(q,{
      ...(q===actor&&result?{rid,accepted:result.accepted,reason:result.reason}:{}),
      ...(result?.effect&&actor&&q.line===actor.line&&!q.level&&!q.farmOwner?{effect:result.effect}:{}),
    });
  }
}
setInterval(()=>publishCampusPicnic(campusPicnic.expire()),5000).unref();
const farmReturns = new Map<number, {owner:number;x:number;y:number;until:number;space:FarmSpace}>();
const farmRates = new WeakMap<Player,{tokens:number;at:number;stateAt:number}>();
const farmDriveBudgets = new WeakMap<Player,{metres:number;at:number}>();
const farmVehicleSent = new Map<number,number>();
const farmReplyAt = new WeakMap<Player,number>();
function sendFarmVehicle(owner:number,force=false){
  const now=Date.now();
  if(!force&&now-(farmVehicleSent.get(owner)??0)<250)return;
  farmVehicleSent.set(owner,now);
  const vehicle=farming.vehicle(owner);
  for(const q of players.values())if(q.farmOwner===owner&&q.farmSpace==='field')send(q,{t:'farmVehicle',owner,vehicle});
}
function stopFarmVehicle(p:Player){
  if(!p.account||farmControllers.get(p.account.id)!==p.id)return;
  const mounted=!!farming.vehicle(p.account.id);
  farming.stopVehicle(p.account.id);farmDriveBudgets.delete(p);
  if(mounted)sendFarmVehicle(p.account.id,true);
}
function sendFarm(p:Player,effect?:FarmEffect) {
  send(p,p.account ? farming.message(p.account.id,p.farmOwner,effect,p.farmSpace,String(p.id)) :
    {t:'farm',farm:null,personal:{claimed:false,hoe:0,water:0,waterLeft:0,harvests:0},at:Date.now(),space:'field'});
  if(p.account&&p.farmOwner&&p.farmSpace==='field'){const at=Date.now();send(p,{t:'farmHarvester',owner:p.farmOwner,at,appearance:farming.harvester.appearances(p.farmOwner,at),...(p.account.id===p.farmOwner?{state:farming.harvester.state(p.account.id,at)}:{})});}
}
function leaveFarm(p:Player) {
  if(!p.farmOwner)return;
  if(p.account&&p.farmOwner===p.account.id)farming.truffleTick(p.account.id,false,String(p.id));
  stopFarmVehicle(p);
  if(p.account){farming.cancelTreeMove(p.account.id,String(p.id));farming.cancelPlanterMove(p.account.id,String(p.id));farming.handle(p.account.id,{t:'farm',op:'cancel'},posOf(p),p.farmOwner,p.farmSpace);farmReturns.delete(p.account.id);if(farmControllers.get(p.account.id)===p.id)farmControllers.delete(p.account.id);}
  leaveLine(p);p.farmOwner=null;p.farmSpace='field';p.level=null;p.levelKey='';p.x=FARM_AREA.gate.x;p.y=FARM_AREA.gate.y+1;p.movedAt=Date.now();
  joinLine(p,pickLine());sendFarm(p);send(p,welcome(p));send(p,{t:'warp',b:null,f:0,x:p.x,y:p.y});
}
function enterFarm(p:Player,owner:number,restore?:{x:number;y:number},space:FarmSpace='field') {
  if(!p.account)return toast(p,'登录后才能进入个人菜园');
  if(wonders.runOf(p as WPlayer))return toast(p,'先退出当前剧情，再进入菜园');
  if(!restore && !p.farmOwner && (p.level || Math.hypot(p.x-FARM_AREA.gate.x,p.y-FARM_AREA.gate.y)>9))return toast(p,'先到校园实践园南侧入口');
  const denied=farming.canVisit(p.account.id,owner);if(denied)return toast(p,denied);
  const controller=farmControllers.get(p.account.id);if(controller&&controller!==p.id&&players.has(controller))return toast(p,'另一窗口正在使用菜园，请先在那边离开');
  if(p.farmOwner===p.account.id)farming.truffleTick(p.account.id,false,String(p.id));
  stopFarmVehicle(p);
  const allowedSpace:FarmSpace=space==='greenhouse'&&farming.personal(owner).greenhouseOwned?'greenhouse':'field';
  farming.cancelTreeMove(p.account.id,String(p.id));farming.cancelPlanterMove(p.account.id,String(p.id));cancelFishing(p);dropBike(p);leaveLine(p);p.farmOwner=owner;p.farmSpace=allowedSpace;p.level=null;p.levelKey=`farm_${allowedSpace}`;p.sitAt=0;p.state=0;
  const at=farming.arrival(owner,restore,allowedSpace);
  p.x=at.x;p.y=at.y;p.movedAt=Date.now();farmControllers.set(p.account.id,p.id);farmReturns.delete(p.account.id);
  joinLine(p,FARM_PRIVATE_LINE+owner);sendFarm(p);send(p,welcome(p));send(p,{t:'warp',b:null,f:0,x:p.x,y:p.y});
}
function switchGreenhouse(p:Player,enter:boolean){
  if(!p.account)return toast(p,'登录后才能进入温室');
  const error=farming.greenhouseDoor(p.account.id,p.farmOwner,posOf(p),enter);if(error)return toast(p,error);
  if(p.farmOwner===p.account.id)farming.truffleTick(p.account.id,false,String(p.id));
  stopFarmVehicle(p);cancelFishing(p);farming.switchTreeMoveSpace(p.account.id,p.farmOwner!,String(p.id));
  if(seen(p))toPeerSpace(p,{t:'leave',id:p.id},p);
  p.farmSpace=enter?'greenhouse':'field';p.level=null;p.levelKey=`farm_${p.farmSpace}`;p.state=0;p.sitAt=0;
  const at=farming.arrival(p.farmOwner!,enter?FARM_GREENHOUSE_AREA.arrival:FARM_GREENHOUSE.door,p.farmSpace);
  p.x=at.x;p.y=at.y;p.movedAt=p.tpAt=Date.now();farmReplyAt.delete(p);
  if(seen(p))toPeerSpace(p,{t:'join',p:peer(p)},p);
  sendFarm(p);send(p,welcome(p));send(p,{t:'warp',b:null,f:0,x:p.x,y:p.y});
}
function farmChanged(p:Player,m:FarmMsg) {
  if(!p.account)return toast(p,'登录后才能种植或购买农具');
  const now=Date.now(),rate=farmRates.get(p)??{tokens:20,at:now,stateAt:0};
  rate.tokens=Math.min(20,rate.tokens+(now-rate.at)/100);rate.at=now;farmRates.set(p,rate);
  if(rate.tokens<1 || m.op==='state'&&now-rate.stateAt<500)return;
  rate.tokens--;if(m.op==='state')rate.stateAt=now;
  releaseIdleGardenController(p.account.id);
  const controller=farmControllers.get(p.account.id);
  if(m.op!=='state'&&((controller&&controller!==p.id&&players.has(controller))||(gardenControllers.get(p.account.id)&&gardenControllers.get(p.account.id)!==p.id&&players.has(gardenControllers.get(p.account.id)!))))return toast(p,'另一窗口正在使用菜园，请在那个窗口操作');
  if(m.op==='enter'){if(typeof m.owner==='number'&&m.owner!==p.account.id)cancelGarden(p);return enterFarm(p,typeof m.owner==='number'?m.owner:p.account.id);}
  if(m.op==='leave')return leaveFarm(p);
  if(m.op==='greenhouse-enter'||m.op==='greenhouse-leave')return switchGreenhouse(p,m.op==='greenhouse-enter');
  if(m.op==='facility-place'&&p.farmOwner){
    const block=farmSpaceWithDebris([],[{kind:m.kind,c:m.c,r:m.r}],p.farmSpace);
    if([...players.values()].some(q=>q.farmOwner===p.farmOwner&&q.farmSpace===p.farmSpace&&block.circleBlocked(q.x,q.y,PLAYER_RADIUS)))return toast(p,'这格有人站着，请等对方移开或换一格摆放');
  }
  if(m.op==='tree-plant'&&p.farmOwner){
    const block=farmSpaceWithDebris([],[],p.farmSpace,false,[{c:m.c,r:m.r}]);
    if([...players.values()].some(q=>q.farmOwner===p.farmOwner&&q.farmSpace===p.farmSpace&&block.circleBlocked(q.x,q.y,PLAYER_RADIUS)))return toast(p,'这格有人站着，请移开后种树');
  }
  if(m.op==='greenhouse-prepare'&&p.farmOwner){
    const block=farmSpaceWithDebris([],[],'field',false,[],true);
    if([...players.values()].some(q=>q.farmOwner===p.farmOwner&&q.farmSpace==='field'&&block.circleBlocked(q.x,q.y,PLAYER_RADIUS)))return toast(p,'旧址上有人，请等大家走出后再整理');
  }
  if(p.farmOwner){const reason=farming.canVisit(p.account.id,p.farmOwner);if(reason){leaveFarm(p);return toast(p,reason);}}
  if(m.op==='act'&&m.tool==='seed'&&m.crop&&FARM_CROP_BY_ID[m.crop]?.trellis&&p.farmOwner===p.account.id){
    const view=farming.view(p.account.id,p.farmOwner,p.farmSpace),occupants=[...players.values()].filter(q=>q.farmOwner===p.farmOwner&&q.farmSpace===p.farmSpace).map(q=>({x:q.x,y:q.y}));
    const reason=farmTrellisPlacementProblem(view,m.c,m.r,occupants);if(reason)return toast(p,reason);
  }
  const occupants=[...players.values()].filter(q=>q.farmOwner===p.farmOwner&&q.farmSpace===p.farmSpace).map(q=>({x:q.x,y:q.y}));
  const r=farming.handle(p.account.id,m,posOf(p),p.farmOwner,p.farmSpace,{occupants,controller:String(p.id)});
  if(m.op==='tractor-mount'&&r.changed)cancelGarden(p);
  if(m.op==='greenhouse-build'&&r.changed&&p.farmOwner){
    for(const q of players.values())if(q.farmOwner===p.farmOwner&&q.farmSpace==='field'&&farming.blocker(q.farmOwner).circleBlocked(q.x,q.y,PLAYER_RADIUS)){
      const at=farming.arrival(q.farmOwner,FARM_GREENHOUSE.door);q.x=at.x;q.y=at.y;q.movedAt=Date.now();send(q,{t:'fix',x:q.x,y:q.y});
    }
  }
  if(m.op==='tractor-mount'||m.op==='tractor-mode'||m.op==='tractor-dismount'){
    if(r.toast)toast(p,r.toast);
    if(r.changed){
      if(m.op==='tractor-mount')farmDriveBudgets.set(p,{metres:1.25,at:Date.now()});
      if(m.op==='tractor-dismount')farmDriveBudgets.delete(p);
      sendFarmVehicle(p.account.id,true);
    }
    return;
  }
  if(m.op==='start'||m.op==='cancel'){if(r.toast)toast(p,r.toast);return;}
  if(m.op==='act'&&m.tool==='harvest'&&r.changed)farmCartPeers.harvested(cartPeerActor(p),r.effect);
  applyFarmResult(p,r,m.op==='state');
  if(m.op==='claim'&&r.changed&&typeof m.rid==='string')send(p,{t:'farmClaimed',acct:p.account.id,rid:m.rid,at:Date.now(),items:{...FARM_STARTER_ITEMS},tools:FARM_STARTER_TOOLS});
  if(m.op==='scarecrow-claim'||m.op==='scarecrow-buy'||m.op==='craft'&&m.recipe==='deluxe_scarecrow'){const state=farming.scarecrowState(p.account.id,{t:'farmScarecrows',op:'state',rid:m.rid});send(p,{...state,mutation:{op:m.op==='scarecrow-claim'?'claim':m.op==='scarecrow-buy'?'buy':'craft',accepted:!!r.changed,...(!r.changed&&r.toast?{reason:r.toast}:{})}});}
}
function applyFarmResult(p:Player,r:FarmResult,explicitState=false){
  if(!p.account)return;
  for(const effect of r.visitEffects??[])sendFarmVisitEffect(p,effect);
  if(r.toast)toast(p,r.toast);
  if(!r.changed&&!r.ownerChanged&&!r.effect){
    // Invalid or repeated actions must not request ten full mature fields per second.
    const now=Date.now();
    if(explicitState||now-(farmReplyAt.get(p)??0)>=500){farmReplyAt.set(p,now);sendFarm(p);}
    return;
  }
  if(r.changed)for(const q of players.values())if(q.account?.id===p.account.id)sendSelf(q);
  if(r.changed&&r.effect?.truffle&&r.effect.item&&r.effect.cells[0]&&p.farmOwner===r.ownerChanged){const[c,row]=r.effect.cells[0],animation:import('@cziu/shared').FarmTruffleAnimation={t:'farm-truffle-anim',event:randomBytes(12).toString('hex'),by:p.id,owner:p.farmOwner,outingId:r.effect.truffle.outingId,index:r.effect.truffle.index,c,r:row,actorX:p.x,actorY:p.y,dir:r.effect.truffle.dir,grade:farming.personal(p.account.id).hoe,durationScale:r.effect.durationScale,item:r.effect.item,count:1,at:Date.now()};for(const q of players.values())if(q!==p&&q.account&&q.farmOwner===p.farmOwner&&q.farmSpace==='field')send(q,animation);}
  if(r.changed&&r.effect?.wood&&['prune','moss','shake'].includes(r.effect.wood.op)&&p.farmOwner===r.ownerChanged&&r.effect.cells[0]){const[c,row]=r.effect.cells[0],x=FARM_AREA.x+(c+.5)*FARM_AREA.cell,y=FARM_AREA.y+(row+.5)*FARM_AREA.cell,dx=x-p.x,dy=y-p.y,dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3,tool=r.effect.tool==='scythe'?'scythe':r.effect.tool==='harvest'?'harvest':'axe',personal=farming.personal(p.account.id);const animation:import('@cziu/shared').FarmWoodAnimation={t:'farm-wood-anim',event:randomBytes(12).toString('hex'),by:p.id,owner:p.farmOwner,woodId:r.effect.wood.id,tool,x,y,actorX:p.x,actorY:p.y,dir,grade:tool==='scythe'?personal.scythe??0:tool==='axe'?personal.axe??0:0,durationScale:r.effect.durationScale,drops:r.effect.drops??[],at:Date.now()};for(const q of players.values())if(q!==p&&q.account&&q.farmOwner===p.farmOwner&&q.farmSpace===p.farmSpace&&Math.hypot(q.x-p.x,q.y-p.y)<=FORESTRY_VIEW_RANGE)send(q,animation);}
  if(r.ownerChanged){
    for(const q of [...players.values()])if(q.farmOwner===r.ownerChanged&&q.account){
      if(farming.canVisit(q.account.id,q.farmOwner)){leaveFarm(q);toast(q,'菜园已关闭或访问关系已解除');}
      else sendFarm(q,q===p?r.effect:undefined);
    }
    if(p.farmOwner!==r.ownerChanged)sendFarm(p,r.effect);
  }else sendFarm(p,r.effect);
}
function sendFarmVisitEffect(p:Player,effect:import('@cziu/shared').FarmVisitEffect){
  if(!p.account||p.farmOwner!==effect.owner||p.farmSpace!==effect.space)return;const m={...effect,by:p.id,actorX:p.x,actorY:p.y};
  for(const q of near(p,30))if(q.account&&q.farmOwner===effect.owner&&q.farmSpace===effect.space)send(q,m);
}
setInterval(()=>{try{farming.visits.prune(Date.now());}catch(error){console.warn('[farmVisits] prune failed',error);}},3_600_000).unref();
setInterval(()=>{
  for(const p of [...players.values()])if(p.farmOwner&&p.account&&farming.canVisit(p.account.id,p.farmOwner)){leaveFarm(p);toast(p,'菜园访问权限已更新，已回到入口');}
  for(const [acct,s] of farmReturns)if(s.until<Date.now())farmReturns.delete(acct);
},1000).unref();

// Advance connected gardens even when everybody is standing still, including season boundaries.
setInterval(()=>{
  const owners=new Set([...players.values()].flatMap(p=>p.farmOwner?[p.farmOwner]:[]));
  for(const owner of owners){
    farming.advance(owner);
    for(const p of players.values())if(p.farmOwner===owner&&p.account)sendFarm(p);
  }
},60_000).unref();

// The owner may be elsewhere on campus. Visitors and extra windows never multiply autonomous work.
const harvesterOnlineOwners=new Set<number>();
setInterval(()=>{
 const owners=new Set([...players.values()].flatMap(p=>p.account?[p.account.id]:[]));
 for(const owner of harvesterOnlineOwners)if(!owners.has(owner))farming.harvesterTick(owner,false);
 harvesterOnlineOwners.clear();for(const owner of owners)harvesterOnlineOwners.add(owner);
 for(const owner of owners){
  if(!farming.harvester.count(owner))continue;
  try{const at=Date.now(),result=farming.harvesterTick(owner,true,at),appearance=farming.harvester.appearances(owner,at);
   for(const p of players.values())if(p.account&&p.farmOwner===owner&&p.farmSpace==='field'){send(p,{t:'farmHarvester',owner,at,appearance,...(p.account.id===owner?{state:farming.harvester.state(owner,at)}:{}),...(result.effects.length?{effects:result.effects}:{})});if(result.changed)sendFarm(p);}
  }catch(error){console.warn('[harvester] tick rolled back',error);}
 }
},500).unref();

// Active private companion work never derives elapsed time from a state read or a saved wall clock.
setInterval(()=>{
 const owners=new Set([...players.values()].flatMap(p=>p.farmOwner?[p.farmOwner]:[]));
 for(const owner of owners){const driver=[...players.values()].find(p=>p.account?.id===owner&&p.farmOwner===owner&&p.farmSpace==='field'&&farmControllers.get(owner)===p.id),active=!!driver&&!farming.vehicle(owner)?.mounted;
  if(!farming.truffleTick(owner,active,driver?String(driver.id):''))continue;const at=Date.now(),appearance=farming.truffle.appearance(owner);
  for(const p of players.values())if(p.account&&p.farmOwner===owner&&p.farmSpace==='field')send(p,{t:'farmTruffle',owner,at,appearance,...(p.account.id===owner?{state:farming.truffle.state(owner,at)}:{})});
 }
},500).unref();

function cleanName(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const t = sanitizePlayerText(s, NET.NAME_MAX + 1);
  if (!t || [...t].length > NET.NAME_MAX || /[\r\n\t\u2028\u2029]/u.test(t) || filter.has(t)) return null;
  return t;
}

/** A guest may not take a name an account owns. */
function guestName(s: unknown): string | null {
  const n = cleanName(s);
  return n && !store.nameTaken(n) ? n : null;
}

function logChat(p: Player, scope: ChatScope, text: string) {
  const d = new Date();
  const day = d.toISOString().slice(0, 10).replace(/-/g, '');
  // the last column (account id) is read by the admin page's 聊天记录
  appendFileSync(join(LOG_DIR, `chat-${day}.log`), `${d.toISOString()}\t${p.ip}\tline${p.line}\t${scope}\t${p.id}\t${p.name}\t${text}\t${p.account?.id ?? ''}\n`);
}

// ---------------------------------------------------------------------------------------------- messages
function sendDormFloor(p: Player) {
  if (p.level?.b.startsWith('dorm_')) send(p, { t: 'dorm-rooms', b: p.level.b, f: p.level.f, rooms: dormRooms.list(p.level.b, p.level.f) });
}
const dormRequestAt = new WeakMap<Player, number>();
const forestryRequestAt = new WeakMap<Player,number>();
const farmSharingRequestAt = new WeakMap<Player,number>();
const farmMillStateAt = new WeakMap<Player,number>();
const farmMillMutationAt = new WeakMap<Player,number>();
const farmStatsAt = new WeakMap<Player,number>();
const farmScarecrowsAt=new WeakMap<Player,number>();
const canteenShiftAt=new WeakMap<Player,number>();
const farmCookAt=new WeakMap<Player,number>();
const campusPicnicAt=new WeakMap<Player,number>();
const activityBusy=(p:Player,acct:number)=>p.bike>=0?'先从车上下来':p.sitAt?'先站起来':wonders.runOf(p as WPlayer)?'先结束当前校园调查':sports.active(p)?'请先退出球场运动':fishingOwners.has(acct)?'先收起鱼竿':null;

const farmVisitAt=new WeakMap<Player,number>();
function onText(p: Player, m: ClientMsg) {
  const now = Date.now();
  if(sports.active(p)&&['tp','level','line','auth','w'].includes(m.t))sports.leave(p);
  if(sports.active(p)&&(['bike','bikeBoard','act','fishing'].includes(m.t)||(m.t==='sem'&&m.op==='job')))return toast(p,'请先退出球场运动');
  if(p.farmOwner && !['story','garden','farm','farmCartPeer','farmVisits','farmStats','farmScarecrows','forestry','forestry-tappers','latency','chat','emote','auth','name','look','relend','use','inventoryOrder','inventory'].includes(m.t)){
    if(m.t==='tp')return send(p,{t:'fix',x:p.x,y:p.y});
    // A passive campus discovery can arrive after the preceding enter request has changed space.
    if(m.t==='explore')return;
    return toast(p,'先离开菜园，再使用这项校园功能');
  }
  switch (m.t) {
    case 'farmCartPeer':farmCartPeers.receive(cartPeerActor(p,true),m.motion,now);return;
    case 'inventory': {
      if(!p.account)return send(p,{t:'inventory',rid:typeof m.rid==='string'?m.rid:'',accepted:false,reason:'登录后才能整理背包',bag:null,containers:[]});
      const result=inventory.handle({owner:p.account.id,pos:posOf(p),farmOwner:p.farmOwner,farmSpace:p.farmSpace,mounted:p.bike>=0||!!farming.vehicle(p.account.id)?.mounted},m);
      send(p,result);
      if(result.accepted&&m.op!=='state')for(const q of players.values()){
        if(q.account?.id===p.account.id)sendSelf(q);
        if(result.containers.length&&q.farmOwner===p.account.id)sendFarm(q);
      }
      return;
    }
    case 'farmDelivery': {
      if(!p.account)return send(p,{t:'farmDelivery',rid:typeof m.rid==='string'?m.rid:'',accepted:false,reason:'登录后才能使用运货三轮',state:null});
      const owner=p.account.id,id=farmDeliveryBikeId(owner),vehicle=fleet.vehicles.get(id),result=farmDelivery.handle({owner,x:p.x,y:p.y,line:p.line,allowed:!p.level&&!p.farmOwner&&p.line<PRIVATE_LINE&&!sports.active(p)&&!wonders.runOf(p as WPlayer)&&!p.sitAt,riding:p.bike>=0,occupied:!!vehicle?.rider},m);
      if(result.state?.unlocked&&result.state.revision>0)fleet.setPersonal(id,result.state.x,result.state.y,farmDelivery.appearance(owner));
      send(p,result);if(result.accepted&&m.op!=='state')for(const q of players.values())if(q.account?.id===owner){sendSelf(q);if(q!==p)send(q,{...result,rid:'',effect:undefined});}return;
    }
    case 'inventoryOrder': {
      if(!p.account)return toast(p,'登录后才能保存背包排列');
      const error=game.setInventoryOrder(p.account.id,m.items);
      if(error)return toast(p,error);
      for(const q of players.values())if(q.account?.id===p.account.id)sendSelf(q);
      return;
    }
    case 'garden': return gardenChanged(p,m);
    case 'farm': return farmChanged(p,m);
    case 'farmVisits': {
      const rate=farmVisitAt.get(p)??0;if(now-rate<200)return send(p,{t:'farmVisits',op:m.op,rid:m.rid,acct:p.account?.id??0,at:now,accepted:false,reason:'稍后再试'});farmVisitAt.set(p,now);
      const result=farming.visitRequest({acct:p.account?.id??null,owner:p.farmOwner,space:p.farmSpace,pos:posOf(p),mounted:p.bike>=0||!!(p.account&&farming.vehicle(p.account.id)?.mounted)},m);send(p,result.message);if(result.effect)sendFarmVisitEffect(p,result.effect);return;
    }
    case 'canteenShift': {
      if(!p.account)return send(p,{t:'canteenShift',rid:String(m.rid??''),accepted:false,reason:'登录账号后才能上班'});
      if(now-(canteenShiftAt.get(p)??0)<100)return send(p,{t:'canteenShift',rid:String(m.rid??''),accepted:false,reason:'操作太快了，请稍后再试；本次没有变化'});
      canteenShiftAt.set(p,now);
      const result=canteenShifts.handle(p.account.id,m,{...posOf(p),f:p.level?.f??0},activityBusy(p,p.account.id));
      if(result.changed)for(const q of players.values())if(q.account?.id===p.account.id)sendSelf(q);
      return send(p,result.message);
    }
    case 'farmCook': {
      if(!p.account)return send(p,{t:'farmCook',rid:String(m.rid??''),accepted:false,reason:'登录账号后才能上灶'});
      if(now-(farmCookAt.get(p)??0)<100)return send(p,{t:'farmCook',rid:String(m.rid??''),accepted:false,reason:'操作太快了，请稍后再试；本次没有变化'});
      farmCookAt.set(p,now);
      const result=farmCooking.handle(p.account.id,m,posOf(p),activityBusy(p,p.account.id));
      if(result.changed)for(const q of players.values())if(q.account?.id===p.account.id)sendSelf(q);
      return send(p,result.message);
    }
    case 'farmScarecrows': {const remaining=500-(now-(farmScarecrowsAt.get(p)??0));if(remaining<=0)farmScarecrowsAt.set(p,now);send(p,farming.scarecrowState(p.account?.id??null,m,Math.max(0,remaining)));return;}
    case 'farmStats': {
      const remaining=FARM_STATS_RULES.minRequestMs-(now-(farmStatsAt.get(p)??0));
      if(remaining<=0)farmStatsAt.set(p,now);
      send(p,farmingStats.handle(p.account?.id??null,m,Math.max(0,remaining)));return;
    }
    case 'farmMill': {
      if(m.op==='state'){
        if(now-(farmMillStateAt.get(p)??0)<250)return;
        farmMillStateAt.set(p,now);
      }else{
        if(now-(farmMillMutationAt.get(p)??0)<250){
          send(p,{...farmingMill.state(p.account?.id??null),rid:m.rid,accepted:false,reason:'操作太快了，请稍后重试；本次没有扣除物品'});
          return;
        }
        farmMillMutationAt.set(p,now);
      }
      const allowed=!p.level&&!p.farmOwner&&p.line<PRIVATE_LINE&&p.bike<0&&!p.sitAt&&!wonders.runOf(p as WPlayer)&&!sports.active(p)&&!(p.account&&fishingOwners.has(p.account.id));
      const result=farmingMill.handle(p.account?.id??null,m,posOf(p),!!allowed);send(p,result.message);
      if(p.account&&result.changed)for(const q of players.values())if(q.account?.id===p.account.id){if(result.inventoryChanged)sendSelf(q);if(q!==p)send(q,farmingMill.state(q.account.id));}
      return;
    }
    case 'farmShare': {
      if(now-(farmSharingRequestAt.get(p)??0)<250)return;
      farmSharingRequestAt.set(p,now);
      const allowed=!p.level&&!p.farmOwner&&p.bike<0&&!p.sitAt&&!wonders.runOf(p as WPlayer)&&!sports.active(p)&&!(p.account&&fishingOwners.has(p.account.id));
      const result=farmSharing.handle(p.account?.id??null,m,posOf(p),p.line,!!allowed);
      publishFarmSharing(result,p,result,m.op==='state'?undefined:m.rid);
      return;
    }
    case 'clubFlowers': {
      const rid=m.op==='state'?undefined:String(m.rid??'');
      if(now-(campusPicnicAt.get(p)??0)<200){if(rid)send(p,{...clubFlowers.state(p.account?.id??null),rid,accepted:false,reason:'操作太快了，请稍后再试；本次没有变化'});return;}
      campusPicnicAt.set(p,now);
      publishClubFlowers(p,rid,clubFlowers.handle(p.account?.id??null,m,posOf(p)));
      return;
    }
    case 'campusPicnic': {
      const rid=m.op==='state'?undefined:String(m.rid??'');
      if(now-(campusPicnicAt.get(p)??0)<200){if(rid)sendCampusPicnic(p,{rid,accepted:false,reason:'操作太快了，请稍后再试；本次没有变化'});return;}
      campusPicnicAt.set(p,now);
      // Sitting on a mat (or beside it) is how people eat and raise cups there; only laying needs to stand.
      const allowed=!p.level&&!p.farmOwner&&p.bike<0&&(!p.sitAt||m.op!=='lay')&&!wonders.runOf(p as WPlayer)&&!sports.active(p)&&!(p.account&&fishingOwners.has(p.account.id));
      const result=campusPicnic.handle(p.account?.id??null,m,posOf(p),p.line,!!allowed,!!p.sitAt);
      const buff=result.effect?.kind==='eat'&&p.account?ITEM_BY_ID[result.effect.item!]?.buff:undefined;if(buff)sem.buff(p.account!.id,buff);
      publishCampusPicnic(result,p,result,rid);
      // A new look or a group photo changes what the name cards of those involved say.
      const effect=result.effect;
      if(effect?.kind==='unlock'||effect?.kind==='photo')for(const q of players.values())if(q.account&&(q===p||effect.people?.some(x=>x.acct===q.account!.id)))refreshCard(q);
      return;
    }
    case 'forestry-tappers': {
      const allowed=!p.level&&!p.farmOwner&&p.bike<0&&!p.sitAt&&!wonders.runOf(p as WPlayer)&&!sports.active(p)&&!(p.account&&fishingOwners.has(p.account.id));
      const result=forestryTappers.handle(p.account?.id??null,m,posOf(p),!!allowed);send(p,result);
      if(result.accepted&&result.effect){for(const q of players.values())if(q.account?.id===p.account?.id){sendSelf(q);if(q!==p)send(q,{...result,rid:'',effect:undefined});}
        const e=result.effect;if(e.kind==='collect')for(const q of near(p,FORESTRY_VIEW_RANGE))if(q!==p&&!q.level&&!q.farmOwner)send(q,{t:'forestry-tapper-anim',event:e.id,by:p.id,tree:e.tree,x:e.x,y:e.y,actorX:p.x,actorY:p.y,item:e.item,count:e.count,kind:'collect',at:result.at});
      }return;
    }
    case 'forestry': {
      if(now-(forestryRequestAt.get(p)??0)<100)return;
      forestryRequestAt.set(p,now);
      const allowed=!p.level&&!p.farmOwner&&p.bike<0&&!p.sitAt&&!wonders.runOf(p as WPlayer)&&!(p.account&&fishingOwners.has(p.account.id));
      const result=forestry.handle(p.account?.id??null,m,posOf(p),!!allowed);
      send(p,result);
      if(result.accepted&&result.effect){
        const effect=result.effect,dx=effect.x-p.x,dy=effect.y-p.y;
        const dir=Math.abs(dx)>Math.abs(dy)?dx>0?2:1:dy>=0?0:3;
        const animation:ForestryAnimation={t:'forestry-anim',event:randomBytes(12).toString('hex'),by:p.id,tree:effect.id,x:effect.x,y:effect.y,actorX:p.x,actorY:p.y,dir,grade:effect.grade,durationScale:effect.durationScale,drops:effect.drops,at:result.at};
        for(const q of near(p,FORESTRY_VIEW_RANGE))if(q!==p&&!q.level&&!q.farmOwner)send(q,animation);
      }
      if(result.effect?.drops.length)for(const q of players.values())if(q.account?.id===p.account?.id){sendSelf(q);sendFarm(q);}
      return;
    }
    case 'sports':
      if(m.op==='join')cancelFishing(p);
      sports.act(p,m);return;
    case 'dorm-number': {
      if (typeof m.request !== 'string' || !m.request || m.request.length > 64) return;
      try {
        if (now - (dormRequestAt.get(p) ?? 0) < 500) throw new DormRoomError('请稍后再保存');
        dormRequestAt.set(p, now);
        dormRooms.save(p.account?.id ?? null, posOf(p), m);
        for (const q of players.values()) if (q.level?.b === m.b && q.level.f === m.f) sendDormFloor(q);
        send(p, { t: 'dorm-number-result', request: m.request, ok: true });
      } catch (error) {
        if (!(error instanceof DormRoomError)) throw error;
        sendDormFloor(p);
        send(p, { t: 'dorm-number-result', request: m.request, ok: false, error: error.message });
      }
      return;
    }
    case 'latency': {
      if (!Number.isSafeInteger(m.seq) || m.seq < 0 || now - (probeAt.get(p) ?? 0) < 1000) return;
      probeAt.set(p, now);
      const driver = p.passenger ? players.get(fleet.vehicles.get(p.bike)?.rider ?? 0) : null;
      send(p, { t: 'latency', seq: m.seq, loopLagMs: serverLoopLag, tickMs: recentTickMs,
        ...(driver ? { driverAgeMs: now - driver.movedAt, driverMoving: !!(driver.state & 4) } : {}) });
      return;
    }
    case 'chat': {
      if (typeof m.text !== 'string') return;
      if (!seen(p)) return send(p, { t: 'sys', text: '游客是「幽灵」：别人看不到你，也听不到你。登录账号后就能聊天了' });
      const mute = p.account ? store.muted(p.account.id) : null;
      if (mute) return send(p, { t: 'sys', text: mute });
      // token bucket: 3 messages burst, one more every 1.5 s
      p.tokens = Math.min(3, p.tokens + (now - p.tokensAt) / 1500);
      p.tokensAt = now;
      if (p.tokens < 1) return send(p, { t: 'sys', text: '说得太快了，歇一下再发' });
      p.tokens -= 1;
      const raw = [...withTextBoundaries(m.text).replace(/[\n\t\u2028\u2029]/gu, ' ').trim()].slice(0, NET.CHAT_MAX).join('');
      if (!raw) return;
      const scope: ChatScope = m.scope === 'line' ? 'line' : m.scope === 'dm' ? 'dm' : 'near';
      const text = filter.clean(raw);
      if (scope === 'dm') {
        // 私聊 (策划案 §4.2): both ends logged in
        const q = players.get(Number(m.to));
        if (!p.account) return send(p, { t: 'sys', text: '登录后才能私聊' });
        if (!q || !q.account) return send(p, { t: 'sys', text: '对方不在线，或者没有登录' });
        logChat(p, scope, `→${q.id} ${text}`);
        const msg: ServerMsg = { t: 'chat', id: p.id, name: p.name, text, scope, to: q.id, toName: q.name };
        send(p, msg);
        send(q, msg);
        return;
      }
      logChat(p, scope, text);
      const msg: ServerMsg = { t: 'chat', id: p.id, name: p.name, text, scope };
      if (scope === 'line') toLine(p.line, msg);
      else for (const q of near(p, NET.NEAR_CHAT_M)) send(q, msg);
      return;
    }
    case 'emote':
      if (Number.isInteger(m.e) && m.e >= 0 && m.e < EMOTES.length) for (const q of seen(p) ? near(p, NET.VIEW_M) : [p]) send(q, { t: 'emote', id: p.id, e: m.e });
      return;
    case 'act':
      if (seen(p) && Number.isInteger(m.a) && m.a >= 0 && m.a < ACTIONS.length) for (const q of near(p, NET.VIEW_M)) if (q !== p) send(q, { t: 'act', id: p.id, a: m.a });
      return;
    case 'story':
      if (p.account && m.op === 'mark' && storyFlags.mark(p.account.id, m.id)) sendSelf(p);
      return;
    case 'explore': {
      if (!p.account) return;
      game.syncExploration(p.account.id, m.progress, NPC_NAMES);
      return;
    }
    case 'w':
      if(p.account&&farmControllers.has(p.account.id))return toast(p,'先在菜园窗口离开农田，再开始剧情活动');
      cancelFishing(p); return wonders.handle(p as WPlayer, m as unknown as Record<string, unknown>);
    case 'tp': {
      if (wonders.runOf(p as WPlayer)) return send(p, { t: 'fix', x: p.x, y: p.y });
      // map teleport: anywhere walkable outdoors (the short gap only stops message floods)
      const inside = !!m.in && !!p.level;
      const ok = now - p.tpAt > 250 && Number.isFinite(m.x) && Number.isFinite(m.y) && !(inside ? blockerOf(p) : world).circleBlocked(m.x, m.y, 0.3);
      if (ok) {
        cancelFishing(p);
        const dismounted = p.bike >= 0;
        dropBike(p);
        p.x = m.x; p.y = m.y; p.tpAt = now; p.movedAt = now;
        if (p.level && !inside) setLevel(p, null);
        if (dismounted) send(p, { t: 'fix', x: p.x, y: p.y });
      } else send(p, { t: 'fix', x: p.x, y: p.y });
      return;
    }
    case 'level': {
      const b = typeof m.b === 'string' ? m.b : null;
      if (!levelOk(p, b, Math.floor(m.f), m.x, m.y)) {
        send(p, { t: 'level', b: p.level?.b ?? null, f: p.level?.f ?? 0, x: p.x, y: p.y });
        return;
      }
      const dismounted = p.bike >= 0;
      if (dismounted) dropBike(p);
      setLevel(p, b ? { b, f: Math.floor(m.f) } : null);
      p.x = m.x; p.y = m.y; p.movedAt = now;
      if (dismounted) send(p, { t: 'level', b, f: Math.floor(m.f), x: p.x, y: p.y });
      return;
    }
    case 'line': {
      if (wonders.runOf(p as WPlayer)) return toast(p, '任务中不能换线');
      if(!Number.isSafeInteger(m.n)||m.n<1||m.n>=PRIVATE_LINE)return toast(p,'无效的校园线路');
      const n = m.n;
      if (n === p.line || n < 1 || n > lineCounts().length + 1 || (lines.get(n)?.size ?? 0) >= LINE_CAP) {
        return send(p, { t: 'sys', text: '这条线进不去（满了或不存在）' });
      }
      if(fleet.personalBike(p.bike))dropBike(p);
      cancelGarden(p);leaveLine(p);
      cancelFishing(p);
      joinLine(p, n);
      send(p, welcome(p));
      send(p, { t: 'stalls', list: stalls.all() });
      send(p, { t: 'band', state: band.state() });
      sendDormFloor(p);
      if (p.account) sendSelf(p);
      return;
    }
    case 'look': {
      if (!Number.isInteger(m.look) || m.look < 0 || m.look >= 1e6) return;
      if (now - p.lookAt < 300) return send(p, { t: 'rename', p: peer(p) });
      if (p.look === m.look) return;
      p.lookAt = now;
      p.look = m.look;
      if (p.account) clubsChanged(stalls.recordLook(p.account.id, p.look));
      if (seen(p)) toPeerSpace(p, { t: 'rename', p: peer(p) });
      else send(p, { t: 'rename', p: peer(p) });
      return;
    }
    case 'name': {
      const name = p.account ? cleanName(m.name) : guestName(m.name);
      if (!name || (p.account && !store.setName(p.account.id, name))) return send(p, { t: 'sys', text: '这个名字用不了（或已被注册账号占用），换一个吧' });
      p.name = name;
      if (p.account) p.account.name = name;
      if (p.account) {
        for (const q of players.values()) if (q.account?.id === p.account.id) {
          q.account = store.row(p.account.id); q.name = name;
          if (q !== p) toPeerSpace(q, { t: 'rename', p: peer(q) });
          if (q.account) send(q, { t: 'profile', account: q.account });
        }
        stalls.reload(); clubsChanged({ list: true, accts: stalls.all().map(c => c.acct) });
      }
      if (seen(p)) toPeerSpace(p, { t: 'rename', p: peer(p) });
      else send(p, { t: 'rename', p: peer(p) });
      return;
    }
    case 'auth': {
      const acct = m.token ? store.session(m.token) : null;
      if (m.token && !acct) return send(p, { t: 'sys', text: '登录已过期，请重新登录' });
      const run = wonders.runOf(p as WPlayer);
      if (run && acct?.id !== p.account?.id) wonders.leave(p as WPlayer, run);
      else if (p.account && acct?.id !== p.account.id) wonders.offline(p as WPlayer);
      const was = seen(p);
      bindAccount(p, acct);
      if(!p.farmOwner)wonders.online(p as WPlayer);
      // a ghost who logs in appears (and one who logs out vanishes)
      if (!was && seen(p)) { toPeerSpace(p, { t: 'join', p: peer(p) }, p); send(p, { t: 'rename', p: peer(p) }); }
      else if (was && !seen(p)) { if (p.bike >= 0) dropBike(p); toPeerSpace(p, { t: 'leave', id: p.id }, p); send(p, { t: 'rename', p: peer(p) }); }
      else toPeerSpace(p, { t: 'rename', p: peer(p) });
      return;
    }
    case 'bike': {
      if (wonders.runOf(p as WPlayer)) return;
      const i = Math.floor(m.i);
      if (!(i >= 0 && i < BIKE_COUNT)&&!fleet.personalBike(i)) return;
      if (m.ride && !seen(p)) {
        send(p, { t: 'sys', text: '游客骑不了共享单车（别人会看到一辆没人骑的车在跑）。登录账号后再骑' });
        return send(p, { t: 'bikes', list: bikeList() });
      }
      if (m.ride) {
        if (!fleet.mount(p, i)) return send(p, { t: 'bikes', list: bikeList() });
        cancelGarden(p);
      } else if (p.bike === i) dropBike(p, Number(m.x), Number(m.y));
      else return;
      toAll({ t: 'bikes', list: bikeList() });
      return;
    }
    case 'bikeBoard':
      if (!Number.isInteger(m.i) || !fleet.board(p, m.i)) return toast(p, '这辆车暂时不能上车', '需靠近同一分线的驾驶员，后座只能坐一人');
      cancelGarden(p);
      return;
    default:
      return onPlay(p, m, now);
  }
}

// ---------------------------------------------------------------------------------------------- 第八批
/** Animals, NPC chats, errands, the bag, relationships. */
function onPlay(p: Player, m: ClientMsg, now: number) {
  const acct = p.account?.id;
  switch (m.t) {
    case 'pet': {
      if (!acct) return toast(p, '游客不能和小动物互动', '登录账号后再来摸摸它');
      if (now - p.petAt < 1200) return;
      p.petAt = now;
      const act = (['pet', 'feed', 'play', 'photo'] as const).find((a) => a === m.act) as PetAct | undefined;
      const id = Math.floor(Number(m.id));
      if (!act || !game.animal(id)) return;
      const r = game.pet(acct, id, act, typeof m.item === 'string' ? m.item : undefined, posOf(p));
      // everyone around sees it happen (the doer also gets what it did)
      for (const q of near(p, NET.VIEW_M)) send(q, { t: 'pet', id, act, by: p.id, ok: r.ok, ...(q === p ? { text: r.text } : {}) });
      const cha = r.ok && act === 'feed' ? sem.addXp(acct, 'cha', 1) : '';
      const bits = [r.aff ? `亲密度 +${r.aff}` : '', r.rep ? `声望 +${r.rep}` : '', cha, r.unlocked ? '图鉴收录了它' : ''].filter(Boolean);
      if (r.ok || r.unlocked) sendSelf(p, bits.length ? bits.join(' · ') : undefined);
      return;
    }
    case 'npc': {
      if (!acct || typeof m.id !== 'number' || !NPC_IDS.has(m.id) || now - p.npcAt < 3000) return;
      p.npcAt = now;
      if (!game.once(acct, `npc:${m.id}`)) return;
      const g = game.addRep(acct, REP.npc, 'npc', String(m.id));
      const x = sem.addXp(acct, 'cha', 1);
      if (g || x) { refreshCard(p); sendSelf(p, [g ? `声望 +${g}` : '', x, '和人聊天'].filter(Boolean).join(' · ')); }
      return;
    }
    case 'quest': {
      if (!acct) return toast(p, '登录账号后才能接跑腿任务');
      if (m.op !== 'take' && m.op !== 'act' && m.op !== 'drop') return;
      const r = game.quest(acct, m.op, Math.floor(Number(m.slot)), posOf(p));
      const sub = r.done ? [`校园币 +${r.done.coins}`, r.done.gift ? `${ITEM_BY_ID[r.done.gift]?.name} ×1` : '', ...Object.entries(r.done.rewards??{}).map(([id,n])=>`${ITEM_BY_ID[id]?.name??id} ×${n}`), r.done.rep ? `声望 +${r.done.rep}` : ''].filter(Boolean).join(' · ') : undefined;
      refreshCard(p);
      sendSelf(p);
      sendFarm(p);
      return toast(p, r.text, sub);
    }
    case 'use': {
      if (!acct || typeof m.item !== 'string') return;
      if (m.item === WONDER_TICKET) return wonders.handle(p as WPlayer, { op: 'use-ticket' });
      const n0 = game.count(acct, m.item);
      const t = game.use(acct, m.item);
      const buff = ITEM_BY_ID[m.item]?.buff, ate = game.count(acct, m.item) < n0;
      if (ate && buff) sem.buff(acct, buff);
      sendSelf(p);
      return toast(p, t, ate && buff ? `接下来 15 分钟${STATS[buff].name}经验 ×1.5` : undefined);
    }
    case 'sem': {
      // 第九批 「常信奇妙学期」
      if (!acct) return toast(p, '登录账号后才能上课、打工、合成和解谜', '游客是「幽灵」：可以逛，但不会留下记录');
      if (m.op === 'myst' && (!wonders.investigating(acct) || wonders.runOf(p as WPlayer))) return toast(p, '当前未进行校园调查', '首次游玩请先使用门票；暂停后可从任务栏继续');
      if (m.op === 'objective' && m.id.startsWith('myst:') && !game.wonderAccess(acct).unlocked) return toast(p, '请先使用七不思议门票');
      const r = sem.handle(acct, m, { ...posOf(p), f: p.level?.f ?? 0, sat: p.sitAt ? (now - p.sitAt) / 1000 : 0 });
      if (r.job) send(p, { t: 'job', ...r.job });
      if (r.card) refreshCard(p);
      if (r.changed) sendSelf(p);
      if (r.reveal) send(p, { t: 'reveal', ...r.reveal });
      if (m.op === 'myst' && r.changed) wonders.sendView(p as WPlayer);
      if (r.toast) toast(p, r.toast, r.sub);
      return;
    }
    case 'buy': {
      if (!acct) return toast(p, '登录账号后才能买东西');
      if (typeof m.shop !== 'string' || typeof m.item !== 'string') return;
      const err = game.buy(acct, m.shop, m.item, Number(m.n) || 1, posOf(p));
      if (err) return toast(p, err);
      sendSelf(p);
      return toast(p, `买了${ITEM_BY_ID[m.item].name} ×${Math.max(1, Math.min(10, Math.floor(Number(m.n)) || 1))}`, '放进背包了：按 B 打开，点物品就能吃 / 用');
    }
    case 'fishing': {
      if (!acct) return toast(p, '登录账号后才能钓鱼、采集和售卖渔获');
      const owner = fishingOwners.get(acct);
      if (owner !== undefined && owner !== p.id) return toast(p, '这个账号正在另一个窗口钓鱼');
      if (p.bike >= 0 || p.sitAt || wonders.runOf(p as WPlayer)) return fishingChanged(p, fishing.cancel(acct));
      fishingChanged(p, fishing.handle(acct, m, posOf(p)));
      return;
    }
    case 'stall': {
      if (!acct) return toast(p, '登录账号后才能认领社团展位、加入社团');
      const out = !p.level;
      const r = stalls.act(acct, game.card(acct).role === 'student', m, out ? p.x : NaN, out ? p.y : NaN, (t) => filter.clean(t));
      if (r.err) return toast(p, r.err);
      clubsChanged(r);
      if (r.ok) toast(p, r.ok);
      return;
    }
    case 'relask': {
      if (!acct) return toast(p, '登录账号后才能和玩家建立关系');
      const q = players.get(Math.floor(Number(m.to)));
      const kind = RELATIONS.find((r) => r.id === m.kind)?.id;
      if (!q || q === p || !q.account || !kind) return toast(p, '对方没有登录，不能建立关系');
      if (now - p.askAt < 4000) return toast(p, '慢一点，等对方回应');
      p.askAt = now;
      const cur = game.relKind(acct, q.account.id);
      if (cur === kind) return toast(p, `你们已经是${REL_NAME[kind]}了`);
      if (kind === 'lover' && cur !== 'lover' && (game.lover(acct) || game.lover(q.account.id))) return toast(p, '其中一方已经有恋人了');
      asks.set(`${p.id}>${q.id}`, { kind, at: now });
      send(q, { t: 'relask', from: peer(p), kind });
      return toast(p, `已向「${q.name}」申请成为${REL_NAME[kind]}`, `${REL_ASK_S} 秒内对方接受才成立`);
    }
    case 'relans': {
      if (!acct) return;
      const q = players.get(Math.floor(Number(m.from)));
      const key = `${q?.id}>${p.id}`;
      const ask = asks.get(key);
      asks.delete(key);
      if (!q?.account || !ask || ask.kind !== m.kind || now - ask.at > REL_ASK_S * 1000) return toast(p, '这个申请已经过期了');
      if (!m.ok) return toast(q, `「${p.name}」婉拒了你的${REL_NAME[ask.kind]}申请`);
      const err = game.relate(q.account.id, acct, ask.kind);
      if (err) { toast(p, err); return toast(q, err); }
      for (const [x, y] of [[p, q], [q, p]] as const) { refreshCard(x); sendSelf(x, `你和「${y.name}」成为了${REL_NAME[ask.kind]}`); }
      const a: DuoAct = ask.kind === 'lover' ? 'heart' : 'highfive';
      if (q.line === p.line) for (const r of near(p, NET.VIEW_M)) send(r, { t: 'duo', from: q.id, to: p.id, a });
      return;
    }
    case 'relend': {
      if (!acct) return;
      const other = Math.floor(Number(m.acct));
      const kind = game.relKind(acct, other);
      if (!kind || !game.unrelate(acct, other)) return;
      for(const q of [...players.values()])if(q.farmOwner&&q.account&&(q.farmOwner===acct||q.farmOwner===other)&&farming.canVisit(q.account.id,q.farmOwner)){
        leaveFarm(q);toast(q,'关系已解除，已回到菜园入口');
      }
      refreshCard(p);
      sendSelf(p, `解除了${REL_NAME[kind]}关系`);
      const q = byAcct(other);
      if (q) { refreshCard(q); sendSelf(q, `「${p.name}」和你解除了${REL_NAME[kind]}关系`); }
      return;
    }
    case 'duo': {
      if (!acct || now - p.duoAt < 1500) return;
      const q = players.get(Math.floor(Number(m.to)));
      const act = DUO_ACTS[m.a as DuoAct];
      if (!q?.account || !act) return;
      const kind = game.relKind(acct, q.account.id);
      if (!kind) return toast(p, '你们还没有绑定关系');
      if (!RELATIONS.find((r) => r.id === kind)!.acts.includes(m.a)) return toast(p, `${REL_NAME[kind]}之间不能${act.name}`);
      if (q.line !== p.line || q.levelKey !== p.levelKey || Math.hypot(q.x - p.x, q.y - p.y) > act.near) return toast(p, `走近一点才能${act.name}`);
      p.duoAt = now;
      for (const r of near(p, NET.VIEW_M)) send(r, { t: 'duo', from: p.id, to: q.id, a: m.a });
      // 第九批: a face-to-face action trains 魅力 (once a day per pair and action)
      if (game.once(acct, `duo:${q.account.id}:${m.a}`)) { const x = sem.addXp(acct, 'cha', 2); if (x) sendSelf(p, x); }
      return;
    }
    case 'reltp': {
      if (!acct) return;
      if (wonders.runOf(p as WPlayer)) return toast(p, '任务中不能传送');
      const other = Math.floor(Number(m.acct));
      const kind = game.relKind(acct, other);
      if (!kind) return toast(p, '只能传送到有关系的人身边');
      const q = byAcct(other);
      if (!q) return toast(p, 'TA 现在不在线');
      if(q.farmOwner)return toast(p,'TA正在个人菜园，请从实践园入口选择拜访');
      if (wonders.runOf(q as WPlayer)) return toast(p, 'TA 正在七不思议剧情中，暂时不能传送过去');
      if (now - p.tpAt < 1500) return;
      if (p.bike >= 0) dropBike(p);
      if (q.line !== p.line) {
        // onto their line first (the welcome still has the old spot; the warp below moves us)
        if ((lines.get(q.line)?.size ?? 0) >= LINE_CAP) return toast(p, `TA 在的 ${q.line} 线满了`);
        leaveLine(p);
        joinLine(p, q.line);
        send(p, welcome(p));
      send(p, { t: 'stalls', list: stalls.all() });
        sendSelf(p);
      }
      const bl = (q.level ? interiors.floor(q.level.b, q.level.f) : null) ?? world;
      const at = bl.nearestFree(q.x + 0.9, q.y + 0.4, 0.3, 4) ?? { x: q.x, y: q.y };
      setLevel(p, q.level ? { ...q.level } : null);
      p.x = at.x; p.y = at.y; p.tpAt = now; p.movedAt = now;
      send(p, { t: 'warp', b: q.level?.b ?? null, f: q.level?.f ?? 0, x: at.x, y: at.y });
      return toast(p, `传送到了${REL_NAME[kind]}「${q.name}」身边`);
    }
  }
}

const SIT_POSES = new Set([ACTIONS.indexOf('sit') + 1, ACTIONS.indexOf('sitb') + 1, ACTIONS.indexOf('lie') + 1]);

function onMove(p: Player, x: number, y: number, state: number) {
  if (wonders.hidden(p as WPlayer)) return;
  if (p.passenger) return;
  if(!Number.isFinite(x)||!Number.isFinite(y))return send(p,{t:'fix',x:p.x,y:p.y});
  const from = { x: p.x, y: p.y };
  if (p.bike >= 0) state = (state & 15) | (15 << 4);
  const now = Date.now();
  const farmDriver=!!(p.account&&p.farmOwner===p.account.id&&p.farmSpace==='field'&&farmControllers.get(p.account.id)===p.id&&farming.vehicle(p.account.id)?.mounted);
  if(farmDriver)state &= 7;
  const dt = Math.min(1, Math.max(0.05, (now - p.movedAt) / 1000));
  const maxD = (sports.active(p) ? RUN_SPEED*sports.speed(p) : wonders.runOf(p as WPlayer) ? RUN_SPEED * wonders.speed(p as WPlayer) : Math.max(RUN_SPEED, RIDE_SPRINT)) * dt * 1.6 + 0.6;
  const dx = x - p.x, dy = y - p.y;
  let driveBudget:{metres:number;at:number}|undefined;
  if(farmDriver){
    driveBudget=farmDriveBudgets.get(p)??{metres:0,at:now};
    driveBudget.metres=Math.min(1.25,driveBudget.metres+Math.max(0,now-driveBudget.at)/1000*FARM_TRACTOR.speed);
    driveBudget.at=now;farmDriveBudgets.set(p,driveBudget);
    if(Math.hypot(dx,dy)>driveBudget.metres+1e-6)return send(p,{t:'fix',x:p.x,y:p.y});
  }
  const wasSeated = SIT_POSES.has(unpackState(p.state).pose), seated = SIT_POSES.has(unpackState(state).pose);
  // Resolve simultaneous picnic seating before accepting either the pose or position.
  // The first synchronous onMove wins; snapshots and client interpolation cannot reserve a seat.
  if(seated&&!p.level&&!p.farmOwner&&(!wasSeated||Math.hypot(dx,dy)>.02)){
    const seat=campusPicnic.seatAt(p.line,x,y);
    if(seat&&[...players.values()].some(q=>q!==p&&seen(q)&&q.line===p.line&&!q.level&&!q.farmOwner&&SIT_POSES.has(unpackState(q.state).pose)&&Math.hypot(q.x-seat.x,q.y-seat.y)<.45)){
      p.state&=15;p.sitAt=0;p.movedAt=now;
      send(p,{t:'fix',x:p.x,y:p.y});
      return toast(p,'这个位置有人坐了，旁边还有空位可以坐');
    }
  }
  p.movedAt = now;
  p.state = state;
  if (seated && !wasSeated) p.sitAt = now;
  else if (!seated) p.sitAt = 0;
  // 第九批: sitting down on (and getting up from) a bench, a sofa, a desk chair, lying in a bunk is a short hop onto / off furniture
  // that collides: allowed within 1.5 m, never into a wall. Indoors up to 3 m (beside a bunk's foot, its upper spot is at
  // the far end: 用户 11-06), along a line that crosses no wall
  const hop = Math.hypot(dx, dy);
  if (!p.farmOwner && (seated || wasSeated) && hop < (p.level ? 3 : 1.5) && Number.isFinite(x) && Number.isFinite(y)) {
    const fl = p.level ? interiors.floor(p.level.b, p.level.f) : null;
    const clear = () => { for (let k = 1, n = Math.ceil(hop / 0.1); k < n; k++) if (!fl!.open(p.x + (dx * k) / n, p.y + (dy * k) / n)) return false; return true; };
    const ok = fl ? fl.open(x, y) && (seated || !fl.circleBlocked(x, y, 0.2)) && clear() : !world.circleBlocked(x, y, 0.1);
    if (ok) { p.x = x; p.y = y; return; }
  }
  if (Math.hypot(dx, dy) > maxD) return send(p, { t: 'fix', x: p.x, y: p.y });
  // same sliding collision as the client; a big disagreement means a wall was crossed
  const r = moveWithCollision(blockerOf(p), p.x, p.y, dx, dy, PLAYER_RADIUS, !!p.level);
  if(driveBudget)driveBudget.metres=Math.max(0,driveBudget.metres-Math.hypot(r.x-p.x,r.y-p.y));
  if(farmDriver){
    p.x=r.x;p.y=r.y;
    const result=farming.drive(p.account!.id,posOf(p),state&3);
    if(result.changed||result.toast)applyFarmResult(p,result);
    sendFarmVehicle(p.account!.id);
    if(Math.hypot(r.x-x,r.y-y)>.02)send(p,{t:'fix',x:p.x,y:p.y});
    return;
  }
  if(p.farmOwner){
    p.x=r.x;p.y=r.y;
    if(p.account&&p.farmOwner===p.account.id)farming.truffle.position(p.account.id,posOf(p),String(p.id));
    if(Math.hypot(r.x-x,r.y-y)>.02)send(p,{t:'fix',x:p.x,y:p.y});
    return;
  }
  // Small accepted coordinate errors must not accumulate into walking through a sharing desk.
  if(!p.level&&FARM_SHARE_STATIONS.some(s=>Math.abs(x-s.x)<5.5&&Math.abs(y-s.y)<3)){
    p.x=r.x;p.y=r.y;
    if(Math.hypot(r.x-x,r.y-y)>.02)send(p,{t:'fix',x:p.x,y:p.y});
    fleet.moved(p,from,now);return;
  }
  if (Math.hypot(r.x - x, r.y - y) > 0.35) {
    p.x = r.x; p.y = r.y;
    return send(p, { t: 'fix', x: p.x, y: p.y });
  }
  p.x = x; p.y = y;
  fleet.moved(p, from, now);
}

// ---------------------------------------------------------------------------------------------- server
const http = createServer((req, res) => {
  handleHttp(req, res, {
    store, adminToken: ADMIN_TOKEN, logDir: LOG_DIR, adminPage: ADMIN_PAGE, cleanName, randomTitle: () => randomTitle(),
    stats: () => ({
      online: players.size, lines: lineCounts(), tickAvgMs: lastLoad.avg, tickMaxMs: lastLoad.max, snapshotKBs: lastLoad.kbs,
      weather: weather.current?.text ?? '', weatherAt: weather.at,
    }),
    broadcast: (text) => toAll({ t: 'sys', text }),
    renamed: (acct) => {
      for (const p of players.values()) if (p.account?.id === acct.id) {
        p.account = acct; p.name = acct.name; toPeerSpace(p, { t: 'rename', p: peer(p) }); send(p, { t: 'profile', account: acct });
      }
    },
    onlineAccounts: () => new Map([...players.values()].filter((p) => p.account).map((p) => [p.account!.id, p.line])),
    game, labelIds: LABEL_IDS,
    cleanText: (s) => filter.clean(s),
    playerPos: (acct) => { const p = byAcct(acct); return p ? posOf(p) : null; },
    stalls, clubsChanged, band,
    selfChanged: (acct, text) => {
      for (const p of players.values()) if (p.account?.id === acct) { refreshCard(p); sendSelf(p, text); }
    },
    animalsChanged: (changed, gone = []) => {
      for (const a of changed) if (a) toAll({ t: 'animal', a });
      for (const id of gone) toAll({ t: 'animalGone', id });
    },
    online: () => [...players.values()].map((p) => ({
      id: p.id, name: p.name, acct: p.account?.id ?? null, user: p.account?.user ?? null, role: p.card.role ?? 'guest', line: p.line,
      x: Math.round(p.x), y: Math.round(p.y), place: placeOf(p), ip: p.ip, since: p.since, bike: p.bike >= 0,
    })),
    kick: (t, reason) => {
      let n = 0;
      for (const p of [...players.values()]) {
        if (p.id !== t.pid && !(t.acct && p.account?.id === t.acct)) continue;
        send(p, { t: 'sys', text: `你被管理员请出了游戏${reason ? `：${reason}` : ''}。刷新页面可以重新进入` });
        // 4000: the client does not reconnect by itself
        p.ws.close(4000, 'kicked');
        n++;
      }
      return n;
    },
    tell: (t, text) => {
      let n = 0;
      for (const p of players.values()) if (p.id === t.pid || (t.acct && p.account?.id === t.acct)) { send(p, { t: 'sys', text: `【管理员】${text}` }); n++; }
      return n;
    },
  }).catch((e) => {
    console.warn('[http]', e);
    if (!res.headersSent) res.writeHead(500).end();
  });
});
http.listen(PORT, process.env.BIND_HOST ?? '0.0.0.0');
// The ordered inventory can contain 256 validated item IDs; individual command fields remain bounded.
const wss = new WebSocketServer({ server: http, path: NET.PATH, maxPayload: 16 * 1024 });

// heartbeat: browsers answer pings even in background tabs; a socket that misses two in a row is dead
// (closed tab behind a proxy that never forwarded the close), so its player is removed
const alive = new WeakMap<WebSocket, boolean>();
setInterval(() => {
  for (const ws of wss.clients) {
    if (alive.get(ws) === false) {
      ws.terminate();
      continue;
    }
    alive.set(ws, false);
    ws.ping();
  }
}, 15000).unref();

wss.on('connection', (ws, req) => {
  let p: Player | null = null;
  alive.set(ws, true);
  ws.on('pong', () => alive.set(ws, true));
  const ip = ipOf(req);
  ws.binaryType = 'arraybuffer';
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      if (!p) return;
      const buf = data as ArrayBuffer;
      const m = decodeMove(new DataView(buf));
      if (m) onMove(p, m.x, m.y, m.state);
      return;
    }
    let m: ClientMsg;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!p) {
      if (m.t !== 'hello') return;
      const id = newId();
      // reconnecting inside a building: back on that floor if the spot is free there
      const inFloor = m.b ? interiors.floor(m.b, Number(m.f) || 0) : null;
      const inside = !!inFloor && Number.isFinite(m.x) && Number.isFinite(m.y) && !inFloor.circleBlocked(m.x!, m.y!, 0.25);
      const back = inside || (Number.isFinite(m.x) && Number.isFinite(m.y) && !world.circleBlocked(m.x!, m.y!, 0.3));
      const acct = store.session(m.token);
      p = {
        id, ws, ip, account: null, bike: -1, passenger: false, level: null, levelKey: '', farmOwner:null,farmSpace:'field', card: {}, petAt: 0, npcAt: 0, duoAt: 0, askAt: 0, since: Date.now(), sitAt: 0,
        name: guestName(m.name) ?? randomNick(),
        title: randomTitle(),
        look: Number.isInteger(m.look) ? (m.look! >>> 0) % 1e6 : Math.floor(Math.random() * 1e6),
        line: 0, x: back ? m.x! : spawn.x, y: back ? m.y! : spawn.y, state: 0,
        movedAt: Date.now(), tpAt: 0, lookAt: 0, tokens: 3, tokensAt: Date.now(),
      };
      if (inside) setLevel(p, { b: m.b!, f: Math.max(0, Math.min(interiors.get(m.b)!.floors - 1, Number(m.f) || 0)) });
      players.set(id, p);
      // a member of a run goes straight back onto its private line, never through the public one
      const line = (acct && wonders.lineOf(acct.id)) || pickLine(m.line);
      p.line = line;
      if (acct) bindAccount(p, acct);
      joinLine(p, line);
      send(p, welcome(p));
      send(p, { t: 'stalls', list: stalls.all() });
      if (p.account) sendSelf(p);
      send(p, { t: 'level', b: p.level?.b ?? null, f: p.level?.f ?? 0, x: p.x, y: p.y });
      send(p, { t: 'band', state: band.state() });
      sendDormFloor(p);
      wonders.online(p as WPlayer);
      sports.connect(p);sports.snapshot(p);
      const resume=acct&&farmReturns.get(acct.id);
      if(resume&&resume.until>Date.now()&&!wonders.runOf(p as WPlayer)&&!farming.canVisit(acct!.id,resume.owner))enterFarm(p,resume.owner,resume,resume.space);
      else if(acct&&Number.isSafeInteger(m.farm)&&!wonders.runOf(p as WPlayer)&&!farming.canVisit(acct.id,m.farm!)){
        const requested:FarmSpace=m.farmSpace==='greenhouse'&&farming.personal(m.farm!).greenhouseOwned?'greenhouse':'field';
        enterFarm(p,m.farm!,requested==='greenhouse'?FARM_GREENHOUSE_AREA.arrival:FARM_AREA.arrival,requested);
      }
      else if(acct)sendFarm(p);
      return;
    }
    onText(p, m);
  });
  ws.on('close', () => {
    if (!p) return;
    cancelGarden(p);
    if(p.account&&p.farmOwner===p.account.id)farming.truffleTick(p.account.id,false,String(p.id));
    stopFarmVehicle(p);
    if(p.farmOwner&&p.account){
      farmReturns.set(p.account.id,{owner:p.farmOwner,x:p.x,y:p.y,until:Date.now()+5*60_000,space:p.farmSpace});
      farming.cancelTreeMove(p.account.id,String(p.id));farming.cancelPlanterMove(p.account.id,String(p.id));
      farming.handle(p.account.id,{t:'farm',op:'cancel'},posOf(p),p.farmOwner,p.farmSpace);
      if(farmControllers.get(p.account.id)===p.id)farmControllers.delete(p.account.id);
    }
    sports.leave(p,true);
    dropBike(p);
    wonders.offline(p as WPlayer);
    leaveLine(p);
    players.delete(p.id);
    if(p.account&&![...players.values()].some(q=>q.account?.id===p!.account!.id))fleet.removePersonal(p.account.id);
    if(p.account&&![...players.values()].some(q=>q.account?.id===p!.account!.id))farming.harvesterTick(p.account.id,false);
    cancelFishing(p);
    if (p.account && !byAcct(p.account.id)) game.offline(p.account.id);
    for (const k of asks.keys()) if (k.startsWith(`${p.id}>`) || k.endsWith(`>${p.id}`)) asks.delete(k);
  });
});

// snapshots: each player gets the others within VIEW_M on its line (spatial buckets keep it ~O(n))
setInterval(() => {
  fleet.tick();
  if ([...fleet.vehicles.values()].some(v => v.rider)) toAll({ t: 'bikes', list: bikeList() });
}, 1000).unref();
const B = NET.VIEW_M;
const LOAD_LOG_S = Number(process.env.LOAD_LOG_S ?? 60);
const load = { ticks: 0, ms: 0, maxMs: 0, bytes: 0, skipped: 0 };
const probeAt = new WeakMap<Player, number>();
const eventLoop = monitorEventLoopDelay({ resolution: 10 });
eventLoop.enable();
let serverLoopLag = 0, recentTickMs = 0, tickWindowMax = 0;
setInterval(() => {
  serverLoopLag = Math.max(0, Math.round(eventLoop.max / 1e6 - 10));
  recentTickMs = +tickWindowMax.toFixed(1); tickWindowMax = 0; eventLoop.reset();
}, 2000).unref();
/** the last full window, for /health and /metrics */
const lastLoad = { avg: 0, max: 0, kbs: 0 };
setInterval(() => {
  const t = Date.now();
  const t0 = performance.now();
  for (const set of lines.values()) {
    const buckets = new Map<string, Player[]>();
    for (const p of set) {
      const k = `${Math.floor(p.x / B)},${Math.floor(p.y / B)}`;
      (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(p);
    }
    for (const p of set) {
      if (p.ws.readyState !== p.ws.OPEN) continue;
      if (p.ws.bufferedAmount > 64 * 1024) { load.skipped++; continue; } // slow client: skip a tick
      const bx = Math.floor(p.x / B), by = Math.floor(p.y / B);
      const list: SnapEntry[] = [];
      for (let j = by - 1; j <= by + 1; j++) for (let i = bx - 1; i <= bx + 1; i++) {
        for (const q of buckets.get(`${i},${j}`) ?? []) {
          // people indoors are only seen from the same floor; the outdoors is seen from everywhere
          if (q !== p && seen(q) && !wonders.hidden(q as WPlayer) && sameFarmSpace(p,q)&&(q.levelKey === '' || q.levelKey === p.levelKey) && Math.hypot(q.x - p.x, q.y - p.y) <= NET.VIEW_M) {
            list.push({ id: q.id, x: q.x, y: q.y, state: q.state });
          }
        }
      }
      // a dense crowd: only the nearest SNAP_MAX (keeps a phone under ~4.5 KB/s)
      if (list.length > NET.SNAP_MAX) {
        const d = (e: SnapEntry) => (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
        list.sort((a, b) => d(a) - d(b)).length = NET.SNAP_MAX;
      }
      const buf = encodeSnap(t, list);
      load.bytes += buf.byteLength;
      p.ws.send(buf);
    }
  }
  const ms = performance.now() - t0;
  tickWindowMax = Math.max(tickWindowMax, ms);
  load.ticks++;
  load.ms += ms;
  load.maxMs = Math.max(load.maxMs, ms);
}, 1000 / NET.TICK_HZ);

// one load line a minute while anyone is on
setInterval(() => {
  lastLoad.avg = load.ticks ? load.ms / load.ticks : 0;
  lastLoad.max = load.maxMs;
  lastLoad.kbs = load.bytes / LOAD_LOG_S / 1024;
  if (players.size) {
    const l = load;
    console.log(
      `[load] ${players.size} online, lines ${lineCounts().join('/')}, tick avg ${(l.ms / l.ticks).toFixed(2)} max ${l.maxMs.toFixed(1)} ms,` +
        ` snapshots ${(l.bytes / LOAD_LOG_S / 1024).toFixed(0)} KB/s, skipped ${l.skipped}, rss ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`,
    );
  }
  Object.assign(load, { ticks: 0, ms: 0, maxMs: 0, bytes: 0, skipped: 0 });
}, LOAD_LOG_S * 1000);

// 第八批: a credit point per active day (≥ 10 min online); interaction hot spots every 30 min
setInterval(() => {
  const accounts = new Set<number>();
  for (const p of players.values()) if (p.account && !accounts.has(p.account.id)) {
    accounts.add(p.account.id);
    if (game.active(p.account.id)) {
      for (const q of players.values()) if (q.account?.id === p.account.id) sendSelf(q, '今天活跃满 10 分钟 · 信用 +1');
    }
  }
}, 60_000).unref();
const hot = () => { for (const a of game.hotspots()) toAll({ t: 'animal', a }); };
setTimeout(hot, 60_000).unref();
setInterval(hot, 30 * 60_000).unref();

// line counts for the HUD every few seconds
setInterval(() => {
  const counts = lineCounts();
  for (const p of players.values()) send(p, { t: 'lines', line: p.line, lines: counts });
}, 5000);

console.log(`[server] ${meta.grid.width}×${meta.grid.height} grid, ws://0.0.0.0:${PORT}${NET.PATH} + http /campus/api, ${LINE_CAP}/line, ${BIKE_COUNT} bikes`);
