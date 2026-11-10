import type {FarmEnchantmentState} from './farmEnchantments';
import type { FarmPlot } from './farming';
import type { FarmFertilizerKind, FarmSpace } from './farmProgression';
import type { FarmSeedGroupId } from './farmSeedGroups';
import type { FarmTeaView } from './farmTea';
import type { DormGardenAnchor, GardenDormAnchorRef } from './dormGardenAnchors';

/** An existing pot has exactly one address. Dorm addresses never carry farm coordinates. */
export type GardenPotLocation =
  | { kind: 'farm'; space: FarmSpace; c: number; r: number }
  | ({ kind: 'dorm' } & GardenDormAnchorRef);
export type GardenDormLocation = Extract<GardenPotLocation, { kind: 'dorm' }>;
export type GardenCropContents = Omit<FarmPlot, 'c' | 'r'>;
export type GardenTeaContents = Omit<FarmTeaView, 'c' | 'r'>;
export interface GardenPotContents {
  plantId: string | null; crop: GardenCropContents | null;
  fertilizer: FarmFertilizerKind | null; moistUntil: number; retainsWater: boolean;
  tea: GardenTeaContents | null;
}
export interface DormGardenBinding { b: string; f: number; room: number; revision: number }
export interface DormGardenPotView {
  id: string; revision: number; location: GardenDormLocation; contents: GardenPotContents;
  access: 'ready' | 'anchor-unavailable';
}
export interface GardenMoveIntent {
  id: string; potId: string; source: GardenPotLocation; revision: number; expiresAt: number;
  plantId: string | null; cycle: string | null; teaId: string | null; teaRevision: number | null;
  contents: GardenPotContents; recovery: boolean;
}
export interface GardenTools { enchantments?:FarmEnchantmentState; claimed: boolean; water: number; waterLeft: number; waterMax: number; scythe: number }
export interface GardenState {
  owner: number; at: number; binding: DormGardenBinding | null;
  /** The bound room's currently valid two anchors; private to this account. */
  anchors: DormGardenAnchor[]; pots: DormGardenPotView[]; intent: GardenMoveIntent | null;
  /** A supported room the actor currently occupies, offered for initial binding or an empty-room change. */
  candidate: { b: string; f: number; room: number; anchors: DormGardenAnchor[] } | null;
  tools: GardenTools;
}
export interface GardenEffect {
  id: string; by: number; at: number; potId: string; location: GardenPotLocation;
  tool: 'seed' | 'water' | 'harvest' | 'scythe' | 'axe' | 'move' | 'pick';
  actorX: number; actorY: number; x: number; y: number; dir: number; grade: number;
  drops?: { item: string; count: number }[]; from?: GardenPotLocation;
}
interface GardenPotRequest {
  t: 'garden'; id: string; toolRevision?: number; location: GardenDormLocation;
  expectedRevision: number; plantId: string | null; rid: string;
}
export type GardenMsg =
  | { t: 'garden'; op: 'state'; rid?: string }
  | { t: 'garden'; op: 'bind'; b: string; f: number; room: number; expectedRevision: number; rid: string }
  | { t: 'garden'; op: 'move-begin'; id: string; location: GardenPotLocation; expectedRevision: number; rid: string }
  | { t: 'garden'; op: 'recovery-begin'; id: string; location: GardenDormLocation; expectedRevision: number; rid: string }
  | { t: 'garden'; op: 'move-commit'; intentId: string; target: GardenPotLocation; rid: string }
  | { t: 'garden'; op: 'move-cancel'; intentId: string; rid: string }
  | (GardenPotRequest & { op: 'pot-water' })
  | (GardenPotRequest & { op: 'pot-seed'; item: string; crop?: string; seedSource?: FarmSeedGroupId })
  | (GardenPotRequest & { op: 'pot-fertilize'; item: string; kind: FarmFertilizerKind })
  | (GardenPotRequest & { op: 'pot-harvest'; tool: 'hand' | 'scythe' })
  | (GardenPotRequest & { op: 'pot-clear'; confirm: true })
  | (GardenPotRequest & { op: 'pot-pick'; discardFertilizer?: boolean })
  | (GardenPotRequest & { op: 'tea-plant'; item: 'farm_tea_sapling' })
  | (GardenPotRequest & { op: 'tea-harvest' | 'tea-remove'; teaId: string; expectedTeaRevision: number; confirm?: true });
/** Only the requesting controller receives private pots and their action feedback. */
export interface GardenMessage {
  t: 'garden'; state: GardenState | null; rid?: string; ok?: boolean; toast?: string; effect?: GardenEffect;
}
export const GARDEN_MOVE_INTENT_MS = 300_000;
export function gardenLocationEqual(a: GardenPotLocation, b: GardenPotLocation): boolean {
  return a.kind === 'farm' ? b.kind === 'farm' && a.space === b.space && a.c === b.c && a.r === b.r
    : b.kind === 'dorm' && a.b === b.b && a.f === b.f && a.room === b.room && a.anchor === b.anchor;
}
