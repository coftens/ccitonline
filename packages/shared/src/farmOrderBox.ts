/** Per-order box at the procurement counter: rules the client preview and the server transaction both use. */
import { FARM_QUALITY_BONUS, farmCropQuality, farmIngredientCount, farmIngredientVariants } from './farmProgression';

export type FarmOrderItems = Record<string, number>;
export const FARM_ORDER_BOX_MAX_PICKS = 16;

export const farmOrderItemCount = (items: FarmOrderItems) => Object.values(items).reduce((sum, n) => sum + n, 0);

/** Per ingredient, across qualities: only what the box still lacks. */
export function farmOrderMissing(input: FarmOrderItems, box: FarmOrderItems): FarmOrderItems {
  const missing: FarmOrderItems = {};
  for (const [base, need] of Object.entries(input)) {
    const left = need - farmIngredientCount(box, base);
    if (left > 0) missing[base] = left;
  }
  return missing;
}

export const farmOrderBoxComplete = (input: FarmOrderItems, box: FarmOrderItems) => Object.keys(farmOrderMissing(input, box)).length === 0;

/** Low to high like a full delivery, but a short bag gives what it has instead of nothing. */
export function farmOrderDepositPlan(bag: FarmOrderItems, input: FarmOrderItems, box: FarmOrderItems): FarmOrderItems {
  const items: FarmOrderItems = {};
  for (const [base, missing] of Object.entries(farmOrderMissing(input, box))) {
    let need = missing;
    for (const id of farmIngredientVariants(base)) {
      const take = Math.min(need, Math.max(0, bag[id] ?? 0));
      if (take) { items[id] = (items[id] ?? 0) + take; need -= take; }
    }
  }
  return items;
}

/** Why a hand-picked deposit doesn't fit, or null. Takes untrusted input from the wire. */
export function farmOrderPickProblem(bag: FarmOrderItems, input: FarmOrderItems, box: FarmOrderItems, picks: unknown): string | null {
  if (!picks || typeof picks !== 'object' || Array.isArray(picks)) return '存入的物品无效';
  const entries = Object.entries(picks as Record<string, unknown>);
  if (!entries.length || entries.length > FARM_ORDER_BOX_MAX_PICKS) return '存入的物品无效';
  const left = farmOrderMissing(input, box);
  for (const [id, count] of entries) {
    if (!Number.isSafeInteger(count) || (count as number) <= 0) return '存入的数量无效';
    const base = Object.keys(input).find(b => farmIngredientVariants(b).includes(id));
    if (!base) return '这张采购单不需要这种物品';
    if ((left[base] ?? 0) < (count as number)) return '这种食材已经够了，多的留在背包';
    if (Math.max(0, bag[id] ?? 0) < (count as number)) return '背包里没有这么多了';
    left[base] -= count as number;
  }
  return null;
}

/** The bonus the given qualities add, using the same per-item table as a full delivery. */
export const farmOrderQualityBonus = (items: FarmOrderItems) => Object.entries(items).reduce((sum, [id, n]) => sum + n * FARM_QUALITY_BONUS[farmCropQuality(id)], 0);

/** Both item sets together, for previewing what a box will hold after a deposit. */
export function farmOrderMerge(a: FarmOrderItems, b: FarmOrderItems): FarmOrderItems {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = (out[id] ?? 0) + n;
  return out;
}
