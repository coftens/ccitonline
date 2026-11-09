import Phaser from 'phaser';
import { unzlibSync } from 'fflate';
import type { CampusBuilding } from '@cziu/shared';
import { hides, spriteBounds, type BuildingPiece, type BuildingSprite, type PaintMode } from '../art/buildings';
import { assetJson } from '../net/assets';

export const BAKED_BUILDINGS = new Set(['jxl_a', 'sx_a']);
interface Tile { file: string; width: number; height: number; ox: number; oy: number; pieces: BuildingPiece[] }
interface Manifest extends Omit<BuildingSprite, 'layers' | 'mask' | 'heights' | 'lows'> { occlusion: string; layers: Tile[] }
interface Entry {
  b: CampusBuilding; bounds: ReturnType<typeof spriteBounds>; generation: number; mode?: PaintMode;
  manifest?: Manifest; sprite?: BuildingSprite; loading: boolean; retryAt: number;
  shown: Map<number, { key: string; images: Phaser.GameObjects.Image[]; depths: number[] }>;
  pending: Set<number>; wanted: Set<number>;
}

/** The two largest buildings stream pre-rendered tiles instead of allocating the full sprite during play. */
export class BakedBuildings {
  private readonly entries: Entry[];
  occluding = false;
  constructor(private readonly scene: Phaser.Scene, buildings: CampusBuilding[]) {
    this.entries = buildings.filter(b => BAKED_BUILDINGS.has(b.id)).map(b => ({ b, bounds: spriteBounds(b), generation: 0, loading: false, retryAt: 0, shown: new Map(), pending: new Set(), wanted: new Set() }));
    scene.events.once('shutdown', () => { for (const e of this.entries) this.clear(e); });
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, player: { x: number; y: number }, mode: PaintMode, lifted: string | null, seeThrough: number) {
    const view = cam.worldView;
    const intersects = (x: number, y: number, w: number, h: number, margin: number) => x + w >= view.x - margin && x <= view.right + margin && y + h >= view.y - margin && y <= view.bottom + margin;
    this.occluding = false;
    for (const e of this.entries) {
      const near = cam.zoom >= .75 && intersects(e.bounds.x0, e.bounds.y0, e.bounds.x1 - e.bounds.x0, e.bounds.y1 - e.bounds.y0, 512);
      if (!near || e.mode !== mode) { this.clear(e); e.mode = mode; }
      if (!near) continue;
      if (!e.manifest) {
        if (!e.loading && performance.now() >= e.retryAt) this.load(e, mode);
        continue;
      }
      e.wanted = new Set(e.manifest.layers.flatMap((tile, n) => intersects(tile.ox, tile.oy, tile.width, tile.height, 256) ? [n] : []));
      for (const [n, shown] of e.shown) if (!e.wanted.has(n)) { shown.images.forEach(i => i.destroy()); this.remove(shown.key); e.shown.delete(n); }
      for (const n of e.wanted) if (!e.shown.has(n) && !e.pending.has(n) && e.pending.size < 2 && performance.now() >= e.retryAt) this.tile(e, n);
      const hidden = e.b.id !== lifted && !!e.sprite && hides(e.sprite, player.x, player.y, 26);
      this.occluding ||= hidden;
      for (const shown of e.shown.values()) shown.images.forEach((image, n) => {
        const target = e.b.id === lifted ? 0 : hidden && shown.depths[n] > player.y ? seeThrough : 1;
        image.setAlpha(Math.abs(target - image.alpha) < .03 ? target : image.alpha + (target - image.alpha) * .3);
      });
    }
  }

  private load(e: Entry, mode: PaintMode) {
    const generation = e.generation; e.loading = true;
    void assetJson<Manifest>(`${import.meta.env.BASE_URL}campus/baked-buildings/${e.b.id}/${mode}.json`).then(manifest => {
      if (generation !== e.generation) return;
      const pixels = unzlibSync(Uint8Array.from(atob(manifest.occlusion), c => c.charCodeAt(0))), n = manifest.fw * manifest.fh;
      if (pixels.length !== n * 5) throw new Error('Invalid building occlusion data');
      e.manifest = manifest;
      e.sprite = { ...manifest, layers: [], mask: pixels.slice(0, n), heights: new Uint16Array(pixels.buffer.slice(n, n * 3)), lows: new Uint16Array(pixels.buffer.slice(n * 3, n * 5)) };
    }).catch(() => { if (generation === e.generation) e.retryAt = performance.now() + 5000; }).finally(() => { if (generation === e.generation) e.loading = false; });
  }

  private tile(e: Entry, n: number) {
    const tile = e.manifest!.layers[n], generation = e.generation, mode = e.mode!;
    e.pending.add(n);
    const image = new Image();
    image.onload = () => {
      if (generation !== e.generation) { image.src = ''; return; }
      e.pending.delete(n);
      if (!e.wanted.has(n)) { image.src = ''; return; }
      const key = `baked_${e.b.id}_${mode}_${n}`;
      this.scene.textures.addImage(key, image);
      e.shown.set(n, { key, depths: tile.pieces.map(p => p.depth), images: tile.pieces.map(p =>
        this.scene.add.image(tile.ox, tile.oy, key).setOrigin(0, 0).setCrop(p.x, p.y, p.w, p.h).setDepth(p.depth).setName(`bld:${mode}`)) });
    };
    image.onerror = () => { if (generation === e.generation) { e.pending.delete(n); e.retryAt = performance.now() + 5000; } };
    image.src = `${import.meta.env.BASE_URL}campus/baked-buildings/${e.b.id}/${tile.file}`;
  }

  private clear(e: Entry) {
    if (!e.manifest && !e.loading && !e.shown.size) return;
    e.generation++; e.loading = false; e.pending.clear(); e.wanted.clear();
    for (const shown of e.shown.values()) { shown.images.forEach(i => i.destroy()); this.remove(shown.key); }
    e.shown.clear(); e.manifest = undefined; e.sprite = undefined;
  }

  private remove(key: string) {
    const images = this.scene.textures.get(key).source.map(source => source.image);
    this.scene.textures.remove(key);
    for (const image of images) if (image instanceof HTMLImageElement) image.src = '';
  }
}
