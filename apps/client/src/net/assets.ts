import { inflateGrid, type CampusMeta } from '@cziu/shared';
import { unzlibSync } from 'fflate';

/** Bound both headers and body reads; a failed CDN request gets one fresh attempt. */
async function readAsset<T>(url: string, read: (response: Response) => Promise<T>, attempts = 2, timeoutMs = 12000): Promise<T> {
  let failure: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: attempt ? 'reload' : 'no-cache' });
      if (!response.ok) throw new Error(`资源下载失败（HTTP ${response.status}）`);
      return await read(response);
    } catch (error) {
      failure = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw failure;
}

export const assetJson = <T>(url: string): Promise<T> => readAsset(url, response => response.json() as Promise<T>);

export async function loadCampus(base: string, progress: (text: string) => void) {
  progress('正在下载校园地图……');
  const [meta, bin] = await Promise.all([
    assetJson<CampusMeta>(`${base}campus/campus.json`),
    readAsset(`${base}campus/campus.bin`, response => response.arrayBuffer()),
  ]);
  progress('地图已下载，正在准备校园……');
  // Older embedded browsers do not expose DecompressionStream.
  const grid = typeof DecompressionStream === 'function' ? await inflateGrid(bin) : unzlibSync(new Uint8Array(bin));
  if (!meta.grid || grid.length !== meta.grid.width * meta.grid.height) throw new Error('地图数据不完整，请重新载入');
  return { meta, grid };
}
