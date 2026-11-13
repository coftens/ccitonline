/**
 * Multiplayer protocol shared by client and server.
 *
 * Hot path (binary, 10 Hz): the client sends its position (MOVE, 6 bytes); the server sends each player a
 * snapshot of the others within VIEW_M (SNAP, 7 bytes per player). Everything else (join/leave, chat, emotes,
 * corrections) is small JSON text frames.
 */

export const NET = {
  /** position updates per second, both directions */
  TICK_HZ: 10,
  /** players farther than this are not synced */
  VIEW_M: 80,
  /** at most this many (the nearest) per snapshot */
  SNAP_MAX: 60,
  /** "nearby" chat radius */
  NEAR_CHAT_M: 30,
  /** players per line (分线) before a new line opens */
  LINE_CAP: 150,
  CHAT_MAX: 60,
  NAME_MAX: 8,
  PATH: '/campus/ws',
  PORT: 8787,
} as const;

export const BIN_MOVE = 1;
export const BIN_SNAP = 2;
/** world metres → u16 (2 cm steps; the campus is < 1310 m on each side) */
const Q = 50;

/**
 * State byte: bits 0–1 facing (0 down, 1 left, 2 right, 3 up), bit 2 moving, bit 3 running,
 * bits 4–7 a held pose (0 none, else ACTIONS index + 1 for poses that last, e.g. sitting; RIDE_POSE on a bike).
 */
export const RIDE_POSE = 15;

export function packState(dir: number, moving: boolean, running: boolean, pose = 0): number {
  return (dir & 3) | (moving ? 4 : 0) | (running ? 8 : 0) | ((pose & 15) << 4);
}

export function unpackState(s: number) {
  return { dir: s & 3, moving: (s & 4) !== 0, running: (s & 8) !== 0, pose: s >> 4 };
}

const q = (m: number) => Math.max(0, Math.min(65535, Math.round(m * Q)));

export function encodeMove(x: number, y: number, state: number): ArrayBuffer {
  const b = new ArrayBuffer(6);
  const v = new DataView(b);
  v.setUint8(0, BIN_MOVE);
  v.setUint16(1, q(x), true);
  v.setUint16(3, q(y), true);
  v.setUint8(5, state);
  return b;
}

export function decodeMove(v: DataView): { x: number; y: number; state: number } | null {
  if (v.byteLength < 6 || v.getUint8(0) !== BIN_MOVE) return null;
  return { x: v.getUint16(1, true) / Q, y: v.getUint16(3, true) / Q, state: v.getUint8(5) };
}

export interface SnapEntry {
  id: number;
  x: number;
  y: number;
  state: number;
}

export function encodeSnap(t: number, list: SnapEntry[]): ArrayBuffer {
  const b = new ArrayBuffer(7 + list.length * 7);
  const v = new DataView(b);
  v.setUint8(0, BIN_SNAP);
  v.setUint32(1, t >>> 0, true);
  v.setUint16(5, list.length, true);
  list.forEach((p, i) => {
    const o = 7 + i * 7;
    v.setUint16(o, p.id, true);
    v.setUint16(o + 2, q(p.x), true);
    v.setUint16(o + 4, q(p.y), true);
    v.setUint8(o + 6, p.state);
  });
  return b;
}

export function decodeSnap(v: DataView): { t: number; list: SnapEntry[] } | null {
  if (v.byteLength < 7 || v.getUint8(0) !== BIN_SNAP) return null;
  const n = v.getUint16(5, true);
  if (v.byteLength < 7 + n * 7) return null;
  const list: SnapEntry[] = [];
  for (let i = 0; i < n; i++) {
    const o = 7 + i * 7;
    list.push({ id: v.getUint16(o, true), x: v.getUint16(o + 2, true) / Q, y: v.getUint16(o + 4, true) / Q, state: v.getUint8(o + 6) });
  }
  return { t: v.getUint32(1, true), list };
}

import type { AnimalRec } from './animals';
import type { FishingCatch, FishingMsg, FishingSession } from './fishing';
import type { FarmMessage, FarmMsg, FarmVehicle } from './farming';
import type { ClubMine, StallMsg, StallState } from './clubs';
import type { DuoAct, RelKind, Role, SelfState } from './play';
import type { AccountProfile, Gender } from './profile';

/** Private map positions sent only to players with an established relationship. */
export interface RelationSpot {
  acct: number;
  id: number;
  name: string;
  kind: RelKind;
  line: number;
  x: number;
  y: number;
  b: string | null;
  f: number;
}
import type { ExploreProgress, WonderAccess } from './progress';
import type { CloseUpCue, CloseUpDef } from './closeup';

/** Someone else on the line, as the roster knows them. */
export interface Peer {
  id: number;
  name: string;
  title: string;
  /** packed player avatar / colourway / skin choice (legacy seeds map to a choice too) */
  look: number;
  /** account id when logged in (follow / private chat need it) */
  acct?: number;
  gender?: Gender;
  /** 第八批 name card: player / student, the reputation rank, a heart when in a relationship (never with whom) */
  role?: Role;
  rank?: string;
  love?: 1;
  /** 第九批 #12: 「韩语社 社长」「棋牌协会 成员」 */
  clubs?: string[];
  /** S06 (C5): keepsakes on the card, e.g. 「丰收筐」「野餐合照 3 张」 */
  marks?: string[];
}

/** pet / feed / play with / photograph an animal */
export type PetAct = 'pet' | 'feed' | 'play' | 'photo';

/** near: 30 m bubbles · line: the whole line · dm: private, between two logged-in players */
export type ChatScope = 'near' | 'line' | 'dm';

export type ClientMsg =
  | import('./farmCartPeer').FarmCartPeerMsg
  | import('./farmDelivery').FarmDeliveryMsg
  | import('./farmVisits').FarmVisitsMsg
  | import('./inventory').InventoryMsg
  | import('./garden').GardenMsg
  | import('./canteenShifts').CanteenShiftMsg
  | import('./farmCooking').FarmCookMsg
  | import('./campusPicnic').CampusPicnicMsg
  | import('./campusClubFlowers').ClubFlowerMsg
  | import('./story').StoryMsg
  | import('./farmScarecrows').FarmScarecrowStateMsg
  | import('./sports').SportsMsg
  | import('./dormRooms').DormRoomRequest
  | { t: 'latency'; seq: number }
  | { t: 'explore'; progress: ExploreProgress }
  | { t: 'hello'; name?: string; look?: number; x?: number; y?: number; line?: number; token?: string; b?: string; f?: number; farm?:number;farmSpace?:'field'|'greenhouse' }
  /** go into a building / change floor / come out (b null), arriving at (x, y) */
  | { t: 'level'; b: string | null; f: number; x: number; y: number }
  /** log in / out on an open connection (token from the HTTP API; null = back to guest) */
  | { t: 'auth'; token: string | null }
  | { t: 'chat'; text: string; scope: ChatScope; to?: number }
  | { t: 'emote'; e: number }
  | { t: 'act'; a: number }
  /** in: a hop on the floor the player is on (else an outdoor teleport, which leaves any building) */
  | { t: 'tp'; x: number; y: number; in?: boolean }
  | { t: 'line'; n: number }
  | { t: 'name'; name: string }
  /** change the player's selected avatar look (a packed avatar / colourway / skin number) */
  | { t: 'look'; look: number }
  /** take shared bike i (its index among the map's bike props) / leave the one being ridden at (x, y) */
  | { t: 'bike'; i: number; ride: boolean; x?: number; y?: number }
  | { t: 'bikeBoard'; i: number }
  /** 第八批: an animal (item = the treat / toy used) */
  | { t: 'pet'; id: number; act: PetAct; item?: string }
  /** talked to an NPC (reputation, once a day each) */
  | { t: 'npc'; id: number }
  /** errands: take today's slot / pick up or hand in where you stand; drop it */
  | { t: 'quest'; op: 'take' | 'act' | 'drop'; slot: number }
  /** eat something from the bag */
  | { t: 'use'; item: string }
  /** Account-saved inventory ordering only; never changes item amounts. */
  | { t: 'inventoryOrder'; items: (string|null)[] }
  /** 七不思议 (apps/server/src/wonders.ts) */
  | { t: 'w'; op: string; id?: string; code?: string; spot?: number; acct?: number; host?: number; mode?: string }
  | { t: 'buy'; shop: string; item: string; n?: number }
  /** 第九批 #12 社团展位: apply for / run / join a club (shared/clubs.ts) */
  | StallMsg
  | FishingMsg
  | FarmMsg
  | import('./farmSharing').FarmShareMsg
  | import('./farmMill').FarmMillMsg
  | import('./farmStats').FarmStatsMsg
  | import('./farmWoodland').ForestryTapperMsg
  | import('./forestry').ForestryMsg
  /** relationships: ask a player (peer id), answer an ask, end one (account id) */
  | { t: 'relask'; to: number; kind: RelKind }
  | { t: 'relans'; from: number; kind: RelKind; ok: boolean }
  | { t: 'relend'; acct: number }
  /** a face-to-face action with someone you are related to (peer id) */
  | { t: 'duo'; to: number; a: DuoAct }
  /** go to someone you are related to (account id), wherever they are */
  | { t: 'reltp'; acct: number }
  /** 第九批 「常信奇妙学期」 (shared/semester.ts): one message, what to do in `op` */
  | SemMsg;

/**
 * class: the roll call (seated in a classroom while a bell rings) · study: a minute of 自习 · quiz: answer this bell's
 * question · lap: a lap of the track (ms) · search: a spot · craft: a recipe · job start / end (score) · myst: do a
 * mystery step · donate: a 猫窝 to the rescue station · gacha: a 校园盲盒 · toy: throw / fly a toy · caught: the 保安
 * found you in a building after lights-out · graduate: the ceremony · read: a 学霸笔记
 */
export type SemMsg =
  | { t: 'sem'; op: 'objective'; id: string; on: boolean }
  | { t: 'sem'; op: 'class' | 'study' | 'donate' | 'gacha' | 'graduate' }
  | { t: 'sem'; op: 'quiz'; a: number }
  | { t: 'sem'; op: 'lap'; ms: number }
  | { t: 'sem'; op: 'search'; spot: string }
  | { t: 'sem'; op: 'craft'; r: string }
  | { t: 'sem'; op: 'job'; job: string; end?: boolean; score?: number }
  | { t: 'sem'; op: 'myst'; id: string; step: number }
  | { t: 'sem'; op: 'toy' | 'read'; item: string }
  | { t: 'sem'; op: 'caught'; b: string };

/** A shared bike away from where the map parked it, or being ridden: [index, x, y, rider id (0 = parked)]. */
export type BikeState = [number, number, number, number, number?, import('./farmDelivery').DeliveryBikeAppearance?];

/** Live weather over the campus (server fetches it every 30 min; kind 'clear' when unknown). */
export interface Weather {
  kind: 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'snow';
  /** 0–1: drizzle … downpour */
  intensity: number;
  /** °C, if known */
  temp?: number;
  /** short Chinese description for the HUD */
  text: string;
}

export const WEATHER_TEXT: Record<Weather['kind'], string> = {
  clear: '晴', cloudy: '多云', fog: '雾', rain: '雨', storm: '雷雨', snow: '雪',
};

/** WMO weather code (Open-Meteo) → Weather. */
export function weatherFromWmo(code: number, temp?: number, cloud?: number): Weather {
  const w = (kind: Weather['kind'], intensity: number, text: string): Weather => ({ kind, intensity, temp, text });
  if (code === 0 || code === 1) return (cloud ?? 0) > 75 ? w('cloudy', 0.4, '多云') : w('clear', 0, '晴');
  if (code === 2) return w('cloudy', 0.3, '多云');
  if (code === 3) return w('cloudy', 0.6, '阴');
  if (code === 45 || code === 48) return w('fog', 0.7, '雾');
  if (code >= 51 && code <= 57) return w('rain', 0.25, '毛毛雨');
  if (code === 61 || code === 80) return w('rain', 0.45, '小雨');
  if (code === 63 || code === 81 || code === 66) return w('rain', 0.7, '中雨');
  if (code === 65 || code === 82 || code === 67) return w('rain', 1, '大雨');
  if (code === 71 || code === 85 || code === 77) return w('snow', 0.4, '小雪');
  if (code === 73) return w('snow', 0.7, '中雪');
  if (code === 75 || code === 86) return w('snow', 1, '大雪');
  if (code >= 95) return w('storm', 1, '雷阵雨');
  return w('clear', 0, '晴');
}

export type ServerMsg = import('./farmStarter').FarmClaimedMessage
  | import('./farmCartPeer').FarmCartPeerMessage
  | import('./farmDelivery').FarmDeliveryMessage
  | import('./farmVisits').FarmVisitsReply
  | import('./farmVisits').FarmVisitEffect
  | import('./inventory').InventoryMessage
  | import('./farmHarvester').FarmHarvesterMessage
  | import('./garden').GardenMessage
  | import('./canteenShifts').CanteenShiftReply
  | import('./farmTruffleForaging').FarmTruffleMessage
  | import('./farmTruffleForaging').FarmTruffleAnimation
  | import('./farmCooking').FarmCookReply
  | import('./campusPicnic').CampusPicnicState
  | import('./campusClubFlowers').ClubFlowerState
  | import('./farmScarecrows').FarmScarecrowState
  | import('./farmWoodland').ForestryTapperAnimation
  | import('./farmWoodland').FarmWoodAnimation
  | import('./farmWoodland').ForestryTapperMessage
  | import('./forestry').ForestryMessage
  | import('./forestry').ForestryAnimation
  | import('./sports').SportsMessage
  | import('./dormRooms').DormRoomMessage
  | FarmMessage
  | import('./farmSharing').FarmShareState
  | import('./farmMill').FarmMillState
  | import('./farmStats').FarmStatsState
  | { t:'farmVehicle'; owner:number; vehicle:FarmVehicle|null }
  | { t: 'band'; state: import('./band').BandState }
  | { t: 'latency'; seq: number; loopLagMs: number; tickMs: number; driverAgeMs?: number; driverMoving?: boolean }
  | { t: 'welcome'; me: Peer; line: number; lines: number[]; x: number; y: number; roster: Peer[]; weather?: Weather; bikes?: BikeState[]; now?: number; ghost?: boolean }
  | { t: 'bikes'; list: BikeState[] }
  /** The owner's seat and authoritative position; passengers cannot steer. */
  | { t: 'riding'; i: number | null; passenger: boolean; x: number; y: number; state: number }
  /** the server puts the player on this level (a refused level change, or a reconnect) */
  | { t: 'level'; b: string | null; f: number; x: number; y: number }
  | { t: 'weather'; w: Weather }
  | { t: 'join'; p: Peer }
  | { t: 'leave'; id: number }
  | { t: 'rename'; p: Peer }
  | { t: 'chat'; id: number; name: string; text: string; scope: ChatScope; to?: number; toName?: string }
  | { t: 'emote'; id: number; e: number }
  | { t: 'act'; id: number; a: number }
  | { t: 'fix'; x: number; y: number }
  | { t: 'lines'; line: number; lines: number[] }
  | { t: 'sys'; text: string }
  /** 七不思议: the whole team view (v), story pages, a scare, a line of text */
  /** `end`: the ending's pages — the run is over as they arrive, they stay up while the player is sent back to campus */
  | { t: 'w'; v?: WView; reveal?: string[]; title?: string; sting?: string; say?: string; big?: string; anim?: { kind: 'write' | 'door'; text?: string; at: WSpot }; ghost?: [number, number]; prop?: CloseUpCue; end?: boolean }
  /** 七不思议: where the things chasing you are (5 Hz, run members only) */
  | { t: 'wm'; list: WChaser[] }
  /** 第九批 #12: every applied-for / claimed club stall (sent after welcome and whenever one changes) */
  | { t: 'stalls'; list: StallState[] }
  /** 第九批 #12: my own clubs (null = logged out) */
  | { t: 'club'; me: ClubMine | null }
  /** 第八批: the logged-in player's own numbers, bag, errands, relationships */
  | { t: 'self'; s: SelfState | null }
  | { t: 'profile'; account: AccountProfile }
  | { t: 'relations'; list: RelationSpot[] }
  | { t: 'fishing'; session: FishingSession | null; result?: FishingCatch; reason?: 'snap' | 'escape' | 'cancel' }
  /** A top-of-screen announcement when one of the two rarest fish is landed. */
  | { t: 'fishAnnouncement'; player: string; item: string; fish: string; size?: number }
  /** a small note at the top (「声望 +2 · 盖章」) */
  | { t: 'toast'; text: string; sub?: string }
  /** someone (peer id) did something to an animal; ok false = it would not have it */
  | { t: 'pet'; id: number; act: PetAct; by: number; ok: boolean; text?: string }
  | { t: 'animal'; a: AnimalRec }
  | { t: 'animalGone'; id: number }
  | { t: 'relask'; from: Peer; kind: RelKind }
  | { t: 'duo'; from: number; to: number; a: DuoAct }
  /** put the player here (a teleport to someone, possibly into a building) */
  | { t: 'warp'; b: string | null; f: number; x: number; y: number }
  /** 第九批: a story card (a mystery step, the graduation, a quiz result) */
  | { t: 'reveal'; title: string; tag: string; pages: string[]; myst?: string; step?: number }
  /** a job shift may start (ok) or not (the toast says why) */
  | { t: 'job'; job: string; ok: boolean };

/** Emote bubbles (index = id on the wire). */
export const EMOTES = ['heart', 'exclaim', 'question', 'sleep', 'happy', 'sad', 'angry', 'note', 'good', 'idea'] as const;
export const EMOTE_NAMES = ['爱心', '惊讶', '疑问', '困', '开心', '难过', '生气', '哼歌', '点赞', '灵光一闪'];
/** One-shot actions; `sit` / `sitb` (seen from behind: at a desk, facing the board) and `lie` (in a dorm bunk) are
 * held as a pose until the player moves. */
export const ACTIONS = ['wave', 'jump', 'spin', 'sit', 'sitb', 'lie'] as const;
export const ACTION_NAMES = ['挥手', '跳', '转圈', '坐下'];

/** Campus-flavoured guest titles (称号). */
export const TITLES = [
  '早八战士', '干饭人', '代码搬运工', '网安小卫士', '图书馆钉子户', '夜跑达人', '实训楼常客', '天鹅湖观察员',
  '快递收割机', '社团活跃分子', '樱花拍照人', '迷路新生', '自习室占座王', '奶茶续命人', 'bug 制造机', '二食堂探店家',
];
const NICK_A = ['快乐的', '迷路的', '早起的', '认真的', '困困的', '奔跑的', '安静的', '好奇的', '温柔的', '勇敢的', '摸鱼的', '热心的'];
const NICK_B = ['新生', '学长', '学姐', '小常', '程序员', '路人', '旅人', '同学', '猫猫', '小白', '大佬', '天鹅'];

export function randomNick(rand: () => number = Math.random): string {
  return NICK_A[Math.floor(rand() * NICK_A.length)] + NICK_B[Math.floor(rand() * NICK_B.length)];
}

export function randomTitle(rand: () => number = Math.random): string {
  return TITLES[Math.floor(rand() * TITLES.length)];
}

// ---- 七不思议 (only what is active now is ever sent)
export interface WSpot { b: string; f: number; x: number; y: number; r: number }
export interface WChaser { id: string; name: string; look: string; b: string; f: number; x: number; y: number; moving: boolean }
export interface WMood { dark?: number; view?: number; tint?: string; speed?: number; run?: boolean; music?: string; other?: boolean }
export interface WAct {
  id: string; title: string; kind: string; verb: string; at: WSpot | null; spots: WSpot[]; prompt?: string; hints: string[]; hintLeft: number;
  need?: number; hold?: number; held: number; seq: number; pass?: number; passes?: number; items?: string[];
}
export interface WRunView {
  id: number; ver: number; ch: number; owner: number; act: WAct[]; items: { id: string; name: string; desc: string; prop?: CloseUpDef }[];
  /** Only the pages held by this player; persisted and handed over when they leave or fall. */
  notes?: string[];
  members: { acct: number; name: string; pid: number; online: boolean; down: boolean; watch: number }[];
  decor: { id: string; kind: string; text?: string; say?: string[]; prop?: CloseUpCue; at: WSpot }[];
  seals: string[]; open: string[]; mood: WMood; ending: string | null; fp: string[]; exit: boolean; check: WSpot | null;
}
export interface WView {
  access: WonderAccess;
  ticketDesk: WSpot;
  /** Accepting the invitation alone never enables interactions or story restrictions. */
  participation: 'available' | 'accepted' | 'investigating' | 'paused';
  run: WRunView | null; ends: string[];
  pre: { done: boolean; count: number; total: number; steps: { id: string; title: string; verb: string; at: WSpot | null; prompt?: string }[] } | null;
  lobby: { host: number; isHost: boolean; names: string[]; members: { acct: number; name: string; ready: boolean }[] } | null;
  canJoin: { host: number; name: string }[]; save: number | null; club: WSpot; student: boolean;
}
