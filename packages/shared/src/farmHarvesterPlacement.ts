import { farmCellSpace, farmDeviceCellValid, type FarmView } from './farming';
import { farmFacilityCells } from './farmFacilityFootprint';
import { farmHarvesterDoor, FARM_HARVESTER_RULES } from './farmHarvester';
import { farmGiantContains } from './farmGiants';
import { farmRestorationCell } from './farmRestoration';
import { farmGreenhouseExteriorCell } from './farmProgression';
import { farmPlacementProblem, farmSceneRoute, type FarmPlacementSnapshot } from './farmPlacement';

export function farmHarvesterPlacementProblem(view: FarmPlacementSnapshot, c: number, r: number, occupants: readonly { x: number; y: number }[] = []): string | null {
 if (view.space === 'greenhouse' || farmCellSpace(c, r) !== 'field') return '收获小站只能摆在本人露天菜园';
 if ((view.facilities?.filter(f => f.kind === 'harvester_hut').length ?? 0) >= FARM_HARVESTER_RULES.maxStations) return '每个菜园最多两座收获小站';
 const occupied = [...view.plots, ...(view.devices ?? []), ...(view.facilities ?? []).flatMap(f => farmFacilityCells(f).map(([c, r]) => ({ c, r }))), ...(view.debris ?? []), ...(view.trees ?? []), ...(view.woodTrees ?? []), ...(view.pots ?? []), ...(view.tea ?? []), ...(view.decorations ?? []), ...(view.flooring ?? [])];
 for (const [x, y] of farmFacilityCells({ kind: 'harvester_hut', c, r })) if (!farmDeviceCellValid(x, y) || farmCellSpace(x, y) !== 'field' || occupied.some(p => p.c === x && p.r === y) || view.giants?.some(g => farmGiantContains(g, x, y)) || view.tools?.greenhouseOwned && farmGreenhouseExteriorCell(x, y) || (view.restoration ?? view.tools?.restoration)?.reserved && farmRestorationCell(x, y)) return '小站的3×2格须空旷，不能覆盖耕地、道路、植株或设施';
 const after = { ...view, facilities: [...(view.facilities ?? []), { id: 'harvester-preview', kind: 'harvester_hut' as const, c, r }] }, problem = farmPlacementProblem(view, after, occupants); if (problem) return problem;
 return farmSceneRoute(after, { x: 231, y: 212 }, farmHarvesterDoor(c, r)) ? null : '小站南侧入口要留出能走到的通道';
}
export type FarmHarvesterPlacementView = Pick<FarmView, 'plots'> & FarmPlacementSnapshot;
