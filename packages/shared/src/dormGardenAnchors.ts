import entries from './dormGardenAnchorCatalog.json';
import { floorRoute, type Interiors } from './interior';
import { isStudentDorm } from './dormRooms';

export type GardenDormAnchorId = 'desk-a' | 'desk-b';
export interface GardenDormAnchorRef { b: string; f: number; room: number; anchor: GardenDormAnchorId }
export interface DormGardenAnchor {
  ref: GardenDormAnchorRef;
  /** Pot foot in world metres, at the south edge of the authored desk; lift surfaceLift pixels after projection. */
  x: number; y: number; plantLift: number; surfaceLift: number; renderScale: number;
  interactionPoint: { x: number; y: number };
  geometryVersion: string; deskKey: string;
  desk: { x: number; y: number; w: number; d: number; v: number };
}
export const DORM_GARDEN_GEOMETRY_VERSION = 'dorm-end-desks-v1';
const key = (b: string, f: number, room: number) => `${b}:${f}:${room}`;
// Keep this large authoring catalog out of consumers that never resolve a dorm desk (for example the paint worker).
let catalog: Map<string, (typeof entries)[number]> | undefined;
const catalogRow = (b: string, f: number, room: number) => {
  catalog ??= new Map(entries.map(row => [key(row.b, row.f, row.room), row]));
  return catalog.get(key(b, f, room));
};
const exact = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= .00001;

/** Geometry only. Server ownership/binding/controller checks are a separate required authority layer. */
export function resolveDormGardenAnchor(interiors: Interiors, ref: GardenDormAnchorRef): DormGardenAnchor | null {
  if (!ref || typeof ref.b !== 'string' || !Number.isSafeInteger(ref.f) || !Number.isSafeInteger(ref.room) || ref.f < 0 || ref.room < 0 || !['desk-a', 'desk-b'].includes(ref.anchor)) return null;
  const row = catalogRow(ref.b, ref.f, ref.room), building = interiors.get(ref.b);
  if (!row?.enabled || row.geometryVersion !== DORM_GARDEN_GEOMETRY_VERSION || !building || ref.f >= building.floors) return null;
  const layout = building.at(ref.f), room = layout.roomById.get(ref.room), floor = building.floor(ref.f);
  if (!room || !isStudentDorm(ref.b, ref.f, room) || !exact(room.x, row.roomCenter.x) || !exact(room.y, row.roomCenter.y)) return null;
  const anchor = row.anchors.find(a => a.anchor === ref.anchor); if (!anchor) return null;
  const matches = floor.items.filter(i => i.t === 'dorm_desk' && exact(i.x, anchor.desk.x) && exact(i.y, anchor.desk.y));
  if (matches.length !== 1) return null;
  const desk = matches[0], use = anchor.interactionPoint;
  if (!exact(desk.w, anchor.desk.w) || !exact(desk.d, anchor.desk.d) || desk.v !== anchor.desk.v || layout.roomAt(desk.x, desk.y)?.id !== ref.room || layout.roomAt(use.x, use.y)?.id !== ref.room || floor.circleBlocked(use.x, use.y, .3)) return null;
  const start = floor.nearestFree(room.x, room.y, .3, 3);
  if (!start || layout.roomAt(start.x, start.y)?.id !== ref.room) return null;
  const route = floorRoute(floor, start, [use], .4);
  const end = route?.at(-1); if (!end || Math.hypot(end[0] - use.x, end[1] - use.y) > .4) return null;
  return { ref: { ...ref }, x: anchor.x, y: anchor.y, plantLift: anchor.plantLift, surfaceLift: anchor.surfaceLift, renderScale: anchor.renderScale,
    interactionPoint: { ...use }, geometryVersion: row.geometryVersion, deskKey: anchor.deskKey, desk: { ...anchor.desk } };
}

/** Lists only explicitly enabled, still-matching addresses; no nearest-desk or array-index fallback. */
export function listDormGardenAnchors(interiors: Interiors, room: Omit<GardenDormAnchorRef, 'anchor'>): DormGardenAnchor[] {
  return (['desk-a', 'desk-b'] as const).flatMap(anchor => { const result = resolveDormGardenAnchor(interiors, { ...room, anchor }); return result ? [result] : []; });
}

/** Current authoritative indoor position, same room, three metres, and reachable without crossing a wall. */
export function dormGardenActorProblem(interiors: Interiors, ref: GardenDormAnchorRef, actor: { b: string | null; f: number; x: number; y: number }): string | null {
  const anchor = resolveDormGardenAnchor(interiors, ref); if (!anchor) return '这个桌沿盆位暂时不可用，盆栽会保留';
  if (actor.b !== ref.b || actor.f !== ref.f || !Number.isFinite(actor.x + actor.y)) return '请走到绑定宿舍的这一层再操作盆栽';
  const floor = interiors.floor(ref.b, ref.f)!, layout = floor.b, use = anchor.interactionPoint;
  if (layout.roomAt(actor.x, actor.y)?.id !== ref.room || floor.circleBlocked(actor.x, actor.y, .3) || Math.hypot(actor.x - use.x, actor.y - use.y) > 3) return '走近本人盆栽的桌沿再操作';
  const route = floorRoute(floor, actor, [use], .4), end = route?.at(-1);
  return end && Math.hypot(end[0] - use.x, end[1] - use.y) <= .4 ? null : '桌沿前的通道暂时不通，盆栽会保留';
}
