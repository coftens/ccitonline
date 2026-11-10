import type { FarmSpace } from './farmProgression';
export const INVENTORY_RULES = { stackMax: 999, minimumSlots: 64, rowSlots: 8, protectedSlots: 8 } as const;
export const INVENTORY_TOOLS = ['farm_tool_hoe','farm_tool_water','farm_tool_harvest','farm_tool_pickaxe','farm_tool_axe','farm_tool_scythe'] as const;
export const isInventoryTool = (item: string) => (INVENTORY_TOOLS as readonly string[]).includes(item);
/** count zero is a depleted bag reservation; tool entries are permanent and cannot leave the bag. */
export interface InventoryStack { stackId: string; item: string; count: number }
export type InventoryContainer = { kind: 'bag' } | { kind: 'chest'; id: string; c: number; r: number; space: FarmSpace };
export interface InventoryState { revision: number; slots: (InventoryStack | null)[] }
export const CHEST_COLORS = ['natural','terracotta','orange','wheat','leaf','teal','blue','violet','rose','silver','charcoal'] as const;
export type ChestColor = typeof CHEST_COLORS[number];
export const CHEST_COLOR_VALUES: Record<ChestColor, string> = { natural:'#b98449',terracotta:'#ad5746',orange:'#d58939',wheat:'#c9b253',leaf:'#71914e',teal:'#4f9188',blue:'#587ca8',violet:'#8a6b9e',rose:'#b96d86',silver:'#a2aaa9',charcoal:'#5a626c' };
export interface InventoryContainerState extends InventoryState { container: InventoryContainer; name?: string; color?: ChestColor }
/** The server validates both physical index and stable identity, never an item-only guess. */
export interface InventorySlotRef { container: InventoryContainer; revision: number; index: number; stack: InventoryStack | null }
export type InventorySort = 'category' | 'quantity' | 'merge';
export type InventoryMsg =
 | { t:'inventory';op:'state';rid:string;containers?:InventoryContainer[] }
 | { t:'inventory';op:'swap';rid:string;source:InventorySlotRef;target:InventorySlotRef }
 | { t:'inventory';op:'transfer';rid:string;source:InventorySlotRef;target:InventorySlotRef;quantity:number }
 | { t:'inventory';op:'sort';rid:string;container:InventoryContainer;revision:number;mode:InventorySort;protectHotbar?:boolean }
 | { t:'inventory';op:'chest-style';rid:string;container:Extract<InventoryContainer,{kind:'chest'}>;revision:number;color:ChestColor;name:string };
export interface InventoryMessage { t:'inventory';rid:string;accepted:boolean;reason?:string;bag:InventoryState|null;containers:InventoryContainerState[] }
export const inventoryContainerKey = (c:InventoryContainer) => c.kind==='bag'?'bag':`chest:${c.id}:${c.space}:${c.c}:${c.r}`;
