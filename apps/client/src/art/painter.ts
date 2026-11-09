import type { Season, World } from '@cziu/shared';

/** A paint worker (module worker, bundled by Vite), or null where workers are unavailable. */
export function makePaintWorker(world: World | null, season: Season = 'summer'): Worker | null {
  try {
    const w = new Worker(new URL('./paintWorker.ts', import.meta.url), { type: 'module' });
    if (world) w.postMessage({ type: 'init', meta: world.meta, grid: world.grid, season });
    return w;
  } catch {
    return null;
  }
}
