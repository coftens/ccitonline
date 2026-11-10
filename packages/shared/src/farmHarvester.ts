import { farmCellCenter, farmCellSpace } from './farming';
import type { FarmStack } from './farmProgression';

export const FARM_HARVESTER_RULES = { xp: 25000, maxStations: 2, cols: 3, rows: 2, radius: 8, helpers: 3, charge: 144, energyMax: 288, slots: 36, stackMax: 999, collectIntervalMs: 2000, harvestMs: 800, walkSpeed: 3, raisinDays: 7, raisinChance: .2 } as const;
export const FARM_HARVESTER_ITEM = 'farm_harvester_hut';
export const farmHarvesterDoorCell = (c: number, r: number) => ({ c: c + 1, r: r + 1 });
export const farmHarvesterDoor = (c: number, r: number) => { const at = farmCellCenter(c + 1, r + 1); return { x: at.x, y: at.y + 1.8 }; };
export const farmHarvesterCovers = (hut: { c: number; r: number }, c: number, r: number) => farmCellSpace(c, r) === 'field' && Math.abs(c - hut.c - 1) <= FARM_HARVESTER_RULES.radius && Math.abs(r - hut.r - 1) <= FARM_HARVESTER_RULES.radius;
export function farmHarvesterCoverage(c: number, r: number): [number, number][] { const cells: [number, number][] = []; for (let y = r - 7; y <= r + 9; y++) for (let x = c - 7; x <= c + 9; x++) if (farmCellSpace(x, y) === 'field') cells.push([x, y]); return cells; }
export type FarmHarvesterPhase = 'off' | 'idle' | 'working' | 'no-energy' | 'full' | 'blocked';
export type FarmHarvesterTarget = { kind: 'plot'; c: number; r: number; cycle: string } | { kind: 'tea'; id: string; c: number; r: number; revision: number };
export interface FarmHarvesterHelper { index: number; x: number; y: number; phase: 'idle' | 'walking' | 'harvesting' | 'returning'; route: [number, number][]; routeRemainingMs: number; target: { kind: 'plot' | 'tea'; c: number; r: number } | null }
/** Public physical appearance only. Inventory, energy count, bonuses and reservations stay private. */
export interface FarmHarvesterAppearance { id: string; c: number; r: number; phase: FarmHarvesterPhase; hasOutput: boolean; flowers: boolean; raisinActive: boolean; helpers: FarmHarvesterHelper[] }
export interface FarmHarvesterStation extends FarmHarvesterAppearance { revision: number; enabled: boolean; energy: number; slots: (FarmStack | null)[]; raisinDaysLeft: number; active: boolean }
export interface FarmHarvesterState { at: number; xp: number; requiredXp: number; qualified: boolean; stations: FarmHarvesterStation[] }
interface Request { t: 'farm'; id: string; c: number; r: number; expectedRevision: number; rid: string }
export type FarmHarvesterMsg =
 | (Request & { op: 'harvester-configure'; enabled: boolean; flowers: boolean })
 | (Request & { op: 'harvester-charge' | 'harvester-raisins' | 'harvester-pick' })
 | (Request & { op: 'harvester-take'; slot: number; item: string; expectedCount: number; quantity: number });
export interface FarmHarvesterEffect { id: string; stationId: string; helper: number; owner: number; c: number; r: number; kind: 'plot' | 'tea'; at: number; drops: { item: string; count: number }[] }
export interface FarmHarvesterMessage { t: 'farmHarvester'; owner: number; at: number; state?: FarmHarvesterState; appearance: FarmHarvesterAppearance[]; effects?: FarmHarvesterEffect[] }

/** Whole harvest preflight. Inputs are immutable; null means no partial insertion is permitted. */
export function farmHarvesterStore(slots: readonly (FarmStack | null)[], drops: readonly { item: string; count: number }[]): (FarmStack | null)[] | null {
 if (slots.length !== FARM_HARVESTER_RULES.slots || slots.some(s => s && (!s.item || !Number.isSafeInteger(s.count) || s.count < 1 || s.count > FARM_HARVESTER_RULES.stackMax))) return null;
 const next = slots.map(s => s ? { ...s } : null);
 for (const drop of drops) {
  if (!drop.item || !Number.isSafeInteger(drop.count) || drop.count < 1) return null;
  let remaining = drop.count;
  for (const slot of next) if (slot?.item === drop.item) { const take = Math.min(remaining, FARM_HARVESTER_RULES.stackMax - slot.count); slot.count += take; remaining -= take; }
  for (let i = 0; remaining && i < next.length; i++) if (!next[i]) { const take = Math.min(remaining, FARM_HARVESTER_RULES.stackMax); next[i] = { item: drop.item, count: take }; remaining -= take; }
  if (remaining) return null;
 }
 return next;
}
