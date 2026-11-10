import type { FarmFertilizerKind } from '@cziu/shared';
import { farmPotArt, farmPotFrontArt, farmTeaArt } from './farmGardenArt';
import { farmCropArt, FARM_CROP_FOOT_Y } from './farming';

export const DORM_GARDEN_ART = { width: 20, height: 26, footX: 10, footY: 25, scale: 1, sourceScale: .3125, potWidth: 10, surfaceLift: 8, plantLift: 15 } as const;
export interface DormGardenArtState {
  wet?: boolean; fertilizer?: FarmFertilizerKind | null;
  /** Crown leans into the room while the root and pot stay fixed on the narrow table. */
  lean?: 'left' | 'right';
  plant?: { kind: 'crop'; crop: string; stage: number; regrowing?: boolean; withered?: boolean } | { kind: 'tea'; stage: number; hasLeaves: boolean } | null;
}

/** A stable integer canvas for a narrow authored desk. Source crop roots meet the same soil collar as farm pots. */
export function dormGardenPotArt(state: DormGardenArtState = {}): HTMLCanvasElement {
  const source = document.createElement('canvas'); source.width = 64; source.height = 80;
  const ctx = source.getContext('2d')!; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(farmPotArt(!!state.wet, state.fertilizer), 16, 48);
  if (state.plant) {
    const plant = state.plant.kind === 'tea' ? farmTeaArt(state.plant.stage, state.plant.hasLeaves) : farmCropArt(state.plant.crop, state.plant.stage, !!state.plant.regrowing);
    if (state.plant.kind === 'crop' && state.plant.withered) {
      const pc = plant.getContext('2d')!, pixels = pc.getImageData(0, 0, plant.width, plant.height);
      for (let i = 0; i < pixels.data.length; i += 4) if (pixels.data[i + 3]) { const p = pixels.data, shade = p[i] * .35 + p[i + 1] * .5 + p[i + 2] * .15; p[i] = Math.round(40 + shade * .55); p[i + 1] = Math.round(27 + shade * .33); p[i + 2] = Math.round(17 + shade * .2); }
      pc.putImageData(pixels, 0, 0);
    }
    const rootY = 79 - DORM_GARDEN_ART.plantLift, top = rootY - FARM_CROP_FOOT_Y, direction = state.lean === 'left' ? -1 : 1;
    // Preserve the supplied scale and root collar; a slight row-wise lean exposes the original laptop beside the leaves.
    for (let y = 0; y < plant.height; y++) {
      const shift = Math.round(Math.max(0, Math.min(15, (FARM_CROP_FOOT_Y - y) * .75))) * direction;
      ctx.drawImage(plant, 0, y, plant.width, 1, (64 - plant.width) / 2 + shift, top + y, plant.width, 1);
    }
  }
  ctx.drawImage(farmPotFrontArt(), 16, 48);
  const canvas = document.createElement('canvas'); canvas.width = DORM_GARDEN_ART.width; canvas.height = DORM_GARDEN_ART.height;
  const c = canvas.getContext('2d')!; c.imageSmoothingEnabled = false; c.drawImage(source, 0, 0, 20, 25); return canvas;
}
