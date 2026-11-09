/// <reference lib="webworker" />
/**
 * Paint worker: building sprites and ground chunks are pure pixel work, so they are painted here and the raw
 * buffers are transferred back; the main thread only wraps them in canvases (no multi-hundred-ms frame stalls
 * when a big building or a fresh chunk streams in).
 */
import { World, type CampusBuilding, type CampusMeta, type Season } from '@cziu/shared';
import { paintBuildingData, spriteTransfer, type PaintMode } from './buildings';
import { GroundPainter } from './ground';

export type PaintRequest =
  | { type: 'init'; meta: CampusMeta; grid: Uint8Array; season: Season }
  | { type: 'building'; id: number; b: CampusBuilding; mode: PaintMode }
  | { type: 'chunk'; i: number; j: number };

let ground: GroundPainter | null = null;

self.onmessage = (e: MessageEvent<PaintRequest>) => {
  const m = e.data;
  if (m.type === 'init') {
    ground = new GroundPainter(new World(m.meta, m.grid), m.season);
  } else if (m.type === 'building') {
    const d = paintBuildingData(m.b, m.mode);
    (self as DedicatedWorkerGlobalScope).postMessage({ type: 'building', id: m.id, mode: m.mode, d }, spriteTransfer(d));
  } else if (m.type === 'chunk' && ground) {
    const img = ground.paintChunkData(m.i, m.j);
    (self as DedicatedWorkerGlobalScope).postMessage({ type: 'chunk', i: m.i, j: m.j, img }, [img.data.buffer]);
  }
};
