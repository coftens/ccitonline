import { inflateGrid, type CampusMeta } from '@cziu/shared';
import { unzlibSync } from 'fflate';
import { assetBytes, staticJson } from './staticAssets';

export const assetJson = staticJson;

export async function loadCampus(base: string, progress: (text: string) => void) {
  progress('正在下载校园地图……');
  const [meta, bin] = await Promise.all([
    assetJson<CampusMeta>(`${base}campus/campus.json`),
    assetBytes(`${base}campus/campus.bin`),
  ]);
  progress('地图已下载，正在准备校园……');
  // Older embedded browsers do not expose DecompressionStream.
  const grid = typeof DecompressionStream === 'function' ? await inflateGrid(bin) : unzlibSync(new Uint8Array(bin));
  if (!meta.grid || grid.length !== meta.grid.width * meta.grid.height) throw new Error('地图数据不完整，请重新载入');
  return { meta, grid };
}
