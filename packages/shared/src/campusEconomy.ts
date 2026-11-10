import { FARM_CROPS, type FarmSeason } from './farmCrops';
import { FARM_FERTILIZERS } from './farmFertilizers';
import type { Quest } from './play';

export const CAMPUS_WORK_SUPPLIES_PER_DAY = 2;
export const CAMPUS_REWARD_CATEGORIES = ['seeds', 'materials', 'workshop', 'soil', 'meal', 'flowers'] as const;
export type CampusRewardCategory = typeof CAMPUS_REWARD_CATEGORIES[number];
export interface CampusRewardContext { account: number; day: string; level: number; season: FarmSeason }
export interface CampusReward { category: CampusRewardCategory; items: Record<string, number> }

function hash(text: string): number {
  let value = 2166136261;
  for (const ch of text) value = Math.imul(value ^ ch.charCodeAt(0), 16777619);
  return value >>> 0;
}

/** Offers are generated once and saved with the quest. No rare source or unlock is bypassed. */
export function campusReward(context: CampusRewardContext, category: CampusRewardCategory, key: string): CampusReward {
  const level = Math.max(0, Math.floor(context.level));
  const choose = <T,>(pool: readonly T[]): T => pool[hash(`${context.account}:${context.day}:${key}:${category}`) % pool.length];
  const seeds = FARM_CROPS.filter(c => !c.seedSourceKind && !c.shopUnlock && !c.indoorOnly && c.seed !== c.item
    && !c.wild && c.produceType !== 'special' && (c.shopLevel ?? 0) <= level && c.seasons.includes(context.season)
    && c.price <= (level >= 3 ? 8 : 4));
  let items: Record<string, number>;
  switch (category) {
    case 'seeds': {
      const crop = choose(seeds.filter(c => c.produceType !== 'flower'));
      items = { [crop.seed]: crop.price <= 3 ? 2 : 1 };
      break;
    }
    case 'materials':
      items = { ...choose<Record<string, number>>([{ farm_wood: 6, farm_fiber: 2 }, { farm_stone: 4, farm_wood: 3 }, { farm_fiber: 5, farm_stone: 2 }]) };
      break;
    case 'workshop': {
      const pool: Record<string, number>[] = [{ farm_copper_ore: 3, farm_coal: 1 }, { farm_coal: 3 }];
      if (level >= 3) pool.push({ farm_iron_ore: 2, farm_coal: 1 });
      if (level >= 6) pool.push({ farm_gold_ore: 2 }, { farm_refined_quartz: 1 });
      if (level >= 9) pool.push({ farm_iridium_ore: 1 });
      items = { ...choose(pool) };
      break;
    }
    case 'soil': {
      const pool = Object.values(FARM_FERTILIZERS).filter(f => f.level <= level && f.price <= 8);
      if (!pool.length) items = { farm_sap: 3, farm_fiber: 2 };
      else { const soil = choose(pool); items = { [soil.item]: soil.price <= 3 ? 2 : 1 }; }
      break;
    }
    case 'meal': {
      const pool = ['farm_bread', 'farm_salad', 'farm_roasted_roots'];
      if (level >= 2) pool.push('farm_soymilk', 'farm_okara_pancake');
      if (level >= 4) pool.push('farm_rice_bowl', 'farm_fruit_bowl', 'farm_green_tea');
      items = { [choose(pool)]: 1 };
      break;
    }
    case 'flowers': {
      const flowers = seeds.filter(c => c.produceType === 'flower');
      items = flowers.length ? { [choose(flowers).seed]: 2 } : { [choose(['ginkgo', 'postcard', 'paw_sticker'])]: 1 };
      break;
    }
  }
  return { category, items };
}

/** Consecutive slots rotate through six categories, so the three daily offers differ. */
export function campusQuestReward(context: CampusRewardContext, slot: number): CampusReward {
  const offset = hash(`${context.account}:${context.day}`) % CAMPUS_REWARD_CATEGORIES.length;
  return campusReward(context, CAMPUS_REWARD_CATEGORIES[(offset + slot) % CAMPUS_REWARD_CATEGORIES.length], `quest:${slot}`);
}

export function campusWorkReward(context: CampusRewardContext, source: string, key: string): CampusReward {
  const categories: Record<string, CampusRewardCategory[]> = {
    sf: ['materials'], lib: ['seeds', 'flowers'], lab: ['workshop'], kitchen: ['meal', 'soil'],
  };
  const pool = categories[source] ?? ['materials'];
  return campusReward(context, pool[hash(`${context.account}:${context.day}:${key}`) % pool.length], key);
}

/** Legacy offers retain their announced gift; new offers carry a fixed item bundle. */
export function questRewardItems(quest: Pick<Quest, 'gift' | 'rewards'>): Record<string, number> {
  const items = { ...quest.rewards };
  if (quest.gift) items[quest.gift] = (items[quest.gift] ?? 0) + 1;
  return items;
}
