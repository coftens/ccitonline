/**
 * Ground elevation (metres) where the ground is not flat: grand stairs, terraces, the sunken music plaza. Structure
 * painters register zones; characters (player, NPCs, other players) are drawn lifted by it, so walking up a stair or
 * down into the plaza shows. Collision stays 2D — the zones' edges that drop are solid boxes of their own.
 */
import { HEIGHT_SCALE } from '../art/buildings';
import { PX_PER_M } from '../art/ground';

export interface ElevZone {
  /** world metres [x0, y0, x1, y1] */
  box: [number, number, number, number];
  /** metres above the ground at (x, y), or null where the zone does not apply */
  at: (x: number, y: number) => number | null;
}

const zones: ElevZone[] = [];

export function addElevZones(list: ElevZone[]) {
  zones.push(...list);
}

export function elevAt(x: number, y: number): number {
  for (const z of zones) {
    if (x < z.box[0] || x > z.box[2] || y < z.box[1] || y > z.box[3]) continue;
    const v = z.at(x, y);
    if (v !== null) return v;
  }
  return 0;
}

/** Screen lift (world px, up is positive) of a character standing at (x, y) metres. */
export function liftPx(x: number, y: number): number {
  return zones.length ? Math.round(elevAt(x, y) * HEIGHT_SCALE * PX_PER_M) : 0;
}
