/** Server-authoritative fishing: casts, fish fights, reusable gathering nodes and the riverside buyer. */
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  FISHING_BAIT, FISHING_BITE_WINDOW_MS, FISHING_HUT, FISHING_LOOT, FISHING_LOOT_BY_ID, FISHING_NODES, FISHING_ROD,
  FISH_SPECIES, FISHING_ANNOUNCEMENT_IDS, emptyFishingStats, nearFishingWater, advanceFishingFight,
  type FishingCatch, type FishingMsg, type FishingSession, type FishingStats, type ServerMsg, type World,
} from '@cziu/shared';
import type { Game, Pos } from './game';

type FishingMessage = Extract<ServerMsg, { t: 'fishing' }>;
export interface FishingResult {
  message?: FishingMessage;
  changed?: boolean;
  toast?: string;
  sub?: string;
  announcement?: { item: string; size?: number };
}
interface Cast {
  session: FishingSession;
  due: number;
  catch: FishingCatch;
  difficulty: number;
  last: number;
}

export class Fishing {
  private readonly casts = new Map<number, Cast>();
  private readonly last = new Map<number, number>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly game: Game,
    private readonly world: World,
    private readonly clock: () => number = Date.now,
    private readonly random: () => number = Math.random,
  ) {
    const columns = db.prepare('pragma table_info(accounts)').all() as { name: string }[];
    if (!columns.some(c => c.name === 'fishing')) db.exec("alter table accounts add column fishing text not null default '{}'");
  }

  state(acct: number): FishingStats {
    const row = this.db.prepare('select fishing from accounts where id = ?').get(acct) as { fishing: string } | undefined;
    try {
      const saved = JSON.parse(row?.fishing ?? '{}') as Partial<FishingStats>;
      return { ...emptyFishingStats(), ...saved, record: saved.record ?? {}, nodes: saved.nodes ?? {} };
    } catch { return emptyFishingStats(); }
  }

  private save(acct: number, stats: FishingStats) {
    this.db.prepare('update accounts set fishing = ? where id = ?').run(JSON.stringify(stats), acct);
  }

  private transaction<T>(run: () => T): T {
    this.db.exec('begin immediate');
    try { const result = run(); this.db.exec('commit'); return result; }
    catch (error) { this.db.exec('rollback'); throw error; }
  }

  private message(run: Cast): FishingMessage {
    // Waiting gives no information about the random bite time or the reward.
    return { t: 'fishing', session: { ...run.session, ...(run.session.phase === 'fighting' ? { sampleAt: run.last, difficulty: run.difficulty, inputSeq: run.session.inputSeq ?? 0 } : {}) } };
  }

  cancel(acct: number, reason: 'snap' | 'escape' | 'cancel' = 'cancel'): FishingResult {
    const removed = this.casts.delete(acct);
    if (!removed) return {};
    const text = reason === 'snap' ? '鱼线绷断了！' : reason === 'escape' ? '水里的家伙跑掉了' : undefined;
    return { message: { t: 'fishing', session: null, reason }, toast: text,
      sub: text ? '鱼竿仍在背包里。重新挂饵，观察鱼势，挣扎时松手泄力。' : undefined };
  }

  /** Position and pose come from the server, including on every 200 ms fight tick. */
  private valid(pos: Pos, run: Cast): boolean {
    return !pos.b && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Math.hypot(pos.x - run.session.x, pos.y - run.session.y) <= .8;
  }

  handle(acct: number, m: FishingMsg, pos: Pos): FishingResult {
    const now = this.clock();
    if (m.op === 'cancel') return this.cancel(acct);
    const run = this.casts.get(acct);
    if (run && !this.valid(pos, run)) return this.cancel(acct);
    if (m.op === 'fight') {
      if (!run || run.session.phase !== 'fighting' || typeof m.reeling !== 'boolean') return {};
      if (m.id !== undefined && m.id !== run.session.id) return {};
      if (m.seq !== undefined && (!Number.isSafeInteger(m.seq) || m.seq <= (run.session.inputSeq ?? 0))) return {};
      if (m.seq === undefined && m.reeling === run.session.reeling) return {};
      // Account for elapsed time using the previous input before changing the held state.
      const settled = this.tick(acct, pos);
      if (!this.casts.has(acct)) return settled;
      run.session.reeling = m.reeling;
      if (m.seq !== undefined) run.session.inputSeq = m.seq;
      return { message: this.message(run) };
    }
    if (m.op === 'reel') {
      if (!run) return { toast: '先在河边甩出鱼竿' };
      if (run.session.phase === 'waiting') return { toast: '鱼漂还没下沉，耐心等咬钩' };
      if (run.session.phase === 'fighting') return {};
      if (now > run.session.expiresAt) return this.cancel(acct, 'escape');
      Object.assign(run.session, {
        phase: 'fighting', fightingAt: now, fightEndsAt: now + (run.catch.rare ? 70_000 : 50_000),
        progress: .22, tension: .2, fishPower: .18, reeling: false, inputSeq: 0,
      });
      run.last = now;
      return { message: this.message(run), toast: '上钩了！开始溜鱼', sub: '按住收线；猛烈挣扎或张力变红时松手泄力。' };
    }
    if (run) return { toast: '先收好当前这根鱼线' };
    if (now - (this.last.get(acct) ?? -Infinity) < 300) return {};
    this.last.set(acct, now);
    if (m.op === 'cast') {
      if (pos.b) return { toast: '请到户外河岸钓鱼' };
      const water = nearFishingWater(this.world, pos.x, pos.y);
      if (!water) return { toast: '再靠近一点河岸，桥面上不能钓鱼' };
      if (!this.game.has(acct, FISHING_ROD)) return { toast: '需要先合成竹制鱼竿', sub: '竹签×3、棉线×2、电线×1，溪畔渔屋旁都能免费采集。' };
      if (!this.game.has(acct, FISHING_BAIT)) return { toast: '没有鱼饵了', sub: '渔屋旁挖蚯蚓，1 份蚯蚓饵料可合成 8 份鱼饵。' };
      const stats = this.state(acct), caught = this.roll();
      this.transaction(() => {
        if (!this.game.take(acct, FISHING_BAIT)) throw new Error('Fishing bait changed during cast');
        stats.casts++;
        this.save(acct, stats);
      });
      const fish = FISH_SPECIES.find(f => f.id === caught.item);
      const kind = FISHING_LOOT_BY_ID[caught.item].kind;
      const session: FishingSession = {
        id: randomUUID(), phase: 'waiting', castAt: now, biteAt: 0, expiresAt: 0,
        x: pos.x, y: pos.y, waterX: water.x, waterY: water.y,
        progress: 0, tension: 0, fishPower: 0, reeling: false, fightingAt: 0, fightEndsAt: 0,
      };
      const next = { session, due: now + 2600 + this.random() * 4300, catch: caught,
        difficulty: fish?.rarity === 'rare' ? 1.35 : fish?.rarity === 'uncommon' ? 1.05 : fish ? .85 : kind === 'treasure' ? 1.05 : .7,
        last: now };
      this.casts.set(acct, next);
      return { message: this.message(next), changed: true };
    }
    if (m.op === 'gather') {
      const node = typeof m.node === 'string' ? FISHING_NODES.find(n => n.id === m.node) : undefined;
      if (!node) return { toast: '没有这个采集点' };
      if (pos.b || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || Math.hypot(pos.x - node.x, pos.y - node.y) > 2.4) return { toast: '走近采集点后再采集' };
      const stats = this.state(acct);
      if ((stats.nodes[node.id] ?? 0) > now) return { toast: '这里的材料还在恢复', sub: `${Math.ceil((stats.nodes[node.id] - now) / 1000)} 秒后可以再来。` };
      this.transaction(() => {
        this.game.give(acct, node.item, node.n);
        stats.nodes[node.id] = now + node.cooldownMs;
        this.save(acct, stats);
      });
      return { changed: true, toast: `采集了${FISHING_LOOT_BY_ID[node.item].name} ×${node.n}` };
    }
    if (m.op === 'sell') return this.sell(acct, m, pos);
    return {};
  }

  private roll(): FishingCatch {
    let pick = Math.max(0, Math.min(.999999999, this.random())) * FISHING_LOOT.reduce((sum, d) => sum + d.weight, 0);
    const loot = FISHING_LOOT.find(d => (pick -= d.weight) < 0) ?? FISHING_LOOT[0];
    const fish = FISH_SPECIES.find(f => f.id === loot.id);
    const size = fish ? Math.round((fish.minSize + this.random() * (fish.maxSize - fish.minSize)) * 10) / 10 : undefined;
    return { item: loot.id, n: 1, ...(size === undefined ? {} : { size }), rare: fish?.rarity === 'rare', coins: loot.price };
  }

  /** A client never supplies progress, tension, size, rarity, timing or the selected reward. */
  tick(acct: number, pos: Pos): FishingResult {
    const run = this.casts.get(acct);
    if (!run) return {};
    if (!this.valid(pos, run)) return this.cancel(acct);
    const now = this.clock(), s = run.session;
    if (s.phase === 'waiting') {
      if (now < run.due) return {};
      Object.assign(s, { phase: 'bite', biteAt: now, expiresAt: now + FISHING_BITE_WINDOW_MS });
      return { message: this.message(run) };
    }
    if (s.phase === 'bite') return now > s.expiresAt ? this.cancel(acct, 'escape') : {};
    Object.assign(s, advanceFishingFight(s, run.last, now, run.difficulty));
    run.last = now;
    if (s.tension >= 1) return this.cancel(acct, 'snap');
    if (now >= s.fightEndsAt || s.progress <= 0) return this.cancel(acct, 'escape');
    if (s.progress >= 1) {
      const stats = this.state(acct), caught = run.catch;
      const record = stats.record[caught.item] ?? { count: 0, best: 0 };
      record.count += caught.n;
      record.best = Math.max(record.best, caught.size ?? 0);
      stats.record[caught.item] = record;
      stats.caught++;
      this.transaction(() => { this.game.give(acct, caught.item, caught.n); this.save(acct, stats); });
      this.casts.delete(acct);
      return { message: { t: 'fishing', session: null, result: caught }, changed: true,
        ...(FISHING_ANNOUNCEMENT_IDS.some(id => id === caught.item) ? { announcement: { item: caught.item, size: caught.size } } : {}),
        toast: `钓到了${FISHING_LOOT_BY_ID[caught.item].name}${caught.rare ? ' · 稀有！' : ''}`, sub: `已放入背包，溪畔渔屋收购价 ${caught.coins} 校园币。` };
    }
    return { message: this.message(run) };
  }

  private sell(acct: number, m: Extract<FishingMsg, { op: 'sell' }>, pos: Pos): FishingResult {
    if (pos.b || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || Math.hypot(pos.x - FISHING_HUT.x, pos.y - (FISHING_HUT.y + 2)) > 4.2) return { toast: '请走到溪畔渔屋柜台前售卖' };
    if (m.kind !== undefined && !['fish', 'junk', 'treasure', 'material'].includes(m.kind)) return { toast: '没有这种渔获分类' };
    if (m.item !== undefined && (typeof m.item !== 'string' || !FISHING_LOOT_BY_ID[m.item])) return { toast: '渔屋不收购这件物品' };
    if (m.n !== undefined && (!Number.isSafeInteger(m.n) || m.n <= 0 || m.item === undefined)) return { toast: '售卖数量必须是正整数' };
    const selected = FISHING_LOOT.filter(d => m.item ? d.id === m.item : m.kind ? d.kind === m.kind : d.kind !== 'material');
    const sales = selected.map(d => ({ item: d.id, n: m.n ?? this.game.count(acct, d.id), price: d.price })).filter(d => d.n > 0);
    if (sales.some(d => d.n > this.game.count(acct, d.item))) return { toast: '背包里的数量不够' };
    if (!sales.length) return { toast: '背包里没有可售卖的这类渔获', sub: '全部售卖默认保留合成材料；材料可以单独售卖。' };
    const coins = sales.reduce((sum, d) => sum + d.n * d.price, 0), n = sales.reduce((sum, d) => sum + d.n, 0);
    const stats = this.state(acct);
    this.transaction(() => {
      for (const d of sales) if (!this.game.take(acct, d.item, d.n)) throw new Error('Fishing inventory changed during sale');
      this.game.addCoins(acct, coins);
      stats.sold += n; stats.earned += coins;
      this.save(acct, stats);
    });
    return { changed: true, toast: `售出 ${n} 件渔获 · 校园币 +${coins}` };
  }
}
