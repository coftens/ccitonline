/**
 * 第八批 server state: reputation / credit, hunger, coins, the bag, errands, shops, campus animals (records, crowd-
 * sourced names / personas / intros, comments, photos, reports, affection, interaction hot spots), student
 * verification, canteen ratings and relationships between players. Same sqlite file as the accounts (store.ts).
 *
 * Every rule lives in @cziu/shared/play (GATES, REP, ADOPT …): this is where they are enforced.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Canteens } from './canteens';
import { Invitations } from './invitations';
import { BagInventory, inventoryTransaction } from './inventoryData';
import { StudentRoster, normalizeStudentName, normalizeStudentId, validStudentName, validStudentId } from './studentRoster';
import type { StudentVerificationResult, StudentMismatchReason } from '@cziu/shared';
import {
  ADOPT, COAT_BY_ID, COINS, COLLARS, CREDIT, HUNGER, ITEM_BY_ID, PERSONAS, PLACE_NEAR, QUESTS, QUESTS_PER_DAY, QUEST_BY_ID,
  PERSONA_NAME, REL_MAX, REL_NAME, REP, RESIDENTS, ROLE_NAME, SHOPS, ZONE_BY_ID, animalRange, gateShort, nextMoveBlock, placeDist, rankOf,
  emptyToday, emptyFishingStats, type FishingStats,
  CAMPUS_WORK_SUPPLIES_PER_DAY, campusQuestReward, campusWorkReward, questRewardItems, farmLevel, farmCalendar, type CampusRewardContext,
  achievements, ARCHIVE_CATEGORIES, EMPTY_EXPLORATION, PASSPORT_STAMPS, WONDER_TICKET, WONDER_TICKET_REQUIREMENTS,
  type ExploreProgress, type ExploreStat, type WonderAccess,
  type AnimalRec, type CampusMeta, type GateId, type Move, type PetAct, type Persona, type Quest, type RelKind, type Role,
  type SelfState, type SemState, type Species,
  type FarmOrderState,
} from '@cziu/shared';

/** Beijing date, YYYY-MM-DD */
export const day = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

interface Row {
  id: number;
  name: string;
  role: Role;
  rep: number;
  credit: number;
  rep_day: string;
  rep_today: number;
  login_day: string;
  active_day: string;
  active_sec: number;
  credit_day: string;
  coins: number;
  hunger: number;
  bag: string;
  found: string;
  quest_day: string;
  quests: string;
}

export interface Pos {
  x: number;
  y: number;
  /** inside this building (interior id), if any */
  b: string | null;
  /** on this floor (inside) */
  f?: number;
}

export type Field = 'name' | 'persona' | 'intro';
const FIELDS: Field[] = ['name', 'persona', 'intro'];
export const CANTEENS = ['canteen1', 'canteen2'];
const PHOTO_MAX = 700 * 1024;
const HOT_CELL = 4;
const HOT_HALF_LIFE = 7 * 86400_000;

/** What happened at an animal, for the player who did it and the people around. */
export interface PetResult {
  ok: boolean;
  text: string;
  rep: number;
  /** first time with this one: it goes into the player's 图鉴 */
  unlocked: boolean;
  aff: number;
}

export class Game {
  readonly canteens: Canteens;
  readonly inventory: BagInventory;
  readonly invitations: Invitations;
  /** accounts online now → when their hunger was last brought up to date */
  private readonly live = new Map<number, number>();
  private readonly activeAt = new Map<number, number>();
  private readonly cache = new Map<number, AnimalRec>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly meta: CampusMeta,
    private readonly photoDir: string,
    seedResidents = false,
    private readonly studentRoster = new StudentRoster(),
  ) {
    mkdirSync(photoDir, { recursive: true });
    this.schema();
    this.inventory = new BagInventory(db);
    this.invitations = new Invitations(db, this);
    this.canteens = new Canteens(db);
    // Fixtures are opt-in for isolated tests; production starts with player registrations only.
    if (seedResidents) this.seed();
    this.reload();
  }

  // ---------------------------------------------------------------------------------------------- schema

  private schema() {
    const cols = new Set((this.db.prepare('pragma table_info(accounts)').all() as { name: string }[]).map((c) => c.name));
    const add = (c: string, def: string) => { if (!cols.has(c)) this.db.exec(`alter table accounts add column ${c} ${def}`); };
    add('role', "text not null default 'player'");
    add('rep', 'integer not null default 0');
    add('credit', `integer not null default ${CREDIT.start}`);
    add('rep_day', "text not null default ''");
    add('rep_today', 'integer not null default 0');
    add('login_day', "text not null default ''");
    add('active_day', "text not null default ''");
    add('active_sec', 'integer not null default 0');
    if (!cols.has('lifetime_online_sec')) {
      add('lifetime_online_sec', 'real not null default 0');
      this.db.exec('update accounts set lifetime_online_sec=max(0,active_sec)');
    }
    add('credit_day', "text not null default ''");
    add('coins', `integer not null default ${COINS.start}`);
    add('hunger', `real not null default ${HUNGER.start}`);
    add('bag', "text not null default '{}'");
    add('inventory_order', "text not null default '[]'");
    add('found', "text not null default '{}'");
    add('quest_day', "text not null default ''");
    add('quests', "text not null default '[]'");
    add('exploration', "text not null default '{}'");
    add('quest_total', 'integer not null default 0');
    const fb = new Set((this.db.prepare('pragma table_info(feedback)').all() as { name: string }[]).map((c) => c.name));
    if (!fb.has('acct')) this.db.exec('alter table feedback add column acct integer');
    this.db.exec(`
      create table if not exists rep_log (id integer primary key, acct integer not null, at integer not null, delta integer not null, kind text not null, reason text not null default '');
      create table if not exists once_day (acct integer not null, key text not null, day text not null, primary key (acct, key, day));
      create table if not exists students (id integer primary key, acct integer not null, real_name text not null, sid text not null, school text not null default '',
        at integer not null, status text not null default 'pending', note text not null default '', reviewed integer);
      create table if not exists ratings (id integer primary key, acct integer not null, name text not null, place text not null, stars integer not null,
        text text not null default '', at integer not null, day text not null, hidden integer not null default 0);
      create table if not exists animals (id integer primary key, species text not null, coat text not null, collar text not null, zone text not null,
        hx real not null, hy real not null, by_acct integer not null, by_name text not null, at integer not null, hidden integer not null default 0,
        merged_into integer, pets integer not null default 0, move text not null, prev text, name text not null, persona text not null,
        intro text not null default '', cover integer not null default 0, hot_at integer not null default 0);
      create table if not exists proposals (id integer primary key, animal integer not null, field text not null, text text not null, acct integer not null,
        by_name text not null, at integer not null, hidden integer not null default 0);
      create table if not exists votes (acct integer not null, animal integer not null, field text not null, proposal integer not null, primary key (acct, animal, field));
      create table if not exists comments (id integer primary key, animal integer not null, acct integer not null, by_name text not null, text text not null,
        at integer not null, hidden integer not null default 0);
      create table if not exists photos (id integer primary key, animal integer not null, acct integer not null, by_name text not null, at integer not null,
        status text not null default 'pending', mime text not null, bytes integer not null);
      create table if not exists photo_likes (acct integer not null, photo integer not null, primary key (acct, photo));
      create table if not exists reports (id integer primary key, acct integer not null, by_name text not null, animal integer not null, kind text not null,
        dup_of integer, text text not null default '', at integer not null, status text not null default 'pending', reviewed integer);
      create table if not exists bonds (acct integer not null, animal integer not null, aff integer not null default 0, n integer not null default 0,
        first integer not null, last integer not null, day text not null default '', day_aff integer not null default 0, primary key (acct, animal));
      create table if not exists animal_hits (animal integer not null, x real not null, y real not null, at integer not null);
      create table if not exists relations (a integer not null, b integer not null, kind text not null, at integer not null, primary key (a, b));
      create index if not exists hits_animal on animal_hits (animal, at);
      create index if not exists props_animal on proposals (animal, field);
      create table if not exists wonder_tickets (acct integer primary key, issued integer not null, used integer);
      create table if not exists daily_completions (acct integer not null, day text not null, key text not null, title text not null,
        at integer not null, primary key(acct,day,key));
      create table if not exists campus_work_rewards (acct integer not null, key text not null, day text not null,
        source text not null, items text not null, at integer not null, primary key(acct,key));
      create index if not exists campus_work_rewards_day on campus_work_rewards(acct,day);
    `);
    // Preserve already completed errands when the shared errands/procurement budget is introduced.
    for(const r of this.db.prepare('select id,quest_day,quests from accounts where quest_day<>?').all('') as {id:number;quest_day:string;quests:string}[]){
      let list:Quest[]=[];try{list=JSON.parse(r.quests);}catch{continue;}
      for(const q of list)if(q.step===3)this.db.prepare('insert or ignore into daily_completions(acct,day,key,title,at) values(?,?,?,?,?)')
        .run(r.id,r.quest_day,`errand:${r.quest_day}:${q.slot}`,QUEST_BY_ID[q.tpl]?.title??'校园委托',Date.now());
    }
    if (!cols.has('quest_total')) {
      for (const row of this.db.prepare('select id, quests, quest_day from accounts').all() as { id: number; quests: string; quest_day: string }[]) {
        const logs = this.db.prepare("select at from rep_log where acct = ? and kind = 'quest'").all(row.id) as { at: number }[];
        let today = 0;
        try { today = (JSON.parse(row.quests) as Quest[]).filter(q => q.step === 3).length; } catch { /* keep recoverable history */ }
        const loggedToday = logs.filter(l => day(l.at) === row.quest_day).length;
        this.db.prepare('update accounts set quest_total = ? where id = ?').run(logs.length + Math.max(0, today - loggedToday), row.id);
      }
    }
  }

  /** The 8 residents on a fresh server, registered by 救助站 (account 0). */
  private seed() {
    if ((this.db.prepare('select count(*) n from animals').get() as { n: number }).n > 0) return;
    const at = Date.UTC(2026, 10, 3);
    for (const r of RESIDENTS) {
      const z = ZONE_BY_ID[r.zone];
      const move: Move = { p: r.persona, hot: [], from: 0 };
      this.db.prepare(`insert into animals (id, species, coat, collar, zone, hx, hy, by_acct, by_name, at, move, name, persona, intro)
        values (?, ?, ?, ?, ?, ?, ?, 0, '救助站', ?, ?, ?, ?, ?)`).run(r.id, r.species, r.coat, r.collar, r.zone, z.x, z.y, at, JSON.stringify(move), r.name, r.persona, r.intro);
      for (const f of FIELDS) {
        this.db.prepare("insert into proposals (animal, field, text, acct, by_name, at) values (?, ?, ?, 0, '救助站', ?)").run(r.id, f, r[f], at);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- accounts

  private row(id: number): Row | null {
    return (this.db.prepare(`select id, name, role, rep, credit, rep_day, rep_today, login_day, active_day, active_sec, credit_day, coins, hunger,
      bag, found, quest_day, quests from accounts where id = ?`).get(id) as Row | undefined) ?? null;
  }

  role(id: number): Role {
    return this.row(id)?.role ?? 'guest';
  }

  /** The name-card bits for a player (role, rank, a heart when they have a lover). */
  card(id: number): { role: Role; rank: string; love?: 1 } {
    const r = this.row(id);
    if (!r) return { role: 'player', rank: rankOf(0).name };
    // a title earned in the semester (七不思议, the ceremony) shows instead of the reputation rank
    return { role: r.role, rank: this.semOf(id).title ?? rankOf(r.rep).name, ...(this.lover(id) ? { love: 1 as const } : {}) };
  }

  /** null = allowed, else the reason (shown to the player). */
  gate(id: number, g: GateId): string | null {
    const r = this.row(id);
    // 禁言 (后台) also stops what others read: ratings, proposals, comments
    if (r && (g === 'rate' || g === 'propose')) {
      const m = this.db.prepare('select muted_until from accounts where id = ?').get(id) as { muted_until?: number } | undefined;
      if ((m?.muted_until ?? 0) > Date.now()) return '你被管理员禁言了，暂时不能发表内容';
    }
    return gateShort(g, r ? { role: r.role, rep: r.rep, credit: r.credit } : null);
  }

  /** Once per account per day per key (first talk to an NPC, first pet of an animal …): true the first time. */
  once(acct: number, key: string): boolean {
    return Number(this.db.prepare('insert or ignore into once_day (acct, key, day) values (?, ?, ?)').run(acct, key, day()).changes) > 0;
  }

  /** Reputation (capped per day unless `capped` is false); returns what was actually given. */
  addRep(acct: number, n: number, kind: string, reason = '', capped = true): number {
    const r = this.row(acct);
    if (!r || !n) return 0;
    const d = day();
    const today = r.rep_day === d ? r.rep_today : 0;
    const give = capped && n > 0 ? Math.max(0, Math.min(n, REP.cap - today)) : n;
    if (!give) return 0;
    this.db.prepare('update accounts set rep = max(0, rep + ?), rep_day = ?, rep_today = ? where id = ?').run(give, d, capped ? today + give : today, acct);
    this.db.prepare('insert into rep_log (acct, at, delta, kind, reason) values (?, ?, ?, ?, ?)').run(acct, Date.now(), give, kind, reason);
    return give;
  }

  addCredit(acct: number, n: number, kind: string, reason = ''): number {
    const r = this.row(acct);
    if (!r) return 0;
    const v = Math.max(0, Math.min(CREDIT.max, r.credit + n));
    if (v === r.credit) return 0;
    this.db.prepare('update accounts set credit = ? where id = ?').run(v, acct);
    this.db.prepare('insert into rep_log (acct, at, delta, kind, reason) values (?, ?, ?, ?, ?)').run(acct, Date.now(), 0, `credit:${kind}`, `${v - r.credit} ${reason}`);
    return v - r.credit;
  }

  /** Logged in (on the game connection): the daily bonus, and hunger starts running. Returns the toasts. */
  online(acct: number): string[] {
    if (!this.live.has(acct)) {
      this.live.set(acct, Date.now());
      this.activeAt.set(acct, Date.now());
    }
    const r = this.row(acct);
    if (!r) return [];
    const out: string[] = [];
    const d = day();
    if (r.login_day !== d) {
      this.db.prepare('update accounts set login_day = ?, coins = coins + ? where id = ?').run(d, COINS.login, acct);
      const g = this.addRep(acct, REP.login, 'login', '每日登录');
      out.push(`今天第一次来 · 声望 +${g} · 校园币 +${COINS.login}`);
    }
    return out;
  }

  offline(acct: number) {
    this.active(acct);
    this.activeAt.delete(acct);
    this.setHunger(acct, this.hunger(acct));
    this.live.delete(acct);
  }

  /** A minute (or so) of being online; returns true when it earned today's credit point. */
  active(acct: number, sec?: number): boolean {
    const r = this.row(acct);
    if (!r) return false;
    const now = Date.now(), previous = this.activeAt.get(acct);
    if (sec === undefined && previous === undefined) return false;
    const elapsed = sec ?? Math.max(0, (now - previous!) / 1000);
    if (!Number.isFinite(elapsed) || elapsed < 0) return false;

    const d = day();
    const total = (r.active_day === d ? r.active_sec : 0) + elapsed;
    this.db.prepare('update accounts set active_day = ?, active_sec = ?, lifetime_online_sec=lifetime_online_sec+? where id = ?').run(d, total, elapsed, acct);
    if (previous !== undefined) this.activeAt.set(acct, now);
    if (total >= CREDIT.activeSec && r.credit_day !== d) {
      this.db.prepare('update accounts set credit_day = ? where id = ?').run(d, acct);
      return this.addCredit(acct, 1, 'active', '活跃日') > 0;
    }
    return false;
  }

  /** Account-wide connected time; settling never counts intervals when no socket was online. */
  playedSeconds(acct: number): number {
    this.active(acct);
    return Number(this.db.prepare('select lifetime_online_sec from accounts where id=?').get(acct)?.lifetime_online_sec ?? 0);
  }

  hunger(acct: number): number {
    const r = this.row(acct);
    if (!r) return HUNGER.start;
    const since = this.live.get(acct);
    return since ? Math.max(0, r.hunger - ((Date.now() - since) / 1000) * HUNGER.perSec) : r.hunger;
  }

  private setHunger(acct: number, v: number) {
    this.db.prepare('update accounts set hunger = ? where id = ?').run(Math.max(0, Math.min(HUNGER.max, v)), acct);
    if (this.live.has(acct)) this.live.set(acct, Date.now());
  }

  // ---------------------------------------------------------------------------------------------- bag

  private bag(r: Row): Record<string, number> {
    try { return JSON.parse(r.bag); } catch { return {}; }
  }

  /** Display order includes zero-stock items so a restock returns to the user's chosen slot. */
  inventoryOrder(acct:number):(string|null)[]{
    return this.inventory.state(acct).slots.map(s=>s?.item??null);
  }
  private inventoryOrderItem(id:unknown):id is string{
    return typeof id==='string'&&(Object.hasOwn(ITEM_BY_ID,id)||['farm_tool_hoe','farm_tool_water','farm_tool_harvest','farm_tool_axe','farm_tool_pickaxe','farm_tool_scythe'].includes(id));
  }
  private inventorySlots(items:unknown[]):(string|null)[]{
    const seen=new Set<string>();
    return items.map(id=>{
      if(!this.inventoryOrderItem(id)||seen.has(id))return null;
      seen.add(id);return id;
    });
  }
  /** Save layout only. No item is created, removed, equipped or purchased by this endpoint. */
  setInventoryOrder(acct:number,items:unknown):string|null{
    if(!Number.isSafeInteger(acct)||acct<=0||!this.db.prepare('select 1 from accounts where id=? and banned_until<=?').get(acct,Date.now()))return '请先登录有效账号';
    if(this.db.prepare('select inventory_version from accounts where id=?').get(acct)?.inventory_version===1)return '背包已升级为独立物品栈，请刷新页面后再排列';
    if(!Array.isArray(items)||items.length>256)return '背包排序最多包含256个物品';
    if(items.some(id=>id!==null&&!this.inventoryOrderItem(id)))return '背包排序包含无效物品';
    this.db.prepare('update accounts set inventory_order=? where id=?').run(JSON.stringify(this.inventorySlots(items)),acct);
    return null;
  }

  give(acct: number, item: string, n = 1) {
    const r = this.row(acct);
    if (!r || !ITEM_BY_ID[item] || !Number.isSafeInteger(n) || n <= 0) return;
    inventoryTransaction(this.db,()=>{
      if(!this.inventory.change(acct,item,n))throw Error('Inventory grant rejected');
      const found = JSON.parse(r.found || '{}') as Record<string, number>;
      found[item] ??= Date.now();
      this.db.prepare('update accounts set found = ? where id = ?').run(JSON.stringify(found), acct);
    });
  }

  take(acct: number, item: string, n = 1): boolean {
    if (!this.row(acct)||!Number.isSafeInteger(n)||n<=0) return false;
    return this.inventory.change(acct,item,-n);
  }

  has(acct: number, item: string): boolean {
    const r = this.row(acct);
    return !!r && (this.bag(r)[item] ?? 0) > 0;
  }

  // 第九批: the semester layer (semester.ts) works through these
  count(acct: number, item: string): number {
    const r = this.row(acct);
    return r ? this.bag(r)[item] ?? 0 : 0;
  }

  /** ever had it (物品图鉴) */
  found(acct: number, item: string): boolean {
    const r = this.row(acct);
    try { return !!r && !!JSON.parse(r.found || '{}')[item]; } catch { return false; }
  }

  /** pay n coins if there are enough */
  spend(acct: number, n: number): boolean {
    return Number(this.db.prepare('update accounts set coins = coins - ? where id = ? and coins >= ?').run(n, acct, n).changes) > 0;
  }

  addCoins(acct: number, n: number) {
    this.db.prepare('update accounts set coins = coins + ? where id = ?').run(Math.max(0, Math.floor(n)), acct);
  }

  /** affection with all the campus animals together */
  bondSum(acct: number): number {
    return (this.db.prepare('select coalesce(sum(aff), 0) n from bonds where acct = ?').get(acct) as { n: number }).n;
  }

  /** the semester's part of SelfState (set by main.ts) */
  semOf: (acct: number) => SemState = () => ({ xp: { int: 0, fit: 0, cha: 0, cra: 0 }, credits: 0, today: emptyToday(day()), myst: {}, buffs: {}, title: null, graduated: false });
  fishingOf: (acct: number) => FishingStats = () => emptyFishingStats();
  farmOrdersOf: (acct:number) => FarmOrderState | undefined = () => undefined;
  canteenShiftOf: (acct:number) => import('@cziu/shared').CanteenShiftState | undefined = () => undefined;
  farmCookOf: (acct:number) => import('@cziu/shared').FarmCookState | undefined = () => undefined;
  activeFarmTasks: (acct:number) => number = () => 0;

  dailyCompleted(acct:number,now=Date.now()):number {
    return (this.db.prepare('select count(*) n from daily_completions where acct=? and day=?').get(acct,day(now)) as {n:number}).n;
  }
  activeDailyTasks(acct:number):number { return this.quests(acct).filter(q=>q.step===1||q.step===2).length; }
  /** Atomic slot claim; caller includes materials and rewards in its surrounding transaction. */
  claimDailyCompletion(acct:number,key:string,title:string,now=Date.now()):boolean {
    const d=day(now);
    return Number(this.db.prepare(`insert or ignore into daily_completions(acct,day,key,title,at)
      select ?,?,?,?,? where (select count(*) from daily_completions where acct=? and day=?) < ?`)
      .run(acct,d,key,title,now,acct,d,QUESTS_PER_DAY).changes)>0;
  }
  private campusRewardContext(acct:number,now=Date.now()):CampusRewardContext {
    const exists=this.db.prepare("select 1 from sqlite_master where type='table' and name='farm_accounts'").get();
    const xp=exists?Number(this.db.prepare('select xp from farm_accounts where acct=?').get(acct)?.xp??0):0;
    return {account:acct,day:day(now),level:farmLevel(xp),season:farmCalendar(now).season};
  }

  /** Shared by every work entrance; receipt and inventory follow the caller's wage transaction. */
  grantWorkSupplies(acct:number,source:string,key:string,now=Date.now()):Record<string,number> {
    if(!['sf','lib','lab','kitchen'].includes(source)||!key||!this.row(acct))return {};
    return inventoryTransaction(this.db,()=>{
      if(this.db.prepare('select 1 from campus_work_rewards where acct=? and key=?').get(acct,key))return {};
      const context=this.campusRewardContext(acct,now);
      const used=Number(this.db.prepare("select count(*) n from campus_work_rewards where acct=? and day=? and items<>'{}'").get(acct,context.day)!.n);
      const items=used<CAMPUS_WORK_SUPPLIES_PER_DAY?campusWorkReward(context,source,key).items:{};
      this.db.prepare('insert into campus_work_rewards(acct,key,day,source,items,at) values(?,?,?,?,?,?)').run(acct,key,context.day,source,JSON.stringify(items),now);
      for(const[item,n]of Object.entries(items))this.give(acct,item,n);
      return items;
    });
  }

  recordQuestTotal(acct:number){this.db.prepare('update accounts set quest_total=quest_total+1 where id=?').run(acct);}

  /** Eat something: fills hunger. */
  use(acct: number, item: string): string {
    const d = ITEM_BY_ID[item];
    if (!d?.food) return '这个不能吃';
    if (!this.take(acct, item)) return '包里没有了';
    const h = Math.min(HUNGER.max, this.hunger(acct) + d.food);
    this.setHunger(acct, h);
    return `吃了${d.name}，饱腹度 ${Math.round(h)}`;
  }

  /** At a place: the player stands within PLACE_NEAR of it (or inside its building). */
  at(pos: Pos, place: string): boolean {
    return pos.b === place || placeDist(this.meta, place, pos.x, pos.y) <= PLACE_NEAR;
  }

  buy(acct: number, shop: string, item: string, n: number, pos: Pos): string | null {
    const s = SHOPS[shop], d = ITEM_BY_ID[item];
    if (!s || !d || !s.items.includes(item) || !d.price) return '这里不卖这个';
    if (CANTEENS.includes(shop) && pos.b === shop && (pos.f ?? 0) >= 2) return '食堂只在一、二楼售餐，请到一、二楼打饭';
    if (!s.place.some((pl) => this.at(pos, pl))) return `要到${s.name}那里才能买`;
    n = Math.max(1, Math.min(10, Math.floor(n) || 1));
    const r = this.row(acct)!;
    if (r.coins < d.price * n) return `校园币不够（要 ${d.price * n}，有 ${r.coins}）`;
    this.db.prepare('update accounts set coins = coins - ? where id = ?').run(d.price * n, acct);
    this.give(acct, item, n);
    return null;
  }

  // ---------------------------------------------------------------------------------------------- errands

  /** Today's errands (three new offers each day). */
  quests(acct: number): Quest[] {
    const r = this.row(acct);
    if (!r) return [];
    const d = day();
    if (r.quest_day === d) return JSON.parse(r.quests) as Quest[];
    // yesterday's unfinished errand items go back
    for (const q of JSON.parse(r.quests || '[]') as Quest[]) if (q.step === 2) this.take(acct, QUEST_BY_ID[q.tpl]?.item ?? '', 1);
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const tpls = [...QUESTS].sort(() => Math.random() - 0.5).slice(0, QUESTS_PER_DAY);
    const rewardContext=this.campusRewardContext(acct);
    const list: Quest[] = tpls.map((t, slot) => {
      const from = pick(t.from);
      let to = pick(t.to);
      for (let k = 0; k < 5 && to === from; k++) to = pick(t.to);
      return { slot, tpl: t.id, from, to, step: 0, coins: t.coins[0] + Math.floor(Math.random() * (t.coins[1] - t.coins[0] + 1)), gift: null, rewards: campusQuestReward(rewardContext,slot).items };
    });
    this.db.prepare('update accounts set quest_day = ?, quests = ? where id = ?').run(d, JSON.stringify(list), acct);
    return list;
  }

  private saveQuests(acct: number, list: Quest[]) {
    this.db.prepare('update accounts set quests = ? where id = ?').run(JSON.stringify(list), acct);
  }

  /** take / act (pick up or hand in where you stand) / drop. Returns a message; `done` with the rewards. */
  quest(acct: number, op: 'take' | 'act' | 'drop', slot: number, pos: Pos): { text: string; done?: { coins: number; gift: string | null; rewards?: Record<string,number>; rep: number } } {
    const list = this.quests(acct);
    const q = list.find((x) => x.slot === slot);
    if (!q) return { text: '没有这个委托' };
    const t = QUEST_BY_ID[q.tpl];
    const item = ITEM_BY_ID[t.item];
    const name = (id: string) => this.meta.labels.find((l) => l.id === id)?.name ?? id;
    if (op === 'take') {
      if (q.step !== 0) return { text: '已经接过了' };
      if (list.filter((x) => x.step === 1 || x.step === 2).length + this.activeFarmTasks(acct) >= 3) return { text: '手上的委托和采购单已有3份，先完成或取消一个' };
      q.step = 1;
      this.saveQuests(acct, list);
      return { text: `接了「${t.title}」：先去${name(q.from)}取${item.name}` };
    }
    if (op === 'drop') {
      if (q.step === 2) this.take(acct, t.item, 1);
      if (q.step === 1 || q.step === 2) q.step = 0;
      this.saveQuests(acct, list);
      return { text: `放弃了「${t.title}」，想做的话还能再接` };
    }
    if (q.step === 1) {
      if (!this.at(pos, q.from)) return { text: `${item.name}在${name(q.from)}，走到那儿再取` };
      q.step = 2;
      this.give(acct, t.item, 1);
      this.saveQuests(acct, list);
      return { text: `取到${item.name}，送去${name(q.to)}` };
    }
    if (q.step === 2) {
      if (!this.at(pos, q.to)) return { text: `要送到${name(q.to)}` };
      if(!this.has(acct,t.item))return {text:`${item.name}不在包里了`};
      this.db.exec('begin immediate');
      try{
        if(!this.claimDailyCompletion(acct,`errand:${day()}:${q.slot}`,t.title)){this.db.exec('rollback');return {text:'今天的委托与食堂采购已完成3份，明天再来；本次没有扣物品'};}
        if(!this.take(acct,t.item,1))throw new Error('Errand item changed');
        q.step=3;this.saveQuests(acct,list);this.recordQuestTotal(acct);this.addCoins(acct,q.coins);
        for(const[id,n]of Object.entries(questRewardItems(q)))this.give(acct,id,n);
        const rep=this.addRep(acct,REP.quest,'quest',t.title);this.db.exec('commit');
        return {text:`「${t.title}」完成！`,done:{coins:q.coins,gift:q.gift,rewards:q.rewards,rep}};
      }catch(error){this.db.exec('rollback');throw error;}
    }
    return { text: q.step === 3 ? '这个已经完成了' : '先接下这个委托' };
  }

  // ---------------------------------------------------------------------------------------------- state

  state(acct: number): SelfState | null {
    if (!this.row(acct)) return null;
    const inventory=this.inventory.state(acct),r=this.row(acct)!;
    const bonds: Record<number, number> = {};
    for (const b of this.db.prepare('select animal, aff from bonds where acct = ?').all(acct) as { animal: number; aff: number }[]) bonds[b.animal] = b.aff;
    const ad = this.db.prepare('select count(*) n, max(at) last from animals where by_acct = ? and hidden = 0').get(acct) as { n: number; last: number | null };
    const today = r.rep_day === day() ? r.rep_today : 0;
    return {
      acct, role: r.role, pending: !!this.db.prepare("select 1 from students where acct = ? and status = 'pending'").get(acct),
      rep: r.rep, repToday: today, credit: r.credit, coins: r.coins, hunger: Math.round(this.hunger(acct) * 10) / 10,
      bag: this.bag(r), inventory, inventoryOrder:inventory.slots.map(s=>s?.item??null), found: JSON.parse(r.found || '{}'), quests: this.quests(acct), bonds,
      questTotal: this.questTotal(acct), exploration: this.exploration(acct), fishing: this.fishingOf(acct), farmOrders:this.farmOrdersOf(acct), canteenShift:this.canteenShiftOf(acct), farmCook:this.farmCookOf(acct),
      rels: this.rels(acct).map((x) => ({ ...x, id: 0, line: 0 })), adopted: { n: ad.n, last: ad.last ?? 0 }, sem: this.semOf(acct),
    };
  }

  // ---------------------------------------------------------------------------------------------- students

  questTotal(acct: number): number {
    return (this.db.prepare('select quest_total from accounts where id = ?').get(acct) as { quest_total: number } | undefined)?.quest_total ?? 0;
  }

  exploration(acct: number): ExploreProgress {
    const row = this.db.prepare('select exploration from accounts where id = ?').get(acct) as { exploration: string } | undefined;
    try { return { ...EMPTY_EXPLORATION(), ...JSON.parse(row?.exploration ?? '{}') }; } catch { return EMPTY_EXPLORATION(); }
  }

  /** Preserve the existing browser exploration records on the signed-in account, as passport sync does. */
  syncExploration(acct: number, input: unknown, npcs: ReadonlyMap<number, string>) {
    if (!input || typeof input !== 'object') return;
    const p = input as Partial<ExploreProgress>, out = this.exploration(acct);
    const keys: ExploreStat[] = ['walkM', 'rideM', 'rides', 'benchSits', 'laps', 'lapBest', 'skipBest', 'skips', 'photos', 'chats', 'notices', 'night', 'rain', 'snow', 'visits', 'teleports'];
    for (const k of keys) {
      const n = p.v?.[k];
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e9 || (k === 'lapBest' && n < 55_000)) continue;
      out.v[k] = k === 'lapBest' ? Math.min(out.v[k] || Infinity, n) : Math.max(out.v[k] ?? 0, n);
    }
    for (const id of this.meta.labels.map(l => l.id)) {
      const n = p.seen?.[id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= Date.now() + 60000) out.seen[id] = Math.min(out.seen[id] || Infinity, n);
    }
    for (const [id, value] of Object.entries(p.met ?? {}).slice(0, 5000)) {
      const name = npcs.get(Number(id));
      if (name !== undefined && typeof value === 'string') out.met[id] = name;
    }
    this.db.prepare('update accounts set exploration = ? where id = ?').run(JSON.stringify(out), acct);
  }

  wonderAccess(acct: number): WonderAccess {
    const row = this.db.prepare('select stamps, coins from accounts where id = ?').get(acct) as { stamps: string; coins: number } | undefined;
    let stamps: Record<string, number> = {};
    try { stamps = JSON.parse(row?.stamps ?? '{}'); } catch { /* no valid stamps */ }
    const count = PASSPORT_STAMPS.filter(id => Number.isFinite(stamps[id]) && stamps[id] > 0).length;
    const places = this.meta.labels.filter(l => l.kind !== 'utility' && ARCHIVE_CATEGORIES.includes(l.category)).map(l => l.id);
    const got = achievements(this.exploration(acct), count, PASSPORT_STAMPS.length, places).filter(a => a.done).length;
    const ticket = this.db.prepare('select used from wonder_tickets where acct = ?').get(acct) as { used: number | null } | undefined;
    return { unlocked: !!ticket?.used, ticketOwned: this.count(acct, WONDER_TICKET) > 0, stamps: count, stampTotal: PASSPORT_STAMPS.length,
      achievements: got, achievementNeed: WONDER_TICKET_REQUIREMENTS.achievements, errands: this.questTotal(acct), errandNeed: WONDER_TICKET_REQUIREMENTS.errands,
      coins: row?.coins ?? 0, price: WONDER_TICKET_REQUIREMENTS.price };
  }

  claimWonderTicket(acct: number): string | null {
    this.db.exec('begin immediate');
    try {
      const a = this.wonderAccess(acct);
      const why = a.unlocked ? '你已永久开放七不思议，无需再次领票' : a.ticketOwned ? '门票已在背包中，请点击使用' :
        a.stamps < a.stampTotal ? '请先集齐所有护照印章' : a.achievements < a.achievementNeed ? '请先完成 10 个成就' :
        a.errands < a.errandNeed ? '请先累计完成 9 个每日委托' : a.coins < a.price ? `需要 ${a.price} 校园币` : null;
      if (why) { this.db.exec('rollback'); return why; }
      if (!this.spend(acct, a.price)) { this.db.exec('rollback'); return '校园币不足'; }
      this.give(acct, WONDER_TICKET, 1);
      this.db.prepare('insert into wonder_tickets (acct, issued) values (?, ?) on conflict(acct) do nothing').run(acct, Date.now());
      this.db.exec('commit');
      return null;
    } catch (e) { this.db.exec('rollback'); throw e; }
  }

  useWonderTicket(acct: number): string | null {
    this.db.exec('begin immediate');
    try {
      if (this.wonderAccess(acct).unlocked) { this.db.exec('rollback'); return '七不思议已永久开放，可在任务栏继续'; }
      if (!this.take(acct, WONDER_TICKET, 1)) { this.db.exec('rollback'); return '背包里没有七不思议门票'; }
      this.db.prepare('insert into wonder_tickets (acct, issued, used) values (?, ?, ?) on conflict(acct) do update set used = excluded.used').run(acct, Date.now(), Date.now());
      this.db.exec('commit');
      return null;
    } catch (e) { this.db.exec('rollback'); throw e; }
  }

  applyStudent(acct: number, realName: string, sid: string, school: string): string | null {
    if (this.role(acct) === 'student') return '你已经是认证的本校学生了';
    if (!/^[一-龥·A-Za-z ]{2,20}$/.test(realName)) return '姓名填 2–20 个汉字或字母';
    if (!/^[A-Za-z0-9]{6,20}$/.test(sid)) return '学号填 6–20 位字母或数字';
    if (this.db.prepare("select 1 from students where acct = ? and status = 'pending'").get(acct)) return '已经提交过了，等管理员审核';
    this.db.prepare('insert into students (acct, real_name, sid, school, at) values (?, ?, ?, ?, ?)').run(acct, realName, sid, school.slice(0, 30), Date.now());
    return null;
  }

  students(status = 'pending') {
    return this.db.prepare(`select s.id, s.acct, a.user, a.name, s.real_name, s.sid, s.school, s.at, s.status, s.note from students s
      join accounts a on a.id = s.acct where s.status = ? order by s.id desc limit 200`).all(status);
  }

  /** A mismatch is read-only until the player explicitly requests manual review. */
  verifyStudent(acct: number, realName: string, sid: string, school: string, manualReview = false): StudentVerificationResult | { error: string } {
    realName = normalizeStudentName(realName); sid = normalizeStudentId(sid);
    if (!validStudentName(realName)) return { error: '姓名填 2–20 个汉字或字母' };
    if (!validStudentId(sid)) return { error: '学号填 6–20 位字母或数字' };
    if (this.role(acct) === 'student') return { status: 'verified', message: '本校学生认证已通过' };
    if (this.db.prepare("select 1 from students where acct = ? and status = 'pending'").get(acct)) return { status: 'pending', message: '认证申请已提交，等待管理员审核' };
    const match = this.studentRoster.match(realName, sid);
    if (match !== 'matched' && !manualReview) {
      const messages: Record<StudentMismatchReason, string> = {
        name_mismatch: '姓名与该学号的名单记录不一致，请检查姓名和学号。',
        not_found: '当前学生名单中未找到这个学号，请检查是否填写正确。',
        ambiguous: '名单中的这个学号存在多条不同记录，需要管理员核对。',
        unavailable: '自动核验暂时不可用，可以稍后重试或提交管理员审核。',
      };
      return { status: 'mismatch', reason: match, message: messages[match] };
    }
    const verified = match === 'matched', now = Date.now();
    this.db.exec('begin immediate');
    try {
      this.db.prepare('insert into students (acct, real_name, sid, school, at, status, note, reviewed) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(acct, realName, sid, school.slice(0, 30), now, verified ? 'ok' : 'pending', verified ? '名单自动核验通过' : '玩家选择提交管理员审核', verified ? now : null);
      if (verified) this.db.prepare("update accounts set role = 'student' where id = ?").run(acct);
      this.db.exec('commit');
    } catch (error) { this.db.exec('rollback'); throw error; }
    return verified ? { status: 'verified', message: '姓名和学号核验通过，已认证为本校学生' }
      : { status: 'pending', message: '认证申请已提交，等待管理员审核' };
  }

  reviewStudent(id: number, ok: boolean, note: string): number | null {
    const s = this.db.prepare("select acct, status from students where id = ?").get(id) as { acct: number; status: string } | undefined;
    if (!s || s.status !== 'pending') return null;
    this.db.prepare('update students set status = ?, note = ?, reviewed = ? where id = ?').run(ok ? 'ok' : 'rejected', note, Date.now(), id);
    if (ok) this.db.prepare("update accounts set role = 'student' where id = ?").run(s.acct);
    return s.acct;
  }

  // ---------------------------------------------------------------------------------------------- ratings

  rate(acct: number, name: string, place: string, stars: number, text: string): string | null {
    if (!CANTEENS.includes(place)) return '这里不能评价';
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return '打 1–5 颗星';
    const g = this.gate(acct, 'rate');
    if (g) return g;
    if (!this.once(acct, `rate:${place}`)) return '每个食堂每天评价一次，明天再来';
    this.db.prepare('insert into ratings (acct, name, place, stars, text, at, day) values (?, ?, ?, ?, ?, ?, ?)').run(acct, name, place, stars, text, Date.now(), day());
    this.addRep(acct, REP.rate, 'rate', place);
    return null;
  }

  ratings(place: string, acct?: number) {
    const s = this.db.prepare('select avg(stars) avg, count(*) n from ratings where place = ? and hidden = 0').get(place) as { avg: number | null; n: number };
    const recent = this.db.prepare("select name, stars, text, at from ratings where place = ? and hidden = 0 and text != '' order by id desc limit 6").all(place);
    const mine = acct ? !!this.db.prepare('select 1 from once_day where acct = ? and key = ? and day = ?').get(acct, `rate:${place}`, day()) : false;
    return { place, avg: s.avg ? Math.round(s.avg * 10) / 10 : 0, n: s.n, recent, ratedToday: mine };
  }

  allRatings() {
    return this.db.prepare('select r.*, a.user from ratings r left join accounts a on a.id = r.acct order by r.id desc limit 300').all();
  }

  hideRating(id: number, hidden: boolean): boolean {
    return Number(this.db.prepare('update ratings set hidden = ? where id = ?').run(hidden ? 1 : 0, id).changes) > 0;
  }

  // ---------------------------------------------------------------------------------------------- animals

  private reload() {
    this.cache.clear();
    const rows = this.db.prepare('select * from animals where hidden = 0').all() as Record<string, unknown>[];
    for (const r of rows) this.cache.set(Number(r.id), this.rec(r));
  }

  private rec(r: Record<string, unknown>): AnimalRec {
    return {
      id: Number(r.id), species: r.species as Species, coat: String(r.coat), collar: String(r.collar), name: String(r.name), persona: r.persona as Persona,
      intro: String(r.intro), zone: String(r.zone), x: Number(r.hx), y: Number(r.hy), by: String(r.by_name), at: Number(r.at), pets: Number(r.pets),
      cover: Number(r.cover), move: JSON.parse(String(r.move)), ...(r.prev ? { prev: JSON.parse(String(r.prev)) } : {}),
    };
  }

  private refresh(id: number): AnimalRec | null {
    const r = this.db.prepare('select * from animals where id = ? and hidden = 0').get(id) as Record<string, unknown> | undefined;
    if (!r) { this.cache.delete(id); return null; }
    const a = this.rec(r);
    this.cache.set(id, a);
    return a;
  }

  animals(): AnimalRec[] {
    return [...this.cache.values()].sort((a, b) => a.id - b.id);
  }

  animal(id: number): AnimalRec | null {
    return this.cache.get(id) ?? null;
  }

  private nameUsed(name: string, except = 0): boolean {
    return [...this.cache.values()].some((a) => a.id !== except && a.name === name);
  }

  /** Register a new animal (at the station; the photo is required and goes to review). */
  adopt(acct: number, byName: string, b: { species: string; coat: string; collar: string; persona: string; zone: string; name: string; intro: string }, photo: Buffer | null, pos: Pos): AnimalRec | string {
    const g = this.gate(acct, 'adopt');
    if (g) return g;
    if (!this.at(pos, 'rescue_station')) return '要在小动物救助站登记';
    const coat = COAT_BY_ID[b.coat];
    if (!coat || coat.species !== b.species) return '毛色不对';
    if (!COLLARS.some((c) => c.id === b.collar)) return '项圈不对';
    if (!PERSONAS.some((p) => p.id === b.persona)) return '性格不对';
    const z = ZONE_BY_ID[b.zone];
    if (!z) return '选一个常出没的地方';
    if (!b.name) return '名字用不了（1–8 个字，不能有敏感词）';
    if (this.nameUsed(b.name)) return '已经有小动物叫这个名字了';
    if (!photo) return '要上传一张它的照片';
    const err = this.photoCheck(photo);
    if (err) return err;
    const mine = this.db.prepare('select count(*) n, max(at) last from animals where by_acct = ? and hidden = 0').get(acct) as { n: number; last: number | null };
    if (mine.n >= ADOPT.perAccount) return `每个账号最多登记 ${ADOPT.perAccount} 只`;
    if (mine.last && Date.now() - mine.last < ADOPT.perDays * 86400_000) return `每 ${ADOPT.perDays} 天只能登记 1 只，${Math.ceil((mine.last + ADOPT.perDays * 86400_000 - Date.now()) / 86400_000)} 天后再来`;
    const total = (this.db.prepare('select count(*) n from animals where by_acct > 0 and hidden = 0').get() as { n: number }).n;
    if (total >= ADOPT.total) return `全校登记的小动物已经有 ${ADOPT.total} 只了，等管理员整理后再开放`;
    const now = Date.now();
    const move: Move = { p: b.persona as Persona, hot: [], from: 0 };
    const id = Number(this.db.prepare(`insert into animals (species, coat, collar, zone, hx, hy, by_acct, by_name, at, move, name, persona, intro)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(b.species, b.coat, b.collar, b.zone, z.x, z.y, acct, byName, now, JSON.stringify(move), b.name, b.persona, b.intro).lastInsertRowid);
    for (const f of FIELDS) {
      const text = f === 'name' ? b.name : f === 'persona' ? b.persona : b.intro;
      if (!text) continue;
      const pid = Number(this.db.prepare('insert into proposals (animal, field, text, acct, by_name, at) values (?, ?, ?, ?, ?, ?)').run(id, f, text, acct, byName, now).lastInsertRowid);
      this.db.prepare('insert or replace into votes (acct, animal, field, proposal) values (?, ?, ?, ?)').run(acct, id, f, pid);
    }
    this.savePhoto(id, acct, byName, photo);
    this.bond(acct, id, 5);
    return this.refresh(id)!;
  }

  /** Affection: +aff (capped 15 a day per animal); returns whether this is the first time (图鉴 unlock). */
  private bond(acct: number, animal: number, aff: number): { first: boolean; aff: number } {
    const now = Date.now(), d = day();
    const b = this.db.prepare('select aff, day, day_aff from bonds where acct = ? and animal = ?').get(acct, animal) as { aff: number; day: string; day_aff: number } | undefined;
    if (!b) {
      this.db.prepare('insert into bonds (acct, animal, aff, n, first, last, day, day_aff) values (?, ?, ?, 1, ?, ?, ?, ?)').run(acct, animal, aff, now, now, d, aff);
      return { first: true, aff };
    }
    const used = b.day === d ? b.day_aff : 0;
    const give = Math.max(0, Math.min(aff, 15 - used));
    this.db.prepare('update bonds set aff = min(100, aff + ?), n = n + 1, last = ?, day = ?, day_aff = ? where acct = ? and animal = ?').run(give, now, d, used + give, acct, animal);
    return { first: false, aff: give };
  }

  /** An interaction; the server knows where the player is (pos), the animal must be within its range of it. */
  pet(acct: number, id: number, act: PetAct, item: string | undefined, pos: Pos): PetResult {
    const a = this.cache.get(id);
    const no = (text: string): PetResult => ({ ok: false, text, rep: 0, unlocked: false, aff: 0 });
    if (!a) return no('找不到它');
    const g = this.gate(acct, 'pet');
    if (g) return no(g);
    const R = Math.max(animalRange(a.move.p), a.prev ? animalRange(a.prev.p) : 0) + 6;
    if (pos.b || Math.hypot(pos.x - a.x, pos.y - a.y) > R) return no('离它太远了');
    const persona = a.move.p;
    let aff = 1, text = '';
    if (act === 'feed') {
      const it = item ? ITEM_BY_ID[item] : null;
      if (!it || it.feeds !== a.species) return no(a.species === 'cat' ? '猫咪要吃猫条、猫罐头或猫粮' : '狗狗要吃狗粮或磨牙棒');
      if (!this.take(acct, it.id)) return no(`包里没有${it.name}了`);
      aff = (it.aff ?? 2) + (persona === 'greedy' ? 2 : 0);
      text = `${a.name}吃得很香`;
    } else if (act === 'play') {
      const toy = a.species === 'cat' ? 'teaser' : 'ball';
      if (!this.has(acct, toy)) return no(a.species === 'cat' ? '要有逗猫棒才能逗它（救助站小卖部有）' : '要有网球才能和它玩（救助站小卖部有）');
      if (persona === 'sleepy' && Math.random() < 0.4) return { ...no(`${a.name}打了个哈欠，不想动`), ok: false };
      aff = persona === 'active' ? 4 : 2;
      text = a.species === 'cat' ? `${a.name}扑来扑去` : `${a.name}把球叼回来了`;
    } else if (act === 'pet') {
      if (persona === 'aloof' && Math.random() < 0.4) {
        const first = this.bond(acct, id, 0).first;
        return { ok: false, text: `${a.name}扭头走开了`, rep: 0, unlocked: first, aff: 0 };
      }
      if (persona === 'greedy' && Math.random() < 0.3) return { ...no(`${a.name}盯着你的口袋——是不是带吃的了？`) };
      aff = persona === 'friendly' ? 2 : 1;
      text = a.species === 'cat' ? `${a.name}呼噜呼噜` : `${a.name}摇着尾巴`;
    } else {
      aff = 0;
      text = `给${a.name}拍了张照`;
    }
    const b = this.bond(acct, id, aff);
    this.db.prepare('update animals set pets = pets + 1 where id = ?').run(id);
    a.pets++;
    this.db.prepare('insert into animal_hits (animal, x, y, at) values (?, ?, ?, ?)').run(id, pos.x, pos.y, Date.now());
    const rep = act !== 'photo' && this.once(acct, `pet:${id}`) ? this.addRep(acct, REP.pet, 'pet', a.name) : 0;
    if (act === 'feed' && a.zone === 'station' && !JSON.parse(this.row(acct)!.found || '{}').paw_sticker) {
      this.give(acct, 'paw_sticker', 1);
      text += '，志愿者送了你一张爪印贴纸';
    }
    return { ok: true, text, rep, unlocked: b.first, aff: b.aff };
  }

  /**
   * Interaction hot spots (every 30 min): hits binned into 4 m cells, weighted by a 7-day half-life; the top 4
   * (weight ≥ 1.5) pull the animal there. Returns the animals whose move changed.
   */
  hotspots(): AnimalRec[] {
    const now = Date.now();
    this.db.prepare('delete from animal_hits where at < ?').run(now - 30 * 86400_000);
    const out: AnimalRec[] = [];
    for (const a of this.cache.values()) {
      const last = (this.db.prepare('select max(at) t from animal_hits where animal = ?').get(a.id) as { t: number | null }).t ?? 0;
      const hotAt = (this.db.prepare('select hot_at from animals where id = ?').get(a.id) as { hot_at: number }).hot_at;
      if (last <= hotAt && a.move.hot.length === 0) continue;
      const bins = new Map<string, { x: number; y: number; w: number }>();
      for (const h of this.db.prepare('select x, y, at from animal_hits where animal = ?').all(a.id) as { x: number; y: number; at: number }[]) {
        const k = `${Math.floor(h.x / HOT_CELL)},${Math.floor(h.y / HOT_CELL)}`;
        const w = 0.5 ** ((now - h.at) / HOT_HALF_LIFE);
        const b = bins.get(k) ?? bins.set(k, { x: 0, y: 0, w: 0 }).get(k)!;
        b.x += h.x * w; b.y += h.y * w; b.w += w;
      }
      const hot = [...bins.values()].filter((b) => b.w >= 1.5).sort((p, q) => q.w - p.w).slice(0, 4)
        .map((b) => [Math.round((b.x / b.w) * 10) / 10, Math.round((b.y / b.w) * 10) / 10, Math.round(b.w * 10) / 10] as [number, number, number]);
      this.db.prepare('update animals set hot_at = ? where id = ?').run(now, a.id);
      if (JSON.stringify(hot) === JSON.stringify(a.move.hot)) continue;
      const rec = this.setMove(a.id, { p: a.move.p, hot, from: nextMoveBlock(now) });
      if (rec) out.push(rec);
    }
    return out;
  }

  private setMove(id: number, mv: Move): AnimalRec | null {
    const a = this.cache.get(id);
    if (!a) return null;
    this.db.prepare('update animals set move = ?, prev = ? where id = ?').run(JSON.stringify(mv), JSON.stringify(a.move), id);
    return this.refresh(id);
  }

  // ------------------------------------------------------------------------- proposals, votes, comments

  /** The most-liked proposal per field becomes the animal's name / persona / intro. */
  private winners(id: number): AnimalRec | null {
    const a = this.cache.get(id);
    if (!a) return null;
    const win: Partial<Record<Field, string>> = {};
    for (const f of FIELDS) {
      const r = this.db.prepare(`select p.text, count(v.acct) n from proposals p left join votes v on v.proposal = p.id
        where p.animal = ? and p.field = ? and p.hidden = 0 group by p.id order by n desc, p.id asc limit 1`).get(id, f) as { text: string } | undefined;
      if (r) win[f] = r.text;
    }
    const name = win.name && !this.nameUsed(win.name, id) ? win.name : a.name;
    const persona = (win.persona ?? a.persona) as Persona;
    this.db.prepare('update animals set name = ?, persona = ?, intro = ? where id = ?').run(name, persona, win.intro ?? a.intro, id);
    if (persona !== a.move.p) return this.setMove(id, { p: persona, hot: a.move.hot, from: nextMoveBlock(Date.now()) });
    return this.refresh(id);
  }

  propose(acct: number, byName: string, id: number, field: Field, text: string): { rec: AnimalRec | null; id: number } | string {
    const g = this.gate(acct, 'propose');
    if (g) return g;
    if (!this.cache.has(id)) return '找不到它';
    if (!FIELDS.includes(field)) return '不能提这个';
    if (!text) return field === 'name' ? '名字用不了（1–8 个字，不能有敏感词）' : '写点内容';
    if (field === 'persona' && !PERSONAS.some((p) => p.id === text)) return '从五种性格里选一个';
    if (field === 'name' && this.nameUsed(text, id)) return '别的小动物已经叫这个名字了';
    const dup = this.db.prepare('select id from proposals where animal = ? and field = ? and text = ? and hidden = 0').get(id, field, text) as { id: number } | undefined;
    if (dup) return '已经有人提过了，去给它点个赞吧';
    const n = (this.db.prepare('select count(*) n from proposals where animal = ? and field = ? and acct = ? and hidden = 0').get(id, field, acct) as { n: number }).n;
    if (n >= 2) return '每项最多提两个';
    const total = (this.db.prepare('select count(*) n from proposals where animal = ? and field = ? and hidden = 0').get(id, field) as { n: number }).n;
    if (total >= 30) return '提名已经很多了，给喜欢的点赞吧';
    const pid = Number(this.db.prepare('insert into proposals (animal, field, text, acct, by_name, at) values (?, ?, ?, ?, ?, ?)').run(id, field, text, acct, byName, Date.now()).lastInsertRowid);
    this.db.prepare('insert or replace into votes (acct, animal, field, proposal) values (?, ?, ?, ?)').run(acct, id, field, pid);
    return { rec: this.winners(id), id: pid };
  }

  /** One like per account per field; liking another moves it, liking the same one again takes it back. */
  vote(acct: number, id: number, proposal: number): AnimalRec | null | string {
    const g = this.gate(acct, 'vote');
    if (g) return g;
    const p = this.db.prepare('select field from proposals where id = ? and animal = ? and hidden = 0').get(proposal, id) as { field: Field } | undefined;
    if (!p) return '找不到这条提名';
    const cur = this.db.prepare('select proposal from votes where acct = ? and animal = ? and field = ?').get(acct, id, p.field) as { proposal: number } | undefined;
    if (cur?.proposal === proposal) this.db.prepare('delete from votes where acct = ? and animal = ? and field = ?').run(acct, id, p.field);
    else this.db.prepare('insert or replace into votes (acct, animal, field, proposal) values (?, ?, ?, ?)').run(acct, id, p.field, proposal);
    return this.winners(id);
  }

  comment(acct: number, byName: string, id: number, text: string): string | null {
    const g = this.gate(acct, 'propose');
    if (g) return g;
    if (!this.cache.has(id)) return '找不到它';
    if (!text) return '写点内容';
    const n = (this.db.prepare('select count(*) n from comments where animal = ? and acct = ? and at > ?').get(id, acct, Date.now() - 86400_000) as { n: number }).n;
    if (n >= 3) return '每只每天最多留言 3 条';
    this.db.prepare('insert into comments (animal, acct, by_name, text, at) values (?, ?, ?, ?, ?)').run(id, acct, byName, text, Date.now());
    return null;
  }

  /** Everything on an animal's page: proposals with likes, comments, photos, the viewer's own affection. */
  detail(id: number, acct = 0) {
    const a = this.cache.get(id);
    if (!a) return null;
    const props: Record<Field, { id: number; text: string; by: string; at: number; votes: number; mine: boolean }[]> = { name: [], persona: [], intro: [] };
    const rows = this.db.prepare(`select p.id, p.field, p.text, p.by_name, p.at, count(v.acct) n, max(v.acct = ?) mine from proposals p left join votes v on v.proposal = p.id
      where p.animal = ? and p.hidden = 0 group by p.id order by n desc, p.id asc`).all(acct, id) as { id: number; field: Field; text: string; by_name: string; at: number; n: number; mine: number | null }[];
    for (const r of rows) props[r.field]?.push({ id: r.id, text: r.text, by: r.by_name, at: r.at, votes: r.n, mine: !!r.mine });
    const comments = this.db.prepare('select id, by_name by, text, at from comments where animal = ? and hidden = 0 order by id desc limit 30').all(id);
    const photos = this.db.prepare(`select p.id, p.by_name by, p.at, p.status, p.acct = ? own, (select count(*) from photo_likes l where l.photo = p.id) likes,
      exists(select 1 from photo_likes l where l.photo = p.id and l.acct = ?) liked from photos p
      where p.animal = ? and (p.status = 'ok' or (p.acct = ? and p.status = 'pending')) order by likes desc, p.id desc limit 24`).all(acct, acct, id, acct);
    const bond = acct ? (this.db.prepare('select aff, n, first from bonds where acct = ? and animal = ?').get(acct, id) ?? null) : null;
    return { a, props, comments, photos, bond };
  }

  /** The bestiary for one account: animal id → affection and first meeting. */
  bestiary(acct: number) {
    return this.db.prepare('select animal, aff, n, first from bonds where acct = ?').all(acct);
  }

  // ---------------------------------------------------------------------------------------------- photos

  private photoCheck(buf: Buffer): string | null {
    if (buf.length > PHOTO_MAX) return '照片太大了（要小于 700 KB）';
    if (!this.mime(buf)) return '只能传 JPG / PNG / WebP 照片';
    return null;
  }

  private mime(b: Buffer): string | null {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
  }

  private savePhoto(animal: number, acct: number, byName: string, buf: Buffer): number {
    const id = Number(this.db.prepare('insert into photos (animal, acct, by_name, at, mime, bytes) values (?, ?, ?, ?, ?, ?)').run(animal, acct, byName, Date.now(), this.mime(buf)!, buf.length).lastInsertRowid);
    writeFileSync(join(this.photoDir, `${id}.img`), buf);
    return id;
  }

  addPhoto(acct: number, byName: string, animal: number, buf: Buffer): number | string {
    const g = this.gate(acct, 'propose');
    if (g) return g;
    if (!this.cache.has(animal)) return '找不到它';
    const err = this.photoCheck(buf);
    if (err) return err;
    const n = (this.db.prepare('select count(*) n from photos where acct = ? and at > ?').get(acct, Date.now() - 86400_000) as { n: number }).n;
    if (n >= 10) return '每天最多传 10 张';
    return this.savePhoto(animal, acct, byName, buf);
  }

  /** The file of a photo; public only once approved (the uploader and the admin see it before). */
  photo(id: number, acct = 0, admin = false): { mime: string; data: Buffer } | null {
    const p = this.db.prepare('select acct, status, mime from photos where id = ?').get(id) as { acct: number; status: string; mime: string } | undefined;
    if (!p || !(p.status === 'ok' || admin || (acct && p.acct === acct && p.status === 'pending'))) return null;
    const f = join(this.photoDir, `${id}.img`);
    return existsSync(f) ? { mime: p.mime, data: readFileSync(f) } : null;
  }

  likePhoto(acct: number, id: number, on: boolean): AnimalRec | null | string {
    const g = this.gate(acct, 'vote');
    if (g) return g;
    const p = this.db.prepare("select animal from photos where id = ? and status = 'ok'").get(id) as { animal: number } | undefined;
    if (!p) return '找不到这张照片';
    if (on) this.db.prepare('insert or ignore into photo_likes (acct, photo) values (?, ?)').run(acct, id);
    else this.db.prepare('delete from photo_likes where acct = ? and photo = ?').run(acct, id);
    return this.cover(p.animal);
  }

  /** Cover = the most-liked approved photo (newest on a tie). */
  private cover(animal: number): AnimalRec | null {
    const r = this.db.prepare(`select p.id from photos p where p.animal = ? and p.status = 'ok'
      order by (select count(*) from photo_likes l where l.photo = p.id) desc, p.id desc limit 1`).get(animal) as { id: number } | undefined;
    this.db.prepare('update animals set cover = ? where id = ?').run(r?.id ?? 0, animal);
    return this.refresh(animal);
  }

  photos(status: string) {
    return this.db.prepare(`select p.id, p.animal, a.name animal_name, p.acct, p.by_name, p.at, p.status, p.bytes from photos p
      left join animals a on a.id = p.animal where p.status = ? order by p.id desc limit 200`).all(status);
  }

  setPhoto(id: number, status: 'ok' | 'hidden' | 'pending'): AnimalRec | null {
    const p = this.db.prepare('select animal from photos where id = ?').get(id) as { animal: number } | undefined;
    if (!p) return null;
    this.db.prepare('update photos set status = ? where id = ?').run(status, id);
    // Hiding is reversible in the review UI. Access is checked by photo(); keep the file for reapproval.
    return this.cover(p.animal);
  }

  // ---------------------------------------------------------------------------------------------- reports

  report(acct: number, byName: string, animal: number, kind: string, dupOf: number | null, text: string): string | null {
    const g = this.gate(acct, 'report');
    if (g) return g;
    if (!this.cache.has(animal)) return '找不到它';
    if (!['dup', 'name', 'photo', 'other'].includes(kind)) return '选一个举报原因';
    if (kind === 'dup' && (!dupOf || dupOf === animal || !this.cache.has(dupOf))) return '选一下它和哪只是同一只';
    if (this.db.prepare("select 1 from reports where acct = ? and animal = ? and status = 'pending'").get(acct, animal)) return '你举报过它了，等管理员处理';
    this.db.prepare('insert into reports (acct, by_name, animal, kind, dup_of, text, at) values (?, ?, ?, ?, ?, ?, ?)').run(acct, byName, animal, kind, kind === 'dup' ? dupOf : null, text, Date.now());
    return null;
  }

  reports(status = 'pending') {
    return this.db.prepare(`select r.*, a.name animal_name, d.name dup_name from reports r left join animals a on a.id = r.animal
      left join animals d on d.id = r.dup_of where r.status = ? order by r.id desc limit 200`).all(status);
  }

  /** Accept / reject a report; an accepted duplicate is merged into the one it duplicates. Returns the ids removed. */
  review(id: number, ok: boolean): { gone: number[]; changed: AnimalRec[]; bonded: number[] } {
    const r = this.db.prepare('select * from reports where id = ?').get(id) as { animal: number; kind: string; dup_of: number | null; status: string } | undefined;
    const out = { gone: [] as number[], changed: [] as AnimalRec[], bonded: [] as number[] };
    if (!r || r.status !== 'pending') return out;
    this.db.prepare('update reports set status = ?, reviewed = ? where id = ?').run(ok ? 'ok' : 'rejected', Date.now(), id);
    if (!ok || r.kind !== 'dup' || !r.dup_of) return out;
    const dup = r.animal, keep = r.dup_of;
    if (!this.cache.has(dup) || !this.cache.has(keep)) return out;
    this.db.prepare('update photos set animal = ? where animal = ?').run(keep, dup);
    this.db.prepare('update comments set animal = ? where animal = ?').run(keep, dup);
    this.db.prepare('update animal_hits set animal = ? where animal = ?').run(keep, dup);
    const pets = (this.db.prepare('select pets from animals where id = ?').get(dup) as { pets: number }).pets;
    this.db.prepare('update animals set pets = pets + ? where id = ?').run(pets, keep);
    for (const b of this.db.prepare('select * from bonds where animal = ?').all(dup) as { acct: number; aff: number; n: number; first: number; last: number }[]) {
      this.db.prepare(`insert into bonds (acct, animal, aff, n, first, last) values (?, ?, ?, ?, ?, ?)
        on conflict(acct, animal) do update set aff = min(100, aff + excluded.aff), n = n + excluded.n, first = min(first, excluded.first), last = max(last, excluded.last)`)
        .run(b.acct, keep, b.aff, b.n, b.first, b.last);
      out.bonded.push(b.acct);
    }
    this.db.prepare('delete from bonds where animal = ?').run(dup);
    this.db.prepare('update animals set hidden = 1, merged_into = ? where id = ?').run(keep, dup);
    // other pending reports about the one now gone are moot
    this.db.prepare("update reports set status = 'ok', reviewed = ? where animal = ? and status = 'pending'").run(Date.now(), dup);
    this.cache.delete(dup);
    out.gone.push(dup);
    const k = this.cover(keep);
    if (k) out.changed.push(k);
    return out;
  }

  // ---------------------------------------------------------------------------------------------- admin

  adminAnimals() {
    return (this.db.prepare(`select a.id, a.species, a.coat, a.collar, a.zone, a.by_acct, a.by_name, a.at, a.hidden, a.merged_into, a.pets, a.name, a.persona, a.intro, a.cover,
      (select count(*) from photos p where p.animal = a.id and p.status = 'ok') photos, (select count(*) from photos p where p.animal = a.id and p.status = 'pending') pending,
      (select count(*) from comments c where c.animal = a.id and c.hidden = 0) comments, (select count(*) from bonds b where b.animal = a.id) fans
      from animals a order by a.id desc`).all() as Record<string, unknown>[])
      .map((r) => ({
        ...r, coatName: COAT_BY_ID[String(r.coat)]?.name ?? r.coat, collarName: COLLARS.find((c) => c.id === r.collar)?.name ?? r.collar,
        personaName: PERSONA_NAME[String(r.persona)] ?? r.persona, zoneName: ZONE_BY_ID[String(r.zone)]?.name ?? r.zone,
      }));
  }

  /** Take an animal down / bring it back / rename it; `fine` takes CREDIT.takedown from whoever registered it. */
  adminAnimal(id: number, patch: { hidden?: boolean; name?: string; fine?: boolean }): { rec: AnimalRec | null; gone: boolean; by: number } | null {
    const r = this.db.prepare('select by_acct from animals where id = ?').get(id) as { by_acct: number } | undefined;
    if (!r) return null;
    if (patch.name) {
      this.db.prepare('update animals set name = ? where id = ?').run(patch.name, id);
      const pid = Number(this.db.prepare("insert into proposals (animal, field, text, acct, by_name, at) values (?, 'name', ?, 0, '管理员', ?)").run(id, patch.name, Date.now()).lastInsertRowid);
      // the admin's name wins: hide the other name proposals
      this.db.prepare("update proposals set hidden = 1 where animal = ? and field = 'name' and id != ?").run(id, pid);
    }
    if (patch.hidden !== undefined) this.db.prepare('update animals set hidden = ? where id = ?').run(patch.hidden ? 1 : 0, id);
    if (patch.fine && r.by_acct > 0) this.addCredit(r.by_acct, CREDIT.takedown, 'takedown', `小动物 ${id}`);
    const rec = this.refresh(id);
    return { rec, gone: !rec, by: r.by_acct };
  }

  hideText(table: 'proposals' | 'comments', id: number, hidden: boolean): AnimalRec | null {
    const r = this.db.prepare(`select animal from ${table} where id = ?`).get(id) as { animal: number } | undefined;
    if (!r) return null;
    this.db.prepare(`update ${table} set hidden = ? where id = ?`).run(hidden ? 1 : 0, id);
    return table === 'proposals' ? this.winners(r.animal) : this.refresh(r.animal);
  }

  texts(table: 'proposals' | 'comments') {
    return this.db.prepare(`select t.*, a.name animal_name from ${table} t left join animals a on a.id = t.animal order by t.id desc limit 300`).all();
  }

  /** 后台账号列表: search (账号 / 昵称 / id) + filter + sort, a page at a time. */
  accounts(q: string, o: { filter?: string; sort?: string; offset?: number } = {}) {
    const like = `%${q}%`;
    const now = Date.now();
    const where = ['(user like ? or name like ? or cast(id as text) = ?)'];
    const args: (string | number)[] = [like, like, q];
    if (o.filter === 'student' || o.filter === 'player') { where.push('role = ?'); args.push(o.filter); }
    if (o.filter === 'banned') { where.push('banned_until > ?'); args.push(now); }
    if (o.filter === 'muted') { where.push('muted_until > ?'); args.push(now); }
    if (o.filter === 'today') { where.push('login_day = ?'); args.push(day()); }
    const order = { rep: 'rep desc', credit: 'credit asc', coins: 'coins desc', login: 'login_day desc, id desc' }[o.sort ?? ''] ?? 'id desc';
    const rows = this.db.prepare(`select id, user, name, role, rep, credit, coins, created, login_day, banned_until, muted_until from accounts
      where ${where.join(' and ')} order by ${order} limit 51 offset ?`).all(...args, Math.max(0, o.offset ?? 0));
    return { rows: rows.slice(0, 50), more: rows.length > 50 };
  }

  adjust(acct: number, b: { rep?: number; credit?: number; coins?: number; role?: string; reason?: string }): boolean {
    if (!this.row(acct)) return false;
    if (b.rep) this.addRep(acct, b.rep, 'admin', b.reason ?? '', false);
    if (b.credit) this.addCredit(acct, b.credit, 'admin', b.reason ?? '');
    if (b.coins) {
      this.db.prepare('update accounts set coins = max(0, coins + ?) where id = ?').run(b.coins, acct);
      this.db.prepare('insert into rep_log (acct, at, delta, kind, reason) values (?, ?, 0, ?, ?)').run(acct, Date.now(), 'coins:admin', `${b.coins} ${b.reason ?? ''}`);
    }
    if (b.role === 'player' || b.role === 'student') this.db.prepare('update accounts set role = ? where id = ?').run(b.role, acct);
    return true;
  }

  /** Everything about one account for the admin page. */
  adminAccount(acct: number) {
    const a = this.db.prepare(`select id, user, name, title, created, role, rep, credit, coins, hunger, login_day, active_day, active_sec,
      banned_until, ban_reason, muted_until, mute_reason, bag, found, stamps from accounts where id = ?`).get(acct) as Record<string, unknown> | undefined;
    if (!a) return null;
    const bag = Object.entries(JSON.parse(String(a.bag || '{}')) as Record<string, number>).filter(([, n]) => n > 0)
      .map(([id, n]) => ({ id, name: ITEM_BY_ID[id]?.name ?? id, n }));
    const n = (sql: string) => (this.db.prepare(sql).get(acct) as { n: number }).n;
    return {
      ...a, bag, found: Object.keys(JSON.parse(String(a.found || '{}'))).length, stamps: Object.keys(JSON.parse(String(a.stamps || '{}'))).length,
      roleName: ROLE_NAME[a.role as Role] ?? a.role, rank: rankOf(Number(a.rep)).name,
      students: this.db.prepare('select id, real_name, sid, school, at, status, note from students where acct = ? order by id desc').all(acct),
      log: this.db.prepare('select at, delta, kind, reason from rep_log where acct = ? order by id desc limit 80').all(acct),
      rels: this.rels(acct).map((r) => ({ ...r, kindName: REL_NAME[r.kind] })),
      animals: this.db.prepare('select id, name, hidden, merged_into, at from animals where by_acct = ? order by id desc').all(acct),
      counts: {
        bonds: n('select count(*) n from bonds where acct = ?'), comments: n('select count(*) n from comments where acct = ?'),
        proposals: n('select count(*) n from proposals where acct = ?'), photos: n('select count(*) n from photos where acct = ?'),
        ratings: n('select count(*) n from ratings where acct = ?'), reports: n('select count(*) n from reports where acct = ?'),
        feedback: n('select count(*) n from feedback where acct = ?'),
      },
    };
  }

  /** Named places (label id → name), for the admin page. */
  places() {
    return this.meta.labels.map((l) => ({ id: l.id, name: l.name, category: l.category }));
  }

  /** The 概览 numbers: today, the queues, and a week of new / active accounts. */
  overview() {
    const one = (sql: string, ...a: (string | number)[]) => (this.db.prepare(sql).get(...a) as { n: number }).n;
    const d = day();
    const start = Date.parse(`${d}T00:00:00+08:00`);
    const week: { day: string; signups: number; active: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const t0 = start - i * 86400_000, t1 = t0 + 86400_000;
      week.push({
        day: day(t0).slice(5),
        signups: one('select count(*) n from accounts where created >= ? and created < ?', t0, t1),
        active: one("select count(distinct acct) n from rep_log where kind = 'login' and at >= ? and at < ?", t0, t1),
      });
    }
    return {
      accounts: one('select count(*) n from accounts'),
      today: {
        signups: week[6].signups, active: one('select count(*) n from accounts where login_day = ?', d),
        ratings: one('select count(*) n from ratings where day = ?', d), pets: one('select count(*) n from animal_hits where at >= ?', start),
        comments: one('select count(*) n from comments where at >= ?', start), photos: one('select count(*) n from photos where at >= ?', start),
      },
      banned: one('select count(*) n from accounts where banned_until > ?', Date.now()), muted: one('select count(*) n from accounts where muted_until > ?', Date.now()),
      week, ...this.counts(),
    };
  }

  /** A feedback the admin took up: +10 reputation for whoever sent it (once). */
  adoptFeedback(id: number): number | null {
    const f = this.db.prepare('select acct, status from feedback where id = ?').get(id) as { acct: number | null; status: string } | undefined;
    if (!f?.acct || f.status === 'adopted') return null;
    this.addRep(f.acct, REP.adopted, 'adopted', `反馈 ${id}`, false);
    return f.acct;
  }

  // ---------------------------------------------------------------------------------------------- relationships

  private pair = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

  relKind(a: number, b: number): RelKind | null {
    const [x, y] = this.pair(a, b);
    return ((this.db.prepare('select kind from relations where a = ? and b = ?').get(x, y) as { kind: RelKind } | undefined)?.kind) ?? null;
  }

  lover(acct: number): boolean {
    return !!this.db.prepare("select 1 from relations where (a = ? or b = ?) and kind = 'lover'").get(acct, acct);
  }

  rels(acct: number): { acct: number; name: string; kind: RelKind; since: number }[] {
    return (this.db.prepare(`select case when r.a = ? then r.b else r.a end other, r.kind, r.at, a.name from relations r
      join accounts a on a.id = (case when r.a = ? then r.b else r.a end) where r.a = ? or r.b = ? order by r.at`).all(acct, acct, acct, acct) as { other: number; kind: RelKind; at: number; name: string }[])
      .map((r) => ({ acct: r.other, name: r.name, kind: r.kind, since: r.at }));
  }

  /** Bind two accounts (both said yes); null or the reason it cannot be. */
  relate(a: number, b: number, kind: RelKind): string | null {
    if (a === b) return '不能和自己绑定';
    const cur = this.relKind(a, b);
    if (cur === kind) return '你们已经是这个关系了';
    if (kind === 'lover' && cur !== 'lover' && (this.lover(a) || this.lover(b))) return '其中一方已经有恋人了';
    if (!cur && (this.rels(a).length >= REL_MAX || this.rels(b).length >= REL_MAX)) return `关系最多 ${REL_MAX} 个`;
    const [x, y] = this.pair(a, b);
    this.db.prepare('insert or replace into relations (a, b, kind, at) values (?, ?, ?, ?)').run(x, y, kind, Date.now());
    return null;
  }

  unrelate(a: number, b: number): boolean {
    const [x, y] = this.pair(a, b);
    return Number(this.db.prepare('delete from relations where a = ? and b = ?').run(x, y).changes) > 0;
  }

  /** for the admin overview */
  counts() {
    const n = (sql: string) => (this.db.prepare(sql).get() as { n: number }).n;
    return {
      animals: n('select count(*) n from animals where hidden = 0'), students: n("select count(*) n from accounts where role = 'student'"),
      pendingStudents: n("select count(*) n from students where status = 'pending'"), pendingPhotos: n("select count(*) n from photos where status = 'pending'"),
      pendingReports: n("select count(*) n from reports where status = 'pending'"), pendingClubs: n("select count(*) n from clubs where status = 'pending'"), ratings: n('select count(*) n from ratings'), relations: n('select count(*) n from relations'),
    };
  }
}

