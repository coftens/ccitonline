import type { BuildingRing, CampusBuilding, CampusLabel, CampusMeta, Interiors } from '@cziu/shared';
import { buildingTopM, HEIGHT_SCALE } from '../art/buildings';

/** Even-odd footprint membership, including courtyard holes. */
export function inBuildingRings(rings: Pick<BuildingRing, 'pts'>[], x: number, y: number): boolean {
  let inside = false;
  for (const { pts } of rings) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
function segmentDistance(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
}

/** A painted shell can contain several named buildings; its renderer ID is not a place name. */
export class BuildingPicker {
  private readonly entries;
  constructor(meta: CampusMeta) {
    this.entries = meta.buildings.flatMap(b => {
      const ids = new Set([b.id, ...(b.doors ?? []).map(d => d.label)]);
      const labels = meta.labels.filter(l => ids.has(l.id) || b.names.includes(l.name));
      if (!labels.length) return [];
      const points = b.rings.flatMap(r => r.pts), h = buildingTopM(b);
      return [{ b, labels, h, x0: Math.min(...points.map(p => p[0])), x1: Math.max(...points.map(p => p[0])),
        y0: Math.min(...points.map(p => p[1])), y1: Math.max(...points.map(p => p[1])) }];
    });
  }
  /** Project through the visible roof/facade, then resolve its actual named wing on the ground. */
  at(mx: number, my: number, interiors: Interiors | null = null): CampusLabel | null {
    let best: CampusLabel | null = null, depth = -Infinity;
    for (const e of this.entries) {
      if (mx < e.x0 || mx > e.x1 || my < e.y0 - e.h * HEIGHT_SCALE || my > e.y1) continue;
      // Southern surfaces render last. Search front-to-back rather than accepting the first ground footprint.
      const end = Math.max(my, e.y0), start = Math.min(e.y1, my + e.h * HEIGHT_SCALE);
      for (let y = start; y >= end - .001; y -= .25) {
        if (!inBuildingRings(e.b.rings, mx, y)) continue;
        let h = e.b.floors * e.b.floorH;
        for (const part of e.b.parts) {
          if (part.rect ? mx >= part.rect[0] && mx <= part.rect[2] && y >= part.rect[1] && y <= part.rect[3]
            : part.circle && Math.hypot(mx - part.circle[0], y - part.circle[1]) <= part.circle[2]) h = part.floors * e.b.floorH;
        }
        if (e.b.roof === 'hip' || e.b.roof?.startsWith('shed') || e.b.parts.some(p => p.roof === 'hip' || p.roof?.startsWith('shed'))) h = e.h;
        if (y - my > h * HEIGHT_SCALE + .05) continue;
        if (y > depth) { best = this.wing(e.b, e.labels, mx, y, interiors); depth = y; }
        break;
      }
    }
    return best;
  }
  private wing(b: CampusBuilding, labels: CampusLabel[], x: number, y: number, interiors: Interiors | null) {
    if (labels.length === 1) return labels[0];
    // Dormitories have precise independent floor outlines even when their outside art is merged.
    const independent = labels.filter(l => {
      const plan = interiors?.get(l.id)?.plan;
      return plan?.host === b.id;
    });
    for (const label of independent) if (inBuildingRings(interiors!.get(label.id)!.plan.outline, x, y)) return label;
    const remaining = independent.length ? labels.filter(l => !independent.includes(l)) : labels;
    let best = remaining[0] ?? labels[0], distance = Infinity;
    for (const label of remaining.length ? remaining : labels) {
      const doors = (b.doors ?? []).filter(d => d.label === label.id);
      // Two entrances describe the wing's centre line better than the merged shell's centroid.
      let d = Math.hypot(x - label.x, y - label.y);
      for (const door of doors) {
        const anchor = { x: door.x - door.nx * 2, y: door.y - door.ny * 2 };
        d = Math.min(d, segmentDistance(x, y, label, anchor));
        for (const other of doors) if (other !== door) d = Math.min(d, segmentDistance(x, y, anchor, { x: other.x - other.nx * 2, y: other.y - other.ny * 2 }));
      }
      if (d < distance) { best = label; distance = d; }
    }
    return best;
  }
}
