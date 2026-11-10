/** Shared fishing catalogue, economy and shoreline rules. Rewards are always rolled by the server. */
import { CLASS_BY_KEY, type World } from './world';

export const FISHING_ROD = 'fishing_rod';
export const FISHING_BAIT = 'fishing_bait';
export const FISHING_BITE_WINDOW_MS = 3200;
export const FISHING_HUT = { x: 439, y: 457, name: '溪畔渔屋' };

export function blockFishingHut(world: World) { world.blockRect(435, 452, 443, 457); }

export interface FishDef {
  id: string;
  name: string;
  rarity: 'common' | 'uncommon' | 'rare';
  desc: string;
  price: number;
  minSize: number;
  maxSize: number;
  weight: number;
}

export const FISH_SPECIES: FishDef[] = [
  { id: 'fish_crucian', name: '银鳞鲫鱼', rarity: 'common', desc: '水草间最常见的小鱼，银鳞闪着细光。', price: 6, minSize: 10, maxSize: 28, weight: 18 },
  { id: 'fish_carp', name: '红尾鲤鱼', rarity: 'common', desc: '红尾巴有力地拍着水花，是河里的老住客。', price: 9, minSize: 18, maxSize: 55, weight: 15 },
  { id: 'fish_grass', name: '青草鲩鱼', rarity: 'common', desc: '喜欢啃水草，力气却一点也不小。', price: 11, minSize: 25, maxSize: 70, weight: 12 },
  { id: 'fish_silver', name: '白浪鲢鱼', rarity: 'common', desc: '一身雪亮细鳞，在水面下成群穿行。', price: 8, minSize: 20, maxSize: 60, weight: 13 },
  { id: 'fish_loach', name: '花纹泥鳅', rarity: 'common', desc: '泥沙里的滑溜小家伙，身上带着斑点。', price: 5, minSize: 7, maxSize: 18, weight: 16 },
  { id: 'fish_catfish', name: '黄须颡鱼', rarity: 'common', desc: '黄肚皮、长胡须，喜欢贴着河底游。', price: 10, minSize: 12, maxSize: 32, weight: 11 },
  { id: 'fish_black', name: '墨背青鱼', rarity: 'uncommon', desc: '深色脊背藏在清凉的深水里，沉甸甸的。', price: 20, minSize: 30, maxSize: 85, weight: 7 },
  { id: 'fish_bass', name: '斑纹河鲈', rarity: 'uncommon', desc: '背鳍竖起时像一面小帆，出水特别有精神。', price: 24, minSize: 18, maxSize: 48, weight: 6 },
  { id: 'fish_mandarin', name: '桃花鳜鱼', rarity: 'uncommon', desc: '漂亮的斑纹像桃花投在水中的影子。', price: 30, minSize: 20, maxSize: 55, weight: 5 },
  { id: 'fish_moon_koi', name: '月光锦鲤', rarity: 'rare', desc: '银白鳞片泛着月晕，传说会把好运带给耐心的人。', price: 110, minSize: 35, maxSize: 78, weight: 1.8 },
  { id: 'fish_jade_king', name: '翡翠鳜王', rarity: 'rare', desc: '通体碧绿如玉，背上带着金色冠纹。', price: 150, minSize: 45, maxSize: 95, weight: 1.2 },
  { id: 'fish_star_arowana', name: '星河龙鱼', rarity: 'rare', desc: '长长的尾鳍散着星点，像把整条银河带出了水。', price: 220, minSize: 55, maxSize: 120, weight: .7 },
];

export type FishingLootKind = 'fish' | 'junk' | 'treasure' | 'material';
export interface FishingLootDef { id: string; name: string; kind: FishingLootKind; price: number; desc: string; weight: number }
export const FISHING_LOOT: FishingLootDef[] = [
  ...FISH_SPECIES.map(f => ({ ...f, kind: 'fish' as const })),
  { id: 'junk_boot', name: '泡水旧靴', kind: 'junk', price: 2, desc: '园艺合成台可用2只旧靴拆出1份布头。', weight: 9 },
  { id: 'junk_can', name: '生锈铁罐', kind: 'junk', price: 2, desc: '园艺合成台可用2个铁罐回收1份铁矿。', weight: 8 },
  { id: 'junk_bag', name: '破塑料袋', kind: 'junk', price: 1, desc: '把它带离河流，也是一次小小的环保行动。', weight: 8 },
  { id: 'junk_algae', name: '缠线水草', kind: 'junk', price: 1, desc: '水草2份与树液1份投入堆肥箱，20分钟制成堆肥1份。', weight: 6 },
  { id: 'treasure_coin', name: '古铜钱', kind: 'treasure', price: 35, desc: '河沙磨亮了铜钱上的旧花纹。', weight: 3 },
  { id: 'treasure_pearl', name: '河蚌珍珠', kind: 'treasure', price: 65, desc: '河蚌孕育的温润白珠。', weight: 1.8 },
  { id: 'treasure_jade', name: '青玉吊坠', kind: 'treasure', price: 95, desc: '水下遗落的青玉吊坠，雕着一片荷叶。', weight: .9 },
  { id: 'treasure_chest', name: '沉水宝匣', kind: 'treasure', price: 160, desc: '密封的小匣子里装着旧银饰，由渔屋统一估价。', weight: .5 },
  { id: 'bamboo', name: '竹签', kind: 'material', price: 1, desc: '晒干后可做鱼竿或风筝的骨架。', weight: 5 },
  { id: 'string', name: '棉线', kind: 'material', price: 1, desc: '整理好的线束，是合成鱼竿的材料。', weight: 5 },
  { id: 'wire', name: '电线', kind: 'material', price: 2, desc: '还能使用的铜线，能弯成鱼钩。', weight: 4 },
  { id: 'screw', name: '螺丝', kind: 'material', price: 2, desc: '从河底打捞起的小零件。', weight: 3 },
  { id: 'cloth', name: '布头', kind: 'material', price: 1, desc: '洗净晾干后还能用来做手工。', weight: 3 },
  { id: 'bottle', name: '塑料瓶', kind: 'material', price: 1, desc: '完整的空瓶，可以合成或交给渔屋回收。', weight: 4 },
  { id: 'bait_feed', name: '蚯蚓饵料', kind: 'material', price: 1, desc: '河畔湿土中收集的蚯蚓与腐叶，1 份能做 8 份鱼饵。', weight: 4 },
];
export const FISHING_LOOT_BY_ID: Record<string, FishingLootDef> = Object.fromEntries(FISHING_LOOT.map(d => [d.id, d]));

/** The two rarest fish get a server-wide catch announcement when landed. */
export const FISHING_ANNOUNCEMENT_IDS = ['fish_star_arowana', 'fish_jade_king'] as const;

export interface FishingNode { id: string; name: string; x: number; y: number; item: string; n: number; cooldownMs: number }
export const FISHING_NODES: FishingNode[] = [
  { id: 'bamboo', name: '河畔竹枝堆', x: 423, y: 448, item: 'bamboo', n: 3, cooldownMs: 60_000 },
  { id: 'line', name: '渔线整理箱', x: 429, y: 448, item: 'string', n: 2, cooldownMs: 60_000 },
  { id: 'wire', name: '旧零件箱', x: 423, y: 455, item: 'wire', n: 1, cooldownMs: 60_000 },
  { id: 'bait', name: '河畔蚯蚓土堆', x: 429, y: 455, item: 'bait_feed', n: 2, cooldownMs: 60_000 },
];

export interface FishingSession {
  id: string; phase: 'waiting' | 'bite' | 'fighting'; castAt: number; biteAt: number; expiresAt: number;
  x: number; y: number; waterX: number; waterY: number;
  progress: number; tension: number; fishPower: number; reeling: boolean; fightingAt: number; fightEndsAt: number;
  /** Optional for backwards compatibility; used only for bounded local display prediction. */
  sampleAt?: number; inputSeq?: number; difficulty?: number;
}
export interface FishingCatch { item: string; n: number; size?: number; rare?: boolean; coins: number }
export interface FishingStats { casts: number; caught: number; record: Record<string, { count: number; best: number }>; nodes: Record<string, number>; sold: number; earned: number }
export const emptyFishingStats = (): FishingStats => ({ casts: 0, caught: 0, record: {}, nodes: {}, sold: 0, earned: 0 });
export type FishingMsg = { t: 'fishing'; op: 'cast' | 'reel' | 'cancel' } | { t: 'fishing'; op: 'fight'; reeling: boolean; id?: string; seq?: number } | { t: 'fishing'; op: 'sell'; item?: string; n?: number; kind?: FishingLootKind } | { t: 'fishing'; op: 'gather'; node: string };

/** Same fight rates on server and display; substeps keep quick input changes from changing difficulty. */
export function advanceFishingFight(session: FishingSession, from: number, to: number, difficulty: number): FishingSession {
  const next = { ...session };
  const elapsed = Math.max(0, Math.min(500, to - from)), steps = Math.max(1, Math.ceil(elapsed / 20)), dt = elapsed / steps / 1000;
  for (let i = 1; i <= steps; i++) {
    const age = Math.max(0, (to - elapsed + elapsed * i / steps - session.fightingAt) / 1000);
    const surge = age > 1 && (age - 1) % 3.4 < 1.3;
    const rare = session.fightEndsAt - session.fightingAt > 60_000;
    const fatigue = Math.max(.48, 1 - age / (rare ? 70 : 45) * .55);
    next.fishPower = (surge ? .95 : .18) * fatigue;
    next.tension = Math.max(.02, Math.min(1, next.tension + (next.reeling ? .13 + .39 * next.fishPower : -.36 - .15 * next.fishPower) * dt));
    next.progress = Math.max(0, Math.min(1, next.progress + (next.reeling ? (.12 - .035 * next.fishPower) / difficulty : -.018 - .025 * next.fishPower) * dt));
    if (next.tension >= 1 || next.progress <= 0 || next.progress >= 1) break;
  }
  next.sampleAt = to;
  return next;
}

/** Face-independent bank check. No fishing through buildings, fences or from a bridge. */
export function nearFishingWater(world: World, x: number, y: number): { x: number; y: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || world.circleBlocked(x, y, .2) || world.classAt(x, y) === CLASS_BY_KEY.bridge.id) return null;
  const step = Math.max(.5, world.cell);
  let nearest: { x: number; y: number; d: number } | null = null;
  for (let dy = -5; dy <= 5; dy += step) for (let dx = -5; dx <= 5; dx += step) {
    const d = Math.hypot(dx, dy);
    if (d < .6 || d > 5 || nearest && d >= nearest.d) continue;
    const wx = x + dx, wy = y + dy;
    if (world.classAt(wx, wy) !== CLASS_BY_KEY.water.id) continue;
    let clear = true;
    for (let k = .5; k < d; k += .5) {
      const c = world.classAt(x + dx * k / d, y + dy * k / d);
      if (c === CLASS_BY_KEY.water.id) break;
      if (world.isBlockedAt(x + dx * k / d, y + dy * k / d)) { clear = false; break; }
    }
    if (clear) nearest = { x: wx, y: wy, d };
  }
  return nearest && { x: nearest.x, y: nearest.y };
}
