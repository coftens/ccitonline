import type { FarmSeason } from '@cziu/shared';
import { farmAtlas, farmAtlasCrop } from './farmAssets';

export const FARM_TRUFFLE_PIG_ART = { width: 32, height: 32, scale: 1, footX: 16, footY: 31 } as const;
export const FARM_TRUFFLE_SHELTER_ART = { width: 64, height: 80, top: 2, scale: 1, footX: 32, footY: 79 } as const;
export const FARM_TRUFFLE_OBJECTS = { farm_truffle: 430, farm_truffle_oil: 432 } as const;
export type FarmTrufflePigPose = 'idle' | 'walk' | 'sniff' | 'look' | 'dig';
export interface FarmTrufflePigArtState { dir: 0 | 1 | 2 | 3; pose: FarmTrufflePigPose; frame: number }
const blank = (w = 32, h = 32) => {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  canvas.getContext('2d')!.imageSmoothingEnabled = false; return canvas;
};
const step = (frame: number, count = 4) => ((Math.floor(Number.isFinite(frame) ? frame : 0) % count) + count) % count;
const object = (id: number) => farmAtlasCrop('objects', id % 24 * 16, Math.floor(id / 24) * 16, 16, 16);

/** Three native walk rows, three idle directions, and a mirrored right row for left. */
function pigSource(dir: 0 | 1 | 2 | 3, frame: number, idle: boolean) {
  const row = dir === 0 ? 0 : dir === 3 ? 2 : 1, index = step(frame);
  const col = idle ? dir === 0 ? index === 3 ? 1 : 0 : dir === 3 ? 3 : 2 : index;
  const source = farmAtlasCrop('trufflePig', col * 32, (idle ? 3 : row) * 32, 32, 32);
  if (dir !== 1) return source;
  const mirrored = blank(), c = mirrored.getContext('2d')!;
  c.translate(32, 0); c.scale(-1, 1); c.drawImage(source, 0, 0); return mirrored;
}

/** Sniff/look/dig are local poses composed from the supplied pig, not an original truffle animation strip. */
export function farmTrufflePigArt(state: FarmTrufflePigArtState, season: FarmSeason = 'summer', wet = false): HTMLCanvasElement {
  const canvas = blank(), c = canvas.getContext('2d')!, phase = step(state.frame);
  const looking = state.pose === 'look' && (phase === 1 || phase === 2);
  const dir = looking ? state.dir === 3 ? 2 : state.dir === 0 ? 1 : 0 : state.dir;
  const source = pigSource(dir, state.frame, state.pose !== 'walk');
  const lowered = state.pose === 'sniff' || state.pose === 'dig';
  if (lowered) {
    const bob = state.pose === 'dig' ? phase % 2 ? 2 : 1 : [0, 1, 1, 0][phase];
    c.drawImage(source, 0, 0);
    if (dir === 1 || dir === 2) {
      // Lower the native cheek and snout column by column. Hooves and shoulders stay planted.
      const start = dir === 1 ? 0 : 21;
      c.clearRect(start, 11, 11, 16);
      for (let i = 0; i < 11; i++) {
        const x = start + i, drop = Math.floor((dir === 1 ? 10 - i : i) / 3) + bob;
        c.drawImage(source, x, 11, 1, 16, x, 11 + drop, 1, 16);
      }
    } else {
      // The face is lower in front; looking north exposes a subtle shoulder dip instead of a false second face.
      const y = dir === 0 ? 14 : 4, h = dir === 0 ? 14 : 23;
      c.drawImage(source, 6, y, 21, h, 6, y + bob, 21, h);
    }
    // The snout stays pink; only a few soil crumbs touch its lower edge.
    if (state.pose === 'dig' && phase > 0) {
      c.fillStyle = '#75503c';
      for (const [x, y] of dir === 1 ? [[1, 24], [4, 26]] : dir === 2 ? [[29, 24], [27, 26]] : dir === 3 ? [[12, 8], [18, 8]] : [[12, 27], [18, 27]]) c.fillRect(x, y, 1, 1);
    }
  } else c.drawImage(source, 0, 0);
  if (wet || season === 'winter') {
    // Wet hooves / a dusting of snow on the feet; never recolour the whole pig or hide its face.
    c.save(); c.globalCompositeOperation = 'source-atop';
    c.fillStyle = wet ? '#705b4b66' : '#d3e3eacc'; c.fillRect(0, 29, 32, 2);
    c.restore();
    if (wet) { c.fillStyle = '#9db3b755'; c.fillRect(10, 31, 11, 1); }
  }
  return canvas;
}

/** Two-cell lean-to: original red roof, timber, hay and water trough, recomposed at a shorter height. */
export function farmTruffleShelterArt(season: FarmSeason = 'summer', wet = false): HTMLCanvasElement {
  const source = farmAtlas('truffleShelterParts'); if (!source) throw Error('Truffle shelter source is not loaded');
  const canvas = blank(64, 80), c = canvas.getContext('2d')!;
  c.fillStyle = '#30251644'; c.fillRect(3, 71, 58, 7); c.fillRect(7, 78, 50, 1);
  // Preserve material pixels at 1:1. Overlapping slices shorten the wall rather than flattening the entire building.
  c.drawImage(source, 0, 78, 64, 18, 0, 60, 64, 18);
  c.drawImage(source, 0, 42, 64, 36, 0, 30, 64, 36);
  c.drawImage(source, 0, 0, 64, 43, 0, 2, 64, 43);
  // Reuse the original rail ends and posts to support the lowered front eave.
  c.drawImage(source, 0, 45, 8, 33, 0, 40, 8, 33);
  c.drawImage(source, 58, 43, 6, 35, 58, 39, 6, 35);
  // Open straw bed, a small ration bag, drinking water and two worn stepping stones ground the south entrance.
  c.drawImage(source, 3, 80, 13, 14, 8, 62, 13, 14);
  c.drawImage(object(262), 0, 0, 16, 16, 25, 65, 9, 9);
  c.drawImage(source, 50, 60, 10, 11, 49, 48, 10, 11);
  c.fillStyle = '#826647'; c.fillRect(21, 75, 13, 3); c.fillRect(36, 76, 12, 2);
  c.fillStyle = '#b99e75'; c.fillRect(22, 75, 11, 1); c.fillRect(37, 76, 10, 1);
  if (season === 'winter') {
    // Deliberate campus winter trim, following the source roof slope and leaving the doorway open.
    const edge = [[2, 17, 9], [11, 14, 10], [21, 11, 11], [32, 8, 11], [43, 5, 10], [53, 2, 9]];
    for (const [x, y, w] of edge) { c.fillStyle = '#b4ced9'; c.fillRect(x, y, w, 3); c.fillStyle = '#ecf4ef'; c.fillRect(x, y, w - 1, 2); }
    c.fillStyle = '#c1d4d8'; c.fillRect(4, 75, 13, 2); c.fillRect(52, 73, 9, 2);
    c.fillStyle = '#f0f5e8'; c.fillRect(5, 74, 10, 2); c.fillRect(53, 72, 7, 2);
  }
  if (wet) {
    c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#24392c22'; c.fillRect(0, 62, 64, 16); c.restore();
    c.fillStyle = '#a4b8b866'; c.fillRect(16, 76, 5, 1); c.fillRect(44, 77, 8, 1);
    c.fillStyle = '#c1d2d1'; c.fillRect(52, 51, 5, 1); c.fillRect(50, 54, 3, 1);
    c.fillStyle = '#9db3b7aa'; c.fillRect(4, 46, 1, 2); c.fillRect(59, 31, 1, 2);
  }
  return canvas;
}

/** Ground disturbance only: no private truffle type or quality is exposed before the accepted pickup. */
export function farmTruffleSpotArt(status: 'sniffing' | 'ready' | 'dig', frame = 0): HTMLCanvasElement {
  const canvas = blank(), c = canvas.getContext('2d')!, phase = step(frame);
  const earth = farmAtlas('soil'); if (!earth) throw Error('Truffle soil source is not loaded');
  c.save(); c.beginPath();
  c.moveTo(8, 17); c.lineTo(22, 17); c.lineTo(27, 21); c.lineTo(26, 26); c.lineTo(20, 29); c.lineTo(9, 28); c.lineTo(5, 25); c.lineTo(5, 21); c.closePath(); c.clip();
  c.drawImage(earth, 16, 16, 32, 32, 3, 12, 26, 20); c.restore();
  c.fillStyle = '#51382099'; c.fillRect(8, 26, 5, 1); c.fillRect(21, 26, 4, 1); c.fillRect(12, 28, 9, 1);
  c.fillStyle = '#79502e'; c.fillRect(10, 21, 3, 2); c.fillRect(19, 23, 3, 2);
  c.fillStyle = '#d9ad60'; c.fillRect(9, 20, 3, 1); c.fillRect(18, 22, 4, 1);
  if (status !== 'sniffing') {
    c.fillStyle = '#63412b'; c.fillRect(13, 20, 7, 1); c.fillRect(16, 21, 2, 4); c.fillRect(11, 24, 5, 1); c.fillRect(18, 24, 4, 1);
    c.fillStyle = '#e1b76d'; c.fillRect(13, 19, 5, 1); c.fillRect(18, 23, 3, 1);
  }
  if (status === 'sniffing') {
    c.fillStyle = '#996b3c'; c.fillRect(13 + phase % 2, 21, 3, 1); c.fillRect(18, 23 - phase % 2, 2, 1);
  } else if (status === 'dig') {
    // Matching dirt particles rise and settle over four discrete frames; the item flies in the gameplay layer.
    const lift = [0, 5, 8, 3][phase];
    for (const [x, y, dx] of [[9, 20, -1], [22, 20, 1], [14, 18, -1], [19, 19, 1]]) {
      const px = x + dx * phase, py = y - lift;
      c.fillStyle = '#765032'; c.fillRect(px, py, 2, 2); c.fillStyle = '#bd9457'; c.fillRect(px, py, 1, 1);
    }
  }
  return canvas;
}

/** Campus recipes combine original food pixels with a real truffle-oil label; they are not native recipe sprites. */
export function farmTruffleItemArt(id: string): HTMLCanvasElement | null {
  if (id === 'farm_truffle_shelter') {
    const canvas = blank(), c = canvas.getContext('2d')!; c.drawImage(farmTruffleShelterArt(), 4, 1, 24, 30); return canvas;
  }
  if (id === 'farm_truffle_feed') {
    const canvas = object(246), c = canvas.getContext('2d')!;
    c.drawImage(object(262), 5, 6, 8, 8); c.fillStyle = '#73523b'; c.fillRect(4, 5, 8, 1); return canvas;
  }
  const source = id === 'farm_truffle_rice' ? 649 : id === 'farm_truffle_potato' ? 200 : id === 'farm_truffle_toast' ? 216 : null;
  if (source === null) return null;
  const canvas = object(source), c = canvas.getContext('2d')!;
  if (id === 'farm_truffle_potato') c.drawImage(object(192), 3, 3, 10, 10);
  c.drawImage(object(432), 8, 7, 8, 8); return canvas;
}
