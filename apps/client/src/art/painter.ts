import type { Season, World } from '@cziu/shared';
import PaintWorker from './paintWorker?worker&inline';

/** A paint worker (module worker, bundled by Vite), or null where workers are unavailable. */
export function makePaintWorker(world: World | null, season: Season = 'summer'): Worker | null {
  try {
    const w = new PaintWorker();
    if (world) w.postMessage({ type: 'init', meta: world.meta, grid: world.grid, season });
    return w;
  } catch {
    return null;
  }
}
