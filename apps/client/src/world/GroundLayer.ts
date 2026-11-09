import Phaser from 'phaser';
import { CLASSES, type CampusBuilding, type CampusStructure, type Season, type World } from '@cziu/shared';
import { CHUNK_PX, GroundPainter, PX_PER_M } from '../art/ground';
import { HEIGHT_SCALE } from '../art/buildings';
import { hex } from '../art/noise';
import { makePaintWorker } from '../art/painter';
import { removeStaticTexture, staticTexture } from '../rendering/texture';
import { mobileGraphics } from '../rendering/support';
import { drawFarmWorksOverview } from './FarmWorksLayer';

/** Below this camera zoom (device px per world px) the flat overview replaces chunks and building sprites. */
export const DETAIL_ZOOM = 0.75;
const OVERVIEW_PX_PER_M = 2;
const PAINT_BUDGET_MS = 9;
/** chunk requests out at the paint worker at once (nearest first) */
const IN_FLIGHT = 4;

/** Streams 32 m ground chunks around the camera; a 2 px/m overview sits underneath as LOD and fallback. */
export class GroundLayer {
  private readonly painter: GroundPainter;
  private readonly chunks = new Map<string, Phaser.GameObjects.Image>();
  private wanted: [number, number][] = [];
  private readonly worker: Worker | null;
  private readonly busy = new Set<string>();
  readonly overview: Phaser.GameObjects.Image;
  readonly overviewCanvas: HTMLCanvasElement;
  private collisionImage?: Phaser.GameObjects.Image;
  private readonly mobile = mobileGraphics();

  /** Debug overlay is allocated only when requested. */
  get collision(): Phaser.GameObjects.Image {
    if (!this.collisionImage) {
      staticTexture(this.scene, 'collision', collisionCanvas(this.world));
      this.collisionImage = this.scene.add.image(0, 0, 'collision').setOrigin(0, 0).setScale(this.world.cell * PX_PER_M).setDepth(-400).setVisible(false);
    }
    return this.collisionImage;
  }

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: World,
    season: Season = 'summer',
  ) {
    this.painter = new GroundPainter(world, season);
    const overviewScale = this.mobile ? 1 : OVERVIEW_PX_PER_M;
    this.overviewCanvas = this.painter.paintOverview(overviewScale);
    drawOverviewBuildings(this.overviewCanvas, world.meta.buildings, overviewScale);
    drawOverviewHuts(this.overviewCanvas, world.meta.structures ?? [], overviewScale);
    drawFarmWorksOverview(this.overviewCanvas, overviewScale);
    // the far-zoom LOD is magnified 4–8×: smooth filtering over its anti-aliased edges reads as clean curves
    // (the detail chunks stay crisp pixel art)
    staticTexture(scene, 'overview', this.overviewCanvas).setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.overview = scene.add.image(0, 0, 'overview').setOrigin(0, 0).setScale(PX_PER_M / overviewScale).setDepth(-1000);
    this.worker = makePaintWorker(world, season);
    this.worker?.addEventListener('message', (ev: MessageEvent<{ type: string; i: number; j: number; img: ImageData }>) => {
      if (ev.data.type !== 'chunk') return;
      const { i, j, img } = ev.data;
      const key = `${i},${j}`;
      this.busy.delete(key);
      if (this.chunks.has(key) || !this.wanted.some(([a, b]) => a === i && b === j)) return;
      const cv = document.createElement('canvas');
      cv.width = cv.height = CHUNK_PX;
      cv.getContext('2d')!.putImageData(img, 0, 0);
      this.show(i, j, cv);
    });
    scene.events.once('shutdown', () => this.worker?.terminate());
  }

  private show(i: number, j: number, cv: HTMLCanvasElement) {
    const key = `${i},${j}`, tex = `g${key}`;
    staticTexture(this.scene, tex, cv);
    this.chunks.set(key, this.scene.add.image(i * CHUNK_PX, j * CHUNK_PX, tex).setOrigin(0, 0).setDepth(-500));
  }

  /** Number of chunks still waiting to be painted for the current view. */
  get pending(): number {
    return this.wanted.filter(([i, j]) => !this.chunks.has(`${i},${j}`)).length;
  }

  /** `sync` paints on this thread (tests / first frame) instead of asking the worker. */
  update(cam: Phaser.Cameras.Scene2D.Camera, sync = false) {
    const detail = cam.zoom >= DETAIL_ZOOM;
    const v = cam.worldView;
    const maxI = Math.ceil((this.world.widthM * PX_PER_M) / CHUNK_PX) - 1;
    const maxJ = Math.ceil((this.world.heightM * PX_PER_M) / CHUNK_PX) - 1;
    const i0 = Math.max(0, Math.floor(v.x / CHUNK_PX) - 1), i1 = Math.min(maxI, Math.floor(v.right / CHUNK_PX) + 1);
    const j0 = Math.max(0, Math.floor(v.y / CHUNK_PX) - 1), j1 = Math.min(maxJ, Math.floor((v.bottom + 600) / CHUNK_PX) + 1);
    this.wanted = [];
    if (detail) {
      const cx = v.centerX / CHUNK_PX, cy = v.centerY / CHUNK_PX;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.wanted.push([i, j]);
      this.wanted.sort((a, b) => Math.hypot(a[0] + 0.5 - cx, a[1] + 0.5 - cy) - Math.hypot(b[0] + 0.5 - cx, b[1] + 0.5 - cy));
      const t0 = performance.now();
      for (const [i, j] of this.wanted) {
        const key = `${i},${j}`;
        if (this.chunks.has(key)) continue;
        if (sync || !this.worker) {
          if (!sync && performance.now() - t0 > PAINT_BUDGET_MS) break;
          this.show(i, j, this.painter.paintChunk(i, j));
        } else if (!this.busy.has(key) && this.busy.size < IN_FLIGHT) {
          this.busy.add(key);
          this.worker.postMessage({ type: 'chunk', i, j });
        }
      }
    }
    // evict chunks well outside the view (keep a ring so small camera moves don't thrash)
    for (const [key, img] of this.chunks) {
      const [i, j] = key.split(',').map(Number);
      const ring = this.mobile ? 0 : 2;
      if (!detail || i < i0 - ring || i > i1 + ring || j < j0 - ring || j > j1 + ring) {
        img.destroy();
        removeStaticTexture(this.scene, `g${key}`);
        this.chunks.delete(key);
      }
    }
  }

  /** Paint every chunk in view now (tests / first frame). */
  flush(cam: Phaser.Cameras.Scene2D.Camera) {
    this.update(cam, true);
  }
}

/**
 * Overview heights are a quarter of the street-level projection: the overview and the map are for finding your way,
 * and at full height a 9-storey block hides the street behind it (用户 11-03: 「这里是马路」 — it was, under a roof).
 */
const OVERVIEW_HEIGHT = 0.25;

function roofColour(b: CampusBuilding, style: string | null | undefined): string {
  return style === 'hall' ? '#4f78b8' : style === 'sport' ? '#93a9c0' : style === 'stand' ? '#e9e8e3' : b.cat === 'outer' ? '#b6aa9a' : '#e2e0da';
}

/** A w×h canvas with `shape` filled in `colour`, the other shapes cut out (destination-out) or kept to (destination-in). */
function mask(w: number, h: number, colour: string, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  c.fillStyle = colour;
  draw(c);
  return cv;
}

/**
 * Flat extrusions of all buildings on the overview: south walls then roofs, north to south. Every part stands at its
 * own height (the low hall of a tall building is low here too), lowest first.
 */
function drawOverviewBuildings(cv: HTMLCanvasElement, buildings: CampusBuilding[], s: number) {
  const ctx = cv.getContext('2d')!;
  const sorted = [...buildings].sort((a, b) => a.c[1] - b.c[1]);
  const k = HEIGHT_SCALE * s * OVERVIEW_HEIGHT;
  for (const b of sorted) {
    const path = new Path2D();
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const r of b.rings) {
      r.pts.forEach(([x, y], i) => {
        (i ? path.lineTo(x * s, y * s) : path.moveTo(x * s, y * s));
        bx0 = Math.min(bx0, x * s); by0 = Math.min(by0, y * s); bx1 = Math.max(bx1, x * s); by1 = Math.max(by1, y * s);
      });
      path.closePath();
    }
    if (b.cat === 'fence') {
      ctx.fillStyle = '#4a505a';
      ctx.fill(path, 'evenodd');
      continue;
    }
    if (b.canopy) {
      // the canopy is what you see from above: core walls, then the dark slab with a white rim
      const cp = new Path2D();
      for (const r of b.canopy.rings) {
        r.pts.forEach(([x, y], i) => (i ? cp.lineTo(x * s, y * s) : cp.moveTo(x * s, y * s)));
        cp.closePath();
      }
      const hc = Math.max(1, Math.round(b.canopy.h * k));
      ctx.save();
      ctx.fillStyle = '#9aa3a8';
      for (let dz = 0; dz < hc; dz++) {
        ctx.setTransform(1, 0, 0, 1, 0, -dz);
        ctx.fill(path, 'evenodd');
      }
      ctx.setTransform(1, 0, 0, 1, 0, -hc);
      ctx.fillStyle = '#646d76';
      ctx.fill(cp, 'evenodd');
      ctx.strokeStyle = '#f4f4f0';
      ctx.lineWidth = 2;
      ctx.stroke(cp);
      ctx.restore();
      continue;
    }
    const wall = b.cat === 'outer' ? '#b9ab98' : '#c8c9c4';
    const ox = Math.floor(bx0) - 2, oy = Math.floor(by0) - 2, w = Math.ceil(bx1) - ox + 3, h = Math.ceil(by1) - oy + 3;
    const local = (c: CanvasRenderingContext2D) => c.setTransform(1, 0, 0, 1, -ox, -oy);
    const shape = (p: (typeof b.parts)[number]) => {
      const q = new Path2D();
      if (p.rect) q.rect(p.rect[0] * s, p.rect[1] * s, (p.rect[2] - p.rect[0]) * s, (p.rect[3] - p.rect[1]) * s);
      else if (p.circle) q.arc(p.circle[0] * s, p.circle[1] * s, p.circle[2] * s, 0, Math.PI * 2);
      return q;
    };
    const parts = b.parts.filter((p) => p.rect || p.circle);
    // base = footprint minus the parts; each part = its shape within the footprint
    const pieces: { draw: (c: CanvasRenderingContext2D) => void; hm: number; style: string | null | undefined }[] = [
      { hm: b.floors * b.floorH, style: b.style, draw: (c: CanvasRenderingContext2D) => {
        local(c); c.fill(path, 'evenodd');
        c.globalCompositeOperation = 'destination-out';
        for (const p of parts) c.fill(shape(p));
      } },
      ...parts.map((p) => ({ hm: p.floors * b.floorH, style: p.style ?? b.style, draw: (c: CanvasRenderingContext2D) => {
        local(c); c.fill(shape(p));
        c.globalCompositeOperation = 'destination-in';
        c.fill(path, 'evenodd');
      } })),
    ].sort((p, q) => p.hm - q.hm);
    for (const pc of pieces) {
      const hp = Math.max(1, Math.round(pc.hm * k));
      const walls = mask(w, h, wall, pc.draw);
      const edge = mask(w, h, 'rgba(60,60,70,0.55)', pc.draw);
      const roof = mask(w, h, roofColour(b, pc.style), pc.draw);
      for (let dz = 0; dz < hp; dz++) ctx.drawImage(walls, ox, oy - dz);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(edge, ox + dx, oy - hp + dy);
      ctx.drawImage(roof, ox, oy - hp);
    }
  }
}

/** 第九批 #5: the small buildings that are structures (超市、顺丰快递、救助站 …) on the map too: walls and a roof. */
const HUT_ROOF: Record<string, [string, string?]> = {
  mini_mart: ['#a8acb0', '#d8352a'], club_stall: ['#c84a3a'], mart_front: ['#d8352a'], sf_hut: ['#5a6068', '#26292c'], rescue_hut: ['#c8814e'], guard_booth: ['#8a949e'],
  kiosk: ['#c86a4a'], round_booth: ['#8a949e'], bike_shed: ['#6e8a7a'],
};

function drawOverviewHuts(cv: HTMLCanvasElement, structures: CampusStructure[], s: number) {
  const ctx = cv.getContext('2d')!;
  const k = HEIGHT_SCALE * s * OVERVIEW_HEIGHT;
  for (const st of [...structures].sort((a, b) => a.y - b.y)) {
    const look = HUT_ROOF[st.t];
    if (!look || !st.w || !st.d) continue;
    const x0 = Math.round((st.x - st.w / 2) * s), y0 = Math.round((st.y - st.d) * s), w = Math.max(2, Math.round(st.w * s)), d = Math.max(2, Math.round(st.d * s));
    const hp = Math.max(1, Math.round((st.h ?? 3) * k));
    ctx.fillStyle = '#c8c9c4';
    ctx.fillRect(x0, y0 - hp + d, w, hp);
    if (look[1]) { ctx.fillStyle = look[1]; ctx.fillRect(x0, y0 + d - hp, w, Math.max(1, Math.round(hp / 3))); }
    ctx.fillStyle = 'rgba(60,60,70,0.55)';
    ctx.fillRect(x0 - 1, y0 - hp - 1, w + 2, d + 2);
    ctx.fillStyle = look[0];
    ctx.fillRect(x0, y0 - hp, w, d);
  }
}

/** Debug overlay: blocked cells in translucent red. */
function collisionCanvas(world: World): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = world.cols;
  cv.height = world.rows;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(world.cols, world.rows);
  const blocked = new Uint8Array(256);
  for (const c of CLASSES) blocked[c.id] = c.blocked ? 1 : 0;
  const [r, g, b] = hex('#ff3b30');
  for (let i = 0; i < world.grid.length; i++) {
    if (!blocked[world.grid[i]]) continue;
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 110;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
