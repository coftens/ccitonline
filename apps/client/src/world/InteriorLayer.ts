import Phaser from 'phaser';
import { IC, washroomKind, washroomTitle, type InteriorFloor, type Interiors, type InteriorRoom } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { itemKey, itemSprite, paintFloorChunk } from '../art/interior';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

/** px per painted chunk side (16 m) */
const CHUNK = 256;
const FLOOR_DEPTH = -200;
/** the dimmed outdoors: over everything in the world, under the weather and the labels */
const VEIL_DEPTH = 8.9e5;
const VEIL = 0x0b0d14, VEIL_A = 0.62;
/** Extra world px beyond the widest possible camera view, for follow easing and the sprite offset. */
const VEIL_MARGIN = 128;

/**
 * The floor the player is on, drawn where the building stands once its roof is lifted (策划案 §8: 掀屋顶): floor
 * chunks (painted as the camera reaches them, nearest first), tall furniture as depth-sorted sprites, room names,
 * the outdoors dimmed around the building.
 */
export class InteriorLayer {
  floor: InteriorFloor | null = null;
  private chunks = new Map<string, Phaser.GameObjects.Image>();
  private textures: string[] = [];
  private tall: Phaser.GameObjects.Image[] = [];
  private names: Phaser.GameObjects.Text[] = [];
  private roomNames = new Map<number, Phaser.GameObjects.Text>();
  private readonly pickPixels = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
  private gen = 0;
  private veil: Phaser.GameObjects.GameObject[] = [];
  private veilOf = '';
  private veilSize = '';

  constructor(private readonly scene: Phaser.Scene, readonly interiors: Interiors, private readonly dpr: number, private readonly roomName: (b: string, f: number, room: InteriorRoom) => string) {}

  show(b: string, f: number) {
    const fl = this.interiors.floor(b, f);
    if (!fl || fl === this.floor) return;
    const keepVeil = this.veilOf === b;
    this.clear(!keepVeil);
    this.floor = fl;
    this.gen++;
    if (!keepVeil) this.makeVeil(b);
    // tall furniture: one sprite each, depth at its base
    for (const it of fl.items) {
      if (!it.tall) continue;
      const key = itemKey(it);
      const sp = itemSprite(it);
      if (!this.scene.textures.exists(key)) staticTexture(this.scene, key, sp.cv);
      const x = Math.round(it.x * PX_PER_M) - sp.ax, y = Math.round((it.y + it.d / 2) * PX_PER_M) - sp.ay;
      this.tall.push(this.scene.add.image(x, y, key).setOrigin(0, 0).setDepth((it.y + it.d / 2) * PX_PER_M).setName('in').setData('roomSprite', { cv: sp.cv, x: it.x, y: it.y }));
    }
    // room and hall names (not the corridors')
    const P = fl.b.plan;
    const style = {
      fontFamily: "'Fusion Pixel 12px Proportional SC', sans-serif", fontSize: `${12 * this.dpr}px`, color: '#3e2512',
      stroke: '#fff6e0', strokeThickness: 3 * this.dpr,
    };
    for (const r of P.rooms) {
      const [type] = r.f[Math.min(f, r.f.length - 1)];
      if (type === 'corridor' || (type === 'storage' && r.area < 14)) continue;
      const wc=type==='toilet'&&!b.startsWith('dorm_')?washroomKind(b,r.id,r.f[Math.min(f,r.f.length-1)][1]):null;
      const label = this.scene.add.text(r.x * PX_PER_M, r.y * PX_PER_M, wc?washroomTitle(wc):this.roomName(b, f, r),
        wc?{...style,color:wc==='men'?'#365e73':wc==='women'?'#865b5c':'#526a47',backgroundColor:'#f5edda',padding:{x:5,y:2}}:style).setOrigin(0.5).setDepth(1e6 - 50).setName('ui');
      this.names.push(label); this.roomNames.set(r.id, label);
    }
    for (const h of P.halls) {
      const name = fl.hallName(h);
      if (name) this.names.push(this.scene.add.text(h.x * PX_PER_M, h.y * PX_PER_M, name, { ...style, color: '#6b3f1e' }).setOrigin(0.5).setDepth(1e6 - 50).setName('ui'));
    }
    for (const l of fl.b.lifts) {
      this.names.push(this.scene.add.text(l.x * PX_PER_M, l.y * PX_PER_M - 10, '电梯', { ...style, color: '#2f4f6f' }).setOrigin(0.5).setDepth(1e6 - 50).setName('ui'));
    }
  }

  /** Pick the visible name or tall fixture before the floor under it, which may be another room. */
  roomAtScreen(X: number, Y: number): InteriorRoom | null {
    const fl = this.floor; if (!fl) return null;
    for (const [id, text] of this.roomNames) if (text.visible && text.getBounds().contains(X, Y)) return fl.b.roomById.get(id) ?? null;
    let room: InteriorRoom | null = null, depth = -Infinity;
    for (const image of this.tall) {
      if (!image.visible || image.depth < depth || !image.getBounds().contains(X, Y)) continue;
      const sprite = image.getData('roomSprite') as { cv: HTMLCanvasElement; x: number; y: number };
      // Cache the tiny furniture artwork once; transparent corners belong to the room behind it.
      const px = Math.floor(X - image.x), py = Math.floor(Y - image.y);
      let pixels = this.pickPixels.get(sprite.cv);
      if (!pixels) { pixels = sprite.cv.getContext('2d')!.getImageData(0, 0, sprite.cv.width, sprite.cv.height).data; this.pickPixels.set(sprite.cv, pixels); }
      if (!pixels[(py * sprite.cv.width + px) * 4 + 3]) continue;
      room = fl.b.roomAt(sprite.x, sprite.y); depth = image.depth;
    }
    return room ?? fl.b.roomAt(X / PX_PER_M, Y / PX_PER_M);
  }

  refreshNames() {
    const fl = this.floor; if (!fl) return;
    for (const room of fl.b.plan.rooms) this.roomNames.get(room.id)?.setText(this.roomName(fl.b.id, fl.f, room));
  }

  hide() {
    this.clear(true);
  }

  private clear(veil: boolean) {
    if (veil) this.clearVeil();
    for (const c of this.chunks.values()) c.destroy();
    this.chunks.clear();
    for (const k of this.textures) removeStaticTexture(this.scene, k);
    this.textures = [];
    for (const t of this.tall) t.destroy();
    this.tall = [];
    for (const n of this.names) n.destroy();
    this.names = [];
    this.roomNames.clear();
    this.floor = null;
  }

  private clearVeil() {
    for (const o of this.veil) o.destroy();
    this.veil = [];
    if (this.veilOf) removeStaticTexture(this.scene, `int_veil_${this.veilOf}`);
    this.veilOf = ''; this.veilSize = '';
  }

  private veilViewport() {
    const scale = this.scene.scale;
    return { w: Math.ceil(Math.max(scale.width, scale.displaySize.width)), h: Math.ceil(Math.max(scale.height, scale.displaySize.height)) };
  }

  private makeVeil(b: string) {
    this.clearVeil();
    const ib = this.interiors.get(b)!;
    const { kind, W, H } = ib.cells;
    const s = ib.res * PX_PER_M, view = this.veilViewport();
    // One low-resolution mask covers every view while the camera follows a player inside this building.
    // Image + rectangle joins used different pixel rounding / edge coverage and flashed as bright seams.
    // Padding at the minimum 1x view removes those joins without allocating a whole-campus texture.
    const padX = Math.ceil((view.w / 2 + VEIL_MARGIN) / s), padY = Math.ceil((view.h / 2 + VEIL_MARGIN) / s);
    const cv = document.createElement('canvas');
    cv.width = W + padX * 2;
    cv.height = H + padY * 2;
    const g = cv.getContext('2d')!;
    g.fillStyle = `#${VEIL.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, cv.width, cv.height);
    const img = g.createImageData(W, H);
    // one pixel per 0.25 m cell; the building stays clear, grown a cell all round (so the outer wall is never
    // dimmed) and a metre to the north (tall furniture against the north wall stands up past it)
    const up = 4;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let inside = false;
      for (let dj = -1; dj <= up && !inside; dj++) for (let di = -1; di <= 1 && !inside; di++) {
        const jj = j + dj, ii = i + di;
        if (dj > 1 && di !== 0) continue;
        inside = jj >= 0 && ii >= 0 && jj < H && ii < W && kind[jj * W + ii] !== IC.OUT;
      }
      if (inside) continue;
      const o = (j * W + i) * 4;
      img.data[o] = (VEIL >> 16) & 255;
      img.data[o + 1] = (VEIL >> 8) & 255;
      img.data[o + 2] = VEIL & 255;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, padX, padY);
    const key = `int_veil_${b}`;
    staticTexture(this.scene, key, cv);
    const P = ib.plan;
    this.veil.push(this.scene.add.image(P.x0 * PX_PER_M - padX * s, P.y0 * PX_PER_M - padY * s, key)
      .setOrigin(0, 0).setScale(s).setAlpha(VEIL_A).setDepth(VEIL_DEPTH).setName('light'));
    this.veilOf = b;
    this.veilSize = `${view.w}:${view.h}`;
  }

  /** Paint one chunk the camera can see (the one nearest its centre), keep the names a constant screen size. */
  update(cam: Phaser.Cameras.Scene2D.Camera) {
    const fl = this.floor;
    if (!fl) return;
    const view = this.veilViewport();
    if (this.veilSize !== `${view.w}:${view.h}`) this.makeVeil(this.veilOf);
    const P = fl.b.plan;
    const bx0 = Math.round(P.x0 * PX_PER_M), by0 = Math.round(P.y0 * PX_PER_M);
    const bw = Math.round(P.w * PX_PER_M), bh = Math.round(P.h * PX_PER_M);
    const v = cam.worldView, m = 160;
    const ci0 = Math.max(0, Math.floor((v.x - m - bx0) / CHUNK)), ci1 = Math.min(Math.ceil(bw / CHUNK) - 1, Math.floor((v.right + m - bx0) / CHUNK));
    const cj0 = Math.max(0, Math.floor((v.y - m - by0) / CHUNK)), cj1 = Math.min(Math.ceil(bh / CHUNK) - 1, Math.floor((v.bottom + m - by0) / CHUNK));
    for (const [key, image] of this.chunks) {
      const [ci, cj] = key.split(',').map(Number);
      if (ci < ci0 - 1 || ci > ci1 + 1 || cj < cj0 - 1 || cj > cj1 + 1) {
        const texture = image.texture.key;
        image.destroy(); removeStaticTexture(this.scene, texture); this.chunks.delete(key);
        this.textures = this.textures.filter(k => k !== texture);
      }
    }
    let best: [number, number] | null = null, bd = Infinity;
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      if (this.chunks.has(`${ci},${cj}`)) continue;
      const d = Math.hypot(bx0 + (ci + 0.5) * CHUNK - v.centerX, by0 + (cj + 0.5) * CHUNK - v.centerY);
      if (d < bd) { bd = d; best = [ci, cj]; }
    }
    if (best) {
      const [ci, cj] = best, key = `${ci},${cj}`;
      const X = bx0 + ci * CHUNK, Y = by0 + cj * CHUNK;
      const cv = paintFloorChunk(fl, X, Y, Math.min(CHUNK, bw - ci * CHUNK), Math.min(CHUNK, bh - cj * CHUNK));
      const tex = `int_${fl.b.id}_${fl.f}_${this.gen}_${key}`;
      staticTexture(this.scene, tex, cv);
      this.textures.push(tex);
      this.chunks.set(key, this.scene.add.image(X, Y, tex).setOrigin(0, 0).setDepth(FLOOR_DEPTH).setName('in'));
    }
    const z = cam.zoom;
    for (const n of this.names) {
      n.setScale(1 / z);
      n.setVisible(z >= 2);
    }
  }

  /** Paint everything in view now (tests / screenshots). */
  flush(cam: Phaser.Cameras.Scene2D.Camera) {
    for (let k = 0; k < 400; k++) {
      const before = this.chunks.size;
      this.update(cam);
      if (this.chunks.size === before) break;
    }
  }
}
