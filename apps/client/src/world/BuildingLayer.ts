import Phaser from 'phaser';
import type { CampusBuilding } from '@cziu/shared';
import { hides, materialize, paintBuilding, spriteBounds, type BuildingSprite, type PaintMode, type SpriteData } from '../art/buildings';
import { makePaintWorker } from '../art/painter';
import { DETAIL_ZOOM } from './GroundLayer';
import { removeStaticTexture, staticTexture } from '../rendering/texture';
import { mobileGraphics } from '../rendering/support';
import { BAKED_BUILDINGS, BakedBuildings } from './BakedBuildings';

interface Entry {
  b: CampusBuilding;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  sprite?: BuildingSprite;
  images?: Phaser.GameObjects.Image[];
  /** depth (south edge) of each image, for the see-through fade */
  depths?: number[];
  keys?: string[];
  /** a paint request is out at the worker */
  busy?: boolean;
  /** day / night variant the current images were painted in */
  mode?: PaintMode;
}

// px beyond the view: paint ahead of the camera, drop well behind it (scaled with the view on big screens)
const STREAM_MARGIN = 700;
const EVICT_MARGIN = 1400;
const IN_FLIGHT = 2;
const SEE_THROUGH = 0.62;

/** Streams extruded building sprites around the camera and fades the pieces that hide the player. */
export class BuildingLayer {
  private readonly entries: Entry[];
  private readonly worker: Worker | null;
  private inFlight = 0;
  private readonly mobile = mobileGraphics();
  private readonly baked: BakedBuildings;
  /** true while some building hides the player (the scene then shows the player's silhouette) */
  occluding = false;
  /** alpha of pieces that hide the player (the scene lowers it at entrances behind a building) */
  seeThrough = SEE_THROUGH;
  /** wanted variant; buildings in view are repainted when it changes (old images stay until the new arrive) */
  mode: PaintMode = 'day';
  /** V2: the building the player is inside — its roof and walls are lifted off (faded out) */
  lifted: string | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    buildings: CampusBuilding[],
  ) {
    this.entries = buildings.map((b) => ({ b, bounds: spriteBounds(b) }));
    this.baked = new BakedBuildings(scene, buildings);
    this.worker = makePaintWorker(null);
    this.worker?.addEventListener('message', (ev: MessageEvent<{ type: string; id: number; mode: PaintMode; d: SpriteData }>) => {
      if (ev.data.type !== 'building') return;
      this.inFlight--;
      const e = this.entries[ev.data.id];
      e.busy = false;
      // already painted synchronously (flush) in this variant, outdated variant, or scrolled far away meanwhile
      if ((e.images && e.mode === ev.data.mode) || ev.data.mode !== this.mode || !this.view || !this.inView(e, EVICT_MARGIN)) return;
      if (e.images) this.drop(e);
      this.attach(e, materialize(ev.data.d), ev.data.mode);
    });
    scene.events.once('shutdown', () => this.worker?.terminate());
  }

  get pending(): number {
    return this.entries.filter((e) => !BAKED_BUILDINGS.has(e.b.id) && (e.images === undefined || e.mode !== this.mode) && this.inView(e, STREAM_MARGIN)).length;
  }

  private view!: Phaser.Geom.Rectangle;

  private inView(e: Entry, m: number): boolean {
    const v = this.view;
    if (!v) return false;
    m = this.mobile ? (m === EVICT_MARGIN ? 512 : 256) : Math.max(m, Math.max(v.width, v.height) * (m === EVICT_MARGIN ? 1.1 : 0.5));
    return e.bounds.x1 >= v.x - m && e.bounds.x0 <= v.right + m && e.bounds.y1 >= v.y - m && e.bounds.y0 <= v.bottom + m;
  }

  /** Top of the tallest painted building at world px x/y (for label placement), if any. */
  roofTop(id: string): number | null {
    const e = this.entries.find((x) => x.b.id === id);
    return e ? e.bounds.y0 + 16 : null;
  }

  /** `sync` paints on this thread (tests / first frame) instead of asking the worker. */
  update(cam: Phaser.Cameras.Scene2D.Camera, player: { x: number; y: number }, sync = false) {
    this.view = cam.worldView;
    const detail = cam.zoom >= DETAIL_ZOOM;
    // nearest first
    // missing buildings first (nearest first), then stale day/night variants
    const order = this.entries
      .filter((e) => !BAKED_BUILDINGS.has(e.b.id) && detail && (!e.images || e.mode !== this.mode) && this.inView(e, STREAM_MARGIN))
      .sort((a, b) => (a.images ? 1e7 : 0) + dist(a, cam) - ((b.images ? 1e7 : 0) + dist(b, cam)));
    for (const e of order) {
      if (sync || !this.worker) {
        if (e.images) this.drop(e);
        this.attach(e, paintBuilding(e.b, this.mode), this.mode);
        if (!sync) break; // no worker: at most one building per frame
      } else if (!e.busy && this.inFlight < (this.mobile ? 1 : IN_FLIGHT)) {
        e.busy = true;
        this.inFlight++;
        this.worker.postMessage({ type: 'building', id: this.entries.indexOf(e), b: e.b, mode: this.mode });
      }
    }
    for (const e of this.entries) {
      if (!e.images) continue;
      if (!detail || !this.inView(e, EVICT_MARGIN)) this.drop(e);
    }
    // see-through: a building that really hides the player (footprint just south of the feet, tall enough)
    // fades its pieces that lie south of the player, Stardew-style
    this.baked.update(cam, player, this.mode, this.lifted, this.seeThrough);
    this.occluding = this.baked.occluding;
    for (const e of this.entries) {
      if (!e.images || !e.sprite) continue;
      const s = e.sprite;
      const near = player.x >= e.bounds.x0 - 8 && player.x <= e.bounds.x1 + 8 && player.y >= e.bounds.y0 && player.y <= e.bounds.y1;
      const lifted = e.b.id === this.lifted;
      const hidden = !lifted && near && hides(s, player.x, player.y, 26);
      this.occluding ||= hidden;
      e.images.forEach((img, k) => {
        const target = lifted ? 0 : hidden && e.depths![k] > player.y ? this.seeThrough : 1;
        if (img.alpha !== target) {
          const a = img.alpha + (target - img.alpha) * 0.3;
          img.setAlpha(Math.abs(target - a) < 0.03 ? target : a);
        }
      });
    }
  }

  flush(cam: Phaser.Cameras.Scene2D.Camera, player: { x: number; y: number }) {
    this.update(cam, player, true);
  }

  private attach(e: Entry, s: BuildingSprite, mode: PaintMode) {
    const base = `b_${e.b.id}_${Math.round(e.b.c[0])}_${Math.round(e.b.c[1])}_${mode}`;
    e.sprite = s;
    e.mode = mode;
    e.images = [];
    e.depths = [];
    e.keys = [];
    s.layers.forEach((layer, n) => {
      const key = `${base}_${n}`;
      staticTexture(this.scene, key, layer.canvas);
      e.keys!.push(key);
      for (const p of layer.pieces) {
        // the name tells DayNight whether the night tint is already baked in
        e.images!.push(this.scene.add.image(layer.ox, layer.oy, key).setOrigin(0, 0).setCrop(p.x, p.y, p.w, p.h).setDepth(p.depth).setName(`bld:${mode}`));
        e.depths!.push(p.depth);
      }
    });
  }

  private drop(e: Entry) {
    e.images?.forEach((i) => i.destroy());
    e.keys?.forEach((k) => removeStaticTexture(this.scene, k));
    e.images = undefined;
    e.depths = undefined;
    e.keys = undefined;
    e.sprite = undefined;
  }
}

function dist(e: Entry, cam: Phaser.Cameras.Scene2D.Camera): number {
  const v = cam.worldView;
  return Math.hypot((e.bounds.x0 + e.bounds.x1) / 2 - v.centerX, (e.bounds.y0 + e.bounds.y1) / 2 - v.centerY);
}
