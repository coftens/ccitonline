import type { DatabaseSync } from 'node:sqlite';
import { farmCellSpace, farmCellCenter, resolveDormGardenAnchor, type GardenPotLocation, type GardenDormLocation, type Interiors, type DormGardenAnchor } from '@cziu/shared';

export interface FarmPotAddress { location_kind: 'farm'; farm_space: 'field' | 'greenhouse'; c: number; r: number; dorm_b: null; dorm_f: null; dorm_room: null; dorm_anchor: null }
export interface DormPotAddress { location_kind: 'dorm'; farm_space: null; c: null; r: null; dorm_b: string; dorm_f: number; dorm_room: number; dorm_anchor: 'desk-a' | 'desk-b' }
export type PotAddress = FarmPotAddress | DormPotAddress;
export function potLocation(p: PotAddress): GardenPotLocation {
  if (p.location_kind === 'dorm') return { kind: 'dorm', b: p.dorm_b, f: p.dorm_f, room: p.dorm_room, anchor: p.dorm_anchor };
  if (!Number.isInteger(p.c) || !Number.isInteger(p.r) || farmCellSpace(p.c, p.r) !== p.farm_space) throw Error('Invalid farm pot address; preserve original asset');
  return { kind: 'farm', space: p.farm_space, c: p.c, r: p.r };
}
export const potIndoors = (p: PotAddress) => { const location = potLocation(p); return location.kind === 'dorm' || location.space === 'greenhouse'; };
export type GardenResolvedLocation = {
  location: GardenPotLocation; environment: 'indoor' | 'outdoor'; access: 'ready' | 'anchor-unavailable';
  target: { kind: 'farm'; x: number; y: number; c: number; r: number } | { kind: 'dorm'; anchor: DormGardenAnchor | null };
};
export class GardenLocationResolver {
  interiors?: Interiors;
  constructor(private readonly db: DatabaseSync) {}
  resolve(location: GardenPotLocation): GardenResolvedLocation {
    if (location.kind === 'farm') {
      if (!Number.isInteger(location.c) || !Number.isInteger(location.r) || farmCellSpace(location.c, location.r) !== location.space) throw Error('Invalid farm garden location');
      return { location, environment: location.space === 'greenhouse' ? 'indoor' : 'outdoor', access: 'ready', target: { kind: 'farm', ...farmCellCenter(location.c, location.r), c: location.c, r: location.r } };
    }
    const anchor = this.interiors ? resolveDormGardenAnchor(this.interiors, location) : null;
    return { location, environment: 'indoor', access: anchor ? 'ready' : 'anchor-unavailable', target: { kind: 'dorm', anchor } };
  }
  resolvePot(owner: number, id: string): GardenResolvedLocation | null {
    const row = this.db.prepare('select * from farm_pots where owner=? and id=?').get(owner, id) as PotAddress | undefined;
    return row ? this.resolve(potLocation(row)) : null;
  }
  resolveTea(owner: number, id: string): GardenResolvedLocation | null {
    const row = this.db.prepare('select c,r,pot_id from farm_tea_bushes where owner=? and id=?').get(owner, id) as { c: number | null; r: number | null; pot_id: string | null } | undefined;
    if (!row) return null;
    if (row.pot_id) { const pot = this.resolvePot(owner, row.pot_id); if (!pot) throw Error('Tea host missing; preserve original bush'); return pot; }
    const space = farmCellSpace(row.c!, row.r!); if (!space) throw Error('Invalid ground tea address');
    return this.resolve({ kind: 'farm', space, c: row.c!, r: row.r! });
  }
}
export const gardenDormAddress = (location: GardenDormLocation): DormPotAddress => ({ location_kind: 'dorm', farm_space: null, c: null, r: null, dorm_b: location.b, dorm_f: location.f, dorm_room: location.room, dorm_anchor: location.anchor });
